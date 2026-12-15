// Prints the cache stamp (first 8 hex of sha256 over these files, in this order) that sw.js (AUDIO_VERSION) and
// audio/clips.json ("version") must carry. v28: js/speech.js is part of it (before, a change to speech.js alone
// left the stamp, and so the cache name, unchanged). Run: node tools/stamp.mjs   (or import { computeStamp }).
import fs from 'fs'; import path from 'path'; import crypto from 'crypto'; import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function stampFiles() {
  const imgs = ['cape', 'chip', 'cup', 'jet', 'pan', 'path', 'tap', 'tube', 'well'].map((n) => 'images/' + n + '.webp');
  const pats = fs.readdirSync(path.join(ROOT, 'audio/human/patterns')).filter((f) => f.endsWith('.mp3')).sort().map((f) => 'audio/human/patterns/' + f);
  return ['js/app.js', 'js/content.js', 'js/credits.js', 'js/speech.js', ...imgs, ...pats];
}
export function computeStamp() {
  const h = crypto.createHash('sha256');
  for (const f of stampFiles()) h.update(fs.readFileSync(path.join(ROOT, f)));
  return h.digest('hex').slice(0, 8);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(computeStamp());
