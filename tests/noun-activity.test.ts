import { describe, expect, test } from 'vitest';
import { clozeActivity } from '../src/activities/cloze';
import { nounActivity } from '../src/activities/noun';
import type { Deck, Item } from '../src/core/content';
import { emptyProgress } from '../src/core/progress-file';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import type { CardRecord } from '../src/core/types';

const recent: Item = { id: 'jm9100001', reading: 'さいきん', kanji: '最近', meaning: 'recently, lately' };
const bridge: Item = { id: 'jm9100002', reading: 'はし', kanji: '橋', meaning: 'bridge' };
const chopsticks: Item = { id: 'jm9100003', reading: 'はし', kanji: '箸', meaning: 'chopsticks' };
const rec = (ok: number): CardRecord => ({ n: ok + 1, ok, streak: 0, box: 1, last: 0 });

describe('nounActivity', () => {
  test('one card per noun: the written form to its reading, with the meaning as the hint', () => {
    const [card, ...rest] = nounActivity.cardsFor(recent, DEFAULT_SETTINGS, '');
    expect(rest).toEqual([]);
    expect(card).toEqual({
      id: 'noun:jm9100001.read.f', itemId: 'jm9100001', from: '最近', to: 'さいきん', ask: 'Type the reading', sub: 'recently, lately',
    });
  });
  test('a card never carries furigana: the reading is the answer', () => {
    for (const furigana of ['auto', 'on', 'off'] as const) {
      const [card] = nounActivity.cardsFor(recent, { ...DEFAULT_SETTINGS, furigana }, '');
      expect(card).not.toHaveProperty('ruby');
    }
  });
  test('an item with no written form has no card', () => {
    expect(nounActivity.cardsFor({ id: 'x', reading: 'ねこ', meaning: 'cat' }, DEFAULT_SETTINGS, '')).toEqual([]);
  });
  test('homophones are told apart by their hint', () => {
    const [a] = nounActivity.cardsFor(bridge, DEFAULT_SETTINGS, '');
    const [b] = nounActivity.cardsFor(chopsticks, DEFAULT_SETTINGS, '');
    expect(a!.to).toBe(b!.to);
    expect(a!.sub).not.toBe(b!.sub);
  });
  test('it is optional, uses the default lesson-and-depth pool and has no cue', () => {
    expect(nounActivity).toMatchObject({ id: 'noun', deckId: 'noun-lexicon', optional: true });
    expect(nounActivity.pool).toBeUndefined();
    const [card] = nounActivity.cardsFor(recent, DEFAULT_SETTINGS, '');
    expect(card).not.toHaveProperty('cue');
  });
  test('texts: why, setup and locked', () => {
    expect(nounActivity.why({} as never, recent)).toBe('最近 · さいきん');
    expect(nounActivity.setupSummary(DEFAULT_SETTINGS)).toBe('Kanji → kana');
    expect(nounActivity.lockedText!({ deckEmpty: true })).toBe('Import a lexicon with nouns (Settings, Content) to use this.');
    expect(nounActivity.lockedText!({ deckEmpty: false })).toBe('Nouns unlock in batches as you answer them correctly.');
  });
});

describe('a noun answered correctly is discovered by fill-in', () => {
  const sentence = { id: 'nounsample-s1', text: '最近、忙しいです。', before: '', after: '、忙しいです。', answer: 'さいきん' };
  const deck: Deck = { id: 'cloze-lexicon', stages: [1], items: [{ ...recent, sentence }] };
  test('one correct noun card unlocks the word', () => {
    const progress = { ...emptyProgress(), cards: { 'noun:jm9100001.read.f': rec(1) } };
    expect(clozeActivity.pool!(deck, progress, 1).map((i) => i.id)).toEqual(['jm9100001']);
  });
  test('an answer that was never right does not', () => {
    const progress = { ...emptyProgress(), cards: { 'noun:jm9100001.read.f': rec(0) } };
    expect(clozeActivity.pool!(deck, progress, 1)).toEqual([]);
  });
});
