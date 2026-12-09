import { describe, expect, it } from 'vitest';
import { boxLabels, compactCount, formatInterval } from '../src/core/format';
import { INTERVALS_MIN } from '../src/core/scheduler';

describe('formatInterval', () => {
  it('names the scheduler intervals in the largest whole unit', () => {
    expect(formatInterval(10)).toBe('10 min');
    expect(formatInterval(480)).toBe('8 h');
    expect(formatInterval(1440)).toBe('1 day');
    expect(formatInterval(4320)).toBe('3 days');
    expect(formatInterval(10080)).toBe('7 days');
  });
  it('falls back to a smaller unit when the larger does not divide evenly', () => {
    expect(formatInterval(90)).toBe('90 min');
    expect(formatInterval(60)).toBe('1 h');
    expect(formatInterval(2160)).toBe('36 h');
  });
});

describe('compactCount', () => {
  it('leaves counts under a thousand alone', () => {
    expect(compactCount(0)).toBe('0');
    expect(compactCount(7)).toBe('7');
    expect(compactCount(999)).toBe('999');
  });
  it('shortens thousands to one decimal, never rounding up past the true count', () => {
    expect(compactCount(1000)).toBe('1k');
    expect(compactCount(1234)).toBe('1.2k');
    expect(compactCount(1999)).toBe('1.9k');
    expect(compactCount(9999)).toBe('9.9k');
  });
  it('drops the decimal from ten thousand up', () => {
    expect(compactCount(10_000)).toBe('10k');
    expect(compactCount(12_345)).toBe('12k');
    expect(compactCount(999_999)).toBe('999k');
  });
  it('goes to millions', () => {
    expect(compactCount(1_000_000)).toBe('1M');
    expect(compactCount(2_500_000)).toBe('2.5M');
  });
});

describe('boxLabels', () => {
  it('has one label per scheduler box, box 0 being Missed', () => {
    const labels = boxLabels();
    expect(labels).toHaveLength(INTERVALS_MIN.length);
    expect(labels).toEqual(['Missed', '10 min', '8 h', '1 day', '3 days', '7 days']);
  });
});
