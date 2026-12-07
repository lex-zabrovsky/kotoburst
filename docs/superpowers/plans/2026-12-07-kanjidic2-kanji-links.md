# KANJIDIC2 and kanji links (M2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. The kick-off prompt names native execution, so this plan runs with `superpowers:executing-plans`.

**Goal:** Ship a bundled `kanji` lexicon (the 86 kanji of the core verbs, from KANJIDIC2) and `word-kanji` links in `core.json`, loaded by the app and queryable through the index.

**Architecture:** `build_core.py` derives `word-kanji` links from each word's `written` form (no KANJIDIC2 needed). A new single-file script `scripts/kanjidic/build_kanji.py` reads `core.json` for the kanji set and a KANJIDIC2 dump for the facts. `bundled.ts` loads `kanji.json` as a second bundled lexicon; `buildAppSource` puts it after `core` and skips it with a warning if it is invalid.

**Tech Stack:** Python 3 standard library (`python3 -I`, `unittest`), TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-kanjidic2-kanji-links-design.md`

## Global Constraints

- Branch `m2-kanjidic2`, created from `main` before Task 1. Never push or deploy.
- Tests first, each watched failing. `src/core/**` stays free of Svelte and `document`/`window`.
- Commit subjects: Conventional Commits, imperative, under about 70 characters, no body unless the why is non-obvious. End each message with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Scripts: standard library only, single file, run as `python3 -I`, write nothing but `--out`, error prefix `build_kanji:`, exit code 1 on failure, atomic write (temp file then `os.replace`), `--out` inside the dump's directory refused.
- KANJIDIC2 dump (database `2026-341`): `/tmp/kb-kanjidic.IpBOMa/kanjidic2.xml`. JMdict dump (2026-12-06): `/tmp/kb-jmdict.aXw3bI/JMdict_e`. Never copy either into the repo.
- Kanji set: characters U+4E00-U+9FFF in the `written` forms of `core.json`. Kanji id `kj-<lowercase hex>`, no padding (食 is `kj-98df`).
- Tags: `grade:<n>` and `freq:kd<n>` with `kd<n>` = `ceil(rank/500)`, ranks 1-2500 only, `src: "kanjidic2"`. No `jlpt`.
- `kanji.json` source: id `kanji`, title `kotoburst kanji (KANJIDIC2 <database_version>)`, revision 1, one credit `{id: 'kanjidic2', name: 'KANJIDIC2', licence: 'CC BY-SA 4.0', attribution: 'Kanji data from KANJIDIC2, (c) the Electronic Dictionary Research and Development Group.', url: 'https://www.edrdg.org/wiki/index.php/KANJIDIC_Project'}`.
- Meanings are the English `meaning` elements (no `m_lang`). `on` is `ja_on`, `kun` is `ja_kun`, both as given. More than 20 meanings or readings fails the run naming the character.
- The conjugation deck (ids, order, stages) and all card ids must not change.

## Review Focus

1. A kanji in `written` that the dump lacks: the run fails naming the character and leaves no file (Task 3).
2. A hostile dump (DOCTYPE with entities, a bomb, an external entity, a doctype or entity in the body, a fake `<kanjidic2>` inside the DTD comments): refused, nothing expands (Task 2).
3. A word whose `written` repeats a kanji or holds kana, `ー`, or `々`: one link per distinct kanji, none for the rest (Task 1).
4. A kanji with no `freq`, no `grade`, or no `kun`: the tag or list is omitted, never empty or `None`; a rank outside 1-2500 fails (Task 3).
5. `kanji.json` missing or corrupt at runtime: the app still builds the same conjugation deck and shows a warning (Task 5).

---

### Task 1: `word-kanji` links from `build_core.py`

**Files:**
- Modify: `scripts/jmdict/build_core.py` (`build_lexicon`, new `build_links`)
- Test: `scripts/jmdict/test_build_core.py` (new class `Links`)

**Interfaces:**
- Produces: `build_links(words: list[dict]) -> list[dict]`, each `{'type': 'word-kanji', 'from': <word id>, 'to': 'kj-<hex>'}`. `build_lexicon` adds `'links'` after `'words'` only when the list is non-empty.

- [ ] **Step 1: Write the failing tests** in class `Links`:
  - `[{'id':'jm1','written':'食べる'}, {'id':'jm2','written':'飲み食い'}, {'id':'jm3'}]` gives exactly `[{'type':'word-kanji','from':'jm1','to':'kj-98df'}, {'type':'word-kanji','from':'jm2','to':'kj-98f2'}, {'type':'word-kanji','from':'jm2','to':'kj-98df'}]` (word order, then order of appearance).
  - `written` `'食べる食'` gives one link; `'々ー食'` gives only `kj-98df`.
  - `build_lexicon(ITEMS, …)` has `lex['links'] == [{'type':'word-kanji','from':'jm1358280','to':'kj-98df'}]`; `build_lexicon(ITEMS[:2], …)` has no `'links'` key.
- [ ] **Step 2: Run** `npm run test:mining`. Expected: the new tests FAIL (`build_links` missing).
- [ ] **Step 3: Implement** `build_links` (a kanji is a character in `一`-`鿿`; dedupe per word with `dict.fromkeys`) and wire it into `build_lexicon`.
- [ ] **Step 4: Run** `npm run test:mining`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(jmdict): link each verb to the kanji in its written form`.

### Task 2: KANJIDIC2 reader and its safety rules

**Files:**
- Create: `scripts/kanjidic/build_kanji.py` (reader only), `scripts/kanjidic/fixtures/fragment.xml`, `scripts/kanjidic/test_build_kanji.py`

**Interfaces:**
- Produces: `read_kanji(path: str, wanted: set[str]) -> tuple[dict[str, ET.Element], dict[str, str]]`. The dict maps each wanted character found to its `<character>` element; the header dict has `database_version` and `date_of_creation`. Raises `ValueError` for everything refused. Accepts a gzip copy.

- [ ] **Step 1: Create the fixture** `fragment.xml`: the real header (`database_version` `2026-341`, `date_of_creation` `2026-12-07`), a shortened `<!DOCTYPE kanjidic2 [ … ]>` (one comment, one `<!ELEMENT>` line, no `<!ENTITY`), and the verbatim `<character>` elements of 食, 飲, 行, 生 from the dump (keep their French and Spanish meanings).
- [ ] **Step 2: Write the failing tests** in `test_build_kanji.py` (load the script with `importlib` as `test_build_core.py` does): only wanted characters returned; header values `2026-341` and `2026-12-07`; a gzip copy reads the same; an absent character is simply absent; each of these raises `ValueError` and expands nothing: an `<!ENTITY>` in the DTD, an external `SYSTEM` entity, a billion-laughs DTD used in the body, a `<!DOCTYPE` or `<!ENTITY` after the root, a DTD comment containing `<kanjidic2>` before a real entity declaration, no `<kanjidic2>` at all, a missing header field.
- [ ] **Step 3: Run** `python3 -B -I -m unittest discover -s scripts/kanjidic -p "test_*.py"`. Expected: FAIL (module missing).
- [ ] **Step 4: Implement** `read_kanji`: decode UTF-8 (gunzip if magic bytes), split at the first `<kanjidic2>`, refuse `<!ENTITY` in the prefix and `<!DOCTYPE`/`<!ENTITY` in the body, parse **only the body** with `ET.iterparse` (the DTD is never given to the parser; `ParseError` becomes `ValueError`), drop each `<character>` from the root as it ends (as `build_core.py` does).
- [ ] **Step 5: Run** the same command. Expected: all pass.
- [ ] **Step 6: Commit** `feat(kanjidic): read KANJIDIC2 without ever parsing its DTD`.

### Task 3: kanji entities, lexicon and command line

**Files:**
- Modify: `scripts/kanjidic/build_kanji.py`, `scripts/kanjidic/test_build_kanji.py`, `package.json` (`test:mining` runs both directories: `jmdict` then `kanjidic`, joined with `&&`)

**Interfaces:**
- Consumes: `read_kanji` (Task 2).
- Produces: `core_kanji(core_path: str) -> list[str]` (sorted distinct kanji of `words[].written`, `ValueError` if none); `freq_tag(rank: int) -> str`; `build_kanji(char: str, element: ET.Element) -> dict` (keys in order `id`, `char`, `meanings`, `on`, `kun`, `tags`; empty `on`, `kun`, `tags` omitted); `build_lexicon(chars, elements, header, revision) -> dict` (`format`, `version`, `source`, `kanji`, sorted by codepoint); `main(argv) -> int` with `--kanjidic`, `--core`, `--out`, `--revision` (default 1).

- [ ] **Step 1: Write the failing tests**:
  - `freq_tag`: 1→`kd1`, 500→`kd1`, 501→`kd2`, 1000→`kd2`, 1001→`kd3`, 2500→`kd5`; 0, 2501, -1 raise `ValueError`.
  - `build_kanji('食', …)`: `id 'kj-98df'`, `meanings ['eat','food']`, `on ['ショク','ジキ']`, `kun` starts `['く.う','く.らう','た.べる','は.む']`, `tags [{'t':'grade:2','src':'kanjidic2'},{'t':'freq:kd1','src':'kanjidic2'}]`. 行 has exactly its 8 English meanings; 飲 gets `freq:kd2` and `grade:3`; 生 gets `kd1` and `grade:1`.
  - An element built from a string with no `freq`, `grade` or `ja_kun`: no `tags`, no `kun` key. An element with 21 meanings (and one with 21 `ja_kun`) raises `ValueError` containing the character.
  - `build_lexicon` for the four fixture kanji: `source == {'id':'kanji','title':'kotoburst kanji (KANJIDIC2 2026-341)','revision':1,'credits':[CREDIT]}` and ids in the order `kj-751f, kj-884c, kj-98df, kj-98f2`.
  - `main` with a temp `core.json` (`{"words":[{"written":"食べる"},{"written":"飲む"},{"written":"行く"},{"written":"生まれる"}]}`): exit 0, deterministic bytes on a second run, ends with a newline, non-escaped `食`. A core with an extra word written `'鬱'`: exit 1, stderr names `鬱`, no file left, a previous output kept. `--out` inside the fixture directory: refused.
- [ ] **Step 2: Run** the kanjidic test command. Expected: new tests FAIL.
- [ ] **Step 3: Implement** the functions above and `main`, mirroring `build_core.py` (`_inside`, `tempfile.mkstemp`, `os.replace`, `json.dump(..., ensure_ascii=False, indent=2)`, trailing newline, errors printed as `build_kanji: <message>`).
- [ ] **Step 4: Update** the `test:mining` script in `package.json`, then run `npm run test:mining`. Expected: all pass (39 old tests plus the new ones).
- [ ] **Step 5: Commit** `feat(kanjidic): build the kanji lexicon from KANJIDIC2`.

### Task 4: generate the data and pin it

**Files:**
- Create: `tests/kanji-lexicon.test.ts`, `content/lexicon/kanji.json` (generated)
- Modify: `content/lexicon/core.json` (generated), `tests/core-lexicon.test.ts`

**Interfaces:**
- Consumes: both scripts; `parseLexicon`, `buildIndex` (`index.linksFrom`, `index.tags`, `index.unresolved`).
- Produces: `content/lexicon/kanji.json` (86 kanji, revision 1) and `core.json` at revision 2 with `links`.

- [ ] **Step 1: Write the failing tests** in `tests/kanji-lexicon.test.ts` (parse both files; core with the bundled section ids as `core-lexicon.test.ts` does):
  - `kanji.json` passes `parseLexicon`; `source.id` is `kanji`, `revision` 1; 86 kanji; every tag has `src` `kanjidic2`; every kanji has `grade:` and a `freq:kd[1-5]` tag.
  - `core.json` has `source.revision` 2. The set of link targets equals the set of kanji ids, and each verb with a `written` form links to every distinct kanji in it (compute from `written`).
  - `buildIndex([core, kanji]).unresolved` is `[]`; `linksFrom('word-kanji','jm1358280')` is `['kj-98df']`; `tags('kj-98df','grade')` is `['grade:2']` and `tags('kj-98df','freq')` is `['freq:kd1']`; 飲 (`kj-98f2`) gives `grade:3` and `freq:kd2`.
- [ ] **Step 2: Run** `npx vitest run tests/kanji-lexicon.test.ts`. Expected: FAIL (file missing, revision 1).
- [ ] **Step 3: Regenerate `core.json`** with `python3 -I scripts/jmdict/build_core.py --jmdict /tmp/kb-jmdict.aXw3bI/JMdict_e --list content/lexicon/core-verbs.list.json --out content/lexicon/core.json --revision 2`. Run `git diff content/lexicon/core.json`. Expected: the only changed lines are `"revision"` and the added `links` array. If anything else changed, stop and report.
- [ ] **Step 4: Generate `kanji.json`** with `python3 -I scripts/kanjidic/build_kanji.py --kanjidic /tmp/kb-kanjidic.IpBOMa/kanjidic2.xml --core content/lexicon/core.json --out content/lexicon/kanji.json`. Run it twice and compare `shasum`. Expected: identical, 86 kanji.
- [ ] **Step 5: Run** `npx vitest run`. Expected: all pass (fix `core-lexicon.test.ts` only where it asserts `revision` 1).
- [ ] **Step 6: Commit** `feat(lexicon): add kanji.json and word-kanji links to core.json`.

### Task 5: load the kanji lexicon in the app

**Files:**
- Modify: `src/content/bundled.ts`, `src/content/app-source.ts`, `tests/app-source.test.ts`

**Interfaces:**
- Produces: `bundledKanjiLexicon(): Promise<Lexicon>` (parses `content/lexicon/kanji.json?raw`, no section context); `buildAppSource` option `kanji?: Lexicon | (() => Promise<Lexicon>)`, default `bundledKanjiLexicon`. Lexicons load as `[core, kanji, ...stored]`. A loader that throws becomes `{ id: 'kanji', reason: <message> }` appended to `skipped`; core is untouched.

- [ ] **Step 1: Write the failing tests** in `tests/app-source.test.ts`:
  - default `buildAppSource()` has `warnings()` equal to `[]` (so no link is unresolved) and the same deck item ids and stages as `buildAppSource({ kanji: async () => { throw new Error('x') } })`.
  - the failing loader gives a source whose `warnings()` contains `'kanji: x'` and whose deck still has 100 items.
  - with the failing loader, `warnings()` also lists `word-kanji` links as unresolved (the targets are no longer loaded).
- [ ] **Step 2: Run** `npx vitest run tests/app-source.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both changes as specified in Interfaces.
- [ ] **Step 4: Run** `npx vitest run` and `npm run check`. Expected: all pass, 0 type errors.
- [ ] **Step 5: Commit** `feat(app): load the bundled kanji lexicon next to core`.

### Task 6: reserve the `kanji` source id

**Files:**
- Modify: `src/core/store.ts:46`, `tests/lexicon-store.test.ts`

- [ ] **Step 1: Write the failing test** next to "a bundled source id is refused": `await expect(s.put(text({ id: 'kanji' }))).rejects.toThrow(/kanji.*bundled/)`.
- [ ] **Step 2: Run** `npx vitest run tests/lexicon-store.test.ts`. Expected: FAIL.
- [ ] **Step 3: Change** the default `reserved` from `['core']` to `['core', 'kanji']` and update the doc comment on line 25.
- [ ] **Step 4: Run** `npx vitest run`. Expected: all pass.
- [ ] **Step 5: Commit** `fix(store): refuse imports that claim the bundled kanji id`.

### Task 7: credits, backlog, tracker and kick-offs

**Files:**
- Modify: `docs/credits.md`, `docs/backlog.md`, `docs/progress.html` (the `progress-data` block only), `docs/kickoff-prompts.md`

- [ ] **Step 1: `docs/credits.md`:** add a `## KANJIDIC2` section in the JMdict section's form (what, licence link, file `kanjidic2.xml.gz` from `https://www.edrdg.org/kanjidic/kanjidic2.xml.gz`, `database_version` 2026-341 created 2026-12-07, the attribution string from Global Constraints, what was derived: meanings, on and kun readings, `grade`, banded `freq`, for the 86 kanji of the core verbs; `jlpt` not used and why; where it lives: `content/lexicon/kanji.json`, adapted data under CC BY-SA 4.0; the rebuild command). Remove the KANJIDIC2 line from "Not used". In the JMdict section add that `core.json` also carries `word-kanji` links derived from the written forms.
- [ ] **Step 2: `docs/backlog.md`:** mark the M2 row **Done** (branch `m2-kanjidic2`, spec path, code `scripts/kanjidic/build_kanji.py`, files, the four owner decisions, `kanji` reserved); update the snapshot figures (run `npx vitest run` and `npm run test:mining` for the counts), the epic table (M2 done; M4 ready), the "Done:/Next:" line, mark R-M1c-2 resolved, add the KANJIDIC2 dump to the owner questions (it lives only in `/tmp`; rebuild needs a fresh download), and add to follow-ups: kanji `kun` notation shown raw; a kanji over 20 readings fails the run; kanji `freq` unused until C or `needs`.
- [ ] **Step 3: `docs/progress.html`:** edit only the `progress-data` block in the same commit: `updated`, `mainAt` (`the M2 merge`), `next` (`I1`), `suite` values, `M2` `"done": true`, a ledger entry for M2, the KANJIDIC2 line in `questions`, and a follow-up count for M2.
- [ ] **Step 4: `docs/kickoff-prompts.md`:** drop the M2 block and its intro mention ("The prompts for M4 and I1 are written"), add `2026-12-07-kanjidic2-kanji-links-design.md` to "State of the repo", and re-check that the M4 and I1 prompts' "Where we are" still match `main`.
- [ ] **Step 5: Verify** `npx vitest run` (7 tests check the progress page) passes; open `docs/progress.html` in headless Chrome in both themes and look at the epics and delivered sections; run `npm run build`, `npm run check` and `npm run e2e`. Expected: all green, 46 e2e tests.
- [ ] **Step 6: Commit** `docs: record M2 in the backlog, credits and tracker`.

### Task 8: whole-branch review

- [ ] **Step 1:** One Opus reviewer reads the whole branch against the spec (Fable 5.2 is unavailable). Re-grade its findings by effect on a user; fix the real ones in one pass, list the minors in the backlog follow-ups.
- [ ] **Step 2:** Report the branch state. Merge to `main` only when the owner says so.
