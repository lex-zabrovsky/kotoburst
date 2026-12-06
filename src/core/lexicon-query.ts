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

export interface Reached {
  /** The chain of link types that reached something. */
  via: string[];
  /** The entities at the end of that chain, each once, in link order. */
  ids: string[];
}

/**
 * Follows chains of link types forward from the entity (`[['word-audio'], ['word-sentence', 'sentence-audio']]`), in
 * preference order. The first chain that reaches anything wins and later chains are not consulted; the activity
 * decides what a longer route is worth. Links the index dropped (unloaded or wrong-kind ends) are not seen here.
 */
export function reach(paths: readonly (readonly string[])[]): Step<Reached> {
  if (paths.length === 0 || paths.some((p) => p.length === 0)) throw new Error('reach: needs at least one chain, and no chain may be empty');
  return (id, index) => {
    for (const chain of paths) {
      let at = [id];
      for (const type of chain) at = [...new Set(at.flatMap((from) => index.linksFrom(type, from)))];
      if (at.length > 0) return { value: { via: [...chain], ids: at } };
    }
    return { reason: `not linked via ${paths.map((p) => p.join(' > ')).join(' or ')}` };
  };
}
