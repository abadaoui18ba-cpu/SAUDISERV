// Renders the app icons (PWA and Apple touch icon) from marketing/brand/khayt-icon-ink.svg.
// Run: node scripts/make-icons.mjs   (needs the Playwright Chromium browser)
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const svg = await readFile(new URL('../marketing/brand/khayt-icon-ink.svg', import.meta.url), 'utf8');
const INK = '#16130F';

/**
 * full: the icon as drawn (rounded square).
 * bleed: the same drawing on a full ink square, zoomed out into the safe zone; the stroke
 * keeps running off the edge as in the original instead of being cut by the rounded corner.
 */
function bleed(scale) {
  const pad = (120 / scale - 120) / 2;
  const box = `x="${-pad}" y="${-pad}" width="${120 + 2 * pad}" height="${120 + 2 * pad}"`;
  return svg
    .replace('viewBox="0 0 120 120"', `viewBox="${-pad} ${-pad} ${120 + 2 * pad} ${120 + 2 * pad}"`)
    .replaceAll('<rect width="120" height="120" rx="27"', `<rect ${box}`);
}
const targets = [
  { file: 'public/icons/icon-192.png', size: 192, mode: 'full' },
  { file: 'public/icons/icon-512.png', size: 512, mode: 'full' },
  { file: 'public/icons/maskable-512.png', size: 512, mode: 'bleed', scale: 0.8 },
  { file: 'src/app/apple-icon.png', size: 180, mode: 'bleed', scale: 0.92 },
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const t of targets) {
  const drawing = t.mode === 'full' ? svg : bleed(t.scale);
  const inner = t.size;
  const bg = t.mode === 'full' ? 'transparent' : INK;
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(
    `<html><body style="margin:0;width:${t.size}px;height:${t.size}px;display:grid;place-items:center;background:${bg}">` +
      `<div style="width:${inner}px;height:${inner}px">${drawing.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`,
  );
  const png = await page.screenshot({ omitBackground: t.mode === 'full', clip: { x: 0, y: 0, width: t.size, height: t.size } });
  await writeFile(new URL(`../${t.file}`, import.meta.url), png);
  console.log('wrote', t.file);
}
await browser.close();
