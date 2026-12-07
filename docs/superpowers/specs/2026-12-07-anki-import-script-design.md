# Anki parse, match and enrich (I1): design

Status: approved by the owner. Date: 2026-12-07. Ticket: I1 in `docs/backlog.md`. Builds on `2026-12-05-lexicon-format-design.md`, `2026-12-06-jmdict-verbs-design.md` and `2026-12-07-kanjidic2-kanji-links-design.md`.
Items marked **[call]** are the writer's decisions, not agreed in conversation. Everything else was stated or approved by the owner.

## Intent and why

The owner studies from Kaishi 1.5k, an Anki deck. The lexicon format was built to hold an Anki-shaped source next to the curated base: the deck's words tied to JMdict ids, its own sentences, audio and pictures as linked entities. I1 turns the real deck into that source, so later activities can use the deck's sentences and audio (listening, cloze) and the import UI (I3) has a real file to take.

## Decided with the owner

- **I1 is an offline script**, not a browser parser. It reads the `.apkg`, writes a lexicon file and a report, and nothing in the app parses Anki. Reading someone else's `.apkg` inside the app waits for a later ticket. Reason found in the deck: the release is only the newest Anki format (zstd-compressed SQLite and a zstd media map), which would need a browser zstd library, while Python 3.14+ reads all of it with the standard library.
- **The deck is Kaishi 1.5k v2.4.3** (`Kaishi.1.5k.v2.4.3.apkg`, 108,692,963 bytes, SHA-256 `33da6f5a8b5d5cf12ccd79f6279775fc44b1de54159aad189a2e691386fce464`, from the `donkuri/kaishi` GitHub releases).
- **Notes that cannot be tied to one JMdict entry are kept as the deck's own words** (id `kaishi-<noteid>`, the note's reading and meaning, its sentence, audio and picture linked, no JMdict tags) **and listed in the report with the reason**.

## What the real deck looks like

1,500 notes plus one welcome note (no reading), one note type with 14 fields: `Word`, `Word Reading`, `Word Meaning`, `Word Furigana`, `Word Audio`, `Sentence`, `Sentence Meaning`, `Sentence Furigana`, `Sentence Audio`, `Notes`, `Pitch Accent`, `Pitch Accent Notes`, `Frequency`, `Picture`. Fields hold HTML (`<b>`, `<br>`, `<img>`) and `[sound:file]`; furigana uses Anki's `私[わたし]` syntax. Matched against the 2026-12-06 JMdict dump on (word, reading): 1,420 notes match one entry, 76 match several (いる: 10), 4 match none (`何` / `なに・なん`, `四`, `七`, katakana `パン`). 16 JMdict entries are the single match of two or three notes each: two senses of one word (聞く as hear and ask, 起きる, 高い, 結構) or two spellings of one entry (開く and 空く, 探す and 捜す, 早い and 速い). Fields carry HTML entities such as `&nbsp;`, and six of the 77 multi-match notes have a `core` verb among their candidates (いる, ある, する, あげる, くれる, つく). 416 notes are verbs (96 of the 100 `core` verbs are among them), 665 are nouns, the rest adverbs, adjectives and others. The media map lists 4,354 files (2,972 mp3, 1,331 webp, 35 png, 16 jpg; 116 MB; largest 537 KB), each with a name, size and SHA-1; 255 names contain characters the lexicon's `file` rule forbids.

## Goals

1. `python3 -I scripts/anki/build_deck.py --apkg PATH --jmdict PATH --out LEXICON --report REPORT [--overrides PATH] [--revision N]` produces a lexicon in the L1 format that passes `parseLexicon` and a report of everything not matched cleanly.
2. Same inputs give the same bytes. Re-importing a changed deck is the owner's `--revision`.
3. Every fact is attributed: JMdict facts `src: jmdict`, deck facts `src: kaishi`, each with a credit in the file.
4. Nothing is guessed and nothing is dropped silently: every note ends as a matched word, a note merged into a matched word, an own-id word, or an ignored note, and each non-trivial outcome is a line in the report.
5. The generated file never has a duplicate id: notes that match the same JMdict entry become one word.

## Non-goals and anti-goals

- No media bytes (I2): the media entities carry name, MIME, size and a stable path only. No import UI (I3), no required topics (I4), no MeCab.
- The pitch accent, `Frequency`, `Notes` and `Pitch Accent Notes` fields are not read. The deck's `Frequency` is not turned into a `freq:` tag.
- Anti-goals: the deck, its media, the generated lexicon or the report committed to the repo; a script that trusts its input; a guessed match; any change to what `core` says about a word.

## Constraints

- **Licence.** The Kaishi repository has no licence file, and its README says the sentences come from "various Core decks", the pictures from irasutoya and the audio partly from NHK-2016, JLPT Tango and the AJT add-on. So nothing derived from the deck's content enters the repo. Only the script and a synthetic test deck do. `docs/credits.md` records the deck as used locally, not redistributed, with the README's credits and the "check before any sharing" note. JMdict facts in the output keep the JMdict credit.
- **Untrusted data.** The `.apkg` and the JMdict dump live in their own new directories outside the repo. The script is a single file, standard library only, `python3 -I`, and Python 3.14 or newer (`compression.zstd`; it fails with a clear message otherwise). It never extracts to disk: zip members are read in memory by name, and the collection is opened from memory (`sqlite3.Connection.deserialize`, read-only queries). Decompression is capped: collection at 256 MB, media map at 16 MB, and the zip's declared sizes are checked before reading. Media members are never read (the map has the size and SHA-1). Member names from the zip are never used as paths. The JMdict dump is read as `build_core.py` does: its DTD is never given to the parser.
- The lexicon limits hold: 50,000 words, 100,000 sentences, 100,000 media, 5 MB per media file, 500 MB declared media, 16M characters.
- `src/core/**` is untouched unless a test finds a gap. Tests first.

## Approaches

- **A. Offline script producing a local lexicon file (chosen).** Full JMdict access, no new browser dependency, same discipline as M1 and M2. Cost: the app cannot read an `.apkg` by itself.
- **B. Browser-side parser (rejected by the owner).** In-app import for anyone, but needs a zstd and SQLite library in the bundle, and a JMdict lookup shipped with the app.
- **Script shape:** one file for read, match and write. **[call]** Reading the deck, matching, and writing are kept as separate functions inside it, so each is testable. The alternative, a package of modules, breaks the single-file rule (with `-I` there is no sibling import).

## What the script writes **[call]**

**Source:** id `kaishi`, title `Kaishi 1.5k (<deck version>)`, `revision` from `--revision` (default 1), credits `kaishi` (name, licence `not stated`, the README's attribution line, the repository URL) and `jmdict` (as in `core.json`).

**Order:** notes in the order of their cards' `due` (the deck's learning order, not the note id, since the first cards were reordered); position is `meta.rank`, the note id is `meta.origin` (`anki:<id>`).

**Words**
- *Matched note:* id `jm<ent_seq>`; `reading` from the note's `Word Reading`; `written` from `Word` when it holds a kanji; `furigana` from `Word Furigana` when it rebuilds `written` and agrees with `reading` (else omitted, listed); `glosses` and `pos:` tags from the best JMdict sense (below); `freq:` tags from the entry's priority markers as in M1; `alt` for the entry's other spellings the note does not use, up to 16. `meta.note` holds the deck's own meaning text. A verb already in `core` shares the id; `core` keeps its glosses and tags because the first source wins (L3).
- *Notes sharing an entry* **[call]**: when several notes match (or resolve to) the same JMdict entry, they become one word `jm<ent_seq>`. The note with the lowest `due` supplies `reading`, `written`, `furigana`, `meta.rank` and `meta.origin`. `glosses` are the first note's best sense followed by the other notes' best senses, without repeats (at most 20); `pos:` tags are the union. A later note's different spelling or reading goes to `alt` (at most 16). `meta.note` lists the deck's meanings, joined with `; ` (cut to 500 characters, listed if cut). Every merged note's sentence, audio and picture is linked to the word. Progress is keyed by the word, so one word is one set of cards. The report lists each merge with all note ids.
- *Own-id note:* id `kaishi-<noteid>`; the note's reading and written form; `glosses` the note's meaning (cleaned); a tag `x-kaishi:unmatched`.
- The deck's fields are stripped of HTML tags and have HTML entities decoded (`&nbsp;` becomes a space; the text is also NFKC-folded for matching only). Anything over a limit fails the run naming the note.

**Sentences:** one per note with a sentence: id `kaishi-s<noteid>`; `text` the plain sentence, `translation` the meaning, `furigana` from `Sentence Furigana` when it rebuilds `text` (else omitted, listed). Linked `word-sentence` from its word.

**Media:** one entity per distinct file, from the media map: id `kaishi-a<sha1[:16]>` or `kaishi-p<sha1[:16]>`, `kind` and `mime` from the extension (mp3 `audio/mpeg`, webp, png, jpg), `bytes` the declared size, `file` `audio/<sha1[:16]>.<ext>` or `img/<sha1[:16]>.<ext>` (the stable name I2 will resolve to bytes). A file over 5 MB, of another type, or missing from the map is listed and not declared. Links: `word-audio` from `Word Audio`, `sentence-audio` from `Sentence Audio`, `word-image` from `Picture`.

## Matching **[call]**

1. Normalize the note's word and reading (strip HTML, trim, fold width).
2. Look up (word, reading) against JMdict's kanji and kana forms. A reading with `・` (`なに・なん`) is tried per part. Katakana against hiragana readings is folded.
3. One entry: matched. None: own-id note, reason `no JMdict entry`.
4. Several: score each entry's senses by the share of words of the note's meaning found in the sense's glosses (lower-cased, stopwords and bracketed text dropped). If the best entry-and-sense scores at least 0.5 and beats the next best by at least 0.2, it wins (**resolved by meaning**, listed). Otherwise the note is an own-id note, reason `ambiguous`, with the candidate ids in the report.
5. The sense that scored best (the first when nothing overlaps) supplies `glosses` and `pos`; this is how a homograph's group is settled.
6. **Overrides [call]:** an optional `--overrides` JSON file maps a note id to a JMdict entry id (`{"1500000000001": 1352320}`). It is checked first, must name an entry that contains the note's word or reading, and fails the run if a key is not a note of the deck or an entry is wrong. An override marks the note `resolved by override` in the report. The owner fills it from the report after the first run; the file holds only ids, no deck text, and may be kept in the repo (`content/lexicon/kaishi-overrides.json`) or passed from elsewhere. A first run without it is complete: those notes are own-id words.
7. An own-id word whose candidates include a word already in `core` is reported as a separate warning (`ambiguous, a candidate is in core`), because it duplicates a verb once I4 gives imported words a required topic; the report is where the owner decides the override.

Bracketed text in a gloss is kept when scoring (it often carries the deciding word, e.g. `(receiver is…)`), at half weight. The thresholds are the writer's starting values; the builder tunes them on the real deck so that no resolved match is wrong in a spot-check of every resolved note, and records the final values.

## The report

JSON with the deck version, the input hashes, counts (notes, matched, merged, resolved by meaning, resolved by override, own-id, ignored, media declared and skipped) and one list per outcome with the note id, word, reading, reason and candidates. The welcome note is listed as ignored (`no reading`). Printed as a short summary too.

## Tests

- `scripts/anki/test_build_deck.py` with a synthetic `.apkg` built by the test (zip, zstd-compressed SQLite, zstd media map, a few notes: a unique match, two notes on one entry (merged), a homograph resolved by meaning, one resolved by override, a candidate in `core`, an ambiguous one, an unmatched one, a kana-only word, a sentence with and without usable furigana, shared audio, an oversized media file) and a JMdict fragment. Cases: each outcome and its report line; order by `due`; hostile input (an override naming a missing note or a wrong entry, zip bomb, oversized declared size, a hostile DTD in the JMdict fragment, member names with `../`, a truncated zstd stream, a corrupt SQLite, a missing field in the note type); deterministic bytes; atomic write; `--out` or `--report` inside an input directory refused.
- A committed synthetic output `tests/fixtures/anki/kaishi-sample.json` (the script's output for the synthetic deck, byte-compared in the Python test) is validated by `parseLexicon` in a TS test, loaded with `core` and `kanji` through `buildIndex`, and passed to `buildAppSource({ lexicons })`: no unresolved link, the conjugation deck unchanged (imported verbs have no required topic yet and are reported left out).
- `npm run test:mining` runs the new directory.
- After the build, a manual check on the real deck (run outside the repo, nothing committed): the lexicon validates with `parseLexicon`, counts agree with the table above, and the report's resolved-by-meaning list is read by hand.

## Hand-offs

I2 (media bytes: resolve `file` to the `.apkg` member by SHA-1), I3 (import the lexicon file, its credits and `x-kaishi:unmatched` tag shown), I4 (required topics), sequencing for Kaishi's block, and in-app `.apkg` reading.

## Docs and tracker

`docs/credits.md` gets a Kaishi section (what, where from, version and hash, licence unstated, what the repo holds and does not hold, how it was used), the backlog I1 row and snapshot, and the `progress-data` block in `docs/progress.html` change in the same commit as the done mark.

## Left to the builder

The file name and function names, the exact stopword list and token rule for the meaning overlap, the protobuf reader for the media map (name, size, SHA-1), the report's exact JSON keys, the synthetic deck's contents, the commit split, and the final matching thresholds (recorded in the spec's follow-up note and in `docs/credits.md`).

## Built (follow-up note, 2026-12-07)

- **Final matching values:** accept a candidate at 0.5 or more with a lead of 0.2 or more; bracketed text at half weight (as drafted). **Added:** a sense scores the larger of two overlaps, the share of the note's words found in the sense's glosses and the share of one gloss's words found in the note, so a long note meaning settles on a short gloss (あなた: a note meaning such as "you (used toward someone you do not know)" against the gloss "you"). Two entries the meaning covers equally stay ambiguous.
- **Additions to the plan:** `--core` (a `core.json` whose ids feed the "a candidate is in core" warning); a note whose reading is not kana is ignored with a reason; JMdict readings the lexicon cannot hold (half-width kana, a wave dash) stay out of `alt` and are listed under `alt_skipped`; the reader patches the SQLite header's WAL flag on its own in-memory copy, because Anki saves the collection in WAL mode.
- **The real deck (Kaishi 1.5k v2.4.3, JMdict 2026-12-06):** 1,501 notes: 1,418 matched, 72 settled by meaning (all read by hand), 10 own words, 1 ignored (the welcome note); 21 merged words; 1,478 words, 1,500 sentences, 4,345 media, 5,989 links, 9 furigana fields omitted and listed, 1 `alt` list cut at 16 and listed. The output passes `parseLexicon` and `buildIndex` with `core` and `kanji` and no unresolved link. No overrides file is committed.
- **Added after the whole-branch review:** the collection is read with `trusted_schema` off, SQLite's defensive mode, a step budget, and a check that `notes`, `fields` and `cards` are ordinary tables (a crafted view made the read use 8 GB); every field the script reads must exist in the note type, and an import that yields no word fails; the lexicon limits are checked before anything is written (a value over a limit fails the run naming the note); `alt` follows JMdict's `re_restr`, `re_nokanji` and search-only markers and drops katakana duplicates of the word's own form; the committed tests carry only invented sentences and meanings.
