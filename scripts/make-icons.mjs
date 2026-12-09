// Draws the app icons: a starburst in the accent colour on the app's black, as plain shapes (no fonts, no third-party art).
// Run `node scripts/make-icons.mjs` after changing the colours or the shape; the PNGs and the SVG are committed.
// Needs the Chromium that Playwright already installs for the e2e suite.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const theme = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8');
const token = (name) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{3,8})`).exec(theme)[1];
const BG = token('bg');
const ACC = token('acc');

/** A 14-ray star centred in a 512 box. `radius` is the tip distance from the centre, as a fraction of the box. */
function svg(radius) {
  const R = 512 * radius;
  const r = R * 0.5;
  const points = [];
  for (let i = 0; i < 28; i++) {
    const a = (i * Math.PI) / 14 - Math.PI / 2;
    const d = i % 2 === 0 ? R : r;
    points.push(`${(256 + d * Math.cos(a)).toFixed(1)},${(256 + d * Math.sin(a)).toFixed(1)}`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<rect width="512" height="512" fill="${BG}"/>
<polygon points="${points.join(' ')}" fill="${ACC}" stroke="${ACC}" stroke-width="${(R * 0.04).toFixed(1)}" stroke-linejoin="round"/>
<circle cx="256" cy="256" r="${(R * 0.22).toFixed(1)}" fill="${BG}"/>
</svg>
`;
}

// Maskable icons are cropped to a circle of 40% of the side, so their art stays well inside it.
const ANY = svg(0.4);
const MASKABLE = svg(0.3);

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('icon.svg', out), ANY);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [file, source, size] of [
    ['icon-192.png', ANY, 192],
    ['icon-512.png', ANY, 512],
    ['icon-maskable-512.png', MASKABLE, 512],
    ['apple-touch-icon.png', ANY, 180],
  ]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
    writeFileSync(new URL(file, out), await page.screenshot({ type: 'png' }));
    console.log('wrote', file);
  }
} finally {
  await browser.close();
}
