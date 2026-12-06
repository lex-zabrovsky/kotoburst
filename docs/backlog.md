# kotoburst backlog

No tracker and no remote yet, so tickets live here. Size: S ≈ half a day, M ≈ a day or two, L ≈ a few days. Each ticket becomes a design, then a plan, through the usual workflow. Tickets are ordered; each lists what it needs first. **Current epic: L (lexicon core).** L1, L2, L2b and M1, M3 are done; the next ticket is L3. The old Epic A (data loader) was decomposed into L, M and I; its tickets map as A1→L1, A2→L2, A3→I3, A4→I1, A5→I4.

## Epic L: Lexicon core (CURRENT)

Goal: one normalized internal lexicon that every source feeds and every activity queries. Entities are words, kanji, example sentences and media (audio, pictures); typed links connect them (word→kanji, word→sentence, sentence→audio). Content stays data behind `ContentSource`: a lexicon-backed source hands `Session` and `Mission` the same `Deck` they get today, so slices 1-4 are untouched. "Graph" means typed links plus in-memory indexes built at load, not a graph database.

| ID | Ticket | Size | Needs |
|---|---|---|---|
| L1 | **Model and file format.** Entities, links, id rules (word ids from the JMdict entry id so the same word from two sources shares one progress record; character set safe for card ids), namespaced tags with provenance, `credits`, size limits, path-and-reason validation reusing the existing validators, good and bad fixtures. Spec, validators and fixtures only. **Done** (branch `l1-lexicon-format`; spec `docs/superpowers/specs/2026-12-05-lexicon-format-design.md`, code `src/core/lexicon.ts`). Bundled ids map through `legacyIds` (`core:taberu`). | M | none |
| L2 | **Storage and the lexicon-backed `ContentSource`.** Save the lexicon in IndexedDB (memory fallback, like progress); sources keep their own ids; remove a source without touching its progress. Also from L1: progress file v3 with source-independent card ids (`conjugation:<wordId>.<form>.<dir>`, v2 import still works) and the one-time migration through `legacyIds`; enforce the `revision` rule; report unresolved external links. Decide T5 here. **Done** (branch `l2-lexicon-storage`; spec `docs/superpowers/specs/2026-12-06-lexicon-storage-source-design.md`). Machinery only: the app still reads `verbs.json` and writes progress v2; nothing uses the stored lexicons yet. | M | L1 |
| L2b | **App switch to the lexicon-backed `core`.** **Done** (branch `l2b-app-switch`; spec `docs/superpowers/specs/2026-12-06-app-switch-design.md`). The app reads `content/lexicon/core.json` (100 verbs, unlocked 10 at a time; meanings are the first two JMdict glosses), card ids are `conjugation:<wordId>.<form>.<dir>`, and the stores migrate old progress through `legacyIds` and write v3, keeping the first replaced v2 text under `progress.v2-backup`. Still open from the reviews: an imported v2 backup must also go through `migrateToV3` (E1); `verbs.json` and `bundledSource.deck` are now test-only fixtures and can go once those tests use the lexicon deck; surface `Session.warnings` and ask for a reload when a tab loses its connection (I3). | S | L2, M1 |
| L3 | **Sequencing.** Derive the learning order and stages from tags (level, then frequency, then prerequisites such as "kanji already seen"), with an owner override. | M | L2, M1 |
| L4 | **Activity queries.** Conjugation asks the lexicon for verbs with a group; the query shape is what later activities (listening, cloze, kanji) reuse. | M | L2 |

## Epic M: Mining (offline)

Goal: build the curated base from open data with a script in the repo, not in the app.

| ID | Ticket | Size | Needs |
|---|---|---|---|
| M1 | **JMdict pipeline for verbs.** Entry id, readings and kanji forms, glosses, part of speech and verb group from the dictionary tags (`v1`→ru, `v5*`→u, `vk`/`vs-i`→irr), priority markers as frequency tags. Writes the L1 format and replaces the illustrative ids of the ten bundled verbs with real JMdict entry ids. Includes the top-100 N5 verbs with stages (the 10 opening verbs stay stage 1), checked by the existing conjugation test. **Done** (branch `m1-jmdict-verbs`; spec `docs/superpowers/specs/2026-12-06-jmdict-verbs-design.md`). The 100 verbs are a curated headword list, not a JMdict ranking (priority markers favour news vocabulary); script `scripts/jmdict/build_core.py`, list `content/lexicon/core-verbs.list.json`, output `content/lexicon/core.json`. Not read by the app until L2b. A list entry may choose its JMdict senses (`senses`); six verbs do (休む, 戻る, 聞く, 曲がる, 通う, 上げる), spec `2026-12-06-jmdict-senses-design.md`. | L | L1 |
| M2 | **KANJIDIC2 and kanji links** (grade, frequency, readings, word→kanji links). | M | M1 |
| M3 | **Attribution and licence record.** JMdict and KANJIDIC2 fall under the EDRDG licence (CC BY-SA); record credits in the repo and in the lexicon. Check any community JLPT list and the exact UniDic release before using them. **Done** with M1: `docs/credits.md`; the checks are recorded as "not used yet". | S | M1 |
| M4 | **Credits screen.** Show the attribution text from `docs/credits.md` and the lexicon's `credits[]` inside the app (hub settings or an About page). | S | L2b |

## Epic I: Import

Goal: plug in an Anki deck, parse it, enrich it from the lexicon and use it in missions right away.

| ID | Ticket | Size | Needs |
|---|---|---|---|
| I1 | **Anki parse, match and enrich.** Read `.apkg` or the text export; match each note's word and reading to JMdict, settle homographs by comparing the note's meaning with the glosses, keep the deck's own sentences, audio and pictures as linked entities; unmatched notes are listed, not dropped silently. Check the real deck (e.g. Kaishi 1.5k) before fixing the field mapping (owner input needed). MeCab with UniDic only if sentence notes need splitting. | L | L2, M1 |
| I2 | **Media storage** for imported audio and pictures, kept on the device. | M | L2 |
| I3 | **Import UI.** An app-level "Content" section in hub settings (`src/hub/settings/sections.ts`): choose a file, preview what it adds, add, list, remove. Clear errors for a rejected file. | M | L2 (I1 for Anki files) |
| I4 | **Choosing what imported verbs require.** They need a briefing topic that unlocks them; default to the matching bundled topic, let the import override. | S | I1 |

Acceptance for L, M and I together: import a deck, see its verbs enter the mission through the normal drip in the derived order, remove it, progress on bundled verbs unchanged, unmatched notes listed, and a malformed file never breaks the app.

## Epic B: Core deck growth

| ID | Ticket | Size | Needs |
|---|---|---|---|
| B1 | Moved into M1 (about 100 beginner verbs from a curated list). | | |
| B2 | **N4 verbs** as later stages, with any new rule exceptions surfaced in briefing topics or insights. | M | M1 |
| B3 | **Question and example coverage for new patterns** (e.g. the honorific verbs), keeping the distinct-verb test green. | S | M1 |

## Epic C: Kanji activity

| ID | Ticket | Size | Needs |
|---|---|---|---|
| C1 | **Design.** What a kanji card asks (reading, meaning, both directions), briefing topics, unlocking, how it reuses the cards, insights and meter. | S | none |
| C2 | **Activity scaffold.** Register the activity in the hub with its own briefing and mission, including setup. | M | C1 |
| C3 | **Starter kanji deck** and its lessons as data. | M | C2 |
| C4 | **Kanji through the lexicon.** Check that the lexicon and its queries cover kanji without a special case. | S | C3, L4, M2 |

## Epic D: Stats and retention

| ID | Ticket | Size | Needs |
|---|---|---|---|
| D1 | **Answer history.** Record a compact per-day log (answers, correct) in progress; extend the progress file version and keep v1/v2 import working. | M | none |
| D2 | **Real dashboard.** Streak across days, accuracy over time, per-activity detail, honest empty states. | M | D1 |
| D3 | **Due forecast.** Cards due today and tomorrow, shown in the hub. | S | none |

## Epic E: Portability

| ID | Ticket | Size | Needs |
|---|---|---|---|
| E1 | **Progress and lexicon export/import** in hub settings (file download and upload), merge rules as in save. | M | L2 |
| E2 | **Installable web app** (manifest, offline shell) for phone use. | S | none |
| E3 | **Native wrapper spike** for Android/iOS/Windows; decide the wrapper only after E2. | M | E2 |

## Tech debt (from earlier reviews)

Small items to pick up while touching the area; none blocks a feature.

- T1 Focus is lost after ticking a topic; heading levels inside cards are off (h3 content headings under h3 labels).
- T2 Mission card still transitions `border-color` though the glow now uses `box-shadow`.
- T3 Tests: missing half-width/full-width cases for answers; stale e2e comments; the red-flash e2e reads two halves in sequence and could flake; the meter geometry test checks endpoints but not corner shape.
- T4 Insight card: the global `.lbl` margin leaks into the label, and the heading may be announced as one word.
- T5 **Decided in L2.** Invalid bundled deck or lessons still block; invalid bundled insights degrade to none with a `Session.warnings` entry; a stored or imported lexicon that fails is skipped and reported. The source-without-insights test exists.
- T6 Slice 2 leftovers: Cue SVG slightly off-centre, duplicate title and `aria-label`, duplicate `data-testid="stats"`, "Go to mission" sits inside the setup panel.
- T7 Random gradient id in the meter; fine now, replace with a stable per-instance id.

## Suggested order

L1 → M1 and L2 in parallel (M3 alongside M1) → L2b → L3 → L4 → M2 → I1 → I2 → I3 → I4 → B2/B3 → C1–C4 → D → E, with tech debt folded in where each area is touched. T5 was decided inside L2.

## Design notes (from the Epic L discussion)

- Classification is derived by enrichment, not hand-set: namespaced tags such as `jlpt:n5`, `freq:nf03`, `pos:v5u`, each with its source recorded so a rule can say which source wins.
- There has been no official JLPT list since 2010, so N5-N1 comes from community lists: an approximate band, ranked below JMdict and KANJIDIC2 frequency data, and needing its own licence check.
- The unknown-key policy for lexicon files (reject, so typos like `requries` are caught) and the character set for ids were settled in L1; see the lexicon format spec.
