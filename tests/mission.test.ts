import { describe, expect, test } from 'vitest';
import { MissionEngine } from '../src/core/mission';
import { conjugationActivity } from '../src/activities/conjugation';
import { bundledSource } from '../src/content/bundled';
import { DEFAULT_SETTINGS, type Settings } from '../src/core/settings';
import { emptyProgress, type ProgressState } from '../src/core/progress-file';
import type { Deck } from '../src/core/content';

const kata = (s: string) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));
let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

async function engine(opts: { lessons?: string[]; settings?: Partial<Settings>; deck?: Deck; depth?: number } = {}) {
  const deck = opts.deck ?? (await bundledSource.deck('conjugation'));
  const progress: ProgressState = { ...emptyProgress(), lessons: opts.lessons ?? [] };
  if (opts.depth !== undefined) progress.depth[deck.id] = opts.depth;
  return new MissionEngine({
    activity: conjugationActivity, deck, sourceId: 'core',
    settings: { ...DEFAULT_SETTINGS, ...opts.settings }, progress,
    now: () => 60_000 * 1000, rng,
  });
}
const RU = ['conjugation:ru-verbs'];

describe('conjugation activity cards', () => {
  test('forward card: kanji with ruby, answer is the ます form, id is namespaced', async () => {
    const deck = await bundledSource.deck('conjugation');
    const taberu = deck.items.find((i) => i.id === 'taberu')!;
    const [c] = conjugationActivity.cardsFor(taberu, DEFAULT_SETTINGS, 'core');
    expect(c).toMatchObject({
      id: 'conjugation:core:taberu.pos.f', itemId: 'taberu', from: 'たべる', to: 'たべます',
      sub: 'to eat', ruby: { base: '食べる', reading: 'たべる' },
    });
    expect(c!.ask).toContain('ます');
  });
  test('one card per enabled form; reverse swaps from/to and drops ruby', async () => {
    const deck = await bundledSource.deck('conjugation');
    const nomu = deck.items.find((i) => i.id === 'nomu')!;
    const all = { ...DEFAULT_SETTINGS, dir: 'rev' as const, forms: { pos: true, neg: true, past: true, pneg: true } };
    const cards = conjugationActivity.cardsFor(nomu, all, 'core');
    expect(cards.map((c) => c.id)).toEqual(['pos', 'neg', 'past', 'pneg'].map((f) => `conjugation:core:nomu.${f}.r`));
    expect(cards[0]).toMatchObject({ from: 'のみます', to: 'のむ' });
    expect(cards[0]!.ruby).toBeUndefined();
  });
  test('forward cards carry the cue of the form being asked for', async () => {
    const deck = await bundledSource.deck('conjugation');
    const taberu = deck.items.find((i) => i.id === 'taberu')!;
    expect(conjugationActivity.cardsFor(taberu, DEFAULT_SETTINGS, 'core')[0]!.cue).toBe('conj.pos');
  });
  test('reverse cards still carry a cue: the form of the word on screen', async () => {
    const deck = await bundledSource.deck('conjugation');
    const nomu = deck.items.find((i) => i.id === 'nomu')!;
    const all = { ...DEFAULT_SETTINGS, dir: 'rev' as const, forms: { pos: true, neg: true, past: true, pneg: true } };
    expect(conjugationActivity.cardsFor(nomu, all, 'core').map((c) => c.cue)).toEqual([
      'conj.pos', 'conj.neg', 'conj.past', 'conj.pneg',
    ]);
  });
  test('verbs without kanji have no ruby', async () => {
    const deck = await bundledSource.deck('conjugation');
    const suru = deck.items.find((i) => i.id === 'suru')!;
    expect(conjugationActivity.cardsFor(suru, DEFAULT_SETTINGS, 'core')[0]!.ruby).toBeUndefined();
  });
});

describe('MissionEngine', () => {
  test('no completed lesson → empty pool → next() is null', async () => {
    const e = await engine();
    expect(e.next()).toBeNull();
    expect(e.current()).toBeNull();
  });
  test('only items of completed lessons are asked', async () => {
    const e = await engine({ lessons: RU });
    for (let i = 0; i < 40; i++) {
      const c = e.next()!;
      expect(c.id.startsWith('conjugation:core:')).toBe(true);
      expect(['taberu', 'miru']).toContain(c.itemId);
    }
  });
  test('correct answer raises streak, box and ok', async () => {
    const e = await engine({ lessons: RU });
    const card = e.next()!;
    const r = e.answer(card.to);
    expect(r).toMatchObject({ ok: true, expected: card.to, streak: 1, prevStreak: 0, depthAdvanced: false });
    expect(r.record).toMatchObject({ box: 1, ok: 1, n: 1 });
    expect(e.stats).toEqual({ n: 1, ok: 1, streak: 1, best: 1 });
    expect(e.progress.cards[card.id]).toEqual(r.record);
  });
  test('katakana and padded answers are accepted', async () => {
    const e = await engine({ lessons: RU });
    const card = e.next()!;
    expect(e.answer(' ' + kata(card.to) + ' ').ok).toBe(true);
  });
  test('wrong answer resets the streak, remembers the old one, sends the card to box 0', async () => {
    const e = await engine({ lessons: RU });
    e.answer(e.next()!.to);
    e.answer(e.next()!.to);
    const card = e.next()!;
    const r = e.answer('ちがう');
    expect(r).toMatchObject({ ok: false, prevStreak: 2, streak: 0, expected: card.to });
    expect(r.record.box).toBe(0);
    expect(e.stats).toMatchObject({ n: 3, ok: 2, streak: 0, best: 2 });
    expect(r.why).toMatch(/^ru-verb: drop る/);
  });
  test('reverse direction: answer is the dictionary form', async () => {
    const e = await engine({ lessons: RU, settings: { dir: 'rev' } });
    const card = e.next()!;
    expect(card.id.endsWith('.pos.r')).toBe(true);
    expect(e.answer(card.to).ok).toBe(true);
  });
  test('answering twice without next() throws, as does answering with no card', async () => {
    const e = await engine({ lessons: RU });
    expect(() => e.answer('x')).toThrow();
    const card = e.next()!;
    e.answer(card.to);
    expect(() => e.answer(card.to)).toThrow();
  });
  test('a pool of exactly one card keeps returning it', async () => {
    const full = await bundledSource.deck('conjugation');
    const deck: Deck = { ...full, stages: [1] }; // depth 1 = する only
    const e = await engine({ lessons: ['conjugation:irregulars'], deck });
    for (let i = 0; i < 5; i++) expect(e.next()!.itemId).toBe('suru');
  });
  test('when the pool is mostly solid, the deck depth advances and new items enter', async () => {
    const full = await bundledSource.deck('conjugation');
    const deck: Deck = { ...full, stages: [2, 10] }; // する, くる, then the rest
    const e = await engine({ lessons: ['conjugation:irregulars', 'conjugation:ru-verbs'], deck });
    let advancedAt = -1;
    for (let i = 0; i < 40 && advancedAt < 0; i++) {
      if (e.answer(e.next()!.to).depthAdvanced) advancedAt = i;
    }
    expect(advancedAt).toBeGreaterThan(0);
    expect(e.progress.depth[deck.id]).toBe(10);
    const ids = new Set<string>();
    for (let i = 0; i < 60; i++) ids.add(e.next()!.itemId);
    expect(ids.has('taberu') || ids.has('miru')).toBe(true);
  });
  describe('drip does not run ahead through gated items', () => {
    // deck order: suru, kuru | iku, aru (u-verbs) | taberu, miru (ru-verbs)
    const staged = async () => ({ ...(await bundledSource.deck('conjugation')), stages: [2, 4, 6] });
    const master = async (e: MissionEngine, rounds: number) => {
      let advanced = false;
      for (let i = 0; i < rounds; i++) advanced = e.answer(e.next()!.to).depthAdvanced || advanced;
      return advanced;
    };
    test('skips a stage whose items are all locked and stops at the next one that adds cards', async () => {
      const deck = await staged();
      const e = await engine({ lessons: ['conjugation:irregulars', 'conjugation:ru-verbs'], deck });
      expect(await master(e, 30)).toBe(true);
      expect(e.progress.depth[deck.id]).toBe(6);
    });
    test('stays put when no later stage has anything unlocked', async () => {
      const deck = await staged();
      const e = await engine({ lessons: ['conjugation:irregulars'], deck });
      expect(await master(e, 60)).toBe(false);
      expect(e.progress.depth[deck.id] ?? 2).toBe(2);
    });
  });
  test('does not mutate the progress object it was given', async () => {
    const deck = await bundledSource.deck('conjugation');
    const progress = { ...emptyProgress(), lessons: RU };
    const e = new MissionEngine({
      activity: conjugationActivity, deck, sourceId: 'core', settings: DEFAULT_SETTINGS, progress,
      now: () => 1_000_000, rng,
    });
    e.answer(e.next()!.to);
    expect(progress.cards).toEqual({});
  });
});
