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
```

## Layout

- `src/core/` framework-free logic (scheduler, drip, progress file, storage, mission engine). Must not import Svelte.
- `src/activities/` per-activity rules and card generation.
- `content/` data only: decks and lesson text, validated by tests.
- `prototype/` the original single-file prototype, kept as reference.
- `docs/superpowers/` design spec and implementation plans.
