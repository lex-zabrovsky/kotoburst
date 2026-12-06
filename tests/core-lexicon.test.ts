import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { conjugationItems } from '../src/activities/conjugation/lexicon';
import { conjugate } from '../src/activities/conjugation/rules';
import { bundledSource } from '../src/content/bundled';
import { parseLexicon } from '../src/core/lexicon';
import { buildIndex } from '../src/core/lexicon-index';

interface ListItem { id: number; headword: string; reading: string; written?: string; masu: string; legacy?: string }
const list: ListItem[] = JSON.parse(readFileSync('content/lexicon/core-verbs.list.json', 'utf8'));
const text = readFileSync('content/lexicon/core.json', 'utf8');
const sections = async () => ({ conjugation: (await bundledSource.lessons('conjugation')).map((s) => s.id) });

describe('content/lexicon/core.json', () => {
  test('passes the lexicon validator with the bundled section ids', async () => {
    const lex = parseLexicon(text, { sections: await sections() });
    expect(lex.source.id).toBe('core');
    expect(lex.words).toHaveLength(100);
    expect(new Set(lex.words.map((w) => w.id)).size).toBe(100);
    for (const w of lex.words) expect(w.id, w.id).toMatch(/^jm\d+$/);
  });

  test('has the list ids in the list order, ranked by position', async () => {
    const lex = parseLexicon(text, { sections: await sections() });
    expect(lex.words.map((w) => w.id)).toEqual(list.map((i) => `jm${i.id}`));
    expect(lex.words.map((w) => w.meta?.rank)).toEqual(list.map((_, i) => i));
  });

  test('the first ten are the bundled verbs: same reading, kanji, group, section, order, legacy id', async () => {
    const lex = parseLexicon(text, { sections: await sections() });
    const { items, leftOut } = conjugationItems(buildIndex([lex]), (await sections()).conjugation);
    expect(leftOut).toEqual([]);
    const deck = await bundledSource.deck('conjugation');
    expect(items.slice(0, 10).map((i) => [i.reading, i.kanji ?? '', i.group, i.requires])).toEqual(
      deck.items.map((i) => [i.reading, i.kanji ?? '', i.group, i.requires]),
    );
    expect(lex.words.slice(0, 10).map((w) => w.legacyIds)).toEqual(deck.items.map((i) => [`core:${i.id}`]));
    expect(lex.words.slice(10).filter((w) => w.legacyIds)).toEqual([]);
  });

  test('every verb conjugates to the hand-written polite form, exceptions included', async () => {
    const lex = parseLexicon(text, { sections: await sections() });
    const { items } = conjugationItems(buildIndex([lex]), (await sections()).conjugation);
    expect(items).toHaveLength(100);
    items.forEach((item, n) => expect(conjugate(item, 'pos'), `${list[n]!.headword} ${item.id}`).toBe(list[n]!.masu));
  });

  test('every tag names a credit, and every credit is used', async () => {
    const lex = parseLexicon(text, { sections: await sections() });
    const credits = new Set(lex.source.credits.map((c) => c.id));
    const used = new Set(lex.words.flatMap((w) => (w.tags ?? []).map((t) => t.src)));
    for (const s of used) expect(credits.has(s), s).toBe(true);
    for (const c of credits) expect(used.has(c), c).toBe(true);
    expect(lex.words.flatMap((w) => w.tags ?? []).some((t) => t.t.startsWith('jlpt:'))).toBe(false);
  });
});
