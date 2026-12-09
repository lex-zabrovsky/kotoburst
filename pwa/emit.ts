import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { buildVersion, precacheList, renderServiceWorker } from './precache.ts';

const TEMPLATE = new URL('./sw.js', import.meta.url);

/** All files under `dir` as posix paths relative to it. */
function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => statSync(join(dir, f)).isFile())
    .map((f) => f.split(sep).join('/'));
}

/** Write `sw.js` into a finished build directory: the worker template with this build's version and shell list. */
export function emitServiceWorker(distDir: string): void {
  const urls = precacheList(listFiles(distDir));
  const entries = urls.map((url) => {
    const file = url === './' ? 'index.html' : url;
    return { url, hash: createHash('sha256').update(readFileSync(join(distDir, file))).digest('hex') };
  });
  const source = renderServiceWorker(readFileSync(TEMPLATE, 'utf8'), buildVersion(entries), urls);
  writeFileSync(join(distDir, 'sw.js'), source);
}
