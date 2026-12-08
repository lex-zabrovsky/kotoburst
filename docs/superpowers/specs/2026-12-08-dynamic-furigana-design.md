# G1: Dynamic furigana (short design)

Ticket G1 in `docs/backlog.md`, size S, proposed by the owner. The owner settled the open questions: encounters are counted **across sessions**, **per card**, and after a mistake furigana stays **until the next correct answer**.

## Intent

Furigana helps while a card is new and gets in the way once it is known. Today it is one global switch (`settings.furigana`, "Furigana on" or "Kanji only"). A third state, **Auto**, shows furigana for a card until the learner knows it, and brings it back when they slip.

## Goals

- Three settings: `on` (always), `off` (never), `auto` (the rule below).
- The Auto rule, per card: show furigana on its first three encounters, then hide it; if the learner's last answer on the card was wrong, show it again until the next correct answer. As a function of the card's record: show while there is no record, or `n < 3`, or `streak === 0`. The record already holds both (`n` counts answers, a wrong answer resets `streak`), so the progress file does not change.
- The Display section offers the three states; a choice persists like the other settings.

## Non-goals

- No per-word state, no new progress fields, no per-session counter, no change to the progress file or its migration.
- No change to which cards exist, to scheduling or to how answers are graded.

## Approaches

- **A. Derive it from the card record (chosen).** `n` and `streak` already say how often the card was met and whether the last answer failed; one small pure function decides. Nothing new to store or migrate, and it works across sessions by construction.
- **B. Store a "furigana hidden" flag per card.** Rejected: a new field in the progress file and its migration, a second source of truth that can disagree with `n` and `streak`.
- **C. Count encounters in memory per session.** Rejected: the owner chose across sessions.

## Design

- `src/core/settings.ts`: `furigana` becomes `'on' | 'off' | 'auto'`. Reading old stored settings keeps their meaning: `true` is `on`, `false` is `off`; a missing or unknown value is `auto` (my call: a fresh install gets Auto; an existing owner keeps what they chose until they pick Auto). The default settings use `auto`.
- `src/core/furigana.ts` (pure): `FURIGANA_ENCOUNTERS = 3` and `showFurigana(mode, record?)` returning `true` for `on`, `false` for `off`, and for `auto`: `!record || record.n < FURIGANA_ENCOUNTERS || record.streak === 0`.
- `Mission.svelte`: when a card is drawn, decide once from the card's current record (`engine.progress.cards[card.id]`) and the setting, and keep that decision for the whole card, so the prompt does not change after the answer. The ruby on the conjugation prompt (`card.ruby`) follows it.
- The fill-in reveal (the sentence shown after the answer) keeps its furigana in `on` and `auto` and hides it in `off` (my call: it is feedback after the answer, not part of the question).
- `Display.svelte`: the furigana toggle becomes three buttons in the existing `.seg` style: "Furigana on", "Furigana auto", "Kanji only", with `aria-pressed`.

## Tests (first)

- Unit, `showFurigana`: `on` and `off` ignore the record; `auto` shows with no record, `n = 0, 1, 2`, and with `streak = 0` after any `n`; hides with `n >= 3` and `streak >= 1`; shows again after a wrong answer (`streak` reset) and hides again after the next correct one.
- Unit, settings: stored `true` reads as `on`, `false` as `off`, `'auto'` as `auto`, missing and garbage as `auto`; the defaults are `auto`; the round trip through the stored JSON keeps the choice.
- e2e: Display shows the three states and the choice survives a reload; in Auto a card with no history shows its furigana and a card seeded with `n = 5, streak = 3` does not; one seeded with `n = 5, streak = 0` does again; `on` and `off` behave as before (the existing furigana e2e keep passing).

## Closing the ticket

`docs/backlog.md` (G1 done, snapshot, follow-ups) and the `progress-data` block of `docs/progress.html` in the same commit; remove the answered G1 question from the open questions in both. Existing furigana tests in `tests/settings.test.ts` and the e2e are updated for the three states.
