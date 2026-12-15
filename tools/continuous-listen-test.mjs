// Run: node tools/continuous-listen-test.mjs  (needs local server on :8765; BASE=<url> for another build)
// v28: a verse said with pauses between phrases must NOT be cut off at the first pause.
// Fake recognizer that behaves like Chrome / Edge / Safari recognition: with continuous=false it ends after the
// first phrase (result + onend, ~1 s after the speaker pauses); with continuous=true it keeps going and sends
// interim + final results for every phrase. 'ios-ends' mode closes the session after each phrase even in
// continuous mode (what iOS tends to do), so the app has to start a new session.
// What this proves: the app's own listen logic. It does NOT prove what a real Windows or iPhone recognizer does.
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
let failed = 0; const results = [];
const check = (n, c, i) => { results.push((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + String(JSON.stringify(i)).slice(0, 600))); if (!c) failed++; };
const VERSE = 'I can do all things through Christ which strengtheneth me.';
// phrases: [startMs, endMs, text] counted from the first start(); the speaker pauses 1.6 s between phrases
const SCRIPT = [[500, 1300, 'I can do'], [2900, 4100, 'all things through Christ'], [5700, 6800, 'which strengtheneth me']];

async function open(id, mode, script) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(([mode, script]) => {
    localStorage.setItem('readAloud.v1', JSON.stringify({ started: true, done: {}, settings: {} }));
    window.__starts = 0; window.__flags = []; window.__T0 = 0;
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() {
        const me = this; const t0 = Date.now(); if (!window.__T0) window.__T0 = t0; const base = t0 - window.__T0;
        window.__starts++; window.__flags.push({ continuous: this.continuous, interim: this.interimResults });
        const tm = (f, ms) => setTimeout(() => { if (!me.dead) f(); }, Math.max(0, ms));
        const sess = []; // results of this session: arrays of {transcript}
        const send = (final) => { const r = sess.map((s) => { const a = [{ transcript: s.t }]; a.isFinal = s.final; return a; }); me.onresult && me.onresult({ results: r }); };
        tm(() => { me.onstart && me.onstart(); me.onaudiostart && me.onaudiostart(); }, 30);
        let first = true;
        for (const [s, e, text] of script) {
          if (s < base - 50) continue;            // already said before this session started
          const words = text.split(' ');
          tm(() => { me.onsoundstart && me.onsoundstart(); me.onspeechstart && me.onspeechstart(); }, s - base);
          if (!text) continue;                    // sound only (a fan, a TV): never any words
          if (!this.continuous) {
            if (!first) break; first = false;     // continuous=false: one phrase only, then the session ends ~1 s after the pause
            tm(() => { sess.push({ t: text, final: true }); send(); me.onend && me.onend(); }, e + 1000 - base);
            break;
          }
          first = false;
          words.forEach((w, i) => tm(() => { sess[sess.length > 0 && !sess[sess.length - 1].final ? sess.length - 1 : sess.length] = { t: words.slice(0, i + 1).join(' '), final: false }; send(); }, s + (e - s) * (i + 1) / words.length - base));
          tm(() => { sess[sess.length - 1] = { t: text, final: true }; send(); if (mode === 'ios-ends') me.onend && me.onend(); }, e + 900 - base);
          if (mode === 'ios-ends') break;
          if (mode === 'net-error' || mode === 'denied') {   // the recognizer dies with an error right after the first phrase
            tm(() => { me.onerror && me.onerror({ error: mode === 'denied' ? 'not-allowed' : 'network' }); me.onend && me.onend(); }, e + 1000 - base);
            break;
          }
        }
      }
      stop() { if (this.dead) return; this.dead = true; this.onend && this.onend(); }
      abort() { this.dead = true; this.onerror && this.onerror({ error: 'aborted' }); this.onend && this.onend(); }
    };
  }, [mode, script]);
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(BASE + '#/lesson/' + id);
  await p.locator('.foot .primary').click();
  await p.waitForSelector('.say-target');
  await p.waitForTimeout(400);
  // record what listen() resolves with
  await p.evaluate(() => { const S = window.Speech; const o = S.listen; window.__res = []; S.listen = (opts) => { window.__opts = { continuous: opts.continuous, maxListen: opts.maxListen, pauseMs: opts.pauseMs, slow: opts.slowPauseMs, hasIsDone: !!opts.isDone, hasIsGood: !!opts.isGood, listenWindow: opts.timeout }; const t = Date.now(); return o(opts).then((r) => { window.__res.push({ ...r, ms: Date.now() - t }); return r; }); }; });
  return { ctx, p, errors };
}
const res = (p) => p.evaluate(() => window.__res);
const ok = (p, target) => p.evaluate((t) => { const r = window.__res[0]; return !!r && r.ok && window.Speech.matches(t, r.alts, window.CONTENT.homophones); }, VERSE);
const VID = 'L4-kjv-philippians-4-13';

// 1. verse, real-ish recognizer, speaker pauses 1.6 s between phrases
for (const mode of ['normal', 'ios-ends']) {
  const { ctx, p, errors } = await open(VID, mode, SCRIPT);
  await p.locator('.foot .mic').click();
  await p.waitForFunction(() => window.__res.length > 0, null, { timeout: 25000 }).catch(() => {});
  const r = await res(p); const o = await p.evaluate(() => window.__opts); const fl = await p.evaluate(() => window.__flags);
  check(mode + ': verse listen asks for continuous + isDone + 30 s+ cap', o && o.continuous && o.hasIsDone && o.maxListen >= 30000, o);
  check(mode + ': recognizer got continuous=true, interimResults=true', fl[0] && fl[0].continuous === true && fl[0].interim === true, fl);
  check(mode + ': whole verse heard (not just the first phrase)', r[0] && r[0].ok && /strengtheneth me/.test(r[0].alts[0]) && /^i can do/i.test(r[0].alts[0]), r);
  check(mode + ': the whole verse matches the target', await ok(p, VERSE), r);
  if (mode === 'ios-ends') check('ios-ends: the app started a new session (starts >= 2)', (await p.evaluate(() => window.__starts)) >= 2, await p.evaluate(() => window.__starts));
  check(mode + ': ended soon after the last word, not at the cap', r[0] && r[0].ms < 10500, r[0] && r[0].ms);
  await p.waitForTimeout(800);
  check(mode + ': lesson accepted it (no "Not quite" status)', !(await p.locator('.status.no').count()), await p.locator('.status').allTextContents());
  check(mode + ': no page errors', errors.length === 0, errors);
  await ctx.close();
}
// 2. Stop (the mic button while listening) after the 2nd phrase: words so far are kept and scored, not thrown away
{
  const { ctx, p } = await open(VID, 'normal', SCRIPT);
  await p.locator('.foot .mic').click();
  await p.waitForTimeout(4600);
  check('stop: still listening when the first pause is over (the old cut-off point)', await p.evaluate(() => window.Speech.isListening()));
  await p.locator('.foot .mic').click();
  await p.waitForFunction(() => window.__res.length > 0, null, { timeout: 3000 }).catch(() => {});
  const r = await res(p);
  check('stop: resolves ok with the words heard so far', r[0] && r[0].ok && /all things through christ/i.test(r[0].alts[0]), r);
  check('stop: not listening afterwards, mic shows 🎤', !(await p.evaluate(() => window.Speech.isListening())) && (await p.locator('.foot .mic .ico').textContent()) === '🎤');
  await ctx.close();
}
// 3. Stop with nothing heard = plain cancel (old behaviour)
{
  const { ctx, p } = await open(VID, 'normal', []);
  await p.locator('.foot .mic').click(); await p.waitForTimeout(800);
  await p.locator('.foot .mic').click(); await p.waitForTimeout(500);
  const r = await res(p);
  check('stop with nothing heard: cancelled', r[0] && !r[0].ok && r[0].error === 'cancelled', r);
  await ctx.close();
}
// 4. a single word is unchanged (continuous=false)
{
  const { ctx, p } = await open('L2-cat', 'normal', [[500, 900, 'cat']]);
  await p.locator('.foot .mic').click();
  await p.waitForFunction(() => window.__res.length > 0, null, { timeout: 8000 }).catch(() => {});
  const r = await res(p); const o = await p.evaluate(() => window.__opts); const fl = await p.evaluate(() => window.__flags);
  check('word: not continuous, normal one-shot result', o && !o.continuous && fl[0].continuous === false && r[0] && r[0].ok && r[0].alts[0] === 'cat', { o, fl, r });
  await ctx.close();
}
// 5. slow reader: a 5 s pause between phrases (words so far do NOT match yet) must not end the listen (v28 follow-up 1)
{
  const { ctx, p } = await open(VID, 'normal', [[500, 1300, 'I can do'], [6300, 7300, 'all things through Christ'], [8900, 9900, 'which strengtheneth me']]);
  await p.locator('.foot .mic').click();
  await p.waitForFunction(() => window.__res.length > 0, null, { timeout: 25000 }).catch(() => {});
  const r = await res(p); const o = await p.evaluate(() => window.__opts);
  check('slow reader: app passes slowPauseMs 7500 and isGood', o && o.slow === 7500 && o.hasIsGood, o);
  check('slow reader: a 5 s pause mid-verse does not end the listen; the whole verse is heard', r[0] && r[0].ok && /strengtheneth me/.test(r[0].alts[0]) && (await ok(p)), r);
  await ctx.close();
}
// 6. words that do not match, then quiet: waits the long window (~7.5 s) and then scores them
{
  const { ctx, p } = await open(VID, 'normal', [[500, 1300, 'I can do']]);
  await p.locator('.foot .mic').click();
  await p.waitForFunction(() => window.__res.length > 0, null, { timeout: 15000 }).catch(() => {});
  const r = await res(p);
  check('non-matching words then quiet: ends after the long window (7 to 11 s), with the words', r[0] && r[0].ok && r[0].alts[0] === 'I can do' && r[0].ms > 7000 && r[0].ms < 11000, r);
  await ctx.close();
}
// 7. words that already match (last word misheard so early finish does not fire), then quiet: short 3.5 s window
{
  const { ctx, p } = await open(VID, 'normal', [[500, 4000, 'I can do all things through Christ which strengtheneth thee']]);
  await p.locator('.foot .mic').click();
  await p.waitForFunction(() => window.__res.length > 0, null, { timeout: 15000 }).catch(() => {});
  const r = await res(p);
  check('matching words then quiet: ends about 3.5 s after the last words (not 7.5 s)', r[0] && r[0].ok && r[0].ms > 4000 + 3000 && r[0].ms < 4000 + 5500, r);
  await ctx.close();
}
// 8. iPhone-like: the session ends after EVERY phrase; 4 phrases (more than 2 restarts) must all be kept (follow-up 2)
{
  const { ctx, p } = await open(VID, 'ios-ends', [[500, 1100, 'I can do'], [2700, 3300, 'all things'], [4900, 5500, 'through Christ'], [7100, 7700, 'which strengtheneth me']]);
  await p.locator('.foot .mic').click();
  await p.waitForFunction(() => window.__res.length > 0, null, { timeout: 25000 }).catch(() => {});
  const r = await res(p); const st = await p.evaluate(() => window.__starts);
  check('ios-ends, 4 phrases: whole verse kept, 4 sessions', r[0] && r[0].ok && /which strengtheneth me/.test(r[0].alts[0]) && /^i can do all things through christ/i.test(r[0].alts[0]) && st >= 4, { r, st });
  await ctx.close();
}
// 9. error after words: network drop keeps the words; a dead mic does not (follow-up 3)
for (const [mode, wantOk, err] of [['net-error', true, null], ['denied', false, 'not-allowed']]) {
  const { ctx, p } = await open(VID, mode, [[500, 1300, 'I can do'], [3500, 4500, 'all things']]);
  await p.locator('.foot .mic').click();
  await p.waitForFunction(() => window.__res.length > 0, null, { timeout: 12000 }).catch(() => {});
  const r = await res(p);
  if (wantOk) check(mode + ': words heard before a network error are scored (ok, "I can do")', r[0] && r[0].ok && r[0].alts[0] === 'I can do', r);
  else check(mode + ': a not-allowed error is still a hard failure', r[0] && !r[0].ok && r[0].error === err, r);
  await ctx.close();
}
// 10. sound with no words (a fan): listen ends like "nothing heard" after the speak window from the first sound, not at the 30-90 s cap (follow-up 4)
{
  const { ctx, p } = await open(VID, 'normal', [[500, 900, '']]);
  await p.locator('.foot .mic').click();
  await p.waitForFunction(() => window.__res.length > 0, null, { timeout: 20000 }).catch(() => {});
  const r = await res(p);
  const win = await p.evaluate(() => window.__opts.listenWindow);
  check('sound only: no-speech (timedOut) after about the speak window (9 to 14 s), not the cap', r[0] && !r[0].ok && r[0].error === 'no-speech' && r[0].timedOut && r[0].ms > 9000 && r[0].ms < 14000, r);
  await p.waitForTimeout(500);
  check('sound only: the app says it did not hear (status 🔇) and the mic is ready again', (await p.locator('.foot .mic .ico').textContent()) === '🎤', await p.locator('.status').allTextContents());
  await ctx.close();
}
await b.close();
console.log(results.join('\n')); console.log(failed ? failed + ' FAILED' : 'ALL PASS'); process.exit(failed ? 1 : 0);
