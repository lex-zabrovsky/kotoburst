import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { Session } from '../src/app/session.svelte';
import { IndexedDbStore, MemoryStore, type ProgressStore, type Store } from '../src/core/store';
import { open as openDb, tx } from './helpers/media';

const sampleText = readFileSync('tests/fixtures/anki/kaishi-sample.json', 'utf8');
const sampleZip = () => new Blob([readFileSync('tests/fixtures/anki/kaishi-media-sample.zip')]);
const badFixture = readFileSync('tests/fixtures/lexicon/bad/missing-section.json', 'utf8');

/** A ready session on a fresh IndexedDB store (the bundled content, no stored lexicons yet). */
async function ready(wrap: (s: IndexedDbStore) => ProgressStore = (s) => s, idb = new IDBFactory()) {
  const real = await IndexedDbStore.open(idb);
  const store = wrap(real);
  const s = new Session();
  await s.init({ open: async () => store });
  return { s, real, store, idb };
}

describe('Session content: availability', () => {
  test('is available on a persistent store and not on memory', async () => {
    expect((await ready()).s.contentAvailable).toBe(true);
    const m = new Session();
    await m.init({ open: async () => new MemoryStore() });
    expect(m.contentAvailable).toBe(false);
  });

  test('on memory, adding does nothing', async () => {
    const m = new Session();
    await m.init({ open: async () => new MemoryStore() });
    await m.addContent(sampleText, sampleZip());
    expect(m.importState).toEqual({ phase: 'idle' });
    expect(m.needsReload).toBe(false);
    expect((await m.contentSources()).installed).toEqual([]);
  });
});

describe('Session content: preview, add and list', () => {
  test('a preview checks `requires` against the bundled lesson sections', async () => {
    const { s } = await ready();
    expect((await s.previewContent(badFixture)).ok).toBe(false);
    expect((await s.previewContent(sampleText)).ok).toBe(true);
  });

  test('adding the sample lists it with its counts and media status, and asks for a reload', async () => {
    const { s } = await ready();
    await s.addContent(sampleText, sampleZip());
    expect(s.importState.phase).toBe('done');
    expect(s.needsReload).toBe(true);
    const { installed, skipped } = await s.contentSources();
    expect(skipped).toEqual([]);
    expect(installed).toHaveLength(1);
    expect(installed[0]).toMatchObject({
      id: 'kaishi',
      revision: 1,
      counts: { words: 8, sentences: 4, media: 3 },
      media: { declared: 3, stored: 3, bytes: 600 },
    });
    expect(installed[0]!.credits.map((c) => c.id)).toEqual(['kaishi', 'jmdict']);
  });

  test('a refused lexicon fails with its reason and asks for nothing', async () => {
    const { s } = await ready();
    await s.addContent('not json', null);
    expect(s.importState.phase).toBe('failed');
    if (s.importState.phase === 'failed') expect(s.importState.message).toContain('JSON');
    expect(s.needsReload).toBe(false);
  });

  test('a lower revision fails naming both revisions, until it is confirmed', async () => {
    const { s } = await ready();
    const rev = (n: number) => sampleText.replace('"revision": 1', `"revision": ${n}`);
    await s.addContent(rev(2), null);
    await s.addContent(rev(1), null);
    expect(s.importState.phase).toBe('failed');
    if (s.importState.phase === 'failed') expect(s.importState.message).toMatch(/2.*1/);
    await s.addContent(rev(1), null, { allowDowngrade: true });
    expect(s.importState.phase).toBe('done');
    expect((await s.contentSources()).installed[0]!.revision).toBe(1);
  });
});

describe('Session content: one import at a time', () => {
  test('while an import runs, a second add and a remove do nothing and progress shows', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { s, real } = await ready((st) =>
      Object.assign(Object.create(st) as Store, {
        importMedia: async (id: string, b: Blob, o: Parameters<Store['importMedia']>[2] = {}) => {
          await o.onProgress?.(1, 3);
          await gate;
          return st.importMedia(id, b, o);
        },
      }),
    );
    await real.put(sampleText); // the lexicon is already there, so only the media is pending
    const first = s.addContent(sampleText, sampleZip());
    await new Promise((r) => setTimeout(r, 20));
    expect(s.importState).toMatchObject({ phase: 'importing', sourceId: 'kaishi', done: 1, total: 3 });
    await s.addContent(sampleText, null);
    expect(await s.removeContent('kaishi')).toBe(false);
    expect(s.importState.phase).toBe('importing');
    release();
    await first;
    expect(s.importState.phase).toBe('done');
    expect((await s.contentSources()).installed).toHaveLength(1);
  });
});

describe('Session content: failure paths and the lock', () => {
  test('two adds started together run once: the second does nothing and the first result stands', async () => {
    const { s } = await ready();
    const first = s.addContent(sampleText, sampleZip());
    const second = s.addContent(sampleText, sampleZip());
    await Promise.all([first, second]);
    expect(s.importState.phase).toBe('done');
    if (s.importState.phase === 'done') expect(s.importState.result.lexicon).toBe('added');
  });

  test('a remove started while an add is starting does nothing', async () => {
    const { s, real } = await ready();
    await real.put(sampleText); // already installed, so a wrongly allowed remove would really remove it
    const add = s.addContent(sampleText, sampleZip());
    expect(await s.removeContent('kaishi')).toBe(false);
    await add;
    expect((await s.contentSources()).installed).toHaveLength(1);
  });

  test('a store that cannot be read while previewing gives a refusal, not a throw', async () => {
    const { s } = await ready((st) =>
      Object.assign(Object.create(st) as Store, {
        list: async () => {
          throw new Error('The database connection is closing.');
        },
      }),
    );
    const p = await s.previewContent(sampleText);
    expect(p.ok).toBe(false);
    await s.addContent(sampleText, null);
    expect(s.importState.phase).toBe('failed');
  });

  test('when the store could not be read and the session fell back to memory, there is no stored content to offer', async () => {
    const idb = new IDBFactory();
    const real = await IndexedDbStore.open(idb);
    await real.put(sampleText);
    const unreadable = Object.assign(Object.create(real) as Store, {
      load: async () => {
        throw new Error('Connection to Indexed Database server lost');
      },
    });
    const s = new Session();
    await s.init({ open: async () => unreadable });
    expect(s.persistent).toBe(false);
    expect(s.hasStoredContent).toBe(false);
    expect(s.contentAvailable).toBe(false);
  });
});

describe('Session content: remove', () => {
  test('removing a source asks for a reload and leaves progress alone', async () => {
    const { s } = await ready();
    await s.markLesson('conjugation', 'ru-verbs');
    await s.addContent(sampleText, null);
    s.needsReload = false;
    const before = JSON.stringify(s.progress);
    expect(await s.removeContent('kaishi')).toBe(true);
    expect(s.needsReload).toBe(true);
    expect(JSON.stringify(s.progress)).toBe(before);
    expect((await s.contentSources()).installed).toEqual([]);
  });

  test('a stored lexicon that no longer loads is listed with its reason and can be removed', async () => {
    const idb = new IDBFactory();
    const db = await (async () => {
      await IndexedDbStore.open(idb); // creates the database
      return openDb(idb);
    })();
    await tx(db, 'lexicons', 'readwrite', (os) => os.put({ revision: 1, text: 'junk', order: 1 }, 'broken'));
    db.close();
    const { s } = await ready(undefined, idb);
    const { installed, skipped } = await s.contentSources();
    expect(installed).toEqual([]);
    expect(skipped.map((x) => x.id)).toEqual(['broken']);
    expect(skipped[0]!.reason.length).toBeGreaterThan(0);
    expect(await s.removeContent('broken')).toBe(true);
    expect((await s.contentSources()).skipped).toEqual([]);
  });
});

describe('Session content: a lost connection', () => {
  test('the store losing its connection sets the flag and stops adding and removing', async () => {
    const idb = new IDBFactory();
    const { s } = await ready(undefined, idb);
    await new Promise<void>((res) => {
      const r = idb.open('kotoburst', 99);
      r.onsuccess = () => {
        r.result.close();
        res();
      };
    });
    expect(s.connectionLost).toBe(true);
    await s.addContent(sampleText, null);
    expect(s.importState).toEqual({ phase: 'idle' });
    expect(await s.removeContent('kaishi')).toBe(false);
  });

  test('a failed save sets the flag too', async () => {
    const s = new Session();
    const broken: ProgressStore = { persistent: true, load: async () => (await import('../src/core/progress-file')).emptyProgress(), save: async () => { throw new Error('lost'); } };
    await s.init({ open: async () => broken });
    expect(s.connectionLost).toBe(false);
    await s.markLesson('conjugation', 'ru-verbs');
    expect(s.connectionLost).toBe(true);
    expect(s.persistent).toBe(false);
  });
});

describe('Session content: recovery from a failed start', () => {
  const failing = { id: 'x', deck: async () => { throw new Error('bad deck'); }, lessons: async () => [] };

  test('stored content is offered for removal when the app cannot start, and progress stays', async () => {
    const idb = new IDBFactory();
    const seed = await IndexedDbStore.open(idb);
    await seed.put(sampleText);
    await seed.save({ cards: {}, lessons: ['conjugation:ru-verbs'], depth: {} });
    const store = await IndexedDbStore.open(idb);
    const s = new Session();
    await s.init({ open: async () => store, source: failing });
    expect(s.error).toContain('bad deck');
    expect(s.hasStoredContent).toBe(true);
    await s.removeAllContent();
    expect(await store.list()).toEqual([]);
    expect((await store.load()).lessons).toEqual(['conjugation:ru-verbs']);
  });

  test('with nothing stored there is nothing to offer', async () => {
    const s = new Session();
    await s.init({ open: async () => new MemoryStore(), source: failing });
    expect(s.error).toContain('bad deck');
    expect(s.hasStoredContent).toBe(false);
  });
});

describe('Session.mediaUrl', () => {
  const AUDIO = 'kaishi-a12a8159a8f230039';
  test('a stored file gives a blob URL, the same one each time', async () => {
    const { s } = await ready();
    await s.addContent(sampleText, sampleZip());
    const url = await s.mediaUrl('kaishi', AUDIO);
    expect(url).toMatch(/^blob:/);
    expect(await s.mediaUrl('kaishi', AUDIO)).toBe(url);
  });
  test('an unknown file, a file not stored, a memory-only store and a failing store all give null', async () => {
    const { s } = await ready();
    await s.addContent(sampleText, null); // the lexicon without its media
    expect(await s.mediaUrl('kaishi', 'nope')).toBeNull();
    expect(await s.mediaUrl('kaishi', AUDIO)).toBeNull();
    const m = new Session();
    await m.init({ open: async () => new MemoryStore() });
    expect(await m.mediaUrl('kaishi', AUDIO)).toBeNull();
    const failing = await ready((st) =>
      Object.assign(Object.create(st) as Store, {
        getMedia: async () => {
          throw new Error('boom');
        },
      }),
    );
    expect(await failing.s.mediaUrl('kaishi', AUDIO)).toBeNull();
  });
});
