import { validateDeck, type ContentSource, type Deck, type Item } from './content';
import type { Lexicon } from './lexicon';
import type { MigrationMaps } from './progress-file';
import { buildIndex, type LexiconIndex } from './lexicon-index';

export interface LeftOut {
  id: string;
  reason: string;
}

/** Turns the lexicon into the items of one activity's deck (registered by the activity). */
export type DeckBuilder = (index: LexiconIndex, sections: readonly string[]) => { items: Item[]; leftOut: LeftOut[] };

/**
 * Interim stage rule until L3 derives stages from tags: a stage every `DEFAULT_BATCH` (10) items,
 * and the end of the deck. 25 items give [10, 20, 25]; ten items give today's [10].
 */
export function interimStages(n: number): number[] {
  const stages: number[] = [];
  for (let s = 10; s < n; s += 10) stages.push(s);
  stages.push(n);
  return stages;
}

/**
 * A `ContentSource` whose decks come from loaded lexicons. Lessons and insights stay the bundled ones
 * (imported files define none). One merged deck per activity, id `<activity>-lexicon`; card ids carry no
 * source (`cardScope` ''), so adding or removing a source changes the pool, never a card id.
 */
export function lexiconSource(o: {
  bundled: ContentSource;
  lexicons: readonly Lexicon[];
  builders: Record<string, DeckBuilder>;
  /** Stored lexicons that failed to load, as reported by the store. */
  skipped?: readonly { id: string; reason: string }[];
}): ContentSource & { cardScope: ''; migration: MigrationMaps; warnings(): string[] } {
  const index = buildIndex(o.lexicons);
  const leftOut = new Map<string, string[]>();
  return {
    id: 'lexicon',
    cardScope: '',
    migration: {
      legacy: index.legacy,
      decks: Object.fromEntries(Object.keys(o.builders).map((a) => [`${a}-core`, `${a}-lexicon`])),
    },
    lessons: (a) => o.bundled.lessons(a),
    insights: o.bundled.insights ? (a) => o.bundled.insights!(a) : undefined,
    async deck(activityId): Promise<Deck> {
      const build = o.builders[activityId];
      if (!build) throw new Error(`no lexicon builder for activity "${activityId}"`);
      const sections = (await o.bundled.lessons(activityId)).map((s) => s.id);
      const { items, leftOut: left } = build(index, sections);
      leftOut.set(activityId, left.map((l) => `${activityId}: ${l.id} left out: ${l.reason}`));
      if (items.length === 0) throw new Error(`no ${activityId} items in the loaded lexicons`);
      return validateDeck({ id: `${activityId}-lexicon`, stages: interimStages(items.length), items }, sections);
    },
    warnings: () => [
      ...(o.skipped ?? []).map((s) => `${s.id}: ${s.reason}`),
      ...index.unresolved.map((u) => `${u.source}: link ${u.link.type} ${u.link.from} -> ${u.link.to} unresolved (${u.reason})`),
      ...[...leftOut.values()].flat(),
    ],
  };
}
