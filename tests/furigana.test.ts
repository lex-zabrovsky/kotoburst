import { describe, expect, test } from 'vitest';
import { FURIGANA_ENCOUNTERS, showFurigana } from '../src/core/furigana';
import type { CardRecord } from '../src/core/types';

const rec = (n: number, streak: number): CardRecord => ({ n, ok: Math.max(0, n - 1), streak, box: 1, last: 0 });

describe('showFurigana', () => {
  test('three encounters is the bar', () => {
    expect(FURIGANA_ENCOUNTERS).toBe(3);
  });

  test.each([undefined, rec(0, 0), rec(9, 5)])('on shows and off hides, whatever the record (%j)', (r) => {
    expect(showFurigana('on', r)).toBe(true);
    expect(showFurigana('off', r)).toBe(false);
  });

  test.each([
    ['a card never answered', undefined],
    ['n = 0', rec(0, 0)],
    ['n = 1 with a streak', rec(1, 1)],
    ['n = 2 with a streak', rec(2, 2)],
    ['a known card whose last answer was wrong', rec(7, 0)],
  ])('auto shows for %s', (_name, r) => {
    expect(showFurigana('auto', r)).toBe(true);
  });

  test.each([
    ['exactly three answers and a streak', rec(3, 1)],
    ['a long streak', rec(9, 5)],
  ])('auto hides for %s', (_name, r) => {
    expect(showFurigana('auto', r)).toBe(false);
  });

  test('a mistake brings it back and the next correct answer hides it again', () => {
    expect(showFurigana('auto', rec(5, 3))).toBe(false);
    expect(showFurigana('auto', rec(6, 0))).toBe(true);
    expect(showFurigana('auto', rec(7, 1))).toBe(false);
  });
});
