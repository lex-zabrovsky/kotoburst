# Activity queries (L4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One query on the index (`select` with named steps) that conjugation uses today and listening can use later, proven by a test-only listening consumer on the `full`, `anki-like` and `core-verbs` fixtures.

**Architecture:** `src/core/lexicon-query.ts` holds `select` (walk the ids of a kind, run steps in order, first reason goes to `leftOut`) and two generic steps, `requiresSection` and `reach`. Conjugation keeps `groupFromPos` and its `group` step and builds its items from `select`. Ordering, stages, deck ids and progress ids do not move.

**Tech Stack:** TypeScript, Vitest (`npm test`), svelte-check (`npm run check`).

**Spec:** `docs/superpowers/specs/2026-12-06-activity-queries-design.md`

## Global Constraints

- `src/core/**` must not import Svelte or touch `document`/`window`.
- Tests first: watch each new test fail before implementing. The conjugation switch (Task 3) changes no behaviour, so its proof is that the existing tests pass before and after.
- Commits: one meaningful unit each, Conventional Commits subject under about 70 characters, no body unless the why is non-obvious, trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` kept. Never push or deploy; merge to `main` only when the owner says so.
- Step results: `{ value }` or `{ reason }`; steps run in key order; the first `{ reason }` ends that id; `id` is a reserved step name (`select` throws); rows and `leftOut` come in `index.ids(kind)` order.
- `requiresSection` reasons are verbatim: `no requires.<activity>` and `requires unknown section "<id>"`.
- Conjugation reasons are verbatim: `no verb group in its pos tags` and `pos tags disagree on the verb group (<pos joined by ", ">)`; the group step runs before `requires`; `pos` is read with `index.first(id, 'tag')`, never `tags()`.
- `reach` follows `linksFrom` forward only; the first chain that reaches at least one entity wins and later chains are not consulted; ids are deduplicated in link order.
- `DeckBuilder`, `lexiconSource`, `sequence`, progress files and the progress version do not change.

## Review Focus

- A word that fails two steps reports only the first step's reason. Pinned in Task 1 and Task 3.
- No entities of the kind (an empty index): `{ rows: [], leftOut: [] }`. Pinned in Task 1.
- 30,000 words through `select`: completes inside the default test timeout (no accidental quadratic work). Pinned in Task 1.
- `reach([])` or a list holding an empty chain is a programming error: it throws, rather than matching every word. Pinned in Task 2.
- A link the index dropped (an end that is not loaded) is invisible to `reach`: `anki-like` alone gives `jm9000007` nothing, and it is not even a word. Pinned in Task 2.

---

### Task 1: `select` and `requiresSection`

**Files:**
- Create: `src/core/lexicon-query.ts`, `tests/lexicon-query.test.ts`
- Add to the branch: this plan and `docs/superpowers/specs/2026-12-06-activity-queries-design.md`

**Interfaces:**
- Produces (all in `src/core/lexicon-query.ts`):
  - `type StepResult<T> = { value: T } | { reason: string }`
  - `type Step<T = unknown> = (id: string, index: LexiconIndex) => StepResult<T>`
  - `type Row<S extends Record<string, Step>> = { id: string } & { [K in keyof S]: S[K] extends Step<infer T> ? T : never }`
  - `select<S extends Record<string, Step>>(index: LexiconIndex, kind: Kind, steps: S): { rows: Row<S>[]; leftOut: LeftOut[] }`
  - `requiresSection(activity: string, sections: readonly string[]): Step<string>`
- Consumes: `LexiconIndex` (`ids`, `value`), `Kind` from `./lexicon`, `LeftOut` (type only) from `./lexicon-source`.

- [ ] **Step 1: Create the branch and commit the design and plan.** `git switch -c l4-activity-queries`, then commit both documents as `docs: add the L4 activity-queries design and plan`.
- [ ] **Step 2: Write the failing tests** in `tests/lexicon-query.test.ts`. Helpers as in `tests/lexicon-index.test.ts` (`lex(id, words, extra)` through `validateLexicon`, `word(id, reading, extra)`). Tests, by name:
  - `rows carry the step values in ids order, with the id`: two words, steps `{ n: () => ({ value: 1 }) }`, rows equal `[{ id, n: 1 }, …]`.
  - `the first failing step gives the reason and later steps do not run`: steps `{ a: fails('A'), b: counting }`; `leftOut` is `[{ id, reason: 'A' }]` and the counter is 0.
  - `a word in two sources is one row`: `jm1` in two lexicons gives one row.
  - `an empty index gives no rows and no leftOut`: `buildIndex([])`.
  - `a step named id is rejected`: `expect(() => select(idx, 'word', { id: … })).toThrow(/id/)`.
  - `30,000 words go through select`: half with `requires: { conjugation: 'ru-verbs' }`; `rows` has 15,000 and `leftOut` 15,000 (reason `no requires.conjugation`).
  - `requiresSection`: value `'ru-verbs'` for a known section; `no requires.conjugation` when absent; `requires unknown section "u-verbz"` for a section not in the list.
- [ ] **Step 3: Run `npx vitest run tests/lexicon-query.test.ts`.** Expected: FAIL, module not found.
- [ ] **Step 4: Implement `select` and `requiresSection`** as listed in Interfaces. `requiresSection` reads `index.value(id, 'requires.<activity>')` and requires a string.
- [ ] **Step 5: Run the same command.** Expected: all PASS. Then `npm run check`: no errors.
- [ ] **Step 6: Commit** `feat(query): add select with requiresSection`.

### Task 2: `reach`, and listening as the second consumer

**Files:**
- Modify: `src/core/lexicon-query.ts`, `tests/lexicon-query.test.ts`

**Interfaces:**
- Consumes: `Step`, `select` from Task 1; `LexiconIndex.linksFrom(type, id)`.
- Produces: `interface Reached { via: string[]; ids: string[] }` and `reach(paths: readonly (readonly string[])[]): Step<Reached>`. `via` is the winning chain. Reason when nothing is reached: starts `not linked via ` and names every chain (chains printed as `a > b`, joined by ` or `). `reach` throws when `paths` is empty or any chain is empty.

- [ ] **Step 1: Write the failing tests.** In the test file define `listenRows(index)` = `select(index, 'word', { audio: reach([['word-audio'], ['word-sentence', 'sentence-audio']]) })`. Tests, by name, with the spec's values:
  - `full: direct audio wins`: `buildIndex([fixture('full')])`; row `jm9100001` has `audio: { via: ['word-audio'], ids: ['full-a2'] }`; `full-nomimono` is left out with a reason matching `/not linked via/` and containing `word-audio`.
  - `anki-like alone: audio through a sentence`: `kaishi-ocha` has `via: ['word-sentence', 'sentence-audio']`, `ids: ['kaishi-a1']`; the only word is `kaishi-ocha` (`jm9000007` is not loaded), and `index.unresolved` holds its link.
  - `core-verbs, full and anki-like together`: `jm9000007` has `via: ['word-sentence', 'sentence-audio']`, `ids: ['kaishi-a1']`; `jm9100001` still has `via: ['word-audio']`.
  - Inline lexicon `x` (words `jm1`, `jm2`; sentences `x-s1`, `x-s2`, `x-s3`; audio `x-a1`, `x-a2`; links `jm1`→`x-s1`, `jm1`→`x-s2`, both sentences→`x-a1`; `jm2`→`x-s3` with no audio, `jm2` word-audio `x-a2`). `two sentences sharing one audio give it once`: `reach([['word-sentence','sentence-audio']])` on `jm1` gives `ids: ['x-a1']`. `a chain that dead-ends does not win`: on `jm2`, `reach([['word-sentence','sentence-audio'], ['word-audio']])` gives `via: ['word-audio']`, `ids: ['x-a2']`.
  - `reach needs a chain`: `reach([])` and `reach([[]])` throw.
- [ ] **Step 2: Run `npx vitest run tests/lexicon-query.test.ts`.** Expected: the new tests FAIL (`reach` is not exported).
- [ ] **Step 3: Implement `reach`.** Per chain, start from `[id]` and map each hop through `index.linksFrom`, deduplicating; the first chain with a non-empty result returns `{ value: { via: [...chain], ids } }`.
- [ ] **Step 4: Run the same command, then `npm run check`.** Expected: PASS, no errors.
- [ ] **Step 5: Commit** `feat(query): add reach for link chains`.

### Task 3: Conjugation builds its items with `select`

**Files:**
- Modify: `src/activities/conjugation/lexicon.ts`, `tests/conjugation-lexicon.test.ts`

**Interfaces:**
- Consumes: `select`, `requiresSection`, `Step` from Task 1.
- Produces: unchanged `conjugationItems(index: LexiconIndex, sections: readonly string[]): { items: Item[]; leftOut: LeftOut[] }`. Inside: `group: Step<Group>` (not exported), which maps `groupFromPos` results to the two verbatim reasons above.

- [ ] **Step 1: Add a characterization test** to `tests/conjugation-lexicon.test.ts`: `a word that fails the group and requires reports the group reason`: `verb('jm1', ['vs'], { requires: undefined })` gives one `leftOut` entry whose reason matches `/group/`. It passes on today's code.
- [ ] **Step 2: Run `npx vitest run`.** Expected: the whole suite PASSES before touching the code (the baseline).
- [ ] **Step 3: Rewrite `conjugationItems`** as `select(index, 'word', { group, requires: requiresSection(ACTIVITY, sections) })` plus the existing item mapping (`reading` from `value`, `kanji` from `written` or `''`, `meaning` the first two glosses from `first`). Keep `groupFromPos` and `groupOf` as they are. Replace the doc comment that says L4 will turn this into a general query with one that says it is built on `select`, and that group rules stay here.
- [ ] **Step 4: Run `npx vitest run` and `npm run check`.** Expected: the whole suite PASSES with no test edited apart from Step 1's addition; no type errors.
- [ ] **Step 5: Commit** `refactor(conjugation): build items with select`.

### Task 4: Docs and the final check

**Files:**
- Modify: `docs/backlog.md`, `docs/kickoff-prompts.md`, `docs/superpowers/specs/2026-12-06-activity-queries-design.md`

- [ ] **Step 1: Update `docs/backlog.md`.** Mark the L4 row **Done** (branch `l4-activity-queries`, spec path, code `src/core/lexicon-query.ts`; one line on what `select`, `requiresSection` and `reach` are; one line that backward link steps and tag-filter steps wait for the first consumer that needs them). Update the epic L progress cells and the `Done: … → L3. Next: L4 → M2 …` line the way the L3 merge did.
- [ ] **Step 2: Update `docs/kickoff-prompts.md`.** Remove the L4 block and `L4` from the sentence listing written prompts; check that M2's "Where we are" is still true on this branch and that it mentions `select`.
- [ ] **Step 3: Update the spec's status** to `approved and built (branch l4-activity-queries)`.
- [ ] **Step 4: Run `npm test` and `npm run check`.** Expected: all PASS, no errors.
- [ ] **Step 5: Commit** `docs: record L4 in the backlog and kick-off prompts`.
- [ ] **Step 6: Stop.** Hand over for the whole-branch Opus review and one fix pass; merge only when the owner says so.
