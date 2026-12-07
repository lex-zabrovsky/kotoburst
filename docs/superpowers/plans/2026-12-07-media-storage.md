# Media storage (I2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The I1 script writes a verified media bundle, and the app imports it into a new IndexedDB store, so a stored lexicon's audio and pictures can be fetched by media id.

**Architecture:** Python side: `build_deck.py` reads each declared media member from the `.apkg`, checks it, and writes a store-only zip named by each entity's `file`. App side: `src/core/media-bundle.ts` (zip reader), `src/core/media-check.ts` (size, magic number, hash) and a `MediaStore` part of `Store` in `src/core/store.ts` (`DB_VERSION` 3, store `media`, keys `<sourceId>/<mediaId>`).

**Tech Stack:** Python 3.14+ standard library (`zipfile`, `compression.zstd`, `hashlib`, `unittest`); TypeScript, Vitest (node environment, `fake-indexeddb`).

**Spec:** `docs/superpowers/specs/2026-12-07-media-storage-design.md`

## Global Constraints

- Branch `i2-media-storage` (exists; the spec is committed on it). Never push or deploy. Tests first, each watched failing. Commit subjects in Conventional Commits style, imperative, under about 70 characters, no body; end each message with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- **Nothing derived from Kaishi is committed**: no media bytes, real bundle, lexicon or report. Tests use invented bytes. The real deck is at the path in `/tmp/kb-kaishi.path`, JMdict at `/tmp/kb-jmdict.aXw3bI/JMdict_e`; outputs of manual runs go under `/tmp`, never into the repo.
- `src/core/**` imports no Svelte and touches no `document`, `window` or `navigator`; `StorageManager` is passed in. `Blob`, `crypto.subtle` (through `globalThis`) and `structuredClone`-able values are fine.
- Limits: `LIMITS.media` 100,000, `LIMITS.mediaBytes` 5,000,000 per file, `LIMITS.mediaTotalBytes` 500,000,000.
- **Magic numbers (the same rule in Python and TypeScript):** `audio/mpeg`: starts `ID3`, or byte 0 is `0xFF` and `byte1 & 0xE0 == 0xE0`; `audio/ogg`: `OggS`; `audio/mp4`: `ftyp` at offset 4; `image/webp`: `RIFF` at 0 and `WEBP` at 8; `image/png`: `89 50 4E 47 0D 0A 1A 0A`; `image/jpeg`: `FF D8 FF`.
- **Hash rule:** when the `file`'s stem (the part after the last `/`, before the last `.`) is 16 lowercase hex digits, it must equal the first 16 hex digits of the SHA-1 of the bytes. Other names have no hash claim.
- Bundle: zip, every member method 0, fixed timestamp 1980-01-01 00:00:00, members named by the entity's `file`, in the lexicon's media order. Output is deterministic and written atomically.
- Python: single file, standard library only, `python3 -I`, errors `build_deck: <message>` and exit 1. TypeScript tests: `npm test`; Python: `npm run test:mining`; also `npm run check` before the last task.

## Review Focus

1. A hostile bundle (a `../x` member name, an offset or size outside the file, method 8, a repeated name, a local header that disagrees with the central directory): refused with a message, nothing stored (Tasks 3 and 6).
2. A member with the declared size but the wrong magic number, or the right type but a swapped file (wrong hash): not stored and listed under `rejected`, the other files still stored (Tasks 4 and 6). On the script side, a member whose bytes disagree with the media map is skipped, listed, and its links are dropped (Tasks 1 and 2).
3. Importing twice, importing a bundle that lacks some declared files, importing after another tab replaced or removed the lexicon: a second run completes the first, `missing` is counted, a changed source stops the import with a message (Task 6).
4. `persist()` refused or missing, free quota below the bytes to write, `QuotaExceededError` in the middle of a run: a result or an error that says what happened and what was stored; never a silent partial (Task 6).
5. A version 2 database with progress and lexicons upgraded to 3; removing or replacing a source that has media; `MemoryStore` asked to import (Task 5).

---

### Task 1: Script: read and verify one deck media member

**Files:**
- Modify: `scripts/anki/build_deck.py` (`_media_map`, new functions near `media_entity`)
- Test: `scripts/anki/test_build_deck.py`

**Interfaces:**
- Produces: `_media_map` entries become `{'size': int, 'sha1': str, 'index': int}` (`index` is the entry's position in the map, which is the name of its zip member). `sniff_ok(mime: str, data: bytes) -> bool`. `read_media_file(z: zipfile.ZipFile, name: str, info: dict) -> bytes` raises `ValueError(reason)` and otherwise returns the file's bytes.

- [ ] **Step 1: Write the failing tests**, in a new `MediaMembers(Base)` class. `make_apkg` gains a `members=None` argument: a dict `index -> bytes` written zstd-compressed instead of the `b'x'` placeholders (keep the placeholders when it is `None`). Add a helper `fake_file(mime, size)` returning bytes that start with that type's valid magic number and are padded to `size`. Tests: `test_read_media_file_returns_the_decompressed_bytes` (size and full SHA-1 match); `test_media_map_entries_carry_their_position` (the existing map test's expected dict gains `'index': 0` and `1`, so update it); one test per refusal, each asserting the `ValueError` text contains the shown word: `test_a_missing_member_is_refused` ("no"), `test_a_wrong_size_is_refused` ("size"), `test_a_wrong_sha1_is_refused` ("SHA-1"), `test_a_truncated_zstd_member_is_refused` ("zstd"), `test_a_member_decompressing_past_its_size_is_refused` (a 1 MB zeros member declared as 10 bytes: refused without being read whole), `test_the_wrong_magic_number_is_refused` ("type"). `test_sniff_ok_follows_the_table` asserts one valid and one invalid prefix for each of the six types in Global Constraints (including both mp3 forms and the 4-byte-offset `ftyp`).
- [ ] **Step 2: Run** `python3 -B -I -m unittest scripts.anki.test_build_deck.MediaMembers -v` from the repo root (use the discover form from `package.json` if the module path does not import). Expected: FAIL (names missing).
- [ ] **Step 3: Implement** `_media_map` with `index`, `sniff_ok`, and `read_media_file` (reads member `str(info['index'])` with `_member`, capped at `info['size']`; decompresses with `_unzstd` capped at `info['size']`; then size, SHA-1 and `sniff_ok` against the MIME type that `MEDIA_TYPES` gives for the name's extension). Reasons start with the words the tests check.
- [ ] **Step 4: Run** the whole script suite (`npm run test:mining`). Expected: PASS.
- [ ] **Step 5: Commit** `feat(anki): read and verify a deck media member`.

### Task 2: Script: write the media bundle (`--media-out`)

**Files:**
- Modify: `scripts/anki/build_deck.py` (`media_entity`, `build_lexicon`, `_write_pair`, `main`, `--help`)
- Modify: `scripts/anki/test_build_deck.py`
- Create: `tests/fixtures/anki/kaishi-media-sample.zip` (generated; regenerate with `--write-sample`, which now writes it too)
- Modify: `tests/fixtures/anki/kaishi-sample.json` (regenerated), `tests/kaishi-sample.test.ts`

**Interfaces:**
- Consumes: `read_media_file`, `sniff_ok` (Task 1).
- Produces: `class MediaBundle` with `__init__(self, apkg_path: str, out_path: str)` (opens the deck zip and a temp zip beside `out_path`), `add(self, entity: dict, name: str, info: dict) -> str | None` (None when the file is in the bundle, else the skip reason; a file already added or already failed answers from memory, so shared audio is read once), `close(self) -> str` (finishes the zip and returns the temp path), `abort(self) -> None`. `media_entity(name, deck_media, bundle=None)`: when a bundle is given and the entity is valid, `bundle.add(...)` runs and its reason becomes the skip reason. `build_lexicon` reads `deck.get('bundle')`. Report `media_skipped` gains the reasons; nothing else in the report changes.

- [ ] **Step 1: Write the failing tests.** In `test_build_deck.py` give the sample deck real invented bytes: a `FILES` dict (`食べる.mp3`, `s1.mp3`, `eat.webp`, built with `fake_file`) from which `MEDIA` computes `size` and `sha1`; `big.png` (6 MB declared) and `anim.gif` stay as map-only entries. Update the ids expected in `BuildLexicon` to the computed ones. New class `MediaBundleTests(Base)`: `test_bundle_members_are_named_by_file_in_lexicon_order` (the zip's names equal `[m['file'] for m in lexicon['media']]`, every member is method 0, every member's bytes equal `FILES`); `test_shared_audio_is_one_member`; `test_a_failing_member_is_skipped_listed_and_unlinked` (one deck file with the wrong SHA-1: absent from `lexicon['media']`, the bundle and every link; present in `report['media_skipped']` with its reason; the other files still there); `test_the_bundle_is_deterministic` (two runs, equal bytes); `test_a_run_that_fails_leaves_no_bundle` (e.g. an invalid `--revision 0`, no temp file left); `test_media_out_inside_an_input_directory_is_refused` and `test_media_out_equal_to_out_or_report_is_refused`; `test_without_media_out_the_lexicon_is_the_same_when_every_file_passes` (lexicon bytes equal); `test_the_committed_bundle_is_the_script_output` (byte compare with `kaishi-media-sample.zip`, like the sample test).
- [ ] **Step 2: Run** `npm run test:mining`. Expected: FAIL on the new tests and on the changed ids.
- [ ] **Step 3: Implement** `MediaBundle` (`zipfile.ZipInfo(file, (1980, 1, 1, 0, 0, 0))`, `compress_type=ZIP_STORED`, fixed `external_attr` and `create_system`), the `media_entity` and `build_lexicon` hooks, `--media-out` in `main` (path checks as for `--out`, `--report` and `--overrides`; the bundle temp file is moved with the pair, all three or none, extend `_write_pair` or add a sibling), the `--help` text (says that building with or without `--media-out` can change the lexicon, so raise `--revision`), the final summary line (files bundled and bytes), and the `--write-sample` branch writing the bundle fixture.
- [ ] **Step 4: Regenerate** `kaishi-sample.json` and `kaishi-media-sample.zip` with `--write-sample`; update the ids in `tests/kaishi-sample.test.ts` to ones read from the parsed sample (find them through the `sentence-audio` links rather than hard-coding hashes). Run `npm run test:mining` and `npm test -- kaishi-sample`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(anki): write a verified media bundle with --media-out`.

### Task 3: App: the bundle reader

**Files:**
- Create: `src/core/media-bundle.ts`, `tests/media-bundle.test.ts`, `tests/helpers/make-zip.ts`
- Modify: `src/core/lexicon.ts` (export `MEDIA_FILE_RE`)

**Interfaces:**
- Produces: `class BundleError extends Error`; `interface BundleEntry { name: string; size: number; offset: number }` (`offset` of the data); `openBundle(blob: Blob): Promise<Map<string, BundleEntry>>`; `readMember(blob: Blob, e: BundleEntry): Promise<Uint8Array>`. Test helper `makeZip(files: { name: string; data: Uint8Array }[], tamper?: { method?: number; flags?: number; localName?: string; offsetShift?: number; sizeShift?: number; cdCount?: number }): Uint8Array` writes a store-only zip and applies the tampering to the central directory or local headers.

- [ ] **Step 1: Write the failing tests.** `test_reads_a_store_only_zip` (names, sizes, member bytes; a zip with an end-of-file comment); `test_reads_the_script_bundle` (the committed `kaishi-media-sample.zip`: every `media[].file` of `kaishi-sample.json` is an entry, `size` equals `bytes`); refusals, each asserting `BundleError` and a message fragment: `a_bundle_over_the_size_cap` (a fake `Blob`-like with a huge `size`), `more_entries_than_LIMITS_media`, `a_central_directory_over_its_cap`, `no_end_record`, `an_entry_count_that_disagrees_with_the_directory`, `method_8`, `the_encryption_flag`, `a_name_failing_MEDIA_FILE_RE` (`../x.mp3`, `/abs.mp3`, `a//b.mp3`), `a_repeated_name`, `an_offset_past_the_end`, `a_size_past_the_end`, `a_local_header_with_another_name`, `zip64_markers`. Also `test_readMember_reads_one_slice_only` (spy on `blob.slice`: no call longer than the entry's size plus the header).
- [ ] **Step 2: Run** `npx vitest run tests/media-bundle.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `openBundle` (find the end record in the last 65,557 bytes; read the central directory with one `slice`; walk it with bounds checks; for each entry read its local header to find the data start and compare the name) and `readMember`; export `MEDIA_FILE_RE`. Caps: blob at most `LIMITS.mediaTotalBytes + 60_000_000`, directory at most 40,000,000 bytes, entries at most `LIMITS.media`, each entry at most `LIMITS.mediaBytes`. Names are map keys only. CRC-32 is not checked (the hash rule and the size are the checks).
- [ ] **Step 4: Run** the tests and `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): read a store-only media bundle`.

### Task 4: App: check one media file

**Files:**
- Create: `src/core/media-check.ts`, `tests/media-check.test.ts`

**Interfaces:**
- Consumes: `LexMedia` from `src/core/lexicon.ts`.
- Produces: `sniffMatches(mime: string, bytes: Uint8Array): boolean`; `type MediaCheck = { ok: true } | { ok: false; reason: 'size' | 'type' | 'hash' }`; `checkMedia(entity: LexMedia, bytes: Uint8Array): Promise<MediaCheck>` (checks in that order).

- [ ] **Step 1: Write the failing tests.** `test_sniffMatches_follows_the_table` (the same valid and invalid prefixes as `test_sniff_ok_follows_the_table`, so the two languages agree); `test_a_good_file_passes` (invented PNG bytes, `file` built from the real first 16 hex digits of their SHA-1 via `crypto.subtle`); `test_size_differs_from_bytes`; `test_wrong_magic_for_the_declared_mime`; `test_swapped_file_with_the_right_size_fails_the_hash`; `test_a_name_without_a_hash_stem_skips_the_hash_check` (`audio/chime.mp3` passes on size and type alone); `test_uppercase_hex_stem_is_not_a_hash_claim`.
- [ ] **Step 2: Run** `npx vitest run tests/media-check.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both functions; SHA-1 through `globalThis.crypto.subtle.digest('SHA-1', bytes)`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): check a media file's size, type and hash`.

### Task 5: App: media store, upgrade, read, remove, replace

**Files:**
- Modify: `src/core/store.ts`
- Create: `tests/media-store.test.ts`

**Interfaces:**
- Produces, exported from `store.ts`: `class MediaUnavailableError extends Error`; `interface MediaStore { importMedia(...): Promise<MediaImportResult>; getMedia(sourceId: string, mediaId: string): Promise<Blob | undefined>; mediaStatus(sourceId: string): Promise<{ declared: number; stored: number; bytes: number }> }` (`importMedia` and `MediaImportResult` are defined in Task 6; in this task `IndexedDbStore.importMedia` may be a stub that throws, so the type compiles); `export type Store = ProgressStore & LexiconStore & MediaStore`. `DB_VERSION` is 3, new object store `media` (key `<sourceId>/<mediaId>`, value `{ blob: Blob; file: string; bytes: number }`). Invariant kept by `put`, `remove` and `importMedia`: every stored record equals what the stored lexicon declares (`id`, `file`, `bytes`), so `getMedia` is a plain key lookup.

- [ ] **Step 1: Check the assumption** with a throwaway test: a `Blob` with type `audio/mpeg` put into `fake-indexeddb` comes back with the same type and bytes. If it does not, stop and tell the owner before going on.
- [ ] **Step 2: Write the failing tests** in `tests/media-store.test.ts`, with a helper that opens a version 2 database by hand (as `lexicon-store.test.ts` does) and a helper that writes records straight into `media`: `test_upgrade_from_2_keeps_progress_and_lexicons` (a v2 database with saved progress and one lexicon, reopened with `openStore`: both intact, `media` store exists, `DB_VERSION` 3); `test_getMedia_returns_a_typed_blob_or_undefined`; `test_remove_deletes_the_lexicon_and_only_its_media` (two sources with media, `remove('kaishi')` returns true, the lexicon and every `kaishi/` record are gone, the other source's media is intact); `test_replace_keeps_unchanged_media_and_drops_the_rest` (higher revision whose lexicon drops one media id, changes one's `bytes`, changes one's `file` and keeps one: only the kept one remains); `test_a_confirmed_downgrade_prunes_the_same_way` (`allowDowngrade: true`); `test_equal_revision_leaves_media_alone`; `test_mediaStatus_counts_declared_stored_and_bytes`; `test_MemoryStore_refuses_media` (`importMedia` rejects with `MediaUnavailableError`, `getMedia` is `undefined`, `mediaStatus` reports `stored: 0`). Build lexicon text with the existing `text()` helper from `lexicon-store.test.ts` (copy or share it) extended with media entities.
- [ ] **Step 3: Run** `npx vitest run tests/media-store.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement** in `store.ts`: the version bump with `if (e.oldVersion < 3) createObjectStore('media')`; `getMedia`, `mediaStatus` (declares from the parsed stored lexicon, stored and bytes from a key-range scan `<sourceId>/` to `<sourceId>/￿`); `remove` and `put` open one transaction over `[LEX, MEDIA]`, with `put` pruning inside the same transaction when the result is `replaced`; the `MemoryStore` versions; the `Store` type. Fix any other `Store` implementer the compiler finds.
- [ ] **Step 5: Run** `npm test` and `npm run check`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(core): store media in IndexedDB and prune it with its source`.

### Task 6: App: `importMedia`

**Files:**
- Modify: `src/core/store.ts`
- Modify: `tests/media-store.test.ts`

**Interfaces:**
- Consumes: `openBundle`, `readMember`, `BundleError` (Task 3); `checkMedia` (Task 4); the store parts of Task 5.
- Produces: `interface MediaImportResult { stored: number; missing: number; rejected: { id: string; reason: string }[]; ignored: number; bytes: number; persistence: 'granted' | 'refused' | 'unsupported'; error?: string }`; `class MediaSpaceError extends Error`; `importMedia(sourceId: string, bundle: Blob, o?: { storage?: StorageManager; onProgress?: (done: number, total: number) => void }): Promise<MediaImportResult>`. `stored` counts files written by this run, `bytes` their size, `missing` declared files the bundle lacks, `ignored` bundle members the lexicon does not declare. `onProgress` is called after each batch with files handled and files to handle.

Behaviour, in order: the source's lexicon must be stored, else an error that says to add it first; `openBundle` refusals throw `BundleError` before anything is written; `storage.persist()` is awaited once (`'unsupported'` when no `storage` or no `persist`); `storage.estimate()` gives the free quota, and if it is below the sum of the bytes to write the call throws `MediaSpaceError` naming both sizes before writing; files are verified (entry size against `bytes` first, then `checkMedia`) and written in batches of about 8 MB or 50 files, one transaction each, as `Blob`s typed with the declared MIME type; before each batch the transaction re-reads the source's lexicon record and aborts with an error if its revision is not the one the run started with; a `QuotaExceededError` ends the run and returns the result so far with `error` set.

- [ ] **Step 1: Write the failing tests**, using `makeZip` and invented files (valid magic, real hash stems): `test_import_stores_every_declared_file` (counts, `getMedia` bytes and type, `mediaStatus`); `test_import_twice_is_the_same_and_completes_a_partial_run` (first bundle lacks two files, second has all: second run stores the rest, `missing` 0); `test_missing_and_ignored_are_counted` (a bundle lacking one declared file and holding one undeclared: `missing` 1, `ignored` 1, import not failed); `test_each_rejection_is_listed_and_the_rest_stored` (wrong size, wrong magic, swapped file: three `rejected` with reasons `size`, `type`, `hash`); `test_a_hostile_bundle_stores_nothing` (a `makeZip` tamper: `BundleError`, `mediaStatus.stored` 0); `test_no_lexicon_stored_says_to_add_it_first`; `test_persist_granted_refused_and_unsupported` (fake `storage` objects: the result field, and a refusal still stores everything); `test_too_little_free_quota_stops_before_writing` (`estimate` returns usage near quota: `MediaSpaceError`, message names both sizes, nothing stored); `test_estimate_missing_does_not_block`; `test_quota_exceeded_mid_run_returns_the_partial_result` (inject a `QuotaExceededError` on the second batch, e.g. by wrapping the database's `transaction` in the test: `stored` equals the first batch, `error` set); `test_lexicon_replaced_during_the_import_stops_it` (`onProgress` after batch 1 calls `put` with a higher revision: the call fails with a message, files stored after the change are not left behind for ids the new lexicon dropped); `test_onProgress_reports_each_batch`; `test_peak_memory_is_one_file` (spy: no `slice` over the bundle is longer than 5 MB + header).
- [ ] **Step 2: Run** `npx vitest run tests/media-store.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `IndexedDbStore.importMedia` as described.
- [ ] **Step 4: Run** `npm test` and `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): import a media bundle into the store`.

### Task 7: Real-deck check, docs and tracker

**Files:**
- Modify: `docs/backlog.md`, `docs/progress.html` (the `progress-data` block only), `docs/credits.md`, `docs/superpowers/specs/2026-12-07-media-storage-design.md` (a "Built" note), `docs/kickoff-prompts.md` (the I3 prompt, and the I2 section marked done or removed as earlier tickets were)
- Create outside the repo: a throwaway harness page under `/tmp`

- [ ] **Step 1: Build the real bundle** (outside the repo): `python3 -I scripts/anki/build_deck.py --apkg <deck> --jmdict <dump> --core content/lexicon/core.json --out /tmp/kb-i2/kaishi.json --report /tmp/kb-i2/report.json --media-out /tmp/kb-i2/kaishi-media.zip`. Record the counts: files bundled, bytes, `media_skipped` (compare with I1's 4,345 declared), run time. Confirm the lexicon passes `parseLexicon` and every `media[].file` is in the bundle.
- [ ] **Step 2: Run the harness** in Chrome and in WebKit (`tools/webkit_snapshot.swift` style, or Safari by hand): a page that opens the real store, imports the lexicon text with `put`, calls `importMedia(..., { storage: navigator.storage })` on the bundle, then plays one mp3 and shows one picture through `URL.createObjectURL`. Record the result object, the `persist()` outcome and the time per browser. Nothing from it is committed.
- [ ] **Step 3: Update the docs.** Backlog: I2 row done (branch, spec, plan, what was built, the real figures), progress snapshot, R-I1-5 closed, any new follow-ups the builder found. `progress-data` block in `docs/progress.html` in the same commit (open the page after). `docs/credits.md`: the bundle has the same status as the lexicon (outside the repo, not redistributed). The spec gets a "Built" note with real figures and any call changed during the build. The I3 kick-off prompt says that I3 imports a lexicon and its bundle and passes `navigator.storage`.
- [ ] **Step 4: Run** `npm test`, `npm run check`, `npm run test:mining`, `npm run e2e`. Expected: all PASS, and `git status` shows nothing from `/tmp` in the repo.
- [ ] **Step 5: Commit** `docs: record I2 as done and hand the bundle to I3`.

---

## Self-review

- **Spec coverage:** goals 1 and 6 are Tasks 1 and 2; goal 2 Tasks 3 to 6; goal 3 Task 5 (`getMedia`, typed `Blob`, no `data:` URL); goal 4 Task 5; goal 5 Task 6; the memory fallback Task 5; hostile zip Task 3; magic and hash rules Tasks 1 and 4; the cross-language contract Tasks 2 and 3; manual browser check and docs Task 7.
- **One place where the plan words the spec differently:** `getMedia` is a plain key lookup instead of comparing `file` and `bytes` with the stored lexicon on every call. Same observable behaviour, because `put`, `remove` and `importMedia` keep the records equal to the lexicon (Task 5 tests this).
- **Types:** `BundleEntry`, `MediaCheck`, `MediaImportResult` and the `MediaStore` methods are used under one name throughout.
