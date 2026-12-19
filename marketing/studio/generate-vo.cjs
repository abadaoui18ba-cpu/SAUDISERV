// Generates the Arabic voiceover for every reel scene with ElevenLabs, with word timings.
//   ELEVENLABS_API_KEY=... node generate-vo.cjs [r05 r13 ...] [--check]
// Voice: Mansour (Saudi, made for ads) unless ELEVENLABS_VOICE_ID is set. Model: eleven_v4.
// Writes out/vo/<reel id>/NN.mp3 plus out/vo/<reel id>/vo.json (each line's text and word
// timings). render-reels.cjs mixes the clips in, and the reel template cues taps to the words.
// A clip is made again only when its text, voice or model changes.
// --check transcribes each new clip back (Speech to Text) and redoes it if the words differ.
// The key needs Text to Speech (and Speech to Text for --check). Never commit the key.
const fs = require('fs');
const path = require('path');
const { REELS } = require('./content.js');

const KEY = process.env.ELEVENLABS_API_KEY;
const VOICE = process.env.ELEVENLABS_VOICE_ID || '5HAezIQAaoSgJypcI0NP'; // Mansour - Saudi, natural and expressive
const MODEL = process.env.ELEVENLABS_MODEL || 'eleven_v4';
const API = 'https://api.elevenlabs.io/v1';
if (!KEY) { console.error('Set ELEVENLABS_API_KEY.'); process.exit(1); }

const args = process.argv.slice(2), check = args.includes('--check');
const MIN_MATCH = parseFloat(process.env.VO_MIN_MATCH || '0.9'); // --check redoes a clip below this
const want = args.filter(a => !a.startsWith('--'));
const tokens = s => s.replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
function similarity(a, b) { // 2 x longest common subsequence / total, over words
  const x = tokens(a), y = tokens(b), L = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) L[i][j] = x[i - 1] === y[j - 1] ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1]);
  return (2 * L[x.length][y.length]) / Math.max(1, x.length + y.length);
}
function words(al) { // characters with times -> [word, start, end]
  const out = []; let w = '', s0 = 0, e0 = 0;
  al.characters.forEach((c, i) => {
    if (/\s/.test(c)) { if (w) out.push([w, +s0.toFixed(3), +e0.toFixed(3)]); w = ''; return; }
    if (!w) s0 = al.character_start_times_seconds[i];
    w += c; e0 = al.character_end_times_seconds[i];
  });
  if (w) out.push([w, +s0.toFixed(3), +e0.toFixed(3)]);
  return out;
}
async function call(url, init, tries = 3) {
  for (let k = 1; ; k++) {
    const res = await fetch(url, init);
    if (res.ok) return res;
    const body = (await res.text()).slice(0, 300);
    if (k >= tries || ![429, 500, 502, 503, 504].includes(res.status)) throw new Error(`${res.status} ${body}`);
    await new Promise(r => setTimeout(r, 1500 * k));
  }
}
async function speak(text, prev, next) {
  const res = await call(`${API}/text-to-speech/${VOICE}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, model_id: MODEL, language_code: 'ar', previous_text: prev || undefined, next_text: next || undefined }),
  });
  const d = await res.json();
  return { audio: Buffer.from(d.audio_base64, 'base64'), words: words(d.alignment) };
}
async function transcribe(audio) {
  const fd = new FormData();
  fd.append('model_id', 'scribe_v2'); fd.append('language_code', 'ara');
  fd.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'clip.mp3');
  const res = await call(`${API}/speech-to-text`, { method: 'POST', headers: { 'xi-api-key': KEY }, body: fd });
  return (await res.json()).text || '';
}

(async () => {
  for (const reel of REELS.filter(r => !want.length || want.some(w => r.id.startsWith(w)))) {
    const dir = path.join(__dirname, '..', 'out', 'vo', reel.id), mf = path.join(dir, 'vo.json');
    fs.mkdirSync(dir, { recursive: true });
    const old = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : { scenes: [] };
    const man = { voice: VOICE, model: MODEL, scenes: [] };
    for (let i = 0; i < reel.scenes.length; i++) {
      const s = reel.scenes[i], name = String(i + 1).padStart(2, '0') + '.mp3', file = path.join(dir, name);
      if (!s.vo) { man.scenes.push(null); if (fs.existsSync(file)) fs.unlinkSync(file); continue; }
      const was = old.scenes[i];
      if (was && was.text === s.vo && old.voice === VOICE && old.model === MODEL && fs.existsSync(file)) { man.scenes.push(was); continue; }
      const prev = reel.scenes[i - 1] && reel.scenes[i - 1].vo, next = reel.scenes[i + 1] && reel.scenes[i + 1].vo;
      let best = null;
      for (let attempt = 1; attempt <= (check ? 3 : 1); attempt++) {
        const got = await speak(s.vo, prev, next);
        got.match = check ? similarity(s.vo, await transcribe(got.audio)) : null;
        if (!best || got.match > best.match) best = got;
        if (!check || got.match >= MIN_MATCH) break;
        console.log(`  ${reel.id} ${name}: transcript match ${got.match.toFixed(2)}, trying again`);
      }
      fs.writeFileSync(file, best.audio);
      man.scenes.push({ file: name, text: s.vo, words: best.words, ...(check ? { match: +best.match.toFixed(2) } : {}) });
      console.log(reel.id, name, check ? `match ${best.match.toFixed(2)}` : 'ok');
    }
    fs.writeFileSync(mf, JSON.stringify(man, null, 1));
  }
})().catch(e => { console.error(e.message); process.exit(1); });
