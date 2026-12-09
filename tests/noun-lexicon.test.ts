import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { clozeItems } from '../src/activities/cloze/lexicon';
import { nounItems } from '../src/activities/noun/lexicon';
import { buildIndex } from '../src/core/lexicon-index';
import { parseLexicon } from '../src/core/lexicon';

const sample = () => parseLexicon(readFileSync('tests/fixtures/nouns-sample.json', 'utf8'));

describe('nounItems on the nouns sample', () => {
  const { items, leftOut } = nounItems(buildIndex([sample()]), []);

  test('only nouns with a written form become items, noun+する included, in lexicon order', () => {
    expect(items.map((i) => i.id)).toEqual(['jm9100001', 'jm9100002', 'jm9100003', 'jm9100004']);
  });

  test('an item holds the id, the reading, the written form and the first two glosses, and nothing else', () => {
    expect(items[0]).toEqual({ id: 'jm9100001', reading: 'さいきん', kanji: '最近', meaning: 'recently, lately' });
  });

  test('a kana-only noun is left out with a reason; verbs, adjectives and pronouns are silent', () => {
    expect(leftOut).toEqual([{ id: 'jm9100005', reason: 'written form is the reading' }]);
  });

  test('two homophones are two items that differ in meaning', () => {
    const [bridge, chopsticks] = [items[1]!, items[2]!];
    expect(bridge.reading).toBe(chopsticks.reading);
    expect(bridge.meaning).not.toBe(chopsticks.meaning);
  });

  test('the sample sentence can be cut, so a discovered noun becomes a fill-in item', () => {
    const cloze = clozeItems(buildIndex([sample()]), []).items.find((i) => i.id === 'jm9100001');
    expect(cloze?.sentence).toMatchObject({ before: '', after: '、忙しいです。', answer: 'さいきん' });
  });
});
