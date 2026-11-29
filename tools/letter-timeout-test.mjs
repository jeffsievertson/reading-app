// Run: node tools/letter-timeout-test.mjs  (needs a local server: python3 -m http.server 8765)
// v24: letter/pattern sound clips wait up to 8 s. Checks that (1) a fast clip starts with no
// added delay, (2) a clip that never arrives is dropped after about 8 s (no hang) and the next
// part still plays, never the built-in voice for the sound, (3) Speech.stop() ends the wait at once,
// (4) ordinary (non-sound) clips keep the old 1.5 s limit.
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=user-gesture-required'] });
let failed = 0;
const check = (n, c, i) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(i).slice(0, 500))); if (!c) failed++; };
async function open(route) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    localStorage.setItem('readAloud.v1', JSON.stringify({ started: true, done: {}, settings: {} }));
    window.__tts = []; speechSynthesis.speak = (u) => { window.__tts.push(u.text); setTimeout(() => u.onend && u.onend(), 30); };
  });
  const p = await ctx.newPage();
  await p.goto(BASE + '#/home'); await p.waitForSelector('.tile');
  await p.waitForFunction(() => window.Speech.clipCount() > 400);
  await p.locator('.top .icon-btn').last().tap().catch(() => {});
  await p.waitForTimeout(400);
  if (route) await route(ctx);
  return { ctx, p };
}
// 1. fast clip: say() takes about the clip length, no extra wait
{
  const { ctx, p } = await open();
  await p.evaluate(() => window.Speech.say({ clipName: 'letters/a', text: 'aah' })); // warm decode cache once
  const r = await p.evaluate(async () => { window.Speech.stop(); const t0 = performance.now(); await window.Speech.say({ clipName: 'letters/b', text: 'buh' }); const t = performance.now() - t0; const l = window.Speech.debugLog().filter((x) => x.key === 'letters/b' && x.how === 'clip').pop(); return { t, dur: l && l.dur, start: l && l.start }; });
  check('fast sound clip: starts almost at once (<0.5 s) and total ~ clip length', r.dur && r.start < 0.5 && r.t < (r.dur * 1000) + 1200, r);
  await ctx.close();
}
// 2. clip never loads: dropped at about 8 s, next part plays, no built-in voice for the sound
{
  const { ctx, p } = await open(async (c) => { await c.route('**/audio/human/letters/a-*', () => { /* never answered */ }); });
  const r = await p.evaluate(async () => {
    window.Speech.stop(); const t0 = performance.now();
    await window.Speech.say([{ clipName: 'letters/a', text: 'aah', pause: 100 }, { text: 'apple' }]);
    return { t: performance.now() - t0, log: window.Speech.debugLog().filter((x) => /^(letters\/a|apple)$/.test(x.key)).map((x) => x.how + ':' + x.key + (x.reason ? '(' + x.reason + ')' : '')), tts: window.__tts };
  });
  check('never-loading sound: falls through after about 8 s, not before 7.5 s or after 10.5 s', r.t > 7500 && r.t < 10500, r);
  check('never-loading sound: logged as clip-timeout skip, next word still plays as a clip', r.log.includes('skip:letters/a(clip-timeout)') && r.log.includes('clip:apple'), r);
  check('never-loading sound: built-in voice never says the sound', !r.tts.some((t) => /aah/i.test(t)), r.tts);
  await ctx.close();
}
// 3. stop() during the long wait: a new line must play at once (the old wait must not block it),
//    and the cancelled line never plays anything later (stop() clears its timers, as before v24).
{
  const { ctx, p } = await open(async (c) => { await c.route('**/audio/human/letters/a-*', () => {}); });
  const r = await p.evaluate(async () => {
    window.Speech.stop(); const t0 = performance.now();
    const old = window.Speech.say([{ clipName: 'letters/a', text: 'aah' }, { text: 'apple' }]);
    await new Promise((s) => setTimeout(s, 700)); window.Speech.stop();
    const t1 = performance.now(); const ok = await window.Speech.say({ clipName: 'letters/b', text: 'buh' }); const tNew = performance.now() - t1;
    const l = window.Speech.debugLog().filter((x) => x.key === 'letters/b' && x.how === 'clip').pop();
    await new Promise((s) => setTimeout(s, 9000));
    const late = window.Speech.debugLog().filter((x) => x.key === 'apple' || x.key === 'letters/a').map((x) => x.how + ':' + x.key + (x.reason || '')); const tts = window.__tts.slice();
    return { ok, tNew, start: l && l.start, late, tts };
  });
  check('after stop(), the next line plays at once while the old wait is pending', r.ok !== false && r.tNew < 2500 && r.start < 0.5, r);
  check('the cancelled line plays nothing 9 s later (no late "aah"/apple, no built-in voice)', !r.late.some((x) => x.startsWith('clip')) && !r.tts.length, r);
  await ctx.close();
}
// 4. non-sound clip keeps 1.5 s limit
{
  const { ctx, p } = await open(async (c) => { await c.route('**/audio/af_heart/t/apple-*', () => {}); });
  const r = await p.evaluate(async () => { window.Speech.stop(); const t0 = performance.now(); await window.Speech.say([{ text: 'apple' }, { text: 'bus' }]); return { t: performance.now() - t0, log: window.Speech.debugLog().filter((x) => /^(apple|bus)$/.test(x.key)).map((x) => x.how + ':' + x.key + (x.reason ? '(' + x.reason + ')' : '')) }; });
  check('ordinary clip: still gives up after about 1.5 s (not 8 s)', r.t < 5000 && r.log.some((x) => x.startsWith('clip:bus')), r);
  await ctx.close();
}
await b.close();
console.log(failed ? failed + ' FAILED' : 'all passed');
process.exit(failed ? 1 : 0);
