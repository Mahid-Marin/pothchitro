// The "how many of the 64 districts" picture: starts from the route, more districts can be ticked by hand.
import { DISTRICTS } from './geo.js';
import { px, inside, unpx, outline } from './bdmap.js';
import { number } from './film.js';

const $ = (id) => document.getElementById(id), bn = (n) => number(n, 'bn');
const W = 1080, H = 1350, FONT = '"Anek Bangla", sans-serif', KEY = 'pothchitro-card';
const SITE = 'pothchitro.bangladesh-tour.workers.dev';
const MAP = { x: 436, y: 378, k: 0.99 }; // where the 600 x 850 map sits on the card

// middle of the largest part of each district, for its name
const SHAPES = DISTRICTS.map((d) => {
  const r = d.p.reduce((a, b) => (b.length > a.length ? b : a)); let A = 0, X = 0, Y = 0;
  for (let i = 0; i < r.length - 1; i++) { const c = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; A += c; X += (r[i][0] + r[i + 1][0]) * c; Y += (r[i][1] + r[i + 1][1]) * c; }
  return { id: d.id, bn: d.bn, path: new Path2D(outline(d)), at: px(X / (3 * A), Y / (3 * A)), area: Math.abs(A) };
});

/** রাফি becomes রাফির; any other ending takes -এর, which is right for every name. */
export const whose = (name) => { const n = name.trim(); return n ? `${n}${/[ািীুূেো]$/.test(n) ? 'র' : '-এর'} বাংলাদেশ` : 'আমার বাংলাদেশ'; };

export function drawCard(ctx, ids, name) {
  const font = (w, s) => { ctx.font = `${w} ${s}px ${FONT}`; };
  const text = (t, x, y, w, s, fill, align = 'left') => { font(w, s); ctx.fillStyle = fill; ctx.textAlign = align; ctx.fillText(t, x, y); };
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  ctx.fillStyle = '#dfebe4'; ctx.fillRect(0, 0, W, H);

  const head = whose(name); let s = 54; font(700, s); s = Math.min(s, (s * (W - 128)) / ctx.measureText(head).width);
  text(head, 64, 96, 700, s, '#12261f');
  const n = bn(ids.size); text(n, 64, 316, 800, 250, '#d9243b');
  const nx = 64 + ctx.measureText(n).width + 24; text('/ ৬৪', nx, 217, 700, 64, '#12261f'); text('জেলা ঘুরেছি', nx, 294, 700, 64, '#12261f');
  text('তুমি কয়টা', 64, 1068, 800, 62, '#d9243b'); text('ঘুরেছো?', 64, 1143, 800, 62, '#d9243b');

  // same colours as the picking map, the owner's own ones included
  const css = getComputedStyle(document.documentElement), tone = (k, or) => css.getPropertyValue(k).trim() || or, land = tone('--paddy', '#a9cdb0'), been = tone('--picked', '#5da273');
  ctx.setTransform(MAP.k, 0, 0, MAP.k, MAP.x, MAP.y); ctx.lineWidth = 1.4; ctx.strokeStyle = '#dfebe4';
  for (const on of [false, true]) for (const d of SHAPES) if (ids.has(d.id) === on) {
    ctx.fillStyle = on ? been : land; ctx.fill(d.path); ctx.stroke(d.path);
  }
  // names of the coloured districts, biggest first; one that would run into another gets smaller, then is left out
  const taken = []; ctx.textAlign = 'center'; ctx.fillStyle = '#0c2216';
  for (const d of SHAPES.filter((q) => ids.has(q.id)).sort((a, b) => b.area - a.area)) for (const size of [18, 15, 12]) {
    font(800, size); const w = ctx.measureText(d.bn).width + 6, h = size + 3;
    const spot = [[0, 0], [0, -10], [0, 10], [-8, 0], [8, 0], [0, -20], [0, 20], [-12, -10], [12, -10], [-12, 10], [12, 10]].map(([x, y]) => [d.at[0] + x, d.at[1] + y])
      .find(([x, y]) => x + w / 2 < 632 && inside(...unpx(x, y))?.id === d.id && !taken.some((b) => Math.abs(b[0] - x) < (b[2] + w) / 2 && Math.abs(b[1] - y) < (b[3] + h) / 2));
    if (!spot) continue;
    taken.push([...spot, w, h]); ctx.fillText(d.bn, spot[0], spot[1] + size * 0.3); break;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0f3d2e'; ctx.fillRect(0, H - 112, W, 112);
  ctx.save(); ctx.translate(64, H - 85); ctx.scale(0.15, 0.15); ctx.translate(-52, -60); // the logo mark
  ctx.lineWidth = 30; ctx.lineCap = 'round'; ctx.strokeStyle = '#ffc933'; ctx.setLineDash([46, 50]); ctx.lineDashOffset = -62; ctx.stroke(new Path2D('M106 158C58 300 118 452 312 414'));
  for (const [f, p] of [['#fff', 'M72 148a34 34 0 1 0 68 0a34 34 0 1 0-68 0'], ['#e0283f', 'M314 404C314 404 186 292 186 200A128 128 0 0 1 442 200C442 292 314 404 314 404Z'], ['#fff', 'M236 200a78 78 0 1 0 156 0a78 78 0 1 0-156 0'], ['#0f3d2e', 'M290 161V239a8 8 0 0 0 12.2 6.8L365 206.8a8 8 0 0 0 0-13.6L302.2 154.2a8 8 0 0 0-12.2 6.8Z']]) { ctx.fillStyle = f; ctx.fill(new Path2D(p)); }
  ctx.restore();
  text('পথচিত্র', 140, H - 38, 800, 50, '#fff'); text(SITE, W - 64, H - 46, 600, 29, '#fff', 'right');
}

/** sheet(file): can this device hand the file to other apps; ios: its share menu is the only way into the gallery. */
export function setupCard({ state, ios, sheet, onopen }) {
  const box = $('card'), cv = $('cardview'), ctx = cv.getContext('2d'); cv.width = W; cv.height = H;
  let mine = { add: [], off: [] }, file = null, turn = 0;
  try { const s = JSON.parse(localStorage.getItem(KEY)), ok = (a) => (Array.isArray(a) ? a.filter((i) => SHAPES.some((d) => d.id === i)) : []); mine = { add: ok(s?.add), off: ok(s?.off) }; } catch { /* unreadable or blocked storage */ }
  const route = () => new Set(state.stops.map((s) => s.d).filter(Boolean));
  const picked = () => { const s = route(); mine.add.forEach((i) => s.add(i)); mine.off.forEach((i) => s.delete(i)); return s; };

  const chips = new Map([...SHAPES].sort((a, b) => a.bn.localeCompare(b.bn, 'bn')).map((d) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = d.bn;
    b.onclick = () => {
      const on = picked().has(d.id), drop = (a) => a.filter((i) => i !== d.id);
      mine = { add: drop(mine.add), off: drop(mine.off) };
      if (on && route().has(d.id)) mine.off.push(d.id); else if (!on && !route().has(d.id)) mine.add.push(d.id);
      try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch { /* storage blocked */ }
      show();
    };
    return [d.id, b];
  }));
  $('cardpick').append(...chips.values());

  const png = () => new Promise((r) => { cv.toBlob((b) => r(b && new File([b], 'pothchitro-64.png', { type: 'image/png' })), 'image/png'); });
  async function show() {
    const ids = picked(), me = ++turn; file = null;
    for (const [id, b] of chips) b.setAttribute('aria-pressed', String(ids.has(id)));
    $('cardn').textContent = `${bn(ids.size)}টা`;
    $('cardmsg').textContent = ids.size ? '' : 'একটা জেলা বাছলেই কার্ড তৈরি হবে।';
    drawCard(ctx, ids, state.name); cv.setAttribute('aria-label', `${whose(state.name)}: ৬৪ জেলার মধ্যে ${bn(ids.size)}টা ঘোরা`);
    $('cardsave').disabled = $('cardshare').disabled = !ids.size;
    const f = await png(); if (me !== turn) return; // ready before the tap, because browsers open the share menu only right after it
    file = f; const menu = !!f && sheet(f);
    $('cardsave').textContent = ios && menu ? 'সেভ বা শেয়ার করো' : 'কার্ড সেভ করো'; $('cardshare').hidden = ios || !menu;
  }
  function download(f) { const a = document.createElement('a'), url = URL.createObjectURL(f); a.href = url; a.download = f.name; box.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); $('cardmsg').textContent = 'কার্ড সেভ হয়ে গেছে!'; }
  async function share(f) {
    try { await navigator.share({ files: [f] }); }
    catch (e) { if (e.name !== 'AbortError') download(f); }
  }
  $('cardsave').onclick = async () => { const f = file ?? await png(); if (f) ios && sheet(f) ? share(f) : download(f); };
  $('cardshare').onclick = async () => { const f = file ?? await png(); if (f) share(f); };
  $('cardopen').onclick = async () => {
    onopen(); const r = route(); mine.off = mine.off.filter((i) => r.has(i));
    await Promise.all([600, 700, 800].map((w) => document.fonts.load(`${w} 40px "Anek Bangla"`, 'কখ'))).catch(() => {});
    show(); if (box.showModal) box.showModal(); else box.setAttribute('open', '');
    document.documentElement.classList.add('still'); box.scrollTop = 0;
  };
  const shut = () => { if (box.close) box.close(); else box.removeAttribute('open'); document.documentElement.classList.remove('still'); };
  $('cardclose').onclick = shut; box.addEventListener('close', () => document.documentElement.classList.remove('still'));
  box.addEventListener('click', (e) => { if (e.target === box) shut(); });
}
