import { checkMedia } from './media-check';
import { openBundle, readMember } from './media-bundle';
import { parseLexicon, type Lexicon, type LexiconContext, type LexMedia } from './lexicon';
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
  /** Call `fn` once when the connection is lost (another tab upgraded the database, or the browser closed it); at once if it already was. */
  onLost?(fn: () => void): void;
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

/** Thrown when the store cannot keep media (it only lives in memory). */
export class MediaUnavailableError extends Error {}
/** Thrown before anything is written when the browser reports less free space than the files need. */
export class MediaSpaceError extends Error {}

/** A write of media failed in the browser's storage (not a problem with the bundle or the source). */
class MediaWriteError extends Error {
  constructor(
    readonly quota: boolean,
    readonly detail: string,
  ) {
    super(detail);
  }
}
class SourceChangedError extends Error {}

/** What the browser said, for any of the shapes it says it in. WebKit leaves a transaction's own error null and only the request knows. */
function writeError(reason: unknown): MediaWriteError {
  const r = (reason && typeof reason === 'object' ? reason : {}) as { name?: unknown; message?: unknown };
  const name = typeof r.name === 'string' ? r.name : '';
  const message = typeof r.message === 'string' ? r.message : '';
  return new MediaWriteError(name === 'QuotaExceededError', [name, message].filter(Boolean).join(': ') || 'the browser gave no reason');
}

export interface MediaImportResult {
  /** Files written by this run, and their bytes. */
  stored: number;
  bytes: number;
  /** Files already stored with the declared `file` and size, left as they are (and not counted against the free space). */
  kept: number;
  /** Declared files the bundle does not hold. */
  missing: number;
  /** Files in the bundle that failed their checks, with the check that failed (or why they could not be read). */
  rejected: { id: string; reason: string }[];
  /** Bundle members the lexicon does not declare. */
  ignored: number;
  /** What `storage.persist()` answered: the browser may still clear the data when it is `refused`. */
  persistence: 'granted' | 'refused' | 'unsupported';
  /** Set when the run stopped early (for example the quota ran out); the counts are what was stored until then. */
  error?: string;
}

export interface MediaStore {
  /**
   * Store the media a stored lexicon declares from a bundle (see `media-bundle.ts`). Each file is checked first
   * (`media-check.ts`); running it again completes an earlier partial run. `storage` is `navigator.storage`.
   */
  importMedia(
    sourceId: string,
    bundle: Blob,
    o?: { storage?: StorageManager; onProgress?: (done: number, total: number) => void | Promise<void> },
  ): Promise<MediaImportResult>;
  /** A stored file as a `Blob` typed with the declared MIME type. Play it through `URL.createObjectURL`, never inline. */
  getMedia(sourceId: string, mediaId: string): Promise<Blob | undefined>;
  mediaStatus(sourceId: string): Promise<{ declared: number; stored: number; bytes: number }>;
}

export type Store = ProgressStore & LexiconStore & MediaStore;

interface LexRecord {
  revision: number;
  text: string;
  /** First-import order; kept when a source is replaced. */
  order: number;
}
type PutOptions = NonNullable<Parameters<LexiconStore['put']>[1]>;

/** Source ids of the lexicons bundled with the app; an import may not use them. */
export const BUNDLED_SOURCE_IDS: readonly string[] = ['core', 'kanji'];
export const bundledSourceMessage = (id: string) => `lexicon.source.id: "${id}" is a bundled source and cannot be imported`;

function checkPut(text: string, o: PutOptions): Lexicon {
  const lex = parseLexicon(text, o.ctx);
  if ((o.reserved ?? BUNDLED_SOURCE_IDS).includes(lex.source.id)) throw new Error(bundledSourceMessage(lex.source.id));
  return lex;
}

interface MediaRecord {
  blob: Blob;
  file: string;
  bytes: number;
}

function declaredOf(text: string | undefined): number {
  if (text === undefined) return 0;
  try {
    return parseLexicon(text).media.length;
  } catch {
    return 0;
  }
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
  async importMedia(_sourceId: string, _bundle: Blob, _o?: unknown): Promise<MediaImportResult> {
    throw new MediaUnavailableError('this browser is not keeping data, so media cannot be stored');
  }
  async getMedia(_sourceId: string, _mediaId: string): Promise<Blob | undefined> {
    return undefined;
  }
  async mediaStatus(sourceId: string) {
    return { declared: declaredOf(this.lexicons.get(sourceId)?.text), stored: 0, bytes: 0 };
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
const MEDIA = 'media';
/** A batch of media files is written when it holds this many files or bytes (a transaction cannot wait on the zip reader). */
const MEDIA_BATCH_FILES = 50;
const MEDIA_BATCH_BYTES = 8_000_000;
const DB_VERSION = 3;
const KEY = 'progress';
const V2_BACKUP = 'progress.v2-backup';

/** Every media key of one source: `<sourceId>/<mediaId>` (source ids are `[a-z0-9]`, so the `/` is unambiguous). */
const mediaRange = (sourceId: string) => IDBKeyRange.bound(`${sourceId}/`, `${sourceId}/\uffff`);

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });

/** Delete the source's media records the new lexicon no longer declares, or declares with another file or size. */
function pruneMedia(os: IDBObjectStore, sourceId: string, declared: LexMedia[]): void {
  const want = new Map(declared.map((m) => [`${sourceId}/${m.id}`, m]));
  const cursor = os.openCursor(mediaRange(sourceId));
  cursor.onsuccess = () => {
    const c = cursor.result;
    if (!c) return;
    const rec = c.value as MediaRecord;
    const m = want.get(String(c.key));
    if (!m || m.file !== rec.file || m.bytes !== rec.bytes) c.delete();
    c.continue();
  };
}

export class IndexedDbStore implements Store {
  readonly persistent = true;
  private lost = false;
  private lostListeners: (() => void)[] = [];
  constructor(private readonly db: IDBDatabase) {
    // Let another tab upgrade the database instead of blocking on this connection.
    db.onversionchange = () => {
      db.close();
      this.markLost();
    };
    db.onclose = () => this.markLost();
  }

  private markLost(): void {
    if (this.lost) return;
    this.lost = true;
    for (const fn of this.lostListeners.splice(0)) fn();
  }
  onLost(fn: () => void): void {
    if (this.lost) fn();
    else this.lostListeners.push(fn);
  }

  static async open(idb: IDBFactory): Promise<IndexedDbStore> {
    const req = idb.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      if (e.oldVersion < 1) req.result.createObjectStore(KV);
      if (e.oldVersion < 2) req.result.createObjectStore(LEX);
      if (e.oldVersion < 3) req.result.createObjectStore(MEDIA);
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
    const tx = this.db.transaction([LEX, MEDIA], 'readwrite');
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
        pruneMedia(tx.objectStore(MEDIA), id, lex.media);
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
    const tx = this.db.transaction([LEX, MEDIA], 'readwrite');
    const os = tx.objectStore(LEX);
    tx.objectStore(MEDIA).delete(mediaRange(sourceId));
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

  async importMedia(sourceId: string, bundle: Blob, o: Parameters<MediaStore['importMedia']>[2] = {}): Promise<MediaImportResult> {
    const rec = (await done(this.db.transaction(LEX).objectStore(LEX).get(sourceId))) as LexRecord | undefined;
    if (!rec) throw new Error(`source "${sourceId}" has no stored lexicon: add the lexicon before its media`);
    const declared = parseLexicon(rec.text).media;
    const entries = await openBundle(bundle); // a refused bundle throws here, before anything is written
    const inBundle = declared.filter((m) => entries.has(m.file));
    const have = await this.storedMedia(sourceId);
    const isKept = (m: LexMedia) => {
      const h = have.get(`${sourceId}/${m.id}`);
      return h !== undefined && h.file === m.file && h.bytes === m.bytes;
    };
    const todo = inBundle.filter((m) => !isKept(m));
    const result: MediaImportResult = {
      stored: 0, kept: inBundle.length - todo.length, bytes: 0, missing: declared.length - inBundle.length, rejected: [],
      ignored: entries.size - new Set(inBundle.map((m) => m.file)).size, persistence: 'unsupported',
    };
    const storage = o.storage;
    if (storage?.persist) result.persistence = (await storage.persist()) ? 'granted' : 'refused';
    if (storage?.estimate) {
      const { usage = 0, quota = 0 } = await storage.estimate();
      const need = todo.reduce((n, m) => n + m.bytes, 0);
      if (quota > 0 && quota - usage < need) {
        throw new MediaSpaceError(`the media needs ${need} bytes but the browser reports ${Math.max(0, quota - usage)} bytes free`);
      }
    }
    let batch: { key: string; rec: MediaRecord }[] = [];
    let batchBytes = 0;
    let handled = 0;
    let reported = 0;
    const flush = async () => {
      if (batch.length > 0) {
        await this.writeMediaBatch(sourceId, rec.revision, batch);
        result.stored += batch.length;
        result.bytes += batchBytes;
      }
      batch = [];
      batchBytes = 0;
      if (handled !== reported) {
        reported = handled;
        await o.onProgress?.(handled, todo.length);
      }
    };
    try {
      for (const m of todo) {
        const entry = entries.get(m.file)!;
        handled += 1;
        if (entry.size !== m.bytes) {
          result.rejected.push({ id: m.id, reason: 'size' });
        } else {
          const data = await readMember(bundle, entry);
          const check = await checkMedia(m, data);
          if (check.ok) {
            batch.push({ key: `${sourceId}/${m.id}`, rec: { blob: new Blob([data], { type: m.mime }), file: m.file, bytes: m.bytes } });
            batchBytes += m.bytes;
          } else {
            result.rejected.push({ id: m.id, reason: check.reason });
          }
        }
        if (batch.length >= MEDIA_BATCH_FILES || batchBytes >= MEDIA_BATCH_BYTES) await flush();
      }
      await flush();
    } catch (e) {
      if (!(e instanceof MediaWriteError)) throw e;
      result.error = e.quota
        ? `the browser ran out of storage space (QuotaExceededError) after ${result.stored} files`
        : `the browser could not store the media (${e.detail}) after ${result.stored} files`;
    }
    return result;
  }

  /** The `file` and `bytes` of every media record stored for the source, by key. */
  private async storedMedia(sourceId: string): Promise<Map<string, { file: string; bytes: number }>> {
    const out = new Map<string, { file: string; bytes: number }>();
    const cursor = this.db.transaction(MEDIA).objectStore(MEDIA).openCursor(mediaRange(sourceId));
    await new Promise<void>((res, rej) => {
      cursor.onerror = () => rej(cursor.error);
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return res();
        const rec = c.value as MediaRecord;
        out.set(String(c.key), { file: rec.file, bytes: rec.bytes });
        c.continue();
      };
    });
    return out;
  }

  /** One transaction: the files go in only while the source's lexicon is still the revision the import started with. */
  private async writeMediaBatch(sourceId: string, revision: number, items: { key: string; rec: MediaRecord }[]): Promise<void> {
    const tx = this.db.transaction([LEX, MEDIA], 'readwrite');
    let failure: unknown;
    let requestError: unknown = null;
    const finished = new Promise<void>((res, rej) => {
      const fail = () => rej(failure ?? writeError(requestError ?? tx.error));
      tx.oncomplete = () => res();
      tx.onerror = fail;
      tx.onabort = fail;
    });
    const get = tx.objectStore(LEX).get(sourceId);
    get.onsuccess = () => {
      const now = get.result as LexRecord | undefined;
      try {
        if (!now || now.revision !== revision) {
          throw new SourceChangedError(`source "${sourceId}" changed while its media was being imported; run the import again`);
        }
        const os = tx.objectStore(MEDIA);
        for (const it of items) {
          const rq = os.put(it.rec, it.key);
          rq.onerror = () => {
            requestError = rq.error;
          };
        }
      } catch (e) {
        failure = e instanceof SourceChangedError ? e : writeError(e);
        tx.abort();
      }
    };
    await finished;
  }
  async getMedia(sourceId: string, mediaId: string): Promise<Blob | undefined> {
    const rec = (await done(this.db.transaction(MEDIA).objectStore(MEDIA).get(`${sourceId}/${mediaId}`))) as MediaRecord | undefined;
    return rec?.blob;
  }
  async mediaStatus(sourceId: string) {
    const t = this.db.transaction([LEX, MEDIA]);
    const lex = done(t.objectStore(LEX).get(sourceId));
    let stored = 0;
    let bytes = 0;
    const scan = new Promise<void>((res, rej) => {
      const cursor = t.objectStore(MEDIA).openCursor(mediaRange(sourceId));
      cursor.onerror = () => rej(cursor.error);
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return res();
        stored += 1;
        bytes += (c.value as MediaRecord).bytes;
        c.continue();
      };
    });
    const [rec] = await Promise.all([lex, scan]);
    return { declared: declaredOf((rec as LexRecord | undefined)?.text), stored, bytes };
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
