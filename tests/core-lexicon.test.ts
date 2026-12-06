import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { conjugationItems } from '../src/activities/conjugation/lexicon';
import { conjugate } from '../src/activities/conjugation/rules';
import { buildAppSource } from '../src/content/app-source';
import { bundledOrder, bundledSource } from '../src/content/bundled';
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

  const wordBy = async (reading: string, written?: string) => {
    const lex = parseLexicon(text, { sections: await sections() });
    return lex.words.find((w) => w.reading === reading && w.written === written)!;
  };

  test('six verbs use the senses a beginner needs: the deck meaning is their first two glosses', async () => {
    expect((await wordBy('やすむ', '休む')).glosses.slice(0, 2)).toEqual(['to rest', 'to have a break']);
    expect((await wordBy('もどる', '戻る')).glosses.slice(0, 2)).toEqual(['to return', 'to go back']);
    const kiku = await wordBy('きく', '聞く');
    expect(kiku.glosses.slice(0, 2)).toEqual(['to hear', 'to ask']);
    expect(kiku.glosses).toContain('to listen (e.g. to music)');
    expect((await wordBy('まがる', '曲がる')).glosses[0]).toBe('to turn');
    expect((await wordBy('かよう', '通う')).glosses[0]).toBe('to go to (school, work, etc.)');
  });

  test('あげる is the giving verb, shown in kana', async () => {
    const w = await wordBy('あげる');
    expect(w.id).toBe('jm1352320');
    expect(w.glosses[0]).toBe('to give');
    expect(w.written).toBeUndefined();
    expect(w.furigana).toBeUndefined();
  });

  test('every other word keeps the first gloss it had before senses could be chosen', async () => {
    // A snapshot of the 94 words whose list entries have no `senses`; regenerate it with the data on purpose.
    const snapshot: [string, string][] = JSON.parse(readFileSync('tests/fixtures/lexicon/core-first-glosses.json', 'utf8'));
    expect(snapshot).toHaveLength(94);
    const lex = parseLexicon(text, { sections: await sections() });
    for (const [id, gloss] of snapshot) expect(lex.words.find((w) => w.id === id)?.glosses[0], id).toBe(gloss);
  });
});

describe('content/lexicon/order.json', () => {
  test('pins exactly the first ten verbs of core.json, so the opening stage stays put', async () => {
    const lex = parseLexicon(text, { sections: await sections() });
    expect(bundledOrder().pin).toEqual(lex.words.slice(0, 10).map((w) => w.id));
  });
});

describe('the derived order of the bundled lexicon', () => {
  test('equals the order depth was counted in: core.json file order, a stage every ten, no pin warning', async () => {
    const lex = parseLexicon(text, { sections: await sections() });
    const src = await buildAppSource();
    const deck = await src.deck('conjugation');
    expect(deck.items.map((i) => i.id)).toEqual(lex.words.map((w) => w.id));
    expect(deck.stages).toEqual(Array.from({ length: 10 }, (_, i) => (i + 1) * 10));
    expect(src.warnings().filter((w) => w.includes('pinned'))).toEqual([]);
  });
});
