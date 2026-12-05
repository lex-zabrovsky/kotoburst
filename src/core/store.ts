import { emptyProgress, mergeProgress, parseProgress, serializeProgress, type ProgressState } from './progress-file';

export interface ProgressStore {
  /** False when progress only lives in memory and will be lost on reload. */
  readonly persistent: boolean;
  load(): Promise<ProgressState>;
  save(s: ProgressState): Promise<void>;
}

export class MemoryStore implements ProgressStore {
  readonly persistent = false;
  private text: string | null = null;
  async load(): Promise<ProgressState> {
    return this.text ? parseProgress(this.text).state : emptyProgress();
  }
  async save(s: ProgressState): Promise<void> {
    this.text = serializeProgress(s);
  }
}

const DB_NAME = 'kotoburst';
const KV = 'kv';
const KEY = 'progress';

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });

export class IndexedDbStore implements ProgressStore {
  readonly persistent = true;
  constructor(private readonly db: IDBDatabase) {}

  static async open(idb: IDBFactory): Promise<IndexedDbStore> {
    const req = idb.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(KV);
    return new IndexedDbStore(await done(req));
  }

  async readRaw(key: string): Promise<string | undefined> {
    return done(this.db.transaction(KV).objectStore(KV).get(key));
  }
  async writeRaw(key: string, text: string): Promise<void> {
    await done(this.db.transaction(KV, 'readwrite').objectStore(KV).put(text, key));
  }

  async load(): Promise<ProgressState> {
    const text = await this.readRaw(KEY);
    if (!text) return emptyProgress();
    try {
      return parseProgress(text).state;
    } catch {
      await this.writeRaw(`${KEY}.corrupt`, text);
      return emptyProgress();
    }
  }
  /**
   * Merge into what is stored, in one transaction, so a second tab holding stale state
   * cannot overwrite answers recorded elsewhere (newest card line wins, lessons union, depth max).
   */
  async save(s: ProgressState): Promise<void> {
    const tx = this.db.transaction(KV, 'readwrite');
    const os = tx.objectStore(KV);
    const finished = new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error ?? new Error('transaction aborted'));
    });
    const get = os.get(KEY);
    get.onsuccess = () => {
      const stored = get.result as string | undefined;
      let next = s;
      if (stored) {
        try {
          next = mergeProgress(parseProgress(stored).state, s);
        } catch {
          os.put(stored, `${KEY}.corrupt`);
        }
      }
      os.put(serializeProgress(next), KEY);
    };
    await finished;
  }
}

/** IndexedDB-backed store, or an in-memory one when IndexedDB is missing or refuses to open. */
export async function openStore(idb: IDBFactory | undefined = globalThis.indexedDB): Promise<ProgressStore> {
  if (!idb) return new MemoryStore();
  try {
    return await IndexedDbStore.open(idb);
  } catch {
    return new MemoryStore();
  }
}
