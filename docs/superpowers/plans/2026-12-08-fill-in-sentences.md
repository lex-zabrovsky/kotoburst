# F1 Fill-in Sentences Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `cloze` activity: a real sentence with the target word cut out, an inline field showing the word's English meaning, the learner types the kana; words unlock once answered correctly in another activity.

**Architecture:** A pure gap finder and a deck builder feed a new activity; `Activity.pool` (default `unlockedItems`) lets cloze pool by discovery; `Mission.svelte` draws a card with `gap` inline and a `reveal` after the answer. Everything else (spacing, meter, hub) is reused.

**Tech Stack:** TypeScript, Svelte 5 runes, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-fill-in-sentences-design.md`

## Global Constraints

- `src/core/**` imports no Svelte and touches no `document`/`window`. Tests first; each behaviour starts with a failing test seen failing.
- Never push. Commits: Conventional Commits, imperative, subject under ~70 characters, no body unless the why is non-obvious, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Card id: `cloze:<wordId>.gap.f` (item id = word id, source-independent). One item per word, using its first `word-sentence` link.
- Gap rules: candidates in order `written`, `written` minus its last kana, `reading`, `reading` minus its last kana; stem candidates only for words with a `pos:` tag of `v1`, `v5*`, `vk`, `vs-i` or `adj-i`; a kana-only candidate needs at least 2 characters and exactly one occurrence; a candidate with a kanji uses its leftmost occurrence. The expected answer is the span's hiragana reading from the sentence `furigana` (kana reads as itself, katakana is converted); a span that cuts a segment that has a reading, or a kanji with no reading, leaves the word out with a reason.
- Fill-in cards (those with `reveal`) never auto-advance; they wait for Enter or Next.
- An empty cloze deck is valid (the bundled `core` has no sentences); one activity failing to load must not set `session.error` for the others. Conjugation behaviour, decks, validation strictness and progress files do not change.
- Match the app's existing look; no new dependency.
- Nothing derived from a real deck is committed; use `tests/fixtures/anki/kaishi-sample.json` (sentences `kaishi-s101` with furigana, audio and word `jm1358280` 食べる; `kaishi-s102/s103` with no furigana; `kaishi-s110` for `jm9000001` あなた) and temporary tests deleted after the real-deck check.
- Closing the ticket updates `docs/backlog.md` and the `progress-data` block of `docs/progress.html` in the same commit; `tests/progress-page.test.ts` must pass.

## Review Focus

- A sentence with no furigana for a kanji in the span leaves the word out, never an invented reading (Task 1).
- A repeated or very short kana candidate never makes a card with a wrong gap (Task 1).
- With no sentences loaded, conjugation and the hub still work and the cloze tile is locked with the import message (Tasks 3, 4).
- Cloze's own cards never count as discovery, and an answer with `ok = 0` does not unlock (Task 2).
- Audio missing, not stored or failing never blocks or errors a card (Task 6).

---

### Task 1: Gap finder

**Files:**
- Create: `src/activities/cloze/gap.ts`
- Test: `tests/cloze-gap.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Gap { before: string; after: string; answer: string }
  export function findGap(
    word: { written?: string; reading: string; pos: readonly string[] },
    sentence: { text: string; furigana?: Segments },
  ): { gap: Gap } | { reason: string };
  ```
  (`Segments` from `src/core/lexicon.ts`.)

- [ ] **Step 1: Write failing tests** (`tests/cloze-gap.test.ts`), each asserting `before`, `after`, `answer` or the reason fragment:
  - 最近 in `最近、仕事が忙しいです。` with furigana `[["最","さい"],["近","きん"],["、"],["仕","し"],["事","ごと"],["が"],["忙","いそが"],["しいです。"]]`, word `{ written: '最近', reading: 'さいきん', pos: ['n'] }` → `before ''`, `after '、仕事が忙しいです。'`, `answer 'さいきん'`.
  - 忙しい (`pos: ['adj-i']`) in the same sentence → gap `忙しい`, `after 'です。'`, answer `いそがしい`; in `仕事が忙しかった。` (furigana for 忙) → stem `忙し`, `after 'かった。'`, answer `いそがし`.
  - 食べる (`pos: ['v1']`) in `食べるのが好きです。` (furigana `[["食","た"],["べるのが"],["好","す"],["きです。"]]`) → gap `食べる`, answer `たべる`; in `昨日、肉を食べました。` → stem `食べ`, answer `たべ`, `after 'ました。'`.
  - kana-only `あなた` (`reading: 'あなた', pos: ['pn']`) in `あなたは先生です。` with no furigana → gap `あなた`, answer `あなた`.
  - katakana span `テレビ` (`reading: 'てれび'`, written `テレビ`, `pos ['n']`) → answer `てれび`.
  - `いる` (`reading: 'いる'`, `pos: ['v1']`) with no `written` in `私はここにいる。` → candidate `いる` occurs once → gap; in `いつも家にいる。` the stem `い` is rejected (one character) and `いる` is found once → gap `いる`.
  - a kana candidate occurring twice (`いる` in `いるといる。`) → reason containing `ambiguous`.
  - `pos: ['n']` word `{ written: '水', reading: 'みず' }` never uses a stem candidate; `{ written: '飲む', reading: 'のむ', pos: ['n'] }` in `飲んで` → reason `not found`.
  - span cutting a segment with a reading: furigana `[["今日","きょう"]]` and word `今` → reason containing `furigana`.
  - kanji with no furigana (`よく聞く。`, word 聞く) → reason containing `no reading`.
  - word absent → reason `not found in the sentence`.
- [ ] **Step 2: Run** `npx vitest run tests/cloze-gap.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `findGap`: build the candidate list per the Global Constraints, skip empty and duplicate candidates, reject kana-only candidates shorter than 2 or occurring more than once (`ambiguous`), take the first candidate present, then compute the answer by walking `furigana` segments over the text (when `furigana` is absent treat the text as unsegmented kana-only: any kanji in the span → `no reading`); katakana → hiragana by code-point shift.
- [ ] **Step 4: Run** the file. Expected: PASS.
- [ ] **Step 5: Commit** `feat(cloze): find the gap in an example sentence`.

### Task 2: Pool by discovery

**Files:**
- Create: `src/core/discovery.ts`
- Modify: `src/core/activity.ts` (optional `pool`), `src/core/drip.ts` (`poolOf`), `src/core/mission.ts`, `src/core/status.ts`, `src/core/dashboard.ts` (use `poolOf`)
- Test: `tests/discovery.test.ts`; existing `tests/drip.test.ts`, `tests/mission.test.ts`, `tests/status.test.ts`, `tests/dashboard.test.ts` stay green

**Interfaces:**
- Produces:
  ```ts
  export function discoveredWords(cards: ProgressState['cards'], exceptActivity: string): Set<string>;
  // drip.ts
  export function poolOf(activity: Activity, deck: Deck, progress: ProgressState, depth: number): Item[];
  // activity.ts: Activity gains `pool?(deck: Deck, progress: ProgressState, depth: number): Item[];`
  ```

- [ ] **Step 1: Write failing tests** (`tests/discovery.test.ts`): cards `conjugation:jm1.pos.f` with `ok: 1` → `jm1` discovered; `ok: 0` → not; a cloze card `cloze:jm2.gap.f` with `ok: 3` never counts for `exceptActivity 'cloze'`; ids with a scope (`conjugation:core:jm3.pos.f`) are read by `card-id.ts`'s format; unparsable keys are ignored. `poolOf` with an activity with no `pool` equals `unlockedItems(deck, activity.id, depth, progress.lessons)`; with a `pool` it returns that.
- [ ] **Step 2: Run** `npx vitest run tests/discovery.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `discoveredWords` (parse `<activity>:<rest>`; item id is `rest` up to the first `.`, after an optional `<scope>:`), `poolOf`, the optional `Activity.pool`, and switch `MissionEngine` (`pool()` and the growth check in `maybeAdvance`), `activityStatus` and `dashboard` to `poolOf`. In `unlockedItems`, an item with no `requires` is unlocked.
- [ ] **Step 4: Run** `npm test` and `npm run check`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(core): let an activity pool by discovery`.

### Task 3: Items, deck builder and loading without sentences

**Files:**
- Create: `src/activities/cloze/lexicon.ts`
- Modify: `src/core/content.ts` (`Item`, `validateDeck`), `src/core/lexicon-source.ts`, `src/content/app-source.ts`, `src/content/bundled.ts`, `src/app/session.svelte.ts`, `src/core/activity.ts` (`optional?: boolean`)
- Test: `tests/cloze-lexicon.test.ts`, `tests/content.test.ts`, `tests/lexicon-source.test.ts`, `tests/session.test.ts`

**Interfaces:**
- Consumes: `findGap` (Task 1).
- Produces:
  ```ts
  export interface ItemSentence { id: string; text: string; before: string; after: string; answer: string; translation?: string; furigana?: Segments; audio?: { source: string; id: string } }
  // content.ts: Item { group?: Group; requires?: string; sentence?: ItemSentence }  (id, reading, kanji?, meaning unchanged)
  export function validateDeck(d: unknown, sections?: readonly string[], o?: { kind?: 'conjugation' | 'cloze' }): Deck;
  export function clozeItems(index: LexiconIndex, sections: readonly string[]): { items: Item[]; leftOut: LeftOut[] };
  ```

- [ ] **Step 1: Write failing tests.**
  - `tests/cloze-lexicon.test.ts` on `buildIndex([sample])` (the Kaishi sample): `items` are exactly `jm1358280` (sentence `kaishi-s101`, `before ''`, `after 'のが好きです。'`, `answer 'たべる'`, `translation 'I like eating.'`, `audio { source: 'kaishi', id: 'kaishi-a12a8159a8f230039' }`, `meaning 'to eat, to live on (e.g. a salary)'`) and `jm9000001` (`answer 'あなた'`); `leftOut` has a reason for `jm1591110` containing `no reading`, for `jm1586270` and `jm9000002` containing `no example sentence`; conjugation items for the same index are unchanged.
  - `tests/content.test.ts`: `validateDeck` with `{ kind: 'cloze' }` accepts an empty deck and a deck with `sentence` blocks and no `group`/`requires`; rejects a cloze item with no `sentence`; the default (conjugation) still rejects a missing `group` or `requires` exactly as before.
  - `tests/lexicon-source.test.ts`: a source with a `cloze` builder and no sentences returns an empty deck with `id 'cloze-lexicon'`, `stages []`, and no throw; conjugation with no items still throws `no conjugation items`.
  - `tests/session.test.ts`: `init` with the bundled content only (no sentences) ends with `error` null, `decks.cloze.items` empty and `decks.conjugation` loaded; a builder for `cloze` that throws sets a warning, not `error`, while a conjugation failure still sets `error`.
- [ ] **Step 2: Run** these files. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `clozeItems`: `select(index, 'word', { sentence, gap })` where `sentence` follows the first `word-sentence` link (reason `no example sentence`) and reads `text`, `translation`, `furigana` and the first `sentence-audio` media (source id = `index.sources[index.origin(mediaId)]`); `gap` calls `findGap` with the word's `pos:` tags from `index.tags(id, 'pos')`; item `meaning` = first two glosses, as conjugation. Make `Item.group`/`requires` optional and narrow in conjugation code with a guard (`conjugationActivity.cardsFor` returns `[]` for an item with no `group`).
  - `lexiconSource`: a builder for an activity marked optional (`optional: readonly string[]` option) skips the "no items" throw and `sequence`; its deck is `{ id: '<activity>-lexicon', stages: items.length ? [items.length] : [], items }` validated with `kind: 'cloze'`. Register `cloze: clozeItems` in `buildAppSource` with `optional: ['cloze']`.
  - `bundledSource.lessons('cloze')` and `insights('cloze')` return `[]`; `deck('cloze')` throws `unsupported`.
  - `Session.loadContent`: one try per activity; an activity with `optional: true` that fails pushes a warning and gets an empty deck; others set `error` as today.
- [ ] **Step 4: Run** `npm test` and `npm run check`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(cloze): build fill-in items from example sentences`.

### Task 4: The activity, hub and empty states

**Files:**
- Create: `src/activities/cloze/index.ts`
- Modify: `src/core/activity.ts` (`Card.gap`, `Card.reveal`, `Activity.lockedText?`), `src/app/session.svelte.ts` (`activities`), `src/hub/Hub.svelte`, `src/mission/Mission.svelte` (empty state only), `src/briefing/Briefing.svelte` (guard for no lessons)
- Test: `tests/cloze-activity.test.ts`, `tests/session.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // activity.ts
  Card.gap?: { before: string; after: string; hint: string };
  Card.reveal?: { text: string; furigana?: Segments; translation?: string; audio?: { source: string; id: string } };
  Activity.lockedText?(o: { deckEmpty: boolean }): string;
  Activity.optional?: boolean;
  export const clozeActivity: Activity; // id 'cloze', title 'Fill in the sentence', deckId 'cloze-lexicon'
  ```

- [ ] **Step 1: Write failing tests.**
  - `cardsFor(item)` returns one card: `id 'cloze:jm1358280.gap.f'` (via `cardId('cloze', '', 'jm1358280', 'gap', 'f')`), `to 'たべる'`, `ask 'Fill in the gap'`, `gap { before: '', after: 'のが好きです。', hint: 'to eat' }` (the first gloss), `reveal` with the sentence text, furigana, translation and audio; an item with no `sentence` gives `[]`.
  - `pool(deck, progress)` returns only items whose word is in `discoveredWords(progress.cards, 'cloze')`.
  - `lockedText({ deckEmpty: true })` contains `Import a lexicon with example sentences`; `lockedText({ deckEmpty: false })` contains `answer words correctly`; `setupSummary` is `Fill in the gap · kana`; `why(card, item)` returns the dictionary form and reading (`食べる · たべる`).
  - `Session`: `activities` contains `cloze` after `conjugation`; with only bundled content its status has `poolCards 0`.
- [ ] **Step 2: Run** the files. Expected: FAIL.
- [ ] **Step 3: Implement** the activity, register it, and make `Hub.svelte` use `lockedText` when `poolCards === 0` and hide the Briefing button and the lessons counter for an activity whose `session.lessons[id]` is empty; the mission's empty state uses `lockedText` too; `Briefing.svelte` shows "This activity has no briefing" for an empty list.
- [ ] **Step 4: Run** `npm test`, `npm run check`, and `npx playwright test e2e/flow.spec.ts`. Expected: PASS (existing hub and mission e2e still green; they only look at the conjugation tile).
- [ ] **Step 5: Commit** `feat(cloze): register the fill-in activity and its locked states`.

### Task 5: The card, the reveal and no auto-advance

**Files:**
- Modify: `src/mission/Mission.svelte`
- Create: `e2e/cloze.spec.ts`

**Interfaces:** Consumes `Card.gap` and `Card.reveal` (Task 4).

- [ ] **Step 1: Write failing e2e** (`e2e/cloze.spec.ts`): open Settings → Content, add `tests/fixtures/anki/kaishi-sample.json` and the bundle, reload; seed progress through IndexedDB with the text from `serializeProgress` (import it from `../src/core/progress-file`) holding one card `conjugation:jm1358280.pos.f` with `ok: 1` (and reload); the hub shows the fill-in tile with a Mission link; open `#/mission/cloze`:
  - the card shows `data-testid="gap-input"` with placeholder `to eat` and the text `のが好きです。` after it;
  - a wrong answer (`たべ`) shows "Not quite", the expected `たべる`, and the reveal (`食べるのが好きです。`, `I like eating.`); the card does not advance by itself (wait 2 s and assert the same card), and Enter or the Next button moves on;
  - a correct answer `たべる` shows "Correct" and the same reveal, and also waits for Next;
  - with no import at all, the hub shows the fill-in tile locked with `Import a lexicon with example sentences` and `#/mission/cloze` shows the same text; the conjugation mission still works.
- [ ] **Step 2: Run** `npx playwright test e2e/cloze.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** in `Mission.svelte`: when `card.gap` is set, draw `before`, an inline input (`data-testid="gap-input"`, placeholder `card.gap.hint`, bound to the existing `input` state, same Enter/Check handling) and `after` in place of the big prompt and the separate answer row; in feedback, instead of the from/to swap, show the expected kana and the reveal block (`text` with furigana when `session.settings.furigana`, `translation`); skip the auto-advance timer and the hold for cards with `reveal`. All other cards render and behave as before.
- [ ] **Step 4: Run** `npx playwright test` (all), `npm test`, `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(cloze): draw the gap in the sentence and reveal the snippet`.

### Task 6: Audio on the reveal (safe to cut)

**Files:**
- Modify: `src/app/session.svelte.ts` (`mediaUrl`), `src/mission/Mission.svelte`
- Test: `tests/session-content.test.ts`, `e2e/cloze.spec.ts`

**Interfaces:** Produces `Session.mediaUrl(source: string, mediaId: string): Promise<string | null>` (blob URL via `store.getMedia`, `null` when absent, unavailable or failing; never throws).

- [ ] **Step 1: Write failing tests:** a session on a store holding the sample media (use `addContent` with the sample bundle) returns a `blob:` URL for `kaishi`/`kaishi-a12a8159a8f230039`; an unknown id, a memory-only store and a store whose `getMedia` rejects all return `null`. e2e: after answering the `食べる` card with the bundle imported, the reveal has `data-testid="play-audio"`; with no bundle imported (lexicon only) the button is absent and the card still works.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement** `mediaUrl` (cache URLs per key, revoke on `Session` page unload is not needed) and the reveal button: resolve the URL when the reveal appears, render `play-audio` only if it resolves, play on click, swallow playback errors.
- [ ] **Step 4: Run** `npm test`, `npm run check`, `npx playwright test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(cloze): play the sentence audio on the reveal`.

### Task 7: Real-deck check and closing the ticket

**Files:** Modify `docs/backlog.md`, `docs/progress.html` (`progress-data` only)

- [ ] **Step 1: Real-deck check (not committed).** A temporary test reads `~/kb-out/kaishi.json`, builds `buildAppSource` and `deck('cloze')`, and prints the item count and the left-out reasons grouped; look at ten items by hand (before, gap answer, after). Delete the file; `git status` clean. Expected: well over 1,000 items; left-out reasons only `no example sentence`, `no reading`, `not found`, `ambiguous`, `furigana`.
- [ ] **Step 2: Run** `npm test`, `npm run check`, `npm run build`, `npm run test:mining`, `npm run e2e`; record the counts.
- [ ] **Step 3: Update docs:** Epic F "Word activities" in the backlog with F1 done (row, snapshot, ready table, suggested order: F1 done, F2 then F3, then B, C, D, E) and rows F2 (nouns, kanji to kana, S/M, needs F1) and F3 (adjectives paired with nouns by a curated list, M, needs F1); follow-ups for F1 (one sentence per word; reveal needs furigana in the sentence; words with kanji but no furigana are left out); mirror in `progress-data` (epic F with tickets, `done`, `updated`, `mainAt`, `next` = `F2`, suite counts, followups, a ledger entry). Run `npx vitest run tests/progress-page.test.ts` and open the page.
- [ ] **Step 4: Commit** `docs: record F1 as done`.
