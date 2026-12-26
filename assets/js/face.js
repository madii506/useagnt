/* AGNT faces: every agent's portrait is computed from its genome (sha256 of "agnt:" + mint).
   One renderer for the page (canvas) and the server (PNG), so the token image and the site always match. */
(function (root) {
  'use strict';
  const bytes = hex => { const b = new Uint8Array(32); for (let i = 0; i < 32; i++) b[i] = parseInt(hex.substr(i * 2, 2), 16) || 0; return b; };
  const GLOWS = [[255, 255, 255], [196, 240, 255], [190, 255, 228], [222, 214, 255], [255, 226, 238]];
  const GLOW_NAMES = ['white', 'ice', 'mint', 'lilac', 'blush'];
  const VISORS = ['bar', 'dots', 'happy', 'split'];
  const ANTENNAS = ['ball', 'twin', 'ring'];
  function genes(hex) {
    const b = bytes(hex);
    return {
      hue: 193 + b[0] / 255 * 20, sat: 0.78 + b[1] / 255 * 0.14, light: 0.66 + b[2] / 255 * 0.08,
      visor: b[3] % 4, ant: b[4] % 3, ears: b[5] % 2, ring: b[6] % 4, tilt: -0.20 + b[7] / 255 * 0.16,
      slice: 17 + (b[8] % 5), headW: 134 + (b[9] % 16), headH: 302 + (b[10] % 26), glow: b[11] % 5,
      coinA: b[12] / 255 * 6.283, shoulder: 280 + (b[13] % 26)
    };
  }
  function describe(hex) {
    const g = genes(hex);
    return { visor: VISORS[g.visor], antenna: ANTENNAS[g.ant], ears: g.ears ? 'square' : 'round', orbit: g.ring, glow: GLOW_NAMES[g.glow], hue: Math.round(g.hue), slice: g.slice };
  }
  const hsl = (h, s, l) => { const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0) * 255, f(8) * 255, f(4) * 255]; };
  const rrect = (x, y, cx, cy, hw, hh, r) => { const qx = Math.abs(x - cx) - hw + r, qy = Math.abs(y - cy) - hh + r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; };
  const circ = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;

  // silhouette of the agent in a 1000-unit square
  function shape(g) {
    const hw = g.headW, hh = g.headH / 2, hcy = 226 + hh, earY = 398;
    return function sd(x, y) {
      let d = rrect(x, y, 500, hcy, hw, hh, 122);
      d = Math.min(d, g.ears ? rrect(x, y, 500 - hw - 4, earY, 34, 40, 10) : circ(x, y, 500 - hw - 6, earY, 42));
      d = Math.min(d, g.ears ? rrect(x, y, 500 + hw + 4, earY, 34, 40, 10) : circ(x, y, 500 + hw + 6, earY, 42));
      if (g.ant === 0) { d = Math.min(d, rrect(x, y, 500, 200, 8, 34, 8), circ(x, y, 500, 160, 22)); }
      else if (g.ant === 1) { d = Math.min(d, rrect(x, y, 450, 206, 7, 28, 7), circ(x, y, 450, 172, 17), rrect(x, y, 550, 206, 7, 28, 7), circ(x, y, 550, 172, 17)); }
      else { d = Math.min(d, rrect(x, y, 500, 204, 8, 30, 8), Math.abs(circ(x, y, 500, 160, 22)) - 7); }
      d = Math.min(d, rrect(x, y, 500, 572, 70, 42, 26));
      if (y > 600) { const dx = (x - 500) / g.shoulder, dy = (1000 - y) / 392; d = Math.min(d, (Math.hypot(dx, dy) - 1) * 300); }
      return d;
    };
  }
  // rows of the sliced bust: where each slice starts and ends
  function rows(g, sd) {
    const out = [];
    for (let y = 146; y < 1000; y += g.slice) {
      if (y > 376 && y < 426) continue;
      let x = 0; const spans = [];
      while (x < 1000) { while (x < 1000 && sd(x, y) > 0) x += 2; const x0 = x; while (x < 1000 && sd(x, y) <= 0) x += 2; if (x - x0 >= 8) spans.push([x0, x]); }
      for (const s of spans) out.push({ y, cx: (s[0] + s[1]) / 2, hw: (s[1] - s[0]) / 2 });
    }
    return out;
  }
  function render(hex, N, grain) {
    const g = genes(hex), sd = shape(g), rs = rows(g, sd), px = new Uint8ClampedArray(N * N * 4);
    const bg0 = hsl(g.hue, g.sat, g.light + 0.10), bg1 = hsl(g.hue + 4, g.sat, g.light - 0.06), bg2 = hsl(g.hue + 8, g.sat * 0.95, g.light - 0.26);
    const glow = GLOWS[g.glow], ringC = { x: 500, y: 452, rx: 258, ry: 60, rot: g.tilt };
    const byRow = new Map(); for (const r of rs) { const k = Math.round(r.y); if (!byRow.has(k)) byRow.set(k, []); byRow.get(k).push(r); }
    const rowYs = [...byRow.keys()].sort((a, b) => a - b);
    const S = 1000 / N, ss = N >= 128 ? 2 : 3;
    const cr = Math.cos(ringC.rot), sr = Math.sin(ringC.rot);
    const coins = []; for (let k = 0; k < g.ring - 1 + (g.ring ? 1 : 0); k++) { if (!g.ring) break; const a = g.coinA + k * 2.2; coins.push(a); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let R = 0, G = 0, B = 0;
      for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
        const x = (i + (sx + 0.5) / ss) * S, y = (j + (sy + 0.5) / ss) * S;
        // ground: one sky gradient, brightest behind the shoulders
        const rr = Math.min(1, Math.hypot(x - 470, y - 620) / 760);
        let c = rr < 0.4 ? mix(bg0, bg1, rr / 0.4) : mix(bg1, bg2, (rr - 0.4) / 0.6);
        // ring, far half (behind the head)
        const rx = (x - ringC.x) * cr + (y - ringC.y) * sr, ry = -(x - ringC.x) * sr + (y - ringC.y) * cr;
        const re = Math.hypot(rx / ringC.rx, ry / ringC.ry), ringD = Math.abs(re - 1) * Math.min(ringC.rx, ringC.ry) * 1.6;
        if (g.ring && ry < 0) c = over(c, glow, smooth(4.5, 2, ringD) * 0.55 + Math.exp(-ringD / 10) * 0.12);
        // sliced bust
        const sdv = sd(x, y);
        if (sdv < 30) {
          let best = null, bd = 1e9;
          for (const ry0 of near(rowYs, y, g.slice)) for (const r of byRow.get(ry0)) { if (Math.abs(x - r.cx) > r.hw + 2) continue; const dd = Math.abs(y - r.y); if (dd < bd) { bd = dd; best = r; } }
          if (best) {
            const u = (x - best.cx) / best.hw, prof = Math.pow(Math.max(0, 1 - u * u), 0.45);
            const t = Math.min(10.5, 3.5 + best.hw * 0.045) * prof / 2;
            const dy = y - best.y;
            // the dark relief under each slice, then the slice, then a soft light around it
            c = over(c, [10, 64, 128], smooth(1.2, 0, Math.abs(dy - 3.5) - t) * 0.30);
            const bright = 0.64 + 0.36 * (1 - Math.abs(u));
            c = over(c, [255, 255, 255], smooth(1.2, -0.4, Math.abs(dy) - t) * bright);
            c = over(c, [236, 248, 255], Math.exp(-Math.max(0, Math.abs(dy) - t) / 3.2) * 0.18 * prof);
          }
        }
        // visor
        const vd = rrect(x, y, 500, 401, 108, 15, 15);
        let vis = 0;
        if (g.visor === 0) vis = smooth(1.2, -0.5, vd);
        else if (g.visor === 1) vis = smooth(1.2, -0.5, Math.min(circ(x, y, 455, 401, 17), circ(x, y, 545, 401, 17)));
        else if (g.visor === 2) { const a1 = Math.abs(circ(x, y, 455, 414, 24)) - 6, a2 = Math.abs(circ(x, y, 545, 414, 24)) - 6; vis = smooth(1.2, -0.5, Math.min(a1 + (y > 410 ? 99 : 0), a2 + (y > 410 ? 99 : 0))); }
        else vis = smooth(1.2, -0.5, Math.min(rrect(x, y, 448, 401, 44, 13, 13), rrect(x, y, 552, 401, 44, 13, 13)));
        const vglow = Math.exp(-Math.max(0, vd) / 16) * 0.55;
        c = over(c, glow, vglow * 0.8);
        c = over(c, [255, 255, 255], vis);
        // ring, near half (in front of the neck) and its coins
        if (g.ring && ry >= 0) c = over(c, glow, smooth(5.5, 2.5, ringD) * 0.95 + Math.exp(-ringD / 10) * 0.18);
        for (const a of coins) {
          const cx = ringC.x + Math.cos(a) * ringC.rx * cr - Math.sin(a) * ringC.ry * sr, cy = ringC.y + Math.cos(a) * ringC.rx * sr + Math.sin(a) * ringC.ry * cr;
          const front = Math.sin(a) >= 0, cd = Math.hypot((x - cx) / 1.0, (y - cy) / 0.62) - (front ? 30 : 22);
          if (cd < 30) {
            const inC = smooth(1.5, -0.5, cd);
            if (!front && sd(x, y) < 0) continue;
            c = over(c, [255, 255, 255], inC * 0.95);
            const sl = Math.abs(((y - cy) / 8) % 2) < 1 && cd < -6 ? 0.25 : 0;
            c = over(c, [10, 64, 128], inC * sl);
            c = over(c, glow, Math.exp(-Math.max(0, cd) / 8) * 0.25);
          }
        }
        R += c[0]; G += c[1]; B += c[2];
      }
      const n = ss * ss, o = (j * N + i) * 4, gr = grain === false ? 0 : (noise(i, j) - 0.5) * 10;
      px[o] = R / n + gr; px[o + 1] = G / n + gr; px[o + 2] = B / n + gr; px[o + 3] = 255;
    }
    return px;
  }
  function near(list, y, step) { const out = []; for (const v of list) if (Math.abs(v - y) <= step) out.push(v); return out; }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const over = (a, b, t) => { t = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const noise = (i, j) => { const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return s - Math.floor(s); };

  // page side
  function draw(canvas, hex, size) {
    const N = size || canvas.width; canvas.width = canvas.height = N;
    const ctx = canvas.getContext('2d'), img = ctx.createImageData(N, N); img.data.set(render(hex, N)); ctx.putImageData(img, 0, 0);
    return canvas;
  }
  // server side: a plain PNG, no dependencies beyond zlib
  function png(hex, N, zlib) {
    const px = render(hex, N, false), raw = Buffer.alloc((N * 4 + 1) * N);
    for (let y = 0; y < N; y++) { raw[y * (N * 4 + 1)] = 0; Buffer.from(px.buffer, y * N * 4, N * 4).copy(raw, y * (N * 4 + 1) + 1); }
    const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
    const crc = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
    const ih = Buffer.alloc(13); ih.writeUInt32BE(N, 0); ih.writeUInt32BE(N, 4); ih[8] = 8; ih[9] = 6; ih[10] = 0; ih[11] = 0; ih[12] = 0;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  }
  const api = { genes, describe, render, draw, png };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AgntFace = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
