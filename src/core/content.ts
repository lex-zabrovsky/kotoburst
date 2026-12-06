import type { Group } from '../activities/conjugation/rules';
import type { MigrationMaps } from './progress-file';
import { fail, ID_RULE, isObj, nonEmpty, strArray, validId } from './validate';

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

export type TextBlock = { type: 'p' | 'aside' | 'h'; text: string };
export type TableBlock = { type: 'table'; head: string[]; rows: string[][]; cues?: (string | null)[] };
export interface ExampleBlock {
  type: 'example';
  jp: string;
  reading: string;
  en: string;
  cue?: string;
}
/** Anything the lesson renderer can draw. */
export type Block = TextBlock | TableBlock | ExampleBlock;

/** A typed-answer check at the end of a topic. Answers are compared after `normalizeAnswer`. */
export interface Question {
  prompt: string;
  answers: string[];
  hint?: string;
}

export interface LessonSection {
  id: string;
  title: string;
  explainer: (TextBlock | TableBlock)[];
  examples: ExampleBlock[];
  question?: Question;
}

/** A general rule shown at the top of a briefing. Not a lesson: no tick, no question, no unlocking. */
export interface Insight {
  id: string;
  title: string;
  body: (TextBlock | TableBlock)[];
}

export interface ContentSource {
  id: string;
  deck(activityId: string): Promise<Deck>;
  lessons(activityId: string): Promise<LessonSection[]>;
  insights?(activityId: string): Promise<Insight[]>;
  /** Scope segment of card ids; defaults to `id`. '' gives source-independent ids (`conjugation:<wordId>.<form>.<dir>`). */
  cardScope?: string;
  /** How progress written under older card ids moves to this source's ids (see `migrateToV3`). */
  migration?: MigrationMaps;
  /** Problems found while loading that did not stop it (skipped files, unresolved links). */
  warnings?(): string[];
}

const GROUPS: readonly string[] = ['u', 'ru', 'irr'];
const BLOCK_TEXT: readonly string[] = ['p', 'aside', 'h'];


/** `sections`, when given, are the lesson section ids a `requires` may name. */
export function validateDeck(d: unknown, sections?: readonly string[]): Deck {
  if (!isObj(d)) fail('deck', 'must be an object');
  if (!validId(d.id)) fail('deck.id', ID_RULE);
  if (!Array.isArray(d.items) || d.items.length === 0) fail('deck.items', 'must be a non-empty array');
  const seen = new Set<string>();
  d.items.forEach((raw: unknown, i: number) => {
    const p = `deck.items[${i}]`;
    if (!isObj(raw)) fail(p, 'must be an object');
    if (!validId(raw.id)) fail(`${p}.id`, ID_RULE);
    if (seen.has(raw.id)) fail(`${p}.id`, `duplicate id "${raw.id}"`);
    seen.add(raw.id);
    if (!nonEmpty(raw.reading)) fail(`${p}.reading`, 'must be a non-empty string');
    if (!nonEmpty(raw.meaning)) fail(`${p}.meaning`, 'must be a non-empty string');
    if (typeof raw.group !== 'string' || !GROUPS.includes(raw.group)) fail(`${p}.group`, 'must be one of u, ru, irr');
    if (!nonEmpty(raw.requires)) fail(`${p}.requires`, 'must be a non-empty string');
    if (sections && !sections.includes(raw.requires)) fail(`${p}.requires`, `unknown section "${raw.requires}"`);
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

function validateExplainerBlock(b: unknown, bp: string): void {
  if (!isObj(b)) fail(bp, 'must be an object');
  if (typeof b.type === 'string' && BLOCK_TEXT.includes(b.type)) {
    if (!nonEmpty(b.text)) fail(`${bp}.text`, 'must be a non-empty string');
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
    fail(`${bp}.type`, 'must be p, aside, h or table');
  }
}

function validateExample(e: unknown, ep: string): void {
  if (!isObj(e)) fail(ep, 'must be an object');
  for (const f of ['jp', 'reading', 'en'] as const) {
    if (!nonEmpty(e[f])) fail(`${ep}.${f}`, 'must be a non-empty string');
  }
  if (e.cue !== undefined && typeof e.cue !== 'string') fail(`${ep}.cue`, 'must be a string');
}

function validateQuestion(q: unknown, qp: string): void {
  if (!isObj(q)) fail(qp, 'must be an object');
  if (!nonEmpty(q.prompt)) fail(`${qp}.prompt`, 'must be a non-empty string');
  if (!Array.isArray(q.answers) || q.answers.length === 0 || !q.answers.every(nonEmpty)) {
    fail(`${qp}.answers`, 'must be a non-empty array of non-empty strings');
  }
  if (q.hint !== undefined && typeof q.hint !== 'string') fail(`${qp}.hint`, 'must be a string');
}

export function validateLessons(l: unknown): LessonSection[] {
  if (!Array.isArray(l) || l.length === 0) fail('lessons', 'must be a non-empty array');
  const seen = new Set<string>();
  l.forEach((raw: unknown, i: number) => {
    const p = `lessons[${i}]`;
    if (!isObj(raw)) fail(p, 'must be an object');
    if (!validId(raw.id)) fail(`${p}.id`, ID_RULE);
    if (seen.has(raw.id)) fail(`${p}.id`, `duplicate id "${raw.id}"`);
    seen.add(raw.id);
    if (!nonEmpty(raw.title)) fail(`${p}.title`, 'must be a non-empty string');
    if (!Array.isArray(raw.explainer)) fail(`${p}.explainer`, 'must be an array');
    raw.explainer.forEach((b: unknown, j: number) => validateExplainerBlock(b, `${p}.explainer[${j}]`));
    if (!Array.isArray(raw.examples)) fail(`${p}.examples`, 'must be an array');
    raw.examples.forEach((e: unknown, j: number) => validateExample(e, `${p}.examples[${j}]`));
    if (raw.question !== undefined) validateQuestion(raw.question, `${p}.question`);
  });
  return l as unknown as LessonSection[];
}

export function validateInsights(l: unknown): Insight[] {
  if (!Array.isArray(l)) fail('insights', 'must be an array');
  const seen = new Set<string>();
  l.forEach((raw: unknown, i: number) => {
    const p = `insights[${i}]`;
    if (!isObj(raw)) fail(p, 'must be an object');
    if (!validId(raw.id)) fail(`${p}.id`, ID_RULE);
    if (seen.has(raw.id)) fail(`${p}.id`, `duplicate id "${raw.id}"`);
    seen.add(raw.id);
    if (!nonEmpty(raw.title)) fail(`${p}.title`, 'must be a non-empty string');
    if (!Array.isArray(raw.body)) fail(`${p}.body`, 'must be an array');
    raw.body.forEach((b: unknown, j: number) => validateExplainerBlock(b, `${p}.body[${j}]`));
  });
  return l as unknown as Insight[];
}
