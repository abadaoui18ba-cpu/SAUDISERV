/**
 * The January ads' pictures for Facebook and Instagram: three ads, each at 4:5 for the feed (1080 x 1350)
 * and at 9:16 for stories and reels (1080 x 1920), written beside this file.
 *
 *   node docs/ads/2027-01/make.mjs [A|B|C]
 *
 * Nothing in them is drawn to look like Khayt. screens/ holds real screens of the demo shop, photographed
 * from the running app in a phone's window (390 x 844, three times as sharp) after pnpm db:seed: a family's
 * measurements on the owner's phone, a customer's order link while the order is made and once it is ready,
 * the approval link, and its signing box with a signature drawn in it. The thobe is the studio's own
 * picture (public/thobe), the fonts are the app's, and every picture says that the shop on its screens is
 * a demo. None of them names the free days.
 *
 * Needs only the Chromium the PDFs use (CHROMIUM_PATH, or Playwright's).
 */
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, '../../..');
const PAGE = path.join(tmpdir(), 'khayt-ad.html');
const WIDTH = 1080;
const HEIGHTS = [1350, 1920];

/** The brand's colours (src/app/globals.css). */
const INK = '#16130f';
const PAPER = '#fbf9f4';
const SAND = '#f1ede4';
const GOLD = '#e0b04a';
const GOLD_TAPE = '#a87412';
const GOLD_TEXT = '#8f6208';
const BAD = '#b3261e';

const file = (...parts) => `file://${path.join(ROOT, ...parts)}`;
const screen = (name) => `file://${path.join(HERE, 'screens', `${name}.png`)}`;

const ARABIC = 'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0898-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC';
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';

/** One weight of one of the app's fonts (node_modules/@fontsource), in its Arabic and Latin halves. */
function font(pack, family, weight) {
  const half = (set, range) => {
    const source = file('node_modules/@fontsource', pack, 'files', `${pack}-${set}-${weight}-normal.woff2`);
    return `@font-face{font-family:'${family}';font-weight:${weight};src:url(${source});unicode-range:${range}}`;
  };
  return half('arabic', ARABIC) + half('latin', LATIN);
}

/** A picture is a box of its size whose children each say where they stand. */
const CSS = `${font('alexandria', 'Alex', 700)}${font('alexandria', 'Alex', 800)}${font('ibm-plex-sans-arabic', 'Plex', 500)}${font('ibm-plex-sans-arabic', 'Plex', 600)}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:${WIDTH}px;background:#777}
.c{position:relative;width:${WIDTH}px;overflow:hidden;font-family:'Plex',sans-serif}
.c>*{position:absolute}
.bg,.tex{inset:0}
.brand{left:64px;right:64px;display:flex;align-items:center;justify-content:space-between;flex-direction:row-reverse}
.brand img{height:84px;margin:-12px -12px -12px -12px}
.brand span{font:600 28px/1.2 'Plex';letter-spacing:.2px}
.txt{left:64px;right:64px}
h1{font:800 112px/1.26 'Alex';letter-spacing:-1px}
h1 em{font-style:normal}
.sub{font:500 40px/1.5 'Plex';margin-top:10px}
.stitch{height:22px;margin-top:6px;display:flex;align-items:center;gap:0}
.stitch i{display:block;height:6px;width:330px;border-radius:3px}
.stitch svg{width:104px;height:20px;transform:scaleX(-1)}
.pill{display:inline-flex;align-items:center;gap:14px;font:700 32px/1 'Alex';padding:20px 34px 22px;border-radius:99px}
.ph{background:linear-gradient(155deg,#443c33,#0e0c0a 38%,#221d18)}
.ph:before{content:'';position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 2px rgba(255,255,255,.13),inset 0 0 0 5px rgba(0,0,0,.55)}
.ph .scr{position:relative;overflow:hidden;background:${PAPER}}
.ph img{display:block;width:100%}
.co{overflow:hidden;background:#fff}
.co img{position:absolute;display:block}
.cap{font:500 24px/1.35 'Plex'}
.tag{font:600 28px/1 'Plex';padding:12px 20px 14px;border-radius:99px;white-space:nowrap}
.num{display:inline-grid;place-items:center;width:44px;height:44px;border-radius:50%;font:700 24px/1 'Alex';margin-inline-end:12px}
`;

const NEEDLE = 'M0 5C2 2.4 6 2.2 11 3.2L52 5 11 6.8C6 7.8 2 7.6 0 5ZM3 5a2.6 1.1 0 1 0 5.2 0a2.6 1.1 0 1 0-5.2 0Z';

/** The brand's running stitch and its needle, under a headline. */
function stitch(colour, needle = '#b9b4aa') {
  const dashes = `<i style="background:repeating-linear-gradient(90deg,${colour} 0 22px,transparent 22px 36px)"></i>`;
  return `<div class="stitch">${dashes}<svg viewBox="0 0 52 10"><path fill="${needle}" fill-rule="evenodd" d="${NEEDLE}"/></svg></div>`;
}

/** The top row: the wordmark at one end, what Khayt is at the other. */
function brand(top, dark) {
  const mark = file('public/brand', `khayt-wordmark${dark ? '-reversed' : ''}.svg`);
  const colour = dark ? '#b8b0a2' : 'rgba(22,19,15,.62)';
  return `<div class="brand" style="top:${top}px"><img src="${mark}"><span style="color:${colour}">نظام محلات الخياطة الرجالية</span></div>`;
}

/** A faint weave over the background. */
function weave(colour) {
  const lines = (angle) => `repeating-linear-gradient(${angle}deg,${colour} 0 1px,transparent 1px 8px)`;
  return `<div class="tex" style="background-image:${lines(45)},${lines(-45)}"></div>`;
}

const PHONE_SHADOW = '0 70px 120px -30px rgba(0,0,0,.7),0 26px 50px -14px rgba(0,0,0,.5)';
const CROP_SHADOW = '0 30px 60px -18px rgba(0,0,0,.55),0 10px 24px -8px rgba(0,0,0,.35)';
const CARD_SHADOW = '0 34px 60px -18px rgba(22,19,15,.5),0 10px 24px -8px rgba(22,19,15,.3)';

/** What a phone `width` wide is made of: its edge, its corner and the height of its screen. */
function phoneSizes(width) {
  const edge = Math.round(width * 0.028);
  return { edge, corner: Math.round(width * 0.14), tall: Math.round(((width - 2 * edge) * 844) / 390) };
}

/** A phone showing one of the screens. */
function phone(x, y, width, name, { turn = 0, shadow = PHONE_SHADOW } = {}) {
  const { edge, corner, tall } = phoneSizes(width);
  const frame = `left:${x}px;top:${y}px;width:${width}px;padding:${edge}px;border-radius:${corner}px;transform:rotate(${turn}deg);box-shadow:${shadow}`;
  return `<div class="ph" style="${frame}"><div class="scr" style="border-radius:${corner - edge}px;height:${tall}px"><img src="${screen(name)}"></div></div>`;
}

/** A real part of a screen, enlarged: `part` is [x, y, width, height] in the screen's own points, 390 across. */
function crop(x, y, name, [px, py, pw, ph], times, { turn = 0, corner = 28, ring, shadow = CROP_SHADOW } = {}) {
  const around = ring ? `0 0 0 7px ${ring},0 0 0 10px rgba(255,255,255,.9),` : '';
  const box = `left:${x}px;top:${y}px;width:${Math.round(pw * times)}px;height:${Math.round(ph * times)}px;border-radius:${corner}px;transform:rotate(${turn}deg);box-shadow:${around}${shadow}`;
  return `<div class="co" style="${box}"><img src="${screen(name)}" style="width:${390 * times}px;left:${-px * times}px;top:${-py * times}px"></div>`;
}

/** A picture of one part of a screen (its own file in screens/). */
function card(x, y, name, width, turn) {
  return `<img src="${screen(name)}" style="left:${x}px;top:${y}px;width:${width}px;border-radius:26px;transform:rotate(${turn}deg);box-shadow:${CARD_SHADOW}">`;
}

/** A dark label, with the number of its step when it has one. */
function tag(x, y, step, words, turn) {
  const number = step ? `<b class="num" style="background:${GOLD};color:${INK}">${step}</b>` : '';
  const place = `left:${x}px;top:${y}px;background:${INK};color:${PAPER};transform:rotate(${turn}deg);box-shadow:0 12px 24px -8px rgba(22,19,15,.5)`;
  return `<span class="tag" style="${place}">${number}${words}</span>`;
}

/** What every picture says of its screens: they are Khayt's own, and the shop on them is a demo. */
function demo(place, colour, oneLine) {
  return `<div class="cap" style="${place};color:${colour};white-space:nowrap">شاشات حقيقية من خيط${oneLine ? ' · ' : '<br>'}بيانات محل تجريبي</div>`;
}

/** Where that line stands when it runs up the picture's edge. */
const upEdge = (x, y) => `left:${x}px;top:${y}px;transform:rotate(-90deg);transform-origin:0 0;font-size:22px`;

/** The button's words: no picture names the free days. */
const button = (style) => `<span class="pill" style="${style}">سجّل محلّك الآن</span>`;

/** Stories and reels cover the top and the bottom of a picture with their own buttons: its words start lower. */
const isStory = (height) => height > 1400;

/** A: the notebook gets lost. A family's measurements on the owner's phone, beside the studio's thobe. */
function notebook(height) {
  const story = isStory(height);
  const top = story ? 250 : 52;
  const phoneTop = story ? 870 : 566;
  const glow = `radial-gradient(760px 700px at 72% ${story ? 66 : 74}%,rgba(224,176,74,.34),transparent 70%),radial-gradient(600px 500px at 10% 100%,rgba(224,176,74,.16),transparent 70%)`;
  const thobe = `left:${story ? 424 : 470}px;top:${phoneTop - (story ? 10 : 30)}px;height:${story ? 1170 : 900}px;filter:drop-shadow(0 40px 60px rgba(0,0,0,.55))`;
  return `
<div class="bg" style="background:${INK}"></div>
<div class="bg" style="background:${glow}"></div>${weave('rgba(255,255,255,.022)')}
${brand(top, true)}
<div class="txt" style="top:${top + 86}px;color:${PAPER}">
 <h1>الدفتر يضيع.<br><em style="color:${GOLD}">الخيط لا يضيع.</em></h1>
 ${stitch(GOLD)}
 <p class="sub" style="color:#d5cdbf">مقاسات كل عميل وأولاده، تفتح برقم جواله.</p>
 ${story ? button(`margin-top:26px;background:${GOLD};color:${INK}`) : ''}
</div>
<img src="${file('public/thobe/base.webp')}" style="${thobe}">
${phone(story ? 56 : 60, phoneTop, story ? 600 : 548, 'a-meas-tabs')}
${story ? '' : button(`right:64px;top:1204px;background:${GOLD};color:${INK};box-shadow:0 18px 40px -10px rgba(0,0,0,.6)`)}
${demo(upEdge(1042, phoneTop + (story ? 480 : 420)), '#8d8578', true)}
`;
}

/** B: "where is my thobe?" The customer's own link while the order is made, and what it shows once it is ready. */
function whereIsMyThobe(height) {
  const story = isStory(height);
  const top = story ? 250 : 52;
  const phoneTop = story ? 900 : 668;
  const glow = 'radial-gradient(900px 640px at 88% 4%,#f3d07a,transparent 70%),radial-gradient(900px 800px at 8% 100%,#c38d22,transparent 72%)';
  const behind = (x, y, turn, white) => `position:absolute;inset:0;transform:translate(${x}px,${y}px) rotate(${turn}deg);background:rgba(255,255,255,${white});border-radius:54px 54px 54px 14px`;
  return `
<div class="bg" style="background:${GOLD}"></div>
<div class="bg" style="background:${glow}"></div>${weave('rgba(90,58,0,.05)')}
${brand(top, false)}
<div class="txt" style="top:${top + 104}px;color:${INK}">
 <div style="position:relative;display:inline-block">
  <div style="${behind(-34, -26, -2.5, '.30')}"></div>
  <div style="${behind(-17, -13, -1.2, '.55')}"></div>
  <div style="position:relative;background:#fff;border-radius:54px 54px 14px 54px;padding:18px 50px 30px;box-shadow:0 26px 50px -18px rgba(90,58,0,.55)"><h1 style="font-size:100px">وين وصل ثوبي؟</h1></div>
 </div>
 <h1 style="margin-top:34px;font-size:94px;white-space:nowrap">خلّه يشوف بنفسه.</h1>
 ${stitch(INK, '#5b4a23')}
 <p class="sub" style="color:rgba(22,19,15,.82);margin-top:6px">رابط خاص لكل طلب. وبدون تطبيق.</p>
</div>
${phone(story ? 64 : 70, phoneTop, story ? 640 : 560, 'order-sew', { turn: -5, shadow: '0 70px 110px -30px rgba(70,44,0,.75),0 26px 50px -14px rgba(70,44,0,.5)' })}
${tag(story ? 660 : 640, story ? 1222 : 928, 0, 'ولما يجهز…', 4)}
${crop(story ? 560 : 566, story ? 1284 : 986, 'order-ready', [8, 76, 374, 214], story ? 1.32 : 1.27, { turn: 4, shadow: '0 34px 60px -18px rgba(70,44,0,.7),0 10px 24px -8px rgba(70,44,0,.4)' })}
${demo(upEdge(1046, story ? 1200 : 920), 'rgba(22,19,15,.55)', true)}
`;
}

/** C: the wrong collar. The approval link on the customer's phone, its collar seen close, and the signing box. */
function wrongCollar(height) {
  const story = isStory(height);
  const top = story ? 250 : 52;
  const phoneTop = story ? 850 : 575;
  const phoneX = story ? 500 : 540;
  const phoneWidth = story ? 540 : 470;
  const lens = story ? 280 : 236;
  const lensX = story ? 130 : 160;
  const lensY = phoneTop + (story ? 110 : 84);
  const signTimes = story ? 1.3 : 1.22;

  // Where the collar is on the turned phone: the thread from the close view ends there. The collar is at (197, 152) on the screen.
  const turn = 3;
  const { edge, tall } = phoneSizes(phoneWidth);
  const point = (phoneWidth - 2 * edge) / 390;
  const phoneHeight = tall + 2 * edge;
  const angle = (turn * Math.PI) / 180;
  const dx = edge + 197 * point - phoneWidth / 2;
  const dy = edge + 152 * point - phoneHeight / 2;
  const collarX = phoneX + phoneWidth / 2 + dx * Math.cos(angle) - dy * Math.sin(angle);
  const collarY = phoneTop + phoneHeight / 2 + dx * Math.sin(angle) + dy * Math.cos(angle);
  const fromX = lensX + lens + 10;
  const fromY = lensY + lens / 2;
  const thread = `<path d="M${fromX} ${fromY} Q${(fromX + collarX) / 2} ${fromY - 70} ${collarX - 16} ${collarY}" fill="none" stroke="${GOLD_TAPE}" stroke-width="5" stroke-dasharray="16 11" stroke-linecap="round"/>`;
  const eye = `<circle cx="${collarX}" cy="${collarY}" r="15" fill="none" stroke="${GOLD_TAPE}" stroke-width="5"/>`;

  // The red pen around "wrong?".
  const pen = `<path d="M104 5C40 2 5 24 7 52c2 29 46 44 100 43 54-1 90-19 88-47C193 19 150 1 86 8" fill="none" stroke="${BAD}" stroke-width="6" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  const circled = `<svg viewBox="0 0 200 100" preserveAspectRatio="none" style="position:absolute;left:-11%;top:-5%;width:122%;height:118%;overflow:visible;transform:rotate(-3deg)">${pen}</svg>`;
  const wrong = `<span style="position:relative;color:${BAD};margin-inline-start:34px">غلط؟${circled}</span>`;

  const signTop = lensY + lens + (story ? 104 : 84);
  const demoLine = story
    ? demo(`left:64px;top:${lensY + lens + 104 + Math.round(267 * signTimes) + 30}px`, 'rgba(22,19,15,.55)', false)
    : demo(upEdge(1048, 1010), 'rgba(22,19,15,.5)', true);
  return `
<div class="bg" style="background:${SAND}"></div>
<div class="bg" style="background:radial-gradient(900px 700px at 50% 70%,#fffdf8,transparent 72%)"></div>${weave('rgba(22,19,15,.022)')}
${brand(top, false)}
<div class="txt" style="top:${top + 86}px;color:${INK}">
 <h1>ياقة ${wrong}<br><em style="color:${GOLD_TEXT}">مو بعد اليوم.</em></h1>
 ${stitch(GOLD_TAPE)}
 <p class="sub" style="color:#4a443c">العميل يعتمد تصميمه ويوقّع من جواله، قبل القص.</p>
</div>
${phone(phoneX, phoneTop, phoneWidth, 'design-sent', { turn, shadow: '0 70px 110px -30px rgba(22,19,15,.5),0 26px 50px -14px rgba(22,19,15,.32)' })}
<svg style="left:0;top:0" width="${WIDTH}" height="${height}">${thread}${eye}</svg>
${tag(64, phoneTop + (story ? 26 : 14), 1, 'يراجع كل تفصيلة', -3)}
${crop(lensX, lensY, 'design-sent', [147, 102, 100, 100], lens / 100, { corner: 999, ring: GOLD, shadow: '0 34px 60px -18px rgba(22,19,15,.55),0 10px 24px -8px rgba(22,19,15,.3)' })}
${tag(64, lensY + lens + (story ? 34 : 22), 2, 'يوقّع بإصبعه', -2)}
${card(story ? 50 : 52, signTop, 'c-sign-card', Math.round(358 * signTimes), -2)}
${demoLine}
`;
}

const ADS = { A: notebook, B: whereIsMyThobe, C: wrongCollar };
const only = process.argv[2];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: 1920 } });
  for (const [name, ad] of Object.entries(ADS)) {
    if (only && only !== name) continue;
    for (const height of HEIGHTS) {
      // The page is a file the browser opens, not words handed to it: only a file may show the pictures beside it.
      writeFileSync(PAGE, `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>${CSS}</style></head><body><div class="c" style="height:${height}px">${ad(height)}</div></body></html>`);
      await page.goto(`file://${PAGE}`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await page.locator('.c').screenshot({ path: path.join(HERE, `khayt-${name}-${height}.png`) });
      console.log(`khayt-${name}-${height}.png`);
    }
  }
} finally {
  await browser.close();
  rmSync(PAGE, { force: true });
}
