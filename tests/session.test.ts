import { describe, expect, test } from 'vitest';
import { Session } from '../src/app/session.svelte';
import { emptyProgress } from '../src/core/progress-file';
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
    await bun.init({ open: memory });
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
