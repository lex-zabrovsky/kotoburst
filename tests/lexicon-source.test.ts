import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { conjugationItems } from '../src/activities/conjugation/lexicon';
import { clozeItems } from '../src/activities/cloze/lexicon';
import { nounItems } from '../src/activities/noun/lexicon';
import { bundledSource } from '../src/content/bundled';
import { validateDeck } from '../src/core/content';
import { lexiconSource } from '../src/core/lexicon-source';
import { parseLexicon, validateLexicon, type Lexicon } from '../src/core/lexicon';
import type { OrderFile } from '../src/core/order';

const core = (): Lexicon => parseLexicon(readFileSync('tests/fixtures/lexicon/good/core-verbs.json', 'utf8'));
const anki = (): Lexicon => parseLexicon(readFileSync('tests/fixtures/lexicon/good/anki-like.json', 'utf8'));
const extra = (id: string, n: number, over: object = {}): Lexicon =>
  validateLexicon({
    format: 'kotoburst-lexicon', version: 1,
    source: { id, title: id, revision: 1, credits: [{ id: 'jmdict', name: 'J', licence: 'L', attribution: 'A' }] },
    words: Array.from({ length: n }, (_, i) => ({
      id: `jm${id === 'xxx' ? 5 : 6}00${i}`, reading: 'のむ', glosses: ['to drink'],
      tags: [{ t: 'pos:v5m', src: 'jmdict' }], requires: { conjugation: 'u-verbs' }, meta: { rank: i }, ...over,
    })),
  });
const make = (lexicons: Lexicon[], skipped: { id: string; reason: string }[] = [], order?: OrderFile) =>
  lexiconSource({ bundled: bundledSource, lexicons, builders: { conjugation: conjugationItems }, skipped, order });
const leveled = (levels: (string | undefined)[]): Lexicon =>
  validateLexicon({
    format: 'kotoburst-lexicon', version: 1,
    source: { id: 'lvl', title: 'lvl', revision: 1, credits: [{ id: 'jmdict', name: 'J', licence: 'L', attribution: 'A' }] },
    words: levels.map((l, i) => ({
      id: `jm${7001 + i}`, reading: 'のむ', glosses: ['to drink'], requires: { conjugation: 'u-verbs' },
      tags: [{ t: 'pos:v5m', src: 'jmdict' }, ...(l ? [{ t: `jlpt:${l}`, src: 'jmdict' }] : [])],
    })),
  });

describe('lexiconSource', () => {
  test('core verbs give the lexicon deck: own id, ten items, one stage, a valid Deck', async () => {
    const src = make([core()]);
    const deck = await src.deck('conjugation');
    const sections = (await bundledSource.lessons('conjugation')).map((s) => s.id);
    expect(deck.id).toBe('conjugation-lexicon');
    expect(deck.items).toHaveLength(10);
    expect(deck.stages).toEqual([10]);
    expect(() => validateDeck(deck, sections)).not.toThrow();
    expect(src.cardScope).toBe('');
  });
  test('lessons and insights are the bundled ones', async () => {
    const src = make([core()]);
    expect(await src.lessons('conjugation')).toEqual(await bundledSource.lessons('conjugation'));
    expect(await src.insights!('conjugation')).toEqual(await bundledSource.insights!('conjugation'));
  });
  test('a second source adds items after the core ten and extends the stages', async () => {
    const deck = await make([core(), extra('xxx', 15)]).deck('conjugation');
    expect(deck.items).toHaveLength(25);
    expect(deck.stages).toEqual([10, 20, 25]);
    expect(deck.items.slice(0, 10).map((i) => i.reading)).toEqual((await bundledSource.deck('conjugation')).items.map((i) => i.reading));
  });
  test('left-out words, unresolved links and skipped files are all reported', async () => {
    const src = make([core(), anki(), extra('xxx', 1, { tags: [{ t: 'pos:n', src: 'jmdict' }] })], [{ id: 'old', reason: 'lexicon: not valid JSON' }]);
    await src.deck('conjugation');
    const w = src.warnings().join('\n');
    expect(w).toContain('old: lexicon: not valid JSON');
    expect(w).toContain('jm5000'); // left out: no verb group
    expect(src.warnings().length).toBeGreaterThanOrEqual(2);
  });
  test('an unresolved link is reported', async () => {
    const src = make([anki()]); // its link to jm9000007 has no core to resolve against
    await expect(src.deck('conjugation')).rejects.toThrow(); // no verbs at all
    expect(src.warnings().join('\n')).toContain('jm9000007');
  });
  test('no eligible items is a clear error, not an empty deck', async () => {
    await expect(make([anki()]).deck('conjugation')).rejects.toThrow('no conjugation items');
  });
  test('an activity without a builder is named in the error', async () => {
    await expect(make([core()]).deck('kanji')).rejects.toThrow('kanji');
  });
});

describe('lexiconSource: sequencing', () => {
  test('pinned words come first and the stages follow the deck length', async () => {
    const deck = await make([core(), extra('xxx', 15)], [], { pin: ['jm50014', 'jm50013'] }).deck('conjugation');
    expect(deck.items.slice(0, 2).map((i) => i.id)).toEqual(['jm50014', 'jm50013']);
    expect(deck.stages).toEqual([10, 20, 25]);
  });
  test('a pinned word that is not in the deck is reported', async () => {
    const src = make([core()], [], { pin: ['jm1'] });
    await src.deck('conjugation');
    expect(src.warnings()).toContain('conjugation: pinned word "jm1" is not in the deck');
  });
  test('unranked words follow their levels, and a level change cuts a stage the deck accepts', async () => {
    const deck = await make([leveled(['n4', 'n5', 'n4'])]).deck('conjugation');
    expect(deck.items.map((i) => i.id)).toEqual(['jm7002', 'jm7001', 'jm7003']);
    expect(deck.stages).toEqual([1, 3]);
  });
});

describe('lexiconSource: an optional activity', () => {
  const withCloze = (lexicons: Lexicon[]) =>
    lexiconSource({
      bundled: bundledSource, lexicons,
      builders: { conjugation: conjugationItems, cloze: clozeItems }, optional: { cloze: 'sentence' },
    });
  test('with no sentences it gives an empty deck instead of throwing, and conjugation still builds', async () => {
    const src = withCloze([core()]);
    const deck = await src.deck('cloze');
    expect(deck).toEqual({ id: 'cloze-lexicon', stages: [], items: [] });
    expect((await src.deck('conjugation')).items.length).toBeGreaterThan(0);
  });
  test('a required activity with no items still throws', async () => {
    await expect(withCloze([anki()]).deck('conjugation')).rejects.toThrow('no conjugation items');
  });
  test('its items keep builder order, one stage holds them all, and it has no lessons', async () => {
    const sample = parseLexicon(readFileSync('tests/fixtures/anki/kaishi-sample.json', 'utf8'));
    const src = withCloze([sample]);
    const deck = await src.deck('cloze');
    expect(deck.items.map((i) => i.id)).toEqual(['jm1358280', 'jm9000001']);
    expect(deck.stages).toEqual([2]);
    expect(await src.lessons('cloze')).toEqual([]);
  });
});

describe('lexiconSource: a reading deck', () => {
  const nouns = (): Lexicon => parseLexicon(readFileSync('tests/fixtures/nouns-sample.json', 'utf8'));
  const withNouns = (lexicons: Lexicon[], order?: OrderFile) =>
    lexiconSource({
      bundled: bundledSource, lexicons, order,
      builders: { conjugation: conjugationItems, noun: nounItems }, optional: { noun: 'reading' },
    });
  test('its items are ordered and staged by sequence', async () => {
    const deck = await withNouns([core(), nouns()]).deck('noun');
    expect(deck.id).toBe('noun-lexicon');
    expect(deck.items.map((i) => i.id)).toEqual(['jm9100001', 'jm9100002', 'jm9100003', 'jm9100004']);
    expect(deck.stages).toEqual([4]);
    expect(await withNouns([core(), nouns()]).lessons('noun')).toEqual([]);
  });
  test('the owner pins name verbs and raise no warning for the noun deck', async () => {
    const src = withNouns([core(), nouns()], { pin: ['jm1358280'] });
    await src.deck('noun');
    expect(src.warnings().filter((w) => w.includes('pinned word'))).toEqual([]);
  });
  test('with no nouns loaded the deck is empty and valid, and conjugation still builds', async () => {
    const src = withNouns([core()]);
    expect(await src.deck('noun')).toEqual({ id: 'noun-lexicon', stages: [], items: [] });
    expect((await src.deck('conjugation')).items.length).toBeGreaterThan(0);
  });
  test('an optional activity has no old deck id to migrate', () => {
    expect(withNouns([core()]).migration.decks).toEqual({ 'conjugation-core': 'conjugation-lexicon' });
  });
});
