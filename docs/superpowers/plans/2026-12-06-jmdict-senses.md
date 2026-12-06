# Per-verb JMdict sense choice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a list entry choose which JMdict senses supply its glosses and `pos:` tags, and use it for the six verbs whose first sense misleads a beginner.

**Architecture:** An optional `senses` field on list entries read by `build_word` in `scripts/jmdict/build_core.py`; the list and the generated `content/lexicon/core.json` change for six verbs only.

**Tech Stack:** Python stdlib (`python3 -B -I`), vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-jmdict-senses-design.md` (builds on `2026-12-06-jmdict-verbs-design.md`).

## Global Constraints

- The dump stays at `/tmp/kb-jmdict.aXw3bI/JMdict_e.gz`, outside the repo; Python runs as `python3 -I`; stdlib only; no `__pycache__` committed.
- `senses`: 1-based, distinct, at most 3, in the order wanted; absent means `[1]`; the group must agree across all chosen senses; a missing sense number or a chosen sense without `pos` fails the run (no inheritance).
- The other 94 words in `core.json` stay byte-identical; the generated file is never edited by hand.
- Tests first. Commits: one unit each, Conventional Commits subject under ~70 chars, no body, trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never push.

## Review Focus

- `senses` of `[]`, duplicates, more than 3, zero, negative, non-integers, booleans: all fail with a message naming the entry (Task 1).
- A chosen sense with a different verb group fails instead of shipping (Task 1).
- Entries without `senses` produce exactly the old output (Task 2: the 94 unchanged words).

---

### Task 1: `senses` in the script

**Files:** Modify `scripts/jmdict/build_core.py`, `scripts/jmdict/test_build_core.py`, `scripts/jmdict/fixtures/fragment.xml`.

**Interfaces:**
- Consumes: `build_word(entry, item)` and `check_items(items)` from M1.
- Produces: list item field `senses: list[int]` (optional); `build_word` uses it; `check_items` rejects a bad `senses` shape with `list[<n>].senses: ...`.

- [ ] **Step 1: Failing tests.** Add to the fragment an entry `9000003` (`<keb>試す</keb>`, `<reb>ためす</reb>`) with four senses: 1 `&v5u;` gloss `first`; 2 `&v5u;` `second`, `second b`; 3 `&v1;` `other group`; 4 no `<pos>` at all, gloss `no pos`. In `BuildWord`: `senses=[2,1]` gives glosses `['second', 'second b', 'first']` and `pos:` tags `['pos:v5u']` once; `senses` absent equals `[1]` (glosses `['first']`); `senses=[2, 3]` raises `ValueError` naming `9000003` (group changes); `[4]` raises (no `pos`); `[5]` raises (no such sense). In `Assemble`: `main` fails (non-zero) for lists whose entry has `senses` of `[]`, `[1, 1]`, `[1, 2, 3, 4]`, `[0]`, `[-1]`, `[1.5]`, `[true]`, `"1"`.
- [ ] **Step 2: Run** `npm run test:mining`; expect FAIL.
- [ ] **Step 3: Implement.** In `build_word`, `senses = item.get('senses') or [1]` after validation; pick `entry.findall('sense')[n-1]` for each; codes = chosen senses' `pos` texts in order, deduplicated (`dict.fromkeys`), `group_of` on all of them; glosses = chosen senses' glosses in order, deduplicated, then the existing count/length check. `check_items` validates the shape (list of 1-3 distinct positive ints, not bool).
- [ ] **Step 4: Run** `npm run test:mining`; expect PASS (the old tests unchanged).
- [ ] **Step 5: Commit** `feat(mining): let a list entry choose its JMdict senses`.

### Task 2: The six verbs

**Files:** Modify `content/lexicon/core-verbs.list.json`, regenerate `content/lexicon/core.json`, extend `tests/core-lexicon.test.ts`.

- [ ] **Step 1: Failing tests** in `tests/core-lexicon.test.ts` (read words by `reading`+`written`/id from the generated file): the first two glosses of 休む are `['to rest', 'to have a break']`; 戻る `['to return', 'to go back']`; 聞く `['to hear', 'to listen (e.g. to music)']` and its glosses also include an `'to ask'` entry; 曲がる first gloss `'to turn'`; 通う first gloss `'to go to (school, work, etc.)'`; 上げる (`jm1352320`) first gloss `'to give'` and it has no `written` and no `furigana`; every word whose list entry has no `senses` (94 of them) has `glosses[0]` equal to its first-sense first gloss, checked by comparing with a snapshot of the pre-change `core.json` held in the test as the list of `[id, glosses[0]]` pairs for those 94 (generate the snapshot from the current file before editing the list).
- [ ] **Step 2: Run** `npx vitest run tests/core-lexicon.test.ts`; expect FAIL on the six.
- [ ] **Step 3: Edit the list and regenerate.** Add `senses` to: 休む `[2,1]`, 戻る `[2,1]`, 聞く `[1,2,3]`, 曲がる `[2,1]`, 通う `[2,1]`, 上げる `[5,1]` (and remove its `written`). Regenerate: `python3 -B -I scripts/jmdict/build_core.py --jmdict /tmp/kb-jmdict.aXw3bI/JMdict_e.gz --list content/lexicon/core-verbs.list.json --out content/lexicon/core.json`. Check `git diff --stat content/lexicon/core.json` touches only those six words, and that the masu check (existing test) still passes (上げる stays `あげます`).
- [ ] **Step 4: Run** `npm test && npm run test:mining && npm run check`; expect all pass.
- [ ] **Step 5: Commit** `fix(content): pick the beginner-friendly JMdict senses for six verbs`.

### Task 3: Docs and verification

**Files:** `docs/credits.md`, `docs/superpowers/specs/2026-12-06-jmdict-verbs-design.md`, `docs/superpowers/specs/2026-12-06-jmdict-senses-design.md` (status), `docs/backlog.md`.

- [ ] **Step 1:** In `credits.md` and the M1 spec, replace "first sense" wording with "the chosen senses (the first by default; six verbs choose others)". Senses spec status: approved and built. Backlog L2b row: drop the note about checking meanings that needed this fix, keep the note that deck meanings are the first two glosses.
- [ ] **Step 2: Run** `npm test && npm run test:mining && npm run check && npm run build && npm run e2e`; expect all green (e2e 45).
- [ ] **Step 3: Commit** `docs: describe per-verb sense choice in the credits and specs`.

## After the tasks

One Opus review of the whole branch (`git diff main...m1c-gloss-senses`), one fix pass, then wait for the owner before merging to `main` locally. Never push.
