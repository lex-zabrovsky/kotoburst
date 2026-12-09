import { describe, expect, test } from 'vitest';
import { Session } from '../src/app/session.svelte';
import { emptyProgress, type ProgressState } from '../src/core/progress-file';
import type { ProgressStore } from '../src/core/store';
import { readFileSync } from 'node:fs';
import { conjugationActivity } from '../src/activities/conjugation';
import { conjugationItems } from '../src/activities/conjugation/lexicon';
import { bundledSource } from '../src/content/bundled';
import { parseLexicon } from '../src/core/lexicon';
import { lexiconSource } from '../src/core/lexicon-source';

describe('Session.init survives failures', () => {
  test('a store that opens but cannot load falls back to memory instead of hanging', async () => {
    const broken: ProgressStore = {
      persistent: true,
      load: async () => { throw new Error('Connection to Indexed Database server lost'); },
      save: async () => { throw new Error('lost'); },
    };
    const s = new Session();
    await s.init({ open: async () => broken });
    expect(s.ready).toBe(true);
    expect(s.persistent).toBe(false);
    expect(s.error).toBeNull();
    expect(s.progress).toEqual(emptyProgress());
    await s.markLesson('conjugation', 'ru-verbs'); // still usable
    expect(s.isLessonDone('conjugation', 'ru-verbs')).toBe(true);
  });

  test('a content failure is reported, not an endless Loading screen', async () => {
    const source = {
      id: 'x',
      deck: async () => { throw new Error('bad deck'); },
      lessons: async () => [],
    };
    const s = new Session();
    await s.init({ source });
    expect(s.ready).toBe(true);
    expect(s.error).toContain('bad deck');
  });
});

describe('Session.init: what blocks and what only warns (T5)', () => {
  const memory = async () => {
    const { MemoryStore } = await import('../src/core/store');
    return new MemoryStore();
  };
  test('a source without insights loads with none and no warning', async () => {
    const { insights: _unused, ...noInsights } = bundledSource;
    const s = new Session();
    await s.init({ open: memory, source: noInsights });
    expect(s.error).toBeNull();
    expect(s.insights.conjugation).toEqual([]);
    expect(s.warnings).toEqual([]);
  });
  test('insights that fail to load degrade to none with a warning; deck and lessons still load', async () => {
    const s = new Session();
    await s.init({ open: memory, source: { ...bundledSource, insights: async () => { throw new Error('insights[0].id: bad'); } } });
    expect(s.ready).toBe(true);
    expect(s.error).toBeNull();
    expect(s.insights.conjugation).toEqual([]);
    expect(s.warnings.join('\n')).toContain('insights[0].id: bad');
    expect(s.decks.conjugation!.items).toHaveLength(10);
    expect(s.lessons.conjugation!.length).toBeGreaterThan(0);
  });
  test('lessons that fail to load still block', async () => {
    const s = new Session();
    await s.init({ open: memory, source: { ...bundledSource, lessons: async () => { throw new Error('lessons: bad'); } } });
    expect(s.error).toContain('lessons: bad');
  });
});

describe('Session with the lexicon-backed source', () => {
  const lexicon = () => parseLexicon(readFileSync('tests/fixtures/lexicon/good/core-verbs.json', 'utf8'));
  const source = () => lexiconSource({ bundled: bundledSource, lexicons: [lexicon()], builders: { conjugation: conjugationItems } });
  const memory = async () => {
    const { MemoryStore } = await import('../src/core/store');
    return new MemoryStore();
  };

  test('card scope is empty, the deck is the lexicon deck, and the pool matches the bundled one', async () => {
    const lex = new Session();
    const bun = new Session();
    await lex.init({ open: memory, source: source() });
    await bun.init({ open: memory, source: bundledSource });
    expect(lex.error).toBeNull();
    expect(lex.sourceId).toBe('');
    expect(bun.sourceId).toBe('core');
    expect(lex.decks.conjugation!.id).toBe('conjugation-lexicon');
    for (const sess of [lex, bun]) for (const sec of ['ru-verbs', 'u-verbs', 'irregulars']) await sess.markLesson('conjugation', sec);
    expect(lex.status(conjugationActivity)).toEqual(bun.status(conjugationActivity));
  });
  test('the source warnings reach the session', async () => {
    const s = new Session();
    await s.init({ open: memory, source: lexiconSource({ bundled: bundledSource, lexicons: [lexicon()], builders: { conjugation: conjugationItems }, skipped: [{ id: 'old', reason: 'broken' }] }) });
    expect(s.warnings).toContain('old: broken');
  });
});

describe('Session with the app source and old progress', () => {
  const rec = (last: number) => ({ n: 2, ok: 2, streak: 2, box: 2 as const, last });
  const legacyState = (): ProgressState => ({
    cards: {
      'conjugation:core:taberu.pos.f': rec(5000),
      'conjugation:core:nomu.neg.r': rec(6000),
    },
    lessons: ['conjugation:ru-verbs', 'conjugation:u-verbs'],
    depth: { 'conjugation-core': 10 },
  });
  const seeded = async (state: ProgressState = legacyState()) => {
    const { IDBFactory } = await import('fake-indexeddb');
    const { openStore } = await import('../src/core/store');
    const { serializeProgress } = await import('../src/core/progress-file');
    const store = (await openStore(new IDBFactory())) as import('../src/core/store').IndexedDbStore;
    await store.writeRaw('progress', serializeProgress(state));
    return store;
  };

  test('defaults: the lexicon deck, source-independent ids, old progress migrated and stored as v3', async () => {
    const store = await seeded();
    const s = new Session();
    await s.init({ open: async () => store });
    expect(s.error).toBeNull();
    expect(s.sourceId).toBe('');
    expect(s.decks.conjugation!.id).toBe('conjugation-lexicon');
    expect(s.decks.conjugation!.items).toHaveLength(100);
    expect(Object.keys(s.progress.cards).sort()).toEqual(['conjugation:jm1169870.neg.r', 'conjugation:jm1358280.pos.f']);
    expect(s.progress.depth).toEqual({ 'conjugation-lexicon': 10 });
    expect(s.warnings).toEqual([]);
    expect((await store.readRaw('progress'))!.startsWith('#kotoburst-db v3')).toBe(true);
  });

  test('the same lessons unlock the same ten verbs as before the switch', async () => {
    const lex = new Session();
    const bun = new Session();
    await lex.init({ open: async () => await seeded() });
    await bun.init({ open: async () => await seeded(), source: bundledSource });
    for (const sec of ['irregulars']) { await lex.markLesson('conjugation', sec); await bun.markLesson('conjugation', sec); }
    expect(lex.status(conjugationActivity).poolItems).toBe(bun.status(conjugationActivity).poolItems);
    expect(lex.status(conjugationActivity).poolItems).toBe(10);
  });

  test('a card with no legacy match is kept and warned about exactly once', async () => {
    const state = legacyState();
    state.cards['conjugation:core:ghost.pos.f'] = rec(1);
    const s = new Session();
    await s.init({ open: async () => await seeded(state) });
    expect(s.progress.cards['conjugation:core:ghost.pos.f']).toBeDefined();
    expect(s.warnings.filter((w) => w.includes('conjugation:core:ghost.pos.f'))).toHaveLength(1);
  });

  test('a store whose stored lexicons cannot be read gives a warning, not an error', async () => {
    const store = await seeded();
    store.loadAll = async () => { throw new Error('lexicons store unreadable'); };
    const s = new Session();
    await s.init({ open: async () => store });
    expect(s.error).toBeNull();
    expect(s.decks.conjugation!.items).toHaveLength(100);
    expect(s.warnings.join('\n')).toContain('lexicons store unreadable');
  });

  test('a skipped stored lexicon is listed in the warnings', async () => {
    const store = await seeded();
    store.loadAll = async () => ({ lexicons: [], skipped: [{ id: 'old', reason: 'broken' }] });
    const s = new Session();
    await s.init({ open: async () => store });
    expect(s.warnings).toContain('old: broken');
  });

  test('a store without the migration hook still gets migrated progress', async () => {
    const plain: ProgressStore = {
      persistent: true,
      load: async () => legacyState(),
      save: async () => {},
    };
    const s = new Session();
    await s.init({ open: async () => plain });
    expect(Object.keys(s.progress.cards).sort()).toEqual(['conjugation:jm1169870.neg.r', 'conjugation:jm1358280.pos.f']);
  });
});

describe('Session.init: one activity failing does not take the others down', () => {
  const memory = async () => {
    const { MemoryStore } = await import('../src/core/store');
    return new MemoryStore();
  };
  const optionalActivity = { ...conjugationActivity, id: 'extra', deckId: 'extra-lexicon', optional: true };
  const sourceFailingFor = (id: string) => ({
    ...bundledSource,
    deck: async (a: string) => {
      if (a === id) throw new Error('bad extra deck');
      return bundledSource.deck(a);
    },
    lessons: async (a: string) => (a === 'extra' ? [] : bundledSource.lessons(a)),
    insights: async (a: string) => (a === 'extra' ? [] : bundledSource.insights!(a)),
  });
  test('an optional activity that fails to load is a warning with an empty deck, and no error', async () => {
    const s = new Session();
    s.activities.push(optionalActivity);
    await s.init({ open: memory, source: sourceFailingFor('extra') });
    expect(s.error).toBeNull();
    expect(s.decks['extra']!.items).toEqual([]);
    expect(s.decks['conjugation']!.items.length).toBeGreaterThan(0);
    expect(s.warnings.some((w) => w.includes('bad extra deck'))).toBe(true);
  });
  test('a required activity that fails still sets the error', async () => {
    const s = new Session();
    await s.init({ open: memory, source: sourceFailingFor('conjugation') });
    expect(s.error).toContain('bad extra deck');
  });
});

describe('Session: fill-in sentences', () => {
  test('are registered after conjugation (nouns before fill-in), and with only bundled content its pool is empty and nothing fails', async () => {
    const { MemoryStore } = await import('../src/core/store');
    const s = new Session();
    await s.init({ open: async () => new MemoryStore() });
    expect(s.activities.map((a) => a.id)).toEqual(['conjugation', 'noun', 'cloze']);
    expect(s.error).toBeNull();
    expect(s.decks['cloze']!.items).toEqual([]);
    expect(s.decks['noun']!.items).toEqual([]);
    expect(s.status(s.activity('noun')!).poolCards).toBe(0);
    const cloze = s.activity('cloze')!;
    expect(s.status(cloze).poolCards).toBe(0);
    expect(s.status(s.activity('conjugation')!).lessonsTotal).toBeGreaterThan(0);
  });
});
