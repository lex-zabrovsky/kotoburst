import { describe, expect, test } from 'vitest';
import { conjugationActivity } from '../src/activities/conjugation';
import type { Deck, Item } from '../src/core/content';
import { emptyProgress } from '../src/core/progress-file';
import { pickCard } from '../src/core/scheduler';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { completions, parseCommand } from '../src/ux/commands';
import { buildLattice } from '../src/ux/lattice';
import { candidates } from '../src/ux/trace';

const item = (id: string, reading: string, extra: Partial<Item> = {}): Item => ({ id, reading, meaning: id, group: 'ru', ...extra });
const deck: Deck = {
  id: 'conjugation-lexicon',
  stages: [3],
  items: [item('a', 'たべる', { kanji: '食べる' }), item('b', 'みる', { kanji: '見る' }), item('c', 'おきる', { requires: 'later' })],
};
const base = { activity: conjugationActivity, deck, sourceId: 'core', settings: DEFAULT_SETTINGS, nowMin: 1_000_000 };
const cardA = 'conjugation:core:a.pos.f';

describe('candidates: the scheduler pick as a distribution', () => {
  test('is the pool, sums to one, and leaves out the card just shown', () => {
    const all = candidates({ ...base, progress: emptyProgress(), prevId: null });
    expect(all.map((c) => c.card.itemId).sort()).toEqual(['a', 'b']); // c is gated by a lesson
    expect(all.reduce((s, c) => s + c.p, 0)).toBeCloseTo(1);
    const rest = candidates({ ...base, progress: emptyProgress(), prevId: all[0]!.card.id });
    expect(rest).toHaveLength(1);
    expect(rest[0]!.p).toBe(1);
  });
  test('a due card outweighs one that is not due yet, and the list is sorted by p', () => {
    const progress = emptyProgress();
    progress.cards[cardA] = { n: 3, ok: 3, streak: 3, box: 3, last: base.nowMin - 10 }; // 1 day interval, answered 10 min ago
    const all = candidates({ ...base, progress, prevId: null });
    const a = all.find((c) => c.card.itemId === 'a')!;
    const b = all.find((c) => c.card.itemId === 'b')!;
    expect(b.p).toBeGreaterThan(a.p); // b is unseen (2.5), a is not due (0.3)
    expect(all[0]).toBe(b);
  });
  test('matches what pickCard does over the whole range of rng values', () => {
    const progress = emptyProgress();
    progress.cards[cardA] = { n: 1, ok: 0, streak: 0, box: 0, last: base.nowMin - 5 }; // missed: due, weight 8
    const dist = candidates({ ...base, progress, prevId: null });
    const cards = dist.map((c) => c.card);
    const N = 2000;
    const hits: Record<string, number> = {};
    for (let k = 0; k < N; k++) {
      const c = pickCard(cards, progress.cards, base.nowMin, null, () => (k + 0.5) / N)!;
      hits[c.id] = (hits[c.id] ?? 0) + 1;
    }
    for (const c of dist) expect((hits[c.card.id] ?? 0) / N).toBeCloseTo(c.p, 2);
  });
});

describe('buildLattice: every item of a deck with the state of its cards', () => {
  test('locked, new and live items, with each card box and due flag', () => {
    const progress = emptyProgress();
    progress.cards[cardA] = { n: 2, ok: 1, streak: 1, box: 2, last: base.nowMin - 600 }; // 8 h interval, 10 h ago: due
    const cells = buildLattice({ ...base, progress });
    expect(cells.map((c) => [c.id, c.state])).toEqual([['a', 'live'], ['b', 'new'], ['c', 'locked']]);
    expect(cells[0]).toMatchObject({ glyph: '食べる', cards: [{ id: cardA, box: 2, due: true, n: 2, ok: 1 }] });
    expect(cells[1]!.cards[0]).toMatchObject({ box: null, due: false });
  });
  test('shows the written form when there is one, else the reading', () => {
    const d: Deck = { ...deck, items: [item('x', 'ある')] };
    expect(buildLattice({ ...base, deck: d, progress: emptyProgress() })[0]!.glyph).toBe('ある');
    const empty: Deck = { ...deck, items: [item('y', 'する', { kanji: '' })] }; // the bundled deck marks a kana-only word with an empty kanji
    expect(buildLattice({ ...base, deck: empty, progress: emptyProgress() })[0]!.glyph).toBe('する');
  });
});

describe('parseCommand', () => {
  const acts = [{ id: 'conjugation', title: 'ます forms' }, { id: 'noun', title: 'Nouns' }];
  const go = (hash: string) => ({ kind: 'go', hash });
  test('the places: hub, dashboard, settings', () => {
    expect(parseCommand('/hub', acts)).toEqual(go('#/'));
    expect(parseCommand('/dashboard', acts)).toEqual(go('#/dashboard'));
    expect(parseCommand('/stats', acts)).toEqual(go('#/dashboard'));
    expect(parseCommand('/settings', acts)).toEqual(go('#/settings'));
    expect(parseCommand('／dashboard', acts)).toEqual(go('#/dashboard')); // full-width slash from a Japanese input method
  });
  test('mission and briefing take a type, as mission:type or with a space', () => {
    expect(parseCommand('/mission:conjugation', acts)).toEqual(go('#/mission/conjugation'));
    expect(parseCommand('/mission noun', acts)).toEqual(go('#/mission/noun'));
    expect(parseCommand('/briefing:con', acts)).toEqual(go('#/briefing/conjugation'));
    expect(parseCommand('run conjugation', acts)).toEqual(go('#/mission/conjugation'));
    expect(parseCommand('  M noun ', acts)).toEqual(go('#/mission/noun'));
  });
  test('"go" and "go to" are filler in front of any of them', () => {
    expect(parseCommand('/go hub', acts)).toEqual(go('#/'));
    expect(parseCommand('/go to dashboard', acts)).toEqual(go('#/dashboard'));
    expect(parseCommand('/go to mission:noun', acts)).toEqual(go('#/mission/noun'));
    expect(parseCommand('/go settings', acts)).toEqual(go('#/settings'));
  });
  test('a bare activity name runs it, matched by id prefix or title', () => {
    expect(parseCommand('nouns', acts)).toEqual(go('#/mission/noun'));
    expect(parseCommand('ます', acts)).toEqual(go('#/mission/conjugation'));
  });
  test('help, and what it cannot read (a mission with no type included)', () => {
    expect(parseCommand('?', acts)).toEqual({ kind: 'help' });
    expect(parseCommand('/help', acts)).toEqual({ kind: 'help' });
    expect(parseCommand('/mission', acts)).toEqual({ kind: 'unknown', text: 'mission' });
    expect(parseCommand('run zzz', acts)).toEqual({ kind: 'unknown', text: 'run zzz' });
    expect(parseCommand('', acts)).toEqual({ kind: 'unknown', text: '' });
  });
});

describe('completions', () => {
  const acts = [{ id: 'conjugation', title: 'ます forms', briefing: true }, { id: 'noun', title: 'Nouns' }];
  const ins = (t: string) => completions(t, acts).map((c) => c.insert);
  test('a bare slash lists everything, places first', () => {
    expect(ins('/')).toEqual(['/hub', '/dashboard', '/settings', '/mission:conjugation', '/mission:noun', '/briefing:conjugation', '/help']);
  });
  test('filters by what is typed, prefix matches first', () => {
    expect(ins('/d')).toEqual(['/dashboard']);
    expect(ins('/mis')).toEqual(['/mission:conjugation', '/mission:noun']);
    expect(ins('/mission:n')).toEqual(['/mission:noun']);
    expect(ins('/set')).toEqual(['/settings']);
  });
  test('knows "go" and "go to", and has nothing for text that is not a command', () => {
    expect(ins('/go to d')).toEqual(['/dashboard']);
    expect(ins('/go ')).toEqual(ins('/'));
    expect(ins('／set')).toEqual(['/settings']);
    expect(ins('/zzz')).toEqual([]);
    expect(ins('hub')).toEqual([]);
  });
  test('every completion parses to the place it names', () => {
    for (const c of completions('/', acts)) expect(parseCommand(c.insert, acts).kind, c.insert).not.toBe('unknown');
  });
});

import { entropyBits } from '../src/ux/trace';
import { spark } from '../src/ux/spark';

describe('entropyBits', () => {
  const c = (p: number) => ({ p }) as never;
  test('zero for a certain pick, one bit for two equal ones', () => {
    expect(entropyBits([c(1)])).toBe(0);
    expect(entropyBits([c(0.5), c(0.5)])).toBeCloseTo(1);
    expect(entropyBits([])).toBe(0);
  });
});

describe('spark', () => {
  test('scales to the tallest value, zero stays the lowest bar', () => {
    expect(spark([0, 4, 8])).toBe('▁▅█');
    expect(spark([0, 0])).toBe('▁▁');
    expect(spark([])).toBe('');
  });
});
