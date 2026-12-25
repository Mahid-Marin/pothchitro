// Turns a trip into a film: a timeline, a smoothed camera path, and draw(ctx, globe, t).
// Every frame depends only on t, so the preview and the exported file are identical.
import { makeView, spanToDist, toXYZ, RAD, EARTH_KM } from './globe.js';
import { DISTRICTS, COUNTRY } from './geo.js';
import { drawVehicle } from './vehicles.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const prog = (t, a, b) => clamp((t - a) / (b - a));
const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const inOutSoft = (t) => t * t * (3 - 2 * t);
const out = (t) => 1 - Math.pow(1 - t, 4);
const back = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2));

export const LEG_COLORS = ['#4d9bff', '#3fe0e8', '#c4f25a', '#b78cff', '#34e07f', '#ffb02e', '#ff6fae', '#6ec8ff', '#ff7a4d', '#7df0c0'];
export const MONTHS = {
  bn: ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const WORDS = {
  bn: { km: 'কিমি', places: 'জায়গা', districts: 'জেলা', recap: 'ভ্রমণের গল্প', country: 'বাংলাদেশ' },
  en: { km: 'km', places: 'places', districts: 'districts', recap: 'TRAVEL RECAP', country: 'Bangladesh' },
};
const SPEED = { slow: 1.35, normal: 1, fast: 0.72 };

export function haversine(a, b) {
  const s = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(s));
}
export function number(n, lang) {
  const s = Math.round(n).toLocaleString('en-IN');
  return lang === 'bn' ? s.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : s;
}
export const plainNumber = (n, lang) => (lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : String(n));

// Everyone travels by bus. The one exception is the sea crossing between Teknaf and Saint Martin.
const onSaintMartin = (s) => s.lat < 20.72 && s.lon > 92.2 && s.lon < 92.45;
const atTeknaf = (s) => s.lat >= 20.72 && s.lat < 20.98 && s.lon > 92.15 && s.lon < 92.4;
const bySea = (a, b) => (atTeknaf(a) && onSaintMartin(b)) || (onSaintMartin(a) && atTeknaf(b));

const ring3 = (r) => r.map(([x, y]) => toXYZ(x, y));
const DIST3 = new Map(DISTRICTS.map((d) => [d.id, d.p.map(ring3)]));
const LAND3 = COUNTRY.map(ring3);

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

/** "রাফি" → ["রাফির", "ঘুরে দেখা বাংলাদেশ"]. Names the simple rule can't inflect keep a separate এর. */
function byline(name, lang) {
  if (lang === 'en') return [`${name}’s`, 'journey across Bangladesh'];
  const end = /ল্লাহ$|[ািীুূৃেো]$/.test(name) ? 'র' : /(^|[^্])[ক-নপ-রলশ-হড়ঢ়য়়]$/.test(name) ? 'ের' : ' এর';
  return [name + end, 'ঘুরে দেখা বাংলাদেশ'];
}

export class Film {
  /**
   * spec: { stops:[{name,sub,lon,lat,d,month,photo}], title, lang, style, speed, photo, W, H }
   * who (optional): { name, pic, sub }, the traveller shown at the start and the end.
   * photo fields and who.pic are ImageBitmaps (or null).
   */
  constructor(spec) {
    Object.assign(this, spec);
    this.words = WORDS[this.lang];
    this.by = this.who?.name ? byline(this.who.name, this.lang) : null;
    this.heading = this.by ? this.by.join(' ') : this.title;
    this.k = SPEED[this.speed] ?? 1;
    this.#legs();
    this.#timeline();
    this.#camera();
  }

  #legs() {
    const S = this.stops;
    this.legs = [];
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1], b = S[i], km = haversine(a, b);
      const ang = Math.max(km / EARTH_KM, 1e-5), n = 72, pts = [], ground = [];
      const cx = Math.cos(((a.lat + b.lat) / 2) * RAD);
      const dx = (b.lon - a.lon) * cx, dy = b.lat - a.lat;
      const ship = bySea(a, b), side = ship && dy < 0 ? -1.6 : 1; // the ship keeps to the sea, west of the coast
      for (let j = 0; j <= n; j++) {
        const u = j / n, w = Math.sin(Math.PI * u);
        // bend sideways so a return trip gets its own line, and lift so tilted shots read as 3D
        const lon = lerp(a.lon, b.lon, u) - (dy * 0.13 * side * w) / cx, lat = lerp(a.lat, b.lat, u) + dx * 0.13 * side * w;
        pts.push(toXYZ(lon, lat, 1 + ang * 0.11 * w)); ground.push(toXYZ(lon, lat));
      }
      this.legs.push({ a, b, km, pts, ground, n, color: this.line || LEG_COLORS[(i - 1) % LEG_COLORS.length], mode: ship ? 'launch' : 'bus' });
    }
    this.km = this.legs.reduce((s, l) => s + l.km, 0);
    this.placeCount = new Set(S.map((p) => p.name)).size;
    this.districtCount = new Set(S.map((p) => p.d).filter(Boolean)).size;
  }

  #timeline() {
    const T = (this.T = {}), S = this.stops, ride = (l) => clamp(0.85 + 0.075 * Math.sqrt(l.km), 1.15, 2.3);
    // a long list of places moves faster, so the video stays near a minute instead of growing without end
    const road = this.legs.reduce((s, l) => s + ride(l) + 0.5 + (l.b.photo ? 1.4 : 0), 0);
    const k = (this.k *= clamp(50 / road, 0.5, 1));
    this.events = [];
    T.coverEnd = this.photo ? 2.5 : this.who ? 2.6 : 1.7;
    T.dive0 = T.coverEnd - 0.25;
    T.country = T.dive0 + 1.7;
    T.land0 = T.country + 0.55;
    T.arrive0 = T.land0 + 1.15 * k;
    this.events.push({ t: T.dive0, type: 'dive' }, { t: T.arrive0 - 0.1, type: 'arrive', i: 0 });
    let t = T.arrive0 + (0.6 + (S[0].photo ? 1.3 : 0)) * k;
    this.legs.forEach((l, i) => {
      l.t0 = t;
      l.t1 = t + ride(l) * k;
      l.t2 = l.t1 + (0.5 + (l.b.photo ? 1.4 : 0)) * k;
      this.events.push({ t: l.t0, type: 'go', dur: l.t1 - l.t0, mode: l.mode }, { t: l.t1, type: 'arrive', i: i + 1 });
      t = l.t2;
    });
    T.fit0 = t + 0.05;
    T.fit1 = T.fit0 + 1.25;
    T.rise0 = T.fit1 + 1.0;
    T.rise1 = T.rise0 + 1.9;
    T.stats = T.rise0 + 1.15;
    this.duration = T.rise1 + 3.6;
    this.events.push({ t: T.rise0, type: 'rise' }, { t: T.stats + 0.2, type: 'final' });
    this.arrivals = [T.arrive0, ...this.legs.map((l) => l.t1)];
  }

  #camera() {
    const { T, legs, stops, W, H } = this, wide = W > H, square = W === H;
    const lens = stops.map((_, i) => {
      const n = [legs[i - 1], legs[i]].filter(Boolean).map((l) => l.km);
      return clamp((n.reduce((s, v) => s + v, 0) / (n.length || 1)) * 0.85 || 150, 135, 230);
    });
    const lons = stops.map((s) => s.lon), lats = stops.map((s) => s.lat);
    const x0 = Math.min(...lons), x1 = Math.max(...lons), y0 = Math.min(...lats), y1 = Math.max(...lats);
    const m = Math.min(W, H);
    const fitKm = clamp(Math.max(((x1 - x0) * 102 * 1.5 * m) / W, ((y1 - y0) * 111 * 1.6 * m) / H), 190, 900);
    const fit = { lon: (x0 + x1) / 2, lat: (y0 + y1) / 2, d: spanToDist(fitKm), pitch: 14, bearing: 0, sx: 0, sy: 0 };
    const country = { lon: 90.3, lat: 23.75, d: spanToDist(Math.max(640, (880 * m) / H)), pitch: 4, bearing: 0, sx: 0, sy: 0 };
    const rest = (i) => ({ lon: lons[i], lat: lats[i], d: spanToDist(lens[i]), pitch: 36, bearing: 0, sx: 0, sy: 0 });
    const far = square ? 8.6 : 5.6;
    const mix = (a, b, u, v = u) => ({
      lon: lerp(a.lon, b.lon, u), lat: lerp(a.lat, b.lat, u), d: Math.exp(lerp(Math.log(a.d), Math.log(b.d), v)),
      pitch: lerp(a.pitch, b.pitch, v), bearing: lerp(a.bearing, b.bearing, u), sx: lerp(a.sx, b.sx, v), sy: lerp(a.sy, b.sy, v),
    });
    const first = rest(0);
    // where the globe waits at the start: clear of the title, and of the traveller's photo if there is one
    const open = this.photo ? { sx: 0, sy: 0 } : this.who && wide ? { sx: 0.42, sy: 0 } : { sx: 0, sy: !this.who?.pic ? -0.12 : square ? -0.4 : -0.3 };
    const raw = (t) => {
      if (t < T.country) {
        const p = prog(t, T.dive0, T.country), g = { lon: 52 + 20 * prog(t, 0, T.dive0), lat: 14, d: far, pitch: 0, bearing: 0, ...open };
        return mix(g, country, out(p) * 0.35 + inOut(p) * 0.65, inOut(p));
      }
      if (t < T.arrive0) return mix(country, first, inOut(prog(t, T.land0, T.arrive0)));
      for (let i = 0; i < legs.length; i++) {
        const l = legs[i];
        if (t < l.t0) return rest(i);
        if (t < l.t1) {
          const p = prog(t, l.t0, l.t1), c = mix(rest(i), rest(i + 1), inOut(p), inOutSoft(p));
          const s = Math.sin(Math.PI * p), wantKm = Math.min(l.km * 1.35, 620);
          // long legs pull the camera back; very short ones bring it closer so the vehicle has room to move
          const near = spanToDist(clamp(l.km * 2.8, 75, 135)) / c.d, top = l.km < 48 ? Math.min(1, near) : Math.max(1, spanToDist(wantKm) / c.d);
          c.d *= Math.pow(top, s * s);
          c.pitch += 9 * s;
          c.bearing = clamp((l.b.lon - l.a.lon) * 7, -13, 13) * s;
          return c;
        }
        if (t < l.t2) return rest(i + 1);
      }
      const last = rest(stops.length - 1);
      if (t < T.rise0) return mix(last, fit, inOut(prog(t, T.fit0, T.fit1)));
      const p = prog(t, T.rise0, T.rise1);
      const g = { lon: 88 - 14 * prog(t, T.rise0 + 0.6, this.duration), lat: 15, d: far, pitch: 0, bearing: 0, sx: wide ? 0.42 : 0, sy: wide ? 0 : square ? -0.4 : -0.3 };
      return mix(fit, g, inOut(p));
    };
    // Sample, then blur in time. This is what removes every corner from the motion.
    const fps = 60, n = Math.ceil(this.duration * fps) + 2, keys = ['lon', 'lat', 'd', 'pitch', 'bearing', 'sx', 'sy'];
    const src = Array.from({ length: n }, (_, i) => { const c = raw(i / fps); c.d = Math.log(c.d); return c; });
    const r = Math.round(9 * this.k) + 3, ker = [];
    for (let i = -r; i <= r; i++) ker.push(Math.exp(-(i * i) / (2 * (r / 2.4) ** 2)));
    const sum = ker.reduce((a, b) => a + b);
    this.track = src.map((_, i) => {
      const c = {};
      for (const k of keys) { let v = 0; for (let j = -r; j <= r; j++) v += src[clamp(i + j, 0, n - 1)][k] * ker[j + r]; c[k] = v / sum; }
      return c;
    });
    this.camAt = (t) => {
      const f = clamp(t * fps, 0, n - 1.001), i = Math.floor(f), a = this.track[i], b = this.track[i + 1], c = {};
      for (const k of keys) c[k] = lerp(a[k], b[k], f - i);
      c.d = Math.exp(c.d); // slow breathing so held shots never freeze
      c.d *= 1 + 0.006 * Math.sin(t * 1.3); c.bearing += 0.5 * Math.sin(t * 0.8);
      return c;
    };
  }

  ringWords() {
    const w = this.words;
    return `${this.heading || w.recap}  •  ${number(this.km, this.lang)} ${this.lang === 'en' ? 'KM' : w.km}  •  `;
  }

  draw(ctx, globe, t) {
    const { W, H, T } = this, u = (this.u = Math.min(W, H) / 1080);
    this.ctx = ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    const cam = this.camAt(t), view = (this.view = makeView(cam, W, H));
    const ring = inOutSoft(prog(t, T.rise0 + 1.1, T.rise1 + 0.3));
    if (ring > 0) globe.setRingText(this.ringWords());
    ctx.drawImage(globe.render(cam, view, { style: this.style, pro: this.pro, time: t, ring, ringPhase: (t - T.rise0) * 0.045 }), 0, 0, W, H);

    const onMap = prog(t, T.dive0 + 0.8, T.country);
    if (onMap > 0) { this.#land(t, onMap); this.#routes(t); this.#marks(t); if (this.flying) this.#traveller(...this.flying, t); }
    this.#shade(t);
    this.#hud(t);
    this.#photos(t);
    if (!this.photo) { if (this.who) this.#openWho(t); else this.#openTitle(t); }
    this.#stats(t);
    if (this.photo && t < T.coverEnd + 0.45) this.#cover(t);
    const fade = prog(t, this.duration - 0.35, this.duration);
    if (fade) { ctx.globalAlpha = fade * 0.55; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  }

  #path(rings, frac = 1) {
    const { ctx, view } = this;
    ctx.beginPath();
    for (const r of rings) {
      const n = frac >= 1 ? r.length : Math.max(2, Math.floor(r.length * frac));
      let pen = false;
      for (let i = 0; i < n; i++) {
        const q = view.project(r[i]);
        if (!q) { pen = false; continue; }
        if (pen) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
        pen = true;
      }
    }
  }

  #land(t, onMap) {
    const { ctx, T, u } = this, far = prog(t, T.rise0 + 0.4, T.rise1 - 0.3);
    const intro = prog(t, T.dive0 + 0.8, T.country + 0.35), settle = prog(t, T.land0, T.arrive0);
    const close = prog(t, T.fit0, T.fit1);
    ctx.save(); ctx.lineJoin = 'round';
    this.#path(LAND3);
    ctx.fillStyle = `rgba(60,170,255,${onMap * lerp(0.26, 0, settle)})`; ctx.fill();
    this.#path(LAND3, inOutSoft(intro));
    const a = lerp(lerp(1, 0.34, settle), 0.6, close) * (1 - far * 0.6);
    ctx.strokeStyle = `rgba(120,205,255,${a * 0.28})`; ctx.lineWidth = lerp(11, 3, far) * u; ctx.stroke();
    ctx.strokeStyle = `rgba(205,238,255,${a})`; ctx.lineWidth = lerp(2.4, 1, far) * u; ctx.stroke();
    // districts light up as they are reached, and stay lit
    const lit = new Map();
    this.stops.forEach((s, i) => { if (s.d && t > this.arrivals[i]) lit.set(s.d, i); });
    for (const [id, i] of lit) {
      const rings = DIST3.get(id); if (!rings) continue;
      const p = t - this.arrivals[i], col = this.#color(i), flash = Math.exp(-p * 2.4);
      this.#path(rings);
      ctx.fillStyle = rgba(col, (0.13 + 0.09 * close + 0.3 * flash) * clamp(p * 5)); ctx.fill();
      ctx.strokeStyle = rgba(col, (0.4 + 0.5 * flash) * (1 - far)); ctx.lineWidth = (1.8 + 2 * flash) * u; ctx.stroke();
    }
    ctx.restore();
  }

  #color(i) { return this.legs.length ? this.legs[Math.max(0, i - 1)].color : LEG_COLORS[0]; }

  #line(pts, a, b, n) { // stroke the part of a polyline between fractions a and b
    const { ctx, view } = this, at = (f) => { const x = clamp(f) * n, i = Math.min(n - 1, Math.floor(x)), k = x - i; return pts[i].map((v, j) => lerp(v, pts[i + 1][j], k)); };
    ctx.beginPath(); let pen = false;
    const put = (P) => { const q = view.project(P); if (!q || !view.visible(P)) { pen = false; return; } if (pen) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); pen = true; };
    put(at(a));
    for (let i = Math.ceil(a * n + 1e-6); i < b * n; i++) put(pts[i]);
    put(at(b));
  }

  #routes(t) {
    const { ctx, u, T } = this, far = prog(t, T.rise0, T.rise1), all = prog(t, T.fit0, T.fit1);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    let flying = null;
    for (const l of this.legs) {
      if (t <= l.t0) break;
      const p = inOut(prog(t, l.t0, l.t1)) * 0.6 + inOutSoft(prog(t, l.t0, l.t1)) * 0.4, live = p < 1;
      const old = live ? 0 : prog(t, l.t2, l.t2 + 1.2) * (1 - all), al = 1 - 0.38 * old, w = lerp(1, 0.42, far);
      this.#line(l.ground, 0, p, l.n);
      ctx.strokeStyle = `rgba(0,0,0,${0.34 * al * (1 - far)})`; ctx.lineWidth = 6 * u; ctx.stroke();
      this.#line(l.pts, 0, p, l.n);
      ctx.strokeStyle = rgba(l.color, 0.16 * al); ctx.lineWidth = 24 * u * w; ctx.stroke();
      ctx.strokeStyle = rgba(l.color, 0.3 * al); ctx.lineWidth = 12 * u * w; ctx.stroke();
      ctx.strokeStyle = rgba(l.color, al); ctx.lineWidth = 5.6 * u * w; ctx.stroke();
      if (live) {
        this.#line(l.pts, Math.max(0, p - 0.3), p, l.n);
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.6 * u; ctx.stroke();
        flying = [l, p];
      } else if (all > 0 && far < 1) { // light runs down the finished route
        const f = (t * 0.7) % 1.25;
        this.#line(l.pts, clamp(f - 0.22), clamp(f), l.n);
        ctx.strokeStyle = `rgba(255,255,255,${0.75 * all * (1 - far)})`; ctx.lineWidth = 3 * u; ctx.stroke();
      }
    }
    ctx.restore();
    this.flying = flying;
  }

  #traveller(l, p, t) {
    const { ctx, view, u } = this;
    const at = (f, arr) => { const x = clamp(f) * l.n, i = Math.min(l.n - 1, Math.floor(x)); return view.project(arr[i].map((v, j) => lerp(v, arr[i + 1][j], x - i))); };
    const a = at(p - 0.012, l.pts), b = at(p + 0.012, l.pts), c = at(p, l.pts), g = at(p, l.ground);
    if (!a || !b || !c) return;
    const s = 1.5 * u * back(prog(t, l.t0, l.t0 + 0.3)) * (1 - inOut(prog(t, l.t1 - 0.16, l.t1)));
    if (s <= 0) return;
    const bob = l.mode === 'launch' ? 0 : 1.2 * u * Math.sin(t * 24);
    drawVehicle(ctx, l.mode, c[0], c[1] + bob, b[0] - a[0], b[1] - a[1], (l.mode === 'bus' ? 100 : 130) * s, g); // one size on every leg, long or short
    if (l.mode === 'bus' && this.who?.pic && this.busFace !== false) this.#rider(c[0], c[1], s);
  }

  #rider(x, y, s) { // the traveller's photo in a bubble, always straight above the bus
    const { ctx, u } = this, im = this.who.pic, m = Math.min(im.width, im.height), r = 37 * s;
    ctx.save(); ctx.translate(x, y - 99 * s);
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 20 * u; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(0, 0, r * 1.13, Math.PI * 0.68, Math.PI * 0.32); ctx.lineTo(0, r * 1.6); ctx.closePath(); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip();
    ctx.drawImage(im, (im.width - m) / 2, (im.height - m) * 0.3, m, m, -r, -r, r * 2, r * 2);
    ctx.restore();
  }

  #marks(t) {
    const { ctx, view, u, T, stops } = this, far = prog(t, T.rise0 + 0.3, T.rise1 - 0.6), all = prog(t, T.fit0 + 0.4, T.fit1);
    const seen = new Set(), boxes = [];
    stops.forEach((s, i) => {
      const leg = this.legs[i - 1], next = this.legs[i];
      const show = i === 0 ? T.arrive0 - 0.45 : lerp(leg.t0, leg.t1, 0.28), at = this.arrivals[i];
      if (t < show) return;
      const P = (s.xyz ??= toXYZ(s.lon, s.lat)), q = view.project(P);
      if (!q || !view.visible(P)) return;
      const pop = back(prog(t, show, show + 0.35)), col = this.#color(i), since = t - at;
      if (since > 0 && since < 1.5) for (const d of [0, 0.22]) {
        const p = prog(since, d, d + 1.1); if (p <= 0 || p >= 1) continue;
        ctx.beginPath(); ctx.ellipse(q[0], q[1], (14 + 92 * out(p)) * u, (14 + 92 * out(p)) * u * 0.8, 0, 0, 7);
        ctx.strokeStyle = `rgba(255,255,255,${(1 - p) * 0.9})`; ctx.lineWidth = 5 * u * (1 - p) + 1; ctx.stroke();
      }
      const r = lerp(9.5, 3.2, far) * u * pop;
      ctx.beginPath(); ctx.arc(q[0], q[1], r * 1.75, 0, 7); ctx.fillStyle = rgba(col, 0.45); ctx.fill();
      ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
      // while travelling only the two ends of the leg are named; the overview names everything that fits
      const gone = next ? prog(t, lerp(next.t0, next.t1, 0.3), lerp(next.t0, next.t1, 0.55)) : 0;
      let a = 1 - gone, k = 1;
      if (all > 0) { k = lerp(1, 0.74, all); a = Math.max(a * (1 - all), all); }
      a *= 1 - far;
      if (a <= 0.01) return;
      if (all > 0) {
        if (seen.has(s.name)) return; seen.add(s.name);
        const w = this.#labelWidth(s) * k, h = 84 * u * k, box = [q[0] - w / 2, q[1] - 20 * u - h, w, h];
        if (boxes.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + box[2] && box[1] < b[1] + b[3] && b[1] < box[1] + box[3])) return;
        boxes.push(box);
      }
      this.#label(s, q[0], q[1] - 24 * u, col, a, pop * k, all > 0.5);
    });
  }

  #font(w, px) { this.ctx.font = `${w} ${px}px "Anek Bangla", "Noto Sans Bengali", sans-serif`; }

  #labelWidth(s) { this.#font(700, 46 * this.u); return this.ctx.measureText(s.name).width + 118 * this.u; }

  #label(s, x, y, col, alpha, k, compact) {
    const { ctx, u, W } = this;
    this.#font(700, 46 * u);
    const nw = ctx.measureText(s.name).width, sub = compact ? '' : s.sub;
    this.#font(500, 27 * u);
    const sw = sub ? ctx.measureText(sub).width : 0;
    const w = Math.max(nw + 58 * u, sw) + 52 * u, h = (sub ? 106 : 74) * u;
    const cx = clamp(x, (w * k) / 2 + 12 * u, W - (w * k) / 2 - 12 * u);
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(cx, y); ctx.scale(k, k);
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 24 * u; ctx.shadowOffsetY = 6 * u;
    ctx.beginPath(); ctx.roundRect(-w / 2, -h, w, h, 26 * u); ctx.fillStyle = 'rgba(9,20,26,.72)'; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = rgba(col, 0.26); ctx.fill();
    ctx.strokeStyle = rgba(col, 0.75); ctx.lineWidth = 2.2 * u; ctx.stroke();
    const x0 = -(nw + 58 * u) / 2, cy = -h + 40 * u;
    ctx.beginPath(); ctx.roundRect(x0, cy - 14 * u, 44 * u, 27 * u, 5 * u); ctx.fillStyle = '#00795a'; ctx.fill();
    ctx.beginPath(); ctx.arc(x0 + 20 * u, cy - 0.5 * u, 8.6 * u, 0, 7); ctx.fillStyle = '#f0344b'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    this.#font(700, 46 * u); ctx.fillText(s.name, x0 + 58 * u, cy + 3 * u);
    if (sub) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.86)'; this.#font(500, 27 * u); ctx.fillText(sub, 0, cy + 41 * u); }
    ctx.restore();
  }

  #shade(t) {
    const { ctx, W, H } = this;
    if (!this.vig || this.vigW !== W || this.vigH !== H) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(2,8,14,.62)'); g.addColorStop(0.24, 'rgba(2,8,14,0)'); g.addColorStop(0.62, 'rgba(2,8,14,0)'); g.addColorStop(1, 'rgba(2,8,14,.72)');
      this.vig = g; this.vigW = W; this.vigH = H;
    }
    ctx.globalAlpha = prog(t, this.T.land0, this.T.arrive0) * (1 - prog(t, this.T.rise0, this.T.rise1));
    ctx.fillStyle = this.vig; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }

  #text(str, x, y, w, px, { a = 1, color = '#fff', align = 'center', shadow = true } = {}) {
    const { ctx, u } = this;
    ctx.save(); ctx.globalAlpha = a; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
    if (shadow) { ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 22 * u; ctx.shadowOffsetY = 3 * u; }
    this.#font(w, px); ctx.fillText(str, x, y); ctx.restore();
  }

  #hud(t) {
    const { ctx, W, H, u, T, lang, words } = this, wide = W > H;
    // month heading, changes only when the month does
    const end = 1 - prog(t, T.fit0, T.fit0 + 0.4);
    let cur = -1, since = 0;
    this.stops.forEach((s, i) => {
      const at = i ? lerp(this.legs[i - 1].t0, this.legs[i - 1].t1, 0.4) : T.arrive0 - 0.3;
      if (t >= at && s.month != null && s.month !== this.stops[cur]?.month) { cur = i; since = t - at; }
    });
    if (cur >= 0 && end > 0) {
      const p = out(clamp(since / 0.5)), s = this.stops[cur];
      this.#text(MONTHS[lang][s.month], W / 2, H * (wide ? 0.1 : 0.115) + (1 - p) * 34 * u, 800, 84 * u, { a: p * end });
    }
    // the kilometre counter
    for (const l of this.legs) {
      const i0 = lerp(l.t0, l.t1, 0.22), next = this.legs[this.legs.indexOf(l) + 1], gone = next ? lerp(next.t0, next.t1, 0.12) : T.fit0 + 0.3;
      if (t < i0 || t > gone) continue;
      const a = inOutSoft(prog(t, i0, i0 + 0.25)) * (1 - prog(t, gone - 0.25, gone)), y = H * (wide ? 0.78 : 0.7);
      const n = number(l.km * out(prog(t, i0, l.t1)), lang), hit = Math.exp(-Math.max(0, t - l.t1) * 9) * (t > l.t1 ? 1 : 0);
      this.#font(800, 104 * u * (1 + 0.1 * hit));
      const nw = ctx.measureText(`+${n}`).width; this.#font(600, 44 * u); const kw = ctx.measureText(words.km).width, x = W / 2 - (nw + kw + 14 * u) / 2;
      this.#text(`+${n}`, x, y, 800, 104 * u * (1 + 0.1 * hit), { a, align: 'left' });
      this.#text(words.km, x + nw + 14 * u, y + 20 * u, 600, 44 * u, { a: a * 0.85, align: 'left' });
    }
  }

  #photos(t) {
    const { ctx, view, W, H, u, T } = this;
    this.stops.forEach((s, i) => {
      if (!s.photo) return;
      const t0 = this.arrivals[i] + 0.12, t1 = (this.legs[i]?.t0 ?? T.fit0) - 0.02;
      if (t < t0 || t > t1 + 0.35) return;
      const q = view.project((s.xyz ??= toXYZ(s.lon, s.lat))); if (!q) return;
      const p = back(prog(t, t0, t0 + 0.5)), o = inOutSoft(prog(t, t1, t1 + 0.35)), k = p * (1 - o);
      if (k <= 0) return;
      const size = (W > H ? 340 : W === H ? 300 : 440) * u, side = W >= H; // beside the label, or above it in portrait
      const x = lerp(q[0], W > H ? W * 0.24 : side ? W * 0.2 : W / 2, p), y = lerp(q[1], side ? H * 0.48 : H * 0.285, p);
      ctx.save(); ctx.translate(x, y); ctx.rotate((i % 2 ? 1 : -1) * (0.055 + 0.25 * (1 - p)) + 0.012 * Math.sin(t * 2)); ctx.scale(k, k);
      ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 50 * u; ctx.shadowOffsetY = 18 * u;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(-size / 2 - 18 * u, -size / 2 - 18 * u, size + 36 * u, size + 36 * u, 14 * u); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.beginPath(); ctx.roundRect(-size / 2, -size / 2, size, size, 6 * u); ctx.clip();
      cover(ctx, s.photo, -size / 2, -size / 2, size, size, 1.02 + 0.05 * prog(t, t0, t1)); ctx.restore();
    });
  }

  #titleLines(max, px, w = 800) {
    const { ctx } = this, words = (this.heading || '').trim().split(/\s+/), lines = [];
    this.#font(w, px); let cur = '';
    for (const s of words) { const n = cur ? `${cur} ${s}` : s; if (cur && ctx.measureText(n).width > max) { lines.push(cur); cur = s; } else cur = n; }
    if (cur) lines.push(cur);
    return lines;
  }

  #openTitle(t) {
    const { W, H, u, T } = this, o = 1 - prog(t, T.dive0 + 0.1, T.dive0 + 0.6);
    if (o <= 0) return;
    const px = 122 * u, L = this.#titleLines(W * 0.86, px), y = H * (W > H ? 0.5 : 0.17);
    L.forEach((s, i) => { const p = out(prog(t, 0.1 + i * 0.1, 0.8 + i * 0.1)); this.#text(s, W / 2, y + (i - (L.length - 1) / 2) * px * 1.12 + (1 - p) * 60 * u, 800, px, { a: p * o }); });
  }

  /** The traveller's round photo. Faces sit high in most photos, so the crop does too. */
  #avatar(x, y, r, a = 1, turn = 0) {
    const { ctx, u } = this, im = this.who.pic, s = Math.min(im.width, im.height);
    if (r < 1 || a <= 0) return;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y);
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 44 * u; ctx.shadowOffsetY = 10 * u;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.05, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip();
    ctx.drawImage(im, (im.width - s) / 2, (im.height - s) * 0.3, s, s, -r, -r, r * 2, r * 2); ctx.restore();
    ctx.rotate(turn); ctx.strokeStyle = '#ffc933'; ctx.lineWidth = r * 0.035; ctx.lineCap = 'round'; ctx.setLineDash([0.01, r * 0.12]);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.16, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  #openWho(t) { // photo, name and line above the globe, or beside it in wide films
    const { ctx, W, H, u, T, who } = this, wide = W > H, square = W === H, o = 1 - prog(t, T.dive0 + 0.1, T.dive0 + 0.6);
    if (o <= 0) return;
    const x = wide ? W * 0.27 : W / 2, max = W * (wide ? 0.44 : 0.88), [a, b, c] = square ? [96, 62, 34] : [138, 84, 44], r = who.pic ? (square ? 66 : 122) : 0;
    const rows = this.by ? [[this.by[0], 800, a, '#ffc933'], [this.by[1], 800, b], [who.sub, 600, c]] : this.#titleLines(max, b * u).map((s) => [s, 800, b]);
    const tall = r * 2.4 + rows.reduce((n, q) => n + q[2] * 1.3, 0);
    let y = wide ? H / 2 - (tall / 2) * u : (square ? 24 : r ? 96 : 130) * u;
    if (r) { this.#avatar(x, y + r * 1.2 * u, r * u * back(prog(t, 0.1, 0.7)), o, t * 0.25); y += r * 2.4 * u + 8 * u; }
    rows.forEach(([s, w, px, color], i) => {
      this.#font(w, px * u); const fit = Math.min(1, max / ctx.measureText(s).width), p = out(prog(t, 0.25 + i * 0.14, 0.95 + i * 0.14));
      this.#text(s, x, y + px * 0.65 * u + (1 - p) * 50 * u, w, px * u * fit, { a: p * o, color });
      y += px * 1.3 * u;
    });
  }

  #cover(t) {
    const { ctx, W, H, u, T } = this;
    // the photo closes like an iris onto the country
    const p = inOut(prog(t, T.coverEnd - 0.35, T.coverEnd + 0.4)), R = Math.hypot(W, H) / 2 * (1 - p) * 1.02;
    if (R < 1) return;
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, H / 2, R, 0, 7); ctx.save(); ctx.clip();
    cover(ctx, this.photo, 0, 0, W, H, 1.02 + 0.045 * t + 0.25 * p); ctx.restore();
    if (p > 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 12 * u * (1 - p) + 3 * u; ctx.stroke(); }
    ctx.restore();
    const px = 72 * u, L = this.#titleLines(W * 0.76, px, 700); if (!L.length || p >= 1) return;
    const k = back(prog(t, 0.15, 0.6)) * (1 - inOut(prog(t, T.coverEnd - 0.4, T.coverEnd))); if (k <= 0) return;
    this.#font(700, px);
    if (this.who?.pic) this.#avatar(W / 2, H * 0.36 - (L.length * px * 1.24) / 2 - 22 * u - 150 * u, 120 * u * k);
    const lh = px * 1.24, w = Math.max(...L.map((s) => ctx.measureText(s).width)) + 76 * u, h = L.length * lh + 44 * u;
    ctx.save(); ctx.translate(W / 2, H * 0.36); ctx.scale(k, k); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 40 * u; ctx.shadowOffsetY = 10 * u;
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 30 * u); ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#10221c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    L.forEach((s, i) => ctx.fillText(s, 0, (i - (L.length - 1) / 2) * lh + 5 * u)); ctx.restore();
  }

  #stats(t) {
    const { ctx, W, H, u, T, lang, words } = this;
    if (t < T.stats) return;
    const wide = W > H, x = wide ? W * 0.27 : W / 2, q = W === H ? 0.74 : 1, pic = this.who?.pic, y0 = (wide ? H * 0.32 : H * (W === H ? 0.1 : 0.115)) + (pic ? (wide ? 40 : W === H ? 78 : 112) * u : 0);
    const step = (i) => out(prog(t, T.stats + i * 0.16, T.stats + 0.7 + i * 0.16));
    const px = 64 * u * q, L = this.#titleLines(wide ? W * 0.42 : W * 0.86, px, 700).slice(0, 2);
    if (pic) { const r = (W === H ? 50 : 88) * u; this.#avatar(x, y0 - px / 2 - r * 1.2 - 14 * u, r * back(prog(t, T.stats, T.stats + 0.6)), 1, t * 0.25); }
    L.forEach((s, i) => this.#text(s, x, y0 + i * px * 1.15 + (1 - step(0)) * 40 * u, 700, px, { a: step(0) }));
    const y1 = y0 + (L.length - 1) * px * 1.15 + 142 * u * q, big = 170 * u * q;
    const n = number(this.km * out(prog(t, T.stats + 0.1, T.stats + 1.7)), lang);
    this.#font(800, big); const nw = ctx.measureText(n).width; this.#font(700, 62 * u * q); const kw = ctx.measureText(words.km).width, sx = x - (nw + kw + 18 * u) / 2;
    this.#text(n, sx, y1, 800, big, { a: step(1), align: 'left' });
    this.#text(words.km, sx + nw + 18 * u, y1 + 34 * u * q, 700, 62 * u * q, { a: step(1) * 0.85, align: 'left' });
    const parts = [`${number(this.placeCount, lang)} ${words.places}`];
    if (this.districtCount > 1) parts.push(`${number(this.districtCount, lang)} ${words.districts}`);
    this.#text(parts.join('   •   '), x, y1 + 130 * u * q + (1 - step(2)) * 30 * u, 600, 52 * u * q, { a: step(2) });
    if (this.who) { if (wide) this.#text(lang === 'bn' ? 'পথচিত্র' : 'Pothchitro', x, y1 + 230 * u, 700, 40 * u, { a: step(3), color: '#ffc933' }); else this.#text(lang === 'bn' ? 'পথচিত্র' : 'Pothchitro', W / 2, H - 84 * u, 700, (W === H ? 32 : 44) * u, { a: step(3), color: '#ffc933' }); }
    // the map pictures' licence asks for EOX's name wherever they are shown; the full credit is at the foot of the site
    this.#text(lang === 'bn' ? 'ম্যাপ: EOX' : 'Map: EOX', W / 2, H - 34 * u, 500, 20 * u, { a: 0.5 * step(3), shadow: false });
  }
}

function cover(ctx, img, x, y, w, h, z = 1) {
  const s = Math.max(w / img.width, h / img.height) * z, dw = img.width * s, dh = img.height * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
