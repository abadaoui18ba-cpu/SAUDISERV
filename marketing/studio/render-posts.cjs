// Renders every feed post in content.js to out/posts/<id>-<slide>.png (1080x1350).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { POSTS } = require('./content.js');

const outDir = path.join(__dirname, '..', 'out', 'posts');
const brand = fs.readFileSync(path.join(__dirname, 'brand.json'), 'utf8');

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  await page.route('**/post.html*', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: fs.readFileSync(path.join(__dirname, 'post.html'), 'utf8').replace('__BRAND__', brand),
  }));
  page.on('pageerror', e => { console.error(e.message); process.exitCode = 1; });
  let n = 0;
  for (const p of POSTS) for (let i = 0; i < p.slides.length; i++) {
    await page.goto('file://' + path.join(__dirname, 'post.html') + `?id=${p.id}&n=${i}`);
    await page.evaluate(() => window.READY);
    await page.screenshot({ path: path.join(outDir, `${p.id}-${i + 1}.png`) });
    n++;
  }
  await browser.close();
  console.log(n + ' slides');
})();
