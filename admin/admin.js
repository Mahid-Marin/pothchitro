// The owner's page: how many people came, tried, downloaded and shared.
import { openControl } from './control.js';

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) k === 'style' ? (e.style.cssText = v) : e.setAttribute(k, v); e.append(...kids); return e; };
const bn = (n) => Math.round(n).toLocaleString('en-IN').replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
const MONTHS = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
const STEPS = [
  ['visit', 'সাইটে ঢুকেছে', 'বার খোলা হয়েছে'], ['try', 'নিজের রুট বানিয়েছে', 'বার'],
  ['make', 'ভিডিও বানানো শুরু করেছে', 'বার'], ['done', 'ভিডিও ডাউনলোড করেছে', 'টা ভিডিও'], ['share', 'শেয়ার করেছে', 'বার'],
];
const DEMO = new URLSearchParams(location.search).has('demo');
let data = null, asked = 0;

const label = (at) => { const [, m, d] = at.split('-'); return d ? `${bn(+d)} ${MONTHS[m - 1]}` : `${MONTHS[m - 1]} ${at.slice(0, 4).replace(/\d/g, (x) => '০১২৩৪৫৬৭৮৯'[x])}`; };
function points() { // every day or month in the period, including the empty ones
  const out = [], end = data.grain === 'month' ? data.today.slice(0, 7) : data.today;
  const d = new Date((data.grain === 'month' ? data.from.slice(0, 7) + '-01' : data.from) + 'T00:00:00Z');
  for (let i = 0; i < 400; i++) {
    const at = d.toISOString().slice(0, data.grain === 'month' ? 7 : 10); if (at > end) break;
    out.push(at); data.grain === 'month' ? d.setUTCMonth(d.getUTCMonth() + 1) : d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function sampleData(days) { // made-up numbers for ?demo, always shown with a notice
  const today = new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10), n = days || 45, series = [], sum = {};
  for (let i = n - 1; i >= 0; i--) {
    const at = new Date(Date.parse(today) - i * 864e5).toISOString().slice(0, 10), v = Math.round(90 + 60 * Math.sin(i * 0.9) + 220 / (1 + i * 0.35));
    Object.entries({ visit: v, try: v * 0.62, make: v * 0.41, done: v * 0.37, share: v * 0.16, fail: v * 0.02 }).forEach(([type, x]) => {
      const people = Math.round(x); series.push({ at, type, people, times: Math.round(x * 1.3) });
      sum[type] ??= { type, people: 0, times: 0 }; sum[type].people += Math.round(people * (n > 1 ? 0.9 : 1)); sum[type].times += Math.round(x * 1.3);
    });
  }
  const p = sum.visit.people;
  return { from: series[0].at, today, grain: 'day', totals: Object.values(sum), series, devices: [{ dev: 'phone', people: Math.round(p * 0.86) }, { dev: 'computer', people: p - Math.round(p * 0.86) }] };
}

function render() {
  const total = new Map(data.totals.map((t) => [t.type, t])), of = (t) => total.get(t) ?? { people: 0, times: 0 }, base = of('visit').people;
  $('steps').replaceChildren(...STEPS.map(([type, name, unit]) => {
    const { people, times } = of(type), share = base ? Math.min(100, (people / base) * 100) : 0;
    return el('li', {}, el('div', {}, el('b', {}, name), el('small', {}, `মোট ${bn(times)} ${unit}`)), el('div', { class: 'bar2' }, ...(people ? [el('i', { style: `width:${share}%` })] : [])),
      el('strong', {}, `${bn(people)} জন`, el('small', {}, type === 'visit' ? '' : `${bn(share)}%`)));
  }));
  const dev = new Map(data.devices.map((d) => [d.dev, d.people])), devs = (dev.get('phone') ?? 0) + (dev.get('computer') ?? 0), fails = of('fail');
  $('extra').textContent = [devs && `ফোন থেকে ${bn(((dev.get('phone') ?? 0) / devs) * 100)}%, কম্পিউটার থেকে ${bn(((dev.get('computer') ?? 0) / devs) * 100)}%।`, fails.people && `${bn(fails.people)} জনের ফোন বা কম্পিউটারে ভিডিও বানানো যায়নি।`].filter(Boolean).join(' ');
  chart(); table();
}

function chart() {
  const type = $('metric').value, name = STEPS.find((s) => s[0] === type)[1], at = points(), got = new Map(data.series.filter((s) => s.type === type).map((s) => [s.at, s.people]));
  $('h-chart').textContent = data.grain === 'month' ? 'কোন মাসে কতজন' : 'কোন দিন কতজন';
  const max = Math.max(0, ...at.map((a) => got.get(a) ?? 0));
  if (!max) return $('chart').replaceChildren(el('p', { class: 'none' }, 'এই সময়ে এখনো কেউ নেই।'));
  const pow = 10 ** Math.floor(Math.log10(max / 3 || 1)), step = Math.max(1, [1, 2, 5, 10].map((k) => k * pow).find((k) => k * 4 >= max)), top = Math.ceil(max / step) * step;
  const plot = el('div', { class: 'plot' }), tip = el('div', { class: 'tip2', hidden: '' });
  for (let v = 0; v <= top; v += step) plot.append(el('div', { class: `line${v ? '' : ' base'}`, style: `bottom:${(v / top) * 100}%` }, el('span', {}, bn(v))));
  const cols = el('div', { class: 'cols' });
  for (const a of at) {
    const v = got.get(a) ?? 0, c = el('button', { type: 'button', class: 'col', 'aria-label': `${label(a)}: ${bn(v)} জন` }, ...(v ? [el('i', { style: `height:${(v / top) * 100}%` })] : []));
    const show = () => { tip.textContent = `${label(a)}: ${bn(v)} জন`; tip.hidden = false; const half = tip.offsetWidth / 2, x = c.offsetLeft + c.offsetWidth / 2; tip.style.left = `${Math.min(plot.clientWidth - half, Math.max(half - 36, x))}px`; tip.style.top = `${(1 - v / top) * 100}%`; };
    c.onpointerenter = show; c.onfocus = show; c.onpointerleave = c.onblur = () => { tip.hidden = true; };
    cols.append(c);
  }
  plot.append(cols, tip); plot.setAttribute('role', 'group'); plot.setAttribute('aria-label', name);
  const every = Math.ceil(at.length / ($('chart').clientWidth < 480 ? 4 : 8));
  $('chart').replaceChildren(plot, el('div', { class: 'axis', 'aria-hidden': 'true' }, ...at.map((a, i) => el('span', {}, (at.length - 1 - i) % every ? '' : label(a)))));
}

function table() {
  const got = new Map(data.series.map((s) => [`${s.at} ${s.type}`, s.people]));
  $('table').replaceChildren(el('thead', {}, el('tr', {}, el('th', {}, data.grain === 'month' ? 'মাস' : 'দিন'), ...STEPS.map((s) => el('th', {}, s[1])))),
    el('tbody', {}, ...points().reverse().map((a) => el('tr', {}, el('td', {}, label(a)), ...STEPS.map((s) => el('td', {}, bn(got.get(`${a} ${s[0]}`) ?? 0)))))));
}

async function load() {
  const days = +document.querySelector('[name=days]:checked').value, mine = ++asked;
  $('note').textContent = '';
  if (DEMO) data = sampleData(days);
  else {
    let r; try { r = await fetch(`/api/stats?days=${days}`); } catch { $('note').textContent = 'হিসাব আনা যাচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করো।'; return; }
    if (mine !== asked) return;
    if (r.status === 401) { $('login').hidden = false; $('board').hidden = $('out').hidden = true; $($('mail').value ? 'pw' : 'mail').focus(); return; }
    if (!r.ok) { $('note').textContent = r.status === 503 ? 'ডাটাবেস বা পাসওয়ার্ড এখনো সেট করা হয়নি। পাসওয়ার্ড অন্তত ১০ অক্ষরের হতে হবে।' : 'হিসাব আনা যাচ্ছে না। একটু পরে আবার চেষ্টা করো।'; return; }
    data = await r.json();
  }
  $('login').hidden = true; $('board').hidden = false; $('out').hidden = DEMO; $('sample').hidden = !DEMO;
  render();
}

$('metric').append(...STEPS.map(([v, name]) => el('option', { value: v }, name)));
$('metric').onchange = chart; $('when').onchange = load;
$('login').onsubmit = async (e) => {
  e.preventDefault(); $('loginmsg').textContent = '';
  let r; try { r = await fetch('/api/login', { method: 'POST', body: JSON.stringify({ email: $('mail').value, password: $('pw').value }) }); } catch { $('loginmsg').textContent = 'ইন্টারনেট দেখে আবার চেষ্টা করো।'; return; }
  if (r.ok) { $('pw').value = ''; return load(); }
  $('loginmsg').textContent = { 401: 'মেইল বা পাসওয়ার্ড মেলেনি।', 429: 'অনেকবার ভুল হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করো।', 503: 'মেইল আর পাসওয়ার্ড এখনো সেট করা হয়নি।' }[r.status] ?? 'ঢোকা যাচ্ছে না। একটু পরে আবার চেষ্টা করো।';
};
$('out').onclick = async () => { await fetch('/api/logout', { method: 'POST' }); data = null; load(); };
const SKIP = 'pothchitro-skip';
try { $('skip').checked = !!localStorage.getItem(SKIP); } catch { /* storage blocked */ }
$('skip').onchange = (e) => { try { e.target.checked ? localStorage.setItem(SKIP, '1') : localStorage.removeItem(SKIP); } catch { /* storage blocked */ } };
let w = innerWidth; addEventListener('resize', () => { if (data && !$('stats').hidden && innerWidth !== w) { w = innerWidth; chart(); } });
const TABS = ['stats', 'control', 'places'];
function tab(name) {
  for (const t of TABS) { $(t).hidden = t !== name; $(`t-${t}`).setAttribute('aria-selected', String(t === name)); }
  $('savebar').hidden = name === 'stats';
  if (name === 'stats') { if (data) chart(); } else openControl(DEMO, load);
}
for (const t of TABS) $(`t-${t}`).onclick = () => tab(t);
load();
