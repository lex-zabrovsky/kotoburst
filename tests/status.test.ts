import { describe, expect, test } from 'vitest';
import { activityStatus, summarize } from '../src/core/status';
import { conjugationActivity } from '../src/activities/conjugation';
import { bundledSource } from '../src/content/bundled';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { emptyProgress, type ProgressState } from '../src/core/progress-file';

const ctx = async () => ({
  activity: conjugationActivity,
  deck: await bundledSource.deck('conjugation'),
  sections: (await bundledSource.lessons('conjugation')).map((s) => s.id),
  sourceId: 'core',
  settings: DEFAULT_SETTINGS,
});

describe('activityStatus', () => {
  test('fresh install: nothing unlocked', async () => {
    const st = activityStatus({ ...(await ctx()), progress: emptyProgress(), nowMin: 0 });
    expect(st).toEqual({
      lessonsDone: 0, lessonsTotal: 6, poolItems: 0, poolCards: 0, newCards: 0, dueCards: 0, poolRecords: [],
      lockedBy: ['irregulars', 'u-verbs', 'ru-verbs'],
    });
  });
  test('completing ru-verbs unlocks two verbs; unseen cards count as new', async () => {
    const progress = { ...emptyProgress(), lessons: ['conjugation:ru-verbs'] };
    const st = activityStatus({ ...(await ctx()), progress, nowMin: 0 });
    expect(st).toMatchObject({ lessonsDone: 1, poolItems: 2, poolCards: 2, newCards: 2, dueCards: 0 });
  });
  test('poolRecords holds the records of answered pool cards only', async () => {
    const inPool = { n: 2, ok: 1, streak: 0, box: 1 as const, last: 0 };
    const progress = {
      ...emptyProgress(),
      lessons: ['conjugation:ru-verbs'],
      cards: {
        'conjugation:core:taberu.pos.f': inPool,
        'conjugation:core:taberu.neg.f': { ...inPool, box: 4 as const }, // ません is switched off: not in the pool
        'conjugation:core:nomu.pos.f': { ...inPool, box: 5 as const }, // u-verbs not read: not in the pool
      },
    };
    const st = activityStatus({ ...(await ctx()), progress, nowMin: 0 });
    expect(st.poolRecords).toEqual([inPool]);
  });
  test('lockedBy names the sections still holding items back, in deck order', async () => {
    const progress = { ...emptyProgress(), lessons: ['conjugation:ru-verbs'] };
    expect(activityStatus({ ...(await ctx()), progress, nowMin: 0 }).lockedBy).toEqual(['irregulars', 'u-verbs']);
  });
  test('reading sections that unlock nothing leaves the pool empty and lockedBy unchanged', async () => {
    const progress = { ...emptyProgress(), lessons: ['conjugation:intro', 'conjugation:stems'] };
    const st = activityStatus({ ...(await ctx()), progress, nowMin: 0 });
    expect([st.lessonsDone, st.poolCards, st.lockedBy.length]).toEqual([2, 0, 3]);
  });
  test('seen cards are due once their interval passes', async () => {
    const progress: ProgressState = {
      ...emptyProgress(), lessons: ['conjugation:ru-verbs'],
      cards: { 'conjugation:core:taberu.pos.f': { n: 1, ok: 1, streak: 1, box: 1, last: 100 } },
    };
    const early = activityStatus({ ...(await ctx()), progress, nowMin: 105 });
    const late = activityStatus({ ...(await ctx()), progress, nowMin: 110 });
    expect([early.newCards, early.dueCards]).toEqual([1, 0]);
    expect([late.newCards, late.dueCards]).toEqual([1, 1]);
  });
  test('lessons completed for another activity are ignored in the count', async () => {
    const progress = { ...emptyProgress(), lessons: ['other:ru-verbs', 'conjugation:intro'] };
    expect((await activityStatus({ ...(await ctx()), progress, nowMin: 0 })).lessonsDone).toBe(1);
  });
});

describe('summarize', () => {
  test('empty progress', () => {
    expect(summarize(emptyProgress())).toEqual({ seen: 0, solid: 0, percentCorrect: null });
  });
  test('counts seen cards, solid cards (box 3+) and overall accuracy', () => {
    const rec = (n: number, ok: number, box: 0 | 1 | 2 | 3 | 4 | 5) => ({ n, ok, streak: 0, box, last: 0 });
    const progress: ProgressState = { ...emptyProgress(), cards: { a: rec(4, 3, 3), b: rec(4, 1, 1) } };
    expect(summarize(progress)).toEqual({ seen: 2, solid: 1, percentCorrect: 50 });
  });
});
