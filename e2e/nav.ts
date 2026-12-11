import { expect, type Page } from '@playwright/test';

/**
 * Open the Settings page the way a learner does (hub, then the Settings button). Settings is a page now, so after a reload
 * the tab is already on it and nothing is clicked.
 */
export async function openSettings(page: Page) {
  if (!/#\/settings$/.test(page.url())) {
    await page.goto('/#/');
    await page.getByRole('button', { name: 'Settings' }).click();
  }
  await expect(page).toHaveURL(/#\/settings$/);
}
