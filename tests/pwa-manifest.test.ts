import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const manifest = JSON.parse(read('public/manifest.webmanifest')) as {
  name: string;
  short_name: string;
  display: string;
  start_url: string;
  scope: string;
  theme_color: string;
  background_color: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
};
const theme = read('src/ui/theme.css');
const token = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{3,8})`).exec(theme)![1]!.toLowerCase();

/** Width and height from a PNG's IHDR chunk. */
function pngSize(path: string): [number, number] {
  const b = readFileSync(new URL(`../${path}`, import.meta.url));
  expect(b.subarray(1, 4).toString()).toBe('PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe('web app manifest', () => {
  it('names the app and runs it standalone', () => {
    expect(manifest.name).toBe('kotoburst');
    expect(manifest.short_name).toBe('kotoburst');
    expect(manifest.display).toBe('standalone');
  });

  it('is relative, so it works under any base path', () => {
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    for (const i of manifest.icons) expect(i.src).not.toMatch(/^\/|^[a-z]+:/);
  });

  it('matches the dark look of the app', () => {
    expect(manifest.background_color.toLowerCase()).toBe(token('bg'));
    expect(manifest.theme_color.toLowerCase()).toBe(token('bg'));
  });

  it('points at real PNG icons of the declared size, including a maskable one', () => {
    expect(manifest.icons.map((i) => `${i.sizes}:${i.purpose ?? 'any'}`).sort()).toEqual(['192x192:any', '512x512:any', '512x512:maskable']);
    for (const i of manifest.icons) {
      expect(i.type).toBe('image/png');
      const [w, h] = i.sizes.split('x').map(Number);
      expect(pngSize(`public/${i.src}`)).toEqual([w, h]);
    }
  });
});

describe('index.html', () => {
  const html = read('index.html');

  it('links the manifest and sets the theme colour', () => {
    expect(html).toMatch(/<link rel="manifest" href="[^"]*manifest\.webmanifest">/);
    expect(html).toContain(`<meta name="theme-color" content="${token('bg')}">`);
  });

  it('gives iOS an icon and a standalone hint', () => {
    expect(html).toMatch(/<link rel="apple-touch-icon" href="[^"]*apple-touch-icon\.png">/);
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes">');
    expect(pngSize('public/icons/apple-touch-icon.png')).toEqual([180, 180]);
  });
});
