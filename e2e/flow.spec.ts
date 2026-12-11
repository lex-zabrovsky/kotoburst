import { expect, test, type Page } from '@playwright/test';
import { openSettings } from './nav';

/**
 * These tests read each verb's reading off the furigana line, so they pin furigana to "on" (the default, Auto, hides it
 * on a card that has been answered a few times). A setting the test saves itself is kept: only an empty store is set.
 */
async function pinFuriganaOn(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('kotoburst-settings')) localStorage.setItem('kotoburst-settings', JSON.stringify({ furigana: 'on' }));
  });
}
test.beforeEach(async ({ page }) => pinFuriganaOn(page));

/** Read the ru-verbs briefing section: scroll its end into view and wait until it is marked read. */
async function readRuVerbs(page: Page) {
  await page.goto('/#/briefing/conjugation');
  await review(page, 'ru-verbs');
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

/** Mark a topic reviewed with the manual tick (the bypass). */
async function review(page: Page, id: string) {
  await page.getByTestId(`review-${id}`).check();
  await expect(page.locator(`[data-section="${id}"]`)).toHaveAttribute('data-done', 'true');
}

async function startMission(page: Page) {
  await readRuVerbs(page);
  await page.goto('/#/');
  await page.getByRole('link', { name: 'Mission' }).click();
  await expect(page.getByTestId('card')).toBeVisible();
}

/**
 * The ます form of the ru verb on the card. Once the first ru verbs are solid the mission adds the next stage,
 * so this reads the verb off the card (the furigana line, or the kana itself) instead of knowing two verbs.
 * Only the ru-verbs topic is reviewed in these tests, so every verb in the pool ends in る.
 */
async function correctAnswer(page: Page) {
  const reading = await page
    .getByTestId('prompt')
    .evaluate((el) => (el.querySelector('rt')?.textContent ?? el.textContent ?? '').trim());
  return reading.slice(0, -1) + 'ます';
}

test('hub → briefing → mission → progress persists', async ({ page }) => {
  await page.goto('/');
  const conj = page.locator('[data-activity="conjugation"]'); // the hub also has the fill-in tile
  await expect(conj.getByRole('button', { name: 'Mission' })).toBeDisabled();
  await expect(conj.getByTestId('mission-locked')).toBeVisible();

  await page.getByRole('link', { name: 'Briefing' }).click();
  await expect(page).toHaveURL(/#\/briefing\/conjugation$/);
  await review(page, 'ru-verbs');
  // A jump to a later section must not mark the earlier, unread ones.
  await expect(page.locator('[data-section="intro"]')).toHaveAttribute('data-done', 'false');

  await page.getByRole('link', { name: '← Hub' }).click();
  await page.getByRole('link', { name: 'Mission' }).click();

  const card = page.getByTestId('card');
  await expect(card).toHaveAttribute('data-state', 'idle');
  await page.getByTestId('answer').fill(await correctAnswer(page));
  await page.getByTestId('answer').press('Enter');
  await expect(card).toHaveAttribute('data-state', 'ok');
  await expect(page.getByTestId('streak')).toHaveText('1');

  await expect(card).toHaveAttribute('data-state', 'idle', { timeout: 4000 }); // auto-advance
  await page.getByTestId('answer').fill('ちがう');
  await page.getByTestId('answer').press('Enter');
  await expect(card).toHaveAttribute('data-state', 'no');
  await expect(page.getByTestId('check')).toBeDisabled(); // forced pause
  await expect(page.getByTestId('check')).toBeEnabled({ timeout: 4000 });
  await expect(page.getByTestId('streak')).toHaveText('0');

  await page.reload();
  await page.goto('/#/dashboard');
  await expect(page.getByTestId('stat-seen')).toHaveText('2');
});

test('Enter while the IME is composing does not submit', async ({ page }) => {
  await startMission(page);
  const input = page.getByTestId('answer');
  await input.fill('たべま');
  await input.evaluate((el) =>
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })),
  );
  await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'idle');
  await expect(page.getByTestId('stats')).toContainText('0 of 0 correct');
});

test('without IndexedDB the app still works and says progress will not be saved', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  await page.goto('/');
  await expect(page.getByText("Progress can't be saved in this browser mode.")).toBeVisible();
  await expect(page.getByRole('link', { name: 'Briefing' })).toBeVisible();
});

test('reduced motion: the mission still advances and the pause still ends', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startMission(page);
  const card = page.getByTestId('card');
  await page.getByTestId('answer').fill(await correctAnswer(page));
  await page.getByTestId('answer').press('Enter');
  await expect(card).toHaveAttribute('data-state', 'ok');
  await expect(card).toHaveAttribute('data-state', 'idle', { timeout: 4000 });
  await page.getByTestId('answer').fill('ちがう');
  await page.getByTestId('answer').press('Enter');
  await expect(page.getByTestId('check')).toBeEnabled({ timeout: 4000 });
});

test('reading sections that unlock nothing does not offer a dead-end mission', async ({ page }) => {
  await page.goto('/#/briefing/conjugation');
  await review(page, 'intro');
  await expect(page.getByRole('link', { name: 'Go to mission' })).toHaveCount(0);
  await expect(page.getByTestId('unlock-hint')).toContainText('ru-verbs');
  await page.getByRole('link', { name: '← Hub' }).click();
  const conj = page.locator('[data-activity="conjugation"]');
  await expect(conj.getByTestId('mission-locked')).toContainText('ru-verbs');
  await expect(conj.getByTestId('mission-locked')).toContainText(/irregular/i);
  await expect(conj.getByRole('button', { name: 'Mission' })).toBeDisabled();
});

test('opening a mission with nothing unlocked explains why instead of bouncing to the hub', async ({ page }) => {
  await page.goto('/#/mission/conjugation');
  await expect(page.getByTestId('mission-empty')).toBeVisible();
  await expect(page).toHaveURL(/#\/mission\/conjugation$/);
  await expect(page.getByRole('link', { name: 'Open the briefing' })).toBeVisible();
});

test('every mission card shows its modality tag', async ({ page }) => {
  await startMission(page);
  await expect(page.getByTestId('card').locator('.tag')).toHaveText('polite');
});

test('the mission shows a read-only setup line that links back to the briefing', async ({ page }) => {
  await startMission(page);
  await expect(page.getByTestId('setup-line')).toContainText('Dictionary → form · ます');
  await expect(page.getByRole('link', { name: 'Change in briefing' })).toHaveAttribute('href', '#/briefing/conjugation');
});

test('settings stored by an earlier version are honoured by the mission', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('kotoburst-settings', JSON.stringify({ dir: 'rev', forms: { pos: true, neg: true } })),
  );
  await startMission(page);
  await expect(page.getByTestId('setup-line')).toContainText('Form → dictionary · ます ません');
  await expect(page.getByTestId('ask')).toHaveText('What is the dictionary form?');
  const tag = page.getByTestId('card').locator('.tag');
  await expect(tag).toHaveCount(1);
  expect(['polite', 'polite negative']).toContain((await tag.innerText()).toLowerCase());
});

test('the hub no longer holds activity-specific settings', async ({ page }) => {
  await page.goto('/');
  await openSettings(page);
  await expect(page.getByText('Direction')).toHaveCount(0);
  await expect(page.getByText('Endings to drill')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /ません/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Furigana auto' })).toBeVisible(); // app-level display stays
});

test('mission setup chosen in the briefing drives the mission', async ({ page }) => {
  await page.goto('/#/briefing/conjugation');
  await page.getByTestId('setup-dir-rev').click();
  await page.getByTestId('setup-end-neg').click();
  await expect(page.getByTestId('setup-dir-rev')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('setup-end-neg')).toHaveAttribute('aria-pressed', 'true');
  await review(page, 'ru-verbs');
  await page.goto('/#/');
  await page.getByRole('link', { name: 'Mission' }).click();
  await expect(page.getByTestId('setup-line')).toContainText('Form → dictionary · ます ません');
});

test('the last enabled ending cannot be switched off in the setup panel', async ({ page }) => {
  await page.goto('/#/briefing/conjugation');
  await page.getByTestId('setup-end-pos').click();
  await expect(page.getByTestId('setup-end-pos')).toHaveAttribute('aria-pressed', 'true');
});

test('dashboard: honest empty numbers, and app settings are sectioned', async ({ page }) => {
  await page.goto('/#/dashboard');
  await expect(page.getByTestId('stats-empty')).toContainText('Nothing answered yet');
  await expect(page.getByTestId('stat-accuracy')).toHaveText('—');
  await openSettings(page);
  await expect(page.getByRole('heading', { name: 'Display' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Session' })).toBeVisible();
  await expect(page.getByText('Progress is saved on this device.')).toBeVisible();
});

test('no horizontal overflow at phone width on hub, briefing and mission', async ({ page }) => {
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.addInitScript(() =>
    localStorage.setItem('kotoburst-settings', JSON.stringify({ forms: { pos: true, neg: true, past: true, pneg: true } })),
  );
  await page.goto('/');
  await expect(page.locator('[data-activity="conjugation"] .lattice')).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  for (const place of ['dashboard', 'settings']) {
    await page.goto(`/#/${place}`);
    await expect(page.getByRole('heading', { name: place })).toBeVisible();
    expect(await overflow(), place).toBeLessThanOrEqual(0);
  }

  await page.goto('/#/briefing/conjugation');
  await expect(page.locator('[data-section="intro"] [data-testid="example"]').first()).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  await startMission(page); // all four endings on: the longest command text
  for (let i = 0; i < 4; i++) {
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.getByTestId('answer').fill('ちがう');
    await page.getByTestId('answer').press('Enter');
    await expect(page.getByTestId('check')).toBeEnabled({ timeout: 4000 });
    await page.getByTestId('check').click();
  }
});

test('the endings table in the briefing shows each ending its icon', async ({ page }) => {
  await page.goto('/#/briefing/conjugation');
  const rows = page.locator('[data-section="intro"] table tbody tr');
  await expect(rows).toHaveCount(4);
  for (const [i, name] of ['polite', 'polite negative', 'polite past', 'polite past negative'].entries()) {
    await expect(rows.nth(i).getByRole('img', { name, exact: true })).toBeVisible();
  }
});

test('setup chips: switched-off endings look off, and stored settings are reflected', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('kotoburst-settings', JSON.stringify({ dir: 'rev', forms: { pos: true, neg: true } })),
  );
  await page.goto('/#/briefing/conjugation');
  await expect(page.getByTestId('setup-dir-rev')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('setup-end-neg')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('setup-end-past')).toHaveAttribute('aria-pressed', 'false');
  const opacity = (id: string) => page.getByTestId(id).locator('svg').evaluate((el) => getComputedStyle(el).opacity);
  expect(await opacity('setup-end-neg')).toBe('1');
  expect(Number(await opacity('setup-end-past'))).toBeLessThan(0.6);
});

test.describe('briefing topic cards', () => {
  const open = (page: Page) => page.goto('/#/briefing/conjugation');
  const ru = (page: Page) => page.locator('[data-section="ru-verbs"]');

  test('the page title is "Briefing: <activity>" and the old tracker line is gone', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Briefing: ます forms');
    await expect(page.getByText('No timer, no score')).toHaveCount(0);
  });

  test('a correct answer reviews the topic, and it stays reviewed after a reload', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('question-mark-ru-verbs')).toHaveAttribute('data-state', 'pending');
    await page.getByTestId('question-input-ru-verbs').fill('みます');
    await page.getByTestId('question-input-ru-verbs').press('Enter');
    await expect(ru(page)).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('question-mark-ru-verbs')).toHaveAttribute('data-state', 'solved');
    await expect(page.getByTestId('review-ru-verbs')).toBeChecked();
    await expect(page.getByTestId('review-ru-verbs')).toBeDisabled();
    await waitSaved(page, 'conjugation:ru-verbs');
    await page.reload();
    await expect(ru(page)).toHaveAttribute('data-done', 'true');
  });

  test('a wrong answer shows the hint and the right form, costs nothing, and can be retried', async ({ page }) => {
    await open(page);
    await page.getByTestId('question-input-ru-verbs').fill('ちがう');
    await page.getByTestId('question-check-ru-verbs').click();
    await expect(ru(page)).toHaveAttribute('data-done', 'false');
    await expect(page.getByTestId('question-hint-ru-verbs')).toContainText('みます');
    await page.getByTestId('question-input-ru-verbs').fill('みます');
    await page.getByTestId('question-check-ru-verbs').click();
    await expect(ru(page)).toHaveAttribute('data-done', 'true');
  });

  test('the manual tick bypasses the question and unlocks missions', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('link', { name: 'Go to mission' })).toHaveCount(0);
    await review(page, 'ru-verbs');
    await expect(page.getByRole('link', { name: 'Go to mission' })).toBeVisible();
  });

  test('answering after a manual tick is harmless', async ({ page }) => {
    await open(page);
    await review(page, 'ru-verbs');
    await page.getByTestId('question-input-ru-verbs').fill('みます');
    await page.getByTestId('question-input-ru-verbs').press('Enter');
    await expect(ru(page)).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('review-ru-verbs')).toBeChecked();
  });

  test('scrolling through a topic does not review it', async ({ page }) => {
    await open(page);
    await page.getByTestId('question-input-ru-verbs').scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    await expect(ru(page)).toHaveAttribute('data-done', 'false');
  });

  test('Enter while the IME is composing does not submit the question', async ({ page }) => {
    await open(page);
    const input = page.getByTestId('question-input-ru-verbs');
    await input.fill('みます');
    await input.evaluate((el) =>
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })),
    );
    await expect(page.getByTestId('question-mark-ru-verbs')).toHaveAttribute('data-state', 'pending');
    await expect(page.getByTestId('question-hint-ru-verbs')).toHaveCount(0);
    await expect(ru(page)).toHaveAttribute('data-done', 'false');
  });
});

test.describe('mission card layout', () => {
  const AFFIRM = 'rgb(108, 196, 255)';
  const NEGATE = 'rgb(255, 180, 84)';

  /** The dictionary verb, the form tag and the instruction line wear one colour, so the request is read before the line is. */
  async function expectSharedColour(page: Page, colour: string) {
    const colourOf = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).color);
    expect(await colourOf('[data-testid="prompt"]')).toBe(colour);
    expect(await colourOf('[data-testid="card"] .tag')).toBe(colour);
    expect(await colourOf('[data-testid="ask"]')).toBe(colour);
  }

  test('an affirmative form colours the verb, the tag and the instruction alike', async ({ page }) => {
    await startMission(page);
    await expectSharedColour(page, AFFIRM);
  });

  test('a negative form does the same in the negative colour', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('kotoburst-settings', JSON.stringify({ forms: { pos: false, neg: true } })));
    await startMission(page);
    await expectSharedColour(page, NEGATE);
  });

  test('the same holds in reverse direction', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('kotoburst-settings', JSON.stringify({ dir: 'rev' })));
    await startMission(page);
    await expectSharedColour(page, AFFIRM);
  });

  test('no font footnote on the card, but fonts still rotate', async ({ page }) => {
    await startMission(page);
    await expect(page.getByTestId('card')).not.toContainText('·');
    await expect(page.getByTestId('prompt')).toHaveAttribute('style', /font-family/);
  });
});

test.describe('combo meter around the card', () => {
  test.setTimeout(60_000);

  const meter = (page: Page) => page.getByTestId('card-meter');
  async function answerCorrectly(page: Page) {
    await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'idle');
    await page.getByTestId('answer').fill(await correctAnswer(page));
    await page.getByTestId('answer').press('Enter');
    await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'ok');
  }

  test('the old progress bar is gone and the meter starts empty', async ({ page }) => {
    await startMission(page);
    await expect(page.getByTestId('meter')).toHaveCount(0);
    await expect(meter(page)).toHaveAttribute('data-percent', '0');
  });

  test('it fills with the streak and snaps back to 0 on a mistake', async ({ page }) => {
    await startMission(page);
    await answerCorrectly(page);
    await expect(meter(page)).toHaveAttribute('data-percent', '10');
    await answerCorrectly(page);
    await expect(meter(page)).toHaveAttribute('data-percent', '20');
    await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'idle', { timeout: 4000 });
    await page.getByTestId('answer').fill('ちがう');
    await page.getByTestId('answer').press('Enter');
    await expect(meter(page)).toHaveAttribute('data-percent', '0');
  });

  test('a streak beyond ten stays at one full lap', async ({ page }) => {
    await startMission(page);
    for (let i = 0; i < 11; i++) await answerCorrectly(page);
    await expect(meter(page)).toHaveAttribute('data-percent', '100');
  });

  test('a hot streak glows with animation, and reduced motion removes the animation', async ({ page, browser, baseURL }) => {
    await startMission(page);
    for (let i = 0; i < 5; i++) await answerCorrectly(page);
    const anim = (p: Page) => meter(p).locator('path[data-half="right"]').evaluate((el) => getComputedStyle(el).animationName);
    await expect(meter(page)).toHaveAttribute('data-percent', '50');
    expect(await anim(page)).not.toBe('none');

    const calm = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 780 }, baseURL });
    await pinFuriganaOn(calm);
    await startMission(calm);
    for (let i = 0; i < 5; i++) await answerCorrectly(calm);
    await expect(meter(calm)).toHaveAttribute('data-percent', '50');
    expect(await anim(calm)).toBe('none');
    await calm.close();
  });
});

test('a mistake flashes the whole meter line red, then it clears', async ({ page }) => {
  test.setTimeout(60_000);
  const meter = page.getByTestId('card-meter');
  await startMission(page);
  for (let i = 0; i < 2; i++) {
    await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'idle', { timeout: 4000 });
    await page.getByTestId('answer').fill(await correctAnswer(page));
    await page.getByTestId('answer').press('Enter');
    await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'ok');
  }
  await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'idle', { timeout: 4000 });
  await page.getByTestId('answer').fill('ちがう');
  await page.getByTestId('answer').press('Enter');
  await expect(meter).toHaveAttribute('data-broken', 'true');
  for (const half of ['right', 'left']) {
    const path = meter.locator(`path[data-half="${half}"]`);
    await expect(path).toHaveAttribute('stroke', '#ff4a4a');
    await expect(path).toHaveAttribute('stroke-dasharray', '50 0');
    expect(await path.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  }
  await expect(meter).toHaveAttribute('data-broken', 'false', { timeout: 3000 });
  await expect(meter).toHaveAttribute('data-percent', '0');
});

test.describe('topic card accessibility and feedback', () => {
  const open = (page: Page) => page.goto('/#/briefing/conjugation');

  test('every topic checkbox and question input names its topic', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('checkbox', { name: /ru-verbs/ })).toHaveCount(1);
    await expect(page.getByRole('checkbox', { name: /u-verbs/ })).toHaveCount(2); // u-verbs and ru-verbs titles both contain it
    await expect(page.getByRole('textbox', { name: /Make みる polite/ })).toHaveCount(1);
    await expect(page.getByRole('textbox', { name: /Make ならう polite/ })).toHaveCount(1);
  });

  test('a wrong answer is announced through a status region', async ({ page }) => {
    await open(page);
    await page.getByTestId('question-input-ru-verbs').fill('ちがう');
    await page.getByTestId('question-check-ru-verbs').click();
    await expect(page.getByRole('status').filter({ hasText: 'みます' })).toBeVisible();
  });

  test('the mark says what happened: answered, or only ticked', async ({ page }) => {
    await open(page);
    await review(page, 'intro');
    await expect(page.getByTestId('question-mark-intro')).toHaveAttribute('aria-label', 'topic reviewed');
    await page.getByTestId('question-input-ru-verbs').fill('みます');
    await page.getByTestId('question-input-ru-verbs').press('Enter');
    await expect(page.getByTestId('question-mark-ru-verbs')).toHaveAttribute('aria-label', 'answered correctly');
  });

  test('after a correct answer a wrong one gives no "try again" next to the tick', async ({ page }) => {
    await open(page);
    const input = page.getByTestId('question-input-ru-verbs');
    await input.fill('みます');
    await input.press('Enter');
    await expect(page.getByTestId('question-mark-ru-verbs')).toHaveAttribute('data-state', 'solved');
    await input.fill('ちがう');
    await input.press('Enter');
    await expect(page.getByTestId('question-hint-ru-verbs')).toContainText('みます');
    await expect(page.getByTestId('question-hint-ru-verbs')).not.toContainText('Try again');
  });
});

test.describe('insight panel', () => {
  test('sits below the mission setup, above the topic cards, and owns the u → i table', async ({ page }) => {
    await page.goto('/#/briefing/conjugation');
    const insight = page.getByTestId('insight-u-to-i');
    await expect(insight).toBeVisible();
    await expect(insight.locator('tbody tr')).toHaveCount(9);
    const top = async (loc: ReturnType<Page['locator']>) => (await loc.boundingBox())!.y;
    expect(await top(page.getByTestId('mission-setup'))).toBeLessThan(await top(insight));
    expect(await top(insight)).toBeLessThan(await top(page.locator('[data-section="intro"]')));
    await expect(page.locator('[data-section="u-verbs"] table')).toHaveCount(0);
  });

  test('is not a lesson: no tick, not counted, does not unlock anything', async ({ page }) => {
    await page.goto('/#/briefing/conjugation');
    await expect(page.getByTestId('insight-u-to-i').getByRole('checkbox')).toHaveCount(0);
    await expect(page.getByText('0/6 topics reviewed')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to mission' })).toHaveCount(0);
  });
});

test.describe('mission glyph button', () => {
  for (const width of [390, 320]) {
    test(`is a square as tall as the answer box at ${width}px, with no text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 780 });
      await startMission(page);
      const btn = page.getByTestId('check');
      const [b, i] = [(await btn.boundingBox())!, (await page.getByTestId('answer').boundingBox())!];
      expect(Math.abs(b.width - b.height)).toBeLessThanOrEqual(2);
      expect(Math.abs(b.height - i.height)).toBeLessThanOrEqual(2);
      expect(b.height).toBeGreaterThanOrEqual(44);
      const text = (await btn.innerText()).trim();
      expect(text).not.toMatch(/Check|Next|Look/);
      expect(text).toBe('→');
    });
  }

  test('its accessible name follows the state', async ({ page }) => {
    await startMission(page);
    const btn = page.getByTestId('check');
    await expect(btn).toHaveAccessibleName('Check answer');
    await page.getByTestId('answer').fill('ちがう');
    await page.getByTestId('answer').press('Enter');
    await expect(btn).toBeDisabled();
    await expect(btn).toHaveAccessibleName('Look closely');
    await expect(btn).toBeEnabled({ timeout: 4000 });
    await expect(btn).toHaveAccessibleName('Next card');
  });

  test('says Next card after a correct answer too', async ({ page }) => {
    await startMission(page);
    await page.getByTestId('answer').fill(await correctAnswer(page));
    await page.getByTestId('answer').press('Enter');
    await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'ok');
    await expect(page.getByTestId('check')).toHaveAccessibleName('Next card');
  });
});

test.describe('combo meter geometry', () => {
  test.setTimeout(60_000);

  async function answerCorrectly(page: Page) {
    await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'idle', { timeout: 4000 });
    await page.getByTestId('answer').fill(await correctAnswer(page));
    await page.getByTestId('answer').press('Enter');
    await expect(page.getByTestId('card')).toHaveAttribute('data-state', 'ok');
  }

  for (const width of [390, 320]) {
    test(`both halves run from the bottom-centre to the top-centre at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 780 });
      await startMission(page);
      await answerCorrectly(page);
      const meter = page.getByTestId('card-meter');
      for (const half of ['right', 'left']) {
        // Measure the card and the path in one step and poll: the card height settles a frame after the answer.
        await expect
          .poll(
            () =>
              meter.evaluate((el, hf) => {
                const path = el.querySelector(`path[data-half="${hf}"]`) as SVGPathElement;
                const a = path.getPointAtLength(0);
                const b = path.getPointAtLength(path.getTotalLength());
                const [w, h] = [el.clientWidth, el.clientHeight];
                return Math.max(Math.abs(a.x - w / 2), Math.abs(a.y - h), Math.abs(b.x - w / 2), Math.abs(b.y));
              }, half),
            { message: `${half} half runs bottom-centre to top-centre` },
          )
          .toBeLessThan(1.5);
      }
    });
  }

  test('each half is lit for half the percent and both match', async ({ page }) => {
    await startMission(page);
    const dash = (half: string) => page.getByTestId('card-meter').locator(`path[data-half="${half}"]`).getAttribute('stroke-dasharray');
    for (let i = 0; i < 5; i++) await answerCorrectly(page);
    await expect(page.getByTestId('card-meter')).toHaveAttribute('data-percent', '50');
    expect(await dash('right')).toBe('25 25');
    expect(await dash('left')).toBe('25 25');
    for (let i = 0; i < 5; i++) await answerCorrectly(page);
    await expect(page.getByTestId('card-meter')).toHaveAttribute('data-percent', '100');
    expect(await dash('right')).toBe('50 0');
    expect(await dash('left')).toBe('50 0');
  });

  test('a mistake lights both halves red even with reduced motion', async ({ browser, baseURL }) => {
    const calm = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 780 }, baseURL });
    await pinFuriganaOn(calm);
    await startMission(calm);
    await answerCorrectly(calm);
    await calm.getByTestId('answer').fill('ちがう');
    await calm.getByTestId('answer').press('Enter');
    const meter = calm.getByTestId('card-meter');
    await expect(meter).toHaveAttribute('data-broken', 'true');
    for (const half of ['right', 'left']) {
      const path = meter.locator(`path[data-half="${half}"]`);
      await expect(path).toHaveAttribute('stroke', '#ff4a4a');
      expect(await path.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
      expect(await path.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    }
    await calm.close();
  });
});

/** Read one raw value from the progress database's `kv` store. */
async function readKv(page: Page, key: string) {
  return page.evaluate(
    (k) =>
      new Promise<string | undefined>((res, rej) => {
        const open = indexedDB.open('kotoburst');
        open.onerror = () => rej(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('kv').objectStore('kv').get(k);
          get.onsuccess = () => {
            open.result.close();
            res(get.result as string | undefined);
          };
          get.onerror = () => rej(get.error);
        };
      }),
    key,
  );
}

test('an existing v2 progress file is migrated to v3 once and keeps its progress', async ({ page }) => {
  const v2 =
    '#kotoburst-db v2\n' +
    'card\tconjugation:core:taberu.pos.f\t3\t2\t1\t2\t1abc\n' +
    'lesson\tconjugation:ru-verbs\n' +
    'depth\tconjugation-core\t10\n';
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Briefing' })).toBeVisible();
  // Put back what an older build left on this device: a version 1 database holding a v2 progress file.
  await page.evaluate(async (text) => {
    await new Promise<void>((res, rej) => {
      const del = indexedDB.deleteDatabase('kotoburst');
      del.onsuccess = () => res();
      del.onerror = () => rej(del.error);
    });
    await new Promise<void>((res, rej) => {
      const open = indexedDB.open('kotoburst', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onerror = () => rej(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(text, 'progress');
        tx.oncomplete = () => {
          open.result.close();
          res();
        };
      };
    });
  }, v2);

  await page.reload();
  await waitSaved(page, 'conjugation:jm1358280.pos.f');
  const stored = (await readKv(page, 'progress'))!;
  expect(stored.startsWith('#kotoburst-db v3')).toBe(true);
  expect(stored).not.toContain('conjugation:core:');
  expect(await readKv(page, 'progress.v2-backup')).toBe(v2);

  await page.goto('/#/briefing/conjugation');
  await expect(page.locator('[data-section="ru-verbs"]')).toHaveAttribute('data-done', 'true');

  await page.reload();
  await expect(page.locator('[data-section="ru-verbs"]')).toHaveAttribute('data-done', 'true');
  expect(await readKv(page, 'progress')).toBe(stored);
  expect(await readKv(page, 'progress.v2-backup')).toBe(v2);
});

test('settings show where the bundled data comes from, with links, and ask nothing of the network', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost') && !r.url().startsWith('data:')) external.push(r.url());
  });
  await page.goto('/');
  await openSettings(page);
  const credits = page.locator('[data-section-id="credits"]');
  await expect(credits.getByRole('heading', { name: 'Credits' })).toBeVisible();
  for (const id of ['jmdict', 'kanjidic2']) {
    await expect(credits.getByTestId(`credit-${id}`)).toContainText('CC BY-SA 4.0');
  }
  await expect(credits).toContainText('Dictionary data from JMdict, (c) the Electronic Dictionary Research and Development Group.');
  await expect(credits).toContainText('Kanji data from KANJIDIC2, (c) the Electronic Dictionary Research and Development Group.');
  await expect(credits.getByRole('link', { name: 'EDRDG licence' }).first()).toHaveAttribute(
    'href',
    'https://www.edrdg.org/edrdg/licence.html',
  );
  expect(external).toEqual([]);
});
