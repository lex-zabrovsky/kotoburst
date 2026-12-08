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

test.describe('a lost connection', () => {
  test('a banner shows on every screen once another tab upgrades the database', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('lost-banner')).toHaveCount(0);
    await page.evaluate(
      () =>
        new Promise<void>((res) => {
          const r = indexedDB.open('kotoburst', 99);
          r.onsuccess = () => {
            r.result.close();
            res();
          };
        }),
    );
    // Hash changes only: a reload would open the upgraded database again and start afresh.
    for (const route of ['#/', '#/briefing/conjugation', '#/mission/conjugation']) {
      await page.evaluate((h) => (location.hash = h), route);
      const banner = page.getByTestId('lost-banner');
      await expect(banner).toContainText('This tab can no longer save your progress.');
      await expect(page.getByTestId('lost-reload')).toBeVisible();
    }
  });
});

test('opening the Content section on a lost connection says so without an uncaught error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(
    () =>
      new Promise<void>((res) => {
        const r = indexedDB.open('kotoburst', 99);
        r.onsuccess = () => {
          r.result.close();
          res();
        };
      }),
  );
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByTestId('content-section')).toContainText('Reload to continue');
  await expect(page.getByTestId('content-add')).toBeDisabled();
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test.describe('recovery from a failed start', () => {
  test('stored content can be removed from the error screen, and progress stays', async ({ page }) => {
    await page.goto('/#/briefing/conjugation');
    await page.getByTestId('review-ru-verbs').check();
    await expect(page.locator('[data-section="ru-verbs"]')).toHaveAttribute('data-done', 'true');
    await waitSaved(page, 'ru-verbs');
    await openContent(page);
    await addSample(page);

    // The bundled lexicon fails to load: the app cannot start, and the error screen offers the way out.
    await page.route(/core\.json/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'export default "not json"' }));
    await page.reload();
    await expect(page.getByRole('alert').filter({ hasText: 'Could not load content' })).toBeVisible();
    await page.getByTestId('recover-remove').click();
    await expect(page.getByRole('alert').filter({ hasText: 'Could not load content' })).toBeVisible();
    await expect(page.getByTestId('recover-remove')).toHaveCount(0); // nothing stored any more

    await page.unroute(/core\.json/);
    await page.reload();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByTestId('content-installed')).toContainText('Nothing imported yet');
    await page.goto('/#/briefing/conjugation');
    await expect(page.locator('[data-section="ru-verbs"]')).toHaveAttribute('data-done', 'true');
  });
});

test('progress ticks do not reload the installed list', async ({ browser }) => {
  // `records()` in the store reads the lexicons with getAllKeys: count those reads during one add.
  const reads = async (withBundle: boolean) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      const w = window as unknown as { __reads: number };
      w.__reads = 0;
      const orig = IDBObjectStore.prototype.getAllKeys;
      IDBObjectStore.prototype.getAllKeys = function (...a: Parameters<typeof orig>) {
        if (this.name === 'lexicons') w.__reads++;
        return orig.apply(this, a);
      };
    });
    await openContent(page);
    await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
    if (withBundle) await page.getByTestId('content-bundle-input').setInputFiles(BUNDLE);
    await page.getByTestId('content-add').click();
    await expect(page.getByTestId('content-result')).toBeVisible();
    await page.waitForTimeout(300);
    const n = await page.evaluate(() => (window as unknown as { __reads: number }).__reads);
    await ctx.close();
    return n;
  };
  expect(await reads(true)).toBe(await reads(false));
});

test('a credit url that is not a real https URL is refused, not stored', async ({ page }) => {
  await openContent(page);
  const bad = (await import('node:fs')).readFileSync(LEXICON, 'utf8').replace('"url": "https://github.com/donkuri/kaishi"', '"url": "https://[x"');
  await page.getByTestId('content-lexicon-input').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(bad) });
  await expect(page.getByTestId('content-preview')).toContainText('https');
  await expect(page.getByTestId('content-add')).toBeDisabled();
});

test('a bundle that holds none of the declared files is called a mismatch, in an alert', async ({ page }) => {
  await openContent(page);
  await page.getByTestId('content-lexicon-input').setInputFiles(LEXICON);
  await page.getByTestId('content-bundle-input').setInputFiles({
    name: 'empty.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('504b0506' + '00'.repeat(18), 'hex'), // an empty zip: just the end record
  });
  await page.getByTestId('content-add').click();
  const result = page.getByTestId('content-result');
  await expect(result).toContainText('does not belong to this lexicon');
  await expect(result).toHaveAttribute('role', 'alert');
});
