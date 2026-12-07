# Anki parse, match and enrich (I1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. The kick-off prompt names native execution, so this plan runs with `superpowers:executing-plans`.

**Goal:** An offline script that turns the Kaishi 1.5k `.apkg` and a JMdict dump into a `kaishi` lexicon file and a report, both kept outside the repo.

**Architecture:** One single-file script, `scripts/anki/build_deck.py`, in four layers: read the deck, read JMdict, match notes, assemble the lexicon and report. The `.apkg` is never extracted to disk. The only committed output is a synthetic sample that a TypeScript test validates with the real `parseLexicon`.

**Tech Stack:** Python 3.14+ standard library (`zipfile`, `sqlite3`, `compression.zstd`, `unittest`), TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-anki-import-script-design.md`

## Global Constraints

- Branch `i1-anki-import`, created from `main` before Task 1. Never push or deploy. Tests first, each watched failing. Commit subjects in Conventional Commits style, imperative, under about 70 characters, no body; end each message with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- **Nothing derived from the Kaishi deck's content is committed**: not the deck, media, generated lexicon or report. Tests use a synthetic deck built in the test. The overrides file may hold only note ids and JMdict ids.
- Single file, standard library only, run as `python3 -I`, Python 3.14+ (`compression.zstd`; fail with a clear message below that). Errors print `build_deck: <message>` and exit 1. Atomic writes (temp file, `os.replace`); `--out`, `--report` and `--overrides` never inside an input's directory.
- Inputs: deck `Kaishi.1.5k.v2.4.3.apkg` (directory in `/tmp/kb-kaishi.path`), JMdict `/tmp/kb-jmdict.aXw3bI/JMdict_e` (dated 2026-12-06), `content/lexicon/core.json`. Never copy them into the repo.
- Caps: collection 256 MB decompressed, media map 16 MB, at most 100,000 zip members; a member's declared size is checked before it is read; zip member names are never used as paths; media members are never read (the map has size and SHA-1).
- Output ids: matched `jm<ent_seq>`; own-id words `kaishi-<noteid>`; sentences `kaishi-s<noteid>`; media `kaishi-a<sha1[:16]>` (audio) and `kaishi-p<sha1[:16]>` (image); `file` `audio/<sha1[:16]>.<ext>` or `img/<sha1[:16]>.<ext>`. MIME: mp3 `audio/mpeg`, webp `image/webp`, png `image/png`, jpg `image/jpeg`; other types, files over 5,000,000 bytes, or names missing from the map are listed, not declared.
- Source id `kaishi`, credits `kaishi` and `jmdict` (as in `core.json`); tags: JMdict facts `src: "jmdict"`, own-id marker `x-kaishi:unmatched` with `src: "kaishi"`. Every word and sentence has `meta.origin` `anki:<noteid>`; `meta.rank` is the position by `(cards.due, note id)`.
- Matching starting values: accept a candidate scoring at least 0.5 and at least 0.2 ahead of the next; bracketed gloss text counts at half weight. Final values are set in Task 8 and recorded.

## Review Focus

1. A hostile `.apkg` (zip bomb, oversized declared size, truncated zstd, corrupt SQLite, `../` member names, a missing note-type field, an old-format deck): a clear `build_deck:` error, no output file, nothing written to disk (Task 1).
2. Notes that match the same JMdict entry: one word, no duplicate id, every sentence, audio and picture linked (Task 5).
3. An override naming a missing note, a note's wrong entry, or a malformed file: the run fails naming it (Tasks 3 and 6).
4. Media: non-ASCII names, one file used by many notes (one entity), a name missing from the map, an oversized or unsupported file: no dangling link, each listed (Tasks 4 and 5).
5. HTML and `&nbsp;` in fields, furigana that does not rebuild the text, a note with no reading or no meaning: omitted and listed, and the output always passes `parseLexicon` (Tasks 4, 5 and 7).

---

### Task 1: Read the `.apkg`

**Files:**
- Create: `scripts/anki/build_deck.py` (reader only), `scripts/anki/test_build_deck.py`

**Interfaces:**
- Produces: `read_deck(path: str) -> dict` with `notes` (list of `{'id': int, 'fields': dict[str, str]}` ordered by `(cards.due, note id)`), `media` (`{name: {'size': int, 'sha1': str}}`) and `version` (text such as `2.4.3` from the welcome note's `(version X.Y.Z)`, else `unknown`). Raises `ValueError` for everything refused. Test helper `make_apkg(path, notes, media, *, version_byte=3, ...)` in the test file builds a synthetic deck (zip of `meta`, zstd-compressed SQLite `collection.anki21b` with `notetypes`, `fields`, `notes`, `cards`, a zstd protobuf `media` map, numbered members).

- [ ] **Step 1: Write the failing tests:** a synthetic three-note deck reads back with notes in `due` order (not id order), the 14 field names mapped, media map `{name: size, sha1}`, version from the welcome note; cards of other note types are ignored. Refused with `ValueError`: `meta` version other than 3; a missing `Word` field; a collection over the cap (cap lowered for the test); a declared member size over the cap; more than the member cap; a truncated zstd stream; a corrupt SQLite; a media map with a repeated or `../` name is kept as data but never used as a path (assert no file is created in the working directory).
- [ ] **Step 2: Run** `python3 -B -I -m unittest discover -s scripts/anki -p "test_*.py"`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `read_deck`: open with `zipfile`, check the member count and declared sizes, read `meta` (protobuf varint field 1 must be 3), decompress `collection.anki21b` with a size-capped `ZstdDecompressor`, open it with `sqlite3.connect(':memory:')` + `deserialize` and register a `unicase` collation, find the note type that has a field named `Word`, read its notes, read the media map (repeated message, field 1 = name, 2 = size, 3 = SHA-1 bytes as hex).
- [ ] **Step 4: Run** the same command. Expected: all pass.
- [ ] **Step 5: Commit** `feat(anki): read the newest .apkg format in memory`.

### Task 2: Read JMdict

**Files:**
- Modify: `scripts/anki/build_deck.py`, `scripts/anki/test_build_deck.py`; Create: `scripts/anki/fixtures/jmdict-fragment.xml`

**Interfaces:**
- Produces: `read_jmdict(path: str) -> dict` with `entries` (`{ent_seq: {'kebs': [...], 'rebs': [...], 'senses': [{'pos': [...], 'glosses': [...]}], 'pri': {form_text: [markers]}}}`), `forms` (`{(written_or_reading, reading): [ent_seq, ...]}` over every kanji and kana spelling) and `date`. A gzip copy reads the same.

- [ ] **Step 1: Write the failing tests** on a fragment of about eight entries copied in the shape of the dump (including 食べる, 聞く with two senses, 開く and 空く as separate entries, a kana-only entry, an entry with two readings): `forms[('食べる','たべる')]`, `forms[('たべる','たべる')]`, gloss and `pos` per sense, `pri` markers per form, the date; hostile DTDs (a bomb, an external entity, a declaration hidden behind a fake `]>` in a comment) are never expanded, as in `scripts/jmdict/test_build_core.py`.
- [ ] **Step 2: Run** the test command. Expected: FAIL.
- [ ] **Step 3: Implement** `read_jmdict` with the same DTD discipline as `build_core.py`'s `read_entries` (only declared code names are read; a DTD written by the script expands each to itself), keeping every entry.
- [ ] **Step 4: Run** the test command. Expected: all pass.
- [ ] **Step 5: Commit** `feat(anki): read the JMdict dump for matching`.

### Task 3: Match notes to entries

**Files:**
- Modify: `scripts/anki/build_deck.py`, `scripts/anki/test_build_deck.py`

**Interfaces:**
- Consumes: `read_deck`, `read_jmdict` results.
- Produces: `clean_text(html: str) -> str` (tags removed, entities decoded, whitespace folded); `match_notes(notes, jm, overrides: dict[int,int], core_ids: set[str]) -> list[dict]` in note order, each `{'note': note, 'status': 'ignored'|'matched'|'meaning'|'override'|'own', 'entry': int|None, 'sense': int|None, 'reason': str|None, 'candidates': list[int], 'in_core': bool}`; `load_overrides(path: str, note_ids: set[int], jm: dict) -> dict[int,int]`.

- [ ] **Step 1: Write the failing tests:** `clean_text('<b>私</b>は&nbsp;<br>x')` gives `私は x`; a note with no reading is `ignored` (`no reading`); with no meaning `ignored` (`no meaning`); one candidate is `matched`; two candidates where the note meaning clearly overlaps one entry's senses is `meaning` and `sense` is the best-scoring sense; a tie or a gap under 0.2 is `own` with `reason` `ambiguous` and all candidates listed; no candidate is `own` (`no JMdict entry`); `なに・なん` is tried per part; katakana against a hiragana reading matches; a synthetic あげる-style pair where only a bracketed gloss tells them apart resolves (bracketed text kept at half weight); `in_core` is true when a candidate's `jm<id>` is in `core_ids`. Overrides: an override wins over everything and is `override`; `load_overrides` rejects a note id not in the deck, an entry id absent from JMdict, an entry that contains neither the note's word nor reading, and a non-object or non-integer file, naming the offender.
- [ ] **Step 2: Run** the test command. Expected: FAIL.
- [ ] **Step 3: Implement** both functions as specified (NFKC folding for matching only; token scoring = share of the note meaning's word tokens found in a sense's glosses).
- [ ] **Step 4: Run** the test command. Expected: all pass.
- [ ] **Step 5: Commit** `feat(anki): match notes to JMdict entries`.

### Task 4: Furigana, media references and media entities

**Files:**
- Modify: `scripts/anki/build_deck.py`, `scripts/anki/test_build_deck.py`

**Interfaces:**
- Produces: `parse_furigana(text: str, plain: str) -> list[list[str]] | None` (Anki `私[わたし]` syntax and `<b>` markup to segments, `None` when the bases do not rebuild `plain` or a reading is not kana); `media_refs(field: str) -> list[str]` (names from `[sound:name]` and `<img src="name">`); `media_entity(name: str, deck_media: dict) -> tuple[dict | None, str | None]` (the entity, or `None` and the reason).

- [ ] **Step 1: Write the failing tests:** ` 食[た]べます` and `<b>犬[いぬ]</b>は 庭[にわ]にいます。` give the expected segments; text that does not rebuild `plain`, or a reading with a Latin letter, gives `None`; `media_refs` finds one sound, one image, none, and a name with `&amp;`; `media_entity` for a Japanese-named mp3 returns `id 'kaishi-a' + sha1[:16]`, `mime 'audio/mpeg'`, `file 'audio/<sha1[:16]>.mp3'`, `bytes` the declared size; webp, png, jpg map to `kaishi-p…` and `img/…`; a `.gif`, a file over 5,000,000 bytes and a name missing from the map return `None` and a reason.
- [ ] **Step 2: Run** the test command. Expected: FAIL.
- [ ] **Step 3: Implement** the three functions.
- [ ] **Step 4: Run** the test command. Expected: all pass.
- [ ] **Step 5: Commit** `feat(anki): parse furigana and declare media`.

### Task 5: Assemble the lexicon and report

**Files:**
- Modify: `scripts/anki/build_deck.py`, `scripts/anki/test_build_deck.py`

**Interfaces:**
- Consumes: Tasks 1-4.
- Produces: `build_lexicon(results, deck, jm, revision: int) -> tuple[dict, dict]` returning the lexicon (`format`, `version`, `source`, `words`, `sentences`, `media`, `links`; empty sections left out) and the report (`deck` version, input hashes are added by `main`, `counts`, and one list per outcome: `ignored`, `meaning`, `override`, `merged`, `own`, `furigana_omitted`, `media_skipped`, `truncated`, each entry with the note ids, word, reading, reason and candidates).

- [ ] **Step 1: Write the failing tests** on the synthetic deck (a unique match, two notes on one entry, a homograph resolved by meaning, one by override, an own-id note with a `core` candidate, a kana-only word, a sentence with and without usable furigana, one audio file used by two notes, an oversized media file, the welcome note):
  - matched word: id `jm<seq>`, reading from the note, `written` only when it holds a kanji, `furigana` only when it rebuilds `written` and agrees with the reading (else omitted and listed), `glosses` and `pos:` tags `src jmdict` from the best sense, `freq:` tags from the form's markers, `meta` `{origin, rank, note}`;
  - two notes on one entry give one word: the earlier note's fields, glosses from both best senses without repeats (at most 20), a later spelling in `alt` (at most 16), `meta.note` the meanings joined by `; ` and cut to 500 characters (listed when cut), both notes' sentence, audio and picture linked, one `merged` report line with both note ids;
  - own-id word: id `kaishi-<noteid>`, glosses the cleaned meaning, tag `x-kaishi:unmatched` `src kaishi`, its media still linked, `in_core` giving an `own` report line with the warning;
  - sentences `kaishi-s<noteid>` with `translation` and the `word-sentence` link; shared audio is one media entity with two `sentence-audio` links; skipped media have no link;
  - rank follows `(due, id)`; the same input twice gives equal dicts; every id is unique.
- [ ] **Step 2: Run** the test command. Expected: FAIL.
- [ ] **Step 3: Implement** `build_lexicon` (source title `Kaishi 1.5k (<version>)`, credits `kaishi` with licence `not stated` and the README's attribution line, and `jmdict` as in `core.json`).
- [ ] **Step 4: Run** the test command. Expected: all pass.
- [ ] **Step 5: Commit** `feat(anki): assemble the kaishi lexicon and its report`.

### Task 6: Command line, safety and the validated sample

**Files:**
- Modify: `scripts/anki/build_deck.py`, `scripts/anki/test_build_deck.py`, `package.json` (`test:mining` also runs `scripts/anki`)
- Create: `tests/fixtures/anki/kaishi-sample.json`, `tests/kaishi-sample.test.ts`

**Interfaces:**
- Produces: `main(argv) -> int` with `--apkg`, `--jmdict`, `--out`, `--report`, optional `--overrides`, `--core` (a `core.json` whose word ids feed the `in_core` warning; the spec's item 7 needs them) and `--revision` (default 1); the report gains the SHA-256 of the `.apkg` and the JMdict date.

- [ ] **Step 1: Write the failing tests:** `main` on the synthetic deck exits 0 and writes both files with a trailing newline and unescaped Japanese; a second run gives identical bytes; a failing run (bad override, corrupt deck) exits 1, prints `build_deck:`, leaves no file and keeps a previous output; `--out`, `--report` or `--overrides` inside the deck's or the dump's directory is refused; the output equals `tests/fixtures/anki/kaishi-sample.json` byte for byte (`python3 -I scripts/anki/test_build_deck.py --write-sample PATH` regenerates it, and is run once to create it). In `tests/kaishi-sample.test.ts`: the sample passes `parseLexicon`; with `core` and `kanji` loaded through `buildIndex` it has no unresolved link; `buildAppSource({ lexicons: [sample] })` gives the same conjugation deck ids and stages as without it, and its warnings report the imported verbs left out.
- [ ] **Step 2: Run** `npm run test:mining` and `npx vitest run tests/kaishi-sample.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `main` (as `build_kanji.py`'s: `_inside` on realpaths, `mkstemp` in the output directory, `os.replace`, errors caught as `ValueError`, `OSError`, `zipfile.BadZipFile`, `sqlite3.Error`, `ET.ParseError`) and the version check; add `scripts/anki` to the `test:mining` script.
- [ ] **Step 4: Run** `npm run test:mining` and `npx vitest run`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(anki): add the build_deck command and a validated sample`.

### Task 7: Run it on the real deck

**Files:**
- Modify: `scripts/anki/build_deck.py` only if the real deck shows a defect (a failing synthetic test first); outputs go to a new directory under `/tmp`.

- [ ] **Step 1: Run** `python3 -I scripts/anki/build_deck.py --apkg <deck> --jmdict /tmp/kb-jmdict.aXw3bI/JMdict_e --core content/lexicon/core.json --out /tmp/kb-i1-out/kaishi.json --report /tmp/kb-i1-out/report.json`. Expected: exit 0; counts add up to 1,501 notes; one ignored (the welcome note); no duplicate ids.
- [ ] **Step 2: Validate** the real output with the project's `parseLexicon` and `buildIndex([core, kanji, kaishi])` in a throwaway script outside the repo (run with `npx vite-node`). Expected: valid, `unresolved` empty except links to media never declared (none expected).
- [ ] **Step 3: Read every `meaning` and `override` line of the report by hand** and tune the thresholds until no resolved match is wrong; add a failing test for any wrong case first. Check that the 16 shared entries are merged and the six `core`-candidate notes (いる, ある, する, あげる, くれる, つく) are matched, own-id with the warning, or settled by an overrides file the owner can fill. Record the final thresholds.
- [ ] **Step 4: Run** `npm run test:mining` and `npx vitest run`. Expected: all pass. Commit any fix as `fix(anki): <what the real deck showed>`.

### Task 8: Credits, backlog, tracker

**Files:**
- Modify: `docs/credits.md`, `docs/backlog.md`, `docs/progress.html` (the `progress-data` block only), `docs/kickoff-prompts.md`, the spec (a short follow-up note with the final thresholds and the real deck's counts)

- [ ] **Step 1: `docs/credits.md`:** a `## Kaishi 1.5k` section: what, repository and release URL, version, file size and SHA-256, licence not stated, the README's credits (sentences from various Core decks, pictures from irasutoya, audio partly NHK-2016, JLPT Tango and the AJT add-on), that it is used locally and not redistributed, what the repo holds (the script and a synthetic sample) and does not, and the rebuild command; the JMdict section notes the Anki import reads the same dump.
- [ ] **Step 2: `docs/backlog.md`:** mark the I1 row **Done** (branch, spec, script, outcomes with the real deck's counts, the overrides file, what is left: I2 bytes, I3 import UI, I4 required topics, in-app `.apkg` reading), the snapshot (test counts from fresh runs, the branch not yet merged), the epic table, "Done:/Next:" and follow-ups for the review's minors. **`docs/progress.html`:** only the `progress-data` block (I1 done, `next`, counts, ledger entry). **`docs/kickoff-prompts.md`:** drop the I1 block, fix the intro line, add the spec to "State of the repo", and re-check the I2, I3 and I4 prompts' "Where we are".
- [ ] **Step 3: Verify** `npx vitest run`, `npm run test:mining`, `npm run check`, `npm run build` and `npm run e2e`; render `docs/progress.html` in headless Chrome in both themes and look at it. Expected: all green.
- [ ] **Step 4: Commit** `docs: record I1 in the backlog, credits and tracker`.

### Task 9: Whole-branch review

- [ ] **Step 1:** One Opus reviewer reads the whole branch against the spec (Fable 5.2 is unavailable), with the Review Focus above. Re-grade its findings by effect on a user; fix Critical and Important findings in one pass, each with a test that failed first; list the minors in the backlog follow-ups.
- [ ] **Step 2:** Report the branch state. Merge to `main` only when the owner says so.
