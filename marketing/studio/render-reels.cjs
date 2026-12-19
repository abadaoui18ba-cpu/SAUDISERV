// Renders every reel in content.js to out/reels/<id>.mp4 (1080x1920, 30 fps).
//   node render-reels.cjs            all reels
//   node render-reels.cjs r05 r06    only ids that start with these
//   node render-reels.cjs --stills   one PNG per scene into out/stills (for review)
// If out/vo/<id>/NN.mp3 exists (see generate-vo.cjs) the voiceover is mixed in at each
// scene start; out/music/bed.mp3, if present, is laid under it. Otherwise the track is silent.
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { REELS } = require('./content.js');

const FPS = 30;
const args = process.argv.slice(2);
const stills = args.includes('--stills');
const want = args.filter(a => !a.startsWith('--'));
const list = REELS.filter(r => !want.length || want.some(w => r.id.startsWith(w)));
const out = p => path.join(__dirname, '..', 'out', p);
const brand = fs.readFileSync(path.join(__dirname, 'brand.json'), 'utf8');

async function openReel(browser, id) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await page.route('**/reel.html*', async route => {
    const html = fs.readFileSync(path.join(__dirname, 'reel.html'), 'utf8').replace('__BRAND__', brand);
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
  });
  page.on('pageerror', e => { console.error(id, e.message); process.exitCode = 1; });
  await page.goto('file://' + path.join(__dirname, 'reel.html') + '?id=' + id);
  await page.evaluate(() => window.READY);
  return page;
}

function audioArgs(reel, duration) {
  const voDir = out('vo/' + reel.id), bed = out('music/bed.mp3');
  const inputs = [], filters = [], mix = [];
  let t = 0, n = 1;
  reel.scenes.forEach((s, i) => {
    const f = path.join(voDir, String(i + 1).padStart(2, '0') + '.mp3');
    if (fs.existsSync(f)) { inputs.push('-i', f); filters.push(`[${n}:a]adelay=${Math.round((t + 0.25) * 1000)}:all=1[v${n}]`); mix.push(`[v${n}]`); n++; }
    t += s.dur;
  });
  if (fs.existsSync(bed)) { inputs.push('-stream_loop', '-1', '-i', bed); filters.push(`[${n}:a]volume=${mix.length ? 0.22 : 0.7},afade=t=out:st=${duration - 1}:d=1[bed]`); mix.push('[bed]'); n++; }
  if (!mix.length) return { inputs: ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo'], map: ['-map', '1:a'], filter: [] };
  filters.push(`${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=longest,alimiter=limit=0.95[a]`);
  return { inputs, map: ['-map', '[a]'], filter: ['-filter_complex', filters.join(';')] };
}

async function renderReel(browser, reel) {
  const page = await openReel(browser, reel.id);
  const duration = await page.evaluate(() => window.DURATION);
  const frames = Math.round(duration * FPS);
  const file = out('reels/' + reel.id + '.mp4');
  const a = audioArgs(reel, duration);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    ...a.inputs, ...a.filter, '-map', '0:v', ...a.map,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '160k', '-t', duration.toFixed(3), '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => ff.on('close', c => c ? rej(new Error('ffmpeg ' + c)) : res()));
  for (let f = 0; f < frames; f++) {
    await page.evaluate(t => window.seek(t), f / FPS);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await done; await page.close();
  console.log(reel.id, duration.toFixed(1) + 's', (fs.statSync(file).size / 1e6).toFixed(1) + ' MB');
}

async function renderStills(browser, reel) {
  const page = await openReel(browser, reel.id);
  let t = 0;
  for (let i = 0; i < reel.scenes.length; i++) {
    const s = reel.scenes[i];
    for (const [tag, at] of [['a', t + s.dur * 0.45], ['b', t + s.dur - 0.05]]) {
      await page.evaluate(x => window.seek(x), at);
      await page.screenshot({ path: out(`stills/${reel.id}-${i + 1}${tag}.png`) });
    }
    t += s.dur;
  }
  await page.close();
}

(async () => {
  for (const d of ['reels', 'stills']) fs.mkdirSync(out(d), { recursive: true });
  const browser = await chromium.launch();
  const queue = [...list];
  const worker = async () => { for (let r; (r = queue.shift());) await (stills ? renderStills : renderReel)(browser, r); };
  await Promise.all(Array.from({ length: stills ? 4 : 3 }, worker));
  await browser.close();
})();
