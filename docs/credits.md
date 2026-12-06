# Credits and licences (M3)

What third-party data kotoburst contains, where it came from, and the terms it carries. Update this file in the same commit as any change to that data.

## JMdict

- **What:** the Japanese-English dictionary JMdict, by the Electronic Dictionary Research and Development Group (EDRDG), <https://www.edrdg.org/jmdict/j_jmdict.html>.
- **Licence:** the EDRDG licence, which applies CC BY-SA 4.0 to the dictionary files, as stated at <https://www.edrdg.org/edrdg/licence.html>. Attribution is required, and adapted data must be shared under the same terms. Check that page again before a release; this file records what it said when the data was taken.
- **File and date:** `JMdict_e.gz`, "JMdict created: 2026-12-06", from <https://www.edrdg.org/pub/Nihongo/JMdict_e.gz>. The raw dump is not in the repo.
- **Attribution text** (carried in `source.credits[]` of the lexicon, and to be shown in the app): "Dictionary data from JMdict, (c) the Electronic Dictionary Research and Development Group."
- **What was derived:** for the 100 verbs listed in `content/lexicon/core-verbs.list.json`: the entry id (`jm<ent_seq>`), the reading, the written form with furigana split by `scripts/jmdict/build_core.py`, the glosses and part-of-speech codes of the senses chosen for each verb (the first sense by default; six verbs choose others, see `senses` in the list), and the priority markers (`ichi1`, `news1`, `nf..`, `spec1`) as `freq:` tags. The `masu` forms in the list are hand-written test data, not JMdict.
- **Where it lives:** `content/lexicon/core.json` (generated; do not edit by hand) and the derived fields of the list. **These are adapted JMdict data and stay under CC BY-SA 4.0.** The app code is separate and is not covered by that licence.
- **How it was made:** `python3 -I scripts/jmdict/build_core.py --jmdict <dump> --list content/lexicon/core-verbs.list.json --out content/lexicon/core.json`. Re-running with the same dump gives the same bytes. A new dump needs `--revision` raised and this file's date updated.

## Not used (checked before M2 and I1)

- **KANJIDIC2** (EDRDG, same licence): not used yet. M2 will add it and this entry.
- **Community JLPT lists:** not used. There is no official JLPT list, so the lexicon carries no `jlpt:` tags; the verb list is curated by the project and ordered by hand.
- **UniDic / MeCab:** not used. I1 must record the exact release and its licence before using it.
- **Fonts:** see `package.json` (`@fontsource/*`, SIL OFL); not part of this record.
