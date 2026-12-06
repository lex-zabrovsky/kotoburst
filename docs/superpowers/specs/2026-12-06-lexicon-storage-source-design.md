# Lexicon storage and the lexicon-backed source (L2): design

Status: approved and built (branch `l2-lexicon-storage`). Date: 2026-12-06. Ticket: L2 in `docs/backlog.md`. Builds on `2026-12-05-lexicon-format-design.md`.
Items marked **[call]** are the writer's decisions, not agreed in conversation. Everything else was stated or approved by the owner.

## Intent and why

Imported and mined lexicons (epics M and I) need somewhere to live on the device, and the missions need to keep working from a `Deck` without knowing where it came from. L2 builds the **machinery**: store lexicons, index them, and offer a `ContentSource` whose decks come from the index. Progress becomes source-independent (v3), so one word from two sources is one record.

## Decided with the owner

- **L2 ships the machinery only.** The running app keeps reading `content/conjugation/verbs.json` and writing progress v2. The switch to the lexicon-backed `core` waits for M1's real JMdict ids, so the one-time legacy migration runs once, against real ids. (The placeholder ids `jm9000001..10` would otherwise be baked into everyone's progress.)
- Storage is a new `lexicons` object store (database v2). **[Picked from two options.]**

## Goals

1. Save, replace and remove a lexicon by source id, in IndexedDB with a memory fallback, atomically.
2. Enforce the `revision` rule and report unresolved external links.
3. Build the quad index from stored lexicons; provide a `ContentSource` that hands `Session` and `Mission` the same `Deck` shape.
4. Progress file v3 (`conjugation:<wordId>.<form>.<dir>`), v2 and v1 import still working, and a pure one-time migration through `legacyIds`.
5. Decide T5 and record it.
6. Prove it end to end in tests with `core-verbs.json` and `anki-like.json`, without touching what the app does.

## Non-goals

Switching the app (after M1), sequencing and tag precedence (L3), a general query API (L4), mining, Anki parsing, media bytes, import UI. Lessons, insights and stages in lexicon files stay out (L1).

## Anti-goals

- A removed or replaced source that changes or loses progress.
- A broken imported file that blocks the app.
- A second migration of progress when M1's ids arrive.

## Constraints

`src/core/**` has no Svelte, `document` or `window`. Tests first. Progress `save` keeps its single-transaction merge. No change to slices 1-4 behaviour; the 388 unit and 45 e2e tests stay green, unchanged except where a signature moves.

## Approaches

| | Shape | Trade-off |
|---|---|---|
| **A (chosen)** | New object store `lexicons`, key = source id, value `{ revision, text }` | Replace and remove are one transaction; progress code untouched. Needs a database version bump and an `onupgradeneeded` path from v1. |
| B | More keys in the existing `kv` store | No bump, but text, revision and the source list are separate keys, so a replace is not atomic and the revision rule cannot be enforced across tabs. |

Considered and dropped: storing the parsed quads (large, and it would have to be migrated on every format change; storing the validated text and rebuilding the index at load is simpler and always current).

## Storage

`LexiconStore` interface, next to `ProgressStore` in `src/core/store.ts`:

```ts
interface LexiconStore {
  list(): Promise<{ id: string; revision: number }[]>;
  loadAll(): Promise<{ lexicons: Lexicon[]; skipped: { id: string; reason: string }[] }>;
  put(text: string, o?: { ctx?: LexiconContext; allowDowngrade?: boolean }): Promise<'added' | 'replaced' | 'unchanged'>;
  remove(sourceId: string): Promise<boolean>;
}
```

- `put` validates with `parseLexicon` **first**; on failure the stored one is untouched. In one transaction it compares revisions: greater replaces, equal returns `unchanged` and writes nothing, lower throws `RevisionError` unless `allowDowngrade` (the confirmation is I3's UI). A source id that is bundled (`core`) is refused: bundled sources are not stored.
- `remove` deletes the record only. It never reads or writes progress. A test saves progress, removes a source, and compares.
- `loadAll` re-parses every stored text (so a format change never serves stale data). A text that no longer validates is **skipped and reported**, never thrown.
- `IndexedDbStore` implements both interfaces; `MemoryStore` too (a `Map`). `openStore` returns `ProgressStore & LexiconStore`; `Session.init` keeps accepting a plain `ProgressStore` (lexicon features are simply absent).
- Database v2: `onupgradeneeded` creates `kv` when `oldVersion < 1` and `lexicons` when `oldVersion < 2`, leaving `kv` data alone. `onversionchange` closes the connection so a tab on this build cannot block an upgrade. A tab on an older build never closes, so `onblocked` makes `openStore` fall back to memory (the not-persistent banner) instead of hanging; a connection that opens late is closed. **[call]**

## Index

`src/core/lexicon-index.ts`, pure. Built from an ordered list of lexicons (bundled first, then stored in import order):

- Quads from `toQuads`, indexed by subject, by kind, by tag and by link type in both directions. Merging is the union; scalar fields take the first source in order (core wins) until L3's precedence.
- **Link resolution.** An endpoint resolves when some loaded lexicon defines it. Unresolved links (target not loaded) and kind mismatches (the id of another source resolves to the wrong kind) are **left out of the index and reported** as `{ source, link, reason }`. Loading the missing source later resolves them, since the index is rebuilt at load. **[call]**
- `legacyIds` map (`core:taberu` -> word id) for the migration.

## The source

`lexiconSource({ bundled, index, builders })` returns a `ContentSource` plus a `report` (skipped files, unresolved links, words left out of decks).

- **Lessons and insights** come from the bundled source, unchanged: imported files define none.
- **Decks are built per activity by a builder** registered by the activity, so core knows nothing about verbs. The conjugation builder (`src/activities/conjugation/lexicon.ts`, an adapter L4 will generalize) turns a word into an `Item`:
  - `id` = word id, `reading`, `kanji` = `written ?? ''`, `meaning` = first two glosses joined by `, `, `requires` = `requires.conjugation`.
  - `group` from `pos:` tags (`v1`/`v1-s` -> ru, `v5` codes -> u except `v5aru` and `v5uru`, whose ます forms are irregular (なさいます), `vk`/`vs-i` -> irr). **A word with no group, or tags that disagree, or no `requires` for the activity, is left out and listed in the report** (never guessed). Group and meaning come from the first source that states them, so a later import cannot change or remove a word the first source describes. **[call]**
- **One merged deck per activity**, id `<activityId>-lexicon` (`conjugation-lexicon`), so it cannot collide with the bundled `conjugation-core`. All sources feed it; progress is word-keyed, so adding or removing a source changes the pool, not any card id. **[call]**
- **Interim order (until L3):** sources in load order (bundled first), then `meta.rank`, then file order; a word seen in two sources keeps its first position. **Interim stages:** every 10 items and the end, e.g. `[10, 20, 25]`, which equals today's `[10]` for ten verbs. Both are documented in code as L3's to replace. **[call]**
- **Card scope.** `ContentSource` gains an optional `cardScope`. Bundled keeps `core`; the lexicon source uses `''`, and `conjugationActivity.cardsFor` builds `conjugation:<itemId>.<form>.<dir>` when the scope is empty (and `conjugation:<scope>:<itemId>…` otherwise). `Session` reads `source.cardScope ?? source.id`. One shared helper builds card ids, also used by the progress importers. **[call]**

## Progress v3 and the migration

- Header `#kotoburst-db v3`; the line grammar is v2's. `parseProgress` reads v2 and v3. `serializeProgress(s, version = 2)` still writes v2 by default, so the live app is unchanged; the switch ticket turns v3 on.
- `importLegacyV1` and `parseAny` take `scope` (`''` gives v3 ids), the same helper as the activity.
- `migrateToV3(state, legacyMap, deckMap)` is pure: card id `conjugation:core:taberu.pos.f` -> `conjugation:<wordId>.pos.f` via `legacyIds`; when two records land on one id, the newer wins (the same `newer` rule as merge); `depth` keys map `conjugation-core` -> `conjugation-lexicon` (values are item counts, and the legacy ten come first, so they carry over); lesson keys need no change. A card id with no legacy match is **kept unchanged and listed as a warning**, never dropped. It is idempotent: running it on migrated state changes nothing.
- Tests migrate against `core-verbs.json` (placeholder ids): good enough for the mechanism. The app switch re-runs the same test against M1's real data.

## T5 (decision)

An invalid file must not take the app down unless the app cannot work without it. So:

- **Bundled deck or lessons invalid:** block (error screen), as now. It is our own data and a bug.
- **Bundled insights invalid:** degrade to no insights, with a visible warning. Insights are general rules above the briefing, not gating. (Today this blocks everything.)
- **A stored or imported lexicon invalid or unloadable:** skipped, reported, never blocking.
- Warnings land in a new `Session.warnings: string[]`; the UI for them is I3's. A unit test covers a source without `insights` and one whose insights throw.

## Validation of requires

Words' `requires.conjugation` are checked against the bundled lesson ids both at `put` time (via `ctx.sections`) and when decks are built (a stored file may predate a lesson rename; a bad one is left out and reported).

## Tests

`tests/lexicon-store.test.ts` (put/replace/equal/lower/refuse-bundled, atomicity on a failed put, remove leaves progress alone, v1 to v2 upgrade keeps progress, a corrupt stored text is skipped), `tests/lexicon-index.test.ts` (union, scalar precedence, unresolved and wrong-kind links, remove source), `tests/lexicon-source.test.ts` (deck equals today's `Deck` for `core-verbs.json` apart from ids, group derivation incl. 行く and ある, left-out words reported, stages rule, `Session.init({ source })` works with it), `tests/progress-file.test.ts` additions (v3 round-trip, v2 still parses, migration, idempotence, unmatched kept), T5 tests in `tests/session.test.ts` and `tests/content.test.ts`.

## Files

`src/core/store.ts` (db v2, `LexiconStore`), `src/core/lexicon-index.ts`, `src/core/lexicon-source.ts`, `src/activities/conjugation/lexicon.ts`, `src/core/progress-file.ts` (v3, helper, migration), `src/core/content.ts` (`cardScope`), `src/activities/conjugation/index.ts` and `src/app/session.svelte.ts` (scope, warnings), `docs/backlog.md`.

## Hand-offs

- **App switch (small ticket after M1):** load `content/lexicon/core.json` as the bundled lexicon, run `migrateToV3` once on load, write v3. Needs M1's output.
- **L3:** replaces interim order and stages; adds the tag precedence rule.
- **L4:** generalizes the conjugation builder into the query API.
- **I3:** the UI for `put` results, `RevisionError` confirmation, `Session.warnings` and the report.

## Left to the builder

Names, error wording beyond `path: reason`, the exact index data structures, test organisation.
