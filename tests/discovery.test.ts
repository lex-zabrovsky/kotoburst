import { describe, expect, test } from 'vitest';
import type { Activity } from '../src/core/activity';
import type { Deck, Item } from '../src/core/content';
import { discoveredWords } from '../src/core/discovery';
import { poolOf, unlockedItems } from '../src/core/drip';
import { emptyProgress, type ProgressState } from '../src/core/progress-file';
import type { CardRecord } from '../src/core/types';

const rec = (ok: number): CardRecord => ({ n: ok + 1, ok, streak: 0, box: 1, last: 0 });

describe('discoveredWords', () => {
  test('a word is discovered once one of its cards was answered correctly', () => {
    expect([...discoveredWords({ 'conjugation:jm1.pos.f': rec(1) }, 'cloze')]).toEqual(['jm1']);
  });
  test('a card that was only answered wrongly does not count', () => {
    expect(discoveredWords({ 'conjugation:jm1.pos.f': rec(0) }, 'cloze').size).toBe(0);
  });
  test("the asking activity's own cards never count", () => {
    expect(discoveredWords({ 'cloze:jm2.gap.f': rec(3) }, 'cloze').size).toBe(0);
  });
  test('every activity but the asking one counts, scoped ids included', () => {
    const found = discoveredWords(
      { 'conjugation:core:jm3.pos.f': rec(2), 'kanji:jm4.read.r': rec(1), 'cloze:jm5.gap.f': rec(1) },
      'cloze',
    );
    expect([...found].sort()).toEqual(['jm3', 'jm4']);
  });
  test('keys that are not card ids are ignored', () => {
    expect(discoveredWords({ nonsense: rec(1), ':x': rec(1), 'a:': rec(1) }, 'cloze').size).toBe(0);
  });
});

describe('poolOf', () => {
  const item = (id: string, requires?: string): Item => ({ id, reading: 'x', meaning: 'm', ...(requires ? { requires } : {}) } as Item);
  const deck: Deck = { id: 'd', stages: [3], items: [item('a', 's1'), item('b', 's2'), item('c', 's1')] };
  const progress: ProgressState = { ...emptyProgress(), lessons: ['act:s1'] };
  const base = { id: 'act', title: 't', blurb: 'b', deckId: 'd', cardsFor: () => [], why: () => '', setupSummary: () => '' } satisfies Activity;

  test('without a pool hook it is the lesson-and-depth pool', () => {
    expect(poolOf(base, deck, progress, 2).map((i) => i.id)).toEqual(unlockedItems(deck, 'act', 2, progress.lessons).map((i) => i.id));
    expect(poolOf(base, deck, progress, 2).map((i) => i.id)).toEqual(['a']);
  });
  test('with a pool hook it is what the hook returns', () => {
    const act: Activity = { ...base, pool: (d) => [d.items[1]!] };
    expect(poolOf(act, deck, progress, 3).map((i) => i.id)).toEqual(['b']);
  });
  test('an item with no `requires` is unlocked by the default pool', () => {
    const d: Deck = { id: 'd', stages: [1], items: [item('free')] };
    expect(unlockedItems(d, 'act', 1, []).map((i) => i.id)).toEqual(['free']);
  });
});
