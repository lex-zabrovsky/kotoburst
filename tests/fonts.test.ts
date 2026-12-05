import { expect, test } from 'vitest';
import { FONTS, pickFont } from '../src/ui/fonts';

test('the ten prototype fonts, unique', () => {
  expect(FONTS).toHaveLength(10);
  expect(new Set(FONTS.map((f) => f.family)).size).toBe(10);
  expect(FONTS.map((f) => f.family)).toEqual([
    'Zen Kurenaido', 'Yomogi', 'Yusei Magic', 'Klee One', 'Zen Maru Gothic',
    'Kiwi Maru', 'Shippori Mincho', 'Yuji Syuku', 'Dela Gothic One', 'Hachi Maru Pop',
  ]);
});

test('pickFont never repeats the previous index and stays in range', () => {
  let seed = 3;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let prev: number | null = null;
  for (let i = 0; i < 200; i++) {
    const k = pickFont(prev, rng);
    expect(k).toBeGreaterThanOrEqual(0);
    expect(k).toBeLessThan(FONTS.length);
    expect(k).not.toBe(prev);
    prev = k;
  }
});
