// AGNT sky: the agent, raymarched live in WebGL. The same robot as the banner, posed by the page.
const FS = `
precision highp float;
uniform vec2 R; uniform float T;
uniform vec3 uHead;
uniform vec3 uER, uHR, uEL, uHL, uKR, uFR, uKL, uFL;
uniform float uBob, uEyes, uBlink, uReveal, uPlat, uOrbit, uSleep, uFeed, uTurn, uScan;
uniform vec3 uRO, uTA; uniform float uFoc;
const vec3 WHITE = vec3(0.90, 0.93, 0.97), ACC = vec3(0.30, 0.68, 1.0), GLOW = vec3(0.62, 0.90, 1.0), GLASS = vec3(0.012, 0.03, 0.07), SUNC = vec3(1.0, 0.97, 0.92);
mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float sdE(vec3 p, vec3 r){ float k0 = length(p / r); float k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / k1; }
float sdCap(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - r; }
float sdRB(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float sdCylY(vec3 p, float r, float h, float rr){ vec2 d = vec2(length(p.xz) - r + rr, abs(p.y) - h + rr); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - rr; }
float sdDiscX(vec3 p, float r, float h, float rr){ vec2 d = vec2(length(p.yz) - r + rr, abs(p.x) - h + rr); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - rr; }
vec3 headSpace(vec3 p){ vec3 pv = vec3(0.0, 1.50, 0.0); return rotX(uHead.z) * rotZ(uHead.y) * rotY(uHead.x) * (p - pv) + pv; }
vec3 ringPos(int k, vec3 h0){ float a = T * 0.9 + float(k) * 2.094; return vec3(cos(a) * 0.70, 0.0, sin(a) * 0.70); }
float gPart; float gId;
float map(vec3 p){
  p.y -= uBob;
  vec3 lp = rotY(uTurn) * p;
  vec3 h = headSpace(lp);
  float d = sdRB(lp - vec3(0.0, 1.05, 0.0), vec3(0.17, 0.20, 0.08), 0.22);
  d = smin(d, sdCap(lp, vec3(0.0, 1.38, 0.0), vec3(0.0, 1.64, 0.0), 0.11), 0.05);
  d = smin(d, sdRB(h - vec3(0.0, 2.03, 0.0), vec3(0.15, 0.17, 0.11), 0.27), 0.04);
  vec3 SR = vec3(0.43, 1.30, 0.0), SL = vec3(-0.43, 1.30, 0.0), HR = vec3(0.17, 0.70, 0.0), HL = vec3(-0.17, 0.70, 0.0);
  float limbs = min(min(sdCap(lp, SR, uER, 0.09), sdCap(lp, uER, uHR, 0.085)), min(sdCap(lp, SL, uEL, 0.09), sdCap(lp, uEL, uHL, 0.085)));
  limbs = min(limbs, min(min(sdCap(lp, HR, uKR, 0.105), sdCap(lp, uKR, uFR, 0.095)), min(sdCap(lp, HL, uKL, 0.105), sdCap(lp, uKL, uFL, 0.095))));
  d = smin(d, limbs, 0.05);
  vec3 e = h - vec3(0.0, 2.02, 0.0); e.x = abs(e.x) - 0.43;
  float acc = sdDiscX(e, 0.13, 0.055, 0.02);
  acc = min(acc, sdCap(h, vec3(0.0, 2.44, 0.0), vec3(0.0, 2.66, 0.0), 0.024));
  acc = min(acc, length(h - vec3(0.0, 2.72, 0.0)) - 0.065);
  acc = min(acc, min(length(lp - uHR) - 0.115, length(lp - uHL) - 0.115));
  acc = min(acc, min(sdE(lp - uFR - vec3(0.0, -0.03, 0.06), vec3(0.13, 0.085, 0.19)), sdE(lp - uFL - vec3(0.0, -0.03, 0.06), vec3(0.13, 0.085, 0.19))));
  gPart = acc < d ? 1.0 : 0.0; gId = 0.0;
  float r = min(d, acc);
  // the coin it stands on
  if (uPlat > 0.01){ float c = sdCylY(p - vec3(0.0, -0.075 - (1.0 - uPlat) * 0.6, 0.0), 0.95 * uPlat, 0.075, 0.035); if (c < r){ r = c; gId = 1.0; } }
  // the orbit and its coins
  if (uOrbit > 0.01){
    vec3 q = rotZ(-0.10) * rotX(0.42) * (h - vec3(0.0, 1.93, 0.0));
    float rb = abs(length(q) - 0.70) - 0.16;
    if (rb < 0.25){
      float tr = length(vec2(length(q.xz) - 0.70, q.y)) - 0.016 * uOrbit;
      if (tr < r){ r = tr; gId = 2.0; }
      for (int k = 0; k < 3; k++){
        if (float(k) >= uOrbit * 3.0 - 0.01) break;
        vec3 target = ringPos(k, h);
        vec3 start = vec3(-2.6 + float(k) * 0.9, 1.6 + float(k) * 0.7, 1.2);
        vec3 c0 = mix(start, target, smoothstep(0.0, 1.0, clamp(uFeed * 1.3 - float(k) * 0.15, 0.0, 1.0)));
        vec3 cq = rotZ(0.9 + float(k) + T) * rotX(1.2 - float(k) * 0.7) * (q - c0);
        float tk = length(cq) - 0.11 > 0.2 ? length(cq) - 0.11 : sdCylY(cq, 0.105, 0.019, 0.009);
        if (tk < r){ r = tk; gId = 3.0; }
      }
    } else r = min(r, rb);
  }
  return r;
}
vec3 nrm(vec3 p){ vec2 e = vec2(0.0015, -0.0015); return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx)); }
vec3 sky(vec3 rd){ float t = clamp(rd.y * 2.0 + 0.3, 0.0, 1.0); return mix(vec3(0.40, 0.71, 0.98), vec3(0.045, 0.27, 0.74), pow(t, 0.9)); }
vec3 plastic(vec3 alb, vec3 n, vec3 rd, float occ, float gloss){
  vec3 L = normalize(vec3(-0.45, 0.72, 0.52)); float nv = max(dot(n, -rd), 0.0);
  float dif = max(dot(n, L), 0.0);
  vec3 amb = mix(vec3(0.44, 0.62, 0.86), vec3(0.70, 0.84, 1.0), n.y * 0.5 + 0.5);
  vec3 col = alb * (SUNC * dif * 1.18 + amb * occ * 0.46 + vec3(0.8, 0.88, 0.96) * max(-n.y, 0.0) * 0.22 * occ);
  vec3 r = reflect(rd, n); float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  col += sky(r) * F * occ * gloss * 0.9 + SUNC * pow(max(dot(r, L), 0.0), 90.0) * 1.5 * gloss + GLOW * pow(1.0 - nv, 3.0) * 0.12 * occ;
  return col;
}
void main(){
  vec2 p = (2.0 * gl_FragCoord.xy - R) / R.y;
  vec3 ww = normalize(uTA - uRO), uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0))), vv = cross(uu, ww);
  vec3 rd = normalize(p.x * uu + p.y * vv + uFoc * ww), ro = uRO;
  // only march inside the agent's bounding sphere
  vec3 bc = vec3(0.0, 1.35, 0.0); vec3 oc = ro - bc; float bb = dot(oc, rd), cc = dot(oc, oc) - 2.0 * 2.0, disc = bb * bb - cc;
  if (disc < 0.0){ gl_FragColor = vec4(0.0); return; }
  float t = max(-bb - sqrt(disc), 0.0), tmax = -bb + sqrt(disc), hit = -1.0, gmin = 9.0;
  for (int i = 0; i < 90; i++){ float h = map(ro + rd * t); gmin = min(gmin, h); if (h < 0.0008 * t){ hit = t; break; } t += h * 0.95; if (t > tmax) break; }
  if (hit < 0.0){ float g = exp(-gmin * 10.0) * 0.18; gl_FragColor = vec4(GLOW, g); return; }
  vec3 pos = ro + rd * hit; map(pos); float part = gPart, id = gId;
  // being born: it appears slice by slice, like the mark
  if (uReveal < 0.999){ float band = fract(pos.y * 9.0); if (band > uReveal * 1.08 || pos.y > uReveal * 3.4) { gl_FragColor = vec4(0.0); return; } }
  vec3 n = nrm(pos);
  float occ = clamp(0.5 + 0.5 * (map(pos + n * 0.06) / 0.06), 0.0, 1.0) * 0.5 + 0.5;
  vec3 col;
  vec3 lp = rotY(uTurn) * (pos - vec3(0.0, uBob, 0.0)); vec3 h = headSpace(lp);
  if (id > 2.5) col = plastic(ACC, n, rd, occ, 1.0) + GLOW * 0.12;
  else if (id > 1.5) col = ACC * 0.95 + GLOW * 0.15;
  else if (id > 0.5){
    vec3 q = pos - vec3(0.0, -0.075 - (1.0 - uPlat) * 0.6, 0.0); float r = length(q.xz) / 0.95;
    bool top = n.y > 0.75; float sl = step(abs(fract(q.z / 0.13 + 0.5) - 0.5), 0.24) * step(r, 0.62); float ring = smoothstep(0.035, 0.0, abs(r - 0.80));
    col = plastic(top ? mix(WHITE, ACC, max(sl, ring)) : ACC, n, rd, occ, 1.0);
  } else {
    float headSD = sdRB(h - vec3(0.0, 2.03, 0.0), vec3(0.15, 0.17, 0.11), 0.27);
    bool visor = part < 0.5 && abs(h.y - 2.0) < 0.088 && h.z > 0.16 && abs(headSD) < 0.02;
    if (visor){
      col = plastic(GLASS, n, rd, occ, 1.6);
      vec2 q = vec2(h.x, (h.y - 2.0) / max(1.0 - uBlink * 0.92, 0.08)); float e;
      if (uEyes < 0.5) e = length(max(abs(q - vec2(uScan * 0.10, 0.0)) - vec2(0.22, 0.006), 0.0)) - 0.024;
      else if (uEyes < 1.5) e = min(length((q - vec2(0.125, 0.005)) * vec2(1.0, 0.8)) - 0.040, length((q - vec2(-0.125, 0.005)) * vec2(1.0, 0.8)) - 0.040);
      else if (uEyes < 2.5){ vec2 a1 = q - vec2(0.125, -0.030), a2 = q - vec2(-0.125, -0.030); e = min(abs(length(a1) - 0.058) - 0.016 + step(a1.y, 0.004) * 9.0, abs(length(a2) - 0.058) - 0.016 + step(a2.y, 0.004) * 9.0); }
      else e = length(max(abs(q) - vec2(0.20, 0.0), 0.0)) - 0.008;
      float bright = mix(1.0, 0.25, uSleep);
      col += GLOW * 2.6 * bright * smoothstep(0.006, -0.004, e) + GLOW * 0.55 * bright * exp(-max(e, 0.0) * 40.0);
    } else {
      col = plastic(part > 0.5 ? ACC : WHITE, n, rd, occ, 1.0);
      vec2 cq = vec2(lp.x, lp.y - 1.08);
      if (part < 0.5 && lp.z > 0.2 && length(cq) < 0.16){ float sl = step(abs(fract(cq.y / 0.052 + 0.5) - 0.5), 0.24); col = mix(col, plastic(ACC, n, rd, occ, 1.0), sl * smoothstep(0.16, 0.15, length(cq))); }
      if (part > 0.5 && length(h - vec3(0.0, 2.72, 0.0)) < 0.075) col += GLOW * mix(1.2, 0.2, uSleep) * (0.75 + 0.25 * sin(T * 3.0));
    }
  }
  vec3 k = max(col - 0.80, 0.0); col = min(col, 0.80) + k / (1.0 + k / 0.20);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, 1.0);
}`;
const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

export class Agent {
  constructor(canvas, opts = {}) {
    this.c = canvas; this.o = Object.assign({ scale: 0.85, cam: [0, 1.55, 6.1], ta: [0, 1.32, 0], foc: 2.55, wave: true, follow: true }, opts);
    this.s = { head: [0, 0, 0], eyes: 0, blink: 0, reveal: 1, plat: 1, orbit: 1, sleep: 0, feed: 1, turn: -0.15, bob: 0, scan: 0, wave: this.o.wave ? 1 : 0 };
    this.mouse = [0, 0]; this.vis = false; this.t0 = performance.now(); this.scale = this.o.scale; this.ft = [];
    const gl = canvas.getContext('webgl', { premultipliedAlpha: false, alpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl'); this.gl = gl;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr); this.pr = pr;
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {}; for (const n of ['R', 'T', 'uHead', 'uER', 'uHR', 'uEL', 'uHL', 'uKR', 'uFR', 'uKL', 'uFL', 'uBob', 'uEyes', 'uBlink', 'uReveal', 'uPlat', 'uOrbit', 'uSleep', 'uFeed', 'uTurn', 'uScan', 'uRO', 'uTA', 'uFoc']) this.u[n] = gl.getUniformLocation(pr, n);
    gl.clearColor(0, 0, 0, 0);
    this.resize(); new ResizeObserver(() => this.resize()).observe(canvas);
    if (this.o.follow) addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); this.mouse = [Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth / 2))), Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height * 0.3)) / (innerHeight / 2)))]; }, { passive: true });
    new IntersectionObserver(es => { this.vis = es[0].isIntersecting; if (this.vis) this.loop(); }, { rootMargin: '80px' }).observe(canvas);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.vis) this.loop(); });
    this.nextBlink = 2 + Math.random() * 3;
  }
  resize() { const d = Math.min(devicePixelRatio || 1, 1.5) * this.scale, r = this.c.getBoundingClientRect(); this.c.width = Math.max(2, Math.round(r.width * d)); this.c.height = Math.max(2, Math.round(r.height * d)); }
  set(o) { Object.assign(this.s, o); if (!this.running) this.frame(performance.now()); }
  loop() { if (this.running) return; this.running = true; const go = now => { if (!this.vis || document.hidden) { this.running = false; return; } this.frame(now); requestAnimationFrame(go); }; requestAnimationFrame(go); }
  frame(now) {
    const gl = this.gl, s = this.s, t = (now - this.t0) / 1000, u = this.u;
    if (this._last) { this.ft.push(now - this._last); if (this.ft.length > 40) { const avg = this.ft.reduce((a, b) => a + b, 0) / this.ft.length; this.ft = []; if (avg > 24 && this.scale > 0.42) { this.scale -= 0.1; this.resize(); } else if (avg < 12 && this.scale < this.o.scale) { this.scale += 0.05; this.resize(); } } }
    this._last = now;
    // head follows the pointer, eases back; blinks now and then
    const tx = this.o.follow ? this.mouse[0] * 0.55 : 0, ty = this.o.follow ? -this.mouse[1] * 0.28 : 0;
    this.hx = (this.hx || 0) + (tx - (this.hx || 0)) * 0.08; this.hy = (this.hy || 0) + (ty - (this.hy || 0)) * 0.08;
    if (t > this.nextBlink) { this.blinkAt = t; this.nextBlink = t + 2.5 + Math.random() * 3.5; }
    const bl = this.blinkAt != null ? Math.max(0, 1 - Math.abs(t - this.blinkAt - 0.07) / 0.07) : 0;
    const droop = s.sleep;
    const head = [this.hx + s.head[0], 0.10 * Math.sin(t * 0.7) * (1 - droop) + s.head[1], this.hy * (1 - droop) - droop * 0.32 + s.head[2]];
    // limbs: one arm waves when awake
    const w = s.wave * (1 - droop), wa = Math.sin(t * 6.0) * 0.35;
    const eR = [0.53 + 0.27 * w, 1.02 + 0.53 * w, 0.04 + 0.04 * w], hR = [0.56 + (0.34 + 0.18 * wa) * w, 0.72 + 1.28 * w, 0.10 + 0.06 * w];
    const eL = [-0.54, 1.03 - droop * 0.05, 0.06], hL = [-0.58, 0.74 - droop * 0.06, 0.14];
    gl.viewport(0, 0, this.c.width, this.c.height); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.R, this.c.width, this.c.height); gl.uniform1f(u.T, t);
    gl.uniform3fv(u.uHead, head); gl.uniform3fv(u.uER, eR); gl.uniform3fv(u.uHR, hR); gl.uniform3fv(u.uEL, eL); gl.uniform3fv(u.uHL, hL);
    gl.uniform3fv(u.uKR, [0.18, 0.40, 0.03]); gl.uniform3fv(u.uFR, [0.19, 0.11, 0]); gl.uniform3fv(u.uKL, [-0.18, 0.40, 0.03]); gl.uniform3fv(u.uFL, [-0.19, 0.11, 0]);
    gl.uniform1f(u.uBob, Math.sin(t * 1.6) * 0.03 * (1 - droop)); gl.uniform1f(u.uEyes, droop > 0.5 ? 3 : s.eyes); gl.uniform1f(u.uBlink, droop > 0.5 ? 0 : bl);
    gl.uniform1f(u.uReveal, s.reveal); gl.uniform1f(u.uPlat, s.plat); gl.uniform1f(u.uOrbit, s.orbit); gl.uniform1f(u.uSleep, s.sleep); gl.uniform1f(u.uFeed, s.feed);
    gl.uniform1f(u.uTurn, s.turn); gl.uniform1f(u.uScan, s.scan ? Math.sin(t * 2.2) : 0);
    gl.uniform3fv(u.uRO, this.o.cam); gl.uniform3fv(u.uTA, this.o.ta); gl.uniform1f(u.uFoc, this.o.foc);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
