# kotoburst backlog

No tracker and no remote yet, so tickets live here. Size: S ≈ half a day, M ≈ a day or two, L ≈ a few days. Each ticket becomes a design, then a plan, through the usual workflow. Tickets are ordered; each lists what it needs first. **Current epic: L (lexicon core).** See the progress snapshot below for what is done and what is ready. The same state as a page: `docs/progress.html`. The old Epic A (data loader) was decomposed into L, M and I; its tickets map as A1→L1, A2→L2, A3→I3, A4→I1, A5→I4.

## Progress snapshot (2026-12-07)

`main` holds I1; branch `i2-media-storage` (I2, not merged yet) sits on it. Suite: 624 unit tests, 172 script tests (`npm run test:mining`), 46 e2e tests, 0 type errors, build OK. Nothing has been pushed or deployed (no remote). The app runs on the 100-verb lexicon (`content/lexicon/core.json`), ordered by `sequence` with the owner pins in `content/lexicon/order.json` (the order and stages for `core` are unchanged), card ids are `conjugation:<wordId>.<form>.<dir>`, and old progress migrates to v3 on first load with a backup under `progress.v2-backup`. I1 adds a script and a validated synthetic sample and changes nothing in the app: the lexicon built from the real Kaishi deck stays outside the repo. I2 adds `--media-out` to that script and, in the app, a media store (`DB_VERSION` 3) behind `Store`: `importMedia`, `getMedia` and `mediaStatus`; nothing in the UI calls them until I3, and the real bundle stays outside the repo. The app also loads `content/lexicon/kanji.json` (86 kanji from KANJIDIC2) and `core.json` links each verb to the kanji of its written form (revision 2); no activity reads them yet.

| Epic | Done | Ready next (needs met) | Waiting |
|---|---|---|---|
| L | L1, L2, L2b, L3, L4 | | |
| M | M1 (with the per-verb sense choice), M2, M3 | M4 | |
| I | I1, I2 | I3, I4 | |
| B | | B2, B3 | |
| C | | C1 | C2-C4 |
| D | | D1, D3 | D2 (after D1) |
| E | | E1, E2 | E3 (after E2) |

Kick-off prompts for the next tickets (paste one into a fresh session): `docs/kickoff-prompts.md`. Branches `l1-lexicon-format`, `l2-lexicon-storage`, `m1-jmdict-verbs`, `m1c-gloss-senses`, `l2b-app-switch`, `l3-sequencing`, `l4-activity-queries` and `m2-kanjidic2` are merged and can be deleted.

### Open questions for the owner

- Was any build with database v2 (the L2 build, before L2b) ever opened on a real device? It decides how much the L2b review's tab-mixing note matters (R-L2b-2).
- The EDRDG licence must be re-read before any release: the version CC BY-SA applies (4.0 or 3.0) and what the in-app attribution must name and link (M4 does this).
- Ten Kaishi notes stay own words because no JMdict entry clearly fits (さん, 三, 何, ちゃん, くん, やる, つもり, つい, いとこ, and つく, which has a `core` verb among its candidates). Do you want to settle them with an `--overrides` file (note id to entry id) after reading the report? The first run needs none.
- Kaishi 1.5k has no stated licence and takes its sentences, pictures and audio from other sources (`docs/credits.md`). It is used locally only; the generated lexicon and report must not be committed or shared until that is checked.
- The KANJIDIC2 dump used (`database_version` 2026-341, created 2026-12-07) lives only in `/tmp`; a re-run needs a fresh download (`https://www.edrdg.org/kanjidic/kanjidic2.xml.gz`), which may change meanings, readings and frequency bands.
- The JMdict dump used is dated 2026-12-06 and lives only in `/tmp`; a re-run needs a fresh download (`https://www.edrdg.org/pub/Nihongo/JMdict_e.gz`), which may change glosses and priority markers; `core-first-glosses.json` will flag that.

### Review follow-ups (deferred minors from the Opus reviews)

Pick these up while touching the area; none blocks a ticket.

- **L2 (store, index, session):** R-L2-1 `loadAll` throws on a stored record that is not an object instead of skipping it. R-L2-2 a tab whose connection was closed by an upgrade loses persistence silently (needs a reload prompt; I3). R-L2-3 `Session` drops `source.warnings()` when `deck()` throws, so the error screen loses the cause.
- **M1 (script):** R-M1-1 the `--out`-inside-the-dump check resolves `--out` but not `--jmdict`, so a symlinked dump directory bypasses it. R-M1-2 the output file is created mode 0600. R-M1-3 `written` is never checked against the entry's kanji forms. R-M1-4 an ambiguous furigana alignment takes the first split instead of failing. R-M1-5 malformed entries or a truncated `.gz` give a traceback, not a `build_core:` message. R-M1-6 an entry with different `ke_pri` and `re_pri` gets two `nf` markers (five verbs; L3 settled it: the lowest `nf` counts). R-M1-7 `group_of` accepts a trailing newline; an empty `written` counts as absent.
- **M1c (senses):** R-M1c-1 `"senses": [[1]]` gives a traceback (type check runs after `set()`). R-M1c-2 `core.json` changed but `source.revision` stayed 1 (resolved by M2: revision 2). R-M1c-3 the 94-gloss snapshot test needs hand edits when another verb gets `senses` or the dump is refreshed.
- **I1 (Anki):** R-I1-1 only the newest `.apkg` package format is read (older decks are refused with a message). R-I1-2 the meaning match is English word overlap with no stemming; a note whose meaning shares no word with any sense stays an own word. R-I1-3 the `Notes`, `Pitch Accent`, `Pitch Accent Notes` and `Frequency` fields are not read. R-I1-4 a sentence is linked only to its own note's word, not to other deck words it contains. R-I1-5 (resolved by I2: `--media-out` opens every declared member and skips one that fails). R-I1-6 `alt` follows JMdict's restrictions (`re_restr`, `re_nokanji`, search-only forms) and leaves out a form the lexicon cannot hold (listed under `alt_skipped`); a cut at 16 is listed under `truncated` (one word on the real deck). R-I1-7 hostile values of the wrong type (a blob `flds`, a text `due`, an encrypted or oddly compressed zip member, a JMdict entry with no `ent_seq`) end in a traceback instead of a `build_deck:` message; no file is written. R-I1-8 two media names with the same SHA-1 prefix become one entity without a check that size and type agree. R-I1-9 the pair write is not atomic if the second `os.replace` fails (a directory as `--report`); the inside-an-input-directory check uses the link's directory for a symlinked input file; `--out` or `--report` equal to `--core` or `--overrides` is not refused. R-I1-10 an override for an ignored note is accepted and unused. R-I1-11 the report does not say which overlap won a meaning match (27 of 72 on the real deck were won by gloss coverage, 22 of them by a one-word gloss), lacks the JMdict dump's hash, and the `ignored` list lacks the reading. R-I1-12 `clean_text`'s tag pattern is quadratic on a field with many `<` and no `>` (a denial of service only, within the 256 MB cap).
- **I2 (media):** R-I2-1 (resolved in the I2 review: a file already stored with the declared `file` and size is kept, not rewritten, and needs no free space; `kept` in the result). R-I2-2 the bundle's CRC-32 is not read, so a name without a 16-hex stem has only the size and magic-number checks. R-I2-3 `mediaStatus` parses the stored lexicon on each call; I3 should call it once per screen. R-I2-4 free space is read from `storage.estimate()` once per import; another tab or a second import at the same time can still hit the quota (reported as `error`). R-I2-5 Safari's private browsing cannot store media, and `persist()` may be refused without engagement (the import still works): I3 must show `error` and `persistence`. R-I2-6 a source removed and re-added at the same revision during an import still passes the per-batch check (it compares the revision only), so a few records of the old lexicon can remain. R-I2-7 a failed read of the bundle file (the file changed or was evicted mid-run) throws and loses the counts; `rejected`'s doc comment mentions unreadable files but the code does not list them. R-I2-8 a `file` name without an extension is parsed wrongly by the hash rule (the last character is dropped); I1 never makes one. R-I2-9 `--media-out` naming an existing directory fails after the lexicon and report are already written. R-I2-10 `put`, `remove` and `save` still reject with `null` in WebKit's private browsing (the transaction's error is empty), and `SourceChangedError` is not exported. R-I2-11 the reader trusts the central directory's sizes and does not read the CRC-32 (a ruling: the size, magic number and name hash are the checks).
- **M2 (kanji):** R-M2-1 `on` and `kun` keep KANJIDIC2's notation (`い.く`, `-ゆき`, `なま-`), so a card must clean them for display (C1). R-M2-2 a kanji with more than 20 meanings or readings fails the run instead of being cut; a wider kanji set (a grade list) needs a truncation rule. R-M2-3 the `freq:kd1..kd5` bands and `grade` are stored but nothing reads them yet (C, or the `needs` producer for sequencing). R-M2-4 the kanji set is only the kanji in the core verbs' written forms; new verbs bring theirs on the next regeneration of both files. R-M2-5 `kanji.json` adds about 41 KB, unminified, to the bundle (with R-L2b-6). R-M2-6 a Han character outside U+4E00-U+9FFF in a `written` form (Extension A or B such as 𠮟, compatibility ideographs) gets no link and no kanji entity, silently, in both scripts; none of the 100 verbs has one, but `core_kanji` should fail on it before such a verb is added. R-M2-7 `build_kanji.py` accepts a duplicate `<literal>` or `<header>` (the later wins), gives a cryptic error for a nested `<character>`, has no size cap on a `.gz`, and a truncated `.gz` is a traceback (R-M1-5). R-M2-8 `--out` is created mode 0600 (R-M1-2). R-M2-9 a skipped kanji lexicon gives about 96 warnings (one per unresolved link), and no screen shows `Session.warnings` yet (M4/I3); `reserved` source ids are enforced in `put` only, not on load, so a `kanji` lexicon stored before M2 still loads next to the bundled one.
- **L2b (app switch):** R-L2b-1 a card with no `legacyIds` match warns on every load. R-L2b-2 a tab still running the L2 build could write `core:` ids that migrate over newer history; prefer the record with more answers on a collision if that build ever shipped. R-L2b-3 the v3 rewrite drops progress lines it cannot parse (only the first v2 backup keeps them). R-L2b-4 the fallback in-memory store after a failed load gets no migration. R-L2b-5 `deck()` is lazy, so a bad bundled deck is found only after the v3 rewrite (the backup covers it). R-L2b-6 `core.json` adds about 81 KB, unminified, to the bundle.
- **Cleanup:** `content/conjugation/verbs.json` and `bundledSource.deck` are now test-only fixtures; remove them when those tests use the lexicon deck.

## Epic L: Lexicon core (CURRENT)

Goal: one normalized internal lexicon that every source feeds and every activity queries. Entities are words, kanji, example sentences and media (audio, pictures); typed links connect them (word→kanji, word→sentence, sentence→audio). Content stays data behind `ContentSource`: a lexicon-backed source hands `Session` and `Mission` the same `Deck` they get today, so slices 1-4 are untouched. "Graph" means typed links plus in-memory indexes built at load, not a graph database.

| ID | Ticket | Size | Needs |
|---|---|---|---|
| L1 | **Model and file format.** Entities, links, id rules (word ids from the JMdict entry id so the same word from two sources shares one progress record; character set safe for card ids), namespaced tags with provenance, `credits`, size limits, path-and-reason validation reusing the existing validators, good and bad fixtures. Spec, validators and fixtures only. **Done** (branch `l1-lexicon-format`; spec `docs/superpowers/specs/2026-12-05-lexicon-format-design.md`, code `src/core/lexicon.ts`). Bundled ids map through `legacyIds` (`core:taberu`). | M | none |
| L2 | **Storage and the lexicon-backed `ContentSource`.** Save the lexicon in IndexedDB (memory fallback, like progress); sources keep their own ids; remove a source without touching its progress. Also from L1: progress file v3 with source-independent card ids (`conjugation:<wordId>.<form>.<dir>`, v2 import still works) and the one-time migration through `legacyIds`; enforce the `revision` rule; report unresolved external links. Decide T5 here. **Done** (branch `l2-lexicon-storage`; spec `docs/superpowers/specs/2026-12-06-lexicon-storage-source-design.md`). Machinery only: the app still reads `verbs.json` and writes progress v2; nothing uses the stored lexicons yet. | M | L1 |
| L2b | **App switch to the lexicon-backed `core`.** **Done** (branch `l2b-app-switch`; spec `docs/superpowers/specs/2026-12-06-app-switch-design.md`). The app reads `content/lexicon/core.json` (100 verbs, unlocked 10 at a time; meanings are the first two JMdict glosses), card ids are `conjugation:<wordId>.<form>.<dir>`, and the stores migrate old progress through `legacyIds` and write v3, keeping the first replaced v2 text under `progress.v2-backup`. Still open from the reviews: an imported v2 backup must also go through `migrateToV3` (E1); `verbs.json` and `bundledSource.deck` are now test-only fixtures and can go once those tests use the lexicon deck; surface `Session.warnings` and ask for a reload when a tab loses its connection (I3). | S | L2, M1 |
| L3 | **Sequencing.** Derive the learning order and stages from tags (level, then frequency, then prerequisites such as "kanji already seen"), with an owner override. **Done** (branch `l3-sequencing`; spec `docs/superpowers/specs/2026-12-06-sequencing-design.md`, code `src/core/sequence.ts`, `src/core/order.ts`, `LexiconIndex.tags/rank/origin`). Sort key: owner pins, then the source that defines the word (each source keeps its block), then that source's `meta.rank`, then `jlpt:` level, then the lowest `nf`. `core` keeps its curated order, so no depth was rewritten. Tag precedence is data in `lexicon-index.ts` (`jlpt`, `grade` single-valued; the rest are unions). "Kanji already seen" is a `needs` hook with no producer yet (M2/C decide what feeds it). Still open from the review: the `needs` pass is O(n²), its cycle warning is too broad, `buildAppSource({ core })` still applies the bundled pins, and tags a later source adds to an earlier source's unranked words reorder that block (I1 migrates depth then). | M | L2, M1 |
| L4 | **Activity queries.** Conjugation asks the lexicon for verbs with a group; the query shape is what later activities (listening, cloze, kanji) reuse. **Done** (branch `l4-activity-queries`; spec `docs/superpowers/specs/2026-12-06-activity-queries-design.md`, code `src/core/lexicon-query.ts`). `select(index, kind, steps)` walks the ids of a kind, runs named steps in order and returns `{ rows, leftOut }` (first reason wins; the query gives a set, `sequence` still orders the deck). Two generic steps ship: `requiresSection(activity, sections)` and `reach(paths)` (forward link chains in preference order, first chain that reaches anything wins). Conjugation is built on it and keeps `groupFromPos` and its `first(id, 'tag')` read of `pos`; listening is proven by a test-only consumer on the `full`, `anki-like` and `core-verbs` fixtures, no activity. Backward link steps (cloze) and tag-filter steps (kanji by grade) wait for the first consumer that needs them. | M | L2 |

## Epic M: Mining (offline)

Goal: build the curated base from open data with a script in the repo, not in the app.

| ID | Ticket | Size | Needs |
|---|---|---|---|
| M1 | **JMdict pipeline for verbs.** Entry id, readings and kanji forms, glosses, part of speech and verb group from the dictionary tags (`v1`→ru, `v5*`→u, `vk`/`vs-i`→irr), priority markers as frequency tags. Writes the L1 format and replaces the illustrative ids of the ten bundled verbs with real JMdict entry ids. Includes the top-100 N5 verbs with stages (the 10 opening verbs stay stage 1), checked by the existing conjugation test. **Done** (branch `m1-jmdict-verbs`; spec `docs/superpowers/specs/2026-12-06-jmdict-verbs-design.md`). The 100 verbs are a curated headword list, not a JMdict ranking (priority markers favour news vocabulary); script `scripts/jmdict/build_core.py`, list `content/lexicon/core-verbs.list.json`, output `content/lexicon/core.json`. Not read by the app until L2b. A list entry may choose its JMdict senses (`senses`); six verbs do (休む, 戻る, 聞く, 曲がる, 通う, 上げる), spec `2026-12-06-jmdict-senses-design.md`. | L | L1 |
| M2 | **KANJIDIC2 and kanji links.** **Done** (branch `m2-kanjidic2`; spec `docs/superpowers/specs/2026-12-07-kanjidic2-kanji-links-design.md`, script `scripts/kanjidic/build_kanji.py`). The 86 kanji of the core verbs' written forms are a second bundled lexicon `content/lexicon/kanji.json` (`kj-<hex>`, English meanings, on and kun readings, `grade:` and `freq:kd1..kd5` tags, all `src: kanjidic2`); `core.json` (revision 2) gains one `word-kanji` link per kanji of each written form, derived by `build_core.py`. `jlpt` is skipped (the old four-level scale), `freq` is banded 500-wide, and `kanji` is a reserved source id next to `core`. A kanji lexicon that fails to load is skipped with a warning. Not in M2: a kanji activity (C) and a producer for `sequence`'s `needs`. | M | M1 |
| M3 | **Attribution and licence record.** JMdict and KANJIDIC2 fall under the EDRDG licence (CC BY-SA); record credits in the repo and in the lexicon. Check any community JLPT list and the exact UniDic release before using them. **Done** with M1: `docs/credits.md`; the checks are recorded as "not used yet". | S | M1 |
| M4 | **Credits screen.** Show the attribution text from `docs/credits.md` and the lexicon's `credits[]` inside the app (hub settings or an About page). | S | L2b |

## Epic I: Import

Goal: plug in an Anki deck, parse it, enrich it from the lexicon and use it in missions right away.

| ID | Ticket | Size | Needs |
|---|---|---|---|
| I1 | **Anki parse, match and enrich.** **Done** (branch `i1-anki-import`; spec `docs/superpowers/specs/2026-12-07-anki-import-script-design.md`, script `scripts/anki/build_deck.py`). An offline script, not a browser parser: it reads the newest-format `.apkg` (zip, zstd SQLite, zstd media map) in memory with Python 3.14+, matches each note's word and reading to the full JMdict dump, settles homographs by the meaning (a note's words against each sense's glosses, brackets at half weight, and a short gloss the note covers), and writes a `kaishi` lexicon plus a report outside the repo. Notes on one JMdict entry become one word; notes with no clear entry become own-id words (`kaishi-<noteid>`, tag `x-kaishi:unmatched`); an optional `--overrides` file (note id to entry id) settles them by hand. Sentences, audio and pictures are linked entities (media declared with size and a SHA-1 path; bytes stay in the `.apkg`). **On the real Kaishi 1.5k v2.4.3:** 1,501 notes: 1,418 matched, 72 settled by meaning (all read by hand), 10 own words (さん, 三, 何, ちゃん, くん, やる, つもり, つい, いとこ, つく), 1 ignored (the welcome note); 21 merged words; 1,478 words, 1,500 sentences, 4,345 media, 5,989 links; the output passes `parseLexicon` with no unresolved link. Nothing derived from the deck is committed (licence not stated, `docs/credits.md`). Not in I1: media bytes (I2), the import UI (I3), required topics (I4). | L | L2, M1 |
| I2 | **Media storage** for imported audio and pictures, kept on the device. **Done** (branch `i2-media-storage`; spec `docs/superpowers/specs/2026-12-07-media-storage-design.md`, plan `docs/superpowers/plans/2026-12-07-media-storage.md`). The bytes reach the app as a media bundle: `build_deck.py --media-out` reads each declared file from the `.apkg`, checks its size, SHA-1 and magic number against the media map, and writes a store-only zip named by each entity's `file` (a file that fails is left out of the lexicon, listed in the report and unlinked). The app reads the zip (`src/core/media-bundle.ts`, no new dependency), checks each file again (`src/core/media-check.ts`: size, magic number and the 64-bit SHA-1 prefix in the name) and keeps it in a new IndexedDB store (`DB_VERSION` 3, key `<sourceId>/<mediaId>`). `importMedia(sourceId, bundle, { storage })` asks `storage.persist()`, stops before writing when the free quota is short, writes in batches and returns `{ stored, kept, missing, rejected, ignored, bytes, persistence, error? }`; `getMedia` returns a `Blob` typed with the declared MIME type; `remove` and a replacing `put` drop the media they orphan; `MemoryStore` refuses media. **On the real Kaishi bundle:** 4,345 files, 116,067,657 bytes, none skipped (about 4 s to build); imported in Playwright's Chromium (3.5 s) and WebKit with a persistent profile (6.4 s), one mp3 and one webp played through a blob URL; `persist()` was refused in both (headless). WebKit's ephemeral session (like private browsing) cannot store a Blob in IndexedDB: `importMedia` reports that in `result.error`. After the whole-branch review: a file already stored with the declared `file` and size is kept, not rewritten; a damaged deck member is skipped and listed, not a failed run. Nothing derived from the deck is committed. Not in I2: the import UI (I3), required topics (I4), any activity that plays audio, a cache policy. | M | L2 |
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

Done: L1 → M1, L2 and M3 → L2b → L3 → L4 → M2 → I1 → I2. Next: I3 (M4 can go any time after L2b) → I4 → B2/B3 → C1–C4 → D → E, with tech debt folded in where each area is touched. T5 was decided inside L2.

## Design notes (from the Epic L discussion)

- Classification is derived by enrichment, not hand-set: namespaced tags such as `jlpt:n5`, `freq:nf03`, `pos:v5u`, each with its source recorded so a rule can say which source wins.
- There has been no official JLPT list since 2010, so N5-N1 comes from community lists: an approximate band, ranked below JMdict and KANJIDIC2 frequency data, and needing its own licence check.
- Tag precedence (L3): a single-valued namespace (`jlpt`, `grade`) takes the tag whose `src` ranks highest in `TAG_PRECEDENCE`, ties to the earliest source; other namespaces are unions. Conjugation still reads `pos` and `gloss` from the first source that states them, so an import cannot change a bundled verb's group. The owner override is the bundled `content/lexicon/order.json` (`pin`), not a setting.
- The unknown-key policy for lexicon files (reject, so typos like `requries` are caught) and the character set for ids were settled in L1; see the lexicon format spec.
