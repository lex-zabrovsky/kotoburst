import { describe, expect, test } from 'vitest';
import { advanceDelayMs, burstCount, comboLabel, meterPercent, shimmerSeconds, stopHoldMs } from '../src/ui/feedback';

describe('feedback curves (values from the prototype)', () => {
  test('burstCount grows with the streak and caps at 40', () => {
    expect([burstCount(0), burstCount(3), burstCount(20)]).toEqual([8, 17, 40]);
  });
  test('advanceDelayMs shrinks with the streak and floors at 500', () => {
    expect([advanceDelayMs(0), advanceDelayMs(5), advanceDelayMs(10)]).toEqual([1200, 700, 500]);
  });
  test('stopHoldMs grows with the broken streak and caps at 2600', () => {
    expect([stopHoldMs(0), stopHoldMs(8), stopHoldMs(20)]).toEqual([1800, 2600, 2600]);
  });
  test('comboLabel is null below 2, then escalates', () => {
    expect(comboLabel(0)).toBeNull();
    expect(comboLabel(1)).toBeNull();
    expect(comboLabel(2)).toBe('Nice ×2');
    expect(comboLabel(5)).toBe('Excellent ×5');
    expect(comboLabel(7)).toBe('Unbelievable ×7');
    expect(comboLabel(12)).toBe('Unbelievable ×12');
  });
  test('meterPercent is 10 per streak step up to 100', () => {
    expect([meterPercent(0), meterPercent(3), meterPercent(15)]).toEqual([0, 30, 100]);
  });
  test('shimmerSeconds speeds up but never below 0.22', () => {
    expect(shimmerSeconds(0)).toBeCloseTo(0.6);
    expect(shimmerSeconds(50)).toBe(0.22);
  });
});
