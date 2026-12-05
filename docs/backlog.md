# kotoburst backlog

No tracker and no remote yet, so tickets live here. Size: S ≈ half a day, M ≈ a day or two, L ≈ a few days. Each ticket becomes a design, then a plan, through the usual workflow. Tickets are ordered; each lists what it needs first. **Current epic: A (data loader).** Work starts at A1.

## Epic A: Data loader (CURRENT)

Goal: bring your own decks and lessons without editing code. Content stays data behind `ContentSource`; imported packs live next to progress and never mix with bundled progress (card ids already carry the source id).

| ID | Ticket | Size | Needs |
|---|---|---|---|
| A1 | **Pack format and validation.** Define a JSON pack (`deck`, optional `lessons`, optional `insights`, pack id and name) and validate it with the existing validators; a bad pack fails with a path-and-reason message. Spec only plus validators and fixtures. | S | none |
| A2 | **Pack storage and a combined source.** Save imported packs in IndexedDB (memory fallback, like progress); a `ContentSource` that merges bundled and imported packs under their own source ids; remove a pack without touching its progress. | M | A1 |
| A3 | **Import UI.** An app-level "Content" section in hub settings (`src/hub/settings/sections.ts`): choose a file, preview what it adds, add, list, remove. Clear errors for a rejected file. | M | A2 |
| A4 | **Anki import.** Read `.apkg` or the text export and map note fields to deck items (reading, meaning, optional kanji). Group (`u`/`ru`/`irr`) is inferred from the bundled conjugation rules when the deck doesn't tag it; unmatched notes are listed, not dropped silently. Decide the field mapping in the design (owner input needed). | L | A2 |
| A5 | **Choosing what a pack requires.** Imported verbs need a briefing topic that unlocks them; default to the matching bundled topic, let the pack override. | S | A4 |

Acceptance for the epic: import a pack, see its verbs enter the mission through the normal drip, remove it, progress on bundled verbs unchanged, and a malformed file never breaks the app.

## Epic B: Core deck growth

| ID | Ticket | Size | Needs |
|---|---|---|---|
| B1 | **Top-100 N5 verbs** with stages (the 10 opening verbs stay stage 1), correct group tags, checked by the existing conjugation test. | M | none (best after A1 settles the pack format) |
| B2 | **N4 verbs** as later stages, with any new rule exceptions surfaced in briefing topics or insights. | M | B1 |
| B3 | **Question and example coverage for new patterns** (e.g. the honorific verbs), keeping the distinct-verb test green. | S | B1 |

## Epic C: Kanji activity

| ID | Ticket | Size | Needs |
|---|---|---|---|
| C1 | **Design.** What a kanji card asks (reading, meaning, both directions), briefing topics, unlocking, how it reuses the cards, insights and meter. | S | none |
| C2 | **Activity scaffold.** Register the activity in the hub with its own briefing and mission, including setup. | M | C1 |
| C3 | **Starter kanji deck** and its lessons as data. | M | C2 |
| C4 | **Kanji packs via the loader.** Check that the pack format covers it without a special case. | S | C3, A2 |

## Epic D: Stats and retention

| ID | Ticket | Size | Needs |
|---|---|---|---|
| D1 | **Answer history.** Record a compact per-day log (answers, correct) in progress; extend the progress file version and keep v1/v2 import working. | M | none |
| D2 | **Real dashboard.** Streak across days, accuracy over time, per-activity detail, honest empty states. | M | D1 |
| D3 | **Due forecast.** Cards due today and tomorrow, shown in the hub. | S | none |

## Epic E: Portability

| ID | Ticket | Size | Needs |
|---|---|---|---|
| E1 | **Progress and packs export/import** in hub settings (file download and upload), merge rules as in save. | M | A2 |
| E2 | **Installable web app** (manifest, offline shell) for phone use. | S | none |
| E3 | **Native wrapper spike** for Android/iOS/Windows; decide the wrapper only after E2. | M | E2 |

## Tech debt (from earlier reviews)

Small items to pick up while touching the area; none blocks a feature.

- T1 Focus is lost after ticking a topic; heading levels inside cards are off (h3 content headings under h3 labels).
- T2 Mission card still transitions `border-color` though the glow now uses `box-shadow`.
- T3 Tests: missing half-width/full-width cases for answers; stale e2e comments; the red-flash e2e reads two halves in sequence and could flake; the meter geometry test checks endpoints but not corner shape.
- T4 Insight card: the global `.lbl` margin leaks into the label, and the heading may be announced as one word.
- T5 No unit test for a `ContentSource` without `insights`; an invalid insights file blocks all content (same as lessons), decide whether that is wanted once packs exist (A2 makes it matter).
- T6 Slice 2 leftovers: Cue SVG slightly off-centre, duplicate title and `aria-label`, duplicate `data-testid="stats"`, "Go to mission" sits inside the setup panel.
- T7 Random gradient id in the meter; fine now, replace with a stable per-instance id.

## Suggested order

A1 → B1 (in parallel with A2) → A2 → A3 → A4/A5 → B2/B3 → C1–C4 → D → E, with tech debt folded in where each area is touched. T5 should be decided inside A2.
