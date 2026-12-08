# G1 Dynamic Furigana Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A third furigana setting, Auto: furigana shows for a card until it is known (`n >= 3`) and comes back after a wrong answer until the next correct one.

**Architecture:** `settings.furigana` becomes `'on' | 'off' | 'auto'`; a pure `showFurigana(mode, record)` decides from the card record; `Mission.svelte` decides once per drawn card.

**Tech Stack:** TypeScript, Svelte 5, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-dynamic-furigana-design.md`

## Global Constraints

- `src/core/**` imports no Svelte and touches no `document`/`window`. Tests first; each behaviour starts with a failing test seen failing. Never push.
- Commits: Conventional Commits, imperative, subject under ~70 characters, no body unless the why is non-obvious, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Rule for `auto`: show while there is no record, or `n < 3`, or `streak === 0`. No new progress fields; the progress file does not change.
- Stored settings keep their meaning: `true` reads as `on`, `false` as `off`; a missing or unknown value reads as `auto`; the defaults use `auto`.
- The fill-in reveal keeps its furigana in `on` and `auto`, hides it in `off`.
- The decision is made once when a card is drawn and held for that card.
- Closing the ticket updates `docs/backlog.md` and the `progress-data` block of `docs/progress.html` in the same commit; `tests/progress-page.test.ts` must pass.

## Review Focus

- A stored `furigana: true` or `false` from before this change keeps its meaning (Task 1).
- The prompt must not change after the answer, even though the card record changes (Task 2).
- A card never answered shows furigana in Auto; a card answered wrongly last shows it again until it is answered correctly (Tasks 1, 2).

---

### Task 1: The setting and the rule

**Files:**
- Create: `src/core/furigana.ts`
- Modify: `src/core/settings.ts`
- Test: `tests/furigana.test.ts`, `tests/settings.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // settings.ts
  export type FuriganaMode = 'on' | 'off' | 'auto';   // Settings.furigana: FuriganaMode
  // furigana.ts
  export const FURIGANA_ENCOUNTERS = 3;
  export function showFurigana(mode: FuriganaMode, record?: CardRecord): boolean;
  ```

- [ ] **Step 1: Write failing tests.**
  - `tests/furigana.test.ts` (records built as `{ n, ok, streak, box: 1, last: 0 }`): `on` is true and `off` false whatever the record; `auto` is true with no record, with `n = 0, 1, 2` (even `streak` 2), and with `n = 7, streak = 0`; false with `n = 3, streak = 1` and `n = 9, streak = 5`; a sequence check: `{ n: 5, streak: 3 }` hides, after a wrong answer `{ n: 6, streak: 0 }` shows, after a correct one `{ n: 7, streak: 1 }` hides.
  - `tests/settings.test.ts`: `parseSettings` reads stored `true` as `'on'`, `false` as `'off'`, `'auto'` as `'auto'`, and `'maybe'`, a number, and a missing key as `'auto'`; `DEFAULT_SETTINGS.furigana` is `'auto'`; update the existing assertions (`tolerates %s` expects `'auto'`; the defaults test and the saved-values test use `'auto'` and `'off'`).
- [ ] **Step 2: Run** `npx vitest run tests/furigana.test.ts tests/settings.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `FuriganaMode`, the `Settings.furigana` type, the default `'auto'`, and the parse (`true → 'on'`, `false → 'off'`, `'on' | 'off' | 'auto'` as is, anything else `'auto'`); `showFurigana` as the rule above.
- [ ] **Step 4: Run** `npm test`. Expected: the new tests PASS; `npm run check` will list the places that still read `furigana` as a boolean (`Mission.svelte`, `Display.svelte`): those are Task 2, so leave them.
- [ ] **Step 5: Commit** `feat(core): an Auto furigana setting and the rule behind it`.

### Task 2: The Display control and the mission

**Files:**
- Modify: `src/hub/settings/Display.svelte`, `src/mission/Mission.svelte`
- Create: `e2e/furigana.spec.ts`

**Interfaces:** Consumes `showFurigana`, `FuriganaMode` (Task 1).

- [ ] **Step 1: Write failing e2e** (`e2e/furigana.spec.ts`): a helper seeds progress through IndexedDB with `serializeProgress(state, 3)` (as `e2e/cloze.spec.ts` does) holding the lessons `conjugation:ru-verbs`, `conjugation:u-verbs`, `conjugation:irregulars` and, for each of the ten word ids in `content/lexicon/order.json` (`pin`), the card `conjugation:<id>.pos.f` with the record under test; then reload and open `#/mission/conjugation`. Tests:
  - the Display section shows three buttons "Furigana on", "Furigana auto", "Kanji only"; choosing one sets `aria-pressed` and survives a reload;
  - Auto, cards seeded `n: 5, ok: 5, streak: 3`: the prompt has no `rt`; seeded `n: 5, ok: 2, streak: 0`: the prompt has an `rt`; no seeded cards: the prompt has an `rt`;
  - Auto, seeded `n: 5, streak: 3`: after a wrong answer the prompt of the answered card still has no `rt` (it does not change after the answer), and after Next the same card (the pool is the ten verbs, so seed all of them) shows an `rt`;
  - `on` shows `rt` and `off` never does, whatever the seeds.
- [ ] **Step 2: Run** `npx playwright test e2e/furigana.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `Display.svelte`: replace the furigana toggle by three buttons in the `.seg` group (`class:on`, `aria-pressed`) calling `session.setSettings({ furigana: 'on' | 'auto' | 'off' })`. `Mission.svelte`: a `showRuby` state set in `draw()` from `showFurigana(session.settings.furigana, engine!.progress.cards[c.id])` and used for the `card.ruby` `<rt>`; the fill-in reveal uses `session.settings.furigana !== 'off'`.
- [ ] **Step 4: Run** `npm run check`, `npm test`, `npx playwright test`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(hub): add Auto furigana to Display and the mission`.

### Task 3: Look, verify and close the ticket

**Files:** Modify `docs/backlog.md`, `docs/progress.html` (`progress-data` only)

- [ ] **Step 1: Look** at the Display section and a conjugation card with furigana shown and hidden in Chrome headless and WebKit; fix what looks wrong.
- [ ] **Step 2: Run** `npm test`, `npm run check`, `npm run build`, `npm run test:mining`, `npm run e2e`; record the counts.
- [ ] **Step 3: Update docs:** G1 done in the backlog (row, snapshot, ready tables, suggested order, remove the G1 question from the owner questions) and in `progress-data` (ticket `done`, `updated`, `mainAt`, `next` stays `F2`, suite counts, ledger entry, remove the G1 question); run `npx vitest run tests/progress-page.test.ts` and open the page.
- [ ] **Step 4: Commit** `docs: record G1 as done`.
