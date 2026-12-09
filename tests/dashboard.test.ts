import { describe, expect, test } from 'vitest';
import { dashboard } from '../src/core/dashboard';
import { conjugationActivity } from '../src/activities/conjugation';
import { bundledSource } from '../src/content/bundled';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { emptyProgress, type ProgressState } from '../src/core/progress-file';

const input = async (progress: ProgressState, nowMin = 100) => ({
  activities: [conjugationActivity],
  decks: { conjugation: await bundledSource.deck('conjugation') },
  sections: { conjugation: (await bundledSource.lessons('conjugation')).map((s) => s.id) },
  sourceId: 'core',
  settings: DEFAULT_SETTINGS,
  progress,
  nowMin,
});
const rec = (n: number, ok: number, box: 0 | 1 | 2 | 3 | 4 | 5, last = 0) => ({ n, ok, streak: 0, box, last });

describe('dashboard', () => {
  test('empty progress: zero totals, no accuracy, one row per activity', async () => {
    const d = await dashboard(await input(emptyProgress()));
    expect(d.totals).toEqual({ seen: 0, solid: 0, percentCorrect: null, due: 0 });
    expect(d.rows).toEqual([
      { id: 'conjugation', title: 'ます forms', lessonsDone: 0, lessonsTotal: 6, seen: 0, solid: 0, due: 0 },
    ]);
  });

  test('counts seen, solid (box 3+) and due per activity, accuracy over its records', async () => {
    const progress: ProgressState = {
      ...emptyProgress(),
      lessons: ['conjugation:ru-verbs'],
      cards: {
        'conjugation:core:taberu.pos.f': rec(4, 3, 3), // solid, not due at minute 100
        'conjugation:core:miru.pos.f': rec(4, 1, 1), // box 1 is due after 10 minutes
      },
    };
    const d = await dashboard(await input(progress));
    expect(d.rows[0]).toMatchObject({ seen: 2, solid: 1, due: 1, lessonsDone: 1 });
    expect(d.totals).toEqual({ seen: 2, solid: 1, percentCorrect: 50, due: 1 });
  });

  test('due counts what a mission would ask now, so it agrees with the activity card', async () => {
    // A learner drilled ません and reverse earlier, then went back to the default setup (ます, forward).
    const progress: ProgressState = {
      ...emptyProgress(),
      lessons: ['conjugation:ru-verbs'],
      cards: {
        'conjugation:core:taberu.neg.f': rec(2, 1, 1), // due, but ません is switched off
        'conjugation:core:miru.pos.r': rec(2, 1, 1), // due, but reverse is switched off
        'conjugation:core:taberu.pos.f': rec(2, 1, 1), // due and in the pool
      },
    };
    const d = await dashboard(await input(progress));
    expect(d.rows[0]).toMatchObject({ seen: 3, due: 1 });
    expect(d.totals.due).toBe(1);
  });

  test('records of an activity the dashboard does not know are ignored', async () => {
    const progress: ProgressState = {
      ...emptyProgress(),
      cards: {
        'conjugation:core:taberu.pos.f': rec(4, 2, 1),
        'kanji:core:mizu.read.f': rec(100, 100, 5),
      },
    };
    const d = await dashboard(await input(progress));
    expect(d.totals.seen).toBe(1);
    expect(d.totals.percentCorrect).toBe(50);
    expect(d.rows).toHaveLength(1);
  });

  test('forecast and spread cover answered pool cards; cards outside the pool change nothing', async () => {
    const progress: ProgressState = {
      ...emptyProgress(),
      lessons: ['conjugation:ru-verbs'],
      cards: {
        'conjugation:core:taberu.pos.f': rec(4, 3, 3), // box 3, due a day after minute 0
        'conjugation:core:miru.pos.f': rec(4, 1, 1), // box 1, due after 10 minutes
        'conjugation:core:nomu.pos.f': rec(4, 3, 5), // u-verbs not read: outside the pool
      },
    };
    const d = await dashboard(await input(progress));
    expect(d.spread.boxes).toEqual([0, 1, 0, 1, 0, 0]);
    expect(d.spread.new).toBe(0); // both pool cards were answered
    expect(d.forecast.now).toBe(1);
    const f = d.forecast;
    expect(f.now + f.today + f.days.reduce((a, b) => a + b, 0) + f.later).toBe(2);
  });

  test('empty progress: all-zero forecast and spread', async () => {
    const d = await dashboard(await input(emptyProgress()));
    expect(d.forecast).toEqual({ now: 0, today: 0, days: [0, 0, 0, 0, 0, 0, 0], later: 0 });
    expect(d.spread).toEqual({ new: 0, boxes: [0, 0, 0, 0, 0, 0] });
  });
});
