import { describe, expect, test } from 'vitest';
import { validateDeck, validateLessons, type Deck } from '../src/core/content';
import { bundledSource } from '../src/content/bundled';
import { conjugate } from '../src/activities/conjugation/rules';
import { CUES } from '../src/ui/cues';
import { checkLessonAnswer } from '../src/core/lesson';

const item = (id: string, over: Record<string, unknown> = {}) => ({
  id, reading: 'たべる', meaning: 'to eat', group: 'ru', requires: 'ru-verbs', ...over,
});
const deck = (over: Record<string, unknown> = {}) => ({
  id: 'd', stages: [1], items: [item('a')], ...over,
});

describe('bundled conjugation content', () => {
  test('source id is core', () => {
    expect(bundledSource.id).toBe('core');
  });
  test('deck has the 10 opening verbs in one stage', async () => {
    const d = await bundledSource.deck('conjugation');
    expect(d.items).toHaveLength(10);
    expect(d.stages).toEqual([10]);
    expect(new Set(d.items.map((i) => i.id)).size).toBe(10);
  });
  test('every item requires an existing lesson section', async () => {
    const d = await bundledSource.deck('conjugation');
    const ids = new Set((await bundledSource.lessons('conjugation')).map((s) => s.id));
    for (const i of d.items) expect(ids, `${i.id} requires ${i.requires}`).toContain(i.requires);
  });
  test('lesson sections are the six planned, in order', async () => {
    const ids = (await bundledSource.lessons('conjugation')).map((s) => s.id);
    expect(ids).toEqual(['intro', 'stems', 'ru-verbs', 'u-verbs', 'irregulars', 'which-group']);
  });
  test('group tags agree with conjugation (catches mis-tagged verbs)', async () => {
    const d = await bundledSource.deck('conjugation');
    for (const i of d.items) {
      expect(conjugate(i, 'pos').endsWith('ます'), i.id).toBe(true);
      if (i.group === 'ru') expect(conjugate(i, 'pos')).toBe(i.reading.slice(0, -1) + 'ます');
    }
  });
  test('irregulars require the irregulars section; verbs map to their group section', async () => {
    const d = await bundledSource.deck('conjugation');
    const want = { irr: 'irregulars', ru: 'ru-verbs', u: 'u-verbs' } as const;
    for (const i of d.items) expect(i.requires, i.id).toBe(want[i.group]);
  });
  test('unknown activity is rejected', async () => {
    await expect(bundledSource.deck('nope')).rejects.toThrow(/nope/);
  });
});

describe('validateDeck', () => {
  test('accepts a well-formed deck', () => {
    const d: Deck = validateDeck(deck());
    expect(d.items[0]!.id).toBe('a');
  });
  test.each([
    ['duplicate id', deck({ items: [item('a'), item('a')], stages: [2] }), /items\[1\]\.id/],
    ['unknown group', deck({ items: [item('a', { group: 'x' })] }), /items\[0\]\.group/],
    ['empty reading', deck({ items: [item('a', { reading: '' })] }), /items\[0\]\.reading/],
    ['stages not increasing', deck({ items: [item('a'), item('b')], stages: [2, 2] }), /stages/],
    ['stage beyond items', deck({ stages: [5] }), /stages/],
    ['missing requires', deck({ items: [item('a', { requires: undefined })] }), /items\[0\]\.requires/],
    ['not an object', 42, /deck/],
  ])('rejects %s', (_name, bad, re) => {
    expect(() => validateDeck(bad)).toThrow(re);
  });
});

const ex = (over: Record<string, unknown> = {}) => ({ type: 'example', jp: '水を飲みます。', reading: 'みずを のみます。', en: 'I drink water.', ...over });
const sec = (over: Record<string, unknown> = {}) => ({ id: 's', title: 'T', explainer: [{ type: 'p', text: 'hi' }], examples: [ex()], ...over });

describe('validateLessons', () => {
  test('accepts a well-formed section with a table and a question', () => {
    const ok = sec({
      explainer: [{ type: 'p', text: 'hi' }, { type: 'table', head: ['a'], rows: [['b']] }],
      question: { prompt: 'q?', answers: ['みます'], hint: 'h' },
    });
    expect(validateLessons([ok])).toHaveLength(1);
  });
  test('rejects duplicate section ids and unknown explainer block types', () => {
    expect(() => validateLessons([sec(), sec()])).toThrow(/\[1\]\.id/);
    expect(() => validateLessons([sec({ explainer: [{ type: 'zzz', text: 'x' }] })])).toThrow(/explainer\[0\]\.type/);
  });
  test('an example may not live in the explainer', () => {
    expect(() => validateLessons([sec({ explainer: [ex()] })])).toThrow(/explainer\[0\]\.type/);
  });
  test('examples and explainer must be arrays', () => {
    expect(() => validateLessons([sec({ examples: 'no' })])).toThrow(/examples/);
    expect(() => validateLessons([sec({ explainer: undefined })])).toThrow(/explainer/);
  });
});

describe('example blocks', () => {
  test('accepts an example with or without a cue', () => {
    expect(validateLessons([sec({ examples: [ex(), ex({ cue: 'conj.pos' })] })])).toHaveLength(1);
  });
  test.each(['jp', 'reading', 'en'])('rejects an example with an empty %s', (field) => {
    expect(() => validateLessons([sec({ examples: [ex({ [field]: '' })] })])).toThrow(new RegExp(`examples\\[0\\]\\.${field}`));
  });
  test('bundled lessons: every section has at least one example and a question', async () => {
    for (const s of await bundledSource.lessons('conjugation')) {
      expect(s.examples.length, s.id).toBeGreaterThanOrEqual(1);
      expect(s.question, s.id).toBeDefined();
    }
  });
  test('intro has one example per ending, in order, each with its cue', async () => {
    const intro = (await bundledSource.lessons('conjugation')).find((s) => s.id === 'intro')!;
    expect(intro.examples.map((e) => e.cue)).toEqual(['conj.pos', 'conj.neg', 'conj.past', 'conj.pneg']);
  });
  test('every example cue exists and every Japanese sentence ends with 。', async () => {
    for (const s of await bundledSource.lessons('conjugation')) {
      for (const e of s.examples) {
        if (e.cue) expect(CUES[e.cue], `${s.id}: ${e.cue}`).toBeDefined();
        expect(e.jp.endsWith('。'), e.jp).toBe(true);
        expect(e.reading.endsWith('。'), e.reading).toBe(true);
      }
    }
  });
});

describe('table cues', () => {
  const table = (extra: Record<string, unknown>) =>
    sec({ explainer: [{ type: 'table', head: ['a'], rows: [['x'], ['y']], ...extra }] });
  test('a table may carry one cue (or null) per row', () => {
    expect(validateLessons([table({ cues: ['conj.pos', null] })])).toHaveLength(1);
  });
  test('cues must match the row count and be strings or null', () => {
    expect(() => validateLessons([table({ cues: ['conj.pos'] })])).toThrow(/explainer\[0\]\.cues/);
    expect(() => validateLessons([table({ cues: ['conj.pos', 3] })])).toThrow(/explainer\[0\]\.cues/);
  });
  test('the intro endings table shows each ending its cue, in row order', async () => {
    const intro = (await bundledSource.lessons('conjugation')).find((s) => s.id === 'intro')!;
    const t = intro.explainer.find((b) => b.type === 'table');
    expect(t && t.type === 'table' ? t.cues : undefined).toEqual(['conj.pos', 'conj.neg', 'conj.past', 'conj.pneg']);
  });
});

describe('questions', () => {
  test('a question needs a prompt and at least one non-empty answer; the hint is optional', () => {
    expect(validateLessons([sec({ question: { prompt: 'q?', answers: ['あ'] } })])).toHaveLength(1);
    expect(() => validateLessons([sec({ question: { prompt: '', answers: ['あ'] } })])).toThrow(/question\.prompt/);
    expect(() => validateLessons([sec({ question: { prompt: 'q?', answers: [] } })])).toThrow(/question\.answers/);
    expect(() => validateLessons([sec({ question: { prompt: 'q?', answers: [''] } })])).toThrow(/question\.answers/);
    expect(() => validateLessons([sec({ question: { prompt: 'q?', answers: ['あ'], hint: 3 } })])).toThrow(/question\.hint/);
  });
  test('the six section ids are unchanged, so stored completions stay valid', async () => {
    const ids = (await bundledSource.lessons('conjugation')).map((s) => s.id);
    expect(ids).toEqual(['intro', 'stems', 'ru-verbs', 'u-verbs', 'irregulars', 'which-group']);
  });
  test('every bundled question accepts its own listed answers', async () => {
    for (const s of await bundledSource.lessons('conjugation')) {
      for (const a of s.question!.answers) expect(checkLessonAnswer(s.question!, a), `${s.id}: ${a}`).toBe(true);
    }
  });
});
