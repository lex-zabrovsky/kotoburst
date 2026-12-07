import { IDBObjectStore, IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { BundleError } from '../src/core/media-bundle';
import { IndexedDbStore, MediaSpaceError, openStore } from '../src/core/store';
import { keys, lexText, mp3, seed, type Made } from './helpers/media';
import { makeZip } from './helpers/make-zip';

const zipOf = (files: { file: string; data: Uint8Array }[], t = {}) => new Blob([makeZip(files.map((f) => ({ name: f.file, data: f.data })), t)]);
const setup = async (media: Made[], revision = 1) => {
  const idb = new IDBFactory();
  const s = await openStore(idb);
  await s.put(lexText({ revision, media }));
  return { idb, s };
};
const files = (n: number, size = 40) => Array.from({ length: n }, (_, i) => mp3(`f${String(i).padStart(3, '0')}`, size));
const storage = (o: { persist?: boolean; usage?: number; quota?: number } = {}) => ({
  persist: async () => o.persist ?? true,
  estimate: async () => ({ usage: o.usage ?? 0, quota: o.quota ?? 10 ** 12 }),
}) as unknown as StorageManager;

afterEach(() => vi.restoreAllMocks());

describe('importMedia', () => {
  test('stores every declared file with its bytes and type', async () => {
    const f = files(3);
    const { s } = await setup(f);
    const r = await s.importMedia('demo', zipOf(f), { storage: storage() });
    expect(r).toEqual({ stored: 3, kept: 0, bytes: 120, missing: 0, rejected: [], ignored: 0, persistence: 'granted' });
    for (const m of f) {
      const blob = await s.getMedia('demo', `demo-${m.id}`);
      expect(blob?.type).toBe('audio/mpeg');
      expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(m.data);
    }
    expect(await s.mediaStatus('demo')).toEqual({ declared: 3, stored: 3, bytes: 120 });
  });

  test('running it again keeps what is stored and completes a partial earlier run', async () => {
    const f = files(4);
    const { s } = await setup(f);
    const first = await s.importMedia('demo', zipOf(f.slice(0, 2)));
    expect([first.stored, first.kept, first.missing]).toEqual([2, 0, 2]);
    const second = await s.importMedia('demo', zipOf(f));
    expect([second.stored, second.kept, second.missing, second.bytes]).toEqual([2, 2, 0, 80]);
    expect(await s.mediaStatus('demo')).toEqual({ declared: 4, stored: 4, bytes: 160 });
    const third = await s.importMedia('demo', zipOf(f));
    expect([third.stored, third.kept, third.bytes]).toEqual([0, 4, 0]);
  });

  test('a second run needs free space only for what is not stored yet', async () => {
    const f = files(4);
    const { s } = await setup(f);
    await s.importMedia('demo', zipOf(f.slice(0, 2)));
    const run = s.importMedia('demo', zipOf(f), { storage: storage({ usage: 920, quota: 1000 }) }); // 80 free: the two missing files
    expect((await run).stored).toBe(2);
  });

  test('a stored file whose size differs from the lexicon is written again', async () => {
    const [a] = files(1);
    const { idb, s } = await setup([a!]);
    await seed(idb, 'demo', [{ ...a!, bytes: 7 }]); // a stale record under the same key
    const r = await s.importMedia('demo', zipOf([a!]));
    expect([r.stored, r.kept]).toEqual([1, 0]);
    expect((await s.getMedia('demo', 'demo-f000'))?.size).toBe(40);
  });

  test('missing and ignored files are counted and do not fail the import', async () => {
    const [a, b, c] = files(3);
    const { s } = await setup([a!, b!]);
    const r = await s.importMedia('demo', zipOf([a!, c!]));
    expect([r.stored, r.missing, r.ignored, r.rejected]).toEqual([1, 1, 1, []]);
  });

  test('each rejection is listed with its reason and the rest are stored', async () => {
    const [size, type, hash, good] = files(4);
    const wrongType = { ...type!, data: Uint8Array.from(type!.data).fill(0x41) }; // same size, no magic number
    const swapped = { ...hash!, data: Uint8Array.from(hash!.data).fill(0x7f, 30) }; // right type and size, other bytes
    const { s } = await setup([size!, type!, hash!, good!]);
    const r = await s.importMedia('demo', zipOf([{ ...size!, data: new Uint8Array(41).fill(1) }, wrongType, swapped, good!]));
    expect(r.rejected).toEqual([
      { id: 'demo-f000', reason: 'size' },
      { id: 'demo-f001', reason: 'type' },
      { id: 'demo-f002', reason: 'hash' },
    ]);
    expect(r.stored).toBe(1);
    expect(await s.getMedia('demo', 'demo-f003')).toBeDefined();
    expect(await s.getMedia('demo', 'demo-f002')).toBeUndefined();
  });

  test.each([
    ['method 8', { method: 8 }],
    ['an offset outside the file', { offsetShift: 1_000_000 }],
    ['another local name', { localName: 'audio/zzzzzzzzzzzzzzzz.mp3' }],
  ])('a hostile bundle (%s) stores nothing', async (_n, tamper) => {
    const f = files(2);
    const { s } = await setup(f);
    await expect(s.importMedia('demo', zipOf(f, tamper))).rejects.toBeInstanceOf(BundleError);
    expect((await s.mediaStatus('demo')).stored).toBe(0);
  });

  test('a source with no stored lexicon says to add the lexicon first', async () => {
    const s = await openStore(new IDBFactory());
    await expect(s.importMedia('demo', new Blob([]))).rejects.toThrow('add the lexicon');
  });
});

describe('importMedia and the browser', () => {
  test.each([
    [true, 'granted'],
    [false, 'refused'],
  ])('persist() answering %s is reported as %s, and a refusal still stores everything', async (answer, word) => {
    const f = files(2);
    const { s } = await setup(f);
    const r = await s.importMedia('demo', zipOf(f), { storage: storage({ persist: answer }) });
    expect([r.persistence, r.stored]).toEqual([word, 2]);
  });

  test('no storage manager, or one without persist(), is reported as unsupported', async () => {
    const f = files(1);
    const { s } = await setup(f);
    expect((await s.importMedia('demo', zipOf(f))).persistence).toBe('unsupported');
    expect((await s.importMedia('demo', zipOf(f), { storage: {} as StorageManager })).persistence).toBe('unsupported');
  });

  test('too little free quota stops before anything is written and names both sizes', async () => {
    const f = files(2);
    const { s } = await setup(f);
    const run = s.importMedia('demo', zipOf(f), { storage: storage({ usage: 990, quota: 1000 }) });
    await expect(run).rejects.toBeInstanceOf(MediaSpaceError);
    await expect(run).rejects.toThrow(/80 bytes.*10 .*free/);
    expect((await s.mediaStatus('demo')).stored).toBe(0);
  });

  test('an estimate that is missing does not block the import', async () => {
    const f = files(2);
    const { s } = await setup(f);
    const r = await s.importMedia('demo', zipOf(f), { storage: { persist: async () => true } as unknown as StorageManager });
    expect(r.stored).toBe(2);
  });

  test('a QuotaExceededError in the middle returns what was stored and the error', async () => {
    const f = files(60);
    const { s } = await setup(f);
    const put = IDBObjectStore.prototype.put;
    let n = 0;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...a: Parameters<typeof put>) {
      if (this.name === 'media' && ++n === 51) throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, a);
    });
    const r = await s.importMedia('demo', zipOf(f));
    expect(r.stored).toBe(50);
    expect(r.error).toContain('QuotaExceededError');
    expect((await s.mediaStatus('demo')).stored).toBe(50);
  });
});

describe('importMedia when the browser refuses to store files', () => {
  // WebKit in private browsing cannot store a Blob: the put request fails with the reason, then the transaction
  // reports an error whose own `error` is null, then aborts. This stub follows that event order.
  const refusingDb = (lexicon: { revision: number; text: string }, reason: DOMException) =>
    ({
      transaction: () => {
        const t: Record<string, unknown> = { error: null, abort: () => undefined };
        t.objectStore = () => ({
          openCursor: () => {
            const rq: Record<string, unknown> = { result: null }; // nothing stored yet
            queueMicrotask(() => (rq.onsuccess as () => void)());
            return rq;
          },
          get: () => {
            const rq: Record<string, unknown> = { result: lexicon };
            queueMicrotask(() => (rq.onsuccess as () => void)());
            return rq;
          },
          put: () => {
            const rq: Record<string, unknown> = { error: reason };
            queueMicrotask(() => {
              (rq.onerror as () => void)?.();
              (t.onerror as () => void)?.();
              (t.onabort as () => void)?.();
            });
            return rq;
          },
        });
        return t;
      },
    }) as unknown as IDBDatabase;

  test('is reported with the browser’s message in the result, not as a crash', async () => {
    const f = files(2);
    const reason = new DOMException('Error preparing Blob/File data to be stored in object store', 'UnknownError');
    const store = new IndexedDbStore(refusingDb({ revision: 1, text: lexText({ media: f }) }, reason));
    const r = await store.importMedia('demo', zipOf(f));
    expect(r.stored).toBe(0);
    expect(r.error).toContain('Error preparing Blob/File data');
    expect(r.error).toContain('0 files');
  });

  test('a quota error in that shape is told apart from other failures', async () => {
    const f = files(2);
    const reason = new DOMException('full', 'QuotaExceededError');
    const store = new IndexedDbStore(refusingDb({ revision: 1, text: lexText({ media: f }) }, reason));
    expect((await store.importMedia('demo', zipOf(f))).error).toContain('ran out of storage space');
  });
});

describe('importMedia in batches', () => {
  test('onProgress reports each batch', async () => {
    const f = files(60);
    const { s } = await setup(f);
    const seen: [number, number][] = [];
    await s.importMedia('demo', zipOf(f), { onProgress: (done, total) => void seen.push([done, total]) });
    expect(seen).toEqual([[50, 60], [60, 60]]);
  });

  test('a lexicon replaced during the import stops it, and nothing it dropped is left behind', async () => {
    const f = files(60);
    const { idb, s } = await setup(f);
    const keep = f.slice(0, 10);
    const run = s.importMedia('demo', zipOf(f), {
      onProgress: async (done) => {
        if (done === 50) await s.put(lexText({ revision: 2, media: keep }));
      },
    });
    await expect(run).rejects.toThrow('changed');
    expect(await keys(idb)).toEqual(keep.map((m) => `demo/demo-${m.id}`).sort());
  });

  test('no read of the bundle is longer than one file plus its header', async () => {
    const f = [mp3('a', 1_000_000), mp3('b', 1_000_000), mp3('c', 1_000_000)];
    const { s } = await setup(f);
    const blob = zipOf(f);
    const slice = vi.spyOn(blob, 'slice');
    await s.importMedia('demo', blob);
    const longest = Math.max(...slice.mock.calls.map(([a, b]) => (b ?? blob.size) - (a ?? 0)));
    expect(longest).toBeLessThanOrEqual(1_000_200);
  });
});
