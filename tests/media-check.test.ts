import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { LexMedia } from '../src/core/lexicon';
import { checkMedia, sniffMatches } from '../src/core/media-check';

const b = (...n: number[]) => Uint8Array.from(n);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const sha16 = (data: Uint8Array) => createHash('sha1').update(data).digest('hex').slice(0, 16);
const PNG = b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5);
const entity = (data: Uint8Array, over: Partial<LexMedia> = {}): LexMedia => ({
  id: 'kaishi-p1',
  kind: 'image',
  mime: 'image/png',
  file: `img/${sha16(data)}.png`,
  bytes: data.length,
  ...over,
});

describe('sniffMatches', () => {
  test('follows the magic-number table (the script tests the same prefixes)', () => {
    const t = (mime: string, ok: Uint8Array, bad: Uint8Array) => {
      expect(sniffMatches(mime, ok), `${mime} ok`).toBe(true);
      expect(sniffMatches(mime, bad), `${mime} bad`).toBe(false);
    };
    t('audio/mpeg', b(...ascii('ID3'), 4, 0), b(...ascii('ID')));
    expect(sniffMatches('audio/mpeg', b(0xff, 0xfb, 0x90, 0))).toBe(true);
    expect(sniffMatches('audio/mpeg', b(0xff, 0x1b, 0x90, 0))).toBe(false);
    t('audio/ogg', b(...ascii('OggS'), 0), b(...ascii('Ogg')));
    t('audio/mp4', b(0, 0, 0, 0x18, ...ascii('ftypmp42')), b(...ascii('ftyp'), 0, 0, 0, 0x18));
    t('image/webp', b(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBPVP8 ')), b(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVEfmt ')));
    t('image/png', PNG, b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a));
    t('image/jpeg', b(0xff, 0xd8, 0xff, 0xe0), b(0xff, 0xd8, 0xfe));
    expect(sniffMatches('image/gif', b(...ascii('GIF89a')))).toBe(false);
  });
});

describe('checkMedia', () => {
  test('a good file passes', async () => {
    expect(await checkMedia(entity(PNG), PNG)).toEqual({ ok: true });
  });
  test('a size that differs from bytes fails first', async () => {
    expect(await checkMedia(entity(PNG, { bytes: PNG.length + 1 }), PNG)).toEqual({ ok: false, reason: 'size' });
  });
  test('the wrong magic number for the declared mime fails', async () => {
    const text = b(...ascii('not a png at all'));
    expect(await checkMedia(entity(text), text)).toEqual({ ok: false, reason: 'type' });
  });
  test('a swapped file of the right size and type fails the hash', async () => {
    const other = Uint8Array.from(PNG);
    other[PNG.length - 1] = 99;
    expect(await checkMedia(entity(PNG), other)).toEqual({ ok: false, reason: 'hash' });
  });
  test('a name without a hash stem is checked on size and type only', async () => {
    expect(await checkMedia(entity(PNG, { file: 'img/chime.png' }), PNG)).toEqual({ ok: true });
  });
  test('an uppercase hex stem is not a hash claim', async () => {
    const upper = sha16(PNG).toUpperCase();
    expect(await checkMedia(entity(PNG, { file: `img/${upper}.png` }), PNG)).toEqual({ ok: true });
  });
  test('a stem of the wrong length is not a hash claim', async () => {
    expect(await checkMedia(entity(PNG, { file: `img/${sha16(PNG)}ab.png` }), PNG)).toEqual({ ok: true });
  });
});
