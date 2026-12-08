import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { LIMITS, checkMediaTotal, parseLexicon, toQuads, validateLexicon } from '../src/core/lexicon';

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
  test.each(['https://[x', 'https://:80', 'https://%zz'])('a credit url that is not a real https URL is rejected: %s', (url) => {
    rejects(lex({ source: source({ credits: [credit('jmdict', { url })] }) }), 'lexicon.source.credits[0].url');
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

describe('tags', () => {
  const tagged = (tags: unknown) => lex({ words: [word('jm1', { tags })] });
  const tag = (t: string, src = 't') => ({ t, src });

  test.each(['jlpt:n5', 'pos:vs-i', 'pos:v5k-s', 'freq:nf03', 'freq:ichi1', 'freq:news1', 'x-mine:foo'])('accepts %s', (t) => {
    expect(validateLexicon(tagged([tag(t)])).words[0]!.tags).toEqual([tag(t)]);
  });
  test('a tag may name a credit id as its source', () => {
    const l = lex({ source: source({ credits: [credit('jmdict')] }), words: [word('jm1', { tags: [tag('pos:v1', 'jmdict')] })] });
    expect(validateLexicon(l).words[0]!.tags).toHaveLength(1);
  });
  test.each([
    ['jlpt:n6', 'tags[0].t:'],
    ['jlpt:N5', 'tags[0].t:'],
    ['jlpt', 'tags[0].t: must look like namespace:value'],
    ['nope:x', 'tags[0].t: unknown namespace "nope"'],
    ['grade:3', 'tags[0].t: grade is not allowed on word'],
    ['freq:nf123', 'tags[0].t:'],
  ])('rejects %s', (t, msg) => {
    rejects(tagged([tag(t)]), `lexicon.words[0].${msg}`);
  });
  test('a tag on the wrong entity kind is rejected', () => {
    rejects(
      lex({ sentences: [sentence('t-s1', { tags: [tag('pos:v1')] })] }),
      'lexicon.sentences[0].tags[0].t: pos is not allowed on sentence',
    );
  });
  test('provenance must be a known source', () => {
    rejects(tagged([tag('pos:v1', 'zz')]), 'lexicon.words[0].tags[0].src: "zz" is not a credit id or the source id');
  });
  test('the same tag from the same source cannot repeat', () => {
    rejects(tagged([tag('pos:v1'), tag('pos:v1')]), 'lexicon.words[0].tags[1]: duplicate tag "pos:v1" from "t"');
  });
  test('the same tag from two sources is fine', () => {
    const l = lex({ source: source({ credits: [credit('a')] }), words: [word('jm1', { tags: [tag('jlpt:n5'), tag('jlpt:n4', 'a')] })] });
    expect(validateLexicon(l).words[0]!.tags).toHaveLength(2);
  });
  test('at most 32 tags, an array of exact objects', () => {
    const many = Array.from({ length: 33 }, (_, i) => tag(`x-a:v${i}`));
    rejects(tagged(many), 'lexicon.words[0].tags: at most 32');
    rejects(tagged('pos:v1'), 'lexicon.words[0].tags: must be an array');
    rejects(tagged([{ ...tag('pos:v1'), extra: 1 }]), 'lexicon.words[0].tags[0]: unknown key "extra"');
  });
});

describe('meta', () => {
  const withMeta = (meta: unknown) => lex({ words: [word('jm1', { meta })] });
  test('accepts the three typed keys', () => {
    const meta = { note: 'n', origin: 'anki:123', rank: 0 };
    expect(validateLexicon(withMeta(meta)).words[0]!.meta).toEqual(meta);
  });
  test.each([
    [{ rank: -1 }, 'meta.rank:'],
    [{ rank: 1.5 }, 'meta.rank:'],
    [{ note: 'x'.repeat(501) }, 'meta.note:'],
    [{ origin: 'x'.repeat(101) }, 'meta.origin:'],
    [{ color: 'red' }, 'meta: unknown key "color"'],
    ['text', 'meta: must be an object'],
  ])('rejects %j', (meta, msg) => {
    rejects(withMeta(meta), `lexicon.words[0].${msg}`);
  });
});

describe('words', () => {
  const one = (over: Record<string, unknown>, ctx?: Parameters<typeof validateLexicon>[1]) =>
    validateLexicon(lex({ words: [word('jm1358280', over)] }), ctx);
  const badWord = (over: Record<string, unknown>, msg: string, ctx?: Parameters<typeof validateLexicon>[1]) =>
    expect(() => one(over, ctx)).toThrow(`lexicon.words[0]${msg}`);

  test('accepts a full word', () => {
    const w = {
      written: '食べる', furigana: [['食', 'た'], ['べる']], alt: [{ written: '喰べる', reading: 'たべる' }, { reading: 'たべる' }],
      legacyIds: ['t:taberu'], requires: { conjugation: 'ru-verbs' },
    };
    expect(one(w).words[0]).toMatchObject(w);
  });
  test('accepts an own-source id, a katakana word and the long-vowel mark', () => {
    expect(validateLexicon(lex({ words: [word('t-taberu')] })).words).toHaveLength(1);
    expect(one({ reading: 'バナナ', written: 'バナナ', furigana: [['バナナ']] }).words).toHaveLength(1);
    expect(one({ reading: 'コーヒー' }).words).toHaveLength(1);
  });
  test.each(['jm', 'jm1.2', 'jmx', 'other-x', 't', 'kj-98df'])('id %s is not a word id of this file', (id) => {
    expect(() => validateLexicon(lex({ words: [word(id)] }))).toThrow('lexicon.words[0].id:');
  });
  test('the id error says what is allowed', () => {
    expect(() => validateLexicon(lex({ words: [word('other-x')] }))).toThrow('must be jm<digits> or start with "t-"');
  });
  test('unknown key is named', () => badWord({ requries: {} }, ': unknown key "requries"'));
  test.each([undefined, '', 'taberu', 'たべ る', 'たべる。', 'た'.repeat(65)])('reading %j is rejected', (reading) => {
    badWord({ reading }, '.reading:');
  });
  test.each([[undefined], [[]], [['']], [Array(21).fill('x')], [['x'.repeat(201)]], ['to eat']])('glosses %j is rejected', (glosses) => {
    badWord({ glosses }, '.glosses');
  });
  test('written must be a non-empty string', () => badWord({ written: '' }, '.written:'));
  test('furigana needs written', () => badWord({ furigana: [['食', 'た']] }, '.furigana: needs written'));
  test('furigana bases must spell written', () => {
    badWord({ written: '食べる', furigana: [['食', 'た'], ['べ']] }, '.furigana: bases "食べ" do not spell "食べる"');
  });
  test('furigana segment shape and kana', () => {
    badWord({ written: '食べる', furigana: [['食', 'た', 'x'], ['べる']] }, '.furigana[0]:');
    badWord({ written: '食べる', furigana: [['食', 'ta'], ['べる']] }, '.furigana[0]:');
    badWord({ written: '食べる', furigana: 'x' }, '.furigana: must be an array');
  });
  test('furigana readings must spell the reading', () => {
    badWord({ written: '食べる', furigana: [['食', 'たん'], ['べる']] }, '.furigana: readings spell "たんべる" but reading is "たべる"');
  });
  test('alt is limited and holds kana readings', () => {
    badWord({ alt: Array(17).fill({ reading: 'たべる' }) }, '.alt: at most 16');
    badWord({ alt: [{ reading: 'taberu' }] }, '.alt[0].reading:');
    badWord({ alt: [{ reading: 'たべる', extra: 1 }] }, '.alt[0]: unknown key "extra"');
  });
  test('legacy ids look like <source>:<id> and are unique across the file', () => {
    badWord({ legacyIds: ['taberu'] }, '.legacyIds[0]:');
    badWord({ legacyIds: ['core:Taberu'] }, '.legacyIds[0]:');
    badWord({ legacyIds: ['core:a', 'core:a'] }, '.legacyIds[1]: duplicate legacy id "core:a"');
    const l = lex({ words: [word('jm1', { legacyIds: ['core:a'] }), word('jm2', { legacyIds: ['core:a'] })] });
    expect(() => validateLexicon(l)).toThrow('lexicon.words[1].legacyIds[0]: duplicate legacy id "core:a"');
  });
  test('requires is shape-checked alone and cross-checked with section ids', () => {
    const ctx = { sections: { conjugation: ['u-verbs', 'ru-verbs'] } };
    expect(one({ requires: { conjugation: 'u-verbs' } }, ctx).words).toHaveLength(1);
    badWord({ requires: { conjugation: 'u-verb' } }, '.requires.conjugation: unknown section "u-verb"', ctx);
    badWord({ requires: { kanji: 'x' } }, '.requires.kanji: unknown activity "kanji"', ctx);
    expect(one({ requires: { whatever: 'x' } }).words).toHaveLength(1);
    badWord({ requires: { Conjugation: 'x' } }, '.requires:');
    badWord({ requires: { conjugation: 'U verbs' } }, '.requires.conjugation:');
    badWord({ requires: 'u-verbs' }, '.requires: must be an object');
  });
});

describe('kanji', () => {
  const k = (over: Record<string, unknown> = {}) => ({ id: 'kj-98df', char: '食', meanings: ['eat'], ...over });
  const withK = (kj: unknown) => lex({ words: [], kanji: [kj] });
  test('accepts a kanji with readings and tags', () => {
    const kj = k({ on: ['ショク'], kun: ['た.べる'], tags: [{ t: 'grade:2', src: 't' }, { t: 'jlpt:n5', src: 't' }] });
    expect(validateLexicon(withK(kj)).kanji[0]).toEqual(kj);
  });
  test('accepts an astral-plane kanji', () => {
    expect(validateLexicon(withK(k({ id: 'kj-20b9f', char: '𠮟' }))).kanji).toHaveLength(1);
  });
  test('the id must be derived from the character', () => {
    rejects(withK(k({ id: 'kj-98e0' })), 'lexicon.kanji[0].id: must be "kj-98df" for 食');
  });
  test.each(['', '食べ', 12, undefined])('char %j is rejected', (char) => {
    rejects(withK(k({ char })), 'lexicon.kanji[0].char: must be exactly one character');
  });
  test.each([[undefined], [[]], [['']], [Array(21).fill('x')]])('meanings %j is rejected', (meanings) => {
    rejects(withK(k({ meanings })), 'lexicon.kanji[0].meanings');
  });
  test('readings are string arrays of at most 20', () => {
    rejects(withK(k({ on: [1] })), 'lexicon.kanji[0].on');
    rejects(withK(k({ kun: Array(21).fill('x') })), 'lexicon.kanji[0].kun');
  });
  test('unknown key is named', () => rejects(withK(k({ strokes: 9 })), 'lexicon.kanji[0]: unknown key "strokes"'));
});

describe('sentences', () => {
  const withS = (s: unknown) => lex({ sentences: [s] });
  test('accepts a full sentence', () => {
    const s = sentence('t-s1', { reading: 'たべます。', translation: 'I eat.', furigana: [['食', 'た'], ['べる。']] });
    expect(validateLexicon(withS(s)).sentences[0]).toEqual(s);
  });
  test('the id must carry the source prefix', () => {
    rejects(withS(sentence('s1')), 'lexicon.sentences[0].id: must start with "t-"');
    rejects(withS(sentence('other-s1')), 'lexicon.sentences[0].id: must start with "t-"');
  });
  test.each([undefined, '', 'x'.repeat(1001)])('text %j is rejected', (text) => {
    rejects(withS(sentence('t-s1', { text })), 'lexicon.sentences[0].text:');
  });
  test('reading is free text, but bounded', () => {
    expect(validateLexicon(withS(sentence('t-s1', { reading: 'たべます。 「はい」！' }))).sentences).toHaveLength(1);
    rejects(withS(sentence('t-s1', { reading: 'x'.repeat(1001) })), 'lexicon.sentences[0].reading:');
    rejects(withS(sentence('t-s1', { translation: 7 })), 'lexicon.sentences[0].translation:');
  });
  test('furigana must spell the text, with kana readings', () => {
    rejects(withS(sentence('t-s1', { furigana: [['食', 'た']] })), 'lexicon.sentences[0].furigana: bases "食" do not spell "食べる。"');
    rejects(withS(sentence('t-s1', { furigana: [['食', 'ta'], ['べる。']] })), 'lexicon.sentences[0].furigana[0]:');
  });
  test('unknown key is named', () => rejects(withS(sentence('t-s1', { audio: 'x' })), 'lexicon.sentences[0]: unknown key "audio"'));
});

describe('media', () => {
  const m = (over: Record<string, unknown> = {}) => ({ id: 't-a1', kind: 'audio', mime: 'audio/mpeg', file: 'audio/s1.mp3', bytes: 1000, ...over });
  const withM = (media: unknown) => lex({ media: [media] });
  test('accepts audio and image', () => {
    expect(validateLexicon(withM(m())).media).toHaveLength(1);
    expect(validateLexicon(withM(m({ id: 't-p1', kind: 'image', mime: 'image/webp', file: 'p/1.webp' }))).media).toHaveLength(1);
  });
  test('the id must carry the source prefix', () => {
    rejects(withM(m({ id: 'a1' })), 'lexicon.media[0].id: must start with "t-"');
  });
  test.each([
    [{ kind: 'video' }, '.kind:'],
    [{ mime: 'image/svg+xml', kind: 'image' }, '.mime:'],
    [{ kind: 'image' }, '.mime:'],
    [{ bytes: 0 }, '.bytes:'],
    [{ bytes: 1.5 }, '.bytes:'],
    [{ bytes: 5_000_001 }, '.bytes:'],
    [{ extra: 1 }, ': unknown key "extra"'],
  ])('rejects %j', (over, msg) => {
    rejects(withM(m(over)), `lexicon.media[0]${msg}`);
  });
  test.each(['../x.mp3', '/etc/x', 'a\\b.mp3', 'C:x.mp3', 'a//b.mp3', 'a/../b.mp3', '', 'x'.repeat(201), 'sp ace.mp3', 'data:audio/mpeg;base64,AAAA'])(
    'file %j is rejected',
    (file) => {
      rejects(withM(m({ file })), 'lexicon.media[0].file:');
    },
  );
  test('declared sizes are summed against a total limit', () => {
    expect(() => checkMediaTotal([3, 4], 7)).not.toThrow();
    expect(() => checkMediaTotal([3, 5], 7)).toThrow('lexicon.media: declared sizes total more than 7 bytes');
  });
});

describe('links', () => {
  const tables = (over: Record<string, unknown> = {}) => ({
    words: [word('jm1', { written: '食べる' })],
    kanji: [{ id: 'kj-98df', char: '食', meanings: ['eat'] }],
    sentences: [sentence('t-s1')],
    media: [
      { id: 't-a1', kind: 'audio', mime: 'audio/mpeg', file: 'a.mp3', bytes: 1 },
      { id: 't-p1', kind: 'image', mime: 'image/png', file: 'p.png', bytes: 1 },
    ],
    ...over,
  });
  const link = (type: string, from: string, to: string) => ({ type, from, to });
  const withLinks = (links: unknown[], over: Record<string, unknown> = {}) => lex({ ...tables(over), links });

  test.each([
    ['word-kanji', 'jm1', 'kj-98df'],
    ['word-sentence', 'jm1', 't-s1'],
    ['word-audio', 'jm1', 't-a1'],
    ['word-image', 'jm1', 't-p1'],
    ['sentence-audio', 't-s1', 't-a1'],
    ['sentence-image', 't-s1', 't-p1'],
  ])('accepts %s', (type, from, to) => {
    expect(validateLexicon(withLinks([link(type, from, to)])).links).toEqual([link(type, from, to)]);
  });
  test('unknown link type', () => {
    rejects(withLinks([link('word-word', 'jm1', 'jm1')]), 'lexicon.links[0].type: unknown link type "word-word"');
  });
  test('endpoint kinds must match the type', () => {
    rejects(withLinks([link('word-kanji', 'jm1', 't-s1')]), 'lexicon.links[0].to: must be a kanji, but "t-s1" is a sentence');
    rejects(withLinks([link('sentence-audio', 't-s1', 't-p1')]), 'lexicon.links[0].to: must be an audio, but "t-p1" is an image');
    rejects(withLinks([link('word-sentence', 't-s1', 't-s1')]), 'lexicon.links[0].from: must be a word, but "t-s1" is a sentence');
  });
  test('ids of this source must exist in the file', () => {
    rejects(withLinks([link('word-sentence', 'jm1', 't-s9')]), 'lexicon.links[0].to: "t-s9" does not exist in this file');
  });
  test('global and other-source ids may be external', () => {
    const l = withLinks([link('word-sentence', 'jm999', 't-s1'), link('word-sentence', 'core-verb1', 't-s1'), link('word-kanji', 'jm999', 'kj-4e00')]);
    expect(validateLexicon(l).links).toHaveLength(3);
  });
  test('external ids still have a checked kind when it is readable from the id', () => {
    rejects(withLinks([link('word-kanji', 'kj-98df', 'kj-4e00')]), 'lexicon.links[0].from: must be a word, but "kj-98df" is a kanji');
  });
  test('endpoint ids use the id charset', () => {
    rejects(withLinks([link('word-sentence', 'JM1', 't-s1')]), 'lexicon.links[0].from: must match');
  });
  test('a duplicate link is rejected', () => {
    rejects(withLinks([link('word-sentence', 'jm1', 't-s1'), link('word-sentence', 'jm1', 't-s1')]), 'lexicon.links[1]: duplicate link');
  });
  test('word-kanji: the kanji must occur in the written form', () => {
    rejects(withLinks([link('word-kanji', 'jm1', 'kj-898b')], { kanji: [{ id: 'kj-898b', char: '見', meanings: ['see'] }] }),
      'lexicon.links[0]: 見 is not in written form 食べる of jm1');
    const noWritten = { words: [word('jm1')] };
    expect(validateLexicon(withLinks([link('word-kanji', 'jm1', 'kj-98df')], noWritten)).links).toHaveLength(1);
    expect(validateLexicon(withLinks([link('word-kanji', 'jm999', 'kj-98df')])).links).toHaveLength(1);
  });
  test('shape: exact keys, and the count limit', () => {
    rejects(withLinks([{ ...link('word-sentence', 'jm1', 't-s1'), x: 1 }]), 'lexicon.links[0]: unknown key "x"');
    rejects(withLinks([{ type: 'word-sentence', from: 'jm1' }]), 'lexicon.links[0].to:');
    const many = Array.from({ length: LIMITS.links + 1 }, () => link('word-sentence', 'jm1', 't-s1'));
    rejects(withLinks(many), 'lexicon.links: at most 500000');
  });
});

describe('toQuads', () => {
  const l = validateLexicon(lex({
    source: source({ credits: [credit('jmdict')] }),
    words: [word('jm1', { glosses: ['to eat', 'to have a meal'], tags: [{ t: 'pos:v1', src: 'jmdict' }], requires: { conjugation: 'ru-verbs' }, meta: { rank: 3 } })],
    sentences: [sentence('t-s1')],
    media: [{ id: 't-a1', kind: 'audio', mime: 'audio/mpeg', file: 'a.mp3', bytes: 9 }],
    links: [{ type: 'word-sentence', from: 'jm1', to: 't-s1' }],
  }));
  test('flattens entities, fields, tags, requires, meta and links in a fixed order', () => {
    expect(toQuads(l)).toEqual([
      { s: 'jm1', p: 'kind', o: 'word', src: 't' },
      { s: 'jm1', p: 'reading', o: 'たべる', src: 't' },
      { s: 'jm1', p: 'gloss', o: 'to eat', src: 't' },
      { s: 'jm1', p: 'gloss', o: 'to have a meal', src: 't' },
      { s: 'jm1', p: 'tag', o: 'pos:v1', src: 'jmdict' },
      { s: 'jm1', p: 'requires.conjugation', o: 'ru-verbs', src: 't' },
      { s: 'jm1', p: 'meta.rank', o: 3, src: 't' },
      { s: 't-s1', p: 'kind', o: 'sentence', src: 't' },
      { s: 't-s1', p: 'text', o: '食べる。', src: 't' },
      { s: 't-a1', p: 'kind', o: 'media', src: 't' },
      { s: 't-a1', p: 'mediaKind', o: 'audio', src: 't' },
      { s: 't-a1', p: 'mime', o: 'audio/mpeg', src: 't' },
      { s: 't-a1', p: 'file', o: 'a.mp3', src: 't' },
      { s: 't-a1', p: 'bytes', o: 9, src: 't' },
      { s: 'jm1', p: 'word-sentence', o: 't-s1', src: 't' },
    ]);
  });
  test('list fields give one quad per element, furigana stays one structured value, legacy ids use legacyId', () => {
    const w = validateLexicon(lex({ words: [word('jm1', {
      written: '食べる', furigana: [['食', 'た'], ['べる']], alt: [{ reading: 'たべる' }, { written: '喰べる', reading: 'たべる' }], legacyIds: ['core:a', 'core:b'],
    })] }));
    const q = toQuads(w);
    expect(q.filter((x) => x.p === 'furigana')).toEqual([{ s: 'jm1', p: 'furigana', o: [['食', 'た'], ['べる']], src: 't' }]);
    expect(q.filter((x) => x.p === 'alt').map((x) => x.o)).toEqual([{ reading: 'たべる' }, { written: '喰べる', reading: 'たべる' }]);
    expect(q.filter((x) => x.p === 'legacyId').map((x) => x.o)).toEqual(['core:a', 'core:b']);
  });
  test('kanji readings and meanings flatten too', () => {
    const k = validateLexicon(lex({ words: [], kanji: [{ id: 'kj-98df', char: '食', meanings: ['eat', 'food'], on: ['ショク'], kun: ['た.べる'] }] }));
    expect(toQuads(k).map((x) => [x.p, x.o])).toEqual([
      ['kind', 'kanji'], ['char', '食'], ['meaning', 'eat'], ['meaning', 'food'], ['on', 'ショク'], ['kun', 'た.べる'],
    ]);
  });
});

describe('names that exist on Object.prototype are plain unknowns, never a crash', () => {
  test('a tag namespace called constructor is an unknown namespace', () => {
    rejects(lex({ words: [word('jm1', { tags: [{ t: 'constructor:x', src: 't' }] })] }), 'lexicon.words[0].tags[0].t: unknown namespace "constructor"');
  });
  test('a requires activity called constructor is an unknown activity when sections are given', () => {
    const ctx = { sections: { conjugation: ['u-verbs'] } };
    expect(() => validateLexicon(lex({ words: [word('jm1', { requires: { constructor: 'u-verbs' } })] }), ctx)).toThrow(
      'lexicon.words[0].requires.constructor: unknown activity "constructor"',
    );
  });
  test('a requires activity called constructor passes the shape-only check', () => {
    expect(validateLexicon(lex({ words: [word('jm1', { requires: { constructor: 'x' } })] })).words).toHaveLength(1);
  });
  test('a link type called constructor is an unknown link type', () => {
    rejects(lex({ links: [{ type: 'constructor', from: 'jm1', to: 'jm2' }] }), 'lexicon.links[0].type: unknown link type "constructor"');
  });
  test.each(['constructor', 'prototype'])('an unknown key called %s is named', (k) => {
    rejects(lex({ [k]: 1 }), `lexicon: unknown key "${k}"`);
    rejects(lex({ words: [word('jm1', { [k]: 1 })] }), `lexicon.words[0]: unknown key "${k}"`);
  });
});
