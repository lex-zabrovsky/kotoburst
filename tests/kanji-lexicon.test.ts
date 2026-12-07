import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { bundledSource } from '../src/content/bundled';
import { parseLexicon } from '../src/core/lexicon';
import { buildIndex } from '../src/core/lexicon-index';

const read = (name: string) => readFileSync(`content/lexicon/${name}.json`, 'utf8');
const sections = async () => ({ conjugation: (await bundledSource.lessons('conjugation')).map((s) => s.id) });
const load = async () => ({ core: parseLexicon(read('core'), { sections: await sections() }), kanji: parseLexicon(read('kanji')) });
const KANJI_RE = /[一-鿿]/g;

describe('content/lexicon/kanji.json', () => {
  test('passes the lexicon validator as the bundled kanji source', async () => {
    const { kanji } = await load();
    expect(kanji.source.id).toBe('kanji');
    expect(kanji.source.revision).toBe(1);
    expect(kanji.source.credits.map((c) => c.id)).toEqual(['kanjidic2']);
    expect(kanji.kanji).toHaveLength(86);
    expect(kanji.words).toEqual([]);
  });

  test('every tag comes from kanjidic2, every kanji has a grade and a freq band, and none has jlpt', async () => {
    const { kanji } = await load();
    for (const k of kanji.kanji) {
      const tags = k.tags ?? [];
      expect(tags.every((t) => t.src === 'kanjidic2'), k.char).toBe(true);
      expect(tags.filter((t) => /^grade:([1-9]|10)$/.test(t.t)), k.char).toHaveLength(1);
      expect(tags.filter((t) => /^freq:kd[1-5]$/.test(t.t)), k.char).toHaveLength(1);
      expect(tags.some((t) => t.t.startsWith('jlpt:')), k.char).toBe(false);
    }
  });
});

describe('word-kanji links in core.json', () => {
  test('core is at revision 2', async () => {
    expect((await load()).core.source.revision).toBe(2);
  });

  test('each verb links exactly the distinct kanji of its written form, and every kanji is used', async () => {
    const { core, kanji } = await load();
    const want = new Set<string>();
    for (const w of core.words) {
      for (const ch of new Set(w.written?.match(KANJI_RE) ?? [])) want.add(`${w.id}>kj-${ch.codePointAt(0)!.toString(16)}`);
    }
    expect(new Set(core.links.map((l) => `${l.from}>${l.to}`))).toEqual(want);
    expect(core.links).toHaveLength(want.size);
    expect(new Set(core.links.map((l) => l.to))).toEqual(new Set(kanji.kanji.map((k) => k.id)));
  });

  test('the index resolves every link, with nothing left over', async () => {
    const { core, kanji } = await load();
    const index = buildIndex([core, kanji]);
    expect(index.unresolved).toEqual([]);
    expect(index.linksFrom('word-kanji', 'jm1358280')).toEqual(['kj-98df']);
  });

  test('grade and frequency band read back through the index', async () => {
    const { core, kanji } = await load();
    const index = buildIndex([core, kanji]);
    expect([index.tags('kj-98df', 'grade'), index.tags('kj-98df', 'freq')]).toEqual([['grade:2'], ['freq:kd1']]);
    expect([index.tags('kj-98f2', 'grade'), index.tags('kj-98f2', 'freq')]).toEqual([['grade:3'], ['freq:kd2']]);
  });
});
