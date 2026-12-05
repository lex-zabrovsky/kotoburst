import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { LIMITS, parseLexicon, validateLexicon } from '../src/core/lexicon';

const source = (over: Record<string, unknown> = {}) => ({ id: 't', title: 'T', revision: 1, credits: [], ...over });
const credit = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: 'JMdict', licence: 'CC BY-SA 4.0', attribution: 'JMdict, EDRDG', ...over,
});
const word = (id: string, over: Record<string, unknown> = {}) => ({ id, reading: 'たべる', glosses: ['to eat'], ...over });
const sentence = (id: string, over: Record<string, unknown> = {}) => ({ id, text: '食べる。', ...over });
const lex = (over: Record<string, unknown> = {}) => ({
  format: 'kotoburst-lexicon', version: 1, source: source(), words: [word('jm1')], ...over,
});
const rejects = (raw: unknown, msg: string | RegExp) => expect(() => validateLexicon(raw)).toThrow(msg);

describe('lexicon skeleton', () => {
  test('the minimal fixture validates and absent tables come back as empty arrays', () => {
    const l = parseLexicon(readFileSync('tests/fixtures/lexicon/good/minimal.json', 'utf8'));
    expect(l.words).toHaveLength(1);
    expect([l.kanji, l.sentences, l.media, l.links]).toEqual([[], [], [], []]);
  });
  test('format and version', () => {
    rejects(lex({ format: 'other' }), 'lexicon.format: must be "kotoburst-lexicon"');
    rejects(lex({ version: 2 }), 'lexicon.version: unsupported 2 (this app reads 1)');
  });
  test('unknown top-level key is named', () => {
    rejects(lex({ words2: [] }), 'lexicon: unknown key "words2"');
  });
  test('a file with no entities is rejected', () => {
    rejects(lex({ words: [] }), 'lexicon: must contain at least one entity');
    rejects(lex({ words: undefined }), 'lexicon: must contain at least one entity');
  });
  test('a table that is not an array is rejected', () => {
    rejects(lex({ links: {} }), 'lexicon.links: must be an array');
  });
  test('an id outside the charset is rejected', () => {
    rejects(lex({ words: [word('Jm1')] }), 'lexicon.words[0].id: must match');
  });
  test('one id used in two tables is rejected', () => {
    rejects(lex({ words: [word('t-1')], sentences: [sentence('t-1')] }), 'lexicon.sentences[0].id: duplicate id "t-1"');
  });
  test('a table over its count limit is rejected', () => {
    const words = Array.from({ length: LIMITS.words + 1 }, (_, i) => word(`jm${i}`));
    rejects(lex({ words }), 'lexicon.words: at most 50000');
  });
});

describe('lexicon source', () => {
  test.each(['', 'a-b', 'A', 'a'.repeat(25), 'ab_c'])('source id %j is rejected', (id) => {
    rejects(lex({ source: source({ id }) }), 'lexicon.source.id: must be');
  });
  test.each(['jm', 'kj'])('source id %s is reserved', (id) => {
    rejects(lex({ source: source({ id }) }), 'lexicon.source.id: "' + id + '" is reserved');
  });
  test('core is a valid source id', () => {
    expect(validateLexicon(lex({ source: source({ id: 'core' }) })).source.id).toBe('core');
  });
  test.each([['title', ''], ['title', 'x'.repeat(121)], ['revision', 0], ['revision', 1.5], ['revision', '1']])(
    'source %s = %j is rejected',
    (key, value) => {
      rejects(lex({ source: source({ [key]: value }) }), `lexicon.source.${key}:`);
    },
  );
  test('credits are required and checked', () => {
    rejects(lex({ source: { id: 't', title: 'T', revision: 1 } }), 'lexicon.source.credits: must be an array');
    rejects(lex({ source: source({ credits: [{ ...credit('jmdict'), attribution: undefined }] }) }), 'lexicon.source.credits[0].attribution');
    rejects(lex({ source: source({ credits: [credit('jmdict', { url: 'http://x.org' })] }) }), 'lexicon.source.credits[0].url');
    rejects(lex({ source: source({ credits: [credit('jmdict'), credit('jmdict')] }) }), 'lexicon.source.credits[1].id: duplicate id "jmdict"');
    rejects(lex({ source: source({ credits: [credit('JM')] }) }), 'lexicon.source.credits[0].id: must match');
    rejects(lex({ source: source({ credits: [credit('jmdict', { extra: 1 })] }) }), 'lexicon.source.credits[0]: unknown key "extra"');
    rejects(lex({ source: source({ extra: 1 }) }), 'lexicon.source: unknown key "extra"');
  });
  test('a credit with an https url is accepted; too many credits are not', () => {
    expect(validateLexicon(lex({ source: source({ credits: [credit('jmdict', { url: 'https://www.edrdg.org/' })] }) })).source.credits).toHaveLength(1);
    const many = Array.from({ length: LIMITS.credits + 1 }, (_, i) => credit(`c${i}`));
    rejects(lex({ source: source({ credits: many }) }), 'lexicon.source.credits: at most 50');
  });
});

describe('parseLexicon', () => {
  const ok = JSON.stringify(lex());
  test('valid text parses', () => {
    expect(parseLexicon(ok).words[0]!.id).toBe('jm1');
  });
  test('broken JSON', () => {
    expect(() => parseLexicon('{')).toThrow('lexicon: not valid JSON');
  });
  test('text over the size limit is refused before parsing', () => {
    expect(() => parseLexicon('x'.repeat(LIMITS.fileChars + 1))).toThrow('lexicon: file is too large');
  });
  test.each(['', '[]', 'null', '42', '﻿{}', '{}'])('odd root %j gives a lexicon error, not a crash', (text) => {
    expect(() => parseLexicon(text)).toThrow(/^lexicon/);
  });
  test('a __proto__ key in the text is an unknown key', () => {
    const text = ok.replace('{', '{"__proto__":{"x":1},');
    expect(() => parseLexicon(text)).toThrow('lexicon: unknown key "__proto__"');
  });
});
