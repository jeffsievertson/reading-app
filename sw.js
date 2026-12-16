/* Offline support: precache the whole app (including the natural-voice audio clips),
   serve cache-first, update app files in the background. */
const AUDIO_VERSION = 'd7874b86'; // v29 branch songs-short-a: songs (content.js, app.js); before, v28: verse recording no longer cut off at the first pause (speech.js, app.js), watchdog re-check, comment fix; same stamp in audio/clips.json
const CACHE = 'read-aloud-v29-' + AUDIO_VERSION;
const ASSETS = [
  './', './index.html', './manifest.json',
  './css/styles.css', './js/content.js', './js/credits.js', './js/speech.js', './js/rewards.js', './js/app.js',
  './audio/clips.json',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  // lesson photos (adult imagery)
  './images/apple.webp',
  './images/bed.webp',
  './images/bible.webp',
  './images/books.webp',
  './images/box.webp',
  './images/burger.webp',
  './images/cape.webp',
  './images/cat.webp',
  './images/chicken.webp',
  './images/chip.webp',
  './images/closed.webp',
  './images/coffee.webp',
  './images/cup.webp',
  './images/danger.webp',
  './images/dog.webp',
  './images/eggs.webp',
  './images/exit.webp',
  './images/forms.webp',
  './images/fries.webp',
  './images/hat.webp',
  './images/house.webp',
  './images/jet.webp',
  './images/key.webp',
  './images/lamp.webp',
  './images/level-1.webp',
  './images/level-4.webp',
  './images/map.webp',
  './images/menu.webp',
  './images/open.webp',
  './images/pan.webp',
  './images/path.webp',
  './images/pizza.webp',
  './images/pull.webp',
  './images/push.webp',
  './images/restroom.webp',
  './images/salad.webp',
  './images/soup.webp',
  './images/stop.webp',
  './images/tap.webp',
  './images/tube.webp',
  './images/well.webp',
  './images/writing.webp'
];

// Audio clip files have content-hash names, so a cached copy never goes stale.
const isClip = (url) => /\/audio\/.+\.mp3$/.test(url.pathname);

async function precacheAudio(c) {
  try {
    const res = await c.match('./audio/clips.json');
    const m = res && (await res.json());
    const files = (m && m.files) || [];
    const todo = [];
    for (const f of files) {
      const u = './audio/' + f;
      if (!(await c.match(u))) todo.push(u);
    }
    for (let i = 0; i < todo.length; i += 20) { // small batches: gentle on phones
      await Promise.all(todo.slice(i, i + 20).map((u) => c.add(u).catch(() => {})));
    }
    // v27: drop clips that are no longer in the manifest (e.g. the generated pattern sounds that
    // Whitney's recording replaced), so they are not carried over from cache to cache forever
    if (files.length) {
      const keep = new Set(files.map((f) => new URL('./audio/' + f, self.registration.scope).pathname));
      for (const r of await c.keys()) { const u = new URL(r.url); if (isClip(u) && !keep.has(u.pathname)) await c.delete(r); }
    }
  } catch (e) { /* best effort: missing clips fall back to the phone voice */ }
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))
        .then(async () => {
          // carry over clips already downloaded by an older version (same file name = same audio)
          for (const k of await caches.keys()) {
            if (k === CACHE || !k.startsWith('read-aloud-')) continue;
            const old = await caches.open(k);
            for (const r of await old.keys()) {
              if (isClip(new URL(r.url))) { const hit = await old.match(r); if (hit) await c.put(r, hit); }
            }
          }
          await precacheAudio(c);
        }))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit && isClip(url)) return hit;
      const net = fetch(req).then((res) => {
        if (res && res.ok && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
      return hit || net;
    })
  );
});
