# I4 Imported Verb Topics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An imported verb with a group but no `requires.conjugation` unlocks through the bundled topic of its group, so imported verbs join missions.

**Architecture:** One step in `conjugationItems` (`src/activities/conjugation/lexicon.ts`) replaces `requiresSection`: a stated `requires.conjugation` behaves exactly as before; an absent one takes the default section of the word's group.

**Tech Stack:** TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-imported-verb-topics-design.md`

## Global Constraints

- `src/core/**` must not import Svelte or touch `document`/`window`; this change is in `src/activities/conjugation`.
- Tests first: each behaviour starts with a failing test, run and seen failing.
- Default table: `ru` → `ru-verbs`, `u` → `u-verbs`, `irr` → `irregulars`.
- A stated `requires.conjugation` always wins; an unknown stated section keeps its reason `requires unknown section "<id>"`; a word with no verb group keeps `no verb group in its pos tags`.
- Bundled verbs, their order, stages and card ids do not change.
- Never push. Commits: Conventional Commits, imperative, subject under ~70 characters, no body unless the why is non-obvious, no file lists, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Nothing derived from a real deck is committed; the manual check uses a temporary test file that is deleted.
- Closing the ticket updates `docs/backlog.md` and the `progress-data` block of `docs/progress.html` in the same commit; `tests/progress-page.test.ts` must pass.

## Review Focus

- A stated topic for a word whose group says otherwise (a u-verb stating `ru-verbs`) is kept as stated (Task 1).
- The default is used only when the default section is one of the bundled sections; a deck with fewer sections leaves the word out with a reason, never throws (Task 1).
- Merging a source with core must not change a core verb's topic or the first 100 deck items (Task 1).

---

### Task 1: Default topic by verb group

**Files:**
- Modify: `src/activities/conjugation/lexicon.ts`
- Test: `tests/conjugation-lexicon.test.ts`, `tests/kaishi-sample.test.ts`

**Interfaces:**
- Consumes: `groupFromPos`, `requiresSection`, `select` (existing).
- Produces: `conjugationItems(index, sections)` unchanged in signature; its `items[].requires` is now set for verbs without a stated topic.

- [ ] **Step 1: Write failing tests.**
  - In `tests/conjugation-lexicon.test.ts`, a `describe('default topic by group')` using the file's `lex` and `verb` helpers (call `verb(id, pos, { requires: undefined })` to drop the stated topic):
    - `v1` → item with `requires: 'ru-verbs'`; `v5k` → `'u-verbs'`; `vk` → `'irregulars'`; `vs-i` → `'irregulars'`.
    - a word with `requires: { conjugation: 'irregulars' }` and pos `v5k` keeps `'irregulars'`.
    - a word stating `requires: { conjugation: 'nope' }` is left out with reason `requires unknown section "nope"`.
    - with `sections = ['intro']` a `v1` word without a topic is left out with reason `no requires.conjugation and no "ru-verbs" section`; no throw.
    - a `pos:n` word without a topic is left out with `no verb group in its pos tags`.
  - In `tests/kaishi-sample.test.ts`, a test on `buildAppSource({ lexicons: [sample()] })` and its `deck('conjugation')`: the first 100 item ids equal the bundled deck's ids and `requires`; `jm9000002` and `jm9000003` are later items with `requires` `ru-verbs` and `u-verbs`; `unlockedItems(deck, 'conjugation', deck.items.length, ['conjugation:ru-verbs', 'conjugation:u-verbs'])` contains both; `warnings()` no longer contains `jm9000002 left out` or `jm9000003 left out` but still contains `jm9000001 left out` and `kaishi-107 left out`.
- [ ] **Step 2: Run** `npx vitest run tests/conjugation-lexicon.test.ts tests/kaishi-sample.test.ts`. Expected: the new tests FAIL (imported verbs left out: `no requires.conjugation`).
- [ ] **Step 3: Implement** in `lexicon.ts`: a constant `DEFAULT_SECTION: Record<Group, string>` and a `requires: Step<string>` that returns `requiresSection(ACTIVITY, sections)(id, index)` when `index.value(id, 'requires.conjugation')` is defined, else reads the group with the existing `group` step logic, takes `DEFAULT_SECTION[group]`, returns it if `sections.includes` it, else `{ reason: \`no requires.conjugation and no "${section}" section\` }`; a word with no group returns the group step's reason. Use it in `select` in place of `requiresSection(...)`.
- [ ] **Step 4: Run** the two files, then `npm test` and `npm run check`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(conjugation): unlock imported verbs through their group's topic`.

### Task 2: Drop the stale hint, check the real deck, close the ticket

**Files:**
- Modify: `src/hub/settings/Content.svelte` (remove the paragraph "Imported verbs join missions once they are given a briefing topic."), `docs/backlog.md`, `docs/progress.html` (`progress-data` block only)

- [ ] **Step 1: Remove** the hint paragraph; run `npm run check` and `npx playwright test e2e/content.spec.ts`. Expected: PASS (no test reads the hint).
- [ ] **Step 2: Real-deck check (not committed).** Create `tests/tmp-real-deck.test.ts` that reads `~/kb-out/kaishi.json` (skip when absent), builds `buildAppSource({ lexicons: [it] })` and logs `deck('conjugation')` item count, how many items come after the first 100, and `warnings()` counts per reason; run `npx vitest run tests/tmp-real-deck.test.ts`. Expected: about 315 imported verbs after the 100 core ones, and no `no requires.conjugation` lines. Delete the file and confirm `git status` is clean.
- [ ] **Step 3: Update docs:** I4 done in the backlog (row, snapshot, ready tables, suggested order: next B2/B3, M4, C1, D, E); follow-ups: the loading notes list is long for an imported deck (non-verbs are reported one by one), noun+する words wait for B2, imported verbs sit behind the 100 core verbs in the drip; mirror in `progress-data` (I4 `done`, `updated`, `mainAt`, `next`, suite counts from `npm test`, `followups`, a ledger entry). Run `npx vitest run tests/progress-page.test.ts` and open the page.
- [ ] **Step 4: Commit** `docs: record I4 as done`.
