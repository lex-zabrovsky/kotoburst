import { normalizeAnswer } from './japanese';
import { fail, ID_RE, ID_RULE, isObj, nonEmpty, validId } from './validate';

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

const SOURCE_ID_RE = /^[a-z0-9]{1,24}$/;
const RESERVED_SOURCES = ['jm', 'kj'];
const HTTPS_RE = /^https:\/\/\S+$/;
/** An https URL the browser can parse (the pattern alone lets `https://[x` through, which `new URL` rejects). */
function isHttpsUrl(u: string): boolean {
  if (!HTTPS_RE.test(u)) return false;
  try {
    return new URL(u).protocol === 'https:';
  } catch {
    return false;
  }
}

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
    if (c.url !== undefined && (typeof c.url !== 'string' || !isHttpsUrl(c.url))) fail(`${cp}.url`, 'must be an https:// URL');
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
    const spec = ns!.startsWith('x-') ? { value: /^[a-z0-9_-]+$/, on: ALL_KINDS } : Object.hasOwn(TAG_NAMESPACES, ns!) ? TAG_NAMESPACES[ns!] : undefined;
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

/** Hiragana, katakana, the long-vowel mark, the middle dot and the iteration marks. */
const KANA = /^[\u3041-\u3096\u30A1-\u30FA\u30FC\u30FB\u309D\u309E\u30FD\u30FE]+$/;
const isKana = (x: unknown): x is string => typeof x === 'string' && x.length <= LIMITS.form && KANA.test(x);
const WORD_ID_RE = /^jm\d+$/;
const LEGACY_RE = /^[a-z0-9]{1,24}:[a-z0-9][a-z0-9_-]{0,63}$/;
const fold = (s: string) => normalizeAnswer(s);

/** Segments `[base]` or `[base, kana]`; the bases joined must spell `spelled`. */
function checkFurigana(raw: unknown, path: string, spelled: string): Segments {
  if (!Array.isArray(raw)) fail(path, 'must be an array');
  raw.forEach((seg: unknown, i: number) => {
    const sp = `${path}[${i}]`;
    if (!Array.isArray(seg) || seg.length < 1 || seg.length > 2 || !nonEmpty(seg[0])) {
      fail(sp, 'must be [base] or [base, reading]');
    }
    if (seg.length === 2 && !isKana(seg[1])) fail(sp, 'reading must be kana');
  });
  const bases = (raw as string[][]).map((s) => s[0]).join('');
  if (bases !== spelled) fail(path, `bases "${bases}" do not spell "${spelled}"`);
  return raw as Segments;
}

function checkWord(e: Record<string, unknown>, p: string, o: { own: string; ctx: LexiconContext; legacy: Set<string> }): void {
  strict(e, ['id', 'reading', 'written', 'furigana', 'alt', 'glosses', 'tags', 'requires', 'legacyIds', 'meta'], p);
  const id = e.id as string;
  if (!WORD_ID_RE.test(id) && !(id.startsWith(`${o.own}-`) && id.length > o.own.length + 1)) {
    fail(`${p}.id`, `must be jm<digits> or start with "${o.own}-"`);
  }
  if (!isKana(e.reading)) fail(`${p}.reading`, 'must be kana (up to 64 characters)');
  if (e.written !== undefined && (!nonEmpty(e.written) || e.written.length > LIMITS.form)) {
    fail(`${p}.written`, `must be a non-empty string of at most ${LIMITS.form} characters`);
  }
  if (e.furigana !== undefined) {
    if (e.written === undefined) fail(`${p}.furigana`, 'needs written');
    const segs = checkFurigana(e.furigana, `${p}.furigana`, e.written as string);
    const spelled = segs.map((s) => s[1] ?? s[0]).join('');
    if (fold(spelled) !== fold(e.reading)) fail(`${p}.furigana`, `readings spell "${spelled}" but reading is "${e.reading}"`);
  }
  if (e.alt !== undefined) {
    if (!Array.isArray(e.alt)) fail(`${p}.alt`, 'must be an array');
    if (e.alt.length > LIMITS.alt) fail(`${p}.alt`, `at most ${LIMITS.alt}`);
    e.alt.forEach((a: unknown, i: number) => {
      const ap = `${p}.alt[${i}]`;
      if (!isObj(a)) fail(ap, 'must be an object');
      strict(a, ['written', 'reading'], ap);
      if (!isKana(a.reading)) fail(`${ap}.reading`, 'must be kana');
      if (a.written !== undefined && (!nonEmpty(a.written) || a.written.length > LIMITS.form)) fail(`${ap}.written`, 'must be a non-empty string');
    });
  }
  const g = e.glosses;
  if (!Array.isArray(g) || g.length < 1 || g.length > LIMITS.glosses || !g.every(nonEmpty)) {
    fail(`${p}.glosses`, `must be 1-${LIMITS.glosses} non-empty strings`);
  }
  g.forEach((x: string, i: number) => {
    if (x.length > LIMITS.gloss) fail(`${p}.glosses[${i}]`, `at most ${LIMITS.gloss} characters`);
  });
  if (e.requires !== undefined) {
    if (!isObj(e.requires)) fail(`${p}.requires`, 'must be an object');
    for (const [act, sec] of Object.entries(e.requires)) {
      if (!ID_RE.test(act)) fail(`${p}.requires`, `activity "${act}" ${ID_RULE}`);
      if (!validId(sec)) fail(`${p}.requires.${act}`, ID_RULE);
      const known = o.ctx.sections;
      if (known) {
        if (!Object.hasOwn(known, act)) fail(`${p}.requires.${act}`, `unknown activity "${act}"`);
        if (!known[act]!.includes(sec)) fail(`${p}.requires.${act}`, `unknown section "${sec}"`);
      }
    }
  }
  if (e.legacyIds !== undefined) {
    if (!Array.isArray(e.legacyIds)) fail(`${p}.legacyIds`, 'must be an array');
    e.legacyIds.forEach((l: unknown, i: number) => {
      const lp = `${p}.legacyIds[${i}]`;
      if (typeof l !== 'string' || !LEGACY_RE.test(l)) fail(lp, 'must look like <source>:<id>');
      if (o.legacy.has(l)) fail(lp, `duplicate legacy id "${l}"`);
      o.legacy.add(l);
    });
  }
}

const MEDIA_MIME: Record<string, readonly string[]> = {
  audio: ['audio/mpeg', 'audio/ogg', 'audio/mp4'],
  image: ['image/webp', 'image/png', 'image/jpeg'],
};
export const MEDIA_FILE_RE = /^(?!\/)(?!.*\.\.)(?!.*\/\/)[A-Za-z0-9._/-]{1,200}$/;

function checkOwnId(id: string, p: string, own: string): void {
  if (!id.startsWith(`${own}-`) || id.length === own.length + 1) fail(`${p}.id`, `must start with "${own}-"`);
}

function strList(raw: unknown, path: string, max: number, min = 0): void {
  if (!Array.isArray(raw) || raw.length < min || raw.length > max || !raw.every(nonEmpty)) {
    fail(path, `must be ${min}-${max} non-empty strings`);
  }
}

function checkKanji(e: Record<string, unknown>, p: string): void {
  strict(e, ['id', 'char', 'meanings', 'on', 'kun', 'tags', 'meta'], p);
  if (typeof e.char !== 'string' || [...e.char].length !== 1) fail(`${p}.char`, 'must be exactly one character');
  const want = `kj-${e.char.codePointAt(0)!.toString(16)}`;
  if (e.id !== want) fail(`${p}.id`, `must be "${want}" for ${e.char}`);
  strList(e.meanings, `${p}.meanings`, LIMITS.meanings, 1);
  if (e.on !== undefined) strList(e.on, `${p}.on`, LIMITS.readings);
  if (e.kun !== undefined) strList(e.kun, `${p}.kun`, LIMITS.readings);
}

function checkSentence(e: Record<string, unknown>, p: string, own: string): void {
  strict(e, ['id', 'text', 'reading', 'translation', 'furigana', 'tags', 'meta'], p);
  checkOwnId(e.id as string, p, own);
  if (!nonEmpty(e.text) || e.text.length > LIMITS.text) fail(`${p}.text`, `must be 1-${LIMITS.text} characters`);
  for (const f of ['reading', 'translation'] as const) {
    if (e[f] !== undefined && (typeof e[f] !== 'string' || (e[f] as string).length > LIMITS.text)) {
      fail(`${p}.${f}`, `must be a string of at most ${LIMITS.text} characters`);
    }
  }
  if (e.furigana !== undefined) checkFurigana(e.furigana, `${p}.furigana`, e.text);
}

function checkMedia(e: Record<string, unknown>, p: string, own: string): void {
  strict(e, ['id', 'kind', 'mime', 'file', 'bytes', 'tags', 'meta'], p);
  checkOwnId(e.id as string, p, own);
  if (e.kind !== 'audio' && e.kind !== 'image') fail(`${p}.kind`, 'must be audio or image');
  if (typeof e.mime !== 'string' || !MEDIA_MIME[e.kind]!.includes(e.mime)) {
    fail(`${p}.mime`, `must be one of ${MEDIA_MIME[e.kind]!.join(', ')} for ${e.kind}`);
  }
  if (typeof e.file !== 'string' || !MEDIA_FILE_RE.test(e.file)) {
    fail(`${p}.file`, 'must be a relative path of 1-200 characters in [A-Za-z0-9._/-], without "..", "//" or a leading "/"');
  }
  if (!Number.isInteger(e.bytes) || (e.bytes as number) < 1 || (e.bytes as number) > LIMITS.mediaBytes) {
    fail(`${p}.bytes`, `must be an integer from 1 to ${LIMITS.mediaBytes}`);
  }
}

/** The declared media sizes together must stay under `max` bytes. */
export function checkMediaTotal(sizes: readonly number[], max: number): void {
  if (sizes.reduce((a, b) => a + b, 0) > max) fail('lexicon.media', `declared sizes total more than ${max} bytes`);
}

type EndKind = 'word' | 'kanji' | 'sentence' | 'audio' | 'image';

/** Link types and the entity kinds they join. A new relation is a new row here. */
export const LINK_TYPES: ReadonlyMap<string, { from: EndKind; to: EndKind }> = new Map([
  ['word-kanji', { from: 'word', to: 'kanji' }],
  ['word-sentence', { from: 'word', to: 'sentence' }],
  ['word-audio', { from: 'word', to: 'audio' }],
  ['word-image', { from: 'word', to: 'image' }],
  ['sentence-audio', { from: 'sentence', to: 'audio' }],
  ['sentence-image', { from: 'sentence', to: 'image' }],
]);
const KANJI_ID_RE = /^kj-([0-9a-f]+)$/;
const a = (k: EndKind) => `${k === 'audio' || k === 'image' ? 'an' : 'a'} ${k}`;

function checkLinks(raw: unknown[], o: { own: string; kinds: ReadonlyMap<string, EndKind>; written: ReadonlyMap<string, string> }): void {
  const seen = new Set<string>();
  raw.forEach((l: unknown, i: number) => {
    const p = `lexicon.links[${i}]`;
    if (!isObj(l)) fail(p, 'must be an object');
    strict(l, ['type', 'from', 'to'], p);
    const spec = typeof l.type === 'string' ? LINK_TYPES.get(l.type) : undefined;
    if (!spec) fail(`${p}.type`, `unknown link type "${String(l.type)}"`);
    for (const end of ['from', 'to'] as const) {
      const id = l[end];
      if (!validId(id)) fail(`${p}.${end}`, ID_RULE);
      let kind = o.kinds.get(id);
      if (!kind && WORD_ID_RE.test(id)) kind = 'word';
      if (!kind && KANJI_ID_RE.test(id)) kind = 'kanji';
      if (!kind && id.startsWith(`${o.own}-`)) fail(`${p}.${end}`, `"${id}" does not exist in this file`);
      if (kind && kind !== spec[end]) fail(`${p}.${end}`, `must be ${a(spec[end])}, but "${id}" is ${a(kind)}`);
    }
    const key = `${l.type}\u0000${l.from}\u0000${l.to}`;
    if (seen.has(key)) fail(p, 'duplicate link');
    seen.add(key);
    const written = o.written.get(l.from as string);
    const hex = KANJI_ID_RE.exec(l.to as string)?.[1];
    if (l.type === 'word-kanji' && written !== undefined && hex !== undefined) {
      const cp = parseInt(hex, 16);
      if (cp > 0x10ffff) fail(`${p}.to`, `"${l.to}" is not a code point`);
      const ch = String.fromCodePoint(cp);
      if (!written.includes(ch)) fail(p, `${ch} is not in written form ${written} of ${l.from}`);
    }
  });
}

function table(raw: unknown, name: string, max: number): unknown[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail(`lexicon.${name}`, 'must be an array');
  if (raw.length > max) fail(`lexicon.${name}`, `at most ${max}`);
  return raw;
}

export function validateLexicon(raw: unknown, ctx: LexiconContext = {}): Lexicon {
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
  const legacy = new Set<string>();
  const entity = (list: unknown[], name: string, kind: Kind, check?: (e: Record<string, unknown>, p: string) => void) =>
    list.forEach((e, i) => {
      const p = `lexicon.${name}[${i}]`;
      if (!isObj(e)) fail(p, 'must be an object');
      if (typeof e.id !== 'string' || !ID_RE.test(e.id)) fail(`${p}.id`, ID_RULE);
      if (ids.has(e.id)) fail(`${p}.id`, `duplicate id "${e.id}"`);
      ids.add(e.id);
      if (e.tags !== undefined) checkTags(e.tags, `${p}.tags`, kind, srcIds);
      if (e.meta !== undefined) checkMeta(e.meta, `${p}.meta`);
      check?.(e, p);
    });
  entity(words, 'words', 'word', (e, p) => checkWord(e, p, { own: source.id, ctx, legacy }));
  entity(kanji, 'kanji', 'kanji', checkKanji);
  entity(sentences, 'sentences', 'sentence', (e, p) => checkSentence(e, p, source.id));
  entity(media, 'media', 'media', (e, p) => checkMedia(e, p, source.id));
  checkMediaTotal((media as LexMedia[]).map((m) => m.bytes), LIMITS.mediaTotalBytes);
  const kinds = new Map<string, EndKind>();
  const written = new Map<string, string>();
  for (const w of words as LexWord[]) {
    kinds.set(w.id, 'word');
    if (w.written !== undefined) written.set(w.id, w.written);
  }
  for (const k of kanji as LexKanji[]) kinds.set(k.id, 'kanji');
  for (const x of sentences as LexSentence[]) kinds.set(x.id, 'sentence');
  for (const m of media as LexMedia[]) kinds.set(m.id, m.kind);
  checkLinks(links, { own: source.id, kinds, written });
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

export type QuadObject = string | number | Segments | { written?: string; reading: string };
/** One fact: subject, predicate, object, and which source (or credit) said it. */
export interface Quad {
  s: string;
  p: string;
  o: QuadObject;
  src: string;
}

type Fields = Record<string, unknown>;

function entityQuads(out: Quad[], entity: object, kind: Kind, src: string, scalars: string[], lists: [string, string][]): void {
  const e = entity as Fields & { id: string; tags?: Tag[]; meta?: Meta };
  const add = (p: string, o: QuadObject, from = src) => out.push({ s: e.id, p, o, src: from });
  add('kind', kind);
  for (const f of scalars) {
    if (e[f] === undefined) continue;
    // A media entity's own `kind` field would collide with the entity-kind predicate.
    add(kind === 'media' && f === 'kind' ? 'mediaKind' : f, e[f] as QuadObject);
  }
  for (const [field, pred] of lists) for (const v of (e[field] as QuadObject[] | undefined) ?? []) add(pred, v);
  for (const t of e.tags ?? []) add('tag', t.t, t.src);
  const requires = e.requires as Record<string, string> | undefined;
  for (const [act, sec] of Object.entries(requires ?? {})) add(`requires.${act}`, sec);
  for (const [k, v] of Object.entries(e.meta ?? {})) add(`meta.${k}`, v as QuadObject);
}

/**
 * The triple view of a lexicon: every fact as `(subject, predicate, object, src)`.
 * Merging sources is a union of quads; removing a source drops the quads with its `src`.
 */
export function toQuads(lex: Lexicon): Quad[] {
  const out: Quad[] = [];
  const src = lex.source.id;
  for (const w of lex.words) {
    // Declaration order: scalars first, then lists, so the order is stable and testable.
    entityQuads(out, w, 'word', src, ['reading', 'written', 'furigana'], [['alt', 'alt'], ['glosses', 'gloss'], ['legacyIds', 'legacyId']]);
  }
  for (const k of lex.kanji) entityQuads(out, k, 'kanji', src, ['char'], [['meanings', 'meaning'], ['on', 'on'], ['kun', 'kun']]);
  for (const s of lex.sentences) entityQuads(out, s, 'sentence', src, ['text', 'reading', 'translation', 'furigana'], []);
  for (const m of lex.media) entityQuads(out, m, 'media', src, ['kind', 'mime', 'file', 'bytes'], []);
  for (const l of lex.links) out.push({ s: l.from, p: l.type, o: l.to, src });
  return out;
}
