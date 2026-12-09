/**
 * What the bundled data comes from and the terms it carries, for the Credits section of settings.
 * Static text: nothing here is fetched. `docs/credits.md` is the record; `tests/credits.test.ts`
 * fails when this list says something the record does not. Change both in the same commit.
 */
export interface CreditEntry {
  id: 'jmdict' | 'kanjidic2';
  name: string;
  /** Who makes it. */
  maker: string;
  /** What kotoburst took from it, in one line. */
  used: string;
  /** Page about the data. */
  url: string;
  /** Short name of the licence the data carries (matches the lexicon's own credit). */
  licenceName: string;
  /** The body that publishes the licence, and the page that states it. */
  licenceBody: string;
  licenceUrl: string;
  /** What the licence requires, as `docs/credits.md` states it. */
  terms: string;
  /** Status of the derived data, as `docs/credits.md` states it. */
  adapted: string;
  /** The date of the dump the data was taken from. */
  dataDate: string;
  /** The attribution text, identical to the one the lexicon carries. */
  attribution: string;
}

const MAKER = 'the Electronic Dictionary Research and Development Group (EDRDG)';
const TERMS = 'Attribution is required, and adapted data must be shared under the same terms.';

export const CREDITS: readonly CreditEntry[] = [
  {
    id: 'jmdict',
    name: 'JMdict',
    maker: MAKER,
    used: 'The 100 core verbs: readings, written forms, glosses, part-of-speech codes and priority markers.',
    url: 'https://www.edrdg.org/jmdict/j_jmdict.html',
    licenceName: 'CC BY-SA 4.0',
    licenceBody: 'EDRDG licence',
    licenceUrl: 'https://www.edrdg.org/edrdg/licence.html',
    terms: TERMS,
    adapted: 'These are adapted JMdict data and stay under CC BY-SA 4.0.',
    dataDate: '2026-12-06',
    attribution: 'Dictionary data from JMdict, (c) the Electronic Dictionary Research and Development Group.',
  },
  {
    id: 'kanjidic2',
    name: 'KANJIDIC2',
    maker: MAKER,
    used: 'The 86 kanji of those verbs: meanings, on and kun readings, school grade and frequency bands.',
    url: 'https://www.edrdg.org/wiki/index.php/KANJIDIC_Project',
    licenceName: 'CC BY-SA 4.0',
    licenceBody: 'EDRDG licence',
    licenceUrl: 'https://www.edrdg.org/edrdg/licence.html',
    terms: TERMS,
    adapted: 'These are adapted KANJIDIC2 data and stay under CC BY-SA 4.0.',
    dataDate: '2026-12-07',
    attribution: 'Kanji data from KANJIDIC2, (c) the Electronic Dictionary Research and Development Group.',
  },
];

/** What `docs/credits.md` says about the rest of the app and about Kaishi 1.5k. */
export const CREDITS_NOTES = {
  code: 'The app code is separate and is not covered by that licence.',
  kaishi: 'Nothing derived from the Kaishi 1.5k deck is bundled with the app.',
} as const;
