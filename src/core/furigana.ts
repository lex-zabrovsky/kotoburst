import type { FuriganaMode } from './settings';
import type { CardRecord } from './types';

/** How many times a card is shown with furigana in Auto before the learner is trusted to read it. */
export const FURIGANA_ENCOUNTERS = 3;

/**
 * Whether the prompt of a card shows furigana. Auto shows it while the card is new (no record, or fewer than
 * `FURIGANA_ENCOUNTERS` answers) and again after a wrong answer (`streak` is 0) until the next correct one.
 */
export function showFurigana(mode: FuriganaMode, record?: CardRecord): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return !record || record.n < FURIGANA_ENCOUNTERS || record.streak === 0;
}
