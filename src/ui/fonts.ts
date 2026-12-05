export interface FontChoice {
  family: string;
  label: string;
  generic: 'serif' | 'sans-serif';
}

/** Rotated per card so the learner gets used to different letterforms. */
export const FONTS: readonly FontChoice[] = [
  { family: 'Zen Kurenaido', label: 'Pen handwriting', generic: 'sans-serif' },
  { family: 'Yomogi', label: 'Casual handwriting', generic: 'sans-serif' },
  { family: 'Yusei Magic', label: 'Marker pen', generic: 'sans-serif' },
  { family: 'Klee One', label: 'Textbook pen', generic: 'serif' },
  { family: 'Zen Maru Gothic', label: 'Rounded gothic', generic: 'sans-serif' },
  { family: 'Kiwi Maru', label: 'Soft mincho', generic: 'serif' },
  { family: 'Shippori Mincho', label: 'Print mincho', generic: 'serif' },
  { family: 'Yuji Syuku', label: 'Calligraphic mincho', generic: 'serif' },
  { family: 'Dela Gothic One', label: 'Heavy display', generic: 'sans-serif' },
  { family: 'Hachi Maru Pop', label: 'Pop', generic: 'sans-serif' },
];

/** Random font index that differs from the previous one. */
export function pickFont(prevIndex: number | null, rng: () => number): number {
  let k: number;
  do {
    k = Math.floor(rng() * FONTS.length);
  } while (k === prevIndex);
  return k;
}
