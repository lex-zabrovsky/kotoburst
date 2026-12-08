# I4: What imported verbs require (short design)

Ticket I4 in `docs/backlog.md`, size S. Needs I1; I3 is done. The owner approved the approach in the conversation ("go with I4 as proposed").

## Intent

An imported lexicon (Kaishi) holds verbs with no `requires.conjugation`, so the conjugation builder reports each as "left out: no requires.conjugation" and none reaches a mission. The goal is that an imported verb the rules can conjugate unlocks through the same briefing topic as the bundled verbs of its group, so it joins missions through the normal drip without any per-import setup.

## Goals

- A verb with a group but no stated `requires.conjugation` gets the bundled topic of its group: `ru` → `ru-verbs`, `u` → `u-verbs`, `irr` → `irregulars`.
- A lexicon that states its own `requires.conjugation` keeps it (the import's choice wins); a stated unknown section is still left out with the existing reason.
- Bundled verbs, their order, stages, card ids and progress do not change. The 89 Kaishi words that are also core verbs keep core's `requires` (the first source that states a value wins).

## Non-goals

- No choice in the Content section (the import can override by stating `requires` in its file; a screen for it can come later).
- No change to the rules or the forms. Noun+する words (about 130 in the owner's Kaishi deck), v5aru and v5uru verbs stay left out: B2 owns those rules.
- No change to `scripts/anki/build_deck.py` or to any generated file.
- No clean-up of the "loading notes" list, which is long once an imported deck has non-verbs (they are reported as having no verb group); noted as a follow-up.

## Approaches

- **A. Default in the conjugation builder (chosen).** The activity owns "which topic teaches this group", so the default lives in `src/activities/conjugation/lexicon.ts`, next to `groupFromPos`. It works for every source, now and later, and needs no regeneration.
- **B. The Anki script writes `requires`.** Rejected: it ties the script to the app's lesson ids, needs a re-run of every existing output, and does nothing for other sources.
- **C. A choice in the import UI.** Rejected for now: it needs somewhere to store the choice and more screens, for a need nobody has yet.

## Design

In `conjugationItems`, replace the `requiresSection` step by a step that: when `requires.conjugation` is stated, behaves exactly as `requiresSection` does (stated and known → that section; stated and unknown → left out with its current reason); when it is absent, takes the default section for the word's group (steps do not see each other's results, so the group is read again from the `pos:` tags with the existing `groupFromPos`) and uses it if it is one of the bundled `sections`, else leaves the word out with a reason naming the group. The default table is a small constant in the same file. A word with no verb group is still left out by the group step first, with today's reason.

## Tests (first)

- Unit: the Kaishi sample (`tests/fixtures/anki/kaishi-sample.json`) next to `core` gives items for the two ru-verbs (`jm1358280`, `jm9000002`, section `ru-verbs`) and the three u-verbs (`jm1591110`, `jm1586270`, `jm9000003`, section `u-verbs`); the pronoun `jm9000001` and the unmatched own words `kaishi-107` and `kaishi-108` are still left out with their reasons. A word that states `requires.conjugation: "irregulars"` keeps it; one that states an unknown section is left out with `requires unknown section`. The 100 core items and the deck order are unchanged (compare ids and `requires` before and after).
- An imported verb reaches a mission: the e2e adds the sample lexicon, reloads, reads `u-verbs` and sees an imported verb among the unlocked cards (or the unit-level equivalent on `Session`/`status`).
- By hand on the owner's real deck: the count of conjugation items rises by the number of new verbs (about 315 expected) and the loading notes lose the "no requires" lines.

## Closing the ticket

`docs/backlog.md` (I4 done, snapshot, follow-ups: the long loading notes list, noun+する words wait for B2) and the `progress-data` block of `docs/progress.html` in the same commit; the I3 hint line "Imported verbs join missions once they are given a briefing topic" in `Content.svelte` goes, since it is no longer true.
