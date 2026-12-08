import { expect, test } from '@playwright/test';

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
