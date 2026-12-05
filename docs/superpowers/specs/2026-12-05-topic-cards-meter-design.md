# Slice 3: interactive topic cards, briefing titles, card-edge combo meter (design)

Status: approved by the owner in conversation, 2026-12-05. Builds on `2026-12-05-kotoburst-design.md` and `2026-12-05-setup-cues-examples-design.md`.
Items marked **[call]** were decided by the writer.

## Intent

Owner feedback from testing slice 2:

- **Briefing room:** replace the position-based "read" tracker with an interactive topic card: read the explainer, read the example, answer a question. A topic is reviewed when the question is answered correctly, or when the learner ticks it manually to bypass answering. The cards must be project-level boilerplate so any activity's briefing can reuse them.
- Remove the "No timer, no score…" line. Each briefing page title reads `Briefing: <activity title>` (e.g. `Briefing: ます forms`).
- **Mission:** the cue icon is too large, so align it with the modality request text. Remove the font footnote from the card. Replace the combo bar with a line that encloses the kanji card.

## Goals

1. A reusable `TopicCard` (shell with title, reviewed checkbox, labelled Explainer / Example / Question regions) and `QuestionBox` (typed answer, Check, pending→✓ mark) in `src/ui/cards/`.
2. Lesson content restructured into `explainer`, `examples`, `question` per section; the existing six section ids unchanged.
3. Reviewed state uses the existing stored lesson completions (`<activity>:<section>`), so it unlocks mission verbs exactly as before and anything already completed stays completed.
4. Mission card: inline text-sized cue icon; no font caption; combo meter drawn around the card edge.

## Non-goals

- Un-ticking a reviewed topic (see below).
- A question type other than typed hiragana. Multiple choice and others can come later through the same `Question` shape.
- Scoring or penalties in the briefing, and any change to the mission mechanics.

## Design

**Content model (`src/core/content.ts`)**
- `Question { prompt: string; answers: string[]; hint?: string }`. `answers` are hiragana strings compared after `normalizeAnswer` on both sides.
- `LessonSection { id; title; explainer: Block[]; examples: ExampleBlock[]; question?: Question }`. `Block` keeps `p | aside | h | table`; the example variant becomes its own `ExampleBlock`. The old `blocks` array is removed and the JSON is migrated (explainer = old non-example blocks, examples = old example blocks, plus a new question per section).
- Pure `checkLessonAnswer(question, raw): boolean` in `src/core/lesson.ts`.

**Cards (`src/ui/cards/`)**
- `TopicCard.svelte`: props `id`, `title`, `reviewed: boolean`, `onreview: () => void`, snippets `explainer`, `example`, `question`. Header has the title and a checkbox. Ticking calls `onreview` (the bypass). Once reviewed the checkbox is checked and disabled.
- `QuestionBox.svelte`: props `question`, `onCorrect`. Typed answer; Enter or Check submits (not while an IME is composing). Correct → mark turns ✓ and `onCorrect` fires. Wrong → shows the hint and the correct form, input stays, no penalty, retry freely.
- `src/briefing/LessonCard.svelte` fills a `TopicCard` from a `LessonSection`.

**Reviewed state [call]:** one-way. A reviewed topic unlocks mission verbs and progress saves merge stored and incoming state, so un-ticking could not persist and would mislead.

**Briefing page:** heading `Briefing: <activity.title>`; no scroll sentinels; the contents bar shows a ✓ on reviewed topics; the mission-setup panel, "Go to mission" gating and `briefingTarget` scrolling from earlier slices are kept.

**Mission**
- The cue is inline at text size (about 24px) vertically centred with the command text, in both directions.
- The font caption is removed; fonts still rotate.
- `CardMeter.svelte` (`src/ui/`): an SVG overlay with a rounded rect stroke on the card edge, `pathLength=100`, dash length = `meterPercent(streak)`; a full lap is a streak of 10, glow when hot (streak ≥ 5), snaps back to 0 on a mistake. It exposes `data-percent`. The old bar is removed. Correct and wrong are shown by a soft glow, not the border colour **[call]**.

## Left to the builder
Exact sizes, spacing and the wording of hints, the question wording where the owner does not object, and file names inside `src/ui/cards/`.
