# F1: Fill-in sentences (design)

A new activity, `cloze` ("Fill in the sentence"). Proposed as ticket F1 in a new Epic F; see "Closing the ticket" for the tickets this implies.

## Intent

The conjugation activity drills verb forms. It does not train recalling what a word means, or how it sits in a real sentence. F1 adds a second stage: a real example sentence with the target word cut out, a text field in the gap showing the word's English meaning, and the learner types the word in kana. After the answer they see the whole sentence with furigana, its translation and (when stored) its audio: the useful snippet to take away.

Learning reasoning (agreed with the owner): recall from meaning is the stronger direction; the sentence teaches particles, inflection and neighbours; the exercise belongs after a word is familiar, so a word only enters it once the learner has answered one of its cards correctly in another activity.

```
最近、仕事が [ busy ] です。          grey placeholder in the field
最近、仕事が [ いそがしい ] です。    after the answer, the reveal: full sentence + furigana
                                       + "Recently, I have been busy at work." + audio button
```

## Goals

- One card per word that has a linked sentence and a findable gap; the gap is the word's unchanging part, the rest of the sentence stays printed (`食べました` becomes `[ eat ]ました`, answer `たべ`).
- The expected kana comes from the sentence's own furigana, so it is exact.
- Words unlock by **discovery**: a word enters the pool once any card of another activity for that word has been answered correctly at least once (`ok >= 1`). Today that means verbs only (about 400 words on the owner's Kaishi deck); later activities widen it with no change to F1.
- The reveal: full sentence (furigana when the setting is on), English translation, and an audio button when the sentence has audio that is stored.
- Progress, spacing, the meter and the hub tile reuse the existing mission machinery; the new activity keeps its own card ids and progress.

## Non-goals and anti-goals

- No nouns or adjectives entry activities (separate tickets), no tokenizer or other new dependency, no kanji typing, no choosing among a word's several sentences (the first linked sentence is used), no listening or dictation card.
- Nothing is generalised beyond the owner's rule of being pragmatic: the gap finder, the furigana reader and the inline field are Japanese-specific and concrete. The one shared piece is the "pool by discovery" hook.
- A card that cannot be built right is left out and reported, never guessed: a wrong gap or a wrong expected answer is worse than no card.
- Missing or failing audio must never block a card or show an error.
- Having no sentences (the default: the bundled `core` has none) must never break the app or conjugation.

## Constraints

- `src/core/**` imports no Svelte and touches no `document`/`window`; the gap finder and the discovery rule are pure. Tests first. Never push. Progress tracker kept in step (CLAUDE.md).
- Follow the app's existing look (`src/ui/theme.css`, the mission card); no new fonts or libraries.
- Card ids stay source-independent: `cloze:<wordId>.gap.f` (item id = word id).
- Existing behaviour must not change: conjugation decks, cards, depth and progress files.

## Approaches

- **A. A new activity with its own pool (chosen).** `cloze` beside `conjugation`: its own deck builder, card builder and card layout; the pool is the discovered words. Shares the pool/spacing/hub machinery.
- **B. A "sentence mode" inside the conjugation mission.** Rejected: two exercises in one pool and one progress record, an awkward unlock rule, a confusing hub.
- **C. A standalone page.** Rejected: loses spacing, progress and the meter.

## Design

**1. Gap finder** (`src/activities/cloze/gap.ts`, pure). `findGap(word, sentence)` returns `{ before, after, answer }` or a reason.
- Candidate strings, in order: the word's `written` form, `written` without its last kana (the stem of a verb or i-adjective), the `reading`, `reading` without its last kana. The first candidate found in the sentence text (leftmost occurrence) wins; the gap is that span, `before` and `after` are the text around it.
- `answer` is the hiragana reading of the span, read from the sentence's `furigana` segments (`[base]` or `[base, reading]`): kana reads as itself, a segment with a reading contributes it. If the span cuts through the middle of a segment that has a reading, or a kanji has no reading, the word is left out with a reason. Katakana in the span is converted to hiragana for the answer.
- **Guards against a wrong gap** (my call, from the builder check). The stem candidates (the written or reading form minus its last kana) apply only to words whose `pos` tags are a verb (`v1`, `v5*`, `vk`, `vs-i`) or an i-adjective (`adj-i`); the finder takes the word's `pos` tags as input. A candidate made only of kana must be at least two characters and must occur exactly once in the sentence, otherwise the word is left out as ambiguous. A candidate with a kanji may occur more than once (the leftmost is used).
- No candidate found (the 13 of 1,500 links on the owner's deck, such as `かかる` and `掛かって`) leaves the word out with a reason.

**2. Deck builder** (`src/activities/cloze/lexicon.ts`), registered in `app-source.ts` next to `conjugationItems`. Built on `select`: words with a `word-sentence` link (first link in file order), the gap step, and the first `word-sentence` sentence's translation, furigana and audio (`sentence-audio` link and the media's source id). One item per word: `{ id: wordId, reading, kanji, meaning (first two glosses), sentence: { id, text, before, after, answer, translation?, furigana?, audio?: { source, id } } }`. Left-out words come back as `LeftOut` with reasons, as for conjugation. The deck's `stages` is `[items.length]`.
- `Item`'s conjugation-only fields (`group`, `requires`) become optional on the type; `validateDeck` checks them only for the conjugation deck (the builder says which), and a new optional `sentence` block is validated for the cloze deck. Existing conjugation validation and tests keep their strictness.

**3. Pool by discovery** (the one shared piece). `Activity` gets an optional `pool(deck, progress, depth): Item[]`; `drip.ts` gets `poolOf(activity, deck, progress, depth)` which calls it, else the existing `unlockedItems`. `MissionEngine`, `activityStatus` and `dashboard` use `poolOf` instead of calling `unlockedItems` directly. For `cloze`, `pool` returns the deck items whose word is discovered: `discoveredWords(progress.cards, 'cloze')` in `src/core/discovery.ts` reads card ids `<activity>:<wordId>.<form>.<dir>` of every activity except the one asking, with `ok >= 1`, and returns the word ids. Depth and the drip do not apply to `cloze`: its single stage holds the whole deck, so `maybeAdvance` never moves.

**4. Card and layout.** `Card` gains optional `gap?: { before: string; after: string; hint: string }` and `reveal?: { text: string; furigana?: Segments; translation?: string; audio?: { source: string; id: string } }`. `cardsFor` returns one card: `from` the sentence with the gap shown as `＿`, `to` the answer, `ask` "Fill in the gap", `sub` the translation withheld (empty), `hint` the word's meaning. `Mission.svelte`: when `card.gap` is set it draws `before`, an inline text input (placeholder = `hint`, the same `input` state and Enter/Check behaviour) and `after`, in place of the big prompt and the separate answer row; feedback shows correct or not, the expected kana, then the reveal. All existing cards render as before.
- Answers are compared as today (`normalizeAnswer(raw) === card.to`).
- **No auto-advance for fill-in cards** (my call, from the builder check): a card that has a `reveal` waits for Enter or the Next button after any answer, so the sentence can be read and its audio played. Other cards keep the timer.

**5. No sentences at all** (my call, from the builder check). An activity builder may return no items without that being an error: `lexiconSource.deck` throws "no items" only for activities that are required (conjugation); for `cloze` it returns an empty deck, and `validateDeck` accepts an empty deck for it. `Session.loadContent` loads each activity in its own try, so one failing or empty activity never sets `session.error` for the others. With no sentence in any loaded lexicon the cloze hub tile is shown locked with "Import a lexicon with example sentences (Settings, Content) to use this", and its mission says the same.

**6. Hub and unlock text.** The hub tile for an activity with no lessons has no Briefing button and no lessons counter; the locked text for `cloze` reads that fill-in cards unlock word by word as the learner answers words correctly in other activities. `session.activities` gains `clozeActivity`; `bundledSource.lessons('cloze')` returns `[]`. The empty mission state says the same thing.

**7. Audio on the reveal** (the last piece, safe to cut). `Session.mediaUrl(source, mediaId): Promise<string | null>` via `store.getMedia`, a blob URL revoked when the card changes; the button only appears when the URL resolves; playback errors are swallowed.

## Testing

- Unit, gap finder: exact kanji word (`最近`), i-adjective whole and past (`忙しいです`, `忙しかった` → gap `忙し`, answer `いそがし`), verb stem (`食べました` → `食べ`, `たべ`), kana-only word, katakana, leftmost occurrence, a span that cuts a furigana segment, a kanji with no reading, a word absent from the sentence. Plus the real-deck mismatches (`かかる`/`掛かって`, `早い`/`速い`, `愛する`/`愛して`) as fixtures.
- Unit, deck builder on the Kaishi sample: items, reasons, sentence data, audio link; conjugation decks and validation unchanged.
- Unit, discovery and pool: a conjugation card with `ok >= 1` unlocks its word; `ok = 0`, another word, and cloze's own cards do not; `poolOf` falls back to `unlockedItems`; `MissionEngine` on a cloze deck answers, records and never advances depth.
- Unit: with a lexicon that has no sentences, the app source builds, conjugation is unaffected and `session.error` stays null; the gap finder refuses `いる` without a verb group tag, a one-character kana candidate, and a kana candidate that occurs twice.
- e2e: with no import the hub shows the fill-in tile locked and conjugation works; add the Kaishi sample, seed progress with a correct conjugation card for a verb that has a sentence, open the fill-in mission, see the gap with the placeholder, type the answer, see the reveal with translation; a wrong answer shows the expected kana; with nothing discovered the mission says how to unlock it.
- By hand on the real deck (not committed): item count, the left-out reasons, and a few real cards looked at.

## Left to the builder

File layout, copy wording, the exact placeholder and gap styling, where `discoveredWords` parses card ids (as long as it uses `card-id.ts`'s format), whether the placeholder shows one gloss or two, and the audio button's look.

## Closing the ticket

`docs/backlog.md` gains Epic F, "Word activities" (my call on ids and order, from the builder check): F1 fill-in sentences (this), F2 nouns, kanji to kana, an entry activity (S/M), and F3 adjectives paired with nouns via particles from a curated list (about 194 adjectives on the owner's deck; M, needs design). F1 is next in the suggested order, then F2, then F3; B, C, D and E follow. The ids avoid the retired Epic A ids and the JLPT level names. Update the progress snapshot and the `progress-data` block of `docs/progress.html` in the same commit.
