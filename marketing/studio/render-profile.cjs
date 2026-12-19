// Renders the profile pictures and the X header to out/profile/.
//   node render-profile.cjs
// The same avatar goes on every platform; each file is at the size that platform asks for.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outDir = path.join(__dirname, '..', 'out', 'profile');
const brand = fs.readFileSync(path.join(__dirname, 'brand.json'), 'utf8');
const FILES = [
  ['instagram-avatar.png', 'avatar', 1080, 1080],
  ['tiktok-avatar.png', 'avatar', 1080, 1080],
  ['x-avatar.png', 'avatar', 400, 400],
  ['avatar-wordmark.png', 'avatar-wordmark', 1080, 1080], // the alternative, with the full wordmark
  ['x-header.png', 'x-header', 1500, 500],
  ['preview.png', 'sheet', 1600, 0],                      // for review: small sizes, dark mode, the header with the avatar on it
];

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  for (const [file, kind, w, h] of FILES) {
    const page = await browser.newPage({ viewport: { width: w, height: h || 800 }, deviceScaleFactor: 1 });
    await page.route('**/profile.html*', route => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: fs.readFileSync(path.join(__dirname, 'profile.html'), 'utf8').replace('__BRAND__', () => brand),
    }));
    page.on('pageerror', e => { console.error(file, e.message); process.exitCode = 1; });
    await page.goto('file://' + path.join(__dirname, 'profile.html') + `?k=${kind}&s=${w}`);
    await page.evaluate(() => window.READY);
    await page.screenshot({ path: path.join(outDir, file), fullPage: !h, omitBackground: false });
    await page.close();
    console.log(file);
  }
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
