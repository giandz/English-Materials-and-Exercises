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
    concertina(TH, o) { const s = o.side, c = o.col, P = mk(), D = mk(1), x0 = -s * 30;   // six-sided ends along the bellows' axis (across the body), the buttons on their outer caps
      cyl(P, [x0 - 13, Y(-6), 0], [x0 + 13, Y(-6), 0], 21, 21, '#e9e4d6', 6);
      for (let i = -2; i <= 2; i++) torus(D, [x0 + i * 4.3, Y(-6), 0], [1, 0, 0], 21.3, 0.5, '#6b6557', 6);
      for (const k of [-1, 1]) { const xa = x0 + k * 13, xb = x0 + k * 25; cyl(P, [xa, Y(-6), 0], [xb, Y(-6), 0], 25, 25, c, 6, shade(c, 0.15));
        for (const [dy, dz] of [[-9, -4], [-9, 4], [0, -8], [0, 0], [0, 8], [9, -4], [9, 4]]) cyl(D, [xb, Y(-6 + dy), dz], [xb + k * 1.6, Y(-6 + dy), dz], 2.4, 2.4, '#ffffff', 10); }
      return [P, D]; },
    trumpet(TH, o) { const s = o.side, c = o.col, P = mk();
      cyl(P, [0, Y(-28), 0], [0, Y(-23), 0], 2.6, 2.6, c, 10);               // the mouthpiece
      cyl(P, [0, Y(-23), 0], [0, Y(38), 0], 2, 2, c, 10);
      bell3(P, [0, Y(36), 0], [0, Y(54), 0], 2, 11, c, 20);     // the bell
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
    /* ── sports (house-character.js ITEMS, 'Sports'): as their 2D drawings. The balls are spheres with their seams and
       panels; the racket, the bat, the skateboard, the skis, the snowboard and the pole as drawn ── */
    beachball(TH, o) { const c = o.col, P = mk(), h = c.slice(1), r = 36, cy = Y(30);   // six panels: the colour and its two triad partners, white between
      const cols = [c, '#FFFFFF', '#' + h.slice(2) + h.slice(0, 2), '#FFFFFF', '#' + h.slice(4) + h.slice(0, 4), '#FFFFFF'];
      for (let i = 0; i < 6; i++) lune(P, [0, cy, 0], r, i / 6 * Math.PI * 2 - Math.PI / 2, (i + 1) / 6 * Math.PI * 2 - Math.PI / 2, cols[i]);
      /* (built round y, then turned so its poles face the viewer and the back, the panels radiating from the middle as in 2D) */
      for (let i = 0; i < P.pos.length; i += 3) { const y = P.pos[i + 1] - cy, z = P.pos[i + 2]; P.pos[i + 1] = cy - z; P.pos[i + 2] = y; }
      ellipsoid(P, [0, cy, r], [4, 4, 1.2], '#FFFFFF', 10); ellipsoid(P, [0, cy, -r], [4, 4, 1.2], '#FFFFFF', 10); P.shine = 1; return [P]; },
    soccerball(TH, o) { const P = mk(), D = mk(), r = 25, c0 = [0, Y(22), 0];
      ellipsoid(P, c0, [r, r, r], o.col, 24);
      const ph = (1 + Math.sqrt(5)) / 2, V12 = [[-1, ph, 0], [1, ph, 0], [-1, -ph, 0], [1, -ph, 0], [0, -1, ph], [0, 1, ph], [0, -1, -ph], [0, 1, -ph], [ph, 0, -1], [ph, 0, 1], [-ph, 0, -1], [-ph, 0, 1]];
      for (const v of V12) patch(D, c0, r, norm(v), 0.27, 5, '#222222');   // twelve black pentagons
      return [P, D]; },
    basketball(TH, o) { const P = mk(), r = 27, c0 = [0, Y(24), 0];
      ellipsoid(P, c0, [r, r, r], o.col, 24);
      for (const n of [[0, 1, 0], [1, 0, 0], [0, 0, 1]]) torus(P, c0, n, r + 0.1, 0.7, '#222222', 40);   // the equator and two meridians
      for (const k of [-1, 1]) torus(P, [c0[0] + k * r * 0.62, c0[1], c0[2]], [1, 0, 0], r * Math.cos(Math.asin(0.62)) + 0.1, 0.7, '#222222', 32);   // the two curved seams
      return [P]; },
    volleyball(TH, o) { const P = mk(), r = 24, c0 = [0, Y(21), 0];
      ellipsoid(P, c0, [r, r, r], o.col, 24);
      for (const [n, off] of [[[1, 0.3, 0], 0.35], [[-1, 0.3, 0], 0.35], [[0, 1, 0.4], 0.45], [[0, -1, 0.4], 0.45], [[0.3, 0, 1], 0.4], [[0.3, 0, -1], 0.4]]) {
        const d = norm(n); torus(P, [c0[0] + d[0] * r * off, c0[1] + d[1] * r * off, c0[2] + d[2] * r * off], d, r * Math.sqrt(1 - off * off) + 0.1, 0.35, '#5f6870', 32); }
      return [P]; },
    football(TH, o) { const c = o.col, P = mk(), cy = Y(24);   // pointed at both ends, along the hand
      const prof = []; for (let i = 0; i <= 16; i++) { const t = i / 16, y = -32 + 64 * t, rr = 20 * Math.pow(Math.max(0, 1 - Math.pow((y) / 32, 2)), 0.75); prof.push([Math.max(0.3, rr), cy - y]); }
      lathe(P, prof, 20, c, 0, 0, [0, cy, 0]);
      for (const k of [-1, 1]) { const yy = 22 * k, rr = 20 * Math.pow(1 - Math.pow(yy / 32, 2), 0.75); torus(P, [0, cy + yy, 0], [0, 1, 0], rr + 0.2, 1, '#ffffff', 24); }
      box(P, [0, cy, 19.6], [1.6, 28, 1], '#ffffff'); for (let i = 0; i < 5; i++) box(P, [0, cy + 12 - i * 6, 19.8], [8, 1.4, 1], '#ffffff');   // the laces
      return [P]; },
    tennisball: (TH, o) => seamBall(o, 8.6, 11, '#ffffff', 0.7, false),
    baseball: (TH, o) => seamBall(o, 9.4, 11, '#CC0000', 0.55, true),
    tennisracket(TH, o) { const c = o.col, P = mk(), Sg = mk();   // behind the arms: the grip in the fist, the throat, the head and its strings
      box(P, [0, Y(7), 0], [5.6, 34, 4.4], '#222222');
      for (const k of [-1, 1]) cyl(P, [k * 2, Y(24), 0], [k * 9, Y(46), 0], 1.6, 1.6, c, 8);
      const ring = []; for (let i = 0; i <= 40; i++) { const t = i / 40 * Math.PI * 2; ring.push([19 * Math.cos(t), Y(70 + 27 * Math.sin(t)), 0]); }
      for (let i = 0; i < 40; i++) cyl(P, ring[i], ring[i + 1], 1.9, 1.9, c, 8);
      const inE = (x) => 27 * Math.sqrt(Math.max(0, 1 - x * x / 361)), inX = y => 19 * Math.sqrt(Math.max(0, 1 - y * y / 729));
      for (const x of [-12, -6, 0, 6, 12]) { const h = inE(x) - 1; cyl(Sg, [x, Y(70 - h), 0], [x, Y(70 + h), 0], 0.35, 0.35, '#c9cdd2', 4); }
      for (const y of [-18, -10, 0, 10, 18]) { const w = inX(y) - 1; cyl(Sg, [-w, Y(70 + y), 0], [w, Y(70 + y), 0], 0.35, 0.35, '#c9cdd2', 4); }
      return [P, Sg]; },
    baseballbat(TH, o) { const c = o.col, P = mk(), k = 1.25, yy = y => Y(y * k - 30);   // 25% longer, held up from the knob
      const prof = [[0.3, -10], [4, -10.5], [4, -9], [2.2, -8], [2.4, 20], [3.6, 50], [5.6, 75], [6.4, 84], [6.4, 92], [5, 98], [2.5, 100], [0.3, 100.3]];
      lathe(P, prof.map(([r, y]) => [r * 1, yy(y)]), 18, c, 0, 0, [0, yy(45), 0]); return [P]; },
    mitt(TH, o) { const c = o.col, P = mk();
      extrude(TH, P, up(path('M-13,2Q-19,-12 -11,-16Q-6,-17 -5,-9Q-3,-22 3,-21Q8,-20 7,-9Q11,-18 15,-14Q19,-9 15,4Q22,10 18,22Q12,34 -2,33Q-16,31 -17,16Q-18,8 -13,2Z', 6), 1), -6, 6, c);
      for (const dd of ['M-5,-9V2', 'M7,-9V1', 'M15,4Q8,10 -2,9Q-10,8 -13,2']) { const pts = path(dd, 6).map(([x, y]) => [x, Y(y), 6.2]); for (let i = 0; i < pts.length - 1; i++) cyl(P, pts[i], pts[i + 1], 0.6, 0.6, shade(c, -0.4), 5); }
      return [P]; },
    skateboard(TH, o) { const s = o.side, c = o.col, P = mk(), W = mk();   // carried by one end, upright, the wheels turned away from the body
      { const n0 = P.pos.length / 3; extrude(TH, P, up(path(`M${-s * 7},-18Q0,-12 0,-2V96Q0,106 ${-s * 7},112L${-s * 4},114Q${s * 5.5},108 ${s * 5.5},96V-2Q${s * 5.5},-14 ${-s * 4},-20Z`, 6), 1), -13, 13, c); }
      for (const y of [8, 86]) { box(W, [s * 6, Y(y), 0], [4, 5, 24], '#5f6870');
        for (const z of [-9.5, 9.5]) cyl(W, [s * 9.5, Y(y), z - 3.5], [s * 9.5, Y(y), z + 3.5], 5.5, 5.5, '#f1ede0', 14); }
      return [P, W]; },
    skis(TH, o) { const s = o.side, c = o.col, P = mk(), x = s > 0 ? -6 : -12;   // a pair standing beside the hand, tips up
      for (const k of [0, 11]) { const X = x + k; extrude(TH, P, up(path(`M${X},232V-196Q${X},-214 ${X + 5},-222L${X + 9},-218Q${X + 9},-206 ${X + 9},-196V232Z`, 6), 1), -1.3, 1.3, c); }
      box(P, [x + 10, Y(128), 0], [24, 16, 5], '#333333'); return [P]; },
    snowboard(TH, o) { const s = o.side, c = o.col, P = mk(), x = s > 0 ? -26 : -6;   // standing on its tail beside the hand
      extrude(TH, P, up(path(`M${x},-189Q${x},-205 ${x + 16},-205Q${x + 32},-205 ${x + 32},-189V216Q${x + 32},232 ${x + 16},232Q${x},232 ${x},216Z`, 6), 1), -1.8, 1.8, c);
      for (const [a, b] of [[-120, -60], [-90, -30]]) { const p0 = [x + 5, Y(a), 1.9], p1 = [x + 27, Y(b), 1.9]; cyl(P, p0, p1, 3, 3, '#ffffff', 6); }
      for (const y of [50, 160]) box(P, [x + 16, Y(y), 3.5], [26, 20, 3.4], '#333333'); return [P]; },
    skipole(TH, o) { const c = o.col, P = mk(), M = mk();   // from the hand down to the snow
      cyl(M, [0, Y(-14), 0], [5, Y(232), 0], 1.7, 1.2, '#9aa3ad', 8); M.shine = 1;
      torus(P, [4.6, Y(212), 0], [0, 1, 0], 10, 1.1, '#333333', 20);
      cyl(P, [0, Y(-26), 0], [0, Y(-4), 0], 5, 4.6, c, 12);
      handleArc(P, 'M-5,-24Q-11,-12 -5,-4', 1, 0, 0, 0.8, c); return [P, M]; },
    /* ── bags and luggage, umbrellas and canes, hats in the hand (house-character.js ITEMS): as their 2D drawings ── */
    box(TH, o) { const s = o.side, c = o.col, P = mk(), ox = -s * 36;   // carried level, the hands under it
      box(P, [ox, Y(-20), 0], [74, 56, 56], c); box(P, [ox, Y(-34), 0], [74.6, 0.6, 56.6], shade(c, -0.3));
      box(P, [ox, Y(-38), 0], [12, 20.6, 56.4], shade(c, 0.4)); return [P]; },   // the tape over the top and down the sides
    bag(TH, o) { const c = o.col, P = mk(); handleArc(P, 'M-11,24Q0,-8 11,24', 1, 0, 0, 1.3, shade(c, -0.4));
      extrude(TH, P, up(path('M-22,22H22L25,62Q25,66 21,66H-21Q-25,66 -25,62Z', 5), 1), -9, 9, c); return [P]; },
    purse(TH, o) { const c = o.col, P = mk(), G = mk(), k = 1.4, ty = -18;
      handleArc(P, 'M-9,36Q0,-10 9,36', k, 0, ty, 1.1 * k, shade(c, -0.4));
      extrude(TH, P, up(path('M-15,33H15Q18.5,33 18,37L16,53Q15.6,57 12,57H-12Q-15.6,57 -16,53L-18,37Q-18.5,33 -15,33Z', 5), k, 0, ty / k), -5 * k, 5 * k, c);
      const fl = path('M-17.6,40Q0,50 17.6,40', 8).map(([x, y]) => [x * k, Y(y * k + ty), 5 * k + 0.3]); for (let i = 0; i < fl.length - 1; i++) cyl(P, fl[i], fl[i + 1], 0.5, 0.5, shade(c, -0.35), 5);   // the flap's edge
      ellipsoid(G, [0, Y(45.5 * k + ty), 5 * k + 0.5], [2.2 * k, 2.2 * k, 1.2], GOLD, 10); G.shine = 1; return [P, G]; },
    briefcase(TH, o) { const c = o.col, P = mk(), G = mk(), k = 1.35, ty = -16;
      handleArc(P, 'M-8,22V15Q-8,11 -4,11H4Q8,11 8,15V22', k, 0, ty, 1.3 * k, shade(c, -0.4));
      box(P, [0, Y(39 * k + ty), 0], [54 * k, 36 * k, 16 * k], c); box(P, [0, Y(33 * k + ty), 0], [54 * k + 0.6, 0.6, 16 * k + 0.6], shade(c, -0.35));
      box(G, [0, Y(33 * k + ty), 8 * k + 0.3], [8 * k, 6 * k, 1], GOLD); G.shine = 1; return [P, G]; },
    suitcase(TH, o) { const c = o.col, P = mk(), k = 1.3, ty = -12;
      handleArc(P, 'M-9,24V12Q-9,8 -5,8H5Q9,8 9,12V24', k, 0, ty, 1.4 * k, shade(c, -0.4));
      box(P, [0, Y(57 * k + ty), 0], [50 * k, 68 * k, 26 * k], c);
      for (const x of [-12, 12]) box(P, [x * k, Y(57 * k + ty), 13 * k + 0.2], [1, 68 * k, 0.4], shade(c, -0.35));
      for (const x of [-16, 16]) cyl(P, [x * k, Y(93 * k + ty), -9 * k - 2], [x * k, Y(93 * k + ty), -9 * k + 2], 3.4 * k, 3.4 * k, '#222222', 12);
      return [P]; },
    cane(TH, o) { const s = o.side, c = o.col, P = mk(), L = Math.max(40, o.len || 200);   // down to the floor (len), its crook over the fist
      cyl(P, [0, 0, 0], [0, -(L - 5), 0], 1.8, 1.8, c, 10); cyl(P, [0, -(L - 5), 0], [0, -(L - 1.5), 0], 2.5, 2.5, '#222222', 10);
      handleArc(P, `M0,0Q0,-9 ${-s * 8},-9Q${-s * 14},-9 ${-s * 14},-3`, 1, 0, 0, 1.8, c); return [P]; },
    parasol: (TH, o) => brolly(TH, o, 1, true), umbrella: (TH, o) => brolly(TH, o, 1.5, true),
    parasolclosed: (TH, o) => brolly(TH, o, 1, false), umbrellaclosed: (TH, o) => brolly(TH, o, 1.5, false),
    hat_cap: (TH, o) => handHat(o, 'cap'), hat_beanie: (TH, o) => handHat(o, 'beanie'), hat_sunhat: (TH, o) => handHat(o, 'sunhat'),
    hat_hardhat: (TH, o) => handHat(o, 'hardhat'), hat_fedora: (TH, o) => handHat(o, 'fedora'),
    hat_motohelmet: (TH, o) => handHat(o, 'motohelmet'),
    /* ── kitchen and cleaning (house-character.js ITEMS): as their 2D drawings. Cutlery is shiny metal; cups, bowls, plates
       and cakes are held level (upright), their 2D side view turned round their middle ── */
    fork(TH, o) { const P = mk(); box(P, [0, Y(10.5), 0], [3.4, 39, 1.6], o.col);
      extrude(TH, P, up([[-4.6, 29], [4.6, 29], [4.6, 46], [3, 46], [3, 35], [0.8, 35], [0.8, 46], [-0.8, 46], [-0.8, 35], [-3, 35], [-3, 46], [-4.6, 46]], 1), -0.7, 0.7, o.col); P.shine = 1; return [P]; },
    knife(TH, o) { const P = mk(); box(P, [0, Y(5.5), 0], [4.2, 29, 2], o.col);
      extrude(TH, P, up(path('M-2.1,19V44Q-2,50 2.6,48Q5.2,40 4.2,19Z', 6), 1), -0.6, 0.6, o.col); P.shine = 1; return [P]; },
    spoon(TH, o) { const P = mk(); box(P, [0, Y(12.5), 0], [3.4, 43, 1.4], o.col); ellipsoid(P, [0, Y(41), 0], [5.2, 7.2, 2], o.col, 14); P.shine = 1; return [P]; },
    pan(TH, o) { const c = o.col, P = mk(), cy = Y(45);   // its handle in the fist, the pan face on to the viewer
      box(P, [0, Y(9.5), 0], [4.8, 37, 3.4], shade(c, -0.2));
      cyl(P, [0, cy, -1.5], [0, cy, 1.5], 18, 18, c, 28); torus(P, [0, cy, 2.6], [0, 0, 1], 16.6, 1.7, c, 28);
      cyl(P, [0, cy, 1.55], [0, cy, 1.8], 14, 14, shade(c, 0.18), 24); return [P]; },
    cup: (TH, o) => drink(TH, o, { top: -12, bot: 13, r0: 10, r1: 8, hR: 7.5, hr: 1.6, hy: 1.5, fill: '#6b4226' }),
    mug: (TH, o) => drink(TH, o, { top: -16, bot: 13, r0: 9, r1: 9, hR: 8, hr: 2.4, hy: -1, fill: '#4a2c18' }),
    bowl(TH, o) { const s = o.side, c = o.col, P = mk(), ox = -s * 14, oy = -2, at = y => Y(y + oy);
      const q = t => { const u = 1 - t; return [u * u * 17 + 2 * u * t * 17, u * u * -6 + 2 * u * t * 12 + t * t * 13]; };   // the 2D side outline, round its middle
      for (let i = 0; i < 8; i++) { const a = q(i / 8), b2 = q((i + 1) / 8); cyl(P, [ox, at(a[1]), 0], [ox, at(b2[1]), 0], a[0], Math.max(0.5, b2[0]), c, 24); }
      cyl(P, [ox, at(-5.4), 0], [ox, at(-6.2), 0], 16.4, 16.4, '#f4d58a', 24); return [P]; },
    plate(TH, o) { const s = o.side, c = o.col, P = mk(), ox = -s * 16, at = (x, y, z) => [x + ox, Y(y), z || 0];
      cyl(P, at(0, 4), at(0, 1.2), 21, 23, c, 28);
      { const n0 = P.pos.length; ellipsoid(P, at(0, 1), [13, 13, 12], '#CC6600', 16);   // the food: its lower half cut off at the plate's top, so nothing shows underneath
        const top = Y(1.2) - 0.05; for (let i = n0 + 1; i < P.pos.length; i += 3) if (P.pos[i] < top) P.pos[i] = top; }
      ellipsoid(P, at(6, -6, 4), [3.4, 3.4, 3.4], '#00CC66', 10); ellipsoid(P, at(-6, -4, -3), [2.6, 2.6, 2.6], '#CC0000', 10);
      return [P]; },
    cake(TH, o) { const s = o.side, c = o.col, P = mk(), ox = -s * 20, at = (x, y, z) => [x + ox, Y(y - 2), z || 0];
      cyl(P, at(0, 4), at(0, 1.5), 25, 27, '#ffffff', 30);
      cyl(P, at(0, 1.5), at(0, -18), 22, 22, shade(c, 0.55), 28); cyl(P, at(0, -18), at(0, -28), 22.4, 22.4, c, 28);
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; ellipsoid(P, at(Math.cos(a) * 22.2, -17, Math.sin(a) * 22.2), [3.2, 3.6, 3.2], c, 8); }   // the icing's drips
      for (const x of [-11, 0, 11]) { cyl(P, at(x, -27), at(x, -40), 1.6, 1.6, '#0066CC', 8); ellipsoid(P, at(x, -44), [2.6, 4.4, 2.6], '#FFCC00', 10); }
      return [P]; },
    pizzabox(TH, o) { const s = o.side, c = o.col, P = mk(), ox = -s * 30, at = (x, y, z) => [x + ox, Y(y - 1), z || 0];
      box(P, at(0, -4), [66, 12, 66], c); box(P, at(0, -5.5), [66.6, 0.6, 66.6], shade(c, -0.3));
      cyl(P, at(0, -5, 33), at(0, -5, 33.5), 3.6, 3.6, '#CC0000', 14); return [P]; },
    broom(TH, o) { const c = o.col, P = mk(), k = 1.25, at = y => Y(y * k);   // behind the arms, stretched a quarter longer as in 2D
      box(P, [0, at(11), 0], [4.8, 162 * k, 4.8], WOOD);
      extrude(TH, P, up([[-9, 90], [9, 90], [17, 128], [-17, 128]], 1).map(([x, y]) => [x, y * k]), -5, 5, c);
      box(P, [0, at(96), 0], [18.4, 3 * k, 10.6], '#CC0000'); return [P]; },
    mop(TH, o) { const c = o.col, P = mk(), k = 1.25, at = y => Y(y * k);
      box(P, [0, at(13), 0], [4.8, 166 * k, 4.8], WOOD);
      extrude(TH, P, up(path('M-12,94H12Q20,106 18,124Q14,132 10,124Q8,132 4,125Q0,133 -4,125Q-8,132 -10,124Q-14,132 -18,124Q-20,106 -12,94Z', 5), 1).map(([x, y]) => [x, y * k]), -7, 7, c);
      box(P, [0, at(93), 0], [24, 6 * k, 15], '#0066CC'); return [P]; },
    duster(TH, o) { const c = o.col, P = mk(); box(P, [0, Y(8), 0], [4, 34, 4], WOOD);
      for (const [x, y, rx, ry] of [[0, 60, 9, 14], [-8, 50, 8, 13], [8, 50, 8, 13], [-5, 38, 8, 12], [5, 38, 8, 12], [0, 28, 7, 9]]) ellipsoid(P, [x, Y(y), 0], [rx, ry, rx * 0.8], c, 12);
      return [P]; },
    /* ── tools (house-character.js ITEMS, 'Tools'): as their 2D drawings, down the fingers from the grip; metal catches the
       light (shine), handles are the item's colour or wood ── */
    wrench(TH, o) { const P = mk(); extrude(TH, P, up(path('M-3,-8L3,-8L3,33C9,35 10,42 8,48L4,47L4,40L-4,40L-4,47L-8,48C-10,42 -9,35 -3,33Z', 6), 1), -1.6, 1.6, o.col); P.shine = 1; return [P]; },
    hammer(TH, o) { const P = mk(), H = mk();
      box(P, [0, Y(13.5), 0], [4.4, 45, 4.4], WOOD);
      extrude(TH, H, up(path('M-11,29H7Q10,29 10,32V37Q10,40 7,40H-11Z', 4), 1), -3.6, 3.6, o.col); H.shine = 1; return [P, H]; },
    screwdriver(TH, o) { const P = mk(), M = mk();
      cyl(P, [0, Y(-10), 0], [0, Y(14), 0], 4.4, 4.6, o.col, 12);
      cyl(M, [0, Y(12), 0], [0, Y(40), 0], 1.2, 1.2, METAL, 8); cyl(M, [0, Y(40), 0], [0, Y(44), 0], 1.4, 0.4, METAL, 8); M.shine = 1; return [P, M]; },
    pliers(TH, o) { const P = mk(), M = mk();
      for (const k of [-1, 1]) {
        extrude(TH, P, up([[k, 13], [k * 6.5, -12], [k * 5, -14], [k * 3.2, -12], [-k * 1.5, 13]], 1), k > 0 ? 0 : -2.6, k > 0 ? 2.6 : 0, o.col);
        extrude(TH, M, up([[-k * 3.2, 13], [-k * 4, 31], [-k * 0.4, 35], [k * 0.6, 15]], 1), k > 0 ? 0 : -2.2, k > 0 ? 2.2 : 0, METAL); }
      cyl(M, [0, Y(14), -2.8], [0, Y(14), 2.8], 2.6, 2.6, METAL, 12); M.shine = 1; return [P, M]; },
    paintbrush(TH, o) { const P = mk(), M = mk();
      cyl(P, [0, Y(-9), 0], [0, Y(25), 0], 2.2, 2.4, WOOD, 10);
      cyl(M, [0, Y(24), 0], [0, Y(31), 0], 3.6, 3.6, METAL, 12); M.shine = 1;
      const br = mk(); extrude(TH, br, up(path('M-3.6,31Q-4.8,39 0,47Q4.8,39 3.6,31Z', 6), 1), -2.4, 2.4, o.col); return [P, M, br]; },
    flashlight(TH, o) { const P = mk(), L = mk();
      cyl(P, [0, Y(-10), 0], [0, Y(22), 0], 4.2, 4.2, o.col, 14); cyl(P, [0, Y(22), 0], [0, Y(29), 0], 4.2, 8.5, o.col, 18); cyl(P, [0, Y(29), 0], [0, Y(33), 0], 8.5, 8.5, o.col, 18);
      cyl(L, [0, Y(33), 0], [0, Y(33.6), 0], 7.6, 7.6, '#FFFF99', 18); torus(L, [0, Y(33), 0], [0, 1, 0], 8.1, 0.8, '#FFCC00', 18); L.shine = 1; return [P, L]; },
    multimeter(TH, o) { const P = mk(), G = mk(), W2 = mk();
      box(P, [0, Y(7), 0], [22, 42, 8], o.col);
      box(G, [0, Y(-5), 4.1], [16, 10, 0.4], '#cfe0c8'); G.shine = 1;
      cyl(P, [0, Y(12), 4], [0, Y(12), 5.6], 6.5, 6.5, '#333333', 18); box(P, [1.75, Y(9.75), 5.8], [1.2, 5.5, 0.3], '#ffffff');
      for (const [x, cc] of [[-5, '#CC0000'], [5, '#111111']]) cyl(P, [x, Y(24), 4], [x, Y(24), 4.6], 1.6, 1.6, cc, 8);
      /* the leads, from their jacks down to the probes */
      const lead = (dd, cc) => { const pts = path(dd, 8).map(([x, y]) => [x, Y(y), 3.5]); for (let i = 0; i < pts.length - 1; i++) cyl(W2, pts[i], pts[i + 1], 0.65, 0.65, cc, 5); };
      lead('M-5,25Q-22,44 -10,58Q2,72 -16,78', '#CC0000'); lead('M5,25Q24,42 12,58Q0,74 18,80', '#111111');   // (the 2D T curves written out)
      cyl(W2, [-16, Y(76), 3.5], [-20, Y(98), 3.5], 2, 1.8, '#CC0000', 10); cyl(W2, [18, Y(78), 3.5], [22, Y(100), 3.5], 2, 1.8, '#222222', 10);
      const tips = mk(); cyl(tips, [-20.4, Y(100), 3.5], [-22, Y(110), 3.5], 0.8, 0.3, '#8a9299', 6); cyl(tips, [22.4, Y(102), 3.5], [24, Y(112), 3.5], 0.8, 0.3, '#8a9299', 6); tips.shine = 1;
      return [P, G, W2, tips]; },
    solderingiron(TH, o) { const s = o.side, P = mk(), M = mk(), Cd = mk();
      cyl(P, [0, Y(-11), 0], [0, Y(17), 0], 4.4, 4.4, o.col, 14); cyl(P, [0, Y(16), 0], [0, Y(21), 0], 4, 4, '#222222', 12);
      cyl(M, [0, Y(18), 0], [0, Y(44), 0], 1.8, 1.8, METAL, 10); cyl(M, [0, Y(44), 0], [0, Y(54), 0], 1.8, 0.2, METAL, 10); M.shine = 1;
      const pts = path(`M0,-11Q${-s * 10},-26 ${-s * 4},-38Q${s * 2},-50 ${-s * 12},-58`, 8).map(([x, y]) => [x, Y(y), 0]);
      for (let i = 0; i < pts.length - 1; i++) cyl(Cd, pts[i], pts[i + 1], 1, 1, '#222222', 6);   // the cord
      return [P, M, Cd]; },
    toolbox(TH, o) { const c = o.col, P = mk(), M = mk();   // carried by its handle, level
      const hp = path('M-18,14V4Q-18,0 -14,0H14Q18,0 18,4V14', 6).map(([x, y]) => [x, Y(y), 0]);
      for (let i = 0; i < hp.length - 1; i++) cyl(P, hp[i], hp[i + 1], 1.6, 1.6, '#444444', 8);
      { const n0 = P.pos.length / 3; extrude(TH, P, up([[-40, 26], [-34, 12], [34, 12], [40, 26]], 1), -15, 15, shade(c, -0.18)); }   // the lid
      box(P, [0, Y(43), 0], [84, 34, 32], c); box(P, [0, Y(34), 0], [84.6, 0.8, 32.6], shade(c, -0.4));
      for (const x of [-23.5, 23.5]) box(M, [x, Y(32), 16.2], [9, 10, 1.2], METAL); M.shine = 1;
      return [P, M]; },
    /* ── everyday things (house-character.js ITEMS, 'Everyday'): their 2D drawings' sizes, x across, 2D y down as −y, z toward
       the viewer, the grip point at the origin. Screens and keys catch the light (shine). Printed pages carry the 2D
       drawing itself as a picture (P.tex: house-character-three.js paints it on): the masthead, the text and the photo of a
       person (one of the 2D characters, chosen by the holder's name, as in 2D) ── */
    book(TH, o) { const c = o.col, P = mk(), cy = Y(11), pg = '#f1ece0';
      box(P, [0, cy, 3.1], [30, 42, 1.2], c); box(P, [0, cy, -3.1], [30, 42, 1.2], c); box(P, [-14.3, cy, 0], [1.4, 42, 7.4], c);   // the covers and the spine
      box(P, [0.8, cy, 0], [27.6, 40.4, 5], pg);                                    // the pages
      box(P, [-11, cy, 3.75], [0.8, 42, 0.2], shade(c, -0.35));                      // the spine's crease on the front
      box(P, [2, Y(0.5), 3.8], [14, 5, 0.3], '#f1dcc0');                             // the label
      return [P]; },
    phone(TH, o) { const P = mk(), S = mk(); box(P, [0, Y(3.5), 0], [16, 31, 2.2], o.col);
      box(S, [0, Y(3), 1.15], [12, 24, 0.3], '#7fb6e6'); S.shine = 1; return [P, S]; },
    tablet(TH, o) { const P = mk(), S = mk(); box(P, [0, Y(8), 0], [34, 48, 2.6], o.col);
      box(S, [0, Y(7), 1.35], [28, 40, 0.3], '#7fb6e6'); S.shine = 1; return [P, S]; },
    keys(TH, o) { const P = mk(), K = mk();   // hanging from the fist: the ring, a gold key, a fob
      torus(K, [0, Y(13), 0], [0, 0, 1], 5, 0.8, '#9aa3ab', 18);
      extrude(TH, K, up([[-2.5, 17.5], [-6, 36], [-3.6, 36.5], [-3.4, 32.5], [-1.6, 32.8], [-1.2, 29], [0.6, 29.2], [0, 18]], 1), -0.6, 0.6, '#d7b54a');
      K.shine = 1;
      box(P, [5.75, Y(24.5), 0], [7.5, 14, 2.6], o.col);
      return [P, K]; },
    balloon(TH, o) { const P = mk(), B = mk();   // floating on its string, straight up
      const q = t => { const u = 1 - t; return [2 * u * t * 9, Y(u * u * 8 + 2 * u * t * -30 + t * t * -66)]; };
      for (let i = 0; i < 10; i++) { const a = q(i / 10), b2 = q((i + 1) / 10); cyl(P, [a[0], a[1], 0], [b2[0], b2[1], 0], 0.45, 0.45, '#777777', 5); }
      cyl(B, [0, Y(-64), 0], [0, Y(-70), 0], 0.8, 4, o.col, 10);
      ellipsoid(B, [0, Y(-98), 0], [24, 30, 24], o.col, 20); B.shine = 1;
      return [P, B]; },
    teddy(TH, o) { const s = o.side, c = o.col, l = shade(c, 0.45), P = mk(), ox = s * 9, oy = 4, at = (x, y, z) => [x + ox, Y(y + oy), z || 0];   // dangling by one paw
      cyl(P, at(-s * 7, 4), at(-s * 10, -4), 3.5, 3.5, c, 10);
      ellipsoid(P, at(s * 9, 22), [3.6, 6, 3.6], c, 10);
      for (const x of [-5.5, 5.5]) ellipsoid(P, at(x, 41), [4.6, 6, 4.6], c, 10);
      ellipsoid(P, at(0, 28), [10.5, 12.5, 9], c, 16); ellipsoid(P, at(0, 30, 5.6), [6, 7.5, 4], l, 12);
      for (const x of [-7, 7]) ellipsoid(P, at(x, 3), [3.6, 3.6, 2.4], c, 10);
      ellipsoid(P, at(0, 10.5), [9.5, 9.5, 8.5], c, 16); ellipsoid(P, at(0, 13.5, 7), [4.4, 3.4, 3], l, 10);
      for (const x of [-3.4, 3.4]) ellipsoid(P, at(x, 8.5, 7.6), [1.1, 1.1, 0.8], '#111111', 8);
      ellipsoid(P, at(0, 12.2, 9.6), [1.3, 1.1, 0.9], '#111111', 8);
      return [P]; },
    camera(TH, o) { const s = o.side, c = o.col, P = mk(), G = mk(), ox = -s * 14, oy = -4, at = (x, y, z) => [x + ox, Y(y + oy), z || 0];   // level, the lens toward the viewer
      box(P, at(0, 0), [34, 22, 13], c); box(P, at(s > 0 ? -11 : 11, -13), [6, 4, 5], shade(c, -0.25));
      cyl(P, at(-s * 3, 1, 6.5), at(-s * 3, 1, 12), 8, 7.4, '#333333', 20);
      cyl(G, at(-s * 3, 1, 12), at(-s * 3, 1, 12.6), 5, 5, '#2a3b55', 18); G.shine = 1;
      box(P, at(s > 0 ? 10.5 : -10.5, -6, 6.6), [7, 4, 0.4], '#fffbe0');
      return [P, G]; },
    dslr(TH, o) { const s = o.side, c = o.col, P = mk(), G = mk(), ox = -s * 19, oy = -6, at = (x, y, z) => [x + ox, Y(y + oy), z || 0];
      extrude(TH, P, up([[-24, -12], [-9, -12], [-6, -20], [6, -20], [9, -12], [24, -12], [26, -10], [26, 13], [24, 15], [-24, 15], [-26, 13], [-26, -10]], 1, ox, oy), -8, 8, c);
      box(P, at(s * 21.5, 1.5), [15, 27, 19], shade(c, -0.25));                     // the grip
      box(P, at(-s * 21, -14.5), [6, 5, 6], shade(c, 0.2)); box(P, at(0, -17, 0), [8, 0.6, 3], '#CC0000');
      cyl(P, at(-s * 2, 3, 8), at(-s * 2, 3, 24), 13, 12.4, '#1b1b1b', 24);         // the lens barrel
      cyl(P, at(-s * 2, 3, 16), at(-s * 2, 3, 19), 13.6, 13.6, '#555555', 24);       // its focus ring
      cyl(G, at(-s * 2, 3, 24), at(-s * 2, 3, 24.6), 6.5, 6.5, '#24324a', 20); G.shine = 1;
      return [P, G]; },
    camcorder(TH, o) { const s = o.side, c = o.col, P = mk(), G = mk(), oy = -2, at = (x, y, z) => [s * x, Y(y + oy), z || 0];   // in profile, its lens pointing away from the body
      box(P, at(0, 0), [40, 20, 18], c);
      cyl(P, at(20, 0), at(32, 0), 7.5, 7.5, shade(c, -0.25), 20);
      cyl(G, at(32, 0), at(33, 0), 6, 6, '#24324a', 18); G.shine = 1;
      const st = t => { const u = 1 - t; return at(-16 * u * u + 16 * t * t, u * u * 11 + 2 * u * t * 17 + t * t * 11, 0); };
      for (let i = 0; i < 6; i++) cyl(P, st(i / 6), st((i + 1) / 6), 1.5, 1.5, '#1b1b1b', 6);   // the hand strap
      box(P, at(-18.5, -6.5, 10), [15, 11, 1.6], shade(c, 0.15));                    // the screen, flipped open on the near side
      box(G, at(-18.5, -6.5, 10.9), [12, 8, 0.3], '#7fb6e6');
      ellipsoid(P, at(-14, -13, 6), [2, 2, 2], '#CC0000', 8);
      return [P, G]; },
    newspaper: (TH, o) => printed(TH, o, 'newspaper', s => [s > 0 ? -112 : -8, -50, 120, 88], 0.6, 1),
    newspaperfolded: (TH, o) => printed(TH, o, 'newspaperfolded', s => [-s * 12 - 14, 0, 28, 44], 3, 0),
    magazine: (TH, o) => printed(TH, o, 'magazine', s => [-s * 16 - 22, -19, 44, 59], 2.4, 0),
    magazineopen: (TH, o) => printed(TH, o, 'magazineopen', s => [s > 0 ? -98 : -8, -42, 106, 72], 1.2, 1),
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
    piano(TH, o) { const c = o.col, B = mk(), P = mk(), D = mk(1), L = mk(), seat = Math.max(40, o.hipH - 13), RZ = PIANO.reach;
      // the bench, under the pianist
      box(B, [0, seat - 4.5, 0], [100, 9, 36], '#7a1f1f'); for (const [x, z] of [[-44, -14], [44, -14], [-44, 14], [44, 14]]) box(B, [x, (seat - 9) / 2, z], [5, seat - 9, 5], c);
      /* the piano itself is built as the 2D side view has it (its keys 40–92 px in front of the hips), then moved RZ further
         away (PIANO.reach): in 3D the arms reach the keys from a pianist's real distance, the elbows by the sides */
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
      /* all 88 keys (A0–C8), the low ones on the player's left (+x), as PIANO says; a page that plays the keys itself
         (HouseItems3D.liveKeys = true: house-midi.js) draws them, so they can go down */
      if (!API.liveKeys) { const wz = (PIANO.white.z0 + PIANO.white.z1) / 2 - RZ, bz = (PIANO.blk.z0 + PIANO.blk.z1) / 2 - RZ;
        box(D, [0, 157 + PIANO.white.h / 2 - 0.5, wz], [PIANO.width, PIANO.white.h - 1, PIANO.white.z1 - PIANO.white.z0], '#ffffff');
        for (let i = 1; i < PIANO.whites; i++) box(D, [PIANO.whiteX(i) + PIANO.w / 2, 165.6, wz], [0.35, 1, PIANO.white.z1 - PIANO.white.z0], '#9a9a9a');
        for (let n = PIANO.lo; n <= PIANO.hi; n++) if (PIANO.black(n)) box(D, [PIANO.keyX(n), 166 + PIANO.blk.h / 2, bz], [PIANO.blk.w, PIANO.blk.h, PIANO.blk.z1 - PIANO.blk.z0], DARK); }
      for (const s of [-1, 1]) box(P, [s * 145, 172, 66], [10, 20, 52], c);   // the key blocks at the ends
      box(P, [0, 210, 98], [150, 32, 3], c, [[1, 0, 0], [0, Math.cos(0.25), Math.sin(0.25)], [0, -Math.sin(0.25), Math.cos(0.25)]]);   // the music desk
      for (const [x, z] of [[130, 100], [-130, 100], [110, 440]]) cyl(P, [x, 0, z], [x, 128, z], 7, 7, c, 10);
      cyl(P, [0, 20, 104], [0, 128, 104], 4, 4, c, 8);   // the lyre and the pedals
      box(P, [0, 16, 104], [42, 4, 12], '#e2b23a');
      for (const Q of [P, D, L]) for (let k = 2; k < Q.pos.length; k += 3) Q.pos[k] += RZ;
      return [B, P, D, L]; },
    /* a guitarist's stool and acoustic guitar, held in playing position (GUITAR): not drawn in 2D (house-midi.js) */
    guitarist(TH, o) { const B = mk(), seat = Math.max(40, o.hipH - 13), G = GUITAR(o.hipH);
      box(B, [0, seat - 4, 0], [44, 8, 40], '#3a2418'); cyl(B, [0, 0, 0], [0, seat - 8, 0], 3, 3, '#3a3f45', 8);
      for (const a of [0, 1, 2, 3]) { const r = a * Math.PI / 2 + Math.PI / 4; cyl(B, [0, 2, 0], [Math.cos(r) * 22, 1, Math.sin(r) * 22], 2, 2, '#3a3f45', 6); }
      const pieces = ITEMS.guitar(TH, { col: o.col });
      for (const P of pieces) for (let i = 0; i < P.pos.length; i += 3) { const q = G.at([P.pos[i], P.pos[i + 1], P.pos[i + 2]]); P.pos[i] = q[0]; P.pos[i + 1] = q[1]; P.pos[i + 2] = q[2]; }
      return [B, ...pieces]; },
    keyboard(TH, o) { const c = o.col, P = mk(), D = mk(1), h = Math.max(130, Math.min(215, o.hipH + 12)), z = 64;
      for (const s of [-1, 1]) cyl(P, [s * 104, 2, z], [-s * 92, h - 26, z], 2.2, 2.2, '#3a3f45', 8);
      for (const s of [-1, 1]) { box(P, [s * 103, 2, z], [30, 3, 6], '#3a3f45'); box(P, [s * 92, h - 26, z], [32, 3, 6], '#3a3f45'); }
      box(P, [0, h - 13, z], [300, 26, 40], c);
      box(D, [0, h + 0.6, z - 6], [276, 1.6, 22], '#ffffff');
      for (let i = 0; i < 28; i++) if ([0, 1, 3, 4, 5].includes(i % 7)) box(D, [138 - 276 * (i + 1) / 28, h + 2, z - 1], [5, 1.6, 12], DARK);   // (the low notes on the player's left, +x)
      box(D, [0, h + 0.6, z + 12], [52, 1, 5], '#7fd0e6');
      return [P, D]; },
    micstand(TH, o) { const c = o.col, P = mk(), h = Math.max(150, Math.min(300, o.hipH + 96)), z = 54;
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + Math.PI / 2; cyl(P, [0, 16, z], [Math.cos(a) * 24, 1.5, z + Math.sin(a) * 24], 1.7, 1.7, c, 8); }
      cyl(P, [0, 4, z], [0, h, z], 1.7, 1.7, c, 10);
      // empty, as in 2D: the height clamp, the swivel at the top, a short arm and an open clip waiting for a microphone
      box(P, [0, h * 0.56 - 6, z], [8, 12, 8], METAL);
      ellipsoid(P, [0, h, z], [3, 3, 3], METAL, 10);
      cyl(P, [0, h, z], [0, h + 9, z - 9], 2, 2, '#333333', 10);
      /* the clip: turned to face the singer (its ring across the stand's front–back line), open at the top, sitting on the arm's end */
      torus(P, [0, h + 9 + 5, z - 9], [0, 0, 1], 5, 1.3, '#111111', 18, 290, 305);
      return [P]; },

    /* the seats and the desk, as the 2D ones (house-character.js propSVG): the seat's top 13 px under the hips, the chair's
       back and the beach chair's sling behind the sitter (−z), the desk in front (+z) */
    chair(TH, o) { const c = o.col, d = shade(c, -0.25), P = mk(), sy = Math.max(30, o.hipH - 13), top = o.hipH + 68;
      for (const x of [-20.5, 20.5]) { box(P, [x, top / 2, -20], [7, top, 7], c); box(P, [x * 23 / 20.5, (sy - 6) / 2, 20], [6, sy - 6, 6], c); }   // the back posts up to the backrest, the front legs
      box(P, [0, sy - 4, 0], [56, 8, 54], c);                                   // the seat
      box(P, [0, o.hipH + 51, -20], [48, 30, 4], d);                            // the backrest, between the posts
      return [P]; },
    stool(TH, o) { const c = o.col, d = shade(c, -0.25), P = mk(), sy = Math.max(30, o.hipH - 13);
      cyl(P, [0, sy - 8, 0], [0, sy, 0], 20, 20, c, 22);                        // the round seat
      for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);   // legs splayed out to the floor
        cyl(P, [cs * 12, sy - 6, sn * 12], [cs * 21, 0, sn * 21], 2.4, 2.4, c, 8); }
      torus(P, [0, (sy - 6) / 2, 0], [0, 1, 0], 16.5, 1.8, d, 24);              // the ring between the legs, halfway down
      return [P]; },
    desk(TH, o) { const c = o.col, d = shade(c, -0.25), P = mk(), h = 150, z = 74, w = 82, dp = 52;   // about 75 cm high, in front of the person
      box(P, [0, h - 5, z], [w * 2, 10, dp * 2], c);                            // the top
      for (const x of [-(w - 9), w - 9]) for (const zz of [z - dp + 9, z + dp - 9]) box(P, [x, (h - 6) / 2, zz], [6, h - 6, 6], METAL);   // metal legs
      box(P, [0, h - 25, z + 3], [w * 2 - 20, 6, dp * 2 - 14], d);              // the book tray under the top
      box(P, [0, h - 31, z + dp - 9], [w * 2 - 20, 46, 3], d);                  // its front panel (the far side), as the 2D front view shows it
      return [P]; },
    beachchair(TH, o) { const c = o.col, P = mk(), y = o.hipH, sy = Math.max(20, y - 13), WD = '#b98a55';
      /* a low folding deck chair: two crossed wooden frames each side, a striped sling from the top of the back down to the
         front rail, as the 2D side view (z = the 2D x × the way the person faces; heights up from the floor) */
      for (const x of [-34, 34]) {
        cyl(P, [x, y + 80, -60], [x, 0, 34], 2.6, 2.6, WD, 10);                  // the back upright, down to the front foot
        cyl(P, [x, sy + 7, 50], [x, 0, -44], 2.6, 2.6, WD, 10);                  // the seat rail, down to the back foot
      }
      for (const [yy, zz] of [[y + 78, -59], [sy + 6, 48], [4, -42], [4, 32]]) cyl(P, [-35, yy, zz], [35, yy, zz], 2.2, 2.2, WD, 10);   // cross bars
      /* the sling: a quadratic from the top bar down to the seat, then straight to the front bar */
      const q = t => { const u = 1 - t; return [u * u * -56 + 2 * u * t * -22 + t * t * 2, u * u * (y + 74) + 2 * u * t * (sy - 10) + t * t * (sy - 6)]; };
      const path = []; for (let i = 0; i <= 14; i++) path.push(q(i / 14)); path.push([24, sy - 4], [46, sy + 2]);
      const bands = [[-30, -20, c], [-20, -13, '#ffffff'], [-13, -6, c], [-6, 1, '#ffffff'], [1, 8, c], [8, 15, '#ffffff'], [15, 30, c]];
      for (const [x0, x1, col] of bands) sling(P, path, x0, x1, 1.6, col);
      return [P]; }
    ,
    /* ── the rest (house-character.js propSVG): bicycles, a scooter, a skateboard, skis, a snowboard, a stroller ── */
    bmx: (TH, o) => bike(o, 'bmx'), roadbike: (TH, o) => bike(o, 'roadbike'), mtb: (TH, o) => bike(o, 'mtb'),
    /* a kick scooter on the floor: deck 24 up between two wheels, the stem up from the front wheel to the bar (2D side view:
       z = its x, facing the way the person does) */
    scooter(TH, o) { const c = o.col, P = mk();
      for (const z of [-66, 80]) wheel(P, [0, 22, z], 22, 5, 3, 0);
      box(P, [0, 25.5, 0], [16, 7, 116], c); cyl(P, [0, 25.5, 58], [0, 22, 80], 3.5, 3.5, c, 10);
      cyl(P, [0, 22, 80], [0, 236, 66], 2.6, 2.6, METAL, 10);
      cyl(P, [-46, 238, 66], [46, 238, 66], 2.4, 2.4, '#5f6870', 10);
      for (const k of [-1, 1]) cyl(P, [k * 34, 238, 66], [k * 48, 238, 66], 4, 4, '#111111', 10);
      return [P]; },
    /* a skateboard: the deck under the feet, its kicked-up ends, the trucks and the four wheels below it */
    skateboard(TH, o) { const c = o.col, P = mk();
      const n0 = P.pos.length / 3, t0 = P.idx.length;
      extrude(TH, P, [[-66, 4], [-60, -1], [-48, -5.5], [48, -5.5], [60, -1], [66, 4], [64, 7], [48, 0], [-48, 0], [-64, 7]].map(([x, y]) => [x, y]), -13, 13, c);
      swapXZ(P, n0, t0);
      box(P, [0, -0.6, 0], [24, 1.2, 96], '#222222');   // the grip tape on top
      for (const z of [-38, 38]) { box(P, [0, -7.5, z], [30, 4, 5], METAL); for (const k of [-1, 1]) { cyl(P, [k * 12, -9.5, z], [k * 19, -9.5, z], 5.5, 5.5, '#f1ede0', 14); } }
      return [P]; },
    /* a pair of skis under the feet, tips curling up in front, the bindings */
    skis(TH, o) { const c = o.col, P = mk(), fx = Math.max(10, (o.hw || 24) * 0.55);
      for (const k of [-1, 1]) { const n0 = P.pos.length / 3, t0 = P.idx.length;
        extrude(TH, P, [[-200, 0], [168, 0], [182, 2], [195, 8], [202, 15], [208, 12], [198, 2], [168, -6], [-200, -6], [-205, -3]], k * fx - 8, k * fx + 8, c);
        swapXZ(P, n0, t0);
        box(P, [k * fx, 3.5, 0], [18, 7, 40], '#2b2b2b'); }
      return [P]; },
    /* a snowboard across the stance (long left to right, 60 deep), its ends turned up, and the two bindings */
    snowboard(TH, o) { const c = o.col, P = mk(), fx = Math.max(14, (o.hw || 24) * 0.75);
      extrude(TH, P, [[-150, 0], [150, 0], [166, 3], [170, 10], [176, 8], [170, -2], [150, -8], [-150, -8], [-170, -2], [-176, 8], [-170, 10], [-166, 3]], -30, 30, c);
      for (const k of [-1, 1]) box(P, [k * fx, 2.5, 0], [26, 7, 44], '#2b2b2b');
      return [P]; },
    /* a baby stroller in front of the person (170 ahead, twice the 2D size), the handle toward them */
    stroller(TH, o) { const c = o.col, P = mk(), d = shade(c, -0.25), z0 = 170, K2 = 2, Z = x => z0 + x * K2;
      for (const zz of [-24, 24]) for (const k of [-1, 1]) wheel(P, [k * 48, 13 * K2, Z(zz)], 13 * K2, 3 * K2, 2.5, 1);
      for (const k of [-1, 1]) { cyl(P, [k * 44, 36 * K2, Z(-22)], [k * 48, 14 * K2, Z(-24)], 1.6, 1.6, '#555555', 8); cyl(P, [k * 44, 36 * K2, Z(22)], [k * 48, 14 * K2, Z(24)], 1.6, 1.6, '#555555', 8);
        cyl(P, [k * 44, 36 * K2, Z(-22)], [k * 48, 14 * K2, Z(24)], 1.5, 1.5, '#555555', 8);
        cyl(P, [k * 50, 70 * K2, Z(-30)], [k * 46, 104 * K2, Z(-56)], 2, 2, '#333333', 8); }   // the handle's sides
      cyl(P, [-50, 104 * K2, Z(-57)], [50, 104 * K2, Z(-57)], 3, 3, '#111111', 10);   // its bar
      /* the seat: a tub, its sides the 2D side outline */
      { const n0 = P.pos.length / 3, t0 = P.idx.length; extrude(TH, P, samplePts([[-32, -72], [32, -72], [32, -60], [24, -42], [0, -34], [-24, -42], [-32, -60]]).map(([x, y]) => [Z(x) , -y * K2]), -56, 56, c); swapXZ(P, n0, t0, true); }
      /* the hood over its front half */
      { const n0 = P.pos.length / 3, t0 = P.idx.length; const pts = [[-2, -72]]; for (let i = 0; i <= 8; i++) { const a = Math.PI - i / 8 * Math.PI / 2; pts.push([32 + 34 * Math.cos(a), -72 - 34 * Math.sin(a)]); } pts.push([32, -72]);
        extrude(TH, P, pts.map(([x, y]) => [Z(x), -y * K2]), -54, 54, d); swapXZ(P, n0, t0, true); }
      return [P]; }
  };
  /* a slice of a sphere (c, r) between two longitudes (about y), its own colour */
  function lune(P, c, r, a0, a1, col) { const C = LIN(col), nu = 6, nv = 14, R = [];
    for (let j = 0; j <= nv; j++) { const ph = j / nv * Math.PI, row = []; for (let i = 0; i <= nu; i++) { const t = a0 + (a1 - a0) * i / nu; row.push(V(P, [c[0] + r * Math.sin(ph) * Math.cos(t), c[1] + r * Math.cos(ph), c[2] + r * Math.sin(ph) * Math.sin(t)], C)); } R.push(row); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { T(P, R[j][i], R[j][i + 1], R[j + 1][i + 1], c); T(P, R[j][i], R[j + 1][i + 1], R[j + 1][i], c); } }
  /* a flat patch lying on a sphere (c, r) round the direction d, n sides, ang (radians) across: a soccer ball's pentagon */
  function patch(P, c, r, d, ang, n, col) { const C = LIN(col), u = norm(Math.abs(d[1]) < 0.9 ? cross(d, [0, 1, 0]) : cross(d, [1, 0, 0])), w = cross(d, u), lift = r + 0.25;
    const ci = V(P, [c[0] + d[0] * lift, c[1] + d[1] * lift, c[2] + d[2] * lift], C), ring = [];
    for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2, q = norm([d[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * Math.tan(ang), d[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * Math.tan(ang), d[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * Math.tan(ang)]);
      ring.push(V(P, [c[0] + q[0] * lift, c[1] + q[1] * lift, c[2] + q[2] * lift], C)); }
    for (let i = 0; i < n; i++) T(P, ci, ring[i], ring[(i + 1) % n], c); }
  /* a tennis ball or a baseball: a sphere with the classic seam (two lobes) round it */
  function seamBall(o, r, cy2, seamCol, sr, stitched) {
    const P = mk(), S = mk(), c0 = [0, Y(cy2), 0], a = 0.75, b = 0.25, cz = Math.sqrt(4 * a * b), pts = [];
    ellipsoid(P, c0, [r, r, r], o.col, 20);
    for (let i = 0; i <= 64; i++) { const t = i / 64 * Math.PI * 2, q = norm([a * Math.cos(t) + b * Math.cos(3 * t), cz * Math.sin(2 * t), a * Math.sin(t) - b * Math.sin(3 * t)]); pts.push([c0[0] + q[0] * (r + 0.15), c0[1] + q[1] * (r + 0.15), c0[2] + q[2] * (r + 0.15)]); }
    for (let i = 0; i < 64; i++) if (!stitched || i % 2 === 0) cyl(S, pts[i], pts[i + 1], sr, sr, seamCol, 5);
    return [P, S];
  }
  /* a handle, strap or crook along a 2D path (scaled by k, moved down by ty), r round */
  function handleArc(P, dd, k, tx, ty, r, col) { const pts = path(dd, 8).map(([x, y]) => [x * k + tx, Y(y * k + ty), 0]); for (let i = 0; i < pts.length - 1; i++) cyl(P, pts[i], pts[i + 1], r, r, col, 8); }
  /* a surface of revolution about y through (cx, cz): rows of [radius, height], seg round; faces away from `inside` */
  function lathe(P, rows, seg, col, cx, cz, inside) { const C = LIN(col), R = [];
    for (const [r, y] of rows) { const row = []; for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2; row.push(V(P, [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r], C)); } R.push(row); }
    for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < seg; i++) { const i2 = (i + 1) % seg; T(P, R[j][i], R[j][i2], R[j + 1][i2], inside); T(P, R[j][i], R[j + 1][i2], R[j + 1][i], inside); } }
  /* an umbrella or a parasol (k: 1.5 or 1): open, held upright, the canopy's top 96k above the grip, a dome 64k across to its
     scalloped rim (eight ribs), dark inside, a hooked handle under the fist; furled, along the hand, the folded canopy beyond
     the fist and the hook over it */
  function brolly(TH, o, k, open) {
    const s = o.side, c = o.col, P = mk(), Sh = '#5b4636';
    if (open) {
      cyl(P, [0, -8, 0], [0, (96 * k + 9), 0], 1.2, 1.2, Sh, 8);
      handleArc(P, 'M0,8Q0,17 7,17Q13,17 13,10', 1, 0, 0, 1.5, Sh);
      const q = t => { const u = 1 - t; return [2 * u * t * 60 * k + t * t * 64 * k, u * u * 96 * k + 2 * u * t * 92 * k + t * t * 52 * k]; };
      const seg = 48, C = LIN(c), Ci = LIN(shade(c, -0.3)), rows = 12, top = [], bot = [];
      for (const [col, out, list] of [[C, 1, top], [Ci, -1, bot]]) for (let j = 0; j <= rows; j++) { const row = []; const [r0, y0] = q(j / rows);
        for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2, sc = j === rows ? 9 * k * Math.pow(Math.sin(4 * t), 2) : 0, r = r0 - (j === rows ? sc * 0.25 : 0), y = y0 + sc - (out < 0 ? 0.4 : 0);
          row.push(V(P, [Math.cos(t) * r * (out < 0 ? 0.995 : 1), y, Math.sin(t) * r * (out < 0 ? 0.995 : 1)], col)); } list.push(row); }
      const tri = (R, inside) => { for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < seg; i++) { const i2 = (i + 1) % seg; T(P, R[j][i], R[j][i2], R[j + 1][i2], inside); T(P, R[j][i], R[j + 1][i2], R[j + 1][i], inside); } };
      tri(top, [0, 30 * k, 0]); tri(bot, [0, 400, 0]);   // (the outside faces up and out, the inside down)
      for (let i = 0; i < 8; i++) { const t = i / 8 * Math.PI * 2, pts = [];   /* (at the scallops' low points, where the rim meets each rib) */ for (let j = 0; j <= 8; j++) { const [r, y] = q(j / 8); pts.push([Math.cos(t) * r * 0.99, y - 0.6, Math.sin(t) * r * 0.99]); }
        for (let j = 0; j < 8; j++) cyl(P, pts[j], pts[j + 1], 0.5, 0.5, '#333333', 4); }   // the ribs, under it
      return [P];
    }
    const L = 96 * k;
    handleArc(P, `M0,12V-8Q0,-17 ${-s * 7},-17Q${-s * 13},-17 ${-s * 13},-10`, 1, 0, 0, 1.7, Sh);
    const prof = [[0.3, 10], [3, 14], [5 + 2 * k, 22], [4.6 + 1.6 * k, 40], [4 + k, L - 12], [2, L - 5], [0.3, L]];
    lathe(P, prof.map(([r, y]) => [r, Y(y)]), 16, c, 0, 0, [0, Y(L / 2), 0]);
    cyl(P, [0, Y(L), 0], [0, Y(L + 9), 0], 1.2, 1.2, Sh, 8);
    cyl(P, [0, Y(28.9), 0], [0, Y(31.1), 0], 5.9 + 2 * k, 5.9 + 2 * k, shade(c, -0.35), 16);   // the strap round it
    return [P];
  }
  /* a hat held by its brim (2D: the front-view hat, 24 out to the side and 31 below the grip): the 3D hat as it sits on a head
     (house-head-3d.js), moved to there */
  function handHat(o, id) {
    const H3 = global.HouseHead3D; if (!H3 || !H3.hatAlone) return [mk()];
    const moto = id === 'motohelmet', pieces = H3.hatAlone(id, o.col), dx = moto ? o.side * 12 : -o.side * 24, dy = moto ? -44 : -31;
    const out = pieces.map(P => { const Q = { pos: P.pos.slice(), col: P.col.slice(), idx: P.idx.slice(), decal: 0, noHull: P.noHull || 0, shine: P.shine };
      for (let i = 0; i < Q.pos.length; i += 3) { Q.pos[i] += dx; Q.pos[i + 1] += dy; } return Q; });
    if (moto && out.length) {   /* an empty full-face helmet: dark inside, seen through the visor and the neck opening */
      const S = out[0], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < S.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], S.pos[i]); hi[i % 3] = Math.max(hi[i % 3], S.pos[i]); }
      const I = mk(); ellipsoid(I, [0, 1, 2].map(k => (lo[k] + hi[k]) / 2), [0, 1, 2].map(k => (hi[k] - lo[k]) / 2 - 2.5), '#141414', 20); out.unshift(I);
    }
    return out;
  }
  /* a cup or a mug, held level by its handle: the body round its middle (−s × 12 from the grip, as in 2D), its drink inside,
     the handle a half ring on the hand's side */
  function drink(TH, o, g) {
    const s = o.side, c = o.col, P = mk(), ox = -s * 12, at = y => Y(y - 4);
    cyl(P, [ox, at(g.bot), 0], [ox, at(g.top), 0], g.r1, g.r0, c, 24, g.fill);   // (its top: the drink)
    torus(P, [ox, at(g.top), 0], [0, 1, 0], g.r0 - 0.6, 0.7, c, 24);            // the rim
    torus(P, [ox + s * (g.r0 - 1.5), at(g.hy), 0], [0, 0, 1], g.hR, g.hr, c, 16, 180, s > 0 ? 90 : 270);
    return [P];
  }
  /* a printed thing: a slab (its 2D rectangle [x, y, w, h], th thick; folded down the middle a little when open), its front the
     2D drawing as a picture over the whole rectangle */
  function printed(TH, o, id, rectOf, th, open) {
    const HC = global.HouseCharacter, it = HC && HC.ITEMS && HC.ITEMS[id], [x0, y0, w, h] = rectOf(o.side), P = mk();
    const fold = open ? 0.17 : 0, xm = x0 + w / 2, zAt = x => -Math.abs(x - xm) * Math.tan(fold);   // (the two halves back toward the reader)
    const half = (xa, xb) => { const n0 = P.pos.length / 3, ya = Y(y0), yb = Y(y0 + h);
      const q = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]], C = LIN(o.col), F = q.map(([x, y]) => V(P, [x, y, zAt(x) + th / 2], C)), B = q.map(([x, y]) => V(P, [x, y, zAt(x) - th / 2], C));
      P.idx.push(F[0], F[2], F[1], F[0], F[3], F[2], B[0], B[1], B[2], B[0], B[2], B[3]);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; P.idx.push(F[i], F[j], B[j], F[i], B[j], B[i]); } };
    if (open) { half(x0, xm); half(xm, x0 + w); } else half(x0, x0 + w);
    for (let i = 0; i < P.idx.length; i += 3) { const a = at(P, P.idx[i]), b = at(P, P.idx[i + 1]), c = at(P, P.idx[i + 2]), n = cross(sub(b, a), sub(c, a)), m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      const out = sub(m, [m[0], m[1], zAt(m[0])]); if (Math.abs(out[2]) < 1e-4) { const cx = [xm, Y(y0 + h / 2)]; out[0] = m[0] - cx[0]; out[1] = m[1] - cx[1]; }
      if (dot(n, out) < 0) { const t = P.idx[i + 1]; P.idx[i + 1] = P.idx[i + 2]; P.idx[i + 2] = t; } }
    { const C = LIN(o.col); for (let i = 0; i <= 8; i++) for (let j = 0; j <= 6; j++) { const x = x0 + w * i / 8; V(P, [x, Y(y0 + h * j / 6), zAt(x)], C); } }   // (points over the page, drawn nowhere: what keeps it out of the body, house-character-three.js clearOfBody)
    if (!it || !it.draw) return [P];
    /* the picture: the front, a little in front of the slab, in strips across x (so it folds with it), uv over the rectangle */
    const T = mk(), N = open ? 2 : 1; T.decal = 3; T.uv2 = []; const C = LIN('#ffffff');
    for (let k = 0; k < N; k++) { const xa = x0 + w * k / N, xb = x0 + w * (k + 1) / N, n0 = T.pos.length / 3;
      for (const [x, yy] of [[xa, y0], [xb, y0], [xb, y0 + h], [xa, y0 + h]]) { V(T, [x, Y(yy), zAt(x) + th / 2 + 0.06], C); T.uv2.push((x - x0) / w, (yy - y0) / h); }
      T.idx.push(n0, n0 + 2, n0 + 1, n0, n0 + 3, n0 + 2); }
    let body = ''; try { body = it.draw(o.side, o.col, o.d || {}); } catch (e) { body = ''; }
    T.tex = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="${x0} ${y0} ${w} ${h}" preserveAspectRatio="none"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${o.col}"/>${body}</svg>`;
    return [P, T];
  }
  /* a wheel square to x at c: the tyre (radius R, tw thick, dark), the rim inside it, a hub and spokes */
  function wheel(P, c, R, tw, hubR, noSpokes) {
    torus(P, c, [1, 0, 0], R - tw / 2, tw / 2, '#222222', 28);
    torus(P, c, [1, 0, 0], R - tw - 1.5, 0.9, '#9aa3ab', 24);
    cyl(P, [c[0] - 3, c[1], c[2]], [c[0] + 3, c[1], c[2]], Math.max(2.5, R * 0.07), Math.max(2.5, R * 0.07), METAL, 10);
    if (!noSpokes) for (let i = 0; i < 14; i++) { const a = i * Math.PI / 7, s = i % 2 ? 1 : -1; cyl(P, [c[0] + s * 2.4, c[1], c[2]], [c[0], c[1] + (R - tw - 1.5) * Math.sin(a), c[2] + (R - tw - 1.5) * Math.cos(a)], 0.35, 0.35, '#c4cbd2', 4); }
  }
  const samplePts = pts => pts;
  /* an outline built in x–y and extruded along z, turned to lie in z–y (extruded along x): its x becomes z */
  function swapXZ(P, n0, t0, already) {
    for (let i = n0 * 3; i < P.pos.length; i += 3) { const x = P.pos[i]; P.pos[i] = P.pos[i + 2]; P.pos[i + 2] = x; }
    for (let i = t0; i < P.idx.length; i += 3) { const t = P.idx[i + 1]; P.idx[i + 1] = P.idx[i + 2]; P.idx[i + 2] = t; }
  }
  /* a bicycle (house-character.js BIKES: its side-view geometry, saddle at the origin, y down, in px / k), the saddle 13
     under the hips; x across it */
  function bike(o, id) {
    const B = { bmx: { k: 1.6, G: 104, R: 34, tw: 5, A: [-48, 70], F: [87, 70], BB: [18, 68], J: [4, 18], HT: [67.4, 4.4], HB: [67.4, 4.4], bar: [63.4, -21.6], barW: 30, rx: 4.5 },
      roadbike: { k: 1, G: 192, R: 80, tw: 5, A: [-60, 112], F: [165, 112], BB: [30, 128], J: [8, 34], HT: [128, 2], HB: [135, 28], bar: [140, -12], barW: 44, drop: 1, rx: 5 },
      mtb: { k: 1, G: 197, R: 77, tw: 10, A: [-66, 120], F: [186, 120], BB: [34, 128], J: [10, 40], HT: [142, 4], HB: [152, 36], bar: [150, -12], barW: 76, susp: 1, rx: 10 } }[id];
    const c = o.col, P = mk(), k = B.k, s0 = Math.max(60, o.hipH - 13), Pt = (q, x) => [x || 0, s0 - q[1] * k, q[0] * k];
    const rod = (a, b, r, col, x) => cyl(P, Pt(a, x), Pt(b, x), r * k, r * k, col || c, 10);
    for (const q of [B.A, B.F]) wheel(P, Pt(q), B.R * k, Math.max(B.tw, B.rx) * k, 3);
    const w = id === 'bmx' ? 2 : 2.25, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (B.susp) {
      const p1 = [B.BB[0] - 2, B.BB[1] - 26], p2 = [B.J[0] + 6, B.J[1] + 34];
      for (const x of [-4, 4]) { rod(p1, B.A, 2.5, c, x * k); rod(B.A, p2, 2.5, c, x * k); }
      rod([B.J[0] + 8, B.J[1] + 30], [B.BB[0] + 22, B.BB[1] - 44], 4.5, '#333333'); rod([B.J[0] + 9, B.J[1] + 31], [B.BB[0] + 21, B.BB[1] - 43], 5, '#FFCC00');
      rod(B.BB, B.J, 3.5); rod(B.J, B.HT, 3.5); rod(B.HT, B.HB, 3.5); rod(B.HB, B.BB, 3.5);
      const m = mid(B.HB, B.F); for (const x of [-5, 5]) { rod(B.HB, m, 2.5, METAL, x * k); rod(m, B.F, 4, '#333333', x * k); }
    } else {
      for (const x of [-3.5, 3.5]) { rod(B.BB, B.A, w, c, x * k); rod(B.A, B.J, w, c, x * k); }
      rod(B.J, B.HT, w); rod(B.HT, B.HB, w * 1.3); rod(B.HB, B.BB, w * 1.1); rod(B.BB, B.J, w);
      if (id === 'roadbike') { const q = t => { const u = 1 - t, cq = [B.HB[0] + 14, B.F[1] - 30]; return [u * u * B.HB[0] + 2 * u * t * cq[0] + t * t * B.F[0], u * u * B.HB[1] + 2 * u * t * cq[1] + t * t * B.F[1]]; };
        for (const x of [-4, 4]) for (let i = 0; i < 6; i++) rod(q(i / 6), q((i + 1) / 6), 2, c, x * k); }
      else for (const x of [-4, 4]) rod(B.HB, B.F, 2, c, x * k);
    }
    rod(B.J, [0, 3], id === 'bmx' ? 1.5 : 2, METAL);                                          // the seat post
    ellipsoid(P, Pt([-2, -1]), [5 * k, 2.6 * k, 18 * k], '#222222', 12);                      // the saddle
    rod(B.HT, B.bar, id === 'bmx' ? 1.5 : 2.2, METAL);                                        // the stem
    const bw = B.barW * k, by = Pt(B.bar);
    cyl(P, [-bw, by[1], by[2]], [bw, by[1], by[2]], 2 * k, 2 * k, '#5f6870', 10);
    if (B.drop) for (const x of [-bw, bw]) { const hook = [[0, 0], [16, 0], [26, 6], [26, 18], [20, 26], [6, 28]]; for (let i = 0; i < hook.length - 1; i++) cyl(P, [x, by[1] - hook[i][1], by[2] + hook[i][0] * 0.6], [x, by[1] - hook[i + 1][1], by[2] + hook[i + 1][0] * 0.6], 2.5, 2.5, '#222222', 8); }
    else for (const s of [-1, 1]) cyl(P, [s * (bw - 12 * k), by[1], by[2]], [s * (bw + 2 * k), by[1], by[2]], 3.5 * k, 3.5 * k, '#111111', 10);
    /* the cranks and pedals: the chainring on the right (−x), one crank down forward on each side, opposite */
    const bb = Pt(B.BB), cr = id === 'bmx' ? 7 : 11, cl = id === 'bmx' ? [10, 16] : [14, 34];
    cyl(P, [-6 * k, bb[1], bb[2]], [-4 * k, bb[1], bb[2]], cr * k * 1.6, cr * k * 1.6, METAL, 20);
    cyl(P, [-7 * k, bb[1], bb[2]], [7 * k, bb[1], bb[2]], 2.5 * k, 2.5 * k, METAL, 10);
    for (const [x, sg] of [[-8, 1], [8, -1]]) { const e = Pt([B.BB[0] + sg * cl[0], B.BB[1] + sg * cl[1]], x * k);
      cyl(P, [x * k, bb[1], bb[2]], e, 1.8 * k, 1.8 * k, '#333333', 8);
      box(P, [e[0] + Math.sign(x) * 6 * k, e[1], e[2]], [12 * k, 2.5 * k, 6 * k], '#333333'); }
    return [P];
  }
  /* a thin cloth slab across x0..x1 along a path of [z, y] points, th thick */
  function sling(P, path, x0, x1, th, col) {
    const C = LIN(col), n = path.length, tg = path.map((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1; return [dz / l, dy / l]; });
    const pt = (i, x, s) => [x, path[i][1] + s * th / 2 * tg[i][0], path[i][0] - s * th / 2 * tg[i][1]];   // out along the path's normal in the (z, y) plane
    const ids = []; for (let i = 0; i < n; i++) ids.push([V(P, pt(i, x0, 1), C), V(P, pt(i, x1, 1), C), V(P, pt(i, x1, -1), C), V(P, pt(i, x0, -1), C)]);
    for (let i = 0; i < n - 1; i++) { const A = ids[i], B = ids[i + 1], m = [(x0 + x1) / 2, (path[i][1] + path[i + 1][1]) / 2, (path[i][0] + path[i + 1][0]) / 2];
      for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; T(P, A[k], A[k2], B[k2], m); T(P, A[k], B[k2], B[k], m); } }
    for (const [A, m] of [[ids[0], [(x0 + x1) / 2, path[0][1], path[0][0] - 3]], [ids[n - 1], [(x0 + x1) / 2, path[n - 1][1], path[n - 1][0] + 3]]]) { T(P, A[0], A[1], A[2], m); T(P, A[0], A[2], A[3], m); }
  }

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
  /* ── road vehicles: the City Playground's 3D models (house-vehicles-three.js), adapted as props to sit in ─────────
     Built as there (units of the map, the model along +x, its right-hand side +z), then turned and scaled into prop
     units: U px a unit (a car 3.6 m long and 1.6 m high next to the 1.72 m people), the seat under the hips. Where
     someone sits, the windows are see-through glass (P.glass); in front of the driver, a steering wheel.
     VEHICLES[id].seat: the seat's height over the road (px). The body is lifted so the wheels are on the floor
     (house-character-three.js: META[id].seat). */
  const U = 65, VGLASS = '#9cc6de', TYRE = '#24272b', HUB = '#b9c0c7', VDARK = '#34383e', STEEL = '#8f989f', LAMP = '#fff3a8', TAILC = '#7a2a26';
  function vehicle(TH, id, o) {
    const S = VEHICLES[id], seat = S.seat, y0 = o.hipH - 13 - seat * U, M = new TH.Matrix4();
    const tf = (x, y, z) => [-(z - S.at[1]) * U, y * U + y0, (x - S.at[0]) * U];   // map → prop px
    const body = mk(), glass = mk(1); glass.glass = 1; glass.alpha = [];
    function Build() {}
    Build.prototype = {
      geo(g, col, m, gl) {
        if (m) g.applyMatrix4(m);
        const q = g.index ? g.toNonIndexed() : g, A = q.attributes.position.array, P = gl ? glass : body, C = LIN(col);
        for (let i = 0; i < A.length; i += 3) { V(P, tf(A[i], A[i + 1], A[i + 2]), C); if (gl) P.alpha.push(0.28); }
        const n0 = P.pos.length / 3 - A.length / 3; for (let i = 0; i < A.length / 3; i++) P.idx.push(n0 + i);
        g.dispose(); if (q !== g) q.dispose(); return this;
      },
      box(x0, x1, ya, yb, z0, z1, col, gl) { return this.geo(new TH.BoxGeometry(x1 - x0, yb - ya, z1 - z0).translate((x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2), col, null, gl); },
      pair(x0, x1, ya, yb, z0, z1, col) { return this.box(x0, x1, ya, yb, z0, z1, col).box(x0, x1, ya, yb, -z1, -z0, col); },
      taper(a, ya, b, yb, col, gl) {
        const v = [[a[0], ya, -a[2]], [a[1], ya, -a[2]], [a[1], ya, a[2]], [a[0], ya, a[2]], [b[0], yb, -b[2]], [b[1], yb, -b[2]], [b[1], yb, b[2]], [b[0], yb, b[2]]];
        return this.quads(v, [[4, 7, 6, 5], [0, 1, 2, 3], [3, 2, 6, 7], [1, 0, 4, 5], [2, 1, 5, 6], [0, 3, 7, 4]], col, gl);
      },
      quads(v, f, col, gl) {
        const P = gl ? glass : body, C = LIN(col);
        f.forEach(q => { const [a, b, c, d] = q.map(i => v[i]); [a, b, c, a, c, d].forEach(p => { P.idx.push(V(P, tf(p[0], p[1], p[2]), C)); if (gl) P.alpha.push(0.28); }); });
        return this;
      },
      side(pts, half, col, bevel) {
        const b = bevel == null ? 0.35 : bevel;
        const g = new TH.ExtrudeGeometry(new TH.Shape(pts.map(p => new TH.Vector2(p[0], p[1]))),
          { depth: Math.max(0.01, 2 * half - 2 * b), bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 4 });
        return this.geo(g.translate(0, 0, -(half - b)), col);
      },
      cyl(r0, r1, h, x, y, z, col, axis, n) {
        const g = new TH.CylinderGeometry(r1, r0, h, n || 14);
        if (axis === 'x') g.rotateZ(-Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
        return this.geo(g.translate(x, y, z), col);
      },
      ball(rx, ry, rz, x, y, z, col) { return this.geo(new TH.SphereGeometry(1, 12, 8).scale(rx, ry, rz).translate(x, y, z), col); },
      rod(a, b, r, col) {
        const A = new TH.Vector3(...a), B = new TH.Vector3(...b), l = A.distanceTo(B), g = new TH.CylinderGeometry(r, r, l, 8);
        M.compose(A.clone().lerp(B, 0.5), new TH.Quaternion().setFromUnitVectors(new TH.Vector3(0, 1, 0), B.clone().sub(A).normalize()), new TH.Vector3(1, 1, 1));
        return this.geo(g, col, M);
      },
      wheels(xs, r, z, w) {
        xs.forEach(x => [-1, 1].forEach(s => {
          this.cyl(r * 1.22, r * 1.22, w * 0.9, x, r * 1.02, s * (z - w * 0.62), '#17191c', 'z', 16);
          this.cyl(r, r, w, x, r, s * (z - w / 2 + 0.12), TYRE, 'z', 16);
          this.cyl(r * 0.55, r * 0.55, 0.12, x, r, s * (z + 0.16), HUB, 'z', 10);
        }));
        return this;
      },
      lamps(L, half, y, dz, noTail) {
        this.pair(L / 2 - 0.35, L / 2 + 0.08, y - 0.34, y + 0.3, half - dz - 0.8, half - dz + 0.6, LAMP);
        if (!noTail) this.tails(-L / 2, half, y, dz);
        return this;
      },
      tails(x, half, y, dz) { [-1, 1].forEach(s => this.box(x - 0.1, x + 0.3, y - 0.45, y + 0.45, s * (half - dz) - 0.75, s * (half - dz) + 0.75, TAILC)); return this; },
      /* the steering wheel, in front of the seat: its rim, hub and column, leaning back toward the driver */
      steer(x, y, z, r, lean) {
        const R = new TH.Matrix4().makeRotationY(Math.PI / 2), T = new TH.Matrix4().makeRotationZ(lean || 0.45), Tr = new TH.Matrix4().makeTranslation(x, y, z);
        const m = Tr.multiply(T).multiply(R);
        this.geo(new TH.TorusGeometry(r, 0.09, 6, 22), '#1d1f22', m.clone());
        this.geo(new TH.CylinderGeometry(0.16, 0.16, 0.12, 10).rotateX(Math.PI / 2), '#2b2f34', m.clone());
        for (const a of [0, 2.2, -2.2]) this.geo(new TH.BoxGeometry(0.06, r, 0.08).translate(0, -r / 2, 0).rotateZ(a).rotateY(Math.PI / 2), '#2b2f34', m.clone());
        const d = [Math.cos(lean || 0.45), -Math.sin(lean || 0.45)];   // down the column, forward and down
        return this.rod([x, y, z], [x + d[0] * 1.6, y - Math.abs(d[1]) * 1.6 - 0.4, z], 0.1, '#2b2f34');
      }
    };
    const shade2 = (hex, f) => shade(hex, f);
    /* windows all round: a see-through block with a roof on top, and pillars on the two sides */
    function cabin(b, a, ya, t, yb, col, posts) {
      b.taper(a, ya, t, yb, VGLASS, true);
      b.taper([t[0] - 0.12, t[1] + 0.12, t[2] + 0.12], yb - 0.12, [t[0] + 0.2, t[1] - 0.2, t[2] - 0.25], yb + 0.32, col);
      (posts || []).forEach(u => {
        const x0 = a[0] + (a[1] - a[0]) * u, x1 = t[0] + (t[1] - t[0]) * u, w = 0.28;
        [-1, 1].forEach(s => {
          const zb = s * (a[2] + 0.05), zt = s * (t[2] + 0.05), i = s * 0.3;
          b.quads([[x0 - w, ya, zb], [x0 + w, ya, zb], [x1 + w, yb, zt], [x1 - w, yb, zt], [x0 - w, ya, zb - i], [x0 + w, ya, zb - i], [x1 + w, yb, zt - i], [x1 - w, yb, zt - i]],
            s > 0 ? [[0, 1, 2, 3], [4, 0, 3, 7], [1, 5, 6, 2]] : [[3, 2, 1, 0], [7, 3, 0, 4], [2, 6, 5, 1]], col);
        });
      });
    }
    S.build(new Build(), o.col, cabin, shade2);
    return glass.pos.length ? [body, glass] : [body];
  }
  /* at: the seat's place on the map model [x along, z across (− the left)]; seat: its height (map units) */
  const VEHICLES = {
    car: { at: [-0.2, -1.55], seat: 1.95, build(b, color, cabin, sh) {
      const W = 3.7, dk = sh(color, -0.25);
      b.side([[-6.45, 1.1], [-6.45, 3.1], [-5.9, 3.75], [2.6, 3.7], [5.7, 3.1], [6.45, 2.5], [6.45, 1.1]], W, color, 0.45);
      b.box(-6.2, 6.2, 0.75, 1.3, -3.4, 3.4, VDARK);
      cabin(b, [-5.3, 3.0, 3.2], 3.6, [-3.9, 0.9, 2.65], 5.5, color, [0.03, 0.46, 0.97]);
      b.box(6.3, 6.55, 1.5, 2.1, -1.6, 1.6, VDARK).pair(6.2, 6.6, 1.0, 1.45, 0, 3.2, dk).pair(-6.6, -6.2, 1.0, 1.45, 0, 3.2, dk);
      b.box(-6.58, -6.4, 1.7, 2.3, -0.9, 0.9, '#f5f5f5');
      b.pair(1.7, 2.3, 3.7, 4.3, 3.2, 4.05, color);
      b.pair(-1.9, -1.1, 2.95, 3.15, 3.68, 3.8, dk).pair(1.0, 1.75, 2.95, 3.15, 3.68, 3.8, dk);
      b.steer(1.45, 3.6, -1.55, 0.6);
      b.wheels([-4.1, 4.1], 1.35, W, 1.15).lamps(12.9, W, 2.2, 0.95);
    } },
    taxi: { at: [-0.2, -1.55], seat: 1.95, col: '#fbc02d', build(b, color, cabin, sh) {
      VEHICLES.car.build(b, color, cabin, sh);
      for (let i = 0; i < 12; i++) [0, 1].forEach(k => b.pair(-4.2 + i * 0.7, -3.5 + i * 0.7, 2.05 + k * 0.4, 2.45 + k * 0.4, 3.66, 3.76, (i + k) % 2 ? '#212121' : '#ffffff'));
      b.box(-2.5, -0.5, 5.8, 6.1, -1.3, 1.3, VDARK).box(-2.3, -0.7, 6.1, 7.0, -1.5, 1.5, '#fff8c4').box(-2.38, -0.62, 6.35, 6.75, -0.9, 0.9, '#212121');
    } },
    pickup: { at: [1.5, -1.65], seat: 2.45, build(b, color, cabin) {
      const W = 3.9;
      b.side([[-7.7, 1.5], [-7.7, 2.7], [1.4, 2.7], [1.4, 4.1], [4.4, 4.0], [7.2, 3.6], [7.7, 3.0], [7.7, 1.5]], W, color, 0.4);
      b.box(-7.5, 7.4, 0.95, 1.6, -3.4, 3.4, VDARK);
      b.pair(-7.65, -1.4, 2.5, 4.3, W - 0.6, W - 0.05, color).box(-7.7, -7.2, 2.5, 4.3, -W + 0.1, W - 0.1, color).box(-7.2, -1.5, 2.6, 2.85, -3.4, 3.4, '#4a4e53');
      b.box(-1.7, 2.0, 2.6, 4.2, -W + 0.05, W - 0.05, color);   // the cab, up to its windows
      cabin(b, [-1.6, 4.3, 3.35], 4.05, [-1.1, 2.6, 2.85], 6.3, color, [0.04, 0.5, 0.97]);
      b.box(7.55, 7.85, 1.7, 3.0, -1.9, 1.9, VDARK).box(7.5, 7.95, 1.05, 1.6, -3.6, 3.6, STEEL).box(-7.95, -7.5, 1.05, 1.6, -3.6, 3.6, STEEL);
      b.pair(3.1, 3.8, 4.2, 5.0, 3.4, 4.4, VDARK);
      b.steer(2.85, 4.15, -1.65, 0.62);
      b.wheels([-4.9, 4.9], 1.65, W, 1.3).lamps(15.4, W, 2.8, 0.9);
    } },
    van: { at: [2.3, -1.7], seat: 2.6, build(b, color, cabin, sh) {
      const W = 3.95, dk = sh(color, -0.22);
      b.side([[-7.7, 1.2], [-7.7, 7.2], [-7.2, 7.7], [0.9, 7.7], [0.9, 1.2]], W, color, 0.45);                       // the load space
      b.side([[0.6, 1.2], [0.6, 4.5], [5.6, 4.5], [7.4, 3.7], [7.7, 3.0], [7.7, 1.2]], W, color, 0.45);                // the cab, up to the windows
      cabin(b, [0.9, 5.55, 3.8], 4.5, [0.9, 3.35, 3.6], 7.35, color, [0.04]);
      b.box(-7.4, 7.4, 0.85, 1.35, -3.5, 3.5, VDARK);
      b.pair(-5.9, -0.2, 4.15, 4.35, 3.9, 4.02, dk).pair(0.3, 0.45, 1.8, 7.1, 3.9, 4.0, dk);
      b.box(-7.82, -7.6, 1.9, 7.0, -0.1, 0.1, sh(color, -0.3)).pair(-7.8, -7.62, 4.7, 6.6, 0.5, 3.0, VGLASS);
      b.box(7.6, 7.85, 1.7, 2.6, -2.1, 2.1, VDARK).pair(4.5, 5.1, 4.6, 5.8, 3.9, 4.7, VDARK);
      b.steer(3.75, 4.25, -1.7, 0.62, 0.7);
      b.wheels([-4.9, 4.9], 1.45, W, 1.2).lamps(15.5, W, 3.0, 0.8);
    } },
    bus: { at: [14.4, -2.5], seat: 3.0, col: '#1e88e5', build(b, body, cabin) {
      const W = 4.3, trim = '#fafafa';
      b.side([[-17, 1.2], [-17, 4.7], [17, 4.7], [17, 1.2]], W, body, 0.5);                                            // up to the windows
      b.taper([-16.9, 16.9, W - 0.12], 4.6, [-16.6, 16.6, W - 0.12], 8.95, VGLASS, true);                              // windows all round
      b.taper([-17, 16.8, W], 8.9, [-16.4, 16.1, W - 0.3], 9.5, body);                                                    // the roof
      for (let i = 0; i <= 8; i++) b.pair(-15.95 + i * 3.55, -15.55 + i * 3.55, 4.65, 8.95, W - 0.2, W + 0.02, body); // pillars
      b.box(16.55, 16.95, 4.65, 8.95, -W + 0.1, -W + 0.6, body).box(16.55, 16.95, 4.65, 8.95, W - 0.6, W - 0.1, body);
      b.box(-16.95, -16.55, 4.65, 8.95, -W + 0.1, -W + 0.6, body).box(-16.95, -16.55, 4.65, 8.95, W - 0.6, W - 0.1, body);
      b.box(-16.5, 16.5, 0.85, 1.4, -4, 4, VDARK);
      b.pair(-16.6, 16.4, 2.6, 3.1, W - 0.04, W + 0.06, trim);
      b.box(12.8, 15.9, 1.6, 4.7, W - 0.02, W + 0.09, '#7fa9c2').box(14.3, 14.45, 1.6, 4.7, W, W + 0.13, trim);
      b.box(-4.5, -1.5, 1.6, 4.7, W - 0.02, W + 0.09, '#7fa9c2').box(-3.07, -2.93, 1.6, 4.7, W, W + 0.13, trim);
      b.box(16.8, 17.15, 8.15, 9.1, -2.9, 2.9, '#1d1f22').box(17.1, 17.2, 8.4, 8.85, -2.1, 2.1, '#ffb300');
      b.box(-5, 4, 9.4, 10.4, -2.3, 2.3, '#cfd8dc').box(-12.5, -9.5, 9.4, 9.8, -1.5, 1.5, '#b0bec5').box(9, 12, 9.4, 9.8, -1.5, 1.5, '#b0bec5');
      b.pair(16.6, 17.6, 6.2, 7.8, 4.2, 4.9, VDARK);
      for (let x = -14; x < 12; x += 2.6) b.pair(x, x + 1.4, 1.4, 3.9, 0.6, 3.6, '#5d6b75');                           // the seats, seen through the windows
      b.steer(16.0, 4.3, -2.5, 0.85, 1.05);
      b.wheels([-10, 10.5], 1.75, W, 1.3).lamps(34.1, W, 2.2, 1.0);
    } },
    motorcycle: { at: [-1.0, 0], seat: 2.75, build(b, color) {
      const r = 1.15;
      [-2.15, 2.15].forEach(x => { b.cyl(r, r, 0.62, x, r, 0, TYRE, 'z', 18); b.cyl(0.6, 0.6, 0.7, x, r, 0, HUB, 'z', 10); });
      b.rod([2.15, r, 0.36], [1.35, 3.3, 0.36], 0.12, STEEL).rod([2.15, r, -0.36], [1.35, 3.3, -0.36], 0.12, STEEL);
      b.side([[-1.2, 1.1], [-0.9, 2.1], [1.0, 2.2], [1.1, 1.1]], 0.55, '#5b636a', 0.15);
      b.side([[-0.4, 2.1], [0.0, 3.0], [1.1, 3.1], [1.5, 2.5], [1.0, 2.1]], 0.62, color, 0.25);
      b.side([[-2.7, 2.6], [-2.6, 2.95], [-0.3, 2.75], [-0.3, 2.3], [-1.8, 2.2]], 0.5, '#212121', 0.15);
      b.side([[-3.0, 2.2], [-2.9, 2.6], [-1.6, 2.3], [-1.6, 1.9]], 0.4, color, 0.1);
      b.rod([1.35, 3.35, -1.35], [1.35, 3.35, 1.35], 0.13, VDARK).pair(1.2, 1.5, 3.2, 3.5, 1.0, 1.6, '#17191c');
      b.ball(0.5, 0.5, 0.5, 1.85, 2.8, 0, LAMP).rod([-1.0, 1.0, 0.75], [-3.0, 1.3, 0.75], 0.22, STEEL);
      b.box(-3.15, -2.95, 2.25, 2.65, -0.3, 0.3, TAILC);
      [-1, 1].forEach(s => b.box(-0.6, 0.1, 1.0, 1.15, s * 0.8, s * 0.8 + s * 0.6, STEEL));   // foot pegs
    } },
    truck: { at: [3.2, -1.9], seat: 4.3, col: '#c62828', build(b, color, cabin) { truck(b, color, cabin); } },
    semi: { at: [3.2, -1.9], seat: 4.3, col: '#c62828', build(b, color, cabin, sh) {
      truck(b, color, cabin);
      const W = 4.2, L = 15, dx = -16.2, box = '#eceff1', stripe = color, X = x => x + dx;   // the trailer, on the cab's fifth wheel
      b.box(X(-L), X(L), 2.9, 11, -W, W, box).box(X(-L), X(L - 2), 2.2, 2.9, -2.4, 2.4, '#3b3f44');
      for (let x = -L + 2; x < L; x += 2) b.pair(X(x - 0.08), X(x + 0.08), 3.2, 10.7, W, W + 0.07, sh(box, -0.12));
      b.pair(X(-L + 3), X(L - 3), 6.1, 7.7, W + 0.02, W + 0.12, stripe).box(X(-L + 4), X(L - 4), 11, 11.06, -1, 1, stripe);
      b.box(X(-L - 0.08), X(-L), 3.1, 10.8, -0.1, 0.1, sh(box, -0.3)).pair(X(-L - 0.2), X(-L), 3.3, 10.6, 1.3, 1.5, HUB);
      b.pair(X(6.5), X(7), 0.6, 2.9, 2, 2.5, STEEL).box(X(-L - 0.1), X(-L + 0.4), 1.3, 1.8, -W, W, '#c62828');
      b.tails(X(-L - 0.12), W, 2.5, 1.1);
      b.wheels([X(-11.6), X(-8.0)], 1.7, W, 1.5);
    } }
  };
  function truck(b, color, cabin) {   // the semi's cab (the map's "tractor"), its windows see-through
    const W = 4.2;
    b.box(-5.75, 5.4, 1.3, 2.3, -2.2, 2.2, '#3b3f44').cyl(1.6, 1.6, 0.5, -3.1, 2.6, 0, '#25282b');
    b.side([[-0.6, 1.5], [-0.6, 5.1], [5.58, 5.1], [5.6, 4.6], [5.75, 1.5]], W, color, 0.5);                    // up to the windows
    b.side([[-0.6, 5.0], [-0.6, 8.5], [1.6, 8.5], [1.6, 5.0]], W, color, 0.3);                                   // the sleeper, behind the seats
    b.side([[-0.6, 8.35], [-0.6, 10.2], [0.4, 10.9], [3.2, 9.6], [4.9, 8.6], [4.95, 8.35]], W, color, 0.5);      // over the windows
    b.taper([1.6, 5.56, W - 0.1], 5.05, [1.6, 4.95, W - 0.15], 8.4, VGLASS, true);
    b.box(5.65, 5.9, 2.2, 4.3, -2.4, 2.4, VDARK); for (let i = 0; i < 4; i++) b.box(5.88, 5.96, 2.4 + i * 0.5, 2.6 + i * 0.5, -2.2, 2.2, HUB);
    b.box(5.5, 6.0, 1.0, 1.9, -4.1, 4.1, STEEL).pair(4.4, 5.0, 5.4, 7.6, 4.3, 5.2, VDARK);
    [-1, 1].forEach(s => b.cyl(0.42, 0.42, 9, -1.25, 6.6, s * 3.2, HUB));
    b.pair(-0.4, 1.8, 1.4, 2.7, 3.2, 4.25, STEEL);
    b.steer(4.5, 5.35, -1.9, 0.8, 0.95);
    b.wheels([-3.4, 3.7], 1.75, W, 1.5).lamps(11.6, W, 2.9, 1.1, true);
  }
  /* ══ the General MIDI instruments (house-character.js GM items and props), as their 2D drawings ══ */
  /* a bell: from its throat a (radius r0) flaring, concave, to its mouth b (radius r1); open, its hollow inside darker,
     a thin rolled rim between (the wide end of the brass and the saxophones, the woodwinds' flares) */
  function bell3(P, a, b, r0, r1, col, seg, p) { seg = seg || 20; p = p || 2.6; const n = 10, ax = norm(sub(b, a)), C = LIN(col), Ci = LIN(shade(col, -0.5)), Cr = LIN(shade(col, 0.2));
    const u = norm(Math.abs(ax[1]) < 0.9 ? cross(ax, [0, 1, 0]) : cross(ax, [1, 0, 0])), w = cross(ax, u), L = Math.hypot(...sub(b, a));
    const ring = (t, r, cc) => { const c0 = [a[0] + ax[0] * L * t, a[1] + ax[1] * L * t, a[2] + ax[2] * L * t], o = [];
      for (let i = 0; i < seg; i++) { const q = i / seg * Math.PI * 2, cs = Math.cos(q) * r, sn = Math.sin(q) * r; o.push(V(P, [c0[0] + u[0] * cs + w[0] * sn, c0[1] + u[1] * cs + w[1] * sn, c0[2] + u[2] * cs + w[2] * sn], cc)); } return { o, c0 }; };
    const face = (A, B, inward) => { for (let i = 0; i < seg; i++) { const j = (i + 1) % seg;
      for (const [x, y, z] of [[A.o[i], A.o[j], B.o[j]], [A.o[i], B.o[j], B.o[i]]]) { const pa = at(P, x), nn = cross(sub(at(P, y), pa), sub(at(P, z), pa)), rad = sub(pa, A.c0);
        const out = dot(nn, rad) > 0; if (out !== !inward) P.idx.push(x, z, y); else P.idx.push(x, y, z); } } };
    const R = t => r0 + (r1 - r0) * Math.pow(t, p), th = Math.max(0.25, r1 * 0.04);
    let po = ring(0, R(0), C), pi = ring(0, Math.max(0.1, R(0) - th), Ci);
    { const cc = V(P, [a[0], a[1], a[2]], Ci); for (let i = 0; i < seg; i++) P.idx.push(cc, pi.o[i], pi.o[(i + 1) % seg]); }   // (the throat, dark)
    for (let k = 1; k <= n; k++) { const t = k / n, no = ring(t, R(t), C), ni = ring(t, Math.max(0.1, R(t) - th), Ci); face(po, no, false); face(pi, ni, true); po = no; pi = ni; }
    const ro = ring(1, R(1), Cr), ri = ring(1, R(1) - th, Cr), rl = ring(1.004, R(1) - th / 2, Cr);
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; P.idx.push(ro.o[i], ro.o[j], rl.o[j], ro.o[i], rl.o[j], rl.o[i], ri.o[i], rl.o[j], ri.o[j], ri.o[i], rl.o[i], rl.o[j]); } }
  /* a tube along a 2D path (y down), scaled by k, at depth z, radius r (or [r0, r1] along it) */
  function tube3(P, d, r, col, k, z, seg) { k = k || 1; const pts = path(d, 8).map(([x, y]) => [x * k, Y(y, k), z || 0]), n = pts.length - 1;
    const R = t => Array.isArray(r) ? r[0] + (r[1] - r[0]) * t : r;
    for (let i = 0; i < n; i++) { cyl(P, pts[i], pts[i + 1], R(i / n), R((i + 1) / n), col, seg || 10); if (i < n - 1) ellipsoid(P, pts[i + 1], [R((i + 1) / n), R((i + 1) / n), R((i + 1) / n)], col, 8); } }
  const KEYC = METAL, HOLEC = '#161616';
  /* a woodwind along the hand: y0 (mouth end) to y1 (bell), as house-character.js ww() */
  function ww3(o, g) { const c = o.col, P = mk(), D = mk(1), r = g.r, r2 = g.r2 || r, b = g.bellCol || c;
    cyl(P, [0, Y(g.y0), 0], [0, Y(g.y1), 0], r, r2, c, 12);
    if (g.top === 'reed') { cyl(P, [0, Y(g.y0 - g.reed), 0], [0, Y(g.y0), 0], 0.8, 1.4, '#d8b878', 6); cyl(P, [0, Y(g.y0 - 0.6), 0], [0, Y(g.y0 + 1), 0], r * 0.8, r * 0.8, KEYC, 10); }
    if (g.top === 'mouthpiece') { cyl(P, [0, Y(g.y0 - 11), 0], [0, Y(g.y0), 0], r * 0.5, r * 0.9, DARK, 10); cyl(P, [0, Y(g.y0 - 5), 0], [0, Y(g.y0 - 2.6), 0], r + 0.4, r + 0.4, KEYC, 10); }
    if (g.top === 'beak') { cyl(P, [0, Y(g.y0 - 11), 0], [0, Y(g.y0), 0], r * 0.8, r, g.beakCol || c, 12); box(D, [0, Y(g.y0 - 3), r * 0.95], [r, 2, 0.6], '#2a1a0e'); }
    if (g.top === 'cap') cyl(P, [0, Y(g.y0 - 3), 0], [0, Y(g.y0), 0], r + 0.4, r + 0.4, c, 12);
    if (g.bell === 'flare') bell3(P, [0, Y(g.y1 - 6), 0], [0, Y(g.y1 + 5), 0], r2, r2 * (g.fl || 2.3), b, 16);
    if (g.bell === 'bulb') ellipsoid(P, [0, Y(g.y1 + r2 * 2), 0], [r2 * 1.9, r2 * 2.6, r2 * 1.9], b, 12);
    if (g.bell === 'root') ellipsoid(P, [0, Y(g.y1), 0], [r2 * 1.3, 4, r2 * 1.3], c, 10);
    const rad = y => r + (r2 - r) * (y - g.y0) / (g.y1 - g.y0);
    for (const y of g.rings || []) cyl(P, [0, Y(y - 1.2), 0], [0, Y(y + 1.2), 0], rad(y) + 0.6, rad(y) + 0.6, g.ringCol || METAL, 12);
    for (const y of g.keys || []) cyl(D, [0, Y(y), rad(y) - 0.2], [0, Y(y), rad(y) + 0.7], Math.min(1.6, r * 0.75), Math.min(1.6, r * 0.75), KEYC, 8);
    for (const y of g.holes || []) cyl(D, [0, Y(y), rad(y) - 0.3], [0, Y(y), rad(y) + 0.15], Math.min(1.4, r * 0.6), Math.min(1.4, r * 0.6), HOLEC, 8);
    if (g.emb != null) box(D, [0, Y(g.emb), r], [1.8, 3, 0.5], HOLEC);
    return [P, D]; }
  /* a saxophone, as sax() in 2D (k: alto 1) */
  function sax3(o, k, loop) { const c = o.col, P = mk(), D = mk(1);
    /* the neck, from the body's top to the mouthpiece (as house-character.js SAX); the baritone's round its loop */
    if (loop) tube3(P, 'M0,-32V-40Q0,-50 -9,-50Q-17,-50 -17,-43Q-17,-37 -11,-37Q-6,-37 -6,-43', 1.6 * k, c, k);
    tube3(P, loop ? 'M-6,-43Q-6,-52 -14,-58' : 'M0,-32Q-3,-42 -14,-44', 1.2 * k, c, k);
    const [ex, ey, ux, uy] = loop ? [-14, -58, -0.8, -0.6] : [-14, -44, -0.984, -0.179], E = L => [(ex + ux * L) * k, Y(ey + uy * L, k), 0];
    cyl(P, E(-1), E(8), 1.3 * k, 0.8 * k, DARK, 10); cyl(P, E(1), E(3), 1.5 * k, 1.5 * k, METAL, 10);
    cyl(P, [0, Y(-32, k), 0], [0, Y(38, k), 0], 2.2 * k, 4.6 * k, c, 14);
    tube3(P, 'M0,36Q0,52 8,52Q16,52 16,38', 4.6 * k, c, k, 0, 14);
    cyl(P, [16 * k, Y(40, k), 0], [16 * k, Y(12, k), 0], 4.6 * k, 4.6 * k, c, 14);
    bell3(P, [16 * k, Y(14, k), 0], [16 * k, Y(2, k), 0], 4.6 * k, 13 * k, c, 22, 2.2);
    [-22, -14, -6, 2, 10, 18, 26].forEach((y, i) => { const rr = (2.2 + 2.4 * (y + 32) / 70) * k; cyl(D, [(i % 2 ? -1.3 : 1.3) * k, Y(y, k), rr - 0.4], [(i % 2 ? -1.3 : 1.3) * k, Y(y, k), rr + 1], 1.7 * k, 1.7 * k, '#f4f0e6', 8); });
    return [P, D]; }
  /* a plucked lute lying across the hand like the guitar: body outline (2D path, k), neck from y0 to y1, head box, strings */
  function lute3(TH, o, g) { const c = o.col, P = mk(), D = mk(1), k = g.k || 1, z = g.z || 6;
    if (g.body) extrude(TH, P, up(path(g.body), k * (g.bk || 1), 0, 0).map(([x, y]) => [x, y + (g.by || 0)]), -g.depth, g.depth * 0.6, c, 'xy', shade(c, -0.25));
    box(P, [0, Y((g.y0 + g.y1) / 2, k), z], [g.nw * k, (g.y1 - g.y0) * k, 2.6], g.neckCol || '#5a3d22');
    if (g.head) box(P, [0, Y(g.head[0], k), z - 0.4], [g.head[1] * k, g.head[2] * k, 2.4], g.headCol || ROSE);
    const n = g.strings || 6;
    for (let i = 0; i < n; i++) { const x = (-g.sw / 2 + g.sw * i / Math.max(1, n - 1)) * k; wire(D, [x, Y(g.y0, k), z + 1.6], [x * 1.3, Y(g.bridge, k), g.depth * 0.6 + 0.8], 0.3); }
    return [P, D]; }
  Object.assign(ITEMS, {
    musicbox(TH, o) { const c = o.col, P = mk(); box(P, [0, Y(10.5), 0], [26, 19, 18], c); box(P, [0, Y(5.6), 0], [26.4, 0.8, 18.4], shade(c, -0.35));
      box(P, [0, Y(3.5), 9.2], [6, 2, 0.6], GOLD); cyl(P, [13, Y(13), 0], [17, Y(13), 0], 0.8, 0.8, GOLD, 6); cyl(P, [17, Y(13), 0], [17, Y(20), 0], 0.8, 0.8, GOLD, 6); ellipsoid(P, [17, Y(20), 0], [1.4, 1.4, 1.4], GOLD, 8); return [P]; },
    harmonica(TH, o) { const P = mk(), D = mk(1); box(P, [0, Y(8), 0], [30, 10, 5], o.col); box(P, [0, Y(8), 0], [28, 2.8, 5.6], ROSE);
      for (let i = 0; i < 10; i++) box(D, [-12.4 + i * 2.75, Y(8), 2.9], [1.6, 1.8, 0.3], '#0e0e0e'); return [P, D]; },
    bandoneon(TH, o) { const s = o.side, c = o.col, P = mk(), D = mk(1), x0 = -s * 30;   // square ends; the buttons on their outer caps, facing out to the sides
      box(P, [x0, Y(-6), 0], [26, 38, 26], '#e9e4d6'); for (let i = -2; i <= 2; i++) box(D, [x0 + i * 4.3, Y(-6), 13.2], [0.8, 38, 0.6], '#6b6557');
      for (const k of [-1, 1]) { const xc = x0 + k * 22; box(P, [xc, Y(-6), 0], [18, 44, 30], c); box(D, [xc, Y(-6), 15.1], [14, 38, 0.3], '#c9a04a'); box(D, [xc, Y(-6), 15.3], [13, 37, 0.3], c);
        for (const dy of [-15, -9, -3, 3, 9, 15]) for (const dz of [-9, -3, 3, 9]) cyl(D, [xc + k * 9, Y(-6 + dy), dz + ((dy + 15) / 6 % 2 ? 1.5 : 0)], [xc + k * 10.6, Y(-6 + dy), dz + ((dy + 15) / 6 % 2 ? 1.5 : 0)], 1.6, 1.6, '#ffffff', 8); }
      return [P, D]; },
    classicalguitar(TH, o) { const k = 1.3, c = o.col, P = mk(), D = mk(1);
      const body = path('M0,44C-18,42 -19,58 -15,66C-26,72 -26,106 0,107C26,106 26,72 15,66C19,58 18,42 0,44Z').map(p => [p[0] * 1.25, 44 + (p[1] - 44) * 1.25]);
      extrude(TH, P, up(body, k), -11, 11, c, 'xy', shade(c, -0.25));
      box(P, [0, Y(7, k), 13], [7 * k, 84 * k, 4], '#3a2a1c'); box(P, [0, Y(-42, k), 12.6], [10 * k, 16 * k, 3], '#5a3d22');
      for (const x of [-2.2, 2.2]) box(D, [x * k, Y(-41.5, k), 14.2], [1.6 * k, 11 * k, 0.4], '#1d140c');   // the slots
      const hy = 44 + 24 * 1.25; torus(D, [0, Y(hy, k), 11.2], [0, 0, 1], 9.4 * k, 1.1, '#2e7d32', 24); cyl(D, [0, Y(hy, k), 11], [0, Y(hy, k), 11.6], 8 * k, 8 * k, '#2a1a0e', 20);
      box(P, [0, Y(44 + 46 * 1.25, k), 12], [22 * k, 5 * k, 2.4], ROSE);
      for (let i = 0; i < 6; i++) { const x = (-2 + 4 * i / 5) * k; wire(D, [x, Y(-34, k), 15.2], [x * 1.3, Y(44 + 46 * 1.25, k), 13.3], 0.38, '#f4f0e6'); }
      return [P, D]; },
    jazzguitar(TH, o) { const k = 1.3, c = o.col, P = mk(), D = mk(1), q = 1.42;
      const body = path('M0,44C-18,42 -19,58 -15,66C-26,72 -26,106 0,107C26,106 26,72 15,66C19,58 13,48 9,51C6,47 4,44 0,44Z').map(p => [p[0] * q, 44 + (p[1] - 44) * q]);
      extrude(TH, P, up(body, k), -13, 13, c, 'xy', shade(c, -0.25));
      box(P, [0, Y(7, k), 15], [6 * k, 84 * k, 4], ROSE); box(P, [0, Y(-42, k), 14.6], [10 * k, 16 * k, 3], DARK);
      for (const sd of [-1, 1]) box(D, [sd * 9 * q * k, Y(44 + 40 * q, k), 13.1], [1.6 * k, 22 * q * k, 0.4], '#1d140c');   // the f-holes
      box(D, [9 * q * k, Y(44 + 28 * q, k), 15], [8 * q * k, 22 * q * k, 1], '#2b1a10');   // the floating pickguard
      box(D, [0, Y(44 + 26 * q, k), 13.6], [10 * q * k, 4 * q * k, 1.2], DARK);
      box(D, [0, Y(44 + 56 * q, k), 13.6], [7 * q * k, 8 * q * k, 1], GOLD);   // the trapeze tailpiece
      for (let i = 0; i < 6; i++) { const x = (-1.6 + 3.2 * i / 5) * k; wire(D, [x, Y(-34, k), 17.2], [x * 1.4, Y(44 + 52 * q, k), 14.4], 0.32); }
      return [P, D]; },
    trombone(TH, o) { const c = o.col, P = mk();
      cyl(P, [2, Y(-38), 0], [2, Y(-33), 0], 2, 1.4, c, 10); tube3(P, 'M2,-34V-6', 1.1, c);
      tube3(P, 'M-1,-6V104Q-1,110 3,110Q7,110 7,104V-6', 1.2, c); tube3(P, 'M-1,-6H7', 0.8, c);
      tube3(P, 'M2,-6V-30Q2,-40 -6,-40Q-13,-40 -13,-30V22', 1.4, c);
      bell3(P, [-13, Y(18), 0], [-13, Y(40), 0], 1.4, 11, c, 22); return [P]; },
    tuba(TH, o) { const s = o.side, c = o.col, P = mk(), D = mk(1), x0 = -s * 22, y0 = -20, T3 = (d, r) => tube3(P, d, r, c, 1, 0, 14);
      const sh = d => d.replace(/(-?\d+\.?\d*),(-?\d+\.?\d*)/g, (m, a, b) => `${+a + x0},${+b + y0}`).replace(/V(-?\d+)/g, (m, v) => `V${+v + y0}`);
      T3(sh('M0,40Q0,56 -14,56Q-28,56 -28,40V-30'), 5); T3(sh('M0,40V-20Q0,-34 12,-34'), 3);
      bell3(P, [x0 - 28, Y(y0 - 28), 0], [x0 - 28, Y(y0 - 70), 0], 5, 20, c, 26, 2.2);
      for (const y of [-6, 2, 10, 18]) { cyl(P, [x0 + 5.5, Y(y0 + y), -3.5], [x0 + 5.5, Y(y0 + y), 3.5], 3.6, 3.6, c, 10); cyl(D, [x0 + 5.5, Y(y0 + y), 3.5], [x0 + 5.5, Y(y0 + y), 5], 1.6, 1.6, '#f4f0e6', 8); }
      cyl(P, [x0 + 11.5, Y(y0 - 37), 0], [x0 + 11.5, Y(y0 - 32), 0], 1.6, 1.6, '#d7d7d7', 8); return [P, D]; },
    frenchhorn(TH, o) { const s = o.side, c = o.col, P = mk();
      torus(P, [0, Y(18), 0], [0, 0, 1], 20, 1.6, c, 32); torus(P, [0, Y(18), 0], [0, 0, 1], 15, 1.3, c, 28);
      tube3(P, `M${s * 14},30Q${s * 22},40 ${s * 30},44`, 1.6, c);
      bell3(P, [s * 28, Y(43), 0], [s * 44, Y(48), 0], 1.6, 14, c, 22);
      for (const x of [-4, 2, 8]) cyl(P, [x, Y(2), -2.6], [x, Y(2), 2.6], 2.6, 2.6, c, 10);
      tube3(P, `M${-s * 12},4L${-s * 22},-12`, 0.9, c); cyl(P, [-s * 22, Y(-12), 0], [-s * 22, Y(-17), 0], 1.4, 2, '#d7d7d7', 8); return [P]; },
    sopranosax(TH, o) { const r = ww3(o, { y0: -26, y1: 56, r: 1.8, r2: 4, top: 'mouthpiece', bell: 'flare', fl: 2.2 });
      [-16, -8, 0, 8, 16, 24, 32].forEach((y, i) => { const rr = 1.8 + 2.2 * (y + 26) / 82; cyl(r[1], [i % 2 ? -1.1 : 1.1, Y(y), rr - 0.3], [i % 2 ? -1.1 : 1.1, Y(y), rr + 0.8], 1.5, 1.5, '#f4f0e6', 8); }); return r; },
    altosax: (TH, o) => sax3(o, 1), tenorsax: (TH, o) => sax3(o, 1.22), barisax: (TH, o) => sax3(o, 1.5, 1),
    oboe: (TH, o) => ww3(o, { y0: -30, y1: 64, r: 1.9, r2: 2.6, top: 'reed', reed: 9, bell: 'flare', fl: 1.8, rings: [-14, 22], keys: [-24, -8, 0, 8, 16, 30, 38, 46, 54] }),
    englishhorn(TH, o) { const r = ww3(o, { y0: -34, y1: 74, r: 2.2, r2: 2.8, bell: 'bulb', rings: [-16, 26], keys: [-26, -10, -2, 6, 14, 34, 42, 50, 58] });
      tube3(r[0], 'M0,-34Q0,-40 -5,-44', 0.8, '#777777'); cyl(r[0], [-5, Y(-44), 0], [-9.6, Y(-50.5), 0], 1.3, 0.8, '#d8b878', 6); return r; },
    bassoon(TH, o) { const c = o.col, P = mk(), D = mk(1);
      cyl(P, [7, Y(-80), 0], [7, Y(118), 0], 3, 3, c, 12); cyl(P, [-2.5, Y(-22), 0], [-2.5, Y(118), 0], 3.5, 3.5, c, 12); box(P, [2, Y(110), 0], [18, 28, 10], c);
      cyl(P, [7, Y(-84), 0], [7, Y(-79), 0], 3.6, 3.6, '#f4f0e6', 12); for (const y of [-58, -30, 0, 30]) cyl(P, [7, Y(y), 0], [7, Y(y + 2), 0], 3.4, 3.4, METAL, 12);
      for (const y of [-10, 10, 30, 50]) cyl(D, [-2.5, Y(y), 3.2], [-2.5, Y(y), 3.7], 1.3, 1.3, HOLEC, 8); for (const y of [64, 74, 84]) cyl(D, [7, Y(y), 2.8], [7, Y(y), 3.6], 1.5, 1.5, METAL, 8);
      tube3(P, 'M-2.5,-22Q-3,-34 -12,-40Q-18,-44 -20,-50', 1, '#777777'); cyl(P, [-20, Y(-50), 0], [-24, Y(-57), 0], 1.4, 0.9, '#d8b878', 6); return [P, D]; },
    clarinet: (TH, o) => ww3(o, { y0: -26, y1: 68, r: 2.4, r2: 2.6, top: 'mouthpiece', bell: 'flare', fl: 2.4, rings: [-20, -14, 24], keys: [-6, 2, 10, 18, 32, 40, 48, 56], holes: [-2, 6, 14] }),
    piccolo: (TH, o) => ww3(o, { y0: -18, y1: 38, r: 1.5, top: 'cap', emb: -12, keys: [0, 6, 12, 20, 26, 32] }),
    recorder: (TH, o) => ww3(o, { y0: -26, y1: 54, r: 2.8, r2: 2.2, top: 'beak', bell: 'flare', fl: 1.7, rings: [-14, 36], holes: [-6, 2, 10, 18, 26, 32, 42] }),
    panflute(TH, o) { const c = o.col, P = mk(), D = mk(1);
      for (let i = 0; i < 8; i++) { const x = -14 + i * 4; cyl(P, [x, Y(0), 0], [x, Y(36 - i * 3), 0], 2, 2, c, 10); cyl(D, [x, Y(-0.1), 0], [x, Y(0.4), 0], 1.2, 1.2, HOLEC, 8); }
      box(P, [0, Y(9.5), 0], [34, 3, 4.8], '#6b2e1f'); return [P, D]; },
    bottle(TH, o) { const c = o.col, P = mk();
      lathe(P, [[0.3, Y(-9)], [3.2, Y(-9)], [3.2, Y(-6.4)], [2.6, Y(-6)], [2.6, Y(4)], [7, Y(11)], [10, Y(18)], [10, Y(46)], [7, Y(49)], [0.3, Y(49)]], 16, c, 0, 0, [0, Y(20), 0]); return [P]; },
    shakuhachi: (TH, o) => ww3(o, { y0: -34, y1: 58, r: 3.6, r2: 4.2, top: 'cut', bell: 'root', rings: [-8, 16, 40], ringCol: shade(o.col, -0.25), holes: [6, 14, 22, 30] }),
    whistle: (TH, o) => ww3(o, { y0: -18, y1: 38, r: 1.8, top: 'beak', beakCol: '#1b6b3a', holes: [-6, 0, 6, 14, 20, 26] }),
    ocarina(TH, o) { const c = o.col, P = mk(), D = mk(1); ellipsoid(P, [0, Y(13), 0], [15, 9, 8], c, 16); cyl(P, [-14, Y(11), 0], [-20, Y(10), 0], 3, 2.4, c, 10);
      for (const [x, y] of [[-4, 9], [1, 8], [6, 9], [10, 12], [-2, 16], [4, 16]]) cyl(D, [x, Y(y), 6.6], [x, Y(y), 7.9], 1.3, 1.3, HOLEC, 8); return [P, D]; },
    sitar(TH, o) { const c = o.col, P = mk(), D = mk(1), dy = 66;
      ellipsoid(P, [0, Y(62 + dy), -6], [28, 30, 22], c, 18); ellipsoid(P, [0, Y(-104 + dy), -4], [9, 9, 9], shade(c, -0.15), 12);
      box(P, [0, Y(-33 + dy), 6], [9, 134, 4], '#5a3d22');
      for (let i = 0; i < 14; i++) torus(D, [0, Y(-92 + i * 8 + dy), 8], [0, 1, 0], 3.2, 0.35, '#cfd4d8', 10, 180, 0);
      for (let i = 0; i < 4; i++) box(D, [-6.5, Y(-96 + i * 12 + dy), 6], [4.4, 1.8, 1.8], METAL); for (let i = 0; i < 3; i++) box(D, [6.5, Y(-80 + i * 12 + dy), 6], [4.4, 1.8, 1.8], METAL);
      box(D, [0, Y(71.5 + dy), 15.5], [12, 3, 2], '#f4f0e6');
      for (const x of [-1.6, 0, 1.6]) wire(D, [x, Y(-96 + dy), 8.6], [x * 1.4, Y(72 + dy), 16.6], 0.25); return [P, D]; },
    banjo(TH, o) { const P = mk(), D = mk(1), dy = 14;
      cyl(P, [0, Y(58 + dy), -6], [0, Y(58 + dy), 4], 30, 30, METAL, 28, HEAD);
      box(P, [0, Y(-9 + dy), 6], [6, 80, 3], ROSE); box(P, [0, Y(-55 + dy), 5.6], [10, 14, 2.6], o.col);
      for (const [x, y] of [[-6.5, -60], [-6.5, -52], [6.5, -60], [6.5, -52], [5, -14]]) box(D, [x, Y(y + dy), 5.6], [4.4, 1.8, 1.8], METAL);
      box(D, [0, Y(63 + dy), 5], [12, 2.4, 1.6], '#5a3d22'); box(D, [0, Y(84 + dy), 4.6], [8, 8, 1], METAL);
      for (const x of [-1.6, -0.5, 0.5, 1.6]) wire(D, [x, Y(-48 + dy), 8], [x * 1.3, Y(82 + dy), 5.4], 0.25); return [P, D]; },
    shamisen(TH, o) { const c = o.col, P = mk(), D = mk(1), dy = 84;
      box(P, [0, Y(44 + dy), 0], [30, 28, 9], c); box(D, [0, Y(43.5 + dy), 4.6], [24, 23, 0.4], '#f3ead8');
      box(P, [0, Y(-39 + dy), 5], [4.4, 138, 3], c); box(P, [0, Y(-116 + dy), 4], [5.2, 16, 3], c);
      for (const [x, y] of [[-5.5, -120], [-5.5, -112], [5.5, -116]]) box(D, [x, Y(y + dy), 4], [4.4, 1.8, 1.8], '#f4f0e6');
      box(D, [0, Y(48 + dy), 5.8], [8, 2, 1.6], '#8a6a34');
      for (const x of [-1, 0, 1]) wire(D, [x, Y(-110 + dy), 6.8], [x * 1.3, Y(56 + dy), 5], 0.22); return [P, D]; },
    kalimba(TH, o) { const P = mk(), D = mk(1); box(P, [0, Y(16), 0], [30, 30, 7], o.col); cyl(D, [0, Y(24), 3.4], [0, Y(24), 3.7], 3.5, 3.5, '#2a1a0e', 14);
      box(D, [0, Y(6), 4], [24, 2, 1.6], METAL); [20, 16, 13, 10, 10, 13, 16, 20].forEach((l, i) => box(D, [-10.1 + i * 2.9, Y(3 + l / 2), 4.6], [1.8, l, 0.6], METAL)); return [P, D]; },
    bagpipe(TH, o) { const s = o.side, c = o.col, P = mk(), D = mk(1), x0 = -s * 14, y0 = -34;
      ellipsoid(P, [x0, Y(y0), 0], [22, 16, 12], c, 16);
      for (const [x, y] of [[-6, -70], [2, -82], [10, -92]]) { cyl(P, [x0 + x, Y(y0 - 10), -4], [x0 + x + 8, Y(y0 + y), -6], 1.7, 1.7, '#1d1d1d', 8); cyl(P, [x0 + x + 8, Y(y0 + y), -6], [x0 + x + 8.4, Y(y0 + y - 5), -6], 3, 3, '#f4f0e6', 10); }
      cyl(P, [x0 - 14, Y(y0 - 10), 4], [x0 - 26, Y(y0 - 28), 6], 1, 1, '#1d1d1d', 6);
      cyl(P, [x0 - 4, Y(y0 + 14), 4], [x0 - 4, Y(y0 + 56), 4], 1.4, 1.6, '#1d1d1d', 8); cyl(P, [x0 - 4, Y(y0 + 56), 4], [x0 - 4, Y(y0 + 64), 4], 1.6, 4, '#1d1d1d', 10);
      for (const y of [-6, 4]) torus(D, [x0, Y(y0 + y), 0], [0, 1, 0], 21.4 * Math.sqrt(1 - y * y / 256), 0.9, '#1b5e20', 24); return [P, D]; },
    shehnai: (TH, o) => ww3(o, { y0: -22, y1: 34, r: 1.8, r2: 3.2, top: 'reed', reed: 6, bell: 'flare', fl: 2.8, bellCol: '#D4A017', holes: [-12, -6, 0, 6, 12, 18, 24] }),
    handbell(TH, o) { const P = mk(); cyl(P, [0, Y(-10), 0], [0, Y(4), 0], 2.6, 2.6, '#1d1d1d', 10);
      lathe(P, [[0.3, Y(4)], [4, Y(4)], [5.4, Y(12)], [8, Y(20)], [13, Y(27)], [12.6, Y(30)], [0.3, Y(28)]], 20, o.col, 0, 0, [0, Y(18), 0]); return [P]; },
    mallet(TH, o) { const P = mk(); cyl(P, [0, Y(-10), 0], [0, Y(50), 0], 1.2, 1.2, WOOD, 8); ellipsoid(P, [0, Y(54), 0], [5.6, 5.6, 5.6], o.col, 12); return [P]; }
  });

  /* the GM props, as their 2D drawings (house-character.js propSVG): the keyboards' keys toward the player (40–92 px in front
     of the hips, their tops 166 px up), the mallet instruments, drums and koto in front of a standing player (+z) */
  const bench3 = (P, seat, col) => { box(P, [0, seat - 4.5, 0], [100, 9, 36], '#7a1f1f'); for (const [x, z] of [[-44, -14], [44, -14], [-44, 14], [44, 14]]) box(P, [x, (seat - 9) / 2, z], [5, seat - 9, 5], col); };
  const keys3 = (D, w, y, z0, z1, n) => { box(D, [0, y + 4.5, (z0 + z1) / 2], [w, 9, z1 - z0], '#ffffff'); const m = n || Math.round(w / 8);
    for (let i = 0; i < m; i++) if ([0, 1, 3, 4, 5].includes(i % 7)) box(D, [w / 2 - (i + 1) * w / m, y + 10.5, z0 + (z1 - z0) * 0.62], [w / m * 0.55, 3, (z1 - z0) * 0.5], DARK); };
  const KH3 = 157;   /* the keys' bottom (their tops 166 px up, as the piano's) */
  function cabinet3(TH, o, g) { const c = o.col, P = mk(), D = mk(1), seat = Math.max(40, o.hipH - 13), W = g.W || 300, man = g.manuals || 1, Z1 = 92 + g.D;
    bench3(P, seat, g.manuals ? '#3a2418' : c);
    for (let i = 0; i < man; i++) { keys3(D, W - 20, KH3 + i * 15, 44 + i * 14, 92, Math.round((W - 20) / 8)); box(P, [0, KH3 + i * 15 - 4, 68 + i * 7], [W - 20, 8, 48 - i * 14], c); }
    box(P, [0, KH3 - 14, 66], [W, 29, 52], c);   // the key bed
    for (const sx of [-1, 1]) box(P, [sx * (W / 2 - 5), KH3 + 10 + man * 7, 66], [10, 20 + man * 14, 52], c);   // the key blocks
    box(P, [0, g.H / 2, 92 + g.D / 2], [W, g.H - 6, g.D], c); box(P, [0, g.H - 3, 92 + g.D / 2], [W + 10, 8, g.D + 10], shade(c, -0.25));
    box(P, [0, KH3 + 52, 92.5], [W - 60, 44, 1], shade(c, -0.25));   // the front panel / music desk
    for (const sx of [-1, 1]) box(P, [sx * (W / 2 - 22), (KH3 - 28) / 2, 73], [10, KH3 - 28, 10], c);   // the toe blocks / front legs
    if (g.manuals) { box(D, [0, 3, 40], [W * 0.6, 4, 70], '#222222'); for (let i = 0; i < 8; i++) box(D, [-W * 0.32 + i * W * 0.09, KH3 + man * 15 + 6, 88], [4, 10, 3], ['#ffffff', '#8b4513', '#000000', '#ffffff', '#dd3322', '#ffffff', '#8b4513', '#000000'][i]); }
    else if (g.treadle) for (const sx of [-1, 1]) box(D, [sx * 20, 10, 70], [26, 3, 34], '#222222', [[1, 0, 0], [0, Math.cos(-0.35), Math.sin(-0.35)], [0, -Math.sin(-0.35), Math.cos(-0.35)]]);
    else for (const sx of [-1, 0, 1]) box(D, [sx * 12, 10, 92], [6, 3, 16], '#e2b23a');
    if (g.gold) box(D, [0, KH3 - 50, 92.5], [W - 40, 3, 1], GOLD);
    if (g.pipes) for (let i = 0; i < 15; i++) { const x = -W / 2 + 20 + i * (W - 40) / 14, ph = 230 + 150 * Math.sin(Math.PI * i / 14); cyl(P, [x, g.H, Z1 - 20], [x, g.H + ph, Z1 - 20], 5, 5, '#cfd4d8', 10, '#5f6870'); box(D, [x, g.H + 12, Z1 - 14.6], [7, 2, 0.6], '#333333'); }
    return [P, D]; }
  function grand3(TH, o, L, hp) { const c = o.col, P = mk(), D = mk(1), Lid = mk(), seat = Math.max(40, o.hipH - 13), W = hp ? 210 : 260, top = hp ? 188 : 192, bot = hp ? 150 : 128;
    bench3(P, seat, hp ? c : '#000000');
    const outline = hp ? [[W / 2, 86], [-W / 2, 86], [-W / 2, 150], [-W * 0.2, L * 0.75], [W * 0.05, L], [W / 2, L]] : [[W / 2, 86], [-W / 2, 86], [-W / 2, 170], [-W * 0.3, L * 0.7], [W * 0.1, L - 20], [W / 2, L]];
    extrude(TH, P, outline, bot, top, c, 'xz');
    extrude(TH, D, outline.map(([x, z]) => [x * 0.88, 92 + (z - 92) * 0.92]), top, top + 0.8, hp ? '#c9a04a' : '#c9a04a', 'xz');
    const ang = (hp ? 28 : 18) * Math.PI / 180; extrude(TH, Lid, outline, 0, 2.5, hp ? '#8b3a1e' : c, 'xz');
    for (let i = 0; i < Lid.pos.length; i += 3) { const x = Lid.pos[i] - W / 2, y = Lid.pos[i + 1]; Lid.pos[i] = W / 2 + x * Math.cos(ang); Lid.pos[i + 1] = top + y - x * Math.sin(ang); }
    box(P, [0, 142.5, 66], [W, 29, 52], c); keys3(D, W - 20, KH3, 44, 92); if (hp) { box(P, [0, KH3 + 8, 78], [W - 20, 6, 28], c); keys3(D, W - 20, KH3 + 14, 56, 92); }
    for (const sx of [-1, 1]) box(P, [sx * (W / 2 - 5), 172, 66], [10, 20 + (hp ? 14 : 0), 52], c);
    for (const [x, z] of [[W / 2 - 20, 100], [-W / 2 + 20, 100], [W / 2 - 30, L - 40]]) cyl(P, [x, 0, z], [x, bot, z], hp ? 5 : 7, hp ? 5 : 7, hp ? shade(c, -0.25) : c, 10);
    if (!hp) { cyl(P, [0, 20, 104], [0, 128, 104], 4, 4, c, 8); box(P, [0, 16, 104], [42, 4, 12], '#e2b23a'); }
    if (hp) box(D, [0, top - 10, 86.5], [W - 10, 2.4, 1], GOLD);
    return [P, D, Lid]; }
  function stage3(TH, o, cl) { const c = o.col, P = mk(), D = mk(1), h = Math.max(130, Math.min(200, o.hipH + 10)), W = cl ? 240 : 300, dep = cl ? 40 : 62, lid = cl ? 24 : 34, z = 64;
    box(P, [0, h - lid / 2, z], [W, lid, dep], c, null); if (cl) box(D, [0, h - lid / 2, z + dep / 2 + 0.2], [W - 12, lid - 12, 0.6], WOOD);
    else box(D, [0, h - lid + 9, z + dep / 2 + 0.2], [W - 4, 3, 0.6], '#d7dce0');
    keys3(D, W - 16, h - 9, z - dep / 2 + 2, z - dep / 2 + 26);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(P, [sx * (W / 2 - 14), h - lid, z + sz * (dep / 2 - 6)], [sx * (W / 2 - 2), 0, z + sz * (dep / 2)], cl ? 2.4 : 1.8, cl ? 2.4 : 1.4, cl ? WOOD : '#d7dce0', 8);
    if (!cl) box(D, [-W / 2 + 38, 3, z - 20], [16, 4, 10], '#333333');
    return [P, D]; }
  const BARS3 = { glockenspiel: { W: 90, h: 200, bar: '#d7dce0', frame: '#333333', n: 16, d: 40 }, vibraphone: { W: 150, h: 196, bar: '#c8ced4', res: '#d7b54a', tube: [90, 90], frame: '#333333', d: 64 },
    marimba: { W: 190, h: 200, bar: '#a0522d', res: '#333333', tube: [150, 40], frame: '#5a3d22', d: 64 }, xylophone: { W: 140, h: 194, bar: '#d2a26a', res: '#555555', tube: [60, 24], frame: '#5a3d22', d: 56 } };
  function bars3(TH, o, b) { const P = mk(), D = mk(1), W = b.W, h = b.h, n = b.n || Math.round(W / 7), bw = (2 * W - 8) / n, z = 62, d = b.d;
    for (const sz of [-1, 1]) { box(P, [0, h - 3, z + sz * d * 0.32], [2 * W, 4, 4], b.frame); for (const sx of [-1, 1]) cyl(P, [sx * (W - 16), h - 6, z + sz * d * 0.32], [sx * (W - 8), 2, z + sz * d * 0.4], 2, 2, b.frame, 8); }
    box(P, [0, 40, z], [2 * W - 24, 4, 4], b.frame);
    for (let i = 0; i < n; i++) { const x = -W + 4 + (i + 0.5) * bw, L = d * 0.45 * (1 - 0.4 * i / n);
      box(D, [x, h + 1, z - d * 0.25], [bw - 1.2, 2.6, L], b.bar);   // the naturals, nearer the player
      if ([0, 1, 3, 4, 5].includes(i % 7) && i < n - 1) box(D, [x + bw / 2, h + 3, z + d * 0.25], [bw * 0.9, 2.6, L * 0.8], shade(b.bar, -0.12));
      if (b.res) { const tl = b.tube[0] - (b.tube[0] - b.tube[1]) * i / n; cyl(P, [x, h - 4, z - d * 0.25], [x, h - 4 - tl, z - d * 0.25], bw * 0.36, bw * 0.36, b.res, 8); } }
    return [P, D]; }
  Object.assign(PROPS, {
    upright: (TH, o) => cabinet3(TH, o, { H: 290, D: 62 }), celesta: (TH, o) => cabinet3(TH, o, { H: 226, D: 54, W: 230, gold: 1 }),
    harmonium: (TH, o) => cabinet3(TH, o, { H: 250, D: 56, W: 240, treadle: 1 }), hammond: (TH, o) => cabinet3(TH, o, { H: 212, D: 96, W: 280, manuals: 2 }),
    churchorgan: (TH, o) => cabinet3(TH, o, { H: 240, D: 110, W: 320, manuals: 3, pipes: 1 }),
    egrand: (TH, o) => grand3(TH, o, 300), harpsichord: (TH, o) => grand3(TH, o, 430, 1),
    rhodes: (TH, o) => stage3(TH, o), clavinet: (TH, o) => stage3(TH, o, 1),
    glockenspiel: (TH, o) => bars3(TH, o, BARS3.glockenspiel), vibraphone: (TH, o) => bars3(TH, o, BARS3.vibraphone),
    marimba: (TH, o) => bars3(TH, o, BARS3.marimba), xylophone: (TH, o) => bars3(TH, o, BARS3.xylophone),
    dulcimer(TH, o) { const c = o.col, P = mk(), D = mk(1), W = 112, h = 190, z = 62;
      extrude(TH, P, [[-W, z - 30], [W, z - 30], [W - 36, z + 30], [-W + 36, z + 30]], h, h + 10, WOOD, 'xz');
      for (let i = 0; i < 12; i++) { const zz = z - 26 + i * 4.8, hw = W - 4 - i * 2.9; wire(D, [-hw, h + 11, zz], [hw, h + 11, zz], 0.25); }
      for (const x of [-0.3, 0.35]) box(D, [x * W, h + 11, z], [2.4, 2, 56], ROSE);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(P, [sx * (W - 20), h, z + sz * 20], [sx * (W - 10), 0, z + sz * 24], 2, 2, c, 8);
      box(P, [0, 40, z], [2 * W - 20, 4, 4], c); return [P, D]; },
    tubularbells(TH, o) { const P = mk(), z = 60, W = 110;
      for (const sx of [-1, 1]) { cyl(P, [sx * W, 0, z], [sx * W, 346, z], 2, 2, '#3a3f45', 8); box(P, [sx * W, 2, z], [6, 4, 40], '#3a3f45'); }
      cyl(P, [-W, 346, z], [W, 346, z], 2, 2, '#3a3f45', 8); cyl(P, [-W, 60, z], [W, 60, z], 2, 2, '#3a3f45', 8);
      for (let i = 0; i < 12; i++) { const x = -W + 12 + i * (2 * W - 24) / 11, L = 260 - i * 9; cyl(P, [x, 330, z], [x, 330 - L, z], 4, 4, '#e8c66a', 10); cyl(P, [x, 330, z], [x, 337, z], 5, 5, o.col, 10); }
      return [P]; },
    harp(TH, o) { const c = o.col, P = mk(), D = mk(1), seat = Math.max(40, o.hipH - 13), sh = o.hipH + 96, x = -18;
      bench3(P, seat, c);
      // in its own plane (x = −18, beside the harpist's right knee): the soundbox from the floor up to the shoulder, the pillar in front, the neck over them
      box(P, [x, 6, 100], [40, 12, 140], shade(c, -0.25));
      cyl(P, [x, 20, 52], [x, sh - 6, 8], 9, 4, c, 12);
      cyl(P, [x, 6, 150], [x, sh + 120, 150], 4, 4, c, 10);
      { const pts = path(`M150,${-sh - 120}Q120,${-sh - 150} 80,${-sh - 90}Q50,${-sh - 60} 10,${-sh - 10}`, 8).map(([zz, yy]) => [x, -yy, zz]);
        for (let i = 0; i < pts.length - 1; i++) cyl(P, pts[i], pts[i + 1], 4, 4, c, 10); }
      for (let i = 1; i < 14; i++) { const t = i / 14, bz = 40 - 30 * t, by = 24 + (sh - 20) * t, nz = 146 - 110 * t, ny = sh + 120 - 70 * t * t + 20 * t; wire(D, [x, by, bz], [x, ny, nz], 0.35); }
      return [P, D]; },
    timpani(TH, o) { const c = o.col, P = mk(), z = 70;
      for (const [x, r] of [[-78, 64], [76, 56]]) { lathe(P, [[0.3, 70], [r * 0.5, 74], [r * 0.85, 100], [r, 140], [r, 168], [0.3, 168]], 24, c, x, z, [x, 120, z]);
        cyl(P, [x, 167, z], [x, 169, z], r + 2, r + 2, HEAD, 24); torus(P, [x, 168, z], [0, 1, 0], r + 2, 1.4, METAL, 24);
        for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; cyl(P, [x + Math.cos(a) * r * 0.6, 74, z + Math.sin(a) * r * 0.6], [x + Math.cos(a) * r * 0.7, 2, z + Math.sin(a) * r * 0.7], 2, 2, '#5f6870', 6); }
        box(P, [x, 4, z - r * 0.7], [24, 4, 12], '#333333'); }
      return [P]; },
    koto(TH, o) { const c = o.col, P = mk(), D = mk(1), z = 50;
      box(P, [0, 50, z], [420, 14, 52], c); box(P, [0, 40, z], [424, 6, 50], shade(c, -0.25));
      for (const sx of [-1, 1]) box(P, [sx * 180, 20, z], [8, 40, 40], '#3a2418');
      for (let i = 0; i < 13; i++) { const zz = z - 22 + i * 44 / 12; wire(D, [-196, 58, zz], [196, 58, zz], 0.25); box(D, [-150 + i * 22 + (i % 3) * 4, 60, zz], [5, 6, 2], '#f4f0e6'); }
      return [P, D]; },
    steeldrums(TH, o) { const c = o.col, P = mk(), D = mk(1), h = Math.max(150, Math.min(200, o.hipH + 6)), z = 62;
      cyl(P, [0, h - 26, z], [0, h, z], 64, 64, c, 28, '#d7dce0');
      for (const [a, b, r] of [[-30, -2, 14], [0, -14, 12], [28, -2, 13], [-12, 14, 10], [16, 14, 10], [0, 0, 7]]) torus(D, [a, h + 0.3, z + b], [0, 1, 0], r, 0.7, '#8a929a', 18);
      for (const sx of [-1, 1]) cyl(P, [sx * 50, h - 20, z], [sx * 60, 2, z], 2, 2, '#5f6870', 8);
      return [P, D]; },
    taiko(TH, o) { const c = o.col, P = mk(), D = mk(1), z = 76, cy = 130;
      lathe(P, [[78, -36], [82, -18], [84, 0], [82, 18], [78, 36]].map(([r, y]) => [r, y]), 28, c, 0, 0, [0, 0, 0]);
      for (let i = 0; i < P.pos.length; i += 3) { const y = P.pos[i + 1]; P.pos[i + 1] = cy - P.pos[i + 2]; P.pos[i + 2] = z + y; }
      for (const zz of [z - 37, z + 37]) { cyl(P, [0, cy, zz], [0, cy, zz + (zz > z ? 1 : -1)], 74, 74, HEAD, 28); for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; ellipsoid(D, [76 * Math.cos(a), cy + 76 * Math.sin(a), zz + (zz > z ? 1 : -1) * 1.5], [1.8, 1.8, 1], '#222222', 6); } }
      for (const sx of [-1, 1]) { cyl(P, [sx * 50, 70, z], [sx * 80, 2, z], 4, 4, '#3a2418', 8); }
      cyl(P, [-60, 40, z], [60, 40, z], 4, 4, '#3a2418', 8);
      return [P, D]; }
  });
  /* ══ folk instruments (house-character.js 'Music · folk', the agogô and the folk props), as their 2D drawings ══ */
  const pegs3 = (D, n, x, y0, y1, z, col) => { for (let i = 0; i < n; i++) { const y = y0 + (y1 - y0) * i / Math.max(1, n - 1); cyl(D, [x - 2.2 * Math.sign(x), Y(y), z], [x + 2.2 * Math.sign(x), Y(y), z], 0.9, 0.9, col || METAL, 6); } };
  Object.assign(ITEMS, {
    agogo(TH, o) { const c = o.col, P = mk();
      tube3(P, 'M-7,16V6Q-7,-2 0,-2Q7,-2 7,6V16', 0.9, '#8a929a');
      bell3(P, [-7, Y(14), 0], [-7, Y(40), 0], 2, 6, c, 18, 1.4); bell3(P, [7, Y(14), 0], [7, Y(46), 0], 3, 8, c, 18, 1.4); return [P]; },
    bouzouki(TH, o) { const c = o.col, P = mk(), D = mk(1);
      const body = path('M0,52C-14,54 -27,70 -27,92C-27,112 -14,124 0,124C14,124 27,112 27,92C27,70 14,54 0,52Z');
      extrude(TH, P, up(body, 1), -1, 2, c); ellipsoid(P, [0, Y(89), -1], [26.5, 35, 16], shade(c, -0.15), 18, true);   // the deep round back
      box(P, [0, Y(11), 4], [6, 96, 2.6], ROSE); box(P, [0, Y(-43), 3.6], [10, 14, 2.4], DARK);
      pegs3(D, 4, -6.5, -48, -38, 3.6); pegs3(D, 4, 6.5, -48, -38, 3.6);
      torus(D, [0, Y(80), 2.2], [0, 0, 1], 7.4, 0.7, '#f4f0e6', 20); cyl(D, [0, Y(80), 2], [0, Y(80), 2.5], 7, 7, '#2a1a0e', 18);
      extrude(TH, D, up(path('M6,86Q16,90 18,104L8,108Z'), 1), 2, 2.6, DARK);
      box(D, [0, Y(105.3), 2.8], [12, 2.6, 1.4], '#f4f0e6');
      for (const x of [-1.8, -0.6, 0.6, 1.8]) wire(D, [x, Y(-36), 5.6], [x * 1.5, Y(118), 3], 0.25); return [P, D]; },
    charango(TH, o) { const c = o.col, P = mk(), D = mk(1);
      extrude(TH, P, up(path('M0,20C-13,19 -14,30 -11,36C-19,40 -19,62 0,63C19,62 19,40 11,36C14,30 13,19 0,20Z'), 1), -6, 2, c, 'xy', shade(c, -0.25));
      box(P, [0, Y(-2), 3.6], [6, 54, 2.4], ROSE); box(P, [0, Y(-35), 3.2], [10, 14, 2.2], '#5a3d22'); pegs3(D, 5, -6.5, -40, -30, 3.2); pegs3(D, 5, 6.5, -40, -30, 3.2);
      cyl(D, [0, Y(36), 2], [0, Y(36), 2.5], 5, 5, '#2a1a0e', 16); torus(D, [0, Y(36), 2.3], [0, 0, 1], 5.6, 0.7, '#7a1f1f', 18); box(D, [0, Y(52.3), 2.8], [12, 2.6, 1.4], ROSE);
      for (let i = 0; i < 5; i++) { const x = -2 + i; wire(D, [x, Y(-28), 5], [x * 1.3, Y(52), 3.6], 0.22); } return [P, D]; },
    guitarron(TH, o) { const k = 1.3, c = o.col, P = mk(), D = mk(1);
      const body = path('M0,24C-18,22 -28,32 -30,44C-40,56 -40,88 -30,102C-22,112 22,112 30,102C40,88 40,56 30,44C28,32 18,22 0,24Z');
      extrude(TH, P, up(body, k), -6, 6, c, 'xy', shade(c, -0.25));
      { const back = up(body, k).map(([x, y]) => [x * 0.55, y]); extrude(TH, P, back, -22, -6, shade(c, -0.2)); }   // the V-shaped back, deep behind the top
      box(P, [0, Y(-3, k), 8], [6.8 * k, 64 * k, 3.4], ROSE); box(P, [0, Y(-41, k), 7.6], [10 * k, 14 * k, 2.6], '#3a2418');
      pegs3(D, 3, -6.5 * k, -46 * k, -38 * k, 7.6); pegs3(D, 3, 6.5 * k, -46 * k, -38 * k, 7.6);
      cyl(D, [0, Y(58, k), 6], [0, Y(58, k), 6.6], 10 * k, 10 * k, '#2a1a0e', 22); torus(D, [0, Y(58, k), 6.4], [0, 0, 1], 11 * k, 1.3, '#3a2418', 22);
      box(D, [0, Y(88, k), 6.8], [24 * k, 4 * k, 1.6], ROSE);
      for (let i = 0; i < 6; i++) { const x = (-2.4 + 4.8 * i / 5) * k; wire(D, [x, Y(-34, k), 9.8], [x * 1.4, Y(88, k), 7.8], 0.35); } return [P, D]; },
    erhu(TH, o) { const c = o.col, P = mk(), D = mk(1);
      cyl(P, [0, Y(-94), 0], [0, Y(34), 0], 1.6, 1.6, c, 8); tube3(P, 'M-1.4,-92Q-1.4,-104 4,-104Q8,-104 8,-98', 1, c);
      for (const y of [-86, -76]) cyl(P, [-7, Y(y), 0], [7, Y(y), 0], 1, 1.2, shade(c, 0.2), 8);
      box(D, [0, Y(-42), 1.6], [4.8, 1.6, 1.4], '#e8e2d0');   // the qianjin (the loop that sets the strings' length)
      cyl(P, [0, Y(40), -10], [0, Y(40), 10], 9.5, 9.5, c, 6, shade(c, 0.1));   // the hexagonal box, its skin toward the front
      cyl(D, [0, Y(40), 10], [0, Y(40), 10.4], 8, 8, '#e8e0c8', 6);
      for (let i = 0; i < 12; i++) torus(D, [-4.5 + (i % 4) * 3 + (Math.floor(i / 4) % 2) * 1.5, Y(35.5 + Math.floor(i / 4) * 4), 10.5], [0, 0, 1], 1.1, 0.2, '#5a4a30', 8);
      box(D, [0, Y(40), 11], [6, 2, 1.2], '#3a2a1c');
      wire(D, [-0.7, Y(-84), 1.4], [-0.7, Y(40), 11.4], 0.22); wire(D, [0.7, Y(-76), 1.4], [0.7, Y(40), 11.4], 0.22); return [P, D]; },
    erhubow(TH, o) { const s = o.side, P = mk(), H = mk(1);
      tube3(P, `M0,-8Q${-s * 3},54 0,116`, 0.9, o.col); tube3(H, `M${s * 3},-4Q${s * 4},54 ${s * 3},112`, 0.6, '#f1ede0');
      box(P, [s * 1.5, Y(-4), 0], [3, 1.4, 1.4], ROSE); box(P, [s * 1.5, Y(112), 0], [3, 1.4, 1.4], ROSE); return [P, H]; },
    guiro(TH, o) { const c = o.col, P = mk(), D = mk(1);
      lathe(P, [[0.3, Y(-6)], [6, Y(-4)], [10.4, Y(6)], [11, Y(24)], [9.6, Y(44)], [6, Y(55)], [0.3, Y(58)]], 18, c, 0, 0, [0, Y(24), 0]);
      for (let i = 0; i < 14; i++) { const y = 14 + i * 2.8, r = 11 - Math.pow(i / 13, 2) * 4.2; torus(D, [0, Y(y), 0], [0, 1, 0], r, 0.35, shade(c, -0.4), 18, 180, 0); }
      cyl(D, [0, Y(2), 5.6], [0, Y(2), 6.2], 2.6, 2.6, '#2a1a0e', 10); return [P, D]; },
    guirostick(TH, o) { const P = mk(); cyl(P, [0, Y(-6), 0], [0, Y(44), 0], 0.8, 0.6, o.col, 8); return [P]; },
    kotsuzumi(TH, o) { const c = o.col, P = mk(), D = mk(1), cy = Y(20);
      lathe(P, [[9, -12], [4, -4], [3, 0], [4, 4], [9, 12]], 18, c, 0, 0, [0, 0, 0]);   // the hourglass body, built round y and laid along x
      for (let i = 0; i < P.pos.length; i += 3) { const x = P.pos[i], y = P.pos[i + 1]; P.pos[i] = y * (14 / 12); P.pos[i + 1] = cy - x; }
      for (const sx of [-1, 1]) { cyl(P, [sx * 13.5, cy, 0], [sx * 16.5, cy, 0], 18, 18, '#f3ead8', 20); torus(P, [sx * 15, cy, 0], [1, 0, 0], 18, 1, '#1d1d1d', 20); }
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, b = (i + 0.5) / 6 * Math.PI * 2; wire(D, [-14, cy + 16 * Math.cos(a), 16 * Math.sin(a)], [14, cy + 16 * Math.cos(b), 16 * Math.sin(b)], 0.5, '#E65100'); wire(D, [-14, cy + 16 * Math.cos(b), 16 * Math.sin(b)], [14, cy + 16 * Math.cos(a), 16 * Math.sin(a)], 0.5, '#E65100'); }
      cyl(D, [-6, cy, 0], [6, cy, 0], 4.6, 4.6, '#E65100', 10); cyl(D, [0, cy, 0], [0, Y(0), 0], 1.4, 1.4, '#E65100', 6); return [P, D]; },
    cuatro(TH, o) { const c = o.col, P = mk(), D = mk(1);
      extrude(TH, P, up(path('M0,24C-15,23 -16,36 -13,43C-22,47 -22,73 0,74C22,73 22,47 13,43C16,36 15,23 0,24Z'), 1), -8, 2, c, 'xy', shade(c, -0.25));
      box(P, [0, Y(-1), 3.6], [6, 62, 2.4], ROSE); box(P, [0, Y(-38.5), 3.2], [10, 15, 2.2], '#5a3d22'); pegs3(D, 2, -6.5, -43, -35, 3.2); pegs3(D, 2, 6.5, -43, -35, 3.2);
      cyl(D, [0, Y(44), 2], [0, Y(44), 2.5], 6, 6, '#2a1a0e', 16); torus(D, [0, Y(44), 2.3], [0, 0, 1], 6.8, 0.8, '#7a4a24', 18); box(D, [0, Y(62.5), 2.8], [14, 3, 1.4], ROSE);
      for (const x of [-1.6, -0.55, 0.55, 1.6]) wire(D, [x, Y(-31), 5], [x * 1.4, Y(62), 3.6], 0.24, '#f4f0e6'); return [P, D]; },
    tamborastick(TH, o) { const P = mk(); cyl(P, [0, Y(-10), 0], [0, Y(56), 0], 1.5, 1.3, o.col, 10); return [P]; }
  });
  Object.assign(PROPS, {
    santour(TH, o) { const c = o.col, P = mk(), D = mk(1), seat = Math.max(40, o.hipH - 13), h = Math.max(70, o.hipH + 14), W = 86, z = 46;
      bench3(P, seat, c);
      extrude(TH, P, [[-W, z - 26], [W, z - 26], [W - 26, z + 26], [-W + 26, z + 26]], h, h + 10, '#8b5a2b', 'xz', '#6b3e1f');
      for (let i = 0; i < 9; i++) { const zz = z - 22 + i * 5.4, hw = W - 4 - i * 2.6; wire(D, [-hw, h + 11, zz], [hw, h + 11, zz], 0.25);
        box(D, [-W * 0.42 + (i % 2) * 6, h + 11.5, zz], [2.6, 2.4, 1.4], '#f4f0e6'); box(D, [W * 0.3 - (i % 2) * 6, h + 11.5, zz], [2.6, 2.4, 1.4], '#f4f0e6'); }
      for (const x of [-W * 0.12, W * 0.12]) { cyl(D, [x, h + 10, z], [x, h + 10.4, z], 3.4, 3.4, '#2a1a0e', 12); torus(D, [x, h + 10.3, z], [0, 1, 0], 3.6, 0.4, GOLD, 12); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(P, [sx * (W - 28), h, z + sz * 14], [sx * (W - 24), 0, z + sz * 16], 2.4, 2.4, '#3a2418', 8);
      return [P, D]; },
    furruco(TH, o) { const c = o.col, P = mk(), D = mk(1), H = 138, r = 42.5, z = 60;
      lathe(P, [[0.3, 4], [r, 4], [r + 6, H / 2], [r, H], [0.3, H]], 22, c, 0, z, [0, H / 2, z]);
      cyl(P, [0, H - 0.5, z], [0, H + 1, z], r + 1, r + 1, '#e9dcc0', 22);
      for (const y of [14, H - 14]) torus(P, [0, y, z], [0, 1, 0], r + (y > 60 ? 2 : 2), 1.6, '#3a2418', 22);
      for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, b = a + Math.PI / 14; wire(D, [Math.cos(a) * (r + 3), H - 16, z + Math.sin(a) * (r + 3)], [Math.cos(b) * (r + 3), 16, z + Math.sin(b) * (r + 3)], 0.6, '#e8dcc0'); }
      cyl(P, [0, H, z], [0, H + 322, z], 2.4, 2.2, '#8b5a2b', 8);   // the plain wooden rod, rubbed with wet hands
      return [P, D]; },
    tambora(TH, o) { const c = o.col, P = mk(), D = mk(1), seat = Math.max(40, o.hipH - 13), rr = Math.min(44, Math.max(26, seat / 2)), L = 150, z0 = -30, X = 0;
      cyl(P, [X, rr, z0], [X, rr, z0 + L], rr, rr, c, 22);
      for (const zz of [z0 - 0.5, z0 + L + 0.5]) cyl(P, [X, rr, zz], [X, rr, zz + (zz > 0 ? 0.6 : -0.6)], rr - 1, rr - 1, '#e9dcc0', 22);
      for (const zz of [z0 + 6, z0 + L - 6]) torus(P, [X, rr, zz], [0, 0, 1], rr + 1, 1.6, '#3a2418', 22);
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, b = a + Math.PI / 16; wire(D, [X + Math.cos(a) * (rr + 1.4), rr + Math.sin(a) * (rr + 1.4), z0 + 8], [X + Math.cos(b) * (rr + 1.4), rr + Math.sin(b) * (rr + 1.4), z0 + L - 8], 0.6, '#e8dcc0'); }
      box(P, [X, 2 * rr + 2.5, z0 + L - 31], [42, 5, 42], WOOD);   // the square wooden pad on its top, before the player's knees, struck with the second stick
      return [P, D]; },
    tabla(TH, o) { const P = mk(), D = mk(1), z = 50;
      const cush = (x, r) => torus(P, [x, 6, z], [0, 1, 0], r, 6, '#8e1b1b', 20);
      const dx = 30, bx = -34;   // the dayan on the player's right (−x), the bayan on the left
      cush(-dx, 14); lathe(P, [[0.3, 10], [16, 10], [18, 36], [14, 64], [0.3, 64]], 18, '#7a4a24', -dx, z, [-dx, 36, z]);
      cyl(P, [-dx, 63.6, z], [-dx, 64.6, z], 14.6, 14.6, '#e9dcc0', 18); cyl(D, [-dx, 64.6, z], [-dx, 65, z], 6.5, 6.5, '#111111', 14);
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; wire(D, [-dx + Math.cos(a) * 14.4, 62, z + Math.sin(a) * 14.4], [-dx + Math.cos(a) * 16.4, 13, z + Math.sin(a) * 16.4], 0.6, '#3a2418');
        if (i % 3 === 0) cyl(D, [-dx + Math.cos(a) * 18.2, 25, z + Math.sin(a) * 18.2], [-dx + Math.cos(a) * 18.2, 34, z + Math.sin(a) * 18.2], 2.4, 2.4, '#5a3d22', 8); }
      cush(-bx, 22); lathe(P, [[0.3, 10], [14, 10], [26, 22], [26, 36], [24, 50], [0.3, 50]], 20, '#b87333', -bx, z, [-bx, 30, z]);
      cyl(P, [-bx, 49.6, z], [-bx, 50.6, z], 24, 24, '#e9dcc0', 20); cyl(D, [-bx + 7, 50.6, z - 2], [-bx + 7, 51, z - 2], 8, 8, '#111111', 14);
      P.shine = 1; return [P, D]; },
    djembe(TH, o) { const c = o.col, P = mk(), D = mk(1), H = 136, r = 34, z = 52;
      lathe(P, [[0.3, 0], [24, 0], [18, 12], [13, 40], [13, H - 66], [22, H - 46], [30, H - 20], [r, H], [0.3, H]], 22, c, 0, z, [0, H - 30, z]);
      cyl(P, [0, H - 0.4, z], [0, H + 1, z], r + 1, r + 1, '#e9dcc0', 22);
      torus(P, [0, H - 8, z], [0, 1, 0], r - 0.5, 1.2, '#1d1d1d', 22); torus(P, [0, H - 62, z], [0, 1, 0], 15.5, 1.2, '#1d1d1d', 18);
      for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, b = a + Math.PI / 18; wire(D, [Math.cos(a) * (r - 0.3), H - 8, z + Math.sin(a) * (r - 0.3)], [Math.cos(b) * 15.8, H - 62, z + Math.sin(b) * 15.8], 0.5, '#e8dcc0'); }
      return [P, D]; }
  });
  for (const id in VEHICLES) PROPS[id] = (TH, o) => vehicle(TH, id, o);
  /* the grand piano's keyboard: 88 keys, A0 (MIDI 21) to C8 (108), 52 white ones across 280 px, the low notes on the
     player's left (+x in prop units, the player facing +z). keyX(n): the middle of key n; the keys' tops 166 px up, the
     white ones from z0 (their front, by the player) to z1, the black ones shorter, at the back */
  const PIANO = (() => { const lo = 21, hi = 108, width = 280, whites = 52, w = width / whites, BL = new Set([1, 3, 6, 8, 10]);
    const black = n => BL.has(((n % 12) + 12) % 12), wIndex = n => { let k = 0; for (let m = lo; m < n; m++) if (!black(m)) k++; return k; };
    const whiteX = i => width / 2 - w * (i + 0.5);
    const keyX = n => black(n) ? whiteX(wIndex(n)) + w / 2 : whiteX(wIndex(n));   // (a black key sits on the line between the white ones either side: wIndex(n) is the one above it)
    return { lo, hi, width, whites, w, black, wIndex, whiteX, keyX, top: 166, reach: 36, white: { z0: 80, z1: 120, h: 9 }, blk: { z0: 98, z1: 120, h: 3.2, w: w * 0.58 } }; })();
  /* the seated guitarist's acoustic guitar (ITEMS.guitar) in playing position, in prop units (the person facing +z, x their
     left, y up from the floor; hipH: the hips' height): its waist on the right thigh, the neck to the player's left and up
     (TILT), its face turned up a little toward the player (FACE). In the guitar's own units (house-items-three.js ITEMS):
     x across the neck (−x the low E string's side), y along it (+y to the headstock), z out of its face.
       GUITAR(hipH).at([x, y, z]) → prop units; d (along the neck, +y), n (out of the face, +z), ax (across, +x: toward the floor)
       nut, bridge: the strings' ends (guitar y), string(i, y): string i's x (0 the low E … 5 the high e), stringZ(y), frets(f): guitar y of fret f */
  const GUITAR = (() => { const k = 1.3, nut = 34 * k, bridge = -(44 + 46 * 1.25) * k, TILT = 25 * Math.PI / 180, FACE = 12 * Math.PI / 180;
    const d = [Math.cos(TILT), Math.sin(TILT), 0];
    let n = [0, Math.sin(FACE), Math.cos(FACE)]; { const q = n[0] * d[0] + n[1] * d[1] + n[2] * d[2]; n = [n[0] - d[0] * q, n[1] - d[1] * q, n[2] - d[2] * q]; const l = Math.hypot(...n); n = n.map(v => v / l); }
    const ax = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]];
    const waist = -(44 + 22 * 1.25) * k;   // the guitar's waist (guitar y), over the right thigh
    return hipH => { const W = [-14, hipH + 33, 34], O = [W[0] - d[0] * waist, W[1] - d[1] * waist, W[2] - d[2] * waist];
      const at = v => [O[0] + v[0] * ax[0] + v[1] * d[0] + v[2] * n[0], O[1] + v[0] * ax[1] + v[1] * d[1] + v[2] * n[1], O[2] + v[0] * ax[2] + v[1] * d[2] + v[2] * n[2]];
      const L = nut - bridge, tt = y => (nut - y) / L;
      return { at, d, n, ax, O, nut, bridge, scale: L, TUNING: [40, 45, 50, 55, 59, 64], frets: 19,
        string: (i, y) => (-1.6 + 3.2 * i / 5) * k * (1 + 0.4 * tt(y)), stringZ: y => 15.2 - 1.9 * tt(y), fret: f => nut - L * (1 - Math.pow(2, -f / 12)),
        soundhole: -(44 + 24 * 1.25) * k }; }; })();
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
    piano: { col: '#000000' }, drums: { col: '#CC0000' }, keyboard: { col: '#333333' },
    /* the General MIDI instruments (house-character.js 'Music · …' items and the GM props) */
    musicbox: { col: '#993300' }, harmonica: { col: '#b4bcc4' }, bandoneon: { upright: 1, col: '#1d1d1d' },
    classicalguitar: { handed: 1, grip: 90, col: '#E0B070', neck: 13 }, jazzguitar: { handed: 1, grip: 90, col: '#993300', neck: 15 },
    trombone: { col: '#FFCC00' }, tuba: { upright: 1, col: '#FFCC00' }, frenchhorn: { col: '#E8B84A' },
    sopranosax: { col: '#D4A017' }, altosax: { col: '#D4A017' }, tenorsax: { col: '#D4A017' }, barisax: { col: '#D4A017' },
    oboe: { col: '#1d1d1d' }, englishhorn: { col: '#3a2418' }, bassoon: { col: '#6b2e1f' }, clarinet: { col: '#1d1d1d' },
    piccolo: { col: '#CCCCCC' }, recorder: { col: '#C9955B' }, panflute: { col: '#C9A96A' }, bottle: { col: '#2E8B57' }, shakuhachi: { col: '#C8A96A' },
    whistle: { col: '#CCCCCC' }, ocarina: { col: '#CC9966' },
    sitar: { handed: 1, grip: 90, col: '#8B4513', neck: 6 }, banjo: { handed: 1, grip: 90, col: '#5a3d22', neck: 6 }, shamisen: { handed: 1, grip: 90, col: '#3a2418', neck: 5 },
    kalimba: { col: '#CC9966' }, bagpipe: { upright: 1, col: '#B71C1C' }, shehnai: { col: '#2a1a0e' }, handbell: { col: '#D4A017' }, mallet: { col: '#663399' },
    upright: { col: '#3a2418' }, egrand: { col: '#000000' }, rhodes: { col: '#2b2b2b' }, harpsichord: { col: '#1b4d3e' }, clavinet: { col: '#5a3d22' },
    celesta: { col: '#6b3e1f' }, glockenspiel: { col: '#333333' }, vibraphone: { col: '#333333' }, marimba: { col: '#5a3d22' }, xylophone: { col: '#5a3d22' },
    tubularbells: { col: '#D4A017' }, dulcimer: { col: '#5a3d22' }, hammond: { col: '#6b3e1f' }, churchorgan: { col: '#5a3d22' }, harmonium: { col: '#6b3e1f' },
    harp: { col: '#C9955B' }, timpani: { col: '#B87333' }, koto: { col: '#8B5A2B' }, steeldrums: { col: '#b4bcc4' }, taiko: { col: '#8B4513' },
    /* folk instruments */
    agogo: { col: '#B4BCC4' }, bouzouki: { handed: 1, grip: 90, col: '#8B4513', neck: 4 }, charango: { handed: 1, grip: 90, col: '#C9955B', neck: 3.6 },
    guitarron: { handed: 1, grip: 90, col: '#C9955B', neck: 8 }, erhu: { col: '#5a2e1a' }, erhubow: { col: '#C8A96A' }, guiro: { col: '#C9955B' }, guirostick: { col: '#B98A55' },
    kotsuzumi: { col: '#1d1d1d' }, tamborastick: { col: '#B98A55' },
    santour: { col: '#8B5A2B' }, furruco: { col: '#8B4513' }, tambora: { col: '#6b3e1f' }, djembe: { col: '#7a4a24' }, tabla: { col: '#7a4a24' }, guitarist: { col: '#D2A26A' }, cuatro: { handed: 1, grip: 90, col: '#D2A26A', neck: 3.6 }
  };
  /* the vehicles: their colour, label and seat height (px over the road: the sitter is lifted to it) */
  for (const id in VEHICLES) META[id] = Object.assign({ col: VEHICLES[id].col || '#CC0000', seat: VEHICLES[id].seat * U, vehicle: 1,
    label: { car: 'Car', taxi: 'Taxi', pickup: 'Pickup truck', van: 'Van', bus: 'Bus', motorcycle: 'Motorcycle', truck: 'Truck (cab)', semi: 'Truck and trailer' }[id] }, META[id] || {});
  const API = global.HouseItems3D = { liveKeys: false, PIANO, GUITAR, item, prop, META, VEHICLES: Object.keys(VEHICLES), ITEMS: Object.keys(ITEMS), PROPS: Object.keys(PROPS), has: id => !!ITEMS[id], hasProp: id => !!PROPS[id] };
})(typeof window !== 'undefined' ? window : globalThis);
