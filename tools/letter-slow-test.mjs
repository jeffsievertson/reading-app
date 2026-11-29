// Run: node tools/letter-slow-test.mjs  (needs a local server: python3 -m http.server 8765)
// Regression (Chyann's report, Nov 28 2026): when a letter or pattern sound clip is slow to
// load (cold cache, weak signal), the lesson used to skip the sound silently after 1.5 s
// ("It makes the sound ..." and then nothing). Sound clips now wait up to 8 s.
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=user-gesture-required'] });
let failed = 0;
const check = (n, c, i) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(i).slice(0, 500))); if (!c) failed++; };
for (const [id, sel, clip, dir] of [['L1-a', '.big-letter', 'letters/a', '**/audio/human/**'], ['L1-s', '.big-letter', 'letters/s', '**/audio/human/**'], ['P-sh', '.big-letter', 'patterns/sh', '**/audio/patterns/**']]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    localStorage.setItem('readAloud.v1', JSON.stringify({ started: true, done: {}, settings: {} }));
    window.__tts = []; speechSynthesis.speak = (u) => { window.__tts.push(u.text); setTimeout(() => u.onend && u.onend(), 30); };
  });
  const p = await ctx.newPage();
  await p.goto(BASE + '#/home'); await p.waitForSelector('.tile');
  await p.waitForFunction(() => window.Speech.clipCount() > 400);
  await p.locator('.top .icon-btn').last().tap().catch(() => {});
  await p.waitForTimeout(300);
  await ctx.route(dir, async (r) => { await new Promise((s) => setTimeout(s, 2500)); r.continue(); });
  await p.evaluate((id) => { location.hash = '#/lesson/' + id; }, id);
  await p.waitForSelector(sel);
  await p.waitForTimeout(15000);
  const log = await p.evaluate(() => window.Speech.debugLog());
  const mine = log.filter((x) => x.key === clip);
  const heard = mine.filter((x) => x.how === 'clip').length, skipped = mine.filter((x) => x.how === 'skip');
  check(id + ': slow sound clip is still played (not skipped)', heard >= 2 && !skipped.length, { heard, skipped });
  const tts = await p.evaluate(() => window.__tts);
  check(id + ': built-in voice never speaks the sound', !tts.some((t) => /sss|aah|shh/i.test(t)), tts);
  await ctx.close();
}
await b.close();
console.log(failed ? failed + ' FAILED' : 'all passed');
process.exit(failed ? 1 : 0);
