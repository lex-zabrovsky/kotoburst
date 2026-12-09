import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { emitServiceWorker } from '../pwa/emit';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function fakeDist(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'kb-dist-'));
  dirs.push(dir);
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  return dir;
}

const BUILD = { 'index.html': '<html>', 'assets/index-a.js': 'js', 'assets/f-1-400-normal-z.woff2': 'font', 'manifest.webmanifest': '{}' };

function worker(dir: string): { version: string; precache: string[] } {
  const src = readFileSync(join(dir, 'sw.js'), 'utf8');
  return {
    version: JSON.parse(/const VERSION = ("[^"]*");/.exec(src)![1]!),
    precache: JSON.parse(/const PRECACHE = (\[.*\]);/.exec(src)![1]!),
  };
}

describe('emitServiceWorker', () => {
  it('writes dist/sw.js listing the shell but not the fonts or itself', () => {
    const dir = fakeDist(BUILD);
    emitServiceWorker(dir);
    expect(worker(dir).precache).toEqual(['./', 'assets/index-a.js', 'manifest.webmanifest']);
  });

  it('gives an identical build the same version, and a changed one a new version', () => {
    const a = fakeDist(BUILD);
    const b = fakeDist(BUILD);
    const c = fakeDist({ ...BUILD, 'assets/index-a.js': 'js2' });
    for (const d of [a, b, c]) emitServiceWorker(d);
    expect(worker(a).version).toBe(worker(b).version);
    expect(worker(c).version).not.toBe(worker(a).version);
  });

  it('does not count a font change as a new build', () => {
    const a = fakeDist(BUILD);
    const b = fakeDist({ ...BUILD, 'assets/f-1-400-normal-z.woff2': 'other' });
    for (const d of [a, b]) emitServiceWorker(d);
    expect(worker(a).version).toBe(worker(b).version);
  });

  it('regenerating over its own output changes nothing', () => {
    const dir = fakeDist(BUILD);
    emitServiceWorker(dir);
    const first = readFileSync(join(dir, 'sw.js'), 'utf8');
    emitServiceWorker(dir);
    expect(readFileSync(join(dir, 'sw.js'), 'utf8')).toBe(first);
  });
});
