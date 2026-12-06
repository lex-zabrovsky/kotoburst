import { cardId } from './card-id';
import type { Deck } from './content';
import type { CardRecord, Records } from './types';

export interface ProgressState {
  cards: Records;
  /** Completed lesson sections as "<activityId>:<sectionId>". */
  lessons: string[];
  /** Number of deck items in the learner's pool, keyed by deck id. */
  depth: Record<string, number>;
}

export class ProgressParseError extends Error {}

export const V2_HEADER = '#kotoburst-db v2';
export const V3_HEADER = '#kotoburst-db v3';
export const V1_HEADER = '#masu-db v1';

export const emptyProgress = (): ProgressState => ({ cards: {}, lessons: [], depth: {} });

/** v3 differs from v2 only in what card ids mean: `conjugation:<wordId>.<form>.<dir>` instead of `conjugation:<source>:<itemId>…`. */
export function serializeProgress(s: ProgressState, version: 2 | 3 = 2): string {
  const lines = [version === 3 ? V3_HEADER : V2_HEADER, '#card\tid\tn\tok\tstreak\tbox\tlast(min,b36)  |  lesson\tactivity:section  |  depth\tdeck\tn'];
  for (const id of Object.keys(s.cards).sort()) {
    const c = s.cards[id]!;
    lines.push(['card', id, c.n, c.ok, c.streak, c.box, Math.floor(c.last).toString(36)].join('\t'));
  }
  for (const l of [...s.lessons].sort()) lines.push(`lesson\t${l}`);
  for (const d of Object.keys(s.depth).sort()) lines.push(`depth\t${d}\t${s.depth[d]}`);
  return lines.join('\n') + '\n';
}

const clampBox = (n: number) => Math.max(0, Math.min(5, Math.round(n))) as CardRecord['box'];

function cardFrom(fields: string[]): CardRecord | null {
  const [n, ok, streak, box] = fields.slice(0, 4).map(Number) as [number, number, number, number];
  const last = parseInt((fields[4] ?? '').trim(), 36);
  if (fields.length < 5 || [n, ok, streak, box, last].some((x) => !Number.isFinite(x))) return null;
  return { n, ok, streak, box: clampBox(box), last };
}

const newer = (a: CardRecord, b: CardRecord) => (b.last > a.last || (b.last === a.last && b.n > a.n) ? b : a);

function putCard(cards: Records, id: string, rec: CardRecord) {
  const prev = cards[id];
  cards[id] = prev ? newer(prev, rec) : rec;
}

const isCurrentHeader = (h: string) => h === V2_HEADER || h === V3_HEADER;

export function parseProgress(text: string): { state: ProgressState; warnings: string[] } {
  const lines = text.split('\n');
  if (!isCurrentHeader((lines[0] ?? '').trim())) throw new ProgressParseError(`expected header "${V2_HEADER}" or "${V3_HEADER}"`);
  const state = emptyProgress();
  const warnings: string[] = [];
  const lessons = new Set<string>();
  lines.slice(1).forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const p = line.split('\t');
    const where = `line ${i + 2}`;
    if (p[0] === 'card' && p.length === 7) {
      const rec = cardFrom(p.slice(2));
      if (rec && p[1]) putCard(state.cards, p[1], rec);
      else warnings.push(`${where}: bad card line skipped`);
    } else if (p[0] === 'lesson' && p.length === 2 && p[1]!.includes(':')) {
      lessons.add(p[1]!);
    } else if (p[0] === 'depth' && p.length === 3 && Number.isInteger(Number(p[2])) && Number(p[2]) >= 0 && p[1]) {
      state.depth[p[1]] = Math.max(state.depth[p[1]] ?? 0, Number(p[2]));
    } else {
      warnings.push(`${where}: unrecognised line skipped`);
    }
  });
  state.lessons = [...lessons];
  return { state, warnings };
}

export function mergeProgress(a: ProgressState, b: ProgressState): ProgressState {
  const cards: Records = { ...a.cards };
  for (const [id, rec] of Object.entries(b.cards)) putCard(cards, id, rec);
  const depth = { ...a.depth };
  for (const [d, n] of Object.entries(b.depth)) depth[d] = Math.max(depth[d] ?? 0, n);
  return { cards, lessons: [...new Set([...a.lessons, ...b.lessons])], depth };
}

const FORM_IDS = ['pos', 'neg', 'past', 'pneg'];

/** Import a prototype `#masu-db v1` file. Ids there are `<reading>.<form>.<f|r>`. */
export function importLegacyV1(
  text: string,
  deck: Deck,
  activityId: string,
  sourceId: string,
): { state: ProgressState; warnings: string[] } {
  const lines = text.split('\n');
  if ((lines[0] ?? '').trim() !== V1_HEADER) throw new ProgressParseError(`expected header "${V1_HEADER}"`);
  const state = emptyProgress();
  const warnings: string[] = [];
  const lessons = new Set<string>();
  let furthest = 0;
  lines.slice(1).forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const p = line.split('\t');
    const where = `line ${i + 2}`;
    const parts = (p[0] ?? '').split('.');
    const dir = parts.pop();
    const form = parts.pop();
    const reading = parts.join('.');
    const rec = p.length >= 6 ? cardFrom(p.slice(1)) : null;
    if (!rec || !form || !FORM_IDS.includes(form) || (dir !== 'f' && dir !== 'r')) {
      warnings.push(`${where}: bad legacy line skipped`);
      return;
    }
    const idx = deck.items.findIndex((it) => it.reading === reading);
    if (idx < 0) {
      warnings.push(`${where}: verb "${reading}" is not in the bundled deck, skipped`);
      return;
    }
    const item = deck.items[idx]!;
    putCard(state.cards, cardId(activityId, sourceId, item.id, form, dir), rec);
    lessons.add(`${activityId}:${item.requires}`);
    furthest = Math.max(furthest, idx + 1);
  });
  state.lessons = [...lessons];
  if (furthest > 0) {
    state.depth[deck.id] = deck.stages.find((s) => s >= furthest) ?? deck.items.length;
  }
  return { state, warnings };
}

export function parseAny(
  text: string,
  /** `sourceId` '' means source-independent (v3) card ids. */
  ctx: { deck: Deck; activityId: string; sourceId: string },
): { state: ProgressState; warnings: string[] } {
  const header = (text.split('\n')[0] ?? '').trim();
  if (isCurrentHeader(header)) return parseProgress(text);
  if (header === V1_HEADER) return importLegacyV1(text, ctx.deck, ctx.activityId, ctx.sourceId);
  throw new ProgressParseError('unrecognised progress file');
}

export interface MigrationMaps {
  /** `<source>:<oldItemId>` (e.g. `core:taberu`) to the word id that replaces it. */
  legacy: ReadonlyMap<string, string>;
  /** Old deck id to new deck id, for `depth`. */
  decks: Readonly<Record<string, string>>;
}

/**
 * One-time move from `conjugation:<source>:<item>.<form>.<dir>` ids to source-independent ones.
 * Idempotent; a card with no `legacyIds` match keeps its id and is reported, never dropped.
 */
export function migrateToV3(s: ProgressState, m: MigrationMaps): { state: ProgressState; warnings: string[] } {
  const cards: Records = {};
  const warnings: string[] = [];
  for (const [id, rec] of Object.entries(s.cards)) {
    const colon = id.indexOf(':');
    const parts = id.slice(colon + 1).split('.');
    const dir = parts.pop();
    const form = parts.pop();
    const middle = parts.join('.');
    let next = id;
    if (colon > 0 && form && dir && middle.includes(':')) {
      const word = m.legacy.get(middle);
      if (word) next = cardId(id.slice(0, colon), '', word, form, dir as 'f' | 'r');
      else warnings.push(`card ${id}: no word has legacy id "${middle}", kept as is`);
    }
    putCard(cards, next, rec);
  }
  const depth: Record<string, number> = {};
  for (const [d, n] of Object.entries(s.depth)) {
    const key = m.decks[d] ?? d;
    depth[key] = Math.max(depth[key] ?? 0, n);
  }
  return { state: { cards, lessons: [...s.lessons], depth }, warnings };
}
