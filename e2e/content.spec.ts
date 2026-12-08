import { expect, test, type Page } from '@playwright/test';

const LEXICON = 'tests/fixtures/anki/kaishi-sample.json';
const BUNDLE = 'tests/fixtures/anki/kaishi-media-sample.zip';

async function openContent(page: Page, path = '/') {
  await page.goto(path);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByTestId('content-section')).toBeVisible();
}

/** Wait until the stored progress file in IndexedDB mentions `needle` (the async save has landed). */
async function waitSaved(page: Page, needle: string) {
  await page.waitForFunction(
    (n) =>
      new Promise<boolean>((res) => {
        const open = indexedDB.open('kotoburst');
        open.onerror = () => res(false);
        open.onsuccess = () => {
          const get = open.result.transaction('kv').objectStore('kv').get('progress');
          get.onsuccess = () => {
            open.result.close();
            res(typeof get.result === 'string' && get.result.includes(n));
          };
          get.onerror = () => res(false);
        };
      }),
    needle,
  );
}

async function addSample(page: Page) {
  await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
  await page.getByTestId('content-bundle-input').setInputFiles(BUNDLE);
  await page.getByTestId('content-add').click();
  await expect(page.getByTestId('content-result')).toContainText('3 stored');
}

test('add the sample with its media, reload, see it listed, remove it', async ({ page }) => {
  // A ticked lesson, so that removing content can be shown to leave progress alone.
  await page.goto('/#/briefing/conjugation');
  await page.getByTestId('review-ru-verbs').check();
  await expect(page.locator('[data-section="ru-verbs"]')).toHaveAttribute('data-done', 'true');
  await waitSaved(page, 'ru-verbs');

  await openContent(page);
  await expect(page.getByTestId('content-installed')).toContainText('Nothing imported yet');

  await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
  const preview = page.getByTestId('content-preview');
  await expect(preview).toContainText('kaishi');
  await expect(preview).toContainText('8 words');
  await expect(preview).toContainText('will be added');

  await page.getByTestId('content-bundle-input').setInputFiles(BUNDLE);
  await page.getByTestId('content-add').click();
  await expect(page.getByTestId('content-result')).toContainText('3 stored');
  await expect(page.getByTestId('content-reload')).toBeVisible();

  await page.getByTestId('content-reload').click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByTestId('content-source-kaishi')).toContainText('3 of 3 files');

  // The same file again is recognised.
  await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
  await expect(page.getByTestId('content-preview')).toContainText('already installed');

  await page.getByTestId('content-remove-kaishi').click();
  await page.getByTestId('content-remove-confirm-kaishi').click();
  await expect(page.getByTestId('content-source-kaishi')).toHaveCount(0);
  await expect(page.getByTestId('content-reload')).toBeVisible();

  await page.getByTestId('content-reload').click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByTestId('content-installed')).toContainText('Nothing imported yet');
  await page.goto('/#/briefing/conjugation');
  await expect(page.locator('[data-section="ru-verbs"]')).toHaveAttribute('data-done', 'true');
});

test('a file that is not a lexicon is refused with a reason and nothing is stored', async ({ page }) => {
  await openContent(page);
  await page.getByTestId('content-lexicon-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('not json') });
  await expect(page.getByTestId('content-preview')).toContainText('not valid JSON');
  await expect(page.getByTestId('content-add')).toBeDisabled();
  await expect(page.getByTestId('content-installed')).toContainText('Nothing imported yet');
});

test('a lexicon file over 50 MB is refused before it is read', async ({ page }) => {
  await openContent(page);
  await page.getByTestId('content-lexicon-input').setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.alloc(50_000_001, 97) });
  await expect(page.getByTestId('content-preview')).toContainText('too large');
  await expect(page.getByTestId('content-add')).toBeDisabled();
});

test('a bundle that is not a zip keeps the lexicon and says the media was not stored', async ({ page }) => {
  await openContent(page);
  await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
  await page.getByTestId('content-bundle-input').setInputFiles(LEXICON);
  await page.getByTestId('content-add').click();
  const result = page.getByTestId('content-result');
  await expect(result).toContainText('Media was not stored');
  await expect(result).not.toContainText('3 stored');
  await page.getByTestId('content-reload').click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByTestId('content-source-kaishi')).toContainText('0 of 3 files');
});

test('an older revision needs a confirmation before it can be added', async ({ page }) => {
  await openContent(page);
  const newer = (await import('node:fs')).readFileSync(LEXICON, 'utf8').replace('"revision": 1', '"revision": 2');
  await page.getByTestId('content-lexicon-input').setInputFiles({ name: 'new.json', mimeType: 'application/json', buffer: Buffer.from(newer) });
  await page.getByTestId('content-add').click();
  await expect(page.getByTestId('content-result')).toBeVisible();
  await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
  await expect(page.getByTestId('content-preview')).toContainText('older');
  await expect(page.getByTestId('content-add')).toBeDisabled();
  await page.getByTestId('content-confirm-older').check();
  await expect(page.getByTestId('content-add')).toBeEnabled();
  await page.getByTestId('content-add').click();
  await expect(page.getByTestId('content-result')).toContainText('replaced');
});

test('one add after another works; the section never ends in an uncaught error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openContent(page);
  await addSample(page);
  await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
  await page.getByTestId('content-bundle-input').setInputFiles(BUNDLE);
  await page.getByTestId('content-add').click();
  await expect(page.getByTestId('content-result')).toContainText('3 already there');
  expect(errors).toEqual([]);
});
