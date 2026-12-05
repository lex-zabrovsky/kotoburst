import { describe, expect, test } from 'vitest';
import { conjugate, explainStem, FORMS, stem, type Group } from '../src/activities/conjugation/rules';

const v = (reading: string, group: Group) => ({ reading, group });

describe('conjugate', () => {
  test('ru-verb attaches directly to the root', () => {
    const t = v('たべる', 'ru');
    expect(conjugate(t, 'pos')).toBe('たべます');
    expect(conjugate(t, 'neg')).toBe('たべません');
    expect(conjugate(t, 'past')).toBe('たべました');
    expect(conjugate(t, 'pneg')).toBe('たべませんでした');
  });
  test('u-verb moves to the い-row stem', () => {
    const n = v('のむ', 'u');
    expect(conjugate(n, 'pos')).toBe('のみます');
    expect(conjugate(n, 'neg')).toBe('のみません');
    expect(conjugate(n, 'past')).toBe('のみました');
    expect(conjugate(n, 'pneg')).toBe('のみませんでした');
  });
  test.each([
    ['かう', 'かいます'],
    ['いく', 'いきます'],
    ['およぐ', 'およぎます'],
    ['はなす', 'はなします'],
    ['まつ', 'まちます'],
    ['しぬ', 'しにます'],
    ['あそぶ', 'あそびます'],
    ['わかる', 'わかります'],
  ])('u-verb %s → %s', (reading, expected) => {
    expect(conjugate(v(reading, 'u'), 'pos')).toBe(expected);
  });
  test('group data wins over spelling: かえる tagged u-verb', () => {
    expect(conjugate(v('かえる', 'u'), 'pos')).toBe('かえります');
  });
  test('irregulars', () => {
    expect(conjugate(v('する', 'irr'), 'pos')).toBe('します');
    expect(conjugate(v('くる', 'irr'), 'pos')).toBe('きます');
    expect(conjugate(v('べんきょうする', 'irr'), 'pos')).toBe('べんきょうします');
  });
});

test('stem exposes the form-independent stem', () => {
  expect(stem(v('のむ', 'u'))).toBe('のみ');
  expect(stem(v('くる', 'irr'))).toBe('き');
});

test('FORMS lists the four endings in order', () => {
  expect(FORMS.map((f) => [f.id, f.ending, f.label])).toEqual([
    ['pos', 'ます', 'polite'],
    ['neg', 'ません', 'polite negative'],
    ['past', 'ました', 'polite past'],
    ['pneg', 'ませんでした', 'polite past negative'],
  ]);
});

describe('explainStem', () => {
  test('matches the prototype wording', () => {
    expect(explainStem(v('たべる', 'ru'))).toBe('ru-verb: drop る');
    expect(explainStem(v('のむ', 'u'))).toBe('u-verb: む becomes み');
    expect(explainStem(v('する', 'irr'))).toBe('irregular: する becomes し');
    expect(explainStem(v('くる', 'irr'))).toBe('irregular: くる becomes き');
  });
});
