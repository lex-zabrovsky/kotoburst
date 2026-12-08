import { describe, expect, test } from 'vitest';
import { findGap } from '../src/activities/cloze/gap';
import type { Segments } from '../src/core/lexicon';

const ok = (r: ReturnType<typeof findGap>) => {
  if (!('gap' in r)) throw new Error(`expected a gap, got: ${r.reason}`);
  return r.gap;
};
const reason = (r: ReturnType<typeof findGap>) => {
  if ('gap' in r) throw new Error('expected a reason');
  return r.reason;
};

const BUSY: Segments = [['最', 'さい'], ['近', 'きん'], ['、'], ['仕', 'し'], ['事', 'ごと'], ['が'], ['忙', 'いそが'], ['しいです。']];

describe('findGap: whole words', () => {
  test('a noun with kanji, answer from the furigana', () => {
    const g = ok(findGap({ written: '最近', reading: 'さいきん', pos: ['n'] }, { text: '最近、仕事が忙しいです。', furigana: BUSY }));
    expect(g).toEqual({ before: '', after: '、仕事が忙しいです。', answer: 'さいきん' });
  });
  test('an i-adjective that appears whole', () => {
    const g = ok(findGap({ written: '忙しい', reading: 'いそがしい', pos: ['adj-i'] }, { text: '最近、仕事が忙しいです。', furigana: BUSY }));
    expect(g).toEqual({ before: '最近、仕事が', after: 'です。', answer: 'いそがしい' });
  });
  test('a verb in dictionary form', () => {
    const f: Segments = [['食', 'た'], ['べるのが'], ['好', 'す'], ['きです。']];
    const g = ok(findGap({ written: '食べる', reading: 'たべる', pos: ['v1'] }, { text: '食べるのが好きです。', furigana: f }));
    expect(g).toEqual({ before: '', after: 'のが好きです。', answer: 'たべる' });
  });
  test('a kana-only word needs no furigana for its own span', () => {
    const g = ok(findGap({ reading: 'あなた', pos: ['pn'] }, { text: 'あなたは先生です。' }));
    expect(g).toEqual({ before: '', after: 'は先生です。', answer: 'あなた' });
  });
  test('a katakana word answers in hiragana', () => {
    const g = ok(findGap({ written: 'テレビ', reading: 'てれび', pos: ['n'] }, { text: 'テレビを見る。' }));
    expect(g).toEqual({ before: '', after: 'を見る。', answer: 'てれび' });
  });
});

describe('findGap: inflected forms keep the unchanging part', () => {
  test('an i-adjective in the past', () => {
    const f: Segments = [['仕', 'し'], ['事', 'ごと'], ['が'], ['忙', 'いそが'], ['しかった。']];
    const g = ok(findGap({ written: '忙しい', reading: 'いそがしい', pos: ['adj-i'] }, { text: '仕事が忙しかった。', furigana: f }));
    expect(g).toEqual({ before: '仕事が', after: 'かった。', answer: 'いそがし' });
  });
  test('a verb in the polite past', () => {
    const f: Segments = [['昨', 'きの'], ['日', 'う'], ['、'], ['肉', 'にく'], ['を'], ['食', 'た'], ['べました。']];
    const g = ok(findGap({ written: '食べる', reading: 'たべる', pos: ['v1'] }, { text: '昨日、肉を食べました。', furigana: f }));
    expect(g).toEqual({ before: '昨日、肉を', after: 'ました。', answer: 'たべ' });
  });
  test('a noun never uses a stem candidate', () => {
    expect(reason(findGap({ written: '飲む', reading: 'のむ', pos: ['n'] }, { text: '飲んで', furigana: [['飲', 'の'], ['んで']] }))).toContain('not found');
  });
});

describe('findGap: guards against a wrong gap', () => {
  test('a one-character kana stem is not used', () => {
    expect(reason(findGap({ reading: 'いる', pos: ['v1'] }, { text: 'いません。' }))).toContain('not found');
  });
  test('a kana word whose full reading occurs once is found even when its first letter occurs earlier', () => {
    const g = ok(findGap({ reading: 'いる', pos: ['v1'] }, { text: 'いつも家にいる。', furigana: [['いつも'], ['家', 'いえ'], ['にいる。']] }));
    expect(g).toMatchObject({ before: 'いつも家に', after: '。', answer: 'いる' });
  });
  test('a kana candidate that occurs twice is ambiguous', () => {
    expect(reason(findGap({ reading: 'いる', pos: ['v1'] }, { text: 'いるといる。' }))).toContain('ambiguous');
  });
  test('a span that cuts a furigana segment with a reading is left out', () => {
    expect(reason(findGap({ written: '今', reading: 'こん', pos: ['n'] }, { text: '今日', furigana: [['今日', 'きょう']] }))).toContain('furigana');
  });
  test('a kanji with no furigana is left out, never guessed', () => {
    expect(reason(findGap({ written: '聞く', reading: 'きく', pos: ['v5k'] }, { text: 'よく聞く。' }))).toContain('no reading');
  });
  test('a word that is not in the sentence', () => {
    expect(reason(findGap({ written: '水', reading: 'みず', pos: ['n'] }, { text: '私は学生です。' }))).toBe('not found in the sentence');
  });
});

describe('findGap: the cut must read the way the word does', () => {
  test('a kanji inside a compound is skipped for the later occurrence that is the word', () => {
    const f: Segments = [['私', 'わたし'], ['は'], ['哲', 'てつ'], ['学', 'がく'], ['を'], ['学', 'まな'], ['んでいます。']];
    const g = ok(findGap({ written: '学ぶ', reading: 'まなぶ', pos: ['v5b'] }, { text: '私は哲学を学んでいます。', furigana: f }));
    expect(g).toEqual({ before: '私は哲学を', after: 'んでいます。', answer: 'まな' });
  });
  test('行く in 銀行 is skipped for the 行 that is the verb', () => {
    const f: Segments = [['銀', 'ぎん'], ['行', 'こう'], ['に'], ['行', 'い'], ['きます。']];
    const g = ok(findGap({ written: '行く', reading: 'いく', pos: ['v5k-s'] }, { text: '銀行に行きます。', furigana: f }));
    expect(g).toMatchObject({ before: '銀行に', after: 'きます。', answer: 'い' });
  });
  test('来る takes き, こ or く, so 来週 is skipped and 来ます is the gap', () => {
    const f: Segments = [['来', 'らい'], ['週', 'しゅう'], ['、'], ['友', 'とも'], ['達', 'だち'], ['が'], ['来', 'き'], ['ます。']];
    const g = ok(findGap({ written: '来る', reading: 'くる', pos: ['vk'] }, { text: '来週、友達が来ます。', furigana: f }));
    expect(g).toMatchObject({ before: '来週、友達が', after: 'ます。', answer: 'き' });
  });
  test('the first occurrence that reads right is the leftmost one', () => {
    const f: Segments = [['水', 'みず'], ['を'], ['飲', 'の'], ['む。'], ['水', 'みず'], ['が'], ['好', 'す'], ['き。']];
    const g = ok(findGap({ written: '水', reading: 'みず', pos: ['n'] }, { text: '水を飲む。水が好き。', furigana: f }));
    expect(g).toMatchObject({ before: '', after: 'を飲む。水が好き。', answer: 'みず' });
  });
  test('a word read two ways (なに, なん) accepts either', () => {
    const f: Segments = [['何', 'なん'], ['時', 'じ'], ['ですか。']];
    expect(ok(findGap({ written: '何', reading: 'なに', alts: ['なん'], pos: ['pn'] }, { text: '何時ですか。', furigana: f })).answer).toBe('なん');
  });
  test('when no occurrence reads the way the word does, the word is left out', () => {
    const f: Segments = [['一', 'ひと'], ['人', 'り'], ['で']];
    expect(reason(findGap({ written: '人', reading: 'ひと', pos: ['n'] }, { text: '一人で', furigana: f }))).toContain('reads it differently');
  });
});

describe('findGap: real mismatches stay left out', () => {
  test.each([
    ['かかる', 'かかる', ['v5r'], '綺麗なカレンダーが掛かっていますね。'],
    ['早い', 'はやい', ['adj-i'], '彼は走るのが速い。'],
    ['愛する', 'あいする', ['vs-s', 'vt'], '私は家族を愛しています。'],
  ])('%s', (written, reading, pos, text) => {
    expect(reason(findGap({ written, reading, pos }, { text }))).toBe('not found in the sentence');
  });
});
