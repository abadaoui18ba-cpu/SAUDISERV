// Renders every reel in content.js to out/reels/<id>.mp4 (1080x1920, 30 fps) with sound.
//   node render-reels.cjs                 all reels
//   node render-reels.cjs r05 r13         only ids that start with these
//   node render-reels.cjs --stills[=DIR]  two PNGs per scene, for review (default out/stills)
// Sound, all optional:
//   voiceover  out/vo/<id>/NN.mp3 + vo.json (generate-vo.cjs): each line starts as its scene does,
//              scenes stretch to fit it, and taps land on the words (vo.json has the word timings)
//   UI sounds  assets/sfx/*.wav (make-sfx.py) at the taps, typing and transitions the template logs
//   music      out/music/bed.mp3 (generate-music.cjs), well under the voice and ducked while it speaks
const { chromium } = require('playwright');
const { spawn, spawnSync, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { REELS } = require('./content.js');

const FPS = 30, SR = 48000;
const VOICE_LUFS = -15, MUSIC_LUFS = -26; // loudness of each mono layer. Both channels carry it in full, so a reel measures about -14 LUFS, as loud as most of TikTok and Instagram
const VO_TEMPO = 1.12; // the voice is played 12% faster (same pitch): Mansour reads slowly for a reel
const SFX_PEAK = { tap: 0.16, type: 0.08, whoosh: 0.1, chime: 0.2 };   // peak level of each UI sound
const CEILING = 0.84; // the limiter keeps peaks under -1.5 dBFS

const args = process.argv.slice(2);
const stillsArg = args.find(a => a.startsWith('--stills'));
const want = args.filter(a => !a.startsWith('--'));
const list = REELS.filter(r => !want.length || want.some(w => r.id.startsWith(w)));
const out = p => path.join(__dirname, '..', 'out', p);
const stillsDir = stillsArg && (stillsArg.split('=')[1] || out('stills'));
const brand = fs.readFileSync(path.join(__dirname, 'brand.json'), 'utf8');
const thobe = 'data:image/webp;base64,' + fs.readFileSync(path.join(__dirname, 'assets', 'thobe-front.webp')).toString('base64');

const duration = f => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());
function lufs(f) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /"input_i"\s*:\s*"(-?[\d.]+)"/.exec(r.stderr);
  return m ? parseFloat(m[1]) : -20;
}

// The voiceover clips of one reel, with their length, loudness and word timings.
function voiceover(reel) {
  const dir = out('vo/' + reel.id), mf = path.join(dir, 'vo.json');
  const man = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : { scenes: [] };
  return reel.scenes.map((s, i) => {
    const file = path.join(dir, String(i + 1).padStart(2, '0') + '.mp3'), m = man.scenes[i];
    if (!s.vo || !fs.existsSync(file)) return null;
    if (m && m.text !== s.vo) { console.warn(`${reel.id} scene ${i + 1}: the voiceover is for an older line; run generate-vo.cjs`); return null; }
    const w = ((m && m.words) || []).map(([x, a, b]) => [x, +(a / VO_TEMPO).toFixed(3), +(b / VO_TEMPO).toFixed(3)]);
    return { file, d: +(duration(file) / VO_TEMPO).toFixed(3), w, lufs: lufs(file) };
  });
}

// The UI sounds, mixed into one mono track at the times the template logged.
function readWav(f) {
  const b = fs.readFileSync(f);
  for (let p = 12, ch = 1; p < b.length;) {
    const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4);
    if (id === 'fmt ') ch = b.readUInt16LE(p + 10);
    if (id === 'data') { const s = new Float32Array(n / 2 / ch); for (let i = 0; i < s.length; i++) s[i] = b.readInt16LE(p + 8 + i * 2 * ch) / 32768; return s; }
    p += 8 + n + (n & 1);
  }
  throw new Error('no audio in ' + f);
}
const SOUNDS = Object.fromEntries(Object.keys(SFX_PEAK).map(k => {
  const s = readWav(path.join(__dirname, 'assets', 'sfx', k + '.wav')), peak = s.reduce((m, x) => Math.max(m, Math.abs(x)), 0) || 1;
  return [k, s.map(x => x * SFX_PEAK[k] / peak)];
}));
function sfxTrack(events, length, file) {
  const sr = 44100, buf = new Float32Array(Math.ceil((length + 1) * sr));
  for (const e of events) {
    const s = SOUNDS[e.k], o = Math.round(e.t * sr);
    if (s) for (let i = 0; i < s.length && o + i < buf.length; i++) buf[o + i] += s[i];
  }
  const w = Buffer.alloc(44 + buf.length * 2);
  w.write('RIFF', 0); w.writeUInt32LE(36 + buf.length * 2, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16);
  w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(sr, 24); w.writeUInt32LE(sr * 2, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34);
  w.write('data', 36); w.writeUInt32LE(buf.length * 2, 40);
  for (let i = 0; i < buf.length; i++) w.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(buf[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, w);
}

const BED = out('music/bed.mp3'), bedLufs = fs.existsSync(BED) ? lufs(BED) : null;
function audioGraph(vo, starts, voAt, length, sfxFile) {
  const inputs = ['-i', sfxFile], f = [`[1:a]aresample=${SR},aformat=sample_fmts=fltp:channel_layouts=mono[sfx]`], mix = ['[sfx]'];
  let n = 2;
  const lines = [];
  vo.forEach((v, i) => {
    if (!v) return;
    inputs.push('-i', v.file);
    f.push(`[${n}:a]aresample=${SR},aformat=sample_fmts=fltp:channel_layouts=mono,rubberband=tempo=${VO_TEMPO},volume=${(VOICE_LUFS - v.lufs).toFixed(2)}dB,adelay=${Math.round((starts[i] + voAt) * 1000)}:all=1[v${n}]`);
    lines.push(`[v${n}]`); n++;
  });
  if (lines.length) {
    f.push(`${lines.join('')}${lines.length > 1 ? `amix=inputs=${lines.length}:normalize=0:duration=longest,` : ''}apad,atrim=0:${length.toFixed(3)},asplit=2[vo][key]`);
    mix.push('[vo]');
  }
  if (bedLufs != null) {
    inputs.push('-stream_loop', '-1', '-i', BED);
    f.push(`[${n}:a]aresample=${SR},aformat=sample_fmts=fltp:channel_layouts=mono,volume=${(MUSIC_LUFS - bedLufs).toFixed(2)}dB,atrim=0:${length.toFixed(3)},afade=t=in:d=0.8,afade=t=out:st=${Math.max(0, length - 1.5).toFixed(3)}:d=1.5[bed0]`);
    if (lines.length) f.push('[bed0][key]sidechaincompress=threshold=0.03:ratio=3:attack=40:release=600[bed]');
    else f.push('[bed0]anull[bed]');
    mix.push('[bed]'); n++;
  } else if (lines.length) f.push('[key]anullsink');
  f.push(`${mix.join('')}${mix.length > 1 ? `amix=inputs=${mix.length}:normalize=0:duration=first,` : ''}atrim=0:${length.toFixed(3)},alimiter=limit=${CEILING}:level=false,pan=stereo|c0=c0|c1=c0[a]`);
  return { inputs, filter: f.join(';') };
}

async function openReel(browser, reel, vo) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const voJs = JSON.stringify(vo.map(v => v && { d: v.d, w: v.w }));
  await page.route('**/reel.html*', route => {
    const html = fs.readFileSync(path.join(__dirname, 'reel.html'), 'utf8')
      .replace('__BRAND__', () => brand).replace('__VO__', () => voJs).replace('__THOBE__', () => thobe);
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
  });
  page.on('pageerror', e => { console.error(reel.id, e.message); process.exitCode = 1; });
  await page.goto('file://' + path.join(__dirname, 'reel.html') + '?id=' + reel.id);
  await page.evaluate(() => window.READY);
  return page;
}

async function renderReel(browser, reel) {
  const vo = voiceover(reel);
  const page = await openReel(browser, reel, vo);
  const { length, starts, voAt, events } = await page.evaluate(() => ({ length: window.DURATION, starts: window.STARTS, voAt: window.VO_AT, events: window.SFX }));
  const sfxFile = path.join(os.tmpdir(), `khayt-${reel.id}-sfx.wav`);
  sfxTrack(events, length, sfxFile);
  const a = audioGraph(vo, starts, voAt, length, sfxFile);
  const file = out('reels/' + reel.id + '.mp4');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    ...a.inputs, '-filter_complex', a.filter, '-map', '0:v', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '192k', '-ar', String(SR), '-t', length.toFixed(3), '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => ff.on('close', c => c ? rej(new Error(reel.id + ': ffmpeg ' + c)) : res()));
  const frames = Math.round(length * FPS);
  for (let i = 0; i < frames; i++) {
    await page.evaluate(t => window.seek(t), i / FPS);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await done; await page.close(); fs.unlinkSync(sfxFile);
  console.log(reel.id, length.toFixed(1) + 's', `${vo.filter(Boolean).length} voice lines, ${events.length} sounds`, (fs.statSync(file).size / 1e6).toFixed(1) + ' MB');
}

async function renderStills(browser, reel) {
  const page = await openReel(browser, reel, voiceover(reel));
  const { starts, durs } = await page.evaluate(() => ({ starts: window.STARTS, durs: window.DURS }));
  for (let i = 0; i < starts.length; i++) {
    for (const [tag, at] of [['a', starts[i] + durs[i] * 0.45], ['b', starts[i] + durs[i] - 0.05]]) {
      await page.evaluate(x => window.seek(x), at);
      await page.screenshot({ path: path.join(stillsDir, `${reel.id}-${String(i + 1).padStart(2, '0')}${tag}.png`) });
    }
  }
  await page.close();
}

(async () => {
  fs.mkdirSync(stillsDir || out('reels'), { recursive: true });
  const browser = await chromium.launch();
  const queue = [...list];
  const worker = async () => { for (let r; (r = queue.shift());) await (stillsDir ? renderStills : renderReel)(browser, r); };
  await Promise.all(Array.from({ length: stillsDir ? 4 : 3 }, worker));
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
