import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { buildIndex, type LexiconIndex } from '../src/core/lexicon-index';
import { parseLexicon, validateLexicon, type Lexicon } from '../src/core/lexicon';
import { reach, requiresSection, select, type Step } from '../src/core/lexicon-query';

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

describe('reach and listening', () => {
  const fixture = (f: string): Lexicon => parseLexicon(readFileSync(`tests/fixtures/lexicon/good/${f}.json`, 'utf8'));
  /** The second consumer, test-only: words with audio, directly or through a sentence. */
  const listenRows = (index: LexiconIndex) =>
    select(index, 'word', { audio: reach([['word-audio'], ['word-sentence', 'sentence-audio']]) });
  const SENTENCE_ROUTE = ['word-sentence', 'sentence-audio'];

  test('full: direct audio wins over the sentence route, and a word without any is left out', () => {
    const { rows, leftOut } = listenRows(buildIndex([fixture('full')]));
    expect(rows).toEqual([{ id: 'jm9100001', audio: { via: ['word-audio'], ids: ['full-a2'] } }]);
    expect(leftOut).toHaveLength(1);
    expect(leftOut[0]!.id).toBe('full-nomimono');
    expect(leftOut[0]!.reason).toMatch(/not linked via/);
    expect(leftOut[0]!.reason).toContain('word-audio');
  });
  test('anki-like alone: audio through a sentence, and the link to an unloaded word is invisible', () => {
    const idx = buildIndex([fixture('anki-like')]);
    const { rows, leftOut } = listenRows(idx);
    expect(rows).toEqual([{ id: 'kaishi-ocha', audio: { via: SENTENCE_ROUTE, ids: ['kaishi-a1'] } }]);
    expect(leftOut).toEqual([]);
    expect(idx.unresolved.map((u) => u.link.from)).toEqual(['jm9000007']);
  });
  test('core-verbs, full and anki-like together: a core word reaches the sentence audio another source links to it', () => {
    const { rows } = listenRows(buildIndex([fixture('core-verbs'), fixture('full'), fixture('anki-like')]));
    const by = new Map(rows.map((r) => [r.id, r.audio]));
    expect(by.get('jm9000007')).toEqual({ via: SENTENCE_ROUTE, ids: ['kaishi-a1'] });
    expect(by.get('jm9100001')).toEqual({ via: ['word-audio'], ids: ['full-a2'] });
  });

  const media = (id: string) => ({ id, kind: 'audio', mime: 'audio/mpeg', file: `audio/${id}.mp3`, bytes: 1000 });
  const sentence = (id: string) => ({ id, text: 'あ。', reading: 'あ。', translation: 'a.' });
  const x = buildIndex([lex('x', [word('jm1', 'あ'), word('jm2', 'い')], {
    sentences: [sentence('x-s1'), sentence('x-s2'), sentence('x-s3')],
    media: [media('x-a1'), media('x-a2')],
    links: [
      { type: 'word-sentence', from: 'jm1', to: 'x-s1' }, { type: 'word-sentence', from: 'jm1', to: 'x-s2' },
      { type: 'sentence-audio', from: 'x-s1', to: 'x-a1' }, { type: 'sentence-audio', from: 'x-s2', to: 'x-a1' },
      { type: 'word-sentence', from: 'jm2', to: 'x-s3' }, { type: 'word-audio', from: 'jm2', to: 'x-a2' },
    ],
  })]);
  const reachOf = (paths: string[][], id: string) => {
    const r = select(x, 'word', { r: reach(paths) }).rows.find((row) => row.id === id);
    return r?.r;
  };
  test('two sentences sharing one audio give it once', () => {
    expect(reachOf([SENTENCE_ROUTE], 'jm1')).toEqual({ via: SENTENCE_ROUTE, ids: ['x-a1'] });
  });
  test('a chain that dead-ends does not win, the next chain is tried', () => {
    expect(reachOf([SENTENCE_ROUTE, ['word-audio']], 'jm2')).toEqual({ via: ['word-audio'], ids: ['x-a2'] });
  });
  test('reach needs at least one non-empty chain', () => {
    expect(() => reach([])).toThrow(/chain/);
    expect(() => reach([[]])).toThrow(/chain/);
  });
});
