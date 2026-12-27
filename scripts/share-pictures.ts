/**
 * The picture shown when a link to Khayt is shared on WhatsApp, X, Instagram or anywhere else
 * (public/brand/share-ar.jpg and share-en.jpg, 1200 × 630), and favicon.ico from the app's icon.
 * Drawn from the landing page's own words and its picture of the demo shop on the owner's phone,
 * so take it again after a change to either:
 *
 *   pnpm share:pictures
 *
 * Needs only the Chromium the PDFs use (CHROMIUM_PATH, or Playwright's).
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { directionOf, LOCALES, type Locale } from '@/i18n/config';
import { SHARE, sharePicture } from '@/i18n/share';

const ROOT = process.cwd();
const dataUri = async (file: string, type: string) => `data:${type};base64,${(await readFile(path.join(ROOT, file))).toString('base64')}`;
const font = (family: string, file: string, weight: number) =>
  dataUri(`node_modules/@fontsource/${file}`, 'font/woff2').then((src) => `@font-face { font-family: '${family}'; font-weight: ${weight}; src: url('${src}') format('woff2'); }`);

async function sharePage(locale: Locale): Promise<string> {
  const words = JSON.parse(await readFile(path.join(ROOT, 'messages', `${locale}.json`), 'utf8')) as {
    landing: { hero: { title: string; kicker: string }; screens: { chrome: string }; cta: string };
  };
  const { hero, screens, cta } = words.landing;
  const fonts = await Promise.all([
    font('Alexandria', 'alexandria/files/alexandria-arabic-700-normal.woff2', 700),
    font('Plex', 'ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-600-normal.woff2', 600),
    font('Inter', 'inter/files/inter-latin-700-normal.woff2', 700),
  ]);
  const [wordmark, phone] = await Promise.all([dataUri('public/brand/khayt-wordmark-reversed.svg', 'image/svg+xml'), dataUri(`public/landing/shots/phone-${locale}.webp`, 'image/webp')]);
  const thread = (d: string) => `<svg class="thread" viewBox="0 0 1200 90" aria-hidden="true"><path d="${d}" fill="none" stroke="#E0B04A" stroke-width="4" stroke-dasharray="20 13" stroke-linecap="round"/></svg>`;
  return `<!doctype html><html lang="${locale}" dir="${directionOf(locale)}"><meta charset="utf-8"><style>
    ${fonts.join('\n')}
    * { box-sizing: border-box; margin: 0; }
    body { width: ${SHARE.width}px; height: ${SHARE.height}px; overflow: hidden; position: relative; background: #16130F; color: #FBF9F4;
      font-family: ${locale === 'ar' ? "Alexandria, 'Plex'" : 'Inter'}, sans-serif; }
    main { position: absolute; inset-block: 0; inset-inline: 72px 440px; display: flex; flex-direction: column; justify-content: center; gap: 26px; padding-block-end: 46px; }
    img.mark { width: 176px; display: block; margin-inline-start: -14px; }
    h1 { font-size: ${locale === 'ar' ? 58 : 56}px; line-height: ${locale === 'ar' ? 1.36 : 1.14}; font-weight: 700; letter-spacing: ${locale === 'ar' ? 0 : '-0.03em'}; }
    em { font-style: normal; color: #E0B04A; }
    p { font-size: 29px; font-weight: 600; color: #CFC8BB; font-family: ${locale === 'ar' ? 'Plex' : 'Inter'}, sans-serif; }
    b { align-self: flex-start; border-radius: 999px; background: #E0B04A; color: #16130F; padding: 13px 28px 15px; font-size: 28px; }
    small { position: absolute; inset-inline-end: 84px; inset-block-start: 26px; width: 300px; text-align: center; font-size: 17px; color: #A8A196; font-family: ${locale === 'ar' ? 'Plex' : 'Inter'}, sans-serif; }
    .phone { position: absolute; inset-inline-end: 84px; inset-block-start: 62px; width: 300px; border-radius: 40px; border: 9px solid #2B2620; overflow: hidden; background: #FBF9F4; }
    .phone img { display: block; width: 100%; }
    .thread { position: absolute; inset-block-end: 14px; inset-inline-start: 0; width: 1200px; height: 90px; ${locale === 'ar' ? 'transform: scaleX(-1);' : ''} }
  </style>
  ${thread('M0 46C90 4 190 86 300 46S500 6 620 46 760 74 800 58')}
  <main><img class="mark" src="${wordmark}" alt=""><h1>${hero.title}</h1><p>${hero.kicker}</p><b>${cta}</b></main>
  <small>${screens.chrome}</small><div class="phone"><img src="${phone}" alt=""></div></html>`;
}

/** An .ico holding PNGs, which every browser reads: the header, one entry per size, then the pictures. */
function ico(pictures: { size: number; png: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let offset = head.length;
  pictures.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...pictures.map((p) => p.png)]);
}

async function favicon(browser: Browser): Promise<Buffer> {
  const icon = await dataUri('src/app/icon.svg', 'image/svg+xml');
  const pictures: { size: number; png: Buffer }[] = [];
  for (const size of [16, 32, 48]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>body{margin:0}img{display:block;width:${size}px;height:${size}px}</style><img src="${icon}">`, { waitUntil: 'load' });
    pictures.push({ size, png: await page.screenshot({ type: 'png', omitBackground: true }) });
    await page.close();
  }
  return ico(pictures);
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const locale of LOCALES) {
      const page = await browser.newPage({ viewport: { width: SHARE.width, height: SHARE.height } });
      await page.setContent(await sharePage(locale), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const jpeg = await page.screenshot({ type: 'jpeg', quality: 86 });
      await writeFile(path.join(ROOT, 'public', sharePicture(locale)), jpeg);
      console.log(`${sharePicture(locale)}  ${Math.round(jpeg.length / 1024)} KB`);
      await page.close();
    }
    await writeFile(path.join(ROOT, 'src/app/favicon.ico'), await favicon(browser));
    console.log('src/app/favicon.ico');
  } finally {
    await browser.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
