# Media storage (I2): design

Status: approved by the owner, with the writer's [call] items. Date: 2026-12-07. Ticket: I2 in `docs/backlog.md`. Builds on `2026-12-05-lexicon-format-design.md`, `2026-12-06-lexicon-storage-source-design.md` and `2026-12-07-anki-import-script-design.md`.
Items marked **[call]** are the writer's decisions, not agreed in conversation. Everything else was stated or approved by the owner.

## Intent and why

A lexicon can declare audio and pictures, and I1's script declares 4,345 of them (116,067,657 bytes) for Kaishi, but the bytes are still inside the `.apkg` and nothing in the app keeps or plays media. I2 gets the bytes onto the device, checked, and fetchable by media id, so the import UI (I3) can offer them and later activities (listening, cloze) can play them.

## Decided with the owner

- **The bytes reach the app as a media bundle written by the I1 script**, not by reading the `.apkg` in the app. Reason: the release is the newest Anki format, whose members are zstd-compressed, and the app has no zstd (and would have to hold a 108 MB file). The script already reads the deck; the app gets a small reader for one simple file.

## Goals

1. `scripts/anki/build_deck.py` gets `--media-out BUNDLE`: a store-only zip holding each declared media file, named by its entity's `file` (`audio/<sha1[:16]>.mp3`, `img/<sha1[:16]>.webp`), every member checked against the `.apkg`'s media map before it is written.
2. The app reads a bundle and stores the files a stored lexicon declares, each checked, in a new IndexedDB store (`DB_VERSION` 3).
3. `getMedia(sourceId, mediaId)` returns the stored file as a `Blob` typed with the declared MIME type, or `undefined`. It never returns a `data:` URL; consumers play it through `URL.createObjectURL`.
4. Removing a source removes its media in the same transaction. Any write of `put` that replaces a lexicon (a higher revision, or a lower one the owner confirmed) keeps the media whose id, `file` and `bytes` are unchanged and removes the rest. **[call]** An equal revision stays a no-op, as today, so a rebuilt lexicon needs `--revision` raised (I1's existing rule: re-importing a changed deck is the owner's `--revision`). `docs/credits.md` and the script's `--help` say that building with or without `--media-out` can change the lexicon, so the revision goes up when the choice changes.
5. The app asks the browser to keep the data (`storage.persist()`) and says what happened; a refusal or a lack of space is reported, not hidden.
6. R-I1-5 closes: a corrupt or missing deck member is found when the bundle is built.

## Non-goals and anti-goals

- No import UI (I3), no required topics (I4), no activity that plays audio, no cache or eviction policy beyond what the storage forces, no quota screen.
- No in-app `.apkg` reading, no zip64, deflate or encrypted members, no streaming playback.
- The bundled lexicons (`core`, `kanji`) declare no media; nothing changes for them. The progress file does not carry media.
- Anti-goals: media bytes, a bundle or a sample derived from Kaishi committed to the repo; a zip member name used as a path (it is only a lookup key); a `data:` URL or inline media; the whole bundle held in memory; a file stored without its checks.

## Constraints

- **Licence.** Kaishi's media (NHK audio, irasutoya pictures) is not ours to redistribute. The real bundle lives outside the repo, like the lexicon. Tests use invented bytes. `docs/credits.md` says the bundle has the same status as the lexicon.
- **Layering.** `src/core/**` imports no Svelte and touches no `document` or `window`. The zip reader, the checks and the stores use `Blob`, `crypto.subtle` through `globalThis`, and an injected `StorageManager` (the caller passes `navigator.storage`; core never reads `navigator`).
- **Untrusted bytes.** The bundle is an untrusted file. Per file the app checks: the member's size equals the entity's `bytes` (at most `LIMITS.mediaBytes`); the first bytes agree with the declared `mime` (magic numbers: mp3 `ID3` or an MPEG frame sync, ogg `OggS`, mp4 `ftyp` at offset 4, webp `RIFF....WEBP`, png, jpeg); and when the file's stem is 16 lowercase hex digits (the I1 convention) it equals the first 16 digits of the SHA-1 of the bytes. That last check proves 64 bits of the SHA-1, so it catches corruption and a swapped file, not a deliberate collision. A file that fails is not stored and is reported with its id and reason.
- **Memory.** The bundle is a `File` or `Blob`: the reader slices it and reads one member at a time, so the peak is about one file (at most 5 MB), not 116 MB.
- **Hostile zip.** Refused with a message: a bundle over `mediaTotalBytes` plus overhead; more entries than `LIMITS.media`; a central directory over a cap; a missing or inconsistent end record; a member with method other than 0, the encryption flag, a name outside the `file` rule (`MEDIA_FILE_RE`, exported), a repeated name, an offset or size outside the file, or a local header whose name or sizes disagree with the central directory.
- The lexicon limits hold: 100,000 media, 5 MB per file, 500 MB declared in total.
- Tests first; `npm run test:mining` covers the script, vitest the rest.

## Approaches

- **A. A media bundle written by the script (chosen).** One file, same offline discipline as I1, each byte verified twice (script and app), no new dependency. Cost: a second output file that has to travel with the lexicon, and a small zip reader in the app.
- **B. Reading the `.apkg` in the app (rejected).** Needs a browser zstd decoder and a 108 MB file in memory; I1 already left it out.
- **C. A folder of loose files (rejected).** No reader needed, but a directory picker with 4,345 files is poor on mobile Safari and nothing ties the folder to the lexicon.
- **Format:** a store-only zip **[call]** because mp3, webp, png and jpeg are already compressed (deflate would gain nothing), so the reader walks the central directory and never inflates. Python's `zipfile` writes it and any unzip tool opens it, so the owner can inspect it.

## The bundle **[call]**

- Members are named by each media entity's `file`, in the lexicon's media order, so the lexicon is the manifest and there is no second index to keep in step.
- Written deterministically (fixed 1980-01-01 timestamp, method 0, fixed attributes): the same inputs give the same bytes. Written atomically (temp file, then `os.replace`); `--media-out` inside an input's directory, or the same path as `--out` or `--report`, is refused.
- For each declared file the script reads the `.apkg` member (the member name is the file's position in the media map), decompresses it with a cap of its declared size plus one, and checks size, SHA-1 (full 40 digits) and the same magic-number test the app uses. Without `--media-out` nothing changes.
- A file that fails is left out of the lexicon and the bundle and listed in the report under `media_skipped` with the reason, like the other skip reasons; its links are not written. With `--media-out` the lexicon therefore only declares media the bundle holds. **[call]** The alternative (failing the whole run) would stop the owner's import for one bad member.

## The store **[call]**

- **Upgrade.** `DB_VERSION` 3; `if (e.oldVersion < 3) createObjectStore(MEDIA)`. Progress (`KV`) and lexicons (`LEX`) are not touched. A test opens a version 2 database that holds progress and a lexicon, reopens it at 3, and finds both intact.
- **Records.** One store, key `<sourceId>/<mediaId>` (source ids are `[a-z0-9]{1,24}`, so `/` cannot occur inside one), value `{ blob, file, bytes }`. The `Blob` is stored as a `Blob` (browsers keep it in a file, not in memory) typed with the declared MIME type.
- **Interface** (added to `Store`):
  - `importMedia(sourceId, bundle: Blob, o?: { storage?: StorageManager; onProgress? })` returns `{ stored, missing, rejected: [{ id, reason }], ignored, bytes, persistence }`. It needs the source's lexicon to be stored already (else an error that says to add the lexicon first), takes the media the lexicon declares, and stores each that the bundle holds and passes the checks. It is idempotent: running it again overwrites with the same bytes. A declared file the bundle lacks is `missing`; members the lexicon does not declare are `ignored`; neither fails the import. Files are written in small batches, one transaction each (a transaction cannot wait on the zip reader), so a crash leaves a partial set that a second run completes.
  - `getMedia(sourceId, mediaId): Promise<Blob | undefined>`. It returns `undefined` unless the stored `file` and `bytes` equal what the stored lexicon currently declares.
  - `mediaStatus(sourceId): Promise<{ declared, stored, bytes }>`, so I3 can say "3,100 of 4,345 files kept".
  - `remove(sourceId)` deletes the lexicon and every `<sourceId>/` media record in one transaction. `put` with a higher revision deletes records whose id is no longer declared or whose `file` or `bytes` changed, in the same transaction as the lexicon write.
- **Persistence and space.** Before writing, `importMedia` calls `storage.persist()` once and reports `'granted' | 'refused' | 'unsupported'`. It reads `storage.estimate()`; if the free quota is below the bytes it is about to write it stops before writing, naming both sizes. A `QuotaExceededError` mid-run stops the import and returns what was stored so far with the error. A refused `persist()` does not stop the import: the result says the browser may clear the data (Safari does after a period of no use) and that the bundle can be imported again.
- **Memory fallback.** `MemoryStore.importMedia` throws a clear error ("this browser is not keeping data, so media cannot be stored") and `getMedia` returns `undefined`. **[call]** Holding 116 MB in a tab that loses it on reload helps nobody; this is the honest version of the fallback `openStore` already uses for progress and lexicons.

## The reader **[call]**

`src/core/media-bundle.ts`: `openBundle(blob)` reads the end record and the central directory (from `blob.slice`) and returns the entries (`name`, `size`, offset); `readMember(blob, entry)` reads one. `checkMedia(entity, bytes)` is the size, magic and hash test, a pure function used by `importMedia`. Names are map keys only. CRC-32 is ignored when the stem carries a hash and checked otherwise (left to the builder to confirm it costs little).

## Tests

- **Script** (`scripts/anki/test_build_deck.py`, invented bytes): the synthetic deck gains media members whose bytes have valid magic numbers and whose map entries have the right SHA-1. Cases: bundle members named by `file` and in order; deterministic bytes; atomic write; a member with the wrong size, wrong SHA-1, wrong magic, a truncated zstd stream, a missing member, an oversized one (each skipped, listed, links dropped); `--media-out` inside an input directory refused.
- **Contract:** a committed synthetic bundle `tests/fixtures/anki/kaishi-sample-media.zip` (a few hundred bytes of invented data, byte-compared in the Python test) that a vitest test reads with the app's reader against `kaishi-sample.json`: every declared file stored, every check passing. This ties the two languages together.
- **App** (vitest, fake IndexedDB as `store.test.ts` does): the upgrade from 2 to 3; import, `getMedia` type and bytes, `mediaStatus`; idempotent re-import; `missing`, `ignored` and each `rejected` reason; remove deletes the media; a higher-revision replace keeps unchanged files and drops the rest; refused `persist()`; too little quota; `QuotaExceededError` mid-run; `MemoryStore` refuses. Hostile bundles (each refusal in the constraints; a name with `../`; a central directory pointing outside the file; an entry whose local header disagrees) never store anything.
- **Manual, outside the repo:** fake IndexedDB cannot show `persist()` or a blob URL playing, so the builder checks those with a throwaway harness page kept outside the repo (it opens the real store, passes `navigator.storage`, calls `importMedia` on the real bundle). **[call]** It runs in Chrome and in WebKit: counts, size, the `persist()` result, one mp3 and one picture played through a blob URL. Nothing from the check is committed and I2 adds no import entry point to the app; I3 owns that and passes `navigator.storage` in.

## Docs and tracker

`docs/backlog.md` (I2 row done, snapshot, R-I1-5 closed, any new follow-ups), the `progress-data` block in `docs/progress.html` in the same commit, `docs/credits.md` (the bundle's status), a built note in this spec, and the I3 kick-off prompt (it now imports a lexicon and its bundle).

## Left to the builder

File and function names; the exact magic-number rules and the mp3 frame-sync test; batch size for the writes; the central-directory cap value; the report's `media_skipped` keys; how the script maps a media-map entry to its zip member; the synthetic deck's media bytes; the commit split.

## Built (follow-up note, 2026-12-07)

- **The real deck (Kaishi 1.5k v2.4.3):** `--media-out` wrote 4,345 files, 116,067,657 bytes (a 116,620,979-byte zip) in about 4 s, none skipped; the same bytes and declared size as I1's lexicon. The app's reader and `importMedia` stored all 4,345 in Playwright's Chromium (3.5 s) and WebKit with a persistent profile (6.4 s); an mp3 played (2.4 s) and a webp decoded (800×800) from a blob URL in both. `persist()` was refused in both (headless).
- **Found in WebKit:** an ephemeral session (like Safari's private browsing) cannot store a `Blob` in IndexedDB (`UnknownError: Error preparing Blob/File data`), and the transaction's own `error` is null there; only the request knows. `importMedia` now returns that reason in `result.error` (the first version crashed on the null). I3 must show `error` and `persistence`.
- **Calls kept as written**, except: `getMedia` is a plain key lookup (the same guarantee, kept by `put`, `remove` and `importMedia` instead of a lexicon parse per call); no "more than `LIMITS.media` entries" check, since a zip end record counts at most 65,534 entries without zip64, which is refused; `importMedia`'s `onProgress` may return a promise (awaited); a storage failure other than the source changing mid-import comes back in `result.error` with the counts so far, and only a source that changed (or a refused bundle) throws.
- **Tests:** `tests/setup.ts` gives vitest the `IDBKeyRange` global the store uses (browsers have it); the script's sample deck now has real invented bytes behind its usable media, so `kaishi-sample.json` has hash-derived media ids and `kaishi-media-sample.zip` is the matching bundle, read by the app's reader in `tests/media-bundle.test.ts`.
- **After the whole-branch review:** `importMedia` keeps a file already stored with the declared `file` and `bytes` (`kept` in the result) instead of overwriting it, and counts only the rest against the free space, so a second run on a nearly full device completes the first (this replaces the "overwrites with the same bytes" line above). A deck member damaged in the package (its own CRC-32 or stream) is skipped and listed, like any other member that fails. **Ruled:** the reader uses the central directory's sizes and checks neither the local header's sizes nor the CRC-32 (the entry's size, the magic number and the name's hash are the checks); the reader line above says otherwise. Minors are in the backlog as R-I2-6 to R-I2-11.
