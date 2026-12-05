# kotoburst: design

Status: draft for approval. Date: 2026-12-05.
Items marked **[call]** are decisions made by the writer, not agreed in conversation. Everything else was stated or approved by the owner.

## Intent and why

kotoburst is a Japanese learning platform. The owner wants **learning first**: engagement mechanics exist only to make the learner put in more effort. A Bejeweled-style feedback loop (streaks, bursts, combos, escalating tempo) keeps attention during practice. It is never the point.

Every activity follows one shape, borrowed from Ace Combat:

- **Briefing room.** A no-pressure space, no timer, no score. New material is introduced and explained here: grammar for conjugation, new characters for kanji. The learner gets familiar with the "mission".
- **Mission.** A game with an addictive loop. It checks and reinforces what the briefing taught, using spaced repetition to pick what to ask.
- **Control hub.** The main menu and centre of operations: pick a mission, open a briefing, change settings, see progress.

```
Control hub ──▶ Activity (e.g. ます verbs, Kanji set 3)
                  ├─ Briefing: learn it, no pressure
                  └─ Mission: play to prove and strengthen it ──▶ back to hub
```

The owner is the only user for now. The design must not preclude other users later (accounts, sync), but none of that is built in v1.

## Starting point

`protov0.1.html` (one file, ~35 KB, vanilla JS, no tests) is an early prototype of the mission loop for one activity, ます-form conjugation. It already has:

- Card selection weighted by a 6-box Leitner schedule (intervals 0, 10 min, 8 h, 1 day, 3 days, 7 days).
- Typed hiragana answers via IME; both directions (dictionary→form, form→dictionary); 4 endings (ます, ません, ました, ませんでした); 10 verbs with a group tag (u / ru / irregular).
- Feedback: particle bursts, streak meter, combo popups ("Nice… Unbelievable ×N"), tempo that speeds up with the streak; on a mistake the card shakes, the meter snaps back, and a short enforced pause makes the learner look at the correction. Respects `prefers-reduced-motion`.
- Random font per card (10 Japanese fonts, can be turned off) so the learner gets used to different letterforms. Furigana toggle.
- A progress tracker (cards seen, boxes, due, weak) and a plain-text progress file (one line per card, newer line wins on load).
- A collapsed grammar reference, which is the seed of the briefing room.
- Dark, minimal, mobile-first look: black background, coral accent.

Prototype defects to fix rather than carry over: content is hardcoded in the script; fonts are loaded from the Google Fonts CDN; saving a progress file uses `claude.use('downloads')`, an API that only exists in one host environment.

## Goals

1. A platform of activities, each with briefing + mission, reached from a control hub.
2. v1 ships two activities: **Conjugation (ます forms)** and **Kanji**.
3. **Cheap to add content**: new verbs, kanji and briefing text are data files, not code changes.
4. **Cheap to add an activity**: a new activity is a folder implementing a fixed contract.
5. Keep the prototype's good features: random fonts (switchable), progress tracker, progress file export/import.
6. Fast, expressive, modern, no visual clutter.
7. Web first, with a path to Android, iOS and Windows apps that does not require rewriting.
8. Tested: the learning logic is verified by automated tests.

## Non-goals (v1)

- Accounts, sync, multi-user, leaderboards.
- Building the native apps (only avoid blocking them).
- Conjugation forms beyond ます forms (て-form, ない-form, etc.), and vocabulary or grammar activities beyond the two above.
- Handwriting, stroke order, audio, notifications.
- An in-app editor for adding or removing verbs (the prototype's Verbs tab is dropped). Content is edited as data files for now.
- The Anki deck loader itself. It is a planned future feature, so v1 must be built so it can be added without reworking activities (see "Content").

## Anti-goals

- The game outruns the learning: any mechanic that rewards speed or volume over correct recall, or that lets the learner "win" without learning.
- Dark patterns: streak-guilt, daily-login pressure, notification nagging.
- Visual clutter: more than the current task on screen.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | TypeScript + Svelte + Vite, PWA first. Framework-free core logic. Capacitor (iOS/Android) and Tauri (Windows) wrap the same build later. | Smaller ecosystem than React; small bundle, little boilerplate, built-in transitions suit the feedback animations. |
| B | TypeScript + React + Vite | Bigger ecosystem; more boilerplate and weight, clunkier animation code. |
| C | Keep growing the single HTML file | Cheapest now; no types, no testable logic, content in code. Fails "platform" and "cheap content". |

Native-first stacks (Flutter, React Native) were excluded because the owner asked for a web stack. The owner picked **A**.

## Design

### Stack
TypeScript, Svelte 5, Vite, Vitest (logic), Playwright (smoke test of the real flow), PWA (installable, works offline). Self-host the fonts **[call]** so offline use works and no third-party request is made.

### Structure
```
src/core/        scheduler, storage interface, content loader, progress file format (no UI imports)
src/activities/  conjugation/   kanji/    each: briefing, mission, rules
src/hub/         control hub: mission picker, briefing entry, settings, progress
src/ui/          shared feedback layer (streak meter, bursts, combo), font rotation
content/         verbs.json, kanji.json, briefing text   (data only, schema-validated)
prototype/       protov0.1.html kept as reference **[call]**
```
`src/core` must not import from Svelte, so it can be reused by any native shell and tested without a browser.

### Activity contract
An activity provides: an id and title, its content source, a briefing (ordered sections of explanation plus examples), a card generator (what the mission can ask, in which directions), and an answer checker. The hub, scheduler, progress tracker and feedback layer are shared and know nothing about specific activities. The exact types are left to the builder.

### Briefing → mission link **[call]**
**Briefings and decks are separate.** A briefing is a grammar lesson (for conjugation: how ます attaches to a stem, the verb groups, the exceptions) and carries no word list. A **deck** is an ordered, appendable list of items that missions draw from. Neither needs editing when the other grows.

- **Lesson gating.** Each lesson section is marked completed when the learner reaches its end (no quiz, no pressure). A deck item may declare the lesson section it depends on (e.g. an irregular verb requires the irregulars section) and stays out of missions until that section is completed. Lessons stay reopenable at any time, and after a mistake a mission offers a link back to the relevant section.
- **Automatic drip.** The learner's pool is the deck's items in order up to a current depth. A mission starts with the first batch (the deck's opening stage, e.g. the N5 top 10). When most of the pool is solid, the mission automatically adds the next batch from the deck, and new items enter the scheduler at box 0. The hub also offers "add 10 more now" for learners who want to go faster. Growth follows what the learner has actually learned. The exact threshold and batch size are the builder's call, to be tuned; a reasonable start is "most cards at box 3 or higher".
- **Core deck.** v1 ships a conjugation core deck ordered by level and frequency, starting with the N5 top 10 verbs and extending to about 100, with N4 and beyond appended later as data only. The deck declares its stages so the hub can show progress ("Top 10 ✓, Top 20, …"). Kanji decks follow the same structure: for kanji, a lesson introduces the next batch of characters, and the deck grows the same way.
- The four endings are not gated; they are explained in an introductory lesson and toggled in settings, as in the prototype.

### Mission loop
Port the prototype's mechanics (scheduling, feedback, penalty on mistakes, reduced-motion support) and make them shared across activities. Feedback intensity serves recall: the forced "look at the correction" pause stays. The prototype's weights and constants are a starting point, not a specification.

### Kanji activity **[call]**
Kanji are introduced in small sets in the briefing (character, meanings, readings, example words). Single-kanji readings are ambiguous, so the mission asks about **example words that use the kanji**: show the word, the learner types the reading in hiragana (same input as conjugation); a second direction (meaning → word) is optional for v1. The first content set is a small beginner set (roughly 20–30 kanji) chosen by the builder; the owner can replace it by editing data.

### Content
No content is hardcoded in code. Activities read content only through a **content source** interface in `src/core`. In v1 the one source is the bundled JSON in `content/`. A later Anki loader (`.apkg` import, stored on-device) is a second source behind the same interface, so activities never learn where their items came from. Consequences for v1:

- Bundled data is validated against a schema in a test, so a malformed entry fails the build. Adding a verb or kanji set = editing JSON. The existing 10 verbs move into `content/`.
- The rules stay in code (how a verb conjugates); the facts are data (the verb, its reading, meaning, group).
- **Building the core deck.** Compile it from open data (candidates: JMdict and the Tanos JLPT lists, both of which require attribution). The builder must confirm licences, record attribution in the repo, and take each verb's group from the dictionary's tags rather than from a guessing rule: the prototype's `guess()` is wrong for かえる, はいる and similar. Note that JLPT stopped publishing official lists in 2010, so "N5/N4" membership is community-compiled and should be treated as an approximate ordering. A test checks every verb's group against its conjugation.
- A unit's briefing is **optional**. A unit without one (as an imported Anki deck would be) is unlocked from the start.
- Imported content will need its own namespace in progress ids and the v2 progress file, so decks from different sources never collide. Reserve this in the id scheme now.

### Progress and settings
- Progress per card: attempts, correct, streak, box, last seen. Stored on-device (IndexedDB) behind a storage interface so a synced backend can replace it later.
- Export/import as plain text with a "newer line wins" merge. Saving uses a standard download or the File System Access API, not host-specific APIs **[call]**.
- **File format v2 [call]:** card ids are namespaced by activity, and the file also carries **briefing state** (which lesson sections are completed) and **deck depth** (how far the drip has advanced) as their own line types, so one file restores everything on a fresh device. Export always writes v2.
- **Legacy import [call]:** a prototype file (`#masu-db v1`, un-prefixed ids) is read as belonging to the conjugation activity. Because those cards already have history, importing one marks the lesson sections those verbs depend on as completed and sets the deck depth to cover every imported card, so the owner does not redo the ます lesson and no card with a box is hidden. Imported boxes are kept; the "enter at box 0" rule applies only to newly added items.
- Settings: random fonts on/off, furigana on/off, direction, which endings to drill (conjugation).
- Progress tracker view: cards seen, due, weak, solid, per activity.

### Look and feel
Keep the prototype's dark, minimal language (black, coral accent, serif Japanese). UI text is in English **[call]**. Phone-first layout that also works on desktop.

### Running and distribution
- **Local loop.** The owner iterates entirely on this machine: dev server with hot reload, a production-build preview, and the full test suite, all runnable locally with no network or hosting account.
- **Users.** The owner plus 3–4 other people. No accounts: each person's progress lives on their own device and moves between devices through the progress file. Everyone shares the same bundled content.
- **Hosting [call].** The app is a static build, so hosting is free. Recommendation: **Cloudflare Pages** (free tier, works with a private repo, HTTPS included, which phone installation and offline mode require). GitHub Pages is equally free but needs a public repo or a paid plan. Deploying is a **final, separate step** that happens only when the owner says so; nothing is published as part of building v1. Configuration should keep the base path adjustable so either host works.

### Repo and quality
`git init`, `.gitignore`, README (how to run, test, add content), tests run with one command. Package manager and project tooling details are the builder's call.

## Left to the builder
Exact TypeScript types, file names, scheduler constants, drip threshold and batch size, deck stage boundaries, the first kanji batch, mission card format for kanji, test layout, lint/format tooling, package manager, PWA tooling.
