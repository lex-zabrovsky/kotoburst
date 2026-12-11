import { expect, test, type Page } from '@playwright/test';
import { serializeProgress } from '../src/core/progress-file';
import type { CardRecord } from '../src/core/types';
import { openSettings } from './nav';

test.use({ timezoneId: 'Europe/Berlin' });

// 2026-12-09 10:00 in Berlin.
const NOW_MS = Date.UTC(2026, 11, 9, 9, 0);
const NOW_MIN = NOW_MS / 60_000;
const HOUR = 60;
const rec = (box: CardRecord['box'], last: number): CardRecord => ({ n: 3, ok: 2, streak: 1, box, last });

/** Put a progress file into IndexedDB (the app must have been opened once, so the database exists). */
async function seed(page: Page, text: string) {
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
}

/** Seed progress (ru-verbs read) and open the dashboard; with three endings on, the pool holds 2 verbs x 3 forms = 6 cards. */
async function openHub(page: Page, cards: Record<string, CardRecord>) {
  await page.clock.setFixedTime(new Date(NOW_MS));
  await page.addInitScript(() => {
    localStorage.setItem('kotoburst-settings', JSON.stringify({ furigana: 'on', forms: { pos: true, neg: true, past: true } }));
  });
  await page.goto('/');
  await seed(page, serializeProgress({ cards, lessons: ['conjugation:ru-verbs'], depth: {} }, 3));
  await page.reload();
  await page.goto('/#/dashboard');
}

const count = (page: Page, id: string) => page.getByTestId(id);

test('the stats show when cards fall due and how they spread over the review boxes', async ({ page }) => {
  await openHub(page, {
    'conjugation:jm1358280.pos.f': rec(2, NOW_MIN - 9 * HOUR), // box 2 is 8 hours: due an hour ago
    'conjugation:jm1358280.neg.f': rec(2, NOW_MIN - 1 * HOUR), // due in 7 hours, 17:00 today
    'conjugation:jm1259290.pos.f': rec(3, NOW_MIN), // 1 day: due tomorrow 10:00
    'conjugation:jm1259290.neg.f': rec(5, NOW_MIN), // 7 days: due on the seventh day after today
  });
  await expect(count(page, 'forecast-now')).toHaveText('1');
  await expect(count(page, 'forecast-today')).toHaveText('1');
  await expect(count(page, 'forecast-day-0')).toHaveText('1');
  for (const k of [1, 2, 3, 4, 5]) await expect(count(page, `forecast-day-${k}`)).toHaveText('0');
  await expect(count(page, 'forecast-day-6')).toHaveText('1');
  await expect(page.getByTestId('forecast')).toContainText('Tmrw');
  // The tiles count every record; the bars only the current pool, and the page says so.
  await expect(page.getByTestId('forecast-scope')).toHaveText('Cards in your current missions');
  await expect(page.getByTestId('spread-scope')).toHaveText('Cards in your current missions');

  await expect(page.getByTestId('spread').locator('span')).toHaveText(['New', 'Missed', '10 min', '8 h', '1 day', '3 days', '7 days']);
  await expect(count(page, 'spread-box-2')).toHaveText('2');
  await expect(count(page, 'spread-box-3')).toHaveText('1');
  await expect(count(page, 'spread-box-5')).toHaveText('1');
  await expect(count(page, 'spread-new')).toHaveText('2'); // six pool cards, four answered

  const overflow = await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a count over a thousand is shortened and stays inside its own column', async ({ page }) => {
  const WORDS = 1100;
  const ids = Array.from({ length: WORDS }, (_, k) => `jm${9_000_000 + k}`);
  const lexicon = {
    format: 'kotoburst-lexicon',
    version: 1,
    source: { id: 'bigdeck', title: 'Big deck', revision: 1, credits: [{ id: 'big', name: 'Big deck', licence: 'test', attribution: 'Made for a test.' }] },
    words: ids.map((id) => ({ id, reading: 'たべる', written: '食べる', glosses: ['to eat'], tags: [{ t: 'pos:v1', src: 'big' }] })),
  };
  await page.clock.setFixedTime(new Date(NOW_MS));
  await page.goto('/');
  await openSettings(page);
  await page.getByTestId('content-lexicon-input').setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(lexicon)) });
  await page.getByTestId('content-add').click();
  await expect(page.getByTestId('content-reload')).toBeVisible();

  // Every word answered once, in box 1 (10 minutes), an hour ago: all of them are due now.
  const cards = Object.fromEntries(ids.map((id) => [`conjugation:${id}.pos.f`, rec(1, NOW_MIN - HOUR)]));
  await seed(page, serializeProgress({ cards, lessons: ['conjugation:ru-verbs'], depth: { 'conjugation-lexicon': 10 * WORDS } }, 3));
  await page.goto('/#/dashboard');
  await page.reload();

  await expect(count(page, 'forecast-now')).toHaveText('1.1k');
  await expect(count(page, 'forecast-now')).toHaveAttribute('title', '1,100');
  await expect(count(page, 'spread-box-1')).toHaveText('1.1k');
  const spill = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid="forecast"] b, [data-testid="spread"] b')].filter((b) => b.scrollWidth > b.clientWidth).length,
  );
  expect(spill).toBe(0);
  const overflow = await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('with nothing answered no forecast is drawn', async ({ page }) => {
  await openHub(page, {});
  await expect(page.getByTestId('stats-empty')).toBeVisible();
  await expect(page.getByTestId('forecast')).toHaveCount(0);
  await expect(page.getByTestId('spread')).toHaveCount(0);
});
