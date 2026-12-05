# Slice 2: Setup in Briefing, Modality Cues, Examples, Hub Dashboard — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move conjugation mission setup into the briefing room, add an instantly readable modality icon to every conjugation card, give every lesson section a worked example, and turn the hub into an activity router with a stats-dashboard scaffold and a sectioned app-settings scaffold.

**Architecture:** Cues and examples are data and pure registries (`src/ui/cues.ts`, a new `example` lesson block) rendered by small Svelte components. Activity-specific setup UI is provided through a UI registry so `src/core` stays free of Svelte. The dashboard numbers come from one tested pure function in `src/core`.

**Tech Stack:** unchanged (TypeScript, Svelte 5, Vite, Vitest, Playwright, npm).

**Spec:** `docs/superpowers/specs/2026-12-05-setup-cues-examples-design.md` (builds on `2026-12-05-kotoburst-design.md` and the merged slice 1). Read the code on `main` first: `src/core/activity.ts`, `src/activities/conjugation/index.ts`, `src/hub/*`, `src/briefing/*`, `src/mission/Mission.svelte`, `e2e/flow.spec.ts`.

**Execution:** native (the owner's choice), then one fresh reviewer on Opus (Fable 5.2 is unavailable to the owner).

## Global Constraints

- Everything from the slice 1 plan still holds: UI text in English; `src/core/**` must not import `svelte` or touch `document`/`window`; no font CDN; respect `prefers-reduced-motion`; no deployment or publishing.
- Cue colours: affirm `#6cc4ff`, negate `#ffb454`. Never use the app's correct/wrong colours (`--ok` green, `--bad` red) for cues.
- Cue system: colour = polarity, glyph ✓/✕ = polarity again (so colour is never the only signal), back-arrow badge = past. Cue ids are `conj.pos`, `conj.neg`, `conj.past`, `conj.pneg`.
- The stored `Settings` shape and localStorage key `kotoburst-settings` do not change (no migration).
- No theme picker, no export/import UI, no fake dashboard numbers.
- The hub contains no activity-specific settings (no direction, no endings).
- Commit subjects are meaningful and scannable in `git log --oneline`; no bodies unless the why is non-obvious (1-2 lines). Every commit message ends with the line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Work on branch `slice-2-setup-cues-examples` (already created, design doc committed).

## Review Focus

1. In reverse direction ("What is the dictionary form?") the card still shows a cue, for the form of the word on screen. (Task 1)
2. Cues are never colour-only and the four are pairwise distinct: each has a glyph, an accessible name, and a unique tone+past signature. (Task 2)
3. A learner who already has stored settings from slice 1 (e.g. `dir: 'rev'`, extra endings) keeps them after the UI moved; the mission and the setup panel reflect them. (Tasks 3, 4)
4. The dashboard ignores records from an activity it does not know, and shows an honest empty state with no answers. (Task 6)
5. No horizontal overflow at 390px wide on the hub, briefing (with long example sentences and the table) and mission. (Task 7)

---

### Task 1: Card cue and activity setup summary (core contract)

**Files:**
- Modify: `src/core/activity.ts`, `src/activities/conjugation/index.ts`
- Test: `tests/mission.test.ts` (extend the "conjugation activity cards" describe), create `tests/conjugation-setup.test.ts`

**Interfaces:**
- Produces: `Card.cue?: string`; `Activity.setupSummary(settings: Settings): string`.
- Conjugation: every card has `cue: 'conj.<formId>'` in both directions (in reverse the cue is the form of the word on screen). `setupSummary` returns `"<Dictionary → form | Form → dictionary> · <enabled endings in order, space-separated>"`.

- [ ] **Step 1: Write failing tests.** In `tests/mission.test.ts`: forward `taberu` card has `cue === 'conj.pos'`; with all four endings in `rev` direction the cues are `['conj.pos','conj.neg','conj.past','conj.pneg']` (Review Focus 1). In `tests/conjugation-setup.test.ts`: `setupSummary(DEFAULT_SETTINGS)` is `'Dictionary → form · ます'`; with `dir: 'rev'` and all four forms on it is `'Form → dictionary · ます ません ました ませんでした'`; with only `past` on it is `'Dictionary → form · ました'`.
- [ ] **Step 2: Run `npm test`; expect FAIL** (cue undefined, `setupSummary` missing).
- [ ] **Step 3: Add the two members to the contract and implement them in `conjugationActivity`.**
- [ ] **Step 4: Run `npm test` and `npm run check`; expect PASS, 0 errors.**
- [ ] **Step 5: Commit** `feat(core): cards carry a modality cue and activities describe their setup`.

### Task 2: Cue registry and icon component

**Files:**
- Create: `src/ui/cues.ts`, `src/ui/Cue.svelte`, `tests/cues.test.ts`

**Interfaces:**
- Consumes: `FORMS` from `src/activities/conjugation/rules`.
- Produces (`cues.ts`): `interface CueSpec { id: string; label: string; tone: 'affirm' | 'negate'; past: boolean }`; `CUES: Record<string, CueSpec>`; `CUE_COLORS: Record<'affirm' | 'negate', string>`; `cueFor(id: string | undefined): CueSpec | null`.
- Produces (`Cue.svelte`): props `{ id: string; size?: number }` (default 44). Inline SVG with `role="img"` and `aria-label` = the cue's label; a ring in the tone colour; a ✓ glyph for affirm or ✕ for negate; a small back-arrow badge when `past`. Unknown id renders nothing.

- [ ] **Step 1: Write failing tests** (`tests/cues.test.ts`): every `FORMS` entry has `CUES['conj.' + id]` whose `label` equals the form's label; `pos` and `past` are `affirm`, `neg` and `pneg` are `negate`; `past` is true exactly for `past` and `pneg`; the four `tone+past` signatures are pairwise distinct (Review Focus 2); `CUE_COLORS` equals `{ affirm: '#6cc4ff', negate: '#ffb454' }`; `cueFor(undefined)` and `cueFor('nope')` are null.
- [ ] **Step 2: Run `npm test`; expect FAIL** (module missing).
- [ ] **Step 3: Implement `cues.ts`, then `Cue.svelte`.**
- [ ] **Step 4: Run `npm test` and `npm run check`; expect PASS.**
- [ ] **Step 5: Commit** `feat(ui): colour-and-glyph cue icons for the four polite endings`.

### Task 3: Cue and setup line on the mission card

**Files:**
- Modify: `src/mission/Mission.svelte`, `e2e/flow.spec.ts`

**Interfaces:**
- Consumes: `Card.cue`, `Activity.setupSummary` (Task 1); `Cue.svelte` (Task 2).

- [ ] **Step 1: Write failing e2e tests.** (a) After reading ru-verbs and opening the mission, `getByRole('img', { name: 'polite' })` is visible inside the card (`data-testid="card"`). (b) The mission shows a line `data-testid="setup-line"` containing `Dictionary → form · ます` and a link `Change in briefing` pointing to `#/briefing/conjugation`. (c) With `localStorage` pre-seeded via `addInitScript` to `kotoburst-settings = {"dir":"rev","forms":{"pos":true,"neg":true}}` (Review Focus 3), the setup line reads `Form → dictionary · ます ません` and each card's cue is one of `polite`, `polite negative`.
- [ ] **Step 2: Run `npm run e2e -- -g "cue|setup line"`; expect FAIL.**
- [ ] **Step 3: Render the cue large (about 56px) beside the `ask` line on the card, and the setup line with its link above the card.** Keep the card uncluttered: no extra text.
- [ ] **Step 4: Run `npm run e2e`; expect all PASS.** Take a screenshot of one forward and one reverse card at 390px and look at them.
- [ ] **Step 5: Commit** `feat(ui): modality icon on every mission card and a setup line`.

### Task 4: Mission setup panel in the briefing; hub loses it

**Files:**
- Create: `src/activities/ui.ts`, `src/activities/conjugation/Setup.svelte`
- Modify: `src/briefing/Briefing.svelte`, `src/hub/Settings.svelte` (remove direction and endings), `e2e/flow.spec.ts`

**Interfaces:**
- Consumes: `session.settings`, `session.setSettings`, `session.toggleForm`; `Cue.svelte`; `FORMS`.
- Produces (`ui.ts`): `ACTIVITY_UI: Record<string, { Setup?: Component }>` with `conjugation: { Setup }`. (A UI-layer registry; `src/core` never imports it.)
- `Setup.svelte`: heading "Mission setup"; direction as two buttons (`Dictionary to form`, `Form to dictionary`); the four endings as chips each showing its cue icon and ending text; the last enabled ending cannot be turned off (existing `toggleForm` rule). Shown at the top of the briefing, above the lessons and the table of contents.

- [ ] **Step 1: Write failing e2e tests.** (a) The hub (`/`) with Settings opened has no `Direction` label and no `ません` button. (b) In `#/briefing/conjugation`, click `Form to dictionary` and the `ません` chip; read ru-verbs; open the mission via the hub; the setup line reads `Form → dictionary · ます ません`. (c) Clicking the only enabled chip leaves it enabled (Review Focus 3).
- [ ] **Step 2: Run `npm run e2e -- -g "setup"`; expect FAIL.**
- [ ] **Step 3: Create the registry and `Setup.svelte`; render `ACTIVITY_UI[activityId]?.Setup` in `Briefing.svelte`; strip direction and endings from the hub's `Settings.svelte` (leaving Display).**
- [ ] **Step 4: Run `npm run e2e`, `npm test`, `npm run check`; expect PASS.**
- [ ] **Step 5: Commit** `feat(ui): mission setup lives in the briefing room, not the hub`.

### Task 5: Worked examples in every lesson section

**Files:**
- Modify: `src/core/content.ts`, `content/conjugation/lessons.json`, `src/briefing/Blocks.svelte`, `tests/content.test.ts`

**Interfaces:**
- Produces: `Block` gains `{ type: 'example'; jp: string; reading: string; en: string; cue?: string }`. `validateLessons` requires non-empty `jp`, `reading`, `en`, and an optional string `cue`; error paths as for other blocks (`lessons[i].blocks[j].en`).
- `Blocks.svelte` renders an example as: the Japanese sentence large (serif), the reading line dim, the translation, and the `Cue` icon when `cue` is set.

- [ ] **Step 1: Write failing tests.** `validateLessons` accepts a well-formed example and rejects one with empty `en` (path contains `blocks[0].en`). Bundled-content tests: every section has at least one `example` block; the `intro` section has exactly four examples with cues `conj.pos, conj.neg, conj.past, conj.pneg` in that order; every example `cue` exists in `CUES`; every `jp` ends with `。`.
- [ ] **Step 2: Run `npm test`; expect FAIL.**
- [ ] **Step 3: Extend the type and validator; render the block; add examples to `lessons.json` using exactly this copy:**

| section | jp | reading | en | cue |
|---|---|---|---|---|
| intro | 毎日コーヒーを飲みます。 | まいにち コーヒーを のみます。 | I drink coffee every day. | conj.pos |
| intro | 肉を食べません。 | にくを たべません。 | I don't eat meat. | conj.neg |
| intro | 昨日、映画を見ました。 | きのう、えいがを みました。 | I watched a movie yesterday. | conj.past |
| intro | 今朝は何も食べませんでした。 | けさは なにも たべませんでした。 | I didn't eat anything this morning. | conj.pneg |
| stems | 水を飲みます。 | みずを のみます。 | I drink water. (のみ + ます) | |
| ru-verbs | 朝ご飯を食べます。 | あさごはんを たべます。 | I eat breakfast. | |
| u-verbs | 本を買います。 | ほんを かいます。 | I buy a book. | |
| irregulars | 毎日勉強します。 | まいにち べんきょうします。 | I study every day. | |
| irregulars | 友達が来ます。 | ともだちが きます。 | A friend is coming. | |
| which-group | 家に帰ります。 | いえに かえります。 | I go home. (かえる is a u-verb) | |

  Place the four intro examples right after the endings table; every other example goes at the end of its section.
- [ ] **Step 4: Run `npm test`, `npm run check`, `npm run build`; expect PASS.** Open the briefing at 390px and look at it.
- [ ] **Step 5: Commit** `feat(content): worked example in every lesson section`.

### Task 6: Hub as router: stats dashboard and settings sections

**Files:**
- Create: `src/core/dashboard.ts`, `src/hub/Stats.svelte`, `src/hub/settings/sections.ts`, `src/hub/settings/Display.svelte`, `src/hub/settings/SessionInfo.svelte`, `tests/dashboard.test.ts`
- Modify: `src/hub/Hub.svelte`, `src/hub/Settings.svelte`, `e2e/flow.spec.ts` (the `progress-summary` assertion becomes the dashboard's), `src/core/status.ts` only if reuse needs it

**Interfaces:**
- Consumes: `summarize`, `activityStatus` (`src/core/status.ts`), `isDue`, `SOLID_BOX`.
- Produces (`dashboard.ts`):
  - `interface DashboardRow { id: string; title: string; lessonsDone: number; lessonsTotal: number; seen: number; solid: number; due: number }`
  - `interface Dashboard { totals: { seen: number; solid: number; percentCorrect: number | null; due: number }; rows: DashboardRow[] }`
  - `dashboard(o: { activities: Activity[]; decks: Record<string, Deck>; sections: Record<string, string[]>; sourceId: string; settings: Settings; progress: ProgressState; nowMin: number }): Dashboard`
  - `seen`/`solid`/`due` count only card records whose id starts with `<activity.id>:`; `due` means seen and past its interval; totals are the sums over the listed activities (percentCorrect over the same records); records of unknown activities are ignored.
- Produces (`sections.ts`): `interface SettingsSection { id: string; title: string; component: Component }`; `SETTINGS_SECTIONS: SettingsSection[]` = `[display, session]`. `Settings.svelte` renders any list of sections generically (adding a section = adding one entry).
- `Display.svelte`: the furigana and random-fonts toggles (moved from the old Settings). `SessionInfo.svelte`: one line, `Progress is saved on this device.` or `Progress is kept in memory only and is lost when you close this tab.`.
- `Stats.svelte`: tiles with `data-testid` `stat-seen`, `stat-solid`, `stat-accuracy` (`—` when null), `stat-due`; a row per activity; when `totals.seen === 0` an empty state: `Nothing answered yet. Your stats appear after your first mission.` (Review Focus 4). Replaces the old one-line `progress-summary`.

- [ ] **Step 1: Write failing tests** (`tests/dashboard.test.ts`, bundled deck and conjugation activity): empty progress → zero totals, `percentCorrect` null, one row for conjugation with `lessonsTotal` 6; two conjugation records (one box 3, one box 1 and due) plus one record with id `kanji:core:x.a.f` → `seen` 2, `solid` 1, `due` 1, and the kanji record is ignored (Review Focus 4); `percentCorrect` equals the rounded ok/n over the conjugation records only.
- [ ] **Step 2: Run `npm test`; expect FAIL.**
- [ ] **Step 3: Implement `dashboard.ts`, the sections registry and components, `Stats.svelte`, and rework `Hub.svelte`:** activity cards on top (unchanged content), then Stats, then the Settings toggle and panel. Keep the top-of-hub notice `Progress can't be saved in this browser mode.` when not persistent.
- [ ] **Step 4: Update the existing e2e assertion** (`progress-summary` containing `2 cards seen`) to `stat-seen` having text `2`. Run `npm test`, `npm run check`, `npm run e2e`; expect PASS.
- [ ] **Step 5: Commit** `feat(hub): stats dashboard scaffold and sectioned app settings`.

### Task 7: End-to-end sweep, layout check, docs

**Files:**
- Modify: `e2e/flow.spec.ts`, `README.md`

- [ ] **Step 1: Write the failing e2e** for Review Focus 5: at 390px wide, on `#/`, `#/briefing/conjugation` (scrolled through) and the mission, `document.documentElement.scrollWidth <= window.innerWidth`.
- [ ] **Step 2: Run `npm run e2e`; fix any overflow found (long example sentences wrap; tables scroll inside their own container).**
- [ ] **Step 3: README:** one short paragraph on where each kind of setting lives (hub = app level, briefing = activity level) and how to add a settings section or a cue.
- [ ] **Step 4: Run `npm test`, `npm run check`, `npm run build`, `npm run e2e`; all PASS. Take screenshots of hub, briefing top, a forward card and a reverse card at 390px and review them.**
- [ ] **Step 5: Commit** `test(e2e): no horizontal overflow on hub, briefing, mission; docs for settings placement`.

---

## Self-review

- **Spec coverage:** hub = router + dashboard scaffold + settings sections scaffold (Task 6); setup in briefing, hub without it, read-only mission line with link (Tasks 3, 4); cues in mission, briefing table/examples and setup chips (Tasks 2, 3, 4, 5); examples in every section with a test (Task 5); no migration (Global Constraints, Review Focus 3); non-goals respected (no theme, no export/import).
- **Type consistency:** `Card.cue`, `Activity.setupSummary`, `CueSpec`, `CUES`, `cueFor`, `Block` example variant, `ACTIVITY_UI`, `Dashboard`, `SettingsSection` are each defined once and referenced by the same names.
- **Proportion:** the plan states interfaces, test assertions and the exact example copy; bodies are left to the implementer.
