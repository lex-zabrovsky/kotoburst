import type { Activity } from './activity';
import type { Deck } from './content';
import type { ProgressState } from './progress-file';
import { isDue } from './scheduler';
import type { Settings } from './settings';
import { activityStatus, summarize } from './status';
import type { Records } from './types';

export interface DashboardRow {
  id: string;
  title: string;
  lessonsDone: number;
  lessonsTotal: number;
  seen: number;
  solid: number;
  due: number;
}

export interface Dashboard {
  totals: { seen: number; solid: number; percentCorrect: number | null; due: number };
  rows: DashboardRow[];
}

/** Overall stats from stored card records only. Records of activities not listed are ignored. */
export function dashboard(o: {
  activities: Activity[];
  decks: Record<string, Deck>;
  sections: Record<string, string[]>;
  sourceId: string;
  settings: Settings;
  progress: ProgressState;
  nowMin: number;
}): Dashboard {
  const all: Records = {};
  const rows = o.activities.map((a): DashboardRow => {
    const mine: Records = {};
    for (const [id, r] of Object.entries(o.progress.cards)) {
      if (id.startsWith(`${a.id}:`)) mine[id] = r;
    }
    Object.assign(all, mine);
    const s = summarize({ ...o.progress, cards: mine });
    const st = activityStatus({
      activity: a, deck: o.decks[a.id]!, sections: o.sections[a.id] ?? [],
      sourceId: o.sourceId, settings: o.settings, progress: o.progress, nowMin: o.nowMin,
    });
    return {
      id: a.id, title: a.title, lessonsDone: st.lessonsDone, lessonsTotal: st.lessonsTotal,
      seen: s.seen, solid: s.solid, due: Object.values(mine).filter((r) => isDue(r, o.nowMin)).length,
    };
  });
  const t = summarize({ ...o.progress, cards: all });
  return {
    totals: { seen: t.seen, solid: t.solid, percentCorrect: t.percentCorrect, due: rows.reduce((n, r) => n + r.due, 0) },
    rows,
  };
}
