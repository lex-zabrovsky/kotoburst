import { describe, expect, it } from 'vitest';
import { buildVersion, precacheList, renderServiceWorker } from '../pwa/precache';

describe('precacheList', () => {
  it('lists the shell with the entry page as the scope root', () => {
    const files = ['index.html', 'assets/index-abc.js', 'assets/index-def.css', 'manifest.webmanifest', 'icons/icon-192.png'];
    expect(precacheList(files)).toEqual(['./', 'assets/index-abc.js', 'assets/index-def.css', 'icons/icon-192.png', 'manifest.webmanifest']);
  });

  it('leaves out the worker itself, fonts and source maps', () => {
    const files = ['index.html', 'sw.js', 'assets/a.js', 'assets/a.js.map', 'assets/f-1-400-normal-x.woff2', 'assets/f-1-400-normal-x.woff', 'assets/g.ttf'];
    expect(precacheList(files)).toEqual(['./', 'assets/a.js']);
  });

  it('is independent of the input order', () => {
    expect(precacheList(['b.js', 'index.html', 'a.js'])).toEqual(precacheList(['index.html', 'a.js', 'b.js']));
  });
});

describe('buildVersion', () => {
  const a = [
    { url: './', hash: '1' },
    { url: 'assets/a.js', hash: '2' },
  ];

  it('is stable for the same files in any order', () => {
    expect(buildVersion(a)).toBe(buildVersion([...a].reverse()));
    expect(buildVersion(a)).toMatch(/^[0-9a-f]{10}$/);
  });

  it('changes when a file changes content or a file is added', () => {
    expect(buildVersion([a[0]!, { url: 'assets/a.js', hash: '3' }])).not.toBe(buildVersion(a));
    expect(buildVersion([...a, { url: 'x.png', hash: '9' }])).not.toBe(buildVersion(a));
  });
});

describe('renderServiceWorker', () => {
  const template = "const VERSION = '__VERSION__';\nconst PRECACHE = '__PRECACHE__';\n";

  it('fills in the version and the list as literals', () => {
    const out = renderServiceWorker(template, 'abc123', ['./', 'assets/a.js']);
    expect(out).toBe(`const VERSION = "abc123";\nconst PRECACHE = ["./","assets/a.js"];\n`);
  });

  it('refuses a template that lacks a token', () => {
    expect(() => renderServiceWorker('const VERSION = "__VERSION__";', 'v', [])).toThrow(/token/i);
  });
});
