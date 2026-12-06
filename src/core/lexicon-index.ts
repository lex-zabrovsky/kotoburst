import { LINK_TYPES, toQuads, type Kind, type Lexicon, type LexLink, type Quad, type QuadObject } from './lexicon';

export interface Unresolved {
  source: string;
  link: LexLink;
  reason: string;
}

/**
 * Which `src` wins a single-valued namespace, highest first; a `src` not listed ranks below every listed one.
 * Community JLPT lists rank below JMdict and KANJIDIC2 data (backlog design notes).
 */
export const TAG_PRECEDENCE: Readonly<Record<string, readonly string[]>> = {
  jlpt: ['jmdict', 'kanjidic2'],
  grade: ['kanjidic2'],
};
/** Namespaces with one effective value per entity; every other namespace is the union over sources. */
export const SINGLE_VALUED: ReadonlySet<string> = new Set(['jlpt', 'grade']);

/** In-memory view over loaded lexicons: quads indexed by subject, kind, tag and link type. */
export interface LexiconIndex {
  /** Source ids in load order. */
  readonly sources: string[];
  /** Links left out of the index because an end is not loaded or has the wrong kind. */
  readonly unresolved: Unresolved[];
  /** `<source>:<oldItemId>` (e.g. `core:taberu`) to word id. */
  readonly legacy: ReadonlyMap<string, string>;
  kind(id: string): Kind | undefined;
  /**
   * Ids of a kind, each once, in load order: source load order, then `meta.rank`, then file order; a shared id
   * keeps its first position. This is not the learning order; `sequence` derives that.
   */
  ids(kind: Kind): string[];
  /** First source in load order that states `pred` for `id` wins. */
  value(id: string, pred: string): QuadObject | undefined;
  /** Union over all sources, without duplicates. */
  all(id: string, pred: string): QuadObject[];
  /** What the earliest source that states `pred` for `id` says; later sources add nothing (for glosses; tags go through `tags`). */
  first(id: string, pred: string): QuadObject[];
  /**
   * The effective `ns:value` tags of `id` in a namespace. A single-valued namespace (`SINGLE_VALUED`) gives the one
   * tag whose `src` ranks highest in `TAG_PRECEDENCE`, ties to the earliest source and then the first in file order;
   * any other namespace gives the union over sources in load order, without duplicates.
   */
  tags(id: string, ns: string): string[];
  /** Load position of the first source that defines the word (any source stating `kind` for it). */
  origin(id: string): number | undefined;
  /** The first `meta.rank` stated for `id`, with the load position of its source; ranks compare only within a source. */
  rank(id: string): { source: number; rank: number } | undefined;
  withTag(tag: string): string[];
  linksFrom(type: string, id: string): string[];
  linksTo(type: string, id: string): string[];
}

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
  const list = m.get(k);
  if (list) list.push(v);
  else m.set(k, [v]);
};
const same = (a: QuadObject, b: QuadObject) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function buildIndex(lexicons: readonly Lexicon[]): LexiconIndex {
  const quads = new Map<string, Quad[]>();
  const lexOf = new WeakMap<Quad, number>();
  const kinds = new Map<string, Kind>();
  const order: Record<Kind, string[]> = { word: [], kanji: [], sentence: [], media: [] };
  const ordered = new Set<string>();
  const tags = new Map<string, string[]>();
  const tagged = new Set<string>();
  const legacy = new Map<string, string>();
  const ranks = new Map<string, { source: number; rank: number }>();
  const origins = new Map<string, number>();

  for (const [li, lex] of lexicons.entries()) {
    const rank = new Map<string, number>();
    const own: { id: string; kind: Kind }[] = [];
    for (const q of toQuads(lex)) {
      if (LINK_TYPES.has(q.p)) continue;
      push(quads, q.s, q);
      lexOf.set(q, li);
      if (q.p === 'kind') {
        own.push({ id: q.s, kind: q.o as Kind });
        if (!kinds.has(q.s)) kinds.set(q.s, q.o as Kind);
        if (!origins.has(q.s)) origins.set(q.s, li);
      } else if (q.p === 'meta.rank') {
        rank.set(q.s, q.o as number);
        if (!ranks.has(q.s)) ranks.set(q.s, { source: li, rank: q.o as number });
      }
      else if (q.p === 'tag') {
        if (!tagged.has(`${q.o as string}\u0000${q.s}`)) {
          tagged.add(`${q.o as string}\u0000${q.s}`);
          push(tags, q.o as string, q.s);
        }
      } else if (q.p === 'legacyId' && !legacy.has(q.o as string)) legacy.set(q.o as string, q.s);
    }
    // Array.sort is stable, so equal ranks keep file order.
    const sorted = own.map((e, i) => ({ ...e, i })).sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || a.i - b.i);
    for (const { id, kind } of sorted) {
      if (ordered.has(`${kind}\u0000${id}`)) continue;
      ordered.add(`${kind}\u0000${id}`);
      order[kind].push(id);
    }
  }

  // A link end is "audio" or "image" for a media entity, matching the link registry.
  const endKind = (id: string): string | undefined => {
    const k = kinds.get(id);
    return k === 'media' ? (quads.get(id)!.find((q) => q.p === 'mediaKind')?.o as string) : k;
  };
  const from = new Map<string, string[]>();
  const to = new Map<string, string[]>();
  const unresolved: Unresolved[] = [];
  for (const lex of lexicons) {
    for (const link of lex.links) {
      const spec = LINK_TYPES.get(link.type)!;
      const bad = (['from', 'to'] as const).map((end) => {
        const k = endKind(link[end]);
        if (!k) return `"${link[end]}" is not loaded`;
        return k === spec[end] ? null : `"${link[end]}" is ${k}, expected ${spec[end]}`;
      }).find((r) => r !== null);
      if (bad) {
        unresolved.push({ source: lex.source.id, link, reason: bad });
        continue;
      }
      const key = `${link.type}\u0000${link.from}`;
      const f = from.get(key);
      if (f?.includes(link.to)) continue;
      push(from, key, link.to);
      push(to, `${link.type}\u0000${link.to}`, link.from);
    }
  }

  return {
    sources: lexicons.map((l) => l.source.id),
    unresolved,
    legacy,
    kind: (id) => kinds.get(id),
    ids: (kind) => [...order[kind]],
    value: (id, pred) => quads.get(id)?.find((q) => q.p === pred)?.o,
    all: (id, pred) => {
      const out: QuadObject[] = [];
      for (const q of quads.get(id) ?? []) if (q.p === pred && !out.some((o) => same(o, q.o))) out.push(q.o);
      return out;
    },
    first: (id, pred) => {
      const stated = (quads.get(id) ?? []).filter((q) => q.p === pred);
      return stated.filter((q) => lexOf.get(q) === lexOf.get(stated[0]!)).map((q) => q.o);
    },
    tags: (id, ns) => {
      const mine = (quads.get(id) ?? []).filter((q) => q.p === 'tag' && (q.o as string).startsWith(`${ns}:`));
      if (!SINGLE_VALUED.has(ns)) return [...new Set(mine.map((q) => q.o as string))];
      const order = TAG_PRECEDENCE[ns] ?? [];
      const prec = (q: Quad) => { const i = order.indexOf(q.src); return i < 0 ? order.length : i; };
      let best: Quad | undefined;
      for (const q of mine) {
        if (!best || prec(q) < prec(best) || (prec(q) === prec(best) && lexOf.get(q)! < lexOf.get(best)!)) best = q;
      }
      return best ? [best.o as string] : [];
    },
    origin: (id) => origins.get(id),
    rank: (id) => ranks.get(id),
    withTag: (tag) => [...(tags.get(tag) ?? [])],
    linksFrom: (type, id) => [...(from.get(`${type}\u0000${id}`) ?? [])],
    linksTo: (type, id) => [...(to.get(`${type}\u0000${id}`) ?? [])],
  };
}
