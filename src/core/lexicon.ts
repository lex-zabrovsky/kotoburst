import { fail, isObj, nonEmpty, validId, ID_RE } from './validate';

/**
 * The lexicon file format: words, kanji, sentences and media joined by typed links.
 * See docs/superpowers/specs/2026-12-05-lexicon-format-design.md.
 */
export const FORMAT = 'kotoburst-lexicon';
export const VERSION = 1;

/** Every size limit in one place, so a file is cheap to refuse. */
export const LIMITS = {
  fileChars: 16_000_000,
  words: 50_000,
  kanji: 10_000,
  sentences: 100_000,
  media: 100_000,
  links: 500_000,
  credits: 50,
  mediaBytes: 5_000_000,
  mediaTotalBytes: 500_000_000,
  tagsPerEntity: 32,
  title: 120,
  text: 1000,
  gloss: 200,
  glosses: 20,
  alt: 16,
  meanings: 20,
  readings: 20,
  note: 500,
  origin: 100,
  form: 64,
} as const;

export interface Credit {
  id: string;
  name: string;
  licence: string;
  attribution: string;
  url?: string;
}
export interface LexSource {
  id: string;
  title: string;
  revision: number;
  credits: Credit[];
}
export interface Tag {
  t: string;
  src: string;
}
export interface Meta {
  note?: string;
  origin?: string;
  rank?: number;
}
/** Furigana segments: `[base]` or `[base, reading]`. */
export type Segments = (readonly [string] | readonly [string, string])[];

export interface LexWord {
  id: string;
  reading: string;
  written?: string;
  furigana?: Segments;
  alt?: { written?: string; reading: string }[];
  glosses: string[];
  tags?: Tag[];
  requires?: Record<string, string>;
  legacyIds?: string[];
  meta?: Meta;
}
export interface LexKanji {
  id: string;
  char: string;
  meanings: string[];
  on?: string[];
  kun?: string[];
  tags?: Tag[];
  meta?: Meta;
}
export interface LexSentence {
  id: string;
  text: string;
  reading?: string;
  translation?: string;
  furigana?: Segments;
  tags?: Tag[];
  meta?: Meta;
}
export interface LexMedia {
  id: string;
  kind: 'audio' | 'image';
  mime: string;
  file: string;
  bytes: number;
  tags?: Tag[];
  meta?: Meta;
}
export interface LexLink {
  type: string;
  from: string;
  to: string;
}
export interface Lexicon {
  format: typeof FORMAT;
  version: typeof VERSION;
  source: LexSource;
  words: LexWord[];
  kanji: LexKanji[];
  sentences: LexSentence[];
  media: LexMedia[];
  links: LexLink[];
}

export interface LexiconContext {
  /** Bundled lesson section ids per activity; when given, `requires` is checked against them. */
  sections?: Record<string, readonly string[]>;
}

const ID_RULE = 'must match [a-z0-9][a-z0-9_-]{0,63}';
const SOURCE_ID_RE = /^[a-z0-9]{1,24}$/;
const RESERVED_SOURCES = ['jm', 'kj'];
const HTTPS_RE = /^https:\/\/\S+$/;

/** Reject any key not in `allowed`, so a typo (`requries`) is caught instead of silently kept. */
export function strict(o: Record<string, unknown>, allowed: readonly string[], path: string): void {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) fail(path, `unknown key "${k}"`);
}

function checkSource(raw: unknown): LexSource {
  const p = 'lexicon.source';
  if (!isObj(raw)) fail(p, 'must be an object');
  strict(raw, ['id', 'title', 'revision', 'credits'], p);
  if (typeof raw.id !== 'string' || !SOURCE_ID_RE.test(raw.id)) {
    fail(`${p}.id`, 'must be 1-24 characters of a-z and 0-9 (no hyphen)');
  }
  if (RESERVED_SOURCES.includes(raw.id)) fail(`${p}.id`, `"${raw.id}" is reserved`);
  if (!nonEmpty(raw.title) || raw.title.length > LIMITS.title) fail(`${p}.title`, `must be 1-${LIMITS.title} characters`);
  if (!Number.isInteger(raw.revision) || (raw.revision as number) < 1) fail(`${p}.revision`, 'must be an integer of at least 1');
  if (!Array.isArray(raw.credits)) fail(`${p}.credits`, 'must be an array');
  if (raw.credits.length > LIMITS.credits) fail(`${p}.credits`, `at most ${LIMITS.credits}`);
  const seen = new Set<string>();
  raw.credits.forEach((c: unknown, i: number) => {
    const cp = `${p}.credits[${i}]`;
    if (!isObj(c)) fail(cp, 'must be an object');
    strict(c, ['id', 'name', 'licence', 'attribution', 'url'], cp);
    if (!validId(c.id)) fail(`${cp}.id`, ID_RULE);
    if (seen.has(c.id)) fail(`${cp}.id`, `duplicate id "${c.id}"`);
    seen.add(c.id);
    for (const f of ['name', 'licence', 'attribution'] as const) {
      if (!nonEmpty(c[f])) fail(`${cp}.${f}`, 'must be a non-empty string');
    }
    if (c.url !== undefined && (typeof c.url !== 'string' || !HTTPS_RE.test(c.url))) fail(`${cp}.url`, 'must be an https:// URL');
  });
  return raw as unknown as LexSource;
}

export type Kind = 'word' | 'kanji' | 'sentence' | 'media';
const ALL_KINDS: readonly Kind[] = ['word', 'kanji', 'sentence', 'media'];

/** Tag namespaces. Unknown namespaces are rejected; `x-<name>` is free for experiments. */
export const TAG_NAMESPACES: Record<string, { value: RegExp; on: readonly Kind[] }> = {
  jlpt: { value: /^n[1-5]$/, on: ['word', 'kanji'] },
  freq: { value: /^[a-z]+[0-9]{0,2}$/, on: ['word', 'kanji'] },
  pos: { value: /^[a-z0-9-]+$/, on: ['word'] },
  grade: { value: /^([1-9]|10)$/, on: ['kanji'] },
};
const TAG_RE = /^([a-z0-9-]+):([a-z0-9_-]+)$/;

function checkTags(raw: unknown, path: string, kind: Kind, srcIds: ReadonlySet<string>): Tag[] {
  if (!Array.isArray(raw)) fail(path, 'must be an array');
  if (raw.length > LIMITS.tagsPerEntity) fail(path, `at most ${LIMITS.tagsPerEntity}`);
  const seen = new Set<string>();
  raw.forEach((t: unknown, i: number) => {
    const tp = `${path}[${i}]`;
    if (!isObj(t)) fail(tp, 'must be an object');
    strict(t, ['t', 'src'], tp);
    const m = typeof t.t === 'string' ? TAG_RE.exec(t.t) : null;
    if (!m) fail(`${tp}.t`, 'must look like namespace:value');
    const [, ns, value] = m;
    const spec = ns!.startsWith('x-') ? { value: /^[a-z0-9_-]+$/, on: ALL_KINDS } : TAG_NAMESPACES[ns!];
    if (!spec) fail(`${tp}.t`, `unknown namespace "${ns}"`);
    if (!spec.on.includes(kind)) fail(`${tp}.t`, `${ns} is not allowed on ${kind}`);
    if (!spec.value.test(value!)) fail(`${tp}.t`, `bad value "${value}" for ${ns}`);
    if (typeof t.src !== 'string' || !srcIds.has(t.src)) {
      fail(`${tp}.src`, `"${String(t.src)}" is not a credit id or the source id`);
    }
    const key = `${t.t}\u0000${t.src}`;
    if (seen.has(key)) fail(tp, `duplicate tag "${t.t}" from "${t.src}"`);
    seen.add(key);
  });
  return raw as Tag[];
}

function checkMeta(raw: unknown, path: string): Meta {
  if (!isObj(raw)) fail(path, 'must be an object');
  strict(raw, ['note', 'origin', 'rank'], path);
  if (raw.note !== undefined && (typeof raw.note !== 'string' || raw.note.length > LIMITS.note)) {
    fail(`${path}.note`, `must be a string of at most ${LIMITS.note} characters`);
  }
  if (raw.origin !== undefined && (typeof raw.origin !== 'string' || raw.origin.length > LIMITS.origin)) {
    fail(`${path}.origin`, `must be a string of at most ${LIMITS.origin} characters`);
  }
  if (raw.rank !== undefined && (!Number.isInteger(raw.rank) || (raw.rank as number) < 0)) {
    fail(`${path}.rank`, 'must be a non-negative integer');
  }
  return raw as Meta;
}

function table(raw: unknown, name: string, max: number): unknown[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail(`lexicon.${name}`, 'must be an array');
  if (raw.length > max) fail(`lexicon.${name}`, `at most ${max}`);
  return raw;
}

export function validateLexicon(raw: unknown, _ctx: LexiconContext = {}): Lexicon {
  if (!isObj(raw)) fail('lexicon', 'must be an object');
  strict(raw, ['format', 'version', 'source', 'words', 'kanji', 'sentences', 'media', 'links'], 'lexicon');
  if (raw.format !== FORMAT) fail('lexicon.format', `must be "${FORMAT}"`);
  if (raw.version !== VERSION) fail('lexicon.version', `unsupported ${String(raw.version)} (this app reads ${VERSION})`);
  const source = checkSource(raw.source);
  const words = table(raw.words, 'words', LIMITS.words);
  const kanji = table(raw.kanji, 'kanji', LIMITS.kanji);
  const sentences = table(raw.sentences, 'sentences', LIMITS.sentences);
  const media = table(raw.media, 'media', LIMITS.media);
  const links = table(raw.links, 'links', LIMITS.links);
  if (words.length + kanji.length + sentences.length + media.length === 0) {
    fail('lexicon', 'must contain at least one entity');
  }
  const ids = new Set<string>();
  const srcIds = new Set([source.id, ...source.credits.map((c) => c.id)]);
  const entity = (list: unknown[], name: string, kind: Kind) =>
    list.forEach((e, i) => {
      const p = `lexicon.${name}[${i}]`;
      if (!isObj(e)) fail(p, 'must be an object');
      if (typeof e.id !== 'string' || !ID_RE.test(e.id)) fail(`${p}.id`, ID_RULE);
      if (ids.has(e.id)) fail(`${p}.id`, `duplicate id "${e.id}"`);
      ids.add(e.id);
      if (e.tags !== undefined) checkTags(e.tags, `${p}.tags`, kind, srcIds);
      if (e.meta !== undefined) checkMeta(e.meta, `${p}.meta`);
    });
  entity(words, 'words', 'word');
  entity(kanji, 'kanji', 'kanji');
  entity(sentences, 'sentences', 'sentence');
  entity(media, 'media', 'media');
  return { format: FORMAT, version: VERSION, source, words, kanji, sentences, media, links } as unknown as Lexicon;
}

export function parseLexicon(text: string, ctx?: LexiconContext): Lexicon {
  if (text.length > LIMITS.fileChars) fail('lexicon', 'file is too large');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    fail('lexicon', `not valid JSON (${e instanceof Error ? e.message : String(e)})`);
  }
  return validateLexicon(raw, ctx);
}
