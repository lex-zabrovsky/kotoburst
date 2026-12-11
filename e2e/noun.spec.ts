import { expect, test, type Page } from '@playwright/test';
import { openSettings } from './nav';

const LEXICON = 'tests/fixtures/nouns-sample.json';
const READING: Record<string, string> = { 最近: 'さいきん', 橋: 'はし', 箸: 'はし', 電話: 'でんわ' };

async function importNouns(page: Page) {
  await page.goto('/');
  await openSettings(page);
  await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
  await page.getByTestId('content-add').click();
  await expect(page.getByTestId('content-result')).toContainText('Lexicon added');
  await page.reload();
  await page.goto('/#/'); // back to the hub, as a learner would go
}

const shown = async (page: Page) => (await page.getByTestId('prompt').innerText()).trim();

test.describe('nouns: nothing imported', () => {
  test('the hub tile is locked with the import message, and conjugation still works', async ({ page }) => {
    await page.goto('/');
    const tile = page.locator('[data-activity="noun"]');
    await expect(tile).toBeVisible();
    await expect(tile.getByTestId('mission-locked')).toContainText('Import a lexicon with nouns');
    await expect(page.locator('[data-activity="conjugation"]').getByRole('link', { name: 'Briefing' })).toBeVisible();
  });

  test('the noun mission says the same', async ({ page }) => {
    await page.goto('/#/mission/noun');
    await expect(page.getByTestId('mission-empty')).toContainText('Import a lexicon with nouns');
  });
});

test.describe('nouns: the card', () => {
  test('shows the written noun with no furigana, even with Furigana on, and checks the typed reading', async ({ page }) => {
    await importNouns(page);
    await openSettings(page);
    await page.getByRole('button', { name: 'Furigana on' }).click();
    await page.goto('/#/mission/noun');
    await expect(page.getByTestId('ask')).toHaveText('Type the reading');
    const word = await shown(page);
    expect(Object.keys(READING)).toContain(word);
    await expect(page.getByTestId('prompt').locator('rt')).toHaveCount(0);

    await page.getByTestId('answer').fill('ほげ');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('feedback')).toContainText('Not quite');
    await expect(page.getByTestId('feedback').locator('.swap')).toContainText(READING[word]!);
  });

  test('a correct reading is Correct', async ({ page }) => {
    await importNouns(page);
    await page.goto('/#/mission/noun');
    const word = await shown(page);
    await page.getByTestId('answer').fill(READING[word]!);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('feedback')).toContainText('Correct');
  });
});

test.describe('nouns: discovery', () => {
  test('answering 最近 correctly unlocks it in the fill-in activity', async ({ page }) => {
    await importNouns(page);
    await expect(page.locator('[data-activity="cloze"]').getByTestId('mission-locked')).toBeVisible();
    await page.goto('/#/mission/noun');
    for (let i = 0; i < 12; i++) {
      const word = await shown(page);
      await page.getByTestId('answer').fill(READING[word]!);
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('feedback')).toContainText('Correct');
      if (word === '最近') break;
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('feedback')).not.toContainText('Correct');
    }
    await page.evaluate(() => (location.hash = '#/')); // back to the hub inside the app, as a learner would
    const tile = page.locator('[data-activity="cloze"]');
    await expect(tile.getByRole('link', { name: 'Mission' })).toBeVisible();
    await tile.getByRole('link', { name: 'Mission' }).click();
    await expect(page.getByTestId('gap-input')).toHaveAttribute('placeholder', 'recently');
    await expect(page.getByTestId('prompt')).toContainText('、忙しいです。');
  });
});
