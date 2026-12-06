# Kick-off prompts

Paste one block into a fresh session in this repo (after `/clear`). Each starts a ticket from `docs/backlog.md`; the progress snapshot there says what is done. The prompts for L3, L4, M2, M4 and I1 are written; the rest of the chain is sketched at the end. When a ticket is merged, check that the next prompt's "Where we are" still matches `main` and update it in the same commit as the backlog row.

## How we work (every ticket)

- **Workflow:** Superpowers. Short design to `docs/superpowers/specs/`, owner approval, plan to `docs/superpowers/plans/`, owner confirmation, native execution, then one Opus review of the whole branch and one fix pass. Fable 5.2 is unavailable: use Opus for any reviewer or subagent role. Re-grade review findings by their effect on a user, not by the reviewer's label; Minors are listed, not fixed.
- **Rules from `CLAUDE.md`:** tests first (watch each fail); `src/core/**` must not import Svelte or touch `document`/`window`; commits are one meaningful unit each, an `--oneline`-readable Conventional Commits subject under about 70 characters, no body unless the why is non-obvious, attribution trailer kept; never push or deploy.
- **Branches:** one per ticket (`l3-...`); merge to `main` locally only when the owner says so. When merged, update the ticket's row in `docs/backlog.md`, the progress snapshot, and any design note that changed.
- **Untrusted data:** downloaded files go in their own new, empty directory outside the repo and are never committed; scripts live elsewhere, take paths as arguments, and Python runs as `python3 -I`. `scripts/jmdict/build_core.py` is the model: single file (with `-I` there is no sibling import), the dump's DTD is never given to the XML parser, list-driven, deterministic output, tests in `scripts/jmdict/test_build_core.py` (`npm run test:mining`).
- **Reply shape:** the first reply is a short echo of the ticket, anything in the code that changes it, and the one question that would change the design most. Do not start building before the design is approved.
- **State of the repo:** `docs/backlog.md` ("Progress snapshot" and "Review follow-ups"). Lexicon format: `docs/superpowers/specs/2026-12-05-lexicon-format-design.md`. Storage and source: `2026-12-06-lexicon-storage-source-design.md`. The 100 verbs: `2026-12-06-jmdict-verbs-design.md` and `2026-12-06-jmdict-senses-design.md`. App switch: `2026-12-06-app-switch-design.md`. Licences: `docs/credits.md`.

---

## L3: sequencing

We are starting **L3: sequencing** in kotoburst (Epic L, `docs/backlog.md`). L1, L2, L2b and M1 are merged on `main`.

**Read first:** `CLAUDE.md`, "How we work" at the top of `docs/kickoff-prompts.md`, `docs/backlog.md` (L3, the snapshot, the design notes), the L1 format spec (Tags, "Conflicts between sources"), `src/core/lexicon-index.ts`, `src/core/lexicon-source.ts` (`interimStages`), `src/activities/conjugation/lexicon.ts`, `src/core/drip.ts`, `src/core/status.ts`, `src/core/mission.ts` (how depth is used), `content/lexicon/core.json` and `core-verbs.list.json`, `scripts/jmdict/build_core.py`.

**Where we are:** `main` is at the L2b merge (`f1cb236`). Suite: 486 unit, 39 script, 46 e2e tests, 0 type errors, build OK. The app runs on `core.json`: 100 verbs, one merged deck per activity (`conjugation-lexicon`), stages every 10 items, order = source load order, then `meta.rank` (the list order), then file order. That is an interim rule written to be replaced here.

**Goal:** derive the learning order and the stages from tags (level, then frequency, then prerequisites such as "kanji already seen"), with an owner override, and implement the tag precedence rule the L1 spec left to L3 (single-valued namespaces: highest-ranking `src` wins, ties to the earliest source; multi-valued: union).

**What the code already tells us (check it, then use it):**
- **Depth is an item count in deck order** (`progress.depth['conjugation-lexicon']`, and `unlockedItems` slices `deck.items` to it). Reordering the deck changes which words an existing learner's pool holds. The first ten must stay first, or a learner at depth 10 silently swaps verbs; decide how order changes are kept safe (keep a stable prefix, store depth differently, or accept and migrate).
- `core.json` has only `pos:` and `freq:` tags: no `jlpt:` (no recorded source), no kanji links yet (M2). So "level" and "kanji already seen" have nothing to read today; design for them without inventing data.
- `freq:` is multi-valued and mixes markers from the kanji form and the reading, so six verbs carry two `nf` ranks (review follow-up R-M1-6): the rule must say which wins (probably the lowest).
- `LexiconIndex.first/value/all` take "first source wins" or the union today; tag precedence belongs in the index, as data in code (per-namespace source ranking).
- Where the owner override lives is open: a file in the repo (diffable, like the verb list), or a setting. It must not break the progress files.
- `meta.rank` is the producer's order; decide whether it stays a tie-break or an input.

**Not in L3:** queries beyond what sequencing needs (L4), KANJIDIC2 and kanji links (M2), Anki (I), a settings UI.

**First reply:** a short echo of L3, anything in the code that changes it, and the one question that would change the design most (I expect: how an order change is kept safe for existing depth values).

---

## L4: activity queries

We are starting **L4: activity queries** in kotoburst (Epic L). L3 is merged.

**Read first:** `CLAUDE.md`, "How we work", `docs/backlog.md` (L4, C1-C4), the L1 spec (Triple view, "How this stays open for kanji activity"), `src/core/lexicon-index.ts`, `src/core/lexicon-source.ts` (`DeckBuilder`), `src/activities/conjugation/lexicon.ts` (`conjugationItems`, `groupFromPos`), `tests/fixtures/lexicon/good/{full,anki-like}.json`.

**Where we are:** `main` after L3. Today conjugation reads the lexicon through `conjugationItems(index, sections)`, an activity-specific adapter over `ids('word')`, `first(id, 'tag')`, `value`, written by hand for one activity.

**Goal:** a query shape on the index that conjugation uses ("verbs with a group, unlocked by a section") and that later activities reuse: listening (words with audio via `word-audio`/`sentence-audio` links), cloze (sentences linked to a word), kanji (by grade or frequency). The L1 spec's example is `all(kind: word, tag: pos:v5u)`.

**What the code already tells us:**
- Only one activity exists, so a general API risks guessing. Prove the shape with two real consumers: conjugation, plus a second one written against the `full` and `anki-like` fixtures (words with sentences, audio, pictures, kanji links) without building an activity.
- Links are indexed both ways (`linksFrom`, `linksTo`); unresolved and wrong-kind links are already dropped and reported, so queries need not re-check.
- `groupFromPos` encodes a JMdict rule (`v5aru` is left out); that stays activity knowledge, not query knowledge.
- Keep what is left out reportable (`leftOut` with a reason), as in `conjugationItems`.

**Not in L4:** a kanji activity (C), new UI, storage changes.

**First reply:** echo, what in the code changes it, and the one question (I expect: which second consumer proves the shape).

---

## M2: KANJIDIC2 and kanji links

We are starting **M2: KANJIDIC2 and kanji links** in kotoburst (Epic M). M1, M3, L2b and L4 are merged.

**Read first:** `CLAUDE.md`, "How we work", `docs/backlog.md` (M2, C1-C4), the L1 spec (Kanji, Links, Tags, Ids), `docs/credits.md`, `scripts/jmdict/build_core.py` and its tests, `src/core/lexicon.ts` (`TAG_NAMESPACES`, `LINK_TYPES`), `src/content/app-source.ts`, `content/lexicon/core.json`.

**Where we are:** `main` after L4. `core.json` has 100 words with `written` and furigana but no kanji entities and no `word-kanji` links.

**Goal:** an offline script (same discipline as M1) that turns KANJIDIC2 into kanji entities (`kj-<hex codepoint>`, `char`, `meanings`, `on`, `kun`, tags) for the kanji used by the core words, and adds `word-kanji` links.

**What the code already tells us:**
- KANJIDIC2 is EDRDG data under the same licence as JMdict: add it to `docs/credits.md`, carry a `kanjidic2` credit in the lexicon, and tag every fact with that `src`.
- **Its `jlpt` field is the old four-level scale (before 2010), not N5-N1.** Mapping it to `jlpt:n5..n1` would invent data; decide to skip, to keep it under a separate namespace, or to ask the owner. `grade` (1-10) fits the existing `grade` namespace. Its `freq` is a rank up to 2500 and the `freq:` value rule (`[a-z]+[0-9]{0,2}`) cannot hold it: a format registry change or a banding rule.
- A `word-kanji` link is valid only if the word's `written` contains the character (checked by the validator). Links live in the file that holds the word (`core.json`, with external `kj-…` targets); kanji entities live in their own source file. The app source currently loads `core.json` plus stored lexicons only, so a bundled `kanji` lexicon needs a loading path, and `core.json`'s `revision` must be bumped on regeneration (R-M1c-2).
- Which kanji ship (those in the 100 verbs' `written` forms, or a grade list) is an owner decision.
- Untrusted-data rules apply (see "How we work"); KANJIDIC2 has its own DTD.

**Not in M2:** a kanji activity (C), sequencing "kanji already seen" (L3 reads what M2 produces).

**First reply:** echo, what changes it, and the one question (I expect: the `jlpt` and `freq` mapping, or which kanji ship).

---

## M4: credits screen

We are starting **M4: credits screen** in kotoburst (Epic M, small). L2b is merged.

**Read first:** `CLAUDE.md`, "How we work", `docs/credits.md`, `docs/backlog.md` (M4), `src/hub/Settings.svelte`, `src/hub/settings/sections.ts` (`SETTINGS_SECTIONS`: adding a section is one entry), `src/hub/settings/SessionInfo.svelte`, `src/content/app-source.ts`, `src/core/lexicon-source.ts`, `content/lexicon/core.json` (`source.credits[]`).

**Where we are:** `main` after L2b (or later). The data carries its attribution (`source.credits[]` with `attribution`, `licence`, `url`), but nothing in the app shows it.

**Goal:** a settings section ("About" or "Credits") listing every loaded source's credits: name, licence, attribution text, link.

**What the code already tells us:**
- `Session` does not keep the lexicons; the app source holds them. A source-level `credits()` (or the lexicon list) must reach the section without the section importing core internals.
- Links come from validated data (`https:` only); open them with `rel="noopener noreferrer"`.
- **Check the EDRDG licence page before writing the copy:** the version CC BY-SA applies (4.0 or 3.0), and what an app must name and link. `docs/credits.md` records what it said when the data was taken; the reviewer could not confirm it offline.
- Stored (imported) sources will add credits later; a source with no credits shows nothing rather than an empty heading.
- e2e: the section is reachable from the hub settings and shows the JMdict credit.

**Not in M4:** the import UI (I3), any licence text beyond the attribution.

**First reply:** echo, what changes it, and the one question (I expect: where the screen lives: a settings section or a separate page).

---

## I1: Anki parse, match and enrich

We are starting **I1: Anki parse, match and enrich** in kotoburst (Epic I). L2b, M1 and M2 are merged. **Ask the owner for the real deck first** (e.g. Kaishi 1.5k) and which export they use.

**Read first:** `CLAUDE.md`, "How we work", `docs/backlog.md` (epic I and its acceptance line), the L1 spec (Words, Sentences, Media, Links, Importing a source twice, Triple view), `tests/fixtures/lexicon/good/anki-like.json`, `src/core/lexicon.ts`, `src/core/store.ts` (`put`, `RevisionError`), `src/activities/conjugation/lexicon.ts`, `scripts/jmdict/build_core.py`.

**Where we are:** `main` after M2. The format can hold an Anki-shaped source (`anki-like`: source `kaishi`, `meta.origin` = note id, `alt` spellings, links to external `jm…` words, sentences, audio and picture entities), and stored sources load into the app source. Nothing parses Anki.

**Goal:** read an Anki export, match each note's word and reading to JMdict, settle homographs by comparing the note's meaning with the glosses, keep the deck's own sentences, audio and pictures as linked entities, and list unmatched notes instead of dropping them.

**What the code already tells us:**
- **The matcher target is the problem.** `core.json` holds 100 verbs; JMdict has about 219,000 entries (about 7,100 whose first sense is a base verb and not an expression). A note whose verb is not in `core` can only enter missions if it carries JMdict's `pos:` tags, so matching needs a JMdict lookup at import time. A verbs-only lookup built offline by extending the M1 script (headword and reading to entry id, first glosses, pos) is small enough to bundle or lazy-load; matching against `core` alone is not enough. Decide this first.
- `.apkg` is a zip around SQLite (newer decks use zstd-compressed collections) and needs browser-side libraries (new dependencies); the text export is far simpler. Choose after seeing the real deck.
- The input is untrusted: zip bombs, huge media, hostile SQLite. The lexicon limits (16M characters, entity and media counts) and the media allow-list exist; parsing must respect them and never block the app.
- Imported verbs must `require` a briefing topic (I4 sets the default); unmatched or ungroupable words are reported, not guessed (see `leftOut`).
- Re-import: `put` enforces `revision`; equal is a no-op, lower is refused.

**Not in I1:** media bytes (I2), the import UI (I3), required topics (I4).

**First reply:** echo, what in the code changes it, and the one question (I expect: the deck format and field mapping, and where the JMdict lookup comes from).

---

## After these

- **I2 media storage:** audio and pictures kept on the device; the format has `bytes` and `mime` per file and a 5 MB / 500 MB limit; storage quotas and eviction are the risk.
- **I3 import UI:** a "Content" section in `SETTINGS_SECTIONS`; surfaces `Session.warnings`, `RevisionError` confirmation, and the reload prompt for a tab that lost its connection (R-L2-2).
- **I4 required topics:** default imported verbs to the matching bundled topic, import can override.
- **E1 progress export/import:** a v2 backup imported later must go through `migrateToV3` (R-L2b follow-up); `importLegacyV1` still takes a deck argument.
- **B2 N4 verbs:** reuse `scripts/jmdict/build_core.py` and the list format; `v5aru` and noun+する verbs need rules first (the group rule leaves them out).
