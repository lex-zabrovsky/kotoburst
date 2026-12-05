import { describe, expect, test } from 'vitest';
import { commonPrefixLength, normalizeAnswer } from '../src/core/japanese';

describe('normalizeAnswer', () => {
  test('converts katakana to hiragana', () => {
    expect(normalizeAnswer('タベマス')).toBe('たべます');
  });
  test('strips all whitespace', () => {
    expect(normalizeAnswer(' たべ ます ')).toBe('たべます');
  });
  test('folds full-width characters (NFKC)', () => {
    expect(normalizeAnswer('ａ')).toBe('a');
  });
  test('keeps the long-vowel mark while converting kana', () => {
    expect(normalizeAnswer('ラーメン')).toBe('らーめん');
  });
});

describe('commonPrefixLength', () => {
  test('counts shared leading characters', () => {
    expect(commonPrefixLength('たべる', 'たべます')).toBe(2);
    expect(commonPrefixLength('のむ', 'のみます')).toBe(1);
  });
  test('is 0 when one side is empty', () => {
    expect(commonPrefixLength('', 'x')).toBe(0);
  });
});
