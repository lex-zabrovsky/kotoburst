import { INTERVALS_MIN } from './scheduler';

/** A review interval in minutes, in the largest whole unit: 10 -> '10 min', 480 -> '8 h', 4320 -> '3 days'. */
export function formatInterval(min: number): string {
  if (min % 1440 === 0) {
    const d = min / 1440;
    return d === 1 ? '1 day' : `${d} days`;
  }
  if (min % 60 === 0) return `${min / 60} h`;
  return `${min} min`;
}

/** Labels of the review boxes, taken from the scheduler so they cannot drift from it. Box 0 holds missed cards. */
export function boxLabels(): string[] {
  return INTERVALS_MIN.map((m, box) => (box === 0 ? 'Missed' : formatInterval(m)));
}
