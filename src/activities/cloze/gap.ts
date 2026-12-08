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

/**
 * Cuts the word out of the sentence. Candidates in order: the written form, the written form without its last kana,
 * the reading, the reading without its last kana (the stems only for verbs and i-adjectives). The first candidate that
 * occurs wins; one made only of kana must be two characters or more and occur exactly once. The answer comes from the
 * sentence's furigana; anything it cannot give exactly leaves the word out with a reason, never a guess.
 */
export function findGap(
  word: { written?: string; reading: string; pos: readonly string[] },
  sentence: { text: string; furigana?: Segments },
): { gap: Gap } | { reason: string } {
  const stems = word.pos.some((p) => STEM_POS.test(p));
  const minusLast = (s: string | undefined) => (stems && s && s.length > 1 && isKana(s.slice(-1)) ? s.slice(0, -1) : undefined);
  const candidates = [word.written, minusLast(word.written), word.reading, minusLast(word.reading)].filter((c): c is string => !!c);
  const { text } = sentence;
  for (const c of [...new Set(candidates)]) {
    const at = text.indexOf(c);
    if (at < 0) continue;
    if (isKana(c)) {
      if (c.length < 2) continue;
      if (text.indexOf(c, at + 1) >= 0) return { reason: `"${c}" occurs more than once in the sentence (ambiguous)` };
    }
    const r = readSpan(text, sentence.furigana, at, at + c.length);
    if ('reason' in r) return r;
    return { gap: { before: text.slice(0, at), after: text.slice(at + c.length), answer: r.answer } };
  }
  return { reason: 'not found in the sentence' };
}
