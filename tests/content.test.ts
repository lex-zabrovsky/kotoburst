import { describe, expect, test } from 'vitest';
import { validateDeck, validateLessons, type Deck } from '../src/core/content';
import { bundledSource } from '../src/content/bundled';
import { conjugate } from '../src/activities/conjugation/rules';
import { CUES } from '../src/ui/cues';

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

describe('validateLessons', () => {
  const ok = [{ id: 's', title: 'T', blocks: [{ type: 'p', text: 'hi' }, { type: 'table', head: ['a'], rows: [['b']] }] }];
  test('accepts well-formed lessons', () => {
    expect(validateLessons(ok)).toHaveLength(1);
  });
  test('rejects duplicate section ids and bad block types', () => {
    expect(() => validateLessons([...ok, ...ok])).toThrow(/\[1\]\.id/);
    expect(() => validateLessons([{ id: 's', title: 'T', blocks: [{ type: 'zzz', text: 'x' }] }])).toThrow(/blocks\[0\]\.type/);
  });
});

describe('example blocks', () => {
  const section = (block: unknown) => [{ id: 's', title: 'T', blocks: [block] }];
  test('validateLessons accepts a well-formed example, with or without a cue', () => {
    const ex = { type: 'example', jp: '水を飲みます。', reading: 'みずを のみます。', en: 'I drink water.' };
    expect(validateLessons(section(ex))).toHaveLength(1);
    expect(validateLessons(section({ ...ex, cue: 'conj.pos' }))).toHaveLength(1);
  });
  test.each(['jp', 'reading', 'en'])('rejects an example with an empty %s', (field) => {
    const ex = { type: 'example', jp: 'あ', reading: 'あ', en: 'a', [field]: '' };
    expect(() => validateLessons(section(ex))).toThrow(new RegExp(`blocks\\[0\\]\\.${field}`));
  });
  test('bundled lessons: every section has at least one example', async () => {
    for (const s of await bundledSource.lessons('conjugation')) {
      expect(s.blocks.filter((b) => b.type === 'example').length, s.id).toBeGreaterThanOrEqual(1);
    }
  });
  test('intro has one example per ending, in order, each with its cue', async () => {
    const intro = (await bundledSource.lessons('conjugation')).find((s) => s.id === 'intro')!;
    const cues = intro.blocks.flatMap((b) => (b.type === 'example' ? [b.cue] : []));
    expect(cues).toEqual(['conj.pos', 'conj.neg', 'conj.past', 'conj.pneg']);
  });
  test('every example cue exists and every Japanese sentence ends with 。', async () => {
    for (const s of await bundledSource.lessons('conjugation')) {
      for (const b of s.blocks) {
        if (b.type !== 'example') continue;
        if (b.cue) expect(CUES[b.cue], `${s.id}: ${b.cue}`).toBeDefined();
        expect(b.jp.endsWith('。'), b.jp).toBe(true);
        expect(b.reading.endsWith('。'), b.reading).toBe(true);
      }
    }
  });
});

describe('table cues', () => {
  const table = (extra: Record<string, unknown>) => [
    { id: 's', title: 'T', blocks: [{ type: 'table', head: ['a'], rows: [['x'], ['y']], ...extra }] },
  ];
  test('a table may carry one cue (or null) per row', () => {
    expect(validateLessons(table({ cues: ['conj.pos', null] }))).toHaveLength(1);
  });
  test('cues must match the row count and be strings or null', () => {
    expect(() => validateLessons(table({ cues: ['conj.pos'] }))).toThrow(/blocks\[0\]\.cues/);
    expect(() => validateLessons(table({ cues: ['conj.pos', 3] }))).toThrow(/blocks\[0\]\.cues/);
  });
  test('the intro endings table shows each ending its cue, in row order', async () => {
    const intro = (await bundledSource.lessons('conjugation')).find((s) => s.id === 'intro')!;
    const t = intro.blocks.find((b) => b.type === 'table');
    expect(t && t.type === 'table' ? t.cues : undefined).toEqual(['conj.pos', 'conj.neg', 'conj.past', 'conj.pneg']);
  });
});
