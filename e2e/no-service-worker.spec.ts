import { expect, test } from '@playwright/test';

// The offline worker belongs to the production build; under the dev server it would cache assets and break hot reload and these tests.
test('the dev server never asks for a service worker', async ({ page }) => {
  const asked: string[] = [];
  page.context().on('request', (r) => {
    if (r.url().endsWith('/sw.js')) asked.push(r.url());
  });
  await page.goto('/');
  await expect(page.locator('[data-activity="conjugation"]')).toBeVisible();
  await page.waitForLoadState('load');
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});
