import type { Kind } from './lexicon';
import type { LexiconIndex } from './lexicon-index';
import type { LeftOut } from './lexicon-source';

export type StepResult<T> = { value: T } | { reason: string };
/** One test an entity must pass: a value to keep, or the reason it is left out. */
export type Step<T = unknown> = (id: string, index: LexiconIndex) => StepResult<T>;
export type Row<S extends Record<string, Step>> = { id: string } & { [K in keyof S]: S[K] extends Step<infer T> ? T : never };

/**
 * Walks the entities of a kind in `index.ids(kind)` order and runs the named steps in key order (names are
 * identifiers, not numerals). The first step with a reason leaves the entity out; otherwise the row holds each
 * step's value. The query returns a set: `sequence` still orders the deck.
 */
export function select<S extends Record<string, Step>>(
  index: LexiconIndex,
  kind: Kind,
  steps: S,
): { rows: Row<S>[]; leftOut: LeftOut[] } {
  const names = Object.keys(steps);
  if (names.includes('id')) throw new Error('select: "id" is reserved and cannot name a step');
  const rows: Row<S>[] = [];
  const leftOut: LeftOut[] = [];
  for (const id of index.ids(kind)) {
    const row: Record<string, unknown> = { id };
    let reason: string | undefined;
    for (const name of names) {
      const r = steps[name]!(id, index);
      if ('reason' in r) { reason = r.reason; break; }
      row[name] = r.value;
    }
    if (reason === undefined) rows.push(row as Row<S>);
    else leftOut.push({ id, reason });
  }
  return { rows, leftOut };
}

/** The section of `activity` that unlocks the entity (`requires.<activity>`), which must be one of `sections`. */
export function requiresSection(activity: string, sections: readonly string[]): Step<string> {
  return (id, index) => {
    const requires = index.value(id, `requires.${activity}`);
    if (typeof requires !== 'string') return { reason: `no requires.${activity}` };
    if (!sections.includes(requires)) return { reason: `requires unknown section "${requires}"` };
    return { value: requires };
  };
}
