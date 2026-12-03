// Run: node tools/v26-pictures-test.mjs  (needs a local server: python3 -m http.server 8765)
// v26: tap, well and path have real photos; wish, wished, last, must, plan, made have no picture
// (abstract words); every changed card loads its image and fits at 390 and 320 px.
import { chromium } from 'playwright-core';
import fs from 'fs'; import vm from 'vm';
const ROOT = new URL('../', import.meta.url).pathname;
const c0 = { window: {} }; vm.createContext(c0); vm.runInContext(fs.readFileSync(ROOT + 'js/content.js', 'utf8'), c0);
const C = c0.window.CONTENT;
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
let failed = 0; const check = (n, c, i) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(i).slice(0, 500))); if (!c) failed++; };
const item = (id) => C.items.find((i) => i.id === id);
check('L2-tap uses the tap photo', item('L2-tap').img === 'tap');
check('W-well uses the well photo', item('W-well').img === 'well');
check('W-path and P-th use the path photo', item('W-path').img === 'path' && item('P-th').img === 'path');
for (const id of ['W-wish', 'W-wished', 'W-last', 'W-must', 'W-plan', 'W-made']) check(id + ': no picture and no emoji (abstract word)', !item(id).img && !item(id).emoji, item(id));
for (const id of ['W-that', 'W-when', 'W-late', 'W-like', 'W-life', 'W-rest', 'W-think', 'W-went', 'W-best', 'W-bills', 'W-pass', 'W-back', 'L2-top', 'L2-sat', 'L2-sit', 'L1-z', 'L2-yes', 'L1-u']) check(id + ': emoji kept', !!item(id).emoji && !item(id).img, item(id));
for (const s of ['tap', 'well', 'path']) { const f = ROOT + 'images/' + s + '.webp'; check('images/' + s + '.webp exists, 5-100 KB', fs.existsSync(f) && fs.statSync(f).size > 5000 && fs.statSync(f).size < 100000); }
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=user-gesture-required'] });
for (const w of [390, 320]) for (const id of ['L2-tap', 'W-well', 'W-path', 'P-th', 'W-wish', 'W-wished', 'W-last', 'W-must', 'W-plan', 'W-made']) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, userAgent: IPHONE, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { localStorage.setItem('readAloud.v1', JSON.stringify({ started: true, done: {}, settings: {} })); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '#/lesson/' + id); await p.waitForSelector('.foot'); await p.waitForTimeout(800);
  await p.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 8000 }).catch(() => {});
  const r = await p.evaluate(() => ({ imgs: [...document.images].map((i) => ({ src: i.src.split('/').pop(), ok: i.naturalWidth > 0 })), over: document.documentElement.scrollWidth > innerWidth + 1, tiles: document.querySelectorAll('.tile-letter').length }));
  check(w + 'px ' + id + ': images load, no sideways overflow, no page errors', r.imgs.every((x) => x.ok) && !r.over && !errs.length, { r, errs });
  await ctx.close();
}
await b.close();
console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
