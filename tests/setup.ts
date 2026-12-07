import { IDBKeyRange } from 'fake-indexeddb';

// Browsers have `IDBKeyRange` as a global, which `src/core/store.ts` uses for a source's media keys; node does not.
(globalThis as { IDBKeyRange?: unknown }).IDBKeyRange = IDBKeyRange;
