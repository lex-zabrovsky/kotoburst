import { FORMS, type FormId } from '../activities/conjugation/rules';

/**
 * Modality cues: a glance-sized icon for "which form is this card about".
 * Colour = polarity, the glyph (✓ / ✕) repeats polarity so colour is never the only signal,
 * and a back-arrow badge marks past tense.
 */
export interface CueSpec {
  id: string;
  label: string;
  tone: 'affirm' | 'negate';
  past: boolean;
}

/** Deliberately not the app's correct/wrong green and red. */
export const CUE_COLORS: Record<CueSpec['tone'], string> = { affirm: '#6cc4ff', negate: '#ffb454' };

const CONJ: Record<FormId, Pick<CueSpec, 'tone' | 'past'>> = {
  pos: { tone: 'affirm', past: false },
  neg: { tone: 'negate', past: false },
  past: { tone: 'affirm', past: true },
  pneg: { tone: 'negate', past: true },
};

export const CUES: Record<string, CueSpec> = Object.fromEntries(
  FORMS.map((f) => [`conj.${f.id}`, { id: `conj.${f.id}`, label: f.label, ...CONJ[f.id] }]),
);

export function cueFor(id: string | undefined): CueSpec | null {
  return (id && CUES[id]) || null;
}
