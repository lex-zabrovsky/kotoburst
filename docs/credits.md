# Credits and licences (M3)

What third-party data kotoburst contains, where it came from, and the terms it carries. Update this file in the same commit as any change to that data.

## JMdict

- **What:** the Japanese-English dictionary JMdict, by the Electronic Dictionary Research and Development Group (EDRDG), <https://www.edrdg.org/jmdict/j_jmdict.html>.
- **Licence:** the EDRDG licence, which applies CC BY-SA 4.0 to the dictionary files, as stated at <https://www.edrdg.org/edrdg/licence.html>. Attribution is required, and adapted data must be shared under the same terms. Check that page again before a release; this file records what it said when the data was taken.
- **File and date:** `JMdict_e.gz`, "JMdict created: 2026-12-06", from <https://www.edrdg.org/pub/Nihongo/JMdict_e.gz>. The raw dump is not in the repo.
- **Attribution text** (carried in `source.credits[]` of the lexicon, and to be shown in the app): "Dictionary data from JMdict, (c) the Electronic Dictionary Research and Development Group."
- **What was derived:** for the 100 verbs listed in `content/lexicon/core-verbs.list.json`: the entry id (`jm<ent_seq>`), the reading, the written form with furigana split by `scripts/jmdict/build_core.py`, the glosses and part-of-speech codes of the senses chosen for each verb (the first sense by default; six verbs choose others, see `senses` in the list), and the priority markers (`ichi1`, `news1`, `nf..`, `spec1`) as `freq:` tags. The `masu` forms in the list are hand-written test data, not JMdict. `core.json` also carries a `word-kanji` link from each verb to the kanji of its written form; the links are derived from those written forms by the same script.
- **Where it lives:** `content/lexicon/core.json` (generated; do not edit by hand) and the derived fields of the list. **These are adapted JMdict data and stay under CC BY-SA 4.0.** The app code is separate and is not covered by that licence.
- **How it was made:** `python3 -I scripts/jmdict/build_core.py --jmdict <dump> --list content/lexicon/core-verbs.list.json --out content/lexicon/core.json`. Re-running with the same dump gives the same bytes. A new dump needs `--revision` raised and this file's date updated.

## KANJIDIC2

- **What:** the kanji dictionary KANJIDIC2, by the Electronic Dictionary Research and Development Group (EDRDG), <https://www.edrdg.org/wiki/index.php/KANJIDIC_Project>.
- **Licence:** the same EDRDG licence as JMdict (CC BY-SA 4.0 for the dictionary files), <https://www.edrdg.org/edrdg/licence.html>. Attribution is required, and adapted data must be shared under the same terms. Check that page again before a release.
- **File and date:** `kanjidic2.xml.gz`, `database_version` 2026-341, "date_of_creation" 2026-12-07, from <https://www.edrdg.org/kanjidic/kanjidic2.xml.gz>. The raw dump is not in the repo.
- **Attribution text** (carried in `source.credits[]` of the kanji lexicon, and to be shown in the app): "Kanji data from KANJIDIC2, (c) the Electronic Dictionary Research and Development Group."
- **What was derived:** for the 86 kanji used in the written forms of the 100 core verbs: the English meanings, the on and kun readings (kept in KANJIDIC2's notation: `.` marks okurigana, `-` a bound form), the school `grade` (`grade:` tag), and the frequency rank banded into 500-wide `freq:kd1` to `freq:kd5` tags. KANJIDIC2's `jlpt` field is **not used**: it is the pre-2010 four-level scale and does not map to N5-N1.
- **Where it lives:** `content/lexicon/kanji.json` (generated; do not edit by hand). **These are adapted KANJIDIC2 data and stay under CC BY-SA 4.0.**
- **How it was made:** `python3 -I scripts/kanjidic/build_kanji.py --kanjidic <dump> --core content/lexicon/core.json --out content/lexicon/kanji.json`. The same dump gives the same bytes. A new dump or a changed set of core verbs needs `--revision` raised and this file's date updated.

## Kaishi 1.5k (used locally, not redistributed)

- **What:** the Anki deck Kaishi 1.5k by donkuri and contributors, <https://github.com/donkuri/kaishi>, release v2.4.3 (`Kaishi.1.5k.v2.4.3.apkg`, 108,692,963 bytes, SHA-256 `33da6f5a8b5d5cf12ccd79f6279775fc44b1de54159aad189a2e691386fce464`), taken on 2026-12-07.
- **Licence: not stated.** The repository has no licence file. Its README credits the sentences to "various Core decks", the pictures to irasutoya, and the audio partly to NHK-2016, JLPT Tango and the AJT add-on. **Nothing derived from the deck is in this repo**: not the deck, its media, the lexicon built from it or the report. The repo holds only the script `scripts/anki/build_deck.py` and a synthetic sample (`tests/fixtures/anki/kaishi-sample.json`, made from a deck written by the tests).
- **How it is used:** the owner runs `python3 -I scripts/anki/build_deck.py --apkg <deck> --jmdict <dump> --core content/lexicon/core.json --out <lexicon> --report <report>` and keeps both outputs outside the repo (import UI: I3). The lexicon `kaishi` it writes carries credits for Kaishi (licence `not stated`) and for JMdict, whose facts it also holds (readings, glosses, part-of-speech and priority markers of matched words).
- **Media bundle (I2):** with `--media-out <bundle>` the script also writes the deck's audio and pictures as a zip (4,345 files, 116,067,657 bytes), each checked against the deck's media map. The bundle has the same status as the lexicon: kept outside the repo, not shared, imported into the app by I3. The repo holds only invented bytes for tests (`tests/fixtures/anki/kaishi-media-sample.zip`). Building with or without `--media-out` can change the lexicon (a file that fails its checks is left out), so raise `--revision` when you switch.
- **Before any sharing** of the generated lexicon, the deck's sources above must be checked; this file is where the outcome is recorded.

## Not used (checked before I1)

- **Community JLPT lists:** not used. There is no official JLPT list, so the lexicon carries no `jlpt:` tags; the verb list is curated by the project and ordered by hand.
- **UniDic / MeCab:** not used. I1 must record the exact release and its licence before using it.
- **Fonts:** see `package.json` (`@fontsource/*`, SIL OFL); not part of this record.
