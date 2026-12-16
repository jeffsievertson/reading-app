// Run: node tools/whitney-patterns-test.mjs  (needs a local server: python3 -m http.server 8765)
// v27: the letter-pair / silent-e sounds are Whitney's recording (audio/human/patterns/<id>-<hash>.mp3),
// same format as her letter clips. lp has no usable take yet, so it keeps its earlier clip.
import { chromium } from 'playwright-core';
import fs from 'fs'; import { execFileSync } from 'child_process'; import crypto from 'crypto';
import { computeStamp } from './stamp.mjs';
const ROOT = new URL('../', import.meta.url).pathname;
const clips = JSON.parse(fs.readFileSync(ROOT + 'audio/clips.json', 'utf8'));
const cuts = JSON.parse(fs.readFileSync(ROOT + 'tools/audio/whitney-patterns-cuts.json', 'utf8')).cuts;
let failed = 0; const check = (n, c, i) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(i).slice(0, 500))); if (!c) failed++; };
const ids = Object.keys(cuts), have = ids.filter((i) => !cuts[i].missing), missing = ids.filter((i) => cuts[i].missing);
check('28 items in the cuts file, 27 cut + 1 missing (lp)', ids.length === 28 && have.length === 27 && missing.join() === 'lp', { n: ids.length, missing });
check('all 28 pattern keys still in clips.json', ids.every((i) => clips.patterns['patterns/' + i]));
const hashes = new Set(); const bad = [];
for (const id of have) {
  const rel = clips.patterns['patterns/' + id];
  const ok = new RegExp('^human/patterns/' + id.replace(/[-]/g, '\\-') + '-[0-9a-f]{8}\\.mp3$').test(rel) && fs.existsSync(ROOT + 'audio/' + rel);
  if (!ok) { bad.push({ id, rel, why: 'path/exists' }); continue; }
  const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels,bit_rate:format=duration', '-of', 'json', ROOT + 'audio/' + rel]).toString());
  const s = p.streams[0], d = +p.format.duration;
  if (s.codec_name !== 'mp3' || s.sample_rate !== '24000' || s.channels !== 1 || Math.abs(+s.bit_rate - 48000) > 2000 || d < 0.3 || d > 2) bad.push({ id, s, d });
  const h = crypto.createHash('sha256').update(fs.readFileSync(ROOT + 'audio/' + rel)).digest('hex'); if (hashes.has(h)) bad.push({ id, why: 'duplicate file' }); hashes.add(h);
}
check('27 Whitney pattern clips: human/patterns path, exist, mono 24 kHz 48 kbps MP3, 0.3-2 s, no duplicates', !bad.length, bad);
check('lp keeps its earlier clip (no Whitney take)', clips.patterns['patterns/lp'] === 'patterns/lp-ad6df97e.mp3' && fs.existsSync(ROOT + 'audio/patterns/lp-ad6df97e.mp3'));
check('no unreferenced old Kokoro pattern files left', fs.readdirSync(ROOT + 'audio/patterns').join() === 'lp-ad6df97e.mp3', fs.readdirSync(ROOT + 'audio/patterns'));
const SOUND_KEY = { sh: 'shh', ch: 'chuh', th: 'thh', 'th-voiced': 'dhh', ng: 'nng', st: 'st', nt: 'nt', nd: 'nd', mp: 'mp', nk: 'nk', lk: 'lk', pl: 'pl', tr: 'tr', dr: 'dr', fl: 'fl', sl: 'sl', gr: 'gr', str: 'str', es: 'iz', 'ed-id': 'id', 'a-e': 'long a', 'i-e': 'long i', 'o-e': 'long o', 'u-e': 'long u', 'e-e': 'long e' };
check('sound-hint keys (shh, chuh, ...) point at the same new files', Object.entries(SOUND_KEY).every(([id, k]) => clips.clips[k] === clips.patterns['patterns/' + id]), Object.entries(SOUND_KEY).filter(([id, k]) => clips.clips[k] !== clips.patterns['patterns/' + id]));
check("wh did not replace Whitney's letter w (wuh)", clips.clips.wuh && clips.clips.wuh.startsWith('human/letters/w-'));
const onDisk = []; (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) f.isDirectory() ? walk(d + '/' + f.name) : f.name.endsWith('.mp3') && onDisk.push((d + '/' + f.name).slice((ROOT + 'audio/').length)); })(ROOT + 'audio');
check('manifest (files) equals the mp3 files on disk', JSON.stringify(onDisk.sort()) === JSON.stringify([...clips.files].sort()), { disk: onDisk.length, files: clips.files.length });
const sw = fs.readFileSync(ROOT + 'sw.js', 'utf8');
check('sw.js stamp = clips.json version, cache is v31', new RegExp("AUDIO_VERSION = '" + clips.version + "'").test(sw) && /read-aloud-v31-/.test(sw), clips.version);
// v28: the stamp covers js/speech.js too (tools/stamp.mjs); sw.js and clips.json must carry the recomputed value
check('stamp in sw.js and clips.json = tools/stamp.mjs (app, content, credits, speech, 9 images, patterns)', clips.version === computeStamp() && sw.includes("AUDIO_VERSION = '" + computeStamp() + "'"), { clips: clips.version, now: computeStamp() });
// v27 pictures: slip, strap, mess have no picture (P-ss shows none either); tin, pin, trip keep their emoji
{
  const vm = await import('vm'); const w = {}; vm.runInNewContext(fs.readFileSync(ROOT + 'js/content.js', 'utf8'), { window: w, console });
  const C = w.CONTENT; const all = [...C.words, ...C.spellWords, ...C.startBlendWords, ...C.endWords];
  const find = (x) => all.find((e) => e.w === x);
  const pss = C.spellPatterns.find((e) => e.id === 'P-ss');
  const got = Object.fromEntries(['slip', 'strap', 'mess', 'tin', 'pin', 'trip'].map((x) => [x, find(x) ? find(x).emoji : 'NOT FOUND']));
  check('slip, strap, mess have no picture; tin, pin, trip keep their emoji', got.slip === '' && got.strap === '' && got.mess === '' && pss && pss.emoji === '' && got.tin && got.pin && got.trip && ![got.tin, got.pin, got.trip].includes('NOT FOUND'), got);
}
// in the app: the pattern lesson plays the new recording, only as a clip
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=user-gesture-required'] });
for (const [lesson, id] of [['P-sh', 'sh'], ['P-ng', 'ng'], ['P-ed', 'ed-id'], ['P-a-e', 'a-e']]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { localStorage.setItem('readAloud.v1', JSON.stringify({ started: true, done: {}, settings: {} })); window.__tts = []; speechSynthesis.speak = (u) => { window.__tts.push(u.text); setTimeout(() => u.onend && u.onend(), 30); }; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '#/home'); await p.waitForSelector('.tile'); await p.waitForFunction(() => window.Speech.clipCount() > 400);
  await p.evaluate((l) => { location.hash = '#/lesson/' + l; }, lesson); await p.waitForSelector('.big-letter');
  await p.waitForFunction((k) => window.Speech.debugLog().some((e) => e.key === k && e.how === 'clip'), 'patterns/' + id, { timeout: 30000 }).catch(() => {});
  const log = await p.evaluate(() => window.Speech.debugLog()); const mine = log.filter((e) => e.key === 'patterns/' + id);
  const want = clips.patterns['patterns/' + id];
  check(lesson + ': plays patterns/' + id + ' as a clip from ' + want, mine.length >= 1 && mine.every((e) => e.how === 'clip' && e.url && e.url.endsWith(want)), mine);
  check(lesson + ': built-in voice never speaks the sound, no page errors', !(await p.evaluate(() => window.__tts)).some((t) => /^(sh|shh|nng|ing|id|ay|a)$/i.test(t.trim())) && !errs.length, { errs });
  await ctx.close();
}
await b.close();
console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
