import type { Item } from '../../core/content';
import type { LexiconIndex } from '../../core/lexicon-index';
import { requiresSection, select, type Step } from '../../core/lexicon-query';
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

const group: Step<Group> = (id, index) => {
  const pos = index.first(id, 'tag').map(String).filter((t) => t.startsWith('pos:')).map((t) => t.slice(4));
  const g = groupFromPos(pos);
  if (g === undefined) return { reason: 'no verb group in its pos tags' };
  if (g === 'conflict') return { reason: `pos tags disagree on the verb group (${pos.join(', ')})` };
  return { value: g };
};

/** The bundled briefing topic that teaches each verb group; a word that states no topic of its own unlocks with this one. */
const DEFAULT_SECTION: Record<Group, string> = { ru: 'ru-verbs', u: 'u-verbs', irr: 'irregulars' };

/** The topic that unlocks the word: the one it states, else its group's default if the bundled lessons have it. */
function requiresFor(sections: readonly string[]): Step<string> {
  const stated = requiresSection(ACTIVITY, sections);
  return (id, index) => {
    if (index.value(id, `requires.${ACTIVITY}`) !== undefined) return stated(id, index);
    const g = group(id, index);
    if (!('value' in g)) return g;
    const section = DEFAULT_SECTION[g.value];
    return sections.includes(section) ? { value: section } : { reason: `no requires.${ACTIVITY} and no "${section}" section` };
  };
}

/**
 * Conjugation items from the lexicon, in the index's load order (`sequence` orders the deck). Built on `select`: the shared
 * query walks the words and reports each miss; the verb-group rule stays here. `pos` is read from the first source that
 * states it, so a later source cannot change a word's group. Words that cannot be conjugated are reported, not guessed.
 */
export function conjugationItems(index: LexiconIndex, sections: readonly string[]): { items: Item[]; leftOut: LeftOut[] } {
  const { rows, leftOut } = select(index, 'word', { group, requires: requiresFor(sections) });
  const items = rows.map((r): Item => ({
    id: r.id,
    reading: String(index.value(r.id, 'reading')),
    kanji: String(index.value(r.id, 'written') ?? ''),
    meaning: index.first(r.id, 'gloss').slice(0, 2).join(', '),
    group: r.group,
    requires: r.requires,
  }));
  return { items, leftOut };
}
