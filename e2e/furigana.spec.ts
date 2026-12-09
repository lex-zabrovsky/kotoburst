import { expect, test, type Page } from '@playwright/test';
import { serializeProgress } from '../src/core/progress-file';
import type { CardRecord } from '../src/core/types';

// With only the ru-verbs topic read, the pool is 食べる and 見る: both have kanji, so both prompts carry furigana.
const IDS = ['jm1358280', 'jm1259290'];

/** Seed the progress file (ru-verbs read, each card in `record`), then open the conjugation mission. */
async function openMission(page: Page, record: CardRecord | null) {
  await page.goto('/');
  const text = serializeProgress(
    {
      cards: record ? Object.fromEntries(IDS.map((id) => [`conjugation:${id}.pos.f`, record])) : {},
      lessons: ['conjugation:ru-verbs'],
      depth: {},
    },
    3,
  );
  await page.evaluate(
    (t) =>
      new Promise<void>((res, rej) => {
        const open = indexedDB.open('kotoburst');
        open.onerror = () => rej(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(t, 'progress');
          tx.oncomplete = () => {
            open.result.close();
            res();
          };
        };
      }),
    text,
  );
  await page.goto('/#/mission/conjugation');
  await page.reload();
  await expect(page.getByTestId('prompt').locator('ruby')).toHaveCount(1);
}

async function chooseMode(page: Page, name: 'Furigana on' | 'Furigana auto' | 'Kanji only') {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name }).click();
}

const known: CardRecord = { n: 5, ok: 5, streak: 3, box: 3, last: 1 };
const missed: CardRecord = { n: 5, ok: 2, streak: 0, box: 1, last: 1 };
const rt = (page: Page) => page.getByTestId('prompt').locator('rt');

test('Display offers three states, Auto is the default, and the choice survives a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Furigana auto' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Kanji only' }).click();
  await expect(page.getByRole('button', { name: 'Kanji only' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Furigana auto' })).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Kanji only' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Furigana on' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Furigana on' })).toHaveAttribute('aria-pressed', 'true');
});

test.describe('Auto', () => {
  test('a card never answered shows furigana', async ({ page }) => {
    await openMission(page, null);
    await expect(rt(page)).toHaveCount(1);
  });
  test('a known card hides it', async ({ page }) => {
    await openMission(page, known);
    await expect(rt(page)).toHaveCount(0);
  });
  test('a card whose last answer was wrong shows it again', async ({ page }) => {
    await openMission(page, missed);
    await expect(rt(page)).toHaveCount(1);
  });
  test('the prompt does not change after the answer, even though the card record does', async ({ page }) => {
    await openMission(page, known);
    await expect(rt(page)).toHaveCount(0);
    await page.getByTestId('answer').fill('x');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('feedback')).toContainText('Not quite');
    await expect(rt(page)).toHaveCount(0);
  });
});

test.describe('Auto, the other direction', () => {
  test('a card that becomes known by this answer keeps its furigana until it advances', async ({ page }) => {
    // Two encounters and two correct in a row: still shown, but the next answer makes the record "known".
    await openMission(page, { n: 2, ok: 2, streak: 2, box: 2, last: 1 });
    await expect(rt(page)).toHaveCount(1);
    const reading = (await rt(page).textContent())!.trim();
    // Read the prompt the moment the card turns "ok" (and once more shortly after): a slow poll would see the next card instead.
    const shown = page.evaluate(
      () =>
        new Promise<number[]>((res) => {
          const card = document.querySelector<HTMLElement>('[data-testid="card"]')!;
          const rts = () => card.querySelectorAll('[data-testid="prompt"] rt').length;
          const watch = new MutationObserver(() => {
            if (card.dataset.state !== 'ok') return;
            watch.disconnect();
            const first = rts();
            setTimeout(() => res([first, rts()]), 150); // the card advances after 500 ms or more
          });
          watch.observe(card, { attributes: true, childList: true, subtree: true });
        }),
    );
    await page.getByTestId('answer').fill(reading.slice(0, -1) + 'ます');
    await page.keyboard.press('Enter');
    expect(await shown).toEqual([1, 1]);
    await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'idle', { timeout: 4000 });
  });
});

test.describe('On and Kanji only', () => {
  test('on shows furigana even for a known card', async ({ page }) => {
    await chooseMode(page, 'Furigana on');
    await openMission(page, known);
    await expect(rt(page)).toHaveCount(1);
  });
  test('Kanji only hides it even for a new card', async ({ page }) => {
    await chooseMode(page, 'Kanji only');
    await openMission(page, null);
    await expect(rt(page)).toHaveCount(0);
  });
});
