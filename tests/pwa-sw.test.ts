import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { renderServiceWorker } from '../pwa/precache';

const TEMPLATE = readFileSync(new URL('../pwa/sw.js', import.meta.url), 'utf8');

/** Just enough of a Cache: keyed by URL. */
class FakeCache {
  entries = new Map<string, Response>();
  constructor(private fetcher: (r: Request) => Promise<Response>) {}
  async addAll(items: (string | Request)[]) {
    const reqs = items.map((i) => (typeof i === 'string' ? new Request(i) : i));
    const res = await Promise.all(reqs.map((r) => this.fetcher(r)));
    res.forEach((r, i) => {
      if (!r.ok) throw new TypeError('bad status');
      this.entries.set(reqs[i]!.url, r);
    });
  }
  async put(req: string | Request, res: Response) {
    this.entries.set(typeof req === 'string' ? req : req.url, res);
  }
  async match(req: string | Request) {
    const hit = this.entries.get(typeof req === 'string' ? req : req.url);
    return hit?.clone();
  }
}

class FakeCaches {
  stores = new Map<string, FakeCache>();
  broken = false;
  constructor(private fetcher: (r: Request) => Promise<Response>) {}
  async open(name: string) {
    if (this.broken) throw new DOMException('denied', 'SecurityError');
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache(this.fetcher));
    return this.stores.get(name)!;
  }
  async keys() {
    if (this.broken) throw new DOMException('denied', 'SecurityError');
    return [...this.stores.keys()];
  }
  async delete(name: string) {
    return this.stores.delete(name);
  }
}

interface Booted {
  caches: FakeCaches;
  fetch: ReturnType<typeof vi.fn>;
  skipWaiting: ReturnType<typeof vi.fn>;
  claim: ReturnType<typeof vi.fn>;
  install: () => Promise<void>;
  activate: () => Promise<void>;
  /** The promise handed to `respondWith`, or `null` when the worker left the request alone. */
  request: (url: string, init?: { method?: string; mode?: string }) => Promise<Response> | null;
}

function boot(opts: { scope?: string; version?: string; precache?: string[]; online?: boolean; existing?: string[] } = {}): Booted {
  const scope = opts.scope ?? 'https://app.test/';
  const online = { value: opts.online ?? true };
  const fetchMock = vi.fn(async (r: Request | string) => {
    if (!online.value) throw new TypeError('offline');
    const url = typeof r === 'string' ? r : r.url;
    const status = url.endsWith('missing.woff2') ? 404 : 200;
    const type = url.endsWith('portal.woff2') ? 'text/html' : /\.woff2?$/.test(url) ? 'font/woff2' : 'text/plain';
    const res = new Response(`net:${url}`, { status, headers: { 'content-type': type } });
    if (url.endsWith('redirected.woff2')) Object.defineProperty(res, 'redirected', { value: true });
    return res;
  });
  const caches = new FakeCaches(fetchMock as unknown as (r: Request) => Promise<Response>);
  for (const name of opts.existing ?? []) caches.stores.set(name, new FakeCache(fetchMock as never));
  const listeners = new Map<string, (e: unknown) => void>();
  const skipWaiting = vi.fn(async () => {});
  const claim = vi.fn(async () => {});
  const self = {
    registration: { scope },
    addEventListener: (type: string, fn: (e: unknown) => void) => listeners.set(type, fn),
    skipWaiting,
    clients: { claim },
  };
  const source = renderServiceWorker(TEMPLATE, opts.version ?? 'v1', opts.precache ?? ['./', 'assets/app.js', 'assets/app.css']);
  new Function('self', 'caches', 'fetch', source)(self, caches, fetchMock);

  const lifecycle = (type: string) => async () => {
    let work: Promise<unknown> = Promise.resolve();
    listeners.get(type)!({ waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  };
  return {
    caches,
    fetch: fetchMock,
    skipWaiting,
    claim,
    install: lifecycle('install'),
    activate: lifecycle('activate'),
    request: (url, init = {}) => {
      let answer: Promise<Response> | null = null;
      listeners.get('fetch')!({
        request: { url, method: init.method ?? 'GET', mode: init.mode ?? 'no-cors' },
        respondWith: (p: Promise<Response>) => (answer = p),
      });
      return answer;
    },
  };
}

describe('service worker install', () => {
  it('precaches every listed URL into a cache named by the build, then takes over', async () => {
    const sw = boot({ version: 'abc' });
    await sw.install();
    expect([...sw.caches.stores.keys()]).toEqual(['kotoburst-shell-abc']);
    expect([...sw.caches.stores.get('kotoburst-shell-abc')!.entries.keys()].sort()).toEqual([
      'https://app.test/',
      'https://app.test/assets/app.css',
      'https://app.test/assets/app.js',
    ]);
    expect(sw.skipWaiting).toHaveBeenCalled();
  });

  it('resolves the URLs against a sub-path scope', async () => {
    const sw = boot({ scope: 'https://app.test/kb/', version: 'abc' });
    await sw.install();
    expect([...sw.caches.stores.get('kotoburst-shell-abc')!.entries.keys()].sort()).toEqual([
      'https://app.test/kb/',
      'https://app.test/kb/assets/app.css',
      'https://app.test/kb/assets/app.js',
    ]);
  });

  it('fails the install when the shell cannot be fetched, so the old worker stays', async () => {
    const sw = boot({ online: false });
    await expect(sw.install()).rejects.toThrow();
    expect(sw.skipWaiting).not.toHaveBeenCalled();
  });

  it('fails the install when the cache is unavailable', async () => {
    const sw = boot();
    sw.caches.broken = true;
    await expect(sw.install()).rejects.toThrow();
  });
});

describe('service worker activate', () => {
  it('drops the shell caches of older builds, keeps the fonts and other caches, and claims the page', async () => {
    const sw = boot({ version: 'new', existing: ['kotoburst-shell-old', 'kotoburst-shell-new', 'kotoburst-fonts', 'someone-elses'] });
    await sw.activate();
    expect([...sw.caches.stores.keys()].sort()).toEqual(['kotoburst-fonts', 'kotoburst-shell-new', 'someone-elses']);
    expect(sw.claim).toHaveBeenCalled();
  });

  it('still claims the page when the cache list is unavailable', async () => {
    const sw = boot();
    sw.caches.broken = true;
    await sw.activate();
    expect(sw.claim).toHaveBeenCalled();
  });
});

describe('service worker fetch', () => {
  it('serves a navigation from the cached shell without the network', async () => {
    const sw = boot();
    await sw.install();
    sw.fetch.mockClear();
    const res = await sw.request('https://app.test/?utm=x', { mode: 'navigate' })!;
    expect(await res.text()).toBe('net:https://app.test/');
    expect(sw.fetch).not.toHaveBeenCalled();
  });

  it('serves a precached asset from the cache, also offline', async () => {
    const sw = boot();
    await sw.install();
    sw.fetch.mockImplementation(async () => {
      throw new TypeError('offline');
    });
    const res = await sw.request('https://app.test/assets/app.js')!;
    expect(await res.text()).toBe('net:https://app.test/assets/app.js');
  });

  it('falls back to the network for a navigation when the cache is empty or unavailable', async () => {
    const sw = boot();
    sw.caches.broken = true;
    const res = await sw.request('https://app.test/', { mode: 'navigate' })!;
    expect(await res.text()).toBe('net:https://app.test/');
  });

  it('leaves everything else alone: other origins, non-GET, unlisted files', async () => {
    const sw = boot();
    await sw.install();
    expect(sw.request('https://elsewhere.test/assets/app.js')).toBeNull();
    expect(sw.request('https://app.test/assets/app.js', { method: 'POST' })).toBeNull();
    expect(sw.request('https://app.test/api/other.json')).toBeNull();
  });

  it('caches a font on first use and then serves it offline', async () => {
    const sw = boot();
    const url = 'https://app.test/assets/yomogi-1-400-normal-x.woff2';
    expect(await (await sw.request(url)!).text()).toBe(`net:${url}`);
    sw.fetch.mockClear();
    expect(await (await sw.request(url)!).text()).toBe(`net:${url}`);
    expect(sw.fetch).not.toHaveBeenCalled();
    expect(sw.caches.stores.has('kotoburst-fonts')).toBe(true);
  });

  it('does not keep a failed font response', async () => {
    const sw = boot();
    const url = 'https://app.test/assets/missing.woff2';
    const res = await sw.request(url)!;
    expect(res.status).toBe(404);
    expect(sw.caches.stores.get('kotoburst-fonts')?.entries.size ?? 0).toBe(0);
  });

  it('does not keep an HTML page a captive portal or a host rewrite sent in place of a font', async () => {
    const sw = boot();
    const res = await sw.request('https://app.test/assets/portal.woff2')!;
    expect(res.status).toBe(200); // the page still gets what the network said
    expect(sw.caches.stores.get('kotoburst-fonts')?.entries.size ?? 0).toBe(0);
  });

  it('does not keep a redirected response for a font', async () => {
    const sw = boot();
    await sw.request('https://app.test/assets/redirected.woff2')!;
    expect(sw.caches.stores.get('kotoburst-fonts')?.entries.size ?? 0).toBe(0);
  });

  it('serves a font from the network when the cache is unavailable', async () => {
    const sw = boot();
    sw.caches.broken = true;
    const res = await sw.request('https://app.test/assets/a.woff2')!;
    expect(await res.text()).toBe('net:https://app.test/assets/a.woff2');
  });
});

describe('service worker source', () => {
  it('never mentions IndexedDB: the learner data is not its business', () => {
    expect(TEMPLATE).not.toMatch(/indexedDB/i);
  });
});
