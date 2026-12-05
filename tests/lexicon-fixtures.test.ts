import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { bundledSource } from '../src/content/bundled';
import { parseLexicon, toQuads, type LexWord } from '../src/core/lexicon';

const dir = 'tests/fixtures/lexicon';
const read = (path: string) => readFileSync(`${dir}/${path}`, 'utf8');
const files = (sub: string) => readdirSync(`${dir}/${sub}`).filter((f) => f.endsWith('.json')).sort();

async function ctx() {
  const lessons = await bundledSource.lessons('conjugation');
  return { sections: { conjugation: lessons.map((s) => s.id) } };
}

describe('good fixtures', () => {
  test('the four planned fixtures exist', () => {
    expect(files('good')).toEqual(['anki-like.json', 'core-verbs.json', 'full.json', 'minimal.json']);
  });
  test.each(files('good'))('%s validates and every quad has a source', async (f) => {
    const lex = parseLexicon(read(`good/${f}`), await ctx());
    const quads = toQuads(lex);
    expect(quads.length).toBeGreaterThan(0);
    for (const q of quads) expect(q.src, `${q.s} ${q.p}`).not.toBe('');
  });
});

describe('bad fixtures', () => {
  const expected: Record<string, string> = {
    'unknown-key.json': 'lexicon.words[0]: unknown key "requries"',
    'link-kind.json': 'lexicon.links[0].to: must be a kanji, but "bad-s1" is a sentence',
    'duplicate-id.json': 'lexicon.words[1].id: duplicate id "jm1"',
    'media-traversal.json': 'lexicon.media[0].file:',
    'missing-section.json': 'lexicon.words[0].requires.conjugation: unknown section "u-verb"',
  };
  test('every bad fixture has an expectation and the reverse', () => {
    expect(files('bad')).toEqual(Object.keys(expected).sort());
  });
  test.each(Object.entries(expected))('%s is rejected with a path and reason', async (f, message) => {
    const c = await ctx();
    expect(() => parseLexicon(read(`bad/${f}`), c)).toThrow(message);
  });
});

describe('core-verbs matches the bundled deck', () => {
  const GROUP = (pos: string) => (pos === 'v1' ? 'ru' : pos.startsWith('v5') ? 'u' : pos === 'vk' || pos === 'vs-i' ? 'irr' : '?');

  test('every bundled verb has exactly one word with the same data and derived group', async () => {
    const lex = parseLexicon(read('good/core-verbs.json'), await ctx());
    const deck = await bundledSource.deck('conjugation');
    expect(lex.source.id).toBe(bundledSource.id);
    expect(lex.words).toHaveLength(deck.items.length);
    for (const item of deck.items) {
      const found = lex.words.filter((w) => w.legacyIds?.includes(`core:${item.id}`));
      expect(found, item.id).toHaveLength(1);
      const w = found[0] as LexWord;
      expect(w.reading, item.id).toBe(item.reading);
      expect(w.written, item.id).toBe(item.kanji || undefined);
      expect(w.requires?.conjugation, item.id).toBe(item.requires);
      const pos = (w.tags ?? []).filter((t) => t.t.startsWith('pos:')).map((t) => t.t.slice(4));
      expect(pos, item.id).toHaveLength(1);
      expect(GROUP(pos[0]!), item.id).toBe(item.group);
      expect(w.id, item.id).toMatch(/^jm\d+$/);
    }
  });
});

describe('anki-like carries a word with sentence, audio and picture', () => {
  test('one word is linked to a sentence, which has audio, and to a picture; one link points outside the file', async () => {
    const lex = parseLexicon(read('good/anki-like.json'), await ctx());
    expect(lex.source.id).toBe('kaishi');
    const types = lex.links.map((l) => l.type).sort();
    expect(types).toEqual(['sentence-audio', 'word-image', 'word-sentence', 'word-sentence']);
    const defined = new Set([...lex.words, ...lex.sentences, ...lex.media].map((e) => e.id));
    expect(lex.links.filter((l) => !defined.has(l.from) && /^jm\d+$/.test(l.from))).toHaveLength(1);
    expect(lex.media.map((m) => m.kind).sort()).toEqual(['audio', 'image']);
  });
});

describe('full exercises every entity kind and link type', () => {
  test('all four tables and all six link types appear', async () => {
    const lex = parseLexicon(read('good/full.json'), await ctx());
    for (const t of [lex.words, lex.kanji, lex.sentences, lex.media]) expect(t.length).toBeGreaterThan(0);
    expect([...new Set(lex.links.map((l) => l.type))].sort()).toEqual(
      ['sentence-audio', 'sentence-image', 'word-audio', 'word-image', 'word-kanji', 'word-sentence'],
    );
    const sources = new Set(toQuads(lex).filter((q) => q.p === 'tag').map((q) => q.src));
    expect(sources.size).toBeGreaterThan(1);
  });
});
