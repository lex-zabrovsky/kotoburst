import { describe, expect, test } from 'vitest';
import { parseOrder, validateOrder } from '../src/core/order';

const file = (over: object = {}) => ({ format: 'kotoburst-order', version: 1, pin: ['jm1', 'jm2'], ...over });

describe('validateOrder', () => {
  test('a valid file gives its pins; an empty pin list is valid', () => {
    expect(validateOrder(file())).toEqual({ pin: ['jm1', 'jm2'] });
    expect(validateOrder(file({ pin: [] }))).toEqual({ pin: [] });
  });
  test.each([
    ['not an object', [], 'order: must be an object'],
    ['wrong format', file({ format: 'other' }), 'order.format: must be "kotoburst-order"'],
    ['wrong version', file({ version: 2 }), 'order.version: unsupported 2 (this app reads 1)'],
    ['an unknown key', file({ pinn: [] }), 'order: unknown key "pinn"'],
    ['pin not an array', file({ pin: 'jm1' }), 'order.pin: must be an array'],
    ['a non-string id', file({ pin: [1] }), 'order.pin[0]: must match [a-z0-9][a-z0-9_-]{0,63}'],
    ['a bad id', file({ pin: ['jm1', 'Jm 2'] }), 'order.pin[1]: must match [a-z0-9][a-z0-9_-]{0,63}'],
    ['a duplicate id', file({ pin: ['jm1', 'jm2', 'jm1'] }), 'order.pin[2]: duplicate id "jm1"'],
    ['more than 1000 ids', file({ pin: Array.from({ length: 1001 }, (_, i) => `jm${i}`) }), 'order.pin: at most 1000 ids'],
  ])('%s is rejected with its path', (_name, raw, message) => {
    expect(() => validateOrder(raw)).toThrow(message);
  });
});

describe('parseOrder', () => {
  test('parses JSON text', () => {
    expect(parseOrder(JSON.stringify(file()))).toEqual({ pin: ['jm1', 'jm2'] });
  });
  test('text that is not JSON gives a path-and-reason error', () => {
    expect(() => parseOrder('{ nope')).toThrow(/^order: not valid JSON/);
    expect(() => parseOrder('')).toThrow(/^order: not valid JSON/);
  });
});
