# Lexicon storage and lexicon-backed source (L2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store lexicons on the device, index them, and offer a `ContentSource` whose decks come from them, with source-independent progress (v3) and a legacy-id migration, without changing what the running app does.

**Architecture:** Validated lexicon text lives in a new IndexedDB object store (memory fallback); an in-memory quad index is rebuilt at load; a `lexiconSource` builds one merged deck per activity through an activity-registered builder. Progress v3 and the migration are pure functions that stay unused by the app until the switch ticket (after M1).

**Tech Stack:** TypeScript, Svelte 5 (Session only), vitest, fake-indexeddb.

**Spec:** `docs/superpowers/specs/2026-12-06-lexicon-storage-source-design.md` (and `2026-12-05-lexicon-format-design.md`).

## Global Constraints

- `src/core/**` must not import Svelte or touch `document`/`window`.
- Tests first: each behaviour change starts with a failing test, run and seen failing.
- The running app is unchanged: `main.ts` still uses `bundledSource`, progress still serialises as v2. 388 unit tests and 45 e2e tests stay green (only signatures that move may change tests).
- `IndexedDbStore.save` keeps its single-transaction merge.
- Database name `kotoburst`, version 2; stores `kv` and `lexicons`.
- Lexicon-backed deck id is `<activityId>-lexicon`; card scope `''` gives `conjugation:<itemId>.<form>.<dir>`.
- Interim stages: every 10 items plus the last (`[10, 20, 25]`); interim order: source load order, `meta.rank`, file order, first position kept.
- Commits: one unit each, Conventional Commits subject under ~70 chars, no body unless the why is non-obvious, trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never push.

## Review Focus

- A stored lexicon that no longer validates: skipped and reported, app still loads (Task 5, 8).
- Same word in two sources: one deck item, core's data wins (Task 4, 6).
- Zero eligible items for an activity: a clear error, not an empty deck crash (Task 7).
- Migration: two legacy ids landing on one word, a card id with no legacy match, running it twice (Task 3).
- Equal revision twice and a lower revision: no write, no throw / refused (Task 5).

---

### Task 1: Card id helper and `cardScope`

**Files:**
- Create: `src/core/card-id.ts`, `tests/card-id.test.ts`
- Modify: `src/core/content.ts` (ContentSource), `src/activities/conjugation/index.ts`, `src/core/progress-file.ts` (importLegacyV1 line 114)

**Interfaces:**
- Produces: `cardId(activityId: string, scope: string, itemId: string, form: string, dir: 'f' | 'r'): string`; `ContentSource.cardScope?: string` and `ContentSource.warnings?(): string[]`.

- [ ] **Step 1: Failing tests** in `tests/card-id.test.ts`: `cardId('conjugation','core','taberu','pos','f') === 'conjugation:core:taberu.pos.f'`; `cardId('conjugation','', 'jm1358280','neg','r') === 'conjugation:jm1358280.neg.r'`; `conjugationActivity.cardsFor(item, DEFAULT_SETTINGS, '')[0].id` has no scope segment.
- [ ] **Step 2: Run** `npx vitest run tests/card-id.test.ts`; expect FAIL (module missing).
- [ ] **Step 3: Implement** `cardId` in `src/core/card-id.ts`; use it in `conjugation/index.ts` and `importLegacyV1`; add the two optional members to `ContentSource` with a doc line each (empty scope = source-independent v3 ids).
- [ ] **Step 4: Run** `npm test`; expect all pass (388 + new).
- [ ] **Step 5: Commit** `refactor(core): build card ids in one helper`.

### Task 2: Progress file v3

**Files:** Modify `src/core/progress-file.ts`, `tests/progress-file.test.ts`.

**Interfaces:**
- Produces: `V3_HEADER = '#kotoburst-db v3'`; `serializeProgress(s, version: 2 | 3 = 2)`; `parseProgress` accepts v2 and v3 headers (same line grammar); `parseAny` dispatches v1/v2/v3; `ctx.sourceId === ''` gives v3 card ids in `importLegacyV1`.

- [ ] **Step 1: Failing tests:** `serializeProgress(s)` still starts with the v2 header; `serializeProgress(s, 3)` starts with `#kotoburst-db v3` and `parseProgress` of it equals `s`; `parseAny` of a v3 text returns the state; `importLegacyV1(legacy, deck, 'conjugation', '')` yields ids like `conjugation:taberu.pos.f` (the v1 fixture used by the existing tests).
- [ ] **Step 2: Run** `npx vitest run tests/progress-file.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** the header constant and the two parameters; one header check function shared by parse and parseAny.
- [ ] **Step 4: Run** the file's tests; expect PASS.
- [ ] **Step 5: Commit** `feat(progress): read and write progress file v3`.

### Task 3: `migrateToV3`

**Files:** Modify `src/core/progress-file.ts`, `tests/progress-file.test.ts`.

**Interfaces:**
- Produces: `interface MigrationMaps { legacy: ReadonlyMap<string, string>; decks: Readonly<Record<string, string>> }` and `migrateToV3(s: ProgressState, m: MigrationMaps): { state: ProgressState; warnings: string[] }`. `legacy` keys are `<source>:<oldItemId>` (`core:taberu`), values word ids.

- [ ] **Step 1: Failing tests** (maps: `core:taberu -> jm1`, `core:miru -> jm2`, decks `{ 'conjugation-core': 'conjugation-lexicon' }`):
  - `conjugation:core:taberu.pos.f` becomes `conjugation:jm1.pos.f`, record unchanged; lessons untouched; `depth['conjugation-core']: 10` becomes `depth['conjugation-lexicon']: 10`.
  - Two old ids mapping to one word (`core:a`, `core:b` -> `jm1`) keep the record with the newer `last`.
  - `conjugation:core:unknown.pos.f` is kept as is and produces one warning naming it.
  - A card id already in v3 form (`conjugation:jm1.pos.f`) is kept, no warning; running the migration on its own output returns an equal state and no warnings.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement.** Card id shape `<activity>:<middle>.<form>.<dir>`: the middle containing `:` is legacy and looked up in `legacy`; otherwise it is already v3. Reuse `putCard` for collisions; deck keys merge with max.
- [ ] **Step 4: Run** the file's tests; expect PASS.
- [ ] **Step 5: Commit** `feat(progress): migrate card ids through legacyIds`.

### Task 4: Lexicon index

**Files:** Create `src/core/lexicon-index.ts`, `tests/lexicon-index.test.ts`.

**Interfaces:**
- Consumes: `Lexicon`, `Quad`, `QuadObject`, `Kind`, `LexLink`, `LINK_TYPES`, `toQuads` from `lexicon.ts`.
- Produces:
```ts
interface Unresolved { source: string; link: LexLink; reason: string }
interface LexiconIndex {
  readonly sources: string[];                       // load order
  readonly unresolved: Unresolved[];
  readonly legacy: ReadonlyMap<string, string>;     // 'core:taberu' -> word id
  kind(id: string): Kind | undefined;
  ids(kind: Kind): string[];                        // interim order, each id once
  value(id: string, pred: string): QuadObject | undefined;  // first source wins
  all(id: string, pred: string): QuadObject[];      // union, deduplicated
  withTag(tag: string): string[];
  linksFrom(type: string, id: string): string[];
  linksTo(type: string, id: string): string[];
}
function buildIndex(lexicons: readonly Lexicon[]): LexiconIndex
```

- [ ] **Step 1: Failing tests** built from `core-verbs.json`, `anki-like.json`, `full.json` and small inline lexicons: `ids('word')` order follows source order then `meta.rank` then file order; a word in two sources appears once and `value(id,'reading')` is the first source's; `all(id,'gloss')` is the union; `withTag('pos:v1')`; `linksFrom('word-sentence', id)` keeps array order and `linksTo` reverses it; an `anki-like` link to a `jm…` word that no loaded lexicon defines is in `unresolved` and absent from `linksFrom`, and loading a lexicon that defines it removes it from `unresolved`; a link whose other-source id resolves to the wrong kind is unresolved with a reason naming both kinds; `legacy.get('core:taberu')` returns the word id.
- [ ] **Step 2: Run** `npx vitest run tests/lexicon-index.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** `buildIndex` with `Map`-based indexes over `toQuads`. An endpoint resolves only when some loaded lexicon defines it; its kind is the defining entity's kind.
- [ ] **Step 4: Run**; expect PASS.
- [ ] **Step 5: Commit** `feat(lexicon): in-memory quad index with link resolution`.

### Task 5: Lexicon storage, database v2

**Files:** Modify `src/core/store.ts`; create `tests/lexicon-store.test.ts`.

**Interfaces:**
- Consumes: `parseLexicon`, `Lexicon`, `LexiconContext`.
- Produces:
```ts
class RevisionError extends Error {}
interface LexiconStore {
  list(): Promise<{ id: string; revision: number }[]>;
  loadAll(): Promise<{ lexicons: Lexicon[]; skipped: { id: string; reason: string }[] }>;
  put(text: string, o?: { ctx?: LexiconContext; allowDowngrade?: boolean; reserved?: readonly string[] }): Promise<'added' | 'replaced' | 'unchanged'>;
  remove(sourceId: string): Promise<boolean>;
}
type Store = ProgressStore & LexiconStore;   // MemoryStore, IndexedDbStore implement it; openStore returns Promise<Store>
```
`reserved` defaults to `['core']`; `loadAll` returns lexicons in first-import order.

- [ ] **Step 1: Failing tests** in `tests/lexicon-store.test.ts`, one `describe.each` over a memory store and an `IDBFactory` store:
  - `put` of `core-verbs`-shaped text with source `demo` returns `'added'`; `loadAll` returns it; same revision again returns `'unchanged'`; revision 2 returns `'replaced'` and `loadAll` shows the new words only; revision 1 after 2 throws `RevisionError` unless `allowDowngrade`.
  - `put` of invalid text throws the validator's `path: reason` and leaves the stored lexicon as it was; `put` with source `core` is refused.
  - `remove('demo')` returns true then false; it leaves a saved progress state byte-for-byte equal (`load()` before and after).
  - A stored text that no longer validates (write garbage through `writeRaw`-style access to the object store / the Map) is in `skipped` with its id, and the others still load.
  - IDB only: a database created at version 1 holding progress (open `idb.open('kotoburst', 1)` manually, create `kv`, put the progress text under key `progress`) opens through `openStore`, still loads that progress, and supports `put`. Two `put`s of the same new source in parallel: exactly one `'added'`, the other `'unchanged'`.
- [ ] **Step 2: Run** `npx vitest run tests/lexicon-store.test.ts`; expect FAIL.
- [ ] **Step 3: Implement.** Open version 2; `onupgradeneeded(e)` creates `kv` when `e.oldVersion < 1` and `lexicons` when `< 2`; `db.onversionchange = () => db.close()`. Value stored `{ revision, text, order }` with `order` a monotonically increasing integer (max + 1). `put` validates first, then reads and writes in one `readwrite` transaction. `MemoryStore` mirrors the rules on a `Map`.
- [ ] **Step 4: Run** `npm test`; expect all pass.
- [ ] **Step 5: Commit** `feat(store): save lexicons in IndexedDB, database v2`.

### Task 6: Conjugation items from lexicon words

**Files:** Create `src/activities/conjugation/lexicon.ts`, `tests/conjugation-lexicon.test.ts`.

**Interfaces:**
- Consumes: `LexiconIndex`, `Item`, `Group`.
- Produces: `groupFromPos(pos: readonly string[]): Group | 'conflict' | undefined` (`v1` -> ru, `v5*` -> u, `vk`/`vs-i` -> irr); `conjugationItems(index: LexiconIndex, sections: readonly string[]): { items: Item[]; leftOut: { id: string; reason: string }[] }`.

- [ ] **Step 1: Failing tests:** over `buildIndex([core-verbs])` with the bundled section ids, `items` has ten entries in the bundled deck's order of `reading`, `kanji` (`''` when no `written`), `group`, `requires`, and non-empty `meaning`; `groupFromPos(['v5k-s'])` and `['v5r-i']` are `'u'`, `['vs']` is `undefined`, `['v1','v5u']` is `'conflict'`; inline lexicons give a `leftOut` reason for a word with no group, with conflicting tags, with no `requires.conjugation`, and with an unknown section; a word shared by two sources yields one item from the first.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement.** `meaning` is the first two glosses joined by `, `; `kanji` is `written ?? ''`; item `id` is the word id; iterate `index.ids('word')`.
- [ ] **Step 4: Run**; expect PASS.
- [ ] **Step 5: Commit** `feat(conjugation): build items from lexicon words`.

### Task 7: `lexiconSource`

**Files:** Create `src/core/lexicon-source.ts`, `tests/lexicon-source.test.ts`.

**Interfaces:**
- Consumes: `buildIndex`, `ContentSource`, `Deck`, `validateDeck`, `conjugationItems` (in tests).
- Produces:
```ts
type DeckBuilder = (index: LexiconIndex, sections: readonly string[]) => { items: Item[]; leftOut: { id: string; reason: string }[] };
function interimStages(n: number): number[]            // 25 -> [10, 20, 25]; 10 -> [10]; 3 -> [3]
function lexiconSource(o: { bundled: ContentSource; lexicons: readonly Lexicon[]; builders: Record<string, DeckBuilder>; skipped?: { id: string; reason: string }[] }):
  ContentSource & { cardScope: ''; warnings(): string[] }
```
`deck(a)` returns id `${a}-lexicon`, validated with the bundled section ids; `lessons`/`insights` delegate to `bundled`; `warnings()` lists skipped files, unresolved links and left-out words, one line each, after the first `deck()` call.

- [ ] **Step 1: Failing tests:** `interimStages` cases above; with `[core-verbs]` the deck has id `conjugation-lexicon`, ten items, `stages` `[10]`, and passes `validateDeck`; adding a second inline lexicon with 15 more eligible verbs gives `[10, 20, 25]` and the core ten first; a left-out word and an unresolved link and a `skipped` entry each appear in `warnings()`; lexicons with no eligible verbs make `deck('conjugation')` reject with a message containing `no conjugation items`; an activity without a builder rejects naming the activity.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** as specified.
- [ ] **Step 4: Run**; expect PASS.
- [ ] **Step 5: Commit** `feat(lexicon): lexicon-backed ContentSource`.

### Task 8: Session scope, warnings and T5

**Files:** Modify `src/app/session.svelte.ts`; extend `tests/session.test.ts` and `tests/content.test.ts`.

**Interfaces:**
- Consumes: `ContentSource.cardScope`, `warnings`, `lexiconSource`.
- Produces: `Session.warnings: string[]` (state); `Session.sourceId` becomes a plain assignable field set in `init` to `source.cardScope ?? source.id`.

- [ ] **Step 1: Failing tests** in `tests/session.test.ts`: a source with `insights` that throws gives `ready`, `error === null`, `warnings` containing the message, deck and lessons loaded, `insights.conjugation` empty; a source without `insights` loads with empty insights and no warning; a source whose `deck` throws still sets `error`; `init({ source: lexiconSource({ bundled: bundledSource, lexicons: [core-verbs fixture], builders: { conjugation: conjugationItems } }) })` gives `sourceId === ''`, `decks.conjugation.id === 'conjugation-lexicon'`, `status(conjugationActivity).poolCards` equal to the bundled source's after completing the same lessons, and `warnings` from the source. In `tests/content.test.ts`: the T5 test for a source without `insights` (T5 in the backlog).
- [ ] **Step 2: Run** `npx vitest run tests/session.test.ts tests/content.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** in `Session.init`: deck and lessons errors stay fatal; the insights call is wrapped separately and degrades to `[]` with a warning; append `source.warnings?.()` after loading. The interim order and stage rules carry a code comment pointing at L3 (in `lexicon-index.ts` and `interimStages`).
- [ ] **Step 4: Run** `npm test`; expect all pass.
- [ ] **Step 5: Commit** `feat(session): warn instead of block on bad insights`.

### Task 9: Docs and verification

**Files:** Modify `docs/backlog.md` (L2 row done; T5 decided; a new row "L2b App switch to the lexicon-backed core: load `content/lexicon/core.json`, run `migrateToV3` once, write v3. Needs L2 and M1."; suggested order), the L2 spec status line (approved, built) and the L1 spec hand-off line if wording changed.

- [ ] **Step 1:** Edit the docs as above.
- [ ] **Step 2: Run** `npm test && npm run check && npm run build && npm run e2e`; expect 0 failures, 0 type errors, build OK, 45 e2e passing (counts of unit tests will have grown).
- [ ] **Step 3: Commit** `docs: mark L2 done and record hand-offs`.

## After the tasks

One Opus review of the whole branch (`git diff main...l2-lexicon-storage`), one fix pass, then wait for the owner before merging to `main` locally. Never push.
