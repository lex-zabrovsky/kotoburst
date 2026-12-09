import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { validateDeck, validateInsights, validateLessons, type Deck } from '../src/core/content';
import { bundledSource } from '../src/content/bundled';
import { conjugate } from '../src/activities/conjugation/rules';
import { CUES } from '../src/ui/cues';
import { checkLessonAnswer } from '../src/core/lesson';
import { normalizeAnswer } from '../src/core/japanese';

const item = (id: string, over: Record<string, unknown> = {}) => ({
  id, reading: 'たべる', meaning: 'to eat', group: 'ru', requires: 'ru-verbs', ...over,
});
const deck = (over: Record<string, unknown> = {}) => ({
  id: 'd', stages: [1], items: [item('a')], ...over,
});

describe('bundled conjugation content', () => {
  test('source id is core', () => {
    expect(bundledSource.id).toBe('core');
  });
  test('deck has the 10 opening verbs in one stage', async () => {
    const d = await bundledSource.deck('conjugation');
    expect(d.items).toHaveLength(10);
    expect(d.stages).toEqual([10]);
    expect(new Set(d.items.map((i) => i.id)).size).toBe(10);
  });
  test('every item requires an existing lesson section', async () => {
    const d = await bundledSource.deck('conjugation');
    const ids = new Set((await bundledSource.lessons('conjugation')).map((s) => s.id));
    for (const i of d.items) expect(ids, `${i.id} requires ${i.requires}`).toContain(i.requires);
  });
  test('lesson sections are the six planned, in order', async () => {
    const ids = (await bundledSource.lessons('conjugation')).map((s) => s.id);
    expect(ids).toEqual(['intro', 'stems', 'ru-verbs', 'u-verbs', 'irregulars', 'which-group']);
  });
  test('no question answer is visible in its own section examples', async () => {
    for (const sec of await bundledSource.lessons('conjugation')) {
      for (const a of sec.question?.answers ?? []) {
        const na = normalizeAnswer(a);
        for (const ex of sec.examples) {
          expect(normalizeAnswer(ex.jp), `${sec.id}: ${a} in jp`).not.toContain(na);
          expect(normalizeAnswer(ex.reading), `${sec.id}: ${a} in reading`).not.toContain(na);
        }
      }
    }
  });
  test('questions are the planned ones', async () => {
    const qs = (await bundledSource.lessons('conjugation')).map((s) => [s.id, s.question?.prompt, s.question?.answers[0], s.question?.hint]);
    expect(qs).toEqual([
      ['intro', 'Make ねる polite negative (the ません form).', 'ねません', 'Drop る, then add ません.'],
      ['stems', 'What is the ます stem of かく? (the part before ます)', 'かき', 'く moves to the い-row: く becomes き.'],
      ['ru-verbs', 'Make みる polite (the ます form).', 'みます', 'Drop る, then add ます.'],
      ['u-verbs', 'Make ならう polite (the ます form).', 'ならいます', 'う moves to the い-row: う becomes い.'],
      ['irregulars', 'Make さんぽする polite (the ます form).', 'さんぽします', 'Anything ending in する follows suit: する becomes し.'],
      ['which-group', 'はいる ends in る but is a u-verb. Make it polite.', 'はいります', 'u-verb: る becomes り.'],
    ]);
  });
  test('irregular verbs card covers more than two verbs', async () => {
    const sec = (await bundledSource.lessons('conjugation')).find((s) => s.id === 'irregulars')!;
    expect(sec.title).toBe('Irregular verbs');
    const text = sec.explainer.map((b) => (b.type === 'table' ? '' : b.text)).join('\n');
    expect(text).not.toContain('Two');
    expect(text).toContain('いらっしゃる');
    for (const f of ['いらっしゃいます', 'おっしゃいます', 'なさいます', 'くださいます', 'ございます']) expect(text, f).toContain(f);
  });
  test('the u → i table lives in the single bundled insight, not in the u-verbs card', async () => {
    const insights = await bundledSource.insights!('conjugation');
    expect(insights.map((i) => i.id)).toEqual(['u-to-i']);
    const tables = insights[0]!.body.flatMap((b) => (b.type === 'table' ? [b] : []));
    expect(tables).toHaveLength(1);
    expect(tables[0]!.rows).toHaveLength(9);
    const u = (await bundledSource.lessons('conjugation')).find((s) => s.id === 'u-verbs')!;
    expect(u.explainer.some((b) => b.type === 'table')).toBe(false);
  });
  test('no question answer appears as a word in an insight table', async () => {
    // Whole words, not substrings: みます is the tail of のみます but みる is not in the table.
    const cells = (await bundledSource.insights!('conjugation'))
      .flatMap((i) => i.body)
      .flatMap((b) => (b.type === 'table' ? b.rows.flat() : []))
      .flatMap((c) => c.split(/[→()（）\s]+/))
      .map(normalizeAnswer);
    for (const sec of await bundledSource.lessons('conjugation')) {
      for (const a of sec.question?.answers ?? []) {
        const na = normalizeAnswer(a);
        expect(cells, `${sec.id}: ${a}`).not.toContain(na);
      }
    }
  });
  test('group tags agree with conjugation (catches mis-tagged verbs)', async () => {
    const d = await bundledSource.deck('conjugation');
    for (const i of d.items) {
      expect(conjugate(i, 'pos').endsWith('ます'), i.id).toBe(true);
      if (i.group === 'ru') expect(conjugate(i, 'pos')).toBe(i.reading.slice(0, -1) + 'ます');
    }
  });
  test('irregulars require the irregulars section; verbs map to their group section', async () => {
    const d = await bundledSource.deck('conjugation');
    const want = { irr: 'irregulars', ru: 'ru-verbs', u: 'u-verbs' } as const;
    for (const i of d.items) expect(i.requires, i.id).toBe(want[i.group!]);
  });
  test('unknown activity is rejected', async () => {
    await expect(bundledSource.deck('nope')).rejects.toThrow(/nope/);
  });
});

describe('validateDeck', () => {
  test('accepts a well-formed deck', () => {
    const d: Deck = validateDeck(deck());
    expect(d.items[0]!.id).toBe('a');
  });
  test.each([
    ['duplicate id', deck({ items: [item('a'), item('a')], stages: [2] }), /items\[1\]\.id/],
    ['unknown group', deck({ items: [item('a', { group: 'x' })] }), /items\[0\]\.group/],
    ['empty reading', deck({ items: [item('a', { reading: '' })] }), /items\[0\]\.reading/],
    ['stages not increasing', deck({ items: [item('a'), item('b')], stages: [2, 2] }), /stages/],
    ['stage beyond items', deck({ stages: [5] }), /stages/],
    ['missing requires', deck({ items: [item('a', { requires: undefined })] }), /items\[0\]\.requires/],
    ['not an object', 42, /deck/],
  ])('rejects %s', (_name, bad, re) => {
    expect(() => validateDeck(bad)).toThrow(re);
  });
});

const ex = (over: Record<string, unknown> = {}) => ({ type: 'example', jp: '水を飲みます。', reading: 'みずを のみます。', en: 'I drink water.', ...over });
const sec = (over: Record<string, unknown> = {}) => ({ id: 's', title: 'T', explainer: [{ type: 'p', text: 'hi' }], examples: [ex()], ...over });

describe('validateLessons', () => {
  test('accepts a well-formed section with a table and a question', () => {
    const ok = sec({
      explainer: [{ type: 'p', text: 'hi' }, { type: 'table', head: ['a'], rows: [['b']] }],
      question: { prompt: 'q?', answers: ['みます'], hint: 'h' },
    });
    expect(validateLessons([ok])).toHaveLength(1);
  });
  test('rejects duplicate section ids and unknown explainer block types', () => {
    expect(() => validateLessons([sec(), sec()])).toThrow(/\[1\]\.id/);
    expect(() => validateLessons([sec({ explainer: [{ type: 'zzz', text: 'x' }] })])).toThrow(/explainer\[0\]\.type/);
  });
  test('an example may not live in the explainer', () => {
    expect(() => validateLessons([sec({ explainer: [ex()] })])).toThrow(/explainer\[0\]\.type/);
  });
  test('examples and explainer must be arrays', () => {
    expect(() => validateLessons([sec({ examples: 'no' })])).toThrow(/examples/);
    expect(() => validateLessons([sec({ explainer: undefined })])).toThrow(/explainer/);
  });
});

describe('example blocks', () => {
  test('accepts an example with or without a cue', () => {
    expect(validateLessons([sec({ examples: [ex(), ex({ cue: 'conj.pos' })] })])).toHaveLength(1);
  });
  test.each(['jp', 'reading', 'en'])('rejects an example with an empty %s', (field) => {
    expect(() => validateLessons([sec({ examples: [ex({ [field]: '' })] })])).toThrow(new RegExp(`examples\\[0\\]\\.${field}`));
  });
  test('bundled lessons: every section has at least one example and a question', async () => {
    for (const s of await bundledSource.lessons('conjugation')) {
      expect(s.examples.length, s.id).toBeGreaterThanOrEqual(1);
      expect(s.question, s.id).toBeDefined();
    }
  });
  test('intro has one example per ending, in order, each with its cue', async () => {
    const intro = (await bundledSource.lessons('conjugation')).find((s) => s.id === 'intro')!;
    expect(intro.examples.map((e) => e.cue)).toEqual(['conj.pos', 'conj.neg', 'conj.past', 'conj.pneg']);
  });
  test('every example cue exists and every Japanese sentence ends with 。', async () => {
    for (const s of await bundledSource.lessons('conjugation')) {
      for (const e of s.examples) {
        if (e.cue) expect(CUES[e.cue], `${s.id}: ${e.cue}`).toBeDefined();
        expect(e.jp.endsWith('。'), e.jp).toBe(true);
        expect(e.reading.endsWith('。'), e.reading).toBe(true);
      }
    }
  });
});

describe('table cues', () => {
  const table = (extra: Record<string, unknown>) =>
    sec({ explainer: [{ type: 'table', head: ['a'], rows: [['x'], ['y']], ...extra }] });
  test('a table may carry one cue (or null) per row', () => {
    expect(validateLessons([table({ cues: ['conj.pos', null] })])).toHaveLength(1);
  });
  test('cues must match the row count and be strings or null', () => {
    expect(() => validateLessons([table({ cues: ['conj.pos'] })])).toThrow(/explainer\[0\]\.cues/);
    expect(() => validateLessons([table({ cues: ['conj.pos', 3] })])).toThrow(/explainer\[0\]\.cues/);
  });
  test('the intro endings table shows each ending its cue, in row order', async () => {
    const intro = (await bundledSource.lessons('conjugation')).find((s) => s.id === 'intro')!;
    const t = intro.explainer.find((b) => b.type === 'table');
    expect(t && t.type === 'table' ? t.cues : undefined).toEqual(['conj.pos', 'conj.neg', 'conj.past', 'conj.pneg']);
  });
});

describe('questions', () => {
  test('a question needs a prompt and at least one non-empty answer; the hint is optional', () => {
    expect(validateLessons([sec({ question: { prompt: 'q?', answers: ['あ'] } })])).toHaveLength(1);
    expect(() => validateLessons([sec({ question: { prompt: '', answers: ['あ'] } })])).toThrow(/question\.prompt/);
    expect(() => validateLessons([sec({ question: { prompt: 'q?', answers: [] } })])).toThrow(/question\.answers/);
    expect(() => validateLessons([sec({ question: { prompt: 'q?', answers: [''] } })])).toThrow(/question\.answers/);
    expect(() => validateLessons([sec({ question: { prompt: 'q?', answers: ['あ'], hint: 3 } })])).toThrow(/question\.hint/);
  });
  test('the six section ids are unchanged, so stored completions stay valid', async () => {
    const ids = (await bundledSource.lessons('conjugation')).map((s) => s.id);
    expect(ids).toEqual(['intro', 'stems', 'ru-verbs', 'u-verbs', 'irregulars', 'which-group']);
  });
  test('every bundled question accepts its own listed answers', async () => {
    for (const s of await bundledSource.lessons('conjugation')) {
      for (const a of s.question!.answers) expect(checkLessonAnswer(s.question!, a), `${s.id}: ${a}`).toBe(true);
    }
  });
});

describe('validateInsights', () => {
  const ins = (over: Record<string, unknown> = {}) => ({ id: 'i', title: 'T', body: [{ type: 'p', text: 'x' }], ...over });
  test('accepts a well-formed insight and an empty list', () => {
    expect(validateInsights([ins()])).toHaveLength(1);
    expect(validateInsights([])).toEqual([]);
  });
  test('rejects a missing title with the insight path', () => {
    expect(() => validateInsights([ins({ title: '' })])).toThrow(/insights\[0\]\.title/);
  });
  test('rejects a table with ragged rows', () => {
    expect(() => validateInsights([ins({ body: [{ type: 'table', head: ['a'], rows: [['x'], 3] }] })])).toThrow(/insights\[0\]\.body\[0\]\.rows/);
  });
  test('rejects an example block inside an insight', () => {
    expect(() => validateInsights([ins({ body: [{ type: 'example', jp: 'a', reading: 'b', en: 'c' }] })])).toThrow(/insights\[0\]\.body\[0\]\.type/);
  });
});

describe('ids are safe inside card and progress ids', () => {
  const rule = 'must match [a-z0-9][a-z0-9_-]{0,63}';
  const lesson = (id: string) => ({ id, title: 'T', explainer: [], examples: [] });
  const insight = (id: string) => ({ id, title: 'T', body: [] });

  test.each(['My Deck', 'a.b', 'a:b', 'A', 'a\tb'])('deck id %j is rejected', (id) => {
    expect(() => validateDeck(deck({ id }))).toThrow(`deck.id: ${rule}`);
  });
  test.each(['a.b', 'a:b', 'A', 'a\tb', 'taberu '])('item id %j is rejected', (id) => {
    expect(() => validateDeck(deck({ items: [item(id)] }))).toThrow(`deck.items[0].id: ${rule}`);
  });
  test.each(['u verbs', 'a:b', 'A'])('lesson id %j is rejected', (id) => {
    expect(() => validateLessons([lesson(id)])).toThrow(`lessons[0].id: ${rule}`);
  });
  test.each(['u:to', 'a.b', 'A'])('insight id %j is rejected', (id) => {
    expect(() => validateInsights([insight(id)])).toThrow(`insights[0].id: ${rule}`);
  });
  test('ordinary ids still pass', () => {
    expect(validateDeck(deck({ id: 'conjugation-core', items: [item('taberu')] })).items).toHaveLength(1);
    expect(validateLessons([lesson('u-verbs')])).toHaveLength(1);
    expect(validateInsights([insight('u-to-i')])).toHaveLength(1);
  });
});

describe('requires is checked against real sections', () => {
  test('an unknown section is named', () => {
    expect(() => validateDeck(deck({ items: [item('a', { requires: 'u-verb' })] }), ['u-verbs'])).toThrow(
      'deck.items[0].requires: unknown section "u-verb"',
    );
  });
  test('without section ids the shape alone is checked', () => {
    expect(validateDeck(deck({ items: [item('a', { requires: 'u-verb' })] })).items).toHaveLength(1);
  });
  test('the bundled deck passes against the bundled lesson ids, and a typo in it would not', async () => {
    const ids = (await bundledSource.lessons('conjugation')).map((s) => s.id);
    const raw = JSON.parse(readFileSync('content/conjugation/verbs.json', 'utf8'));
    expect(validateDeck(raw, ids).items).toHaveLength(10);
    raw.items[2].requires = 'u-verb';
    expect(() => validateDeck(raw, ids)).toThrow('deck.items[2].requires: unknown section "u-verb"');
  });
});

describe('validateDeck for a sentence deck', () => {
  const cloze = (items: unknown[], stages: number[]) => ({ id: 'cloze-lexicon', stages, items });
  const item = (over: object = {}) => ({
    id: 'jm1', reading: 'たべる', meaning: 'to eat',
    sentence: { id: 's1', text: '食べる。', before: '', after: '。', answer: 'たべる' }, ...over,
  });
  test('an empty deck is valid, and so is a deck with sentence blocks and no group or requires', () => {
    expect(validateDeck(cloze([], []), undefined, { kind: 'cloze' }).items).toEqual([]);
    expect(validateDeck(cloze([item()], [1]), undefined, { kind: 'cloze' }).items).toHaveLength(1);
  });
  test('an item with no sentence, or with an empty answer, is rejected', () => {
    expect(() => validateDeck(cloze([item({ sentence: undefined })], [1]), undefined, { kind: 'cloze' })).toThrow('sentence');
    expect(() => validateDeck(cloze([item({ sentence: { id: 's', text: 't', before: '', after: '', answer: '' } })], [1]), undefined, { kind: 'cloze' })).toThrow('answer');
  });
  test('the default kind is still the strict conjugation deck', () => {
    expect(() => validateDeck({ id: 'x', stages: [1], items: [{ id: 'a', reading: 'a', meaning: 'm', requires: 's' }] })).toThrow('group');
    expect(() => validateDeck({ id: 'x', stages: [1], items: [{ id: 'a', reading: 'a', meaning: 'm', group: 'u' }] })).toThrow('requires');
    expect(() => validateDeck({ id: 'x', stages: [], items: [] })).toThrow('non-empty');
  });
});

describe('validateDeck for a reading deck', () => {
  const reading = (items: unknown[], stages: number[]) => ({ id: 'noun-lexicon', stages, items });
  const item = (over: object = {}) => ({ id: 'jmn001', reading: 'さいきん', kanji: '最近', meaning: 'recently', ...over });
  test('an empty deck is valid, and so is one with no group, requires or sentence', () => {
    expect(validateDeck(reading([], []), undefined, { kind: 'reading' }).items).toEqual([]);
    expect(validateDeck(reading([item()], [1]), undefined, { kind: 'reading' }).items).toHaveLength(1);
  });
  test('an item needs a written form and a meaning', () => {
    expect(() => validateDeck(reading([item({ kanji: undefined })], [1]), undefined, { kind: 'reading' })).toThrow('kanji');
    expect(() => validateDeck(reading([item({ kanji: '' })], [1]), undefined, { kind: 'reading' })).toThrow('kanji');
    expect(() => validateDeck(reading([item({ meaning: '' })], [1]), undefined, { kind: 'reading' })).toThrow('meaning');
  });
  test('stages are still checked', () => {
    expect(() => validateDeck(reading([item()], [2]), undefined, { kind: 'reading' })).toThrow('deck.stages');
  });
});
