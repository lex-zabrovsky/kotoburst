# Activity queries (L4): design

Status: awaiting owner approval (a builder check found nothing blocking). Date: 2026-12-06. Branch `l4-activity-queries` (to create). Ticket: L4 in `docs/backlog.md`. Builds on the L1 format spec (Triple view, "How this stays open for kanji activity") and `2026-12-06-sequencing-design.md`. **[call]** marks the writer's decisions; the rest was agreed with the owner.

## Intent

Today conjugation reads the lexicon through `conjugationItems`, a loop written by hand for one activity. L4 puts the part every activity needs (walk the entities of a kind, test each one, keep the matches, report each miss with a reason) into one query on the index, and proves its shape with two consumers: conjugation, and a listening query ("words with audio") written against the `full` and `anki-like` fixtures. Later activities (cloze, kanji) reuse it; this ticket builds none of them.

## What users see

Nothing. The conjugation deck, its order, its `leftOut` reasons and its warnings are the same as today. The change is the machinery, and a query that listening can use when it exists.

## Design

1. **`select(index, kind, steps)`**, a pure function in `src/core/lexicon-query.ts` (no Svelte, no `document`/`window`). `steps` is an object of named steps, evaluated in key order. A step is `(id, index) => { value } | { reason }`. For each id of `index.ids(kind)` (load order, each once) the steps run in order; the first `{ reason }` ends that id and puts `{ id, reason }` in `leftOut`; if every step gives a value, the row is `{ id, <name>: value, … }`. Result: `{ rows, leftOut }`, both in `ids(kind)` order. Names are identifiers, not numerals (integer-like keys would reorder), and `id` is reserved: `select` throws if a step is named `id`. **[call]** `LeftOut` stays the type `lexicon-source` already exports. **[call]**
2. **The query returns a set, not a deck order.** `lexiconSource` still runs `sequence` after the builder, so nothing about order, stages, deck ids or progress ids moves.
3. **Two steps ship with the core, one per consumer, both generic:**
   - `requiresSection(activity, sections)`: value is the section id from `requires.<activity>`; reasons are today's, `no requires.<activity>` and `requires unknown section "<id>"`.
   - `reach(paths)`: `paths` is a list of link-type chains in preference order, e.g. `[['word-audio'], ['word-sentence', 'sentence-audio']]`. For each chain it follows `linksFrom` hop by hop (forward only), deduplicated, in link order; the first chain that reaches at least one entity wins. Value: `{ via: string[], ids: string[] }` (the chain that won and the entities at its end). Reason when no chain reaches anything: `not linked via <chain> or <chain>`. Because the index already drops unresolved and wrong-kind links (and reports them in `unresolved`), `reach` does not re-check. A chain that wins does not look at later chains: a word with direct audio reports only that, and the activity decides whether sentence audio ever counts. **[call]**
4. **Activity knowledge stays in the activity.** Conjugation keeps `groupFromPos` (including the `v5aru` rule) and wraps it in its own step, `group`, with its two reasons (`no verb group in its pos tags`, `pos tags disagree on the verb group (…)`). That step reads `pos` through `index.first(id, 'tag')`, not `tags(id, 'pos')`: the sequencing spec fixed that a later source must not change a word's group (a union of `pos` tags would turn a disagreeing import into a conflict that drops a bundled verb), and `tests/conjugation-lexicon.test.ts` pins it. **[call; corrects the first reply of the L4 session, which proposed moving conjugation to the union]**
5. **Conjugation becomes the first consumer.** `conjugationItems(index, sections)` is `select(index, 'word', { group, requires: requiresSection('conjugation', sections) })` plus the item mapping (`reading`, `written`, the first two glosses). Same step order as today (group before requires), so a word that fails both reports the group reason as now. Signature and `DeckBuilder` unchanged.
6. **Listening is the second consumer, test-only.** `tests/lexicon-query.test.ts` defines `listenRows(index)` = `select(index, 'word', { audio: reach([['word-audio'], ['word-sentence', 'sentence-audio']]) })` and runs it on the real fixtures. No `src/activities/listening/`, no stub. Expected results (the tests):
   - `full` alone: `jm9100001` reaches `full-a2` via `['word-audio']` (the sentence route would reach `full-a1`, and is not consulted); `full-nomimono` is left out with the reach reason.
   - `anki-like` alone: `kaishi-ocha` reaches `kaishi-a1` via `['word-sentence', 'sentence-audio']`; the link from `jm9000007` is in `index.unresolved` and `jm9000007` is not a word, so it does not appear.
   - `core-verbs`, `full` and `anki-like` loaded together: `jm9000007` (a `core` word) reaches `kaishi-a1` through the sentence that `kaishi` links to it, and still `jm9100001` keeps its direct audio.
   - Two sentences sharing one audio give that audio once; a chain that dead-ends (a sentence without audio) does not win and the next chain is tried. No fixture covers these two, so the tests use small inline lexicons. **[call]**
7. **Tests first.** The new behaviour (`select`, `requiresSection`, `reach`) starts with failing tests in `tests/lexicon-query.test.ts`. The conjugation refactor is behaviour-preserving, so `tests/conjugation-lexicon.test.ts`, `core-lexicon.test.ts`, `lexicon-source.test.ts` and `session.test.ts` must pass unchanged before and after; they are the proof. **[call]**
8. **Docs.** The `conjugationItems` doc comment (it says L4 turns it into a general query) is rewritten. `docs/backlog.md` (L4 row, progress snapshot) and the L4 kick-off prompt are updated in their own `docs:` commit before the merge, as for L3 (`d6f80db`), so they show in `git log --oneline`. The merge into `main` is local and only when the owner says so; nothing is pushed. **[call]** The L1 spec's `all(kind: word, tag: pos:v5u)` stays as the idea, and its answer is "a step": 3 lines over `index.tags`.

## Non-goals

A kanji or listening activity, new UI, storage or progress changes (C, I, none). A declarative query language or a fluent builder. Backward link steps (`linksTo`) and tag-filter steps: no consumer needs them yet, and `withTag`, `tags` and `linksTo` already exist; cloze adds the backward step when it is written and the step type does not change. Changing how tags merge (`tags` precedence, `first`). Performance work beyond not copying more than the index already does.

## Anti-goals

Putting JMdict rules (`v5aru`, group names) in `src/core/`. A query that reorders or stages the deck. A listening stub in `src/` that someone mistakes for the activity.

## Constraints

`src/core/**` must not import Svelte or touch `document`/`window`. Tests first. No deploy or push without the owner.

## What is left to the builder

Exact TypeScript types for `steps` and `rows` (a mapped type from the step record is the intent; if that fights the compiler, a plain `Record<string, unknown>` row with a typed wrapper in conjugation is acceptable). Where `LeftOut` is imported from if it creates an import cycle. The exact wording of the `reach` reason. Commit split (one unit each: the query and its tests; the conjugation switch).

## Approaches

1. **Declarative query as data** (`index.select({ kind, tag, requires, linked })`): matches the L1 example but cannot express conjugation's group rule, and `leftOut` reasons turn generic; the escape hatch it needs is approach 2.
2. **Ordered named steps (chosen by the owner).** Shared loop, `leftOut` and the two generic steps in the core; rules stay in the activity.
3. **Primitives only** (`reach` on the index, each activity keeps its loop): smallest, but listening would copy conjugation's loop and `requires` check, so nothing reusable results.
