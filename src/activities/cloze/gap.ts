import type { Segments } from '../../core/lexicon';

export interface Gap {
  before: string;
  after: string;
  /** The hiragana reading of the cut-out span, read from the sentence's furigana. */
  answer: string;
}

/** Parts of speech whose last kana changes when inflected, so the unchanging stem can stand for the word. */
const STEM_POS = /^(v1(-s)?|v5.+|vk|vs-i|adj-i)$/;
const KANA = /^[぀-ヿ]+$/;
const isKana = (s: string) => KANA.test(s);
const toHiragana = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));

/** The hiragana reading of text[start, end), or the reason it cannot be given exactly. */
function readSpan(text: string, furigana: Segments | undefined, start: number, end: number): { answer: string } | { reason: string } {
  const segments: Segments = furigana ?? [[text]];
  if (segments.map((s) => s[0]).join('') !== text) return { reason: 'its furigana does not match the sentence' };
  let out = '';
  let at = 0;
  for (const seg of segments) {
    const [base, reading] = seg;
    const from = at;
    const to = at + base.length;
    at = to;
    if (to <= start || from >= end) continue;
    if (reading !== undefined) {
      if (from < start || to > end) return { reason: 'the gap would cut through a furigana segment' };
      out += reading;
    } else {
      const part = base.slice(Math.max(start, from) - from, Math.min(end, to) - from);
      if (!isKana(part)) return { reason: 'a kanji in the gap has no reading in the sentence' };
      out += part;
    }
  }
  return { answer: toHiragana(out) };
}

/** Readings a stem can take where the last kana changes shape in a way that is not just dropping it. */
const IRREGULAR_STEMS: Record<string, { ending: string; stems: string[] }> = {
  vk: { ending: 'くる', stems: ['き', 'こ', 'く'] },
  'vs-i': { ending: 'する', stems: ['し', 'さ', 'せ', 'す'] },
};

/** The kana a cut of `candidate` may read as, given what the lexicon says the word reads as. */
function expectedReadings(word: { written?: string; reading: string; alts?: readonly string[]; pos: readonly string[] }, candidate: string): string[] {
  const readings = [word.reading, ...(word.alts ?? [])].flatMap((r) => r.split('・')).map(toHiragana);
  if (candidate === word.written) return readings;
  const stems = readings.map((r) => r.slice(0, -1));
  for (const p of word.pos) {
    const irregular = IRREGULAR_STEMS[p];
    if (irregular) for (const r of readings) if (r.endsWith(irregular.ending)) stems.push(...irregular.stems.map((k) => r.slice(0, -irregular.ending.length) + k));
  }
  return stems;
}

/**
 * Cuts the word out of the sentence. Candidates in order: the written form, the written form without its last kana,
 * the reading, the reading without its last kana (the stems only for verbs and i-adjectives). The first candidate that
 * occurs wins; one made only of kana must be two characters or more and occur exactly once. The answer comes from the
 * sentence's furigana, and a candidate with a kanji must read the way the word does (so 学 inside 哲学 is skipped for the 学 of
 * 学ぶ); anything it cannot give exactly leaves the word out with a reason, never a guess. `alts` are the word's other readings.
 */
export function findGap(
  word: { written?: string; reading: string; alts?: readonly string[]; pos: readonly string[] },
  sentence: { text: string; furigana?: Segments },
): { gap: Gap } | { reason: string } {
  const stems = word.pos.some((p) => STEM_POS.test(p));
  const minusLast = (s: string | undefined) => (stems && s && s.length > 1 && isKana(s.slice(-1)) ? s.slice(0, -1) : undefined);
  const candidates = [word.written, minusLast(word.written), word.reading, minusLast(word.reading)].filter((c): c is string => !!c);
  const { text } = sentence;
  for (const c of [...new Set(candidates)]) {
    const first = text.indexOf(c);
    if (first < 0) continue;
    if (isKana(c)) {
      if (c.length < 2) continue;
      if (text.indexOf(c, first + 1) >= 0) return { reason: `"${c}" occurs more than once in the sentence (ambiguous)` };
      const r = readSpan(text, sentence.furigana, first, first + c.length);
      if ('reason' in r) return r;
      return { gap: { before: text.slice(0, first), after: text.slice(first + c.length), answer: r.answer } };
    }
    // A candidate with a kanji may occur inside another word (学 in 哲学): take the first occurrence that reads like the word.
    const allowed = expectedReadings(word, c);
    let why: string | undefined;
    let differs = false;
    for (let at = first; at >= 0; at = text.indexOf(c, at + 1)) {
      const r = readSpan(text, sentence.furigana, at, at + c.length);
      if ('reason' in r) {
        why ??= r.reason;
      } else if (allowed.includes(r.answer)) {
        return { gap: { before: text.slice(0, at), after: text.slice(at + c.length), answer: r.answer } };
      } else {
        differs = true;
      }
    }
    return { reason: differs ? 'the sentence reads it differently from the word' : why! };
  }
  return { reason: 'not found in the sentence' };
}
