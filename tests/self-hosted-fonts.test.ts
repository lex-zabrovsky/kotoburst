import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { FONTS } from '../src/ui/fonts';

const slug = (family: string) => family.toLowerCase().replace(/\s+/g, '-');

test('fonts.css loads every rotation font from its @fontsource package, sliced by unicode-range (weight 400)', () => {
  const css = readFileSync('src/ui/fonts.css', 'utf8');
  for (const f of FONTS) {
    expect(css, f.family).toContain(`@fontsource/${slug(f.family)}/400.css`);
  }
  expect(css).not.toMatch(/japanese-400\.css/); // the monolithic file costs MBs per font on first use
});

function textFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) textFiles(p, out);
    else if (/\.(html|css|js|ts|svelte|json)$/.test(name)) out.push(p);
  }
  return out;
}

test('no third-party font CDN is referenced by the page, the source or the built output', () => {
  const files = ['index.html', ...textFiles('src'), ...(existsSync('dist') ? textFiles('dist') : [])];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    expect(text.includes('fonts.googleapis.com'), file).toBe(false);
    expect(text.includes('fonts.gstatic.com'), file).toBe(false);
  }
});
