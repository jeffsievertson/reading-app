// Songs (v29 Short A with Sam, v30 adds Short I with Tim). Run: node tools/songs-test.mjs  (local server on 8765)
// Checks: no YouTube request before Play; Song button only on the song lessons (short-a, short-i); player URL
// (youtube-nocookie, rel=0); CSP allows the frame; fallback link; offline message; service
// worker still controls the page and caches no YouTube response; 320/390 px layout.
import { chromium } from 'playwright-core';
import fs from 'fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const OUT = process.env.SHOTS_DIR || '/workspace/audits/read-aloud/songs-preview/';
fs.mkdirSync(OUT, { recursive: true });
const results = []; let failed = 0;
const check = (n, ok, info) => { results.push((ok ? 'PASS ' : 'FAIL ') + n + (ok || info === undefined ? '' : '  ' + JSON.stringify(info))); if (!ok) failed++; };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

async function open(width, extra = {}) {
  const ctx = await b.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'allow', ...extra });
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
  const bad = [...document.querySelectorAll('.foot .btn, .song .btn, .song-title, .song-row, .song-note')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 0.5 || r.left < -0.5 || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.className);
  return { docW: document.documentElement.scrollWidth, vw: innerWidth, bad };
});

const SONGS = [
  { id: 'short-a', lesson: 'L1-a', video: 'OApT4xklkzE', title: 'Short A with Sam', name: 'short-a', key: 'short a song with sam' },
  { id: 'short-i', lesson: 'L1-i', video: 'g9I1gVEa0Nw', title: 'Short I with Tim', name: 'short-i', key: 'short i song with tim' }
];

for (const W of [390, 320]) for (const S of SONGS) {  const { ctx, p, yt, errors, csp } = await open(W);
  // the song's lesson
  await p.goto(BASE + '#/lesson/' + S.lesson); await p.waitForSelector('.big-letter'); await p.waitForTimeout(400);
  check(W + ' ' + S.name + ': Song button on the ' + S.name + ' lesson', (await p.locator('.foot .song-btn').count()) === 1);
  let o = await overflow(p);
  check(W + ' ' + S.name + ': ' + S.name + ' lesson footer fits (no overflow)', o.docW <= o.vw && !o.bad.length, o);
  await p.screenshot({ path: OUT + 'songs-01-' + S.id + '-lesson-' + W + '.png' });
  // other letters have no Song button
  for (const L of ['b', 'o', 'e']) {
    await p.goto(BASE + '#/lesson/L1-' + L); await p.waitForSelector('.big-letter');
    check(W + ' ' + S.name + ': no Song button on letter ' + L.toUpperCase(), (await p.locator('.song-btn').count()) === 0);
  }
  check(W + ' ' + S.name + ': no YouTube request on load or lessons', yt.length === 0, yt);

  // open the song from the lesson
  await p.goto(BASE + '#/lesson/' + S.lesson); await p.waitForSelector('.foot .song-btn');
  await p.locator('.foot .song-btn').click(); await p.waitForSelector('.song');
  check(W + ' ' + S.name + ': Song button opens #/song/' + S.id, p.url().endsWith('#/song/' + S.id), p.url());
  check(W + ' ' + S.name + ': no iframe before Play', (await p.locator('iframe').count()) === 0);
  check(W + ' ' + S.name + ': no YouTube request before Play', yt.length === 0, yt);
  check(W + ' ' + S.name + ': Play button shown', (await p.locator('.song-play').count()) === 1);
  const link = await p.locator('.song-yt').getAttribute('href');
  check(W + ' ' + S.name + ': fallback link to the video on YouTube', link === 'https://www.youtube.com/watch?v=' + S.video, link);
  const credit = (await p.locator('.song-credit').textContent()).trim();
  check(W + ' ' + S.name + ': credit label is exactly "Raiment Records · AI-generated music; lyrics by Jeffrey with AI help"', credit === 'Raiment Records · AI-generated music; lyrics by Jeffrey with AI help', credit);
  await p.waitForTimeout(1500);
  const songLog = await p.evaluate(() => window.Speech.debugLog().map((e) => e.how + ':' + e.key + (e.reason ? '(' + e.reason + ')' : '')));
  const ttsUsed = songLog.filter((e) => e.startsWith('tts:'));
  check(W + ' ' + S.name + ': song screen speech uses Kokoro clips, no built-in voice', songLog.some((e) => e.startsWith('clip:' + S.key)) && ttsUsed.length === 0, songLog);
  o = await overflow(p);
  check(W + ' ' + S.name + ': song screen fits', o.docW <= o.vw && !o.bad.length, o);
  await p.screenshot({ path: OUT + 'songs-02-' + S.id + '-song-before-play-' + W + '.png' });

  // back goes to the lesson
  await p.locator('.top .icon-btn').first().click(); await p.waitForTimeout(300);
  check(W + ' ' + S.name + ': back from the song returns to the ' + S.name + ' lesson', p.url().endsWith('#/lesson/' + S.lesson), p.url());
  // L2: reload on the song screen keeps the back target
  await p.locator('.foot .song-btn').click(); await p.waitForSelector('.song');
  await p.reload(); await p.waitForSelector('.song');
  await p.locator('.top .icon-btn').first().click(); await p.waitForTimeout(300);
  check(W + ' ' + S.name + ': after a reload, back from the song still returns to the ' + S.name + ' lesson', p.url().endsWith('#/lesson/' + S.lesson), p.url());

  // Play loads the nocookie embed
  await p.locator('.foot .song-btn').click(); await p.waitForSelector('.song-play');
  await p.locator('.song-play').focus();
  await p.keyboard.press('Enter'); await p.waitForSelector('iframe.song-frame'); await p.waitForTimeout(4000);
  const foc = await p.evaluate(() => { const a = document.activeElement; return a ? a.tagName + '.' + a.className : null; });
  check(W + ' ' + S.name + ': M4 keyboard Play moves focus to the player (not BODY)', /^IFRAME\.song-frame/.test(foc || ''), foc);
  const ft = await p.locator('iframe.song-frame').getAttribute('title');
  check(W + ' ' + S.name + ': L5 iframe title is "<song> video player"', ft === S.title + ' video player', ft);
  const src = await p.locator('iframe.song-frame').getAttribute('src');
  check(W + ' ' + S.name + ': Play loads youtube-nocookie embed with rel=0', src.startsWith('https://www.youtube-nocookie.com/embed/' + S.video + '?rel=0'), src);
  check(W + ' ' + S.name + ': a YouTube request happens only after Play', yt.length > 0, yt.length);
  check(W + ' ' + S.name + ': CSP does not block the frame', csp.length === 0, csp);
  const loaded = await p.evaluate(() => { const f = document.querySelector('iframe.song-frame'); return f ? { w: f.clientWidth, h: f.clientHeight } : null; });
  check(W + ' ' + S.name + ': player frame is sized (16:9)', loaded && loaded.w > 250 && Math.abs(loaded.w / loaded.h - 16 / 9) < 0.1, loaded);
  o = await overflow(p);
  check(W + ' ' + S.name + ': open player fits', o.docW <= o.vw && !o.bad.length, o);
  await p.screenshot({ path: OUT + 'songs-03-' + S.id + '-song-player-' + W + '.png' });

  // going offline while the player is open
  await p.evaluate(() => window.Speech.debugLog().length);
  const logBefore = await p.evaluate(() => window.Speech.debugLog().length);
  await ctx.setOffline(true); await p.waitForTimeout(600);
  check(W + ' ' + S.name + ': offline while playing removes the player and shows the note', (await p.locator('iframe').count()) === 0 && /needs internet/.test(await p.locator('.song-note').textContent()));
  const foc2 = await p.evaluate(() => { const a = document.activeElement; return a ? a.tagName + '.' + a.className : null; });
  check(W + ' ' + S.name + ': M4 going offline moves focus to the new Play button', /song-play/.test(foc2 || ''), foc2);
  await ctx.setOffline(false); await p.waitForTimeout(600);
  const noteOn = (await p.locator('.song-note').textContent()) || '';
  check(W + ' ' + S.name + ': L3 back online clears the offline note', noteOn.trim() === '' && (await p.locator('.song-play').count()) === 1, noteOn);

  // Settings -> Songs list
  await p.goto(BASE + '#/settings'); await p.waitForSelector('.settings');
  const settingsTxt = await p.locator('.settings').textContent();
  check(W + ' ' + S.name + ': M3 Settings privacy line', settingsTxt.includes('No tracking by this app. Playing a song loads YouTube, which has its own privacy rules.'), settingsTxt.slice(-200));
  await p.screenshot({ path: OUT + 'songs-06-settings-' + W + '.png', fullPage: true });
  await p.locator('.settings .btn', { hasText: 'Songs' }).first().click(); await p.waitForSelector('.song-list');
  check(W + ' ' + S.name + ': Settings > Songs opens the list', p.url().endsWith('#/songs'), p.url());
  const listTxt = await p.locator('.song-list').textContent();
  check(W + ' ' + S.name + ': list shows both songs: ' + SONGS.map((x) => x.title).join(', '), SONGS.every((x) => listTxt.includes(x.title)), listTxt);
  check(W + ' ' + S.name + ': list has exactly ' + SONGS.length + ' songs', (await p.locator('.song-row').count()) === SONGS.length);
  await p.locator('.song-row', { hasText: S.title }).click(); await p.waitForSelector('.song');
  check(W + ' ' + S.name + ': list row opens #/song/' + S.id, p.url().endsWith('#/song/' + S.id), p.url());
  const credit2 = (await p.locator('.song-credit').textContent()).trim();
  check(W + ' ' + S.name + ': song opened from the list has the AI label', credit2 === 'Raiment Records · AI-generated music; lyrics by Jeffrey with AI help', credit2);
  await p.locator('.top .icon-btn').first().click(); await p.waitForSelector('.song-list');
  await p.screenshot({ path: OUT + 'songs-04-songs-list-' + W + '.png' });
  await p.locator('.song-row').first().click(); await p.waitForSelector('.song');
  await p.locator('.top .icon-btn').first().click(); await p.waitForTimeout(300);
  check(W + ' ' + S.name + ': back from a song opened in the list returns to the list', p.url().endsWith('#/songs'), p.url());

  // offline
  await ctx.setOffline(true);
  await p.goto(BASE + '#/song/' + S.id); await p.reload(); await p.waitForSelector('.song', { timeout: 8000 }).catch(() => {});
  check(W + ' ' + S.name + ': offline reload still opens the app from the service worker', (await p.locator('.song').count()) === 1);
  if (await p.locator('.song-play').count()) { await p.locator('.song-play').click(); await p.waitForTimeout(300); }
  const note = (await p.locator('.song-note').textContent().catch(() => '')) || '';
  check(W + ' ' + S.name + ': offline shows "needs internet"', /needs internet/.test(note), note);
  await p.waitForTimeout(1500);
  const offLog = await p.evaluate(() => window.Speech.debugLog().map((e) => e.how + ':' + e.key + (e.reason ? '(' + e.reason + ')' : '')));
  check(W + ' ' + S.name + ': L1 opening the song offline speaks the offline message with its Kokoro clip', offLog.some((e) => e === 'clip:the song needs internet try again when you are online'), offLog);
  await ctx.setOffline(false); await p.waitForTimeout(600);
  check(W + ' ' + S.name + ': L3 back online clears the offline note (opened offline)', ((await p.locator('.song-note').textContent()) || '').trim() === '');
  await ctx.setOffline(true); await p.waitForTimeout(300);
  check(W + ' ' + S.name + ': offline: no broken iframe', (await p.locator('iframe').count()) === 0);
  check(W + ' ' + S.name + ': going offline again on the song screen shows the note again', /needs internet/.test((await p.locator('.song-note').textContent()) || ''));
  await p.screenshot({ path: OUT + 'songs-05-' + S.id + '-song-offline-' + W + '.png' });
  await p.goto(BASE + '#/lesson/' + S.lesson); await p.waitForTimeout(500);
  check(W + ' ' + S.name + ': offline: lessons still open', (await p.locator('.big-letter').count()) === 1);
  const swState = await p.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const keys = await caches.keys();
    let ytCached = 0;
    for (const k of keys) for (const r of await (await caches.open(k)).keys()) if (/(^|\.)(youtube|youtube-nocookie|ytimg|googlevideo|ggpht)\.com$/.test(new URL(r.url).hostname)) ytCached++;
    return { controlled: !!navigator.serviceWorker.controller, keys, ytCached };
  });
  check(W + ' ' + S.name + ': service worker controls the page; cache is v30', swState.controlled && swState.keys.some((k) => k.startsWith('read-aloud-v30-')), swState);
  check(W + ' ' + S.name + ': no YouTube response cached', swState.ytCached === 0, swState);
  await ctx.setOffline(false);
  check(W + ' ' + S.name + ': no page errors', errors.length === 0, errors);
  await ctx.close();
}
await b.close();
console.log(results.join('\n'));
console.log(failed ? failed + ' FAILED' : 'ALL PASS');
process.exit(failed ? 1 : 0);
