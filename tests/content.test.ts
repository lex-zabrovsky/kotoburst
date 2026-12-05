import { describe, expect, test } from 'vitest';
import { validateDeck, validateLessons, type Deck } from '../src/core/content';
import { bundledSource } from '../src/content/bundled';
import { conjugate } from '../src/activities/conjugation/rules';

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
