// Run: node tools/v25-pictures-test.mjs  (needs a local server: python3 -m http.server 8765)
// v25: picture fixes. chip/cape/tube have real photos; hope, with, much have none (abstract words);
// jet/cup/pan photos replaced; bus has no photo (emoji); every picture loads and nothing overflows at 390 and 320 px.
// Also tests playLetter (an abandoned sound must not queue the keyword; Sentinel fix #2).
import { chromium } from 'playwright-core';
import fs from 'fs'; import vm from 'vm';
const ROOT = new URL('../', import.meta.url).pathname;
const ctx0 = { window: {} }; vm.createContext(ctx0); vm.runInContext(fs.readFileSync(ROOT + 'js/content.js', 'utf8'), ctx0);
const C = ctx0.window.CONTENT;
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
let failed = 0; const check = (n, c, i) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(i).slice(0, 500))); if (!c) failed++; };
const item = (id) => C.items.find((i) => i.id === id);
check('P-ch shows the chip photo', item('P-ch').img === 'chip');
check('P-a-e shows the cape photo', item('P-a-e').img === 'cape');
check('P-u-e shows the tube photo', item('P-u-e').img === 'tube');
check('word chip uses the chip photo', item('W-chip').img === 'chip');
for (const id of ['P-o-e', 'W-hope', 'W-with', 'W-much']) check(id + ': no picture and no emoji (abstract word)', !item(id).img && !item(id).emoji, item(id));
for (const id of ['L1-p', 'L1-c', 'L1-j']) check(id + ' still has a photo', !!item(id).img);
check('L1-b and W-missed have no bus photo (emoji only)', !item('L1-b').img && !item('W-missed').img && item('L1-b').emoji === '🚌' && item('W-missed').emoji === '🚌');
check('no L2/L3m bus photo either', C.items.filter((i) => /bus/.test(i.id) || i.w === 'bus').every((i) => !i.img), C.items.filter((i) => /bus/.test(i.id)).map((i) => i.id));
check('images/bus.webp is gone (no safe bus photo)', !fs.existsSync(ROOT + 'images/bus.webp'));
for (const s of ['chip', 'cape', 'tube', 'jet', 'cup', 'pan']) { const f = ROOT + 'images/' + s + '.webp'; check('images/' + s + '.webp exists, 5-100 KB', fs.existsSync(f) && fs.statSync(f).size > 5000 && fs.statSync(f).size < 100000); }
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=user-gesture-required'] });
async function open(id, w = 390) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, userAgent: IPHONE, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { localStorage.setItem('readAloud.v1', JSON.stringify({ started: true, done: {}, settings: {} })); window.__tts = []; speechSynthesis.speak = (u) => { window.__tts.push(u.text); setTimeout(() => u.onend && u.onend(), 30); }; });
  const p = await ctx.newPage(); await p.goto(BASE + '#/home'); await p.waitForSelector('.tile');
  await p.evaluate((id) => { location.hash = '#/lesson/' + id; }, id); await p.waitForTimeout(1200);
  return { ctx, p };
}
for (const w of [390, 320]) for (const id of ['L1-p', 'L1-c', 'L1-b', 'L2-bus', 'L3m-bus', 'W-missed', 'L1-j', 'P-ch', 'P-a-e', 'P-u-e', 'P-o-e', 'W-chip', 'W-much', 'W-with', 'W-hope']) {
  const { ctx, p } = await open(id, w);
  await p.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 8000 }).catch(() => {});
  const r = await p.evaluate(() => ({ imgs: [...document.images].map((i) => ({ src: i.src.split('/').pop(), ok: i.naturalWidth > 0 })), over: document.documentElement.scrollWidth > innerWidth + 1 }));
  check(w + 'px ' + id + ': every image loads, no sideways overflow', r.imgs.every((x) => x.ok) && !r.over, r);
  await ctx.close();
}
{ // Sentinel fix #2: tap the big letter twice while its sound is still loading. The keyword ("sun")
  // is a recorded clip, so count keyword clips in Speech.debugLog(): the first tap's abandoned
  // playLetter must not queue an extra keyword after the sound. NOTE: in headless Chrome this gives
  // the same clips on v24 code (a cancelled say() never resolves), so it guards behaviour; it does not
  // prove the early return changes anything here.
  const { ctx, p } = await open('L1-s');
  await ctx.route((u) => /\/audio\/human\/letters\//.test(u.pathname), async (r) => { await new Promise((s) => setTimeout(s, 3000)); r.continue(); });
  await p.evaluate(() => window.Speech.stop());
  await p.waitForTimeout(500);
  const mark = await p.evaluate(() => window.Speech.debugLog().length);
  await p.evaluate(() => document.querySelector('.big-letter').click());
  await p.waitForTimeout(900);
  await p.evaluate(() => document.querySelector('.big-letter').click());
  await p.waitForTimeout(12000);
  const log = await p.evaluate((m) => window.Speech.debugLog().slice(m).map((x) => x.how + ':' + x.key), mark);
  const kw = log.filter((x) => x === 'clip:sun').length, snd = log.filter((x) => x === 'clip:letters/s').length;
  check('playLetter: two taps while the sound loads play keyword, keyword, sound, keyword (no extra keyword)', snd >= 1 && kw === 3, { kw, snd, log });
  await ctx.close();
}
await b.close();
console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
