# Kick-off prompts

Paste one block into a fresh session in this repo (after `/clear`). Each starts a ticket from `docs/backlog.md`; the progress snapshot there says what is done. The prompt for F2 is written; the rest of the chain is sketched at the end. When a ticket is merged, check that the next prompt's "Where we are" still matches `main` and update it in the same commit as the backlog row.

## How we work (every ticket)

- **Workflow:** Superpowers. Short design to `docs/superpowers/specs/`, owner approval, plan to `docs/superpowers/plans/`, owner confirmation, native execution, then one Opus review of the whole branch and one fix pass. Fable 5.2 is unavailable: use Opus for any reviewer or subagent role. Re-grade review findings by their effect on a user, not by the reviewer's label; Minors are listed, not fixed.
- **Rules from `CLAUDE.md`:** tests first (watch each fail); `src/core/**` must not import Svelte or touch `document`/`window`; commits are one meaningful unit each, an `--oneline`-readable Conventional Commits subject under about 70 characters, no body unless the why is non-obvious, attribution trailer kept; never push or deploy.
- **Branches:** one per ticket (`l3-...`); merge to `main` locally only when the owner says so. When merged, update the ticket's row in `docs/backlog.md`, the progress snapshot, the data block in `docs/progress.html`, and any design note that changed.
- **Untrusted data:** downloaded files go in their own new, empty directory outside the repo and are never committed; scripts live elsewhere, take paths as arguments, and Python runs as `python3 -I`. `scripts/jmdict/build_core.py` is the model: single file (with `-I` there is no sibling import), the dump's DTD is never given to the XML parser, list-driven, deterministic output, tests in `scripts/jmdict/test_build_core.py` (`npm run test:mining`).
- **Reply shape:** the first reply is a short echo of the ticket, anything in the code that changes it, and the one question that would change the design most. Do not start building before the design is approved.
- **State of the repo:** `docs/backlog.md` ("Progress snapshot" and "Review follow-ups"). Lexicon format: `docs/superpowers/specs/2026-12-05-lexicon-format-design.md`. Storage and source: `2026-12-06-lexicon-storage-source-design.md`. The 100 verbs: `2026-12-06-jmdict-verbs-design.md` and `2026-12-06-jmdict-senses-design.md`. App switch: `2026-12-06-app-switch-design.md`. Activity queries: `2026-12-06-activity-queries-design.md`. Kanji: `2026-12-07-kanjidic2-kanji-links-design.md`. Anki import: `2026-12-07-anki-import-script-design.md`. Licences: `docs/credits.md`.

---

## F2: nouns, kanji to kana

We are starting **F2: nouns, kanji to kana** in kotoburst (Epic F, size M). F1 (fill-in sentences) is merged; G1, D3, M4 and E2 are too.

**Read first:** `CLAUDE.md`, "How we work", `docs/backlog.md` (F1 and F2 rows, F1 follow-ups R-F1-*), `docs/superpowers/specs/2026-12-08-fill-in-sentences-design.md` and its plan (F1 is the model: a second activity on the lexicon queries), `src/core/activity.ts` (`Activity`, `Card`, `pool`, `optional`, `lockedText`), `src/activities/cloze/{index,lexicon,gap}.ts`, `src/activities/conjugation/{index,lexicon}.ts`, `src/core/{content,lexicon-source,lexicon-query,drip,discovery,status,mission}.ts`, `src/content/app-source.ts`, `src/app/session.svelte.ts` (`activities`, `loadContent`), `src/hub/Hub.svelte`, `src/mission/Mission.svelte`, `src/core/furigana.ts` (G1).

**Where we are:** `main` at the G1, D3, M4, E2 batch. Two activities exist: conjugation (verbs, lessons, depth and drip) and cloze (fill-in sentences, pool by discovery: a word enters it once a card of *another* activity for that word was answered correctly). Today only verbs can be discovered, so fill-in covers about 400 verbs on the owner's Kaishi deck and no nouns. The bundled `core` has 100 verbs and no nouns; nouns come only from an imported lexicon (`pos:n` tags), so F2 is an optional activity like cloze (empty deck valid, locked tile with the import message, `session.error` untouched).

**Goal:** a noun activity: show the written noun, type its reading in hiragana. Learners see 最近, type さいきん. Answering a noun card correctly makes the noun discoverable, so fill-in sentences start covering nouns with no change to cloze. Owner's vision: "for nouns it is a kanji to kana exercise".

**What the code and the data already tell us:**
- The card model fits: `from` = written form, `to` = reading, `sub` = the meaning as a hint, `cue` for the icon. Check `src/ui/cues.ts` for a fitting cue.
- **The furigana trap (G1):** a card shows `<rt>` reading above `from` when `card.ruby` is set, and the Auto/On furigana settings control it. Here the reading *is* the answer, so these cards must never carry `ruby`; add a test that pins it.
- On the owner's real Kaishi deck (outside the repo, `~/kb-out/kaishi.json`) there are about 505 words tagged `pos:n` that are not also verbs or adjectives: 484 with kanji, 21 kana-only. A kana-only noun has nothing to ask (the written form is the reading): decide what happens to those (left out with a reason, like F1's left-out words, is the likely answer). Do not commit anything derived from the real deck; use `tests/fixtures/anki/kaishi-sample.json` and temporary checks.
- Homophones exist (橋 / 箸 は し): the meaning hint is what tells them apart; check that a word with alternative readings (`alt`) or several accepted readings is handled, and that the answer comparison is the existing `normalizeAnswer`.
- Pool and unlock are the open design question. Options the code supports: (a) the default lesson-and-depth pool (`unlockedItems`: stages in the deck, an item with no `requires` is unlocked, the drip adds a batch when 80% are solid), ordered by frequency tags (`sequence.ts`, `order.ts`); (b) all nouns at once; (c) something else. The hub tile and the mission work for an activity with no lessons already (F1 did it).
- Nouns that are also noun+する verbs, `pos:adj-no` words and the like: decide which `pos` combinations count as a noun for this activity (the F1 gap finder had the same kind of rule for stems).
- Registration touches `src/content/app-source.ts` (a builder next to `clozeItems`, `optional`), `session.svelte.ts` (`activities`, order in the hub), the bundled source (`lessons`/`insights` for an activity with none), and `discovery.ts` needs no change (it reads any other activity's cards); confirm with a test that a noun card answered correctly makes the noun a cloze item.
- e2e as in F1: with the Kaishi sample imported, a noun card shows the kanji with no furigana, a typed reading is right or wrong, and the fill-in tile unlocks the noun afterwards; with no import the tile is locked with the import message.

**Not in F2:** adjectives (F3), choosing among a word's several readings or senses, audio, listening cards, kanji-by-kanji drilling (Epic C), noun+する rules (B2).

**First reply:** a short echo of the ticket, what in the code changes it, and the one question (I expect: how nouns unlock: the frequency-ordered drip like verbs, or all at once; and whether the 21 kana-only nouns are simply left out).

---

---

## After these

- **E1 progress export/import:** a v2 backup imported later must go through `migrateToV3` (R-L2b follow-up); `importLegacyV1` still takes a deck argument.
- **B2 N4 verbs:** reuse `scripts/jmdict/build_core.py` and the list format; `v5aru` and noun+する verbs need rules first (the group rule leaves them out).
