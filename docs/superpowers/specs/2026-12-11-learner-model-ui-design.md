# U1: learner-model front end (design record)

Status: **built as a throwaway spike on `spike/ai-native` (2026-12-09), then taken forward by the owner ("this UI looks promising", then "do main merge preparation chores"). Branch is ready to merge into `main`; it is not merged and nothing is pushed.** Because it started as a spike there was no design step before the code; this document is written afterwards and says so where it matters.

## Intent

The owner asked for a front end that is "something completely new, experimental, not designer-curated stuff", made by an AI as an AI. The reading taken: instead of decorating the screens, show what the app actually knows about the learner. Colour carries data and nothing else; the chrome is grey on near-black.

## Goals, non-goals, anti-goals

- **Goals.** Every figure on screen is read from the progress file or the scheduler, none invented. The whole curriculum is visible at once. A request on a conjugation card is recognised from its colour before it is read. Every place in the app is reachable from the keyboard with a slash command.
- **Non-goals.** No change to `src/core` behaviour, to the progress file, to the scheduler or to what any activity asks. No redesign of the briefing and settings contents (they inherit the colours and flat controls only).
- **Anti-goals.** A decorative skin that could be swapped for another without the data showing; a trace panel that claims more than the scheduler does.

## Approaches considered

1. **Restyle the existing screens** (a theme with a strong identity). Built as `spike/ace-layout` (`e752d72`): an Ace Combat cockpit HUD with sounds and the form-colour fix. Cheap and complete, but it changes how the screens look and not what they show.
2. **A learner-model interface** (chosen). Rebuild the hub and the mission around the data: a lattice of every item, the scheduler's real next-card distribution, a state rail, a command line. More work, and it removes some old features (below).
3. Not built: a free-form canvas of cards as particles. Rejected because most of its encodings would be invented rather than read from the data.

`spike/ace-layout` rewrote the same files (`theme.css`, `Hub`, `Mission`) in another way, so it could not be merged on top of this. The owner chose to delete it on 2026-12-11 (its one commit was `e752d72`).

## What U1 is

- **Hub = lattice.** Every item of every deck is one cell showing its word, tinted by its weakest card (an item is only as learned as its least-learned form), one tick per card for its review box, due cards pulse and get a bright top edge; locked items are grey, never-answered items have a dashed edge; hovering reads out the cards. Capped at 600 cells per deck (R-U1-1).
- **Mission = decode + trace.** The prompt is revealed as if decoded. Beside it, the scheduler's real next-card distribution: `pickCard` is a weighted sampler, so every pool card gets its probability, drawn as a strip coloured by box, with the entropy in bits, the drawn card outlined and its rank; the card's record before and after the answer, when it is next due, and how long the write took. Feedback marks each expected kana as aligned or not; a session log lists every answer with its box change.
- **State rail** on every screen: items, cards live, seen, solid, correct, due, a due-over-time spark line, the box colour key, and links to the three places.
- **Command line with slash commands.** `/` opens a palette (arrows, Tab, Enter, Esc) under the command line and on a mission's answer line: `/hub`, `/dashboard`, `/settings`, `/mission:<type>`, `/briefing:<type>`, `/help`. `/go` and `/go to` are filler, a space works for the colon, a bare type name runs its mission, and the full-width slash of a Japanese input method is accepted. `#/dashboard` and `#/settings` are real routes (the old stats panel and settings drawer became pages).
- **Verb colour.** On a conjugation card the dictionary verb, its furigana, the form tag and the "Make it ..." line wear the cue colour (blue affirmative, amber negative), so the request is read from the colour. Past tense is still told apart only by the label and the cue's back-arrow badge, as in the existing cue design.
- **Answer button** is a 46 px square level with the input (a real touch target).

**Dropped from the old mission screen:** the particle bursts, the combo labels ("Great ×5"), the glow and shake animations, and the cue icon (now a text tag). The combo meter around the card stays, recoloured to the box ramp. The owner accepted this on 2026-12-11; the arcade feedback does not come back.

## Honesty rule

The distribution is the scheduler's own: a test samples `pickCard` over 2000 evenly spaced random values and checks the shown probabilities. Box colours are the real boxes, "next due" is the real interval. The one derived figure, entropy, is the Shannon entropy of that distribution. The lattice and the trace repeat the engine's pool and exclusion rules (`src/ux/lattice.ts`, `trace.ts`); a change to those rules must be mirrored (R-U1-7).

## Where the code is

Pure logic with tests: `src/ux/trace.ts`, `lattice.ts`, `commands.ts`, `spark.ts` (tests in `tests/ux.test.ts`; route and `cueColor` cases in `router.test.ts` and `cues.test.ts`). Components: `Rail`, `CommandBar`, `Palette` (state in `paletteState.svelte.ts`), rewritten `Hub` and `Mission`, new `Dashboard` and `SettingsPage` (around the existing `Stats` and `Settings`). e2e helper `e2e/nav.ts` (`openSettings`).

## Checked

- 860 unit tests, `svelte-check` 0 errors, build OK, 85 e2e tests, 3 offline checks of the production build, 186 script tests; all run on the branch on 2026-12-11. The suite has 2 fewer unit tests than the spike's 862 because the tests of the removed `burstCount` and `comboLabel` went with them.
- 20 of the old e2e tests had to change because screens moved: 6 read the stats on the hub (now `#/dashboard`), 4 looked for the cue icon (now a text tag, and a new test checks verb, tag and instruction share one colour), 2 measured the answer button (restored to a square), 8 opened Settings as a drawer (`openSettings` goes hub, then the button, and does nothing after a reload on the page). None was a found bug.
- Screenshots at 1440x900 and 390x844 on an empty profile and on a synthetic one (133 answered cards in mixed boxes, written through the app's own `session.commit`; the seeding script was throwaway and is not kept). Each slash command driven in a browser.
- Informational text greys raised to at least 4.8:1 against the background (decorative and locked-item greys stay lower; locked cells are an inactive state).
- Manifest and `index.html` theme colours moved to the new background `#09090a`, and the offline spec updated to match.

## Not checked

A real learner using it (whether the trace helps or is noise); keyboard-only use of the lattice (cells are not focusable) and a screen reader on the palette combobox; large decks (the Kaishi import has 1,478 words); the lattice with a real imported lexicon beyond what the e2e specs import; phones whose keyboard has no `/` (the rail links and the command line still work).
