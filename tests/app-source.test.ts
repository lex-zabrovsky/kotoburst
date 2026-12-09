import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { conjugationActivity } from '../src/activities/conjugation';
import { buildAppSource } from '../src/content/app-source';
import { bundledSource } from '../src/content/bundled';
import { parseLexicon, validateLexicon, type Lexicon } from '../src/core/lexicon';

const lex = (id: string, words: object[]): Lexicon =>
  validateLexicon({
    format: 'kotoburst-lexicon', version: 1,
    source: { id, title: id, revision: 1, credits: [{ id: 'jmdict', name: 'J', licence: 'L', attribution: 'A' }] },
    words,
  });
const verb = (id: string, over: object = {}) => ({
  id, reading: 'ためす', glosses: ['to try'], tags: [{ t: 'pos:v5s', src: 'jmdict' }], requires: { conjugation: 'u-verbs' }, ...over,
});

describe('buildAppSource', () => {
  test('the bundled core lexicon gives a 100-verb deck whose first ten are the bundled verbs', async () => {
    const src = await buildAppSource();
    const deck = await src.deck('conjugation');
    const old = await bundledSource.deck('conjugation');
    expect(deck.id).toBe('conjugation-lexicon');
    expect(deck.items).toHaveLength(100);
    expect(deck.stages).toEqual(Array.from({ length: 10 }, (_, i) => (i + 1) * 10));
    expect(deck.items.slice(0, 10).map((i) => i.reading)).toEqual(old.items.map((i) => i.reading));
    expect(src.cardScope).toBe('');
  });
  test('the order option replaces the bundled pins', async () => {
    const plain = await (await buildAppSource({ order: { pin: [] } })).deck('conjugation');
    const last = plain.items[99]!.id;
    const pinned = await (await buildAppSource({ order: { pin: [last] } })).deck('conjugation');
    expect(pinned.items[0]!.id).toBe(last);
  });
  test('it carries the migration maps: legacy ids and the old deck id', async () => {
    const src = await buildAppSource();
    expect(src.migration?.legacy.get('core:taberu')).toBe('jm1358280');
    expect(src.migration?.decks).toEqual({ 'conjugation-core': 'conjugation-lexicon' });
  });
  test('a stored lexicon adds its verbs after the core hundred and extends the stages', async () => {
    const src = await buildAppSource({ lexicons: [lex('demo', [verb('jm9999991')])] });
    const deck = await src.deck('conjugation');
    expect(deck.items).toHaveLength(101);
    expect(deck.items[100]!.id).toBe('jm9999991');
    expect(deck.stages.slice(-2)).toEqual([100, 101]);
  });
  test('a core with nothing to conjugate is a clear error', async () => {
    const empty = lex('core', [verb('jm1', { requires: undefined, tags: [{ t: 'pos:n', src: 'jmdict' }] })]);
    await expect(buildAppSource({ core: empty }).then((s) => s.deck('conjugation'))).rejects.toThrow('no conjugation items');
  });
  test('skipped stored lexicons show up in the warnings', async () => {
    const src = await buildAppSource({ skipped: [{ id: 'old', reason: 'lexicon: not valid JSON' }] });
    expect(src.warnings()).toContain('old: lexicon: not valid JSON');
  });
  test('the bundled kanji lexicon is loaded: no link is left unresolved', async () => {
    expect((await buildAppSource()).warnings()).toEqual([]);
  });
  test('a bundled kanji lexicon that fails to load is skipped with a warning, and the deck does not change', async () => {
    const failing = await buildAppSource({ kanji: async () => { throw new Error('x'); } });
    const warnings = failing.warnings();
    expect(warnings).toContain('kanji: x');
    expect(warnings.some((w) => w.startsWith('core: link word-kanji'))).toBe(true);
    const [a, b] = [await (await buildAppSource()).deck('conjugation'), await failing.deck('conjugation')];
    expect(b.items).toHaveLength(100);
    expect(b.items.map((i) => i.id)).toEqual(a.items.map((i) => i.id));
    expect(b.stages).toEqual(a.stages);
  });
  test('the activity names the lexicon deck', () => {
    expect(conjugationActivity.deckId).toBe('conjugation-lexicon');
  });
});

describe('buildAppSource: nouns', () => {
  const nouns = () => parseLexicon(readFileSync('tests/fixtures/nouns-sample.json', 'utf8'));
  test('the bundled core has no nouns: an empty, valid noun deck', async () => {
    expect(await (await buildAppSource()).deck('noun')).toEqual({ id: 'noun-lexicon', stages: [], items: [] });
  });
  test('an imported lexicon gives a noun deck, and its sentence makes the noun a fill-in item', async () => {
    const src = await buildAppSource({ lexicons: [nouns()] });
    expect((await src.deck('noun')).items.map((i) => i.id)).toEqual(['jm9100001', 'jm9100002', 'jm9100003', 'jm9100004']);
    expect((await src.deck('cloze')).items.map((i) => i.id)).toEqual(['jm9100001']);
    expect(src.migration?.decks).toEqual({ 'conjugation-core': 'conjugation-lexicon' });
  });
});
