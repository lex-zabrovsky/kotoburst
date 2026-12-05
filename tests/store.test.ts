import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { IndexedDbStore, MemoryStore, openStore } from '../src/core/store';
import { emptyProgress, type ProgressState } from '../src/core/progress-file';

const sample = (): ProgressState => ({
  cards: { 'conjugation:core:taberu.pos.f': { n: 2, ok: 2, streak: 2, box: 2, last: 5000 } },
  lessons: ['conjugation:ru-verbs'],
  depth: { 'conjugation-core': 10 },
});

describe('IndexedDbStore', () => {
  test('a fresh database loads empty progress', async () => {
    const store = await openStore(new IDBFactory());
    expect(store.persistent).toBe(true);
    expect(await store.load()).toEqual(emptyProgress());
  });
  test('save then load round-trips', async () => {
    const store = await openStore(new IDBFactory());
    await store.save(sample());
    expect(await store.load()).toEqual(sample());
  });
  test('a second store on the same database sees saved data', async () => {
    const idb = new IDBFactory();
    await (await openStore(idb)).save(sample());
    expect(await (await openStore(idb)).load()).toEqual(sample());
  });
  test('unreadable stored text yields empty progress and is kept as a backup', async () => {
    const idb = new IDBFactory();
    const store = (await openStore(idb)) as IndexedDbStore;
    await store.writeRaw('progress', 'not a progress file');
    expect(await store.load()).toEqual(emptyProgress());
    expect(await store.readRaw('progress.corrupt')).toBe('not a progress file');
  });
});

describe('fallback', () => {
  test('no IndexedDB available → memory store that still round-trips', async () => {
    const store = await openStore(undefined);
    expect(store.persistent).toBe(false);
    await store.save(sample());
    expect(await store.load()).toEqual(sample());
  });
  test('IndexedDB that throws on open → memory store', async () => {
    const broken = { open() { throw new Error('denied'); } } as unknown as IDBFactory;
    const store = await openStore(broken);
    expect(store.persistent).toBe(false);
  });
  test('MemoryStore starts empty', async () => {
    expect(await new MemoryStore().load()).toEqual(emptyProgress());
  });
});

describe('two tabs on one database', () => {
  test('a stale tab merges into stored progress instead of overwriting it', async () => {
    const idb = new IDBFactory();
    const tabA = await openStore(idb);
    const tabB = await openStore(idb); // opened early: knows nothing of A's answers
    await tabA.save(sample());
    await tabB.save({ cards: {}, lessons: ['conjugation:u-verbs'], depth: {} });
    const merged = await (await openStore(idb)).load();
    expect(Object.keys(merged.cards)).toEqual(['conjugation:core:taberu.pos.f']);
    expect([...merged.lessons].sort()).toEqual(['conjugation:ru-verbs', 'conjugation:u-verbs']);
    expect(merged.depth).toEqual({ 'conjugation-core': 10 });
  });
});
