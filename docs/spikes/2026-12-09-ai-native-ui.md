# Spike: two experimental front ends (2026-12-09)

Status: **both are throwaway spikes on their own branches. Neither is merged, pushed or tracked as a ticket.** The owner liked the second one ("looks promising"); whether to adopt any of it is the open question in `docs/backlog.md`.

| Branch | Commits | What |
|---|---|---|
| `spike/ace-layout` | `e752d72` | The existing screens restyled as an Ace Combat cockpit HUD: cyan, amber and red on near-black, chamfered plates, a top strip with a clock, target-lock mission card, synthesized sounds (select, confirm, deny, with a mute in Settings), and the "Make it ..." line and the dictionary verb sharing one colour. Layout and logic as on `main`. |
| `spike/ai-native` | `2ac87e9` `df27cff` `e39c180` `57d6c8b` | A different shape of interface, built on what the app actually knows about the learner. Details below. |

Both branch from `main` at `2907cf9` and are independent: they rewrite the same files (`theme.css`, `Hub`, `Mission`) in different ways, so at most one can be taken whole.

## spike/ai-native

**Idea.** Colour carries data and nothing else; chrome is grey on near-black. The screens show the learner model instead of decorating it.

- **Hub = lattice.** Every item of every deck is one cell showing its word. The cell is tinted by its weakest card (an item is only as learned as its least-learned form); one tick per card shows that card's review box; due cards pulse and get a bright top edge. Locked items are grey, never-answered items have a dashed edge. Hovering a cell reads out its cards.
- **Mission = decode + trace.** The prompt is revealed as if decoded. Beside it, a trace of the scheduler's real next-card distribution: the scheduler is a weighted sampler (`pickCard`), so every pool card gets its probability, shown as a strip coloured by box, with the entropy in bits, the drawn card outlined and its rank. Below: the card's record before and after the answer, when it is next due, and how long the write to IndexedDB took. Feedback marks each expected kana as aligned or not. A session log lists every answer with its box change.
- **Left rail = learner state**, on every screen: items, cards live, seen, solid, correct, due, a due-over-time spark line, the box colour key. All read from the progress file.
- **Command line with slash commands.** `/` opens a palette (arrows, Tab, Enter, Esc) on the hub, dashboard, settings and briefing screens and on a mission's answer line. `/hub`, `/dashboard`, `/settings`, `/mission:<type>`, `/briefing:<type>`, `/help`; `/go to ...` and a space instead of the colon also work; a bare type name runs its mission; the full-width slash `／` that a Japanese input method types is accepted. Dashboard and settings are real routes now (`#/dashboard`, `#/settings`).
- **Verb colour.** On a conjugation card the dictionary verb, its furigana, the form tag and the "Make it ..." line wear the cue colour (blue for affirmative, amber for negative), so the request is read from the colour. Past tense is still told apart only by the label and the cue's back-arrow badge, as in the existing cue design.

**Honesty rule it follows.** Nothing is invented: the distribution is the scheduler's own (a test samples `pickCard` over 2000 evenly spaced random values and checks the shown probabilities), the box colours are the real boxes, "next due" is the real interval. The one derived quantity, entropy, is the Shannon entropy of that distribution.

**Where the code is.** Pure logic with tests: `src/ux/trace.ts` (distribution, entropy), `lattice.ts` (item cells), `commands.ts` (grammar, completions), `spark.ts`; tests in `tests/ux.test.ts`, plus `router`, `cues` additions. Components: `Rail`, `CommandBar`, `Palette` (+ `paletteState.svelte.ts`), the rewritten `Hub` and `Mission`, new `Dashboard` and `SettingsPage` (wrapping the existing `Stats` and `Settings`).

## What was checked

- 862 unit tests and `svelte-check` pass on `spike/ai-native`; 21 of those are new (16 in `tests/ux.test.ts`, 3 route rows, 2 for `cueColor`), written red first.
- Screenshots reviewed at 1440x900 and 390x844, on an empty profile and on a synthetic progress file (133 answered cards in mixed boxes, written through the app's own `session.commit`; the seeding script was throwaway and is not saved).
- Each slash command driven in a browser; the verb and its instruction compared by computed colour on one affirmative and one negative card.
- The old Playwright suite: **64 of 84 pass, 20 fail.** All 20 are differences the redesign introduces, none a found bug: 6 read the stats panel on the hub (now `#/dashboard`), 4 look for the cue icon (now a text tag), 2 measure the answer button (now a different shape), 8 open Settings as a drawer on the hub and then reload or look for hub tiles (Settings is now a page).

## Not checked

- Any real learner using it. Whether the trace panel helps or is noise is unknown.
- Accessibility: contrast of the dim greys, keyboard-only use of the lattice, a screen reader on the palette's combobox, reduced motion beyond the decode and fade animations.
- Large decks: the lattice draws at most 600 cells per deck as DOM nodes. The Kaishi import (1,478 words) needs windowing or a canvas.
- The noun and fill-in lattices with real imported content (the test profile had none), and touch devices (the palette is opened by `/`, which some phone keyboards lack; the command line itself works).
- The briefing and settings screens were not redesigned; they only inherit the new colours and flat controls.

## If it is adopted

A possible split (not tickets yet): the logic in `src/ux` and the verb colour are separable from the look and could land on `main` first; then the shell and rail; then the lattice hub; then the mission trace; then moving the 20 e2e specs to the new routes. Both spikes changed `index.html` and `public/manifest.webmanifest` colours because `tests/pwa-manifest.test.ts` ties them to `--bg`; the PNG icons still have the old black background.
