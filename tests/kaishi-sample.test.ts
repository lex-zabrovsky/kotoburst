import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { buildAppSource } from '../src/content/app-source';
import { bundledKanjiLexicon, bundledLexicon } from '../src/content/bundled';
import { parseLexicon } from '../src/core/lexicon';
import { unlockedItems } from '../src/core/drip';
import { buildIndex } from '../src/core/lexicon-index';

// tests/fixtures/anki/kaishi-sample.json is what scripts/anki/build_deck.py makes from a synthetic deck
// (scripts/anki/test_build_deck.py compares it byte for byte). Here the real validator and app source read it.
const sample = () => parseLexicon(readFileSync('tests/fixtures/anki/kaishi-sample.json', 'utf8'));

describe('the Anki import sample', () => {
  test('passes the lexicon validator', () => {
    const lex = sample();
    expect(lex.source.id).toBe('kaishi');
    expect(lex.source.credits.map((c) => c.id)).toEqual(['kaishi', 'jmdict']);
    expect(lex.words.map((w) => w.id)).toContain('kaishi-107');
    expect(lex.words.find((w) => w.id === 'kaishi-107')?.tags).toEqual([{ t: 'x-kaishi:unmatched', src: 'kaishi' }]);
  });

  test('loads next to core and kanji with no unresolved link', async () => {
    const index = buildIndex([await bundledLexicon(), await bundledKanjiLexicon(), sample()]);
    expect(index.unresolved).toEqual([]);
    expect(index.sources).toEqual(['core', 'kanji', 'kaishi']);
    expect(index.linksFrom('word-sentence', 'jm1591110')).toEqual(['kaishi-s102', 'kaishi-s103']);
    // The two sentences share one audio file; its id is derived from the invented bytes' SHA-1.
    const [audio] = index.linksFrom('sentence-audio', 'kaishi-s101');
    expect(audio).toMatch(/^kaishi-a[0-9a-f]{16}$/);
    expect(index.linksTo('sentence-audio', audio!)).toEqual(['kaishi-s101', 'kaishi-s103']);
  });

  test('keeps the first 100 deck items and gives the imported verbs their group topic', async () => {
    const [plain, withSample] = [await buildAppSource(), await buildAppSource({ lexicons: [sample()] })];
    const [a, b] = [await plain.deck('conjugation'), await withSample.deck('conjugation')];
    expect(b.items.slice(0, a.items.length).map((i) => [i.id, i.requires])).toEqual(a.items.map((i) => [i.id, i.requires]));
    expect(b.stages.slice(0, a.stages.length)).toEqual(a.stages);
    // 食べる, 聞く and 開く are already core verbs and keep core's topic; the synthetic verbs get their group's.
    const added = new Map(b.items.slice(a.items.length).map((i) => [i.id, i.requires]));
    expect(added.get('jm9000002')).toBe('ru-verbs');
    expect(added.get('jm9000003')).toBe('u-verbs');
    const pool = unlockedItems(b, 'conjugation', b.items.length, ['conjugation:ru-verbs', 'conjugation:u-verbs']).map((i) => i.id);
    expect(pool).toContain('jm9000002');
    expect(pool).toContain('jm9000003');
    const notes = withSample.warnings();
    expect(notes.some((w) => w.startsWith('conjugation: jm9000002 left out') || w.startsWith('conjugation: jm9000003 left out'))).toBe(false);
    expect(notes.some((w) => w.startsWith('conjugation: jm9000001 left out'))).toBe(true);
    expect(notes.some((w) => w.startsWith('conjugation: kaishi-107 left out'))).toBe(true);
  });
});
