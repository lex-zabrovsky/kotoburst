import { createHash } from 'node:crypto';

/** One precached file: its URL relative to the worker's scope and a hash of its content. */
export interface PrecacheEntry {
  url: string;
  hash: string;
}

/** Never precached: the worker itself, source maps, and the font glyph slices (about 58 MB; cached on first use instead). */
const SKIPPED = /(^|\/)sw\.js$|\.map$|\.(woff2?|ttf|otf)$|(^|\/)\.DS_Store$/;

/**
 * The URLs the worker caches at install, from the files of a finished build (posix paths relative to `dist/`).
 * The entry page is listed as the scope root `./`, which is what a navigation requests.
 */
export function precacheList(files: readonly string[]): string[] {
  return files
    .filter((f) => !SKIPPED.test(f))
    .map((f) => (f === 'index.html' ? './' : f))
    .sort();
}

/** A short id for a build: changes with any precached file's name or content, equal for an identical build. */
export function buildVersion(entries: readonly PrecacheEntry[]): string {
  const h = createHash('sha256');
  for (const e of [...entries].sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0))) h.update(`${e.url}\0${e.hash}\n`);
  return h.digest('hex').slice(0, 10);
}

/** Fill the two tokens of the worker template with the build version and the precache list. */
export function renderServiceWorker(template: string, version: string, urls: readonly string[]): string {
  const tokens: [string, string][] = [
    ["'__VERSION__'", JSON.stringify(version)],
    ["'__PRECACHE__'", JSON.stringify(urls)],
  ];
  let out = template;
  for (const [token, value] of tokens) {
    if (!out.includes(token)) throw new Error(`service worker template lacks the token ${token}`);
    out = out.replace(token, () => value);
  }
  return out;
}
