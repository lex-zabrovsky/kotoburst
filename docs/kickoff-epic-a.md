# Kickoff prompt: Epic A, data loader (start at A1)

Paste the block below into a fresh session in this repo.

---

We are starting **Epic A: Data loader** in kotoburst (`docs/backlog.md`, tickets A1-A5; start with **A1: pack format and validation**).

**Read first:** `CLAUDE.md` (project rules), `docs/backlog.md` (Epic A and T5), `docs/superpowers/specs/` (earlier designs; the first one covers the overall architecture), `src/core/content.ts` (types, validators, `ContentSource`), `src/content/bundled.ts` (the bundled source), `content/conjugation/*.json` (verbs, lessons, insights), `src/app/session.svelte.ts` (how content is loaded), `src/core/progress-file.ts` and `src/core/store.ts` (the progress file and its storage).

**Where we are:** `main` holds slices 1-4: hub, briefing with topic cards and an insight panel, a mission with a combo meter, and the Leitner scheduler with automatic drip. Content is data behind `ContentSource` (`bundledSource`, id `core`). Card ids are `<activity>:<source>:<item>.<form>.<f|r>`, so progress for different sources already stays apart. Suite at last check: 183 unit tests, 45 e2e tests, 0 type errors, build OK.

**Goal of the epic:** let the owner bring their own decks and lessons without editing code. Imported packs live in IndexedDB next to progress, merge with bundled content under their own source ids, and a malformed file never breaks the app. A1 only fixes the shape of a pack and validates it.

**A1 asks for:** a JSON pack format (pack id and name, a `deck`, optional `lessons`, optional `insights`) reusing the existing validators; errors that name the path and the reason; fixtures for good and bad packs; tests. No storage and no UI yet (A2, A3).

**Decisions to settle in the design (propose, then ask the owner):**
- How a pack names the activity it extends, and whether one pack may carry several activities.
- Pack and item id rules so imported ids can't collide with bundled ones or each other, and what happens when a pack id is imported twice (replace, refuse, version).
- Whether a pack with a deck but no lessons is allowed, and which briefing topic its items `require` (A5 settles the default; A1 only needs the field to be valid).
- Whether a pack may add stages beyond the bundled deck's drip.
- What size limits make a pack safe to import.

**Not in A1:** IndexedDB storage, the combined source, the import UI, Anki parsing. The Anki field mapping (A4) needs the owner's input later; don't design it now beyond making sure the pack format can hold what it produces.

**How we work:**
- Superpowers workflow: short design (written to `docs/superpowers/specs/`), owner approval, plan (`docs/superpowers/plans/`), owner confirmation, native execution, then one Opus review of the whole branch and one fix pass. Fable 5.2 is unavailable, so use Opus for any reviewer or subagent role.
- Tests first: every behaviour change starts with a failing test. `src/core/**` must not import Svelte or touch `document`/`window`.
- Commits: each one a meaningful unit with an `--oneline`-readable Conventional Commits subject under about 70 characters, no body unless the why is non-obvious, no file lists, attribution trailer kept.
- Work on a branch, merge to `main` locally when the owner says so. Never push or deploy; there is no remote.
- Fold in the tech-debt item T5 (an invalid insights file blocks all content) when it becomes relevant to A2, and record the decision.

**First reply should be:** a short echo of A1 as you understand it, anything in the code that changes it, and the one question that would change the design most.

---
