import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings, toggleForm } from '../src/core/settings';

describe('parseSettings', () => {
  test.each([[null], ['{bad'], ['"str"'], ['[]'], ['{"forms":{}}']])('tolerates %s', (raw) => {
    const s = parseSettings(raw);
    expect(s.forms.pos).toBe(true);
    expect(s.dir).toBe('fwd');
    expect(s.fonts).toBe(true);
    expect(s.furigana).toBe('auto');
  });
  test('defaults are pos only, forward, fonts on and furigana auto', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      fonts: true, furigana: 'auto', dir: 'fwd',
      forms: { pos: true, neg: false, past: false, pneg: false },
    });
  });
  test('saved values survive', () => {
    const raw = JSON.stringify({ fonts: false, furigana: false, dir: 'rev', forms: { pos: false, past: true } });
    expect(parseSettings(raw)).toEqual({
      fonts: false, furigana: 'off', dir: 'rev',
      forms: { pos: false, neg: false, past: true, pneg: false },
    });
  });
  test.each([
    [true, 'on'],
    [false, 'off'],
    ['on', 'on'],
    ['off', 'off'],
    ['auto', 'auto'],
    ['maybe', 'auto'],
    [3, 'auto'],
    [null, 'auto'],
  ])('a stored furigana of %j reads as %s', (stored, mode) => {
    expect(parseSettings(JSON.stringify({ furigana: stored })).furigana).toBe(mode);
  });
  test('a stored object without furigana reads as auto', () => {
    expect(parseSettings('{"fonts":false}').furigana).toBe('auto');
  });
  test('an unknown dir falls back to fwd', () => {
    expect(parseSettings('{"dir":"sideways"}').dir).toBe('fwd');
  });
});

describe('toggleForm', () => {
  test('flips an ending on and off', () => {
    const on = toggleForm(DEFAULT_SETTINGS, 'neg');
    expect(on.forms.neg).toBe(true);
    expect(toggleForm(on, 'neg').forms.neg).toBe(false);
  });
  test('refuses to turn off the last enabled ending', () => {
    expect(toggleForm(DEFAULT_SETTINGS, 'pos')).toEqual(DEFAULT_SETTINGS);
  });
  test('does not mutate its input', () => {
    toggleForm(DEFAULT_SETTINGS, 'past');
    expect(DEFAULT_SETTINGS.forms.past).toBe(false);
  });
});
