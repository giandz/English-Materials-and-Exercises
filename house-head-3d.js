/* ══════════════════════════════════════════════════════════════════════════
   house-head-3d.js — 3D heads, faces, ears and hair for house-character.js people.
   Used by house-character-three.js (load it first); no three.js needed here.

     HouseHead3D.build(character) → { pieces:[{ pos, col, uv, decal, idx }], features }
       pieces    plain arrays: positions (head units: the 2D head's own size, x = the
                 person's left, y up, z toward the face), colours (linear rgb), front-projection
                 uv for the face markings (decal 1 = takes them), triangle indices. Normals are
                 left to the caller, per piece, so pieces keep their own hard edges.
       features  the SVG of the face markings: eyes, brows, mouth, facial hair, blush, glasses,
                 earrings — the 2D drawing's own, laid on the face surface. (Not the nose lines:
                 the nose is modelled, and shaded underneath.)

   The geometry is modelled, not projected: a skull sculpted to the 2D outlines (its width
   down the head is the front outline of the face shape, its depth the side outline), eye
   sockets, a nose built from the 2D side profile and front width of the nose type, ears of
   the 2D ear type's outline, and every hairstyle and hat built from 3D shapes (shells over
   the skull, curtains of hair, tubes, spheres, bumpy volumes) placed where the 2D drawings put them.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  /* the 2D face shapes and side noses (house-character.js) */
  const FACE = {
    oval: 'M-29,-4C-29,-30 -17,-36 0,-36C17,-36 29,-30 29,-4C29,16 16,35 0,35C-16,35 -29,16 -29,-4Z',
    round: 'M-30,-4C-30,-31 -17,-36 0,-36C17,-36 30,-31 30,-4C30,19 18,33 0,33C-18,33 -30,19 -30,-4Z',
    square: 'M-29.5,-4C-29.5,-30 -17,-36 0,-36C17,-36 29.5,-30 29.5,-4C29.5,15 26,28 16.5,32.5Q8.5,35 0,35Q-8.5,35 -16.5,32.5C-26,28 -29.5,15 -29.5,-4Z',
    rectangle: 'M-28,-4C-28,-30 -16.5,-36 0,-36C16.5,-36 28,-30 28,-4C28,17 25,30 16,35Q8.5,38 0,38Q-8.5,38 -16,35C-25,30 -28,17 -28,-4Z',
    oblong: 'M-27.5,-4C-27.5,-30 -16.5,-36 0,-36C16.5,-36 27.5,-30 27.5,-4C27.5,18 15,38 0,38C-15,38 -27.5,18 -27.5,-4Z',
    heart: 'M-30,-6C-30,-31 -17,-36 0,-36C17,-36 30,-31 30,-6C30,12 17,28.5 6,33.3Q0,35.6 -6,33.3C-17,28.5 -30,12 -30,-6Z',
    diamond: 'M-25,-12C-24,-31 -14,-36 0,-36C14,-36 24,-31 25,-12Q30,-4 29,3C27,19 13,34 0,35C-13,34 -27,19 -29,3Q-30,-4 -25,-12Z',
    triangle: 'M-26,-4C-26,-30 -15,-36 0,-36C15,-36 26,-30 26,-4C27.5,15 25.5,28 16,33Q8.5,35 0,35Q-8.5,35 -16,33C-25.5,28 -27.5,15 -26,-4Z' };
  const CHIN = { oval: 35, round: 33, square: 35, rectangle: 38, oblong: 38, heart: 35, diamond: 35, triangle: 35 };
  const NOSE = {
    greek: 'L-35.5,8Q-36,11 -31,11.5L-28.5,12', roman: 'Q-32.5,-3 -35.5,8Q-36,11 -31,11.5L-28.5,12',
    hawk: 'C-30,-4 -33,-2 -35,3C-36.5,7 -36.3,10 -33.5,11.8L-28.5,12', nubian: 'L-34,8Q-35.5,11.5 -30.5,12L-28.5,12',
    lowbridge: 'Q-29.5,0 -32.5,7Q-34,11 -30,11.5L-28.5,12', button: 'L-30,2Q-33.5,6 -33,9Q-32,11.5 -29.5,11.5L-28.5,12',
    turnedup: 'Q-31,2 -34.5,6.5Q-35,9.5 -31,11L-28.5,12', bulbous: 'L-34,6Q-36.8,7 -36,10.4Q-34.6,12.4 -31,11.6L-28.5,12',
    crooked: 'L-35.5,8Q-36,11 -31,11.5L-28.5,12' };
  /* the 2D front lines of the noses (house-character.js NOSE_GEO): left off the face markings, as the 3D nose
     is modelled. Their widths give the 3D nose's: NOSE_TIP the half-width at the tip and wings, NOSE_BRIDGE at the top. */
  const NOSE_FRONT = ['M-1,2L-3.5,9.5Q0,11.5 3,9.5', 'M-0.5,0Q-2.5,5 -3.5,10Q0,12.2 3,10', 'M-0.5,-1Q-2.5,5 -2.5,10.8Q0,12.8 2.5,10.8',
    'M-1,2L-2.5,8M-5.5,9.2Q-4,12 0,11Q4,12 5.5,9.2', 'M-5.2,8.8Q-3,11.6 0,10.6Q3,11.6 5.2,8.8', 'M-2.8,8.4Q0,11.4 2.8,8.4',
    'M-1,3L-3,8.4Q0,10.4 3,8.4', 'M-1,2L-2.6,6.5M-4.4,8.4Q-5,12.4 0,12.4Q5,12.4 4.4,8.4', 'M0.5,1Q-2.5,5 -1,8.4L-3,9.8Q0,11.8 3,9.6'];
  const NOSE_TIP = { greek: 3.6, roman: 3.6, hawk: 2.9, nubian: 5.6, lowbridge: 5.4, button: 3, turnedup: 3.2, bulbous: 5, crooked: 3.3 };
  const NOSE_BRIDGE = { nubian: 1.9, lowbridge: 2.4, bulbous: 1.7, button: 1.5 };
  const NOSE_WIDE_FROM = { lowbridge: 4, button: 4, nubian: 5, bulbous: 4 };   // (2D y) where the nose starts to widen to its tip
  /* the 2D ear outlines (house-character.js earSVG), centred: x across, y down */
  const EAR_OUTLINE = {
    oval: () => ring(t => [5 * Math.cos(t), 7.5 * Math.sin(t)]),
    round: () => ring(t => [5.5 * Math.cos(t), 6.3 * Math.sin(t)]),
    rectangular: () => ring(t => { const c = Math.cos(t), s = Math.sin(t), p = 2 / 5; return [4.6 * Math.sign(c) * Math.pow(Math.abs(c), p), 7.5 * Math.sign(s) * Math.pow(Math.abs(s), p)]; }),
    triangular: () => samplePath('M-5,-6.5Q0,-10 5,-6.5Q4.2,1.5 0,7Q-4.2,1.5 -5,-6.5', 10) };
  function ring(f) { const o = []; for (let i = 0; i < 48; i++) o.push(f(i / 48 * Math.PI * 2)); return o; }
  const HW_COL = { cap: '#0066CC', beanie: '#CC0000', sunhat: '#FFFFCC', hardhat: '#FFCC00', fedora: '#666666', bikehelmet: '#CC0000', headband: '#FF66CC', bow: '#CC0000', headphones: '#333333', headset: '#333333', skimask: '#333333' };
  const FULL_HATS = ['cap', 'beanie', 'sunhat', 'hardhat', 'fedora', 'bikehelmet', 'skimask'];
  const HAT_LOW = { cap: 7, beanie: 3, sunhat: 11, fedora: 11, hardhat: 9, bikehelmet: 6 };   // how high hair shows under a hat
  const HAIR_T = { short: 3, sidepart: 3.5, curly: 7, bob: 4, long: 4, crew: 1.6, pompadour: 3, ringlets: 5, buzz: 0.5, ponytail: 2.4, bun: 2.4, pigtails: 2.6, braids: 2.6, dreadlocks: 2.6, afro: 3 };

  /* path data (M L C Q Z, absolute) → points */
  function samplePath(d, n) {
    const t = d.match(/[MLCQZ]|-?\d*\.?\d+(?:e-?\d+)?/g), pts = []; let i = 0, cur = [0, 0], cmd = '';
    const num = () => +t[i++];
    while (i < t.length) {
      if (/[MLCQZ]/.test(t[i])) cmd = t[i++];
      if (cmd === 'Z') break;
      if (cmd === 'M') { cur = [num(), num()]; pts.push(cur); cmd = 'L'; continue; }
      if (cmd === 'L') { const e = [num(), num()]; for (let k = 1; k <= n; k++) pts.push([cur[0] + (e[0] - cur[0]) * k / n, cur[1] + (e[1] - cur[1]) * k / n]); cur = e; }
      else if (cmd === 'C') { const a = cur, b = [num(), num()], c = [num(), num()], e = [num(), num()];
        for (let k = 1; k <= n; k++) { const u = k / n, v = 1 - u; pts.push([v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u * u * u * e[0], v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u * u * u * e[1]]); } cur = e; }
      else if (cmd === 'Q') { const a = cur, b = [num(), num()], e = [num(), num()];
        for (let k = 1; k <= n; k++) { const u = k / n, v = 1 - u; pts.push([v * v * a[0] + 2 * v * u * b[0] + u * u * e[0], v * v * a[1] + 2 * v * u * b[1] + u * u * e[1]]); } cur = e; }
      else i++;
    }
    return pts;
  }
  /* an outline's extent along x at each height (y as in 2D: down) */
  function extents(pts, y) {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length];
      if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) { const x = a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); lo = Math.min(lo, x); hi = Math.max(hi, x); }
    }
    return lo <= hi ? [lo, hi] : null;
  }
  /* how far a closed outline reaches from c in direction th */
  function reach(pts, c, th) {
    const dx = Math.cos(th), dy = Math.sin(th); let best = 0;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length], ex = b[0] - a[0], ey = b[1] - a[1];
      const den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
      const ax = a[0] - c[0], ay = a[1] - c[1], t = (ax * ey - ay * ex) / den, u = (ax * dy - ay * dx) / den;
      if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
    }
    return best;
  }

  const LIN = h => { const n = parseInt(h.slice(1), 16), f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return [f(n >> 16), f((n >> 8) & 255), f(n & 255)]; };
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const shadeHex = (hex, f) => { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; const t = f < 0 ? 0 : 255, a = Math.abs(f);
    r = Math.round(r + (t - r) * a); g = Math.round(g + (t - g) * a); b = Math.round(b + (t - b) * a); return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1); };
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  /* ── the skull ──
     Slice by slice (y, 2D units), the front outline of the face shape gives the half-width a,
     the side outline (without the nose) the forward and backward reach zf, zb. A slice is a
     superellipse, a little pointed at the front (faces are narrower than skulls at the front),
     round at the back. Eye sockets are pressed in, inside the outline so it is unchanged. */
  function skull(faceShape, eyeDx) {
    const FP = samplePath(FACE[faceShape] || FACE.oval, 16), cy = CHIN[faceShape] || 35;
    const sideD = `M-28,-6L-28.5,12C-29,${24 * cy / 35} -22,${cy} -8,${cy}C10,${cy} 22,${28 * cy / 35} 27,10C31,-2 30,-36 0,-36C-17,-36 -29,-30 -28,-6Z`;
    const SP = samplePath(sideD, 16);
    const ex = 11.5 + (eyeDx || 0);
    const slice = y => {   // y: 2D (down)
      const f = extents(FP, y), s = extents(SP, y);
      if (!f) return null;
      return { a: (f[1] - f[0]) / 2, xc: (f[0] + f[1]) / 2, zf: s ? -s[0] : 4, zb: s ? -s[1] : -4 };
    };
    const PF = 1.8, PB = 2.2;
    const point = (th, y) => {   // th: 0 = +x, π/2 = the face
      const q = slice(y); if (!q) return null;
      const c = Math.cos(th), s = Math.sin(th), p = s >= 0 ? PF : PB;
      const x = q.xc + q.a * Math.sign(c) * Math.pow(Math.abs(c), 2 / p);
      let z = (s >= 0 ? q.zf : -q.zb) * Math.sign(s) * Math.pow(Math.abs(s), 2 / p);
      if (s > 0) {   // eye sockets, under the brow; the bridge of the nose stays
        const dent = k => 3.6 * Math.exp(-Math.pow((x - k * ex) / 7.5, 2) - Math.pow((y + 2) / 7, 2));   // shallow: the eyeball fills it
        z -= (dent(1) + dent(-1)) * s;
      }
      return [x, -y, z];
    };
    /* the face's front, before the eye sockets are pressed in: its z at (x, 2D y) */
    const front = (x, y) => {
      const q = slice(y); if (!q) return 0;
      let lo = 0, hi = Math.PI;   // x falls from right to left over the front half
      for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2, c = Math.cos(m), xm = q.xc + q.a * Math.sign(c) * Math.pow(Math.abs(c), 2 / PF); if (xm > x) lo = m; else hi = m; }
      return q.zf * Math.pow(Math.sin((lo + hi) / 2), 2 / PF);
    };
    const q0 = slice(-6);
    const chin = Math.min(cy, Math.max.apply(null, FP.map(p => p[1])) - 0.05);
    return { point, slice, front, ex, top: -36, chin, centre: [0, 4, (q0.zf + q0.zb) / 2] };
  }

  /* ── a little mesh builder ── */
  function Piece(col, decal) { this.pos = []; this.col = []; this.uv = []; this.idx = []; this.c = col; this.decal = decal ? 1 : 0; }
  Piece.prototype.v = function (p, col) { this.pos.push(p[0], p[1], p[2]); const c = col || this.c; this.col.push(c[0], c[1], c[2]); this.uv.push(p[0], p[1]); return this.pos.length / 3 - 1; };
  Piece.prototype.t = function (a, b, c) { this.idx.push(a, b, c); };
  /* a grid over u (round, closed when wrapU) × v, from f(u, v) → point. out(p, u, v) gives the
     direction the surface should face there: the triangles are turned to face it.
     col(u, v), if given, colours each vertex. */
  Piece.prototype.grid = function (nu, nv, f, wrapU, out, col) {
    const base = this.pos.length / 3, NU = wrapU ? nu : nu + 1, T0 = this.idx.length;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < NU; i++) this.v(f(i / nu, j / nv), col ? col(i / nu, j / nv) : null);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const i2 = wrapU ? (i + 1) % nu : i + 1, a = base + j * NU + i, b = base + j * NU + i2, c = base + (j + 1) * NU + i, d = base + (j + 1) * NU + i2;
      this.t(a, b, c); this.t(b, d, c);
    }
    if (out) this.orient(T0, out);
    return this;
  };
  Piece.prototype.p = function (i) { return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]; };
  /* turn the triangles from T0 on to face out(p) (by a vote: the odd degenerate one doesn't matter) */
  Piece.prototype.orient = function (T0, out) {
    let s = 0;
    for (let k = T0; k < this.idx.length; k += 3) {
      const a = this.p(this.idx[k]), b = this.p(this.idx[k + 1]), c = this.p(this.idx[k + 2]);
      const m = mul(add(add(a, b), c), 1 / 3);
      s += dot(cross(sub(b, a), sub(c, a)), out(m));
    }
    if (s < 0) for (let k = T0; k < this.idx.length; k += 3) { const t = this.idx[k + 1]; this.idx[k + 1] = this.idx[k + 2]; this.idx[k + 2] = t; }
  };
  /* a fan from point c round a ring (closed) of n vertices from r0 */
  Piece.prototype.fan = function (c, r0, n, out) { const T0 = this.idx.length, ci = this.v(c); for (let k = 0; k < n; k++) this.t(ci, r0 + k, r0 + (k + 1) % n); this.orient(T0, out); };
  const from = c => p => sub(p, c);
  const flat = y => q => { if (q[1] < y) q[1] = y; return q; };   // cut flat below y (a hat's rim)
  /* an ellipsoid at c with radii r, turned by yaw (about y) and pitch (about x) */
  function ellipsoid(c, r, col, yaw, pitch, bump, warp, roll) {
    const P = new Piece(col), cy = Math.cos(yaw || 0), sy = Math.sin(yaw || 0), cp = Math.cos(pitch || 0), sp = Math.sin(pitch || 0), cr = Math.cos(roll || 0), sr = Math.sin(roll || 0);
    P.grid(16, 10, (u, v) => {
      const th = u * Math.PI * 2, ph = v * Math.PI, k = bump ? 1 + bump(th, ph) : 1;
      let x = r[0] * Math.cos(th) * Math.sin(ph) * k, y = r[1] * Math.cos(ph) * k, z = -r[2] * Math.sin(th) * Math.sin(ph) * k;
      [x, y] = [x * cr - y * sr, x * sr + y * cr]; [y, z] = [y * cp - z * sp, y * sp + z * cp]; [x, z] = [x * cy + z * sy, -x * sy + z * cy];
      const q = [c[0] + x, c[1] + y, c[2] + z];
      return warp ? warp(q) : q;
    }, true, from(c));
    return P;
  }
  /* a tube along points pts ([x, y, z]) with radii rs */
  function tube(pts, rs, col, seg, bump) {
    const P = new Piece(col), n = pts.length; seg = seg || 10;
    let prevN = null;
    const ring = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], T = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      let N = prevN ? norm(sub(prevN, mul(T, dot(prevN, T)))) : norm(Math.abs(T[1]) < 0.9 ? cross(T, [0, 1, 0]) : cross(T, [1, 0, 0]));
      prevN = N; const B = cross(T, N);
      ring.push([T, N, B]);
    }
    P.grid(seg, n - 1, (u, v) => {
      const i = Math.round(v * (n - 1)), [, N, B] = ring[i], th = u * Math.PI * 2, r = rs[i] * (bump ? 1 + bump(th, i) : 1);
      return add(pts[i], add(mul(N, Math.cos(th) * r), mul(B, Math.sin(th) * r)));
    }, true, q => { let bi = 0, bd = Infinity; pts.forEach((s, i) => { const d = dot(sub(q, s), sub(q, s)); if (d < bd) { bd = d; bi = i; } }); return sub(q, pts[bi]); });
    // caps
    const T = (i, j) => norm(sub(pts[j], pts[i]));
    P.fan(pts[0], 0, seg, () => T(1, 0)); P.fan(pts[n - 1], (n - 1) * seg, seg, () => T(n - 2, n - 1));
    return P;
  }
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  /* ── the nose ──
     Down the face, the 2D side profile of the nose type gives how far it stands out at each height; across,
     its 2D front lines give how wide it is: narrow at the bridge, widening to the tip and wings (wide and flat
     for a low-bridge or Nubian nose, a small round tip for a button nose). A section is a ridge at the bridge,
     rounder toward the tip. The underside, from the tip back to the lip, is shaded (the nostrils of a turned-up
     nose darker still) in place of the 2D drawing's lines. */
  function noseP(S, type, skin) {
    const prof = samplePath('M-28,-6' + (NOSE[type] || NOSE.greek), 10), n = prof.length, P = new Piece(skin, true);
    const tip = NOSE_TIP[type] || 3.6, br = NOSE_BRIDGE[type] || 1.35, wy = NOSE_WIDE_FROM[type] != null ? NOSE_WIDE_FROM[type] : 1;
    let itip = 0; prof.forEach((p, i) => { if (-p[0] > -prof[itip][0]) itip = i; });
    const rows = prof.map((p, i) => {
      const y = p[1], f = S.point(Math.PI / 2, y), base = f ? f[2] : 26, tt = smooth(wy - 2, 9.5, y);
      const xo = type === 'crooked' ? -1.6 * Math.sin(Math.PI * Math.min(1, Math.max(0, (y + 1) / 11))) : 0;   // its bridge bends to one side
      const under = i > itip ? (i - itip) / Math.max(1, n - 1 - itip) : 0;
      return { y: -y, zt: -p[0], zb: base - 2.5, w: br + (tip - br) * tt, tt, xo, under };
    });
    const dark = mixc(skin, [0, 0, 0], 0.42), deep = mixc(skin, [0, 0, 0], 0.62);
    P.grid(14, n - 1, (u, v) => {
      const r = rows[Math.round(v * (n - 1))], th = u * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const zm = (r.zt + r.zb) / 2, hz = Math.max(0.5, (r.zt - r.zb) / 2);
      const ridge = s > 0 ? 1 - (1 - r.tt) * 0.55 * s : 1;   // pointed toward the front at the bridge
      return [r.xo + c * r.w * ridge, r.y, zm + s * hz];
    }, true, p => [p[0], 0, p[2] - 20], (u, v) => {
      const r = rows[Math.round(v * (n - 1))];
      if (!r.under) return skin;
      const c = Math.cos(u * Math.PI * 2);
      let col = mixc(skin, dark, Math.min(1, 0.35 + r.under * 0.9));
      if (type === 'turnedup' && r.under < 0.75) col = mixc(col, deep, Math.exp(-Math.pow((Math.abs(c) - 0.5) / 0.2, 2)));
      return col;
    });
    return P;
  }

  /* ── the eyeballs ──
     Each eye socket holds a ball (skin-coloured: where the eye drawing doesn't cover it, it is the lid over it) that
     bulges out of the hollow to just behind the face's front. The eye markings (the white, the iris, the lids) are
     laid on it, so they sit on a round surface in the socket and turn away with the head instead of staying flat
     on the face and seeming to follow the viewer from the side. Deep-set eyes sit further back, protruding ones further out. */
  function eyeballs(S, d, skin) {
    /* the 2D eye's own shape (house-character.js EYE_GEO): sx, sy scale the white of the eye (5 × 4.2, with lids
       reaching 6.2 across), tilt turns it. The ball is that shape, a little larger all round, so the drawn white,
       iris and lids land on it and nothing of the drawing falls off its edge; its rim is buried in the socket
       and drawn with no outline, so it reads as the lid's curve and not as a ring round the eye. */
    const G = { round: { sx: 0.92, sy: 1.15 }, deepset: { sy: 0.9, z: -1.6 }, upturned: { tilt: 9 }, downturned: { tilt: -9 },
      monolid: { sy: 0.85 }, protruding: { sx: 1.05, sy: 1.2, z: 1.2 } }[d.eyeType] || {};
    const sx = G.sx || 1, sy = G.sy || 1, out = [], Y = -2;
    const rx = 6.6 * sx, ry = 5.6 * sy, rz = 6;   // a gentle curve, so it reads as the lid over the eye, not a ball
    for (const k of [1, -1]) {
      const x = k * S.ex, zf = S.front(x, Y) - 1.1 + (G.z || 0);   // the front of the ball, just behind the face's front
      const P = ellipsoid([x, -Y, zf - rz], [rx, ry, rz], skin, 0, 0, null, null, k * (G.tilt || 0) * Math.PI / 180);
      P.decal = 1; P.noHull = 1;
      out.push(P);
    }
    return out;
  }

  /* ── the ears ──
     A flat shape of the 2D ear's outline (oval, round, rectangular, triangular), thick at the rim and
     hollowed in the middle, standing at the side of the head and turned a little forward so its hollow
     shows from the front. */
  function earP(S, type, skin, k) {
    const O = (EAR_OUTLINE[type] || EAR_OUTLINE.oval)(), P = new Piece(skin);
    const c0 = O.reduce((a, p) => [a[0] + p[0] / O.length, a[1] + p[1] / O.length], [0, 0]);
    const ew = S.slice(-1) ? S.slice(-1).a : 29, al = 0.55;
    const L = [k * Math.cos(al), 0, Math.sin(al)], F = [-k * Math.sin(al), 0, Math.cos(al)];   // out of the ear's hollow; toward the face
    const C = [k * (ew + 0.6), -1 - c0[1], -6.5];
    const at = (u, v, lat) => { const th = u * Math.PI * 2, r = reach(O, c0, th) * v, x = Math.cos(th) * r, y = Math.sin(th) * r;
      return add(C, add(mul(F, x), add([0, -y, 0], mul(L, lat(v))))); };
    const outer = v => (1 - Math.pow(v, 8)) * (0.8 + 1.6 * v * v), inner = v => -1.3 * (1 - Math.pow(v, 6));
    const hollow = mixc(skin, [0, 0, 0], 0.22);
    P.grid(28, 7, (u, v) => at(u, v, outer), true, () => L, (u, v) => mixc(skin, hollow, Math.exp(-Math.pow((v - 0.35) / 0.3, 2))));
    P.grid(28, 7, (u, v) => at(u, v, inner), true, () => mul(L, -1));
    return P;
  }

  /* ── hair ──
     Every style starts from a cap: the skull grown by the hair's thickness, down to a
     hairline that runs from the forehead (hf) over the temples (hs) to the nape (hb), in 2D
     heights (y down). Then the style's own volumes. */
  function capPiece(S, col, o) {
    const P = new Piece(col), t = o.t;
    const hl = th => { const s = Math.sin(th), c = Math.cos(th); let h = o.hs + (s > 0 ? (o.hf - o.hs) * s * s : (o.hb - o.hs) * s * s); if (o.part) h += o.part * c * Math.max(0, s); return -h; };   // heights up → 2D y
    const top = S.top;
    P.grid(40, 18, (u, v) => {
      const th = u * Math.PI * 2, y0 = o.from != null ? Math.min(o.from, hl(th) - 0.5) : top + 0.4, y = y0 + (hl(th) - y0) * v;
      const p = S.point(th, y) || [0, -y, 0], q = S.slice(y) || { xc: 0, a: 1, zf: 1, zb: -1 };
      // grow outward from the slice's middle, and up at the top
      const d = norm([p[0] - q.xc, 0, p[2] - (q.zf + q.zb) / 2]), up = Math.max(0, 1 - (y - top) / 22);
      const k = t * (1 + (o.lift || 0) * up), wave = o.wave ? o.wave(th, y) : 0;
      return [p[0] + d[0] * (k + wave) * (1 - up * 0.6), p[1] + (k + wave) * up * 1.1 + (o.crown || 0) * up, p[2] + d[2] * (k + wave) * (1 - up * 0.6)];
    }, true, from(S.centre));
    if (o.from != null) return P;   // a band: open at the top
    // close the top
    const q0 = S.slice(top + 1) || { zf: 0, zb: 0 };
    P.fan([0, -top + t * (1 + (o.lift || 0)) * 1.1 + (o.crown || 0), (q0.zf + q0.zb) / 2], 0, 40, () => [0, 1, 0]);
    return P;
  }
  /* a curtain of hair hanging from the head down to y (2D), over the sides and the back,
     as a closed slab (outer surface, inner surface, edges); open over the face */
  function curtain(S, col, o) {
    const P = new Piece(col), th0 = o.from, th1 = o.to, nu = 30, nv = 16, T = o.thick || 3.5;
    const at = (th, y, off) => {
      if (o.tuck) { const k = Math.min(1, Math.max(0, (y - (o.jaw || 10)) / 25)), m = (th0 + th1) / 2; th += (m - th) * k * o.tuck; }
      const yy = Math.min(y, o.jaw || 10), p = S.point(th, yy) || [0, -yy, 0], q = S.slice(yy) || { xc: 0, zf: 0, zb: 0 };
      const d = norm([p[0] - q.xc, 0, p[2] - (q.zf + q.zb) / 2]);
      const below = Math.max(0, y - (o.jaw || 10)), flare = o.flare || 0;
      return [p[0] + d[0] * (off + below * flare), -y, p[2] + d[2] * (off + below * flare) + (below > 0 ? (o.back || 0) * below / 40 : 0)];
    };
    const Y = v => o.y0 + (o.y1 - o.y0) * v;
    const outer = (u, v) => at(th0 + (th1 - th0) * u, Y(v), o.off + T), inner = (u, v) => at(th0 + (th1 - th0) * u, Y(v), o.off);
    const base = () => P.pos.length / 3;
    const ax = p => [p[0], 0, p[2] - S.centre[2]];
    const b0 = base(); P.grid(nu, nv, outer, false, ax); const b1 = base(); P.grid(nu, nv, inner, false, p => mul(ax(p), -1));
    const NU = nu + 1;
    let T0 = P.idx.length;
    for (let i = 0; i < nu; i++) { const a = b0 + nv * NU + i, b = a + 1, c = b1 + nv * NU + i, d = c + 1; P.t(a, b, c); P.t(b, d, c); }      // the bottom edge
    P.orient(T0, () => [0, -1, 0]);
    for (const i of [0, nu]) {   // the front edges
      T0 = P.idx.length;
      for (let j = 0; j < nv; j++) { const a = b0 + j * NU + i, b = a + NU, c = b1 + j * NU + i, d = c + NU; P.t(a, b, c); P.t(b, d, c); }
      const th = i ? th1 : th0, tang = [-Math.sin(th), 0, Math.cos(th)];   // d/dθ of (cos θ, ·, sin θ)
      P.orient(T0, () => mul(tang, i ? 1 : -1));
    }
    return P;
  }
  const bumps = (n, amp) => (th, ph) => amp * (0.5 + 0.5 * Math.cos(n * th) * Math.cos(n * 0.8 * ph * 2));

  /* hair that hangs (as the 2D drawing's hanging pieces: tails, plaits, curls, the lengths below the jaw) is marked
     with the point it hangs from, pin (head units): it moves with the head but always hangs straight down
     (house-character-three.js places it so) */
  const hangs = (P, pin) => { P.hang = pin; return P; };
  /* a curtain that follows the head down to the jaw and hangs below it, bending smoothly in between: each vertex has
     a weight (hangW: 0 follows the head, 1 hangs straight down from pin), and the head's shader (house-character-
     three.js) turns it that far toward hanging, so the hair stretches round a tilt with no seam */
  const curtains = (S, col, o) => {
    const q = S.slice(o.jaw) || { zf: 0, zb: 0 }, P = curtain(S, col, o), w = [];
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let i = 1; i < P.pos.length; i += 3) w.push(sm(o.jaw - 4, o.jaw + 16, -P.pos[i]));
    P.hangW = w; P.pin = [0, -o.jaw, (q.zf + q.zb) / 2];
    return [P];
  };
  function hair(S, d, col, colHex, hat) {
    const out = [], st = d.hairStyle, big = !hat;
    const A = o => hat ? capPiece(S, col, Object.assign({}, o, { t: Math.min(o.t, 2.5), lift: 0, wave: null, from: -(HAT_LOW[hat] || 6) })) : capPiece(S, col, o);   // under a hat, only what shows below it
    const C0 = Math.PI * 0.8, C1 = Math.PI * 2.2;   // a curtain runs round the back, from in front of one ear to the other
    switch (st) {
      case 'bald': break;
      case 'buzz': { const P = A({ t: 0.5, hf: 24, hs: 2, hb: -18 }); recolour(P, mixc(col, LIN(d.__skin), 0.4)); out.push(P); break; }
      case 'crew': out.push(A({ t: 1.6, hf: 25, hs: 0, hb: -20 })); break;
      case 'short': out.push(A({ t: 2.6, hf: 20, hs: -2, hb: -18, lift: 0.4 })); break;
      case 'sidepart': out.push(A({ t: 3.2, hf: 16, hs: -4, hb: -18, part: 9, lift: 0.3 })); break;
      case 'pompadour': out.push(A({ t: 3, hf: 22, hs: -2, hb: -18 })); if (big) out.push(ellipsoid([0, 36, 6], [24, 13, 27], col, 0, -0.3)); break;
      case 'curly': out.push(A({ t: big ? 7 : 3.5, hf: 21, hs: -6, hb: -22, wave: big ? (th, y) => 2.2 * Math.cos(th * 9) * Math.cos(y * 0.5) : null })); break;
      case 'afro':
        out.push(A({ t: 3, hf: 26, hs: -2, hb: -14 }));
        /* a ball of hair round the head, as in 2D (centre 10 above the head's, r 44), but open in front:
           below the hairline its front is pressed back to frame the face, which stands out of it */
        if (big) out.push(ellipsoid([0, 10, -6], [44, 44, 42], col, 0, 0, (th, ph) => 0.04 * Math.cos(th * 11) * Math.sin(ph * 9), q => {
          const k = Math.min(1, Math.max(0, (q[1] - 14) / 18)), zmax = 6 + k * 60;
          if (q[2] > zmax) q[2] = zmax + (q[2] - zmax) * 0.12;
          return q; }));
        break;
      case 'bob':
        out.push(A({ t: 3.4, hf: 13, hs: -6, hb: -10, lift: 0.3 }));
        out.push(...curtains(S, col, { from: C0, to: C1, y0: -12, y1: 32, off: 2.5, thick: 4.5, jaw: 4, flare: 0.06, tuck: 0.15 }));
        break;
      case 'long':
        out.push(A({ t: 3.4, hf: 13, hs: -6, hb: -10, lift: 0.3 }));
        out.push(...curtains(S, col, { from: C0 - 0.05, to: C1 + 0.05, y0: -14, y1: 76, off: 2.5, thick: 4.5, jaw: 2, flare: 0.05, back: -3, tuck: 0.6 }));
        break;
      case 'ponytail':
        out.push(A({ t: 2.4, hf: 24, hs: -2, hb: -14 }));
        out.push(ellipsoid([0, 2, -31], [6.5, 6.5, 6.5], col));
        out.push(hangs(tube([[0, 2, -33], [0, -8, -40], [0, -24, -42], [0, -40, -40], [0, -54, -36]], [6, 7, 6.5, 5, 2.5], col), [0, 2, -33]));
        break;
      case 'bun': out.push(A({ t: 2.4, hf: 24, hs: -2, hb: -14 })); if (big) out.push(ellipsoid([0, 36, -18], [12, 11.5, 12], col)); break;
      case 'pigtails':
        out.push(A({ t: 2.6, hf: 22, hs: -4, hb: -14, part: 0 }));
        for (const k of [1, -1]) { out.push(ellipsoid([k * 29, 8, -8], [6, 6, 6], col)); out.push(hangs(tube([[k * 31, 6, -9], [k * 38, -10, -11], [k * 41, -30, -12], [k * 40, -52, -12], [k * 36, -74, -11]], [5.5, 6.5, 6, 5, 2.5], col), [k * 31, 6, -9])); }
        break;
      case 'ringlets':
        out.push(A({ t: 5, hf: 18, hs: -2, hb: -10, wave: (th, y) => 1.6 * Math.cos(th * 10) }));
        for (let i = 0; i < 12; i++) {   // spiral curls round the sides and back
          const th = C0 + (C1 - C0) * i / 11, p = S.point(th, 0), q = S.slice(0);
          const dd = norm([p[0] - q.xc, 0, p[2]]), r0 = add(p, mul(dd, 7)), pts = [], rs = [];
          for (let k = 0; k <= 14; k++) { const a = k * 1.5, rr = 2.5; pts.push([r0[0] + dd[0] * k * 0.5 + Math.cos(a) * rr, 2 - k * 4.2, r0[2] + dd[2] * k * 0.5 + Math.sin(a) * rr]); rs.push(3.8 - k * 0.12); }
          out.push(hangs(tube(pts, rs, col, 8), pts[0]));
        }
        break;
      case 'braids':
        out.push(A({ t: 2.6, hf: 24, hs: -2, hb: -16, part: 0 }));
        for (const k of [1, -1]) for (let i = 0; i < 9; i++) out.push(hangs(ellipsoid([k * (28 - Math.max(0, 2 - i) * 1.5), -12 - i * 8, -6], [4.8 - i * 0.12, 5.2, 4.4], col, 0, 0), [k * 28, -7, -6]));
        break;
      case 'dreadlocks':
        out.push(A({ t: 2.6, hf: 24, hs: -2, hb: -14 }));
        for (let i = 0; i < 13; i++) {
          const th = C0 + (C1 - C0) * i / 12, p = S.point(th, -4), q = S.slice(-4), dd = norm([p[0] - q.xc, 0, p[2]]);
          const r0 = add(p, mul(dd, 3)), L = 48;
          out.push(hangs(tube([r0, add(r0, add(mul(dd, 3), [0, -L * 0.5, 0])), add(r0, add(mul(dd, 5), [0, -L, 0]))], [3.6, 3.4, 3], col, 8), r0));
        }
        break;
    }
    return out;
  }
  function recolour(P, c) { for (let i = 0; i < P.col.length; i += 3) { P.col[i] = c[0]; P.col[i + 1] = c[1]; P.col[i + 2] = c[2]; } }

  /* ── beards: shells over the jaw, in hair colour; the mouth (a face marking) is laid on top ──
     top(θ) is the beard's upper edge (2D y) round the face, from the front (sin θ = 1) to the ears */
  const BEARDS = {
    beard: { t: 3.6, front: 23, side: -4, drop: 5 },
    fullbeard: { t: 4.6, front: 11, side: -8, drop: 7 },
    chinstrap: { t: 2.4, front: 27, side: 14, drop: 1 },
    chops: { t: 2.6, front: 99, side: -6, drop: 0, bottom: 21, ranges: [[-0.1, 0.3], [0.7, 1.1]] } };
  function beard(S, d, col) {
    const B = BEARDS[d.facialHair]; if (!B) return [];
    const P = new Piece(col, true);
    const top = th => { const s = Math.max(0, Math.sin(th)); return B.side + (B.front - B.side) * Math.pow(s, 3); };
    for (const [r0, r1] of B.ranges || [[-0.04, 1.04]]) {
      const a0 = r0 * Math.PI, a1 = r1 * Math.PI, lo = B.bottom || S.chin - 0.6;
      P.grid(B.ranges ? 10 : 36, 14, (u, v) => {
        const th = a0 + (a1 - a0) * u;
        const y0 = Math.min(top(th), lo - 1), y = y0 + (lo - y0) * v, p = S.point(th, y) || [0, -y, 0], q = S.slice(y) || { xc: 0, zf: 0, zb: 0 };
        const dd = norm([p[0] - q.xc, 0, p[2] - (q.zf + q.zb) / 2]), k = B.t * Math.min(1, v * 6, B.ranges ? Math.min(u, 1 - u) * 5 : 1);   // thin at its edges
        return [p[0] + dd[0] * k, p[1] - B.drop * v * v * Math.max(0, Math.sin(th)), p[2] + dd[2] * k];
      }, false, from(S.centre));
    }
    return [P];
  }

  /* ── hats ──  heights (f front, s sides, b back) are y up, as the hairlines */
  function hat(S, d) {
    const id = d.headwear; if (!id) return [];
    const HC = global.HouseCharacter, hexc = d.headwearColor || HW_COL[id] || '#666666', col = LIN(hexc), dark = LIN(shadeHex(hexc, -0.2));
    const dome = (f, s, b, t, lift, c, from) => capPiece(S, c || col, { t, hf: f, hs: s, hb: b, lift: lift || 0, from });
    /* a brim: a flat ring at height y, from r0 to r1 (an ellipse, a little longer front to back), dipping by dip at its rim */
    const brim = (y, r0, r1, zoff, c, dip, arc) => {
      const P = new Piece(c || col), a0 = arc ? arc[0] : 0, a1 = arc ? arc[1] : Math.PI * 2, w = !arc, th = 2.4;
      const at = (u, v, lo) => { const a = a0 + (a1 - a0) * u, r = r0 + (r1 - r0) * v; return [Math.cos(a) * r, y - (dip || 0) * v * v - (lo ? th : 0), Math.sin(a) * r * 1.05 + zoff]; };
      P.grid(w ? 40 : 20, 2, (u, v) => at(u, v, 0), w, () => [0, 1, 0]);
      P.grid(w ? 40 : 20, 2, (u, v) => at(u, v, 1), w, () => [0, -1, 0]);
      return P;
    };
    const out = [];
    switch (id) {
      case 'cap': out.push(dome(21, 10, 4, 3, 0.15)); out.push(brim(20, 18, 46, 4, dark, 4, [Math.PI * 0.18, Math.PI * 0.82])); break;
      case 'beanie': out.push(dome(18, 8, 2, 4, 0.5)); out.push(dome(18, 8, 2, 5.5, 0, dark, -22)); break;
      case 'sunhat': out.push(ellipsoid([0, 24, -3], [27, 30, 29], col, 0, 0, null, flat(19))); out.push(tube([[0, 19, -3], [0, 25, -3]], [28.6, 28.4], LIN('#8B5A2B'), 36)); out.push(brim(19, 24, 54, -3, col, 4)); break;
      case 'fedora': out.push(tube([[0, 17, -3], [0, 38, -3], [0, 47, -3], [0, 51, -3]], [28.5, 27.5, 24, 16], col, 36)); out.push(tube([[0, 19, -3], [0, 26, -3]], [29, 28.6], dark, 36)); out.push(brim(20, 26, 44, -3, col, -2)); break;
      case 'hardhat': out.push(ellipsoid([0, 19, -2], [31, 39, 33], col, 0, 0, null, flat(21))); out.push(ellipsoid([0, 46, -2], [4.5, 13, 26], dark, 0, 0, null, flat(34))); out.push(brim(22, 28, 39, 2, col, 0)); break;
      case 'bow': case 'headphones': case 'headset': {
        /* a band over the crown from ear to ear, just in front of the ears */
        const lift = HAIR_T[d.hairStyle] || 0, band = []; for (let i = 0; i <= 16; i++) { const a = Math.PI * i / 16, w = S.slice(-1).a + 2 + lift; band.push([Math.cos(a) * w, -1 + Math.sin(a) * (38 + lift * 1.6), 2]); }
        out.push(tube(band, band.map(() => id === 'bow' ? 2.2 : 2.8), col, 8));
        if (id === 'bow') { const b = band[11], tg = norm(sub(band[12], band[10])); for (const k of [-1, 1]) out.push(ellipsoid(add(b, mul(tg, k * 10)), [10, 6, 3.5], col, 0, 0, null, null, Math.atan2(tg[1], tg[0]))); out.push(ellipsoid(add(b, [0, 0, 1]), [4, 4, 4], dark)); }
        else for (const k of [1, -1]) out.push(ellipsoid([k * (S.slice(-1).a + 3 + lift * 0.6), -2, -2], [4.5, 11, 10], col));
        if (id === 'headset') out.push(tube([[33, -8, 2], [33, -22, 10], [24, -26, 22], [14, -25, 28]], [1.2, 1.2, 1.2, 1.2], col, 6), ellipsoid([12, -25, 29], [3.6, 2.8, 2.8], dark));
        break; }
      case 'bikehelmet': out.push(dome(21, 9, 4, 6, 0.6)); break;
      case 'headband': out.push(dome(20, 17, 15, 1.4 + (HAIR_T[d.hairStyle] || 0) * 1.25, 0, null, -27)); break;
    }
    return out;
  }
  /* keep only the part of a cap below y (a band) */
  function trim(P, y2d) {
    const keep = []; for (let i = 0; i < P.idx.length; i += 3) { const a = P.idx[i], b = P.idx[i + 1], c = P.idx[i + 2]; if (-P.pos[a * 3 + 1] > y2d && -P.pos[b * 3 + 1] > y2d && -P.pos[c * 3 + 1] > y2d) keep.push(a, b, c); }
    P.idx = keep; return P;
  }

  /* ── the whole head ── */
  function build(character) {
    const HC = global.HouseCharacter, d = HC.normalize(character);
    const skinHex = (HC.SKIN.find(s => s.id === d.skin) || HC.SKIN[2]).hex, skin = LIN(skinHex);
    const hairHex = (HC.HAIR.find(h => h.id === d.hairColor) || HC.HAIR[0]).hex, hcol = LIN(hairHex);
    d.__skin = skinHex;
    const eyeDx = { closeset: -1.8, wideset: 1.33 }[d.eyeType] || 0;
    const S = skull(d.faceShape, eyeDx), pieces = [];
    const masked = d.headwear === 'skimask';
    // the skull: from the crown to the chin, round
    const head = new Piece(skin, true), NU = 40, NV = 36;
    head.grid(NU, NV, (u, v) => { const y = S.top + 0.3 + (S.chin - 0.3 - S.top - 0.3) * (1 - Math.cos(v * Math.PI)) / 2; return S.point(u * Math.PI * 2, y) || [0, -y, 0]; }, true, from(S.centre));
    const st = S.slice(S.top + 0.3), sb = S.slice(S.chin - 0.3);
    head.fan([0, -S.top, (st.zf + st.zb) / 2], 0, NU, () => [0, 1, 0]); head.fan([sb.xc, -S.chin, (sb.zf + sb.zb) / 2], NV * NU, NU, () => [0, -1, 0]);
    pieces.push(head);
    pieces.push(noseP(S, d.noseType, skin));
    eyeballs(S, d, skin).forEach(P => pieces.push(P));
    for (const k of [1, -1]) pieces.push(earP(S, d.earType, skin, k));
    // hair and hat
    const hasHat = FULL_HATS.includes(d.headwear);
    if (d.headwear !== 'skimask' && d.upperGarment !== 'hoodieup') hair(S, d, hcol, hairHex, hasHat && d.headwear).forEach(P => pieces.push(P));
    if (!masked) beard(S, d, hcol).forEach(P => pieces.push(P));
    hat(S, d).forEach(P => pieces.push(P));
    if (masked) { const mc = LIN(d.headwearColor || HW_COL.skimask); pieces.forEach(P => recolour(P, mc)); }
    return { pieces, features: features(HC, d), skull: S };
  }

  /* the face markings: the 2D front head, bald and bare, without the skin of the face and ears
     (the 3D skull is the skin; an eyelid becomes a mask on the eye under it, see lidMasks) and without the nose lines (the 3D nose is modelled), in the head's own
     coordinates over FX0 … FY0 (FW × FH) */
  const FX0 = -42, FY0 = -44, FW = 84, FH = 96;
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const NOSE_LINES = new RegExp(`<path d="(?:${NOSE_FRONT.map(reEsc).join('|')})"[^>]*/>|<ellipse cx="-?1\\.7" cy="8\\.9"[^>]*/>`, 'g');
  /* The skin goes (the 3D skull is the skin), but an eyelid is skin drawn over the eye: painted as it is, it would
     be a flat patch of skin colour that never matches the shaded surface under it. So each lid (skin with no
     outline, after an eye's white) becomes a mask on the eye drawn before it: the white and the iris are cut
     away where the lid covers them, and the eyeball's own surface shows there, shaded like the rest of the face.
     The lid's edge line, drawn after it, stays. */
  let MID = 0;
  function lidMasks(g, skinHex) {
    const re = new RegExp(`<ellipse[^>]*fill="#fff"[^>]*/>|<(?:ellipse|rect|path)[^>]*fill="${skinHex}"[^>]*/>`, 'gi');
    let out = '', last = 0, open = -1, m;
    while ((m = re.exec(g))) {
      out += g.slice(last, m.index); last = re.lastIndex;
      const tag = m[0];
      if (!tag.includes(`fill="${skinHex}"`)) { open = out.length; out += tag; continue; }   // an eye's white: an eye starts here
      if (!/ stroke="none"/.test(tag) || open < 0) continue;                                // the face's or an ear's skin: dropped
      const id = 'hh3lid' + (++MID), B = 'x="-500" y="-500" width="1000" height="1000"';
      out = out.slice(0, open) + `<mask id="${id}" maskUnits="userSpaceOnUse" ${B}><rect ${B} fill="#fff"/>${tag.replace(/fill="[^"]*"/, 'fill="#000"')}</mask><g mask="url(#${id})">` + out.slice(open) + '</g>';
    }
    return out + g.slice(last);
  }
  function features(HC, d0) {
    const d = JSON.parse(JSON.stringify(d0));
    HC.JOINTS.forEach(([k]) => { d.joints[k] = 0; });
    if (BEARDS[d.facialHair]) d.facialHair = 'none';
    const masked = d0.headwear === 'skimask';
    Object.assign(d, { hairStyle: 'bald', headwear: masked ? 'skimask' : null, upperGarment: null, torsoOrientation: 0, pelvisOrientation: 0, back: false, head: 'front', held: { left: null, right: null }, prop: null, headNod: 0, flipped: false });
    const svg = HC.render(d), pv = HC.pivots(d).neck, HS = d.height === 0 ? 0.9 : [0.96, 0.98, 1, 1.02, 1.04][d.height - 1], cx = pv.x, cy = pv.y - 50 * HS;
    const skinHex = (HC.SKIN.find(s => s.id === d.skin) || HC.SKIN[2]).hex;
    const open = svg.search(/<g transform="translate\([^)]*\)" stroke-width/), defs = svg.slice(svg.indexOf('</title>') + 8, open);
    const openTag = svg.slice(open, svg.indexOf('>', open) + 1);
    const inner = svg.slice(svg.indexOf('>', open) + 1, groupEnd(svg, open) - 4), keep = [];
    for (let i = 0; i < inner.length;) {
      const st = inner.indexOf('<g', i); if (st < 0) break;
      const e = groupEnd(inner, st), g = inner.slice(st, e);
      if (/^<g[^>]*data-joint="neck"/.test(g) && !/^<g[^>]*><circle cx="0" cy="4"/.test(g))
        keep.push(masked ? g : lidMasks(g, skinHex).replace(NOSE_LINES, ''));   // no skin: the 3D skull is the skin (a ski mask: the 2D mask, with its eye opening, laid on the face)
      i = e;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${FEAT_W}" height="${FEAT_H}" viewBox="${cx + FX0 * HS} ${cy + FY0 * HS} ${FW * HS} ${FH * HS}">${defs}${openTag}${keep.join('')}</g></svg>`;
  }
  const FEAT_W = 140, FEAT_H = 160;
  function groupEnd(s, i) {
    let depth = 0; const re = /<g[\s>]|<\/g>/g; re.lastIndex = i;
    for (let m; (m = re.exec(s));) { if (m[0] === '</g>') { if (--depth === 0) return re.lastIndex; } else depth++; }
    return s.length;
  }

  global.HouseHead3D = { build, features: c => features(global.HouseCharacter, global.HouseCharacter.normalize(c)), FEAT: { x0: FX0, y0: FY0, w: FW, h: FH, pw: FEAT_W, ph: FEAT_H } };
})(typeof window !== 'undefined' ? window : globalThis);
