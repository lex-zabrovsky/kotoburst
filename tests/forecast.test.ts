process.env.TZ = 'Europe/Berlin';

import { describe, expect, test } from 'vitest';
import { boxSpread, forecast } from '../src/core/forecast';
import { INTERVALS_MIN } from '../src/core/scheduler';
import type { CardRecord } from '../src/core/types';

/** Local wall-clock time as minutes since the epoch. */
const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime() / 60_000;
/** A record in `box` that falls due at `dueMin`. */
const rec = (box: CardRecord['box'], dueMin: number): CardRecord => ({
  n: 3, ok: 2, streak: 1, box, last: dueMin - INTERVALS_MIN[box]!,
});
const NOW = at(2026, 12, 9, 10, 0);
const total = (f: ReturnType<typeof forecast>) => f.now + f.today + f.days.reduce((a, b) => a + b, 0) + f.later;

describe('forecast', () => {
  test('no records: everything zero', () => {
    expect(forecast([], NOW)).toEqual({ now: 0, today: 0, days: [0, 0, 0, 0, 0, 0, 0], later: 0 });
  });

  test('now: past, exactly now, and a missed (box 0) card', () => {
    const f = forecast([rec(1, at(2026, 12, 9, 9, 0)), rec(1, NOW), { n: 1, ok: 0, streak: 0, box: 0, last: NOW + 500 }], NOW);
    expect(f.now).toBe(3);
    expect(total(f)).toBe(3);
  });

  test('today runs to the next local midnight, tomorrow starts there', () => {
    const f = forecast(
      [rec(1, NOW + 1), rec(1, at(2026, 12, 9, 23, 59)), rec(1, at(2026, 12, 10, 0, 0)), rec(1, at(2026, 12, 10, 23, 59)), rec(1, at(2026, 12, 11, 0, 0))],
      NOW,
    );
    expect([f.today, f.days[0], f.days[1]]).toEqual([2, 2, 1]);
  });

  test('the seventh day and later', () => {
    const f = forecast([rec(5, at(2026, 12, 16, 12, 0)), rec(5, at(2026, 12, 17, 0, 0))], NOW);
    expect([f.days[6], f.later]).toEqual([1, 1]);
  });

  test('month boundary', () => {
    const f = forecast([rec(3, at(2027, 1, 2, 8, 0))], at(2026, 12, 30, 10, 0));
    expect(f.days).toEqual([0, 0, 1, 0, 0, 0, 0]);
  });

  test('daylight saving: each card lands on its local day', () => {
    // Berlin clocks go forward on 2026-03-29, so that day has 23 hours.
    const now = at(2026, 3, 28, 12, 0);
    const f = forecast([rec(3, at(2026, 3, 29, 23, 30)), rec(3, at(2026, 3, 30, 0, 30))], now);
    expect(f.days.slice(0, 3)).toEqual([1, 1, 0]);
  });

  test('a record from the future lands in its future bucket', () => {
    const f = forecast([rec(2, at(2026, 12, 12, 9, 0))], NOW);
    expect(f.days[2]).toBe(1);
    expect(total(f)).toBe(1);
  });
});

describe('boxSpread', () => {
  test('counts per box and the new cards', () => {
    expect(boxSpread([rec(0, 1), rec(3, 1), rec(3, 2), rec(5, 3)], 7)).toEqual({ new: 7, boxes: [1, 0, 0, 2, 0, 1] });
  });
  test('no records', () => {
    expect(boxSpread([], 4)).toEqual({ new: 4, boxes: [0, 0, 0, 0, 0, 0] });
  });
});
