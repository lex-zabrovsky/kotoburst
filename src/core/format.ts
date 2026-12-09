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

/** A count short enough for a narrow column: 999 stays, 1234 -> '1.2k', 12345 -> '12k', 2500000 -> '2.5M'. Truncates, never rounds up. */
export function compactCount(n: number): string {
  if (n < 1000) return String(n);
  const [unit, size] = n < 1_000_000 ? (['k', 1000] as const) : (['M', 1_000_000] as const);
  const tenths = Math.floor(n / (size / 10)) / 10;
  return `${n < 10 * size ? tenths : Math.floor(tenths)}${unit}`;
}

/** Labels of the review boxes, taken from the scheduler so they cannot drift from it. Box 0 holds missed cards. */
export function boxLabels(): string[] {
  return INTERVALS_MIN.map((m, box) => (box === 0 ? 'Missed' : formatInterval(m)));
}
