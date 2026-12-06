# App switch to the lexicon-backed core (L2b) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The running app uses `content/lexicon/core.json`, progress is written as v3, and existing progress is migrated once with a backup.

**Architecture:** `buildAppSource` (lexicon source over the bundled core lexicon and stored ones) replaces the bundled deck source in `Session`; the progress stores gain a migration hook and always write v3, backing up the first replaced v2 text.

**Tech Stack:** TypeScript, Svelte 5, vitest, fake-indexeddb, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-06-app-switch-design.md`.

## Global Constraints

- `src/core/**` has no Svelte, `document` or `window`. Tests first.
- Stored progress key `progress`, backup key `progress.v2-backup` (first replaced v2 text only), database `kotoburst` version 2, stores `kv` and `lexicons`.
- Progress is always written as v3 from this release; `serializeProgress(s)` keeps defaulting to 2 for callers outside the stores.
- Deck id `conjugation-lexicon`; migration deck map `<activity>-core` -> `<activity>-lexicon`; card scope `''`.
- `verbs.json`, `bundledSource.deck` and `importLegacyV1` stay.
- The 45 existing e2e tests must pass; any needed change is ledgered as a ruling with the reason.
- Commits: one unit each, Conventional Commits subject under ~70 chars, no body, trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never push.

## Review Focus

- A stored v2 text rewritten twice, or by two tabs at once, ends as one v3 state and one backup (Task 2).
- A card with no legacy match survives, is warned about once, and is not dropped (Task 2, 3).
- A corrupt stored progress text still goes to `progress.corrupt` and the app starts empty (Task 2).
- A stored lexicon that fails to load never blocks the app (Task 3).
- Rolling forward twice (reload after migration) changes nothing (Task 4).

---

### Task 1: The app source

**Files:** Modify `src/content/bundled.ts`, `src/activities/conjugation/index.ts`, `src/core/content.ts`, `src/core/lexicon-source.ts`; create `src/content/app-source.ts`, `tests/app-source.test.ts`.

**Interfaces:**
- Consumes: `lexiconSource`, `conjugationItems`, `parseLexicon`, `MigrationMaps`.
- Produces: `bundledLexicon(): Promise<Lexicon>` in `bundled.ts` (core.json validated with the bundled section ids); `ContentSource.migration?: MigrationMaps`; `lexiconSource(...)` also returns `migration` (`legacy` from the index, `decks` `{ '<activity>-core': '<activity>-lexicon' }` for every builder key); `buildAppSource(o?: { lexicons?: readonly Lexicon[]; skipped?: readonly { id: string; reason: string }[]; core?: Lexicon }): Promise<ContentSource & { warnings(): string[] }>` in `app-source.ts` (core defaults to `bundledLexicon()`).

- [ ] **Step 1: Failing tests** in `tests/app-source.test.ts`: `buildAppSource()` gives a deck with id `conjugation-lexicon`, 100 items, `stages` `[10,20,...,100]`, whose first ten readings equal the bundled deck's; `source.cardScope === ''`; `source.migration.legacy.get('core:taberu') === 'jm1358280'` and `migration.decks` maps `conjugation-core` to `conjugation-lexicon`; a stored extra lexicon (inline, source `demo`, one new verb with `requires.conjugation: 'u-verbs'` and a `pos:v5u` tag) makes 101 items with the new verb last and stages ending `…, 100, 101`; passing a `core` whose words are all left out rejects with `no conjugation items`; `skipped` entries appear in `warnings()`; `conjugationActivity.deckId === 'conjugation-lexicon'`.
- [ ] **Step 2: Run** `npx vitest run tests/app-source.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** the interfaces above (import `core.json` with Vite's JSON import; `bundledLexicon` parses with `{ sections: { conjugation: <lesson ids> } }`).
- [ ] **Step 4: Run** `npm test && npm run check`; expect pass, 0 type errors.
- [ ] **Step 5: Commit** `feat(content): build the app source from the bundled core lexicon`.

### Task 2: Stores migrate and write v3

**Files:** Modify `src/core/store.ts`, `tests/store.test.ts` (and `tests/lexicon-store.test.ts` if it asserts v2 text).

**Interfaces:**
- Produces: `ProgressStore.setMigration?(fn: (s: ProgressState) => ProgressState): void`; `MemoryStore` and `IndexedDbStore` implement it; `load` returns the migrated state and, when the stored text is a v2 file and a migration is set, rewrites it as v3 (through `save`); `save` migrates the stored state before merging, serializes v3, and in the same transaction stores the replaced v2 text under `progress.v2-backup` unless that key exists. `IndexedDbStore.readRaw(key)` stays public for tests.

- [ ] **Step 1: Failing tests** (IndexedDB via fake-indexeddb, plus memory where it applies), with migration `fn` = `migrateToV3` using `legacy {'core:taberu' -> 'jm1358280'}` and `decks {'conjugation-core': 'conjugation-lexicon'}`: a stored v2 text with `conjugation:core:taberu.pos.f`, one lesson and `depth conjugation-core 10` loads as the v3 ids with depth under `conjugation-lexicon`; after that load `readRaw('progress')` starts with `#kotoburst-db v3` and has no `conjugation:core:` line; `readRaw('progress.v2-backup')` equals the original v2 text; loading again leaves the text and the backup unchanged; a second backup attempt with a different v2 text does not overwrite the first; two stores loading the same v2 database concurrently (`Promise.all`) end with one v3 state equal to the migrated one; saving new state from a store holding legacy text merges into the migrated stored state (a stale tab's answer on a legacy id is kept under the word id); a card with no legacy match stays in the stored v3 text; without `setMigration` a v2 file loads unchanged and is not rewritten; a corrupt stored text still goes to `progress.corrupt` and loads empty; `MemoryStore` save/load round-trips as v3 with the migration applied to what it saved.
- [ ] **Step 2: Run** `npx vitest run tests/store.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** as specified; `save` uses `serializeProgress(next, 3)`; the backup check happens inside the existing single `save` transaction.
- [ ] **Step 4: Run** `npm test`; expect all pass (fix existing assertions that expect a v2 header only if they test the stores).
- [ ] **Step 5: Commit** `feat(store): migrate progress to v3 and keep a v2 backup`.

### Task 3: Session uses the app source

**Files:** Modify `src/app/session.svelte.ts`, `tests/session.test.ts`.

**Interfaces:**
- Produces: `Session.init(o)` default behaviour per the spec's order; `o.source` still overrides (tests); `ProgressStore` hook set via `store.setMigration?.(...)` before `load`; the same migration applied to the loaded state in `Session`; migration warnings pushed once each to `Session.warnings`; stored lexicons from `store.loadAll?.()` (failure becomes a warning).

- [ ] **Step 1: Failing tests** in `tests/session.test.ts` with a fake-indexeddb store pre-filled with a v2 text (cards on `conjugation:core:taberu.pos.f` and `conjugation:core:nomu.neg.r`, lessons `ru-verbs`, `u-verbs`, depth `conjugation-core` 10): after `init()` with defaults, `decks.conjugation.id` is `conjugation-lexicon`, 100 items, `sourceId === ''`, progress has `conjugation:jm1358280.pos.f` and the nomu card under its word id, `status(conjugationActivity).poolItems` is unchanged for the same lessons (ten items unlocked by those lessons), `warnings` is empty, and the stored text is v3; a stored v2 card `conjugation:core:ghost.pos.f` is kept and gives exactly one warning mentioning it; a store whose `loadAll` throws gives a warning and the app still loads; a store whose `loadAll` returns a skipped lexicon shows it in `warnings`; a plain fake `ProgressStore` without the hook still migrates what it loaded; `init({ source })` with the old bundled source behaves as before (existing tests).
- [ ] **Step 2: Run** `npx vitest run tests/session.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** in `Session.init`; build errors from `buildAppSource` become `this.error` through the existing catch.
- [ ] **Step 4: Run** `npm test && npm run check && npm run build`; expect pass.
- [ ] **Step 5: Commit** `feat(session): load content from the lexicon and migrate progress`.

### Task 4: End to end

**Files:** Modify `e2e/flow.spec.ts` (new test; changes to existing ones only if needed, each ledgered).

- [ ] **Step 1: Failing test** `an existing v2 progress file is migrated to v3 once and keeps its progress`: open `/`, delete the `kotoburst` database from the page, recreate it at version 1 with a `kv` store holding a v2 text (`card taberu pos f` on `conjugation:core:taberu.pos.f`, `lesson conjugation:ru-verbs`, `depth conjugation-core 10`), reload; wait until the stored `progress` contains `conjugation:jm1358280.pos.f` (extend `waitSaved` or reuse it); assert the stored text starts with `#kotoburst-db v3` and has no `conjugation:core:`; assert `progress.v2-backup` equals the seeded text; assert `/#/briefing/conjugation` shows section `ru-verbs` with `data-done="true"`; reload once more and assert the stored text is byte-identical.
- [ ] **Step 2: Run** `npx playwright test -g "migrated to v3"`; expect FAIL before Tasks 1-3 are in (it is written last but must be seen failing: stash or run against `main` build) — if the earlier tasks already make it pass, note that in the ledger and confirm the test fails when the migration hook is disabled (temporarily skip `setMigration`, run, restore).
- [ ] **Step 3: Run the whole suite** `npm run e2e`; expect 46 passing. For any failing existing test, find the cause (deck size, meanings, ids), change the test minimally, and ledger a `Ruling:` with the reason.
- [ ] **Step 4: Run** `npm test && npm run check && npm run build`; expect all green.
- [ ] **Step 5: Commit** `test(e2e): cover the progress migration to v3`.

### Task 5: Docs

**Files:** `docs/backlog.md`, the L2 spec hand-off line, the L2b spec status.

- [ ] **Step 1:** Backlog: mark L2b **Done** (branch, spec, what shipped: 100 verbs, v3, backup key), note E1 must run `migrateToV3` on an imported v2 backup, note `verbs.json` is now test-only and its removal is cleanup, and set "Current epic" text if it still points at L1 only. L2b spec status: built.
- [ ] **Step 2: Run** `npm test && npm run test:mining && npm run check && npm run build && npm run e2e`; expect all green.
- [ ] **Step 3: Commit** `docs: mark L2b done`.

## After the tasks

One Opus review of the whole branch (`git diff main...l2b-app-switch`), one fix pass, then wait for the owner before merging to `main` locally. Never push.
