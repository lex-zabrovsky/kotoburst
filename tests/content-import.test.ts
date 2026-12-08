import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { addContent, describeMediaResult, mediaMismatch, previewContent } from '../src/core/content-import';
import { parseLexicon } from '../src/core/lexicon';
import { IndexedDbStore, MemoryStore, RevisionError, type MediaImportResult, type Store } from '../src/core/store';
import { lexText, mp3 } from './helpers/media';
import { makeZip } from './helpers/make-zip';

const sampleText = readFileSync('tests/fixtures/anki/kaishi-sample.json', 'utf8');
const fixture = (name: string) => readFileSync(`tests/fixtures/lexicon/bad/${name}`, 'utf8');

describe('previewContent', () => {
  test('a new lexicon is an add, with its counts and credits', () => {
    const p = previewContent(sampleText, []);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.action).toBe('add');
    expect(p.source).toEqual({ id: 'kaishi', title: 'Kaishi 1.5k (9.9.9)', revision: 1 });
    expect(p.counts).toEqual({ words: 8, kanji: 0, sentences: 4, media: 3, mediaBytes: 600, links: parseLexicon(sampleText).links.length });
    expect(p.credits.map((c) => c.id)).toEqual(['kaishi', 'jmdict']);
    expect(p.installedRevision).toBeUndefined();
  });

  test.each([
    [0, 'replace'],
    [1, 'unchanged'],
    [2, 'older'],
  ] as const)('with revision %i installed it is %s', (revision, action) => {
    const p = previewContent(sampleText, [{ id: 'kaishi', revision }]);
    expect(p.ok && p.action).toBe(action);
    if (p.ok) expect(p.installedRevision).toBe(revision);
  });

  test('another installed source does not matter', () => {
    const p = previewContent(sampleText, [{ id: 'other', revision: 9 }]);
    expect(p.ok && p.action).toBe('add');
  });

  test.each([
    ['empty text', ''],
    ['not json', 'not json'],
    ['an empty object', '{}'],
    ['an unknown key', fixture('unknown-key.json')],
  ])('refuses %s with a reason', (_name, text) => {
    const p = previewContent(text, []);
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.reason.length).toBeGreaterThan(0);
  });

  test('refuses a bundled source id', () => {
    const p = previewContent(lexText({ id: 'core' }), []);
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.reason).toContain('bundled source');
  });

  test('checks `requires` against the bundled sections only when they are given', () => {
    const sections = { conjugation: ['ru-verbs'] };
    expect(previewContent(fixture('missing-section.json'), [], { ctx: { sections } }).ok).toBe(false);
    expect(previewContent(fixture('missing-section.json'), []).ok).toBe(true);
  });
});

describe('describeMediaResult', () => {
  const base: MediaImportResult = { stored: 3, kept: 1, bytes: 600, missing: 0, rejected: [], ignored: 0, persistence: 'granted' };

  test('a clean run is one line', () => {
    expect(describeMediaResult(base)).toEqual(['3 stored, 1 already there']);
  });

  test('missing and ignored files each get a line', () => {
    expect(describeMediaResult({ ...base, missing: 2, ignored: 5 })).toEqual([
      '3 stored, 1 already there',
      '2 declared files are not in the bundle',
      '5 bundle files are not declared and were skipped',
    ]);
  });

  test('rejected files list up to three reasons and count the rest', () => {
    const rejected = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, reason: `bad ${id}` }));
    expect(describeMediaResult({ ...base, rejected: rejected.slice(0, 2) })).toEqual([
      '3 stored, 1 already there',
      '2 files failed their checks',
      '  a: bad a',
      '  b: bad b',
    ]);
    expect(describeMediaResult({ ...base, rejected })).toEqual([
      '3 stored, 1 already there',
      '5 files failed their checks',
      '  a: bad a',
      '  b: bad b',
      '  c: bad c',
      '  and 2 more',
    ]);
  });

  test('says when the browser may clear the data', () => {
    expect(describeMediaResult({ ...base, persistence: 'refused' })).toContain('The browser may clear this data when space runs low.');
    expect(describeMediaResult({ ...base, persistence: 'unsupported' })).toContain(
      'This browser cannot ask to keep the data; it may be cleared when space runs low.',
    );
    expect(describeMediaResult({ ...base, persistence: 'granted' })).toHaveLength(1);
  });

  test('a bundle holding none of the declared files is called out first, as not belonging to the lexicon', () => {
    const none = { ...base, stored: 0, kept: 0, missing: 3, ignored: 1 };
    expect(mediaMismatch(none)).toBe(true);
    expect(describeMediaResult(none)[0]).toBe('This bundle does not belong to this lexicon: none of its declared files are in it.');
    expect(mediaMismatch(base)).toBe(false);
    expect(mediaMismatch({ ...base, stored: 0, kept: 2, missing: 1 })).toBe(false);
    expect(mediaMismatch({ ...base, stored: 0, kept: 0, missing: 0 })).toBe(false);
  });

  test('an early stop is reported', () => {
    expect(describeMediaResult({ ...base, error: 'quota full' }).at(-1)).toBe('Stopped early: quota full');
  });
});

describe('addContent', () => {
  const files = [mp3('a'), mp3('b'), mp3('c')];
  const zip = () => new Blob([makeZip(files.map((f) => ({ name: f.file, data: f.data })))]);
  const text = (revision = 1) => lexText({ revision, media: files });
  const fresh = () => IndexedDbStore.open(new IDBFactory());
  const storage = { persist: async () => true, estimate: async () => ({ usage: 0, quota: 10 ** 12 }) } as unknown as StorageManager;

  test('a lexicon alone is stored and has no media part', async () => {
    const s = await fresh();
    expect(await addContent(s, text(), null)).toEqual({ lexicon: 'added' });
    expect(await addContent(s, text(), null)).toEqual({ lexicon: 'unchanged' });
    expect(await addContent(s, text(2), null)).toEqual({ lexicon: 'replaced' });
    expect(await s.list()).toEqual([{ id: 'demo', revision: 2 }]);
  });

  test('a lexicon with its bundle stores the media and reports progress to the end', async () => {
    const s = await fresh();
    const seen: [number, number][] = [];
    const r = await addContent(s, text(), zip(), { storage, onProgress: (d, t) => void seen.push([d, t]) });
    expect(r.lexicon).toBe('added');
    expect(r.mediaError).toBeUndefined();
    expect(r.media).toEqual({ stored: 3, kept: 0, bytes: 120, missing: 0, rejected: [], ignored: 0, persistence: 'granted' });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.at(-1)![0]).toBe(seen.at(-1)![1]);
  });

  test('running it again keeps what is stored', async () => {
    const s = await fresh();
    await addContent(s, text(), zip());
    const r = await addContent(s, text(), zip());
    expect(r.lexicon).toBe('unchanged');
    expect([r.media?.stored, r.media?.kept]).toEqual([0, 3]);
  });

  test('a lower revision needs a confirmed downgrade', async () => {
    const s = await fresh();
    await addContent(s, text(2), null);
    await expect(addContent(s, text(1), null)).rejects.toBeInstanceOf(RevisionError);
    expect((await addContent(s, text(1), null, { allowDowngrade: true })).lexicon).toBe('replaced');
  });

  test('a bundle that is not a zip leaves the lexicon stored and says why', async () => {
    const s = await fresh();
    const r = await addContent(s, text(), new Blob(['not a zip']));
    expect(r.lexicon).toBe('added');
    expect(r.media).toBeUndefined();
    expect(r.mediaError).toBeTruthy();
    expect(await s.list()).toEqual([{ id: 'demo', revision: 1 }]);
  });

  test('a store that cannot keep media says so and still keeps the lexicon', async () => {
    const s = new MemoryStore();
    const r = await addContent(s, text(), zip());
    expect(r.lexicon).toBe('added');
    expect(r.mediaError).toContain('cannot be stored');
  });

  test('what the browser said about a failed write reaches the screen', async () => {
    const s = await fresh();
    const failing = Object.assign(Object.create(s) as Store, {
      importMedia: async () => {
        throw new Error('QuotaExceededError: full');
      },
    });
    const r = await addContent(failing, text(), zip());
    expect(r.mediaError).toContain('QuotaExceededError: full');
  });

  test('an invalid lexicon is refused and nothing is stored', async () => {
    const s = await fresh();
    await expect(addContent(s, 'not json', zip())).rejects.toThrow();
    expect(await s.list()).toEqual([]);
  });
});
