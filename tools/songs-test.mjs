// Songs (v29 Short A with Sam, v30 adds Short I with Tim, v31 adds Normal version / Slowed down version
// choices). Run: node tools/songs-test.mjs  (local server on 8765)
// Checks: no YouTube request before a version is chosen; Song button only on the song lessons (short-a, short-i);
// both choices on the song screen and in Settings > Songs; player URL (youtube-nocookie, rel=0, playsinline=1)
// and iframe title for the normal and slow video ids; switching versions; aria-pressed; Open on YouTube follows
// the chosen version; CSP allows the frame; offline message; service worker controls the page, cache is v31 and
// caches no YouTube response; 320/390 px layout.
import { chromium } from 'playwright-core';
import fs from 'fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const OUT = process.env.SHOTS_DIR || '/workspace/audits/read-aloud/songs-slow-preview/';
fs.mkdirSync(OUT, { recursive: true });
const results = []; let failed = 0;
const check = (n, ok, info) => { results.push((ok ? 'PASS ' : 'FAIL ') + n + (ok || info === undefined ? '' : '  ' + JSON.stringify(info))); if (!ok) failed++; };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

async function open(width, extra = {}) {
  const ctx = await b.newContext({ viewport: { width, height: width === 320 ? 568 : 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'allow', ...extra });
  await ctx.addInitScript(() => { localStorage.setItem('readAloud.v1', JSON.stringify({ started: true, done: {}, settings: { rate: 0.85, voice: '', mic: true } })); });
  const p = await ctx.newPage();
  const yt = [], errors = [], csp = [];
  p.on('request', (r) => { if (/youtube|ytimg|googlevideo|ggpht/.test(r.url())) yt.push(r.url()); });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/youtube|ERR_INTERNET|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); if (/Content Security Policy/.test(m.text())) csp.push(m.text()); });
  await p.goto(BASE + '#/home');
  await p.waitForSelector('.home');
  return { ctx, p, yt, errors, csp };
}
const overflow = (p) => p.evaluate(() => {
  const sel = '.foot .btn, .song .btn, .song-title, .song-card, .song-card-title, .song-note, .song-ver .txt';
  const bad = [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 0.5 || r.left < -0.5 || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.className);
  return { docW: document.documentElement.scrollWidth, vw: innerWidth, bad };
});
const AI = 'Raiment Records · AI-generated music; lyrics by Jeffrey with AI help';
const speechLog = (p) => p.evaluate(() => window.Speech.debugLog().map((e) => e.how + ':' + e.key + (e.reason ? '(' + e.reason + ')' : '')));
const frameInfo = (p) => p.evaluate(() => { const f = document.querySelector('iframe.song-frame'); const a = document.activeElement; return {
  n: document.querySelectorAll('iframe').length, src: f && f.getAttribute('src'), title: f && f.getAttribute('title'),
  w: f && f.clientWidth, h: f && f.clientHeight, focus: a ? a.tagName + '.' + a.className : null,
  pressed: [...document.querySelectorAll('.song-choices .song-ver')].map((x) => x.dataset.version + '=' + x.getAttribute('aria-pressed')),
  link: (document.querySelector('.song-yt') || {}).href }; });
const labels = (p, sel) => p.$$eval(sel, (xs) => xs.map((x) => x.textContent.trim()));

const SONGS = [
  { id: 'short-a', lesson: 'L1-a', video: 'OApT4xklkzE', slow: 'j8v0TR8PIkY', title: 'Short A with Sam', name: 'short-a', key: 'short a song with sam' },
  { id: 'short-i', lesson: 'L1-i', video: 'g9I1gVEa0Nw', slow: '_pUfAfse49k', title: 'Short I with Tim', name: 'short-i', key: 'short i song with tim' }
];
const embed = (id) => 'https://www.youtube-nocookie.com/embed/' + id + '?rel=0&playsinline=1&autoplay=1';
const watch = (id) => 'https://www.youtube.com/watch?v=' + id;

for (const W of [390, 320]) for (const S of SONGS) {  const { ctx, p, yt, errors, csp } = await open(W);
  const tag = W + ' ' + S.name + ': ';
  // the song's lesson
  await p.goto(BASE + '#/lesson/' + S.lesson); await p.waitForSelector('.big-letter'); await p.waitForTimeout(400);
  check(tag + 'Song button on the ' + S.name + ' lesson', (await p.locator('.foot .song-btn').count()) === 1);
  let o = await overflow(p);
  check(tag + S.name + ' lesson footer fits (no overflow)', o.docW <= o.vw && !o.bad.length, o);
  await p.screenshot({ path: OUT + 'songs-01-' + S.id + '-lesson-' + W + '.png' });
  for (const L of ['b', 'o', 'e']) {
    await p.goto(BASE + '#/lesson/L1-' + L); await p.waitForSelector('.big-letter');
    check(tag + 'no Song button on letter ' + L.toUpperCase(), (await p.locator('.song-btn').count()) === 0);
  }
  check(tag + 'no YouTube request on load or lessons', yt.length === 0, yt);

  // open the song from the lesson: two choices, nothing loaded
  await p.goto(BASE + '#/lesson/' + S.lesson); await p.waitForSelector('.foot .song-btn');
  await p.locator('.foot .song-btn').click(); await p.waitForSelector('.song');
  check(tag + 'Song button opens #/song/' + S.id, p.url().endsWith('#/song/' + S.id), p.url());
  const choiceTxt = await labels(p, '.song-choices .song-ver');
  check(tag + 'song screen shows exactly "Normal version" and "Slowed down version"', JSON.stringify(choiceTxt) === JSON.stringify(['▶Normal version', '▶Slowed down version']) || JSON.stringify(choiceTxt.map((t) => t.replace('▶', ''))) === JSON.stringify(['Normal version', 'Slowed down version']), choiceTxt);
  check(tag + 'old single Play button is gone', (await p.locator('.song-play').count()) === 0);
  check(tag + 'both choices aria-pressed=false before a choice', JSON.stringify(await frameInfo(p).then((f) => f.pressed)) === JSON.stringify(['normal=false', 'slow=false']));
  check(tag + 'no iframe before a choice', (await p.locator('iframe').count()) === 0);
  check(tag + 'no YouTube request before a choice', yt.length === 0, yt);
  const sizes = await p.$$eval('.song-choices .song-ver', (xs) => xs.map((x) => { const r = x.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }));
  check(tag + 'choice buttons are big touch targets (>= 64 px tall)', sizes.length === 2 && sizes.every((s) => s.h >= 64), sizes);
  let fi = await frameInfo(p);
  check(tag + 'Open on YouTube starts on the Normal version', fi.link === watch(S.video), fi.link);
  const credit = (await p.locator('.song-credit').textContent()).trim();
  check(tag + 'credit label is exactly "' + AI + '"', credit === AI, credit);
  await p.waitForTimeout(1500);
  let songLog = await speechLog(p);
  check(tag + 'song screen says the song name + "Tap Normal version or Slowed down version." with Kokoro clips, no built-in voice',
    songLog.includes('clip:' + S.key) && songLog.includes('clip:tap normal version or slowed down version') && !songLog.some((e) => e.startsWith('tts:')), songLog);
  o = await overflow(p);
  check(tag + 'song screen fits', o.docW <= o.vw && !o.bad.length, o);
  await p.screenshot({ path: OUT + 'songs-02-' + S.id + '-song-choices-' + W + '.png', fullPage: true });

  // back goes to the lesson
  await p.locator('.top .icon-btn').first().click(); await p.waitForTimeout(300);
  check(tag + 'back from the song returns to the ' + S.name + ' lesson', p.url().endsWith('#/lesson/' + S.lesson), p.url());
  // L2: reload on the song screen keeps the back target
  await p.locator('.foot .song-btn').click(); await p.waitForSelector('.song');
  await p.reload(); await p.waitForSelector('.song');
  await p.locator('.top .icon-btn').first().click(); await p.waitForTimeout(300);
  check(tag + 'after a reload, back from the song still returns to the ' + S.name + ' lesson', p.url().endsWith('#/lesson/' + S.lesson), p.url());

  // keyboard: Slowed down version loads the slow nocookie embed
  await p.locator('.foot .song-btn').click(); await p.waitForSelector('.song-choices');
  await p.locator('.song-choices .song-ver-slow').focus();
  await p.keyboard.press('Enter'); await p.waitForSelector('iframe.song-frame'); await p.waitForTimeout(4000);
  fi = await frameInfo(p);
  check(tag + 'M4 keyboard choice moves focus to the player (not BODY)', /^IFRAME\.song-frame/.test(fi.focus || ''), fi.focus);
  check(tag + 'Slowed down version iframe title is "<song> (Slowed down version) video player"', fi.title === S.title + ' (Slowed down version) video player', fi.title);
  check(tag + 'Slowed down version loads youtube-nocookie embed of ' + S.slow + ' with rel=0&playsinline=1&autoplay=1', fi.src === embed(S.slow), fi.src);
  check(tag + 'Slowed down version marked aria-pressed=true, Normal version false', JSON.stringify(fi.pressed) === JSON.stringify(['normal=false', 'slow=true']), fi.pressed);
  check(tag + 'Open on YouTube follows the Slowed down version', fi.link === watch(S.slow), fi.link);
  check(tag + 'choices stay on screen while playing (one-tap switch)', (await p.locator('.song-choices .song-ver').count()) === 2);
  check(tag + 'a YouTube request happens only after a choice', yt.length > 0, yt.length);
  check(tag + 'CSP does not block the frame', csp.length === 0, csp);
  check(tag + 'player frame is sized (16:9)', fi.w > 250 && Math.abs(fi.w / fi.h - 16 / 9) < 0.1, { w: fi.w, h: fi.h });
  o = await overflow(p);
  check(tag + 'slow player fits', o.docW <= o.vw && !o.bad.length, o);
  await p.screenshot({ path: OUT + 'songs-03-' + S.id + '-song-slow-player-' + W + '.png', fullPage: true });

  // one tap switches to Normal version
  await p.locator('.song-choices .song-ver-normal').click(); await p.waitForTimeout(4000);
  fi = await frameInfo(p);
  check(tag + 'one tap on Normal version switches to the normal embed ' + S.video, fi.n === 1 && fi.src === embed(S.video), fi);
  check(tag + 'Normal version iframe title is "<song> (Normal version) video player"', fi.title === S.title + ' (Normal version) video player', fi.title);
  check(tag + 'Normal version marked aria-pressed=true, Slowed down version false', JSON.stringify(fi.pressed) === JSON.stringify(['normal=true', 'slow=false']), fi.pressed);
  check(tag + 'Open on YouTube follows the Normal version', fi.link === watch(S.video), fi.link);
  check(tag + 'focus is on the player after switching', /^IFRAME\.song-frame/.test(fi.focus || ''), fi.focus);
  await p.screenshot({ path: OUT + 'songs-03b-' + S.id + '-song-normal-player-' + W + '.png', fullPage: true });
  // and back to slow with one tap
  await p.locator('.song-choices .song-ver-slow').click(); await p.waitForTimeout(2500);
  fi = await frameInfo(p);
  check(tag + 'one tap on Slowed down version switches back to ' + S.slow, fi.n === 1 && fi.src === embed(S.slow) && JSON.stringify(fi.pressed) === JSON.stringify(['normal=false', 'slow=true']), fi);

  // going offline while the player is open
  await ctx.setOffline(true); await p.waitForTimeout(600);
  check(tag + 'offline while playing removes the player and shows the note', (await p.locator('iframe').count()) === 0 && /needs internet/.test(await p.locator('.song-note').textContent()));
  const foc2 = await p.evaluate(() => { const a = document.activeElement; return a ? a.tagName + '.' + a.className : null; });
  check(tag + 'M4 going offline moves focus to a choice button', /song-ver/.test(foc2 || ''), foc2);
  await p.locator('.song-choices .song-ver-normal').click(); await p.waitForTimeout(400);
  check(tag + 'offline: tapping a choice shows the note, no broken iframe', (await p.locator('iframe').count()) === 0 && /needs internet/.test(await p.locator('.song-note').textContent()));
  await ctx.setOffline(false); await p.waitForTimeout(600);
  const noteOn = (await p.locator('.song-note').textContent()) || '';
  check(tag + 'L3 back online clears the offline note', noteOn.trim() === '', noteOn);
  await p.locator('.song-choices .song-ver-normal').click(); await p.waitForSelector('iframe.song-frame');
  fi = await frameInfo(p);
  check(tag + 'after reconnect, Normal version plays again', fi.src === embed(S.video), fi.src);

  // Settings -> Songs list
  await p.goto(BASE + '#/settings'); await p.waitForSelector('.settings');
  const settingsTxt = await p.locator('.settings').textContent();
  check(tag + 'M3 Settings privacy line', settingsTxt.includes('No tracking by this app. Playing a song loads YouTube, which has its own privacy rules.'), settingsTxt.slice(-200));
  await p.screenshot({ path: OUT + 'songs-06-settings-' + W + '.png', fullPage: true });
  const ytBeforeList = yt.length;
  await p.locator('.settings .btn', { hasText: 'Songs' }).first().click(); await p.waitForSelector('.song-list');
  check(tag + 'Settings > Songs opens the list', p.url().endsWith('#/songs'), p.url());
  const cards = await p.$$eval('.song-card', (xs) => xs.map((c) => ({ title: c.querySelector('.song-card-title').textContent.trim(), btns: [...c.querySelectorAll('.song-ver')].map((x) => x.textContent.replace('▶', '').trim()) })));
  check(tag + 'list has one card per song: ' + SONGS.map((x) => x.title).join(', '), JSON.stringify(cards.map((c) => c.title)) === JSON.stringify(SONGS.map((x) => x.title)), cards);
  check(tag + 'each card shows "Normal version" and "Slowed down version"', cards.length === SONGS.length && cards.every((c) => JSON.stringify(c.btns) === JSON.stringify(['Normal version', 'Slowed down version'])), cards);
  await p.waitForTimeout(1500);
  const listLog = await speechLog(p);
  check(tag + 'Songs list says "Songs. Tap Normal version or Slowed down version." with its Kokoro clip', listLog.includes('clip:songs tap normal version or slowed down version') && !listLog.some((e) => e.startsWith('tts:')), listLog);
  check(tag + 'no YouTube request on the Songs list', yt.length === ytBeforeList, yt.slice(ytBeforeList));
  o = await overflow(p);
  check(tag + 'Songs list fits', o.docW <= o.vw && !o.bad.length, o);
  await p.screenshot({ path: OUT + 'songs-04-songs-list-' + W + '.png', fullPage: true });

  // list: Slowed down version opens the song and starts the slow video
  const card = p.locator('.song-card', { hasText: S.title });
  await card.locator('.song-ver-slow').click(); await p.waitForSelector('.song'); await p.waitForTimeout(3500);
  check(tag + 'list Slowed down version opens #/song/' + S.id + '/slow', p.url().endsWith('#/song/' + S.id + '/slow'), p.url());
  fi = await frameInfo(p);
  check(tag + 'list Slowed down version starts the slow video ' + S.slow, fi.src === embed(S.slow) && fi.title === S.title + ' (Slowed down version) video player' && fi.link === watch(S.slow), fi);
  check(tag + 'song opened from the list has the AI label', (await p.locator('.song-credit').textContent()).trim() === AI);
  await p.reload(); await p.waitForSelector('.song'); await p.waitForTimeout(500);
  await p.locator('.top .icon-btn').first().click(); await p.waitForTimeout(300);
  check(tag + 'after a reload, back from a song opened in the list returns to the list', p.url().endsWith('#/songs'), p.url());
  // list: Normal version
  await p.locator('.song-card', { hasText: S.title }).locator('.song-ver-normal').click(); await p.waitForSelector('.song'); await p.waitForTimeout(3500);
  check(tag + 'list Normal version opens #/song/' + S.id + '/normal', p.url().endsWith('#/song/' + S.id + '/normal'), p.url());
  fi = await frameInfo(p);
  check(tag + 'list Normal version starts the normal video ' + S.video, fi.src === embed(S.video) && fi.title === S.title + ' (Normal version) video player' && fi.link === watch(S.video), fi);
  await p.locator('.top .icon-btn').first().click(); await p.waitForTimeout(300);
  check(tag + 'back from a song opened in the list returns to the list', p.url().endsWith('#/songs'), p.url());

  // offline
  await ctx.setOffline(true);
  await p.goto(BASE + '#/song/' + S.id); await p.reload(); await p.waitForSelector('.song', { timeout: 8000 }).catch(() => {});
  check(tag + 'offline reload still opens the app from the service worker', (await p.locator('.song').count()) === 1);
  if (await p.locator('.song-choices .song-ver-slow').count()) { await p.locator('.song-choices .song-ver-slow').click(); await p.waitForTimeout(300); }
  const note = (await p.locator('.song-note').textContent().catch(() => '')) || '';
  check(tag + 'offline: tapping Slowed down version shows "needs internet"', /needs internet/.test(note), note);
  if (await p.locator('.song-choices .song-ver-normal').count()) { await p.locator('.song-choices .song-ver-normal').click(); await p.waitForTimeout(300); }
  check(tag + 'offline: tapping Normal version shows "needs internet", no iframe', /needs internet/.test((await p.locator('.song-note').textContent()) || '') && (await p.locator('iframe').count()) === 0);
  await p.waitForTimeout(1500);
  const offLog = await speechLog(p);
  check(tag + 'L1 opening the song offline speaks the offline message with its Kokoro clip', offLog.includes('clip:the song needs internet try again when you are online'), offLog);
  check(tag + 'offline speech uses Kokoro clips, no built-in voice', !offLog.some((e) => e.startsWith('tts:')), offLog);
  await ctx.setOffline(false); await p.waitForTimeout(600);
  check(tag + 'L3 back online clears the offline note (opened offline)', ((await p.locator('.song-note').textContent()) || '').trim() === '');
  await ctx.setOffline(true);
  await p.goto(BASE + '#/song/' + S.id + '/slow'); await p.reload(); await p.waitForSelector('.song', { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(500);
  check(tag + 'offline: opening #/song/' + S.id + '/slow from the list shows the note and no broken iframe', (await p.locator('iframe').count()) === 0 && /needs internet/.test((await p.locator('.song-note').textContent()) || ''));
  await p.screenshot({ path: OUT + 'songs-05-' + S.id + '-song-offline-' + W + '.png', fullPage: true });
  await p.goto(BASE + '#/lesson/' + S.lesson); await p.waitForTimeout(500);
  check(tag + 'offline: lessons still open', (await p.locator('.big-letter').count()) === 1);
  const swState = await p.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const keys = await caches.keys();
    let ytCached = 0, mp3 = 0;
    for (const k of keys) for (const r of await (await caches.open(k)).keys()) { const u = new URL(r.url); if (/(^|\.)(youtube|youtube-nocookie|ytimg|googlevideo|ggpht)\.com$/.test(u.hostname)) ytCached++; if (/\/audio\/.+\.mp3$/.test(u.pathname) && k.startsWith('read-aloud-v31-')) mp3++; }
    const m = await (await caches.open(keys.find((k) => k.startsWith('read-aloud-v31-')) || keys[0])).match('./audio/clips.json');
    const man = m ? await m.json() : null;
    return { controlled: !!navigator.serviceWorker.controller, keys, ytCached, mp3, manifestFiles: man && man.files.length, manifestVersion: man && man.version };
  });
  check(tag + 'service worker controls the page; cache is v31', swState.controlled && swState.keys.some((k) => k.startsWith('read-aloud-v31-')) && !swState.keys.some((k) => /^read-aloud-v(?!31)/.test(k)), swState);
  check(tag + 'all clips cached (' + swState.mp3 + '/' + swState.manifestFiles + ')', swState.manifestFiles > 1405 && swState.mp3 === swState.manifestFiles, swState);
  check(tag + 'no YouTube response cached', swState.ytCached === 0, swState);
  await ctx.setOffline(false);
  check(tag + 'no page errors', errors.length === 0, errors);
  await ctx.close();
}
await b.close();
console.log(results.join('\n'));
console.log(results.length + ' checks, ' + (failed ? failed + ' FAILED' : 'ALL PASS'));
process.exit(failed ? 1 : 0);
