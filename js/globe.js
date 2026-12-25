// WebGL2 satellite globe. Knows nothing about trips: give it a camera, it draws a frame.

export const RAD = Math.PI / 180;
export const EARTH_KM = 6371;
// Half of the shorter screen side covers this tangent, so a camera frames the
// same ground in portrait, square and landscape.
const HALF = 0.19;

export const spanToDist = (km) => km / (2 * HALF * EARTH_KM);

export function toXYZ(lon, lat, r = 1) {
  const a = lon * RAD, b = lat * RAD, c = Math.cos(b);
  return [r * c * Math.sin(a), r * Math.sin(b), r * c * Math.cos(a)];
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };

/** cam: {lon, lat, d, pitch, bearing, sx, sy}; angles in degrees, d in earth radii. */
export function makeView(cam, W, H) {
  const T = toXYZ(cam.lon, cam.lat);
  const lo = cam.lon * RAD, la = cam.lat * RAD, b = cam.bearing * RAD, p = cam.pitch * RAD;
  const E = [Math.cos(lo), 0, -Math.sin(lo)];
  const N = [-Math.sin(la) * Math.sin(lo), Math.cos(la), -Math.sin(la) * Math.cos(lo)];
  const F = N.map((v, i) => v * Math.cos(b) + E[i] * Math.sin(b));
  const X = E.map((v, i) => v * Math.cos(b) - N[i] * Math.sin(b));
  const Z = T.map((v, i) => v * Math.cos(p) - F[i] * Math.sin(p));
  const Y = cross(Z, X);
  const eye = T.map((v, i) => v + Z[i] * cam.d);
  const m = Math.min(W, H), kx = m / W / HALF, ky = m / H / HALF;
  const sx = cam.sx || 0, sy = cam.sy || 0;
  const project = (P) => {
    const v = [P[0] - eye[0], P[1] - eye[1], P[2] - eye[2]];
    const w = -dot(v, Z);
    if (w < 1e-6) return null;
    const x = (dot(v, X) * kx) / w + sx, y = (dot(v, Y) * ky) / w + sy;
    return [((x + 1) / 2) * W, ((1 - y) / 2) * H];
  };
  // A raised or surface point is visible unless the sphere sits between it and the eye.
  const visible = (P) => {
    const v = [P[0] - eye[0], P[1] - eye[1], P[2] - eye[2]];
    const L = Math.hypot(...v), u = v.map((q) => q / L);
    const t = -dot(eye, u);
    if (t > L) return true;
    return dot(eye, eye) - t * t > 0.9999 || t < 0;
  };
  return { X, Y, Z, eye, kx, ky, sx, sy, project, visible, W, H };
}

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec2 ll;
uniform mat4 M; out highp vec2 vll; out vec3 vn;
void main(){ vll=ll; vn=p; gl_Position=M*vec4(p,1.); }`;

const GRADE = `
vec3 grade(vec3 c,int style){
  float l=dot(c,vec3(.3,.59,.11));
  if(style==1){ // night
    vec3 n=mix(vec3(.010,.022,.055),vec3(.24,.46,.66),smoothstep(.02,.75,l));
    return mix(n,c*vec3(.35,.5,.8),.22);
  }
  if(style==2){ // golden hour
    c=mix(vec3(l),c,1.05); c=pow(c,vec3(.86,.96,1.12));
    return c*vec3(1.16,.98,.76)+vec3(.035,.012,.0);
  }
  c=mix(vec3(l),c,1.16);
  return pow(c,vec3(.90))*1.06;
}`;

const FS = `#version 300 es
precision highp float; precision highp sampler2D;
in highp vec2 vll; in vec3 vn; out vec4 o;
uniform sampler2D tW,tR,tD; uniform vec4 bR,bD; uniform float space,time; uniform vec3 eye,sun; uniform int style,pro; uniform float camD;
uniform sampler2D tM,tC; uniform vec4 bM; uniform vec3 tone;
${GRADE}
vec3 gradePro(vec3 c,int style){
  float l=dot(c,vec3(.3,.59,.11));
  if(style!=0){ c=grade(c,style); l=dot(c,vec3(.3,.59,.11)); return mix(vec3(l),c,.88); }
  c=mix(vec3(l),c,.80); c=pow(c,vec3(.80));
  c=c*c*(3.-2.*c)*.55+c*.52;                      // soft filmic S-curve
  return c*mix(vec3(.90,1.0,1.10),vec3(1.07,1.0,.92),smoothstep(.05,.55,l));
}
float h(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*ns(p); p=p*2.07+3.1; a*=.5; } return s; }
float inside(vec2 q,float e){ vec2 d=min(q,1.-q); return smoothstep(0.,e,min(d.x,d.y)); }
void main(){
  float la=clamp(vll.y,-1.4835,1.4835);
  vec2 uv=vec2(vll.x/6.283185307+.5,.5-asinh(tan(la))/6.283185307);
  vec3 c=texture(tW,uv).rgb;
  vec2 r=(uv-bR.xy)/(bR.zw-bR.xy), d=(uv-bD.xy)/(bD.zw-bD.xy);
  vec3 cr=texture(tR,r).rgb, cd=texture(tD,d).rgb;
  c=mix(c,cr,inside(r,.10));
  // Blue Marble stores deep lakes and abyssal plains as pure black, which reads as holes in the globe
  float mx=max(c.r,max(c.g,c.b)), sea=smoothstep(1.3,2.,c.b/(max(c.r,c.g)+.004));
  c=mix(c,vec3(.020,.075,.170),smoothstep(.090,.035,mx)*(1.-sea));
  c=mix(c,max(c,vec3(.012,.050,.135)),sea);
  if(pro==1){ vec2 m=(uv-bM.xy)/(bM.zw-bM.xy); vec3 cm=texture(tM,m).rgb; cm+=(cm-texture(tM,m,3.).rgb)*.45; c=mix(c,cm,inside(m,.12));
    cd+=(cd-texture(tD,d,3.).rgb)*.55; }
  c=mix(c,cd,inside(d,.10));
  c=max(c,0.); c=pro==1?gradePro(c,style):grade(c,style);
  vec3 n=normalize(vn), v=normalize(eye-vn);
  if(space>.001){
    float lit=smoothstep(pro==1?-.45:-.35,pro==1?.85:.75,dot(n,sun));
    if(pro==1){
      vec2 e=vec2(vll.x/6.283185307+.5+time*.0012,.5-vll.y/3.14159265);
      float cl=smoothstep(.10,.85,texture(tC,e).r), sh=smoothstep(.10,.85,texture(tC,e+vec2(.003,-.004),1.).r);
      c+=vec3(.55,.75,1.)*pow(max(dot(n,normalize(sun+v)),0.),45.)*sea*.35*space;
      c*=1.-.38*sh*space;
      c=mix(c,style==1?vec3(.22,.30,.44):vec3(.92,.95,.98),cl*.80*space);
    }
    c*=mix(1.,.26+.84*lit,space);
    float rim=pow(1.-max(dot(n,v),0.),2.6);
    vec3 rc=style==2?vec3(1.,.62,.34):vec3(.30,.60,1.);
    c+=rc*rim*space*(.25+.75*lit)*(pro==1?.60:.9);
  }
  if(pro==1&&space<1.){ // near the ground: drifting cloud wisps with shadows, and haze towards the horizon
    float low=1.-space; vec2 g=vec2(vll.x*cos(vll.y),vll.y)*62.; vec2 w=vec2(time*.035,time*.012);
    float a=fbm(vec3(g+w,1.7)), s2=fbm(vec3(g+w+vec2(-.22,.26),1.7));
    c*=1.-.22*smoothstep(.50,.90,s2)*low;
    c=mix(c,style==1?vec3(.16,.22,.32):vec3(.86,.89,.92),smoothstep(.50,.95,a)*.34*low);
    float f=smoothstep(1.25,3.6,length(eye-vn)/camD)*low;
    c=mix(c,style==1?vec3(.05,.09,.16):style==2?vec3(.62,.46,.32):vec3(.46,.56,.66),f*.55);
  }
  c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,tone.y)*tone.x*vec3(1.+.13*tone.z,1.,1.-.18*tone.z); // brightness, colour, warmth set by the owner
  o=vec4(max(c,0.),1.);
}`;

const VQ = `#version 300 es
out vec2 q; void main(){ q=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); gl_Position=vec4(q,0.,1.); }`;
const FQ = `#version 300 es
precision highp float; in vec2 q; out vec4 o;
uniform vec3 X,Y,Z,eye,sun; uniform vec4 k; uniform float space,time; uniform int style;
float h(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
void main(){
  vec3 rd=normalize(X*(q.x-k.z)/k.x+Y*(q.y-k.w)/k.y-Z);
  vec3 c=mix(vec3(.004,.007,.018),vec3(.016,.026,.066),.5+.5*q.y);
  for(int j=0;j<2;j++){ float s=j==0?90.:170.; vec3 g=rd*s,id=floor(g); float r=h(id);
    if(r>.985){ vec3 o3=vec3(h(id+1.),h(id+2.),h(id+3.))*.6+.2; float dd=length(fract(g)-o3);
      c+=vec3(.85,.92,1.)*smoothstep(.17,.0,dd)*(.35+.65*h(id+5.))*(.75+.25*sin(time*2.+r*900.)); } }
  float t=max(-dot(eye,rd),0.); vec3 cp=eye+rd*t; float b=length(cp); float a=max(b-1.,0.);
  float lit=.18+.82*smoothstep(-.5,.7,dot(normalize(cp),sun));
  vec3 g1=style==2?vec3(1.,.60,.32):vec3(.26,.56,1.);
  c+=g1*(exp(-a*26.)*.95+exp(-a*7.)*.26)*lit;
  c+=vec3(.9,.96,1.)*exp(-a*85.)*.5*lit;
  o=vec4(c,1.);
}`;

const VR = `#version 300 es
layout(location=0) in vec2 p; uniform mat4 M; uniform vec3 A,B,C,eye; uniform float R,hgt; out vec2 uv; out float front;
void main(){ float a=p.x*6.283185307; vec3 w=(A*sin(a)+B*cos(a))*R; uv=vec2(p.x,p.y); front=dot(normalize(w),normalize(eye));
  gl_Position=M*vec4(w+C*(p.y-.5)*hgt,1.); }`;
const FR = `#version 300 es
precision highp float; in vec2 uv; in float front; out vec4 o; uniform sampler2D t; uniform float phase,rep,alpha; uniform int side;
void main(){ if((side==0)==(front>0.)) discard; float a=texture(t,vec2(uv.x*rep+phase,1.-uv.y)).a;
  float f=side==0?.16:smoothstep(.0,.35,front); a*=f*alpha; o=vec4(vec3(1.)*a,a); }`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(t);
    gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n);
  }
  return { p, u };
}

export const STYLES = { satellite: 0, night: 1, golden: 2 };

// Phones throw the whole map away (it turns black) when it takes too much graphics memory, so the
// layers shrink on phones, and shrink again if that still happens. About 360, 210 and 100 MB.
const SCALES = [
  { dir: '' },
  { dir: 'phone/' },
  { dir: 'phone/', world: 0.66, region: 0.66, detail: 0.7, mid: 0.62 },
];
async function getBlob(url, onBytes) { // mobile networks drop requests now and then
  for (let i = 0; ; i++) {
    let got = 0;
    try {
      const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
      if (!onBytes || !r.body) return await r.blob();
      const parts = [], rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onBytes(value.length); }
      return new Blob(parts, { type: 'image/jpeg' });
    } catch (e) { onBytes?.(-got); if (i === 2) throw e; await new Promise((ok) => setTimeout(ok, 700 * (i + 1))); }
  }
}

export class Globe {
  constructor(level = 0) { this.tone = [1, 1, 0]; this.level = level; this.losses = 0; this.#init(); }

  /** True once the browser has dropped the map; every frame drawn after that is black. */
  get lost() { return this.gl.isContextLost(); }

  /** Builds the map again on a fresh canvas, one size lighter. Callers may share one recovery. */
  recover() {
    return this.recovering ??= (async () => {
      for (;;) {
        if (performance.now() - (this.lastLoss ?? 0) > 120000) this.losses = 0; // only repeated losses mean it cannot work
        this.lastLoss = performance.now();
        if (++this.losses > 6) throw new Error('map-lost');
        this.level = Math.min(SCALES.length - 1, this.level + 1);
        this.canvas.width = this.canvas.height = 1;
        try { this.#init(); await this.load(); await this.loadPro().catch(() => {}); if (!this.lost) return; } catch (e) { if (!this.lost && e.message !== 'webgl2') throw e; }
        await new Promise((ok) => setTimeout(ok, 500));
      }
    })().finally(() => { this.recovering = null; });
  }

  #init() {
    this.canvas = document.createElement('canvas');
    const gl = this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.earth = program(gl, VS, FS);
    this.sky = program(gl, VQ, FQ);
    this.ring = program(gl, VR, FR);
    this.empty = gl.createVertexArray();
    this.#sphere(); this.#band();
    this.ringText = this.ringTex = this.tex = this.texM = this.texC = null;
  }

  #sphere() {
    const gl = this.gl, nx = 720, ny = 360, v = new Float32Array((nx + 1) * (ny + 1) * 5), ix = new Uint32Array(nx * ny * 6);
    let k = 0;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const lon = -180 + (360 * i) / nx, lat = 90 - (180 * j) / ny;
      v.set(toXYZ(lon, lat), k); v[k + 3] = lon * RAD; v[k + 4] = lat * RAD; k += 5;
    }
    k = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + nx + 1;
      ix[k++] = a; ix[k++] = b; ix[k++] = a + 1; ix[k++] = a + 1; ix[k++] = b; ix[k++] = b + 1;
    }
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    this.count = ix.length;
  }

  #band() {
    const gl = this.gl, n = 256, v = [];
    for (let i = 0; i <= n; i++) v.push(i / n, 0, i / n, 1);
    this.bandVao = gl.createVertexArray(); gl.bindVertexArray(this.bandVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.bandCount = 2 * (n + 1);
  }

  #texture(src, repeat) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  }

  /** Decodes and uploads one layer at a time, so a phone never holds them all unpacked at once. */
  async #layer(blob, name, repeat) {
    const gl = this.gl, max = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
    let bmp = await createImageBitmap(blob);
    const k = Math.min(SCALES[this.level][name] ?? 1, max / Math.max(bmp.width, bmp.height));
    if (k < 1) {
      const small = await createImageBitmap(bmp, { resizeWidth: Math.floor(bmp.width * k), resizeHeight: Math.floor(bmp.height * k), resizeQuality: 'high' });
      bmp.close(); bmp = small;
    }
    while (gl.getError() && !gl.isContextLost());
    const t = this.#texture(bmp, repeat); bmp.close();
    if (gl.getError() === gl.OUT_OF_MEMORY) gl.getExtension('WEBGL_lose_context')?.loseContext(); // go through the same recovery
    return t;
  }

  async load(onBytes, base = 'assets/map/') {
    const names = ['world', 'region', 'detail'];
    const [meta, ...blobs] = await Promise.all([getBlob(`${base}meta.json`).then((b) => b.text()).then(JSON.parse), ...names.map((n) => getBlob(`${base}${SCALES[this.level].dir}${n}.jpg`, onBytes))]);
    const tex = [];
    for (const [i, n] of names.entries()) tex.push(await this.#layer(blobs[i], n, i === 0));
    this.meta = meta; this.tex = tex;
  }

  /** Extra layers for the premium look: sharper ground around the borders, and real clouds. */
  async loadPro(base = 'assets/map/') {
    if (this.texM) return;
    const [m, c] = await Promise.all([getBlob(`${base}${SCALES[this.level].dir}mid.jpg`), getBlob(`${base}${SCALES[this.level].dir}clouds.jpg`)]);
    const mid = await this.#layer(m, 'mid'); this.texC = await this.#layer(c, 'clouds', true); this.texM = mid;
  }

  /** The words that orbit the globe at the end. Drawn by the browser, so Bangla conjuncts stay intact. */
  setRingText(text) {
    if (text === this.ringText) return;
    this.ringText = text;
    const c = document.createElement('canvas'), x = c.getContext('2d');
    const font = '700 104px "Anek Bangla", sans-serif';
    x.font = font;
    c.width = Math.min(4096, Math.ceil(x.measureText(text).width)); c.height = 160;
    x.font = font; x.fillStyle = '#fff'; x.textBaseline = 'middle';
    x.fillText(text, 0, 84, c.width);
    if (this.ringTex) this.gl.deleteTexture(this.ringTex);
    this.ringTex = this.#texture(c, true);
    this.ringAspect = c.width / c.height;
  }

  render(cam, view, { style = 'satellite', time = 0, ring = 0, ringPhase = 0, pro = false } = {}) {
    pro = pro && !!this.texM;
    const gl = this.gl, { W, H, X, Y, Z, eye, kx, ky, sx, sy } = view, st = STYLES[style] ?? 0;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const s = Math.min(1, Math.max(0, (Math.log(cam.d) - Math.log(0.45)) / (Math.log(3) - Math.log(0.45))));
    const space = s * s * (3 - 2 * s);
    const sun = norm(X.map((v, i) => v * -0.5 + Y[i] * 0.62 + Z[i] * 0.62));
    const nr = cam.d * 0.05, fr = cam.d + 3;
    const tx = -dot(X, eye), ty = -dot(Y, eye), tz = -dot(Z, eye);
    const pz = -(fr + nr) / (fr - nr), pw = (-2 * fr * nr) / (fr - nr);
    // projection * view, column-major, with the screen shift folded in
    const M = new Float32Array(16);
    for (let i = 0; i < 3; i++) {
      M[i * 4] = X[i] * kx - Z[i] * sx; M[i * 4 + 1] = Y[i] * ky - Z[i] * sy; M[i * 4 + 2] = Z[i] * pz; M[i * 4 + 3] = -Z[i];
    }
    M[12] = tx * kx - tz * sx; M[13] = ty * ky - tz * sy; M[14] = tz * pz + pw; M[15] = -tz;

    let { p, u } = this.sky;
    gl.useProgram(p); gl.bindVertexArray(this.empty);
    gl.uniform3fv(u.X, X); gl.uniform3fv(u.Y, Y); gl.uniform3fv(u.Z, Z); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.sun, sun);
    gl.uniform4f(u.k, kx, ky, sx, sy); gl.uniform1f(u.time, time); gl.uniform1i(u.style, st);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const drawRing = (side) => {
      if (!ring || !this.ringTex) return;
      const { p, u } = this.ring;
      gl.useProgram(p); gl.bindVertexArray(this.bandVao); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const tilt = 17 * RAD, roll = -9 * RAD;
      const ax = norm(Y.map((v, i) => v * Math.cos(tilt) + Z[i] * Math.sin(tilt)).map((v, i) => v * Math.cos(roll) + X[i] * Math.sin(roll)));
      const A = norm(cross(ax, Z)), B = cross(A, ax);
      const R = 1.13, hgt = 0.17, rep = Math.max(1, Math.round((2 * Math.PI * R) / (hgt * this.ringAspect)));
      gl.uniformMatrix4fv(u.M, false, M); gl.uniform3fv(u.A, A); gl.uniform3fv(u.B, B); gl.uniform3fv(u.C, ax); gl.uniform3fv(u.eye, eye);
      gl.uniform1f(u.R, R); gl.uniform1f(u.hgt, (2 * Math.PI * R) / (rep * this.ringAspect));
      gl.uniform1f(u.phase, ringPhase); gl.uniform1f(u.rep, rep); gl.uniform1f(u.alpha, ring); gl.uniform1i(u.side, side);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.ringTex); gl.uniform1i(u.t, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.bandCount);
      gl.disable(gl.BLEND);
    };
    drawRing(0);

    ({ p, u } = this.earth);
    gl.useProgram(p); gl.bindVertexArray(this.vao); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.uniformMatrix4fv(u.M, false, M);
    this.tex.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.uniform1i(u.tW, 0); gl.uniform1i(u.tR, 1); gl.uniform1i(u.tD, 2);
    [this.texM, this.texC].forEach((t, i) => { gl.activeTexture(gl.TEXTURE3 + i); gl.bindTexture(gl.TEXTURE_2D, t || this.tex[0]); });
    gl.uniform1i(u.tM, 3); gl.uniform1i(u.tC, 4); gl.uniform4fv(u.bM, this.meta.mid || this.meta.region); gl.uniform1i(u.pro, pro ? 1 : 0); gl.uniform1f(u.camD, cam.d);
    gl.uniform4fv(u.bR, this.meta.region); gl.uniform4fv(u.bD, this.meta.detail);
    gl.uniform1f(u.space, space); gl.uniform1f(u.time, time); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.sun, sun); gl.uniform1i(u.style, st); gl.uniform3fv(u.tone, this.tone);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    gl.disable(gl.CULL_FACE);
    drawRing(1);
    return this.canvas;
  }
}
