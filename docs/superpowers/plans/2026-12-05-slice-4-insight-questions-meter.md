# Slice 4: Insight Panel, Distinct Question Verbs, Square Button, Bottom-Centre Meter — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the general u → i rule out of the u-verbs card into a top-of-page Insight panel, make every briefing question use a verb its examples don't, correct the irregular-verbs card, and rework two mission details: a square glyph button matching the input height, and a combo line that grows symmetrically from the bottom-centre to the top-centre of the card.

**Architecture:** Content-first changes (`lessons.json`, new `insights.json`) validated in `src/core/content.ts`, read through an optional `ContentSource.insights`, rendered by a small generic `InsightCard` shell in `src/ui/cards/`. The meter measures its card and draws two mirrored SVG paths. The button is CSS plus an accessible name.

**Tech Stack:** unchanged (TypeScript, Svelte 5, Vite, Vitest, Playwright, npm).

**Spec:** `docs/superpowers/specs/2026-12-05-insight-questions-meter-design.md`. Read the current code first: `src/core/content.ts`, `src/content/bundled.ts`, `src/app/session.svelte.ts`, `src/briefing/*`, `src/ui/cards/*`, `src/ui/CardMeter.svelte`, `src/mission/Mission.svelte`, `content/conjugation/lessons.json`, `e2e/flow.spec.ts`.

**Execution:** native (the owner's choice), then one fresh reviewer on Opus (Fable 5.2 is unavailable to the owner). Work continues on branch `slice-2-setup-cues-examples`.

## Global Constraints

- Everything from slices 1-3 still holds: English UI; `src/core/**` imports no Svelte and no `document`/`window`; no font CDN; respect `prefers-reduced-motion`; no deployment or publishing; the six lesson section ids are unchanged; reviewed state is one-way.
- The Insight panel is not a lesson section: no tick, no question, no effect on unlocking, and it is not counted in `lessonsTotal` or in the "n/6 topics reviewed" count.
- Question verbs: no accepted answer (normalized with `normalizeAnswer`) may appear inside any example `jp` or `reading` of the same section, nor inside any cell of an insight table.
- Mission button: a square the same height as the answer input, no text, glyph `→`; accessible names `Check answer`, `Look closely`, `Next card`; `data-testid="check"` is kept.
- Meter: two mirrored halves, each `pathLength = 50`, each lit for `percent / 2`; both start at the bottom-centre of the card and end at the top-centre; the rounded corners follow the card's 14px radius; nothing is drawn until the card has been measured. `data-testid="card-meter"`, `data-percent` and `data-broken` stay on the meter root.
- Commit subjects are meaningful and scannable in `git log --oneline`; no bodies unless the why is non-obvious (1-2 lines). Every commit message ends with the line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. The Insight panel appears once, above the topic cards; the u-verbs card no longer contains a table; the count stays "0/6 topics reviewed" and unlocking is unaffected. (Task 2)
2. No question's answer is visible in its own examples or in the insight table. (Task 1)
3. The mission button keeps a comfortable tap target (at least 44px) at phone width, equals the input's height, and is disabled during the forced pause. (Task 3)
4. The meter's geometry follows the card at different phone widths (320px and 390px): both halves start at the bottom-centre and end at the top-centre. (Task 4)
5. Under reduced motion the meter has no animation, and a mistake still lights both halves red. (Task 4)

---

### Task 1: Collision-free questions and the irregular-verbs card

**Files:**
- Modify: `content/conjugation/lessons.json`, `tests/content.test.ts`

**Interfaces:** content only; no code signatures change.

- [ ] **Step 1: Write failing tests** in `tests/content.test.ts`: (a) for every bundled section, no accepted answer (via `normalizeAnswer`) is a substring of any example's normalized `jp` or `reading` in the same section (Review Focus 2); (b) the bundled questions are exactly this table (prompt, first answer): intro `Make ねる polite negative (the ません form).` → `ねません`; stems `What is the ます stem of かく? (the part before ます)` → `かき`; ru-verbs `Make みる polite (the ます form).` → `みます`; u-verbs `Make ならう polite (the ます form).` → `ならいます`; irregulars `Make さんぽする polite (the ます form).` → `さんぽします`; which-group `はいる ends in る but is a u-verb. Make it polite.` → `はいります`; (c) the `irregulars` section title is `Irregular verbs`, its explainer text does not contain `Two`, and it names the honorific group (contains `いらっしゃる` and `いらっしゃいます`); (the check that the u-verbs card has no table is written in Task 2).
- [ ] **Step 2: Run `npm test`; expect FAIL.**
- [ ] **Step 3: Edit `lessons.json`.**
  - Questions per the table in Step 1, with hints: intro `Drop る, then add ません.`; stems `く moves to the い-row: く becomes き.`; u-verbs `う moves to the い-row: う becomes い.`; irregulars `Anything ending in する follows suit: する becomes し.`; which-group `u-verb: る becomes り.`; ru-verbs unchanged.
  - Irregulars section (id unchanged, title `Irregular verbs`) explainer, in order: `p` "Most verbs follow one of the two shapes. A few don't, and you learn those by heart."; `p` "In the ます form the everyday irregulars are する (gives し) and くる (gives き)."; `aside` "Anything ending in する follows suit: べんきょうする becomes べんきょうします. In romaji the two are s-uru and k-uru."; `p` "A handful of honorific verbs bend the rule differently: いらっしゃる, おっしゃる, なさる, くださる and ござる take い where you would expect り. いらっしゃる becomes いらっしゃいます, not いらっしゃります."; `aside` "You will meet them in polite speech and customer service. They look like u-verbs ending in る, but the stem takes い." Keep the two existing examples and add a third: jp `先生がいらっしゃいます。`, reading `せんせいが いらっしゃいます。`, en `The teacher is here.`.
  - The u → i table stays in the u-verbs section until Task 2.
- [ ] **Step 4: Run `npm test`, `npm run check`, `npm run e2e`; expect PASS** (the existing e2e that expects the mission-locked hint to contain `irregular` must become case-insensitive: `/irregular/i`).
- [ ] **Step 5: Commit** `fix(content): every question uses a verb its examples don't; irregular verbs card reworded`.

### Task 2: Insight panel at the top of the briefing

**Files:**
- Create: `content/conjugation/insights.json`, `src/ui/cards/InsightCard.svelte`
- Modify: `src/core/content.ts`, `src/content/bundled.ts`, `src/app/session.svelte.ts`, `src/briefing/Briefing.svelte`, `content/conjugation/lessons.json`, `tests/content.test.ts`, `e2e/flow.spec.ts`

**Interfaces:**
- Produces (`content.ts`): `interface Insight { id: string; title: string; body: (TextBlock | TableBlock)[] }`; `validateInsights(i: unknown): Insight[]` (an empty array is allowed; errors have paths like `insights[0].body[1].rows`); `ContentSource.insights?(activityId: string): Promise<Insight[]>` (optional).
- Produces (`bundled.ts`): `bundledSource.insights('conjugation')` reading `content/conjugation/insights.json`; other activities resolve to `[]`.
- Produces (`session.svelte.ts`): `session.insights: Record<string, Insight[]>`, filled in `init` when the source offers `insights`, otherwise `[]`.
- Produces (`InsightCard.svelte`): props `{ id: string; title: string; body: Snippet }`; root `<aside data-testid="insight-<id>">` with a small `Insight` label, the title, and the body.
- `Briefing.svelte`: renders each insight right under the page `h1` and above the Mission setup panel.
- Content: one insight, id `u-to-i`, title `Insight: u → i`, body: `p` "In a u-verb the last sound moves from the う-row to the い-row before ます: ku becomes ki, mu becomes mi, su becomes shi. This one change gives the stem that ます, ましょう and ませんか attach to." followed by the nine-row table currently in the u-verbs section (moved verbatim, same head and rows). In `lessons.json` remove that table from the u-verbs explainer and change its second paragraph to "The bridge is why the stem lands in the い-row of the kana chart: む becomes み, く becomes き. The full list is in the insight at the top of this page."

- [ ] **Step 1: Write failing tests.** Unit: the bundled insights validate and contain exactly one insight `u-to-i` whose body has a table with 9 rows; `validateInsights` rejects an insight with a missing title and a table with ragged rows (paths contain `insights[0]`); the `u-verbs` section's explainer contains no table block (written here, not in Task 1); no question answer appears in any insight table cell (Review Focus 2, second half). E2E: `insight-u-to-i` is visible, has 9 table rows, and sits above both the mission-setup panel and the first topic card (compare vertical positions); `[data-section="u-verbs"] table` count is 0; the header still reads `0/6 topics reviewed` and the "Go to mission" link is absent before anything is reviewed (Review Focus 1).
- [ ] **Step 2: Run `npm test` and the new e2e; expect FAIL.**
- [ ] **Step 3: Implement the type, validator, source, session field, `InsightCard`, the Briefing rendering, `insights.json`, and the `lessons.json` edit.** Render the insight body with the existing `Blocks.svelte`.
- [ ] **Step 4: Run `npm test`, `npm run check`, `npm run e2e`; expect PASS.** Screenshot the top of the briefing at 390px and look at it.
- [ ] **Step 5: Commit** `feat(briefing): insight panel at the top; the u → i table leaves the u-verbs card`.

### Task 3: Square glyph button on the mission

**Files:**
- Modify: `src/mission/Mission.svelte`, `e2e/flow.spec.ts`

- [ ] **Step 1: Write failing e2e tests.** On a mission card the `check` button's bounding box width equals its height (within 2px), its height equals the answer input's height (within 2px), and both are at least 44px (Review Focus 3, also at a 320px-wide viewport); its text content contains neither `Check` nor `Next`; `aria-label` is `Check answer` before answering, `Look closely` while the forced pause is on (button disabled), `Next card` after the pause and after a correct answer.
- [ ] **Step 2: Run the new tests; expect FAIL.**
- [ ] **Step 3: Stretch the button to the input's height with `aspect-ratio: 1`, no horizontal padding, glyph `→` centred (about 1.6rem); set `aria-label` from the state; keep `data-testid="check"` and the disabled behaviour.**
- [ ] **Step 4: Run `npm run e2e`; expect PASS.** Screenshot a card with the input and button and look at it.
- [ ] **Step 5: Commit** `feat(mission): square arrow button matching the answer box`.

### Task 4: Meter grows symmetrically from the bottom-centre

**Files:**
- Modify: `src/ui/CardMeter.svelte`, `e2e/flow.spec.ts`

**Interfaces:**
- `CardMeter.svelte` keeps its props `{ percent: number; hot: boolean; broken: boolean }`. Root is an absolutely positioned `div` (`inset: 0`, `pointer-events: none`, `aria-hidden`) with `data-testid="card-meter"`, `data-percent`, `data-broken`, whose size is measured (`bind:clientWidth` / `bind:clientHeight`). Once measured it holds an `svg` with two `path` elements, `data-half="right"` and `data-half="left"`, each `pathLength="50"`, stroke 3px, `stroke-dasharray = "<shown/2> <50 - shown/2>"` where `shown = broken ? 100 : percent`, opacity 0 when `shown` is 0. Right half: from the bottom-centre along the bottom edge to the right, up the right edge, to the top-centre, with corner radius 14. Left half: the mirror image. The gradient runs vertically (bottom coral to top blue, `userSpaceOnUse`) so both halves match; `broken` strokes both red; the glow animation stays inside `prefers-reduced-motion: no-preference`.
- Existing e2e that locate the meter's `rect` (red stroke, opacity, animation name) are updated to the right-half `path`.

- [ ] **Step 1: Write failing e2e tests** (and update the existing ones): at viewport widths 390 and 320, for each half, `getPointAtLength(0)` is the card's bottom-centre `(w/2, h)` and the point at the total length is the top-centre `(w/2, 0)` within 1.5px (Review Focus 4); at `data-percent="50"` each half's `stroke-dasharray` is `25 25`, at `100` it is `50 0`; the two halves always carry the same dash values; after a mistake both halves are `#ff4a4a` and fully lit, also under `reducedMotion: 'reduce'` where the computed `animation-name` is `none` (Review Focus 5).
- [ ] **Step 2: Run the meter e2e; expect FAIL.**
- [ ] **Step 3: Rewrite `CardMeter.svelte` as described.**
- [ ] **Step 4: Run `npm run e2e`; expect PASS.** Screenshot streaks 3 (a short arc at the bottom-centre on both sides), 6 and 10 (closed at the top-centre) and look at them.
- [ ] **Step 5: Commit** `feat(mission): combo line grows symmetrically from bottom-centre to top-centre`.

### Task 5: Sweep and docs

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Run the existing "no horizontal overflow at phone width" e2e; fix any overflow the new insight table or button causes.**
- [ ] **Step 2: README:** one short line on insights (`content/<activity>/insights.json`, shown at the top of the briefing, not a lesson section) and one on the question-verb rule that the content tests enforce.
- [ ] **Step 3: Run `npm test`, `npm run check`, `npm run build`, `npm run e2e`; all PASS.**
- [ ] **Step 4: Commit** `docs: insights and the distinct-verb rule for questions`.

---

## Self-review

- **Spec coverage:** insight panel, content, source and rendering (Task 2); collision-free questions with a test, plus irregulars reword (Task 1); square arrow button with accessible names (Task 3); symmetric bottom-to-top meter incl. red flash and reduced motion (Task 4); docs (Task 5).
- **Type consistency:** `Insight`, `validateInsights`, `ContentSource.insights`, `session.insights`, `InsightCard` props, and the meter's props and data attributes are each defined once and referenced by the same names.
- **Proportion:** the plan states interfaces, test assertions and the exact new copy; bodies are left to the implementer.
