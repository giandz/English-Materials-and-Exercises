/* ══════════════════════════════════════════════════════════════════════════
   house-items-three.js — 3D models of the house-character.js musical instruments,
   held in the hand and as props, for house-character-three.js (load it before or after).

     HouseItems3D.item(THREE, id, { col, side, len }) → pieces, or null if the item has no 3D model
       Item units: the 2D drawing's own px; x as in 2D (across the hand), y up (2D y down the fingers is −y),
       z toward the picture's viewer. The origin is the 2D grip point. side: +1 left hand, −1 right hand
       (as the 2D draw(side)); len: for the microphone stand, how far down the floor is.
     HouseItems3D.prop(THREE, id, { col, hipH }) → pieces, or null
       Prop units: px, x the person's left, y up from the floor, z forward (the way the person faces);
       the origin is on the floor under the hips. hipH: how high the hips are (a seat sits 13 px under them).
     HouseItems3D.ITEMS, HouseItems3D.PROPS: the ids that have models.

   house-character-three.js loads this file itself (from the same folder) when a page has not.

   Pieces as house-head-3d.js makes them: { pos, col (linear rgb), idx, decal: 0, noHull? }, ready for
   house-character-three.js's headGeometry (one mesh, outlined, in the people's BatchedMesh).
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const LIN = h => { const n = parseInt(h.slice(1), 16), f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return [f(n >> 16), f((n >> 8) & 255), f(n & 255)]; };
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; const t = f < 0 ? 0 : 255, a = Math.abs(f);
    r = Math.round(r + (t - r) * a); g = Math.round(g + (t - g) * a); b = Math.round(b + (t - b) * a); return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1); };
  const METAL = '#b4bcc4', DARK = '#161616', WOOD = '#b98a55', HEAD = '#f3ead8', GOLD = '#d7b54a', ROSE = '#3a2a1c', MAPLE = '#dfc08a';

  /* ── a little mesh builder: one piece per call of mk(), vertices coloured ── */
  function mk(noHull) { return { pos: [], col: [], idx: [], decal: 0, noHull: noHull ? 1 : 0 }; }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  function V(P, p, c) { P.pos.push(p[0], p[1], p[2]); P.col.push(c[0], c[1], c[2]); return P.pos.length / 3 - 1; }
  const at = (P, i) => [P.pos[i * 3], P.pos[i * 3 + 1], P.pos[i * 3 + 2]];
  // a triangle facing away from `inside` (for convex shapes)
  function T(P, a, b, c, inside) {
    const A = at(P, a), n = cross(sub(at(P, b), A), sub(at(P, c), A));
    if (inside && dot(n, sub(A, inside)) < 0) P.idx.push(a, c, b); else P.idx.push(a, b, c);
  }
  /* a box from its centre, size, colour; turned by the 3×3 columns R (optional) */
  function box(P, c, s, col, R) {
    const C = LIN(col), h = [s[0] / 2, s[1] / 2, s[2] / 2];
    const tf = v => R ? [c[0] + R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], c[1] + R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], c[2] + R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]] : [c[0] + v[0], c[1] + v[1], c[2] + v[2]];
    const F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
    for (const [n, u, w] of F) {
      const q = (a, b) => tf([n[0] * h[0] + u[0] * a * h[0] + w[0] * b * h[0], n[1] * h[1] + u[1] * a * h[1] + w[1] * b * h[1], n[2] * h[2] + u[2] * a * h[2] + w[2] * b * h[2]]);
      const i = V(P, q(-1, -1), C), j = V(P, q(1, -1), C), k = V(P, q(1, 1), C), l = V(P, q(-1, 1), C);
      T(P, i, j, k, c); T(P, i, k, l, c);
    }
  }
  /* a cylinder (or cone) from a to b, radii r1 → r2 */
  function cyl(P, a, b, r1, r2, col, seg, capCol) {
    seg = seg || 14; const C = LIN(col), Cc = capCol ? LIN(capCol) : C, ax = norm(sub(b, a));
    const u = norm(Math.abs(ax[1]) < 0.9 ? cross(ax, [0, 1, 0]) : cross(ax, [1, 0, 0])), w = cross(ax, u);
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const ring = (p, r, cc) => { const o = []; for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2, cs = Math.cos(t) * r, sn = Math.sin(t) * r;
      o.push(V(P, [p[0] + u[0] * cs + w[0] * sn, p[1] + u[1] * cs + w[1] * sn, p[2] + u[2] * cs + w[2] * sn], cc)); } return o; };
    const A = ring(a, r1, C), B = ring(b, r2, C);
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; T(P, A[i], A[j], B[j], mid); T(P, A[i], B[j], B[i], mid); }
    const A2 = ring(a, r1, Cc), B2 = ring(b, r2, Cc), ca = V(P, a, Cc), cb = V(P, b, Cc);
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; T(P, ca, A2[i], A2[j], mid); T(P, cb, B2[j], B2[i], mid); }
  }
  /* back: only the half behind c (−z), flattened against its plane (a mandolin's bowl) */
  function ellipsoid(P, c, r, col, seg, back) {
    seg = seg || 12; const C = LIN(col), rows = [];
    for (let j = 0; j <= seg / 2; j++) { const ph = j / (seg / 2) * Math.PI, row = [];
      for (let i = 0; i < seg; i++) { const th = i / seg * Math.PI * 2, sz = Math.sin(ph) * Math.sin(th);
        row.push(V(P, [c[0] + r[0] * Math.sin(ph) * Math.cos(th), c[1] + r[1] * Math.cos(ph), c[2] + r[2] * (back ? Math.min(0, sz) : sz)], C)); }
      rows.push(row); }
    for (let j = 0; j < seg / 2; j++) for (let i = 0; i < seg; i++) { const k = (i + 1) % seg; T(P, rows[j][i], rows[j][k], rows[j + 1][k], c); T(P, rows[j][i], rows[j + 1][k], rows[j + 1][i], c); }
  }
  /* a ring (torus) about the axis n through c */
  /* arc (degrees, default 360) and start (degrees): only part of the ring, an open clip */
  function torus(P, c, n, R, r, col, seg, arc, start) {
    seg = seg || 24; const C = LIN(col), ax = norm(n), u = norm(Math.abs(ax[1]) < 0.9 ? cross(ax, [0, 1, 0]) : cross(ax, [1, 0, 0])), w = cross(ax, u), rows = [];
    const open = arc != null && arc < 360, A0 = (start || 0) * Math.PI / 180, AR = (open ? arc : 360) * Math.PI / 180, nr = open ? seg + 1 : seg;
    for (let i = 0; i < nr; i++) { const t = A0 + i / seg * AR, d = [u[0] * Math.cos(t) + w[0] * Math.sin(t), u[1] * Math.cos(t) + w[1] * Math.sin(t), u[2] * Math.cos(t) + w[2] * Math.sin(t)], row = [];
      for (let k = 0; k < 6; k++) { const s = k / 6 * Math.PI * 2, a = R + Math.cos(s) * r, h = Math.sin(s) * r; row.push(V(P, [c[0] + d[0] * a + ax[0] * h, c[1] + d[1] * a + ax[1] * h, c[2] + d[2] * a + ax[2] * h], C)); }
      rows.push({ row, mid: [c[0] + d[0] * R, c[1] + d[1] * R, c[2] + d[2] * R] }); }
    for (let i = 0; i < seg; i++) { const A = rows[i], B = rows[(i + 1) % nr], m = [(A.mid[0] + B.mid[0]) / 2, (A.mid[1] + B.mid[1]) / 2, (A.mid[2] + B.mid[2]) / 2];
      for (let k = 0; k < 6; k++) { const l = (k + 1) % 6; T(P, A.row[k], B.row[k], B.row[l], m); T(P, A.row[k], B.row[l], A.row[l], m); } }
  }
  /* an outline (x, y points, y up) made solid from z0 to z1; plane: 'xy' (as given) or 'xz' (y read as z, solid along y) */
  function extrude(THREE, P, pts, z0, z1, col, plane, sideCol) {
    const C = LIN(col), Cs = sideCol ? LIN(sideCol) : C;
    let pp = pts.slice(); if (pp.length > 2 && Math.hypot(pp[0][0] - pp[pp.length - 1][0], pp[0][1] - pp[pp.length - 1][1]) < 1e-6) pp.pop();
    if (THREE.ShapeUtils.isClockWise(pp.map(p => new THREE.Vector2(p[0], p[1])))) pp.reverse();
    const v2 = pp.map(p => new THREE.Vector2(p[0], p[1])), tris = THREE.ShapeUtils.triangulateShape(v2, []);
    const put = (x, y, z) => plane === 'xz' ? [x, z, y] : [x, y, z];
    const flip = plane === 'xz';   // (swapping y and z mirrors: the faces turn the other way)
    const F = pp.map(p => V(P, put(p[0], p[1], z1), C)), B = pp.map(p => V(P, put(p[0], p[1], z0), C));
    for (const [a, b, c] of tris) { if (flip) { P.idx.push(F[a], F[c], F[b]); P.idx.push(B[a], B[b], B[c]); } else { P.idx.push(F[a], F[b], F[c]); P.idx.push(B[a], B[c], B[b]); } }
    const n = pp.length;
    for (let i = 0; i < n; i++) {   // the sides, each quad its own corners (hard edges)
      const p = pp[i], q = pp[(i + 1) % n], a = V(P, put(p[0], p[1], z1), Cs), b = V(P, put(q[0], q[1], z1), Cs), c = V(P, put(q[0], q[1], z0), Cs), d = V(P, put(p[0], p[1], z0), Cs);
      if (flip) P.idx.push(a, b, c, a, c, d); else P.idx.push(a, c, b, a, d, c);   // outward for an anticlockwise outline
    }
  }

  /* SVG path data (M L H V C Q Z, and their lower-case forms) → points; y kept as in 2D (down) */
  function path(d, n) {
    n = n || 8; const t = d.match(/[MLHVCQZmlhvcqz]|-?\d*\.?\d+(?:e-?\d+)?/g), out = []; let i = 0, cur = [0, 0], cmd = '';
    const num = () => +t[i++];
    while (i < t.length) {
      if (/[A-Za-z]/.test(t[i])) cmd = t[i++];
      const rel = cmd === cmd.toLowerCase() && cmd !== 'z', C = cmd.toUpperCase(), o = rel ? cur : [0, 0];
      if (C === 'Z') { continue; }
      if (C === 'M') { cur = [o[0] + num(), o[1] + num()]; out.push(cur); cmd = rel ? 'l' : 'L'; continue; }
      if (C === 'L') { cur = [o[0] + num(), o[1] + num()]; out.push(cur); continue; }
      if (C === 'H') { cur = [(rel ? cur[0] : 0) + num(), cur[1]]; out.push(cur); continue; }
      if (C === 'V') { cur = [cur[0], (rel ? cur[1] : 0) + num()]; out.push(cur); continue; }
      if (C === 'C') { const a = cur, b = [o[0] + num(), o[1] + num()], c = [o[0] + num(), o[1] + num()], e = [o[0] + num(), o[1] + num()];
        for (let k = 1; k <= n; k++) { const u = k / n, v = 1 - u; out.push([v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u * u * u * e[0], v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u * u * u * e[1]]); } cur = e; continue; }
      if (C === 'Q') { const a = cur, b = [o[0] + num(), o[1] + num()], e = [o[0] + num(), o[1] + num()];
        for (let k = 1; k <= n; k++) { const u = k / n, v = 1 - u; out.push([v * v * a[0] + 2 * v * u * b[0] + u * u * e[0], v * v * a[1] + 2 * v * u * b[1] + u * u * e[1]]); } cur = e; continue; }
      i++;
    }
    return out;
  }
  /* thin strings (or any thin bar) from a to b */
  const wire = (P, a, b, r, col) => cyl(P, a, b, r || 0.3, r || 0.3, col || '#e8e2d0', 4);
  const up = (pts, k, dx, dy) => pts.map(p => [(p[0] + (dx || 0)) * k, -(p[1] + (dy || 0)) * k]);   // 2D (y down) → item units (y up), scaled
  const Y = (y, k) => -y * (k || 1);   // a 2D height as an item one

  /* ── the instruments, held ── */
  const ITEMS = {
    /* acoustic guitar: the 2D one is drawn at 1.3×, its body 1.25× more about the bridge end of the neck */
    guitar(TH, o) { const k = 1.3, c = o.col, P = mk(), D = mk(1);
      const body = path('M0,44C-18,42 -19,58 -15,66C-26,72 -26,106 0,107C26,106 26,72 15,66C19,58 18,42 0,44Z').map(p => [p[0] * 1.25, 44 + (p[1] - 44) * 1.25]);
      extrude(TH, P, up(body, k), -11, 11, c, 'xy', shade(c, -0.25));
      box(P, [0, Y(7, k), 13], [6 * k, 84 * k, 4], '#5a3d22');                 // the neck, standing over the body's front
      box(P, [0, Y(-41, k), 13], [9 * k, 14 * k, 3], ROSE);                   // the headstock
      cyl(D, [0, Y(44 + 24 * 1.25, k), 11], [0, Y(44 + 24 * 1.25, k), 11.6], 6.5 * 1.25 * k, 6.5 * 1.25 * k, '#2a1a0e', 20);   // the sound hole
      box(P, [0, Y(44 + 46 * 1.25, k), 12], [16 * 1.25 * k, 4 * 1.25 * k, 2.4], ROSE);      // the bridge
      for (let i = 0; i < 6; i++) { const x = (-1.6 + 3.2 * i / 5) * k; wire(D, [x, Y(-34, k), 15.2], [x * 1.4, Y(44 + 46 * 1.25, k), 13.3], 0.35); }   // the strings, nut to bridge
      return [P, D]; },
    electricguitar(TH, o) { return solid(TH, o, { k: 1.25, nut: -36, joint: 39, head: 22, strings: 6, body: 'M-5,38C-8,30 -16,25 -19,29C-23,35 -20,46 -18,52C-16,60 -24,66 -24,78C-24,92 -12,98 0,98C12,98 24,92 24,78C24,66 17,60 18,52C20,44 20,38 16,34C12,31 8,34 5,40Z',
      guard: 'M-4,44L9,43Q16,51 15,62Q14,75 4,83Q-7,85 -11,74Q-13,59 -4,44Z', pickups: [[52, 0], [62, 0], [72, -8]], bridge: 80, knobs: [[11, 77], [14, 84], [9, 89]] }); },
    bass(TH, o) { return solid(TH, o, { k: 1.2, nut: -48, joint: 52, head: 26, strings: 4, body: 'M-5,50C-8,40 -17,29 -22,33C-27,39 -23,52 -20,60C-18,68 -26,74 -26,88C-26,104 -13,112 0,112C13,112 26,104 26,88C26,74 18,68 19,60C21,52 21,46 17,42C13,39 8,44 5,52Z',
      guard: 'M-4,57L8,56Q16,63 15,75Q13,87 3,91Q-8,91 -11,81Q-13,67 -4,57Z', pickups: [[74, 0, -3], [78, 0, 3]], bridge: 99, knobs: [[10, 92], [13, 99]] }); },
    violin: (TH, o) => viol(TH, o, 1, { chin: 1 }), viola: (TH, o) => viol(TH, o, 1.18, { chin: 1 }),
    cello: (TH, o) => viol(TH, o, 3.6, { pin: 12 }), doublebass: (TH, o) => viol(TH, o, 5.4, { pin: 3, bass: 1 }),
    violinbow(TH, o) { const s = o.side, P = mk(), H = mk(1);
      cyl(P, [0, Y(-10), 0], [0, Y(112), 0], 0.9, 0.9, o.col, 8);
      box(H, [s * 3.4, Y(52), 0], [0.8, 116, 1.6], '#f1ede0');            // the hair
      box(P, [s * 2.5, Y(-3.5), 0], [5, 9, 3], DARK);                        // the frog
      return [P, H]; },
    mandolin(TH, o) { const c = o.col, P = mk(), D = mk(1);
      const body = path('M0,26C-9,28 -20,40 -20,54C-20,68 -10,76 0,76C10,76 20,68 20,54C20,40 9,28 0,26Z');
      extrude(TH, P, up(body, 1), -2, 4, c);
      ellipsoid(P, [0, Y(52), -2], [19.5, 24.5, 9], shade(c, -0.15), 16, true);   // the round back, behind the flat top
      box(P, [0, Y(4), 5], [5.2, 54, 2.4], '#5a3d22'); box(P, [0, Y(-28), 5], [8, 12, 2], ROSE);
      cyl(D, [0, Y(48), 4], [0, Y(48), 4.5], 5.5, 5.5, '#2a1a0e', 16);
      box(D, [0, Y(64.5), 4.6], [12, 3, 1.2], ROSE);                          // the bridge
      for (const x of [-1.3, -0.45, 0.45, 1.3]) wire(D, [x, Y(-22), 6.4], [x * 1.6, Y(65), 5.4], 0.28);
      return [P, D]; },
    bongos(TH, o) { const s = o.side, c = o.col, P = mk(), x0 = -s * 30, y0 = -4;
      cyl(P, [x0 - 15, Y(16 + y0), 0], [x0 - 15, Y(-12 + y0), 0], 9, 11, c, 16, HEAD);
      cyl(P, [x0 + 16, Y(18 + y0), 0], [x0 + 16, Y(-13 + y0), 0], 11, 13, c, 16, HEAD);
      box(P, [x0, Y(2 + y0), 0], [8, 12, 8], ROSE);
      torus(P, [x0 - 15, Y(-7 + y0), 0], [0, 1, 0], 10.6, 1, METAL, 18); torus(P, [x0 + 16, Y(-8 + y0), 0], [0, 1, 0], 12.6, 1, METAL, 18);   // the metal bands
      return [P]; },
    accordion(TH, o) { const s = o.side, c = o.col, P = mk(), D = mk(1), x0 = -s * 34;
      box(P, [x0, Y(-8), 0], [28, 48, 26], '#e9e4d6');
      box(P, [x0 - 25, Y(-8), 0], [22, 54, 30], c); box(P, [x0 + 25, Y(-8), 0], [22, 54, 30], c);
      box(D, [x0 - 28.5, Y(-8), 15.4], [7, 44, 1.2], '#ffffff');               // the keys
      for (let i = 0; i < 6; i++) box(D, [x0 - 28.5, Y(-8 - 18 + i * 7.4), 16.1], [6.6, 0.6, 0.4], '#333333');
      for (let i = -2; i <= 2; i++) box(D, [x0 + i * 4.5, Y(-8), 13.2], [0.8, 48, 0.6], '#6b6557');   // the bellows' folds
      for (const y of [-14, -4, 6, 16]) for (const x of [20, 26, 32]) cyl(D, [x0 + x, Y(y - 8), 15], [x0 + x, Y(y - 8), 16], 1.6, 1.6, '#ffffff', 8);   // the bass buttons
      return [P, D]; },
    concertina(TH, o) { const s = o.side, c = o.col, P = mk(), x0 = -s * 30;
      box(P, [x0, Y(-6), 0], [26, 40, 26], '#e9e4d6');
      const D = mk(1);
      for (const k of [-1, 1]) { const x = x0 + k * 26; extrude(TH, P, up(path(`M${x - 13},-12L${x - 7},-24H${x + 7}L${x + 13},-12V12L${x + 7},24H${x - 7}L${x - 13},12Z`), 1, 0, -6), -14, 14, c);
        for (const [dx, dy] of [[-4, -9], [4, -9], [-8, 0], [0, 0], [8, 0], [-4, 9], [4, 9]]) cyl(D, [x + dx, Y(dy - 6), 14], [x + dx, Y(dy - 6), 15.2], 2.5, 2.5, '#ffffff', 10); }
      for (let i = -2; i <= 2; i++) box(D, [x0 + i * 4.3, Y(-6), 13.2], [0.8, 40, 0.6], '#6b6557');
      return [P, D]; },
    trumpet(TH, o) { const s = o.side, c = o.col, P = mk();
      cyl(P, [0, Y(-28), 0], [0, Y(-23), 0], 2.6, 2.6, c, 10);               // the mouthpiece
      cyl(P, [0, Y(-23), 0], [0, Y(38), 0], 2, 2, c, 10);
      cyl(P, [0, Y(38), 0], [0, Y(54), 0], 2, 11, c, 18, shade(c, -0.3));     // the bell
      for (const y of [4.5, 11.5, 18.5]) { const sd = s > 0 ? -1 : 1; cyl(P, [sd * 1.5, Y(y), 0], [sd * 9, Y(y), 0], 2.5, 2.5, c, 10); cyl(P, [sd * 9, Y(y), 0], [sd * 10.4, Y(y), 0], 1.4, 1.4, shade(c, -0.2), 8); }   // the valves and their buttons
      return [P]; },
    flute(TH, o) { const P = mk(), D = mk(1); cyl(P, [0, Y(-34), 0], [0, Y(54), 0], 2, 2, o.col, 12);
      for (const y of [-18, 2, 12, 22, 32, 42]) cyl(D, [0, Y(y), 1.9], [0, Y(y), 2.2], 1.2, 1.2, '#555555', 8); return [P, D]; },
    tambourine(TH, o) { const c = o.col, P = mk(), cx = [0, Y(20), 0];
      cyl(P, [0, Y(20), -2], [0, Y(20), 2], 17, 17, c, 28, HEAD);
      torus(P, [0, Y(20), 2], [0, 0, 1], 16.2, 1.6, c, 28); torus(P, [0, Y(20), -2], [0, 0, 1], 16.2, 1.6, c, 28);   // the frame's rim, round the head
      for (let i = 0; i < 6; i++) { const a = (30 + 60 * i) * Math.PI / 180, x = 17 * Math.cos(a), y = Y(20 + 17 * Math.sin(a)); cyl(P, [x, y, -2.8], [x, y, 2.8], 2.6, 2.6, METAL, 10); }
      return [P]; },
    maraca(TH, o) { const P = mk(); cyl(P, [0, Y(-9), 0], [0, Y(20), 0], 2, 2, WOOD, 10); ellipsoid(P, [0, Y(31), 0], [9.5, 12.5, 9.5], o.col, 14);
      for (const y of [28, 34.5]) { const r = 9.5 * Math.sqrt(1 - Math.pow((y - 31) / 12.5, 2)); torus(P, [0, Y(y), 0], [0, 1, 0], r, 0.9, '#FFCC00', 20); }   // the yellow bands
      return [P]; },
    drumstick(TH, o) { const P = mk(); cyl(P, [0, Y(-10), 0], [0, Y(47), 0], 1.6, 1.3, o.col, 10); ellipsoid(P, [0, Y(49), 0], [2.6, 3.6, 2.6], o.col, 10); return [P]; },
    microphone(TH, o) { const P = mk(); cyl(P, [0, Y(-8), 0], [0, Y(19), 0], 2.4, 3.4, o.col, 12); ellipsoid(P, [0, Y(24), 0], [6.8, 6.8, 6.8], METAL, 14); return [P]; },
    /* the stand, held: from the floor (len below the grip) to the microphone 48 above it */
    micstand(TH, o) { const c = o.col, P = mk(), L = Math.max(40, o.len || 200), s = o.side;
      cyl(P, [0, -L + 12, 0], [0, 48, 0], 1.6, 1.6, c, 10);
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5; cyl(P, [0, -L + 12, 0], [Math.cos(a) * 22, -L + 1.5, Math.sin(a) * 22], 1.5, 1.5, c, 8); }
      const t = -s * 35 * Math.PI / 180, mx = Math.sin(t) * 14, my = 48 + Math.cos(t) * 14;
      cyl(P, [0, 48, 0], [mx, my, 0], 2.2, 3, '#333333', 10); ellipsoid(P, [Math.sin(t) * 19, 48 + Math.cos(t) * 19, 0], [6.6, 6.6, 6.6], METAL, 12);
      return [P]; },
    boombox(TH, o) { const c = o.col, P = mk(), D = mk(1);
      box(P, [0, Y(42), 0], [104, 56, 30], c);
      box(P, [0, Y(4), 0], [60, 3, 4], METAL); box(P, [-28, Y(9), 0], [3, 12, 4], METAL); box(P, [28, Y(9), 0], [3, 12, 4], METAL);
      for (const x of [-30, 30]) { cyl(D, [x, Y(46), 15], [x, Y(46), 15.6], 17, 17, '#1b1b1b', 20); cyl(D, [x, Y(46), 15.6], [x, Y(46), 16.2], 7, 7, METAL, 16); }
      box(D, [0, Y(38), 15.3], [22, 16, 0.8], '#cfd6dc');
      cyl(P, [34, Y(14), 0], [52, Y(-22), 0], 0.8, 0.8, METAL, 6);
      return [P, D]; }
  };
  /* solid-body electric guitar and bass (house-character.js solid()) */
  function solid(TH, o, g) {
    const k = g.k, c = o.col, P = mk(), D = mk(1), hy = g.nut - g.head;
    extrude(TH, P, up(path(g.body), k), -5, 5, c, 'xy', shade(c, -0.25));
    extrude(TH, D, up(path(g.guard), k), 5, 5.7, '#f4f4f2');
    box(P, [0, Y((g.nut + g.joint + 8) / 2, k), 6.2], [6 * k, (g.joint + 8 - g.nut) * k, 2.4], MAPLE);
    box(D, [0, Y((g.nut + g.joint + 8) / 2, k), 7.6], [5.4 * k, (g.joint + 8 - g.nut) * k, 0.6], ROSE);
    extrude(TH, P, up(path(`M-3,${g.nut}V${hy + 8}Q-3,${hy} 3.5,${hy}L${g.strings > 4 ? 8.5 : 10},${hy + 5}L5,${g.nut}Z`), k), 4.6, 7.4, MAPLE);
    for (const [y, tl, dx] of g.pickups) box(D, [(dx || 0) * k, Y(y + 1.8, k), 6], [(dx ? 5.6 : 11) * k, 3.6 * k, 1.6], DARK, rotZ(-(tl || 0)));
    box(D, [0, Y(g.bridge + 2.2, k), 6], [12 * k, 4.4 * k, 1.6], METAL);
    for (let i = 0; i < 9; i++) { const y = g.nut + (g.joint + 6 - g.nut) * (1 - Math.pow(0.84, i + 1)) / (1 - Math.pow(0.84, 10)); box(D, [0, Y(y, k), 8], [6 * k, 0.6 * k, 0.5], '#cfd4d8'); }   // the frets
    box(D, [0, Y(g.nut, k), 8], [6 * k, 1.2 * k, 0.8], '#f1ede0');                              // the nut
    for (let i = 0; i < g.strings; i++) { const x = (-2.1 + 4.2 * i / (g.strings - 1)) * k; wire(D, [x, Y(g.nut, k), 8.5], [x, Y(g.bridge + 2, k), 7.2], g.strings > 4 ? 0.28 : 0.4); }
    for (let i = 0; i < g.strings; i++) { const y = hy + 4 + (g.head - 8) * i / (g.strings - 1); box(D, [-6.9 * k, Y(y, k), 6], [5 * k, 2 * k, 1.4], METAL); }   // the tuners
    for (const [x, y] of g.knobs) cyl(D, [x * k, Y(y, k), 5], [x * k, Y(y, k), 7], 2 * k, 2 * k, METAL, 10);
    return [P, D];
  }
  const rotZ = deg => { const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [[c, s, 0], [-s, c, 0], [0, 0, 1]]; };
  /* the violin family (house-character.js viol()), drawn in violin-sized units and scaled by k */
  function viol(TH, o, k, v) {
    const c = o.col, P = mk(), D = mk(1), dz = 3.6;   // half the body's depth (violin units)
    const sh = v.bass ? 'C2.5,22 9.5,26 10.9,33' : 'C6,22 11.6,24.6 11.6,31', shM = v.bass ? 'C-9.5,26 -2.5,22 0,22' : 'C-11.6,24.6 -6,22 0,22';
    const body = `M0,22${sh}C11.6,35.4 10,37.6 8.7,38.5L9.9,39.8C7.3,42.2 7.2,47.4 10,50.3L8.9,51.7C12.4,53.2 14.2,57 14.2,61.6C14.2,67.8 8,71.4 0,71.4C-8,71.4 -14.2,67.8 -14.2,61.6C-14.2,57 -12.4,53.2 -8.9,51.7L-10,50.3C-7.2,47.4 -7.3,42.2 -9.9,39.8L-8.7,38.5C-10,37.6 -11.6,35.4 ${v.bass ? '-10.9,33' : '-11.6,31'}${shM}Z`;
    extrude(TH, P, up(path(body, 6), k), -dz * k, dz * k, c, 'xy', shade(c, -0.22));
    const dk = shade(c, -0.35);
    box(P, [0, Y(-10.1, k), (dz + 0.6) * k], [4.4 * k, 9 * k, 2.4 * k], dk);                      // the peg box
    ellipsoid(P, [0, Y(-16.6, k), (dz + 0.6) * k], [3 * k, 3 * k, 1.8 * k], dk, 10);                // the scroll
    for (const [sd, y] of [[-1, -13.2], [-1, -9.6], [1, -11.4], [1, -7.8]]) box(D, [sd * 4.3 * k, Y(y + 0.85, k), (dz + 0.6) * k], [4.6 * k, 1.7 * k, 1.4 * k], DARK);
    box(P, [0, Y(17.5, k), (dz + 0.9) * k], [4.6 * k, 47 * k, 1.2 * k], DARK);                       // the fingerboard
    box(D, [0, Y(62.9, k), (dz + 0.4) * k], [4.4 * k, 11.4 * k, 0.8 * k], DARK);                     // the tailpiece
    box(D, [0, Y(49.8, k), (dz + 1.1) * k], [8.2 * k, 0.6 * k, 2.2 * k], '#ffffff');                // the bridge, standing up
    for (const sd of [-1, 1]) box(D, [sd * 5 * k, Y(47.7, k), dz * k + 0.05], [0.9 * k, 10 * k, 0.2], '#1d140c');   // the f-holes
    for (const t of [-1, -0.34, 0.34, 1]) { const a = [t * 1.1 * k, Y(-6, k), (dz + 1.7) * k], b = [t * 2.5 * k, Y(49.6, k), (dz + 2.25) * k], e = [t * 1.7 * k, Y(57.4, k), (dz + 0.9) * k];
      wire(D, a, b, 0.12 * k + 0.12); wire(D, b, e, 0.12 * k + 0.12); }   // the strings, over the bridge to the tailpiece
    if (v.chin) ellipsoid(D, [-7.6 * k, Y(65.4, k), (dz + 0.3) * k], [4.6 * k, 3.4 * k, 0.8 * k], DARK, 10);
    if (v.pin) cyl(P, [0, Y(71, k), 0], [0, Y(71 + v.pin, k), 0], 0.9 * k, 0.6 * k, '#333333', 8);
    return [P, D];
  }

  /* ── the props: in front of the person ── */
  const PROPS = {
    drums(TH, o) { const c = o.col, P = mk(), D = mk(1), seat = Math.max(40, o.hipH - 13);
      const stand = (x, z, y1) => { cyl(P, [x, 4, z], [x, y1, z], 1.6, 1.6, METAL, 8); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; cyl(P, [x, 14, z], [x + Math.cos(a) * 14, 1.5, z + Math.sin(a) * 14], 1.2, 1.2, METAL, 6); } };
      const cymbal = (x, y, z, r, tilt) => { cyl(P, [x, y, z], [x, y + 1.6, z], r, r * 0.25, GOLD, 24); stand(x, z, y); };
      // the throne, under the drummer
      cyl(P, [0, seat - 10, 0], [0, seat, 0], 24, 24, '#2b2b2b', 20); stand(0, 0, seat - 10);
      /* the kit, laid out as the 2D side view has it, stands a bass drum's depth (60 px) further forward than there: in 3D
         the drummer's thighs would otherwise run into the snare and the bass drum */
      const n0 = P.pos.length, DZ = 60;
      // the bass drum, its front head to the audience
      cyl(P, [0, 74, 80], [0, 74, 140], 72, 72, c, 28, HEAD); torus(P, [0, 74, 80], [0, 0, 1], 72, 2.2, METAL); torus(P, [0, 74, 140], [0, 0, 1], 72, 2.2, METAL);
      // the snare and hi-hat on the drummer's left, the floor tom and ride on the right, two toms on the bass drum
      cyl(P, [26, 118, 52], [26, 133, 52], 25, 25, c, 22, HEAD); stand(26, 52, 118);
      cymbal(64, 192, 40, 32); cyl(P, [64, 186, 40], [64, 187.6, 40], 32, 8, GOLD, 24);
      for (const x of [-27, 27]) cyl(P, [x, 160, 96], [x, 188, 86], 25, 25, c, 20, HEAD);
      cyl(P, [-64, 30, 50], [-64, 112, 50], 32, 32, c, 22, HEAD); for (const [dx, dz] of [[-22, -18], [22, -18], [0, 26]]) cyl(P, [-64 + dx, 0, 50 + dz], [-64 + dx, 40, 50 + dz], 1.6, 1.6, METAL, 6);
      cymbal(-88, 212, 110, 48); cymbal(72, 262, 124, 42);
      for (let i = n0 + 2; i < P.pos.length; i += 3) P.pos[i] += DZ;
      return [P, D]; },
    /* the grand piano, as the 2D one (always seen from the side there): the keys toward the player (40–92 px in front
       of the hips, their top 166 px up), the case from 128 to 192 px up and 470 px long, the lid open */
    piano(TH, o) { const c = o.col, P = mk(), D = mk(1), L = mk(), seat = Math.max(40, o.hipH - 13);
      // the bench, under the pianist
      box(P, [0, seat - 4.5, 0], [100, 9, 36], '#7a1f1f'); for (const [x, z] of [[-44, -14], [44, -14], [-44, 14], [44, 14]]) box(P, [x, (seat - 9) / 2, z], [5, seat - 9, 5], c);
      // the case seen from above: straight on the player's left (+x), curving in on the right toward the tail
      const top = [[150, 86], [-150, 86], [-150, 200], [-118, 290], [-60, 360], [20, 420], [90, 462], [150, 470]];
      extrude(TH, P, top, 128, 192, c, 'xz');
      const inner = top.map(([x, z]) => [x * 0.9, 278 + (z - 278) * 0.9]);   // the gold iron frame and strings, seen under the open lid
      extrude(TH, D, inner, 192, 192.8, '#c9a04a', 'xz');
      // the lid, open: hinged along the straight side, propped up
      const ang = 22 * Math.PI / 180;
      extrude(TH, L, top, 0, 2.5, c, 'xz');
      for (let i = 0; i < L.pos.length; i += 3) { const x = L.pos[i] - 150, y = L.pos[i + 1]; L.pos[i] = 150 + x * Math.cos(ang); L.pos[i + 1] = 192 + y - x * Math.sin(ang); }
      cyl(P, [-40, 192, 300], [-40, 192 + 190 * Math.tan(ang), 300], 1.6, 1.6, c, 6);   // the prop stick
      // the key bed and the keys
      box(P, [0, 142.5, 66], [300, 29, 52], c);
      box(D, [0, 161.5, 64], [280, 9, 40], '#ffffff');
      for (let i = 0; i < 35; i++) if ([0, 1, 3, 4, 5].includes(i % 7)) box(D, [-140 + (i + 1) * 8, 167.5, 74], [4.4, 3, 20], DARK);
      for (const s of [-1, 1]) box(P, [s * 145, 172, 66], [10, 20, 52], c);   // the key blocks at the ends
      box(P, [0, 210, 98], [150, 32, 3], c, [[1, 0, 0], [0, Math.cos(0.25), Math.sin(0.25)], [0, -Math.sin(0.25), Math.cos(0.25)]]);   // the music desk
      for (const [x, z] of [[130, 100], [-130, 100], [110, 440]]) cyl(P, [x, 0, z], [x, 128, z], 7, 7, c, 10);
      cyl(P, [0, 20, 104], [0, 128, 104], 4, 4, c, 8);   // the lyre and the pedals
      box(P, [0, 16, 104], [42, 4, 12], '#e2b23a');
      return [P, D, L]; },
    keyboard(TH, o) { const c = o.col, P = mk(), D = mk(1), h = Math.max(130, Math.min(215, o.hipH + 12)), z = 64;
      for (const s of [-1, 1]) cyl(P, [s * 104, 2, z], [-s * 92, h - 26, z], 2.2, 2.2, '#3a3f45', 8);
      for (const s of [-1, 1]) { box(P, [s * 103, 2, z], [30, 3, 6], '#3a3f45'); box(P, [s * 92, h - 26, z], [32, 3, 6], '#3a3f45'); }
      box(P, [0, h - 13, z], [300, 26, 40], c);
      box(D, [0, h + 0.6, z - 6], [276, 1.6, 22], '#ffffff');
      for (let i = 0; i < 28; i++) if ([0, 1, 3, 4, 5].includes(i % 7)) box(D, [-138 + 276 * (i + 1) / 28, h + 2, z - 1], [5, 1.6, 12], DARK);
      box(D, [0, h + 0.6, z + 12], [52, 1, 5], '#7fd0e6');
      return [P, D]; },
    micstand(TH, o) { const c = o.col, P = mk(), h = Math.max(150, Math.min(300, o.hipH + 96)), z = 54;
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + Math.PI / 2; cyl(P, [0, 16, z], [Math.cos(a) * 24, 1.5, z + Math.sin(a) * 24], 1.7, 1.7, c, 8); }
      cyl(P, [0, 4, z], [0, h, z], 1.7, 1.7, c, 10);
      // empty, as in 2D: the height clamp, the swivel at the top, a short arm and an open clip waiting for a microphone
      box(P, [0, h * 0.56 - 6, z], [8, 12, 8], METAL);
      ellipsoid(P, [0, h, z], [3, 3, 3], METAL, 10);
      cyl(P, [0, h, z], [0, h + 9, z - 9], 2, 2, '#333333', 10);
      torus(P, [0, h + 12.5, z - 12.5], [1, 0, 0], 5, 1.3, '#111111', 18, 290, 260);
      return [P]; }
  };

  /* a model, its colour from the hex the person's data has, mirrored for a handed item in the right hand */
  /* a near-black body (the piano, a microphone) would show no shading at all: lift it a little */
  const lit = hex => { const n = parseInt(hex.slice(1), 16), l = (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; return l < 40 ? shade(hex, 0.16 - l / 400) : hex; };
  function item(THREE, id, o) {
    const f = ITEMS[id]; if (!f) return null;
    o = Object.assign({ side: 1 }, o); o.col = lit(o.col || '#888888');
    const pieces = f(THREE, o);
    if (o.mirror) for (const P of pieces) { for (let i = 0; i < P.pos.length; i += 3) P.pos[i] = -P.pos[i]; for (let i = 0; i < P.idx.length; i += 3) { const t = P.idx[i + 1]; P.idx[i + 1] = P.idx[i + 2]; P.idx[i + 2] = t; } }
    return pieces;
  }
  function prop(THREE, id, o) { const f = PROPS[id]; if (!f) return null; o = Object.assign({}, o); o.col = lit(o.col || '#888888'); return f(THREE, o); }
  /* the 2D items' settings, for when house-character.js's own aren't to hand (its ITEMS win: house-character-three.js) */
  const META = {
    boombox: { upright: 1, col: '#333333' }, microphone: { col: '#333333' }, micstand: { upright: 1, cane: 1, col: '#333333' },
    /* neck: how far in front of the grip point (item z, px) the middle of the neck is. The 2D grip point is on the
       picture's plane, but the 3D neck stands over the body's front; house-character-three.js moves the instrument back
       by this much so the neck runs through the middle of the fist and the hand closes round it. The cello's and the double
       bass's necks are wider than a fist and run along the fingers: there the fist rests on the strings instead (the
       instrument goes back by the strings' height plus the fist's half depth, 5.6 px) */
    guitar: { handed: 1, grip: 90, col: '#CC6600', neck: 13 }, electricguitar: { handed: 1, grip: 90, col: '#0066CC', neck: 6.2 }, bass: { handed: 1, grip: 90, col: '#CC0000', neck: 6.2 },
    violin: { handed: 1, grip: 90, col: '#CC6600', neck: 4.5 }, viola: { handed: 1, grip: 90, col: '#CC6600', neck: 5.3 }, cello: { handed: 1, grip: 180, col: '#CC6600', neck: 26.4 },
    doublebass: { handed: 1, grip: 180, col: '#663300', neck: 36.8 }, violinbow: { col: '#663300' }, mandolin: { handed: 1, grip: 90, col: '#CC9966', neck: 5 },
    bongos: { upright: 1, col: '#CC6600' }, accordion: { upright: 1, col: '#CC0000' }, concertina: { upright: 1, col: '#663300' },
    trumpet: { col: '#FFCC00' }, flute: { col: '#CCCCCC' }, tambourine: { col: '#CC6600' }, maraca: { col: '#CC0000' }, drumstick: { col: '#CC9966' },
    piano: { col: '#000000' }, drums: { col: '#CC0000' }, keyboard: { col: '#333333' }
  };
  global.HouseItems3D = { item, prop, META, ITEMS: Object.keys(ITEMS), PROPS: Object.keys(PROPS), has: id => !!ITEMS[id], hasProp: id => !!PROPS[id] };
})(typeof window !== 'undefined' ? window : globalThis);
