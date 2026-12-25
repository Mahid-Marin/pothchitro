// The owner's controls: edits a draft, previews it on the real site, publishes it for everyone.
import { cleanSettings, LOOKS, APPS, START, COLORS, DRAFT } from '../js/settings.js';
import { px, unpx, inside, outline } from '../js/bdmap.js';
import { DISTRICTS, PLACES } from '../js/geo.js';

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : typeof v === 'boolean' ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids); return e; };
const svg = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const NAMES = {
  start: { style: 'ম্যাপের লুক', format: 'ভিডিওর সাইজ', speed: 'গতি', sound: 'সাউন্ড', lang: 'ভিডিওর ভাষা' },
  colors: { land: 'ম্যাপের জেলা', picked: 'বেছে নেওয়া জেলা', back: 'পেজের পেছনের রঙ', button: 'ডাউনলোড বাটন' },
  tone: { bright: ['উজ্জ্বলতা', 0.6, 1.5], color: ['রঙের গাঢ়তা', 0, 1.8], warm: ['ঠান্ডা থেকে উষ্ণ', -1, 1] },
  show: { who: 'নাম আর ছবি দেওয়ার অংশ', busFace: 'বাসের ওপর ইউজারের ছবি', share: 'শেয়ার বক্স' },
};
let s = cleanSettings(), saved = '', demo = false, onLogin = () => {};
const keep = () => { try { localStorage.setItem(DRAFT, JSON.stringify(s)); } catch { /* storage blocked */ } };
const say = (text, bad = false) => { $('state').textContent = text; $('state').classList.toggle('bad', bad); };
function touched() {
  keep(); const same = JSON.stringify(cleanSettings(s)) === saved;
  $('publish').disabled = same; say(same ? 'সব প্রকাশ করা আছে।' : 'বদল আছে, এখনো প্রকাশ হয়নি।');
}
const check = (label, on, set) => el('label', { class: 'tick' }, el('input', { type: 'checkbox', checked: on, onchange: (e) => { if (set(e.target.checked) === false) e.target.checked = true; touched(); } }), label);
const pick = (list, all) => Object.entries(all).map(([k, n]) => check(n, s[list].includes(k), (on) => {
  const next = Object.keys(all).filter((x) => (x === k ? on : s[list].includes(x)));
  if (!next.length) { say('অন্তত একটা রাখতে হবে।', true); return false; }
  s[list] = next; if (list === 'looks' && !next.includes(s.start.style)) { s.start.style = next[0]; draw(); }
}));

function draw() {
  $('c-tagline').value = s.tagline; $('c-notice').value = s.notice.text; $('c-noticeon').checked = s.notice.on;
  $('c-colors').replaceChildren(...Object.entries(NAMES.colors).map(([k, n]) => el('label', { class: 'color' }, el('input', { type: 'color', value: s.colors[k], oninput: (e) => { s.colors[k] = e.target.value; mini(); touched(); } }), n)));
  $('c-tone').replaceChildren(...Object.entries(NAMES.tone).map(([k, [n, min, max]]) => el('label', {}, n, el('input', { type: 'range', min, max, step: 0.05, value: s.tone[k], oninput: (e) => { s.tone[k] = +e.target.value; mini(); touched(); } }))));
  $('c-line').replaceChildren(check('সব রাস্তা এক রঙে', !!s.line, (on) => { s.line = on ? '#ffc933' : null; draw(); }), ...(s.line ? [el('label', { class: 'color' }, el('input', { type: 'color', value: s.line, oninput: (e) => { s.line = e.target.value; touched(); } }), 'রাস্তার রঙ')] : []));
  $('c-looks').replaceChildren(...pick('looks', LOOKS)); $('c-apps').replaceChildren(...pick('apps', APPS));
  $('c-start').replaceChildren(...Object.entries(START).map(([k, o]) => el('label', {}, NAMES.start[k], el('select', { onchange: (e) => { s.start[k] = e.target.value; touched(); } }, ...Object.entries(o).filter(([v]) => k !== 'style' || s.looks.includes(v)).map(([v, n]) => el('option', { value: v, selected: s.start[k] === v }, n))))));
  $('c-show').replaceChildren(...Object.entries(NAMES.show).map(([k, n]) => check(n, s.show[k], (on) => { s.show[k] = on; })));
  mini(); places();
}
function mini() { // a small live sample of the colours
  const m = $('mini'); m.style.background = s.colors.back;
  m.querySelectorAll('path').forEach((p) => { p.style.fill = ['Dhaka', 'Sylhet', "Cox's Bazar"].includes(p.dataset.id) ? s.colors.picked : s.colors.land; p.style.stroke = s.colors.back; });
  const [r, g, b] = s.colors.button.match(/[0-9a-f]{2}/gi).map((v) => parseInt(v, 16));
  $('minibtn').style.background = s.colors.button; $('minibtn').style.color = r * 0.3 + g * 0.59 + b * 0.11 > 165 ? 'var(--ink)' : '#fff';
  const { bright, color, warm } = s.tone;
  $('tonepic').style.filter = `saturate(${color}) brightness(${bright})`; $('tonewarm').style.background = warm > 0 ? `rgb(255 140 30 / ${warm * 0.2})` : `rgb(40 120 255 / ${-warm * 0.2})`;
}

// ---------- places ----------
let spot = null;
function places() {
  $('p-list').replaceChildren(...(s.places.length ? s.places.map((p, i) => el('li', {}, el('span', {}, el('b', {}, p.bn), ` ${DISTRICTS.find((d) => d.id === p.d)?.bn ?? ''}`), el('button', { type: 'button', class: 'quiet', onclick: () => { s.places.splice(i, 1); places(); touched(); } }, 'মুছো'))) : [el('li', { class: 'fine' }, 'তুমি এখনো কোনো জায়গা যোগ করোনি।')]));
  $('p-dots').replaceChildren(...PLACES.filter((p) => p.k === 'P').map((p) => dot(p, 'old')), ...s.places.map((p) => dot(p, 'new')), ...(spot ? [dot(spot, 'pick')] : []));
}
const dot = (p, c) => { const [cx, cy] = px(p.lon, p.lat), e = svg('circle', { cx, cy, r: c === 'pick' ? 11 : c === 'new' ? 7 : 4, class: c }); if (p.bn) { const t = svg('title', {}); t.textContent = p.bn; e.append(t); } return e; };
$('p-map').onclick = (e) => {
  const m = $('p-map'), q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.getScreenCTM().inverse()), [lon, lat] = unpx(q.x, q.y), d = inside(lon, lat);
  if (!d) { $('p-where').textContent = 'বাংলাদেশের ভেতরে চাপো।'; return; }
  spot = { lon, lat, d: d.id }; $('p-where').textContent = `জেলা: ${d.bn}`; places();
};
$('p-form').onsubmit = (e) => {
  e.preventDefault();
  const bn = $('p-bn').value.trim(), en = $('p-en').value.trim() || bn, flat = (x) => x.toLowerCase().replace(/[\s'’.-]/g, '');
  if (!spot) { $('p-where').textContent = 'আগে ম্যাপে চাপ দিয়ে জায়গাটা দেখাও।'; return; }
  if ([...PLACES, ...s.places].some((p) => flat(p.en) === flat(en) || flat(p.bn) === flat(bn))) { $('p-where').textContent = 'এই নামের জায়গা আগে থেকেই আছে।'; return; }
  s.places.push({ bn, en, ...spot }); s = cleanSettings(s); spot = null; e.target.reset(); $('p-where').textContent = `${bn} যোগ হয়েছে। এবার নিচে "প্রকাশ করো" চাপো।`; places(); touched();
};

// ---------- texts, preview, publish ----------
$('c-tagline').oninput = (e) => { s.tagline = e.target.value; touched(); };
$('c-notice').oninput = (e) => { s.notice.text = e.target.value; touched(); };
$('c-noticeon').onchange = (e) => { s.notice.on = e.target.checked; touched(); };
$('preview').onclick = () => { s = cleanSettings(s); keep(); window.open('/?preview', 'pothchitro-preview'); };
$('reset').onclick = () => { const { places: mine } = s; s = cleanSettings({ places: mine }); draw(); touched(); };
$('publish').onclick = async () => {
  if (demo) return say('ডেমোতে প্রকাশ হয় না। "আগে দেখে নাও" চাপলে বদলটা সাইটে দেখতে পাবে।', true);
  $('publish').disabled = true; say('প্রকাশ হচ্ছে…');
  let r; try { r = await fetch('/api/settings', { method: 'PUT', body: JSON.stringify(cleanSettings(s)) }); } catch { /* handled below */ }
  if (r?.ok) { s = cleanSettings(await r.json()); saved = JSON.stringify(s); draw(); touched(); return say('প্রকাশ হয়েছে। এখন থেকে সবাই এটাই দেখবে।'); }
  $('publish').disabled = false;
  if (r?.status === 401) return onLogin();
  say('প্রকাশ করা যায়নি। একটু পরে আবার চেষ্টা করো।', true);
};
for (const m of [$('mini').querySelector('svg'), $('p-land')]) m.append(...DISTRICTS.map((d) => { const p = svg('path', { d: outline(d) }); p.dataset.id = d.id; return p; }));

let opened = false;
export async function openControl(isDemo, needLogin) {
  if (opened) return; demo = isDemo; onLogin = needLogin;
  if (demo) s = cleanSettings();
  else { let r; try { r = await fetch('/api/settings', { cache: 'no-store' }); } catch { /* below */ } if (!r?.ok) return say('এখনকার সেটিং আনা যাচ্ছে না। পেজটা রিফ্রেশ করো।', true); s = cleanSettings(await r.json()); }
  saved = JSON.stringify(s); opened = true;
  draw(); touched();
}
