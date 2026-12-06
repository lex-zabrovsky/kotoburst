import { describe, expect, test } from 'vitest';
import { cardId } from '../src/core/card-id';
import { conjugationActivity } from '../src/activities/conjugation';
import { DEFAULT_SETTINGS } from '../src/core/settings';

describe('cardId', () => {
  test('a scoped id keeps the source segment', () => {
    expect(cardId('conjugation', 'core', 'taberu', 'pos', 'f')).toBe('conjugation:core:taberu.pos.f');
  });
  test('an empty scope gives the source-independent v3 id', () => {
    expect(cardId('conjugation', '', 'jm1358280', 'neg', 'r')).toBe('conjugation:jm1358280.neg.r');
  });
  test('the conjugation activity builds unscoped ids when the scope is empty', () => {
    const item = { id: 'jm1', reading: 'たべる', meaning: 'to eat', group: 'ru' as const, requires: 'ru-verbs' };
    const ids = conjugationActivity.cardsFor(item, DEFAULT_SETTINGS, '').map((c) => c.id);
    expect(ids[0]).toBe('conjugation:jm1.pos.f');
  });
});
