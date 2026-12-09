/*
 * kotoburst service worker: lets the installed app open with no network.
 * pwa/plugin.ts fills in the two tokens below and writes the result to dist/sw.js.
 *
 * - The shell (page, script, style, manifest, icons) is cached at install, in a cache named by the build.
 * - Font slices are cached the first time they are used, in a cache that outlives builds (their names are content hashes).
 * - Everything else (other origins, non-GET, unlisted files) goes to the network untouched.
 * - The learner's progress is stored by the page; this file never reads or writes it.
 */
const VERSION = '__VERSION__';
const PRECACHE = '__PRECACHE__';

const SHELL_PREFIX = 'kotoburst-shell-';
const SHELL = SHELL_PREFIX + VERSION;
const FONTS = 'kotoburst-fonts';
const FONT_FILE = /\.woff2?$/;

const scope = self.registration.scope;
const origin = new URL(scope).origin;
/** URLs are listed relative to the scope, so the app works under any base path. */
const shellUrls = PRECACHE.map((u) => new URL(u, scope).href);
const shell = new Set(shellUrls);
const root = new URL('./', scope).href;

self.addEventListener('install', (event) => {
  // A failed fetch rejects here, so the half-installed build is dropped and the old worker keeps serving.
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(shellUrls.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith(SHELL_PREFIX) && n !== SHELL).map((n) => caches.delete(n))))
      .catch(() => {})
      .then(() => self.clients.claim()),
  );
});

/** What may be kept as a font: a plain 200 that says it is a font. A captive portal or a host that rewrites unknown
 *  paths to index.html answers 200 with HTML (often after a redirect); kept for good, it would break that slice. */
function isFont(res) {
  return (
    res.status === 200 &&
    !res.redirected &&
    /^(font\/|application\/(x-)?font|application\/octet-stream)/i.test(res.headers.get('content-type') || '')
  );
}

/** Cache first, then the network; a cache that cannot be opened or read just means the network. */
function cached(cacheName, key, request, store) {
  return caches
    .open(cacheName)
    .catch(() => null)
    .then((cache) => {
      if (!cache) return fetch(request);
      return cache
        .match(key)
        .catch(() => undefined)
        .then((hit) => {
          if (hit) return hit;
          return fetch(request).then((res) => {
            if (store && isFont(res)) cache.put(key, res.clone()).catch(() => {});
            return res;
          });
        });
    });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== origin) return;

  if (request.mode === 'navigate') {
    if (url.href.startsWith(scope)) event.respondWith(cached(SHELL, root, request, false));
  } else if (shell.has(url.href)) {
    event.respondWith(cached(SHELL, url.href, request, false));
  } else if (FONT_FILE.test(url.pathname)) {
    event.respondWith(cached(FONTS, url.href, request, true));
  }
});
