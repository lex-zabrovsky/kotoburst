import { INTERVALS_MIN } from './scheduler';
import type { CardRecord } from './types';

/** How many answered cards fall due when. `days[0]` is tomorrow, `days[6]` the seventh day after today. */
export interface Forecast {
  now: number;
  /** Later than now, before the next local midnight. */
  today: number;
  days: number[];
  later: number;
}

export interface BoxSpread {
  /** Cards never answered. */
  new: number;
  /** Cards per review box 0..5. */
  boxes: number[];
}

const DAYS = 7;

/** Groups records by due time into local calendar days (day edges come from `Date`, so a 23 or 25 hour day is right). */
export function forecast(records: readonly CardRecord[], nowMin: number): Forecast {
  const t = new Date(nowMin * 60_000);
  // edge[k] is the start of the k-th local day after today, in minutes
  const edge = Array.from({ length: DAYS + 1 }, (_, k) =>
    new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1 + k).getTime() / 60_000,
  );
  const out: Forecast = { now: 0, today: 0, days: Array<number>(DAYS).fill(0), later: 0 };
  for (const r of records) {
    const due = r.last + (INTERVALS_MIN[r.box] ?? 0);
    if (r.box === 0 || due <= nowMin) out.now++;
    else if (due < edge[0]!) out.today++;
    else if (due >= edge[DAYS]!) out.later++;
    else out.days[edge.findIndex((e, k) => k < DAYS && due >= e && due < edge[k + 1]!)]!++;
  }
  return out;
}

export function boxSpread(records: readonly CardRecord[], newCards: number): BoxSpread {
  const boxes = Array<number>(INTERVALS_MIN.length).fill(0);
  for (const r of records) if (r.box >= 0 && r.box < boxes.length) boxes[r.box]!++;
  return { new: newCards, boxes };
}
