# JMdict pipeline for verbs (M1) and the licence record (M3): design

Status: approved and built (branch `m1-jmdict-verbs`). Date: 2026-12-06. Tickets: M1 and M3 in `docs/backlog.md` (one branch, `m1-jmdict-verbs`; **[call]** M3 is a docs file and travels with the data it describes). Builds on `2026-12-05-lexicon-format-design.md`.
Items marked **[call]** are the writer's decisions, not agreed in conversation. Everything else was stated or approved by the owner.

## Intent and why

The bundled deck has ten verbs with invented ids. The lexicon format wants real JMdict entry ids, so one word from two sources shares one progress record, and the base should grow to about a hundred beginner verbs, all mined from open data by a script in the repo, not in the app. M1 produces that data and the script; the app does not read it yet (the switch is L2b).

## Decided with the owner

- **The 100 verbs are a curated headword list kept in the repo** (option B), not a JMdict ranking. Reason found in the data: ranking JMdict by its priority markers gives a news vocabulary (比べる, 迫る, 勝る, 盛り込む, 殴る near the top; 食べる at `nf25`; 行く and する with no `nf` marker at all). Against an N5 list written from memory, only 11 to 13 of about 87 landed in the top 100 under any priority scoring I tried. JMdict supplies every fact about each verb; the list only says which verbs, in what order.
- No `jlpt:` tags (no recorded source for them), no community list (no licence to check).

## Goals

1. An offline script that turns a JMdict dump plus the curated list into a lexicon file in the L1 format that passes `parseLexicon(text, { sections })`.
2. Real ids: `jm<ent_seq>` for all 100; the ten opening verbs keep `legacyIds: ["core:<id>"]` and the same `requires.conjugation` sections.
3. Every tag has `src: "jmdict"` and a matching credit, so the licence travels with the data.
4. A reviewable, reproducible result: same inputs give a byte-identical file; a drifted JMdict (a pinned id whose headword or reading changed) fails loudly instead of shipping the wrong word.
5. Group agrees with the existing conjugation rules for every verb, exceptions included (行く `v5k-s`, ある `v5r-i`).

## Non-goals and anti-goals

Storage and the switch (L2, L2b), sequencing (L3), kanji (M2), Anki (I). Not a general JMdict importer: verbs only, from a list. Anti-goals: a raw dump committed; a script that trusts its input; a silent skip (every list entry must produce a word or the run fails).

## Constraints

- **Untrusted data.** The dump is downloaded into its own new, empty directory outside the repo and never committed. Scripts live in `scripts/jmdict/`, take paths as arguments (`--jmdict`, `--list`, `--out`) and run as `python3 -I`. Standard library only (`xml.etree`, `gzip`, `json`, `unittest`).
- `src/core/**` untouched. The validator is the diagnostic: a file that fails `parseLexicon` is a bug in the script.
- Tests first: the script has `unittest` tests on a small hand-made JMdict fragment; the output has a vitest test.

## Approaches

| | Shape | Trade-off |
|---|---|---|
| **A (chosen)** | Python, stdlib only, `python3 -I`; vitest validates the committed output | No new dependency; `xml.etree` reads JMdict directly. The validator is TypeScript, so the validity check runs in vitest on the committed file rather than inside the script. |
| B | TypeScript in the repo, validator reused | The repo has no XML parser: a new dependency or a hand-rolled parser of untrusted XML. |

## The list

`content/lexicon/core-verbs.list.json`: an array, in learning order, of
`{ "id": 1358280, "headword": "食べる", "reading": "たべる", "written": "食べる", "masu": "たべます", "legacy": "taberu" }`.

- `id` pins the entry; the script checks that the entry has that `headword` as a kanji form (or, for kana-only, that its reading matches) and that `reading` is one of its readings. A mismatch fails the run.
- `written` is optional: absent means shown in kana (する, ある, いる, くれる, もらう). For the ten it is exactly the bundled `kanji`.
- `masu` is the expected polite form, written by hand: the independent ground truth that the derived group and `conjugate()` agree (a mis-grouped verb fails the test, not the learner).
- `legacy` is the bundled item id; present for the ten only.
- List order becomes `meta.rank` (0-based). The ten opening verbs come first, in the bundled order, so under L2's interim rules they are stage 1.
- The 90 further verbs are my draft for you to edit (JMdict ids are resolved and unique for all of them):
  あう 会う, あそぶ 遊ぶ, あらう 洗う, あるく 歩く, いう 言う, いる, はいる 入る, いれる 入れる, うたう 歌う, うまれる 生まれる, おきる 起きる, おしえる 教える, おす 押す, おもう 思う, およぐ 泳ぐ, おわる 終わる, かえる 帰る, かく 書く, かける 掛ける, かす 貸す, かりる 借りる, けす 消す, きく 聞く, きる 着る, きる 切る, こたえる 答える, さく 咲く, しる 知る, すむ 住む, すわる 座る, しぬ 死ぬ, でる 出る, だす 出す, たつ 立つ, つかう 使う, つくる 作る, つかれる 疲れる, つく 着く, つける 付ける, てつだう 手伝う, とる 取る, とる 撮る, とまる 止まる, とぶ 飛ぶ, のる 乗る, おりる 降りる, ふる 降る, のぼる 登る, ならう 習う, ぬぐ 脱ぐ, ねる 寝る, よぶ 呼ぶ, よむ 読む, まつ 待つ, もつ 持つ, あける 開ける, あく 開く, しめる 閉める, しまる 閉まる, はじめる 始める, はじまる 始まる, はたらく 働く, はしる 走る, やすむ 休む, すう 吸う, わたる 渡る, まがる 曲がる, みせる 見せる, みえる 見える, わらう 笑う, なく 泣く, わすれる 忘れる, もどる 戻る, うる 売る, おくる 送る, かえす 返す, かわる 変わる, かんがえる 考える, きめる 決める, こまる 困る, さがす 探す, たのむ 頼む, ちがう 違う, かよう 通う, おぼえる 覚える, あびる 浴びる, みがく 磨く, あげる 上げる, くれる, もらう.
- Left for later lists: noun+する verbs (勉強する, 散歩する: JMdict tags the noun `vs`, which the group rule does not cover), and verbs with `v5aru`/`v5uru` (なさる: irregular ます form), both reported by the conjugation builder as left out if they ever appear.

## The script

`scripts/jmdict/build_core.py --jmdict PATH --list PATH --out PATH [--revision N]`; PATH may be `.gz` or plain XML.

1. **Read safely.** JMdict declares its tag codes as DTD entities whose text is the description ("Ichidan verb"); the script rewrites those declarations in the DTD prefix so `&v1;` reads `v1`, then streams entries with `iterparse`, keeping only listed ids and clearing the rest. The dump's date comes from its `<!-- JMdict created: YYYY-MM-DD -->` comment.
2. **Per list entry**, from the chosen senses (the first by default; a list entry may choose others with `senses`, see `2026-12-06-jmdict-senses-design.md`), so glosses and parts of speech cannot disagree: `reading` = the listed reading; `written` as in the list; `glosses` = the chosen senses' glosses in order, without duplicates (at most 20, at most 200 characters, else the run fails); `pos:` tags = the chosen senses' `pos` codes in order, without duplicates (`v1`, `vt`, `vi`, ...); `freq:` tags = the `ke_pri` markers of the listed kanji form and the `re_pri` markers of the listed reading, without duplicates (`ichi1`, `news1`, `nf25`, `spec1`, ...). Every tag has `src: "jmdict"`. **[call]**
3. **Group check at build time**: the chosen senses' codes must map to exactly one group (`v1`/`v1-s` -> ru, `v5` except `v5aru`/`v5uru` -> u, `vk`/`vs-i` -> irr); otherwise the run fails naming the entry. Same rule as `src/activities/conjugation/lexicon.ts`.
4. **`requires.conjugation`** from the group: ru -> `ru-verbs`, u -> `u-verbs`, irr -> `irregulars`; for the ten this equals the bundled section. **[call]**
5. **Furigana** from `written` and `reading`: split `written` into kanji runs and kana runs; kana runs must occur in order in the reading and the text between them is the kanji run's reading (食べる -> [食,た],[べる]; 思い出す -> [思,おも],[い],[出,だ],[す]). A word where this cannot be aligned fails the run (never a wrong reading). **[call]**
6. **Source**: `id: "core"`, `title: "kotoburst core verbs (JMdict <date>)"`, `revision` from `--revision` (default 1; bumped by hand when the committed file changes), `credits: [jmdict]` with the attribution text recorded in M3.
7. **Output**: `content/lexicon/core.json`, UTF-8, 2-space indent, fixed key order, a trailing newline; nothing else is written. Output paths inside the dump's directory are refused.

## Tests

- `scripts/jmdict/test_build_core.py` (`python3 -I -m unittest`, wired as `npm run test:mining`): a fragment of real-shaped JMdict (entity header included) with 食べる, 行く, ある, 来る, する and a decoy homograph; checks entity rewriting, pinned-id mismatch failure, first-sense glosses, tags and `src`, group failures (`v5aru`, conflicting codes, no verb code), furigana alignment incl. a failing case, `.gz` input, determinism, and that a hostile entity declaration does not expand.
- `tests/core-lexicon.test.ts` (vitest, on the committed `content/lexicon/core.json`): validates with `parseLexicon(text, { sections })`; 100 words, unique ids; the first ten match the bundled deck (reading, kanji, group derived from `pos:`, `requires`, order) and carry `legacyIds`; `conjugationItems` leaves none out; for every word `conjugate(item, 'pos')` equals the list's `masu`; every tag's `src` is a credit; every credit is used.
- `tests/lexicon-fixtures.test.ts` keeps testing the L1 `core-verbs` fixture, whose placeholder ids L2's tests rely on; its title changes to say it is a test fixture and points at the real file. The real cross-check is the new test above. **[call]**

## M3: the licence record

`docs/credits.md`: JMdict and the EDRDG licence (CC BY-SA 4.0 as stated at https://www.edrdg.org/edrdg/licence.html), the exact attribution string the lexicon carries, the dump date and file, what was derived (about 100 verbs: ids, readings, kanji forms, first-sense glosses, part-of-speech and priority markers), and what that implies: **`content/lexicon/core.json` and the list's derived fields are adapted JMdict data and stay CC BY-SA 4.0; the app code is separate.** It also records what is *not* used (no KANJIDIC2 yet, no community JLPT list, no UniDic) so the checks the backlog asks for are on file before M2/I1. Showing the attribution in the app (an About or credits screen) is a hand-off, not part of M1.

## Hand-offs

- **L2b:** loads `content/lexicon/core.json` as the bundled lexicon; its test already passes against real ids, so the migration runs once.
- **L3:** `meta.rank` is the producer's order; `freq:` tags are there for the tag-derived order.
- **M2:** extends the same script style (KANJIDIC2, `word-kanji` links). **Future lists** (N4, noun+する, honorific verbs) reuse the script and the list format.
- **Credits screen:** a small UI ticket after L2b.

## Left to the builder

Module layout inside `scripts/jmdict/`, the furigana alignment algorithm beyond the examples above, exact error wording, the fragment's contents, `npm` script naming.
