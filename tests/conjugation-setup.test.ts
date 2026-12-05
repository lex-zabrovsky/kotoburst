import { describe, expect, test } from 'vitest';
import { conjugationActivity } from '../src/activities/conjugation';
import { DEFAULT_SETTINGS } from '../src/core/settings';

describe('conjugation setupSummary', () => {
  test('default setup', () => {
    expect(conjugationActivity.setupSummary(DEFAULT_SETTINGS)).toBe('Dictionary → form · ます');
  });
  test('reverse with every ending, in order', () => {
    const s = { ...DEFAULT_SETTINGS, dir: 'rev' as const, forms: { pos: true, neg: true, past: true, pneg: true } };
    expect(conjugationActivity.setupSummary(s)).toBe('Form → dictionary · ます ません ました ませんでした');
  });
  test('a single non-default ending', () => {
    const s = { ...DEFAULT_SETTINGS, forms: { pos: false, neg: false, past: true, pneg: false } };
    expect(conjugationActivity.setupSummary(s)).toBe('Dictionary → form · ました');
  });
});
