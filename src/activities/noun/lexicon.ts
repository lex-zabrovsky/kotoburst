import { groupFromPos } from '../conjugation/lexicon';
import type { Item } from '../../core/content';
import type { LexiconIndex } from '../../core/lexicon-index';
import { select, type Step } from '../../core/lexicon-query';
import type { LeftOut } from '../../core/lexicon-source';

const NOT_NOUN = 'not a noun';

/** A noun is tagged `n` exactly and is not claimed by another activity: not a verb the rules conjugate, not an adjective (F3). */
const noun: Step<true> = (id, index) => {
  const pos = index.first(id, 'tag').map(String).filter((t) => t.startsWith('pos:')).map((t) => t.slice(4));
  const claimed = groupFromPos(pos) !== undefined || pos.includes('adj-i') || pos.includes('adj-na');
  return pos.includes('n') && !claimed ? { value: true } : { reason: NOT_NOUN };
};

/** The written form, which must differ from the reading: a kana-only noun has nothing to ask. */
const written: Step<string> = (id, index) => {
  const w = index.value(id, 'written');
  return typeof w === 'string' && w !== index.value(id, 'reading') ? { value: w } : { reason: 'written form is the reading' };
};

/**
 * Noun items: one per noun whose written form differs from its reading. A word that is not a noun was never a
 * candidate and is not reported; a noun that cannot be asked is. `sections` is unused: nouns have no lessons.
 */
export function nounItems(index: LexiconIndex, _sections: readonly string[]): { items: Item[]; leftOut: LeftOut[] } {
  const { rows, leftOut: all } = select(index, 'word', { noun, written });
  const items = rows.map((r): Item => ({
    id: r.id,
    reading: String(index.value(r.id, 'reading')),
    kanji: r.written,
    meaning: index.first(r.id, 'gloss').slice(0, 2).join(', '),
  }));
  return { items, leftOut: all.filter((l) => l.reason !== NOT_NOUN) };
}
