# Kick-off prompts

Paste one block into a fresh session in this repo (after `/clear`). Each starts a ticket from `docs/backlog.md`; the progress snapshot there says what is done. The prompts for M4 and I1 are written; the rest of the chain is sketched at the end. When a ticket is merged, check that the next prompt's "Where we are" still matches `main` and update it in the same commit as the backlog row.

## How we work (every ticket)

- **Workflow:** Superpowers. Short design to `docs/superpowers/specs/`, owner approval, plan to `docs/superpowers/plans/`, owner confirmation, native execution, then one Opus review of the whole branch and one fix pass. Fable 5.2 is unavailable: use Opus for any reviewer or subagent role. Re-grade review findings by their effect on a user, not by the reviewer's label; Minors are listed, not fixed.
- **Rules from `CLAUDE.md`:** tests first (watch each fail); `src/core/**` must not import Svelte or touch `document`/`window`; commits are one meaningful unit each, an `--oneline`-readable Conventional Commits subject under about 70 characters, no body unless the why is non-obvious, attribution trailer kept; never push or deploy.
- **Branches:** one per ticket (`l3-...`); merge to `main` locally only when the owner says so. When merged, update the ticket's row in `docs/backlog.md`, the progress snapshot, the data block in `docs/progress.html`, and any design note that changed.
- **Untrusted data:** downloaded files go in their own new, empty directory outside the repo and are never committed; scripts live elsewhere, take paths as arguments, and Python runs as `python3 -I`. `scripts/jmdict/build_core.py` is the model: single file (with `-I` there is no sibling import), the dump's DTD is never given to the XML parser, list-driven, deterministic output, tests in `scripts/jmdict/test_build_core.py` (`npm run test:mining`).
- **Reply shape:** the first reply is a short echo of the ticket, anything in the code that changes it, and the one question that would change the design most. Do not start building before the design is approved.
- **State of the repo:** `docs/backlog.md` ("Progress snapshot" and "Review follow-ups"). Lexicon format: `docs/superpowers/specs/2026-12-05-lexicon-format-design.md`. Storage and source: `2026-12-06-lexicon-storage-source-design.md`. The 100 verbs: `2026-12-06-jmdict-verbs-design.md` and `2026-12-06-jmdict-senses-design.md`. App switch: `2026-12-06-app-switch-design.md`. Activity queries: `2026-12-06-activity-queries-design.md`. Kanji: `2026-12-07-kanjidic2-kanji-links-design.md`. Licences: `docs/credits.md`.

---

## M4: credits screen

We are starting **M4: credits screen** in kotoburst (Epic M, small). L2b is merged.

**Read first:** `CLAUDE.md`, "How we work", `docs/credits.md`, `docs/backlog.md` (M4), `src/hub/Settings.svelte`, `src/hub/settings/sections.ts` (`SETTINGS_SECTIONS`: adding a section is one entry), `src/hub/settings/SessionInfo.svelte`, `src/content/app-source.ts`, `src/core/lexicon-source.ts`, `content/lexicon/core.json` and `kanji.json` (`source.credits[]`).

**Where we are:** `main` after M2 (L2b or later is enough). Two bundled lexicons carry credits: JMdict in `core`, KANJIDIC2 in `kanji`. The data carries its attribution (`source.credits[]` with `attribution`, `licence`, `url`), but nothing in the app shows it.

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
