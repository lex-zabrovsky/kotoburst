import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { MediaUnavailableError, MemoryStore, openStore } from '../src/core/store';
import { serializeProgress, type ProgressState } from '../src/core/progress-file';
import { audio, hex, keys, lexText, open, seed, tx } from './helpers/media';

describe('the version 3 database', () => {
  test('an upgrade from version 2 keeps progress and lexicons and adds the media store', async () => {
    const idb = new IDBFactory();
    const saved: ProgressState = { cards: { 'conjugation:core:taberu.pos.f': { n: 2, ok: 2, streak: 2, box: 2, last: 5000 } }, lessons: [], depth: {} };
    const v2 = await new Promise<IDBDatabase>((res) => {
      const r = idb.open('kotoburst', 2);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('kv');
        r.result.createObjectStore('lexicons');
      };
      r.onsuccess = () => res(r.result);
    });
    await tx(v2, 'kv', 'readwrite', (os) => os.put(serializeProgress(saved), 'progress'));
    await tx(v2, 'lexicons', 'readwrite', (os) => os.put({ revision: 1, text: lexText(), order: 1 }, 'demo'));
    v2.close();
    const store = await openStore(idb);
    expect(store.persistent).toBe(true);
    expect(await store.load()).toEqual(saved);
    expect(await store.list()).toEqual([{ id: 'demo', revision: 1 }]);
    const db = await open(idb);
    expect(db.version).toBe(3);
    expect([...db.objectStoreNames].sort()).toEqual(['kv', 'lexicons', 'media']);
    db.close();
  });
});

describe('IndexedDbStore media', () => {
  test('getMedia returns the stored blob with its type, or undefined', async () => {
    const idb = new IDBFactory();
    const s = await openStore(idb);
    await s.put(lexText({ media: [audio('a1', 7)] }));
    await seed(idb, 'demo', [audio('a1', 7)]);
    const blob = await s.getMedia('demo', 'demo-a1');
    expect(blob?.type).toBe('audio/mpeg');
    expect(blob?.size).toBe(7);
    expect(await s.getMedia('demo', 'demo-nope')).toBeUndefined();
    expect(await s.getMedia('other', 'demo-a1')).toBeUndefined();
  });

  test('remove deletes the lexicon and every media record of that source, and only that source', async () => {
    const idb = new IDBFactory();
    const s = await openStore(idb);
    await s.put(lexText({ id: 'demo', media: [audio('a1'), audio('b2')] }));
    await s.put(lexText({ id: 'demo2', media: [audio('c3')] }));
    await seed(idb, 'demo', [audio('a1'), audio('b2')]);
    await seed(idb, 'demo2', [audio('c3')]);
    expect(await s.remove('demo')).toBe(true);
    expect(await keys(idb)).toEqual(['demo2/demo2-c3']);
    expect((await s.list()).map((l) => l.id)).toEqual(['demo2']);
  });

  const before = [audio('a1', 10), audio('b2', 20), audio('c3', 30), audio('d4', 40)];
  const after = [
    audio('a1', 10), // unchanged: kept
    audio('b2', 21), // other size: dropped
    { ...audio('c3', 30), file: `audio/${hex('e')}.mp3` }, // other file: dropped
    audio('e5', 50), // new: nothing stored yet
  ]; // d4 is no longer declared: dropped

  test('a higher revision keeps unchanged media and drops the rest', async () => {
    const idb = new IDBFactory();
    const s = await openStore(idb);
    await s.put(lexText({ media: before }));
    await seed(idb, 'demo', before);
    expect(await s.put(lexText({ revision: 2, media: after }))).toBe('replaced');
    expect(await keys(idb)).toEqual(['demo/demo-a1']);
  });

  test('a confirmed downgrade prunes the same way', async () => {
    const idb = new IDBFactory();
    const s = await openStore(idb);
    await s.put(lexText({ revision: 5, media: before }));
    await seed(idb, 'demo', before);
    expect(await s.put(lexText({ revision: 2, media: after }), { allowDowngrade: true })).toBe('replaced');
    expect(await keys(idb)).toEqual(['demo/demo-a1']);
  });

  test('an equal revision leaves the media alone', async () => {
    const idb = new IDBFactory();
    const s = await openStore(idb);
    await s.put(lexText({ media: before }));
    await seed(idb, 'demo', before);
    expect(await s.put(lexText({ media: after }))).toBe('unchanged');
    expect(await keys(idb)).toHaveLength(4);
  });

  test('a refused downgrade leaves the media alone', async () => {
    const idb = new IDBFactory();
    const s = await openStore(idb);
    await s.put(lexText({ revision: 5, media: before }));
    await seed(idb, 'demo', before);
    await expect(s.put(lexText({ revision: 2, media: after }))).rejects.toThrow();
    expect(await keys(idb)).toHaveLength(4);
  });

  test('mediaStatus counts declared files, stored files and their bytes', async () => {
    const idb = new IDBFactory();
    const s = await openStore(idb);
    await s.put(lexText({ media: before }));
    expect(await s.mediaStatus('demo')).toEqual({ declared: 4, stored: 0, bytes: 0 });
    await seed(idb, 'demo', before.slice(0, 2));
    expect(await s.mediaStatus('demo')).toEqual({ declared: 4, stored: 2, bytes: 30 });
    expect(await s.mediaStatus('nothing')).toEqual({ declared: 0, stored: 0, bytes: 0 });
  });
});

describe('MemoryStore media', () => {
  test('refuses to import, keeps nothing and says so', async () => {
    const s = new MemoryStore();
    await s.put(lexText({ media: [audio('a1')] }));
    await expect(s.importMedia('demo', new Blob([]))).rejects.toBeInstanceOf(MediaUnavailableError);
    expect(await s.getMedia('demo', 'demo-a1')).toBeUndefined();
    expect(await s.mediaStatus('demo')).toEqual({ declared: 1, stored: 0, bytes: 0 });
  });
  test('the error says why', async () => {
    await expect(new MemoryStore().importMedia('demo', new Blob([]))).rejects.toThrow('not keeping data');
  });
});
