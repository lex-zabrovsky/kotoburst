# F2: Nouns, kanji to kana (design)

A new optional activity, `noun`: the card shows a written noun, the learner types its reading in hiragana.

## Intent

Today only verbs can be discovered, so fill-in sentences cover verbs and nothing else. F2 gives the learner a first noun exercise ("for nouns it is a kanji to kana exercise"). A noun answered correctly becomes discoverable, so fill-in starts covering nouns with no change to `cloze`.

```
最近                      the written noun (never with furigana: the reading is the answer)
recently, lately          the meaning, as the hint that tells homophones apart (橋 / 箸)
[ さいきん ]
```

## Goals

- One card per noun that has kanji in its written form: `from` = written form, `to` = reading, `sub` = meaning, `ask` = "Type the reading". No `ruby`, ever, whatever the furigana setting says (a test pins it).
- Nouns unlock by the existing lesson-and-depth pool, ordered by `sequence` (rank, JLPT level, `nf` frequency): the first batch is open from the start, and the next batch arrives when 80% of the pool is solid. No lessons: an item with no `requires` is unlocked.
- A noun answered correctly once is discovered, so it enters fill-in (when it has a usable sentence). Confirmed by a test, no change to `discovery.ts` or `cloze`.
- Optional, like cloze: an empty deck is valid, the hub tile is locked with an import message, `session.error` is untouched. The bundled `core` has no nouns.
- Answers compare through the existing `normalizeAnswer`.

## Non-goals and anti-goals

- Not adjectives (F3), not choosing among a word's several readings or senses, no audio, no listening cards, no kanji-by-kanji drilling (Epic C), no noun+する rules (B2).
- A card that cannot be asked right is left out and reported, never guessed.
- Nothing derived from the owner's real Kaishi deck is committed; tests use the fixture and temporary checks.

## What counts as a noun

A word is a noun item when its `pos:` tags include exactly `n` and it is not claimed by another activity: not a conjugatable verb (`groupFromPos` finds a group) and not an i- or na-adjective (`adj-i`, `adj-na`; F3). Words tagged `n` and `vs` (noun+する) are nouns here: the reading task is the same. `adj-no`, `pn`, `adv`, `n-suf` and the like do not count on their own. A word that is not a noun is silent (it was never a candidate); a noun that cannot be asked is reported:

- written form missing or with no kanji in it (kana-only or katakana-only: nothing to read): "no kanji in the written form". 21 on Kaishi. (A word with no gloss cannot occur: the lexicon format requires one.)

On Kaishi (measured with the built activity on the real deck, 2026-12-09): 622 noun items and 21 kana-only nouns left out; 63 stages of ten; 12 homophone groups. (An earlier hand count of 506 missed words that also carry `vt` or `vi` tags; the rule includes them.)

## Approaches

The learner-facing decision (how nouns unlock) was made with the owner: **frequency-ordered drip**, not all at once (several hundred cards in a first session overwhelms, and unsolid words pile up). The build has one real fork:

1. **Generalise the optional-activity path (chosen).** `optional` keeps meaning "may be empty"; the deck kind becomes a per-activity choice (`conjugation`, `cloze`, `reading`), and an optional activity that is not a sentence deck is ordered and staged by `sequence` like conjugation. Small, uses the machinery as is.
2. **Make `noun` a normal (non-optional) activity.** Rejected: the bundled `core` has no nouns, so an empty deck would set `session.error` and stop the app.
3. **A custom pool for nouns.** Rejected: the default pool already does what the owner chose; a pool function would be the same code again.

## Design

- **`src/activities/noun/lexicon.ts`**: `nounItems(index, sections)` built on `select` with steps `pos` (noun test above), `written` (a kanji is required); items have `id`, `reading`, `kanji`, `meaning` (first two glosses, as conjugation) and no `group`, no `requires`, no `sentence`.
- **`src/activities/noun/index.ts`**: `nounActivity` (`id: 'noun'`, `deckId: 'noun-lexicon'`, `optional: true`, no `pool`, no `cue`). `why` shows `written · reading`. `setupSummary` is "Kanji → kana". `lockedText`: with an empty deck, "Import a lexicon with nouns (Settings, Content) to use this."
- **`core/content.ts`**: `validateDeck` kind `'reading'`: an item needs `reading`, `meaning` and a non-empty `kanji`; no `group`, `requires` or `sentence`; an empty deck is valid (as cloze).
- **`core/lexicon-source.ts`**: the optional branch picks the deck kind per activity and, for a non-sentence kind, runs `sequence` for order and stages. The owner's pins are not passed to the noun deck: they name verbs and would produce a "pinned word is not in the deck" warning for each.
- **`content/bundled.ts`**: an empty `noun` deck, no lessons, no insights (as cloze). **`content/app-source.ts`**: builder `noun: nounItems`, `optional: ['cloze', 'noun']`.
- **`app/session.svelte.ts`**: `activities` is `[conjugation, noun, cloze]`, so the hub shows nouns before the activity they feed.
- **Card ids** `noun:<wordId>.read.f`. A new activity has no legacy ids to migrate (`migration.decks` already skips optional activities).

## Tests (each starts failing)

Unit: `nounItems` (noun, `n`+`vs` kept, verb and adjective skipped silently, kana-only reported); `cardsFor` (fields, no `ruby` with kanji present); `validateDeck` kind `reading` (empty valid, missing kanji rejected); `lexiconSource` (noun deck ordered and staged, no pin warnings, empty without nouns); pool (first batch open, next batch at 80% solid); discovery (a correct noun card makes the word a cloze item); homophone cards show different meanings. e2e as F1: with `tests/fixtures/nouns-sample.json` imported (a separate fixture: the Kaishi sample is shared by other tests and scripts), the card shows the kanji with no furigana, a typed reading is right or wrong, and the fill-in tile unlocks the noun afterwards; with no import the tile is locked with the message.

## Known limits (to record as R-F2-*)

- Only the deck's own reading is accepted. Dozens of Kaishi nouns have the same written form with another JMdict reading (今朝 けさ / こんちょう, 胸 むね / むな); typing the rare one is marked wrong and the reveal shows the expected one. Several accepted readings is a later ticket.
- A noun with several kanji spellings is asked with the spelling the deck stores.
- The `sentence` and `reading` deck kinds are told apart by the activity, not by the data.

## Closing the ticket

Update the F2 row, the progress snapshot and the follow-ups in `docs/backlog.md`, and the `progress-data` block in `docs/progress.html` in the same commit; update the F3 kick-off "Where we are" if it exists.
