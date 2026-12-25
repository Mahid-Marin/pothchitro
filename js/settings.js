// What the owner can change from /admin/ without touching code. The site, the admin page and the server share this file.
export const LOOKS = { satellite: 'স্যাটেলাইট', night: 'রাত', golden: 'বিকেল' };
export const APPS = { fb: 'Facebook', ig: 'Instagram', ed: 'Edits', tt: 'TikTok', wa: 'WhatsApp' };
export const START = {
  style: LOOKS,
  format: { '9:16': 'রিলস', '1:1': 'চারকোনা', '16:9': 'ইউটিউব' },
  speed: { slow: 'ধীর', normal: 'স্বাভাবিক', fast: 'দ্রুত' },
  sound: { music: 'সুর', sfx: 'ইফেক্ট', none: 'নেই' },
  lang: { bn: 'বাংলা', en: 'English' },
};
export const COLORS = { land: '#a9cdb0', picked: '#5da273', back: '#dfeae6', button: '#e0283f' };
export const TAGLINE = 'কোথায় কোথায় গিয়েছো পরপর বেছে নাও, তোমার ভ্রমণের ভিডিও তৈরি।';
export const MAX_PLACES = 200;

const text = (v, max) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const hex = (v, def) => (/^#[0-9a-f]{6}$/i.test(v ?? '') ? v.toLowerCase() : def);
const num = (v, a, b, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : def);
const some = (v, all) => { const k = Object.keys(all), got = Array.isArray(v) ? k.filter((x) => v.includes(x)) : k; return got.length ? got : k; };

/** Turns anything into complete, safe settings: unknown or broken values fall back to the defaults. */
export function cleanSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, looks = some(r.looks, LOOKS), start = {}, places = [], seen = new Set();
  for (const [k, o] of Object.entries(START)) start[k] = Object.hasOwn(o, r.start?.[k] ?? '') ? r.start[k] : { style: 'satellite', format: '9:16', speed: 'normal', sound: 'music', lang: 'bn' }[k];
  if (!looks.includes(start.style)) start.style = looks[0];
  for (const p of Array.isArray(r.places) ? r.places.slice(0, MAX_PLACES) : []) {
    const bn = text(p?.bn, 28), en = text(p?.en, 28) || bn, lon = p?.lon, lat = p?.lat, d = text(p?.d, 30);
    if (!bn || !(lon > 87.9 && lon < 92.8 && lat > 20.4 && lat < 26.8) || !d || seen.has(en)) continue;
    seen.add(en); places.push({ bn, en, lon: +(+lon).toFixed(4), lat: +(+lat).toFixed(4), d });
  }
  return {
    tagline: text(r.tagline, 90) || TAGLINE,
    notice: { on: r.notice?.on === true, text: text(r.notice?.text, 160) },
    colors: Object.fromEntries(Object.entries(COLORS).map(([k, d]) => [k, hex(r.colors?.[k], d)])),
    tone: { bright: num(r.tone?.bright, 0.6, 1.5, 1), color: num(r.tone?.color, 0, 1.8, 1), warm: num(r.tone?.warm, -1, 1, 0) },
    line: hex(r.line, null), // one colour for every road, or null for a new colour on each leg
    looks, start, apps: some(r.apps, APPS),
    show: { who: r.show?.who !== false, busFace: r.show?.busFace !== false, share: r.show?.share !== false },
    places,
  };
}

export const DRAFT = 'pothchitro-draft', CACHE = 'pothchitro-settings';
export const PREVIEW = typeof location !== 'undefined' && new URLSearchParams(location.search).has('preview');

/** The published settings; with ?preview the owner's unpublished draft from this browser. Never blocks the page for long. */
export async function loadSettings() {
  const stored = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  if (PREVIEW) return cleanSettings(stored(DRAFT));
  try {
    const r = await fetch('/api/settings', { signal: AbortSignal.timeout(1500) });
    if (!r.ok) throw 0;
    const s = await r.json();
    try { localStorage.setItem(CACHE, JSON.stringify(s)); } catch { /* storage blocked */ }
    return cleanSettings(s);
  } catch { return cleanSettings(stored(CACHE)); }
}
