import { describe, expect, test } from 'vitest';
import { validId } from '../src/core/validate';

describe('validId', () => {
  test.each(['taberu', 'u-verbs', 'jm1358280', 'a', 'a'.repeat(64), 'a_b-c9'])('accepts %s', (id) => {
    expect(validId(id)).toBe(true);
  });
  test.each(['', 'Taberu', 'a.b', 'a:b', 'a\tb', 'a b', '-a', '_a', 'a'.repeat(65), 42, undefined])(
    'rejects %j',
    (id) => {
      expect(validId(id)).toBe(false);
    },
  );
});
