import { expect, test, type Page } from '@playwright/test';

const BASE = process.env.PWA_BASE ?? '/';

/** Wait until the worker is active, in control of this page, and the shell is in its cache. */
async function workerReady(page: Page) {
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg?.active || !navigator.serviceWorker.controller) return false;
    const names = (await caches.keys()).filter((n) => n.startsWith('kotoburst-shell-'));
    return names.length === 1 && (await (await caches.open(names[0]!)).keys()).length > 3;
  });
}

/** Right after the first activation the browser needs a moment before it routes navigations through the worker; reload until it does. */
async function reloadUntilWorkerServes(page: Page) {
  await expect
    .poll(async () => {
      await page.reload();
      return page.evaluate(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).workerStart > 0);
    })
    .toBe(true);
}

test('the first load registers the worker and caches the shell', async ({ page }) => {
  await page.goto(BASE);
  await expect(page.locator('[data-activity="conjugation"]')).toBeVisible();
  await workerReady(page);
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.scope);
  expect(scope).toBe(new URL(BASE, page.url()).href);
});

test('the app opens offline, also on a deep link, and still stores progress', async ({ page, context }) => {
  await page.goto(BASE);
  await workerReady(page);
  await reloadUntilWorkerServes(page);
  await expect(page.locator('[data-activity="conjugation"]')).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('[data-activity="conjugation"]')).toBeVisible();
  await page.goto(`${BASE}#/briefing/conjugation`);
  await page.reload();
  await expect(page.getByTestId('review-ru-verbs')).toBeAttached();

  // the page keeps reading and writing its own IndexedDB store while offline: the worker never stands in the way
  await page.getByTestId('review-ru-verbs').check();
  await expect(page.locator('[data-section="ru-verbs"]')).toHaveAttribute('data-done', 'true');
  await page.waitForFunction(
    () =>
      new Promise<boolean>((res) => {
        const open = indexedDB.open('kotoburst');
        open.onerror = () => res(false);
        open.onsuccess = () => {
          const get = open.result.transaction('kv').objectStore('kv').get('progress');
          get.onsuccess = () => {
            open.result.close();
            res(typeof get.result === 'string' && get.result.includes('ru-verbs'));
          };
          get.onerror = () => res(false);
        };
      }),
  );
  await context.setOffline(false);
});

test('the manifest is linked, valid, and every icon is fetchable', async ({ page }) => {
  await page.goto(BASE);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifestUrl = new URL(href!, page.url()).href;
  const res = await page.request.get(manifestUrl);
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ name: 'kotoburst', short_name: 'kotoburst', display: 'standalone', background_color: '#09090a', theme_color: '#09090a' });
  expect(new URL(m.start_url, manifestUrl).href).toBe(new URL(BASE, page.url()).href);
  expect(m.icons.length).toBeGreaterThanOrEqual(3);
  for (const icon of m.icons) {
    const r = await page.request.get(new URL(icon.src, manifestUrl).href);
    expect(r.ok(), icon.src).toBe(true);
    expect(r.headers()['content-type']).toBe('image/png');
    expect((await r.body()).length).toBeGreaterThan(500);
  }
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect((await page.request.get(new URL(touch!, page.url()).href)).ok()).toBe(true);
});
