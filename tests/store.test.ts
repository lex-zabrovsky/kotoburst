import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { IndexedDbStore, MemoryStore, openStore } from '../src/core/store';
import { emptyProgress, migrateToV3, serializeProgress, type ProgressState } from '../src/core/progress-file';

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

describe('progress migration to v3', () => {
  const maps = {
    legacy: new Map([['core:taberu', 'jm1358280'], ['core:nomu', 'jm1169870']]),
    decks: { 'conjugation-core': 'conjugation-lexicon' },
  };
  const migrate = (s: ProgressState) => migrateToV3(s, maps).state;
  const rec = (last: number) => ({ n: 2, ok: 2, streak: 2, box: 2 as const, last });
  const legacy = (over: Partial<ProgressState> = {}): ProgressState => ({
    cards: { 'conjugation:core:taberu.pos.f': rec(5000) },
    lessons: ['conjugation:ru-verbs'],
    depth: { 'conjugation-core': 10 },
    ...over,
  });
  const v2Text = (s: ProgressState) => serializeProgress(s);
  const open = async (text?: string) => {
    const idb = new IDBFactory();
    const store = (await openStore(idb)) as IndexedDbStore;
    if (text) await store.writeRaw('progress', text);
    return { idb, store };
  };

  test('a stored v2 file loads with word ids, kept lessons and the new deck id', async () => {
    const { store } = await open(v2Text(legacy()));
    store.setMigration(migrate);
    const s = await store.load();
    expect(s.cards).toEqual({ 'conjugation:jm1358280.pos.f': rec(5000) });
    expect(s.lessons).toEqual(['conjugation:ru-verbs']);
    expect(s.depth).toEqual({ 'conjugation-lexicon': 10 });
  });

  test('the first load rewrites the file as v3 and keeps the old text once as a backup', async () => {
    const original = v2Text(legacy());
    const { store } = await open(original);
    store.setMigration(migrate);
    await store.load();
    const stored = (await store.readRaw('progress'))!;
    expect(stored.startsWith('#kotoburst-db v3')).toBe(true);
    expect(stored).not.toContain('conjugation:core:');
    expect(await store.readRaw('progress.v2-backup')).toBe(original);
    await store.load();
    expect(await store.readRaw('progress')).toBe(stored);
    expect(await store.readRaw('progress.v2-backup')).toBe(original);
  });

  test('a later v2 text never replaces the first backup', async () => {
    const first = v2Text(legacy());
    const { store } = await open(first);
    store.setMigration(migrate);
    await store.load();
    await store.writeRaw('progress', v2Text(legacy({ lessons: ['conjugation:u-verbs'] })));
    await store.load();
    expect(await store.readRaw('progress.v2-backup')).toBe(first);
  });

  test('two tabs loading the same v2 database end with one migrated v3 state', async () => {
    const { idb, store } = await open(v2Text(legacy()));
    const other = (await openStore(idb)) as IndexedDbStore;
    store.setMigration(migrate);
    other.setMigration(migrate);
    const [a, b] = await Promise.all([store.load(), other.load()]);
    expect(a).toEqual(b);
    const final = await (await openStore(idb)).load();
    expect(Object.keys(final.cards)).toEqual(['conjugation:jm1358280.pos.f']);
  });

  test('a save from a tab still using a legacy id lands on the word id, newest record winning', async () => {
    const { store } = await open(v2Text(legacy()));
    store.setMigration(migrate);
    await store.save(legacy({ cards: { 'conjugation:core:taberu.pos.f': rec(9000) } }));
    const stored = (await store.readRaw('progress'))!;
    expect(stored).not.toContain('conjugation:core:');
    expect((await store.load()).cards['conjugation:jm1358280.pos.f']).toEqual(rec(9000));
  });

  test('a failed v2 to v3 rewrite does not fail the load: the migrated state is returned and the v2 file stays', async () => {
    const original = v2Text(legacy());
    const { store } = await open(original);
    store.setMigration(migrate);
    store.save = async () => { throw new Error('QuotaExceededError'); };
    const s = await store.load();
    expect(s.cards).toEqual({ 'conjugation:jm1358280.pos.f': rec(5000) });
    expect(await store.readRaw('progress')).toBe(original);
  });

  test('a card with no legacy match survives the rewrite', async () => {
    const { store } = await open(v2Text(legacy({ cards: { 'conjugation:core:ghost.pos.f': rec(1) } })));
    store.setMigration(migrate);
    const s = await store.load();
    expect(Object.keys(s.cards)).toEqual(['conjugation:core:ghost.pos.f']);
    expect(await store.readRaw('progress')).toContain('conjugation:core:ghost.pos.f');
  });

  test('without a migration a v2 file loads unchanged and is neither rewritten nor backed up', async () => {
    const original = v2Text(legacy());
    const { store } = await open(original);
    expect((await store.load()).cards).toEqual(legacy().cards);
    expect(await store.readRaw('progress')).toBe(original);
    expect(await store.readRaw('progress.v2-backup')).toBeUndefined();
  });

  test('a corrupt text still goes to the corrupt backup and the app starts empty', async () => {
    const { store } = await open('not a progress file');
    store.setMigration(migrate);
    expect(await store.load()).toEqual(emptyProgress());
    expect(await store.readRaw('progress.corrupt')).toBe('not a progress file');
    expect(await store.readRaw('progress.v2-backup')).toBeUndefined();
  });

  test('the memory store applies the migration to what it saves and writes v3', async () => {
    const mem = new MemoryStore();
    mem.setMigration(migrate);
    await mem.save(legacy());
    expect((await mem.load()).cards).toEqual({ 'conjugation:jm1358280.pos.f': rec(5000) });
  });
});

describe('IndexedDbStore.onLost', () => {
  const upgrade = (idb: IDBFactory) =>
    new Promise<void>((res, rej) => {
      const r = idb.open('kotoburst', 99);
      r.onsuccess = () => {
        r.result.close();
        res();
      };
      r.onerror = () => rej(r.error);
    });

  test('is called once when another tab upgrades the database', async () => {
    const idb = new IDBFactory();
    const store = await IndexedDbStore.open(idb);
    let calls = 0;
    store.onLost(() => void calls++);
    await upgrade(idb);
    expect(calls).toBe(1);
  });

  test('a listener added after the connection closed is called at once', async () => {
    const idb = new IDBFactory();
    const store = await IndexedDbStore.open(idb);
    await upgrade(idb);
    let calls = 0;
    store.onLost(() => void calls++);
    expect(calls).toBe(1);
  });
});
