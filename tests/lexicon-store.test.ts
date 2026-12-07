import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { MemoryStore, openStore, RevisionError, type Store } from '../src/core/store';
import type { ProgressState } from '../src/core/progress-file';

const text = (o: { id?: string; revision?: number; words?: string[] } = {}) =>
  JSON.stringify({
    format: 'kotoburst-lexicon', version: 1,
    source: { id: o.id ?? 'demo', title: 'Demo', revision: o.revision ?? 1, credits: [] },
    words: (o.words ?? ['jm1']).map((id) => ({ id, reading: 'たべる', glosses: ['to eat'] })),
  });
const progress = (): ProgressState => ({
  cards: { 'conjugation:core:taberu.pos.f': { n: 2, ok: 2, streak: 2, box: 2, last: 5000 } },
  lessons: ['conjugation:ru-verbs'],
  depth: { 'conjugation-core': 10 },
});

const makers: [string, () => Promise<Store>][] = [
  ['memory', async () => new MemoryStore()],
  ['indexeddb', () => openStore(new IDBFactory())],
];

describe.each(makers)('lexicon store (%s)', (_name, make) => {
  test('add, replace on a higher revision, no-op on an equal one', async () => {
    const s = await make();
    expect(await s.put(text())).toBe('added');
    expect(await s.put(text())).toBe('unchanged');
    expect(await s.put(text({ revision: 2, words: ['jm2'] }))).toBe('replaced');
    const { lexicons } = await s.loadAll();
    expect(lexicons).toHaveLength(1);
    expect(lexicons[0]!.words.map((w) => w.id)).toEqual(['jm2']);
    expect(await s.list()).toEqual([{ id: 'demo', revision: 2 }]);
  });
  test('a lower revision is refused unless the downgrade is confirmed', async () => {
    const s = await make();
    await s.put(text({ revision: 3, words: ['jm3'] }));
    await expect(s.put(text({ revision: 2 }))).rejects.toBeInstanceOf(RevisionError);
    expect((await s.loadAll()).lexicons[0]!.words[0]!.id).toBe('jm3');
    expect(await s.put(text({ revision: 2 }), { allowDowngrade: true })).toBe('replaced');
  });
  test('an invalid file is rejected with path and reason and the stored one stays', async () => {
    const s = await make();
    await s.put(text());
    await expect(s.put(text({ revision: 2 }).replace('"reading"', '"requries"'))).rejects.toThrow('lexicon.words[0]: unknown key "requries"');
    expect(await s.list()).toEqual([{ id: 'demo', revision: 1 }]);
  });
  test('put checks requires against the given sections', async () => {
    const s = await make();
    const t = JSON.stringify({
      format: 'kotoburst-lexicon', version: 1, source: { id: 'demo', title: 'D', revision: 1, credits: [] },
      words: [{ id: 'jm1', reading: 'たべる', glosses: ['x'], requires: { conjugation: 'nope' } }],
    });
    await expect(s.put(t, { ctx: { sections: { conjugation: ['ru-verbs'] } } })).rejects.toThrow('unknown section "nope"');
  });
  test('a bundled source id is refused', async () => {
    const s = await make();
    await expect(s.put(text({ id: 'core' }))).rejects.toThrow(/core.*bundled/);
  });
  test('the bundled kanji source id is refused too', async () => {
    const s = await make();
    await expect(s.put(text({ id: 'kanji' }))).rejects.toThrow(/kanji.*bundled/);
  });
  test('sources load in first-import order, also after a replace', async () => {
    const s = await make();
    await s.put(text({ id: 'bbb' }));
    await s.put(text({ id: 'aaa' }));
    await s.put(text({ id: 'bbb', revision: 2 }));
    expect((await s.loadAll()).lexicons.map((l) => l.source.id)).toEqual(['bbb', 'aaa']);
  });
  test('remove deletes the source and never touches progress', async () => {
    const s = await make();
    await s.save(progress());
    await s.put(text());
    const before = await s.load();
    expect(await s.remove('demo')).toBe(true);
    expect(await s.remove('demo')).toBe(false);
    expect((await s.loadAll()).lexicons).toEqual([]);
    expect(await s.load()).toEqual(before);
  });
});

describe('IndexedDbStore lexicons', () => {
  test('two puts of one new source at once: exactly one adds', async () => {
    const s = await openStore(new IDBFactory());
    const r = await Promise.all([s.put(text()), s.put(text())]);
    expect([...r].sort()).toEqual(['added', 'unchanged']);
  });
  test('a stored text that no longer validates is skipped and reported, the rest still load', async () => {
    const idb = new IDBFactory();
    const s = await openStore(idb);
    await s.put(text({ id: 'good' }));
    await s.put(text({ id: 'stale' }));
    const db = await new Promise<IDBDatabase>((res) => {
      const req = idb.open('kotoburst', 2);
      req.onsuccess = () => res(req.result);
    });
    await new Promise<void>((res) => {
      const tx = db.transaction('lexicons', 'readwrite');
      tx.objectStore('lexicons').put({ revision: 1, text: '{"format":"other"}', order: 2 }, 'stale');
      tx.oncomplete = () => res();
    });
    const { lexicons, skipped } = await s.loadAll();
    expect(lexicons.map((l) => l.source.id)).toEqual(['good']);
    expect(skipped).toHaveLength(1);
    expect(skipped[0]!.id).toBe('stale');
    expect(skipped[0]!.reason).toContain('lexicon');
  });
  test('a version 1 database with progress upgrades to version 2 and keeps the progress', async () => {
    const idb = new IDBFactory();
    const v1 = await new Promise<IDBDatabase>((res) => {
      const req = idb.open('kotoburst', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => res(req.result);
    });
    const { serializeProgress } = await import('../src/core/progress-file');
    await new Promise<void>((res) => {
      const tx = v1.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(serializeProgress(progress()), 'progress');
      tx.oncomplete = () => res();
    });
    v1.close();
    const s = await openStore(idb);
    expect(await s.load()).toEqual(progress());
    expect(await s.put(text())).toBe('added');
  });
  test('a tab on the old build that never closes cannot hang the open: it falls back to memory, then the next open works', async () => {
    const idb = new IDBFactory();
    const old = await new Promise<IDBDatabase>((res) => {
      const req = idb.open('kotoburst', 1); // like the pre-L2 build: no onversionchange handler
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => res(req.result);
    });
    const blocked = await openStore(idb);
    expect(blocked.persistent).toBe(false);
    old.close();
    await new Promise((r) => setTimeout(r, 20));
    expect((await openStore(idb)).persistent).toBe(true);
  });
});
