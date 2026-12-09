import { validateDeck, type ContentSource, type Deck, type Item } from './content';
import type { Lexicon } from './lexicon';
import type { MigrationMaps } from './progress-file';
import { buildIndex, type LexiconIndex } from './lexicon-index';
import type { OrderFile } from './order';
import { sequence } from './sequence';

export interface LeftOut {
  id: string;
  reason: string;
}

/** Turns the lexicon into the items of one activity's deck (registered by the activity). */
export type DeckBuilder = (index: LexiconIndex, sections: readonly string[]) => { items: Item[]; leftOut: LeftOut[] };

/**
 * A `ContentSource` whose decks come from loaded lexicons, ordered and cut into stages by `sequence`. Lessons and insights stay the bundled ones
 * (imported files define none). One merged deck per activity, id `<activity>-lexicon`; card ids carry no
 * source (`cardScope` ''), so adding or removing a source changes the pool, never a card id.
 */
export function lexiconSource(o: {
  bundled: ContentSource;
  lexicons: readonly Lexicon[];
  builders: Record<string, DeckBuilder>;
  /** Stored lexicons that failed to load, as reported by the store. */
  skipped?: readonly { id: string; reason: string }[];
  /** The owner's order override (pinned words first). */
  order?: OrderFile;
  /**
   * Activities that may have no items (an empty deck, no error), with the kind of deck each one is. A `sentence` deck
   * keeps the builder's order in one stage. A `reading` deck is ordered and staged by `sequence`, with no pins: the
   * owner's pins name verbs.
   */
  optional?: Readonly<Record<string, 'sentence' | 'reading'>>;
}): ContentSource & { cardScope: ''; migration: MigrationMaps; warnings(): string[] } {
  const index = buildIndex(o.lexicons);
  const leftOut = new Map<string, string[]>();
  const sequenced = new Map<string, string[]>();
  return {
    id: 'lexicon',
    cardScope: '',
    migration: {
      legacy: index.legacy,
      // Only activities that predate the lexicon have an old deck id to carry over (an optional one is new).
      decks: Object.fromEntries(Object.keys(o.builders).filter((a) => !(o.optional && a in o.optional)).map((a) => [`${a}-core`, `${a}-lexicon`])),
    },
    lessons: (a) => o.bundled.lessons(a),
    insights: o.bundled.insights ? (a) => o.bundled.insights!(a) : undefined,
    async deck(activityId): Promise<Deck> {
      const build = o.builders[activityId];
      if (!build) throw new Error(`no lexicon builder for activity "${activityId}"`);
      const sections = (await o.bundled.lessons(activityId)).map((s) => s.id);
      const { items, leftOut: left } = build(index, sections);
      leftOut.set(activityId, left.map((l) => `${activityId}: ${l.id} left out: ${l.reason}`));
      const kind = o.optional?.[activityId];
      if (kind === 'sentence') {
        return validateDeck({ id: `${activityId}-lexicon`, stages: items.length ? [items.length] : [], items }, sections, { kind: 'cloze' });
      }
      if (items.length === 0 && kind !== 'reading') throw new Error(`no ${activityId} items in the loaded lexicons`);
      const seq = sequence(index, items.map((i) => i.id), { pin: kind === 'reading' ? undefined : o.order?.pin });
      sequenced.set(activityId, seq.warnings.map((w) => `${activityId}: ${w}`));
      const byId = new Map(items.map((i) => [i.id, i]));
      return validateDeck(
        { id: `${activityId}-lexicon`, stages: seq.stages, items: seq.order.map((id) => byId.get(id)!) },
        sections,
        kind === 'reading' ? { kind } : {},
      );
    },
    warnings: () => [
      ...(o.skipped ?? []).map((s) => `${s.id}: ${s.reason}`),
      ...index.unresolved.map((u) => `${u.source}: link ${u.link.type} ${u.link.from} -> ${u.link.to} unresolved (${u.reason})`),
      ...[...leftOut.values()].flat(),
      ...[...sequenced.values()].flat(),
    ],
  };
}
