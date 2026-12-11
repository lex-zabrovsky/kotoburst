import { expect, test, type Page } from '@playwright/test';
import { serializeProgress } from '../src/core/progress-file';
import { openSettings } from './nav';

const LEXICON = 'tests/fixtures/anki/kaishi-sample.json';
const BUNDLE = 'tests/fixtures/anki/kaishi-media-sample.zip';

/** Import the Kaishi sample through Settings → Content, then seed one correct conjugation card for 食べる and reload. */
async function importAndDiscover(page: Page, withBundle = true) {
  await page.goto('/');
  await openSettings(page);
  await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
  if (withBundle) await page.getByTestId('content-bundle-input').setInputFiles(BUNDLE);
  await page.getByTestId('content-add').click();
  await expect(page.getByTestId('content-result')).toContainText('Lexicon added');
  const text = serializeProgress(
    { cards: { 'conjugation:jm1358280.pos.f': { n: 1, ok: 1, streak: 1, box: 1, last: 1 } }, lessons: [], depth: {} },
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
  await page.reload();
  await page.goto('/#/'); // back to the hub, as a learner would go
}


test.describe('fill-in sentences: nothing imported', () => {
  test('the hub tile is locked with the import message, and conjugation still works', async ({ page }) => {
    await page.goto('/');
    const tile = page.locator('[data-activity="cloze"]');
    await expect(tile).toBeVisible();
    await expect(tile).toContainText('Fill in the sentence');
    await expect(tile.getByTestId('mission-locked')).toContainText('Import a lexicon with example sentences');
    await expect(tile.getByRole('link', { name: 'Briefing' })).toHaveCount(0);
    await expect(tile).not.toContainText('Lessons');
    await expect(page.locator('[data-activity="conjugation"]').getByRole('link', { name: 'Briefing' })).toBeVisible();
  });

  test('the fill-in mission says the same, and the conjugation mission is untouched', async ({ page }) => {
    await page.goto('/#/mission/cloze');
    await expect(page.getByTestId('mission-empty')).toContainText('Import a lexicon with example sentences');
    await page.goto('/#/briefing/conjugation');
    await expect(page.getByTestId('review-ru-verbs')).toBeVisible();
  });
});

test.describe('fill-in sentences: the card', () => {
  test('the gap shows the meaning, a wrong answer shows the snippet, and nothing advances by itself', async ({ page }) => {
    await importAndDiscover(page);
    const tile = page.locator('[data-activity="cloze"]');
    await expect(tile.getByRole('link', { name: 'Mission' })).toBeVisible();
    await tile.getByRole('link', { name: 'Mission' }).click();

    const gap = page.getByTestId('gap-input');
    await expect(gap).toHaveAttribute('placeholder', 'to eat');
    await expect(page.getByTestId('prompt')).toContainText('のが好きです。');

    await gap.fill('たべ');
    await page.getByTestId('check').click();
    await expect(page.getByTestId('feedback')).toContainText('Not quite');
    await expect(page.getByTestId('expected')).toHaveText('たべる');
    await expect(page.getByTestId('reveal')).toContainText('べるのが'); // the sentence, with furigana drawn above its kanji
    await expect(page.getByTestId('reveal-translation')).toHaveText('I like eating.');
    await page.waitForTimeout(2500); // past the pause after a mistake
    await expect(page.getByTestId('reveal')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('gap-input')).toHaveValue('');
    await expect(page.getByTestId('reveal')).toHaveCount(0);
  });

  test('a correct answer shows the same reveal and waits for Next', async ({ page }) => {
    await importAndDiscover(page);
    await page.goto('/#/mission/cloze');
    await page.getByTestId('gap-input').fill('たべる');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('feedback')).toContainText('Correct');
    await expect(page.getByTestId('reveal-translation')).toHaveText('I like eating.');
    await page.waitForTimeout(2500); // far longer than the usual auto-advance
    await expect(page.getByTestId('reveal')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('reveal')).toHaveCount(0);
    await expect(page.getByTestId('stats')).toContainText('1 of 1 correct');
  });

  test('with the sample imported but nothing discovered the mission explains how to unlock it', async ({ page }) => {
    await page.goto('/');
    await openSettings(page);
    await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
    await page.getByTestId('content-add').click();
    await expect(page.getByTestId('content-result')).toContainText('Lexicon added');
    await page.reload();
    await page.goto('/#/');
    await expect(page.locator('[data-activity="cloze"]').getByTestId('mission-locked')).toContainText('answer words correctly');
  });

  test('the reveal offers the sentence audio when it is stored, and not otherwise', async ({ page }) => {
    await importAndDiscover(page);
    await page.goto('/#/mission/cloze');
    await page.getByTestId('gap-input').fill('たべる');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('play-audio')).toBeVisible();
  });

  test('without the media bundle the card works and there is no audio button', async ({ page }) => {
    await importAndDiscover(page, false);
    await page.goto('/#/mission/cloze');
    await page.getByTestId('gap-input').fill('たべる');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('reveal-translation')).toHaveText('I like eating.');
    await page.waitForTimeout(500);
    await expect(page.getByTestId('play-audio')).toHaveCount(0);
  });

  test('the field is named with its meaning, and there is no link to a briefing that does not exist', async ({ page }) => {
    await importAndDiscover(page);
    await page.goto('/#/mission/cloze');
    await expect(page.getByRole('textbox', { name: /to eat/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Change in briefing/ })).toHaveCount(0);
    await page.getByTestId('gap-input').fill('たべ');
    await page.getByTestId('check').click();
    await expect(page.getByTestId('feedback')).toContainText('Not quite');
    await expect(page.getByRole('link', { name: /Review in the briefing/ })).toHaveCount(0);
  });
});
