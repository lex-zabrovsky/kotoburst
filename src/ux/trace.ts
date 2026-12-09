import type { Activity, Card } from '../core/activity';
import type { Deck } from '../core/content';
import { poolOf } from '../core/drip';
import type { ProgressState } from '../core/progress-file';
import { weight } from '../core/scheduler';
import type { Settings } from '../core/settings';
import type { CardRecord } from '../core/types';

export interface Candidate {
  card: Card;
  /** Probability the scheduler draws this card next: its weight over the sum of weights. */
  p: number;
  weight: number;
  record: CardRecord | undefined;
}

/**
 * The distribution `pickCard` samples from, made visible: every card in the learner's pool with its probability of being
 * drawn. It repeats the pool and exclusion rules of the engine (the card just shown is skipped unless it is the only one).
 */
export function candidates(o: {
  activity: Activity; deck: Deck; sourceId: string; settings: Settings; progress: ProgressState; nowMin: number; prevId: string | null;
}): Candidate[] {
  const depth = o.progress.depth[o.deck.id] ?? o.deck.stages[0] ?? o.deck.items.length;
  const cards = poolOf(o.activity, o.deck, o.progress, depth).flatMap((i) => o.activity.cardsFor(i, o.settings, o.sourceId));
  const others = cards.filter((c) => c.id !== o.prevId);
  const pool = others.length > 0 ? others : cards;
  const rows = pool.map((card) => ({ card, record: o.progress.cards[card.id], weight: weight(o.progress.cards[card.id], o.nowMin) }));
  const total = rows.reduce((s, r) => s + r.weight, 0);
  return rows.map((r) => ({ ...r, p: total > 0 ? r.weight / total : 0 })).sort((a, b) => b.p - a.p);
}

/** Shannon entropy of a pick, in bits: how undecided the scheduler is (0 = certain, log2 n = uniform over n cards). */
export function entropyBits(dist: readonly { p: number }[]): number {
  let h = 0;
  for (const { p } of dist) if (p > 0) h -= p * Math.log2(p);
  return h;
}
