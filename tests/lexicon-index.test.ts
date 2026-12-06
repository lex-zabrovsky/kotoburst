import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { buildIndex } from '../src/core/lexicon-index';
import { parseLexicon, validateLexicon, type Lexicon } from '../src/core/lexicon';

const fixture = (f: string): Lexicon => parseLexicon(readFileSync(`tests/fixtures/lexicon/good/${f}.json`, 'utf8'));
const source = (id: string) => ({ id, title: id, revision: 1, credits: [] });
const lex = (id: string, words: object[], extra: object = {}): Lexicon =>
  validateLexicon({ format: 'kotoburst-lexicon', version: 1, source: source(id), words, ...extra });
const word = (id: string, reading: string, gloss: string, extra: object = {}) => ({ id, reading, glosses: [gloss], ...extra });

describe('buildIndex: ids and values', () => {
  test('ids follow source order, then meta.rank, then file order', () => {
    const a = lex('aaa', [word('aaa-x', 'あ', 'x'), word('aaa-y', 'い', 'y', { meta: { rank: 0 } }), word('aaa-z', 'う', 'z', { meta: { rank: 5 } })]);
    const b = lex('bbb', [word('bbb-w', 'え', 'w', { meta: { rank: 0 } })]);
    expect(buildIndex([a, b]).ids('word')).toEqual(['aaa-y', 'aaa-z', 'aaa-x', 'bbb-w']);
  });
  test('a word in two sources appears once, first source wins scalars, lists are the union', () => {
    const a = lex('aaa', [word('jm1', 'あ', 'one')]);
    const b = lex('bbb', [word('jm1', 'い', 'uno')]);
    const idx = buildIndex([a, b]);
    expect(idx.ids('word')).toEqual(['jm1']);
    expect(idx.value('jm1', 'reading')).toBe('あ');
    expect(idx.all('jm1', 'gloss')).toEqual(['one', 'uno']);
    expect(idx.sources).toEqual(['aaa', 'bbb']);
  });
  test('first() returns what the earliest source that states the predicate says, not the union', () => {
    const a = lex('aaa', [word('jm1', 'あ', 'one')]);
    const b = lex('bbb', [word('jm1', 'あ', 'uno', { tags: [{ t: 'pos:v5u', src: 'bbb' }] })]);
    const idx = buildIndex([a, b]);
    expect(idx.first('jm1', 'gloss')).toEqual(['one']);
    expect(idx.first('jm1', 'tag')).toEqual(['pos:v5u']); // aaa has none, so bbb is the first to say
    expect(idx.first('jm1', 'nope')).toEqual([]);
  });
  test('withTag and kind lookups, and the legacy map', () => {
    const idx = buildIndex([fixture('core-verbs')]);
    expect(idx.withTag('pos:v1').length).toBeGreaterThan(0);
    expect(idx.kind(idx.ids('word')[0]!)).toBe('word');
    expect(idx.kind('nope')).toBeUndefined();
    const taberu = idx.legacy.get('core:taberu')!;
    expect(idx.value(taberu, 'reading')).toBe('たべる');
    expect(idx.withTag('pos:v1')).toContain(taberu);
  });
});

describe('buildIndex: links', () => {
  test('links keep array order forwards and reverse backwards', () => {
    const idx = buildIndex([fixture('core-verbs'), fixture('anki-like')]);
    expect(idx.linksFrom('word-sentence', 'kaishi-ocha')).toEqual(['kaishi-s1']);
    expect(idx.linksTo('word-sentence', 'kaishi-s1').sort()).toEqual(['jm9000007', 'kaishi-ocha']);
    expect(idx.unresolved).toEqual([]);
  });
  test('a link to a word no loaded lexicon defines is reported and left out; loading it resolves the link', () => {
    const alone = buildIndex([fixture('anki-like')]);
    expect(alone.unresolved).toHaveLength(1);
    expect(alone.unresolved[0]).toMatchObject({ source: 'kaishi', link: { from: 'jm9000007' } });
    expect(alone.linksTo('word-sentence', 'kaishi-s1')).toEqual(['kaishi-ocha']);
  });
  test('an id of another source that resolves to the wrong kind is reported with both kinds', () => {
    const a = lex('aaa', [word('aaa-w', 'あ', 'w')]);
    const b = lex('bbb', [word('bbb-w', 'い', 'w')], {
      sentences: [{ id: 'bbb-s', text: 'テスト' }],
      links: [{ type: 'word-sentence', from: 'bbb-w', to: 'aaa-w' }],
    });
    const idx = buildIndex([a, b]);
    expect(idx.unresolved).toHaveLength(1);
    expect(idx.unresolved[0]!.reason).toMatch(/word.*sentence/);
    expect(idx.linksFrom('word-sentence', 'bbb-w')).toEqual([]);
  });
});

describe('buildIndex: size', () => {
  test('30,000 words sharing one tag build in well under a second', () => {
    const words = Array.from({ length: 30_000 }, (_, i) => ({
      id: `jm${i + 1}`, reading: 'たべる', glosses: ['to eat'], tags: [{ t: 'pos:v1', src: 'aaa' }], meta: { rank: i },
    }));
    const big = lex('aaa', words);
    const t0 = performance.now();
    const idx = buildIndex([big]);
    expect(performance.now() - t0).toBeLessThan(500);
    expect(idx.withTag('pos:v1')).toHaveLength(30_000);
  });
});

describe('buildIndex: tag precedence and rank', () => {
  const credits = ['jmdict', 'kanjidic2', 'community'].map((id) => ({ id, name: id, licence: 'L', attribution: 'A' }));
  const clex = (id: string, words: object[]): Lexicon =>
    validateLexicon({ format: 'kotoburst-lexicon', version: 1, source: { id, title: id, revision: 1, credits }, words });
  const tag = (t: string, src = 'jmdict') => ({ t, src });

  test('multi-valued namespaces are the union over sources in load order, without duplicates', () => {
    const a = clex('aaa', [word('jm1', 'あ', 'x', { tags: [tag('pos:v1'), tag('freq:nf05'), tag('x-foo:one')] })]);
    const b = clex('bbb', [word('jm1', 'あ', 'x', { tags: [tag('pos:v1', 'community'), tag('pos:vt'), tag('x-foo:two')] })]);
    const idx = buildIndex([a, b]);
    expect(idx.tags('jm1', 'pos')).toEqual(['pos:v1', 'pos:vt']);
    expect(idx.tags('jm1', 'freq')).toEqual(['freq:nf05']);
    expect(idx.tags('jm1', 'x-foo')).toEqual(['x-foo:one', 'x-foo:two']);
    expect(idx.tags('jm1', 'jlpt')).toEqual([]);
    expect(idx.tags('nope', 'pos')).toEqual([]);
  });
  test('a single-valued namespace takes the tag whose src ranks highest', () => {
    const w = word('jm1', 'あ', 'x', { tags: [tag('jlpt:n5', 'kanjidic2'), tag('jlpt:n4', 'jmdict')] });
    expect(buildIndex([clex('aaa', [w])]).tags('jm1', 'jlpt')).toEqual(['jlpt:n4']);
  });
  test('a src that is not listed ranks below every listed one', () => {
    const w = word('jm1', 'あ', 'x', { tags: [tag('jlpt:n3', 'community'), tag('jlpt:n5', 'kanjidic2')] });
    expect(buildIndex([clex('aaa', [w])]).tags('jm1', 'jlpt')).toEqual(['jlpt:n5']);
  });
  test('ties go to the earliest source, and within one file to the first tag', () => {
    const a = clex('aaa', [word('jm1', 'あ', 'x', { tags: [tag('jlpt:n5')] }), word('jm2', 'い', 'y', { tags: [tag('jlpt:n3'), tag('jlpt:n2')] })]);
    const b = clex('bbb', [word('jm1', 'あ', 'x', { tags: [tag('jlpt:n4')] })]);
    const idx = buildIndex([a, b]);
    expect(idx.tags('jm1', 'jlpt')).toEqual(['jlpt:n5']);
    expect(idx.tags('jm2', 'jlpt')).toEqual(['jlpt:n3']);
  });
  test('rank is the first source that states a meta.rank, with its load position', () => {
    const a = clex('aaa', [word('jm1', 'あ', 'x', { meta: { rank: 3 } }), word('jm2', 'い', 'y'), word('jm3', 'う', 'z', { meta: { rank: 9 } })]);
    const b = clex('bbb', [word('jm1', 'あ', 'x', { meta: { rank: 0 } }), word('jm2', 'い', 'y', { meta: { rank: 7 } })]);
    const idx = buildIndex([a, b]);
    expect(idx.rank('jm1')).toEqual({ source: 0, rank: 3 });
    expect(idx.rank('jm2')).toEqual({ source: 1, rank: 7 });
    expect(idx.rank('jm3')).toEqual({ source: 0, rank: 9 });
    expect(idx.rank('nope')).toBeUndefined();
    expect(buildIndex([clex('ccc', [word('jm4', 'え', 'w')])]).rank('jm4')).toBeUndefined();
  });
  test('origin is the load position of the first source that defines the word', () => {
    const a = clex('aaa', [word('jm1', 'あ', 'x')]);
    const b = clex('bbb', [word('jm1', 'あ', 'x'), word('jm2', 'い', 'y')]);
    const idx = buildIndex([a, b]);
    expect(idx.origin('jm1')).toBe(0);
    expect(idx.origin('jm2')).toBe(1);
    expect(idx.origin('nope')).toBeUndefined();
  });
});
