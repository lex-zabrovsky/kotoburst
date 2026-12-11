import type { Activity } from '../core/activity';
import type { Deck } from '../core/content';
import { poolOf } from '../core/drip';
import type { ProgressState } from '../core/progress-file';
import { isDue } from '../core/scheduler';
import type { Settings } from '../core/settings';

export interface LatticeCard {
  id: string;
  /** Review box 0..5, or null while the card has never been answered. */
  box: number | null;
  due: boolean;
  n: number;
  ok: number;
}

export interface LatticeCell {
  id: string;
  glyph: string;
  meaning: string;
  /** locked: outside the pool (depth or an unread lesson); new: in the pool, never answered; live: answered at least once. */
  state: 'locked' | 'new' | 'live';
  cards: LatticeCard[];
}

/** Every item of a deck as one cell, with the state of each of its cards: the whole curriculum on one surface. */
export function buildLattice(o: {
  activity: Activity; deck: Deck; sourceId: string; settings: Settings; progress: ProgressState; nowMin: number;
}): LatticeCell[] {
  const depth = o.progress.depth[o.deck.id] ?? o.deck.stages[0] ?? o.deck.items.length;
  const inPool = new Set(poolOf(o.activity, o.deck, o.progress, depth).map((i) => i.id));
  return o.deck.items.map((item): LatticeCell => {
    const cards = o.activity.cardsFor(item, o.settings, o.sourceId).map((c): LatticeCard => {
      const r = o.progress.cards[c.id];
      return { id: c.id, box: r ? r.box : null, due: r ? isDue(r, o.nowMin) : false, n: r?.n ?? 0, ok: r?.ok ?? 0 };
    });
    const state = !inPool.has(item.id) ? 'locked' : cards.some((c) => c.box !== null) ? 'live' : 'new';
    return { id: item.id, glyph: item.kanji || item.reading, meaning: item.meaning, state, cards };
  });
}
