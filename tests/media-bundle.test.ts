import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { BundleError, openBundle, readMember } from '../src/core/media-bundle';
import { parseLexicon } from '../src/core/lexicon';
import { makeZip, type Tamper } from './helpers/make-zip';

const bytes = (s: string) => new TextEncoder().encode(s);
const FILES = [
  { name: 'audio/aaaaaaaaaaaaaaaa.mp3', data: bytes('ID3 first file') },
  { name: 'img/bbbbbbbbbbbbbbbb.png', data: bytes('second file, a little longer') },
];
const blobOf = (files = FILES, t: Tamper = {}) => new Blob([makeZip(files, t)]);
const refused = async (blob: Blob, fragment: string) => {
  const err = await openBundle(blob).then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(BundleError);
  expect((err as Error).message).toContain(fragment);
};

describe('openBundle', () => {
  test('reads a store-only zip: names, sizes and member bytes', async () => {
    const blob = blobOf();
    const entries = await openBundle(blob);
    expect([...entries.keys()]).toEqual(FILES.map((f) => f.name));
    for (const f of FILES) {
      const e = entries.get(f.name)!;
      expect(e.size).toBe(f.data.length);
      expect(await readMember(blob, e)).toEqual(f.data);
    }
  });

  test('reads a zip that ends with a comment', async () => {
    const entries = await openBundle(blobOf(FILES, { comment: 'made by a test' }));
    expect(entries.size).toBe(2);
  });

  test('reads the script bundle: every declared file is a member of the declared size', async () => {
    const lex = parseLexicon(readFileSync('tests/fixtures/anki/kaishi-sample.json', 'utf8'));
    const blob = new Blob([readFileSync('tests/fixtures/anki/kaishi-media-sample.zip')]);
    const entries = await openBundle(blob);
    expect(lex.media.length).toBe(3);
    expect([...entries.keys()]).toEqual(lex.media.map((m) => m.file));
    for (const m of lex.media) expect(entries.get(m.file)!.size).toBe(m.bytes);
  });

  test('readMember reads only that member', async () => {
    const blob = blobOf();
    const entries = await openBundle(blob);
    const slice = vi.spyOn(blob, 'slice');
    const e = entries.get(FILES[1]!.name)!;
    await readMember(blob, e);
    expect(slice).toHaveBeenCalledTimes(1);
    expect(slice).toHaveBeenCalledWith(e.offset, e.offset + e.size);
  });

  test('refuses a bundle over the size cap', async () => {
    await refused({ size: 10 ** 12 } as unknown as Blob, 'too large');
  });
  test('refuses a file that is not a zip', async () => {
    await refused(new Blob([bytes('this is not a zip file at all, just text')]), 'end of central directory');
  });
  test('refuses a central directory over its cap', async () => {
    await refused(blobOf(FILES, { cdSize: 41_000_000 }), 'directory');
  });
  test('refuses an entry count that disagrees with the directory', async () => {
    await refused(blobOf(FILES, { cdCount: 3 }), 'count');
  });
  test('refuses zip64 markers', async () => {
    await refused(blobOf(FILES, { cdCount: 0xffff }), 'zip64');
  });
  test('refuses method 8 (deflate)', async () => {
    await refused(blobOf(FILES, { method: 8 }), 'method');
  });
  test('refuses the encryption flag', async () => {
    await refused(blobOf(FILES, { flags: 1 }), 'encrypted');
  });
  test.each(['../x.mp3', '/abs.mp3', 'a//b.mp3', 'sp ace.mp3'])('refuses the name %s', async (name) => {
    await refused(blobOf([{ name, data: bytes('x') }]), 'name');
  });
  test('refuses a repeated name', async () => {
    await refused(blobOf([FILES[0]!, FILES[0]!]), 'twice');
  });
  test('refuses a member over the per-file limit', async () => {
    await refused(blobOf(FILES, { sizeShift: 5_000_000 }), 'limit');
  });
  test('refuses a local header offset past the end', async () => {
    await refused(blobOf(FILES, { offsetShift: 1_000_000 }), 'outside');
  });
  test('refuses data that runs into the central directory', async () => {
    await refused(blobOf(FILES, { sizeShift: 1000 }), 'outside');
  });
  test('refuses a local header with another name', async () => {
    await refused(blobOf(FILES, { localName: 'audio/zzzzzzzzzzzzzzzz.mp3' }), 'local header');
  });
});
