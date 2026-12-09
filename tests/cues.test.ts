import { describe, expect, test } from 'vitest';
import { FORMS } from '../src/activities/conjugation/rules';
import { CUE_COLORS, CUES, cueColor, cueFor } from '../src/ui/cues';

describe('conjugation cues', () => {
  test('every ending has a cue whose label is the ending label', () => {
    for (const f of FORMS) expect(CUES[`conj.${f.id}`]?.label, f.id).toBe(f.label);
  });
  test('colour is polarity, the back-arrow is past', () => {
    expect(CUES['conj.pos']).toMatchObject({ tone: 'affirm', past: false });
    expect(CUES['conj.neg']).toMatchObject({ tone: 'negate', past: false });
    expect(CUES['conj.past']).toMatchObject({ tone: 'affirm', past: true });
    expect(CUES['conj.pneg']).toMatchObject({ tone: 'negate', past: true });
  });
  test('the four tone+past signatures are pairwise distinct, so no cue relies on colour alone', () => {
    const sigs = FORMS.map((f) => {
      const c = CUES[`conj.${f.id}`]!;
      return `${c.tone}/${c.past}`;
    });
    expect(new Set(sigs).size).toBe(FORMS.length);
  });
  test('cue colours avoid the correct/wrong colours of the app', () => {
    expect(CUE_COLORS).toEqual({ affirm: '#6cc4ff', negate: '#ffb454' });
    expect(Object.values(CUE_COLORS)).not.toContain('#5fd49a');
    expect(Object.values(CUE_COLORS)).not.toContain('#ff4a4a');
  });
});

describe('cueFor', () => {
  test('returns the spec for a known id', () => {
    expect(cueFor('conj.past')?.label).toBe('polite past');
  });
  test('is null for undefined or unknown ids', () => {
    expect(cueFor(undefined)).toBeNull();
    expect(cueFor('nope')).toBeNull();
  });
});

describe('cueColor', () => {
  test('is the colour of the cue tone, so the instruction line and the verb can share it', () => {
    expect(cueColor('conj.pos')).toBe(CUE_COLORS.affirm);
    expect(cueColor('conj.past')).toBe(CUE_COLORS.affirm);
    expect(cueColor('conj.neg')).toBe(CUE_COLORS.negate);
    expect(cueColor('conj.pneg')).toBe(CUE_COLORS.negate);
  });
  test('is null when the card has no cue', () => {
    expect(cueColor(undefined)).toBeNull();
    expect(cueColor('nope')).toBeNull();
  });
});
