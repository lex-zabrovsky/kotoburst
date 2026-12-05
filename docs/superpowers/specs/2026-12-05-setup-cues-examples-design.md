# Slice 2: activity setup in the briefing, modality cues, examples, hub as router (design)

Status: approved by the owner in conversation, 2026-12-05. Short design for a change on top of `2026-12-05-kotoburst-design.md`.
Items marked **[call]** were decided by the writer.

## Intent

The owner is testing slice 1 and found three UX problems:

1. Conjugation mission settings (direction, endings) do not belong in the main hub. They belong to the activity, and the briefing room is the activity's home.
2. A mission card's command ("Make it ます / ません / ました / ませんでした") is slow to read when the learner is trying to hold a combo. Each modality needs an instantly recognisable colourful icon.
3. Each briefing section needs a worked example.

The hub is **a router between all available activities, plus app-level settings** (UI theme, session management, and so on).

## Goals

- **Hub = router + app-level settings scaffold + overall stats dashboard scaffold.** The hub lists activities and links to their briefing and mission. It has no activity-specific settings.
- **Mission setup lives in the briefing room**: a "Mission setup" panel at the top of the activity's briefing holds direction and which endings to drill. The mission shows the current setup as a read-only line with a link back to the briefing.
- **Modality cues**: every conjugation card shows a large icon for its form, next to the command text.
- **Examples**: every lesson section has at least one worked example, and the four-endings table has one example sentence per ending.

## Non-goals

- A light theme or any theme picker. A one-option picker is clutter; the settings sections list is the extension point.
- Export/import progress UI, account or login "session management". Only a read-only line saying whether progress is saved on this device.
- Stats history, charts, per-day streaks (the data does not exist yet). The dashboard shows only numbers derivable from stored card records.
- Changing storage: the single `Settings` object stays as is, so no migration.

## Anti-goals

- Icons that depend on colour alone, or that reuse the green/red the app already uses for correct/wrong.
- Fake numbers in the dashboard. Empty states say "nothing yet".
- Extra taps between the hub and a mission.

## Approaches

**Where mission setup lives**

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Panel at the top of the briefing room | Matches the owner's "owned by the brief". No extra tap before a mission. |
| B | A setup step before every mission | One more tap per mission, which hurts the pace the game depends on. |
| C | Stay in the hub | Rejected by the owner. |

**Icon system**

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Colour = polarity (blue affirm, amber negate), glyph ✓/✕, back-arrow badge = past. | Systematic: the 2×2 of the endings decodes at a glance, learnable once, and works without colour. |
| B | Four unrelated colours | Quick to tell apart but teaches no structure. |
| C | Text badges only | Not faster than the command text. |

## Design

**Hub** (`src/hub`): Activity cards (title, blurb, lessons n/m, cards unlocked, new/due, Briefing and Mission actions). Below: the **stats dashboard** panel and the **app settings** panel.

- *Stats dashboard (scaffold):* overall tiles (cards seen, solid, accuracy, due now) and one row per activity (seen, solid, due, lessons n/m), all from stored records, computed by a tested pure function in `src/core/status.ts`. Empty state when nothing has been answered. A stable layout so charts can slot in later.
- *App settings (scaffold):* a sectioned list. Sections today: **Display** (furigana, random fonts) and **Session** (a line: "Progress is saved on this device" or the existing in-memory warning). Adding a section means adding one entry to the list.

**Briefing** (`src/briefing`): a Mission setup panel on top (direction; endings as icon chips; at least one ending stays on). It is provided per activity through a UI registry (`activityId → Setup component`) because `src/core` cannot hold Svelte components.

**Mission** (`src/mission`): shows `activity.setupSummary(settings)` as a read-only line with a "Change in briefing" link, and the cue icon on each card.

**Cards and cues**
- `Card` gains `cue?: string`. Conjugation sets `conj.<form>` in both directions. In reverse, the cue is the form of the word on screen **[call]**.
- `src/ui/cues.ts`: a registry `cue id → { label, tone: 'affirm' | 'negate', past: boolean }`, with a test that every form has a cue and every cue has a unique tone+past signature. `Cue.svelte` draws it as inline SVG (ring in tone colour, ✓ or ✕ glyph, back-arrow badge if past). Colours: affirm `#6cc4ff`, negate `#ffb454` **[call]**.
- Cues also appear in the briefing's endings table and in the setup chips, so the learner meets them before the mission.

**Activity contract**: `Activity` gains `setupSummary(settings: Settings): string` (pure text, e.g. "Dictionary → form · ます ません").

**Examples**: a new lesson block `{ type: 'example', jp, reading, en, cue? }`. `validateLessons` accepts it, and a content test requires every section to contain at least one example. The sentences are written by the assistant, using deck verbs. **The owner should proofread the Japanese [call].**

## Left to the builder
Exact layout and spacing, SVG geometry, file names for the settings sections, wording of empty states, the sentence wording where the owner does not object.
