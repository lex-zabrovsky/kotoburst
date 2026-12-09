import { describe, expect, it } from 'vitest';
import { boxLabels, formatInterval } from '../src/core/format';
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

describe('boxLabels', () => {
  it('has one label per scheduler box, box 0 being Missed', () => {
    const labels = boxLabels();
    expect(labels).toHaveLength(INTERVALS_MIN.length);
    expect(labels).toEqual(['Missed', '10 min', '8 h', '1 day', '3 days', '7 days']);
  });
});
