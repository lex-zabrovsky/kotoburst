import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { conjugationItems, groupFromPos } from '../src/activities/conjugation/lexicon';
import { bundledSource } from '../src/content/bundled';
import { buildIndex } from '../src/core/lexicon-index';
import { parseLexicon, validateLexicon, type Lexicon } from '../src/core/lexicon';

const core = (): Lexicon => parseLexicon(readFileSync('tests/fixtures/lexicon/good/core-verbs.json', 'utf8'));
const SECTIONS = ['intro', 'stems', 'ru-verbs', 'u-verbs', 'irregulars', 'which-group'];
const lex = (id: string, words: object[]): Lexicon =>
  validateLexicon({ format: 'kotoburst-lexicon', version: 1, source: { id, title: id, revision: 1, credits: [{ id: 'jmdict', name: 'J', licence: 'L', attribution: 'A' }] }, words });
const verb = (id: string, pos: string[], extra: object = {}) => ({
  id, reading: 'たべる', glosses: ['to eat', 'to have', 'to live on'],
  tags: pos.map((p) => ({ t: `pos:${p}`, src: 'jmdict' })), requires: { conjugation: 'ru-verbs' }, ...extra,
});

describe('groupFromPos', () => {
  test.each([
    [['v1'], 'ru'], [['v5u'], 'u'], [['v5k-s'], 'u'], [['v5r-i'], 'u'], [['vk'], 'irr'], [['vs-i'], 'irr'],
    [['vt', 'v1'], 'ru'],
  ])('%j is %s', (pos, group) => expect(groupFromPos(pos)).toBe(group));
  test('v5aru and v5uru (なさる, いらっしゃる) are not plain u-verbs and get no group', () => {
    expect(groupFromPos(['v5aru'])).toBeUndefined();
    expect(groupFromPos(['v5uru'])).toBeUndefined();
  });
  test('noun+suru, other parts of speech and no tags have no group', () => {
    expect(groupFromPos(['vs'])).toBeUndefined();
    expect(groupFromPos(['n'])).toBeUndefined();
    expect(groupFromPos([])).toBeUndefined();
  });
  test('tags that disagree are a conflict', () => {
    expect(groupFromPos(['v1', 'v5u'])).toBe('conflict');
  });
});

describe('conjugationItems', () => {
  test('the ten bundled verbs come out in the same order with the same reading, kanji, group and requires', async () => {
    const { items, leftOut } = conjugationItems(buildIndex([core()]), SECTIONS);
    const deck = await bundledSource.deck('conjugation');
    expect(leftOut).toEqual([]);
    expect(items.map((i) => [i.reading, i.kanji ?? '', i.group, i.requires])).toEqual(
      deck.items.map((i) => [i.reading, i.kanji ?? '', i.group, i.requires]),
    );
    for (const i of items) expect(i.meaning, i.id).not.toBe('');
  });
  test('the meaning is the first two glosses and the id is the word id', () => {
    const [item] = conjugationItems(buildIndex([lex('aaa', [verb('jm1', ['v1'])])]), SECTIONS).items;
    expect(item).toMatchObject({ id: 'jm1', meaning: 'to eat, to have', kanji: '' });
  });
  test('words that cannot be conjugated are left out with a reason, never guessed', () => {
    const l = lex('aaa', [
      verb('jm1', ['vs']),
      verb('jm2', ['v1', 'v5u']),
      verb('jm3', ['v1'], { requires: undefined }),
      verb('jm4', ['v1'], { requires: { conjugation: 'u-verbz' } }),
      verb('jm5', ['v1']),
    ]);
    const { items, leftOut } = conjugationItems(buildIndex([l]), SECTIONS);
    expect(items.map((i) => i.id)).toEqual(['jm3', 'jm5']); // jm3 states no topic: it gets its group's
    expect(leftOut.map((x) => x.id)).toEqual(['jm1', 'jm2', 'jm4']);
    expect(leftOut[0]!.reason).toMatch(/group/);
    expect(leftOut[1]!.reason).toMatch(/disagree|conflict/);
    expect(leftOut[2]!.reason).toContain('u-verbz');
  });
  test('a word that fails the group and requires reports the group reason', () => {
    const { items, leftOut } = conjugationItems(buildIndex([lex('aaa', [verb('jm1', ['vs'], { requires: undefined })])]), SECTIONS);
    expect(items).toEqual([]);
    expect(leftOut).toHaveLength(1);
    expect(leftOut[0]!.reason).toMatch(/group/);
  });
  test('a later source cannot change the group or the meaning of a word the first source describes', () => {
    const a = lex('aaa', [verb('jm1', ['v1'], { glosses: ['to eat'] })]);
    const b = lex('bbb', [verb('jm1', ['v5u'], { glosses: ['to devour'] })]);
    const { items, leftOut } = conjugationItems(buildIndex([a, b]), SECTIONS);
    expect(leftOut).toEqual([]);
    expect(items).toMatchObject([{ id: 'jm1', group: 'ru', meaning: 'to eat' }]);
  });
  test('a word shared by two sources is one item built from the first', () => {
    const a = lex('aaa', [verb('jm1', ['v1'], { reading: 'あああ' })]);
    const b = lex('bbb', [verb('jm1', ['v1'], { reading: 'いいい' })]);
    const { items } = conjugationItems(buildIndex([a, b]), SECTIONS);
    expect(items.map((i) => i.reading)).toEqual(['あああ']);
  });
});

describe('default topic by group', () => {
  const noTopic = (id: string, pos: string[]) => verb(id, pos, { requires: undefined });
  const run = (words: object[], sections = SECTIONS) => conjugationItems(buildIndex([lex('aaa', words)]), sections);

  test.each([
    [['v1'], 'ru-verbs'],
    [['v5k'], 'u-verbs'],
    [['vk'], 'irregulars'],
    [['vs-i'], 'irregulars'],
  ])('a word with pos %j and no stated topic unlocks with %s', (pos, section) => {
    const { items, leftOut } = run([noTopic('jm1', pos)]);
    expect(leftOut).toEqual([]);
    expect(items.map((i) => i.requires)).toEqual([section]);
  });

  test('a stated topic wins, even one that does not match the group', () => {
    const { items } = run([verb('jm1', ['v5k'], { requires: { conjugation: 'ru-verbs' } })]);
    expect(items.map((i) => i.requires)).toEqual(['ru-verbs']);
  });

  test('a stated unknown topic is still left out with its reason', () => {
    const { items, leftOut } = run([verb('jm1', ['v1'], { requires: { conjugation: 'nope' } })]);
    expect(items).toEqual([]);
    expect(leftOut[0]!.reason).toBe('requires unknown section "nope"');
  });

  test('without the default section the word is left out with a reason, not a throw', () => {
    const { items, leftOut } = run([noTopic('jm1', ['v1'])], ['intro']);
    expect(items).toEqual([]);
    expect(leftOut[0]!.reason).toBe('no requires.conjugation and no "ru-verbs" section');
  });

  test('a word with no verb group keeps the group reason', () => {
    const { leftOut } = run([noTopic('jm1', ['n'])]);
    expect(leftOut[0]!.reason).toBe('no verb group in its pos tags');
  });
});
