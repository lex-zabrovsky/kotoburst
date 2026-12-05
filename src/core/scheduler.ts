import type { CardRecord, Records } from './types';

/** Minutes until a card in box 0..5 becomes due again. */
export const INTERVALS_MIN: readonly number[] = [0, 10, 480, 1440, 4320, 10080];

export function isDue(rec: CardRecord, nowMin: number): boolean {
  return nowMin >= rec.last + (INTERVALS_MIN[rec.box] ?? 0);
}

export function weight(rec: CardRecord | undefined, nowMin: number): number {
  if (!rec) return 2.5;
  return isDue(rec, nowMin) ? 3 + (5 - rec.box) : 0.3;
}

export function applyAnswer(rec: CardRecord | undefined, ok: boolean, nowMin: number): CardRecord {
  const prev = rec ?? { n: 0, ok: 0, streak: 0, box: 0 as const, last: 0 };
  if (ok) {
    return {
      n: prev.n + 1,
      ok: prev.ok + 1,
      streak: prev.streak + 1,
      box: Math.min(5, prev.box + 1) as CardRecord['box'],
      last: nowMin,
    };
  }
  return { n: prev.n + 1, ok: prev.ok, streak: 0, box: 0, last: nowMin };
}

/** Weighted random pick; skips `prevId` unless that would leave nothing. Null for an empty list. */
export function pickCard<T extends { id: string }>(
  cards: readonly T[],
  records: Records,
  nowMin: number,
  prevId: string | null,
  rng: () => number,
): T | null {
  if (cards.length === 0) return null;
  const others = cards.filter((c) => c.id !== prevId);
  const pool = others.length > 0 ? others : cards;
  const weights = pool.map((c) => weight(records[c.id], nowMin));
  const total = weights.reduce((a, b) => a + b, 0);
  let x = rng() * total;
  let i = 0;
  while (i < pool.length - 1 && x > weights[i]!) {
    x -= weights[i]!;
    i++;
  }
  return pool[i]!;
}
