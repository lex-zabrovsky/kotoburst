import { describe, expect, test } from 'vitest';
import { clozeActivity } from '../src/activities/cloze';
import type { Deck, Item } from '../src/core/content';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { emptyProgress } from '../src/core/progress-file';
import type { CardRecord } from '../src/core/types';

const eat: Item = {
  id: 'jm1358280', reading: 'たべる', kanji: '食べる', meaning: 'to eat, to live on (e.g. a salary)',
  sentence: {
    id: 'kaishi-s101', text: '食べるのが好きです。', before: '', after: 'のが好きです。', answer: 'たべる',
    translation: 'I like eating.', furigana: [['食', 'た'], ['べるのが'], ['好', 'す'], ['きです。']],
    audio: { source: 'kaishi', id: 'kaishi-a12a8159a8f230039' },
  },
};
const you: Item = { id: 'jm9000001', reading: 'あなた', meaning: 'you', sentence: { id: 'kaishi-s110', text: 'あなたは先生です。', before: '', after: 'は先生です。', answer: 'あなた' } };
const deck: Deck = { id: 'cloze-lexicon', stages: [2], items: [eat, you] };
const rec = (ok: number): CardRecord => ({ n: ok + 1, ok, streak: 0, box: 1, last: 0 });

describe('clozeActivity', () => {
  test('one card per item, with the gap, the hint and the reveal', () => {
    const [card, ...rest] = clozeActivity.cardsFor(eat, DEFAULT_SETTINGS, '');
    expect(rest).toEqual([]);
    expect(card).toMatchObject({
      id: 'cloze:jm1358280.gap.f', itemId: 'jm1358280', to: 'たべる', ask: 'Fill in the gap',
      gap: { before: '', after: 'のが好きです。', hint: 'to eat' },
      reveal: {
        text: '食べるのが好きです。', translation: 'I like eating.',
        furigana: [['食', 'た'], ['べるのが'], ['好', 'す'], ['きです。']],
        audio: { source: 'kaishi', id: 'kaishi-a12a8159a8f230039' },
      },
    });
  });
  test('an item with no sentence has no card', () => {
    expect(clozeActivity.cardsFor({ id: 'x', reading: 'x', meaning: 'x' }, DEFAULT_SETTINGS, '')).toEqual([]);
  });
  test('the pool is the discovered words only', () => {
    const none = clozeActivity.pool!(deck, emptyProgress(), 2);
    expect(none).toEqual([]);
    const progress = { ...emptyProgress(), cards: { 'conjugation:jm1358280.pos.f': rec(1), 'conjugation:jm9000001.pos.f': rec(0) } };
    expect(clozeActivity.pool!(deck, progress, 2).map((i) => i.id)).toEqual(['jm1358280']);
  });
  test('its own cards never unlock a word', () => {
    const progress = { ...emptyProgress(), cards: { 'cloze:jm9000001.gap.f': rec(5) } };
    expect(clozeActivity.pool!(deck, progress, 2)).toEqual([]);
  });
  test('texts: locked, setup and why', () => {
    expect(clozeActivity.lockedText!({ deckEmpty: true })).toContain('Import a lexicon with example sentences');
    expect(clozeActivity.lockedText!({ deckEmpty: false })).toContain('answer words correctly');
    expect(clozeActivity.setupSummary(DEFAULT_SETTINGS)).toBe('Fill in the gap · kana');
    const [card] = clozeActivity.cardsFor(eat, DEFAULT_SETTINGS, '');
    expect(clozeActivity.why(card!, eat)).toBe('食べる · たべる');
    expect(clozeActivity.optional).toBe(true);
  });
});

describe('MissionEngine on a fill-in deck', () => {
  test('answers and records cards, and the depth never moves', async () => {
    const { readFileSync } = await import('node:fs');
    const { buildAppSource } = await import('../src/content/app-source');
    const { MissionEngine } = await import('../src/core/mission');
    const { parseLexicon } = await import('../src/core/lexicon');
    const sample = parseLexicon(readFileSync('tests/fixtures/anki/kaishi-sample.json', 'utf8'));
    const real = await (await buildAppSource({ lexicons: [sample] })).deck('cloze');
    const progress = { ...emptyProgress(), cards: { 'conjugation:jm1358280.pos.f': rec(1), 'conjugation:jm9000001.pos.f': rec(1) } };
    const engine = new MissionEngine({ activity: clozeActivity, deck: real, sourceId: '', settings: DEFAULT_SETTINGS, progress, now: () => 1_000_000, rng: () => 0.5 });
    for (let n = 0; n < 12; n++) {
      const card = engine.next()!;
      const r = engine.answer(card.to);
      expect(r.ok).toBe(true);
      expect(r.depthAdvanced).toBe(false);
    }
    expect(engine.progress.depth['cloze-lexicon']).toBeUndefined();
    expect(engine.progress.cards['cloze:jm1358280.gap.f']!.ok + engine.progress.cards['cloze:jm9000001.gap.f']!.ok).toBe(12);
  });
});
