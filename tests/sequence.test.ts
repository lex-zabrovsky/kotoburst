import { describe, expect, test } from 'vitest';
import { validateLexicon, type Lexicon } from '../src/core/lexicon';
import { buildIndex } from '../src/core/lexicon-index';
import { sequence, stagesFor } from '../src/core/sequence';

const credits = ['jmdict', 'kanjidic2', 'community'].map((id) => ({ id, name: id, licence: 'L', attribution: 'A' }));
const lex = (id: string, words: object[]): Lexicon =>
  validateLexicon({ format: 'kotoburst-lexicon', version: 1, source: { id, title: id, revision: 1, credits }, words });
interface W { id: string; rank?: number; tags?: string[]; src?: string }
const w = ({ id, rank, tags = [], src = 'jmdict' }: W) => ({
  id, reading: 'あ', glosses: ['x'], tags: tags.map((t) => ({ t, src })), ...(rank === undefined ? {} : { meta: { rank } }),
});
const build = (...sources: W[][]) => buildIndex(sources.map((ws, i) => lex(`s${i}`, ws.map(w))));
const run = (ws: W[], o = {}) => {
  const index = build(ws);
  return sequence(index, index.ids('word'), o);
};

describe('stagesFor', () => {
  test.each([[25, [10, 20, 25]], [10, [10]], [3, [3]], [20, [10, 20]]])('%i items without levels -> %j', (n, stages) => {
    expect(stagesFor(Array.from({ length: n }, () => undefined))).toEqual(stages);
  });
  test('a boundary falls where two neighbours both have a level and it differs', () => {
    expect(stagesFor([5, 5, 5, 4, 4, 4])).toEqual([3, 6]);
    expect(stagesFor([5, 4, 4])).toEqual([1, 3]);
  });
  test('a level next to an unknown level makes no boundary', () => {
    expect(stagesFor([5, undefined, 4])).toEqual([3]);
  });
  test('the ten-item count restarts at a level boundary', () => {
    const levels = [...Array.from({ length: 4 }, () => 5), ...Array.from({ length: 12 }, () => 4)];
    expect(stagesFor(levels)).toEqual([4, 14, 16]);
  });
});

describe('sequence: pins, ranks and derived keys', () => {
  test('pinned words come first in pin order; an unknown pin warns and is skipped', () => {
    const r = run([{ id: 'jm1', rank: 0 }, { id: 'jm2', rank: 1 }, { id: 'jm3', rank: 2 }], { pin: ['jm3', 'jm99', 'jm2'] });
    expect(r.order).toEqual(['jm3', 'jm2', 'jm1']);
    expect(r.warnings).toEqual(['pinned word "jm99" is not in the deck']);
  });
  test('ranked words come before unranked ones, whatever the tags say', () => {
    const r = run([{ id: 'jm5', tags: ['jlpt:n5', 'freq:nf01'] }, { id: 'jm6', rank: 9 }]);
    expect(r.order).toEqual(['jm6', 'jm5']);
  });
  test('ranks order by source position, then rank; a word ranked in two sources uses the first', () => {
    const index = build([{ id: 'jm1', rank: 5 }, { id: 'jm2', rank: 1 }], [{ id: 'jm3', rank: 0 }, { id: 'jm1', rank: 0 }]);
    expect(sequence(index, ['jm3', 'jm1', 'jm2']).order).toEqual(['jm2', 'jm1', 'jm3']);
  });
  test('unranked words go by level (N5 first), then lowest nf, then ids order', () => {
    const r = run([
      { id: 'jm10' },
      { id: 'jm11', tags: ['jlpt:n4'] },
      { id: 'jm12', tags: ['jlpt:n5', 'freq:nf30'] },
      { id: 'jm13', tags: ['jlpt:n5', 'freq:nf10'] },
      { id: 'jm14', tags: ['jlpt:n5'] },
      { id: 'jm15' },
    ]);
    expect(r.order).toEqual(['jm13', 'jm12', 'jm14', 'jm11', 'jm10', 'jm15']);
  });
  test('two nf ranks count as the lower one; a bare freq:nf counts as none', () => {
    const r = run([{ id: 'jm16', tags: ['freq:nf'] }, { id: 'jm17', tags: ['freq:nf23', 'freq:nf05'] }, { id: 'jm18', tags: ['freq:nf10'] }]);
    expect(r.order).toEqual(['jm17', 'jm18', 'jm16']);
  });
  test('the effective level follows tag precedence', () => {
    const index = buildIndex([lex('s0', [
      { id: 'jm1', reading: 'あ', glosses: ['x'], tags: [{ t: 'jlpt:n1', src: 'community' }, { t: 'jlpt:n5', src: 'jmdict' }] },
      { id: 'jm2', reading: 'あ', glosses: ['x'], tags: [{ t: 'jlpt:n4', src: 'jmdict' }] },
    ])]);
    expect(sequence(index, ['jm2', 'jm1']).order).toEqual(['jm1', 'jm2']);
  });
  test('an import with no ranks and no tags keeps its order and gets plain stages', () => {
    const ws = Array.from({ length: 25 }, (_, i) => ({ id: `jm${100 + i}` }));
    const r = run(ws);
    expect(r.order).toEqual(ws.map((x) => x.id));
    expect(r.stages).toEqual([10, 20, 25]);
    expect(r.warnings).toEqual([]);
  });
  test('stages use the levels of the final order', () => {
    const r = run([{ id: 'jm1', tags: ['jlpt:n5'] }, { id: 'jm2', tags: ['jlpt:n5'] }, { id: 'jm3', tags: ['jlpt:n4'] }]);
    expect(r.stages).toEqual([2, 3]);
  });
  test('no ids gives an empty result', () => {
    expect(sequence(buildIndex([]), [])).toEqual({ order: [], stages: [], warnings: [] });
  });
});

describe('sequence: sources keep their place', () => {
  test('a later source never moves an earlier source\'s words, whatever its ranks and tags say', () => {
    const index = build(
      [{ id: 'jm1' }, { id: 'jm2' }, { id: 'jm3' }],
      [{ id: 'jm4', rank: 0 }, { id: 'jm5', tags: ['jlpt:n5', 'freq:nf01'] }, { id: 'jm3', rank: 0 }],
    );
    expect(sequence(index, index.ids('word')).order).toEqual(['jm1', 'jm2', 'jm3', 'jm4', 'jm5']);
  });
  test('within a source, ranked words still come before unranked ones', () => {
    const index = build([{ id: 'jm1', tags: ['jlpt:n5'] }, { id: 'jm2', rank: 3 }], [{ id: 'jm3', rank: 0 }]);
    expect(sequence(index, index.ids('word')).order).toEqual(['jm2', 'jm1', 'jm3']);
  });
});

describe('sequence: stages and ranked or pinned words', () => {
  const levelled = (n: number, rank: boolean): W[] =>
    Array.from({ length: n }, (_, i) => ({ id: `jm${200 + i}`, ...(rank ? { rank: i } : {}), tags: [i % 2 ? 'jlpt:n4' : 'jlpt:n5'] }));
  test('levels that alternate among ranked words cut no stage', () => {
    expect(run(levelled(12, true)).stages).toEqual([10, 12]);
  });
  test('levels that alternate among pinned words cut no stage', () => {
    const r = run(levelled(4, false), { pin: ['jm200', 'jm201', 'jm202', 'jm203'] });
    expect(r.stages).toEqual([4]);
  });
  test('a level change between two derived words still cuts', () => {
    expect(run(levelled(4, false)).stages).toEqual([2, 4]);
  });
});

describe('sequence: needs', () => {
  const abcd = [{ id: 'jm1', rank: 0 }, { id: 'jm2', rank: 1 }, { id: 'jm3', rank: 2 }, { id: 'jm4', rank: 3 }];
  test('a word waits until the words it needs are placed', () => {
    expect(run(abcd, { needs: (id: string) => (id === 'jm2' ? ['jm4'] : []) }).order).toEqual(['jm1', 'jm3', 'jm4', 'jm2']);
  });
  test('a need that is not in the deck is ignored', () => {
    const r = run(abcd, { needs: (id: string) => (id === 'jm2' ? ['nope'] : []) });
    expect(r.order).toEqual(['jm1', 'jm2', 'jm3', 'jm4']);
    expect(r.warnings).toEqual([]);
  });
  test('a cycle is placed last in sorted order with one warning naming its words', () => {
    const r = run(abcd.slice(0, 3), { needs: (id: string) => (id === 'jm1' ? ['jm2'] : id === 'jm2' ? ['jm1'] : []) });
    expect(r.order).toEqual(['jm3', 'jm1', 'jm2']);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain('jm1');
    expect(r.warnings[0]).toContain('jm2');
  });
});
