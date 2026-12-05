# Slice 3: Interactive Topic Cards, Briefing Titles, Card-Edge Combo Meter — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the briefing's scroll-based read tracking with reusable interactive topic cards (explainer, example, typed question, manual bypass tick), retitle each briefing page, and in the mission shrink the cue icon, drop the font caption and draw the combo meter as a line around the card edge.

**Architecture:** Lessons become structured data (`explainer`, `examples`, `question`) validated in `src/core`; a pure `checkLessonAnswer` decides correctness. Generic card shells live in `src/ui/cards/` so any activity's briefing can reuse them; `src/briefing/LessonCard.svelte` adapts a lesson section to them. Reviewed state keeps using the stored lesson completions (`<activity>:<section>`). The combo meter becomes an SVG overlay component driven by the existing `meterPercent`.

**Tech Stack:** unchanged (TypeScript, Svelte 5, Vite, Vitest, Playwright, npm).

**Spec:** `docs/superpowers/specs/2026-12-05-topic-cards-meter-design.md` (builds on the two earlier designs). Read the current code first: `src/core/content.ts`, `src/briefing/*`, `src/mission/Mission.svelte`, `src/ui/feedback.ts`, `content/conjugation/lessons.json`, `e2e/flow.spec.ts`.

**Execution:** native (the owner's choice), then one fresh reviewer on Opus (Fable 5.2 is unavailable to the owner). Work continues on branch `slice-2-setup-cues-examples` (unmerged).

## Global Constraints

- Everything from the slice 1 and 2 plans still holds: English UI; `src/core/**` imports no Svelte and touches no `document`/`window`; no font CDN; respect `prefers-reduced-motion`; no deployment or publishing.
- The six lesson section ids are unchanged: `intro`, `stems`, `ru-verbs`, `u-verbs`, `irregulars`, `which-group`. Stored completions (`conjugation:<section>`) stay valid; the stored shape and keys do not change.
- Reviewed is one-way: a ticked topic cannot be unticked (progress saves merge stored and incoming state).
- No scoring or penalty in the briefing. A wrong answer shows the hint and the correct form and allows unlimited retries.
- The scroll sentinel, dwell timer and `IntersectionObserver` in the briefing are removed. The line "No timer, no score. Read at your own pace; a section counts as read when you reach its end." is removed.
- Briefing page heading is exactly `Briefing: <activity.title>`, e.g. `Briefing: ます forms`.
- Mission: cue icon about 24px, inline and vertically centred with the command text; no font caption on the card (fonts still rotate); the old progress bar is removed; correct/wrong shown by soft glow, not border colour.
- Commit subjects are meaningful and scannable in `git log --oneline`; no bodies unless the why is non-obvious (1-2 lines). Every commit message ends with the line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Existing completed sections stay completed: the six ids are unchanged and a reviewed topic is still reviewed after a reload. (Tasks 1, 2)
2. Answers typed in katakana, full-width characters or with stray spaces are accepted; an empty answer is never correct. (Task 1)
3. Ticking a topic manually and then answering its question (or answering twice) is harmless. (Task 2)
4. Enter while an IME is composing must not submit a question. (Task 2)
5. The meter caps at a full lap for streaks above 10, snaps to 0 on a mistake, and uses no animation under reduced motion. (Task 4)

---

### Task 1: Lesson content model, validator, answer check, content migration

**Files:**
- Create: `src/core/lesson.ts`, `tests/lesson.test.ts`
- Modify: `src/core/content.ts`, `content/conjugation/lessons.json`, `tests/content.test.ts`, `src/briefing/Briefing.svelte` (minimal adaptation only)

**Interfaces:**
- Produces (`content.ts`):
  - `type TextBlock = { type: 'p' | 'aside' | 'h'; text: string }`
  - `type TableBlock = { type: 'table'; head: string[]; rows: string[][]; cues?: (string | null)[] }`
  - `interface ExampleBlock { type: 'example'; jp: string; reading: string; en: string; cue?: string }`
  - `type Block = TextBlock | TableBlock | ExampleBlock` (kept for the renderer)
  - `interface Question { prompt: string; answers: string[]; hint?: string }`
  - `interface LessonSection { id: string; title: string; explainer: (TextBlock | TableBlock)[]; examples: ExampleBlock[]; question?: Question }` (the old `blocks` field is removed)
  - `validateLessons` keeps its signature and reports paths like `lessons[0].explainer[1].text`, `lessons[0].examples[0].en`, `lessons[0].question.answers`; `answers` must be a non-empty array of non-empty strings, `prompt` non-empty, `hint` an optional string.
- Produces (`lesson.ts`): `checkLessonAnswer(question: Question, raw: string): boolean` — true when `normalizeAnswer(raw)` equals `normalizeAnswer(a)` for any accepted answer `a`; an input that normalizes to the empty string is never correct.
- Briefing adaptation for this task only: render each section's `[...explainer, ...examples]` through the existing `Blocks.svelte` so behaviour and the existing e2e suite are unchanged.

- [ ] **Step 1: Write failing tests.** `tests/lesson.test.ts`: `checkLessonAnswer({ prompt: 'p', answers: ['みます'] }, …)` is true for `'みます'`, `'ミマス'`, `' み ま す '`, false for `'みません'`, false for `''` and `'   '`; with `answers: ['かえります', 'かへります']` either is accepted (Review Focus 2). Migrate `tests/content.test.ts` to the new shape (same assertions on examples, cues, table cues, example validation errors with the new paths) and add: the bundled section ids equal `['intro','stems','ru-verbs','u-verbs','irregulars','which-group']` (Review Focus 1); every bundled section has at least one example and a `question`; every question has at least one answer that `checkLessonAnswer` accepts; `validateLessons` rejects a question with empty `answers` (path contains `question.answers`) and an empty `prompt`.
- [ ] **Step 2: Run `npm test`; expect FAIL.**
- [ ] **Step 3: Implement the types, validator and `checkLessonAnswer`; migrate `lessons.json`** (explainer = the old non-example blocks in their order, examples = the old example blocks in their order) **and add exactly these questions:**

| section | prompt | answers | hint |
|---|---|---|---|
| intro | Make たべる polite negative (the ません form). | たべません | Drop る, then add ません. |
| stems | What is the ます stem of のむ? (the part before ます) | のみ | む moves to the い-row: む becomes み. |
| ru-verbs | Make みる polite (the ます form). | みます | Drop る, then add ます. |
| u-verbs | Make かう polite (the ます form). | かいます | う moves to the い-row: う becomes い. |
| irregulars | Make くる polite (the ます form). | きます | くる gives き. |
| which-group | かえる ends in る but is a u-verb. Make it polite. | かえります | u-verb: る becomes り. |

- [ ] **Step 4: Adapt `Briefing.svelte` minimally; run `npm test`, `npm run check`, `npm run e2e`; expect all PASS.**
- [ ] **Step 5: Commit** `feat(content): lessons split into explainer, examples and a question`.

### Task 2: Interactive topic cards in the briefing (project-level boilerplate)

**Files:**
- Create: `src/ui/cards/TopicCard.svelte`, `src/ui/cards/QuestionBox.svelte`, `src/briefing/LessonCard.svelte`
- Modify: `src/briefing/Briefing.svelte`, `e2e/flow.spec.ts`

**Interfaces:**
- Consumes: `LessonSection`, `Question`, `checkLessonAnswer` (Task 1); `session.isLessonDone(activityId, sectionId)`, `session.markLesson(activityId, sectionId)`; `Blocks.svelte`.
- Produces (`TopicCard.svelte`): props `{ id: string; title: string; reviewed: boolean; onreview: () => void; explainer: Snippet; example: Snippet; question?: Snippet }`. Root `<section id="sec-<id>" data-section="<id>" data-done="<reviewed>">`; header with the title and a labelled checkbox `Reviewed` (`data-testid="review-<id>"`) that calls `onreview` when ticked and is checked and disabled once `reviewed`; three labelled regions `Explainer`, `Example`, `Question` (the last only when `question` is given).
- Produces (`QuestionBox.svelte`): props `{ id: string; question: Question; solved: boolean; oncorrect: () => void }`. Shows the prompt, a text input (`lang="ja"`, `data-testid="question-input-<id>"`), a Check button (`question-check-<id>`) and a mark (`question-mark-<id>`, `data-state="pending" | "solved"`, ○ then ✓). Enter or Check submits, except while an IME is composing. Correct → mark solved, `oncorrect()`. Wrong → `question-hint-<id>` shows the hint and `Answer: <first accepted answer>`; the input stays editable, no penalty. When `solved` is true (the topic is already reviewed) the mark starts as solved.
- Produces (`LessonCard.svelte`): props `{ activityId: string; section: LessonSection }`; wires the above to the session.
- `Briefing.svelte`: heading `Briefing: <activity.title>`; no sentinels, dwell timer, `IntersectionObserver` or "No timer, no score" line; contents bar shows ✓ on reviewed topics; the Mission setup panel, the unlock hint / Go-to-mission gating and `briefingTarget` scrolling stay.

- [ ] **Step 1: Write failing e2e tests** (rewrite the shared helper first: `readRuVerbs` becomes "tick `review-ru-verbs`"; every other use of `.end` scrolling in `e2e/flow.spec.ts` becomes ticking the matching `review-<id>` checkbox): (a) the page `h1` reads `Briefing: ます forms` and the text `No timer, no score` is absent; (b) answering `みます` + Enter in `ru-verbs` sets `data-done="true"`, the mark is `solved`, the checkbox is checked and disabled, and after a reload it is still done; (c) answering `ちがう` leaves `data-done="false"`, shows `question-hint-ru-verbs` containing `みます`, and a following correct answer then succeeds; (d) ticking `review-intro` sets `data-done="true"` with no answer, and ticking `review-ru-verbs` makes the `Go to mission` link appear; (e) scrolling a section's end into view and waiting 1.2s does not mark it reviewed; (f) after ticking a topic manually, answering its question correctly is harmless (still reviewed, no error) (Review Focus 3); (g) a keydown Enter with `isComposing: true` in the question input leaves the mark `pending` and shows no hint (Review Focus 4).
- [ ] **Step 2: Run `npm run e2e`; expect FAIL** for the new and rewritten tests.
- [ ] **Step 3: Implement the three components and rework `Briefing.svelte`.**
- [ ] **Step 4: Run `npm test`, `npm run check`, `npm run e2e`; expect PASS.** Look at a screenshot of one open card at 390px wide.
- [ ] **Step 5: Commit** `feat(briefing): interactive topic cards with a question and a bypass tick` (reusable shells in `src/ui/cards/`).

### Task 3: Mission card: inline icon and no font caption

**Files:**
- Modify: `src/mission/Mission.svelte`, `e2e/flow.spec.ts`

- [ ] **Step 1: Write failing e2e tests:** on a mission card the cue `img` is at most 28px tall and its vertical centre is within 6px of the vertical centre of the `ask` text element; the card text does not contain `·` (the font caption is gone); with random fonts on, the prompt element still has an inline `font-family` style (fonts still rotate); the same icon size and alignment hold in reverse mode (seed `dir: 'rev'`).
- [ ] **Step 2: Run the new tests; expect FAIL.**
- [ ] **Step 3: Render the cue at 24px inside the command row (`askrow`, icon then text, `align-items: center`), keep `data-testid="ask"` on the text element only, and remove the font caption.**
- [ ] **Step 4: Run `npm run e2e`; expect PASS.** Screenshot a forward and a reverse card and look at them.
- [ ] **Step 5: Commit** `fix(mission): text-sized cue icon aligned with the command, drop font caption`.

### Task 4: Combo meter around the card edge

**Files:**
- Create: `src/ui/CardMeter.svelte`
- Modify: `src/mission/Mission.svelte`, `e2e/flow.spec.ts`

**Interfaces:**
- Consumes: `meterPercent(streak)` from `src/ui/feedback.ts` (0–100, cap at streak 10).
- Produces (`CardMeter.svelte`): props `{ percent: number; hot: boolean; broken: boolean }`. An absolutely positioned SVG covering the card (`inset: 0`, `overflow: visible`, `pointer-events: none`, `aria-hidden`), `data-testid="card-meter"`, `data-percent={percent}`, containing a rounded `<rect width="100%" height="100%" rx="14" pathLength="100" fill="none">` stroked 3px with the app's multicolour gradient; `stroke-dasharray` = `<percent> <100 - percent>`; `hot` adds a glow; `broken` flashes the stroke red for a moment. A shimmer animation only inside `@media (prefers-reduced-motion: no-preference)`.
- `Mission.svelte`: the old `.mm` bar, its markup, CSS and the `hot`/`brk` classes on it are removed; the card hosts `CardMeter` (`percent = meterPercent(stats.streak)`, `hot = streak >= 5`, `broken` for 400ms after a mistake); `.card.ok` / `.card.no` use a soft glow (`box-shadow`) instead of changing the border colour.

- [ ] **Step 1: Write failing e2e tests:** `card-meter` has `data-percent="0"` at the start, `"10"` after one correct answer, `"20"` after two; after a wrong answer it is `"0"`; after eleven correct answers in a row it is `"100"` (Review Focus 5); with `emulateMedia({ reducedMotion: 'reduce' })` the meter rect's computed `animation-name` is `none` and the percent still updates; the old bar element (`data-testid="meter"`) no longer exists.
- [ ] **Step 2: Run the new tests; expect FAIL.**
- [ ] **Step 3: Implement `CardMeter.svelte` and wire it into `Mission.svelte`.**
- [ ] **Step 4: Run `npm run e2e`; expect PASS.** Take screenshots at streak 0, 5 and 10 at 390px and look at them: the line must enclose the kanji card clearly and not collide with the cue icon, text or feedback.
- [ ] **Step 5: Commit** `feat(mission): combo meter as a line around the card edge`.

### Task 5: Sweep and docs

**Files:**
- Modify: `README.md`, `e2e/flow.spec.ts` (only if the overflow test needs an update)

- [ ] **Step 1:** Run the existing "no horizontal overflow at phone width" e2e against the new briefing cards and the meter; fix any overflow found (card content wraps; tables scroll in their own container).
- [ ] **Step 2: README:** a short paragraph on the reusable cards (`src/ui/cards/`: `TopicCard`, `QuestionBox`) and how lesson content defines `explainer`, `examples`, `question`; update the settings/cues notes if they mention the removed behaviour.
- [ ] **Step 3: Run `npm test`, `npm run check`, `npm run build`, `npm run e2e`; all PASS.**
- [ ] **Step 4: Commit** `docs: reusable topic cards and lesson content shape`.

---

## Self-review

- **Spec coverage:** boilerplate cards in `src/ui/cards/` (Task 2); lesson restructure and questions with unchanged ids (Task 1); one-way reviewed state and bypass tick (Task 2); removal of the scroll tracker, the line and the sentinel, and the `Briefing: <title>` heading (Task 2); inline text-sized cue and no font caption (Task 3); card-edge meter replacing the bar, glow instead of border colour (Task 4); docs (Task 5).
- **Type consistency:** `TextBlock`, `TableBlock`, `ExampleBlock`, `Block`, `Question`, `LessonSection`, `checkLessonAnswer`, `TopicCard` props, `QuestionBox` props, `LessonCard` props and `CardMeter` props are each defined once and referenced by the same names.
- **Proportion:** the plan states interfaces, test assertions and the exact question copy; bodies are left to the implementer.
