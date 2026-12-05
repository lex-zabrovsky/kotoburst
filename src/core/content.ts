import type { Group } from '../activities/conjugation/rules';

export interface Item {
  id: string;
  reading: string;
  kanji?: string;
  meaning: string;
  group: Group;
  /** Lesson section id that must be completed before this item enters missions. */
  requires: string;
}

export interface Deck {
  id: string;
  /** Cumulative item counts at which each stage ends, strictly increasing. */
  stages: number[];
  items: Item[];
}

export type Block =
  | { type: 'p' | 'aside' | 'h'; text: string }
  | { type: 'table'; head: string[]; rows: string[][]; cues?: (string | null)[] }
  | { type: 'example'; jp: string; reading: string; en: string; cue?: string };

export interface LessonSection {
  id: string;
  title: string;
  blocks: Block[];
}

export interface ContentSource {
  id: string;
  deck(activityId: string): Promise<Deck>;
  lessons(activityId: string): Promise<LessonSection[]>;
}

const GROUPS: readonly string[] = ['u', 'ru', 'irr'];
const BLOCK_TEXT: readonly string[] = ['p', 'aside', 'h'];

function fail(path: string, why: string): never {
  throw new Error(`${path}: ${why}`);
}
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const nonEmpty = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';
const strArray = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');

export function validateDeck(d: unknown): Deck {
  if (!isObj(d)) fail('deck', 'must be an object');
  if (!nonEmpty(d.id)) fail('deck.id', 'must be a non-empty string');
  if (!Array.isArray(d.items) || d.items.length === 0) fail('deck.items', 'must be a non-empty array');
  const seen = new Set<string>();
  d.items.forEach((raw: unknown, i: number) => {
    const p = `deck.items[${i}]`;
    if (!isObj(raw)) fail(p, 'must be an object');
    if (!nonEmpty(raw.id)) fail(`${p}.id`, 'must be a non-empty string');
    if (seen.has(raw.id)) fail(`${p}.id`, `duplicate id "${raw.id}"`);
    seen.add(raw.id);
    if (!nonEmpty(raw.reading)) fail(`${p}.reading`, 'must be a non-empty string');
    if (!nonEmpty(raw.meaning)) fail(`${p}.meaning`, 'must be a non-empty string');
    if (typeof raw.group !== 'string' || !GROUPS.includes(raw.group)) fail(`${p}.group`, 'must be one of u, ru, irr');
    if (!nonEmpty(raw.requires)) fail(`${p}.requires`, 'must be a non-empty string');
    if (raw.kanji !== undefined && typeof raw.kanji !== 'string') fail(`${p}.kanji`, 'must be a string');
  });
  const stages = d.stages;
  if (!Array.isArray(stages) || stages.length === 0) fail('deck.stages', 'must be a non-empty array');
  let prev = 0;
  for (const s of stages) {
    if (!Number.isInteger(s) || s <= prev || s > d.items.length) {
      fail('deck.stages', `must be strictly increasing integers within 1..${d.items.length}`);
    }
    prev = s;
  }
  return d as unknown as Deck;
}

export function validateLessons(l: unknown): LessonSection[] {
  if (!Array.isArray(l) || l.length === 0) fail('lessons', 'must be a non-empty array');
  const seen = new Set<string>();
  l.forEach((raw: unknown, i: number) => {
    const p = `lessons[${i}]`;
    if (!isObj(raw)) fail(p, 'must be an object');
    if (!nonEmpty(raw.id)) fail(`${p}.id`, 'must be a non-empty string');
    if (seen.has(raw.id)) fail(`${p}.id`, `duplicate id "${raw.id}"`);
    seen.add(raw.id);
    if (!nonEmpty(raw.title)) fail(`${p}.title`, 'must be a non-empty string');
    if (!Array.isArray(raw.blocks)) fail(`${p}.blocks`, 'must be an array');
    raw.blocks.forEach((b: unknown, j: number) => {
      const bp = `${p}.blocks[${j}]`;
      if (!isObj(b)) fail(bp, 'must be an object');
      if (typeof b.type === 'string' && BLOCK_TEXT.includes(b.type)) {
        if (!nonEmpty(b.text)) fail(`${bp}.text`, 'must be a non-empty string');
      } else if (b.type === 'example') {
        for (const f of ['jp', 'reading', 'en'] as const) {
          if (!nonEmpty(b[f])) fail(`${bp}.${f}`, 'must be a non-empty string');
        }
        if (b.cue !== undefined && typeof b.cue !== 'string') fail(`${bp}.cue`, 'must be a string');
      } else if (b.type === 'table') {
        if (!strArray(b.head)) fail(`${bp}.head`, 'must be an array of strings');
        if (!Array.isArray(b.rows) || !b.rows.every(strArray)) fail(`${bp}.rows`, 'must be an array of string arrays');
        if (
          b.cues !== undefined &&
          (!Array.isArray(b.cues) || b.cues.length !== b.rows.length || !b.cues.every((c) => c === null || typeof c === 'string'))
        ) {
          fail(`${bp}.cues`, 'must hold one string or null per row');
        }
      } else {
        fail(`${bp}.type`, 'must be p, aside, h, example or table');
      }
    });
  });
  return l as unknown as LessonSection[];
}
