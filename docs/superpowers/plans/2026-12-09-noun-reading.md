# F2 Noun Reading Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `noun` activity: the card shows a written noun, the learner types its reading in hiragana; nouns unlock by the frequency drip, and a correct answer makes the noun discoverable for fill-in sentences.

**Architecture:** A noun deck builder (`nounItems`) and a plain activity object follow the cloze pattern. The optional-activity path in `lexiconSource` and `validateDeck` is generalised so an optional deck can be a `reading` deck (ordered and staged by `sequence`, no pins) instead of only a sentence deck. The default lesson-and-depth pool (`unlockedItems`) then works unchanged because noun items carry no `requires`.

**Tech Stack:** TypeScript, Svelte 5 runes, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-noun-reading-design.md`

## Global Constraints

- `src/core/**` imports no Svelte and touches no `document`/`window`. Tests first; watch each fail before implementing.
- Never push. Commits: Conventional Commits, imperative, subject under ~70 characters, no body unless the why is non-obvious, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Work on branch `f2-noun-reading`.
- Activity id `noun`, deck id `noun-lexicon`, card id `noun:<wordId>.read.f`, `ask` "Type the reading", `setupSummary` "Kanji → kana", no `cue`, no `pool`, `optional: true`.
- A card never carries `ruby`, whatever the furigana setting.
- A word is a noun item when its `pos:` tags include exactly `n`, `groupFromPos` finds no verb group (nor a conflict), and the tags include neither `adj-i` nor `adj-na`. `n`+`vs` is a noun. A non-noun is silent (never reported). A noun whose `written` is missing or equal to its `reading` is left out with the reason `written form is the reading`.
- Item meaning is the first two glosses joined by `, ` (as conjugation). Only the deck's own reading is accepted.
- The noun deck is sequenced with no pins (the owner's pins name verbs and would warn "pinned word ... is not in the deck").
- The hub order is `[conjugation, noun, cloze]`. The bundled `core` has no nouns: its `noun` deck is empty, valid, with no lessons or insights, and never sets `session.error`.
- Do not edit `tests/fixtures/anki/kaishi-sample.json` (other tests and scripts depend on it). Nothing derived from the real deck (`~/kb-out/kaishi.json`) is committed.
- Closing the ticket edits `docs/backlog.md` and the `progress-data` block of `docs/progress.html` in the same commit; `tests/progress-page.test.ts` must pass and the page must be opened.

## Review Focus

- A word tagged both `n` and a verb group, or `n` and `adj-i`/`adj-na`, never becomes a noun card (Task 2).
- Kana-only nouns are reported, never asked (Task 2).
- Two homophones (橋 / 箸, both はし) are two cards that differ by their meaning hint (Task 3).
- With no nouns loaded, the hub, conjugation and fill-in keep working and the noun tile is locked with the import message (Tasks 5, 6).
- Verb pins in `order.json` produce no warning for the noun deck (Task 4).

---

### Task 1: A `reading` deck kind in `validateDeck`

**Files:**
- Modify: `src/core/content.ts` (`validateDeck`, lines ~102-139)
- Test: `tests/content.test.ts` (next to the cloze deck tests, ~line 272)

**Interfaces:**
- Produces: `validateDeck(d, sections?, o: { kind?: 'conjugation' | 'cloze' | 'reading' })`. Kind `reading`: an empty deck with `stages: []` is valid; each item needs `id`, `reading`, `meaning` and a non-empty `kanji`, and no `group`, `requires` or `sentence` is required. Stages are checked as for the other kinds.

- [ ] **Step 1: Write the failing tests** in `tests/content.test.ts`: a `reading` deck of `[]`/`[]` is valid; a one-item deck with `kanji: '最近'` and `stages: [1]` is valid; an item with no `kanji` throws a message containing `kanji`; an item with an empty `meaning` throws `meaning`; stages `[2]` for one item still throws `deck.stages`.
- [ ] **Step 2: Run** `npx vitest run tests/content.test.ts` — Expected: FAIL (kind not known, items rejected for `group`).
- [ ] **Step 3: Implement** in `validateDeck`: replace the `cloze` boolean by the kind; `sentence`-kind behaviour unchanged; `reading` returns after the `kanji` check as cloze returns after the sentence check, and allows an empty deck.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(content): validate reading decks`

### Task 2: `nounItems` and the nouns fixture

**Files:**
- Create: `src/activities/noun/lexicon.ts`, `tests/fixtures/nouns-sample.json`, `tests/noun-lexicon.test.ts`
- Modify: `docs/superpowers/specs/2026-12-09-noun-reading-design.md` (drop the "no gloss" bullet: the lexicon format requires at least one gloss, so it cannot happen)
- Consumes: `groupFromPos` from `src/activities/conjugation/lexicon.ts`; `select`, `Step` from `src/core/lexicon-query.ts`.

**Interfaces:**
- Produces: `nounItems(index: LexiconIndex, sections: readonly string[]): { items: Item[]; leftOut: LeftOut[] }` (the `DeckBuilder` shape; `sections` unused). Items: `{ id, reading, kanji, meaning }` only, in `index.ids('word')` order.
- Fixture `tests/fixtures/nouns-sample.json` (format `kotoburst-lexicon` version 1, same shape as `kaishi-sample.json`: one source `id: "nouns-sample"`, credits like the Kaishi sample's `jmdict` entry, `media: []`): words `jmn001` さいきん/最近 ["recently", "lately"] `pos:n`, with sentence `nouns-s1` "最近、忙しいです。" (furigana `[["最","さい"],["近","きん"]]`, `["、"]`, `["忙","いそが"]`, `["しいです。"]`, translation "I have been busy lately.") linked by `word-sentence`; `jmn002` はし/橋 ["bridge"] `pos:n`; `jmn003` はし/箸 ["chopsticks"] `pos:n`; `jmn004` でんわ/電話 ["telephone"] `pos:n` + `pos:vs`; `jmn005` ねこ (no `written`) ["cat"] `pos:n`; `jmn006` たべる/食べる ["to eat"] `pos:v1`; `jmn007` おおきい/大きい ["big"] `pos:adj-i`; `jmn008` あなた ["you"] `pos:pn`; `jmn009` しずか/静か ["quiet"] `pos:n` + `pos:adj-na`. Give each a `meta.origin` and a distinct `meta.rank` in this order.

- [ ] **Step 1: Write the failing tests** in `tests/noun-lexicon.test.ts` (parse the fixture with `parseLexicon`, `buildIndex([lex])`): items' ids equal `['jmn001','jmn002','jmn003','jmn004']`; `jmn001` equals `{ id, reading: 'さいきん', kanji: '最近', meaning: 'recently, lately' }` (so no `group`, `requires`, `sentence` keys); `leftOut` equals `[{ id: 'jmn005', reason: 'written form is the reading' }]` (verb, adjectives and pronoun are silent); `jmn002` and `jmn003` share a reading and differ in `meaning`; `clozeItems` over the same index contains `jmn001` (confirms the sentence fixture is cuttable, answer `さいきん`).
- [ ] **Step 2: Run** `npx vitest run tests/noun-lexicon.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `nounItems` with `select(index, 'word', { noun, written })`. Step `noun` returns `{ reason: NOT_NOUN }` for non-nouns and `nounItems` filters those out of `leftOut` (the pattern of `NO_SENTENCE` in `src/activities/cloze/lexicon.ts`). Build the fixture.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(noun): build noun items from the lexicon`

### Task 3: The noun activity

**Files:**
- Create: `src/activities/noun/index.ts`, `tests/noun-activity.test.ts`

**Interfaces:**
- Consumes: `Activity`, `Card` (`src/core/activity.ts`), `cardId` (`src/core/card-id.ts`), `clozeActivity.pool` for the discovery test.
- Produces: `export const nounActivity: Activity` with `id: 'noun'`, `title: 'Nouns'`, `blurb: 'Read the written word and type its reading in hiragana.'`, `deckId: 'noun-lexicon'`, `optional: true`; `cardsFor(item)` returns one card `{ id: 'noun:<id>.read.f', itemId, from: item.kanji, to: item.reading, ask: 'Type the reading', sub: item.meaning }`, or `[]` when the item has no `kanji`; `why(_c, item)` returns `` `${item.kanji} · ${item.reading}` ``; `setupSummary` returns `'Kanji → kana'`; `lockedText` returns `'Import a lexicon with nouns (Settings, Content) to use this.'` when `deckEmpty`, else `'Nouns unlock in batches as you answer them correctly.'`.

- [ ] **Step 1: Write the failing tests** in `tests/noun-activity.test.ts`: card fields exactly as above for `jmn001`-like item; `toHaveProperty('ruby')` is false for `DEFAULT_SETTINGS` and for `{ ...DEFAULT_SETTINGS, furigana: 'on' }`; an item with no kanji has no card; the two homophone items give cards with equal `to` and different `sub`; texts of `why`, `setupSummary`, both `lockedText` values; `noun.pool` is `undefined`; discovery: with progress `cards: { 'noun:jmn001.read.f': { n: 1, ok: 1, streak: 1, box: 1, last: 1 } }`, `clozeActivity.pool` over a cloze deck holding `jmn001` returns it, and with `ok: 0` returns nothing.
- [ ] **Step 2: Run** `npx vitest run tests/noun-activity.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `src/activities/noun/index.ts`.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(noun): add the noun reading activity`

### Task 4: Reading decks in `lexiconSource`

**Files:**
- Modify: `src/core/lexicon-source.ts` (the `optional` option and the optional branch of `deck`), `src/content/app-source.ts` (call site), `tests/lexicon-source.test.ts` (existing call at line 99)
- Test: `tests/lexicon-source.test.ts`

**Interfaces:**
- Produces: option `optional?: Readonly<Record<string, 'sentence' | 'reading'>>` replacing the string array. `'sentence'` behaves as today (builder order, one stage, `kind: 'cloze'`). `'reading'` runs `sequence(index, ids)` with **no `pin`**, records its warnings under `sequenced`, and validates with `kind: 'reading'`; zero items give `{ id, stages: [], items: [] }`. `migration.decks` still leaves out every optional activity.

- [ ] **Step 1: Write the failing tests**: with `builders: { conjugation, noun: nounItems }`, `optional: { noun: 'reading' }` and the nouns fixture, `deck('noun')` has id `noun-lexicon`, items `['jmn001','jmn002','jmn003','jmn004']` ordered by rank, `stages` ending at 4; with `order: { pin: ['jm1358280'] }` (a verb id) and `[core()]` plus the fixture, `warnings()` contains no `pinned word`; with only `core()` loaded `deck('noun')` is `{ id: 'noun-lexicon', stages: [], items: [] }`; the existing optional-activity tests keep passing after their call is changed to `optional: { cloze: 'sentence' }`.
- [ ] **Step 2: Run** `npx vitest run tests/lexicon-source.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** the option change and the `reading` branch; change `optional: ['cloze']` in `app-source.ts` to `{ cloze: 'sentence' }` for now.
- [ ] **Step 4: Run** `npx vitest run` — Expected: all PASS, `npm run check` 0 errors.
- [ ] **Step 5: Commit** `refactor(content): name each optional deck's kind`

### Task 5: Register the activity in the app

**Files:**
- Modify: `src/content/app-source.ts`, `src/content/bundled.ts` (lines 22-31: `cloze` special cases), `src/app/session.svelte.ts` (line 66)
- Test: `tests/session.test.ts` (line ~217), `tests/app-source.test.ts`

**Interfaces:**
- Consumes: `nounItems`, `nounActivity`, the `reading` kind (Tasks 1-4).
- Produces: `builders: { conjugation, noun: nounItems, cloze: clozeItems }`, `optional: { noun: 'reading', cloze: 'sentence' }`; bundled `deck('noun')` is a valid empty `reading` deck, `lessons('noun')` and `insights('noun')` are `[]`; `Session.activities` is `[conjugationActivity, nounActivity, clozeActivity]`.

- [ ] **Step 1: Write the failing tests**: update the expectation in `tests/session.test.ts` to `['conjugation', 'noun', 'cloze']` and add: with only bundled content `s.decks['noun'].items` is `[]`, `s.error` is `null`, `s.status(noun).poolCards` is `0`; in `tests/app-source.test.ts`, `buildAppSource({ lexicons: [nounsFixture] })` gives a `noun` deck with 4 items and a `cloze` deck containing `jmn001`.
- [ ] **Step 2: Run** `npx vitest run tests/session.test.ts tests/app-source.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** the registration; in `bundled.ts` generalise the `cloze` checks into one set of lexicon-only activities (`cloze`, `noun`) with each one's deck kind.
- [ ] **Step 4: Run** `npx vitest run` and `npm run check` — Expected: all PASS, 0 type errors.
- [ ] **Step 5: Commit** `feat(noun): register the noun activity`

### Task 6: End to end

**Files:**
- Create: `e2e/noun.spec.ts`
- Consumes: the data-testids `prompt`, `answer`, `check`, `feedback`, `expected`, `stats`, `mission-locked`, `content-lexicon-input`, `content-add`, `content-result`; the import flow of `e2e/cloze.spec.ts` (copy its `importAndDiscover` shape for the fixture `tests/fixtures/nouns-sample.json`, without a media bundle).

- [ ] **Step 1: Write the failing tests**: (a) nothing imported: the `[data-activity="noun"]` tile is visible, its `mission-locked` contains `Import a lexicon with nouns`, and `#/mission/noun` shows `mission-empty` with the same text while the conjugation briefing still opens; (b) with the fixture imported, `#/mission/noun` shows a card whose `prompt` contains one of 最近, 橋, 箸, 電話, contains no `rt` element even with Furigana set to On in settings, and whose `ask` is `Type the reading`; typing the card's expected reading is Correct and a wrong one shows `expected`; (c) after one correct 最近 answer (type `さいきん`; if the shown card is another noun, answer that one until 最近 is answered) the fill-in tile (`[data-activity="cloze"]`) has a Mission link and its mission shows the gap `最近`'s sentence.
- [ ] **Step 2: Run** `npx playwright test e2e/noun.spec.ts` — Task 5 already registered the activity, so the tests may pass at once. Then see each one fail once: temporarily change one assertion per test (a wrong expected text), confirm the failure, and restore it.
- [ ] **Step 3: Fix** any app code the e2e shows to be wrong (the UI is expected to need none: the hub and mission are activity-agnostic).
- [ ] **Step 4: Run** `npx playwright test` — Expected: all PASS (79 existing plus the new ones).
- [ ] **Step 5: Commit** `test(noun): cover the noun mission end to end`

### Task 7: Real-deck check and closing the ticket

**Files:**
- Modify: `docs/backlog.md`, `docs/progress.html` (data block only), `docs/kickoff-prompts.md`, `docs/superpowers/specs/2026-12-09-noun-reading-design.md` (anything the build changed)
- Temporary only: a test or script outside the repo that reads `~/kb-out/kaishi.json`; delete it afterwards.

- [ ] **Step 1: Check on the real deck** (not committed): run `nounItems` over it; expect about 485 items, about 21 left out as kana-only, and report the counts and the number of homophone groups. Run `buildAppSource` with it to see the noun deck's stages and that `warnings` hold no `pinned word` line.
- [ ] **Step 2: Update the docs** in one commit: F2 row of `docs/backlog.md` marked `**Done**` with branch, spec, plan and what shipped; the progress snapshot and suite counts (run `npx vitest run`, `npm run test:mining`, `npx playwright test`, `npm run check`, `npm run build`, `npm run test:pwa` and use the real numbers); follow-ups `R-F2-1` (only the deck's reading is accepted: 63 Kaishi nouns have another reading for the same spelling), `R-F2-2` (a noun with several spellings is asked with the stored one), `R-F2-3` (deck kind is chosen by the activity, not read from the data); the matching edits in the `progress-data` block (F2 `done`, `next` becomes `F3`, `followups`, `ledger`, `suite`); remove the F2 block from `docs/kickoff-prompts.md` and say there that F3 has no prompt yet.
- [ ] **Step 3: Run** `npx vitest run tests/progress-page.test.ts` — Expected: PASS; open `docs/progress.html` and look at it.
- [ ] **Step 4: Commit** `docs: record F2 as done`
- [ ] **Step 5: Stop.** Do not merge or push; the owner decides. Send the whole branch to one Opus review, fix pass, re-grade findings by their effect on a user.
