# JMdict pipeline for verbs (M1) and licence record (M3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An offline script that turns JMdict plus a curated 100-verb list into `content/lexicon/core.json` (L1 format, real `jm<ent_seq>` ids), with the licence record.

**Architecture:** One stdlib-only Python file (`scripts/jmdict/build_core.py`, run as `python3 -I`, paths as arguments) reads the dump safely, builds words from the first sense of each pinned entry, and writes a deterministic file. Python tests cover the script on a small JMdict fragment; a vitest test validates the committed output with `parseLexicon` and the conjugation rules.

**Tech Stack:** Python 3 stdlib (`xml.etree`, `gzip`, `json`, `unittest`), vitest, existing `src/core/lexicon.ts`.

**Spec:** `docs/superpowers/specs/2026-12-06-jmdict-verbs-design.md` (and `2026-12-05-lexicon-format-design.md`).

## Global Constraints

- The JMdict dump stays outside the repo (a new empty directory, e.g. `/tmp/kb-jmdict.aXw3bI/`, already downloaded: `JMdict_e.gz`, created 2026-12-06); never commit it or any derived copy of it.
- Python always runs as `python3 -I`; **`-I` puts neither the script directory nor the cwd on `sys.path`**, so the script is one self-contained file and tests load it with `importlib.util.spec_from_file_location`. Stdlib only. Paths come from arguments.
- Output `content/lexicon/core.json`: UTF-8, 2-space indent, `ensure_ascii=False`, fixed key order, trailing newline, byte-identical for identical inputs.
- Every tag has `src: "jmdict"`; credit id `jmdict`; no `jlpt:` tags.
- Group mapping: `v1`/`v1-s` -> ru, `v5` except `v5aru`/`v5uru` -> u, `vk`/`vs-i` -> irr; `requires.conjugation`: ru -> `ru-verbs`, u -> `u-verbs`, irr -> `irregulars`.
- `src/core/**` untouched. Tests first. Commits: one unit each, Conventional Commits subject under ~70 chars, no body, trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never push.

## Review Focus

- A hostile entity declaration in the DTD (expansion bomb, external entity) must not expand or fetch anything (Task 1).
- A pinned id whose headword or reading no longer matches fails the run naming the entry (Task 2).
- An entry whose first sense mixes groups, has no verb code, or is `v5aru` fails, never ships (Task 2).
- Furigana that cannot be aligned fails instead of guessing a reading (Task 3).
- `--out` inside the dump's directory is refused; a failed run leaves no partial output (Task 4).
- A mis-written `masu` or mis-grouped verb is caught by the vitest cross-check, not by the learner (Task 5).

---

### Task 1: Read the dump safely

**Files:**
- Create: `scripts/jmdict/build_core.py`, `scripts/jmdict/test_build_core.py`, `scripts/jmdict/fixtures/fragment.xml`
- Modify: `package.json` (script `test:mining`: `python3 -I -m unittest discover -s scripts/jmdict -p "test_*.py"`)

**Interfaces:**
- Produces in `build_core.py`: `read_entries(path: str, ids: set[int]) -> tuple[dict[int, xml.etree.ElementTree.Element], str]` returning the requested `<entry>` elements by `ent_seq` and the dump date (`YYYY-MM-DD`, from the `<!-- JMdict created: ... -->` comment); `.gz` or plain XML. Entity references in the result read as their code (`&v1;` -> text `v1`).

- [ ] **Step 1: Failing tests** in `test_build_core.py` (a `load()` helper imports the script by path). `fragment.xml` is real-shaped JMdict: the DTD entity header (`<!ENTITY v1 "Ichidan verb">`, `v5k-s`, `v5r-i`, `vk`, `vs-i`, `vt`, `vi`, `uk`, `v5aru`), the created comment `2026-12-06`, and entries 食べる 1358280, 行く 1578850, ある 1296400, 来る 1547720, する 1157170, a decoy second 食べる-homograph with another id. Tests: `read_entries(path, {1358280})` returns exactly that entry and its first sense `pos` texts are `['v1', 'vt']`; the date is `'2026-12-06'`; a gzip copy of the fragment (written to a temp dir in the test) reads the same; an unrequested entry is absent; a fragment whose DTD declares `<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;...">` and an external `<!ENTITY x SYSTEM "file:///etc/passwd">` referenced from an entry yields either a clean `ValueError` or text without the expansion/file content (assert `'root:' not in` any text and the run finishes quickly).
- [ ] **Step 2: Run** `npm run test:mining`; expect FAIL (module/function missing).
- [ ] **Step 3: Implement `read_entries`.** Read the file as text, rewrite only the DTD prefix (up to the first `]>`) so each `<!ENTITY name "...">` becomes `<!ENTITY name "name">`, drop any `SYSTEM`/`PUBLIC` entity declarations (raise `ValueError`), stream with `iterparse(io.BytesIO(...))`, keep requested entries, `clear()` the rest.
- [ ] **Step 4: Run** `npm run test:mining`; expect PASS.
- [ ] **Step 5: Commit** `feat(mining): read JMdict entries with tag codes kept`.

### Task 2: Build one word from an entry

**Files:** Modify `scripts/jmdict/build_core.py`, `scripts/jmdict/test_build_core.py`.

**Interfaces:**
- Produces: `GROUP_REQUIRES = {'ru': 'ru-verbs', 'u': 'u-verbs', 'irr': 'irregulars'}`; `group_of(codes: list[str]) -> str` (`'ru'|'u'|'irr'`, raises `ValueError` for none, `v5aru`/`v5uru`, or disagreement); `build_word(entry: Element, item: dict) -> dict` where `item` is a list entry `{id, headword, reading, written?, masu, legacy?}` and the result is an L1 word dict (`id`, `reading`, `written?`, `furigana?` left to Task 3, `glosses`, `tags`, `requires`, `legacyIds?`).

- [ ] **Step 1: Failing tests** with the fragment: 食べる gives id `jm1358280`, glosses `['to eat']`, tags `pos:v1`, `pos:vt`, `freq:ichi1`, `freq:news2`, `freq:nf25` (each `{'t':..., 'src':'jmdict'}`, in that order, no duplicates), `requires == {'conjugation': 'ru-verbs'}`, `legacyIds == ['core:taberu']` when `legacy: 'taberu'`; 行く is `u`, ある is `u` (`v5r-i`), 来る `irr`, する `irr` and no `written` when the item has none; `group_of` raises for `['v5aru']`, `['n']`, `['v1','v5u']`, `[]`; an item whose `headword` is not a kanji form of the entry (or whose `reading` is not one of its readings) raises `ValueError` naming the id; a first sense with a gloss over 200 characters or more than 20 glosses raises.
- [ ] **Step 2: Run** `npm run test:mining`; expect FAIL.
- [ ] **Step 3: Implement.** `freq:` markers are the `ke_pri` of the kanji element equal to `headword` plus the `re_pri` of the reading element equal to `reading`, first occurrence order; `pos:` from the first sense's `pos` texts; the pin check accepts a kana-only `headword` equal to `reading`.
- [ ] **Step 4: Run**; expect PASS.
- [ ] **Step 5: Commit** `feat(mining): build a lexicon word from a JMdict entry`.

### Task 3: Furigana alignment

**Files:** Modify `scripts/jmdict/build_core.py`, `scripts/jmdict/test_build_core.py`.

**Interfaces:**
- Produces: `align_furigana(written: str, reading: str) -> list[list[str]]` (segments `[base]` or `[base, reading]`); raises `ValueError` when no consistent alignment exists. `build_word` sets `furigana` whenever `written` is present.

- [ ] **Step 1: Failing tests:** `('食べる','たべる')` -> `[['食','た'],['べる']]`; `('分かる','わかる')` -> `[['分','わ'],['かる']]`; `('思い出す','おもいだす')` -> `[['思','おも'],['い'],['出','だ'],['す']]`; `('来る','くる')` -> `[['来','く'],['る']]`; `('行く','いく')` -> `[['行','い'],['く']]`; all-kana `('ある','ある')` is not called (no `written`); a mismatch (`('食べる','のむ')`) raises; the segments' reading parts joined with the kana-run bases equal `reading` for every case above.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** by splitting `written` into kanji runs and kana runs (`々` and `ヶ` count as kanji), requiring each kana run to occur in `reading` in order (leftmost match that leaves a non-empty reading for the next kanji run, backtracking when needed).
- [ ] **Step 4: Run**; expect PASS.
- [ ] **Step 5: Commit** `feat(mining): align furigana from written form and reading`.

### Task 4: Assemble the file and the CLI

**Files:** Modify `scripts/jmdict/build_core.py`, `scripts/jmdict/test_build_core.py`.

**Interfaces:**
- Produces: `build_lexicon(items: list[dict], entries: dict[int, Element], date: str, revision: int) -> dict` and `main(argv: list[str]) -> int` (`--jmdict`, `--list`, `--out`, `--revision`, default 1); `if __name__ == '__main__': sys.exit(main(sys.argv[1:]))`.

- [ ] **Step 1: Failing tests:** `build_lexicon` returns `format 'kotoburst-lexicon'`, `version 1`, source `{id 'core', title 'kotoburst core verbs (JMdict 2026-12-06)', revision, credits [jmdict]}` where the credit is `{id 'jmdict', name 'JMdict', licence 'CC BY-SA 4.0', attribution 'Dictionary data from JMdict, (c) the Electronic Dictionary Research and Development Group.', url 'https://www.edrdg.org/jmdict/j_jmdict.html'}`; each word has `meta.rank` equal to its list position; `words` is in list order. `main` on the fragment and a three-item list writes the file; running twice gives byte-identical output; the output ends with a newline and uses non-ASCII text unescaped; `--out` inside the directory of `--jmdict` returns non-zero and writes nothing; a failing item (bad pin) returns non-zero and leaves no file at `--out` (write to a temp file in the output directory and rename on success); a list entry whose id is absent from the dump fails naming it; duplicate ids in the list fail.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** as specified; exit codes 0 / 1 with the message on stderr.
- [ ] **Step 4: Run** `npm run test:mining`; expect PASS.
- [ ] **Step 5: Commit** `feat(mining): write the core lexicon from a JMdict dump and a list`.

### Task 5: The real list and `core.json`

**Files:**
- Create: `content/lexicon/core-verbs.list.json`, `content/lexicon/core.json` (generated), `tests/core-lexicon.test.ts`
- Modify: `tests/fixtures/lexicon/good/core-verbs.json` (title only)

**Interfaces:**
- Consumes: `conjugationItems`, `buildIndex`, `parseLexicon`, `conjugate`, `bundledSource`.

- [ ] **Step 1: Failing test** `tests/core-lexicon.test.ts`: reads both files; `parseLexicon(text, { sections: { conjugation: <bundled lesson ids> } })` passes; exactly 100 words, unique ids all matching `jm\d+`; the first ten words' `legacyIds` are `core:suru, core:kuru, core:iku, core:aru, core:taberu, core:miru, core:nomu, core:kau, core:hanasu, core:wakaru` and their reading, `written` (absent when the bundled `kanji` is empty), group (via `conjugationItems`) and `requires` equal the bundled deck item at the same position; `conjugationItems(buildIndex([lex]), sections).leftOut` is `[]`; for every list entry, `conjugate(item, 'pos')` equals its `masu`; list and lexicon have the same ids in the same order; every tag `src` is a credit id and every credit is used by at least one tag; `source.id` is `core`.
- [ ] **Step 2: Run** `npx vitest run tests/core-lexicon.test.ts`; expect FAIL (files missing).
- [ ] **Step 3: Write the list and generate.** `core-verbs.list.json` has the ten bundled verbs first (ids 1157170, 1547720, 1578850, 1296400, 1358280, 1259290, 1169870, 1473740, 1562350, 1606560; `written` exactly the bundled `kanji`, absent for する and ある; `legacy` the bundled item id), then the 90 verbs of the spec in its order, each with its resolved id (look the ids up once with a throwaway script outside the repo against the dump; the build then verifies every pin), `written` the kanji form (absent for いる, くれる, もらう) and a hand-written `masu`. Generate with `python3 -I scripts/jmdict/build_core.py --jmdict /tmp/kb-jmdict.aXw3bI/JMdict_e.gz --list content/lexicon/core-verbs.list.json --out content/lexicon/core.json`. Retitle the L1 fixture to "kotoburst core verbs (test fixture with placeholder ids; real data is content/lexicon/core.json)".
- [ ] **Step 4: Run** `npm test && npm run test:mining && npm run check`; expect all pass, 0 type errors.
- [ ] **Step 5: Commit** two commits: `feat(content): add the curated verb list and generated core lexicon`, then (the fixture title) `docs(fixtures): say the L1 core-verbs fixture uses placeholder ids`.

### Task 6: Licence record, backlog, verification

**Files:** Create `docs/credits.md`; modify `docs/backlog.md`, the M1 spec status line.

- [ ] **Step 1:** Write `docs/credits.md` as the spec's M3 section describes: JMdict and the EDRDG licence (CC BY-SA 4.0, link), the exact attribution string the lexicon carries, dump file and date (`JMdict_e.gz`, 2026-12-06), what was derived, that `content/lexicon/core.json` is adapted JMdict data under CC BY-SA 4.0 while app code is separate, and what is not used (KANJIDIC2, community JLPT lists, UniDic).
- [ ] **Step 2:** `docs/backlog.md`: M1 and M3 rows **Done** (branch, spec, `scripts/jmdict/build_core.py`, the list, `content/lexicon/core.json`); B1 note unchanged; add a row "Credits screen (in-app attribution), after L2b"; set the M1 spec status to approved and built.
- [ ] **Step 3: Run** `npm test && npm run test:mining && npm run check && npm run build && npm run e2e`; expect all green (e2e 45).
- [ ] **Step 4: Commit** `docs: record JMdict credits and mark M1 and M3 done`.

## After the tasks

One Opus review of the whole branch (`git diff main...m1-jmdict-verbs`), one fix pass, then wait for the owner before merging to `main` locally. Never push.
