# Kickoff prompt: Epic L, lexicon core (start at L1)

Paste the block below into a fresh session in this repo.

---

We are starting **Epic L: Lexicon core** in kotoburst (`docs/backlog.md`; the old Epic A was decomposed into epics L, M and I). Start with **L1: model and file format**.

**Read first:** `CLAUDE.md` (project rules), `docs/backlog.md` (epics L, M, I, the design notes at the bottom, and T5), `docs/superpowers/specs/` (earlier designs; the first one covers the overall architecture), `src/core/content.ts` (types, validators, `ContentSource`), `src/content/bundled.ts` (the bundled source), `content/conjugation/*.json` (verbs, lessons, insights), `src/app/session.svelte.ts` (how content is loaded), `src/core/progress-file.ts` and `src/core/store.ts` (the progress file and its storage), `src/core/drip.ts`, `src/core/status.ts` and `src/activities/conjugation/index.ts` (how items become cards).

**Where we are:** `main` holds slices 1-4: hub, briefing with topic cards and an insight panel, a mission with a combo meter, and the Leitner scheduler with automatic drip. Content is data behind `ContentSource` (`bundledSource`, id `core`). Card ids are `<activity>:<source>:<item>.<form>.<f|r>`. Suite at last check: 183 unit tests, 45 e2e tests, 0 type errors, build OK.

**Goal of the epic:** one normalized internal lexicon that every source feeds and every activity queries. Entities: words, kanji, example sentences, media (audio, pictures). Typed links: word to kanji, word to sentence, sentence to audio. The base is curated offline from JMdict and KANJIDIC2 (epic M); imported Anki decks (epic I) are matched against it and enriched, so their words can be used in missions right away. "Graph" means typed links plus in-memory indexes built at load, not a graph database. A lexicon-backed `ContentSource` hands `Session` and `Mission` the same `Deck` they get today, so slices 1-4 stay untouched.

**What the code already tells us (check it, then use it):**
- Only card ids are namespaced by source. Lesson progress is `<activity>:<section>` and depth is keyed by `deck.id`, so imported lesson or deck ids could collide with bundled progress.
- Card ids join source, item and form with `:` and `.`, but the validators accept any non-empty id. Ids need a character rule.
- `validateDeck` checks that `requires` is non-empty but not that the section exists; a typo means a verb that never unlocks.
- `Item` is conjugation-shaped (`group` is `u`, `ru` or `irr`), and `Session` holds one deck and one source id per activity.
- `validateLessons` rejects an empty array, so "optional" currently means absent.
- Furigana is word-level only (`ruby: { base, reading }`); per-kanji furigana would need a segmented field.
- `validateDeck` returns its input unchanged, so unknown keys survive by accident. L1 should make that deliberate: namespaced `tags` and a small typed `meta` bag, everything else rejected with a path-and-reason error.

**L1 asks for:** the lexicon entity model and its file format, validation reusing the existing validators, errors that name the path and the reason, good and bad fixtures, tests. No storage, no UI, no mining, no Anki parsing.

**Decisions to settle in the L1 design (propose, then ask the owner):**
- Entity and link shapes, and which fields are required per entity.
- Id rules: word ids derived from the JMdict entry id so the same word from two sources shares one progress record; the character set; how bundled ids like `taberu` map; what happens when a source id is imported twice (replace, refuse, version).
- Tags: namespaced (`jlpt:n5`, `freq:nf03`, `pos:v5u`), each with its provenance, and how conflicts between sources resolve.
- `credits` per source (JMdict and KANJIDIC2 are CC BY-SA, so attribution travels with the data).
- Whether a word without lessons is allowed and which briefing topic its verbs `require` (I4 settles the default; L1 only needs the field to be valid, and cross-checked against bundled section ids).
- Size limits that make a file safe to import.
- How the format stays open for kanji activity needs (epic C) without a special case.

**Not in L1:** IndexedDB storage and the combined source (L2), sequencing (L3), queries (L4), the mining script (M), Anki parsing and media storage (I). Don't design the Anki field mapping now beyond making sure the format can hold a word with a sentence, audio and a picture; that needs the real deck and the owner's input at I1.

**How we work:**
- Superpowers workflow: short design (written to `docs/superpowers/specs/`), owner approval, plan (`docs/superpowers/plans/`), owner confirmation, native execution, then one Opus review of the whole branch and one fix pass. Fable 5.2 is unavailable, so use Opus for any reviewer or subagent role.
- Tests first: every behaviour change starts with a failing test. `src/core/**` must not import Svelte or touch `document`/`window`.
- Commits: each one a meaningful unit with an `--oneline`-readable Conventional Commits subject under about 70 characters, no body unless the why is non-obvious, no file lists, attribution trailer kept.
- One branch per ticket; merge to `main` locally when the owner says so. Never push or deploy; there is no remote.
- When a ticket is merged, update its row in `docs/backlog.md` and any design note that changed.

**Routing (what to start next, and what each step hands over):**

| Done | Next | Hands over |
|---|---|---|
| L1 | **L2 and M1 in parallel**, on separate branches (M3 alongside M1) | The merged format spec, validators and fixtures. M1 writes its output in the L1 format; L2 stores it. |
| L2 and M1 | L3 sequencing | A stored lexicon with real verb data and tags to derive an order from. |
| L3 | L4 activity queries | Derived stages. Conjugation moves from `deck()` to a query; the query shape is what later activities reuse. |
| L4 | M2 KANJIDIC2 and kanji links | The query layer, so kanji links are tested through it. |
| M2 | I1 Anki parse, match, enrich | The matcher target (JMdict entries). **Ask the owner for the real deck and its field mapping first.** |
| I1 | I2 media storage, then I3 import UI, then I4 required topics | Imported words with linked sentences and media. |
| Epic I | B2 and B3, then epics C, D, E | Epic acceptance in `docs/backlog.md` has to pass first. |

Decide T5 (an invalid insights file blocks all content) inside L2 and record the decision. Each ticket gets its own kickoff question: echo the ticket, name what in the code changes it, ask the one question that would change its design most.

**First reply should be:** a short echo of L1 as you understand it, anything in the code that changes it, and the one question that would change the design most.

---
