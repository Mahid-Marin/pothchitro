// Small 3D vehicles, drawn with canvas polygons so they turn with the route.
// Model space: x forward, y left, z up, roughly in metres.
const ELEV = (38 * Math.PI) / 180, SE = Math.sin(ELEV), CE = Math.cos(ELEV);
const VIEW = [0, -CE, SE];
const LIGHT = (() => { const v = [-0.35, -0.8, 0.95], l = Math.hypot(...v); return v.map((q) => q / l); })();
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mean = (p) => [0, 1, 2].map((k) => p.reduce((s, v) => s + v[k], 0) / p.length);
const GLASS = '#1d2c39';

function normal(p, ref) { // outward from ref
  const n = [0, 0, 0];
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); });
  const l = Math.hypot(...n) || 1, s = dot(n, sub(mean(p), ref)) < 0 ? -1 : 1;
  return n.map((v) => (v * s) / l);
}
const part = (order, faces, ref) => {
  const c = ref || mean(faces.flatMap((f) => f.p));
  return { order, c, faces: faces.map((f) => ({ ...f, n: normal(f.p, f.ref || c) })) };
};
const disc = (cx, cz, r, n = 18) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * 6.2832), cz + r * Math.sin((i / n) * 6.2832)]);
const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const wheel = (x, r) => [{ s: disc(x, r, r * 1.16), c: '#0c0f12' }, { s: disc(x, r, r), c: '#23282d' }, { s: disc(x, r, r * 0.55), c: '#c5ccd2' }, { s: disc(x, r, r * 0.2), c: '#59626a' }];

/** A side outline [x,z][] pulled across the width. edge(i) colours and decorates the strip after point i. */
function extrude(order, prof, w, side, decals, edge) {
  const h = w / 2, at = (y) => (q) => [q[0], y, q[1]];
  const faces = [1, -1].map((s) => ({ p: prof.map(at(s * h)), c: side, d: decals.map((d) => ({ p: d.s.map(at(s * h)), c: d.c })) }));
  prof.forEach((a, i) => {
    const b = prof[(i + 1) % prof.length], e = edge(i) || {};
    const on = (v, k) => [a[0] + (b[0] - a[0]) * k, v * h, a[1] + (b[1] - a[1]) * k]; // v across -1..1, k along the strip
    faces.push({ p: [on(-1, 0), on(1, 0), on(1, 1), on(-1, 1)], c: e.c || side, d: (e.d || []).map(([v0, v1, k0, k1, c]) => ({ p: [on(v0, k0), on(v1, k0), on(v1, k1), on(v0, k1)], c })) });
  });
  return part(order, faces);
}
/** A plan outline [x,y][] pulled upwards; top scales the upper outline. */
function prism(order, plan, z0, z1, side, top, k = 1, decals = []) {
  const a = plan.map(([x, y]) => [x, y, z0]), b = plan.map(([x, y]) => [x * k, y * k, z1]);
  const faces = plan.map((_, i) => {
    const j = (i + 1) % plan.length, on = (u, v) => [0, 1, 2].map((q) => (a[i][q] * (1 - u) + a[j][q] * u) * (1 - v) + (b[i][q] * (1 - u) + b[j][q] * u) * v);
    return { p: [a[i], a[j], b[j], b[i]], c: side, d: decals.map(([u0, u1, v0, v1, c]) => ({ p: [on(u0, v0), on(u1, v0), on(u1, v1), on(u0, v1)], c })) };
  });
  return part(order, [...faces, { p: b, c: top || side }]);
}
const box = (order, x0, x1, w, z0, z1, side, top, decals) => prism(order, [[x0, -w / 2], [x1, -w / 2], [x1, w / 2], [x0, w / 2]], z0, z1, side, top, 1, decals);
const shift = (p, dx, dy = 0, dz = 0) => { const m = (v) => [v[0] + dx, v[1] + dy, v[2] + dz]; return { ...p, c: m(p.c), faces: p.faces.map((f) => ({ ...f, p: f.p.map(m), d: f.d?.map((d) => ({ ...d, p: d.p.map(m) })) })) }; };

const MODELS = {
  bus() {
    const win = [-4.75, -3.2, -1.65, -0.1, 1.45].map((x) => ({ s: rect(x, x + 1.35, 1.95, 3.05), c: GLASS }));
    const shine = [-4.75, -1.65, 1.45].map((x) => ({ s: [[x + 0.15, 1.95], [x + 0.5, 1.95], [x + 1.0, 3.05], [x + 0.65, 3.05]], c: '#4d6678' }));
    return { len: 12, parts: [
      extrude(0, [[-5.6, 0.55], [5.5, 0.55], [5.75, 1.5], [5.5, 3.3], [5.15, 3.65], [-5.3, 3.65], [-5.6, 3.3]], 2.9, '#d8202f', [
        { s: rect(-5.6, 5.6, 1.35, 1.62), c: '#ffffff' }, { s: rect(-5.6, 5.6, 0.95, 1.08), c: '#ffc933' }, ...win, ...shine,
        { s: rect(3.15, 4.35, 0.75, 3.05), c: GLASS }, { s: rect(3.72, 3.8, 0.75, 3.05), c: '#d8202f' }, { s: rect(4.6, 5.35, 1.85, 3.05), c: GLASS }, ...wheel(-3.5, 0.62), ...wheel(2.45, 0.62)],
      (i) => [{ c: '#333' }, { c: '#d8202f', d: [[-0.92, -0.55, 0.35, 0.72, '#fff3c4'], [0.55, 0.92, 0.35, 0.72, '#fff3c4'], [-0.4, 0.4, 0.3, 0.62, '#2a2f35']] }, { c: '#d8202f', d: [[-0.9, 0.9, 0.12, 0.86, GLASS], [-0.6, -0.25, 0.12, 0.86, '#48606f'], [-0.7, 0.7, 0.89, 0.99, '#ffd34d']] }, { c: '#f5f6f7' }, { c: '#fbfbfb' }, { c: '#f5f6f7' }, { c: '#c21c2a', d: [[-0.8, 0.8, 0.1, 0.42, GLASS], [-0.92, -0.7, 0.62, 0.85, '#ff7a5c'], [0.7, 0.92, 0.62, 0.85, '#ff7a5c']] }][i]),
      box(1, -3.4, -0.6, 1.7, 3.65, 4.0, '#dfe3e6', '#eef0f2'), box(1, 1.2, 2.6, 1.4, 3.65, 3.9, '#dfe3e6', '#eef0f2'),
    ] };
  },
  car() {
    const P = '#f3f5f7', cab = (() => {
      const lo = [[-1.75, -0.86], [1.05, -0.86], [1.05, 0.86], [-1.75, 0.86]], hi = [[-1.2, -0.68], [0.25, -0.68], [0.25, 0.68], [-1.2, 0.68]], z0 = 0.98, z1 = 1.62;
      const f = lo.map((a, i) => { const j = (i + 1) % 4, A = [...a, z0], B = [...lo[j], z0], C = [...hi[j], z1], D = [...hi[i], z1]; const on = (u, v) => [0, 1, 2].map((q) => (A[q] * (1 - u) + B[q] * u) * (1 - v) + (D[q] * (1 - u) + C[q] * u) * v);
        const g = i % 2 ? [[0.07, 0.93]] : [[0.07, 0.47], [0.53, 0.93]]; return { p: [A, B, C, D], c: P, d: g.map(([u0, u1]) => ({ p: [on(u0, 0.06), on(u1, 0.06), on(u1, 0.9), on(u0, 0.9)], c: GLASS })) }; });
      return part(1, [...f, { p: hi.map((q) => [...q, z1]), c: '#ffffff' }]);
    })();
    return { len: 4.6, size: 0.8, parts: [extrude(0, [[-2.25, 0.32], [2.2, 0.32], [2.3, 0.62], [2.1, 0.88], [1.0, 1.02], [-1.75, 1.04], [-2.25, 0.96]], 1.86, P,
      [{ s: rect(-2.2, 2.2, 0.32, 0.42), c: '#3a4249' }, { s: rect(-0.42, -0.38, 0.45, 0.98), c: '#aeb6bd' }, { s: rect(-0.8, -0.55, 0.8, 0.85), c: '#8b949c' }, ...wheel(-1.4, 0.36), ...wheel(1.4, 0.36)],
      (i) => [{ c: '#333' }, { d: [[-0.6, 0.6, 0.1, 0.8, '#2a3239']] }, { d: [[-0.95, -0.55, 0.05, 0.75, '#fff3c4'], [0.55, 0.95, 0.05, 0.75, '#fff3c4']] }, {}, {}, {}, { d: [[-0.95, -0.55, 0.1, 0.45, '#e5344a'], [0.55, 0.95, 0.1, 0.45, '#e5344a']] }][i]), cab] };
  },
  train() {
    const G = '#0e7a50', coach = (x) => extrude(0, [[x - 4.4, 0.6], [x + 4.4, 0.6], [x + 4.4, 3.1], [x + 4.1, 3.6], [x - 4.1, 3.6], [x - 4.4, 3.1]], 2.8, G,
      [{ s: rect(x - 4.4, x + 4.4, 1.35, 1.6), c: '#ffd34d' }, ...[-3.7, -2.35, -1, 0.35, 1.7].map((q) => ({ s: rect(x + q, x + q + 1.05, 1.95, 2.9), c: GLASS })), { s: rect(x + 3.1, x + 3.9, 0.75, 2.9), c: '#eef1f3' }, ...[-3.3, -2.2, 2.2, 3.3].flatMap((q) => wheel(x + q, 0.45))],
      (i) => [{ c: '#333' }, { c: '#0a5c3c' }, { c: '#e9ecee' }, { c: '#f5f6f7' }, { c: '#e9ecee' }, { c: '#0a5c3c', d: [[-0.3, 0.3, 0.1, 0.9, '#1a252d']] }][i]);
    return { len: 21, size: 1.5, parts: [coach(-6.6), extrude(0, [[-1.8, 0.6], [9.2, 0.6], [9.5, 1.3], [8.7, 2.7], [7.6, 3.5], [6.8, 3.7], [-1.5, 3.7], [-1.8, 3.2]], 2.85, G,
      [{ s: rect(-1.8, 9.3, 1.3, 1.6), c: '#ffd34d' }, { s: [[6.6, 2.1], [8.55, 2.1], [7.7, 3.05], [6.6, 3.05]], c: GLASS }, ...[-1, 0.5, 2, 3.5].map((q) => ({ s: rect(q, q + 1.1, 2.05, 2.95), c: '#0a5237' })), ...[-0.7, 0.6, 5.8, 7.1].flatMap((q) => wheel(q, 0.5))],
      (i) => [{ c: '#333' }, { c: '#d8202f', d: [[-0.85, -0.5, 0.35, 0.95, '#fff3c4'], [0.5, 0.85, 0.35, 0.95, '#fff3c4']] }, { c: '#ffd34d' }, { c: G, d: [[-0.85, 0.85, 0.02, 0.92, GLASS], [-0.5, -0.15, 0.02, 0.92, '#48606f']] }, { c: '#e9ecee' }, { c: '#f5f6f7' }, { c: '#e9ecee' }, { c: '#0a5c3c' }][i]),
      box(1, 0.5, 4.5, 1.5, 3.7, 4.0, '#c9cfd4', '#dde1e4')] };
  },
  launch() {
    const plan = (l, w) => [[-l, -w * 0.9], [l * 0.35, -w], [l * 0.75, -w * 0.62], [l, 0], [l * 0.75, w * 0.62], [l * 0.35, w], [-l, w * 0.9]];
    const win = (n, v0, v1) => Array.from({ length: n }, (_, i) => [(i + 0.2) / n, (i + 0.8) / n, v0, v1, GLASS]);
    return { len: 15, size: 1.15, parts: [
      prism(0, plan(7, 2.1), 0, 0.75, '#b3202e', '#b3202e'), prism(1, plan(7.25, 2.25), 0.75, 1.7, '#f4f6f7', '#d9c7a5'),
      box(2, -6.2, 3.4, 3.6, 1.7, 3.0, '#ffffff', '#e8ecee', win(9, 0.28, 0.78)), box(3, -5.8, 2.6, 3.3, 3.15, 4.35, '#ffffff', '#e8ecee', win(8, 0.25, 0.75)),
      box(4, 0.4, 2.5, 2.4, 4.4, 5.4, '#ffffff', '#1b6fb3', win(3, 0.3, 0.85)), box(4, -4, -2.6, 1.1, 4.4, 6.0, '#d8202f', '#26292c', [[0, 1, 0.62, 0.8, '#ffffff']]),
    ] };
  },
  bike() {
    const tyre = (x) => extrude(0, disc(x, 0.42, 0.42, 16), 0.2, '#1b1f23', [{ s: disc(x, 0.42, 0.27), c: '#c5ccd2' }, { s: disc(x, 0.42, 0.21), c: '#2a3036' }, { s: disc(x, 0.42, 0.07), c: '#c5ccd2' }], () => ({ c: '#15181b' }));
    return { len: 2.2, size: 0.72, parts: [tyre(-0.85), tyre(0.85),
      extrude(1, [[-0.6, 0.45], [0.45, 0.4], [0.75, 0.95], [0.45, 1.12], [-0.2, 0.98], [-0.95, 1.05], [-1.0, 0.92]], 0.36, '#d8202f', [{ s: [[-0.4, 0.45], [0.3, 0.45], [0.35, 0.75], [-0.35, 0.75]], c: '#5b646c' }], (i) => (i === 4 ? { c: '#17191c' } : i === 1 ? { c: '#d8202f', d: [[-0.7, 0.7, 0.55, 0.95, '#fff3c4']] } : {})),
      box(2, 0.42, 0.5, 0.95, 1.1, 1.17, '#1b1f23'),
      extrude(3, [[-0.5, 1.0], [-0.1, 1.0], [0.22, 1.62], [-0.12, 1.78], [-0.42, 1.6]], 0.56, '#1f5fa8', [{ s: [[-0.05, 1.5], [0.12, 1.55], [0.55, 1.2], [0.45, 1.1]], c: '#174a85' }], () => ({})),
      ball(4, 0.08, 0, 1.98, 0.27, (a) => (a > 0.1 ? GLASS : '#ffffff'))] };
  },
  plane() {
    const st = [[-7.4, 0.12, 1.75], [-6, 0.5, 1.6], [-4, 0.86, 1.35], [-2, 0.98, 1.25], [4.6, 0.98, 1.25], [5.9, 0.82, 1.18], [6.8, 0.5, 1.08], [7.25, 0.1, 1.0]], N = 18, faces = [];
    const at = (s, k) => { const a = (k / N) * 6.2832; return [s[0], s[1] * Math.cos(a), s[2] + s[1] * Math.sin(a)]; };
    for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < N; k++) {
      const p = [at(st[i], k), at(st[i], k + 1), at(st[i + 1], k + 1), at(st[i + 1], k)], a = ((k + 0.5) / N) * 6.2832, side = Math.abs(Math.cos(a)) > 0.93 && Math.sin(a) > 0;
      const f = { p, c: i === 5 && Math.sin(a) > 0.4 && Math.sin(a) < 0.95 ? GLASS : '#ffffff', ref: [p[0][0] / 2 + p[2][0] / 2, 0, (st[i][2] + st[i + 1][2]) / 2], d: [] };
      if (i === 3 && side) for (let w = 0; w < 11; w++) { const x = (t, v) => p[0].map((_, q) => { const l = p[0][q] * (1 - v) + p[1][q] * v, r = p[3][q] * (1 - v) + p[2][q] * v; return l * (1 - t) + r * t; }); f.d.push({ p: [x((w + 0.3) / 11, 0.2), x((w + 0.7) / 11, 0.2), x((w + 0.7) / 11, 0.85), x((w + 0.3) / 11, 0.85)], c: '#2b3e4e' }); }
      faces.push(f);
    }
    const slab = (o, plan, z, t, c, dz = 0) => part(o, [{ p: plan.map(([x, y]) => [x, y, z + t + Math.abs(y) * dz]), c, ref: [0, 0, -50] }]);
    const both = (plan, f) => [plan, plan.map(([x, y]) => [x, -y])].map(f);
    return { len: 14.6, size: 1.25, air: true, parts: [
      ...[-1, 1].map((s) => shift(extrude(0, [[0.1, -0.35], [2.0, -0.42], [2.2, 0], [2.0, 0.42], [0.1, 0.35]], 0.8, '#d5dade', [], (i) => (i === 1 || i === 2 ? { c: '#39434c' } : {})), 0.4, s * 2.9, 0.55)),
      ...both([[2.4, 0.7], [-1.9, 7.4], [-2.9, 7.4], [-1.3, 0.7]], (p) => slab(1, p, 0.85, 0, '#e4e8eb', 0.09)),
      ...both([[-1.95, 7.0], [-1.9, 7.4], [-2.9, 7.4], [-2.75, 7.0]], (p) => slab(2, p, 0.86, 0, '#d8202f', 0.09)),
      part(3, faces),
      ...both([[-5.4, 0.3], [-7.0, 2.7], [-7.7, 2.7], [-7.0, 0.3]], (p) => slab(4, p, 1.7, 0, '#e4e8eb', 0.05)),
      extrude(5, [[-4.6, 2.05], [-6.5, 4.5], [-7.5, 4.5], [-7.0, 1.9]], 0.16, '#0b7a55', [{ s: disc(-6.45, 3.45, 0.42), c: '#f0344b' }], () => ({ c: '#0b7a55' })),
    ] };
  },
};
function ball(order, x, y, z, r, color) {
  const f = [], A = 14, B = 7, at = (i, j) => { const a = (i / A) * 6.2832, b = -1.5708 + (j / B) * 3.1416; return [x + r * Math.cos(b) * Math.cos(a), y + r * Math.cos(b) * Math.sin(a), z + r * Math.sin(b)]; };
  for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) f.push({ p: [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], c: j > 1 && j < 5 ? color(Math.cos(((i + 0.5) / A) * 6.2832) - 0.5) : '#ffffff', ref: [x, y, z] });
  return part(order, f, [x, y, z]);
}

const cache = new Map(), rgb = new Map();
const model = (m) => { const k = MODELS[m] ? m : 'car'; if (!cache.has(k)) cache.set(k, MODELS[k]()); return cache.get(k); };
function shade(hex, k) {
  if (!rgb.has(hex)) { const h = hex.length === 4 ? '#' + [...hex.slice(1)].map((q) => q + q).join('') : hex, n = parseInt(h.slice(1), 16); rgb.set(hex, [n >> 16, (n >> 8) & 255, n & 255]); }
  const c = rgb.get(hex); // shadows lean blue, highlights go to white
  return `rgb(${c.map((v, i) => Math.round(Math.min(255, v * Math.min(k, 1) * (k < 1 ? [0.96, 0.99, 1.05][i] : 1) + Math.max(0, k - 1) * 150))).join()})`;
}

/** Draws at (x,y); (dx,dy) is the direction of travel on screen, len the length in pixels of a 12 m bus. */
export function drawVehicle(ctx, mode, x, y, dx, dy, len, ground) {
  const m = model(mode), s = (len * (m.size || 1)) / m.len;
  const gy = -dy / SE, L = Math.hypot(dx, gy) || 1, c = dx / L, q = gy / L;
  const turn = (p) => [p[0] * c - p[1] * q, p[0] * q + p[1] * c, p[2]];
  const put = (p) => { const r = turn(p); return [x + r[0] * s, y - (r[1] * SE + r[2] * CE) * s]; };
  const trace = (ps) => { ctx.beginPath(); ps.forEach((p, i) => { const v = put(p); i ? ctx.lineTo(v[0], v[1]) : ctx.moveTo(v[0], v[1]); }); ctx.closePath(); };
  ctx.save(); ctx.lineJoin = 'round';
  // soft shadow: under the wheels, or on the ground far below a plane
  const [ox, oy] = m.air && ground ? [ground[0] - x, ground[1] - y] : [0, 0];
  ctx.save(); ctx.translate(ox + s * 0.35, oy + s * 0.15); ctx.fillStyle = `rgba(0,0,0,${m.air ? 0.09 : 0.13})`;
  for (const g of [1.5, 1.32, 1.16, 1.04]) {
    const w = (m.air ? 1.3 : mode === 'bike' ? 0.35 : mode === 'car' ? 1 : mode === 'launch' ? 2.3 : 1.55), l = m.len / 2, e = (g - 1) * w * 1.1;
    trace([[-l - e, -w - e, 0], [l + e, -w - e, 0], [l + e, w + e, 0], [-l - e, w + e, 0]]); ctx.fill();
    if (m.air) { trace([[2.4 + e, 0, 0], [-2 + e, 7.4 + e, 0], [-3 - e, 7.4 + e, 0], [-1.3 - e, 0, 0], [-3 - e, -7.4 - e, 0], [-2 + e, -7.4 - e, 0]]); ctx.fill(); }
  }
  ctx.restore();
  const depth = (p) => { const r = turn(p); return dot(r, VIEW); };
  for (const p of [...m.parts].sort((a, b) => a.order - b.order || depth(a.c) - depth(b.c))) for (const f of p.faces) {
    const n = turn(f.n); if (dot(n, VIEW) <= 0.001) continue;
    const k = 0.60 + 0.52 * Math.max(0, dot(n, LIGHT));
    trace(f.p); ctx.fillStyle = ctx.strokeStyle = shade(f.c, k); ctx.lineWidth = Math.max(0.6, s * 0.05); ctx.fill(); ctx.stroke();
    for (const d of f.d || []) { trace(d.p); ctx.fillStyle = shade(d.c, d.c === '#fff3c4' ? 1.1 : k + 0.08); ctx.fill(); }
  }
  ctx.restore();
}
