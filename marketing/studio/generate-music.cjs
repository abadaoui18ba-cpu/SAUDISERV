// Makes the quiet instrumental bed that sits under the reels' voiceover (ElevenLabs music).
//   ELEVENLABS_API_KEY=... node generate-music.cjs     ->  out/music/bed.mp3
// render-reels.cjs loops it, sets it well below the voice and ducks it while Mansour speaks.
// The key needs the Music permission. Never commit the key.
const fs = require('fs');
const path = require('path');

const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) { console.error('Set ELEVENLABS_API_KEY.'); process.exit(1); }
const PROMPT = [
  'Warm, modern, minimal instrumental for a confident product video made for traditional tailoring shops in Saudi Arabia.',
  'Soft hand percussion (frame drum, light darbuka), a gentle plucked oud motif, a warm synth pad and a steady soft pulse, about 100 BPM.',
  'Calm and optimistic, clean and uncluttered, steady energy from start to end with no big drops or build-ups.',
  'No vocals, no choir, no humming: it plays quietly under a spoken voiceover.',
].join(' ');

(async () => {
  const send = body => fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128', {
    method: 'POST', headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  let res = await send({ prompt: PROMPT, music_length_ms: 90000, force_instrumental: true });
  if (res.status === 422 || res.status === 400) res = await send({ prompt: PROMPT, music_length_ms: 90000 });
  if (!res.ok) { console.error(res.status, (await res.text()).slice(0, 300)); process.exit(1); }
  const file = path.join(__dirname, '..', 'out', 'music', 'bed.mp3');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  console.log('wrote', path.relative(process.cwd(), file));
})();
