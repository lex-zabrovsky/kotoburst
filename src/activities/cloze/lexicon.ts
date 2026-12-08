import type { Item } from '../../core/content';
import type { Segments } from '../../core/lexicon';
import type { LexiconIndex } from '../../core/lexicon-index';
import { select, type Step } from '../../core/lexicon-query';
import type { LeftOut } from '../../core/lexicon-source';
import { findGap } from './gap';

/** The first example sentence linked to the word, in link order. */
const sentenceOf = (id: string, index: LexiconIndex): string | undefined => index.linksFrom('word-sentence', id)[0];
const posOf = (id: string, index: LexiconIndex): string[] =>
  index.first(id, 'tag').map(String).filter((t) => t.startsWith('pos:')).map((t) => t.slice(4));
const text = (id: string, pred: string, index: LexiconIndex): string | undefined => {
  const v = index.value(id, pred);
  return typeof v === 'string' ? v : undefined;
};

const NO_SENTENCE = 'no example sentence';

const altReadings = (id: string, index: LexiconIndex): string[] =>
  index.all(id, 'alt').flatMap((a) => (typeof a === 'object' && a !== null && 'reading' in a ? [String(a.reading)] : []));

const sentence: Step<string> = (id, index) => {
  const s = sentenceOf(id, index);
  return s ? { value: s } : { reason: NO_SENTENCE };
};

const gap: Step<ReturnType<typeof findGap> extends infer R ? Extract<R, { gap: unknown }>['gap'] : never> = (id, index) => {
  const s = sentenceOf(id, index);
  if (!s) return { reason: NO_SENTENCE };
  const r = findGap(
    { written: text(id, 'written', index), reading: String(index.value(id, 'reading')), alts: altReadings(id, index), pos: posOf(id, index) },
    { text: String(index.value(s, 'text')), furigana: index.value(s, 'furigana') as Segments | undefined },
  );
  return 'gap' in r ? { value: r.gap } : { reason: r.reason };
};

/**
 * Fill-in items: one per word that has an example sentence in which the word can be cut out exactly. The word's first
 * linked sentence is used. Words that cannot be cut out are reported, never guessed. `sections` is unused: fill-in has
 * no lessons.
 */
export function clozeItems(index: LexiconIndex, _sections: readonly string[]): { items: Item[]; leftOut: LeftOut[] } {
  const { rows, leftOut: all } = select(index, 'word', { sentence, gap });
  // A word with no example sentence was never a candidate (most words have none): only real misses are reported.
  const leftOut = all.filter((l) => l.reason !== NO_SENTENCE);
  const items = rows.map((r): Item => {
    const media = index.linksFrom('sentence-audio', r.sentence)[0];
    const origin = media === undefined ? undefined : index.origin(media);
    const furigana = index.value(r.sentence, 'furigana') as Segments | undefined;
    const translation = text(r.sentence, 'translation', index);
    return {
      id: r.id,
      reading: String(index.value(r.id, 'reading')),
      kanji: text(r.id, 'written', index) ?? '',
      meaning: index.first(r.id, 'gloss').slice(0, 2).join(', '),
      sentence: {
        id: r.sentence,
        text: String(index.value(r.sentence, 'text')),
        before: r.gap.before,
        after: r.gap.after,
        answer: r.gap.answer,
        ...(translation ? { translation } : {}),
        ...(furigana ? { furigana } : {}),
        ...(media !== undefined && origin !== undefined ? { audio: { source: index.sources[origin]!, id: media } } : {}),
      },
    };
  });
  return { items, leftOut };
}
