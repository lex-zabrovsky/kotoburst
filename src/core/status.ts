import type { Activity } from './activity';
import type { Deck } from './content';
import { poolOf, SOLID_BOX } from './drip';
import type { ProgressState } from './progress-file';
import { isDue } from './scheduler';
import type { Settings } from './settings';

export interface ActivityStatus {
  lessonsDone: number;
  lessonsTotal: number;
  poolItems: number;
  poolCards: number;
  /** Pool cards never answered yet. */
  newCards: number;
  /** Pool cards answered before whose review interval has elapsed. */
  dueCards: number;
  /** Lesson sections still holding back items inside the current depth, in deck order. */
  lockedBy: string[];
}

export function activityStatus(o: {
  activity: Activity;
  deck: Deck;
  sections: readonly string[];
  sourceId: string;
  settings: Settings;
  progress: ProgressState;
  nowMin: number;
}): ActivityStatus {
  const { activity, deck, progress } = o;
  const lessonsDone = o.sections.filter((s) => progress.lessons.includes(`${activity.id}:${s}`)).length;
  const depth = progress.depth[deck.id] ?? deck.stages[0] ?? deck.items.length;
  const items = poolOf(activity, deck, progress, depth);
  const cards = items.flatMap((i) => activity.cardsFor(i, o.settings, o.sourceId));
  let newCards = 0;
  let dueCards = 0;
  for (const c of cards) {
    const r = progress.cards[c.id];
    if (!r) newCards++;
    else if (isDue(r, o.nowMin)) dueCards++;
  }
  const lockedBy = [
    ...new Set(
      deck.items
        .slice(0, depth)
        .filter((i) => i.requires !== undefined && !progress.lessons.includes(`${activity.id}:${i.requires}`))
        .map((i) => i.requires as string),
    ),
  ];
  return {
    lessonsDone, lessonsTotal: o.sections.length, poolItems: items.length,
    poolCards: cards.length, newCards, dueCards, lockedBy,
  };
}

export function summarize(p: ProgressState): { seen: number; solid: number; percentCorrect: number | null } {
  const recs = Object.values(p.cards);
  const n = recs.reduce((a, r) => a + r.n, 0);
  const ok = recs.reduce((a, r) => a + r.ok, 0);
  return {
    seen: recs.length,
    solid: recs.filter((r) => r.box >= SOLID_BOX).length,
    percentCorrect: n > 0 ? Math.round((100 * ok) / n) : null,
  };
}
