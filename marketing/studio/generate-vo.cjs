// Generates the Arabic voiceover for every reel scene with ElevenLabs.
//   ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=... node generate-vo.cjs [r05 r06 ...]
// Writes out/vo/<reel id>/<scene number>.mp3; render-reels.cjs then mixes them in.
// The key needs the "Text to Speech" permission. Never commit the key.
const fs = require('fs');
const path = require('path');
const { REELS } = require('./content.js');

const KEY = process.env.ELEVENLABS_API_KEY;
const VOICE = process.env.ELEVENLABS_VOICE_ID;
const MODEL = process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2';
if (!KEY || !VOICE) { console.error('Set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID (an Arabic male voice from your voice library).'); process.exit(1); }

const want = process.argv.slice(2);
(async () => {
  for (const reel of REELS.filter(r => !want.length || want.some(w => r.id.startsWith(w)))) {
    const dir = path.join(__dirname, '..', 'out', 'vo', reel.id);
    fs.mkdirSync(dir, { recursive: true });
    for (let i = 0; i < reel.scenes.length; i++) {
      const s = reel.scenes[i], file = path.join(dir, String(i + 1).padStart(2, '0') + '.mp3');
      if (!s.vo || fs.existsSync(file)) continue;
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: s.vo, model_id: MODEL, language_code: 'ar', voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.2 } }),
      });
      if (!res.ok) { console.error(reel.id, i + 1, res.status, (await res.text()).slice(0, 300)); process.exit(1); }
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      console.log(reel.id, i + 1, 'ok');
    }
  }
})();
