# Lexicon model and file format (L1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. The owner chose **native execution** (executing-plans).

**Goal:** Define the lexicon entity model and JSON file format, with validators that reject bad files with `path: reason` errors, a pure `toQuads` triple view, and good and bad fixtures.

**Architecture:** A new framework-free `src/core/lexicon.ts` holds types, registries (link types, tag namespaces, media types), one `LIMITS` constant, `validateLexicon`, `parseLexicon` and `toQuads`. Shared validator helpers move to `src/core/validate.ts` and are reused. The existing deck, lesson and insight validators get the id charset and `validateDeck` gets an optional `sections` argument, last.

**Tech Stack:** TypeScript, Vitest (`environment: 'node'`, tests in `tests/**/*.test.ts`), Node `fs` to read fixtures.

**Spec:** `docs/superpowers/specs/2026-12-05-lexicon-format-design.md` (read it first; this plan only pins names, signatures and tests).

## Global Constraints

- `src/core/**` must not import Svelte or touch `document`/`window`.
- Tests first: every task starts with a failing test and sees it fail before implementing.
- Errors are `Error('<path>: <reason>')` via the shared `fail(path, why)`; first error wins. Paths start `lexicon.` (e.g. `lexicon.words[3]`).
- Id charset for every id: `/^[a-z0-9][a-z0-9_-]{0,63}$/`.
- Commits: Conventional Commits subject under ~70 chars, no body, no file lists, and the trailer as a second `-m`: `-m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"`.
- Work on branch `l1-lexicon-format`. Never push or deploy; no remote.
- Existing behaviour of slices 1-4 stays: after every task `npm test` is green (183 unit tests plus the new ones).

## Review Focus

Inputs the spec implies but its tables do not exercise; each has a test in the named task.

1. A `__proto__` key in a JSON text (`JSON.parse` makes it an own property) is rejected like any unknown key (Task 2).
2. Media `file` path tricks: `../x.mp3`, `/etc/x`, `a\\b.mp3`, `C:x.mp3`, `a//b.mp3` are rejected (Task 5).
3. An astral-plane kanji (U+20B9F 𠮟, id `kj-20b9f`) validates, and a two-code-point `char` does not (Task 5).
4. The same id used in two entity tables (a word and a sentence both `kaishi-1`) is rejected (Task 2).
5. Empty or odd roots (`""`, `"[]"`, `"null"`, a UTF-8 BOM, `{}`) give `lexicon: …` errors, not a crash (Task 2).

## File structure

- Create `src/core/validate.ts`: `fail`, `isObj`, `nonEmpty`, `strArray`, `ID_RE`, `validId`.
- Modify `src/core/content.ts`: import the helpers from `validate.ts` (Task 1); id rule and `sections` (Tasks 9-10).
- Create `src/core/lexicon.ts`: everything lexicon.
- Create `tests/validate.test.ts`, `tests/lexicon.test.ts` (validators, inline mutations), `tests/lexicon-fixtures.test.ts` (files on disk, `toQuads`).
- Create `tests/fixtures/lexicon/good/{minimal,core-verbs,full,anki-like}.json` and `tests/fixtures/lexicon/bad/*.json`.

---

### Task 1: Shared validator helpers and `validId`

**Files:** Create `src/core/validate.ts`, `tests/validate.test.ts`; Modify `src/core/content.ts:61-69`.

**Interfaces:**
- Produces (all exported from `validate.ts`): `fail(path: string, why: string): never`, `isObj(x: unknown): x is Record<string, unknown>`, `nonEmpty(x: unknown): x is string`, `strArray(x: unknown): x is string[]`, `ID_RE: RegExp`, `validId(x: unknown): x is string`.

- [ ] **Step 1: Failing test** `tests/validate.test.ts`: `validId` accepts `'taberu'`, `'u-verbs'`, `'jm1358280'`, `'a'`, 64 chars; rejects `''`, `'Taberu'`, `'a.b'`, `'a:b'`, `'a\tb'`, `'a b'`, `'-a'`, `'_a'`, 65 chars, `42`, `undefined`.
- [ ] **Step 2: Run** `npx vitest run tests/validate.test.ts` → FAIL (module missing).
- [ ] **Step 3: Create `validate.ts`** with the helpers moved verbatim from `content.ts` plus `ID_RE`/`validId`; in `content.ts` delete the local copies and import from `./validate`.
- [ ] **Step 4: Run** `npm test` → all green (refactor changes no behaviour).
- [ ] **Step 5: Commit** `refactor(core): share validator helpers and id rule`.

### Task 2: Lexicon skeleton, source, limits, entry points

**Files:** Create `src/core/lexicon.ts`, `tests/lexicon.test.ts`, `tests/fixtures/lexicon/good/minimal.json`.

**Interfaces:**
- Produces: `LIMITS` (const object with `fileChars: 16_000_000`, `words: 50_000`, `kanji: 10_000`, `sentences: 100_000`, `media: 100_000`, `links: 500_000`, `credits: 50`, `mediaBytes: 5_000_000`, `mediaTotalBytes: 500_000_000`, `tagsPerEntity: 32`, `title: 120`, `text: 1000`, `gloss: 200`, `glosses: 20`, `alt: 16`, `meanings: 20`, `readings: 20`, `note: 500`, `origin: 100`, `form: 64`), types `Lexicon`, `LexSource`, `Credit`, `LexWord`, `LexKanji`, `LexSentence`, `LexMedia`, `LexLink`, `Tag`, `Segments` (`(readonly [string] | readonly [string, string])[]`), `LexiconContext` (`{ sections?: Record<string, readonly string[]> }`), and
  - `validateLexicon(raw: unknown, ctx?: LexiconContext): Lexicon` — returns a copy where `words`, `kanji`, `sentences`, `media`, `links` are always arrays (absent becomes `[]`).
  - `parseLexicon(text: string, ctx?: LexiconContext): Lexicon`.
- Internal helper for later tasks: `strict(o: Record<string, unknown>, allowed: readonly string[], path: string): void` failing with `` `${path}: unknown key "${k}"` ``.

Tests (inline `lex(over)` builder: `{ format: 'kotoburst-lexicon', version: 1, source: { id: 't', title: 'T', revision: 1, credits: [] }, words: [word('jm1')], ...over }`, `word(id)` = `{ id, reading: 'たべる', glosses: ['to eat'] }`, and `rejects(raw, 'path: reason')` using `toThrow`):
- [ ] **Step 1: Failing tests:**
  - minimal fixture validates; absent tables come back as `[]`.
  - `format` wrong → `lexicon.format: must be "kotoburst-lexicon"`; `version: 2` → `lexicon.version: unsupported 2 (this app reads 1)`.
  - unknown key at top → `lexicon: unknown key "words2"`; `__proto__` via `parseLexicon('{"__proto__":{},…}')` → `unknown key "__proto__"` (Review Focus 1).
  - no entities (all tables empty) → `lexicon: must contain at least one entity`.
  - source: `id` must match `[a-z0-9]{1,24}` (hyphen, uppercase, 25 chars rejected); `jm` and `kj` reserved; `title` empty or > 120; `revision` 0, 1.5, `'1'` rejected; `credits` missing rejected; credit with missing `attribution`, `url: 'http://x'`, duplicate credit ids, 51 credits, unknown key rejected; `source.credits[0].id` bad charset rejected.
  - one id in two tables (word `t-1`, sentence `t-1`) → `lexicon.sentences[0].id: duplicate id "t-1"` (Review Focus 4).
  - `parseLexicon`: `'{'` → `lexicon: not valid JSON`; text longer than `LIMITS.fileChars` → `lexicon: file is too large`, checked before parsing; `''`, `'[]'`, `'null'`, `'﻿{}'` each throw an `Error` whose message starts `lexicon` (Review Focus 5); a table over its count limit (use `LIMITS` temporarily lowered is not possible, so build `words.length === LIMITS.words + 1` minimal words) → `lexicon.words: at most 50000`.
- [ ] **Step 2: Run** `npx vitest run tests/lexicon.test.ts` → FAIL.
- [ ] **Step 3: Implement** the types and `validateLexicon` skeleton in `lexicon.ts`: check root object, `strict` keys, `format`, `version`, source and credits, table-is-array and count limits, per-table id uniqueness across all four tables (one shared `Set`), then call per-entity validators (stubs that only check id charset until Tasks 3-6). `parseLexicon` strips nothing: a BOM makes `JSON.parse` fail, which is the expected `not valid JSON` error.
- [ ] **Step 4: Run** the file → PASS; `npm test` green.
- [ ] **Step 5: Commit** `feat(lexicon): file skeleton, source and limits`.

### Task 3: Tags and meta

**Files:** Modify `src/core/lexicon.ts`, `tests/lexicon.test.ts`.

**Interfaces:**
- Consumes: `strict`, `LIMITS`, source and credit ids from Task 2.
- Produces (internal): `checkTags(raw: unknown, path: string, kind: 'word' | 'kanji' | 'sentence' | 'media', srcIds: ReadonlySet<string>): Tag[]` and `checkMeta(raw: unknown, path: string): Meta`, where `Tag = { t: string; src: string }`, `Meta = { note?: string; origin?: string; rank?: number }`. Every entity validator calls both when the field is present. Registry `TAG_NAMESPACES: Record<string, { value: RegExp; on: readonly Kind[] }>`: `jlpt` `^n[1-5]$` word,kanji; `freq` `^[a-z]+[0-9]{0,2}$` word,kanji; `pos` `^[a-z0-9-]+$` word; `grade` `^([1-9]|10)$` kanji; `x-<name>` any value `^[a-z0-9_-]+$` any kind.

- [ ] **Step 1: Failing tests** (via a word, `tags` / `meta` fields): valid `jlpt:n5`, `pos:vs-i`, `freq:nf03`, `x-mine:foo`; rejects `jlpt:n6`, `jlpt:N5`, `nope:x` (`unknown namespace "nope"`), `jlpt` (no colon), `pos:v1` on a sentence (`pos not allowed on sentence`), `grade:3` on a word, unknown `src` (`src "zz" is not a credit id or the source id`), duplicate `(t, src)`, 33 tags, tag with extra key; meta: accepts `note`, `origin`, `rank: 0`; rejects `rank: -1`, `rank: 1.5`, `note` over 500, `origin` over 100, unknown key `color`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `checkTags`, `checkMeta` and the registry; wire into the word validator stub.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(lexicon): validate tags and meta`.

### Task 4: Words

**Files:** Modify `src/core/lexicon.ts`, `tests/lexicon.test.ts`.

**Interfaces:**
- Consumes: Tasks 2-3; `normalizeAnswer` from `src/core/japanese.ts` for katakana folding.
- Produces: `LexWord = { id; reading; written?; furigana?: Segments; alt?: { written?: string; reading: string }[]; glosses: string[]; tags?: Tag[]; requires?: Record<string, string>; legacyIds?: string[]; meta?: Meta }`. Kana rule `KANA = /^[ぁ-ゖァ-ヺー・ゝゞヽヾ]+$/`. Word id valid iff `/^jm\d+$/` or `<source.id>-<slug>` (slug `[a-z0-9_-]+`, whole id passes `ID_RE`).

- [ ] **Step 1: Failing tests** (path `lexicon.words[i].…`): accepts `jm1358280` and `t-taberu` (source `t`), word with `written: '食べる'`, `furigana: [['食','た'],['べる']]`, `alt`, `legacyIds: ['core:taberu']`, katakana word `バナナ` with `furigana: [['バナナ']]`; rejects: id `Jm1`, `jm`, `jm1.2`, `other-x` (not own prefix), missing `reading`, `reading: 'taberu'` (latin), `reading: 'たべ る'`, `reading: 'ー'`-only is accepted but `'たべる。'` is not, `glosses` missing/empty/21 items/an empty gloss/a gloss of 201 chars, `furigana` without `written`, bases not equal to `written`, segment of 3 items, segment reading not kana, segments' reading joined ≠ `reading` (`furigana: [['食','たん'],['べる']]` for `たべる`), 17 `alt` entries, `alt[0].reading` not kana, duplicate `legacyIds` within the file, `legacyIds: ['taberu']` (no colon) and `['core:Taberu']`, `requires: { conjugation: 'u-verbs' }` accepted without ctx; with `ctx.sections = { conjugation: ['u-verbs'] }`: `requires.conjugation: 'u-verb'` → `lexicon.words[0].requires.conjugation: unknown section "u-verb"`, and `requires: { kanji: 'x' }` → `lexicon.words[0].requires.kanji: unknown activity "kanji"`; unknown key `requries` → `lexicon.words[0]: unknown key "requries"`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the word validator and `ctx.sections` cross-check; `legacyIds` uniqueness spans all words.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(lexicon): validate words`.

### Task 5: Kanji, sentences, media

**Files:** Modify `src/core/lexicon.ts`, `tests/lexicon.test.ts`.

**Interfaces:**
- Produces: `LexKanji = { id; char; meanings: string[]; on?: string[]; kun?: string[]; tags?; meta? }`; `LexSentence = { id; text; reading?; translation?; furigana?: Segments; tags?; meta? }`; `LexMedia = { id; kind: 'audio' | 'image'; mime: string; file: string; bytes: number; tags?; meta? }`. `MEDIA_MIME: Record<'audio'|'image', readonly string[]>` = audio `audio/mpeg`, `audio/ogg`, `audio/mp4`; image `image/webp`, `image/png`, `image/jpeg`. Kanji id must equal `` `kj-${char.codePointAt(0)!.toString(16)}` ``. Sentence and media ids must start `<source.id>-`. `file` rule `/^(?!\/)(?!.*\.\.)(?!.*\/\/)[A-Za-z0-9._/-]{1,200}$/`.

- [ ] **Step 1: Failing tests:** kanji `食`/`kj-98df` accepted; `𠮟`/`kj-20b9f` accepted and `char: '食べ'` or `''` rejected (Review Focus 3); id not matching char rejected (`lexicon.kanji[0].id: must be "kj-98df" for 食`); `meanings` empty/21; `on: ['ショク']` accepted, `on` non-string rejected. Sentence: id without own prefix rejected, `text` missing/empty/1001 chars, `reading` with punctuation accepted, `furigana` bases ≠ `text` rejected, readings must be kana. Media: `kind` bad, `mime` not allowed (`image/svg+xml`, `audio/mpeg` on `kind: 'image'`), `bytes` 0/1.5/5,000,001, total declared over `LIMITS.mediaTotalBytes` (two entries at 5,000,000 cannot reach it, so test the check by a helper that accepts a lowered limit: export `checkMediaTotal(sizes: number[], max: number)` and unit-test it directly), each of `'../x.mp3'`, `'/etc/x'`, `'a\\b.mp3'`, `'C:x.mp3'`, `'a//b.mp3'` rejected and `'audio/s1.mp3'` accepted (Review Focus 2).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the three validators, reusing `checkTags`, `checkMeta` and the furigana checker from Task 4 (extract it as `checkFurigana(raw, path, text)`).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(lexicon): validate kanji, sentences and media`.

### Task 6: Links

**Files:** Modify `src/core/lexicon.ts`, `tests/lexicon.test.ts`.

**Interfaces:**
- Produces: `LexLink = { type: string; from: string; to: string }`; `LINK_TYPES: Record<string, { from: 'word' | 'kanji' | 'sentence'; to: 'word' | 'kanji' | 'sentence' | 'audio' | 'image' }>` with the six types from the spec table. Endpoint resolution (internal `endpointKind(id, lex)`): in the file → its kind (media by `kind`); else `/^jm\d+$/` → word; `/^kj-[0-9a-f]+$/` → kanji; else starts with `<source.id>-` → error; else external, kind unknown, accepted.

- [ ] **Step 1: Failing tests:** each of the six types accepted on a small valid file; unknown type (`lexicon.links[0].type: unknown link type "word-word"`); endpoint kind mismatch (`word-kanji` with a sentence as `to`; `sentence-audio` pointing at an image media); own-prefix endpoint missing (`lexicon.links[0].to: "t-s9" does not exist in this file`); external `jm999` as `from` accepted, `core-verb1` (another source) accepted, `kj-98df` as `to` accepted; bad charset id rejected; duplicate `(type, from, to)`; `word-kanji` where word `written` is `見る` and kanji `食` → `lexicon.links[0]: 食 is not in written form 見る of jm1`, accepted when the char is present or the word has no `written`; 500,001 links rejected by count; unknown key rejected.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** link validation after all tables are validated; build id→kind map once.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(lexicon): validate typed links`.

### Task 7: `toQuads`

**Files:** Modify `src/core/lexicon.ts`, `tests/lexicon.test.ts`.

**Interfaces:**
- Produces: `type QuadObject = string | number | Segments | { written?: string; reading: string }`, `interface Quad { s: string; p: string; o: QuadObject; src: string }`, `toQuads(lex: Lexicon): Quad[]`. Order: words, kanji, sentences, media (each entity: `kind` quad first, then fields in declaration order), then links. Predicates: `kind`; the field name for scalars; one quad per element for `glosses`, `meanings`, `on`, `kun`, `alt`, `legacyIds` (predicate `legacyId`); `tag` with `o` = the `t` string and `src` = the tag's `src`; `requires.<activity>`; `meta.<key>`; `furigana` as one quad with the segments as `o`; links use the link type as `p`. Every non-tag quad has `src = lex.source.id`.

- [ ] **Step 1: Failing test:** for a one-word lexicon (`jm1`, `reading: 'たべる'`, `glosses: ['to eat', 'to have a meal']`, one tag `pos:v1` with `src: 'jmdict'`, `requires: { conjugation: 'ru-verbs' }`, `meta: { rank: 3 }`) and a link `word-sentence` to a sentence `t-s1`, `toQuads` deep-equals the exact list (kind, reading, glosses ×2, tag, requires.conjugation, meta.rank, then the sentence's kind and text, then the link).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `toQuads` (pure, no validation).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(lexicon): flatten a lexicon into quads`.

### Task 8: Fixtures

**Files:** Create `tests/fixtures/lexicon/good/{core-verbs,full,anki-like}.json` (and keep `minimal.json` from Task 2), `tests/fixtures/lexicon/bad/{unknown-key,link-kind,duplicate-id,media-traversal,missing-section}.json`, `tests/lexicon-fixtures.test.ts`.

- [ ] **Step 1: Failing test** reading files with `node:fs`:
  - every `good/*.json` passes `parseLexicon(text, { sections: { conjugation: <bundled section ids> } })` (get ids from `bundledSource.lessons('conjugation')`) and `toQuads` yields no quad with an empty `src`;
  - `bad/*.json` against a table `[file, expected message substring]`: `unknown-key` → `unknown key "requries"`, `link-kind` → `word-kanji`, `duplicate-id` → `duplicate id`, `media-traversal` → `file`, `missing-section` → `unknown section`;
  - **core-verbs cross-check:** for each bundled deck item there is exactly one word with `legacyIds` containing `core:<item.id>`, equal `reading`, `written` equal to `item.kanji` (or absent when `''`), `requires.conjugation === item.requires`, and a derived group from its `pos:` tag (`v1`→ru, `v5*`→u, `vk`/`vs-i`→irr) equal to `item.group`; its source id is `core`;
  - **anki-like:** a source `kaishi` with one word `kaishi-…` and one `jm…` word, a sentence, an audio and an image media, links `word-sentence`, `sentence-audio`, `word-image`, plus one link whose `from` is a `jm…` word not defined in the file.
- [ ] **Step 2: Run** `npx vitest run tests/lexicon-fixtures.test.ts` → FAIL (files missing).
- [ ] **Step 3: Write the fixtures.** `core-verbs`: source `core`, title ending `(illustrative ids, M1 replaces them)`, ids `jm9000001`..`jm9000010` in bundled order, credit `jmdict` (CC BY-SA 4.0), tags `pos:` from the JMdict codes (する `vs-i`, 来る `vk`, 行く `v5k-s`, ある `v5r-i`, 食べる `v1`, 見る `v1`, 飲む `v5m`, 買う `v5u`, 話す `v5s`, 分かる `v5r`) with `src: 'jmdict'`, `furigana` where `written` has kanji.
- [ ] **Step 4: Run** → PASS; `npm test` green.
- [ ] **Step 5: Commit** `test(lexicon): good and bad fixtures, quads and bundled cross-check`.

### Task 9: Id charset on the existing validators

**Files:** Modify `src/core/content.ts` (`validateDeck`, `validateLessons`, `validateInsights`), `tests/content.test.ts`.

**Interfaces:** Consumes `validId` from Task 1. Produces the error `` `${path}.id: must match [a-z0-9][a-z0-9_-]{0,63}` `` wherever an id is checked (`deck.id`, `deck.items[i].id`, `lessons[i].id`, `insights[i].id`).

- [ ] **Step 1: Failing tests** in `tests/content.test.ts`: `validateDeck(deck({ id: 'My Deck' }))`, an item id `'a.b'`, `'a:b'`, `'A'` and `'a\tb'`, a lesson id `'u verbs'`, an insight id `'u:to'` each throw the message above; the existing bundled tests stay as they are.
- [ ] **Step 2: Run** `npx vitest run tests/content.test.ts` → FAIL on the new tests.
- [ ] **Step 3: Replace** the `nonEmpty` id checks with `validId`.
- [ ] **Step 4: Run** `npm test` → PASS (bundled ids and every other test already use valid ids; fix a test id only if one fails, and say so in the commit).
- [ ] **Step 5: Commit** `fix(content): ids must be safe inside card and progress ids`.

### Task 10: `requires` checked against real sections

**Files:** Modify `src/core/content.ts:71` (`validateDeck`), `src/content/bundled.ts`, `tests/content.test.ts`.

**Interfaces:** `validateDeck(d: unknown, sections?: readonly string[]): Deck`; when given, an unknown `requires` fails with `` `deck.items[${i}].requires: unknown section "${v}"` ``.

- [ ] **Step 1: Failing tests:** `validateDeck(deck({ items: [item('a', { requires: 'u-verb' })] }), ['u-verbs'])` throws `deck.items[0].requires: unknown section "u-verb"`; the same call without `sections` passes; bundled test: `bundledSource.deck('conjugation')` still resolves, and a bundled source built with a deck whose item requires a missing section rejects (build the case by calling `validateDeck` with the real lesson ids and a mutated copy of the bundled deck JSON).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the optional argument; in `bundled.ts` the `deck` loader validates the lessons first and passes their ids.
- [ ] **Step 4: Run** `npm test`, `npm run check`, `npm run build` → all pass (check: 0 errors).
- [ ] **Step 5: Commit** `fix(content): a requires typo is caught at load`.

### Task 11: Docs and final verification

**Files:** Modify `docs/backlog.md` (L1 row and the last design note).

- [ ] **Step 1:** In the L1 row mark it done and link the spec; replace the last design note ("The unknown-key policy … settled in L1") with a pointer to the spec; add under L2 and M1 the hand-offs the spec lists (progress v3 and the card-id migration in L2, real JMdict ids for the ten verbs in M1).
- [ ] **Step 2: Verify** `npm test`, `npm run check`, `npm run build` and `npm run e2e`; report exact counts. Do not claim success without the output.
- [ ] **Step 3: Commit** `docs: mark L1 done and record hand-offs`.
- [ ] **Step 4:** Stop. One Opus review of the whole branch, one fix pass; merge to `main` locally only when the owner says so.
