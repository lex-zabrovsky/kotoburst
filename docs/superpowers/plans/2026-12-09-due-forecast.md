# D3 Due Forecast Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The hub's "Your stats" panel shows when the answered cards fall due (now, later today, each of the next seven local days, later) and how the pool is spread over the review boxes.

**Architecture:** A pure `src/core/forecast.ts` groups card records by due time and by box; `activityStatus` also hands back the answered pool records, `dashboard` aggregates them into `forecast` and `spread`, and `Stats.svelte` draws two compact bar rows. No change to the scheduler or the progress file.

**Tech Stack:** TypeScript, Svelte 5 runes, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-due-forecast-design.md`

## Global Constraints

- `src/core/**` imports no Svelte and touches no `document`/`window` (`Date` is fine). Tests first; each behaviour starts with a failing test seen failing.
- Never push. Commits: Conventional Commits, imperative, subject under ~70 characters, no body unless the why is non-obvious, no file lists, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- A card's due time is `last + INTERVALS_MIN[box]` minutes (`src/core/scheduler.ts`; an unknown box counts as interval 0, as `isDue` does). Days are the learner's **local calendar days**, boundaries built with `new Date(y, m, d + k)` and never by adding 24 hours.
- Buckets: `now` (due time ≤ now), `today` (after now, before the next local midnight), `days[0..6]` (tomorrow … the seventh day after today, midnight to midnight), `later` (beyond).
- Only the cards the activities currently pool and that have a record enter the forecast; a pool card with no record is **new**, in the spread only. The existing "due now" figure keeps its meaning.
- No retention percentage, no per-activity breakdown, no change to the progress file. Match the existing look (`--line`, `--mut`, the tiles); no new dependency.
- Closing the ticket updates `docs/backlog.md` and the `progress-data` block of `docs/progress.html` in the same commit; `tests/progress-page.test.ts` must pass.

## Review Focus

- A daylight-saving day (23 or 25 hours) puts each card on its local day; a card due at 23:30 and one at 00:30 the next day never share a bucket (Task 1).
- Records of cards outside the pool, or of an activity that is not listed, never enter the forecast or the spread (Task 2).
- With nothing answered, no forecast is drawn and no `NaN` or `undefined` appears (Task 3).
- The bar rows fit a phone width (390 px) without horizontal scrolling (Task 3).
- A record whose `last` lies in the future (clock set back) lands in its future bucket and breaks nothing (Task 1).

---

### Task 1: The pure forecast

**Files:**
- Create: `src/core/forecast.ts`
- Test: `tests/forecast.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Forecast { now: number; today: number; days: number[]; later: number } // days has 7 entries, days[0] = tomorrow
  export interface BoxSpread { new: number; boxes: number[] } // boxes has 6 entries, index = box 0..5
  export function forecast(records: readonly CardRecord[], nowMin: number): Forecast;
  export function boxSpread(records: readonly CardRecord[], newCards: number): BoxSpread;
  ```
  (`CardRecord` from `src/core/types.ts`; `INTERVALS_MIN` from `src/core/scheduler.ts`.)

- [ ] **Step 1: Write failing tests** (`tests/forecast.test.ts`). Set `process.env.TZ = 'Europe/Berlin'` at the top of the file, before any date is built; build instants with `new Date(y, m, d, h, min).getTime() / 60_000` so they are local. A helper `rec(box, dueMin)` makes a record whose `last = dueMin - INTERVALS_MIN[box]`.
  - `forecast([], now)` → `{ now: 0, today: 0, days: [0,0,0,0,0,0,0], later: 0 }`.
  - now = 2026-12-09 10:00: due at 09:00 (past) and exactly 10:00 → `now`; box 0 card (any `last`) → `now`; due 10:01 and 23:59 → `today`; due 2026-12-10 00:00 → `days[0]`; 2026-12-10 23:59 → `days[0]`; 2026-12-11 00:00 → `days[1]`; 2026-12-16 12:00 → `days[6]`; 2026-12-17 00:00 → `later`.
  - month boundary: now = 2026-12-30 10:00, due 2027-01-02 08:00 → `days[2]`.
  - daylight saving (Berlin clocks go forward on 2026-03-29): now = 2026-03-28 12:00; due 2026-03-29 23:30 → `days[0]`; due 2026-03-30 00:30 → `days[1]` (a naive +24 h boundary would put it in `days[0]`).
  - a record whose `last` is in the future (due 2026-12-12 09:00 at now 2026-12-09 10:00) → `days[2]`; the sum of all buckets always equals the number of records.
  - `boxSpread([rec(0,..), rec(3,..), rec(3,..), rec(5,..)], 7)` → `{ new: 7, boxes: [1,0,0,2,0,1] }`; no records → `{ new: n, boxes: [0,0,0,0,0,0] }`.
- [ ] **Step 2: Run** `npx vitest run tests/forecast.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** both functions in `src/core/forecast.ts`. Compute the day boundaries once per call from `new Date(nowMin * 60_000)` (`b[k] = new Date(y, m, d + 1 + k).getTime() / 60_000` for k = 0..7), then bucket each record by its due minute; a record with `box` outside 0..5 counts toward no box in the spread but still in the forecast.
- [ ] **Step 4: Run** the file. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): forecast when answered cards fall due`.

### Task 2: Aggregate over the pool

**Files:**
- Modify: `src/core/status.ts` (`ActivityStatus.poolRecords`), `src/core/dashboard.ts` (`Dashboard.forecast`, `Dashboard.spread`)
- Test: `tests/status.test.ts`, `tests/dashboard.test.ts`

**Interfaces:**
- Consumes: `forecast`, `boxSpread`, `Forecast`, `BoxSpread` (Task 1).
- Produces:
  ```ts
  // status.ts: ActivityStatus gains the records of the answered pool cards
  poolRecords: CardRecord[];
  // dashboard.ts: Dashboard gains
  forecast: Forecast;
  spread: BoxSpread;
  ```

- [ ] **Step 1: Write failing tests.**
  - `tests/status.test.ts`: `activityStatus(...).poolRecords` holds exactly the records of the pool cards that have one (an answered card outside the pool, such as one of a topic not read, is absent); update any `toEqual` on the whole status object to include `poolRecords`.
  - `tests/dashboard.test.ts` (uses the bundled conjugation deck, `nowMin = 100`): with the existing two-card progress (`taberu` box 3 last 0, `miru` box 1 last 0, ru-verbs read) `d.spread.boxes` is `[0,1,0,1,0,0]` and `d.spread.new` equals the pool's cards without a record; `d.forecast` counts `miru` in `now` and `taberu` in a later bucket (box 3 is due 1,440 minutes after `last`: assert the bucket by the same local-day rule, not a hard-coded index; set `process.env.TZ` at the top of the file if not already set); a record for a card outside the pool (topic not read) changes neither `forecast` nor `spread`; empty progress gives an all-zero forecast and `spread.boxes` all zero.
- [ ] **Step 2: Run** `npx vitest run tests/status.test.ts tests/dashboard.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `activityStatus` collect the record of each pool card that has one into `poolRecords` (the same loop that counts `newCards` and `dueCards`). In `dashboard`, concatenate every row's `poolRecords`, sum `newCards`, and return `forecast(records, nowMin)` and `boxSpread(records, newCards)`; `totals` and `rows` do not change.
- [ ] **Step 4: Run** `npm test` and `npm run check`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(core): put the due forecast and box spread on the dashboard`.

### Task 3: The stats panel

**Files:**
- Modify: `src/hub/Stats.svelte`
- Create: `e2e/forecast.spec.ts`

**Interfaces:** Consumes `session.dashboard().forecast` and `.spread` (Task 2). Test ids: `forecast` (the row), `forecast-now`, `forecast-today`, `forecast-day-0` … `forecast-day-6`, `forecast-later`, `spread` (the row), `spread-new`, `spread-box-0` … `spread-box-5`; each holds its count as text.

- [ ] **Step 1: Write failing e2e** (`e2e/forecast.spec.ts`). `test.use({ timezoneId: 'Europe/Berlin' })`; before navigating call `await page.clock.setFixedTime(new Date('2026-12-09T09:00:00Z'))` (10:00 in Berlin). Seed progress as `e2e/furigana.spec.ts` does (copy its small IndexedDB seeding helper; extracting it is out of scope): lessons `['conjugation:ru-verbs']` and four cards of the two ru verbs (`jm1358280`, `jm1259290`; take four valid card ids from `conjugationActivity.cardsFor` of those items), with `last` in minutes since the epoch, computed from the fixed time (`now` = `Date.UTC(2026, 11, 9, 9, 0) / 60_000`):
  - a box 2 card with `last` 9 hours before now (due 1 hour ago) → `now`;
  - a box 2 card with `last` 1 hour before now (due in 7 hours, 17:00) → `today`;
  - a box 3 card with `last` = now (due tomorrow 10:00) → `forecast-day-0`;
  - a box 5 card with `last` = now (due in 7 days) → `forecast-day-6`.
  Assertions on the hub: `forecast-now` `1`, `forecast-today` `1`, `forecast-day-0` `1`, `forecast-day-6` `1`, all other buckets `0`; `spread-box-2` `2`, `spread-box-3` `1`, `spread-box-5` `1`, `spread-new` equal to the pool's remaining cards (read it from the page: it is the pool size minus 4, assert it is a positive number and that the sum of `spread-new` and the boxes equals the "cards unlocked" count shown on the conjugation tile); the first day label reads `Tomorrow`; at the 390 px viewport `document.scrollingElement.scrollWidth <= clientWidth` (no horizontal scrolling). A second test with no seeded progress: `stats-empty` is shown and `forecast` and `spread` have count 0.
- [ ] **Step 2: Run** `npx playwright test e2e/forecast.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** in `Stats.svelte`: when `d.totals.seen > 0`, under the tiles draw a "Coming due" row of bars (count above each bar, label below: Now, Today, Tomorrow, then the weekday short names from `toLocaleDateString(undefined, { weekday: 'short' })` of today plus 2 … 7 days, and Later only when its count is above 0) and a "Review boxes" row (New, then the six boxes labelled by their interval: 10 min, 8 h, 1 day, 3 days, 7 days, box 0 labelled "Missed"). Bar height scales to the largest count in its row (a zero is an empty stub, no `NaN` when all are zero); use `--line`/`--mut` and the accent already used by the meter; the rows use a CSS grid of equal columns so nine columns fit at 390 px.
- [ ] **Step 4: Run** `npx playwright test e2e/forecast.spec.ts`, then `npm run e2e`, `npm test`, `npm run check`. Expected: PASS (the earlier hub and stats e2e stay green).
- [ ] **Step 5: Commit** `feat(hub): show the due forecast and review boxes in the stats`.

### Task 4: Look and close the ticket

**Files:** Modify `docs/backlog.md`, `docs/progress.html` (`progress-data` only)

- [ ] **Step 1: Look** at the Stats panel with seeded progress in Chrome headless and WebKit at 390 px (dark theme; check the labels and bars read clearly and nothing overflows); fix what looks wrong.
- [ ] **Step 2: Run** `npm test`, `npm run check`, `npm run build`, `npm run test:mining`, `npm run e2e`; record the counts.
- [ ] **Step 3: Update docs:** D3 done in the backlog (row, snapshot with the new counts, ready tables, suggested order) and in `progress-data` (ticket `done`, `updated`, `mainAt`, `next` stays `F2`, suite counts, ledger entry); run `npx vitest run tests/progress-page.test.ts` and open the page.
- [ ] **Step 4: Commit** `docs: record D3 as done`.
