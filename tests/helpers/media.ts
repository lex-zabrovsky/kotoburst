import { createHash } from 'node:crypto';
import type { IDBFactory } from 'fake-indexeddb';

export interface M {
  id: string;
  file: string;
  bytes: number;
}
export const hex = (c: string) => c.repeat(16);
export const audio = (name: string, bytes = 10): M => ({ id: name, file: `audio/${hex(name[0]!)}.mp3`, bytes });
export const lexText = (o: { id?: string; revision?: number; media?: M[] } = {}) => {
  const id = o.id ?? 'demo';
  return JSON.stringify({
    format: 'kotoburst-lexicon', version: 1,
    source: { id, title: 'Demo', revision: o.revision ?? 1, credits: [] },
    words: [{ id: 'jm1', reading: 'たべる', glosses: ['to eat'] }],
    media: (o.media ?? []).map((m) => ({ id: `${id}-${m.id}`, kind: 'audio', mime: 'audio/mpeg', file: m.file, bytes: m.bytes })),
  });
};

export const open = (idb: IDBFactory, version?: number) =>
  new Promise<IDBDatabase>((res, rej) => {
    const r = idb.open('kotoburst', version);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
export const tx = async <T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, f: (os: IDBObjectStore) => IDBRequest<T>) => {
  const t = db.transaction(store, mode);
  const req = f(t.objectStore(store));
  return new Promise<T>((res, rej) => {
    t.oncomplete = () => res(req.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
};
/** Writes media records straight into the database, as `importMedia` will. */
export const seed = async (idb: IDBFactory, source: string, media: M[]) => {
  const db = await open(idb);
  for (const m of media) {
    await tx(db, 'media', 'readwrite', (os) =>
      os.put({ blob: new Blob([new Uint8Array(m.bytes)], { type: 'audio/mpeg' }), file: m.file, bytes: m.bytes }, `${source}/${source}-${m.id}`),
    );
  }
  db.close();
};
export const keys = async (idb: IDBFactory) => {
  const db = await open(idb);
  const k = (await tx(db, 'media', 'readonly', (os) => os.getAllKeys())).map(String).sort();
  db.close();
  return k;
};

export interface Made extends M {
  data: Uint8Array<ArrayBuffer>;
}
const sha16 = (data: Uint8Array) => createHash('sha1').update(data).digest('hex').slice(0, 16);
/** An invented mp3 (valid magic number, then the tag) whose file name carries the first 16 digits of its SHA-1. */
export const mp3 = (id: string, bytes = 40, fill = 0x7e): Made => {
  const data = new Uint8Array(new ArrayBuffer(bytes)).fill(fill);
  data.set([0x49, 0x44, 0x33], 0);
  data.set(new TextEncoder().encode(id).subarray(0, bytes - 3), 3);
  return { id, file: `audio/${sha16(data)}.mp3`, bytes, data };
};
