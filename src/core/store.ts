import { parseLexicon, type Lexicon, type LexiconContext } from './lexicon';
import { emptyProgress, mergeProgress, parseProgress, serializeProgress, V2_HEADER, type ProgressState } from './progress-file';

export interface ProgressStore {
  /** False when progress only lives in memory and will be lost on reload. */
  readonly persistent: boolean;
  load(): Promise<ProgressState>;
  save(s: ProgressState): Promise<void>;
  /**
   * Move progress to source-independent ids (see `migrateToV3`): applied to what is loaded and to what is
   * stored before a save merges, after which the store writes v3. Without it files are read and written as v2.
   */
  setMigration?(fn: (s: ProgressState) => ProgressState): void;
}

/** Thrown when a lexicon file has a lower revision than the stored one and the downgrade was not confirmed. */
export class RevisionError extends Error {}

export interface LexiconStore {
  list(): Promise<{ id: string; revision: number }[]>;
  /** Every stored lexicon, in first-import order. One that no longer validates is skipped and reported, never thrown. */
  loadAll(): Promise<{ lexicons: Lexicon[]; skipped: { id: string; reason: string }[] }>;
  /**
   * Validate `text` first, then save it atomically: a higher revision replaces, an equal one is a no-op,
   * a lower one throws `RevisionError` unless `allowDowngrade`. Source ids in `reserved` (default `core` and `kanji`, the bundled sources) are refused.
   */
  put(
    text: string,
    o?: { ctx?: LexiconContext; allowDowngrade?: boolean; reserved?: readonly string[] },
  ): Promise<'added' | 'replaced' | 'unchanged'>;
  remove(sourceId: string): Promise<boolean>;
}

export type Store = ProgressStore & LexiconStore;

interface LexRecord {
  revision: number;
  text: string;
  /** First-import order; kept when a source is replaced. */
  order: number;
}
type PutOptions = NonNullable<Parameters<LexiconStore['put']>[1]>;

function checkPut(text: string, o: PutOptions): Lexicon {
  const lex = parseLexicon(text, o.ctx);
  if ((o.reserved ?? ['core', 'kanji']).includes(lex.source.id)) {
    throw new Error(`lexicon.source.id: "${lex.source.id}" is a bundled source and cannot be imported`);
  }
  return lex;
}

function decide(existing: LexRecord | undefined, lex: Lexicon, o: PutOptions): 'added' | 'replaced' | 'unchanged' {
  if (!existing) return 'added';
  if (lex.source.revision === existing.revision) return 'unchanged';
  if (lex.source.revision < existing.revision && !o.allowDowngrade) {
    throw new RevisionError(`source "${lex.source.id}" is at revision ${existing.revision}; refusing revision ${lex.source.revision}`);
  }
  return 'replaced';
}

function loadRecords(entries: [string, LexRecord][]): Awaited<ReturnType<LexiconStore['loadAll']>> {
  const lexicons: Lexicon[] = [];
  const skipped: { id: string; reason: string }[] = [];
  for (const [id, rec] of [...entries].sort((a, b) => a[1].order - b[1].order)) {
    try {
      lexicons.push(parseLexicon(rec.text));
    } catch (e) {
      skipped.push({ id, reason: e instanceof Error ? e.message : String(e) });
    }
  }
  return { lexicons, skipped };
}

export class MemoryStore implements Store {
  readonly persistent = false;
  private text: string | null = null;
  private lexicons = new Map<string, LexRecord>();
  async list() {
    return [...this.lexicons].sort((a, b) => a[1].order - b[1].order).map(([id, r]) => ({ id, revision: r.revision }));
  }
  async loadAll() {
    return loadRecords([...this.lexicons]);
  }
  async put(text: string, o: PutOptions = {}) {
    const lex = checkPut(text, o);
    const id = lex.source.id;
    const existing = this.lexicons.get(id);
    const result = decide(existing, lex, o);
    if (result !== 'unchanged') {
      const order = existing?.order ?? Math.max(0, ...[...this.lexicons.values()].map((r) => r.order)) + 1;
      this.lexicons.set(id, { revision: lex.source.revision, text, order });
    }
    return result;
  }
  async remove(sourceId: string) {
    return this.lexicons.delete(sourceId);
  }
  private migrate: ((s: ProgressState) => ProgressState) | null = null;
  setMigration(fn: (s: ProgressState) => ProgressState): void {
    this.migrate = fn;
  }
  async load(): Promise<ProgressState> {
    if (!this.text) return emptyProgress();
    const state = parseProgress(this.text).state;
    return this.migrate ? this.migrate(state) : state;
  }
  async save(s: ProgressState): Promise<void> {
    this.text = this.migrate ? serializeProgress(this.migrate(s), 3) : serializeProgress(s);
  }
}

const DB_NAME = 'kotoburst';
const KV = 'kv';
const LEX = 'lexicons';
const DB_VERSION = 2;
const KEY = 'progress';
const V2_BACKUP = 'progress.v2-backup';

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });

export class IndexedDbStore implements Store {
  readonly persistent = true;
  constructor(private readonly db: IDBDatabase) {
    // Let another tab upgrade the database instead of blocking on this connection.
    db.onversionchange = () => db.close();
  }

  static async open(idb: IDBFactory): Promise<IndexedDbStore> {
    const req = idb.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      if (e.oldVersion < 1) req.result.createObjectStore(KV);
      if (e.oldVersion < 2) req.result.createObjectStore(LEX);
    };
    let gaveUp = false;
    const db = await new Promise<IDBDatabase>((res, rej) => {
      req.onsuccess = () => {
        // Opened after we already fell back (the other tab closed later): do not leak the connection.
        if (gaveUp) req.result.close();
        else res(req.result);
      };
      req.onerror = () => rej(req.error);
      // A tab on a build that predates `onversionchange` never closes; waiting would hang the app on its loading screen.
      req.onblocked = () => {
        gaveUp = true;
        rej(new Error('the database upgrade is blocked by another kotoburst tab'));
      };
    });
    return new IndexedDbStore(db);
  }

  private async records(): Promise<[string, LexRecord][]> {
    const os = this.db.transaction(LEX).objectStore(LEX);
    const [keys, values] = await Promise.all([done(os.getAllKeys()), done(os.getAll())]);
    return keys.map((k, i) => [String(k), values[i] as LexRecord]);
  }
  async list() {
    return (await this.records()).sort((a, b) => a[1].order - b[1].order).map(([id, r]) => ({ id, revision: r.revision }));
  }
  async loadAll() {
    return loadRecords(await this.records());
  }
  async put(text: string, o: PutOptions = {}) {
    const lex = checkPut(text, o);
    const id = lex.source.id;
    const tx = this.db.transaction(LEX, 'readwrite');
    const os = tx.objectStore(LEX);
    let result: 'added' | 'replaced' | 'unchanged' = 'unchanged';
    let failure: unknown;
    const finished = new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(failure ?? tx.error ?? new Error('transaction aborted'));
    });
    const get = os.get(id);
    get.onsuccess = () => {
      const existing = get.result as LexRecord | undefined;
      try {
        result = decide(existing, lex, o);
      } catch (e) {
        failure = e;
        tx.abort();
        return;
      }
      if (result === 'unchanged') return;
      const rec = { revision: lex.source.revision, text };
      if (existing) {
        os.put({ ...rec, order: existing.order }, id);
        return;
      }
      const all = os.getAll();
      all.onsuccess = () => {
        const max = Math.max(0, ...(all.result as LexRecord[]).map((r) => r.order));
        os.put({ ...rec, order: max + 1 }, id);
      };
    };
    await finished;
    return result;
  }
  async remove(sourceId: string) {
    const tx = this.db.transaction(LEX, 'readwrite');
    const os = tx.objectStore(LEX);
    let found = false;
    const finished = new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error ?? new Error('transaction aborted'));
    });
    const key = os.getKey(sourceId);
    key.onsuccess = () => {
      found = key.result !== undefined;
      if (found) os.delete(sourceId);
    };
    await finished;
    return found;
  }

  async readRaw(key: string): Promise<string | undefined> {
    return done(this.db.transaction(KV).objectStore(KV).get(key));
  }
  async writeRaw(key: string, text: string): Promise<void> {
    await done(this.db.transaction(KV, 'readwrite').objectStore(KV).put(text, key));
  }

  private migrate: ((s: ProgressState) => ProgressState) | null = null;
  setMigration(fn: (s: ProgressState) => ProgressState): void {
    this.migrate = fn;
  }

  async load(): Promise<ProgressState> {
    const text = await this.readRaw(KEY);
    if (!text) return emptyProgress();
    let state: ProgressState;
    try {
      state = parseProgress(text).state;
    } catch {
      await this.writeRaw(`${KEY}.corrupt`, text);
      return emptyProgress();
    }
    if (!this.migrate) return state;
    state = this.migrate(state);
    // A v2 file is rewritten as v3 right away (save keeps the old text as a backup, once).
    if (text.startsWith(V2_HEADER)) {
      try {
        await this.save(state);
      } catch {
        // Opportunistic: the v2 file is untouched (the write is one transaction), and the next save retries.
      }
    }
    return state;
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
      const migrate = this.migrate;
      let next = migrate ? migrate(s) : s;
      if (stored) {
        try {
          const old = parseProgress(stored).state;
          next = mergeProgress(migrate ? migrate(old) : old, next);
          if (migrate && stored.startsWith(V2_HEADER)) {
            const backup = os.get(V2_BACKUP);
            backup.onsuccess = () => {
              if (backup.result === undefined) os.put(stored, V2_BACKUP);
            };
          }
        } catch {
          os.put(stored, `${KEY}.corrupt`);
        }
      }
      os.put(migrate ? serializeProgress(next, 3) : serializeProgress(next), KEY);
    };
    await finished;
  }
}

/** IndexedDB-backed store, or an in-memory one when IndexedDB is missing or refuses to open. */
export async function openStore(idb: IDBFactory | undefined = globalThis.indexedDB): Promise<Store> {
  if (!idb) return new MemoryStore();
  try {
    return await IndexedDbStore.open(idb);
  } catch {
    return new MemoryStore();
  }
}
