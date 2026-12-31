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
  const earLen = type => { const O = (EAR_OUTLINE[type] || EAR_OUTLINE.oval)(); let a = Infinity, b = -Infinity; for (const p of O) { a = Math.min(a, p[1]); b = Math.max(b, p[1]); } return b - a; };
  function ring(f) { const o = []; for (let i = 0; i < 48; i++) o.push(f(i / 48 * Math.PI * 2)); return o; }
  const HW_COL = { motohelmet: '#222222', cap: '#0066CC', beanie: '#CC0000', sunhat: '#FFFFCC', hardhat: '#FFCC00', fedora: '#666666', bikehelmet: '#CC0000', headband: '#FF66CC', bow: '#CC0000', headphones: '#333333', headset: '#333333', skimask: '#333333' };
  const FULL_HATS = ['cap', 'beanie', 'sunhat', 'hardhat', 'fedora', 'bikehelmet', 'skimask'];
  /* where each hat's edge is (heights up, front / sides / back, as the hats' own shapes below): hair under a hat starts a
     little above it, inside the hat, so no bare band shows between the hair and the hat */
  const HAT_EDGE = { cap: [14, 8, 4], beanie: [18, 8, 2], sunhat: [19, 19, 19], fedora: [17, 17, 17], hardhat: [16, 16, 16], bikehelmet: [23, 12, 7] };
  const hatEdgeY = (hat, th) => { const E = HAT_EDGE[hat] || [6, 6, 6], s = Math.sin(th), h = E[1] + (s > 0 ? (E[0] - E[1]) * s * s : (E[2] - E[1]) * s * s);
    return -(4 + (h - 4) * 1.03 + 2.5); };   // (2D y; the hats are 3% larger about the head's middle, y 4)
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
  function skull(faceShape, eyeDx, sock) {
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
        const dent = k => 3.6 * (sock || 1) * Math.exp(-Math.pow((x - k * ex) / 7.5, 2) - Math.pow((y + 2) / 7, 2));   // shallow: the eyeball fills it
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
    /* The eye's own shape (house-character.js EYE_GEO, per eye type): sx, sy scale the white of the eye (5 × 4.2, with lids
       reaching 6.2 across), tilt turns it. The ball is that shape, a little larger all round, so the drawn white, iris and
       lids land on it and nothing of the drawing falls off its edge; its rim is buried in the socket and drawn with no
       outline, so it reads as the lid's curve and not as a ring round the eye.
       Per eye type: z sets it back or forward in the socket (the socket itself is deeper or shallower: skull()), rz how far
       it bulges; a hooded eye has a fold of skin over its upper lid, a protruding one a bulge under it.
       The ball is the same whatever the expression (d.eyes): only the markings on it change, so a face can change its eyes
       (and blink) by repainting its markings, without building the head again. It is the open eye's ball: the open eye's
       white (5 × 4.2) and its lids (to 6.2 across) lie well inside it; the wide eye's white is drawn a little smaller in
       3D than in 2D (features(): 0.88 of its height) so it stays off the ball's steep rim; narrow, sad and angry eyes are
       lids (masks) over the same white; closed and happy ones are a lid line on the ball, which reads as the lid over it. */
    const G = { round: { sx: 0.92, sy: 1.15, rz: 7 }, deepset: { sy: 0.9, z: -1.8, rz: 5.4 }, upturned: { tilt: 9 }, downturned: { tilt: -9 },
      monolid: { sy: 0.85, rz: 4.6, z: -0.3 }, protruding: { sx: 1.05, sy: 1.2, z: 1.3, rz: 7 }, hooded: { sy: 0.95, z: -0.5 } }[d.eyeType] || {};
    const out = [], Y = -2;
    for (const k of [1, -1]) {
      const sx = G.sx || 1, sy = G.sy || 1;
      const rx = 6.6 * sx, ry = 5.6 * sy, rz = G.rz || 6;   // a gentle curve, so it reads as the lid over the eye, not a ball
      const x = k * S.ex, zf = S.front(x, Y) - 1.1 + (G.z || 0);   // the front of the ball, just behind the face's front
      const P = ellipsoid([x, -Y, zf - rz], [rx, ry, rz], skin, 0, 0, null, null, k * (G.tilt || 0) * Math.PI / 180);
      P.decal = 1; P.noHull = 1; P.shine = 1;   // (a glint where the eye's white and iris are drawn: house-character-three.js)
      out.push(P);
      if (d.eyeType === 'hooded') {   // the fold of skin over the upper lid, just under the brow
        const F = ellipsoid([x, -Y + ry * 0.78, zf - 2.2], [rx * 1.04, 1.9, 3.2], skin, 0, 0, null, null, k * (G.tilt || 0) * Math.PI / 180); F.decal = 1; F.noHull = 1; out.push(F); }
      if (d.eyeType === 'protruding') {   // the bulge under the lower lid
        const B = ellipsoid([x, -Y - ry * 0.95, zf - 2.4], [rx * 0.85, 1.7, 2.8], skin); B.decal = 1; B.noHull = 1; out.push(B); }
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
  /* the 2D front hairlines (house-character.js hair(), front view), side to side (+x first): seen from the front,
     the 3D hairline is this curve, so it runs as flat across the forehead and as straight down the temples as in 2D */
  const HAIRLINE = {
    crew: 'M27.5,-2C27,-14 14,-25 0,-25C-14,-25 -27,-14 -27.5,-2', buzz: 'M27.5,0C27,-14 14,-26 0,-26C-14,-26 -27,-14 -27.5,0',
    short: 'M27.5,4C27,-10 20,-20 10,-22L4,-18.5L-3,-23L-10,-19.5C-20,-20 -27,-10 -27.5,4',
    sidepart: 'M27.5,6C28,-8 24,-19 13,-26C4,-15 -14,-11 -28,-5L-31.5,6', pompadour: 'M27.5,4C27,-12 14,-24 0,-24C-14,-24 -27,-12 -27.5,4',
    curly: 'M27.5,4C27,-12 23,-20 18,-23.5L-18,-23.5C-23,-20 -27,-12 -27.5,4', bob: 'M27,10L27,-11Q27,-15 22,-15L-22,-15Q-27,-15 -27,-11L-27,10',
    long: 'M27,8C27,-10 16,-22 0,-29C-16,-22 -27,-10 -27,8', pigtails: 'M27,6C27,-10 16,-22 0,-29C-16,-22 -27,-10 -27,6',
    braids: 'M27,6C27,-10 14,-24 1,-25L0,-31L-1,-25C-14,-24 -27,-10 -27,6', dreadlocks: 'M27,6C27,-12 14,-24 0,-26C-14,-24 -27,-12 -27,6',
    ponytail: 'M27.5,2C27,-12 14,-23 0,-23C-14,-23 -27,-12 -27.5,2' };
  HAIRLINE.afro = HAIRLINE.curly; HAIRLINE.ringlets = HAIRLINE.long; HAIRLINE.bun = HAIRLINE.ponytail;
  /* a front curve (2D points, any x order) as y at x; beyond its ends, the end's y */
  function curveY(pts) {
    let lo = pts[0], hi = pts[0]; for (const q of pts) { if (q[0] < lo[0]) lo = q; if (q[0] > hi[0]) hi = q; }
    return x => {
      if (x >= hi[0]) return hi[1]; if (x <= lo[0]) return lo[1];
      let best = null;   // the highest crossing (a vertical run, as a bob's fringe at its sides, counts at its top)
      for (let k = 0; k < pts.length - 1; k++) { const a = pts[k], b = pts[k + 1];
        if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) { const y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); if (best == null || y < best) best = y; } }
      return best == null ? hi[1] : best;
    };
  }
  /* the hairline (2D y) round the head at angle th: over the front half it is the 2D front curve at the point's x,
     from the sides to the nape it falls to hb as before */
  function hairlineFn(S, o) {
    if (!o.line) return th => { const s = Math.sin(th), c = Math.cos(th); let h = o.hs + (s > 0 ? (o.hf - o.hs) * s * s : (o.hb - o.hs) * s * s); if (o.part) h += o.part * c * Math.max(0, s); return -h; };
    const f = curveY(samplePath(o.line, 12)), ys = (f(99) + f(-99)) / 2;
    return th => {
      const s = Math.sin(th), c = Math.cos(th);
      if (s <= 0) { const y0 = c >= 0 ? f(99) : f(-99); return y0 + (-o.hb - y0) * s * s; }
      let y = ys; for (let k = 0; k < 4; k++) { const p = S.point(th, y); if (!p) break; y = f(p[0]); }   // the curve's y where the point is
      return y;
    };
  }
  function capPiece(S, col, o) {
    const P = new Piece(col), t = o.t;
    const hl = hairlineFn(S, o);   // 2D y
    const top = S.top;
    P.grid(o.line ? 72 : 40, 18, (u, v) => {
      /* (a band under a hat runs from the hat's edge down to the hairline; where the hairline is higher than the hat's edge
         there is no hair to show, so the band has no height there, instead of a sliver showing on the forehead) */
      const th = u * Math.PI * 2, y0 = o.from != null ? (typeof o.from === 'function' ? o.from(th) : o.from) : top + 0.4, y = y0 + ((o.from != null ? Math.max(hl(th), y0) : hl(th)) - y0) * v;
      const p = S.point(th, y) || [0, -y, 0], q = S.slice(y) || { xc: 0, a: 1, zf: 1, zb: -1 };
      // grow outward from the slice's middle, and up at the top
      const d = norm([p[0] - q.xc, 0, p[2] - (q.zf + q.zb) / 2]), up = Math.max(0, 1 - (y - top) / 22);
      const k = t * (1 + (o.lift || 0) * up), wave = o.wave ? o.wave(th, y) : 0;
      return [p[0] + d[0] * (k + wave) * (1 - up * 0.6), p[1] + (k + wave) * up * 1.1 + (o.crown || 0) * up, p[2] + d[2] * (k + wave) * (1 - up * 0.6)];
    }, true, from(S.centre));
    if (o.from != null) return P;   // a band: open at the top
    // close the top
    const q0 = S.slice(top + 1) || { zf: 0, zb: 0 };
    P.fan([0, -top + t * (1 + (o.lift || 0)) * 1.1 + (o.crown || 0), (q0.zf + q0.zb) / 2], 0, o.line ? 72 : 40, () => [0, 1, 0]);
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
    /* blend: [from, to, cap] — between those heights the curtain grows out of the cap: at its top it lies inside the cap
       (its outside flush with the cap's, cap thick), swelling to its own thickness by `to`, so no step or gap shows */
    const bl = o.blend, sm = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
    const offs = y => { if (!bl) return [o.off, o.off + T]; const k = sm((y - bl[0]) / (bl[1] - bl[0])); return [0.6 + (o.off - 0.6) * k, bl[2] + (o.off + T - bl[2]) * k]; };
    const outer = (u, v) => at(th0 + (th1 - th0) * u, Y(v), offs(Y(v))[1]), inner = (u, v) => at(th0 + (th1 - th0) * u, Y(v), offs(Y(v))[0]);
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
    const A = o => { o = Object.assign({ line: HAIRLINE[st] }, o); return hat ? capPiece(S, col, Object.assign({}, o, { t: Math.min(o.t, 2.5), lift: 0, wave: null, from: th => hatEdgeY(hat, th) })) : capPiece(S, col, o); };
    const hairY = hairlineFn(S, { line: HAIRLINE[st], hb: -14 });   // where the cap ends round the head (2D y), for the hanging lengths
    /* a fixed length of hair from the cap's edge down to where a hanging length starts (at top, a point offset out from
       the skull by off at angle th), so no gap shows between them; nothing when the cap already reaches that low */
    const bridge = (th, top, off, r) => {
      const y0 = hairY(th) - 1, y1 = -top[1]; if (y1 - y0 < 1.5 || hat) return;
      const pts = [], rs = [];
      /* it starts inside the cap (close to the skull, thin) and swells out to the length's own size, so it grows out of the hair */
      for (let k = 0; k <= 6; k++) { const f = k / 6, e = f * f * (3 - 2 * f), y = y0 + (y1 - y0) * f, p = S.point(th, y) || [0, -y, 0], q = S.slice(y) || { xc: 0, zf: 0, zb: 0 }, dd = norm([p[0] - q.xc, 0, p[2] - (q.zf + q.zb) / 2]);
        pts.push(k === 6 ? top : add(p, mul(dd, 1.2 + (off - 1.2) * e))); rs.push(Math.max(1.6, r * (0.45 + 0.55 * e))); }
      out.push(tube(pts, rs, col, 8));
    };   // under a hat, only what shows below it
    const C0 = Math.PI * 0.8, C1 = Math.PI * 2.2;   // a curtain runs round the back, from in front of one ear to the other
    switch (st) {
      case 'bald': break;
      case 'buzz': { const P = A({ t: 0.5, hf: 24, hs: 2, hb: -18 }); recolour(P, mixc(col, LIN(d.__skin), 0.4)); out.push(P); break; }
      case 'crew': out.push(A({ t: 1.6, hf: 25, hs: 0, hb: -20 })); break;
      case 'short': out.push(A({ t: 2.6, hf: 20, hs: -2, hb: -18, lift: 0.4 })); break;
      case 'sidepart': out.push(A({ t: 3.2, hf: 16, hs: -4, hb: -18, part: 9, lift: 0.3 })); break;
      case 'pompadour': out.push(A({ t: 3, hf: 22, hs: -2, hb: -18 })); if (big) out.push(ellipsoid([0, 36, 6], [24, 13, 27], col, 0, -0.3)); break;
      case 'curly': out.push(A({ t: big ? 7 : 3.5, hf: 21, hs: -6, hb: -22, wave: big ? (th, y) => 2.2 * Math.cos(th * 9) * Math.cos(y * 0.5) : null }));
        if (!big) { const ew = S.slice(-1) ? S.slice(-1).a : 29;   // under a hat, as in 2D: two round curls each side, over the ears
          for (const k of [1, -1]) for (const [y, z] of [[1, -4], [-9, -5]]) out.push(ellipsoid([k * (ew + 2.5), y, z], [6.5, 6.5, 7.5], col, 0, 0, bumps(5, 0.06))); }
        break;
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
        out.push(...curtains(S, col, { from: C0, to: C1, y0: hat ? -12 : -26, y1: 32, off: 2.5, thick: 4.5, jaw: 4, flare: 0.06, tuck: 0.15, blend: hat ? null : [-26, -6, 3.2] }));   // (from up under the cap: no gap; under a hat, from below it)
        break;
      case 'long':
        out.push(A({ t: 3.4, hf: 13, hs: -6, hb: -10, lift: 0.3 }));
        out.push(...curtains(S, col, { from: C0 - 0.05, to: C1 + 0.05, y0: hat ? -14 : -28, y1: 76, off: 2.5, thick: 4.5, jaw: 2, flare: 0.05, back: -3, tuck: 0.6, blend: hat ? null : [-28, -8, 3.2] }));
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
          bridge(th, pts[0], 7, 3.8);   // the front ones: up to the hairline, no gap above them
        }
        break;
      case 'braids':
        out.push(A({ t: 2.6, hf: 24, hs: -2, hb: -16, part: 0 }));
        /* pinned behind the ears: 1.2 ear lengths further back and one ear length higher than below the ear, resting on the skull */
        /* and 1.5 ear lengths further apart than on the skull (0.75 each side), with a root from the skull out to each */
        { const E = earLen(d.earType), z0 = -6 - 1.2 * E, y0 = -12 + E, spread = 0.75 * E;
          const xAt = (y, z) => { let best = 28, bd = Infinity; for (let i = 0; i <= 60; i++) { const p = S.point(-Math.PI / 2 + Math.PI / 2 * i / 60, -y); if (p && Math.abs(p[2] - z) < bd) { bd = Math.abs(p[2] - z); best = p[0]; } } return best; };
          for (const k of [1, -1]) for (let i = 0; i < 9; i++) { const y = y0 - i * 8, x = (i < 3 ? xAt(y, z0) : xAt(y0 - 16, z0)) - 1;
            out.push(hangs(ellipsoid([k * (x + spread - Math.max(0, 2 - i) * 1.5), y, z0], [4.8 - i * 0.12, 5.2, 4.4], col, 0, 0), [k * (xAt(y0 + 5, z0) + spread), y0 + 5, z0])); }
          for (const k of [1, -1]) { const xs = xAt(y0 + 4, z0) - 2, root = [[k * xs, y0 + 4, z0], [k * (xs + spread * 0.5), y0 + 3, z0], [k * (xAt(y0, z0) - 1 + spread - 3), y0 + 1, z0]];
            out.push(hangs(tube(root, [3.2, 3.6, 4.2], col, 8), [k * (xAt(y0 + 5, z0) + spread), y0 + 5, z0])); } }
        break;
      case 'dreadlocks':
        out.push(A({ t: 2.6, hf: 24, hs: -2, hb: -14 }));
        for (let i = 0; i < 13; i++) {
          const th = C0 + (C1 - C0) * i / 12, p = S.point(th, -4), q = S.slice(-4), dd = norm([p[0] - q.xc, 0, p[2]]);
          const r0 = add(p, mul(dd, 3)), L = 48;
          /* each starts as a root inside the cap, 7 higher and close to the skull, so it grows out of the hair (no flat top) */
          const pr = S.point(th, -11) || p, qr = S.slice(-11) || q, dr = norm([pr[0] - qr.xc, 0, pr[2]]), root = add(pr, mul(dr, 0.8));
          out.push(hangs(tube([root, add(mul(add(root, r0), 0.5), mul(dd, 1)), r0, add(r0, add(mul(dd, 3), [0, -L * 0.5, 0])), add(r0, add(mul(dd, 5), [0, -L, 0]))], [1.8, 3, 3.6, 3.4, 3], col, 8), r0));
          bridge(th, r0, 3, 3.6);
        }
        break;
    }
    return out;
  }
  /* ── eyewear (house-character.js EYEWEAR, eyewearSVG): frames and lenses as the 2D front draws them, in front of the eyes,
     their temples back along the sides of the head to behind the ears. The lenses are glass (P.glass: drawn see-through,
     with reflections, house-character-three.js), tinted as in 2D at its opacity; shields and sports lenses shade from the
     tint at the temples to a 60° hue turn at the nose. Plain glasses are a little curved, wraparounds more. ── */
  const hueRot = (hex, deg) => {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, dl = mx - mn;
    let h = 0, sat = 0; if (dl) { sat = dl / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; h *= 60; }
    h = ((h + deg) % 360 + 360) % 360; const c = (1 - Math.abs(2 * l - 1)) * sat, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    const [R, G, B] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return '#' + [R, G, B].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
  };
  function eyewear(S, d, nose) {
    const HC = global.HouseCharacter, E = (HC.EYEWEAR || {})[d.eyewear]; if (!E) return [];
    const out = [], fc = LIN(E.frame), tint = d.eyewearColor || E.lens, wrap = E.shape === 'shield' || E.shape === 'sport';
    const metal = E.shape === 'aviator' || E.shape === 'round';
    /* outlines (2D, y down), each lens's: m = +1 where its outer corner is on +x */
    const rect = (cx) => { const o = [], r = 2.5, x0 = cx - 7, x1 = cx + 7, y0 = -7.5, y1 = 3.5;
      for (const [qx, qy, a0] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]]) for (let k = 0; k <= 5; k++) { const a = (a0 + 18 * k) * Math.PI / 180; o.push([qx + r * Math.cos(a), qy + r * Math.sin(a)]); }
      return o; };
    const circ = cx => Array.from({ length: 32 }, (_, i) => [cx + 6.6 * Math.cos(i / 32 * Math.PI * 2), -2 + 6.6 * Math.sin(i / 32 * Math.PI * 2)]);
    const path = dd => { const p = samplePath(dd, 6); if (Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.01) p.pop(); return p; };
    const avi = (cx, m) => path(`M${cx - m * 7},-7.5Q${cx},-9 ${cx + m * 7.5},-7Q${cx + m * 9},0 ${cx + m * 4},5Q${cx - m},7.5 ${cx - m * 5.5},3.5Q${cx - m * 8},-2 ${cx - m * 7},-7.5`);
    const sport = (cx, m) => path(`M${cx - m * 7.5},-7.5L${cx + m * 9},-6.5Q${cx + m * 10.5},-1 ${cx + m * 6},3.6Q${cx - m},5.6 ${cx - m * 7},2L${cx - m * 7.5},-7.5`);
    const lenses = E.shape === 'shield' ? [path('M-22,-8.5Q0,-11.5 22,-8.5Q24,0 17.5,4Q9,6.5 3,1.5Q0,-0.5 -3,1.5Q-9,6.5 -17.5,4Q-24,0 -22,-8.5')]
      : [-1, 1].map(k => E.shape === 'round' ? circ(k * 11.5) : E.shape === 'aviator' ? avi(k * 11.5, k) : E.shape === 'sport' ? sport(k * 11.5, k) : rect(k * 11.5));
    /* the lens's surface: z in front of the face over the whole of it (the brow, the cheeks) and curving back toward the
       temples; the nose's bridge stays behind it */
    let zf = -1e9; for (const L of lenses) for (const [x, y] of L) zf = Math.max(zf, S.front(x, y) + 2.0);
    for (let i = 0; i < nose.pos.length; i += 3) if (Math.abs(nose.pos[i]) < 4 && nose.pos[i + 1] > 3 && nose.pos[i + 1] < 7) zf = Math.max(zf, nose.pos[i + 2] + 0.6);   // (resting on the nose's bridge: the rest of the nose stands out in front)
    const curv = wrap ? 0.016 : 0.006, zAt = x => zf - curv * x * x;
    const lift = 0.15;
    const lensCol = x => { const c = wrap ? hueRot(tint, 60 * Math.max(0, 1 - Math.abs(x) / 20)) : tint; return LIN(c); };
    for (const L of lenses) {   // the glass: a fan from its middle, both faces
      const P = new Piece(LIN(tint)); P.glass = 1; P.alpha = [];
      let cx = 0, cy = 0; for (const [x, y] of L) { cx += x; cy += y; } cx /= L.length; cy /= L.length;
      if (E.shape === 'shield') cy = -4;
      const put = (x, y, dz) => { P.v([x, -y, zAt(x) + dz], lensCol(x)); P.alpha.push(E.op); };
      put(cx, cy, 0); L.forEach(([x, y]) => put(x, y, 0));
      const n = L.length; for (let i = 0; i < n; i++) P.t(0, 1 + i, 1 + (i + 1) % n);
      out.push(P);
      // the rim round it (as the 2D stroke: 1.6, aviators 1.1, wraparounds 1.4)
      const rr = (E.shape === 'aviator' ? 1.1 : wrap ? 1.4 : 1.6) / 2, rim = L.concat([L[0]]).map(([x, y]) => [x, -y, zAt(x) + lift]);
      const R = tube(rim, rim.map(() => rr), fc, 6); if (metal) R.shine = 1; out.push(R);
    }
    const bar = (dd, r) => { const pts = samplePath(dd, 8).map(([x, y]) => [x, -y, zAt(x) + 0.4]); const T = tube(pts, pts.map(() => r), fc, 6); if (metal) T.shine = 1; out.push(T); };
    if (E.shape === 'aviator') bar('M-4.5,-6.5L4.5,-6.5', 0.55);
    if (!wrap) bar(E.shape === 'aviator' ? 'M-4.5,-2.5Q0,-4.5 4.5,-2.5' : 'M-4.5,-3Q0,-5.5 4.5,-3', E.shape === 'aviator' ? 0.55 : 0.8);
    if (E.shape === 'shield') bar('M-21.6,-8.2Q0,-11.2 21.6,-8.2', 1.3);
    if (E.shape === 'sport') bar('M-4,-5Q0,-7 4,-5', 1.3);
    /* the temples: from the frame's outer edge out to the side of the head (over any hair there), back above the ear and
       down a little behind it */
    const hx = wrap ? 21.5 : E.shape === 'round' ? 18 : 18.5, hy = wrap ? -6 : -3, hairT = d.hairStyle && d.hairStyle !== 'bald' ? (HAIR_T[d.hairStyle] || 0) : 0;
    for (const k of [1, -1]) {
      const pts = [[k * hx, -hy, zAt(hx) + 0.3]];
      for (let i = 0; i <= 10; i++) {
        const th = (Math.PI / 2) * (1 - i / 10) * 0.62 - (i / 10) * 0.42, y2 = hy - 1 + (i > 8 ? (i - 8) * 3 : 0), p = S.point(k > 0 ? th : Math.PI - th, y2); if (!p) continue;
        const q = S.slice(y2) || { xc: 0, zf: 0, zb: 0 }, dd = norm([p[0] - q.xc, 0, p[2] - (q.zf + q.zb) / 2]), off = 1.4 + hairT * Math.min(1, i / 4);
        const pt = [p[0] + dd[0] * off, p[1], p[2] + dd[2] * off];
        if (i === 0 && Math.abs(pt[0]) < hx) continue;
        pts.push(pt);
      }
      const T = tube(pts, pts.map(() => wrap ? 1.2 : 0.8), fc, 6); if (metal) T.shine = 1; out.push(T);
    }
    return out;
  }
  function recolour(P, c) { for (let i = 0; i < P.col.length; i += 3) { P.col[i] = c[0]; P.col[i + 1] = c[1]; P.col[i + 2] = c[2]; } }

  /* ── beards: shells over the jaw, in hair colour; the mouth (a face marking) is laid on top ──
     top(θ) is the beard's upper edge (2D y) round the face, from the front (sin θ = 1) to the ears */
  const BEARDS = {
    /* the short and the full beard's upper edge is the 2D one (house-character.js facial(), front view): level from the
       sideburns (y0) to wi (the face's half-width there, less 3.5), then down the cheeks to the moustache. The full beard
       grows thicker down the jaw (2D: 0.45 px for each px below y 8), so its chin hangs well below the face's */
    beard: { t: 3.6, front: 23, side: -4, drop: 5, y0: -2, edge: (wi, k) => `M${wi},-2C${wi - 1.5},8 ${18 * k},13 11,14.5Q0,10 -11,14.5C${-18 * k},13 ${-wi + 1.5},8 ${-wi},-2` },
    fullbeard: { t: 4.6, front: 11, side: -8, drop: 12, grow: 0.45, y0: -4, edge: (wi, k) => `M${wi},-4C${wi - 1.5},8 ${18 * k},12 11,13.5Q0,9.5 -11,13.5C${-18 * k},12 ${-wi + 1.5},8 ${-wi},-4` },
    chinstrap: { t: 2.4, front: 27, side: 14, drop: 1 },
    chops: { t: 2.6, front: 99, side: -6, drop: 0, bottom: 21, ranges: [[-0.1, 0.3], [0.7, 1.1]] } };
  /* where a point (2D x, y) is against the mouth: below 1 inside the ellipse round the lips (the widest mouth, the grin:
     x ±9.5, y 17.5–28.5) */
  const mouthE = (x, y) => (x / 10.2) ** 2 + ((y - 23) / 6.4) ** 2, smooth01 = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
  function beard(S, d, col) {
    const B = BEARDS[d.facialHair]; if (!B) return [];
    const P = new Piece(col, true);
    let top = th => { const s = Math.max(0, Math.sin(th)); return B.side + (B.front - B.side) * Math.pow(s, 3); };
    if (B.edge) {
      const q = S.slice(B.y0) || { a: 29 }, wi = q.a - 3.5, f = curveY(samplePath(B.edge(wi, wi / 25.5), 12));
      top = th => { let y = 8; for (let k = 0; k < 4; k++) { const p = S.point(th, y); if (!p) break; y = Math.max(B.y0, f(p[0])); } return Math.sin(th) < 0.05 ? B.y0 : y; };
    }
    for (const [r0, r1] of B.ranges || [[-0.04, 1.04]]) {
      const a0 = r0 * Math.PI, a1 = r1 * Math.PI, lo = B.bottom || S.chin - 0.6;
      P.grid(B.ranges ? 10 : B.edge ? 64 : 36, B.edge ? 24 : 14, (u, v) => {
        const th = a0 + (a1 - a0) * u;
        const y0 = Math.min(top(th), lo - 1), y = y0 + (lo - y0) * v, p = S.point(th, y) || [0, -y, 0], q = S.slice(y) || { xc: 0, zf: 0, zb: 0 };
        const mo = B.edge && Math.sin(th) > 0 ? mouthE(p[0], y) : 9, mf = mo < 1 ? 0 : mo < 1.5 ? smooth01((mo - 1) / 0.5) : 1;   // (thinning to nothing round the mouth)
        const dd = norm([p[0] - q.xc, 0, p[2] - (q.zf + q.zb) / 2]), k = (B.t + (B.grow ? Math.max(0, y - 8) * B.grow * Math.max(0, Math.sin(th)) : 0)) * Math.min(1, v * 6, B.ranges ? Math.min(u, 1 - u) * 5 : 1) * mf;   // thin at its edges
        return [p[0] + dd[0] * k, p[1] - B.drop * v * v * Math.max(0, Math.sin(th)) * mf, p[2] + dd[2] * k];
      }, false, from(S.centre));
    }
    /* the short and the full beard: a cutout for the mouth (the 2D mouths lie within x ±10.5, y 16.5–29.5), so the mouth
       is seen on the face through the beard rather than painted on top of it */
    if (B.edge) { const keep = [], I = P.idx, Q = P.pos;
      for (let i = 0; i < I.length; i += 3) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { const j = I[i + k] * 3; x += Q[j]; y += Q[j + 1]; z += Q[j + 2]; } x /= 3; y = -y / 3; z /= 3;
        if (z > 0 && mouthE(x, y) < 1.05) continue; keep.push(I[i], I[i + 1], I[i + 2]); }
      P.idx = keep; }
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
      const nu = w ? 40 : 20, b0 = P.pos.length / 3;
      P.grid(nu, 2, (u, v) => at(u, v, 0), w, () => [0, 1, 0]);
      const b1 = P.pos.length / 3;
      P.grid(nu, 2, (u, v) => at(u, v, 1), w, () => [0, -1, 0]);
      /* its edges: the rim (outer), round the crown (inner) and, for a part brim, its ends, so it is one solid piece and not
         two sheets with a gap between them */
      const NU = w ? nu : nu + 1, out2 = (p, inner) => { const d2 = [p[0], 0, p[2] - zoff]; return inner ? mul(d2, -1) : d2; };
      for (const [row, inner] of [[2, false], [0, true]]) {
        const T0 = P.idx.length;
        for (let i = 0; i < nu; i++) { const i2 = w ? (i + 1) % nu : i + 1, a = b0 + row * NU + i, b = b0 + row * NU + i2, c = b1 + row * NU + i, e = b1 + row * NU + i2; P.t(a, b, c); P.t(b, e, c); }
        P.orient(T0, p => out2(p, inner));
      }
      if (!w) for (const i of [0, nu]) { const T0 = P.idx.length, ang = a0 + (a1 - a0) * i / nu, tg = [-Math.sin(ang), 0, Math.cos(ang)];
        for (let j = 0; j < 2; j++) { const a = b0 + j * NU + i, b = a + NU, c = b1 + j * NU + i, e = c + NU; P.t(a, b, c); P.t(b, e, c); }
        P.orient(T0, () => mul(tg, i ? 1 : -1)); }
      return P;
    };
    const out = [];
    switch (id) {
      case 'cap': {
        /* a baseball cap: the crown down over the forehead (to just above the brows), and a flat bill: a D shape from the
           crown's front edge, 21 deep in the middle and narrowing to nothing at its ends, tipped down a little at its rim */
        out.push(dome(14, 8, 4, 3.5, 0.15));
        const q = S.slice(-14) || { a: 29, zf: 26 }, Rc = q.a + 3.5, zc = q.zf + 3.5, P = new Piece(dark), nu = 28, nv = 4, TH = 2;
        const inner = x => zc * Math.sqrt(Math.max(0, 1 - (x / Rc) * (x / Rc))) - 1;
        const at = (u, v, lo) => { const ph = Math.PI * u, x = Rc * 0.94 * Math.cos(ph), zi = inner(x), zo = zi + 21 * Math.pow(Math.sin(ph), 0.7);
          const z = zi + (zo - zi) * v; return [x, 14 - 2.6 * v * v * Math.sin(ph) - (lo ? TH : 0), z]; };
        const b0 = P.pos.length / 3; P.grid(nu, nv, (u, v) => at(u, v, 0), false, () => [0, 1, 0]);
        const b1 = P.pos.length / 3; P.grid(nu, nv, (u, v) => at(u, v, 1), false, () => [0, -1, 0]);
        const NU = nu + 1;
        for (const [row, sg] of [[nv, 1], [0, -1]]) { const T0 = P.idx.length;   // the rim and the edge against the crown
          for (let i = 0; i < nu; i++) { const a = b0 + row * NU + i, b = a + 1, c = b1 + row * NU + i, e = c + 1; P.t(a, b, c); P.t(b, e, c); }
          P.orient(T0, p => [p[0] * sg, 0, (p[2] - zc * 0.4) * sg]); }
        out.push(P); break; }
      case 'beanie': out.push(dome(18, 8, 2, 4, 0.5)); out.push(dome(18, 8, 2, 5.5, 0, dark, -22)); break;
      case 'sunhat': out.push(ellipsoid([0, 22, -2], [31.5, 27, 33], col, 0, 0, null, flat(19))); out.push(tube([[0, 19, -2], [0, 25, -2]], [33, 32.8], LIN('#8B5A2B'), 36)); out.push(brim(19, 28, 56, -2, col, 4)); break;   // (round the head and the hair: no forehead through it)
      case 'fedora': out.push(tube([[0, 17, -3], [0, 38, -3], [0, 47, -3], [0, 51, -3]], [28.5, 27.5, 24, 16], col, 36)); out.push(tube([[0, 19, -3], [0, 26, -3]], [29, 28.6], dark, 36)); out.push(brim(20, 26, 44, -3, col, -2)); break;
      case 'hardhat': out.push(ellipsoid([0, 14, -2], [31, 39, 33], col, 0, 0, null, flat(16))); out.push(ellipsoid([0, 41, -2], [4.5, 13, 26], dark, 0, 0, null, flat(29))); out.push(brim(17, 28, 39, 2, col, 0)); break;   // (as low on the brow as the 2D one)
      case 'bow': case 'headphones': case 'headset': {
        /* a band over the crown from ear to ear, just in front of the ears */
        const lift = HAIR_T[d.hairStyle] || 0, band = []; for (let i = 0; i <= 16; i++) { const a = Math.PI * i / 16, w = S.slice(-1).a + 2 + lift; band.push([Math.cos(a) * w, -1 + Math.sin(a) * (38 + lift * 1.6), 2]); }
        out.push(tube(band, band.map(() => id === 'bow' ? 2.2 : 2.8), col, 8));
        if (id === 'bow') { const b = band[11], tg = norm(sub(band[12], band[10])); for (const k of [-1, 1]) out.push(ellipsoid(add(b, mul(tg, k * 10)), [10, 6, 3.5], col, 0, 0, null, null, Math.atan2(tg[1], tg[0]))); out.push(ellipsoid(add(b, [0, 0, 1]), [4, 4, 4], dark)); }
        else for (const k of [1, -1]) out.push(ellipsoid([k * (S.slice(-1).a + 3 + lift * 0.6), -2, -2], [4.5, 11, 10], col));
        if (id === 'headset') out.push(tube([[33, -8, 2], [33, -22, 10], [24, -26, 22], [14, -25, 28]], [1.2, 1.2, 1.2, 1.2], col, 6), ellipsoid([12, -25, 29], [3.6, 2.8, 2.8], dark));
        break; }
      case 'bikehelmet': {   // as the 2D one: a shell with dark vents front to back over the top, and a strap under the chin
        const D = dome(23, 12, 7, 6, 0.6); out.push(D);
        const vc = LIN(shadeHex(hexc, -0.45));
        for (const xv of [-16, -8, 0, 8, 16]) {   // the vents: along the shell's own surface, a little out from it
          const pts = []; for (let i = 0; i < D.pos.length; i += 3) if (Math.abs(D.pos[i] - xv) < 1.6 && D.pos[i + 1] > 12) pts.push([xv, D.pos[i + 1], D.pos[i + 2]]);
          pts.sort((a, b) => Math.atan2(a[1] - 4, a[2] + 3) - Math.atan2(b[1] - 4, b[2] + 3));
          const line = []; for (let k = 0; k < pts.length; k += Math.max(1, Math.floor(pts.length / 9))) { const q = pts[k], d2 = norm([0, q[1] - 4, q[2] + 3]); line.push(add(q, mul(d2, -0.6))); }   // (sunk into the shell: a dark slot, not a ridge)
          const L2 = line.filter(q => q[2] > -24 && q[1] > 15); if (L2.length > 2) out.push(tube(L2, L2.map(() => 1.7), vc, 6));
        }
        const ew = S.slice(-1) ? S.slice(-1).a : 29, strap = [];
        for (const k of [1, -1]) strap.push(...(k > 0 ? [[ew + 1, -1, 1], [ew - 2, -20, 6], [ew * 0.55, -34, 11]] : [[-ew * 0.55, -34, 11], [-ew + 2, -20, 6], [-ew - 1, -1, 1]]));
        strap.splice(3, 0, [0, -37.5, 13]);
        out.push(tube(strap, strap.map(() => 0.9), LIN('#333333'), 6), ellipsoid([0, -37.5, 13.5], [3.2, 2, 1.6], LIN('#222222')));
        break; }
      case 'headband': out.push(dome(20, 17, 15, 1.4 + (HAIR_T[d.hairStyle] || 0) * 1.25, 0, null, -27)); break;
      case 'motohelmet': {
        /* a full-face helmet: a round shell round the whole head (ears and all) down to under the chin, open at the neck, with
           a window from the brows to under the nose (2D y −17 → 10, as the 2D one) behind a tinted visor, and a chin bar */
        let a = 0, zf = -1e9, zb = 1e9;
        for (let y = S.top; y <= S.chin; y += 2) { const q = S.slice(y); if (!q) continue; a = Math.max(a, q.a); zf = Math.max(zf, q.zf); zb = Math.min(zb, q.zb); }
        const yT = -S.top + 10, yB = -S.chin - 9, cy = (yT + yB) / 2, ry = (yT - yB) / 2, rx = a + 9, cz = (zf + zb) / 2, rz = (zf - zb) / 2 + 12;
        const at = (th, ph, k) => [(rx + k) * Math.sin(ph) * Math.sin(th), cy + (ry + k) * Math.cos(ph), cz + (rz + k) * Math.sin(ph) * Math.cos(th)];
        const WX = 24, WY0 = -12, WY1 = 17;   // the window (3D y up)
        const inWin = p => p[2] > cz && Math.abs(p[0]) < WX * (1 - 0.12 * Math.pow((p[1] - (WY0 + WY1) / 2) / ((WY1 - WY0) / 2), 2)) && p[1] > WY0 && p[1] < WY1;
        const shell = new Piece(col); shell.grid(120, 72, (u, v) => at(u * Math.PI * 2, v * Math.PI, 0), true, from([0, cy, cz]));
        const keep = [];
        for (let i = 0; i < shell.idx.length; i += 3) {
          const t3 = [0, 1, 2].map(k => shell.idx[i + k]), c = [0, 1, 2].map(j => t3.reduce((s2, n) => s2 + shell.pos[n * 3 + j], 0) / 3);
          if (inWin(c) || c[1] < cy - ry * 0.9) continue;   // the window, and the opening for the neck
          keep.push(...t3);
        }
        shell.idx = keep; shell.shine = 2; out.push(shell);   // (a glossy shell: a soft glint, as polished leather's)
        /* the visor: tinted glass over the window, on the shell's curve, a little proud of it */
        const V = new Piece(LIN('#1d2a3a')); V.glass = 1; V.alpha = [];
        const zAt = (x, y) => cz + (rz + 1.4) * Math.sqrt(Math.max(0, 1 - (x / (rx + 1.4)) ** 2 - ((y - cy) / (ry + 1.4)) ** 2));
        const half = (y, m) => { const t = (y - (WY0 + WY1) / 2) / ((WY1 - WY0) / 2); return (WX + m) * (1 - 0.12 * Math.min(1, t * t)); };
        V.grid(20, 8, (u, v) => { const y = WY0 - 2 + (WY1 - WY0 + 4) * v, L = half(y, 3), x = -L + 2 * L * u; V.alpha.push(0.42); return [x, y, zAt(x, y)]; }, false, () => [0, 0, 1]);
        V.shine = 2; out.push(V);
        /* a rubber seal round the window (it also hides the shell's cut edge) */
        const seal = [], NS = 12, put = (x, y) => seal.push([x, y, zAt(x, y) - 0.6]), xb = half(WY0, 0.5), xt = half(WY1, 0.5);
        for (let i = 0; i < NS; i++) { const y = WY1 - (WY1 - WY0) * i / NS; put(half(y, 0.5), y); }   // down the right, along the bottom, up the left, along the top
        for (let i = 0; i < NS; i++) put(xb - 2 * xb * i / NS, WY0);
        for (let i = 0; i < NS; i++) { const y = WY0 + (WY1 - WY0) * i / NS; put(-half(y, 0.5), y); }
        for (let i = 0; i <= NS; i++) put(-xt + 2 * xt * i / NS, WY1);
        out.push(tube(seal, seal.map(() => 2.4), LIN('#151515'), 6));
        /* the visor's hinge line over the brows and the chin bar's vents */
        const rim = [], vc = LIN(shadeHex(hexc, -0.45));
        for (let i = 0; i <= 14; i++) { const x = -(WX + 4) + 2 * (WX + 4) * i / 14, y = WY1 + 2 - 3 * (x / WX) ** 2; rim.push([x, y, zAt(x, y) + 0.4]); }
        out.push(tube(rim, rim.map(() => 1.4), vc, 6));
        for (const y of [-24, -29, -34]) { const ln = []; for (let i = 0; i <= 4; i++) { const x = -8 + 4 * i; ln.push([x, y, zAt(x, y) - 0.6]); } out.push(tube(ln, ln.map(() => 1.1), vc, 6)); }
        break; }
    }
    /* full hats sit a little larger (3%) about the head's middle: hair under them and the skull can't poke through */
    if (FULL_HATS.includes(id) && id !== 'skimask') for (const P of out) for (let i = 0; i < P.pos.length; i += 3) { P.pos[i] *= 1.03; P.pos[i + 1] = S.centre[1] + (P.pos[i + 1] - S.centre[1]) * 1.03; P.pos[i + 2] = S.centre[2] + (P.pos[i + 2] - S.centre[2]) * 1.03; }
    return out;
  }
  /* a hoodie's hood, up: a thick shell over the head and the ears, open round the face (its edge as the 2D hood's
     opening, from the forehead down the cheeks to the jaw), down to the neck behind; the hoodie's own colour */
  function hood(S, d) {
    const HC = global.HouseCharacter, hex = d.upperColor || ((HC.UPPER || {}).hoodieup || {}).col || '#666666';
    return capPiece(S, LIN(hex), { t: 7, lift: 0.15, hb: -34, line: 'M30,31C30,-12 18,-30 0,-30C-18,-30 -30,-12 -30,31' });
  }
  /* ── earrings (house-character.js headSVG): gold, as the 2D ones are placed (x ±30.5 on a 29-wide face, y down from the
     ear's middle) ──
       studs  a short gold post under the lobe (2D y 8 → 11) and a ball 3.6 across at y 13.5
       drops  a wire from the lobe (y 8) and a drop (y 8 → 20.5) hanging from it: they always hang straight down
     Long hair and a bob hang over the ears, but in 2D the earrings are drawn over the hair: here they sit out on it. */
  function earrings(S, d) {
    const acc = d.accessories || [], out = [], G = LIN('#e2b23a');
    if ((!acc.includes('studs') && !acc.includes('drops')) || d.headwear === 'motohelmet') return out;
    const ew = S.slice(-1) ? S.slice(-1).a : 29, over = d.headwear !== 'skimask' && d.upperGarment !== 'hoodieup' && ['long', 'bob'].includes(d.hairStyle) ? 7.5 : 0;
    for (const k of [1, -1]) {
      const x = k * (ew + 1.5 + over), z = -5;
      if (acc.includes('studs')) { out.push(tube([[x, -8, z], [x, -11, z]], [0.6, 0.6], G, 6)); out.push(ellipsoid([x, -13.5, z], [3.4, 3.4, 3.4], G)); }
      if (acc.includes('drops')) {
        const pin = [x, -8, z];
        out.push(hangs(tube([pin, [x, -17, z]], [0.65, 0.65], G, 6), pin));
        out.push(hangs(ellipsoid([x, -16.4, z], [3.6, 5.6, 3.2], G, 0, 0, (th, ph) => -0.45 * Math.pow(Math.max(0, Math.cos(ph)), 3)), pin));   // a drop: pointed at the top
      }
    }
    out.forEach(P => { P.shine = 1; });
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
    const S = skull(d.faceShape, eyeDx, { deepset: 1.45, protruding: 0.7, monolid: 0.8, hooded: 1.15 }[d.eyeType]), pieces = [];
    const masked = d.headwear === 'skimask';
    // the skull: from the crown to the chin, round
    const head = new Piece(skin, true), NU = 40, NV = 36;
    head.grid(NU, NV, (u, v) => { const y = S.top + 0.3 + (S.chin - 0.3 - S.top - 0.3) * (1 - Math.cos(v * Math.PI)) / 2; return S.point(u * Math.PI * 2, y) || [0, -y, 0]; }, true, from(S.centre));
    const st = S.slice(S.top + 0.3), sb = S.slice(S.chin - 0.3);
    head.fan([0, -S.top, (st.zf + st.zb) / 2], 0, NU, () => [0, 1, 0]); head.fan([sb.xc, -S.chin, (sb.zf + sb.zb) / 2], NV * NU, NU, () => [0, -1, 0]);
    pieces.push(head);
    const nose = noseP(S, d.noseType, skin); pieces.push(nose);
    eyeballs(S, d, skin).forEach(P => pieces.push(P));
    for (const k of [1, -1]) pieces.push(earP(S, d.earType, skin, k));
    // hair and hat
    const hasHat = FULL_HATS.includes(d.headwear);
    if (d.headwear !== 'skimask' && d.headwear !== 'motohelmet' && d.upperGarment !== 'hoodieup') hair(S, d, hcol, hairHex, hasHat && d.headwear).forEach(P => pieces.push(P));   // (under a full-face helmet the hair is tucked away)
    if (!masked) beard(S, d, hcol).forEach(P => pieces.push(P));
    hat(S, d).forEach(P => pieces.push(P));
    if (d.upperGarment === 'hoodieup' && !masked) pieces.push(hood(S, d));
    if (masked) { const mc = LIN(d.headwearColor || HW_COL.skimask); pieces.forEach(P => recolour(P, mc)); }
    earrings(S, d).forEach(P => pieces.push(P));   // (gold, even over a ski mask, as in 2D)
    eyewear(S, d, nose).forEach(P => pieces.push(P));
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
  /* the eye's catchlight (the small white dot on the iris) goes: in 3D the eye's own glint is there instead, from the
     light (house-character-three.js SPEC_GLSL). The pupil is marked by being very slightly see-through (3.5%: it still
     looks black), so the glint keeps off it. */
  const PUPIL = /(<circle cx="[^"]*" cy="[^"]*" r="[^"]*" fill=")#111(" stroke="none"\/>)<circle cx="[^"]*" cy="[^"]*" r="\.7" fill="#fff" stroke="none"\/>/g;
  const PUPIL_3D = '$1#111$2';
  /* the parts of an eye that shine, marked for house-character-three.js by being a little see-through (90%; painted back
     to full there): the white, and the iris over it (together 99%). Everything drawn over them (the pupil, lashes,
     lid lines) is opaque, so the glint keeps off it. */
  const EYE_WHITE = /(<ellipse [^>]*fill="#fff")( stroke=)/g, IRIS = /(<circle cx="[^"]*" cy="[^"]*" r="[^"]*" fill="#[0-9a-fA-F]{6}")( stroke="#[0-9a-fA-F]{6}" stroke-width="\.7"\/>)/g;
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
    d.accessories = (d.accessories || []).filter(a => a !== 'studs' && a !== 'drops');   // (modelled: earrings())
    d.eyewear = null;   // (modelled: eyewear())
    const masked = d0.headwear === 'skimask';
    Object.assign(d, { hairStyle: 'bald', headwear: masked ? 'skimask' : null, upperGarment: null, torsoOrientation: 0, pelvisOrientation: 0, back: false, head: 'front', held: { left: null, right: null }, prop: null, headNod: 0, flipped: false });
    let svg = HC.render(d);
    /* a wide eye's white (and iris) a little smaller than in 2D, to stay inside the one eyeball (eyeballs()) */
    if (d.eyes === 'wide') svg = svg.replace(/(<ellipse cx="([-\d.]+)" cy="-2" rx=")([\d.]+)(" ry=")([\d.]+)(" fill="#fff")/g, (m, a, cx, rx, b, ry, c) => a + (+rx * 0.94).toFixed(2) + b + (+ry * 0.88).toFixed(2) + c)
      .replace(/(<circle cx="[-\d.]+" cy="-2" r=")2\.7(" fill="#[0-9a-fA-F]{6}")/g, '$12.5$2');
    const pv = HC.pivots(d).neck, HS = d.height === 0 ? 0.9 : [0.96, 0.98, 1, 1.02, 1.04][d.height - 1], cx = pv.x, cy = pv.y - 50 * HS;
    const skinHex = (HC.SKIN.find(s => s.id === d.skin) || HC.SKIN[2]).hex;
    const open = svg.search(/<g transform="translate\([^)]*\)" stroke-width/), defs = svg.slice(svg.indexOf('</title>') + 8, open);
    const openTag = svg.slice(open, svg.indexOf('>', open) + 1);
    const inner = svg.slice(svg.indexOf('>', open) + 1, groupEnd(svg, open) - 4), keep = [];
    for (let i = 0; i < inner.length;) {
      const st = inner.indexOf('<g', i); if (st < 0) break;
      const e = groupEnd(inner, st), g = inner.slice(st, e);
      if (/^<g[^>]*data-joint="neck"/.test(g) && !/^<g[^>]*><circle cx="0" cy="4"/.test(g))
        keep.push(masked ? g : lidMasks(g, skinHex).replace(NOSE_LINES, '').replace(PUPIL, PUPIL_3D).replace(EYE_WHITE, '$1 fill-opacity=".9"$2').replace(IRIS, '$1 fill-opacity=".9"$2'));   // no skin: the 3D skull is the skin (a ski mask: the 2D mask, with its eye opening, laid on the face)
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

  /* a hat on its own (held in the hand: house-items-three.js), as it sits on an average head, in head units */
  const hatAlone = (id, col) => hat(skull('oval', 0), { headwear: id, headwearColor: col || null, hairStyle: 'bald' });
  global.HouseHead3D = { build, hatAlone, features: c => features(global.HouseCharacter, global.HouseCharacter.normalize(c)), FEAT: { x0: FX0, y0: FY0, w: FW, h: FH, pw: FEAT_W, ph: FEAT_H } };
})(typeof window !== 'undefined' ? window : globalThis);
