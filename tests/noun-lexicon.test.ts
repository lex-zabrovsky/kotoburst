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

  test('a noun whose written form has no kanji is left out with a reason; verbs, adjectives and pronouns are silent', () => {
    expect(leftOut).toEqual([
      { id: 'jm9100005', reason: 'no kanji in the written form' },
      { id: 'jm9100010', reason: 'no kanji in the written form' },
    ]);
  });

  test('a word tagged as a noun and also as a verb or an i-adjective belongs to the other activity and is never a noun card', () => {
    expect(items.map((i) => i.id)).not.toContain('jm9100011');
    expect(items.map((i) => i.id)).not.toContain('jm9100012');
    expect(leftOut.map((l) => l.id)).not.toContain('jm9100011');
    expect(leftOut.map((l) => l.id)).not.toContain('jm9100012');
  });

  test('a written form in katakana, or in another script than the reading, is not asked: there is no kanji to read', () => {
    expect(items.map((i) => i.id)).not.toContain('jm9100010');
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
