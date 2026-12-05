import { describe, expect, test } from 'vitest';
import { nextDepth, shouldAdvance, unlockedItems, DEFAULT_BATCH, SOLID_BOX, SOLID_RATIO } from '../src/core/drip';
import type { Deck, Item } from '../src/core/content';

const mk = (n: number, requires = 'x'): Item[] =>
  Array.from({ length: n }, (_, i) => ({ id: `i${i}`, reading: 'たべる', meaning: 'm', group: 'ru' as const, requires }));
const deck30: Deck = { id: 'd', stages: [10, 20, 30], items: mk(30) };

test('starting constants', () => {
  expect([SOLID_BOX, SOLID_RATIO, DEFAULT_BATCH]).toEqual([3, 0.8, 10]);
});

describe('unlockedItems', () => {
  test('only items within depth whose lesson section is completed', () => {
    const d: Deck = { id: 'd', stages: [4], items: [...mk(2, 'a'), ...mk(2, 'b')].map((it, i) => ({ ...it, id: `i${i}` })) };
    expect(unlockedItems(d, 'act', 4, ['act:a']).map((i) => i.id)).toEqual(['i0', 'i1']);
    expect(unlockedItems(d, 'act', 1, ['act:a', 'act:b']).map((i) => i.id)).toEqual(['i0']);
  });
  test('a lesson completed under another activity does not unlock', () => {
    expect(unlockedItems(deck30, 'act', 10, ['other:x'])).toEqual([]);
  });
});

describe('shouldAdvance', () => {
  const items = mk(10);
  test('false at 70% solid, true at 80%', () => {
    expect(shouldAdvance(items, (id) => Number(id.slice(1)) < 7)).toBe(false);
    expect(shouldAdvance(items, (id) => Number(id.slice(1)) < 8)).toBe(true);
  });
  test('false for an empty pool', () => {
    expect(shouldAdvance([], () => true)).toBe(false);
  });
});

describe('nextDepth', () => {
  test('moves to the next stage boundary', () => {
    expect(nextDepth(deck30, 10)).toBe(20);
    expect(nextDepth(deck30, 0)).toBe(10);
  });
  test('stays put at the end of the deck', () => {
    expect(nextDepth(deck30, 30)).toBe(30);
  });
  test('without a boundary above, adds a batch capped at the deck size', () => {
    const d: Deck = { id: 'd', stages: [10], items: mk(25) };
    expect(nextDepth(d, 10)).toBe(20);
    expect(nextDepth(d, 20)).toBe(25);
    expect(nextDepth(d, 25)).toBe(25);
  });
});
