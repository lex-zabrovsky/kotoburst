import { describe, expect, test } from 'vitest';
import { applyAnswer, INTERVALS_MIN, isDue, pickCard, weight } from '../src/core/scheduler';
import type { CardRecord, Records } from '../src/core/types';

const rec = (box: CardRecord['box'], last: number, extra: Partial<CardRecord> = {}): CardRecord => ({
  n: 1, ok: 1, streak: 1, box, last, ...extra,
});

test('intervals match the spec', () => {
  expect(INTERVALS_MIN).toEqual([0, 10, 480, 1440, 4320, 10080]);
});

describe('weight', () => {
  test('unseen card weighs 2.5', () => {
    expect(weight(undefined, 0)).toBe(2.5);
  });
  test('due card weighs 3 + (5 - box)', () => {
    expect(weight(rec(2, 0), 480)).toBe(6);
  });
  test('not-due card weighs 0.3', () => {
    expect(weight(rec(2, 0), 100)).toBe(0.3);
  });
  test('isDue is inclusive of the interval boundary', () => {
    expect(isDue(rec(1, 0), 10)).toBe(true);
    expect(isDue(rec(1, 0), 9)).toBe(false);
  });
});

describe('applyAnswer', () => {
  test('first correct answer', () => {
    expect(applyAnswer(undefined, true, 5)).toEqual({ n: 1, ok: 1, streak: 1, box: 1, last: 5 });
  });
  test('box is capped at 5', () => {
    expect(applyAnswer(rec(5, 0), true, 9).box).toBe(5);
  });
  test('wrong answer drops to box 0, clears streak, counts the attempt only', () => {
    const r = applyAnswer(rec(3, 0, { n: 6, ok: 5, streak: 4 }), false, 20);
    expect(r).toEqual({ n: 7, ok: 5, streak: 0, box: 0, last: 20 });
  });
});

describe('pickCard', () => {
  const cards = [{ id: 'a' }, { id: 'b' }];
  test('empty list yields null', () => {
    expect(pickCard([], {}, 0, null, () => 0)).toBeNull();
  });
  test('single card is returned even when it was just shown', () => {
    expect(pickCard([{ id: 'a' }], {}, 0, 'a', () => 0.5)).toEqual({ id: 'a' });
  });
  test('previous card is avoided when there is a choice', () => {
    for (const r of [0, 0.3, 0.7, 0.999]) {
      expect(pickCard(cards, {}, 0, 'a', () => r)?.id).toBe('b');
    }
  });
  test('rng 0 picks the first, rng near 1 picks the last', () => {
    expect(pickCard(cards, {}, 0, null, () => 0)?.id).toBe('a');
    expect(pickCard(cards, {}, 0, null, () => 0.999)?.id).toBe('b');
  });
  test('a due card dominates a not-due card', () => {
    const records: Records = { a: rec(2, 100), b: rec(1, 0) };
    expect(pickCard(cards, records, 100, null, () => 0.5)?.id).toBe('b');
  });
});
