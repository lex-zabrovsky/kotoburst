import { describe, expect, test } from 'vitest';
import { buildIndex } from '../src/core/lexicon-index';
import { validateLexicon, type Lexicon } from '../src/core/lexicon';
import { requiresSection, select, type Step } from '../src/core/lexicon-query';

const lex = (id: string, words: object[], extra: object = {}): Lexicon =>
  validateLexicon({ format: 'kotoburst-lexicon', version: 1, source: { id, title: id, revision: 1, credits: [] }, words, ...extra });
const word = (id: string, reading: string, extra: object = {}) => ({ id, reading, glosses: ['g'], ...extra });
const fails = (reason: string): Step<never> => () => ({ reason });

describe('select', () => {
  test('rows carry the step values in ids order, with the id', () => {
    const idx = buildIndex([lex('aaa', [word('jm1', 'あ'), word('jm2', 'い')])]);
    const { rows, leftOut } = select(idx, 'word', { n: () => ({ value: 1 }) });
    expect(rows).toEqual([{ id: 'jm1', n: 1 }, { id: 'jm2', n: 1 }]);
    expect(leftOut).toEqual([]);
  });
  test('the first failing step gives the reason and later steps do not run', () => {
    const idx = buildIndex([lex('aaa', [word('jm1', 'あ')])]);
    let ran = 0;
    const counting: Step<number> = () => { ran++; return { value: 1 }; };
    const { rows, leftOut } = select(idx, 'word', { a: fails('A'), b: counting });
    expect(rows).toEqual([]);
    expect(leftOut).toEqual([{ id: 'jm1', reason: 'A' }]);
    expect(ran).toBe(0);
  });
  test('a word in two sources is one row', () => {
    const idx = buildIndex([lex('aaa', [word('jm1', 'あ')]), lex('bbb', [word('jm1', 'い')])]);
    expect(select(idx, 'word', { n: () => ({ value: 1 }) }).rows).toHaveLength(1);
  });
  test('an empty index gives no rows and no leftOut', () => {
    expect(select(buildIndex([]), 'word', { n: () => ({ value: 1 }) })).toEqual({ rows: [], leftOut: [] });
  });
  test('a step named id is rejected', () => {
    const idx = buildIndex([lex('aaa', [word('jm1', 'あ')])]);
    expect(() => select(idx, 'word', { id: () => ({ value: 1 }) })).toThrow(/id/);
  });
  test('30,000 words go through select', () => {
    const words = Array.from({ length: 30_000 }, (_, i) =>
      word(`jm${i + 1}`, 'たべる', i % 2 === 0 ? { requires: { conjugation: 'ru-verbs' } } : {}));
    const { rows, leftOut } = select(buildIndex([lex('aaa', words)]), 'word', { requires: requiresSection('conjugation', ['ru-verbs']) });
    expect(rows).toHaveLength(15_000);
    expect(leftOut).toHaveLength(15_000);
    expect(leftOut[0]!.reason).toBe('no requires.conjugation');
  });
});

describe('requiresSection', () => {
  const idx = buildIndex([lex('aaa', [
    word('jm1', 'あ', { requires: { conjugation: 'ru-verbs' } }),
    word('jm2', 'い'),
    word('jm3', 'う', { requires: { conjugation: 'u-verbz' } }),
  ])]);
  const { rows, leftOut } = select(idx, 'word', { requires: requiresSection('conjugation', ['ru-verbs', 'u-verbs']) });
  test('the value is the section id of a known section', () => {
    expect(rows).toEqual([{ id: 'jm1', requires: 'ru-verbs' }]);
  });
  test('a word without requires, and one naming an unknown section, are left out with a reason', () => {
    expect(leftOut).toEqual([
      { id: 'jm2', reason: 'no requires.conjugation' },
      { id: 'jm3', reason: 'requires unknown section "u-verbz"' },
    ]);
  });
});
