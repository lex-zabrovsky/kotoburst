import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { clozeItems } from '../src/activities/cloze/lexicon';
import { conjugationItems } from '../src/activities/conjugation/lexicon';
import { buildIndex } from '../src/core/lexicon-index';
import { parseLexicon } from '../src/core/lexicon';

const sample = () => parseLexicon(readFileSync('tests/fixtures/anki/kaishi-sample.json', 'utf8'));

describe('clozeItems on the Kaishi sample', () => {
  const { items, leftOut } = clozeItems(buildIndex([sample()]), []);

  test('a word with a sentence, a findable gap and furigana becomes an item with its sentence', () => {
    const eat = items.find((i) => i.id === 'jm1358280')!;
    expect(eat).toMatchObject({
      reading: 'たべる',
      kanji: '食べる',
      meaning: 'to eat, to live on (e.g. a salary)',
      sentence: {
        id: 'kaishi-s101',
        text: '食べるのが好きです。',
        before: '',
        after: 'のが好きです。',
        answer: 'たべる',
        translation: 'I like eating.',
        audio: { source: 'kaishi', id: 'kaishi-a12a8159a8f230039' },
      },
    });
    expect(eat.sentence!.furigana).toEqual([['食', 'た'], ['べるのが'], ['好', 'す'], ['きです。']]);
  });

  test('a kana word needs no furigana, and has no audio when none is linked', () => {
    const you = items.find((i) => i.id === 'jm9000001')!;
    expect(you.sentence).toMatchObject({ id: 'kaishi-s110', before: '', after: 'は先生です。', answer: 'あなた' });
    expect(you.sentence!.audio).toBeUndefined();
  });

  test('only those two words become items', () => {
    expect(items.map((i) => i.id)).toEqual(['jm1358280', 'jm9000001']);
  });

  test('a word with a sentence that cannot be cut exactly is left out with a reason, never guessed', () => {
    expect(leftOut.map((l) => l.id)).toEqual(['jm1591110']);
    expect(leftOut[0]!.reason).toContain('no reading'); // 聞く: its sentences have no furigana
  });

  test('a word with no example sentence was never a candidate, so it is not reported', () => {
    const ids = leftOut.map((l) => l.id);
    for (const id of ['jm1586270', 'jm9000002', 'jm9000003', 'kaishi-107', 'kaishi-108']) expect(ids).not.toContain(id);
  });

  test('conjugation items for the same index are unchanged by the new builder', () => {
    const before = conjugationItems(buildIndex([sample()]), ['ru-verbs', 'u-verbs', 'irregulars']).items.map((i) => i.id);
    expect(before).toEqual(['jm1358280', 'jm1591110', 'jm1586270', 'jm9000003', 'jm9000002']);
  });
});
