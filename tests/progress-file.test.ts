import { describe, expect, test } from 'vitest';
import {
  emptyProgress, importLegacyV1, mergeProgress, migrateToV3, parseAny, parseProgress, ProgressParseError,
  serializeProgress, type ProgressState,
} from '../src/core/progress-file';
import { bundledSource } from '../src/content/bundled';

const ctx = async () => ({ deck: await bundledSource.deck('conjugation'), activityId: 'conjugation', sourceId: 'core' });

const sample = (): ProgressState => ({
  cards: {
    'conjugation:core:taberu.pos.f': { n: 3, ok: 2, streak: 1, box: 2, last: 100000 },
    'conjugation:core:nomu.neg.r': { n: 1, ok: 0, streak: 0, box: 0, last: 100005 },
  },
  lessons: ['conjugation:ru-verbs', 'conjugation:u-verbs'],
  depth: { 'conjugation-core': 10 },
});

describe('v2 file', () => {
  test('starts with the v2 header', () => {
    expect(serializeProgress(sample()).startsWith('#kotoburst-db v2\n')).toBe(true);
  });
  test('round-trips', () => {
    const { state, warnings } = parseProgress(serializeProgress(sample()));
    expect(warnings).toEqual([]);
    expect(state).toEqual(sample());
  });
  test('empty state round-trips', () => {
    expect(parseProgress(serializeProgress(emptyProgress())).state).toEqual(emptyProgress());
  });
});

describe('mergeProgress', () => {
  const rec = (n: number, last: number) => ({ n, ok: n, streak: 0, box: 1 as const, last });
  test('newer card line wins; tie goes to larger n', () => {
    const a: ProgressState = { cards: { x: rec(1, 10), y: rec(5, 20), z: rec(2, 5) }, lessons: [], depth: {} };
    const b: ProgressState = { cards: { x: rec(9, 11), y: rec(2, 20), w: rec(1, 1) }, lessons: [], depth: {} };
    const m = mergeProgress(a, b);
    expect(m.cards.x!.n).toBe(9);
    expect(m.cards.y!.n).toBe(5);
    expect(Object.keys(m.cards).sort()).toEqual(['w', 'x', 'y', 'z']);
  });
  test('lessons union without duplicates; depth takes the max', () => {
    const a: ProgressState = { cards: {}, lessons: ['a:1', 'a:2'], depth: { d: 10, e: 5 } };
    const b: ProgressState = { cards: {}, lessons: ['a:2', 'a:3'], depth: { d: 20 } };
    const m = mergeProgress(a, b);
    expect([...m.lessons].sort()).toEqual(['a:1', 'a:2', 'a:3']);
    expect(m.depth).toEqual({ d: 20, e: 5 });
  });
});

describe('legacy v1 import', () => {
  const legacy = '#masu-db v1\n#id\tn\tok\tstreak\tbox\tlast(min,b36)\n' +
    'たべる.pos.f\t3\t2\t1\t2\t1abc\n' +
    'のむ.neg.r\t1\t1\t1\t1\t1abd\n';
  test('maps reading ids to namespaced card ids and keeps the numbers', async () => {
    const { state, warnings } = importLegacyV1(legacy, ...Object.values(await ctx()) as [never, never, never]);
    expect(warnings).toEqual([]);
    expect(state.cards['conjugation:core:taberu.pos.f']).toEqual({ n: 3, ok: 2, streak: 1, box: 2, last: parseInt('1abc', 36) });
    expect(state.cards['conjugation:core:nomu.neg.r']).toEqual({ n: 1, ok: 1, streak: 1, box: 1, last: parseInt('1abd', 36) });
  });
  test('completes the lesson sections the imported verbs require, and no others', async () => {
    const c = await ctx();
    const { state } = importLegacyV1(legacy, c.deck, c.activityId, c.sourceId);
    expect([...state.lessons].sort()).toEqual(['conjugation:ru-verbs', 'conjugation:u-verbs']);
  });
  test('deck depth covers every imported card (rounded up to a stage boundary)', async () => {
    const c = await ctx();
    const { state } = importLegacyV1(legacy, c.deck, c.activityId, c.sourceId);
    const furthest = Math.max(...['taberu', 'nomu'].map((id) => c.deck.items.findIndex((i) => i.id === id))) + 1;
    expect(state.depth[c.deck.id]).toBeGreaterThanOrEqual(furthest);
    expect(state.depth[c.deck.id]).toBe(10);
  });
  test('a verb that is not in the bundled deck is skipped with a warning', async () => {
    const c = await ctx();
    const text = legacy + 'ぼうけんする.pos.f\t1\t1\t1\t1\t1abc\n';
    const { state, warnings } = importLegacyV1(text, c.deck, c.activityId, c.sourceId);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('ぼうけんする');
    expect(Object.keys(state.cards)).toHaveLength(2);
  });
  test('wrong header is a parse error', async () => {
    const c = await ctx();
    expect(() => importLegacyV1('#kotoburst-db v2\n', c.deck, c.activityId, c.sourceId)).toThrow(ProgressParseError);
  });
});

describe('damaged files', () => {
  const head = '#kotoburst-db v2\n';
  test('garbage and non-numeric lines are skipped with warnings, box is clamped', () => {
    const text = head +
      'card\ta:s:x.pos.f\t1\t1\t1\t9\t1abc\n' +
      'this is not a line\n' +
      'card\ta:s:y.pos.f\tfoo\t1\t1\t1\t1abc\n' +
      'card\ta:s:z.pos.f\t1\t1\t1\t1\n' +
      'depth\td\tnope\n';
    const { state, warnings } = parseProgress(text);
    expect(Object.keys(state.cards)).toEqual(['a:s:x.pos.f']);
    expect(state.cards['a:s:x.pos.f']!.box).toBe(5);
    expect(warnings.length).toBe(4);
  });
  test('missing header and empty input are parse errors', () => {
    expect(() => parseProgress('card\tx\t1\t1\t1\t1\t1\n')).toThrow(ProgressParseError);
    expect(() => parseProgress('')).toThrow(ProgressParseError);
  });
  test('parseAny dispatches on header and rejects unknown ones', async () => {
    const c = await ctx();
    expect(parseAny(serializeProgress(sample()), c).state).toEqual(sample());
    expect(parseAny('#masu-db v1\nたべる.pos.f\t1\t1\t1\t1\t1abc\n', c).state.lessons).toContain('conjugation:ru-verbs');
    expect(() => parseAny('hello', c)).toThrow(ProgressParseError);
  });
});

describe('v3 file', () => {
  const v3 = (): ProgressState => ({
    cards: { 'conjugation:jm1358280.pos.f': { n: 3, ok: 2, streak: 1, box: 2, last: 100000 } },
    lessons: ['conjugation:ru-verbs'],
    depth: { 'conjugation-lexicon': 10 },
  });
  test('serialize defaults to v2 and writes v3 on request', () => {
    expect(serializeProgress(v3()).split('\n')[0]).toBe('#kotoburst-db v2');
    expect(serializeProgress(v3(), 3).split('\n')[0]).toBe('#kotoburst-db v3');
  });
  test('a v3 file round-trips through parseProgress and parseAny', async () => {
    const text = serializeProgress(v3(), 3);
    expect(parseProgress(text).state).toEqual(v3());
    expect(parseAny(text, await ctx()).state).toEqual(v3());
  });
  test('v1 import with an empty scope writes source-independent card ids', async () => {
    const c = await ctx();
    const legacy = '#masu-db v1\nたべる.pos.f\t3\t2\t1\t2\t1abc\n';
    const { state } = importLegacyV1(legacy, c.deck, c.activityId, '');
    expect(Object.keys(state.cards)).toEqual(['conjugation:taberu.pos.f']);
  });
});

describe('migrateToV3', () => {
  const maps = {
    legacy: new Map([['core:taberu', 'jm1'], ['core:miru', 'jm2'], ['core:a', 'jm3'], ['core:b', 'jm3']]),
    decks: { 'conjugation-core': 'conjugation-lexicon' },
  };
  const rec = (last: number, n = 1) => ({ n, ok: 1, streak: 1, box: 1 as const, last });
  const state = (cards: ProgressState['cards']): ProgressState => ({
    cards, lessons: ['conjugation:ru-verbs'], depth: { 'conjugation-core': 10 },
  });

  test('card ids go through legacyIds; records, lessons kept; deck depth moves', () => {
    const { state: out, warnings } = migrateToV3(state({ 'conjugation:core:taberu.pos.f': rec(5) }), maps);
    expect(warnings).toEqual([]);
    expect(out.cards).toEqual({ 'conjugation:jm1.pos.f': rec(5) });
    expect(out.lessons).toEqual(['conjugation:ru-verbs']);
    expect(out.depth).toEqual({ 'conjugation-lexicon': 10 });
  });
  test('two legacy ids on one word keep the newer record', () => {
    const { state: out } = migrateToV3(state({ 'conjugation:core:a.pos.f': rec(5), 'conjugation:core:b.pos.f': rec(9) }), maps);
    expect(out.cards).toEqual({ 'conjugation:jm3.pos.f': rec(9) });
  });
  test('a card id with no legacy match is kept unchanged and warned about', () => {
    const { state: out, warnings } = migrateToV3(state({ 'conjugation:core:gone.pos.f': rec(5) }), maps);
    expect(out.cards).toEqual({ 'conjugation:core:gone.pos.f': rec(5) });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('conjugation:core:gone.pos.f');
  });
  test('an id already in v3 form is kept without a warning, and migrating twice changes nothing', () => {
    const once = migrateToV3(state({ 'conjugation:core:taberu.pos.f': rec(5), 'conjugation:jm2.neg.r': rec(6) }), maps);
    expect(once.warnings).toEqual([]);
    const twice = migrateToV3(once.state, maps);
    expect(twice.state).toEqual(once.state);
    expect(twice.warnings).toEqual([]);
  });
  test('depth takes the larger value when the new deck key already has one', () => {
    const s = state({});
    s.depth['conjugation-lexicon'] = 20;
    expect(migrateToV3(s, maps).state.depth).toEqual({ 'conjugation-lexicon': 20 });
  });
});
