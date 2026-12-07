# Kick-off prompts

Paste one block into a fresh session in this repo (after `/clear`). Each starts a ticket from `docs/backlog.md`; the progress snapshot there says what is done. The prompts for I2 and M4 are written; the rest of the chain is sketched at the end. When a ticket is merged, check that the next prompt's "Where we are" still matches `main` and update it in the same commit as the backlog row.

## How we work (every ticket)

- **Workflow:** Superpowers. Short design to `docs/superpowers/specs/`, owner approval, plan to `docs/superpowers/plans/`, owner confirmation, native execution, then one Opus review of the whole branch and one fix pass. Fable 5.2 is unavailable: use Opus for any reviewer or subagent role. Re-grade review findings by their effect on a user, not by the reviewer's label; Minors are listed, not fixed.
- **Rules from `CLAUDE.md`:** tests first (watch each fail); `src/core/**` must not import Svelte or touch `document`/`window`; commits are one meaningful unit each, an `--oneline`-readable Conventional Commits subject under about 70 characters, no body unless the why is non-obvious, attribution trailer kept; never push or deploy.
- **Branches:** one per ticket (`l3-...`); merge to `main` locally only when the owner says so. When merged, update the ticket's row in `docs/backlog.md`, the progress snapshot, the data block in `docs/progress.html`, and any design note that changed.
- **Untrusted data:** downloaded files go in their own new, empty directory outside the repo and are never committed; scripts live elsewhere, take paths as arguments, and Python runs as `python3 -I`. `scripts/jmdict/build_core.py` is the model: single file (with `-I` there is no sibling import), the dump's DTD is never given to the XML parser, list-driven, deterministic output, tests in `scripts/jmdict/test_build_core.py` (`npm run test:mining`).
- **Reply shape:** the first reply is a short echo of the ticket, anything in the code that changes it, and the one question that would change the design most. Do not start building before the design is approved.
- **State of the repo:** `docs/backlog.md` ("Progress snapshot" and "Review follow-ups"). Lexicon format: `docs/superpowers/specs/2026-12-05-lexicon-format-design.md`. Storage and source: `2026-12-06-lexicon-storage-source-design.md`. The 100 verbs: `2026-12-06-jmdict-verbs-design.md` and `2026-12-06-jmdict-senses-design.md`. App switch: `2026-12-06-app-switch-design.md`. Activity queries: `2026-12-06-activity-queries-design.md`. Kanji: `2026-12-07-kanjidic2-kanji-links-design.md`. Anki import: `2026-12-07-anki-import-script-design.md`. Licences: `docs/credits.md`.

---

## I2: media storage

We are starting **I2: media storage** in kotoburst (Epic I, M). L2 and I1 are merged.

**Read first:** `CLAUDE.md`, "How we work", `docs/backlog.md` (I1, I2, R-I1-* follow-ups), `docs/superpowers/specs/2026-12-07-anki-import-script-design.md` (the "Media" and "Hand-offs" parts), `docs/credits.md` (Kaishi), `src/core/store.ts` (`IndexedDbStore`, `DB_VERSION` 2: stores `KV` and `LEX`; `MemoryStore`; `openStore` falls back to memory), `src/core/lexicon.ts` (`LexMedia`: `kind`, `mime`, `file`, `bytes`; `LIMITS.mediaBytes` 5 MB, `mediaTotalBytes` 500 MB), `scripts/anki/build_deck.py` (`read_deck`, `media_entity`).

**Where we are:** `main` after I1. A lexicon can declare media entities, and `scripts/anki/build_deck.py` produces one for the real Kaishi 1.5k deck: 4,345 media (116,067,657 bytes declared) with `file` paths `audio/<sha1[:16]>.mp3` and `img/<sha1[:16]>.<ext>`. The bytes are not in that file; they are still in the `.apkg`, and the script never reads a media member (it uses the map's size and SHA-1). Nothing in the app stores or plays media yet.

**Goal:** audio and pictures that a lexicon declares are kept on the device and can be fetched by media id, so the import UI (I3) can offer them and later activities (listening, cloze) can play them.

**What the code already tells us:**
- **How the bytes get to the app is the open question.** The release is only the newest Anki format: members are zstd-compressed, and the app has no zstd. In-app `.apkg` reading was left out of I1 for that reason. The offline script could instead write the media out (a folder, or a zip the browser can read with no new dependency), checked against the SHA-1s the lexicon's `file` names already carry.
- Storage is the risk: 116 MB for one deck, 4,345 small files, quota and eviction differ by browser (Safari clears script-written data after a period of no use). Ask for persistent storage and say what happens when it is refused; `openStore` already falls back to memory, so media needs the same honest fallback.
- A new IndexedDB store means bumping `DB_VERSION` to 3 with an upgrade path (`e.oldVersion < 3`) that leaves progress and lexicons alone. Removing a source must remove its media.
- Trust: media bytes come from an untrusted file. Check size against the declared `bytes`, the MIME type against the declared `mime`, and the SHA-1 against the name; play only through a blob URL, never inline.
- Licence: the Kaishi media (NHK audio, irasutoya pictures) is not ours to redistribute. Nothing derived from it is committed; tests use invented bytes.

**Not in I2:** the import UI (I3), required topics (I4), any activity that plays the audio, a media cache policy beyond what the storage forces.

**First reply:** echo, what changes it, and the one question (I expect: how the bytes reach the app: a media bundle written by the script, or reading the `.apkg` in the app).

---

## M4: credits screen

We are starting **M4: credits screen** in kotoburst (Epic M, small). L2b is merged.

**Read first:** `CLAUDE.md`, "How we work", `docs/credits.md`, `docs/backlog.md` (M4), `src/hub/Settings.svelte`, `src/hub/settings/sections.ts` (`SETTINGS_SECTIONS`: adding a section is one entry), `src/hub/settings/SessionInfo.svelte`, `src/content/app-source.ts`, `src/core/lexicon-source.ts`, `content/lexicon/core.json` and `kanji.json` (`source.credits[]`).

**Where we are:** `main` after I1 (L2b or later is enough). Two bundled lexicons carry credits: JMdict in `core`, KANJIDIC2 in `kanji`. The data carries its attribution (`source.credits[]` with `attribution`, `licence`, `url`), but nothing in the app shows it.

**Goal:** a settings section ("About" or "Credits") listing every loaded source's credits: name, licence, attribution text, link.

**What the code already tells us:**
- `Session` does not keep the lexicons; the app source holds them. A source-level `credits()` (or the lexicon list) must reach the section without the section importing core internals.
- Links come from validated data (`https:` only); open them with `rel="noopener noreferrer"`.
- **Check the EDRDG licence page before writing the copy:** the version CC BY-SA applies (4.0 or 3.0), and what an app must name and link. `docs/credits.md` records what it said when the data was taken; the reviewer could not confirm it offline.
- Stored (imported) sources will add credits later; a source with no credits shows nothing rather than an empty heading.
- e2e: the section is reachable from the hub settings and shows the JMdict and KANJIDIC2 credits.

**Not in M4:** the import UI (I3), any licence text beyond the attribution.

**First reply:** echo, what changes it, and the one question (I expect: where the screen lives: a settings section or a separate page).

---

## After these

- **I3 import UI:** the first real file to import is the `kaishi` lexicon from `scripts/anki/build_deck.py` (it holds own-id words tagged `x-kaishi:unmatched`, two credits and media entities whose bytes are still in the `.apkg` until I2); a "Content" section in `SETTINGS_SECTIONS`; surfaces `Session.warnings`, `RevisionError` confirmation, and the reload prompt for a tab that lost its connection (R-L2-2).
- **I4 required topics:** default imported verbs to the matching bundled topic, import can override. Today an imported verb with no `requires` is reported left out (`conjugation: jm… left out: no requires.conjugation`).
- **E1 progress export/import:** a v2 backup imported later must go through `migrateToV3` (R-L2b follow-up); `importLegacyV1` still takes a deck argument.
- **B2 N4 verbs:** reuse `scripts/jmdict/build_core.py` and the list format; `v5aru` and noun+する verbs need rules first (the group rule leaves them out).
