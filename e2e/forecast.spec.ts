import { expect, test, type Page } from '@playwright/test';
import { serializeProgress } from '../src/core/progress-file';
import type { CardRecord } from '../src/core/types';

test.use({ timezoneId: 'Europe/Berlin' });

// 2026-12-09 10:00 in Berlin.
const NOW_MS = Date.UTC(2026, 11, 9, 9, 0);
const NOW_MIN = NOW_MS / 60_000;
const HOUR = 60;
const rec = (box: CardRecord['box'], last: number): CardRecord => ({ n: 3, ok: 2, streak: 1, box, last });

/** Seed progress (ru-verbs read) and open the hub; with three endings on, the pool holds 2 verbs x 3 forms = 6 cards. */
async function openHub(page: Page, cards: Record<string, CardRecord>) {
  await page.clock.setFixedTime(new Date(NOW_MS));
  await page.addInitScript(() => {
    localStorage.setItem('kotoburst-settings', JSON.stringify({ furigana: 'on', forms: { pos: true, neg: true, past: true } }));
  });
  await page.goto('/');
  const text = serializeProgress({ cards, lessons: ['conjugation:ru-verbs'], depth: {} }, 3);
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

test('with nothing answered no forecast is drawn', async ({ page }) => {
  await openHub(page, {});
  await expect(page.getByTestId('stats-empty')).toBeVisible();
  await expect(page.getByTestId('forecast')).toHaveCount(0);
  await expect(page.getByTestId('spread')).toHaveCount(0);
});
