import { describe, expect, test } from 'vitest';
import { advanceDelayMs, meterPercent, shimmerSeconds, stopHoldMs } from '../src/ui/feedback';

describe('feedback curves (values from the prototype)', () => {
  test('advanceDelayMs shrinks with the streak and floors at 500', () => {
    expect([advanceDelayMs(0), advanceDelayMs(5), advanceDelayMs(10)]).toEqual([1200, 700, 500]);
  });
  test('stopHoldMs grows with the broken streak and caps at 2600', () => {
    expect([stopHoldMs(0), stopHoldMs(8), stopHoldMs(20)]).toEqual([1800, 2600, 2600]);
  });
  test('meterPercent is 10 per streak step up to 100', () => {
    expect([meterPercent(0), meterPercent(3), meterPercent(15)]).toEqual([0, 30, 100]);
  });
  test('shimmerSeconds speeds up but never below 0.22', () => {
    expect(shimmerSeconds(0)).toBeCloseTo(0.6);
    expect(shimmerSeconds(50)).toBe(0.22);
  });
});
