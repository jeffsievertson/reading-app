/* Read Aloud - phonics reading app. Plain vanilla JS, no dependencies. */
(function () {
  'use strict';
  const C = window.CONTENT;
  const S = window.Speech;
  const app = document.getElementById('app');

  // ---------------------------------------------------------------- storage
  const KEY = 'readAloud.v1';
  const DEFAULTS = { started: false, done: {}, settings: { rate: 0.85, voice: '', mic: true } };
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null') || {};
      return {
        started: !!s.started,
        done: s.done || {},
        settings: Object.assign({}, DEFAULTS.settings, s.settings || {})
      };
    } catch (e) {
      return JSON.parse(JSON.stringify(DEFAULTS));
    }
  }
  let state = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full / private mode */ } }
  // Migration: the Q lesson used to be 'qu' (id L1-qu). Progress is keyed by letter, so
  // the A-Z reorder needs nothing else.
  if (state.done['L1-qu']) {
    if (!state.done['L1-q']) state.done['L1-q'] = state.done['L1-qu'];
    delete state.done['L1-qu']; save();
  }
  // Voice setting: '' = natural voice (pre-generated clips, recommended),
  // '__phone' = phone's automatic voice, any other value = a specific phone voice.
  // One-time migration: everyone starts on the natural voice once clips exist.
  if (state.settings.voiceVersion !== 2) { state.settings.voice = ''; state.settings.voiceVersion = 2; save(); }
  function applyVoice() {
    const v = state.settings.voice || '';
    S.setUseClips(v === '');
    S.setVoice(v === '' || v === '__phone' ? '' : v);
  }
  S.setRate(state.settings.rate);
  applyVoice();

  // Optional recorded clips (see audio/README.md)
  S.loadClips('audio/clips.json');

  // ---------------------------------------------------------------- helpers
  const byId = {};
  C.items.forEach((it) => { byId[it.id] = it; });
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const spoken = (it) => it.say || it.text || it.label;
  // Mic / answer matching uses the displayed word. `say` is a speech-only
  // respelling (e.g. live → 'liv') and must not become the recognizer target.
  const answerText = (it) => it.text || it.label;
  const cleanWord = (w) => w.replace(/[^A-Za-z']/g, '');

  // ---------------------------------------------------------------- rewards (js/rewards.js)
  // Word bank + gentle streak + milestones, saved under their own localStorage key.
  // "Mastered" = the lesson was completed (state.done[id] set), the same rule as the ✓ marks.
  const R = window.Rewards;
  let rw = R.load();
  (function initRewards() {
    const added = R.backfill(rw, state.done, C.items); // words mastered before the word bank existed
    if (added) R.checkMilestones(rw, { silent: true }); // past milestones: recorded, not announced
    if (added || !localStorage.getItem(R.KEY)) R.save(rw);
  })();

  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : String(k));
    return n;
  }
  /** Big icon button. `say` is spoken on long-press so a non-reader can learn what it does. */

  /** Modest lesson photo (adult stock). Returns null when the item has no image. */
  function photo(slug, cls) {
    if (!slug) return null;
    return el('img', { class: 'photo' + (cls ? ' ' + cls : ''), src: 'images/' + slug + '.webp', alt: '', loading: 'lazy', decoding: 'async' });
  }

  function btn(icon, say, onclick, cls, text) {
    return el('button', { class: 'btn ' + (cls || ''), type: 'button', 'aria-label': say, 'data-say': say, onclick },
      el('span', { class: 'ico', 'aria-hidden': 'true' }, icon),
      text ? el('span', { class: 'txt' }, text) : null);
  }

  // Long-press any button to hear what it does (without triggering it).
  (function longPress() {
    let timer = null, target = null;
    document.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-say]');
      if (!b) return;
      target = b;
      timer = setTimeout(() => { b.dataset.lp = '1'; S.say(b.dataset.say); }, 600);
    });
    const clear = () => { clearTimeout(timer); timer = null; };
    document.addEventListener('pointerup', clear);
    document.addEventListener('pointercancel', clear);
    document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-say]')) e.preventDefault(); });
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-say]');
      if (b && b.dataset.lp) { delete b.dataset.lp; e.preventDefault(); e.stopPropagation(); }
    }, true);
  })();

  // ---------------------------------------------------------------- feedback tones (WebAudio, generated)
  let actx = null;
  function tone(freqs, dur) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      let t = actx.currentTime;
      freqs.forEach((f) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(actx.destination);
        o.start(t); o.stop(t + dur + 0.02);
        t += dur * 0.8;
      });
    } catch (e) { /* no audio */ }
  }
  const good = () => tone([660, 880], 0.18);
  const bad = () => tone([220], 0.25);
  const vibrate = (p) => { if (navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };

  // ---------------------------------------------------------------- layout
  let helpText = '';
  function setHelp(h) { helpText = h || ''; }
  function screen({ title, back, help, body, footer, dots, noTts }) {
    if (S.setNoTts) S.setNoTts(!!noTts);
    helpText = help || '';
    const top = el('header', { class: 'top' },
      back ? btn(back === '#/home' ? '🏠' : '◀', back === '#/home' ? 'Home' : 'Go back', () => go(back), 'icon-btn') : el('span', { class: 'spacer' }),
      el('div', { class: 'title' }, dots || title || ''),
      btn('🔊', 'Hear help', () => S.say(helpText), 'icon-btn help-btn'));
    const main = el('main', { class: 'main' }, body);
    const foot = el('footer', { class: 'foot' }, footer || null);
    app.replaceChildren(top, main, foot);
    main.scrollTop = 0;
    // Scale long tile labels (RESTROOM, CLOSED, …) after layout.
    requestAnimationFrame(() => { fitItemTiles(main); fitTitle(top); });
    return { top, main, foot };
  }
  // Navigate synchronously (pushState + route) so speech starts inside the tap's user gesture.
  // iOS Safari only allows speechSynthesis after a gesture, and hashchange fires too late.
  function go(hash) {
    if (location.hash !== hash) history.pushState(null, '', hash);
    route();
  }

  // ---------------------------------------------------------------- progress
  const isDone = (it) => !!state.done[it.id];
  function levelItems(n, cat) { return C.items.filter((it) => it.level === n && (!cat || it.cat === cat)); }
  function pct(list) { return list.length ? Math.round((100 * list.filter(isDone).length) / list.length) : 0; }
  function firstUndone(list) { return list.find((it) => !isDone(it)) || null; }
  /** The lesson "keep going" opens: the next unfinished one; if all are done, the first
   *  lesson of the current level (the level of the most recently finished lesson). */
  function continueTarget() {
    const next = firstUndone(C.items);
    if (next) return next;
    let last = null;
    for (const it of C.items) if (state.done[it.id] && (!last || state.done[it.id] > state.done[last.id])) last = it;
    return levelItems(last ? last.level : 1)[0] || C.items[0];
  }
  /** Streak row tap: read the streak aloud, then open the lesson to practice.
   *  Waits for the speech (capped, in case a phone voice never reports the end) and
   *  only navigates if nothing else happened meanwhile (another tap, back, etc.). */
  function streakTap(text) {
    const my = ++streakTapToken;
    const target = continueTarget();
    const said = S.say(text);
    Promise.race([said, sleep(6000)]).then(() => {
      if (my !== streakTapToken || !/^#?\/?(home)?$/.test(location.hash)) return;
      go('#/lesson/' + target.id);
    });
  }
  let streakTapToken = 0;
  function bar(list) {
    const p = pct(list);
    const fill = el('div', { class: 'fill' });
    fill.style.width = p + '%'; // CSSOM (allowed by the CSP), not an inline style attribute
    return el('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': p, 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill);
  }
  function backFor(it) { return it.level === C.REAL_LIFE ? '#/level/' + C.REAL_LIFE + '/' + it.cat : '#/level/' + it.level; }

  // ---------------------------------------------------------------- views
  function viewWelcome() {
    screen({
      help: 'Welcome. Tap the big button to start.',
      body: el('div', { class: 'center welcome' },
        el('div', { class: 'logo', 'aria-hidden': 'true' }, 'Aa'),
        el('h1', null, 'Read Aloud'),
        btn('▶', 'Start', () => {
          state.started = true; save();
          introPending = true;
          go('#/home');
        }, 'primary huge'),
        el('p', { class: 'hint' }, '🔊 Turn your sound on')
      )
    });
  }
  let introPending = false;
  function sayIntro() {
    S.say([
            { text: 'Welcome. This app teaches reading, one sound at a time.', pause: 250 },
            { text: 'Any time you need help, tap the speaker at the top.', pause: 250 },
            { text: 'Hold your finger on any button to hear what it does.', pause: 250 },
            'Tap the big play button to begin.'
          ]);
  }

  function viewHome() {
    const next = firstUndone(C.items);
    const tiles = C.levels.map((lv) => {
      const list = levelItems(lv.n);
      const done = pct(list) === 100;
      return el('button', {
        class: 'tile' + (done ? ' done' : '') + (lv.img ? ' has-photo' : ''), type: 'button', 'data-say': lv.say, 'aria-label': lv.say,
        onclick: () => go('#/level/' + lv.n)
      },
        photo(lv.img, 'tile-photo'),
        el('span', { class: 'tile-ico', 'aria-hidden': 'true' }, lv.icon),
        el('span', { class: 'tile-num' }, String(lv.n)),
        el('span', { class: 'tile-name' }, lv.name),
        bar(list),
        done ? el('span', { class: 'check' }, '✓') : null);
    });
    const footer = [
      btn('⚙️', 'Settings', () => go('#/settings'), 'icon-btn'),
      next ? btn('▶', 'Keep going', () => go('#/lesson/' + next.id), 'primary grow', next.level === C.REAL_LIFE ? '' : next.label) : null,
      deferredInstall ? btn('📲', 'Add to home screen', installApp, 'icon-btn') : null
    ];
    const sv = R.streakView(rw);
    const st = R.streakText(sv);
    const nWords = R.wordCount(rw);
    const wordsSay = 'Word bank. You know ' + nWords + (nWords === 1 ? ' word.' : ' words.');
    const stats = el('div', { class: 'stats' },
      el('button', { class: 'stat streak', type: 'button', 'data-say': st.say, 'aria-label': st.say + ' Tap to practice.', onclick: () => streakTap(st.say) },
        el('span', { class: 'stat-ico', 'aria-hidden': 'true' }, '📅'),
        el('span', { class: 'stat-txt' }, el('span', { class: 'stat-main' }, st.main), el('span', { class: 'stat-sub' }, st.sub)),
        el('span', { class: 'stat-go', 'aria-hidden': 'true' }, '🔊 ▶')),
      el('button', { class: 'stat words', type: 'button', 'data-say': wordsSay, 'aria-label': wordsSay, onclick: () => go('#/words') },
        el('span', { class: 'stat-ico', 'aria-hidden': 'true' }, '📚'),
        el('span', { class: 'stat-txt' }, el('span', { class: 'stat-main' }, el('span', { class: 'stat-main num' }, String(nWords)), nWords === 1 ? ' word' : ' words'), el('span', { class: 'stat-sub' }, 'Word bank')),
        el('span', { class: 'stat-spk', 'aria-hidden': 'true' }, '▶')));
    screen({
      title: 'Read Aloud',
      help: [next
        ? 'Tap the big play button at the bottom to keep going. Or pick a level. Level 1 is letter sounds. Level 2 is words. Level 3 is the missing letter. Level 4 is sentences. Level 5 is everyday reading. Level 6 is spellings. Level 7 is sounds together. Level 8 is ending blends. Level 9 is starting blends. Level 10 is silent e. Level 11 is real life reading. Level 12 is Bible verses.'
        : 'You finished everything. Pick any level to go over again.',
      st.say, 'Tap the books to see your word bank.'],
      body: el('div', { class: 'home' }, stats, el('div', { class: 'grid2' }, tiles)),
      footer
    });
    if (introPending) { introPending = false; sayIntro(); return; }
    S.say(next ? 'Tap play to keep going. Or pick a level.' : 'You finished everything.');
  }


  /** Shrink a grid tile label until the full word fits (RESTROOM, CLOSED, …). */
  // Long tile labels (RESTROOM, Date of Birth, …) must fit without spilling, and every tile
  // in one grid uses the SAME font size so the grid looks even. If that shared size would be
  // small, the grid switches to 2 wider columns first. Multi-word labels may wrap at spaces.
  function fitItemTiles(root) {
    const box = root || document;
    box.querySelectorAll('.items').forEach(fitGrid);
    box.querySelectorAll('.grid2').forEach(fitTileNames);
    box.querySelectorAll('.sign:not(.small), .menu-card:not(.small), .form-field:not(.small)').forEach(fitThing);
    box.querySelectorAll('.choices').forEach(fitChoices);
    box.querySelectorAll('.tiles').forEach(fitSoundTiles);
  }
  /** Pattern/letter find buttons share one width (flex 1 1 0) and one font size so "ck"/"ng" fit. */
  /** Grapheme tiles (st, nd, ing, …) shrink so the letters stay inside the box, including a 4-tile row at 320. */
  function fitSoundTiles(row) {
    const btns = [...row.querySelectorAll('.tile-letter')];
    if (!btns.length) return;
    btns.forEach((b) => { b.style.fontSize = ''; });
    const fits = (b) => {
      const r = b.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(b);
      const tr = range.getBoundingClientRect();
      return tr.width > 0 && (tr.left - r.left) >= 8 && (r.right - tr.right) >= 8 && b.scrollWidth <= b.clientWidth + 0.5;
    };
    let guard = 0;
    while (guard++ < 50 && btns.some((b) => !fits(b))) {
      btns.filter((b) => !fits(b)).forEach((b) => {
        const size = parseFloat(getComputedStyle(b).fontSize);
        if (size > 16) b.style.fontSize = (size - 1) + 'px';
      });
    }
  }
  function fitChoices(row) {
    const btns = [...row.querySelectorAll('.letter-choice')];
    if (btns.length < 2) return;
    btns.forEach((b) => { b.style.fontSize = ''; });
    let size = parseFloat(getComputedStyle(btns[0]).fontSize);
    const fits = () => btns.every((b) => {
      const r = b.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(b);
      const trs = [...range.getClientRects()];
      const tr = range.getBoundingClientRect();
      return tr.width > 0 && trs.length <= 1 && b.scrollWidth <= b.clientWidth + 0.5 &&
        (tr.left - r.left) >= 8 && (r.right - tr.right) >= 8;
    });
    while (size > 28 && !fits()) {
      size -= 1;
      btns.forEach((b) => { b.style.fontSize = size + 'px'; });
    }
  }
  /** v20: a screen title ("🔡 Missing Letter") stays on one line; shrinks (floor 14 px) on narrow phones. */
  function fitTitle(top) {
    const t = top.querySelector('.title');
    if (!t || t.querySelector('.dots')) return;
    t.style.fontSize = '';
    let size = parseFloat(getComputedStyle(t).fontSize);
    while (size > 14 && t.scrollWidth > t.clientWidth + 0.5) { size -= 0.5; t.style.fontSize = size + 'px'; }
  }
  /** v20: level / category tile names stay on one line ("Missing Letter"); if one is too wide for its
   *  tile on a narrow phone, every name in that grid shrinks to the same size (floor 13 px). */
  function fitTileNames(grid) {
    const names = [...grid.querySelectorAll('.tile-name')];
    if (!names.length) return;
    names.forEach((n) => { n.style.fontSize = ''; });
    const room = (n) => { const t = n.parentElement; const cs = getComputedStyle(t); return t.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };
    let size = parseFloat(getComputedStyle(names[0]).fontSize);
    while (size > 13 && names.some((n) => n.scrollWidth > room(n) + 0.5)) {
      size -= 0.5;
      names.forEach((n) => { n.style.fontSize = size + 'px'; });
    }
  }
  /** Single big sign / menu line / form field (lesson screens): the CSS font size is a maximum. Shrink the
   *  text until it sits inside the frame's content box (inside border AND padding), so a long word
   *  (RESTROOM, Date of Birth) never runs into the frame on a narrow phone. The frame itself is capped
   *  to the screen width in CSS (max-width: 100%). */
  function fitThing(frame) {
    const kind = frame.classList.contains('sign') ? 'sign' : frame.classList.contains('menu-card') ? 'menu' : 'form';
    const target = frame.querySelector(kind === 'sign' ? '.sign-text' : kind === 'menu' ? '.menu-line' : '.form-label');
    if (!target || !frame.clientWidth) return;
    // Danger sign: the text sits in its own padded red band, so that band is the box to fit inside.
    const box = kind === 'sign' && frame.classList.contains('sign-danger') ? target : frame;
    const parts = kind === 'sign' ? [target] : kind === 'menu'
      ? [frame.querySelector('.menu-item'), frame.querySelector('.menu-price')] : [target, frame.querySelector('.form-line')];
    const fits = () => {
      const cs = getComputedStyle(box); const r = box.getBoundingClientRect();
      const L = r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
      const R = r.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
      let l = Infinity, rr = -Infinity;
      for (const el of parts) {
        if (!el) continue;
        let q;
        if (el.classList.contains('form-line')) q = el.getBoundingClientRect();
        else { const rg = document.createRange(); rg.selectNodeContents(el); q = rg.getBoundingClientRect(); }
        l = Math.min(l, q.left); rr = Math.max(rr, q.right);
      }
      const line = kind === 'form' && parts[1];
      return l >= L - 0.5 && rr <= R + 0.5 && (!line || line.getBoundingClientRect().width >= 59);
    };
    target.style.fontSize = '';
    let size = parseFloat(getComputedStyle(target).fontSize) || 32;
    while (!fits() && size > 20) { size -= 1; target.style.fontSize = size + 'px'; }
  }
  function tileLabel(btn) {
    return [...btn.children].find((c) => c.tagName === 'SPAN' && !c.classList.contains('check'));
  }
  function fitGrid(grid) {
    const tiles = [...grid.querySelectorAll('.item:not(.wide)')]
      .map((btn) => ({ btn, span: tileLabel(btn) })).filter((x) => x.span);
    if (!tiles.length) return;
    const fits = (x) => x.span.scrollWidth <= Math.max(0, x.btn.clientWidth - 8);
    const shared = () => {
      let min = Infinity;
      for (const x of tiles) {
        const sp = x.span;
        sp.style.fontSize = ''; sp.style.overflowWrap = '';
        sp.style.whiteSpace = /\s/.test(sp.textContent.trim()) ? 'normal' : 'nowrap';
        if (!x.btn.clientWidth) continue;
        let size = parseFloat(getComputedStyle(x.btn).fontSize) || 24;
        x.base = size;
        while (!fits(x) && size > 11) {
          size = Math.max(11, size - (x.span.scrollWidth > (x.btn.clientWidth - 8) * 1.5 ? 3 : 1));
          sp.style.fontSize = size + 'px';
        }
        min = Math.min(min, size);
      }
      return min;
    };
    grid.classList.remove('items-2col');
    let size = shared();
    if (size === Infinity) return;
    const base = Math.max(...tiles.map((x) => x.base || 0));
    if (size < base * 0.75 && tiles.length > 1) { grid.classList.add('items-2col'); size = shared(); }
    for (const x of tiles) {
      x.span.style.fontSize = size < (x.base || 0) ? size + 'px' : '';
      if (!fits(x)) { x.span.style.whiteSpace = 'normal'; x.span.style.overflowWrap = 'anywhere'; }
    }
  }

  function itemTile(it) {
    const label = it.kind === 'verse' ? it.ref : (it.listLabel || it.label);
    const cls = 'item' + (isDone(it) ? ' done' : '') + (it.kind === 'sentence' || it.kind === 'verse' ? ' wide' : '') + (it.kind === 'letter' ? ' letter' : '');
    return el('button', { class: cls, type: 'button', 'data-say': spoken(it), 'aria-label': spoken(it), onclick: () => go('#/lesson/' + it.id) },
      el('span', null, label), isDone(it) ? el('span', { class: 'check' }, '✓') : null);
  }

  function viewLevel(n) {
    const lv = C.levels.find((l) => l.n === n);
    if (!lv) return go('#/home');
    if (n === C.REAL_LIFE) {
      const tiles = C.cats.map((c) => {
        const list = levelItems(C.REAL_LIFE, c.id);
        return el('button', { class: 'tile' + (pct(list) === 100 ? ' done' : '') + (c.img ? ' has-photo' : ''), type: 'button', 'data-say': c.say, 'aria-label': c.say, onclick: () => go('#/level/' + C.REAL_LIFE + '/' + c.id) },
          photo(c.img, 'tile-photo'),
          el('span', { class: 'tile-ico', 'aria-hidden': 'true' }, c.icon),
          el('span', { class: 'tile-name' }, c.name),
          bar(list));
      });
      screen({ title: lv.icon + ' ' + lv.name, back: '#/home',
        help: 'Real life reading. Pick one: signs, menu, or forms.',
        body: el('div', { class: 'grid2' }, tiles) });
      S.say('Real life reading. Pick one: signs, menu, or forms.');
      return;
    }
    const list = levelItems(n);
    const next = firstUndone(list) || list[0];
    const help = {
      1: 'Letter sounds. Every letter makes a sound. Tap play to start, or tap a letter.',
      2: 'Words. Put the sounds together to read a word. Tap play to start.',
      3: 'Missing letter. Each word has a letter missing. Find the missing letter. Tap play to start.',
      4: 'Sentences. First some tricky words, then short sentences. Tap play to start.',
      5: 'Everyday reading. Words and sentences you use every day. Tap play to start.',
      6: 'Spellings. Some sounds are written with two letters. Tap play to start.',
      7: 'Sounds together. Letters like S H make one sound. Tap play to start.',
      8: 'Ending blends. Letters at the end of a word can work together. Tap play to start.',
      9: 'Starting blends. Letters at the start of a word can work together, and some words add an ending. Tap play to start.',
      10: 'Silent e. A vowel and a letter, then a silent e, make a long vowel sound. Tap play to start.',
      12: 'Short Bible verses, from the King James Version. Tap play to start.'
    }[n];
    screen({ title: lv.icon + ' ' + lv.name, back: '#/home', help,
      body: el('div', { class: 'items' }, list.map(itemTile)),
      footer: btn('▶', 'Start', () => go('#/lesson/' + next.id), 'primary grow') });
    S.say(help);
  }

  function viewCat(catId) {
    const cat = C.cats.find((c) => c.id === catId);
    if (!cat) return go('#/level/' + C.REAL_LIFE);
    const list = levelItems(C.REAL_LIFE, catId);
    const next = firstUndone(list) || list[0];
    const help = {
      signs: 'Signs you see every day. Tap play to start.',
      menu: 'Reading a menu. Tap play to start.',
      forms: 'Words on forms, like at a doctor or a job. Tap play to start.'
    }[catId];
    screen({ title: cat.icon + ' ' + cat.name, back: '#/level/' + C.REAL_LIFE, help,
      body: el('div', { class: 'items' }, list.map(itemTile)),
      footer: btn('▶', 'Start', () => go('#/lesson/' + next.id), 'primary grow') });
    S.say(help);
  }

  // ---------------------------------------------------------------- rendering of real-life things
  function renderSign(it, small) {
    const kids = [];
    if (!small && it.img) kids.push(photo(it.img, 'sign-photo'));
    else {
      if (!small && it.style === 'rest') kids.push(el('span', { class: 'sign-ico', 'aria-hidden': 'true' }, '🚻'));
      if (!small && it.style === 'danger') kids.push(el('span', { class: 'sign-ico', 'aria-hidden': 'true' }, '⚠️'));
    }
    kids.push(el('span', { class: 'sign-text' }, it.t));
    return el('div', { class: 'sign sign-' + it.style + (small ? ' small' : '') }, kids);
  }
  function renderMenu(it, small) {
    return el('div', { class: 'menu-card' + (small ? ' small' : '') },
      small ? null : el('div', { class: 'menu-head' }, '— MENU —'),
      (!small && it.img) ? photo(it.img, 'menu-photo') : null,
      el('div', { class: 'menu-line' },
        el('span', { class: 'menu-item' }, it.t),
        el('span', { class: 'menu-dots', 'aria-hidden': 'true' }),
        small ? null : el('span', { class: 'menu-price' }, it.price)));
  }
  function renderForm(it, small) {
    return el('div', { class: 'form-field' + (small ? ' small' : '') },
      el('span', { class: 'form-label' }, it.t + ':'),
      el('span', { class: 'form-line' }, it.t === 'Signature' && !small ? '✗' : ''));
  }
  function renderThing(it, small) {
    if (it.kind === 'sign') return renderSign(it, small);
    if (it.kind === 'menu') return renderMenu(it, small);
    if (it.kind === 'form') return renderForm(it, small);
    return el('div', { class: small ? 'word-opt' : 'big-word' }, it.text);
  }
  function sayThing(it) {
    if (it.kind === 'menu') return S.say([{ text: it.t, pause: 250 }, it.price]);
    return S.say(spoken(it));
  }

  /** Sentence as tappable word chips. Returns {node, chips, words} */
  function chipsFor(text, sayText) {
    const shown = text.split(/\s+/);
    const said = (sayText || text).split(/\s+/);
    const chips = shown.map((w, i) => el('button', {
      class: 'chip', type: 'button', 'data-say': cleanWord(said[i] || w),
      onclick: (e) => { flash(e.currentTarget); S.say(cleanWord(said[i] || w)); }
    }, w));
    return { node: el('div', { class: 'sentence' }, chips), chips, words: said.map(cleanWord) };
  }
  function flash(n) { n.classList.remove('hl'); void n.offsetWidth; n.classList.add('hl'); setTimeout(() => n.classList.remove('hl'), 700); }
  function highlight(list, i) { list.forEach((c, k) => c.classList.toggle('on', k === i)); }
  function readWordByWord(chips, words) {
    return S.say(words.map((w, i) => ({ text: w, pause: 180, onstart: () => highlight(chips, i) }))
      .concat([{ text: '', onstart: () => highlight(chips, -1) }]));
  }

  // ---------------------------------------------------------------- lessons
  let lesson = null;

  function stepsFor(it) {
    switch (it.kind) {
      case 'letter': return [stepLearnLetter, stepFindLetter];
      case 'pattern': return [stepLearnPattern, stepFindPattern];
      case 'missing': return [stepMissing, stepSayIt];
      case 'word': return [stepLearnWord, stepSayIt, stepFind];
      case 'sight': return [stepLearnSight, stepSayIt, stepFind];
      case 'sentence': return [stepReadSentence, stepSayIt];
      case 'verse': return [stepReadSentence, stepSayIt];
      default: return [stepLearnReal, stepSayIt, stepFind]; // sign, menu, form
    }
  }

  function viewLesson(id) {
    const it = byId[id];
    if (!it) return go('#/home');
    lesson = { it, steps: stepsFor(it), i: 0 };
    renderStep();
  }
  function renderStep() {
    const { it, steps, i } = lesson;
    if (i >= steps.length) return renderDone();
    steps[i](it);
  }
  function nextStep() { sayToken++; try { S.cancelListen(); } catch (e) {} lesson.i++; renderStep(); }
  function dots() {
    const { steps, i } = lesson;
    return el('div', { class: 'dots', 'aria-label': 'Step ' + (i + 1) + ' of ' + steps.length },
      steps.map((_, k) => el('span', { class: 'dot' + (k < i ? ' past' : k === i ? ' now' : '') })));
  }
  function lessonScreen(opts) {
    const kind = lesson && lesson.it && lesson.it.kind;
    const noTts = kind === 'letter' || kind === 'pattern';
    return screen(Object.assign({ back: backFor(lesson.it), dots: dots(), noTts }, opts));
  }
  const nextBtn = (cls) => btn('▶', 'Next', nextStep, 'primary grow ' + (cls || ''));

  // ---- Level 1
  function letterParts(it) {
    return [
      { text: it.kw, pause: 350 },
      { text: it.sound, rateMul: 0.8, pause: 350 },
      { text: it.sound, rateMul: 0.8, pause: 350 },
      it.kw
    ];
  }
  async function playLetter(it) {
    const clip = 'letters/' + it.l;
    if (!S.hasClip(clip)) return S.say(letterParts(it));
    // recorded sound sandwiched between the keyword: "sun ... (sss) ... sun"
    if (!(await S.say({ text: it.kw, pause: 300 }))) return;
    if (!(await S.clipOrSay(clip, it.sound))) return; // abandoned (stop / new line): do not queue the keyword
    S.say(it.kw, { queue: true });
  }

  function stepLearnLetter(it) {
    const kw = it.pos === 'end'
      ? [it.kw.slice(0, -it.l.length), el('b', null, it.kw.slice(-it.l.length))]
      : [el('b', null, it.kw.slice(0, it.l.length)), it.kw.slice(it.l.length)];
    const big = el('button', { class: 'big-letter', type: 'button', 'data-say': 'Hear the sound', onclick: () => playLetter(it) },
      el('span', null, it.l.charAt(0).toUpperCase() + it.l.slice(1)), el('span', { class: 'lower' }, it.l));
    const help = it.pos === 'end'
      ? 'This letter makes the sound at the end of ' + it.kw + '. Tap the letter to hear it again. Then tap play.'
      : 'This letter makes the first sound in ' + it.kw + '. Tap the letter to hear it again. Then tap play.';
    lessonScreen({
      help,
      body: el('div', { class: 'center' }, big,
        el('div', { class: 'keyword' },
          it.img ? photo(it.img, 'kw-photo') : el('span', { class: 'emoji', 'aria-hidden': 'true' }, it.emoji),
          el('span', null, kw))),
      footer: [btn('🔊', 'Hear the sound', () => playLetter(it), 'icon-btn'), songBtnFor(it), nextBtn()]
    });
    // Name first, then the sound (the real letter-sound clip, twice), then the usual intro:
    // "This is the letter E. It makes the sound … eh … eh. This letter makes the first sound in egg …"
    S.say([
      { text: it.intro, tts: it.introTts, pause: 250 },
      { text: 'It makes the sound', pause: 150 },
      { clipName: 'letters/' + it.l, text: it.sound, rateMul: 0.8, pause: 350 },
      { clipName: 'letters/' + it.l, text: it.sound, rateMul: 0.8, pause: 700 },
      { text: it.pos === 'end' ? 'This letter makes the sound at the end of' : 'This letter makes the first sound in', pause: 150 }
    ]).then((ok) => { if (ok) playLetter(it); });
  }

  function stepFindLetter(it) {
    // Wrong choices: letters that come before this one (A-Z), or the first letters for A/B.
    // Never a letter that also makes this word's first sound (c/k, and c/k for Q's /kw/).
    const CONFUSE = { c: ['k', 'q'], k: ['c', 'q'], q: ['c', 'k'] };
    const sameSound = (x) => x.l === it.l || x.sound === it.sound || (CONFUSE[it.l] || []).includes(x.l);
    const idx = C.letters.findIndex((x) => x.l === it.l);
    const learned = C.letters.slice(0, Math.max(idx, 3)).filter((x) => !sameSound(x));
    const others = (learned.length >= 2 ? learned : C.letters.filter((x) => !sameSound(x)));
    const opts = shuffle([it].concat(shuffle(others).slice(0, 2)));
    const prompt = it.pos === 'end' ? 'Which letter is at the end of ' + it.kw + '?' : 'Which letter starts the word ' + it.kw + '?';
    const ask = () => S.say([{ text: prompt, pause: 200 }, { text: it.kw, rateMul: 0.8 }]);
    const choices = opts.map((x) => el('button', { class: 'choice letter-choice', type: 'button', 'aria-label': x.l, onclick: (e) => pick(e.currentTarget, x === it, ask) }, x.l));
    lessonScreen({
      help: prompt,
      body: el('div', { class: 'center' },
        btn(it.emoji, 'Hear it again', ask, 'prompt-btn'),
        el('div', { class: 'choices' }, choices)),
      footer: btn('🔊', 'Hear it again', ask, 'icon-btn')
    });
    ask();
  }


  // ---- v21 pattern lessons (ck, sh, …): same shape as a letter lesson, multi-letter label
  function patternKw(it) {
    const w = it.kw, u = it.letters;
    if (it.pos === 'vce') {
      return C.segments(w).map((seg) => (seg.vce || seg.silent) ? el('b', null, seg.g) : seg.g);
    }
    if (it.pos === 'end') return [w.slice(0, w.length - u.length), el('b', null, w.slice(w.length - u.length))];
    return [el('b', null, w.slice(0, u.length)), w.slice(u.length)];
  }
  function playPattern(it) {
    const clip = it.clipName;
    const after = it.frame
      ? [{ text: it.frame, pause: 200 }, { clipName: clip, text: it.sound, rateMul: 0.8, pause: 350 }, it.kw]
      : [
          { text: it.kw, pause: 300 },
          { clipName: clip, text: it.sound, rateMul: 0.8, pause: 350 },
          { clipName: clip, text: it.sound, rateMul: 0.8, pause: 350 },
          it.kw
        ];
    return S.say(after);
  }
  function stepLearnPattern(it) {
    const posEnd = it.pos === 'end';
    const posVce = it.pos === 'vce';
    const help = posVce
      ? 'These letters make the long sound in ' + it.kw + '. Tap the letters to hear the sound again. Then tap play.'
      : posEnd
      ? 'These letters make the sound at the end of ' + it.kw + '. Tap the letters to hear the sound again. Then tap play.'
      : 'These letters make the first sound in ' + it.kw + '. Tap the letters to hear the sound again. Then tap play.';
    const play = () => playPattern(it);
    const pair = it.pair
      ? el('div', { class: 'vce-pair', 'aria-hidden': 'true' },
          el('span', { class: 'short' }, it.pair),
          el('span', { class: 'arrow' }, '→'),
          el('span', { class: 'long' }, it.kw))
      : null;
    lessonScreen({
      help,
      body: el('div', { class: 'center' },
        el('button', { class: 'big-letter pattern', type: 'button', 'data-say': 'Hear the sound', onclick: play },
          el('span', null, it.label)),
        el('div', { class: 'keyword' },
          it.img ? photo(it.img, 'kw-photo') : (it.emoji ? el('span', { class: 'emoji', 'aria-hidden': 'true' }, it.emoji) : null),
          el('span', null, patternKw(it))),
        pair),
      footer: [btn('🔊', 'Hear the sound', play, 'icon-btn'), nextBtn()]
    });
    const parts = it.introParts ? it.introParts.slice() : [{ text: it.intro, pause: 400 }];
    if (posVce) {
      // introParts already includes the letter names, the long-vowel clip, and the short→long pair.
    } else if (!it.frame) {
      parts.push(
        { text: 'Together they make the sound', pause: 150 },
        { clipName: it.clipName, text: it.sound, rateMul: 0.8, pause: 350 },
        { clipName: it.clipName, text: it.sound, rateMul: 0.8, pause: 700 },
        { text: posEnd ? 'This is the sound at the end of' : 'This is the first sound in', pause: 150 }
      );
    } else {
      // Finish the intro as a complete sentence, then pause before the examples in play().
      parts.push({ text: 'This is the sound at the end of ' + it.kw + '.', pause: 400 });
    }
    S.say(parts).then((ok) => { if (ok) play(); });
  }
  function stepFindPattern(it) {
    const opts = shuffle(it.opts.slice());
    const prompt = it.pos === 'vce'
      ? 'Which letters make the long sound in ' + it.kw + '?'
      : it.pos === 'end'
      ? 'Which letters are at the end of ' + it.kw + '?'
      : 'Which letters start the word ' + it.kw + '?';
    // Plural -s is one letter; keep the same wording shape.
    const ask = () => S.say([{ text: prompt, pause: 200 }, { text: it.kw, rateMul: 0.8 }]);
    const choices = opts.map((g) => el('button', { class: 'choice letter-choice', type: 'button', 'aria-label': g, onclick: (e) => pick(e.currentTarget, g === it.letters, ask) }, g.replace(/-/g, '\u2011')));
    lessonScreen({
      help: prompt,
      body: el('div', { class: 'center' },
        it.img ? el('button', { class: 'prompt-photo', type: 'button', 'data-say': 'Hear it again', 'aria-label': 'Hear it again', onclick: ask }, photo(it.img, 'lesson-photo'))
          : btn(it.emoji || '🔊', 'Hear it again', ask, 'prompt-btn'),
        el('div', { class: 'choices' }, choices)),
      footer: btn('🔊', 'Hear it again', ask, 'icon-btn')
    });
    ask();
  }

    /** Shared multiple-choice handler */
  let picking = false;
  async function pick(node, right, ask) {
    if (picking) return;
    if (right) {
      picking = true;
      node.classList.add('right'); good(); vibrate(30);
      await S.say('Yes.');
      await sleep(350);
      picking = false;
      nextStep();
    } else {
      node.classList.add('wrong'); bad(); vibrate([40, 40, 40]);
      setTimeout(() => node.classList.remove('wrong'), 600);
      await S.say({ text: 'Not that one. Try again.', pause: 200 });
      ask();
    }
  }

  // ---- Level 3: missing letter (v20). The word is spoken and pictured; one letter is a gap.
  // Shown letters can be tapped for their sound (Whitney's clips); he taps the missing letter
  // from three choices in A-Z order. Then stepSayIt checks him saying the whole word.
  function stepMissing(it) {
    const ask = () => S.say([{ text: 'Which letter is missing?', pause: 250 }, { text: it.w, rateMul: 0.8 }]);
    const slots = it.w.split('').map((ch, i) => i === it.at
      ? el('button', { class: 'tile-letter gap', type: 'button', 'aria-label': 'Missing letter', 'data-say': 'Which letter is missing?', onclick: ask }, '?')
      : el('button', { class: 'tile-letter', type: 'button', 'data-say': 'Hear this sound',
        onclick: (e) => { flash(e.currentTarget); S.clipOrSay('letters/' + ch, { text: C.soundOf[ch] || ch, rateMul: 0.8 }); } }, ch));
    const choose = (e, l) => {
      if (picking) return;
      if (l === it.miss) { const g = slots[it.at]; g.textContent = l; g.classList.remove('gap'); g.classList.add('on'); }
      pick(e.currentTarget, l === it.miss, ask);
    };
    const choices = it.opts.slice().sort().map((l) => el('button', { class: 'choice letter-choice', type: 'button', 'aria-label': l, onclick: (e) => choose(e, l) }, l));
    lessonScreen({
      help: [{ text: 'Which letter is missing?', pause: 250 }, { text: it.w, pause: 250 }, 'Tap the letter that goes in the gap.'],
      body: el('div', { class: 'center missing' },
        it.img ? el('button', { class: 'prompt-photo', type: 'button', 'data-say': 'Hear it again', 'aria-label': 'Hear it again', onclick: ask }, photo(it.img, 'lesson-photo'))
          : btn(it.emoji, 'Hear it again', ask, 'prompt-btn'),
        el('div', { class: 'tiles' }, slots),
        el('div', { class: 'choices' }, choices)),
      footer: btn('🔊', 'Hear it again', ask, 'icon-btn')
    });
    ask();
  }

  // ---- Level 2
  function stepLearnWord(it) {
    const parts = C.segments(it.w);
    const tiles = parts.map((part) => el('button', {
      class: 'tile-letter' + (part.g.length > 1 ? ' graph' : '') + (part.silent ? ' silent' : ''), type: 'button',
      'data-say': part.silent ? 'This e is silent.' : 'Hear this sound',
      onclick: (e) => {
        flash(e.currentTarget);
        if (part.silent) return S.say('This e is silent.');
        S.clipOrSay(part.clip, { text: part.sound, rateMul: 0.8 });
      }
    }, part.g));
    const blend = () => {
      const seq = [];
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (part.silent) continue; // do not speak "This e is silent" while blending
        const also = (part.vce && parts[i + 1] && parts[i + 1].silent) ? i + 1 : -1;
        seq.push({
          clipName: part.clip, text: part.sound, rateMul: 0.8, pause: 250,
          onstart: () => {
            if (also >= 0) tiles.forEach((t, j) => t.classList.toggle('on', j === i || j === also));
            else highlight(tiles, i);
          }
        });
      }
      seq.push(
        { text: it.w, rateMul: 0.55, pause: 300, onstart: () => tiles.forEach((t) => t.classList.add('on')) },
        { text: it.w, onstart: () => {} },
        { text: '', onstart: () => highlight(tiles, -1) }
      );
      return S.say(seq);
    };
    lessonScreen({
      help: 'Tap each letter to hear its sound. Then tap Sound it out to put the sounds together. Then tap play.',
      body: el('div', { class: 'center' },
        it.img ? photo(it.img, 'lesson-photo') : null,
        el('div', { class: 'tiles' }, tiles),
        btn('🧩', 'Sound it out', blend, 'secondary', '')),
      footer: [btn('🧩', 'Sound it out', blend, 'icon-btn'), nextBtn()]
    });
    S.say('Tap each letter to hear its sound. Then tap Sound it out to put them together.');
  }

  function stepLearnSight(it) {
    const hear = () => S.say(spoken(it));
    const frame = it.heart
      ? 'This is a heart word. You remember it. It says:'
      : 'This is a tricky word. Just remember it. It says:';
    const help = it.heart
      ? 'This is a heart word. You remember it. It says: ' + spoken(it) + '. Then tap play.'
      : 'This is a tricky word. It does not sound out the normal way. Just remember it. It says: ' + spoken(it) + '. Then tap play.';
    lessonScreen({
      help,
      body: el('div', { class: 'center' },
        el('div', { class: 'badge' }, it.heart ? '💛' : '•'),
        el('button', { class: 'big-word', type: 'button', 'data-say': 'Hear the word', onclick: hear }, it.text)),
      footer: [btn('🔊', 'Hear the word', hear, 'icon-btn'), nextBtn()]
    });
    S.say([{ text: frame, pause: 250 }, { text: spoken(it), pause: 300 }, spoken(it)]);
  }

  // ---- Level 3 / verses
  function stepReadSentence(it) {
    const c = chipsFor(it.text, it.say);
    const whole = () => S.say(it.kind === 'verse' ? [{ text: spoken(it), pause: 300 }, it.refSay] : spoken(it));
    const slow = () => readWordByWord(c.chips, c.words);
    const isVerse = it.kind === 'verse';
    lessonScreen({
      help: 'Tap any word to hear it. Tap the turtle to hear it slowly, one word at a time. Tap the speaker to hear it all. Then tap play.',
      body: el('div', { class: 'center' },
        isVerse ? el('div', { class: 'badge' }, '📖') : null,
        c.node,
        isVerse ? el('div', { class: 'ref' }, it.ref, el('small', null, ' KJV')) : null),
      footer: [btn('🐢', 'Slow, one word at a time', slow, 'icon-btn'), btn('🔊', 'Hear it all', whole, 'icon-btn'), nextBtn()]
    });
    S.say('Tap any word to hear it. Tap the turtle to hear it slowly.');
  }

  // ---- Level 4
  function stepLearnReal(it) {
    const meaning = it.kind === 'menu'
      ? [{ text: it.t, pause: 300 }, it.price]
      : it.kind === 'sign'
        ? [{ text: 'This sign says:', pause: 150 }, { text: it.say, pause: 400 }, it.mean]
        : [{ text: 'This says:', pause: 150 }, { text: it.t, pause: 400 }, it.mean];
    const hear = () => S.say(meaning);
    const thing = el('button', { class: 'thing', type: 'button', 'data-say': 'Hear it', onclick: hear }, renderThing(it));
    lessonScreen({
      help: 'Tap it to hear what it says. Then tap play.',
      body: el('div', { class: 'center' }, thing, (it.kind === 'menu' && !it.img) ? el('div', { class: 'emoji big' }, it.emoji) : null),
      footer: [btn('🔊', 'Hear it', hear, 'icon-btn'), nextBtn()]
    });
    hear();
  }

  // Countdown ring for the mic button (see stepSayIt). Drawn as an SVG rounded rectangle just outside
  // the button; reduced motion: drains in 1-second steps instead of smoothly.
  function countdownRing(button) {
    const NS = 'http://www.w3.org/2000/svg';
    let svg = null, bar = null, secs = null, raf = 0, tick = 0, t0 = 0, total = 0, P = 0;
    const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    function stop() {
      cancelAnimationFrame(raf); clearInterval(tick); raf = 0; tick = 0;
      if (svg) svg.remove(); if (secs) secs.remove();
      svg = bar = secs = null;
      button.classList.remove('timed', 'hearing');
      delete button.dataset.left;
    }
    function draw() {
      if (!bar) return;
      const left = Math.max(0, total - (Date.now() - t0));
      const step = reduced() ? Math.ceil(left / 1000) * 1000 : left;
      const frac = total ? step / total : 0;
      bar.style.strokeDashoffset = String(P * (1 - frac));
      const col = frac > 0.5 ? 'green' : frac > 0.25 ? 'amber' : 'red';
      if (svg.dataset.col !== col) svg.dataset.col = col;
      const n = String(Math.ceil(left / 1000));
      if (secs.textContent !== n) secs.textContent = n;
      button.dataset.left = String(Math.round(frac * 100));
      if (!left) { cancelAnimationFrame(raf); clearInterval(tick); }
    }
    function start(ms) {
      stop();
      const w = button.offsetWidth, h = button.offsetHeight;
      if (!w || !h) return;
      const G = 7, SW = 8;                                // gap outside the button, stroke width
      const W = w + 2 * G, H = h + 2 * G, r = Math.min(26, H / 2 - SW / 2), x = SW / 2, y = SW / 2;
      const iw = W - SW, ih = H - SW;
      // path from top-centre, clockwise
      const d = `M${W / 2} ${y}H${x + iw - r}A${r} ${r} 0 0 1 ${x + iw} ${y + r}V${y + ih - r}A${r} ${r} 0 0 1 ${x + iw - r} ${y + ih}` +
        `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + ih - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
      P = 2 * (iw - 2 * r) + 2 * (ih - 2 * r) + 2 * Math.PI * r;
      svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'mic-ring'); svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
      svg.style.left = svg.style.top = -G + 'px';
      const track = document.createElementNS(NS, 'path'); track.setAttribute('d', d); track.setAttribute('class', 'track');
      bar = document.createElementNS(NS, 'path'); bar.setAttribute('d', d); bar.setAttribute('class', 'bar');
      bar.style.strokeDasharray = `${P} ${P}`;
      svg.append(track, bar);
      secs = el('span', { class: 'mic-secs', 'aria-hidden': 'true' });
      button.classList.add('timed');
      button.append(svg, secs);
      t0 = Date.now(); total = ms;
      draw();
      if (reduced()) tick = setInterval(draw, 250);
      else { const loop = () => { draw(); if (bar && Date.now() - t0 < total) raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop); }
    }
    function hearing() {   // speech started: stop the countdown, show a full steady ring
      if (!svg) return;
      cancelAnimationFrame(raf); clearInterval(tick);
      bar.style.strokeDashoffset = '0'; svg.dataset.col = 'hearing';
      secs.remove(); button.classList.add('hearing'); button.dataset.left = 'hearing';
    }
    return { start, stop, hearing };
  }

  // ---- Say it (speech recognition or self-check)
  // Mic is the primary check. Speech.listen() always resolves (start watchdog + max-listen
  // cap); 🎤 becomes ⏹ while listening. 👍 is "Continue anyway" after N soft fails (or when
  // there is no mic) — not the primary finish. On iPhone home-screen, a dead recognizer
  // drops the mic and falls back to thumbs up.
  let micBlocked = false;       // mic permanently unusable this session (denied / broken)
  let micAttempts = 0;          // listen attempts this session (first one may hit the permission prompt)
  let sayToken = 0;             // changes whenever a say-step is left, so stale results are ignored
  const HARD_FAIL = ['not-allowed', 'service-not-allowed', 'unsupported', 'audio-capture', 'language-not-supported'];
  const FAILS_BEFORE_CONTINUE = 2; // soft fails (wrong match or no-speech) before 👍 Continue anyway
  function stepSayIt(it) {
    const my = ++sayToken;
    const alive = () => my === sayToken && lesson && lesson.it === it;
    const target = answerText(it);
    const iosPwa = !!S.isIOSStandalone;
    const micOn = state.settings.mic && S.canListen() && !micBlocked;
    let fails = 0;
    let busy = false;
    let lastAlts = null; // most recent recognizer alternatives (for scoring a late 👍)

    let display;
    if (it.kind === 'sentence' || it.kind === 'verse') display = chipsFor(it.text, it.say).node;
    else if (it.kind === 'sign' || it.kind === 'menu' || it.kind === 'form') display = renderThing(it);
    else display = el('div', { class: 'big-word' }, it.text);

    const status = el('div', { class: 'status', 'aria-live': 'polite' });
    // Speak window (ms) after the mic opens: a learner who says nothing in it hears "I didn’t hear that,
    // please try again." Once speech starts the window no longer applies (speech.js), so nobody is cut off.
    // Words / letters / signs / menu / form lines: 7 s. Sentences and verses: 6 s + 0.5 s per word,
    // rounded up to whole seconds, between 8 s and 20 s (e.g. 4-word sentence 8 s, 17-word verse 15 s).
    const listenMs = (it.kind === 'sentence' || it.kind === 'verse')
      ? Math.min(20000, Math.max(8000, Math.ceil((6000 + 500 * String(target).split(/\s+/).filter(Boolean).length) / 1000) * 1000))
      : 7000;
    // v28: sentences and verses keep listening through pauses between words (a slow reader pauses). The listen
    // ends when the whole text is heard, after 3.5 s of quiet once the words match (7.5 s while they don't yet), or when the learner taps ⏹. After the first
    // words the cap is 10 s + 2 s per word (30 s to 90 s), so a whole verse fits.
    const cont = it.kind === 'sentence' || it.kind === 'verse';
    const normW = (x) => String(x || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    const targetW = normW(target);
    const maxListen = cont ? Math.min(90000, Math.max(30000, 10000 + 2000 * targetW.length)) : undefined;
    // Done early only when the whole text is there: enough words, a good match, and the last word heard.
    const heardAll = (alts) => alts.some((a) => {
      const w = normW(a);
      return w.length >= targetW.length && S.matches(target, [a], C.homophones) && S.matches(targetW[targetW.length - 1], [w[w.length - 1]], C.homophones);
    });
    const reveal = el('div', { class: 'emoji big reveal' });
    const hear = () => { if (busy) cancel(); S.say(it.kind === 'menu' ? it.t : spoken(it)); };
    const micBtn = btn('🎤', 'Tap the mic, then say it out loud', () => (busy ? stopNow() : listen()), 'mic grow');
    const okBtn = btn('👍', 'Continue anyway', () => onContinue(), 'ok-btn grow');
    const what = it.kind === 'sentence' ? 'sentence' : it.kind === 'verse' ? 'verse' : 'it';
    const SAY = {
      mic: { it: 'Tap the mic, then say it out loud. The app will check.',
        sentence: 'Tap the mic, then say the sentence out loud. The app will check.',
        verse: 'Tap the mic, then say the verse out loud. The app will check.' },
      noMic: { it: 'Read it out loud. When you’re done, tap the thumbs up.',
        sentence: 'Read the sentence out loud. When you’re done, tap the thumbs up.',
        verse: 'Read the verse out loud. When you’re done, tap the thumbs up.' },
      continueHint: 'Try again, or tap Continue anyway.'
    };
    const HELP_EXTRA = 'If you need help, tap the speaker.';
    const hearBtn = btn('🔊', 'Hear it', hear, 'icon-btn');

    const instr = (micOn ? SAY.mic : SAY.noMic)[what];
    const ui = lessonScreen({
      help: [instr, HELP_EXTRA],
      body: el('div', { class: 'center' }, el('div', { class: 'say-target' }, display), reveal, status),
      // Mic path: no 👍 until soft fails (or mic dropped). No-mic: 👍 is the finish.
      footer: micOn ? [hearBtn, micBtn] : [hearBtn, okBtn]
    });
    S.say(instr);

    function showContinue() {
      okBtn.setAttribute('aria-label', 'Continue anyway');
      okBtn.dataset.say = 'Continue anyway';
      if (!ui.foot.contains(okBtn)) ui.foot.append(okBtn);
    }
    function onContinue() {
      if (busy) cancel();
      // Prefer scoring a recent listen result over a free pass.
      if (lastAlts && S.matches(target, lastAlts, C.homophones)) {
        success(lastAlts[0]);
        return;
      }
      success(null);
    }
    // Countdown ring around the mic while it listens (no reading needed): a thick ring that drains over
    // the speak window and turns green -> amber -> red, plus a big seconds number. Removed when listening ends.
    const ring = countdownRing(micBtn);
    function setListening(on) {
      busy = on;
      if (!on) ring.stop();
      micBtn.classList.toggle('listening', on);
      micBtn.setAttribute('aria-label', on ? 'Stop' : 'Tap the mic, then say it out loud');
      micBtn.dataset.say = on ? 'Stop' : 'Tap the mic, then say it out loud';
      const ico = micBtn.querySelector('.ico');
      if (ico) ico.textContent = on ? '⏹' : '🎤';
    }
    function cancel() {
      try { S.cancelListen(); } catch (e) {}
      setListening(false);
    }
    // ⏹ while listening: "I'm done". Words already heard are checked; nothing heard just stops.
    function stopNow() {
      let scored = false;
      try { scored = S.finishListen(); } catch (e) {}
      if (!scored) setListening(false); // nothing heard: same as before, back to the mic at once (no auto-retry)
    }
    function dropMic(msg) {
      micBlocked = true;
      setHelp([SAY.noMic[what], HELP_EXTRA]);
      micBtn.remove();
      okBtn.setAttribute('aria-label', 'Thumbs up: I read it');
      okBtn.dataset.say = 'Thumbs up: I read it';
      showContinue();
      status.textContent = '🎤 ✗';
      status.className = 'status no';
      if (msg) S.say(msg);
    }
    async function attempt(first) {
      const startTimeout = first ? 4000 : iosPwa ? 2500 : 3000; // first try may sit behind the permission prompt
      return S.listen({
        timeout: listenMs,
        startTimeout,
        continuous: cont,
        pauseMs: 3500,       // quiet that ends the listen once the words heard already match the text
        slowPauseMs: 7500,   // quiet that ends it while they do not (a slow reader working out a word)
        isGood: cont ? (alts) => S.matches(target, alts, C.homophones) : undefined,
        maxListen,
        isDone: cont ? heardAll : undefined,
        onstart: () => { if (alive() && busy) { status.textContent = '👂'; ring.start(listenMs); } },
        onspeech: () => { if (alive() && busy) ring.hearing(); }
      });
    }
    async function listen() {
      if (busy || !alive()) return;
      setListening(true);
      status.textContent = '…';
      status.className = 'status';
      let res;
      try {
        const first = micAttempts === 0;
        micAttempts++;
        const t0 = Date.now();
        res = await attempt(first);
        const quick = Date.now() - t0 < 1500; // died almost at once (typical right after the permission grant)
        // The very first attempt often dies because the permission prompt was on screen.
        // Now that permission is (probably) granted, retry once automatically.
        if (alive() && busy && first && !res.ok && (!res.started || quick) &&
            ['start-timeout', 'ended-early', 'start-failed', 'aborted', 'cancelled', 'no-speech', 'network', 'error'].includes(res.error)) {
          status.textContent = '…';
          res = await attempt(false);
        }
      } catch (e) {
        res = { ok: false, error: 'error', started: false };
      } finally {
        ring.stop();
        if (alive()) {
          setListening(false);
          // Ended without a result (Stop, no speech, error): don't leave 👂 / … behind.
          if (status.textContent === '👂' || status.textContent === '…') status.textContent = '';
        }
      }
      if (!alive()) return;              // user left the screen meanwhile
      if (res.error === 'cancelled') return; // user tapped stop / 👍 / speaker
      try {
        if (res.ok) lastAlts = res.alts;
        if (res.ok && S.matches(target, res.alts, C.homophones)) { success(res.alts[0]); return; }
        if (!res.ok && HARD_FAIL.includes(res.error)) {
          dropMic('The mic is not working here. Read it out loud. When you’re done, tap the thumbs up.');
          return;
        }
        // Recognizer never started (watchdog) on an iPhone home-screen app: it won't get better.
        if (!res.ok && !res.started && iosPwa) {
          dropMic(SAY.noMic[what]);
          return;
        }
        fails++;
        bad();
        const offerContinue = fails >= FAILS_BEFORE_CONTINUE;
        if (offerContinue) showContinue();
        if (fails >= 3 && !res.started) { dropMic(); return; }
        if (res.ok) {
          status.textContent = '“' + res.alts[0] + '”';
          status.className = 'status no';
          if (!(await S.say({ text: 'Not quite. Listen.', pause: 200 })) || !alive()) return;
          if (!(await S.say({ text: spoken(it), rateMul: 0.8, pause: 300 }, { queue: true })) || !alive()) return;
          S.say(offerContinue ? SAY.continueHint : 'Try again.', { queue: true });
        } else {
          status.textContent = '🔇';
          status.className = 'status no';
          // Nothing heard in the speak window (or the recognizer gave up): say so out loud; mic is ready again.
          if (!(await S.say('I didn’t hear that, please try again.')) || !alive()) return;
          if (offerContinue) S.say('Or tap Continue anyway.', { queue: true });
        }
      } catch (e) {
        setListening(false);
        if (fails >= FAILS_BEFORE_CONTINUE) showContinue();
      }
    }
    async function success(heard) {
      if (!alive()) return;
      try { S.cancelListen(); } catch (e) {}
      busy = false;
      good(); vibrate(30);
      status.textContent = heard ? '✓ “' + heard + '”' : '✓';
      status.className = 'status yes';
      if (it.img && it.kind !== 'letter') { reveal.replaceChildren(photo(it.img, 'reveal-photo')); }
      else if (it.emoji && it.kind !== 'letter') reveal.textContent = it.emoji;
      ui.foot.replaceChildren(hearBtn, nextBtn('pulse'));
      await S.say({ text: heard ? 'Yes. You read it.' : 'Got it.', tts: heard ? ['Yes.', 'You', 'red', 'it.'].join(' ') : undefined, pause: 250 });
      if (alive() && (it.kind === 'word' || it.kind === 'sight' || it.kind === 'missing')) S.say(spoken(it), { queue: true });
    }
  }

  // ---- Find (multiple choice)
  function poolFor(it) {
    if (it.kind === 'word') return levelItems(it.level).filter((x) => x.kind === 'word');
    if (it.kind === 'sight') return C.items.filter((x) => x.kind === 'sight');
    return levelItems(C.REAL_LIFE, it.cat);
  }
  function stepFind(it) {
    const pool = poolFor(it).filter((x) => x.id !== it.id && x.text.toLowerCase() !== it.text.toLowerCase());
    const sameLen = pool.filter((x) => x.text.length === it.text.length);
    const others = shuffle(sameLen.length >= 2 ? sameLen : pool).slice(0, 2);
    const opts = shuffle([it].concat(others));
    const name = it.kind === 'menu' ? it.t : spoken(it);
    const prompt = it.kind === 'sign' ? 'Find the sign that says:' : it.kind === 'form' ? 'Find the line that says:' : 'Find the word:';
    const ask = () => S.say([{ text: prompt, pause: 200 }, { text: name, rateMul: 0.85 }]);
    const choices = opts.map((x) => el('button', { class: 'choice', type: 'button', 'aria-label': 'Choice', onclick: (e) => pick(e.currentTarget, x === it, ask) }, renderThing(x, true)));
    lessonScreen({
      help: prompt + ' ' + name,
      body: el('div', { class: 'center' }, btn('🔊', 'Hear it again', ask, 'prompt-btn'), el('div', { class: 'choices col' }, choices)),
      footer: btn('🔊', 'Hear it again', ask, 'icon-btn')
    });
    ask();
  }

  // ---- Done
  function nextItemAfter(it) {
    const i = C.items.indexOf(it);
    const sameGroup = C.items.slice(i + 1).find((x) => x.level === it.level && x.cat === it.cat);
    return sameGroup || firstUndone(C.items);
  }
  function renderDone() {
    const it = lesson.it;
    const wasDone = isDone(it);
    state.done[it.id] = Date.now();
    save();
    const streak = R.practice(rw);              // any finished item counts as practice today
    const newWord = R.addWord(rw, it, state.done[it.id]);
    const milestones = R.checkMilestones(rw);   // each fires only once, ever
    R.save(rw);
    const group = levelItems(it.level, it.level === C.REAL_LIFE ? it.cat : null);
    const groupDone = !wasDone && pct(group) === 100;
    const nxt = nextItemAfter(it);
    screen({
      back: backFor(it),
      help: 'Done. Tap play for the next one. Tap the circle arrow to do this one again.',
      body: el('div', { class: 'center' + (milestones.length ? ' has-milestone' : '') },
        el('div', { class: 'done-mark' }, '✓'),
        el('div', { class: 'done-label' }, it.kind === 'verse' ? it.ref : it.label),
        newWord ? el('div', { class: 'added', 'aria-label': 'Added to your word bank' }, '📚 +1') : null,
        milestones.map(milestoneCard)),
      footer: [
        btn('🔁', 'Do it again', () => viewLesson(it.id), 'icon-btn'),
        nxt ? btn('▶', 'Next', () => go('#/lesson/' + nxt.id), 'primary grow') : btn('🏠', 'Home', () => go('#/home'), 'primary grow')
      ]
    });
    good();
    const lines = [];
    if (streak.restarted) lines.push({ text: 'Welcome back. This is day 1 of a new streak.', pause: 300 });
    milestones.forEach((m) => lines.push({ text: m.text, pause: 400 }));
    if (milestones.length) lines.push({ text: 'Tap Tell Jeffrey to send him a text. Or tap play for the next one.' });
    else lines.push(groupDone ? 'You finished this section. Tap play for the next one.' : 'Done. Tap play for the next one.');
    S.say(lines);
  }

  // ---------------------------------------------------------------- word bank
  function viewWords() {
    const list = R.wordList(rw);
    const n = list.length;
    const countText = n === 0 ? 'No words yet.' : 'You know ' + n + (n === 1 ? ' word.' : ' words.');
    const help = n === 0
      ? 'This is your word bank. Every word you learn goes here. Finish a word lesson to add your first word.'
      : countText + ' Tap any word to hear it.';
    const sayCount = () => S.say(countText);
    screen({
      title: '📚 Word Bank', back: '#/home', help,
      body: el('div', { class: 'bank' },
        el('button', { class: 'bank-count', type: 'button', 'data-say': countText, 'aria-label': countText, onclick: sayCount },
          el('span', null, countText), el('span', { class: 'stat-spk', 'aria-hidden': 'true' }, '🔊')),
        n ? el('div', { class: 'items bank-words' }, list.map((x) => el('button', {
          class: 'item bank-word', type: 'button', 'data-say': x.say, 'aria-label': x.say,
          onclick: (e) => { flash(e.currentTarget); S.say(x.say); }
        }, x.w))) : el('div', { class: 'emoji big', 'aria-hidden': 'true' }, '📚')),
      footer: btn('🔊', 'Hear how many words', sayCount, 'icon-btn grow')
    });
    S.say(help);
  }

  // ---------------------------------------------------------------- milestone card
  // Shown on the done screen when a milestone is reached for the first time. "Tell Jeffrey"
  // is a plain sms: link: the phone opens a pre-written text and Adam taps Send himself.
  function milestoneCard(m) {
    return el('div', { class: 'milestone' },
      el('button', { class: 'milestone-msg', type: 'button', 'data-say': m.text, 'aria-label': m.text, onclick: () => S.say(m.text) },
        el('span', null, m.text), el('span', { class: 'stat-spk', 'aria-hidden': 'true' }, '🔊')),
      el('a', { class: 'btn tell', href: R.smsHref(m), 'data-say': 'Tell Jeffrey. This opens a text message to Jeffrey. You tap send.', 'aria-label': 'Tell Jeffrey' },
        el('span', { class: 'ico', 'aria-hidden': 'true' }, '💬'), el('span', { class: 'txt' }, 'Tell Jeffrey')));
  }

  // ---------------------------------------------------------------- settings
  function viewSettings() {
    const speeds = [[0.65, '🐢', 'Slow'], [0.85, '🚶', 'Normal'], [1.0, '🏃', 'Fast']];
    const speedRow = el('div', { class: 'seg' }, speeds.map(([r, ico, name]) => {
      const b = btn(ico, name + ' speech', () => {
        state.settings.rate = r; save(); S.setRate(r);
        speedRow.querySelectorAll('.btn').forEach((x) => x.classList.remove('sel')); b.classList.add('sel');
        S.say('This is how fast I talk.');
      }, r === state.settings.rate ? 'sel' : '', name);
      return b;
    }));

    const voiceSel = el('select', { class: 'select', 'aria-label': 'Voice', onchange: (e) => {
      state.settings.voice = e.target.value; save(); applyVoice(); S.say('Hello. This is my voice.');
    } });
    function fillVoices() {
      const cur = state.settings.voice || '';
      const vs = S.englishVoices();
      voiceSel.replaceChildren(
        el('option', { value: '', selected: cur === '' }, 'Natural voice (recommended)'),
        el('option', { value: '__phone', selected: cur === '__phone' }, 'Phone voice: automatic'),
        ...vs.map((v) => el('option', { value: v.name, selected: v.name === cur }, 'Phone voice: ' + v.name + ' (' + v.lang + ')')));
    }
    fillVoices();
    if (window.speechSynthesis && 'onvoiceschanged' in speechSynthesis) speechSynthesis.addEventListener('voiceschanged', fillVoices, { once: true });

    const micRow = S.canListen()
      ? (function () {
        const b = btn(state.settings.mic ? '🎤' : '🚫', 'Microphone on or off', () => {
          state.settings.mic = !state.settings.mic; save(); micBlocked = false;
          b.querySelector('.ico').textContent = state.settings.mic ? '🎤' : '🚫';
          b.querySelector('.txt').textContent = state.settings.mic ? 'On' : 'Off';
          S.say(state.settings.mic ? 'Microphone on.' : 'Microphone off. You will tap thumbs up instead.');
        }, '', state.settings.mic ? 'On' : 'Off');
        return b;
      })()
      : el('p', { class: 'note' }, 'Speech recognition is not available in this browser. The app uses a 👍 button instead.');

    let armed = false;
    const reset = btn('🗑️', 'Erase all progress', () => {
      if (!armed) { armed = true; reset.classList.add('danger'); reset.querySelector('.txt').textContent = 'Tap again to erase'; S.say('Tap again to erase all progress.'); return; }
      state.done = {}; save(); rw = R.blank(); R.save(rw); S.say('Progress erased.'); go('#/home');
    }, '', 'Erase progress');

    const done = Object.keys(state.done).length;
    screen({
      title: '⚙️', back: '#/home',
      help: 'Settings. Change how fast the voice talks, pick a voice, or turn the microphone on or off.',
      body: el('div', { class: 'settings' },
        el('h2', null, '🔊 Speed'), speedRow,
        el('h2', null, '🗣️ Voice'), voiceSel,
        el('h2', null, '🎤 Microphone'), micRow,
        el('h2', null, '📈 Progress'), el('p', { class: 'note' }, done + ' / ' + C.items.length + ' done. Saved only on this phone.'), reset,
        el('h2', null, '🎵 Songs'),
        el('p', { class: 'note' }, 'Phonics songs. Songs need internet.'),
        btn('🎵', 'Songs', () => go('#/songs'), '', 'Songs'),
        el('h2', null, '📷 Photo credits'),
        el('p', { class: 'note' }, 'Who took the photos in this app, and the licence for each one.'),
        btn('📷', 'Photo credits', () => go('#/credits'), '', 'Photo credits'),
        el('h2', null, '📲 Install'),
        el('p', { class: 'note' }, 'iPhone: Safari → Share → Add to Home Screen. Android: Chrome menu ⋮ → Install app / Add to Home screen.'),
        el('p', { class: 'note small' }, 'Bible verses: King James Version (public domain). No accounts. No tracking by this app. Playing a song loads YouTube, which has its own privacy rules. Works offline after first visit.'))
    });
  }

  function viewCredits() {
    const credits = (window.PHOTO_CREDITS || []).slice();
    const items = credits.map((c) => {
      const lic = c.licenseUrl
        ? el('a', { href: c.licenseUrl, target: '_blank', rel: 'noopener noreferrer' }, c.license)
        : el('span', null, c.license);
      const src = c.sourceUrl
        ? el('a', { href: c.sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Source')
        : null;
      const bits = [
        el('img', { class: 'credit-photo', src: 'images/' + c.file, alt: c.subject, width: 72, height: 72 }),
        el('div', { class: 'credit-body' },
          el('div', { class: 'credit-title' }, c.subject),
          el('div', null, 'Photo: ' + c.author),
          el('div', null, 'Licence: ', lic, src ? el('span', null, ' · ') : null, src),
          c.modified ? el('div', { class: 'credit-mod' }, c.modified) : null)
      ];
      return el('div', { class: 'credit' }, ...bits);
    });
    const help = 'Photo credits. These photos are used in the app.';
    screen({
      title: '📷 Photo credits',
      back: '#/settings',
      help,
      body: el('div', { class: 'credits' },
        el('p', { class: 'note' }, 'These photos are used in the app. Credit goes to the photographers and rights holders below.'),
        ...items)
    });
    S.say([{ text: 'Photo credits.', pause: 250 }, { text: 'These photos are used in the app.' }]);
  }


  // ---------------------------------------------------------------- songs (v29 Short A; v30 Short I; v31 Normal / Slowed down versions)
  // Songs live in a simple list in content.js (C.songs). Each song has a Normal version (video) and a
  // Slowed down version (slow). The YouTube player (privacy-enhanced youtube-nocookie, rel=0) is only
  // put on the page when the learner taps "Normal version" or "Slowed down version", so opening the
  // app, a lesson, the Songs list or a song makes no request to YouTube. Nothing about the video is cached.
  const SONGS = C.songs || [];
  const VERSIONS = [
    { key: 'normal', label: 'Normal version' },
    { key: 'slow', label: 'Slowed down version' }
  ];
  const CHOOSE = 'Tap Normal version or Slowed down version.';
  const videoOf = (sg, v) => (v === 'slow' && sg.slow) || sg.video;
  const songBtnFor = (it) => {
    const sg = SONGS.find((x) => x.lesson === it.id);
    return sg ? btn('🎵', 'Song: ' + (sg.say || sg.title), () => openSong(sg.id, '#/lesson/' + it.id), 'song-btn', 'Song') : null;
  };
  // L2: the back target is kept in the history entry, so a reload on the song screen still goes back
  // to where the song was opened from (the lesson or the Songs list).
  let songBack = '#/songs';
  const openSong = (id, from, version) => {
    songBack = from;
    go('#/song/' + id + (version ? '/' + version : ''));
    try { history.replaceState({ songBack: from }, ''); } catch (e) {}
  };
  // one version choice button; on the song screen the active one is marked with aria-pressed and a highlight
  const versionBtn = (v, onclick, pressed) => {
    const b = btn('▶', v.label, onclick, 'song-ver song-ver-' + v.key, v.label);
    if (pressed) b.setAttribute('aria-pressed', 'false');
    b.dataset.version = v.key;
    return b;
  };
  let songCleanup = null;
  function viewSongs() {
    const help = 'Songs. ' + CHOOSE;
    screen({
      title: '🎵 Songs', back: '#/settings',
      help,
      body: el('div', { class: 'song-list' }, SONGS.map((sg) =>
        el('div', { class: 'song-card', role: 'group', 'aria-label': sg.title },
          el('div', { class: 'song-card-head' },
            el('span', { class: 'stat-ico', 'aria-hidden': 'true' }, '🎵'),
            el('span', { class: 'song-card-title' }, sg.title)),
          el('div', { class: 'song-versions' }, VERSIONS.map((v) =>
            versionBtn(v, () => openSong(sg.id, '#/songs', v.key)))))))
    });
    S.say(help);
  }
  function viewSong(id, version) {
    const sg = SONGS.find((x) => x.id === id);
    if (!sg) return go('#/home');
    const stBack = history.state && history.state.songBack;
    if (stBack) songBack = stBack;
    const back = songBack && !songBack.startsWith('#/song/' + sg.id) ? songBack : '#/songs';
    const OFFLINE_MSG = 'The song needs internet. Try again when you are online.';
    const stage = el('div', { class: 'song-stage' });
    const note = el('p', { class: 'note song-note', role: 'status' });
    const choices = VERSIONS.map((v) => versionBtn(v, () => start(v.key), true));
    const choiceRow = el('div', { class: 'song-versions song-choices' }, choices);
    let current = null;   // version now playing, or null
    const yt = el('a', { class: 'btn song-yt', href: 'https://www.youtube.com/watch?v=' + encodeURIComponent(sg.video),
      target: '_blank', rel: 'noopener noreferrer', 'data-say': 'Open on YouTube', 'aria-label': 'Open on YouTube' },
      el('span', { class: 'ico', 'aria-hidden': 'true' }, '↗'), el('span', { class: 'txt' }, 'Open on YouTube'));
    const mark = (v) => choices.forEach((b) => {
      const on = b.dataset.version === v;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('on', on);
    });
    function offline(v) {
      stage.replaceChildren();
      current = null;
      mark(null);
      note.textContent = '📶 ' + OFFLINE_MSG;
      const fb = choices.find((b) => b.dataset.version === v) || choices[0];
      try { fb.focus({ preventScroll: true }); } catch (e) {}   // M4: keep keyboard focus on a choice button
      S.say(OFFLINE_MSG);
    }
    function start(v) {
      if (!navigator.onLine) return offline(v);
      note.textContent = '';
      const label = VERSIONS.find((x) => x.key === v).label;
      const vid = videoOf(sg, v);
      const f = el('iframe', { class: 'song-frame', title: sg.title + ' (' + label + ') video player', tabindex: '-1',
        src: 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(vid) + '?rel=0&playsinline=1&autoplay=1',
        allow: 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen',
        allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' });
      stage.replaceChildren(f);
      current = v;
      mark(v);
      yt.href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(vid);
      try { f.focus({ preventScroll: true }); } catch (e) {}   // M4: move focus to the player
    }
    // offline while the player is open: remove the player + message. Offline before a choice: just show the message.
    const onOff = () => {
      if (stage.querySelector('iframe')) return offline(current);
      note.textContent = '📶 ' + OFFLINE_MSG;
    };
    const onOn = () => { if (!stage.querySelector('iframe')) note.textContent = ''; };   // L3: back online, clear the note
    window.addEventListener('offline', onOff);
    window.addEventListener('online', onOn);
    songCleanup = () => { window.removeEventListener('offline', onOff); window.removeEventListener('online', onOn); };
    screen({
      title: '🎵 Song', back,
      help: [sg.say || sg.title, CHOOSE + ' Songs need internet.'],
      body: el('div', { class: 'song' },
        el('h2', { class: 'song-title' }, sg.title),
        el('p', { class: 'note song-credit' }, 'Raiment Records · AI-generated music; lyrics by Jeffrey with AI help'),
        choiceRow, stage, note, yt)
    });
    const off = !navigator.onLine;
    if (off) note.textContent = '📶 ' + OFFLINE_MSG;
    // opened from Settings > Songs with a chosen version: the learner already tapped it, so start it
    const chosen = VERSIONS.some((v) => v.key === version) ? version : null;
    if (chosen && !off) start(chosen);
    else if (chosen && off) { try { choices.find((b) => b.dataset.version === chosen).focus({ preventScroll: true }); } catch (e) {} }
    // L1: opened while offline: say the offline message too (Kokoro clip)
    S.say([{ text: sg.say || sg.title, pause: 250 }, CHOOSE].concat(off ? [{ text: OFFLINE_MSG, pause: 250 }] : []));
  }

  // ---------------------------------------------------------------- install prompt (Android/Chrome)
  let deferredInstall = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); deferredInstall = e;
    if (/^#?\/?(home)?$/.test(location.hash.replace('#/', '')) && state.started) viewHome();
  });
  async function installApp() {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    try { await deferredInstall.userChoice; } catch (e) {}
    deferredInstall = null;
    viewHome();
  }

  // ---------------------------------------------------------------- router
  function route() {
    sayToken++;
    try { S.stop(); S.cancelListen(); } catch (e) {}
    if (S.setNoTts) S.setNoTts(false); // do not leak a letter/pattern silent lesson onto the next screen
    picking = false;
    if (songCleanup) { songCleanup(); songCleanup = null; }
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    if (!state.started && parts[0] !== 'settings' && parts[0] !== 'credits') return viewWelcome();
    switch (parts[0]) {
      case 'level': return parts[2] ? viewCat(parts[2]) : viewLevel(parseInt(parts[1], 10));
      case 'lesson': return viewLesson(decodeURIComponent(parts[1] || ''));
      case 'settings': return viewSettings();
      case 'credits': return viewCredits();
      case 'words': return viewWords();
      case 'songs': return viewSongs();
      case 'song': return viewSong(decodeURIComponent(parts[1] || ''), parts[2] || '');
      default: return viewHome();
    }
  }
  window.addEventListener('popstate', route);   // phone back button / swipe
  window.addEventListener('hashchange', route); // manual URL edits
  // Leaving the app mid-listen (home button, call, app switch): stop the recognizer.
  window.addEventListener('resize', () => { fitItemTiles(app); const tp = app.querySelector('.top'); if (tp) fitTitle(tp); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { try { S.cancelListen(); } catch (e) {} } });
  route();

  // ---------------------------------------------------------------- service worker (offline)
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }

  // test hook (harmless): lets automated checks inspect state
  window.__readAloud = { state: () => state, items: C.items.length, helpText: () => helpText, rewards: () => rw };
})();
