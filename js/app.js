import { DISTRICTS, PLACES } from './geo.js';
import { Globe } from './globe.js';
import { Film, MONTHS, number, plainNumber } from './film.js';
import { soundtrack } from './audio.js';
import { exportMp4, canExport, needsRecorder } from './export.js';
import { track } from './track.js';
import { setupCard } from './card.js';
import { px, unpx, inside, outline } from './bdmap.js';
import { loadSettings, LOOKS, APPS, COLORS, PREVIEW } from './settings.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v === true ? e.setAttribute(k, '') : v !== false && v != null && e.setAttribute(k, v);
  e.append(...kids); return e;
};
const svg = (tag, attrs = {}) => { const e = document.createElementNS(SVG, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const bn = (n) => number(n, 'bn');

// ---------- what the owner set from /admin/ ----------
const cfg = await loadSettings();
for (const p of cfg.places) if (DISTRICTS.some((d) => d.id === p.d) && !PLACES.some((q) => q.en === p.en)) PLACES.push({ ...p, k: 'P' });
(function dress() {
  const root = document.documentElement.style, rgb = (h) => h.match(/[0-9a-f]{2}/gi).map((v) => parseInt(v, 16)), c = cfg.colors;
  if (c.land !== COLORS.land) { root.setProperty('--paddy', c.land); root.setProperty('--paddy-hi', `rgb(${rgb(c.land).map((v) => Math.round(v * 0.82))})`); }
  if (c.picked !== COLORS.picked) root.setProperty('--picked', c.picked);
  if (c.back !== COLORS.back) root.setProperty('--river', c.back);
  if (c.button !== COLORS.button) { const [r, g, b] = rgb(c.button); root.setProperty('--btn', c.button); root.setProperty('--on-btn', r * 0.3 + g * 0.59 + b * 0.11 > 165 ? 'var(--ink)' : '#fff'); }
  $('tagline').textContent = cfg.tagline;
  $('notice').textContent = cfg.notice.text; $('notice').hidden = !cfg.notice.on || !cfg.notice.text;
  $('previewbar').hidden = !PREVIEW;
  document.querySelector('.who').hidden = !cfg.show.who;
  for (const k of Object.keys(APPS)) if (!cfg.apps.includes(k)) for (const i of document.querySelectorAll(`.app.${k}`)) i.parentElement.hidden = true;
  root.setProperty('--apps', cfg.apps.length);
})();

// on iPhone and iPad every browser is Safari inside, so only a newer iOS helps
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const BETTER = IOS ? 'ফোনের সেটিংস থেকে iOS আপডেট করো (১৬.৪ বা তার নতুন লাগবে)।' : 'Chrome বা Edge দিয়ে খোলো।';
const FORMATS = { '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080] };
const OPTIONS = [
  ['format', 'সাইজ', { '9:16': 'রিলস', '1:1': 'চারকোনা', '16:9': 'ইউটিউব' }],
  ['style', 'ম্যাপের লুক', Object.fromEntries(cfg.looks.map((k) => [k, LOOKS[k]]))],
  ['speed', 'গতি', { slow: 'ধীর', normal: 'স্বাভাবিক', fast: 'দ্রুত' }],
  ['lang', 'ভিডিওর ভাষা', { bn: 'বাংলা', en: 'English' }],
  ['sound', 'সাউন্ড', { music: 'সুর', sfx: 'ইফেক্ট', own: 'নিজের গান', none: 'নেই' }],
  ['fps', 'ফ্রেম রেট', { 30: '৩০', 60: '৬০ (বেশি স্মুথ)' }],
];
const byName = new Map(PLACES.map((p) => [p.en, p]));
const DISTRICT_BN = new Map(DISTRICTS.map((d) => [d.id, d.bn]));

// demo of the new picking-map colours, not the default until approved
if (new URLSearchParams(location.search).get('color') === 'new') document.documentElement.classList.add('newmap');

// ---------- state ----------
const thisYear = new Date().getFullYear();
let nextId = 1;
const stopFrom = (p, extra = {}) => ({ id: nextId++, en: p.en, bn: p.bn, lon: p.lon, lat: p.lat, d: p.d, month: null, photo: null, ...extra });
// the short example film shown until the visitor makes their own
const DEMO_STOPS = [['Dhaka', 0], ['Sylhet', 0], ["Cox's Bazar", 2], ['Teknaf', 2], ['Saint Martin', 2]].map(([n, month]) => stopFrom(byName.get(n), { month }));

const state = {
  stops: [], all: false, year: thisYear, pmonth: -1, title: '', autoTitle: true, open: null,
  fps: '30', name: '', ...cfg.start,
};
let coverImg = null, song = null, face = null;
const demo = () => !state.stops.length; // nothing picked yet: the player shows the example
const KEY = 'pothchitro-v1';

function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s?.stops?.length && s.stops.every((p) => Number.isFinite(p.lon) && Number.isFinite(p.lat) && typeof p.bn === 'string')) {
      for (const [k, , o] of OPTIONS) if (s[k] in o) state[k] = String(s[k]);
      Object.assign(state, { all: s.all === true, year: s.year, pmonth: s.pmonth, title: s.title, autoTitle: s.autoTitle, name: String(s.name ?? '').slice(0, 24), stops: s.stops.map((p) => stopFrom(p, { month: p.month })) });
      if (state.sound === 'own') state.sound = 'music';
      return;
    }
  } catch { /* unreadable or blocked storage: start empty */ }
}
function save() {
  try {
    if (!state.stops.length) return localStorage.removeItem(KEY);
    localStorage.setItem(KEY, JSON.stringify({ ...state, open: undefined, stops: state.stops.map(({ photo, id, ...p }) => p) }));
  } catch { /* storage blocked: the page still works */ }
}
const askMonth = () => !state.all && state.pmonth < 0; // a month per place only makes sense inside one whole year
function defaultTitle() {
  const { lang, year, pmonth } = state;
  if (state.all) return lang === 'bn' ? 'এ পর্যন্ত আমার ঘোরা বাংলাদেশ' : 'All my travels in Bangladesh';
  const y = plainNumber(year, lang), m = pmonth >= 0 ? MONTHS[lang][pmonth] : '';
  return lang === 'bn' ? (m ? `${m} ${y}: আমার ভ্রমণ` : `${y} সালে আমার ভ্রমণ`) : m ? `My ${m} ${y} travels` : `My ${y} travels`;
}

// ---------- trip editing ----------
function add(p) {
  if (exporting) return;
  if (state.stops.at(-1)?.en === p.en && state.stops.at(-1)?.lon === p.lon) return toast(`${p.bn} তো শেষ জায়গা হিসেবে আছেই।`);
  const last = state.stops.at(-1);
  state.stops.push(stopFrom(p, { month: last?.month ?? null }));
  changed();
  track('try', true);
  const { id } = state.stops.at(-1);
  toast(`${p.bn} যোগ হয়েছে`, () => {
    state.stops = state.stops.filter((s) => s.id !== id);
    changed();
  });
}
let toastTimer;
function toast(text, undo, label = 'বাদ দাও') {
  const t = $('toast'); clearTimeout(toastTimer);
  t.firstChild.textContent = text; t.hidden = false; $('undo').hidden = !undo; $('undo').textContent = label;
  $('undo').onclick = () => { t.hidden = true; if (!exporting) undo?.(); };
  toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
}
function move(i, j) { const [s] = state.stops.splice(i, 1); state.stops.splice(j, 0, s); own(); }
function own() { track('try', true); changed(); }

function changed({ list = true } = {}) {
  if (state.autoTitle) state.title = defaultTitle();
  if (document.activeElement !== $('title')) $('title').value = state.title;
  if (list) renderList();
  renderSummary(); renderRoute(); save(); rebuild();
}

const ICON = { up: 'M6 14l6-6 6 6', down: 'M6 10l6 6 6-6', del: 'M6 6l12 12M18 6L6 18' };
const iconBtn = (d, label, onclick, disabled) => { const b = el('button', { type: 'button', class: 'ic', 'aria-label': label, title: label, onclick, disabled }); const s = svg('svg', { viewBox: '0 0 24 24' }); s.append(svg('path', { d: ICON[d] })); b.append(s); return b; };
const select = (opts, value, onchange) => { const s = el('select', { onchange: (e) => onchange(e.target.value) }); for (const [v, t] of opts) s.append(el('option', { value: v, selected: String(v) === String(value) }, t)); return s; };

function summaryOf(s, i) {
  const bits = [];
  if (s.photo) bits.push('ছবি আছে');
  if (!i) bits.unshift('যাত্রা শুরু');
  return bits.join(' · ') || 'ছবি যোগ করো';
}

let dragFrom = null;
function renderList() {
  const ol = $('stops'), focus = document.activeElement?.dataset?.f;
  ol.replaceChildren(...state.stops.map((s, i) => {
    const small = el('small', {}, summaryOf(s, i)), isOpen = state.open === s.id, n = state.stops.length;
    const li = el('li', { class: 'stop', draggable: isOpen ? null : 'true',
      ondragstart: (e) => { dragFrom = i; li.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.bn); },
      ondragend: () => { dragFrom = null; renderList(); },
      ondragover: (e) => { if (dragFrom != null && dragFrom !== i) { e.preventDefault(); li.classList.add('drop'); } },
      ondragleave: () => li.classList.remove('drop'),
      ondrop: (e) => { e.preventDefault(); const f = dragFrom; dragFrom = null; if (f != null && f !== i) move(f, f < i ? i - 1 : i); } });
    const btn = el('button', { type: 'button', class: 'open', 'aria-expanded': String(isOpen), onclick: () => { state.open = isOpen ? null : s.id; renderList(); } }, el('b', {}, s.bn), small);
    btn.dataset.f = `o${s.id}`;
    const mk = (d, l, fn, off) => { const b = iconBtn(d, l, fn, off); b.dataset.f = d + s.id; return b; };
    const card = el('div', { class: 'card' }, el('div', { class: 'row' }, btn,
      mk('up', `${s.bn} উপরে নাও`, () => move(i, i - 1), i === 0), mk('down', `${s.bn} নিচে নাও`, () => move(i, i + 1), i === n - 1),
      mk('del', `${s.bn} বাদ দাও`, () => { state.stops.splice(i, 1); own(); })));
    if (askMonth()) {
      const m = select([['', 'মাস নির্বাচন করো'], ...MONTHS.bn.map((t, k) => [k, t])], s.month ?? '', (v) => { s.month = v === '' ? null : +v; m.classList.toggle('set', v !== ''); track('try', true); changed({ list: false }); });
      m.className = `month${s.month == null ? '' : ' set'}`; m.setAttribute('aria-label', `${s.bn}: কোন মাসে গিয়েছিলে`); card.append(m);
    }
    if (isOpen) {
      const d = el('div', { class: 'detail' });
      const file = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async (e) => { const im = await readImage(e.target.files[0]); if (im) { s.photo = im; own(); } } });
      const ph = el('div', { class: 'ph' }, file);
      if (s.photo) ph.append(el('img', { src: s.photo.url, alt: '' }));
      ph.append(el('button', { type: 'button', onclick: () => file.click() }, s.photo ? 'ছবি বদলাও' : 'এই জায়গার ছবি দাও'));
      if (s.photo) ph.append(el('button', { type: 'button', class: 'quiet', onclick: () => { s.photo = null; own(); } }, 'সরাও'));
      d.append(ph); card.append(d);
    }
    li.append(el('span', { class: 'no' }, bn(i + 1)), card);
    return li;
  }));
  if (focus) ol.querySelector(`[data-f="${focus}"]`)?.focus();
  $('empty').hidden = state.stops.length > 0; $('clear').hidden = !state.stops.length;
}

function renderSummary() {
  if (state.stops.length < 2) { $('sum').textContent = state.stops.length ? 'আরেকটা জায়গা যোগ করলেই ভিডিও তৈরি হবে।' : ''; return; }
  const f = new Film(specFor(108, 192));
  $('sum').textContent = [`${bn(f.km)} কিমি`, `${bn(f.placeCount)} জায়গা`].join(' · ');
}

async function readImage(file) {
  if (!file) return null;
  flash('');
  try {
    const raw = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 2200 / Math.max(raw.width, raw.height));
    const im = k < 1 ? await createImageBitmap(raw, { resizeWidth: Math.round(raw.width * k), resizeHeight: Math.round(raw.height * k), resizeQuality: 'high' }) : raw;
    im.url = URL.createObjectURL(file); return im;
  } catch { flash('এই ছবিটা খোলা যাচ্ছে না। JPG বা PNG দিয়ে দেখো।', true); return null; }
}

// ---------- map ----------
/** Zoom and pan for the picking map, by moving its viewBox. A press that turns into a drag or a pinch never picks a place. */
function mapZoom(m, onMove) {
  const W = 600, H = 850, MAX = 6, coarse = matchMedia('(pointer: coarse)').matches;
  const v = { k: 1, x: 0, y: 0 }, fixed = [], spots = [], down = new Map();
  let moved = false, from = null, raf = 0, lastF = 0;
  const cap = (n, a, b) => Math.min(b, Math.max(a, n));
  const at = (cx, cy) => new DOMPoint(cx, cy).matrixTransform(m.getScreenCTM().inverse());

  function set(k, x, y) {
    v.k = cap(k, 1, MAX); v.x = cap(x, 0, W - W / v.k); v.y = cap(y, 0, H - H / v.k);
    m.setAttribute('viewBox', `${v.x} ${v.y} ${W / v.k} ${H / v.k}`);
    const zoomed = v.k > 1.01;
    m.classList.toggle('zoomed', zoomed); $('zall').hidden = !zoomed; $('zout').disabled = !zoomed; $('zin').disabled = v.k > MAX - 0.01;
    sizes(); onMove();
  }
  // names, dots and numbers grow with the map only until they are easy to read, so they never run into each other
  function sizes() {
    const ctm = m.getScreenCTM(); if (!ctm?.a) return;
    const s = ctm.a, base = s / v.k, f = Math.min(1, Math.max(base, 1.27) / s), hit = Math.min(1, Math.max(base, coarse ? 2.6 : 1.5) / s);
    for (const p of m.querySelectorAll('.pin')) p.setAttribute('transform', `translate(${p.dataset.x} ${p.dataset.y}) scale(${f}) translate(${p.dataset.n} 0)`);
    if (Math.abs(f - lastF) < 1e-4 && !sizes.dirty) return;
    lastF = f; sizes.dirty = false;
    m.style.setProperty('--f', f);
    const boxes = fixed.map((o) => { o.t.setAttribute('transform', `translate(${o.x} ${o.y}) scale(${f})`); return [o.x - (o.w * f) / 2, o.y - 6.5 * f, o.w * f, 13 * f]; });
    for (const o of spots) {
      o.dot.setAttribute('transform', `translate(${o.x} ${o.y}) scale(${f})`); o.h.setAttribute('transform', `translate(${o.x} ${o.y}) scale(${hit})`);
      boxes.push([o.x - 4 * f, o.y - 4 * f, 8 * f, 8 * f]);
    }
    for (const o of spots) { // place names join in once there is room for them
      const w = o.w * f, h = 12 * f;
      const c = v.k > 1.7 && o.w && [[0, 11 * f], [0, -11 * f], [w / 2 + 6 * f, 0], [-w / 2 - 6 * f, 0]].map(([dx, dy]) => [o.x + dx - w / 2, o.y + dy - h / 2, w, h])
        .find((q) => !boxes.some((b) => q[0] < b[0] + b[2] && b[0] < q[0] + w && q[1] < b[1] + b[3] && b[1] < q[1] + h));
      o.t.style.display = c ? '' : 'none';
      if (c) { boxes.push(c); o.t.setAttribute('transform', `translate(${c[0] + w / 2} ${c[1] + h / 2}) scale(${f})`); }
    }
  }
  const about = (k, q) => { const n = cap(k, 1, MAX), r = v.k / n; set(n, q.x - (q.x - v.x) * r, q.y - (q.y - v.y) * r); };
  function glide(k, x, y) {
    cancelAnimationFrame(raf);
    const a = { ...v }, t0 = performance.now(), ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240, k1 = cap(k, 1, MAX);
    const x1 = cap(x, 0, W - W / k1), y1 = cap(y, 0, H - H / k1);
    const step = (now) => {
      const p = ms ? cap((now - t0) / ms, 0, 1) : 1, e = 1 - (1 - p) ** 3, w = W / a.k + (W / k1 - W / a.k) * e;
      set(W / w, a.x + (x1 - a.x) * e, a.y + (y1 - a.y) * e);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    step(ms ? t0 : t0 + 1);
  }
  const by = (r) => { const k = cap(v.k * r, 1, MAX), cx = v.x + W / v.k / 2, cy = v.y + H / v.k / 2; glide(k, cx - W / k / 2, cy - H / k / 2); };
  $('zin').onclick = () => by(1.8); $('zout').onclick = () => by(1 / 1.8); $('zall').onclick = () => { glide(1, 0, 0); $('zin').focus({ preventScroll: true }); };

  const grip = () => { const p = [...down.values()], c = { x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length }; return { n: p.length, ...c, d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 }; };
  m.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button) return;
    cancelAnimationFrame(raf);
    if (e.isPrimary) { down.clear(); moved = false; }
    down.set(e.pointerId, { x: e.clientX, y: e.clientY }); from = { ...grip(), sx: e.clientX, sy: e.clientY };
    if (down.size > 1) moved = true;
  });
  addEventListener('pointermove', (e) => {
    if (!down.has(e.pointerId)) return;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = grip();
    if (!moved) { if (Math.hypot(e.clientX - from.sx, e.clientY - from.sy) < (e.pointerType === 'mouse' ? 5 : 10)) return; moved = true; from = { ...from, ...g }; m.classList.add('dragging'); onMove(); }
    if (g.n !== from.n) { from = g; return; }
    const q = at(from.x, from.y), k = g.d && from.d ? cap((v.k * g.d) / from.d, 1, MAX) : v.k; // keep the held point under the fingers
    const s = (m.getScreenCTM().a / v.k) * k, r = v.k / k;
    set(k, q.x - (q.x - v.x) * r - (g.x - from.x) / s, q.y - (q.y - v.y) * r - (g.y - from.y) / s);
    from = g;
  });
  const lift = (e) => { if (!down.delete(e.pointerId)) return; if (down.size) from = grip(); else m.classList.remove('dragging'); };
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  m.addEventListener('click', (e) => { if (moved) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  // one finger scrolls the page until the map is zoomed; two fingers always belong to the map
  m.addEventListener('touchmove', (e) => { if (e.cancelable && (e.touches.length > 1 || v.k > 1.01)) e.preventDefault(); }, { passive: false });
  m.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); cancelAnimationFrame(raf);
    about(v.k * Math.exp(-cap(e.deltaY * (e.deltaMode ? 30 : 1), -60, 60) * 0.006), at(e.clientX, e.clientY));
  }, { passive: false });
  m.addEventListener('focusin', (e) => { // keyboard: bring the focused place into view
    if (v.k < 1.01 || !e.target.matches(':focus-visible')) return;
    const b = e.target.getBoundingClientRect(), o = m.getBoundingClientRect(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    if (cx > o.x && cx < o.right && cy > o.y && cy < o.bottom) return;
    const q = at(cx, cy); glide(v.k, q.x - W / v.k / 2, q.y - H / v.k / 2);
  });
  new ResizeObserver(() => { sizes.dirty = true; sizes(); }).observe(m);
  return { spots, sizes: () => { sizes.dirty = true; sizes(); }, fixed: (t, x, y, w) => fixed.push({ t, x, y, w }), busy: () => m.classList.contains('dragging'), view: v };
}

let routeLayer, pinning = null, zoom;

function buildMap() {
  const m = $('map'), tip = $('tip');
  zoom = mapZoom(m, () => { tip.hidden = true; });
  const hover = (e, text) => { if (e.pointerType === 'touch' || zoom.busy()) return; const b = m.parentElement.getBoundingClientRect(); tip.textContent = text; tip.hidden = false; tip.style.left = `${e.clientX - b.left}px`; tip.style.top = `${e.clientY - b.top}px`; };
  const wire = (node, p, label) => {
    node.setAttribute('tabindex', '0'); node.setAttribute('role', 'button'); node.setAttribute('aria-label', `${label} যোগ করো`);
    node.addEventListener('pointermove', (e) => hover(e, label)); node.addEventListener('pointerleave', () => { tip.hidden = true; });
    node.addEventListener('click', () => { if (!pinning) add(p); });
    node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(p); } });
  };
  const names = svg('g'), spots = svg('g'), taken = PLACES.filter((p) => p.k === 'P').map((p) => { const [x, y] = px(p.lon, p.lat); return [x - 5, y - 5, 10, 10]; });
  const labels = [];
  for (const d of DISTRICTS) {
    const path = svg('path', { class: 'd', d: outline(d) });
    path.dataset.id = d.id;
    wire(path, byName.get(d.id), d.bn); m.append(path);
    // name sits at the area centroid of the largest part
    const r = d.p.reduce((a, b) => (b.length > a.length ? b : a)); let A = 0, X = 0, Y = 0;
    for (let i = 0; i < r.length - 1; i++) { const c = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; A += c; X += (r[i][0] + r[i + 1][0]) * c; Y += (r[i][1] + r[i + 1][1]) * c; }
    // and is left out where it would run into another name or a marker (the tooltip still shows it)
    const [x, y] = px(X / (3 * A), Y / (3 * A)), t = svg('text', { class: 'nm', y: 4 }); t.textContent = d.bn;
    labels.push({ t, x, y, a: Math.abs(A), d });
  }
  const place = () => {
    const c = document.createElement('canvas').getContext('2d'); c.font = '700 11px "Anek Bangla"';
    for (const { t, x, y, d } of labels.sort((a, b) => b.a - a.a)) {
      const w = c.measureText(t.textContent).width + 3, h = 13;
      const spot = [[0, 0], [0, -11], [0, 11], [-9, 0], [9, 0], [-9, -8], [9, -8], [-9, 8], [9, 8], [0, -20], [0, 20], [0, -30], [0, 30], [0, -40], [0, 40]].map(([dx, dy]) => [x + dx - w / 2, y + dy - h / 2, w, h])
        .find((q) => !taken.some((b) => q[0] < b[0] + b[2] && b[0] < q[0] + w && q[1] < b[1] + b[3] && b[1] < q[1] + h));
      if (!spot) continue;
      const mx = spot[0] + w / 2, my = spot[1] + h / 2; taken.push(spot); names.append(t); zoom.fixed(t, mx, my, w);
      if ([-5, 0, 5].some((k) => inside(...unpx(mx, my + k))?.id !== d.id)) { // the name touches a neighbour: tapping it still means its own district
        t.classList.add('own'); t.addEventListener('click', () => { if (!pinning) add(byName.get(d.id)); });
        t.addEventListener('pointermove', (e) => hover(e, d.bn)); t.addEventListener('pointerleave', () => { tip.hidden = true; });
      }
    }
    c.font = '600 10px "Anek Bangla"';
    for (const o of zoom.spots) o.w = c.measureText(o.t.textContent).width + 4;
    zoom.sizes();
  };
  document.fonts.load('700 11px "Anek Bangla"', 'ক').then(place, place); // widths are only right once the font is in
  for (const p of PLACES) if (p.k === 'P') {
    const [cx, cy] = px(p.lon, p.lat), h = svg('circle', { class: 'hit', r: 8 }), dot = svg('circle', { class: 'spot', r: 3.2, 'pointer-events': 'none' }), t = svg('text', { class: 'pn', y: 3.5 });
    t.textContent = p.bn; names.append(t); zoom.spots.push({ h, dot, t, x: cx, y: cy, w: 0 });
    wire(h, p, `${p.bn}, ${DISTRICT_BN.get(p.d)}`); spots.append(h, dot);
  }
  routeLayer = svg('g'); m.append(names, spots, routeLayer);
  m.addEventListener('click', (e) => {
    if (!pinning) return;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.getScreenCTM().inverse()), [lon, lat] = unpx(q.x, q.y);
    const p = { en: pinning, bn: pinning, lon, lat, d: inside(lon, lat)?.id ?? null };
    endPin(); add(p);
  });
}
function startPin(name) { pinning = name; $('pinbar').hidden = false; $('pinbar').firstChild.textContent = `“${name}” কোথায়? ম্যাপে ক্লিক করো।`; $('map').classList.add('pinning'); $('map').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
function endPin() { pinning = null; $('pinbar').hidden = true; $('map').classList.remove('pinning'); }

function renderRoute() {
  const on = new Set(state.stops.map((s) => s.d));
  for (const p of $('map').querySelectorAll('.d')) p.classList.toggle('on', on.has(p.dataset.id));
  const g = document.createDocumentFragment(), at = state.stops.map((s) => px(s.lon, s.lat)), seen = new Map();
  for (let i = 1; i < at.length; i++) { const [a, b] = [at[i - 1], at[i]]; g.append(svg('path', { class: 'leg', d: `M${a}Q${(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.16} ${(a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.16} ${b}` })); }
  at.forEach((q, i) => {
    const k = q.join(), n = seen.get(k) ?? 0; seen.set(k, n + 1); // a revisited place gets its numbers side by side
    const pin = svg('g', { class: 'pin', 'data-x': q[0], 'data-y': q[1], 'data-n': n * 19 }), t = svg('text', { y: 1 }); t.textContent = bn(i + 1);
    pin.append(svg('circle', { r: 10 }), t); g.append(pin);
  });
  routeLayer.replaceChildren(g); zoom.sizes();
}

// ---------- search ----------
function setupSearch() {
  const q = $('q'), ul = $('hits'); let hits = [], sel = 0;
  const clean = (s) => s.toLowerCase().normalize('NFC').replace(/[\s'’.-]/g, '');
  const close = () => { ul.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); };
  const choose = (h) => { if (!h) return; q.value = ''; close(); h.custom ? startPin(h.custom) : add(h); };
  const show = () => {
    const s = clean(q.value); if (!s) return close();
    const rank = (p) => Math.min(...[p.bn, p.en].map((n) => { const k = clean(n).indexOf(s); return k < 0 ? 99 : k; }));
    hits = PLACES.map((p) => [rank(p), p]).filter(([r]) => r < 99).sort((a, b) => a[0] - b[0]).slice(0, 8).map(([, p]) => p);
    if (!hits.some((p) => clean(p.bn) === s || clean(p.en) === s)) hits.push({ custom: q.value.trim().slice(0, 28) });
    sel = 0; draw();
  };
  const draw = () => {
    ul.replaceChildren(...hits.map((h, i) => {
      const li = el('li', { role: 'option', id: `h${i}`, 'aria-selected': String(i === sel), onpointerdown: (e) => { e.preventDefault(); choose(h); } });
      if (h.custom) li.append(`“${h.custom}” ম্যাপে নিজে বসাও`); else li.append(el('span', {}, h.bn), el('small', {}, h.k === 'P' ? `${DISTRICT_BN.get(h.d)}` : 'জেলা'));
      return li;
    }));
    ul.hidden = false; q.setAttribute('aria-expanded', 'true'); q.setAttribute('aria-activedescendant', `h${sel}`);
    ul.children[sel]?.scrollIntoView({ block: 'nearest' });
  };
  q.addEventListener('input', show); q.addEventListener('focus', show); q.addEventListener('blur', close);
  q.addEventListener('keydown', (e) => {
    if (ul.hidden || e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; draw(); }
    if (e.key === 'Enter') { e.preventDefault(); choose(hits[sel]); }
    if (e.key === 'Escape') close();
  });
}

// ---------- film ----------
function whoSpec(L) {
  const name = state.name.trim().replace(/\s+/g, ' ').normalize('NFC');
  if (!cfg.show.who || (!name && !face)) return null;
  const when = state.all ? (L === 'bn' ? 'এ পর্যন্ত যত ঘোরা' : 'All my trips so far') : `${state.pmonth >= 0 ? `${MONTHS[L][state.pmonth]} ` : ''}${plainNumber(state.year, L)}`;
  return { name, pic: face, sub: state.autoTitle ? `${L === 'bn' ? 'পথচিত্র' : 'Pothchitro'}  •  ${when}` : state.title };
}
function specFor(W, H, stops = state.stops) {
  const L = state.lang;
  return {
    W, H, title: state.title, lang: L, style: state.style, speed: state.speed, pro: true, photo: coverImg, who: whoSpec(L), busFace: cfg.show.busFace, line: cfg.line,
    stops: stops.map((s) => {
      const district = s.d && s.d !== s.en ? (L === 'bn' ? DISTRICT_BN.get(s.d) : s.d) : null;
      return { name: s[L], sub: district ?? (L === 'bn' ? 'বাংলাদেশ' : 'Bangladesh'), lon: s.lon, lat: s.lat, d: s.d, month: askMonth() ? s.month : null, photo: s.photo };
    }),
  };
}

let globe = null, film = null, exporting = null, playing = false, now = 0, lastTick = 0, dirty = true;
let actx = null, node = null, audioBuf = null, audioFor = null, buildId = 0, rebuildTimer = 0;
const view = $('view'), vctx = view.getContext('2d', { alpha: false });

function previewSize() {
  const [W, H] = FORMATS[state.format], k = Math.min(1, ((window.devicePixelRatio || 1) * $('screen').clientWidth) / W);
  return [Math.round((W * Math.max(k, 0.4)) / 2) * 2, Math.round((H * Math.max(k, 0.4)) / 2) * 2];
}
let demoKey = '';
function syncPlayer() { // example or the visitor's own film
  const d = demo(); if (exporting) return;
  $('h-film').textContent = d ? 'ভিডিও এমন হবে' : 'তোমার ভিডিও'; $('demotag').hidden = !d;
  $('make').hidden = state.stops.length < 2;
}
function rebuild(seekTo, sameVideo = false) {
  syncPlayer();
  if (!exporting && !sameVideo) { fresh = false; syncShare(); } // the finished video no longer matches
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    if (!globe || exporting) return;
    $('make').disabled = !canExport();
    if (!demo() && state.stops.length < 2) { // one place so far: nothing to show yet
      pause(); film = null; demoKey = ''; now = 0; vctx.fillStyle = '#050a14'; vctx.fillRect(0, 0, view.width, view.height);
      $('load').firstChild.textContent = 'আরেকটা জায়গা বাছো, তোমার ভিডিও এখানে চলে আসবে।'; $('load').hidden = false; $('bigplay').hidden = true; $('seek').value = 0; $('time').textContent = '0:00'; return;
    }
    $('load').hidden = true;
    const [W, H] = previewSize();
    if (view.width !== W || view.height !== H) { view.width = W; view.height = H; }
    const key = demo() ? JSON.stringify([W, H, state.title, state.lang, state.style, state.speed, state.sound]) : '';
    if (key && key === demoKey && film && seekTo == null) return; // picking places does not disturb the example
    if (key !== demoKey && !key !== !demoKey) { now = 0; pause(); auto = true; }
    demoKey = key; film = new Film(key ? specFor(W, H, DEMO_STOPS) : specFor(W, H)); buildId++;
    if (seekTo != null) now = seekTo;
    now = Math.min(now, film.duration - 0.01); dirty = true;
    if (playing) { stopSound(); startSound(); } else { $('bigplay').hidden = false; autoplay(); }
  }, 120);
}
async function audioReady(f) {
  const id = buildId;
  if (audioFor !== id) { const b = await soundtrack(f, state.sound, song); if (id !== buildId) return null; audioBuf = b; audioFor = id; }
  return audioBuf;
}
function stopSound() { try { node?.stop(); } catch { /* already ended */ } node = null; }
async function startSound() {
  if (state.sound === 'none' || !film || quiet) return;
  actx ??= new AudioContext(); actx.resume();
  const b = await audioReady(film).catch(() => null);
  if (!b || !playing || exporting) return;
  stopSound(); node = actx.createBufferSource(); node.buffer = b; node.connect(actx.destination); node.start(0, now);
}
const PLAY = 'M7 4.5v15l13-7.5z', PAUSE = 'M6 4.5h4v15H6zM14 4.5h4v15h-4z';
function setPlay(v) { playing = v; $('play').querySelector('path').setAttribute('d', v ? PAUSE : PLAY); $('play').setAttribute('aria-label', v ? 'থামাও' : 'প্লে'); $('bigplay').hidden = v || !film; }
function play() { if (!film || exporting || mapGone) return; if (now >= film.duration - 0.05) now = 0; quiet = false; setPlay(true); lastTick = performance.now(); startSound(); }
function pause() { setPlay(false); stopSound(); }
// the example plays once by itself, without sound, while it is on screen
let auto = true, quiet = false, inView = false;
function autoplay() {
  if (!auto || !inView || !demo() || !film || playing || exporting || mapGone || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  quiet = true; setPlay(true); lastTick = performance.now();
}
new IntersectionObserver(([e]) => { inView = e.isIntersecting; if (inView) autoplay(); else if (playing && quiet) pause(); }, { threshold: 0.4 }).observe($('screen'));
function tapPlay() { auto = false; if (playing) pause(); else play(); }
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

let mapGone = false;
async function bringBack() { // the browser dropped the map: say so and load it again instead of showing black
  dirty = true;
  if (mapGone || globe.recovering || document.hidden) return;
  mapGone = true;
  const was = playing, note = $('load').firstChild; pause(); $('bigplay').hidden = true;
  note.textContent = 'ম্যাপ আবার আনা হচ্ছে…'; $('load').hidden = false;
  try {
    await globe.recover(); mapGone = false; $('load').hidden = !!film; dirty = true;
    if (was) play(); else $('bigplay').hidden = !film;
  } catch (e) { console.error(e); note.textContent = 'ম্যাপ দেখানো যাচ্ছে না। অন্য অ্যাপ আর ট্যাব বন্ধ করে পেজটা রিফ্রেশ করো।'; }
}
// coming back from another app can leave the preview blank even when the map itself survived
document.addEventListener('visibilitychange', () => { if (!document.hidden) dirty = true; });
view.addEventListener('contextrestored', () => { dirty = true; });
function frame(ts) {
  requestAnimationFrame(frame);
  if (!film || !globe || exporting || mapGone) return;
  if (playing) {
    now += Math.min(0.25, Math.max(0, (ts - lastTick) / 1000)); lastTick = ts; dirty = true;
    if (now >= film.duration) { now = film.duration - 0.001; auto = false; pause(); }
  }
  if (!dirty) return;
  if (globe.lost) return bringBack();
  dirty = false; film.draw(vctx, globe, now);
  if (globe.lost) return bringBack();
  $('seek').value = Math.round((now / film.duration) * 1000);
  $('time').textContent = `${clock(now)} / ${clock(film.duration)}`;
}

let msgTimer = 0;
function flash(text, bad = false) { clearTimeout(msgTimer); const m = $('msg'); m.textContent = text; m.classList.toggle('bad', bad); if (text && !bad) msgTimer = setTimeout(() => { m.textContent = ''; }, 9000); }

// ---------- sharing ----------
let done = null; // the last finished video, kept so it can be shared or saved again
let fresh = false, noSheet = false; // fresh: `done` still matches the route and settings
function saveVideo() {
  const a = el('a', { href: done.url, download: done.file.name });
  document.body.append(a); a.click(); a.remove();
}
// phones hand the file to any installed app; computers have no such apps, so they get the upload pages
const hasSheet = () => !noSheet && matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [done?.file ?? new File(['x'], 'x.mp4', { type: 'video/mp4' })] });
// an iPhone puts downloads in the Files app; only the share menu's "Save Video" reaches the gallery
const toGallery = () => IOS && fresh && hasSheet();
async function saveToGallery() {
  try { await navigator.share({ files: [done.file] }); }
  catch (e) { if (e.name !== 'AbortError') { noSheet = true; syncShare(); saveVideo(); } }
}
function syncShare() {
  const sheet = hasSheet(), busy = !!exporting;
  // before: one button. after: save it, or share it straight away
  $('make').textContent = toGallery() ? 'গ্যালারিতে সেভ করো' : fresh ? 'আবার ডাউনলোড করো' : 'ভিডিও ডাউনলোড করো';
  $('donehint').hidden = !fresh || busy; $('donehint').textContent = toGallery() ? 'ভিডিও তৈরি! এবার কী করবে?' : 'ভিডিও ডাউনলোড হয়ে গেছে!';
  $('keephint').hidden = !IOS || !fresh || busy;
  $('keephint').textContent = sheet ? 'চাপলে একটা মেনু খুলবে, সেখানে Save Video বাছো।' : 'ভিডিওটা Files অ্যাপের Downloads-এ আছে। ওটা খুলে শেয়ার চিহ্ন চাপো, তারপর Save Video বাছো।';
  $('share').hidden = $('sharehint').hidden = !cfg.show.share || busy || !fresh || !sheet;
  $('ready').hidden = busy || !fresh; $('shareweb').hidden = sheet || !cfg.show.share;
}
async function shareVideo() { // browsers open the share menu only right after a tap, so it is its own button
  try { await navigator.share({ files: [done.file] }); track('share'); }
  catch (e) {
    if (e.name === 'AbortError') return; // closed the menu
    noSheet = true; syncShare();
    flash('ফোনের শেয়ার মেনু খোলা যায়নি। ভিডিওটা গ্যালারি থেকেও শেয়ার করতে পারো।');
  }
}

async function make() {
  if (!film || exporting) return;
  if (needsRecorder() && state.sound !== 'none') { actx ??= new AudioContext(); actx.resume(); } // Safari allows this only straight from the tap
  pause(); flash(''); track('make');
  let ok = false;
  const ctl = new AbortController(); exporting = ctl; fresh = false; syncShare();
  $('bigplay').hidden = true; $('make').hidden = true; $('work').hidden = false; document.querySelector('.trip').inert = true; document.querySelector('.pick').inert = true; $('opts').inert = true;
  const bar = $('work').querySelector('i'), txt = $('work').querySelector('span'); bar.style.width = '0'; txt.textContent = 'শুরু হচ্ছে…';
  const t0 = performance.now();
  try {
    const [W, H] = FORMATS[state.format], f = new Film(specFor(W, H));
    const stopped = new Promise((_, no) => ctl.signal.addEventListener('abort', () => { txt.textContent = 'বাতিল হচ্ছে…'; no(new DOMException('cancelled', 'AbortError')); }));
    stopped.catch(() => {});
    const audio = await Promise.race([audioReady(film), stopped]);
    const r = await exportMp4({ film: f, globe, audio, fps: +state.fps, signal: ctl.signal, recorder: needsRecorder() ? actx : null, maxBytes: hasSheet() ? 44e6 : 0, // Chrome shares at most 50 MB
      onProgress: (p, c, joining) => {
      if (joining) { bar.style.width = '99%'; txt.textContent = 'সাউন্ড জোড়া হচ্ছে…'; return; }
      bar.style.width = `${p * 100}%`;
      const left = ((performance.now() - t0) / p) * (1 - p) / 1000;
      txt.textContent = `${bn(p * 100)}%` + (p > 0.04 && left > 1 ? `, আর ${bn(Math.ceil(left))} সেকেন্ড` : '');
      vctx.drawImage(c, 0, 0, view.width, view.height);
    } });
    if (done) URL.revokeObjectURL(done.url);
    done = { file: new File([r.blob], `pothchitro-${state.all ? 'all' : state.year}.mp4`, { type: 'video/mp4' }), url: URL.createObjectURL(r.blob) };
    const keep = IOS && hasSheet(); // saved by the next tap instead
    if (!keep) saveVideo();
    ok = true; track('done');
    if (r.silent) flash('এই ব্রাউজার সাউন্ড যোগ করতে পারে না, তাই ভিডিওটা নীরব।');
  } catch (e) {
    if (e.name === 'AbortError') flash('ভিডিও বানানো বাতিল হয়েছে।');
    else { track('fail'); console.error(e); flash(e.message === 'no-codec' ? `এই ব্রাউজার ভিডিও বানাতে পারে না। ${BETTER}` : 'ভিডিও বানানো যায়নি। অন্য ট্যাব বন্ধ করে আবার চেষ্টা করো।', true); }
  } finally {
    exporting = null; $('make').hidden = false; $('work').hidden = true;
    for (const s of ['.trip', '.pick', '#opts']) document.querySelector(s).inert = false;
    rebuild();
    if (ok) { fresh = true; syncShare(); }
  }
}

// ---------- settings ----------
function setupControls() {
  for (let y = thisYear + 1; y >= thisYear - 25; y--) $('year').append(el('option', { value: y, selected: y === state.year }, plainNumber(y, 'bn')));
  $('pmonth').append(el('option', { value: -1 }, 'পুরো বছর'), ...MONTHS.bn.map((m, i) => el('option', { value: i }, `শুধু ${m}`))); $('pmonth').value = state.pmonth;
  const syncSpan = () => { $('period').hidden = state.all; $('allnote').hidden = !state.all; };
  for (const r of document.querySelectorAll('[name=span]')) { r.checked = (r.value === 'all') === state.all; r.onchange = () => { state.all = r.value === 'all'; syncSpan(); changed(); }; }
  syncSpan();
  $('year').onchange = (e) => { state.year = +e.target.value; changed(); };
  $('pmonth').onchange = (e) => { state.pmonth = +e.target.value; changed(); };
  $('title').oninput = (e) => { state.title = e.target.value; state.autoTitle = !e.target.value.trim(); if (state.autoTitle) state.title = defaultTitle(); save(); rebuild(); };
  $('whoname').value = state.name;
  const syncFace = () => { $('whopic').style.backgroundImage = face ? `url(${face.url})` : ''; $('whopic').classList.toggle('has', !!face); $('whopic').setAttribute('aria-label', face ? 'তোমার ছবি বদলাও' : 'তোমার ছবি দাও'); $('whodel').hidden = !face; };
  $('whoname').oninput = (e) => { state.name = e.target.value; save(); rebuild(1.5); };
  $('whopic').onclick = () => $('whofile').click();
  $('whofile').onchange = async (e) => { const im = await readImage(e.target.files[0]); e.target.value = ''; if (im) { face = im; syncFace(); rebuild(1.5); } };
  $('whodel').onclick = () => { face = null; syncFace(); rebuild(1.5); };
  $('title').onblur = () => { $('title').value = state.title; };
  $('clear').onclick = () => {
    const { stops } = state; if (exporting || !stops.length) return;
    state.stops = []; changed(); save();
    toast('পুরো রুট মুছে গেছে', () => { state.stops = stops; changed(); }, 'ফেরত আনো');
  };
  $('pincancel').onclick = endPin;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pinning) endPin(); });

  for (const [key, label, opts] of OPTIONS) {
    if (Object.keys(opts).length < 2) continue; // nothing to choose
    const seg = el('div', { class: 'seg' });
    for (const [v, t] of Object.entries(opts)) seg.append(el('label', {}, el('input', { type: 'radio', name: key, value: v, checked: state[key] === v, onchange: () => setOption(key, v) }), el('span', {}, t)));
    if (key === 'sound') seg.querySelector('[value=own]').addEventListener('click', () => { if (state.sound === 'own' && song) $('songfile').click(); });
    $('opts').append(el('fieldset', {}, el('legend', {}, label), seg));
  }
  const syncSound = () => { document.querySelector(`input[name=sound][value=${state.sound}]`).checked = true; };
  function setOption(key, v) {
    if (key === 'sound' && v === 'own' && !song) { syncSound(); $('songfile').click(); return; }
    state[key] = v; if (key === 'format') shape();
    if (key === 'lang') changed(); else { save(); if (key !== 'fps') rebuild(); }
  }
  $('songfile').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { song = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await f.arrayBuffer()); state.sound = 'own'; syncSound(); flash(`গান যোগ হয়েছে: ${f.name}`); rebuild(); }
    catch { flash('এই অডিও ফাইলটা খোলা যাচ্ছে না। MP3 বা M4A দিয়ে দেখো।', true); }
  };
  $('coverbtn').onclick = () => $('coverfile').click();
  const syncCover = () => { $('coverbtn').textContent = coverImg ? 'শুরুর ছবি বদলাও' : 'শুরুর ছবি যোগ করো'; $('coverdel').hidden = !coverImg; };
  $('coverfile').onchange = async (e) => { const im = await readImage(e.target.files[0]); e.target.value = ''; if (im) { coverImg = im; syncCover(); rebuild(1); } };
  $('coverdel').onclick = () => { coverImg = null; syncCover(); rebuild(0); };

  $('play').onclick = view.onclick = $('bigplay').onclick = tapPlay;
  $('seek').oninput = (e) => { if (!film) return; const was = playing; if (was) pause(); now = (e.target.value / 1000) * film.duration; dirty = true; };
  $('make').onclick = () => (toGallery() ? saveToGallery() : fresh ? saveVideo() : make()); $('share').onclick = shareVideo;
  for (const a of $('shareweb').querySelectorAll('a')) a.addEventListener('click', () => track('share')); $('stop').onclick = () => exporting?.abort();
  addEventListener('beforeunload', (e) => { if (exporting) e.preventDefault(); });
  // phones fire this whenever the address bar hides: redraw only if the preview really changed size, and keep the finished video
  let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { const [W, H] = previewSize(); if (film && (view.width !== W || view.height !== H)) rebuild(null, true); }, 200); });
}
function shape() { const [W, H] = FORMATS[state.format]; $('screen').style.aspectRatio = `${W} / ${H}`; }

// ---------- start ----------
// links opened inside Facebook, Instagram, TikTok and similar apps run in a cut-down browser that often blocks downloads and sharing
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|TikTok|Messenger|Line\/|; wv\)/i.test(navigator.userAgent);
restore(); buildMap(); setupSearch(); setupControls(); shape(); changed();
setupCard({ state, ios: IOS, onopen: () => { auto = false; pause(); }, sheet: (f) => matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [f] }) });
try {
  const small = matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory ?? 8) <= 4;
  globe = new Globe(small ? 1 : 0); globe.tone = [cfg.tone.bright, cfg.tone.color, cfg.tone.warm];
  let bytes = 0, failed = false; const total = small ? 4619156 : 7732673; // size of the three base layers
  const onBytes = (n) => { bytes += n; if (failed) return; $('load').firstChild.textContent = `ম্যাপ লোড হচ্ছে… ${bn(Math.min(100, (bytes / total) * 100))}%`; };
  await Promise.all([globe.load(onBytes).catch((e) => { failed = true; throw e; }).then(() => globe.loadPro().catch((e) => console.warn('extra map layers unavailable', e))), ...[500, 600, 700, 800].flatMap((w) => [document.fonts.load(`${w} 40px "Anek Bangla"`, 'কখ৳'), document.fonts.load(`${w} 40px "Anek Bangla"`, 'Ab1')])]);
  if (IN_APP) $('inapp').hidden = false;
  if (!canExport()) flash(`এই ব্রাউজারে ভিডিও ডাউনলোড চলবে না, শুধু প্রিভিউ দেখা যাবে। ${BETTER}`, true);
  rebuild(0); requestAnimationFrame(frame);
} catch (e) {
  console.error(e);
  $('load').firstChild.textContent = e.message === 'webgl2' ? `এই ব্রাউজারে ম্যাপ চলে না। ${BETTER}` : 'ম্যাপ লোড হয়নি। পেজটা রিফ্রেশ করো।';
  $('make').disabled = true;
}
// handle for debugging and tests
window.pothchitro = { state, Film, specFor, exportMp4, soundtrack, get globe() { return globe; }, get film() { return film; }, seek(t) { now = t; dirty = true; } };

if (!PREVIEW) track('visit');
