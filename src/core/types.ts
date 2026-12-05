/** Per-card learning record. `last` is minutes since the epoch. */
export interface CardRecord {
  n: number;
  ok: number;
  streak: number;
  box: 0 | 1 | 2 | 3 | 4 | 5;
  last: number;
}

export type Records = Record<string, CardRecord>;
