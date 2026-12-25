// Soundtrack, rendered to one AudioBuffer that both the preview and the export use.
const RATE = 48000;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function noise(ac) {
  const b = ac.createBuffer(1, RATE * 2, RATE), d = b.getChannelData(0);
  let s = 1234567;
  for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
  return b;
}

function pluck(ac, to, t, midi, vol, len = 0.7, pan = 0) {
  const g = ac.createGain(), p = ac.createStereoPanner(), f = ac.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(700, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0004, t + len);
  p.pan.value = pan; f.connect(g).connect(p).connect(to);
  for (const [type, k, v] of [['triangle', 1, 1], ['sine', 2, 0.35], ['sine', 3.01, 0.12]]) {
    const o = ac.createOscillator(), a = ac.createGain(); o.type = type; o.frequency.value = hz(midi) * k; a.gain.value = v;
    o.connect(a).connect(f); o.start(t); o.stop(t + len + 0.05);
  }
}

function whoosh(ac, to, buf, t, dur, vol, hi) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.9;
  f.frequency.setValueAtTime(220, t); f.frequency.exponentialRampToValueAtTime(hi, t + dur * 0.55); f.frequency.exponentialRampToValueAtTime(260, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(to); s.start(t); s.stop(t + dur + 0.02);
}

function thump(ac, to, t, vol) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.3); o.connect(g).connect(to); o.start(t); o.stop(t + 0.32);
}

function music(ac, to, dur, buf) {
  
  const chords = [[50, 57, 62, 66, 69], [47, 54, 59, 62, 66], [43, 50, 59, 62, 67], [45, 52, 57, 61, 64]]; // D  Bm  G  A
  const arp = [0, 2, 3, 4, 3, 2, 4, 3];
  for (let b = 0; b * bar < dur; b++) {
    const c = chords[b % 4], t = b * bar;
    for (const m of c.slice(1, 4)) { // pad
      const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = (m % 5) * 3 - 6; f.type = 'lowpass'; f.frequency.value = 620;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.028, t + bar * 0.4); g.gain.linearRampToValueAtTime(0.0001, t + bar * 1.12);
      o.connect(f).connect(g).connect(to); o.start(t); o.stop(t + bar * 1.15);
    }
    for (let i = 0; i < 8; i++) {
      const s = t + (i * beat) / 2; if (s > dur) break;
      pluck(ac, to, s, c[arp[i]] + 12, i % 4 ? 0.085 : 0.12, 0.55, i % 2 ? 0.35 : -0.35);
      if (b > 0) { // soft shaker
        const n = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
        n.buffer = buf; f.type = 'highpass'; f.frequency.value = 7500; g.gain.setValueAtTime(i % 2 ? 0.03 : 0.014, s); g.gain.exponentialRampToValueAtTime(0.0002, s + 0.06);
        n.connect(f).connect(g).connect(to); n.start(s, (i * 0.13) % 1); n.stop(s + 0.07);
      }
    }
    if (b > 0) for (const i of [0, 1.5, 2]) thump(ac, to, t + i * beat, 0.26);
    pluck(ac, to, t, c[0], 0.22, 1.5);
  }
}

// The tune is a four-bar loop, so it is rendered once per visit and repeated for any length of film.
const beat = 60 / 104, bar = beat * 4, LOOP = bar * 4;
let loop = null;
function musicLoop() {
  return (loop ??= (async () => {
    const n = Math.round(LOOP * RATE), ac = new OfflineAudioContext(2, n * 2, RATE);
    music(ac, ac.destination, LOOP * 2, noise(ac));
    const two = await ac.startRendering(), one = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: RATE });
    for (const c of [0, 1]) one.copyToChannel(two.getChannelData(c).subarray(n), c); // second pass, with the tails of the first
    return one;
  })());
}

/** mode: 'music' | 'sfx' | 'own' | 'none'; own is a decoded AudioBuffer. */
export async function soundtrack(film, mode, own) {
  if (mode === 'none') return null;
  const ac = new OfflineAudioContext(2, Math.ceil(film.duration * RATE), RATE), buf = noise(ac);
  const master = ac.createDynamicsCompressor(); master.threshold.value = -12; master.ratio.value = 4; master.connect(ac.destination);
  const bed = ac.createGain(), fx = ac.createGain(), end = film.duration;
  bed.connect(master); fx.connect(master); fx.gain.value = mode === 'own' ? 0.55 : 1;
  bed.gain.setValueAtTime(0, 0); bed.gain.linearRampToValueAtTime(1, 0.15); bed.gain.setValueAtTime(1, end - 1.8); bed.gain.linearRampToValueAtTime(0, end - 0.05);
  if (mode === 'music') { const s = ac.createBufferSource(); s.buffer = await musicLoop(); s.loop = true; s.connect(bed); s.start(0); }
  if (mode === 'own' && own) { const s = ac.createBufferSource(); s.buffer = own; s.loop = own.duration < end; s.connect(bed); s.start(0); }
  const scale = [74, 76, 78, 81, 83, 86, 88, 90];
  for (const e of film.events) {
    if (e.type === 'go') whoosh(ac, fx, buf, e.t, e.dur, 0.2, e.mode === 'plane' ? 2600 : 1500);
    if (e.type === 'dive' || e.type === 'rise') whoosh(ac, fx, buf, e.t, 1.9, 0.34, 1900);
    if (e.type === 'arrive') { const m = scale[e.i % scale.length]; pluck(ac, fx, e.t, m, 0.2, 0.9); pluck(ac, fx, e.t + 0.07, m + 7, 0.1, 0.8); thump(ac, fx, e.t, 0.3); }
    if (e.type === 'final') [62, 69, 74, 78, 81, 86].forEach((m, i) => pluck(ac, fx, e.t + i * 0.06, m, 0.16, 2));
  }
  return ac.startRendering();
}
