import type { Activity } from './activity';
import type { Deck, Item } from './content';
import type { ProgressState } from './progress-file';

/** Starting values for the automatic drip; expected to be tuned by play. */
export const SOLID_BOX = 3;
export const SOLID_RATIO = 0.8;
export const DEFAULT_BATCH = 10;

/** Items in the learner's pool: within `depth`, and whose lesson section is completed. */
export function unlockedItems(deck: Deck, activityId: string, depth: number, lessons: readonly string[]): Item[] {
  const done = new Set(lessons);
  return deck.items.slice(0, depth).filter((i) => i.requires === undefined || done.has(`${activityId}:${i.requires}`));
}

/** The learner's pool for an activity: its own `pool` when it has one, else the lesson-and-depth pool. */
export function poolOf(activity: Activity, deck: Deck, progress: ProgressState, depth: number): Item[] {
  return activity.pool ? activity.pool(deck, progress, depth) : unlockedItems(deck, activity.id, depth, progress.lessons);
}

/** True when enough of the pool is solid that the next batch should be added. */
export function shouldAdvance(items: readonly Item[], isSolid: (itemId: string) => boolean): boolean {
  if (items.length === 0) return false;
  return items.filter((i) => isSolid(i.id)).length / items.length >= SOLID_RATIO;
}

/** The next stage boundary above `depth`, else one batch further; never beyond the deck. */
export function nextDepth(deck: Deck, depth: number): number {
  const stage = deck.stages.find((s) => s > depth);
  return Math.min(deck.items.length, stage ?? depth + DEFAULT_BATCH);
}
