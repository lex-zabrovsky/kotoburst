# Sequencing (L3): design

Status: approved and built (branch `l3-sequencing`). Date: 2026-12-06. Branch `l3-sequencing`. Ticket: L3 in `docs/backlog.md`. Builds on the L1 format spec (Tags, "Conflicts between sources") and `2026-12-06-app-switch-design.md`. **[call]** marks the writer's decisions; the rest was agreed with the owner.

## Intent

Replace the interim deck order and stages (source load order, then `meta.rank`, then file order; a stage every 10 items) with a derived rule that reads tags, can be overridden by the owner, and never moves a word an existing learner already holds. Also implement the tag precedence rule L1 left to L3.

## What users see

Nothing changes for the 100 `core` verbs: the order is the same, the first ten are the same, stages are still [10, 20, … 100]. The change is the machinery: imported or later sources get a defined place in the order, and the owner can pin words.

## Design

1. **Tag precedence in the index (data in code).** `lexicon-index.ts` gains `TAG_PRECEDENCE: Record<namespace, srcId[]>` (`jlpt: ['jmdict', 'kanjidic2']`, `grade: ['kanjidic2']`; a `src` not listed ranks below every listed one) and a query `tags(id, ns): string[]` returning full `ns:value` tags. `jlpt` and `grade` are single-valued: the tag whose `src` ranks highest wins; ties go to the earliest source in load order. `freq`, `pos` and `x-*` are multi-valued: the union. Conjugation keeps reading `pos` and `gloss` through `first()`: a later source must not change a word's group or meaning (an L2 rule with a test), and a union of `pos` tags would turn a disagreeing import into a conflict that drops a bundled verb from the deck and shifts every position after it. **[call, changed during execution]**
2. **`rank(id)` and `origin(id)` in the index.** `rank` is the first `(source load position, meta.rank)` for a word, or undefined; ranks are only comparable within one source. `origin` is the load position of the first source that defines the word. **[call]**
3. **`sequence(index, ids, pin)`**, a pure function in `src/core/sequence.ts` (no Svelte, no `document`/`window`). `ids` are the words the activity's builder kept (left-out words take no position). Returns `{ order, stages, warnings }`. Sort key, first difference wins:
   1. position in `pin` (the owner override);
   2. the load position of the source that first defines the word, so each source keeps its block and a later source never moves an earlier source's words;
   3. within a block, words that source ranks come before the rest, by `meta.rank`;
   4. level: effective `jlpt:` N5 first, no level last;
   5. frequency: the lowest `nf` number among the word's `freq:` tags (a word with two ranks counts as its better one; this settles R-M1-6), none last;
   6. position in the input `ids` (source load order, then file order).

   So `core`'s curated `meta.rank` order stands and imports land after it, in load order. Derived tags order the words their own source did not rank. Known limit: tags that a later source adds to an earlier source's *unranked* words can reorder that block, which is what deriving order from tags means; whoever adds such a source (I1) migrates depth then. **[call; step 2 changed during execution after the review: the first design let a later ranked or tagged source sort ahead of an earlier one]**
4. **Prerequisites.** `sequence` takes an optional `needs(id): string[]` (words that must come earlier). A stable pass moves a word behind its needs; a cycle is ignored and reported as a warning. L3 ships the pass and tests it with synthetic needs. What produces `needs` ("kanji already seen") is M2/C's decision: with no kanji links or kanji progress there is no data, and the phrase could mean either "kanji met in earlier words" or "kanji learned in the kanji activity". **[call]**
5. **Stages.** A boundary every 10 items counted from the previous boundary, an extra boundary wherever two neighbours both have a level and it differs and neither is pinned or ranked (so tags an import adds to ranked words cannot shrink their stages), and the deck's end. Without levels this equals today's rule (25 items give [10, 20, 25]). `interimStages` goes away. **[call]**
6. **Owner override.** A bundled file `content/lexicon/order.json`: `{ "format": "kotoburst-order", "version": 1, "pin": ["jm…", …] }`, validated by `parseOrder` in `src/core/` (word-id syntax, no duplicates, at most 1000 ids; the same path-and-reason errors as the lexicon validators). Pinned ids that are not in the deck give a warning, not an error. For `core` it pins the first ten verbs, so the stable prefix is data and survives a regenerated `core.json`. It does not touch progress files. A settings UI is out of scope. **[call]**
7. **Wiring.** `lexiconSource` takes an optional `order` (the parsed file); `deck()` runs the builder, then `sequence`, then reorders the items and takes the stages from it; the warnings join `source.warnings()`. `bundled.ts` loads and validates `order.json` next to `core.json`. `ids()` in the index keeps its load-order meaning and its comment now says it is not the learning order.

## Depth safety

Depth stays an item count. Because every source keeps its block, `core` is ranked and the opening ten are pinned, the derived order for `core` equals today's, so no depth is rewritten and the progress version does not change. A golden test pins this: the derived `core` order equals the old order, and the first ten equal the legacy ten. The remaining risks, for I1: a source's own pins can land among earlier words, and tags that a later source adds to an earlier source's unranked words reorder that block. Whoever adds such a source decides how to migrate depth then.

## Non-goals

Queries beyond what sequencing needs (L4), KANJIDIC2 and kanji links (M2), Anki (I), a settings UI, a `jlpt:` source (none recorded; the rule reads the tag when it exists), changing progress files.

## Approaches

- **Sort key in one pure function (chosen).** Small, testable, one place to read the rule. A new criterion means editing the function.
- **Prerequisite graph with a topological sort.** More general, but nothing produces edges yet; speculative. Not chosen.
- **The Python script writes the order and the app reads `meta.rank` only.** Smallest, but ignores tags and gives imported decks no derived order. Not chosen.
- **Depth storage:** keeping the count with a stable prefix was chosen over storing the unlocked ids (a progress-format change that touches merge and E1).

## Tests (written first)

- Index: precedence for single-valued (higher `src` wins, tie goes to the earliest source, unlisted `src` last) and multi-valued namespaces (union); `rank`.
- `sequence`: pin first; ranked before unranked; ranks across two sources; level then frequency among unranked; two `nf` ranks give the lower; load and file order as last ties; `needs` moves a word, a cycle warns; stages (`[10, 20, 25]`, a level cut, the end); unknown pinned id warns.
- `parseOrder`: valid file, bad format, duplicates, bad id.
- Golden: the app's `core` deck order equals the old order and the first ten are the legacy ten; `order.json` pins exactly them.
- `lexiconSource`: deck order and stages come from `sequence`; warnings surface. Existing unit and e2e tests keep passing; any that must change are reported as rulings.

## Left to the builder

File and function names beyond those above, the exact warning texts, and where the `nf` number is parsed (`freq:nf23` gives 23).
