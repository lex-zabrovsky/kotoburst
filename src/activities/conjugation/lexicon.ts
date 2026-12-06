import type { Item } from '../../core/content';
import type { LexiconIndex } from '../../core/lexicon-index';
import type { LeftOut } from '../../core/lexicon-source';
import type { Group } from './rules';

const ACTIVITY = 'conjugation';

function groupOf(pos: string): Group | undefined {
  if (/^v1(-s)?$/.test(pos)) return 'ru';
  // v5aru (なさる -> なさいます) and v5uru conjugate irregularly in ます forms: left out until a rule covers them.
  if (/^v5([bgkmnrstu]|k-s|r-i|u-s)$/.test(pos)) return 'u';
  if (pos === 'vk' || pos === 'vs-i') return 'irr';
  return undefined;
}

/** Verb group from JMdict `pos:` codes (`v1` -> ru, `v5*` -> u, `vk`/`vs-i` -> irr); never guessed. */
export function groupFromPos(pos: readonly string[]): Group | 'conflict' | undefined {
  const groups = new Set(pos.map(groupOf).filter((g): g is Group => g !== undefined));
  if (groups.size > 1) return 'conflict';
  return [...groups][0];
}

/**
 * Conjugation items from the lexicon, in the index's load order (`sequence` orders the deck). This is the activity-specific adapter
 * L4 turns into a general query; words that cannot be conjugated are reported, not guessed.
 */
export function conjugationItems(index: LexiconIndex, sections: readonly string[]): { items: Item[]; leftOut: LeftOut[] } {
  const items: Item[] = [];
  const leftOut: LeftOut[] = [];
  for (const id of index.ids('word')) {
    const pos = index.first(id, 'tag').map(String).filter((t) => t.startsWith('pos:')).map((t) => t.slice(4));
    const group = groupFromPos(pos);
    const requires = index.value(id, `requires.${ACTIVITY}`);
    if (group === undefined) leftOut.push({ id, reason: 'no verb group in its pos tags' });
    else if (group === 'conflict') leftOut.push({ id, reason: `pos tags disagree on the verb group (${pos.join(', ')})` });
    else if (typeof requires !== 'string') leftOut.push({ id, reason: `no requires.${ACTIVITY}` });
    else if (!sections.includes(requires)) leftOut.push({ id, reason: `requires unknown section "${requires}"` });
    else {
      items.push({
        id,
        reading: String(index.value(id, 'reading')),
        kanji: String(index.value(id, 'written') ?? ''),
        meaning: index.first(id, 'gloss').slice(0, 2).join(', '),
        group,
        requires,
      });
    }
  }
  return { items, leftOut };
}
