import { describe, expect, test } from 'vitest';
import { conjugationActivity } from '../src/activities/conjugation';
import type { Deck, Item } from '../src/core/content';
import { emptyProgress } from '../src/core/progress-file';
import { pickCard } from '../src/core/scheduler';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { parseCommand } from '../src/ux/commands';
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
  test('run, brief and hub', () => {
    expect(parseCommand('run conjugation', acts)).toEqual({ kind: 'go', hash: '#/mission/conjugation' });
    expect(parseCommand('  M noun ', acts)).toEqual({ kind: 'go', hash: '#/mission/noun' });
    expect(parseCommand('/brief con', acts)).toEqual({ kind: 'go', hash: '#/briefing/conjugation' });
    expect(parseCommand('hub', acts)).toEqual({ kind: 'go', hash: '#/' });
  });
  test('a bare activity name runs it, matched by id prefix or title', () => {
    expect(parseCommand('nouns', acts)).toEqual({ kind: 'go', hash: '#/mission/noun' });
    expect(parseCommand('ます', acts)).toEqual({ kind: 'go', hash: '#/mission/conjugation' });
  });
  test('settings, help, and what it cannot read', () => {
    expect(parseCommand('settings', acts)).toEqual({ kind: 'settings' });
    expect(parseCommand('?', acts)).toEqual({ kind: 'help' });
    expect(parseCommand('run zzz', acts)).toEqual({ kind: 'unknown', text: 'run zzz' });
    expect(parseCommand('', acts)).toEqual({ kind: 'unknown', text: '' });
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
