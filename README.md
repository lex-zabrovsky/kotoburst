# kotoburst

A Japanese learning platform. Every activity has two rooms: a **briefing room** (no pressure, new material explained) and a **mission** (a game that checks and reinforces it with spaced repetition and arcade-style feedback). The **control hub** is the main menu.

Learning comes first; the game loop exists only to make you put in more effort.

## Run

```bash
npm install
npm run dev      # dev server with hot reload
npm test         # unit tests (Vitest)
npm run check    # type-check (svelte-check)
npm run build    # production build into dist/
npm run preview  # serve the production build locally
npm run e2e      # end-to-end flow in a real browser (Playwright; first run: npx playwright install chromium)
```

## Layout

- `src/core/` framework-free logic (scheduler, drip, progress file, storage, mission engine). Must not import Svelte.
- `src/activities/` per-activity rules and card generation.
- `content/` data only: decks and lesson text, validated by tests.
- `prototype/` the original single-file prototype, kept as reference.
- `docs/superpowers/` design spec and implementation plans.

## Adding content

Content is data, not code. To add a verb, append an entry to `content/conjugation/verbs.json`
(`id`, `reading`, optional `kanji`, `meaning`, `group` of `u` / `ru` / `irr`, and `requires`, the lesson
topic that must be reviewed first). `npm test` validates the file and checks that each verb's group
agrees with its conjugation, so a malformed or mis-tagged entry fails loudly. Lesson text lives in
`content/conjugation/lessons.json`: each topic has an `explainer` (paragraphs, notes, tables), `examples`
(sentence, reading, translation, optional cue) and a `question` (prompt, accepted hiragana answers, hint).

New verbs enter missions in stages: the deck's `stages` list says how many items are in each batch, and
the mission adds the next batch automatically once most of the current one is solid.

## Briefing cards

A briefing is a list of **topic cards**: Explainer, Example, then a typed Question. A topic counts as
reviewed when the question is answered correctly or the learner ticks it by hand (the bypass); ticking is
one-way. Reviewed topics unlock their verbs for missions. The shells are project-level and reusable:
`src/ui/cards/TopicCard.svelte` (title, tick, regions) and `QuestionBox.svelte` (typed answer, ○ → ✓);
`src/briefing/LessonCard.svelte` adapts a lesson section to them, so another activity only supplies content.

An **insight** is a general rule shown near the top of a briefing, right under the Mission setup (`content/<activity>/insights.json`, rendered by
`src/ui/cards/InsightCard.svelte`). It is not a lesson: no tick, no question, no effect on unlocking. Content
tests also enforce that no question's answer shows up in its own section's examples or in an insight table, so a
question never gives itself away.

## Where settings live

- **Hub = app level.** Display options (furigana, random fonts) and the session line, rendered from the list in `src/hub/settings/sections.ts`. To add an app-level setting (theme, backup, account), add one entry to that list.
- **Briefing = activity level.** Each activity's "Mission setup" panel (for ます forms: direction and endings) is registered in `src/activities/ui.ts`. The mission only shows the current setup, read-only, with a link back.
- **Modality cues** (the coloured icon on each card) come from `src/ui/cues.ts`: colour = yes/no, ✓/✕ glyph repeats it, a back-arrow badge means past. A card opts in with `cue: '<id>'`.

## Notes

- Fonts are self-hosted from `@fontsource` packages and sliced by unicode-range, so a phone downloads
  only the glyph slices it needs. The build output is large (tens of MB across the ten fonts); subsetting
  them is a possible later optimisation.
