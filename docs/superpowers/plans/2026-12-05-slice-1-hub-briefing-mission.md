# kotoburst Slice 1: Hub, Conjugation Briefing, Working Mission — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A runnable web app where the learner opens a control hub, reads the ます-form conjugation briefing, and plays a mission whose scheduling, drip, feedback and progress persistence work end to end.

**Architecture:** Framework-free TypeScript core (`src/core`: scheduler, drip, progress file, storage, mission engine) with no Svelte imports; activity-specific rules in `src/activities/conjugation`; Svelte 5 UI on top (hub, briefing, mission, shared feedback layer). Content is JSON in `content/`, read through a content-source interface.

**Tech Stack:** TypeScript, Svelte 5, Vite, Vitest (+ fake-indexeddb), Playwright, npm (node 26 and npm 11 are installed; pnpm is not).

**Spec:** `docs/superpowers/specs/2026-12-05-kotoburst-design.md`. Reference prototype: `protov0.1.html` (moved to `prototype/` in Task 1). Read both before starting.

**Execution:** native (the owner's choice): one session implements every task, then one fresh reviewer checks the whole branch. Fable 5.2 is unavailable to the owner, so run that reviewer on Opus.

**In this slice:** repo setup; core logic; conjugation activity with its 10-verb opening stage; hub; briefing; mission; feedback layer; self-hosted fonts; settings; progress persistence; v2 progress file format and legacy import (pure functions, no UI).
**Not in this slice (later plans):** the ~100-verb core deck and its licensing/attribution work; kanji activity; export/import UI; the "add 10 more now" hub button; PWA/offline; deployment; Anki loader.

## Global Constraints

- UI text is English. Dark minimal look from the prototype: background `#000`, accent `#ff8e7e`, serif Japanese. Phone-first, works on desktop.
- `src/core/**` must not import from `svelte` or touch `document`/`window`.
- Fonts are self-hosted. The built output and `src/` must contain no `fonts.googleapis.com` or `fonts.gstatic.com`. The 10 fonts: Zen Kurenaido, Yomogi, Yusei Magic, Klee One, Zen Maru Gothic, Kiwi Maru, Shippori Mincho, Yuji Syuku, Dela Gothic One, Hachi Maru Pop.
- No host-specific APIs (no `claude.use`).
- Leitner intervals in minutes by box 0–5: `[0, 10, 480, 1440, 4320, 10080]`. Card weight: no record → 2.5; due → `3 + (5 - box)`; not due → 0.3. Correct → box+1 (max 5), streak+1; wrong → box 0, streak 0.
- Endings: ます (polite), ません (polite negative), ました (polite past), ませんでした (polite past negative). Form ids: `pos`, `neg`, `past`, `pneg`.
- Card id format: `<activityId>:<sourceId>:<itemId>.<formId>.<f|r>`; `f` = dictionary→form, `r` = form→dictionary. Source id of bundled content is `core`.
- Progress file v2 header `#kotoburst-db v2`; legacy header `#masu-db v1`.
- Respect `prefers-reduced-motion`: no animation may be required for the app to advance.
- Mistake behaviour is kept: forced "look closely" pause, duration `min(2600, 1800 + min(prevStreak, 8) * 100)` ms.
- No deployment or publishing of any kind in this slice.
- Commit subjects are meaningful and scannable in `git log --oneline`; bodies are omitted unless the why is non-obvious (1-2 lines). Every commit message ends with the line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A legacy v1 progress file containing a verb not in the bundled deck (the owner added their own in the prototype): import skips it with a warning and does not crash. (Task 5)
2. Answers typed in katakana, full-width characters, or with stray spaces are accepted when they match after normalization. (Task 2)
3. A pool of exactly one card, or an empty pool (no lesson completed yet): the engine never loops or throws on `next()`; empty yields `null` and the hub disables the mission with an explanation. (Tasks 3, 7, 9)
4. A truncated or garbage progress file: bad lines are skipped with warnings; missing header is an error that leaves existing progress untouched. (Task 5)
5. Pressing Enter while the IME is composing must not submit an answer; IndexedDB being unavailable (private mode) falls back to memory with a visible notice instead of a blank screen. (Tasks 6, 10)

---

### Task 1: Repository, tooling, and first commit

**Files:**
- Create: `.gitignore`, `package.json`, `tsconfig.json`, `vite.config.ts`, `svelte.config.js`, `index.html`, `src/main.ts`, `src/App.svelte`, `tests/smoke.test.ts`, `README.md`
- Move: `protov0.1.html` → `prototype/protov0.1.html`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `preview`, `test` (Vitest, one run), `check` (svelte-check), `e2e` (Playwright, added in Task 11).

- [ ] **Step 1:** `git init -b main`; add `.gitignore` (node_modules, dist, test-results, playwright-report, `.DS_Store`).
- [ ] **Step 2:** `mkdir prototype && mv protov0.1.html prototype/`.
- [ ] **Step 3:** `npm init -y`, then install `svelte@5 vite @sveltejs/vite-plugin-svelte typescript svelte-check vitest fake-indexeddb` as dev dependencies. Configure `vite.config.ts` with the Svelte plugin and `test: { environment: 'node', include: ['tests/**/*.test.ts'] }`; strict `tsconfig.json`.
- [ ] **Step 4:** Write failing `tests/smoke.test.ts`: `import { APP_NAME } from '../src/core/meta'` and `expect(APP_NAME).toBe('kotoburst')`. Run `npm test`; expect FAIL (module missing).
- [ ] **Step 5:** Create `src/core/meta.ts` exporting `APP_NAME = 'kotoburst'`; `src/App.svelte` renders `<h1>kotoburst</h1>`; `index.html` and `src/main.ts` mount it. Run `npm test` (PASS), `npm run build` (succeeds), `npm run check` (0 errors).
- [ ] **Step 6:** README: what the project is, `npm run dev|test|build`, where content lives. Commit design doc, this plan, prototype, and scaffold.

```bash
git add -A && git commit -m "chore: initialise repo with Vite + Svelte + Vitest scaffold"
```

### Task 2: Japanese text helpers and conjugation rules

**Files:**
- Create: `src/core/japanese.ts`, `src/activities/conjugation/rules.ts`, `tests/japanese.test.ts`, `tests/conjugation-rules.test.ts`

**Interfaces:**
- Produces (`japanese.ts`): `normalizeAnswer(s: string): string` (NFKC, strip all whitespace, katakana→hiragana); `commonPrefixLength(a: string, b: string): number`.
- Produces (`rules.ts`): `type Group = 'u' | 'ru' | 'irr'`; `type FormId = 'pos' | 'neg' | 'past' | 'pneg'`; `FORMS: readonly { id: FormId; ending: string; label: string }[]` (labels: polite, polite negative, polite past, polite past negative); `stem(v: { reading: string; group: Group }): string`; `conjugate(v: { reading: string; group: Group }, form: FormId): string`; `explainStem(v: { reading: string; group: Group }): string` returning the prototype's `why()` text (`'ru-verb: drop る'`, `'u-verb: む becomes み'`, `'irregular: する becomes し'` / `'irregular: くる becomes き'`).

- [ ] **Step 1:** Failing tests for `normalizeAnswer`: `'タベマス'→'たべます'`, `' たべ ます '→'たべます'`, full-width `'ｔ'`-style input is NFKC-folded (assert `'ａ'→'a'`), long-vowel mark `'ラーメン'→'らーめん'`. For `commonPrefixLength`: `('たべる','たべます')→2`, `('のむ','のみます')→1`, `('','x')→0`.
- [ ] **Step 2:** Failing tests for `conjugate`, using the spec's own table: ru たべる → `たべます/たべません/たべました/たべませんでした`; u のむ → `のみます…のみませんでした`; かう→`かいます`; いく→`いきます`; およぐ→`およぎます`; はなす→`はなします`; まつ→`まちます`; しぬ→`しにます`; あそぶ→`あそびます`; わかる (u)→`わかります`; かえる with group `u` → `かえります` (group data wins over spelling); する→`します`; くる→`きます`; `べんきょうする`(irr)→`べんきょうします`.
- [ ] **Step 3:** Run `npm test`; expect FAIL.
- [ ] **Step 4:** Implement both files, porting `stem`, `conj`, `norm`, `cp` from the prototype with the signatures above.
- [ ] **Step 5:** Run `npm test`; expect PASS. Commit `feat(core): japanese helpers and ます conjugation rules`.

### Task 3: Scheduler

**Files:**
- Create: `src/core/types.ts`, `src/core/scheduler.ts`, `tests/scheduler.test.ts`

**Interfaces:**
- Produces (`types.ts`): `interface CardRecord { n: number; ok: number; streak: number; box: 0|1|2|3|4|5; last: number }` (`last` = minutes since epoch); `type Records = Record<string, CardRecord>`.
- Produces (`scheduler.ts`): `INTERVALS_MIN: readonly number[]`; `weight(rec: CardRecord | undefined, nowMin: number): number`; `isDue(rec: CardRecord, nowMin: number): boolean`; `applyAnswer(rec: CardRecord | undefined, ok: boolean, nowMin: number): CardRecord`; `pickCard<T extends { id: string }>(cards: readonly T[], records: Records, nowMin: number, prevId: string | null, rng: () => number): T | null`.

- [ ] **Step 1:** Failing tests: `weight(undefined, 0)=2.5`; box 2 record last=0, now=480 → due → `3+3=6`; same record at now=100 → `0.3`; `applyAnswer(undefined,true,5)` → `{n:1,ok:1,streak:1,box:1,last:5}`; box 5 correct stays 5; wrong from box 3 streak 4 → box 0, streak 0, `n` incremented, `ok` unchanged.
- [ ] **Step 2:** Failing `pickCard` tests: empty list → `null`; single card with `prevId` equal to its id → returns it (no loop, no null); two cards with `prevId` = first → always second; with `rng = () => 0` picks first eligible, `rng = () => 0.999` picks last; a due card (weight 6) is chosen over a not-due card (0.3) when `rng` lands in the due card's range.
- [ ] **Step 3:** Run; expect FAIL. Implement (weighted pick as in the prototype's `pick`, excluding `prevId` unless that leaves nothing). Run; PASS.
- [ ] **Step 4:** Commit `feat(core): leitner scheduler and weighted card picker`.

### Task 4: Content model, bundled content, source interface

**Files:**
- Create: `src/core/content.ts`, `content/conjugation/verbs.json`, `content/conjugation/lessons.json`, `src/content/bundled.ts`, `tests/content.test.ts`

**Interfaces:**
- Produces (`content.ts`):
  - `interface Item { id: string; reading: string; kanji?: string; meaning: string; group: Group; requires: string }` (`requires` = lesson section id).
  - `interface Deck { id: string; stages: number[]; items: Item[] }` (`stages` = cumulative item counts, e.g. `[10]`; strictly increasing, last ≤ `items.length`).
  - `type Block = { type: 'p' | 'aside' | 'h'; text: string } | { type: 'table'; head: string[]; rows: string[][] }`; `interface LessonSection { id: string; title: string; blocks: Block[] }`.
  - `interface ContentSource { id: string; deck(activityId: string): Promise<Deck>; lessons(activityId: string): Promise<LessonSection[]> }`.
  - `validateDeck(d: unknown): Deck` and `validateLessons(l: unknown): LessonSection[]`; both throw `Error` with the offending path in the message.
- Produces (`bundled.ts`): `bundledSource: ContentSource` with `id: 'core'`.
- Lesson section ids: `intro`, `stems`, `ru-verbs`, `u-verbs`, `irregulars`, `which-group`. Verb `requires` values: ru verbs → `ru-verbs`, u verbs → `u-verbs`, する/くる → `irregulars`.

- [ ] **Step 1:** Failing tests: bundled deck validates; 10 items, ids unique; `stages` is `[10]`; every `requires` names a bundled lesson section; for every item `conjugate(item,'pos')` ends with `ます` and ru verbs' stem equals reading minus `る` (catches mis-tagged groups); `validateDeck` throws on: duplicate id, unknown group, empty reading, `stages` not increasing, missing `requires`.
- [ ] **Step 2:** Run; FAIL. Write `verbs.json` with the prototype's 10 verbs (items get romaji ids: `suru, kuru, iku, aru, taberu, miru, nomu, kau, hanasu, wakaru`, groups as in the prototype `DEF`) and `lessons.json` by restructuring the prototype's collapsed grammar reference into the six sections (copy its wording; keep the italic-core / dim-aside split as `p` vs `aside`; its two tables become `table` blocks). Implement validators and `bundledSource` (static JSON import).
- [ ] **Step 3:** Run; PASS. Commit `feat: content model, validators, bundled conjugation deck and lessons`.

### Task 5: Progress state and file format (v2 + legacy import)

**Files:**
- Create: `src/core/progress-file.ts`, `tests/progress-file.test.ts`

**Interfaces:**
- Consumes: `CardRecord` (Task 3), `Deck` (Task 4).
- Produces: `interface ProgressState { cards: Records; lessons: string[]; depth: Record<string, number> }` (`lessons` entries `"<activityId>:<sectionId>"`; `depth` keyed by deck id → number of deck items in the pool); `emptyProgress(): ProgressState`; `serializeProgress(s: ProgressState): string`; `parseProgress(text: string): { state: ProgressState; warnings: string[] }` (v2 only; throws `ProgressParseError` if the first line is not the v2 header); `importLegacyV1(text: string, deck: Deck, activityId: string, sourceId: string): { state: ProgressState; warnings: string[] }` (throws `ProgressParseError` if the header is not `#masu-db v1`); `mergeProgress(a: ProgressState, b: ProgressState): ProgressState`; `parseAny(text, ctx: { deck: Deck; activityId: string; sourceId: string })` dispatching on header.
- File lines (tab-separated): `card\t<id>\t<n>\t<ok>\t<streak>\t<box>\t<last base-36>`; `lesson\t<activityId>:<sectionId>`; `depth\t<deckId>\t<n>`. `#` lines are comments.

- [ ] **Step 1:** Failing tests: serialize→parse round-trips a state with 2 cards, 2 lessons, 1 depth; output starts with `#kotoburst-db v2`.
- [ ] **Step 2:** Failing merge tests: for the same card id the record with larger `last` wins, equal `last` → larger `n` wins; lessons union without duplicates; depth takes the max per deck.
- [ ] **Step 3:** Failing legacy test using a literal sample (`#masu-db v1`, then `たべる.pos.f\t3\t2\t1\t2\t1abc`, `のむ.neg.r\t1\t1\t1\t1\t1abd`): result contains cards `conjugation:core:taberu.pos.f` and `conjugation:core:nomu.neg.r` with the same numbers and `last` preserved; lessons include `conjugation:ru-verbs` and `conjugation:u-verbs` (the sections those verbs require) but not `conjugation:irregulars`; `depth['<deck id>']` ≥ index of the furthest imported verb + 1 (covers every imported card).
- [ ] **Step 4:** Failing Review-Focus tests: legacy line `ぼうけんする.pos.f\t1\t1\t1\t1\t1abc` (not in deck) → skipped, `warnings` has one entry mentioning `ぼうけんする`, other lines still imported; v2 text with a garbage line, a line with non-numeric fields, and a box value of `9` → garbage skipped with warnings, box clamped to 5; text with no header → `ProgressParseError`; empty string → `ProgressParseError`.
- [ ] **Step 5:** Run; FAIL. Implement (port `parseDb` clamping from the prototype). Run; PASS. Commit `feat(core): progress file v2 format, merge and legacy import`.

### Task 6: Progress storage (IndexedDB with memory fallback)

**Files:**
- Create: `src/core/store.ts`, `tests/store.test.ts`

**Interfaces:**
- Consumes: `ProgressState`, `emptyProgress`, `serializeProgress`, `parseProgress` (Task 5).
- Produces: `interface ProgressStore { readonly persistent: boolean; load(): Promise<ProgressState>; save(s: ProgressState): Promise<void> }`; `class MemoryStore implements ProgressStore` (`persistent` false); `class IndexedDbStore implements ProgressStore` (database `kotoburst`, one object store `kv`, one record `progress` holding the v2 file text); `openStore(idb?: IDBFactory | undefined): Promise<ProgressStore>` returning `IndexedDbStore`, or `MemoryStore` if `idb` is missing or opening throws.

- [ ] **Step 1:** Failing tests (`import 'fake-indexeddb/auto'`): new `IndexedDbStore` loads `emptyProgress()`; save then load round-trips; a second store instance on the same database sees saved data; `openStore(undefined)` returns a store with `persistent === false` that still round-trips; `openStore` with an `IDBFactory` whose `open` throws also falls back.
- [ ] **Step 2:** Run; FAIL. Implement. Run; PASS. Commit `feat(core): indexeddb progress store with memory fallback`.

### Task 7: Drip, pool, activity contract, mission engine

**Files:**
- Create: `src/core/drip.ts`, `src/core/activity.ts`, `src/core/mission.ts`, `src/core/settings.ts`, `src/activities/conjugation/index.ts`, `tests/drip.test.ts`, `tests/mission.test.ts`, `tests/settings.test.ts`

**Interfaces:**
- Consumes: Tasks 2–6.
- Produces (`drip.ts`): `SOLID_BOX = 3`, `SOLID_RATIO = 0.8`, `DEFAULT_BATCH = 10` (starting values, tunable); `unlockedItems(deck: Deck, activityId: string, depth: number, lessons: readonly string[]): Item[]` (first `depth` items whose `requires` section is completed); `shouldAdvance(items: Item[], isSolid: (itemId: string) => boolean): boolean` (true when `items.length > 0` and ≥ `SOLID_RATIO` of them are solid); `nextDepth(deck: Deck, depth: number): number` (next stage boundary above `depth`, else `depth + DEFAULT_BATCH`, never above `deck.items.length`).
- Produces (`settings.ts`): `interface Settings { fonts: boolean; furigana: boolean; dir: 'fwd' | 'rev'; forms: Record<FormId, boolean> }`; `DEFAULT_SETTINGS` (fonts true, furigana true, dir fwd, only `pos` on); `parseSettings(raw: string | null): Settings` (tolerates null, invalid JSON, partial objects; if no form is enabled, enables `pos`).
- Produces (`activity.ts`): `interface Card { id: string; itemId: string; from: string; to: string; ask: string; sub: string; ruby?: { base: string; reading: string } }`; `interface Activity { id: string; title: string; blurb: string; deckId: string; cardsFor(item: Item, settings: Settings, sourceId: string): Card[]; why(card: Card, item: Item): string }`.
- Produces (`activities/conjugation/index.ts`): `conjugationActivity: Activity` (`id: 'conjugation'`). In `fwd`, `from` = dictionary form, `to` = conjugated, `ask` = `Make it ます` style text from the prototype, `ruby` set when the item has kanji; in `rev` the reverse. `why` = `explainStem`.
- Produces (`mission.ts`): `interface AnswerResult { ok: boolean; card: Card; expected: string; from: string; why: string; record: CardRecord; prevStreak: number; streak: number; depthAdvanced: boolean }`; `class MissionEngine { constructor(o: { activity: Activity; deck: Deck; sourceId: string; settings: Settings; progress: ProgressState; now: () => number; rng: () => number }); next(): Card | null; current(): Card | null; answer(raw: string): AnswerResult; get progress(): ProgressState; get stats(): { n: number; ok: number; streak: number; best: number } }`. `answer` normalizes input, updates the record via `applyAnswer`, and after each answer calls `shouldAdvance` to bump `depth[deck.id]` via `nextDepth`; the next `next()` includes the new items at box 0. `answer` throws if there is no current card or the current card is already answered.

- [ ] **Step 1:** Failing drip tests with a synthetic 30-item deck, `stages: [10, 20, 30]`: only completed-lesson items are unlocked; items beyond `depth` excluded; `shouldAdvance` false at 70% solid, true at 80%, false for an empty list; `nextDepth(deck,10)=20`, `nextDepth(deck,30)=30`, deck without stage boundary above uses `+10` capped.
- [ ] **Step 2:** Failing settings tests: `parseSettings(null)`, `'{bad'`, `'{"forms":{}}'` all yield valid settings with `pos` enabled; saved values survive.
- [ ] **Step 3:** Failing mission tests (injected `now`, seeded `rng`, real conjugation activity and bundled deck): with no lessons completed `next()` returns `null`; with `conjugation:ru-verbs` completed and depth 10, `next()` card ids all start `conjugation:core:` and belong to ru verbs only (`taberu`, `miru`); correct answer `たべます` raises streak, box and `ok`; `タベマス` also correct (normalization); wrong answer resets streak, sets `prevStreak`, `record.box === 0`; two different `rev`-direction cards behave symmetrically; answering twice without `next()` throws; when every pool card is at box ≥ 3 after an answer, `depthAdvanced` is true and `progress.depth[deck.id]` increases (use a deck fixture with a second stage for this); pool of exactly one card keeps returning it without error.
- [ ] **Step 4:** Run; FAIL. Implement. Run; PASS. Commit `feat(core): drip, settings, activity contract and mission engine`.

### Task 8: Feedback numbers and font rotation (pure)

**Files:**
- Create: `src/ui/feedback.ts`, `src/ui/fonts.ts`, `tests/feedback.test.ts`, `tests/fonts.test.ts`

**Interfaces:**
- Produces (`feedback.ts`): `burstCount(streak: number): number` (`min(8 + streak*3, 40)`); `advanceDelayMs(streak: number): number` (`max(500, 1200 - streak*100)`); `stopHoldMs(prevStreak: number): number` (per Global Constraints); `comboLabel(streak: number): string | null` (null below 2; labels from the prototype: Nice, Good, Great, Excellent, Extraordinary, Unbelievable for 2..7+; format `"<label> ×<streak>"`); `meterPercent(streak: number): number` (`min(streak,10)*10`); `shimmerSeconds(streak: number): number` (`max(0.22, 0.6 - streak*0.04)`).
- Produces (`fonts.ts`): `FONTS: readonly { family: string; label: string; generic: 'serif' | 'sans-serif' }[]` (the 10 fonts and labels from the prototype); `pickFont(prevIndex: number | null, rng: () => number): number` (never equals `prevIndex`).

- [ ] **Step 1:** Failing tests with the prototype's values: `burstCount(0)=8`, `(3)=17`, `(20)=40`; `advanceDelayMs(0)=1200`, `(5)=700`, `(10)=500`; `stopHoldMs(0)=1800`, `(8)=2600`, `(20)=2600`; `comboLabel(1)=null`, `(2)='Nice ×2'`, `(7)='Unbelievable ×7'`, `(12)='Unbelievable ×12'`; `meterPercent(3)=30`, `(15)=100`. Fonts: 10 entries, unique families; `pickFont` over 200 random draws with a seeded rng never repeats consecutively.
- [ ] **Step 2:** Run; FAIL. Implement. Run; PASS. Commit `feat(ui): feedback intensity curves and font rotation`.

### Task 9: App shell, hub, settings

**Files:**
- Create: `src/app/router.ts`, `src/app/session.svelte.ts`, `src/hub/Hub.svelte`, `src/hub/Settings.svelte`, `src/ui/theme.css`; Modify: `src/App.svelte`, `src/main.ts`

**Interfaces:**
- Consumes: Tasks 4–7.
- Produces (`router.ts`): hash routes `#/` (hub), `#/briefing/<activityId>`, `#/mission/<activityId>`; `parseRoute(hash: string): { name: 'hub' } | { name: 'briefing' | 'mission'; activityId: string }` (unknown hash → hub); `navigate(path: string): void`.
- Produces (`session.svelte.ts`): a single reactive `session` holding the opened `ProgressStore`, `ProgressState`, `Settings` (persisted under localStorage key `kotoburst-settings`), loaded deck and lessons per activity, and `persistent: boolean`; `markLesson(activityId, sectionId)`, `saveProgress()`, `updateSettings(patch)`.

- [ ] **Step 1:** Failing Vitest for `parseRoute`: `''`→hub, `'#/'`→hub, `'#/mission/conjugation'`→mission+id, `'#/briefing/x/extra'`→hub, `'#/nonsense'`→hub.
- [ ] **Step 2:** Run; FAIL; implement `router.ts`; run; PASS.
- [ ] **Step 3:** Build `session.svelte.ts`, `theme.css` (tokens from the prototype `:root`), and `Hub.svelte`. The hub is the main menu and shows, per activity: title, blurb, lessons completed `n/m`, unlocked-card count, due count, and two actions: **Briefing** and **Mission**. **Mission is disabled** with the line "Finish a briefing section to unlock missions" while the pool is empty. A compact progress summary (cards seen, solid, % correct) sits under the activities. `Settings.svelte` offers: random fonts on/off, furigana on/off, direction, which endings to drill (at least one stays on). If `session.persistent` is false, show a one-line notice: "Progress can't be saved in this browser mode."
- [ ] **Step 4:** `npm run check` (0 errors) and `npm run build` succeed. Run `npm run dev`, open the hub, confirm it renders, Mission is disabled, settings changes survive a reload. Commit `feat(ui): app shell, control hub and settings`.

### Task 10: Briefing room

**Files:**
- Create: `src/briefing/Briefing.svelte`, `src/briefing/Blocks.svelte`; Modify: `src/App.svelte`

**Interfaces:**
- Consumes: `LessonSection`, `Block` (Task 4); `session.markLesson` (Task 9).

- [ ] **Step 1:** `Blocks.svelte` renders `p` (core emphasis), `aside` (dim), `h`, and `table` (horizontally scrollable) blocks. `Briefing.svelte` lists all sections of the activity in order with a contents bar; no timer, no score. Each section has a sentinel at its end; when it scrolls into view (IntersectionObserver) the section is marked completed via `markLesson` and shows a small "done" marker. Completed sections stay readable. A **Go to mission** action appears once at least one section is completed; a back control returns to the hub.
- [ ] **Step 2:** `npm run check` and `npm run build` pass. Run `npm run dev`; open `#/briefing/conjugation`; scroll to the end of `ru-verbs`; reload; the section is still marked done and the hub shows `1/6` lessons with a non-zero unlocked-card count. Commit `feat(ui): conjugation briefing room`.

### Task 11: Mission room, feedback layer, self-hosted fonts, end-to-end test

**Files:**
- Create: `src/mission/Mission.svelte`, `src/ui/Burst.svelte`, `src/ui/fonts.css`, `playwright.config.ts`, `e2e/flow.spec.ts`; Modify: `package.json` (add `@playwright/test`, `@fontsource/*` packages for the 10 fonts, script `e2e`), `src/App.svelte`, `README.md`

**Interfaces:**
- Consumes: `MissionEngine` (Task 7), `feedback.ts` and `fonts.ts` (Task 8), session (Task 9).

- [ ] **Step 1:** Self-host fonts: install the `@fontsource` package for each font (verify each package exists; if one does not, subset the font file into `src/ui/fonts/` instead) and load them only through `fonts.css`. Add a Vitest that reads `index.html`, `src/**` and, when `dist/` exists, `dist/**`, and asserts none contains `fonts.googleapis.com` or `fonts.gstatic.com`.
- [ ] **Step 2:** `Mission.svelte` drives a `MissionEngine`: shows the card (ruby furigana when `settings.furigana`; random font when `settings.fonts` using `pickFont`; font caption as in the prototype), the streak meter (`meterPercent`), an answer input and a Check/Next button; on correct answers shows burst particles (`burstCount`), combo popup (`comboLabel`), shimmer, auto-advance after `advanceDelayMs`; on wrong answers shakes the card, snaps the meter back, shows the from→to diff (`commonPrefixLength`) and `why`, disables Next for `stopHoldMs`, and offers a link to the matching briefing section. Enter submits only when `!event.isComposing`. With `prefers-reduced-motion: reduce` all animation is skipped but timers and state transitions still work. After every answer persist via `session.saveProgress()`. An empty pool redirects to the hub.
- [ ] **Step 3:** Playwright config starts `npm run dev`; `e2e/flow.spec.ts` covers: hub shows Mission disabled on first load; open the briefing, scroll through `ru-verbs`; hub shows Mission enabled; start a mission; the displayed card is a ru verb (たべる or みる); type the correct ます form and Enter; the card shows a correct state and the streak shows 1; type a wrong answer on the next card; the Next button is disabled, then enabled after `stopHoldMs`; reload and confirm the hub's "cards seen" count is 2. Add one e2e case that dispatches a composition-in-progress Enter (`isComposing: true`) and asserts no answer is recorded.
- [ ] **Step 4:** Run `npm test`, `npm run check`, `npm run build`, `npm run e2e`; all pass. Update README with the e2e command and how to add a verb (edit `content/conjugation/verbs.json`; the validator test tells you if it's malformed). Commit `feat: mission room with feedback layer, self-hosted fonts and e2e flow`.

---

## Self-review

- **Spec coverage:** hub (T9), briefing (T10), mission with prototype mechanics (T7, T8, T11), drip (T7), lesson gating (T7), content-source interface and no hardcoded data (T4), v2 file + legacy import + namespaced ids (T5), IndexedDB behind an interface (T6), random fonts / furigana / settings (T8, T9, T11), self-hosted fonts (T11), reduced motion (T11), tests-first throughout. Deliberately deferred and listed above: core deck beyond 10 verbs, kanji, export/import UI, PWA, deploy, Anki.
- **Type consistency:** `Card`, `Item`, `Deck`, `ProgressState`, `CardRecord`, `Settings`, `MissionEngine`, `AnswerResult` are each defined once and referenced by name afterwards.
- **Proportion:** plan states decisions (signatures, values, test assertions) and leaves bodies to the implementer.
