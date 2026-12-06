import { DEFAULT_BATCH } from './drip';
import type { LexiconIndex } from './lexicon-index';

export interface SequenceOptions {
  /** The owner override: these words come first, in this order. */
  pin?: readonly string[];
  /** Words that must come earlier than `id` (a word waits for those that are in the deck). */
  needs?: (id: string) => readonly string[];
}

export interface Sequenced {
  order: string[];
  stages: number[];
  warnings: string[];
}

/** N number of the effective `jlpt:nN` tag (5 for N5), if any. */
function levelOf(index: LexiconIndex, id: string): number | undefined {
  const m = /^jlpt:n([1-5])$/.exec(index.tags(id, 'jlpt')[0] ?? '');
  return m ? Number(m[1]) : undefined;
}

/** The best (lowest) `nf` number among the word's `freq:` tags; markers without digits do not count. */
function nfOf(index: LexiconIndex, id: string): number | undefined {
  const ns = index.tags(id, 'freq').map((t) => /^freq:nf(\d+)$/.exec(t)).filter((m) => m !== null).map((m) => Number(m![1]));
  return ns.length ? Math.min(...ns) : undefined;
}

/**
 * Stage ends for a deck whose items have these levels: a boundary every `batch` items counted from the previous
 * boundary, one where two neighbours both have a level and it differs, and the end of the deck.
 */
export function stagesFor(levels: readonly (number | undefined)[], batch = DEFAULT_BATCH): number[] {
  const n = levels.length;
  const stages: number[] = [];
  let last = 0;
  for (let i = 1; i < n; i++) {
    const a = levels[i - 1];
    const b = levels[i];
    if (i - last >= batch || (a !== undefined && b !== undefined && a !== b)) {
      stages.push(i);
      last = i;
    }
  }
  if (n > 0) stages.push(n);
  return stages;
}

/**
 * The learning order of `ids` (the words an activity kept, in index order). Sort key, first difference wins:
 * pin position; the load position of the source that first defines the word, so each source keeps its block and a
 * later source never moves an earlier one's words; within a block, words that source ranks before the rest, by
 * `meta.rank`; level, N5 first; lowest `nf`; position in `ids`. Level and frequency come from tags with precedence
 * applied (`index.tags`). Stages cut at a level change only between two words ordered by the derived keys (neither
 * pinned nor ranked), so a tag that an import adds to ranked words cannot shrink their stages.
 */
export function sequence(index: LexiconIndex, ids: readonly string[], o: SequenceOptions = {}): Sequenced {
  const warnings: string[] = [];
  const present = new Set(ids);
  const pinAt = new Map<string, number>();
  for (const p of o.pin ?? []) {
    if (!present.has(p)) warnings.push(`pinned word "${p}" is not in the deck`);
    else if (!pinAt.has(p)) pinAt.set(p, pinAt.size);
  }

  const derived = new Set<string>();
  const keyed = ids.map((id, pos) => {
    const origin = index.origin(id) ?? 0;
    const r = index.rank(id);
    const ranked = r !== undefined && r.source === origin;
    const level = levelOf(index, id);
    if (!ranked && !pinAt.has(id)) derived.add(id);
    return {
      id,
      key: [pinAt.get(id) ?? Infinity, origin, ranked ? 0 : 1, ranked ? r.rank : 0, level === undefined ? Infinity : 6 - level, nfOf(index, id) ?? Infinity, pos],
    };
  });
  keyed.sort((a, b) => {
    for (let i = 0; i < a.key.length; i++) {
      if (a.key[i]! !== b.key[i]!) return a.key[i]! < b.key[i]! ? -1 : 1;
    }
    return 0;
  });
  const sorted = keyed.map((k) => k.id);

  const order = o.needs ? delayByNeeds(sorted, present, o.needs, warnings) : sorted;
  return { order, stages: stagesFor(order.map((id) => (derived.has(id) ? levelOf(index, id) : undefined))), warnings };
}

/** Place each word after the in-deck words it needs; words left in a cycle go last, in sorted order. */
function delayByNeeds(sorted: readonly string[], present: ReadonlySet<string>, needs: (id: string) => readonly string[], warnings: string[]): string[] {
  const placed = new Set<string>();
  const out: string[] = [];
  let waiting: string[] = [];
  const ready = (id: string) => needs(id).every((n) => !present.has(n) || n === id || placed.has(n));
  const place = (id: string) => {
    placed.add(id);
    out.push(id);
  };
  for (const id of sorted) {
    if (!ready(id)) {
      waiting.push(id);
      continue;
    }
    place(id);
    for (let again = true; again; ) {
      again = false;
      for (const w of waiting) {
        if (ready(w)) {
          place(w);
          waiting = waiting.filter((x) => x !== w);
          again = true;
          break;
        }
      }
    }
  }
  if (waiting.length) {
    warnings.push(`needs cycle among ${waiting.join(', ')}`);
    for (const id of waiting) place(id);
  }
  return out;
}
