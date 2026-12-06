# Sequencing (L3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Derive the deck order and stages from tags, with a bundled owner override and tag precedence in the index, without moving any word an existing learner holds.

**Architecture:** `LexiconIndex` gains `tags(id, ns)` (precedence) and `rank(id)`. A pure `sequence()` in `src/core/sequence.ts` orders the words an activity builder kept and cuts stages. `lexiconSource` runs it after the builder, with the pins from a bundled `content/lexicon/order.json`. Depth stays an item count; `core`'s derived order equals today's, pinned by a golden test.

**Tech Stack:** TypeScript, Vitest (`npm test`), svelte-check (`npm run check`), Playwright (`npm run e2e`).

**Spec:** `docs/superpowers/specs/2026-12-06-sequencing-design.md`

## Global Constraints

- `src/core/**` must not import Svelte or touch `document`/`window`.
- Tests first: watch each new test fail before implementing.
- Commits: one meaningful unit each, Conventional Commits subject under about 70 characters, no body unless the why is non-obvious, trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` kept. Never push or deploy.
- Sort key, first difference wins: pin position; ranked before unranked, then (source load position, `meta.rank`); level (`jlpt:` N5 first, none last); lowest `nf` number (none last); position in the input `ids` (which is source load order, then file order).
- `TAG_PRECEDENCE = { jlpt: ['jmdict', 'kanjidic2'], grade: ['kanjidic2'] }`; a `src` not listed ranks below every listed one; ties go to the earliest source in load order. `jlpt` and `grade` are single-valued; every other namespace (`freq`, `pos`, `x-*`) is a union.
- Stages: a boundary every 10 items counted from the previous boundary, an extra boundary where two neighbours both have a level and it differs, and the deck's end. 25 items give `[10, 20, 25]`.
- `order.json`: `{ "format": "kotoburst-order", "version": 1, "pin": [ids] }`, ids pass `validId`, no duplicates, at most 1000, unknown keys rejected, errors are `path: reason` like the lexicon validators. A pinned id missing from the deck is a warning.
- Progress files and the progress version do not change.

## Review Focus

- A source with no ranks and no tags (an import): `sequence` keeps input order and gives `[10, …, n]`. Pinned in Task 3.
- A word ranked in two sources: the first source's rank is used. Pinned in Task 1 and Task 3.
- A `freq:nf` tag without digits, or no `nf` at all: ignored, never `NaN` ordering. Pinned in Task 3.
- Stages from level cuts stay valid for `validateDeck` (strictly increasing, within `1..n`), including a cut right after the first item. Pinned in Task 3 and Task 5.
- A missing or malformed `order.json`: `parseOrder` throws `order: …`, which the app shows as the existing "Could not load content" error. Pinned in Task 4.

---

### Task 1: Tag precedence and `rank` in the index

**Files:**
- Modify: `src/core/lexicon-index.ts`
- Test: `tests/lexicon-index.test.ts`

**Interfaces:**
- Produces: `export const TAG_PRECEDENCE: Readonly<Record<string, readonly string[]>>`; `export const SINGLE_VALUED: ReadonlySet<string>` (`jlpt`, `grade`); on `LexiconIndex`: `tags(id: string, ns: string): string[]` (full `ns:value` strings) and `rank(id: string): { source: number; rank: number } | undefined` (`source` is the load position of the first lexicon that states a `meta.rank` for the word).

- [ ] **Step 1: Write the failing tests** in a new `describe('buildIndex: tag precedence and rank')`. Use a helper for a source with credits `jmdict`, `kanjidic2`, `community` (like `extra()` in `tests/lexicon-source.test.ts`). Tests:
  - `tags` for `pos` and `freq` is the union over sources in load order without duplicates; a word with no tags gives `[]`; only tags of the asked namespace come back; an `x-foo` namespace is a union.
  - `jlpt:n5` from `kanjidic2` and `jlpt:n4` from `jmdict` in one lexicon: `tags(id, 'jlpt')` equals `['jlpt:n4']`.
  - `jlpt:n3` from `community` against `jlpt:n5` from `kanjidic2`: `['jlpt:n5']` (an unlisted `src` ranks last).
  - Tie: `aaa` says `jlpt:n5` (`jmdict`), `bbb` says `jlpt:n4` (`jmdict`): `['jlpt:n5']`. Same lexicon, same `src`, two values: the first in file order.
  - `rank`: ranked in `aaa` with 3 gives `{ source: 0, rank: 3 }`; no rank gives `undefined`; unranked in `aaa` but ranked in `bbb` gives `{ source: 1, … }`; ranked in both gives `aaa`'s.
- [ ] **Step 2: Run** `npx vitest run tests/lexicon-index.test.ts`. Expected: the new tests FAIL (`tags` / `rank` are not functions).
- [ ] **Step 3: Implement** both queries in `buildIndex`. Keep a global `ranks` map filled the first time a `meta.rank` quad is seen for an id (the loop already walks lexicons in load order). `tags` filters the id's `tag` quads by prefix `${ns}:`; for a single-valued namespace it picks the quad with the lowest (position of `q.src` in `TAG_PRECEDENCE[ns]`, unlisted last; then `lexOf`; then quad order) and returns it alone, otherwise it returns the deduplicated union. Update the doc comments of `value`/`first` (no longer "L3 adds tag precedence"; `first` stays for glosses).
- [ ] **Step 4: Run** the same file. Expected: PASS.
- [ ] **Step 5: Commit** `feat(index): add tag precedence and word rank queries`.

### Task 2: Conjugation reads `pos` through `tags()` (DROPPED: ruling in the ledger; `first()` keeps protecting a word's group from later sources)

**Files:**
- Modify: `src/activities/conjugation/lexicon.ts:31`
- Test: `tests/conjugation-lexicon.test.ts`

**Interfaces:**
- Consumes: `index.tags(id, 'pos'): string[]` (Task 1).

- [ ] **Step 1: Write the failing test** `pos tags from two sources are combined`: source `aaa` gives a word `pos:vt`, source `bbb` gives the same id `pos:v1`; `conjugationItems` yields one item with group `ru` (today `first()` only sees `aaa`'s `vt` and leaves it out).
- [ ] **Step 2: Run** `npx vitest run tests/conjugation-lexicon.test.ts`. Expected: that test FAILS.
- [ ] **Step 3: Replace** the `first(id, 'tag')` filter with `index.tags(id, 'pos').map((t) => t.slice(4))`.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS (fix any other test only if it asserted the old first-source-only behaviour, and report it).
- [ ] **Step 5: Commit** `refactor(conjugation): read pos tags through tag precedence`.

### Task 3: `sequence()`

**Files:**
- Create: `src/core/sequence.ts`
- Test: `tests/sequence.test.ts`

**Interfaces:**
- Consumes: `LexiconIndex.tags`, `LexiconIndex.rank` (Task 1); `DEFAULT_BATCH` from `src/core/drip.ts`.
- Produces:
  ```ts
  export interface SequenceOptions { pin?: readonly string[]; needs?: (id: string) => readonly string[] }
  export interface Sequenced { order: string[]; stages: number[]; warnings: string[] }
  export function sequence(index: LexiconIndex, ids: readonly string[], o?: SequenceOptions): Sequenced
  export function stagesFor(levels: readonly (number | undefined)[], batch?: number): number[]
  ```
  `levels[i]` is the N number of `jlpt:nN` (5 for N5) or `undefined`.

- [ ] **Step 1: Write the failing tests** (build indexes from small lexicons as in `tests/lexicon-index.test.ts`):
  - `stagesFor`: 25 undefined gives `[10, 20, 25]`; 10 gives `[10]`; 3 gives `[3]`; levels `[5,5,5,4,4,4]` gives `[3, 6]`; `[5,4,4]` gives `[1, 3]`; a level next to `undefined` makes no cut.
  - Pins come first in pin order, then the rest; a pinned id not in `ids` gives the warning `pinned word "<id>" is not in the deck` and is skipped.
  - Ranked words come before unranked ones; ranks across two sources order by source position then rank; a word ranked in both sources uses the first.
  - Among unranked words: lower level number later (N5 before N4), then lower `nf` number, then no-`nf` last; a word with `freq:nf23` and `freq:nf05` counts as 5; `freq:nf` without digits counts as no `nf`; full ties keep the order of `ids`.
  - A source with no ranks and no tags: `order` equals `ids`, `stages` equals `stagesFor` of undefined levels.
  - `needs`: sorted `[a, b, c, d]` with `needs(b) = [d]` gives `[a, c, d, b]`; a need that is not in `ids` is ignored; a cycle `a ↔ b` with free `c` gives `[c, a, b]` and a warning naming both; `ids` empty gives `{ order: [], stages: [], warnings: [] }`.
  - Stages use the effective level after precedence (`jlpt` from two sources).
- [ ] **Step 2: Run** `npx vitest run tests/sequence.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement.** Compute one sort key per id, sort stably, then apply the `needs` pass: scan the sorted list, a word whose in-deck needs are not all placed waits; after each placement re-scan the waiting words in sorted order and place any now ready; leftovers (a cycle) are appended in sorted order with one warning. `stagesFor`: walk positions `1..n-1`, push `i` when `i - last >= batch` or both neighbours have levels that differ, then push `n`.
- [ ] **Step 4: Run** the file. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): add sequence, the derived order and stages`.

### Task 4: The owner override file

**Files:**
- Create: `src/core/order.ts`, `content/lexicon/order.json`
- Modify: `src/content/bundled.ts`
- Test: `tests/order.test.ts`, `tests/core-lexicon.test.ts`

**Interfaces:**
- Consumes: `fail`, `isObj`, `validId` from `src/core/validate.ts`; `strict` from `src/core/lexicon.ts`.
- Produces: `export interface OrderFile { pin: string[] }`; `export function validateOrder(raw: unknown): OrderFile`; `export function parseOrder(text: string): OrderFile` (throws `order: not valid JSON` or `order.<path>: <reason>`); in `bundled.ts`: `export function bundledOrder(): OrderFile`.

- [ ] **Step 1: Write the failing tests.** `tests/order.test.ts`: a valid file parses to `{ pin: [...] }`; an empty `pin` is valid; wrong `format`, wrong `version`, unknown key, `pin` not an array, a non-string id, an id failing `validId`, a duplicate id (message names the id) and 1001 ids each throw with the path in the message; non-JSON text throws `order: not valid JSON`. In `tests/core-lexicon.test.ts`: `order.json parses and pins exactly the first ten verbs of core.json` (compare to `lex.words.slice(0, 10).map((w) => w.id)`).
- [ ] **Step 2: Run** `npx vitest run tests/order.test.ts tests/core-lexicon.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `validateOrder`/`parseOrder`; create `content/lexicon/order.json` with `pin` = `["jm1157170", "jm1547720", "jm1578850", "jm1296400", "jm1358280", "jm1259290", "jm1169870", "jm1473740", "jm1562350", "jm1606560"]`; add `bundledOrder()` to `bundled.ts` (import the file with `?raw`, like `core.json`).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(content): add the owner order override file`.

### Task 5: Wire sequencing into the deck

**Files:**
- Modify: `src/core/lexicon-source.ts`, `src/content/app-source.ts`, `src/core/lexicon-index.ts` (comment on `ids`)
- Test: `tests/lexicon-source.test.ts`, `tests/app-source.test.ts`, `tests/core-lexicon.test.ts`

**Interfaces:**
- Consumes: `sequence` (Task 3), `OrderFile`/`bundledOrder` (Task 4).
- Produces: `lexiconSource({ …, order?: OrderFile })`; `buildAppSource({ …, order?: OrderFile })` defaulting to `bundledOrder()`; `interimStages` removed.

- [ ] **Step 1: Write the failing tests.**
  - `lexiconSource`: with `order: { pin: [last id] }` the deck starts with that item and its stages follow `stagesFor`; a pinned unknown id shows in `warnings()` as `conjugation: pinned word "<id>" is not in the deck`; with `jlpt` tags on words from a stored lexicon the deck order and a level cut come from `sequence` and `validateDeck` accepts the stages (including a cut after item 1). Remove the `interimStages` describe block.
  - `tests/core-lexicon.test.ts` golden: `buildAppSource()` gives a `conjugation` deck whose item ids equal `core.json`'s word ids in file order (100), `stages` equals `[10, 20, …, 100]`, and `warnings()` has no `pinned` entry.
  - `tests/app-source.test.ts`: `buildAppSource({ order: { pin: [] } })` works and skips the pins.
- [ ] **Step 2: Run** `npx vitest run`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** In `deck()`: after the builder, call `sequence(index, items.map((i) => i.id), { pin: o.order?.pin })`, reorder the items by `order`, take `stages` from it, keep its warnings per activity (prefixed `${activityId}: `) next to `leftOut`, then `validateDeck`. Delete `interimStages` and its import in the test. Rewrite the `ids()` comment: load order, not the learning order.
- [ ] **Step 4: Run** `npx vitest run && npm run check && npm run build && npm run e2e && npm run test:mining`. Expected: all pass, 0 type errors (fix any existing test that relied on `interimStages`, and report it).
- [ ] **Step 5: Commit** `feat(source): order decks with sequence and the owner pins`.

### Task 6: Docs (when the owner says merge)

**Files:**
- Modify: `docs/backlog.md`, `docs/kickoff-prompts.md`, `docs/superpowers/specs/2026-12-06-sequencing-design.md`

- [ ] **Step 1:** Mark the L3 row done (branch, spec, files), update the progress snapshot (main commit, test counts from Task 5's run, L3 moved to Done, L4 stays ready), close R-M1-6 in the follow-ups, and add a design note on tag precedence and the pin file.
- [ ] **Step 2:** Remove the L3 block from `docs/kickoff-prompts.md`, fix the intro sentence that lists the written prompts, and check L4's "Where we are" against `main` (the index now has `tags` and `rank`; conjugation reads `pos` through `tags`).
- [ ] **Step 3:** Set the spec's status to "approved and built".
- [ ] **Step 4: Commit** `docs: record L3 in the backlog and kick-off prompts`.

## Execution notes

Task 0 before Task 1: commit the spec and this plan as `docs: add the L3 sequencing design and plan`. After Task 5, one Opus review of the whole branch and one fix pass; Task 6 only after the owner says merge. Merge to `main` locally only on the owner's word.
