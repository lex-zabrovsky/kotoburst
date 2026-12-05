import { expect, test } from 'vitest';
import { APP_NAME } from '../src/core/meta';

test('app is named kotoburst', () => {
  expect(APP_NAME).toBe('kotoburst');
});
