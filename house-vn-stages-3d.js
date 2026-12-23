/* ══════════════════════════════════════════════════════════════════════════
   house-vn-stages-3d.js — 3D stages for the backdrops of vn-adapter.js (the visual novel any lesson conversation can
   be watched as), for HouseVN3D (house-vn-3d.js): load it after house-vn-3d.js and it adds them to HouseVN3D.STAGES.

     livingroom (home) · grandmahome · kitchen · bedroom · backyard · clothesshop · warehouse · frontdoor · hallway ·
     rainynight · beach · bus · airport · museum · library · restaurant · hospital · supermarket · cinema · hotel ·
     pharmacy · street · gasstation · trainstation (station)

   Each is built like the built-in cafe, classroom and park: metres, x across, y up, z toward the camera; the back
   wall at z = −3, the people on an arc about z = 1.3 to 3 in front, the camera behind them at about z = 5. Furniture
   stands against the back wall and toward the sides, so it is seen between and beside the people and nobody walks
   through it (people walking on come in from the sides, a little in front of the back wall: that strip is kept
   clear). The 2D pictures' colours and things are kept, so a scene looks like itself in either view.
   A script names the stage for a backdrop of its own with stages3d: { <backdrop name>: 'kitchen' } (or
   { id:'kitchen', evening:true } for the evening light); vn-adapter.js does that itself.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const V = global.HouseVN3D; if (!V || !V.STAGES) { console.warn('house-vn-stages-3d.js: load house-vn-3d.js first.'); return; }
  const S = V.STAGES;

  /* ── pieces ── */
  /* a window (as a picture on the wall): sky, the frame and the bars; `out` is what is seen through it (SVG, in 0…w×100, 0…h×100) */
  const winSvg = (w, h, sky, out) => { const W = w * 100, H = h * 100;
    return `<rect width="${W}" height="${H}" fill="${sky || '#bfe2f2'}"/>${out || ''}<rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#fff" stroke-width="12"/><path d="M${W / 2},0V${H}M0,${H / 2}H${W}" stroke="#fff" stroke-width="8"/>`; };
  const windowOn = (G, K, x, y, z, w, h, sky, out) => K.picture(G, winSvg(w, h, sky, out), w, h, [x, y, z + 0.01]);
  /* a sign: a coloured panel with words */
  const sign = (G, K, x, y, z, w, h, txt, bg, fg, o) => { o = o || {}; const W = w * 100, H = h * 100, fs = o.fs || H * 0.56;
    return K.picture(G, `<rect width="${W}" height="${H}" rx="${o.rx != null ? o.rx : 10}" fill="${bg}"/><text x="${W / 2}" y="${H / 2 + fs * 0.36}" text-anchor="middle" font-family="${o.font || 'Arial, Helvetica, sans-serif'}" font-weight="700" font-size="${fs}" fill="${fg}" letter-spacing="${o.ls || 0}">${txt}</text>`, w, h, [x, y, z + 0.012], { alpha: true, vb: `0 0 ${W} ${H}`, rotY: o.rotY }); };
  const COLS = ['#c0504d', '#4f81bd', '#9bbb59', '#f2c94c', '#8064a2', '#4bacc6', '#d9b38c'];
  /* a row of books (or boxes, tins, bottles) standing on a shelf */
  function row(G, K, x0, x1, y, z, h, d, cols, o) {
    o = o || {}; let x = x0, i = o.seed || 0;
    while (x < x1 - 0.05) { const w = (o.w || 0.07) * (0.8 + ((i * 7) % 5) * 0.1), hh = h * (0.78 + ((i * 3) % 4) * 0.07);
      if (o.round) K.cyl(G, x + w / 2, y, z, y + hh, w / 2, w / 2 * 0.9, cols[i % cols.length], 10, { line: false });
      else K.box(G, x + w / 2, y, z, w * 0.92, hh, d, cols[i % cols.length], { line: false });
      x += w + (o.gap || 0.006); i++; }
  }
  /* shelves against the wall: uprights, boards, and things on each board */
  function shelves(G, K, x, z, w, h, col, boards, fill) {
    K.box(G, x, 0, z - 0.02, w, h, 0.04, col, { line: false });   // the back
    for (const s of [-1, 1]) K.box(G, x + s * (w / 2 - 0.03), 0, z + 0.16, 0.06, h, 0.38, col);
    for (let b = 0; b < boards; b++) { const y = 0.08 + b * (h - 0.1) / boards; K.box(G, x, y, z + 0.16, w, 0.04, 0.38, col, { line: false }); if (fill) fill(x - w / 2 + 0.08, x + w / 2 - 0.08, y + 0.04, z + 0.16, (h - 0.1) / boards - 0.08, b); }
  }
  function plant(G, K, x, z, k) {
    k = k || 1; K.cyl(G, x, 0, z, 0.42 * k, 0.17 * k, 0.24 * k, '#c96a3a', 14);
    for (const a of [-0.55, 0, 0.55]) { const l = K.ball(G, x + a * 0.3 * k, 0.42 * k + 0.36 * k, z, 0.15 * k, '#5e9e57', [1, 2.6, 0.7]); l.rotation.z = -a; }
  }
  function floorLamp(G, K, x, z, shade) {
    K.cyl(G, x, 0, z, 0.03, 0.2, 0.2, '#444444'); K.cyl(G, x, 0.03, z, 1.45, 0.018, 0.018, '#444444', 8, { line: false });
    K.cyl(G, x, 1.4, z, 1.72, 0.26, 0.16, shade || '#f6e7b0', 18);
  }
  function table(G, K, x, z, w, d, h, top, leg) {
    K.box(G, x, h - 0.05, z, w, 0.05, d, top);
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) K.box(G, x + dx * (w / 2 - 0.06), 0, z + dz * (d / 2 - 0.06), 0.05, h - 0.05, 0.05, leg || top, { line: false });
  }
  function chair(G, K, x, z, col, face) {   /* face: +1 its back toward −z (it faces the camera) */
    K.box(G, x, 0.44, z, 0.42, 0.05, 0.42, col);
    for (const dx of [-0.17, 0.17]) for (const dz of [-0.17, 0.17]) K.box(G, x + dx, 0, z + dz, 0.04, 0.44, 0.04, '#5e3a20', { line: false });
    K.box(G, x, 0.49, z - (face || 1) * 0.19, 0.42, 0.5, 0.04, col);
  }
  /* chairs in a row (a waiting room, a gate) */
  function seats(G, K, x0, z, n, col, gap) {
    gap = gap || 0.62; K.box(G, x0 + (n - 1) * gap / 2, 0, z, (n - 1) * gap + 0.5, 0.06, 0.08, '#555c63', { line: false });
    for (let i = 0; i < n; i++) { const x = x0 + i * gap; K.box(G, x, 0.42, z, 0.5, 0.08, 0.46, col); K.box(G, x, 0.5, z - 0.21, 0.5, 0.48, 0.06, col); K.box(G, x, 0, z, 0.06, 0.42, 0.3, '#555c63', { line: false }); }
  }
  /* a counter: its front, the top, the kick at the bottom */
  function counter(G, K, x, z, w, col, top, h) {
    h = h || 1.05; K.box(G, x, 0, z, w, h, 0.7, col); K.box(G, x, h, z, w + 0.08, 0.06, 0.8, top || '#6e4426'); K.box(G, x, 0, z + 0.33, w - 0.06, 0.1, 0.06, top || '#6e4426', { line: false });
  }
  function screen(G, K, x, y, z, w, h, col) {   /* a computer screen on a little stand */
    K.box(G, x, y, z, 0.18, 0.03, 0.14, '#333333', { line: false }); K.box(G, x, y + 0.03, z, 0.04, 0.12, 0.04, '#333333', { line: false });
    K.box(G, x, y + 0.14, z, w, h, 0.04, '#333333'); K.picture(G, `<rect width="100" height="100" fill="${col || '#8fd3f4'}"/>`, w - 0.04, h - 0.04, [x, y + 0.14 + h / 2, z + 0.022], { vb: '0 0 100 100' });
  }
  function tree(G, K, x, z, k, col) {
    k = k || 1; K.cyl(G, x, 0, z, 2.2 * k, 0.2 * k, 0.15 * k, '#6e4426', 10);
    K.ball(G, x, 2.7 * k, z, 1.25 * k, col || '#3f9a4a'); K.ball(G, x - 0.8 * k, 2.2 * k, z + 0.2, 0.8 * k, '#4aa555'); K.ball(G, x + 0.85 * k, 2.3 * k, z - 0.1, 0.85 * k, '#4aa555');
  }
  /* outdoors: the ground, and the sky with hills far behind */
  function outdoors(THREE, G, K, ground, o) {
    o = o || {};
    const g = new THREE.Mesh(new THREE.PlaneGeometry(90, 70), new THREE.MeshLambertMaterial({ color: ground })); g.rotation.x = -Math.PI / 2; g.position.set(0, 0, -25); G.add(g);
    const top = o.top || '#8ec9f0', low = o.low || '#e3f4fb';
    K.picture(G, `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${low}"/></linearGradient></defs><rect width="1600" height="600" fill="url(#s)"/>${o.sun === false ? '' : '<circle cx="1300" cy="140" r="60" fill="#fff3b0"/>'}<ellipse cx="380" cy="150" rx="120" ry="36" fill="#fff"/><ellipse cx="460" cy="130" rx="90" ry="32" fill="#fff"/><ellipse cx="1000" cy="220" rx="100" ry="28" fill="#fff"/>${o.hills === false ? '' : `<path d="M0,600V480Q300,400 600,470T1200,450T1600,470V600Z" fill="${o.hill || '#8fcf72'}"/>`}${o.far || ''}`, 90, 34, [0, 15, -35], { vb: '0 0 1600 600' });
    return g;
  }
  const flat = (THREE, G, col, w, d, x, z, y, o) => { o = o || {}; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial(Object.assign({ color: col }, o.opacity ? { transparent: true, opacity: o.opacity } : {})));
    m.rotation.x = -Math.PI / 2; if (o.rot) m.rotation.z = o.rot; m.position.set(x, y || 0.004, z); G.add(m); return m; };
  const rug = (THREE, G, col, rx, rz, x, z, op) => { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshLambertMaterial({ color: col, transparent: true, opacity: op || 0.6 }));
    m.rotation.x = -Math.PI / 2; m.scale.set(rx, rz, 1); m.position.set(x, 0.005, z); G.add(m); return m; };
  const done = (G, sky, light) => ({ group: G, sky, light });

  /* ── at home ── */
  function livingroom(THREE, K, o) {
    o = o || {};
    const G = K.group(), wall = o.wall || '#ece0cc', sofa = o.sofa || '#5b7fa6';
    const R = K.room(G, { wall, floor: o.floor || '#b98557', planks: 0.3, plankLine: '#7a4a2a', skirting: '#8a5a36', back: 3, h: 5.6 }), zb = R.zb;
    if (o.paper) for (let x = -5.6; x <= 5.6; x += 0.8) K.picture(G, `<rect width="10" height="100" fill="${o.paper}" fill-opacity=".45"/>`, 0.16, 4.2, [x, 2.1, zb + 0.005], { alpha: true, vb: '0 0 10 100' });
    windowOn(G, K, -3.7, 2.2, zb, 2.2, 1.7);
    K.box(G, -3.7, 3.15, zb + 0.08, 2.8, 0.06, 0.06, '#7a4a2a', { line: false });   // the curtain rail and curtains
    for (const s of [-1, 1]) K.box(G, -3.7 + s * 1.25, 1.05, zb + 0.12, 0.34, 2.1, 0.08, o.curtain || '#c0504d');
    K.box(G, -0.9, 2.2, zb + 0.03, 1.2, 0.85, 0.04, '#7a4a2a'); K.picture(G, `<rect width="110" height="75" fill="#fff8ec"/><path d="M10,68L45,30L70,52L88,38L104,68Z" fill="#6aa86a"/><circle cx="82" cy="20" r="9" fill="#f2c94c"/>`, 1.1, 0.75, [-0.9, 2.62, zb + 0.06], { vb: '0 0 110 75' });
    // the sofa, against the back wall
    const sx = 0.6, sz = zb + 0.55;
    K.box(G, sx, 0.15, sz, 2.4, 0.3, 0.85, sofa); K.box(G, sx, 0.45, sz + 0.05, 2.1, 0.16, 0.72, sofa); K.box(G, sx, 0.45, sz - 0.33, 2.4, 0.55, 0.22, sofa);
    for (const s of [-1, 1]) K.box(G, sx + s * 1.13, 0.15, sz, 0.22, 0.6, 0.85, sofa);
    for (const s of [-1, 1]) K.box(G, sx + s * 1.0, 0, sz + 0.3, 0.06, 0.15, 0.06, '#5e3a20', { line: false });
    K.box(G, sx - 0.6, 0.6, sz - 0.12, 0.45, 0.38, 0.12, '#f2c94c');
    // bookcase on the right, a lamp beyond it
    shelves(G, K, 3.4, zb + 0.05, 1.5, 2.1, '#8a5a36', 4, (a, b, y, z, h, k) => row(G, K, a, b, y, z, h * 0.85, 0.24, COLS, { seed: k * 3 }));
    floorLamp(G, K, 4.7, zb + 0.5);
    plant(G, K, -2.0, zb + 0.4, 1);
    rug(THREE, G, o.rug || '#c9a26a', 2.6, 1.2, 0.4, zb + 2.0);
    return done(G, wall);
  }
  S.livingroom = livingroom;
  S.home = (T, K) => livingroom(T, K);
  S.grandmahome = (T, K) => livingroom(T, K, { wall: '#f1e4d8', paper: '#d9b8a8', sofa: '#8c5a7a', curtain: '#6a8f5a', rug: '#b07a6a' });

  S.kitchen = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#e6efe9', floor: '#c9a77c', planks: 0.3, plankLine: '#a8865c', back: 3, h: 5.6 }), zb = R.zb;
    K.picture(G, Array.from({ length: 9 }, (_, i) => `<path d="M0,${i * 10 + 5}H1200" stroke="#cfdcd4" stroke-width="1.2"/>`).join('') + Array.from({ length: 40 }, (_, i) => `<path d="M${i * 30},${(i % 2) * 0}V90" stroke="#cfdcd4" stroke-width="1.2"/>`).join(''), 12, 0.9, [0, 1.55, zb + 0.004], { alpha: true, vb: '0 0 1200 90' });
    // the counter along the back, with cupboards
    counter(G, K, -1.2, zb + 0.38, 6.6, '#f3efe6', '#8a5a36', 0.92);
    for (let i = 0; i < 6; i++) { K.box(G, -4.0 + i * 1.1, 0.48, zb + 0.74, 0.32, 0.04, 0.02, '#b6aa94', { line: false }); }
    // the stove and the sink
    K.box(G, -2.6, 0.98, zb + 0.35, 0.8, 0.04, 0.6, '#555555'); for (const dx of [-0.2, 0.2]) for (const dz of [-0.12, 0.12]) K.cyl(G, -2.6 + dx, 1.02, zb + 0.35 + dz, 1.035, 0.1, 0.1, '#777777', 16, { line: false });
    K.cyl(G, -2.5, 1.04, zb + 0.4, 1.16, 0.13, 0.15, '#9aa5ab', 16);
    K.box(G, 0.2, 0.96, zb + 0.35, 0.8, 0.03, 0.5, '#bbbbbb'); K.tube(G, [0.2, 0.98, zb + 0.12], [0.2, 1.35, zb + 0.12], 0.025, '#999999'); K.tube(G, [0.2, 1.35, zb + 0.12], [0.2, 1.35, zb + 0.32], 0.025, '#999999');
    // wall cupboards, the window between them
    K.box(G, -3.5, 2.0, zb + 0.18, 2.8, 0.8, 0.36, '#f3efe6'); K.box(G, -3.5, 2.0, zb + 0.37, 0.02, 0.8, 0.01, '#c9c2b2', { line: false });
    windowOn(G, K, -0.5, 2.3, zb, 1.8, 1.2);
    K.box(G, 1.4, 2.0, zb + 0.18, 1.2, 0.8, 0.36, '#f3efe6');
    // the fridge on the right
    K.box(G, 3.5, 0, zb + 0.4, 1.0, 2.1, 0.75, '#eef2f4'); K.box(G, 3.5, 1.42, zb + 0.78, 0.98, 0.02, 0.02, '#b9c3c9', { line: false });
    K.box(G, 3.9, 1.6, zb + 0.79, 0.04, 0.35, 0.04, '#9aa5ab', { line: false }); K.box(G, 3.9, 0.7, zb + 0.79, 0.04, 0.45, 0.04, '#9aa5ab', { line: false });
    K.ball(G, 3.2, 1.8, zb + 0.78, 0.05, '#e5484d', [1, 1, 0.4], { line: false }); K.box(G, 3.45, 1.7, zb + 0.78, 0.18, 0.13, 0.01, '#f2c94c', { line: false });
    // fruit and mugs on the counter
    K.ball(G, -1.0, 1.06, zb + 0.4, 0.09, '#e58a3a'); K.ball(G, -0.8, 1.05, zb + 0.45, 0.08, '#e5484d'); K.cyl(G, -1.6, 0.98, zb + 0.4, 1.1, 0.05, 0.05, '#ffffff', 12); K.cyl(G, -1.4, 0.98, zb + 0.45, 1.08, 0.045, 0.045, '#ffffff', 12);
    // a little table and chairs on the left
    table(G, K, -4.4, zb + 2.0, 1.0, 0.8, 0.76, '#8a5a36', '#6e4426'); chair(G, K, -4.4, zb + 1.35, '#8a5a36', 1);
    return done(G, '#e6efe9');
  };

  S.bedroom = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#dce9f5', floor: '#c79a6a', planks: 0.3, plankLine: '#a77a4a', skirting: '#8a5a36', back: 3, h: 5.6 }), zb = R.zb;
    windowOn(G, K, 0.4, 2.3, zb, 1.9, 1.4); K.box(G, 0.4, 3.1, zb + 0.08, 2.3, 0.06, 0.06, '#7a4a2a', { line: false });
    K.picture(G, `<rect width="100" height="130" fill="#ffd166"/><path d="M20,105L50,30L80,105Z" fill="#e5484d"/><circle cx="50" cy="25" r="12" fill="#118ab2"/>`, 0.8, 1.04, [-1.6, 2.4, zb + 0.01], { vb: '0 0 100 130', rotY: 0 });
    K.picture(G, `<rect width="140" height="100" fill="#8ecae6"/><path d="M15,85Q70,20 125,85" fill="none" stroke="#fff" stroke-width="9"/>`, 1.0, 0.72, [2.2, 2.5, zb + 0.01], { vb: '0 0 140 100' });
    // the bed on the left, its head to the wall
    const bx = -3.6, bz = zb + 1.15;
    K.box(G, bx, 0, bz, 1.4, 0.3, 2.1, '#8a5a36'); K.box(G, bx, 0.3, bz, 1.32, 0.2, 2.02, '#f5f5f5'); K.box(G, bx, 0.5, bz + 0.25, 1.36, 0.08, 1.5, '#118ab2');
    K.box(G, bx, 0, zb + 0.06, 1.5, 1.0, 0.1, '#8a5a36'); K.box(G, bx - 0.3, 0.5, zb + 0.35, 0.5, 0.14, 0.32, '#ffffff'); K.box(G, bx + 0.3, 0.5, zb + 0.35, 0.5, 0.14, 0.32, '#ffffff');
    // the desk on the right, with a lamp and books, a chair
    table(G, K, 3.2, zb + 0.5, 1.5, 0.7, 0.76, '#8a5a36', '#6e4426');
    K.box(G, 2.8, 0.76, zb + 0.45, 0.4, 0.12, 0.28, '#e5484d'); K.box(G, 2.8, 0.88, zb + 0.45, 0.36, 0.05, 0.26, '#06d6a0');
    K.cyl(G, 3.7, 0.76, zb + 0.4, 0.78, 0.09, 0.09, '#333333'); K.tube(G, [3.7, 0.78, zb + 0.4], [3.6, 1.15, zb + 0.4], 0.015, '#333333'); K.cyl(G, 3.55, 1.05, zb + 0.45, 1.17, 0.12, 0.05, '#ffd166', 14);
    chair(G, K, 3.2, zb + 1.1, '#ef476f', -1);
    // a toy box and a ball
    K.box(G, 4.7, 0, zb + 0.6, 0.7, 0.5, 0.5, '#ef476f'); K.ball(G, 4.5, 0.62, zb + 0.6, 0.13, '#ffd166');
    rug(THREE, G, '#ffd166', 1.9, 0.9, 0.2, zb + 2.3, 0.45);
    return done(G, '#dce9f5');
  };

  S.hallway = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#e4d6c0', floor: '#a9784c', planks: 0.3, plankLine: '#8a5e38', skirting: '#6e4426', back: 3, h: 5.6 }), zb = R.zb;
    // the front door in the middle of the back wall
    K.box(G, 0, 0, zb + 0.04, 1.3, 2.35, 0.08, '#7a4a2a'); K.box(G, 0, 0, zb + 0.08, 1.1, 2.25, 0.06, '#9c6b45');
    K.picture(G, `<rect width="100" height="70" rx="6" fill="#28406a"/><circle cx="20" cy="20" r="2" fill="#fff"/><circle cx="70" cy="35" r="1.5" fill="#fff"/><circle cx="85" cy="15" r="2" fill="#fff"/>`, 0.7, 0.48, [0, 1.85, zb + 0.115], { vb: '0 0 100 70' });
    K.ball(G, 0.42, 1.05, zb + 0.13, 0.05, '#f2c94c');
    // a coat stand on the left with coats
    K.cyl(G, -2.6, 0, zb + 0.5, 0.04, 0.25, 0.25, '#5e3a20'); K.cyl(G, -2.6, 0.04, zb + 0.5, 1.85, 0.03, 0.03, '#5e3a20', 8);
    K.box(G, -2.75, 0.9, zb + 0.5, 0.36, 0.9, 0.2, '#2f5d8c'); K.box(G, -2.45, 0.8, zb + 0.55, 0.32, 0.95, 0.2, '#c0504d');
    // the side table, a lamp, a mirror over it
    table(G, K, 2.8, zb + 0.35, 1.4, 0.45, 0.85, '#6e4426', '#5e3a20');
    K.cyl(G, 3.2, 0.85, zb + 0.35, 0.88, 0.09, 0.09, '#444444'); K.cyl(G, 3.2, 0.88, zb + 0.35, 1.25, 0.02, 0.02, '#444444', 8, { line: false }); K.cyl(G, 3.2, 1.2, zb + 0.35, 1.45, 0.2, 0.12, '#f6e7b0', 16);
    K.box(G, 2.5, 0.85, zb + 0.35, 0.36, 0.12, 0.25, '#dddddd');
    K.picture(G, `<rect x="4" y="4" width="92" height="132" rx="46" fill="#cfe0ea" stroke="#b39466" stroke-width="7"/>`, 0.9, 1.3, [2.8, 1.95, zb + 0.01], { alpha: true, vb: '0 0 100 140' });
    // a suitcase by the door
    K.box(G, -1.3, 0.05, zb + 0.6, 0.6, 0.72, 0.28, '#c0504d'); K.tube(G, [-1.45, 0.77, zb + 0.6], [-1.15, 0.77, zb + 0.6], 0.02, '#333333'); K.cyl(G, -1.55, 0, zb + 0.6, 0.06, 0.04, 0.04, '#333333', 8); K.cyl(G, -1.05, 0, zb + 0.6, 0.06, 0.04, 0.04, '#333333', 8);
    flat(THREE, G, '#7a3b3b', 1.4, 3.8, 0, zb + 2.6, 0.005, { opacity: 0.55 });
    return done(G, '#e4d6c0');
  };

  S.rainynight = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#c9bda8', floor: '#9c6f48', planks: 0.3, plankLine: '#7d5634', skirting: '#6e4426', back: 3, h: 5.6 }), zb = R.zb;
    const city = [[20, 120, 70, 160], [100, 80, 60, 200], [170, 140, 80, 140], [380, 100, 70, 180], [460, 60, 60, 220], [530, 130, 90, 150]].map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#2e4470"/>`).join('')
      + [[35, 140], [55, 180], [115, 100], [130, 150], [190, 160], [395, 120], [410, 170], [475, 80], [490, 130], [550, 150], [580, 190]].map(([x, y]) => `<rect x="${x}" y="${y}" width="10" height="12" fill="#ffd166" fill-opacity=".8"/>`).join('')
      + Array.from({ length: 34 }, (_, i) => `<path d="M${15 + (i * 53) % 640},${15 + (i * 97) % 280}l-8,26" stroke="#a8c4e8" stroke-width="3" stroke-opacity=".7"/>`).join('');
    windowOn(G, K, 0, 2.15, zb, 6.6, 3.0, '#1f2d4a', city);
    floorLamp(G, K, 4.3, zb + 0.6);
    K.box(G, -3.9, 0, zb + 0.6, 2.0, 0.42, 0.85, '#8064a2'); K.box(G, -3.9, 0.42, zb + 0.24, 2.0, 0.5, 0.2, '#8064a2'); for (const s of [-1, 1]) K.box(G, -3.9 + s * 0.95, 0, zb + 0.6, 0.2, 0.62, 0.85, '#8064a2');
    K.box(G, -3.6, 0.42, zb + 0.5, 0.5, 0.06, 0.5, '#6e5390', { line: false });
    return done(G, '#1a2235', { hemi: 1.35, sun: 0.6, color: '#c8d0ff' });
  };

  /* ── outdoors ── */
  S.backyard = function (THREE, K) {
    const G = K.group(); outdoors(THREE, G, K, '#7cbf6a');
    // a wooden fence along the back
    for (let x = -9; x <= 9; x += 0.5) { K.box(G, x, 0, -3.1, 0.42, 1.4 + ((x * 2) % 2 ? 0.06 : 0), 0.05, '#e8d6b8'); }
    K.box(G, 0, 0.95, -3.05, 18.5, 0.1, 0.04, '#d2bd98', { line: false }); K.box(G, 0, 0.35, -3.05, 18.5, 0.1, 0.04, '#d2bd98', { line: false });
    tree(G, K, -5.2, -4.5, 1.2); tree(G, K, 5.8, -5.5, 1.1); tree(G, K, -10, -12, 1.4); tree(G, K, 9, -13, 1.3);
    // bunting across, from tree to tree
    const n = 15; for (let i = 0; i <= n; i++) { const t = i / n, x = -5 + 10 * t, y = 3.0 - Math.sin(t * Math.PI) * 0.45; K.ball(G, x, y - 0.12, -3.6, 0.08, ['#ffd166', '#ef476f', '#06d6a0', '#118ab2'][i % 4], [1, 1.3, 0.4], { line: false }); }
    for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n; K.tube(G, [-5 + 10 * t0, 3.0 - Math.sin(t0 * Math.PI) * 0.45, -3.6], [-5 + 10 * t1, 3.0 - Math.sin(t1 * Math.PI) * 0.45, -3.6], 0.008, '#555555', { line: false }); }
    // the picnic table on the right, the barbecue on the left
    table(G, K, 3.7, -1.6, 1.8, 0.8, 0.76, '#8a5a36', '#6e4426'); for (const dz of [-0.62, 0.62]) K.box(G, 3.7, 0.42, -1.6 + dz, 1.8, 0.05, 0.3, '#8a5a36');
    K.box(G, 3.3, 0.76, -1.6, 0.35, 0.12, 0.25, '#e5484d'); K.cyl(G, 3.9, 0.76, -1.6, 0.9, 0.06, 0.06, '#ffffff', 12);
    K.cyl(G, -3.6, 0.75, -1.8, 1.0, 0.45, 0.5, '#333333', 20); K.cyl(G, -3.6, 1.0, -1.8, 1.02, 0.5, 0.5, '#555555', 20, { line: false });
    for (const a of [0, 2.1, 4.2]) K.tube(G, [-3.6 + Math.cos(a) * 0.3, 0.8, -1.8 + Math.sin(a) * 0.3], [-3.6 + Math.cos(a) * 0.55, 0, -1.8 + Math.sin(a) * 0.55], 0.025, '#333333');
    for (const dx of [-0.15, 0.15]) K.box(G, -3.6 + dx, 1.02, -1.8, 0.22, 0.05, 0.08, '#c0504d', { line: false });
    return done(G, '#bfe3f7');
  };

  S.frontdoor = function (THREE, K) {
    const G = K.group(); outdoors(THREE, G, K, '#86c06f', { top: '#9fd0f2', low: '#f6e9d0' });
    // the house front: walls, the roof, windows, the door, steps
    const z = -3.2;
    K.box(G, 0, 0, z, 11, 3.2, 0.3, '#f1e3c6');
    K.picture(G, Array.from({ length: 11 }, (_, i) => `<path d="M0,${i * 9 + 4}H1100" stroke="#ddcaa5" stroke-width="1.6"/>`).join(''), 11, 3.2, [0, 1.6, z + 0.16], { alpha: true, vb: '0 0 1100 100' });
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 6.4, 2.2, 4, 1), new THREE.MeshLambertMaterial({ color: '#a14a3b' })); roof.rotation.y = Math.PI / 4; roof.scale.set(1.25, 1, 0.35); roof.position.set(0, 4.3, z - 0.2); G.add(roof);
    for (const x of [-3.4, 3.4]) windowOn(G, K, x, 1.9, z + 0.15, 1.8, 1.3);
    K.box(G, 0, 0.3, z + 0.17, 1.3, 2.4, 0.06, '#2f5d8c'); K.box(G, 0, 2.7, z + 0.17, 1.5, 0.12, 0.1, '#ffffff'); K.ball(G, 0.45, 1.4, z + 0.24, 0.05, '#f2c94c');
    for (const s of [-1, 1]) K.picture(G, `<rect width="100" height="70" rx="4" fill="#3d72a8"/>`, 0.5, 0.75, [s * 0.27, s > 0 ? 0.95 : 0.95, z + 0.205], { vb: '0 0 100 70' });
    K.box(G, 0, 0, z + 0.5, 1.9, 0.15, 0.7, '#bbbbbb'); K.box(G, 0, 0.15, z + 0.4, 1.6, 0.15, 0.5, '#aaaaaa');
    K.box(G, -1.0, 2.4, z + 0.22, 0.14, 0.22, 0.14, '#f6e7b0');
    for (const x of [-4.5, -1.9, 1.9, 4.5]) K.ball(G, x, 0.25, z + 0.55, 0.7, '#5e9e57', [1, 0.6, 0.6]);
    flat(THREE, G, '#d8cbb3', 1.6, 6, 0, z + 3.6, 0.006);
    // the mailbox on the right
    K.box(G, 4.6, 0, -1.6, 0.1, 1.0, 0.1, '#8a5a36'); K.box(G, 4.6, 1.0, -1.6, 0.5, 0.32, 0.36, '#e5484d'); sign(G, K, 4.6, 1.16, -1.42, 0.42, 0.16, 'MAIL', '#e5484d', '#ffffff', { rx: 0 });
    return done(G, '#bfe3f7');
  };

  S.beach = function (THREE, K) {
    const G = K.group();
    outdoors(THREE, G, K, '#f2d79b', { top: '#5fb8f0', low: '#c9ecfb', hills: false });
    flat(THREE, G, '#2a9bd8', 90, 40, 0, -26, 0.01); flat(THREE, G, '#8fd3f4', 90, 0.5, 0, -6.1, 0.012); flat(THREE, G, '#ffffff', 90, 0.25, 0, -5.8, 0.013, { opacity: 0.8 });
    // the umbrella, a towel, a ball, a palm tree
    K.cyl(G, -3.2, 0, -1.8, 2.3, 0.03, 0.03, '#8a5a36', 8); K.cyl(G, -3.2, 2.1, -1.8, 2.55, 1.2, 0.02, '#ef476f', 16);
    K.box(G, -3.0, 0, -0.9, 0.9, 0.02, 1.8, '#118ab2', { line: false }); K.ball(G, 3.5, 0.22, -0.8, 0.22, '#ffd166');
    K.box(G, 2.5, 0, -2.0, 0.5, 0.03, 0.5, '#e5484d', { line: false });
    const px = 4.6, pz = -3.4; for (let i = 0; i < 8; i++) { const t = i / 8; K.cyl(G, px + Math.sin(t * 1.2) * 0.4, t * 3.2, pz, (t + 1 / 8) * 3.2, 0.16 - t * 0.05, 0.15 - t * 0.05, '#8a5a36', 10, { line: false }); }
    for (const a of [0, 1.2, 2.4, 3.6, 4.8]) { const l = K.ball(G, px + 0.45 + Math.cos(a) * 0.7, 3.25, pz + Math.sin(a) * 0.7, 0.18, '#3d8b4a', [5, 0.5, 1.4]); l.rotation.y = -a; l.rotation.z = -0.25; }
    return done(G, '#9fd6f5');
  };

  S.street = function (THREE, K) {
    const G = K.group(); outdoors(THREE, G, K, '#cfc8bc', { top: '#9fd0f2', low: '#e6f4fb', hills: false });
    const z = -3.2;
    const shop = (x, w, wall, awn, name) => {
      K.box(G, x, 0, z - 0.2, w, 4.0, 0.4, wall);
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) windowOn(G, K, x - w / 2 + 0.5 + c * (w - 1) / 2, 2.75 + r * 0.8 - 0.4 + r * 0.2, z, (w - 1.4) / 3, 0.55);
      const a = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.9), new THREE.MeshLambertMaterial({ color: awn })); a.position.set(x, 2.05, z + 0.35); a.rotation.x = 0.35; G.add(a);
      sign(G, K, x, 2.35, z + 0.01, w * 0.7, 0.32, name, awn, '#ffffff', { rx: 4 });
      K.picture(G, `<rect width="100" height="100" fill="#9fd0ef"/><rect x="40" y="10" width="20" height="90" fill="#6b4a2a"/>`, w - 0.6, 1.6, [x, 0.85, z + 0.01], { vb: '0 0 100 100' });
    };
    shop(-4.6, 3.6, '#e8c39e', '#c0504d', 'BAKERY'); shop(-1.0, 3.4, '#b8d4c0', '#2f8f4a', 'BOOKS'); shop(4.6, 3.8, '#d8c6e6', '#6a4fa0', 'CAFÉ');
    K.box(G, 1.75, 0, z - 0.3, 2.0, 0.9, 0.2, '#d9d2c4'); tree(G, K, 1.75, z - 0.8, 0.9);
    // the kerb and the road in front of the camera, the signpost
    flat(THREE, G, '#9a9184', 90, 0.15, 0, 4.0, 0.012);
    K.cyl(G, 2.6, 0, -1.6, 3.0, 0.05, 0.05, '#555555', 10);
    const arrow = (y, dir, txt, col) => sign(G, K, 2.6 + dir * 0.55, y, -1.6 + 0.06, 1.05, 0.3, txt + (dir > 0 ? ' →' : ''), col, '#ffffff', { rx: 3, fs: 16 });
    arrow(2.7, 1, 'MUSEUM', '#2f6db0'); arrow(2.3, -1, '← PARK', '#2f8f4a'); arrow(1.9, 1, 'HOTEL', '#c0504d');
    K.cyl(G, -2.9, 0, -1.8, 3.4, 0.05, 0.05, '#333333', 10); K.tube(G, [-2.9, 3.4, -1.8], [-2.5, 3.5, -1.8], 0.04, '#333333'); K.ball(G, -2.45, 3.4, -1.8, 0.14, '#fff6c4', [1, 0.6, 1]);
    return done(G, '#bfe3f7');
  };

  S.gasstation = function (THREE, K) {
    const G = K.group(); outdoors(THREE, G, K, '#8a8f94', { hill: '#a7c4a0' });
    flat(THREE, G, '#f5c518', 90, 0.12, 0, 0.6, 0.012);
    // the canopy over the pumps
    const cz = -2.0;
    for (const x of [-4.6, -0.4]) K.box(G, x, 0, cz, 0.2, 3.1, 0.2, '#dddddd');
    K.box(G, -2.5, 3.1, cz, 5.2, 0.45, 2.2, '#e5484d'); sign(G, K, -2.5, 3.33, cz + 1.11, 4.2, 0.4, '⛽ GAS STATION', '#e5484d', '#ffffff', { rx: 0 });
    for (const x of [-3.4, -1.6]) { K.box(G, x, 0, cz, 0.7, 0.12, 0.6, '#aaaaaa'); K.box(G, x, 0.12, cz, 0.5, 1.4, 0.4, '#2f6db0'); K.picture(G, `<rect width="100" height="60" rx="6" fill="#cfe6f2"/>`, 0.36, 0.22, [x, 1.25, cz + 0.205], { vb: '0 0 100 60' }); K.tube(G, [x + 0.25, 1.0, cz + 0.1], [x + 0.4, 0.6, cz + 0.25], 0.025, '#333333'); }
    // the shop
    K.box(G, 3.9, 0, -3.3, 4.4, 2.6, 1.4, '#f3efe6'); K.box(G, 3.9, 2.6, -3.3, 4.5, 0.4, 1.5, '#e5484d'); sign(G, K, 3.9, 2.8, -2.54, 3.4, 0.34, 'SHOP · 24h', '#e5484d', '#ffffff', { rx: 0 });
    windowOn(G, K, 3.1, 1.4, -2.59, 1.8, 1.1); K.box(G, 4.9, 0, -2.58, 0.9, 1.9, 0.04, '#6b8fa8');
    // the delivery van, at the back on the left
    const vx = -6.4, vz = -4.4;
    K.box(G, vx, 0.35, vz, 3.0, 1.5, 1.6, '#f6f1e6'); K.box(G, vx + 1.85, 0.35, vz, 0.8, 1.0, 1.6, '#f6f1e6'); K.picture(G, `<rect width="100" height="100" fill="#9fd0ef"/>`, 0.5, 0.45, [vx + 2.255, 1.05, vz], { vb: '0 0 100 100', rotY: Math.PI / 2 });
    sign(G, K, vx, 1.15, vz + 0.81, 2.4, 0.34, '📦 DELIVERY', '#8a5a1a', '#ffffff', { rx: 0 });
    for (const dx of [-0.9, 1.6]) for (const dz of [-0.8, 0.8]) { const w = K.cyl(G, vx + dx, 0, vz + dz, 0.16, 0.34, 0.34, '#333333', 18); w.rotation.x = Math.PI / 2; w.position.y = 0.34; }
    return done(G, '#bfe3f7');
  };

  /* ── in town ── */
  S.clothesshop = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#f6eef0', floor: '#e9e2dc', tiles: 0.6, plankLine: '#bcb3aa', skirting: '#b9a9a0', back: 3, h: 5.6 }), zb = R.zb;
    K.box(G, 0, 3.6, zb + 0.06, 12, 0.6, 0.1, '#c45a7a', { line: false }); sign(G, K, 0, 3.9, zb + 0.12, 5, 0.5, 'CLOTHES · SHOES', '#c45a7a', '#ffffff', { ls: 8 });
    // the clothes rail on the left, with things hanging
    K.cyl(G, -4.7, 0, zb + 0.9, 1.75, 0.03, 0.03, '#777777', 8); K.cyl(G, -2.2, 0, zb + 0.9, 1.75, 0.03, 0.03, '#777777', 8); K.tube(G, [-4.7, 1.75, zb + 0.9], [-2.2, 1.75, zb + 0.9], 0.025, '#777777');
    ['#2b2b2e', '#3b82f6', '#22a55b', '#92562c', '#e5484d', '#f2c94c'].forEach((c, i) => { const x = -4.45 + i * 0.4; K.tube(G, [x, 1.75, zb + 0.9], [x, 1.68, zb + 0.9], 0.008, '#888888', { line: false }); K.box(G, x, 0.95, zb + 0.9, 0.08, 0.72, 0.5, c); });
    // the mirror, the SALE stand
    K.picture(G, `<rect x="4" y="4" width="92" height="152" rx="46" fill="#dfe9ef" stroke="#c9b26a" stroke-width="6"/><path d="M25,50L45,30M25,70L60,35" stroke="#fff" stroke-width="5" stroke-opacity=".7"/>`, 1.1, 1.76, [-0.9, 1.6, zb + 0.01], { alpha: true, vb: '0 0 100 160' });
    K.box(G, 0.6, 0, zb + 0.5, 0.6, 1.0, 0.4, '#c45a7a'); sign(G, K, 0.6, 0.7, zb + 0.71, 0.5, 0.2, 'SALE', '#c45a7a', '#ffffff', { rx: 0 }); sign(G, K, 0.6, 0.45, zb + 0.71, 0.5, 0.18, '−30%', '#c45a7a', '#ffffff', { rx: 0, fs: 13 });
    // shelves of shoes and folded clothes on the right
    shelves(G, K, 3.6, zb + 0.05, 3.0, 2.2, '#ffffff', 4, (a, b, y, z, h, k) => { for (let x = a + 0.1; x < b - 0.1; x += 0.42) K.box(G, x, y, z, 0.3, k < 2 ? 0.12 : 0.16, 0.24, ['#ffffff', '#92562c', '#22a55b', '#e5484d', '#f472b6', '#2b2b2e', '#f5c518', '#3b82f6'][(Math.round(x * 10) + k * 3) % 8], { line: false }); });
    return done(G, '#f6eef0');
  };

  S.warehouse = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#d7dade', floor: '#a9adb1', back: 3, h: 5.6 }), zb = R.zb;
    K.picture(G, Array.from({ length: 24 }, (_, i) => `<path d="M${i * 50},0V420" stroke="#c6cace" stroke-width="5"/>`).join(''), 12, 4.2, [0, 2.1, zb + 0.004], { alpha: true, vb: '0 0 1200 420' });
    flat(THREE, G, '#f5c518', 12, 0.1, 0, zb + 2.0, 0.008);
    const box = (x, y, z, w, h, d) => { K.box(G, x, y, z, w, h, d, '#c9965a'); K.box(G, x, y + h - 0.002, z, 0.12, 0.004, d + 0.002, '#e0b47a', { line: false }); };
    const rack = x => { for (const dx of [-1.3, 1.3]) K.box(G, x + dx, 0, zb + 0.4, 0.1, 3.2, 0.7, '#2f6db0'); for (const y of [0.9, 1.9, 2.9]) K.box(G, x, y, zb + 0.4, 2.7, 0.08, 0.7, '#f0a030');
      [[-0.8, 0.98, 0.7, 0.55], [0, 0.98, 0.6, 0.45], [0.8, 0.98, 0.55, 0.6], [-0.7, 1.98, 0.9, 0.55], [0.5, 1.98, 0.7, 0.5], [-0.5, 2.98, 0.8, 0.5], [0.6, 2.98, 0.5, 0.45], [-0.6, 0, 0.8, 0.6], [0.6, 0, 0.9, 0.7]].forEach(([dx, y, w, h]) => box(x + dx, y, zb + 0.4, w, h, 0.55)); };
    rack(-4.0); rack(4.0);
    // the big door in the middle, with the company's name
    K.box(G, 0, 0, zb + 0.03, 3.6, 3.0, 0.06, '#9aa0a6'); K.picture(G, Array.from({ length: 12 }, (_, i) => `<path d="M0,${i * 25 + 12}H360" stroke="#868c92" stroke-width="5"/>`).join(''), 3.6, 3.0, [0, 1.5, zb + 0.065], { alpha: true, vb: '0 0 360 300' });
    K.box(G, 0, 3.0, zb + 0.05, 3.7, 0.14, 0.12, '#5f6368'); sign(G, K, 0, 3.45, zb + 0.01, 2.2, 0.45, 'FreshBox', '#d7dade', '#2f8f4a');
    // a pallet with boxes
    K.box(G, -1.6, 0, zb + 1.2, 1.2, 0.14, 1.0, '#b08a5a'); box(-1.8, 0.14, zb + 1.2, 0.6, 0.5, 0.6); box(-1.25, 0.14, zb + 1.1, 0.45, 0.4, 0.45); box(-1.7, 0.64, zb + 1.2, 0.45, 0.35, 0.45);
    for (const x of [-3, 0, 3]) { K.tube(G, [x, 4.2, zb + 1.5], [x, 3.6, zb + 1.5], 0.01, '#555555', { line: false }); K.cyl(G, x, 3.4, zb + 1.5, 3.6, 0.35, 0.12, '#444444', 16); }
    return done(G, '#d7dade');
  };

  S.bus = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#e9eef2', floor: '#7f8b93', back: 3, h: 3 }), zb = R.zb;
    flat(THREE, G, '#cfd8de', 12, 9, 0, 1.5, 3.0).rotation.x = Math.PI / 2;   // the ceiling
    K.box(G, 0, 2.6, zb + 0.06, 12, 0.4, 0.12, '#cfd8de', { line: false });
    const out = `<g fill="#c5d6e0"><rect x="20" y="90" width="50" height="80"/><rect x="90" y="60" width="40" height="110"/><rect x="150" y="100" width="70" height="70"/></g>`;
    for (const x of [-4.4, -1.5, 1.5, 4.4]) K.picture(G, `<rect width="240" height="160" rx="16" fill="#9fd0ef" stroke="#7d8a94" stroke-width="10"/>${out}`, 2.4, 1.5, [x, 1.85, zb + 0.01], { vb: '0 0 240 160' });
    K.box(G, 0, 0, zb + 0.04, 12, 1.0, 0.08, '#d2dae0', { line: false });
    // the seats along the back, the yellow poles, the rail with loops
    for (const x of [-4.4, -1.5, 1.5, 4.4]) { K.box(G, x, 0.4, zb + 0.45, 1.2, 0.14, 0.55, '#2f6db0'); K.box(G, x, 0.54, zb + 0.18, 1.2, 0.6, 0.14, '#285d96'); K.box(G, x, 0, zb + 0.45, 0.9, 0.4, 0.4, '#555555', { line: false }); }
    for (const x of [-3.0, 0, 3.0]) K.cyl(G, x, 0, zb + 0.9, 2.8, 0.035, 0.035, '#f5c518', 10);
    K.tube(G, [-6, 2.45, zb + 1.3], [6, 2.45, zb + 1.3], 0.025, '#9aa5ab');
    for (const x of [-4.5, -3.5, -1.0, 1.0, 3.5, 4.5]) { K.tube(G, [x, 2.45, zb + 1.3], [x, 2.25, zb + 1.3], 0.01, '#9aa5ab', { line: false }); const r = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 16), new THREE.MeshLambertMaterial({ color: '#f5c518' })); r.position.set(x, 2.17, zb + 1.3); G.add(r); }
    return done(G, '#e9eef2');
  };

  S.trainstation = function (THREE, K) {
    const G = K.group();
    flat(THREE, G, '#b9c1c6', 40, 13, 0, 3.3, 0.0); flat(THREE, G, '#f5c518', 40, 0.2, 0, -2.95, 0.006); flat(THREE, G, '#5f6870', 40, 4, 0, -5.0, -0.9);
    for (let x = -18; x < 18; x += 1.2) flat(THREE, G, '#a5aeb4', 0.02, 13, x, 3.3, 0.003);
    K.box(G, 0, -0.9, -3.3, 40, 0.9, 0.25, '#7d8a94', { line: false });
    // the train waiting behind the platform edge
    const car = x => { K.box(G, x, -0.5, -4.6, 7.4, 3.2, 2.4, '#d94b3d'); K.box(G, x, 2.5, -4.6, 7.4, 0.3, 2.4, '#b93a2e'); K.box(G, x, 0.2, -3.39, 7.4, 0.2, 0.02, '#f2f2f2', { line: false });
      for (const dx of [-2.9, -1.6, 1.6, 2.9]) K.picture(G, `<rect width="100" height="80" rx="8" fill="#bfe2f2" stroke="#7d2a22" stroke-width="6"/>`, 1.0, 0.8, [x + dx, 1.5, -3.39], { vb: '0 0 100 80' });
      K.box(G, x, -0.5, -3.39, 1.2, 2.7, 0.03, '#b93a2e'); K.picture(G, `<rect width="100" height="100" fill="#bfe2f2"/><path d="M50,0V100" stroke="#7d2a22" stroke-width="8"/>`, 0.8, 0.7, [x, 1.5, -3.36], { vb: '0 0 100 100' }); };
    car(-7.7); car(0); car(7.7);
    // the canopy, the clock, the platform sign, a bench
    K.box(G, 0, 3.9, -1.5, 30, 0.12, 6.0, '#c4ced5', { line: false });
    for (const x of [-6, 6]) K.cyl(G, x, 0, -2.3, 3.9, 0.08, 0.08, '#9aa5ab', 12);
    sign(G, K, 0, 3.2, -2.4, 3.2, 0.5, 'PLATFORM 2', '#1e4d8c', '#ffffff'); for (const x of [-1.2, 1.2]) K.tube(G, [x, 3.45, -2.42], [x, 3.9, -2.42], 0.015, '#5f6870', { line: false });
    K.cyl(G, 3.5, 3.0, -2.4, 3.05, 0.3, 0.3, '#333333', 24).rotation.x = Math.PI / 2;
    K.picture(G, `<circle cx="50" cy="50" r="46" fill="#fff" stroke="#333" stroke-width="7"/><path d="M50,50V20M50,50L70,60" stroke="#222" stroke-width="6" stroke-linecap="round"/>`, 0.56, 0.56, [3.5, 3.0, -2.36], { alpha: true, vb: '0 0 100 100' });
    K.tube(G, [3.5, 3.3, -2.4], [3.5, 3.9, -2.4], 0.015, '#5f6870', { line: false });
    K.box(G, -4.2, 0.42, -2.2, 1.6, 0.06, 0.45, '#6e4426'); K.box(G, -4.2, 0.62, -2.42, 1.6, 0.36, 0.05, '#6e4426'); for (const dx of [-0.7, 0.7]) K.box(G, -4.2 + dx, 0, -2.2, 0.06, 0.42, 0.4, '#444444', { line: false });
    return done(G, '#dfe6ea');
  };

  S.airport = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#e8edf1', floor: '#d4dadf', tiles: 0.6, plankLine: '#c2c9ce', back: 3, h: 5.6 }), zb = R.zb;
    // the big window with a plane outside
    K.picture(G, `<rect width="700" height="300" fill="#bfe2f2"/><rect y="230" width="700" height="70" fill="#9fb9a0"/><g transform="translate(300 130) rotate(-12)"><path d="M-120,0Q-130,-14 -100,-14H110Q140,-10 150,0Q140,10 110,14H-100Q-130,14 -120,0Z" fill="#fff"/><path d="M-10,-12L-60,-70H-30L40,-12ZM-10,12L-60,70H-30L40,12ZM-100,-12L-125,-40H-108L-80,-12Z" fill="#dfe6ea"/></g>${[175, 350, 525].map(x => `<path d="M${x},0V300" stroke="#9aa5ab" stroke-width="8"/>`).join('')}<rect x="4" y="4" width="692" height="292" fill="none" stroke="#9aa5ab" stroke-width="10"/>`, 6.4, 2.75, [-2.6, 2.1, zb + 0.01], { vb: '0 0 700 300' });
    // the departures board
    K.picture(G, `<rect width="440" height="210" rx="10" fill="#1e2a36"/><text x="20" y="40" font-family="monospace" font-size="28" fill="#f5c518">DEPARTURES</text>${[['MADRID', '10', '09:40'], ['TOKYO', '12', '10:15'], ['LIMA', '7', '11:00'], ['ROME', '3', '11:30']].map(([c, g, t], i) => `<text x="20" y="${85 + i * 34}" font-family="monospace" font-size="24" fill="#e8f0f6">${c}</text><text x="260" y="${85 + i * 34}" font-family="monospace" font-size="24" fill="#8fd3f4">${g}</text><text x="330" y="${85 + i * 34}" font-family="monospace" font-size="24" fill="#e8f0f6">${t}</text>`).join('')}`, 2.6, 1.24, [3.0, 2.75, zb + 0.02], { vb: '0 0 440 210' });
    sign(G, K, 3.0, 1.85, zb + 0.02, 1.4, 0.32, 'GATES →', '#f5c518', '#1e2a36', { fs: 20 });
    // the check-in desk, a bag on the belt; seats on the left
    counter(G, K, 3.0, zb + 0.9, 3.0, '#9aa5ab', '#4b5a66', 1.0); screen(G, K, 2.4, 1.06, zb + 0.75, 0.45, 0.3, '#2b3a46'); K.box(G, 3.8, 1.06, zb + 0.95, 0.6, 0.35, 0.3, '#2f6db0');
    seats(G, K, -4.6, zb + 1.3, 4, '#4bacc6');
    return done(G, '#e8edf1');
  };

  S.museum = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#efe6d6', floor: '#cfc2ab', tiles: 0.7, plankLine: '#bcae95', skirting: '#a8957a', back: 3, h: 5.6 }), zb = R.zb;
    const painting = (x, y, w, h, inner) => { K.box(G, x, y - h / 2 - 0.1, zb + 0.03, w + 0.2, h + 0.2, 0.06, '#c9a042'); K.picture(G, inner, w, h, [x, y, zb + 0.065], { vb: `0 0 ${w * 100} ${h * 100}` }); };
    painting(-4.3, 2.2, 1.6, 1.15, `<rect width="160" height="115" fill="#f4ead6"/><rect y="70" width="160" height="45" fill="#6aa86a"/><circle cx="120" cy="30" r="16" fill="#f2c94c"/><path d="M0,70Q50,35 100,70" fill="#4f8a5a"/>`);
    painting(-2.0, 2.3, 1.3, 1.6, `<rect width="130" height="160" fill="#1f2d4a"/><circle cx="65" cy="55" r="24" fill="#f6e7b0"/><path d="M0,125Q65,95 130,125V160H0Z" fill="#2e4470"/>`);
    for (const x of [-0.5]) { K.cyl(G, x, 0, zb + 0.4, 3.9, 0.24, 0.24, '#e8dcc6', 20); K.box(G, x, 0, zb + 0.4, 0.66, 0.15, 0.66, '#e8dcc6'); K.box(G, x, 3.9, zb + 0.4, 0.66, 0.15, 0.66, '#e8dcc6'); }
    // the dinosaur on its platform on the right
    const dx = 3.2, dz = zb + 1.0;
    K.box(G, dx, 0, dz, 3.8, 0.4, 1.4, '#d8ccb6');
    const bone = (a, b, r) => K.tube(G, [dx + a[0], a[1], dz + (a[2] || 0)], [dx + b[0], b[1], dz + (b[2] || 0)], r || 0.05, '#f6f1e6');
    bone([-1.6, 1.4], [-0.6, 1.75]); bone([-0.6, 1.75], [0.7, 1.7]); bone([0.7, 1.7], [1.2, 2.3]); bone([1.2, 2.3], [1.4, 2.7]); bone([-1.6, 1.4], [-2.0, 1.1], 0.035);
    for (const x of [-0.8, 0.5]) for (const s of [-0.18, 0.18]) bone([x, 1.7, s], [x + 0.1, 0.4, s], 0.06);
    for (let i = 0; i < 6; i++) bone([-0.4 + i * 0.2, 1.75], [-0.4 + i * 0.2, 1.4], 0.025);
    K.ball(G, dx + 1.5, 2.8, dz, 0.2, '#f6f1e6', [1.6, 1, 1]);
    sign(G, K, 2.2, 3.4, zb + 0.01, 2.4, 0.4, 'DINOSAURS ↑', '#7a4a2a', '#ffffff', { fs: 22 });
    // a rope in front of the pictures
    for (const x of [-5, -3.2, -1.4]) { K.cyl(G, x, 0, zb + 1.3, 0.05, 0.14, 0.14, '#c9a042', 14); K.cyl(G, x, 0.05, zb + 1.3, 0.9, 0.025, 0.025, '#c9a042', 8); }
    for (const [a, b] of [[-5, -3.2], [-3.2, -1.4]]) for (let i = 0; i < 8; i++) { const t0 = i / 8, t1 = (i + 1) / 8, y = t => 0.85 - Math.sin(t * Math.PI) * 0.15; K.tube(G, [a + (b - a) * t0, y(t0), zb + 1.3], [a + (b - a) * t1, y(t1), zb + 1.3], 0.02, '#8a2a3c', { line: false }); }
    return done(G, '#efe6d6');
  };

  S.library = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#efe4cf', floor: '#a9784c', planks: 0.3, plankLine: '#8a5e38', skirting: '#6e4426', back: 3, h: 5.6 }), zb = R.zb;
    for (const x of [-3.9, 3.9]) shelves(G, K, x, zb + 0.05, 3.2, 3.0, '#7a4a2a', 5, (a, b, y, z, h, k) => row(G, K, a, b, y, z, h * 0.9, 0.26, COLS, { seed: k * 5 + (x > 0 ? 2 : 0) }));
    sign(G, K, 0, 3.2, zb + 0.01, 3.4, 0.42, 'CHILDREN’S SECTION ↑', '#2f8f4a', '#ffffff', { fs: 22 });
    counter(G, K, 0, zb + 0.9, 2.8, '#9c6b45', '#6e4426', 1.0);
    screen(G, K, -0.7, 1.06, zb + 0.8, 0.5, 0.32);
    K.box(G, 0.6, 1.06, zb + 0.9, 0.5, 0.08, 0.32, '#c0504d'); K.box(G, 0.62, 1.14, zb + 0.9, 0.44, 0.07, 0.3, '#4f81bd');
    K.cyl(G, 0.0, 1.06, zb + 0.75, 1.08, 0.08, 0.08, '#444444'); K.cyl(G, 0.0, 1.08, zb + 0.75, 1.4, 0.015, 0.015, '#444444', 8, { line: false }); K.cyl(G, 0.0, 1.35, zb + 0.75, 1.52, 0.16, 0.08, '#2f8f4a', 14);
    plant(G, K, -1.9, zb + 0.5, 0.9);
    return done(G, '#efe4cf');
  };

  S.restaurant = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#7a2f2f', floor: '#5e3a20', planks: 0.3, plankLine: '#4a2c16', skirting: '#3a2210', back: 3, h: 5.6 }), zb = R.zb;
    K.picture(G, Array.from({ length: 15 }, (_, i) => `<rect x="${i * 80 + 20}" width="34" height="420" fill="#6a2626"/>`).join(''), 12, 4.2, [0, 2.1, zb + 0.004], { alpha: true, vb: '0 0 1200 420' });
    K.picture(G, `<rect width="440" height="230" rx="10" fill="#1a2550"/><path d="M220,0V230" stroke="#c9a042" stroke-width="8"/>${[[40, 190], [80, 150], [120, 180], [280, 170], [340, 140], [380, 190]].map(([x, y]) => `<rect x="${x}" y="${y}" width="10" height="14" fill="#ffd166"/>`).join('')}<circle cx="360" cy="50" r="26" fill="#f6e7b0"/><rect x="4" y="4" width="432" height="222" rx="8" fill="none" stroke="#c9a042" stroke-width="10"/>`, 3.0, 1.6, [0, 2.3, zb + 0.01], { vb: '0 0 440 230' });
    sign(G, K, 0, 1.15, zb + 0.01, 1.2, 0.34, 'MENU', '#c9a042', '#3a2210');
    const tbl = x => { K.cyl(G, x, 0, zb + 1.2, 0.04, 0.3, 0.3, '#3a2210'); K.cyl(G, x, 0.04, zb + 1.2, 0.72, 0.05, 0.05, '#3a2210', 10); K.cyl(G, x, 0.52, zb + 1.2, 0.76, 0.66, 0.62, '#ffffff', 28);
      K.cyl(G, x, 0.76, zb + 1.2, 0.95, 0.025, 0.025, '#f6e7b0', 10); K.ball(G, x, 0.99, zb + 1.2, 0.03, '#f5a623', [1, 1.6, 1], { line: false });
      for (const s of [-1, 1]) K.cyl(G, x + s * 0.35, 0.76, zb + 1.2, 0.77, 0.11, 0.11, '#eeeeee', 16, { line: false });
      for (const s of [-1, 1]) chair(G, K, x + s * 0.95, zb + 1.2, '#3a2210', 1); };
    tbl(-3.8); tbl(3.8);
    for (const x of [-2.2, 2.2]) { K.box(G, x, 2.4, zb + 0.06, 0.12, 0.3, 0.1, '#c9a042'); K.cyl(G, x, 2.5, zb + 0.2, 2.75, 0.14, 0.08, '#f6e7b0', 14); }
    return done(G, '#5a2222', { hemi: 2.0 });
  };

  S.hospital = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#e6f1f2', floor: '#dfe6e8', tiles: 0.6, plankLine: '#c9d3d6', back: 3, h: 5.6 }), zb = R.zb;
    K.box(G, 0, 0, zb + 0.02, 12, 1.0, 0.04, '#d3e7e9', { line: false });
    K.box(G, -4.6, 2.2, zb + 0.03, 0.9, 0.9, 0.06, '#ffffff'); K.picture(G, `<path d="M35,10H65V35H90V65H65V90H35V65H10V35H35Z" fill="#e5484d"/>`, 0.7, 0.7, [-4.6, 2.65, zb + 0.065], { alpha: true, vb: '0 0 100 100' });
    sign(G, K, -2.2, 2.75, zb + 0.01, 2.8, 0.42, 'WAITING ROOM →', '#2f6db0', '#ffffff', { fs: 22 });
    counter(G, K, -2.4, zb + 0.9, 3.4, '#f3efe6', '#9fb9bd', 1.05); screen(G, K, -3.3, 1.11, zb + 0.75, 0.5, 0.32);
    sign(G, K, -1.9, 0.6, zb + 1.26, 1.4, 0.3, 'RECEPTION', '#2f8f4a', '#ffffff', { fs: 18 });
    windowOn(G, K, 2.8, 2.3, zb, 4.2, 1.5, '#bfe2f2', `<circle cx="80" cy="140" r="45" fill="#9fd08f"/><circle cx="350" cy="130" r="55" fill="#9fd08f"/>`);
    seats(G, K, 1.3, zb + 0.5, 6, '#4bacc6', 0.62);
    plant(G, K, 4.9, zb + 0.6, 0.9);
    return done(G, '#e6f1f2');
  };

  S.pharmacy = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#eef5f0', floor: '#e3ebe6', tiles: 0.6, plankLine: '#cfdad3', back: 3, h: 5.6 }), zb = R.zb;
    const bottles = (a, b, y, z, h, k) => row(G, K, a, b, y, z, h * 0.75, 0.22, ['#ffffff', '#8fd3f4', '#9fd08f', '#f9c6d0', '#ffe9a8'], { seed: k * 2, w: 0.1, round: k % 2 === 0 });
    shelves(G, K, -4.0, zb + 0.05, 2.8, 2.4, '#f6f8fa', 4, bottles); shelves(G, K, 4.0, zb + 0.05, 2.8, 2.4, '#f6f8fa', 4, bottles);
    K.box(G, 0, 2.6, zb + 0.04, 1.0, 1.0, 0.08, '#22a55b'); K.picture(G, `<path d="M35,8H65V35H92V65H65V92H35V65H8V35H35Z" fill="#fff"/>`, 0.8, 0.8, [0, 3.1, zb + 0.085], { alpha: true, vb: '0 0 100 100' });
    sign(G, K, 0, 1.9, zb + 0.01, 2.6, 0.44, 'PHARMACY', '#22a55b', '#ffffff');
    counter(G, K, 0, zb + 0.9, 2.6, '#ffffff', '#22a55b', 1.0); screen(G, K, 0.7, 1.06, zb + 0.8, 0.45, 0.3);
    K.box(G, -0.6, 1.06, zb + 0.9, 0.3, 0.18, 0.2, '#ffffff'); K.box(G, -0.25, 1.06, zb + 0.95, 0.24, 0.14, 0.16, '#ffffff');
    return done(G, '#eef5f0');
  };

  S.supermarket = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#f4f6f8', floor: '#e6e9ec', tiles: 0.6, plankLine: '#d3d8dc', back: 3, h: 5.6 }), zb = R.zb;
    K.box(G, 0, 3.6, zb + 0.06, 12, 0.6, 0.1, '#22a55b', { line: false }); sign(G, K, 0, 3.9, zb + 0.12, 4.6, 0.5, 'SUPERMARKET', '#22a55b', '#ffffff', { ls: 6 });
    const goods = (a, b, y, z, h, k) => row(G, K, a, b, y, z, h * 0.7, 0.26, ['#e5484d', '#f5c518', '#3b82f6', '#22a55b', '#f97316', '#a855f7'], { seed: k, w: 0.14, gap: 0.03 });
    shelves(G, K, -4.3, zb + 0.05, 2.4, 2.3, '#e9eef2', 4, goods); shelves(G, K, -1.6, zb + 0.05, 2.4, 2.3, '#e9eef2', 4, goods);
    sign(G, K, -4.3, 2.75, zb + 0.06, 0.6, 0.45, '4', '#2f6db0', '#ffffff'); sign(G, K, -1.6, 2.75, zb + 0.06, 0.6, 0.45, '5', '#2f6db0', '#ffffff');
    // bread, the checkout
    K.box(G, 1.2, 0, zb + 0.5, 1.6, 0.9, 0.7, '#c9965a'); for (const [x, z] of [[0.8, 0.4], [1.2, 0.55], [1.6, 0.4]]) K.ball(G, x, 0.98, zb + z, 0.14, '#e0a85a', [1.8, 0.8, 1]);
    sign(G, K, 1.2, 1.8, zb + 0.01, 1.4, 0.34, 'BREAD 5 ←', '#f5c518', '#333333', { fs: 20 });
    K.box(G, 4.0, 0, zb + 1.0, 2.4, 0.85, 0.8, '#555555'); K.box(G, 4.0, 0.85, zb + 1.0, 2.4, 0.05, 0.8, '#222222'); screen(G, K, 4.8, 0.9, zb + 0.8, 0.4, 0.3);
    sign(G, K, 4.0, 2.7, zb + 0.01, 1.8, 0.4, 'CHECKOUT', '#e5484d', '#ffffff', { fs: 22 });
    return done(G, '#f4f6f8');
  };

  S.cinema = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#2a1f3a', floor: '#6a1f2f', back: 3, h: 5.6 }), zb = R.zb;
    K.picture(G, Array.from({ length: 10 }, (_, i) => `<rect x="${i * 120 + 40}" width="45" height="420" fill="#33264a"/>`).join(''), 12, 4.2, [0, 2.1, zb + 0.004], { alpha: true, vb: '0 0 1200 420' });
    K.box(G, 0, 0, zb + 0.02, 12, 0.1, 0.03, '#c9a042', { line: false });
    const poster = (x, col, t) => K.picture(G, `<rect width="170" height="250" rx="6" fill="#1b1b1f" stroke="#c9a042" stroke-width="8"/><rect x="15" y="15" width="140" height="170" fill="${col}"/><circle cx="85" cy="90" r="34" fill="rgba(255,255,255,.35)"/><text x="85" y="225" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="700" fill="#fff">${t}</text>`, 1.1, 1.6, [x, 2.1, zb + 0.01], { vb: '0 0 170 250' });
    poster(-4.8, '#e5484d', 'SPACE'); poster(-3.4, '#3b82f6', 'OCEAN');
    sign(G, K, -0.6, 3.2, zb + 0.01, 2.2, 0.44, '← SCREEN 4', '#c9a042', '#2a1f3a', { fs: 24 });
    counter(G, K, 0.2, zb + 0.9, 3.0, '#8a2a3c', '#c9a042', 1.05); sign(G, K, -0.3, 0.62, zb + 1.26, 1.3, 0.3, 'TICKETS', '#c9a042', '#2a1f3a', { fs: 20 });
    K.box(G, 1.2, 1.11, zb + 0.75, 0.7, 0.85, 0.55, '#e5484d'); K.box(G, 1.2, 1.5, zb + 1.03, 0.58, 0.4, 0.02, '#fff6c4', { line: false });
    for (let i = 0; i < 10; i++) K.ball(G, 1.0 + (i % 5) * 0.1, 1.3 + Math.floor(i / 5) * 0.08, zb + 0.9, 0.05, '#fffbe8', null, { line: false });
    for (const x of [3.6, 5.0]) { K.box(G, x, 0, zb + 0.04, 1.2, 2.6, 0.08, '#4a1f2f'); K.ball(G, x + 0.45, 1.2, zb + 0.1, 0.05, '#c9a042'); }
    for (let i = 0; i < 16; i++) K.ball(G, -5.6 + i * 0.75, 3.9, zb + 0.1, 0.07, '#ffd166', null, { line: false });
    return done(G, '#1f1730', { hemi: 2.1 });
  };

  S.hotel = function (THREE, K) {
    const G = K.group(), R = K.room(G, { wall: '#f1e8d8', floor: '#e3d6bd', tiles: 0.7, plankLine: '#cdbf9f', skirting: '#8a6a46', back: 3, h: 5.6 }), zb = R.zb;
    K.box(G, 0, 0, zb + 0.02, 12, 1.2, 0.04, '#e7dbc4', { line: false }); K.box(G, 0, 1.2, zb + 0.03, 12, 0.05, 0.05, '#c9a042', { line: false });
    sign(G, K, -1.4, 3.5, zb + 0.01, 2.4, 0.5, 'HOTEL', '#f1e8d8', '#7a4a2a', { font: 'Georgia, serif', ls: 10 });
    // the key board behind the desk, the desk, the bell
    K.box(G, -1.4, 1.8, zb + 0.03, 2.6, 1.2, 0.06, '#7a4a2a');
    for (let i = 0; i < 12; i++) { const x = -2.4 + (i % 6) * 0.4, y = 2.7 - Math.floor(i / 6) * 0.5; K.ball(G, x, y, zb + 0.08, 0.04, '#c9a042', null, { line: false }); K.box(G, x, y - 0.25, zb + 0.08, 0.08, 0.14, 0.02, '#e5484d', { line: false }); }
    counter(G, K, -1.4, zb + 1.0, 3.4, '#9c6b45', '#5e3a20', 1.05); K.cyl(G, -0.4, 1.11, zb + 1.0, 1.15, 0.1, 0.1, '#a8852a', 14); K.ball(G, -0.4, 1.16, zb + 1.0, 0.08, '#c9a042', [1, 0.7, 1]);
    sign(G, K, -1.9, 0.62, zb + 1.36, 1.4, 0.3, 'RECEPTION', '#c9a042', '#3a2210', { fs: 18 });
    // the lift on the right
    K.box(G, 3.4, 0, zb + 0.04, 2.0, 2.6, 0.08, '#8a6a46'); K.box(G, 3.4, 0, zb + 0.08, 1.7, 2.45, 0.04, '#b9b2a5'); K.box(G, 3.4, 0, zb + 0.105, 0.02, 2.45, 0.01, '#8a6a46', { line: false });
    sign(G, K, 3.4, 2.85, zb + 0.01, 0.8, 0.26, '▲ 3', '#333333', '#f5c518', { fs: 18 }); K.ball(G, 4.6, 1.2, zb + 0.06, 0.05, '#f5c518');
    plant(G, K, -4.6, zb + 0.6, 1.25); plant(G, K, 5.2, zb + 0.6, 1.25);
    K.tube(G, [1.0, 4.2, zb + 1.6], [1.0, 3.7, zb + 1.6], 0.01, '#c9a042', { line: false }); K.ball(G, 1.0, 3.55, zb + 1.6, 0.25, '#fff6c4');
    return done(G, '#f1e8d8');
  };
})(window);
