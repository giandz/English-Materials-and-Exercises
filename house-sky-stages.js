/* ══════════════════════════════════════════════════════════════════════════
   house-sky-stages.js — a landscape for every kind of climate, to stand in
   under house-sky-three.js's sky: low-poly, lit by the scene's lights.

     const stage = HouseSkyStages.build(THREE, scene, 'desert');   // or HouseSkyStages.forClimate('BWhl')
     stage.snow(true);          // snow on the ground and the trees (or not)
     stage.groundAt(x, z)       // the height of the ground, m
     stage.dispose();
     // round something already built (a course, a lot): level ground for this many metres round the middle, the hills and the water
     // that much further off, and nothing growing where keep(x, z, big) says no (big: a tree). x and z from the stage's middle
     HouseSkyStages.build(THREE, scene, id, { made: false, level: 120, keep: (x, z, big) => … });

   The climate codes are the globe's (Köppen–Trewartha, as in world-cities.json and
   WeatherSim): the group and type letters choose the stage, the thermal letters (the
   warmest and coldest months) tell a hot dry climate from a cold one.
     Ar rainforest · Am tropical coast · Aw savanna · As tropical dry-summer coast
     BWh hot desert · BWk cold desert · BSh hot steppe (thorn scrub) · BSk cold steppe
     Cs mediterranean · Cw subtropical monsoon · Cf humid subtropical
     Do oceanic pasture · Dc (Df, Dw) continental farmland
     Eo subarctic coast · Ec boreal forest · Ft (ET) tundra · Fi ice cap
     H highland — and any A or C climate 1,500 m up or more: forClimate(ktc, altitude)
   Directions as in the sky: y up, −z north, +x east.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  const STAGES = {
    rainforest:    { emoji: '🌳', name: 'Rainforest' },
    tropicalcoast: { emoji: '🏝️', name: 'Tropical coast' },
    savanna:       { emoji: '🦒', name: 'Savanna' },
    drysummer:     { emoji: '🥭', name: 'Tropical dry-summer coast' },
    desert:        { emoji: '🏜️', name: 'Hot desert' },
    colddesert:    { emoji: '🐫', name: 'Cold desert' },
    hotsteppe:     { emoji: '🌵', name: 'Hot steppe (thorn scrub)' },
    steppe:        { emoji: '🌾', name: 'Cold steppe' },
    mediterranean: { emoji: '🫒', name: 'Mediterranean coast' },
    monsoon:       { emoji: '🎋', name: 'Subtropical monsoon' },
    subtropical:   { emoji: '🌿', name: 'Humid subtropical' },
    highland:      { emoji: '⛰️', name: 'Highlands' },
    oceanic:       { emoji: '🌿', name: 'Oceanic pasture' },
    continental:   { emoji: '🌲', name: 'Continental farmland' },
    subarcticcoast:{ emoji: '🐦', name: 'Subarctic coast' },
    boreal:        { emoji: '🫎', name: 'Boreal forest' },
    tundra:        { emoji: '🪨', name: 'Tundra' },
    icecap:        { emoji: '🧊', name: 'Ice cap' }
  };
  function forClimate(ktc, alt) {
    const c = String(ktc || 'Cf'), g = c.charAt(0), t = c.charAt(1), warm = c.charAt(2), cold = c.charAt(3);
    if (g === 'H' || ((g === 'A' || g === 'C') && (+alt || 0) >= 1500)) return 'highland';   // high up, the mountains rule the climate
    if (g === 'A') return t === 'r' ? 'rainforest' : t === 'm' ? 'tropicalcoast' : t === 's' ? 'drysummer' : 'savanna';
    if (g === 'B') {   // cold (BWk, BSk): a cold month of 'cold' or colder, or 'cool' without a very hot summer
      const isCold = 'ocde'.includes(cold) || (cold === 'k' && !'ih'.includes(warm));
      return t === 'W' ? (isCold ? 'colddesert' : 'desert') : (isCold ? 'steppe' : 'hotsteppe');
    }
    if (g === 'C') return t === 's' ? 'mediterranean' : t === 'w' ? 'monsoon' : 'subtropical';
    if (g === 'D') return t === 'o' ? 'oceanic' : 'continental';
    if (g === 'E') return t === 'T' ? 'tundra' : t === 'o' ? 'subarcticcoast' : 'boreal';
    if (g === 'F') return t === 'i' ? 'icecap' : 'tundra';
    if (g === 'H') return 'highland';
    return 'subtropical';
  }

  /* ── noise for the ground ── */
  function hash2(x, z) { let h = (x * 374761393 + z * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
    return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
  }
  const fbm = (x, z, o) => { let s = 0, a = 0.5; for (let i = 0; i < (o || 4); i++) { s += a * vnoise(x, z); x = x * 2.03 + 17.1; z = z * 2.03 + 9.7; a *= 0.5; } return s; };
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  /* each stage: the ground's colours and shape, the water, the far mountains, what grows, the house */
  const LOOK = {
    rainforest:    { ground: 0x3f7a33, ground2: 0x2f6a2a, hills: 40, hillAt: 120, mount: 0x3d6b3a, mountH: [260, 520], snowcap: false, road: 0x7a5a3a,
                     plants: [['rainforest', 520, 9, 700], ['palm', 60, 10, 400], ['fern', 360, 4, 200]], house: 'stilt', river: true },
    tropicalcoast: { ground: 0x7fae4f, ground2: 0x6f9e45, hills: 25, hillAt: 260, mount: 0x4d7a45, mountH: [200, 420], snowcap: false, road: 0xd7c08a, sea: 0x1f9fc2, seaAt: -40,
                     plants: [['palm', 140, 8, 320], ['shrub', 140, 6, 300], ['broadleaf', 60, 40, 500]], house: 'beach' },
    savanna:       { ground: 0xc9b065, ground2: 0xa7944e, hills: 18, hillAt: 300, mount: 0x8a7f5a, mountH: [160, 380], snowcap: false, road: 0xa8744a,
                     plants: [['acacia', 70, 12, 900], ['grass', 500, 4, 300], ['mound', 18, 12, 300], ['shrub', 50, 8, 600]], house: 'hut' },
    drysummer:     { ground: 0xb7a35e, ground2: 0x8e9a52, hills: 25, hillAt: 220, mount: 0x7f7a55, mountH: [180, 380], snowcap: false, road: 0xb3875a, sea: 0x2496b8, seaAt: -70,
                     plants: [['palm', 150, 10, 380], ['dryshrub', 260, 6, 400], ['broadleaf', 50, 30, 500], ['grass', 500, 4, 260]], house: 'tropical' },
    hotsteppe:     { ground: 0xb98a55, ground2: 0xa39a5a, hills: 15, hillAt: 300, mount: 0x8f7255, mountH: [150, 320], snowcap: false, road: 0x9a5f3a,
                     plants: [['grass', 450, 4, 500], ['acacia', 22, 20, 900], ['dryshrub', 140, 6, 600], ['mound', 10, 15, 300], ['rock', 40, 8, 600]], house: 'hut' },
    colddesert:    { ground: 0xb3a487, ground2: 0x9d9078, hills: 35, hillAt: 250, mount: 0x86786a, mountH: [500, 1100], snowcap: true, road: 0x8a7c66,
                     plants: [['rock', 240, 6, 600], ['lowshrub', 260, 5, 400], ['dryshrub', 110, 8, 500]], house: 'mudbrick' },
    monsoon:       { ground: 0x4f8a35, ground2: 0xa9cf5a, hills: 60, hillAt: 180, mount: 0x4f7546, mountH: [300, 700], snowcap: false, road: 0x8b7355, river: true, fields: true,
                     plants: [['bamboo', 170, 8, 380], ['broadleaf', 160, 10, 600], ['shrub', 140, 6, 300]], house: 'tiled' },
    subarcticcoast:{ ground: 0x6f8a55, ground2: 0x5f7a4a, hills: 50, hillAt: 150, mount: 0x5f6670, mountH: [350, 800], snowcap: true, road: 0x5d6166, sea: 0x2f5f7a, seaAt: -60,
                     plants: [['birch', 130, 10, 400], ['lowshrub', 420, 4, 300], ['rock', 160, 6, 400], ['grass', 400, 3, 220], ['sheep', 20, 10, 140]], house: 'nordic' },
    desert:        { ground: 0xe3c58c, ground2: 0xd6ae6e, dunes: 7, hills: 30, hillAt: 300, mount: 0xb98a5a, mountH: [160, 420], snowcap: false, road: 0xc49a62,
                     plants: [['cactus', 90, 10, 500], ['rock', 110, 8, 800], ['dryshrub', 110, 8, 500]], house: 'adobe' },
    steppe:        { ground: 0xb7a86a, ground2: 0x9c9a5c, hills: 22, hillAt: 260, mount: 0x8f8a6e, mountH: [200, 520], snowcap: true, road: 0x8c7454,
                     plants: [['grass', 700, 3, 400], ['dryshrub', 120, 8, 600], ['rock', 40, 10, 700]], house: 'yurt' },
    mediterranean: { ground: 0xb5a668, ground2: 0x8f9a55, hills: 45, hillAt: 140, mount: 0x8b8563, mountH: [260, 560], snowcap: false, road: 0xb79c74, sea: 0x2a7fb8, seaAt: -80,
                     plants: [['olive', 220, 8, 500], ['cypress', 90, 10, 500], ['dryshrub', 160, 6, 400]], house: 'med' },
    subtropical:   { ground: 0x5f9a45, ground2: 0x4e8a3c, hills: 30, hillAt: 200, mount: 0x557a48, mountH: [220, 460], snowcap: false, road: 0x5d6166,
                     plants: [['broadleaf', 200, 9, 700], ['palm', 18, 10, 300], ['shrub', 120, 6, 400]], house: 'cottage' },
    highland:      { ground: 0x6f9a4c, ground2: 0x5b8a46, hills: 120, hillAt: 80, mount: 0x6f7d66, mountH: [700, 1300], snowcap: true, road: 0x8b7355,
                     plants: [['broadleaf', 110, 9, 600], ['conifer', 120, 9, 700], ['rock', 60, 8, 600]], house: 'cottage' },
    oceanic:       { ground: 0x6fa24f, ground2: 0x5f9446, hills: 35, hillAt: 160, mount: 0x5f7f55, mountH: [220, 480], snowcap: false, road: 0x5d6166,
                     plants: [['broadleaf', 140, 10, 700], ['hedge', 70, 14, 400]], house: 'stone', sea: 0x3d6f8f, seaAt: -900, seaY: -40 },
    continental:   { ground: 0x6f9a4c, ground2: 0xc8b56a, hills: 25, hillAt: 220, mount: 0x5d7a55, mountH: [200, 460], snowcap: true, road: 0x5d6166,
                     plants: [['conifer', 160, 10, 800], ['birch', 120, 9, 600], ['shrub', 60, 6, 400]], house: 'barn', fields: true },
    boreal:        { ground: 0x55784a, ground2: 0x4a6b42, hills: 40, hillAt: 160, mount: 0x55665a, mountH: [300, 650], snowcap: true, road: 0x6e5b45, lake: 0x2f6f8f,
                     plants: [['conifer', 520, 7, 900], ['birch', 60, 8, 500], ['rock', 40, 8, 500]], house: 'cabin' },
    tundra:        { ground: 0x8c8c6a, ground2: 0x7a7c5e, hills: 30, hillAt: 120, mount: 0x7d8086, mountH: [300, 700], snowcap: true, road: 0x7a6a55, lake: 0x3a6f86,
                     plants: [['rock', 160, 6, 700], ['lowshrub', 260, 4, 400], ['grass', 200, 3, 300]], house: 'tent' },
    icecap:        { ground: 0xf2f5f8, ground2: 0xe4ebf2, hills: 18, hillAt: 120, mount: 0xdfe7ee, mountH: [200, 500], snowcap: true, road: null, snowAlways: true,
                     plants: [['ice', 60, 10, 600], ['rock', 12, 12, 400]], house: 'station' }
  };

  function build(THREE, scene, id, opts) {
    opts = opts || {};
    const L = Object.assign({}, LOOK[id] || LOOK.subtropical), LV0 = opts.level ? opts.level : 5, LV1 = opts.level ? opts.level + 40 : 26, OFF = LV1 - 26;   // (level out to LV0, as it is from LV1; OFF: how much further off everything is than round one person)
    if (OFF) { L.hillAt += OFF; if (L.seaAt != null) L.seaAt -= OFF; }
    const keep = opts.keep || (() => true), RX = 60 + OFF, LZ = 190 + OFF;
    const root = new THREE.Group(); root.name = 'HouseSkyStage ' + id;
    const lam = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    const mats = [];   // [material, its own colour, its colour under snow]
    const mat = (c, snowC) => { const m = lam(c); mats.push([m, new THREE.Color(c), snowC != null ? new THREE.Color(snowC) : null]); return m; };
    let seed = 11; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

    /* the shape of the ground: flat where you stand, hills further off; dunes in the desert; the sea and lakes below 0 */
    const roadX = 9;
    const shore = (x, z) => (z - L.seaAt) + (fbm(x / 90 + 3, z / 90, 2) - 0.5) * 40;   // metres inland of the waterline (it wanders a little)
    function rawAt(x, z) {   // the land before it is levelled where you stand (below 0: under the sea, a lake or a river)
      const d = Math.hypot(x, z);
      let h = (fbm(x / 220, z / 220, 4) - 0.45) * 2 * L.hills * smooth(L.hillAt * 0.25, L.hillAt * 2.5, d);
      if (L.lake || L.river) h = Math.max(h, 0.2 + h * 0.15);   // (only the lake or the river below the water)
      if (L.dunes) h += (Math.sin(x / 34 + fbm(x / 90, z / 90, 2) * 6) * 0.5 + 0.5) * L.dunes * smooth(14, 60, d);
      if (L.sea) {   // the coast: a beach 35 cm above the water right to the waterline, then the seabed falls away steeply
        const sd = shore(x, z);   // (so the sand and the water never lie flat on each other, which makes them flicker)
        const y0 = L.seaY || 0, k = y0 ? -y0 / -L.seaAt : 0.045;   // (a sea far below: the land slopes gently down to it, so it shows over the fields)
        h = Math.max(y0 - 6, Math.min(h, sd >= 0 ? y0 + 0.35 + sd * k : y0 + 0.35 + sd * 0.6));
      }
      if (L.lake) { const ld = Math.hypot(x - 40, z + LZ); h = Math.min(h, (ld - 120) * 0.08); }
      if (L.river) { const rx = x + RX - Math.sin(z / 90) * 30; h = Math.min(h, (Math.abs(rx) - 14) * 0.25); }
      if (Math.abs(x - roadX) < 5 && L.road) h *= smooth(2.5, 5, Math.abs(x - roadX));   // the road runs level
      return h;
    }
    const groundAt = (x, z) => rawAt(x, z) * smooth(LV0, LV1, Math.hypot(x, z));
    const isWet = (x, z) =>   // in (or at the edge of) the sea, the lake or the river — judged from the water itself, not from the height of the land
      (L.sea && shore(x, z) < 8) ||
      (L.lake && Math.hypot(x - 40, z + LZ) < 128) ||
      (L.river && Math.abs(x + RX - Math.sin(z / 90) * 30) < 18);

    /* the ground near (a faceted grid out to 3 km) and far (a flat ring to 40 km, lost in the haze) */
    const N = 150, S = 6000, g = new THREE.PlaneGeometry(S, S, N, N).rotateX(-Math.PI / 2).toNonIndexed();
    const P = g.attributes.position, col = new Float32Array(P.count * 3);
    const c1 = new THREE.Color(L.ground), c2 = new THREE.Color(L.ground2), sand = new THREE.Color(L.sea ? 0xe8d6a0 : L.ground), tmp = new THREE.Color();
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i), h = groundAt(x, z);
      P.setY(i, h);
      const n = fbm(x / 140 + 5, z / 140, 3), t = smooth(0.35, 0.65, n);
      tmp.copy(c1).lerp(c2, L.fields ? (n > 0.55 && Math.hypot(x, z) > 40 ? 1 : 0) : t);
      if (L.sea && shore(x, z) < 60) tmp.lerp(sand, smooth(60, 25, shore(x, z)));      // the beach
      else if ((L.lake || L.river) && h < 0.6) tmp.lerp(c2, 0.6);
      col.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const ground = new THREE.Mesh(g, groundMat); root.add(ground);
    const groundCols = col.slice();
    /* the height of the ground as it is drawn (the grid's own triangles, 40 m across): what things stand on */
    const G1 = N + 1, cell = S / N;
    function surfaceAt(x, z) {
      const u = (x + S / 2) / cell, v = (z + S / 2) / cell;
      if (u < 0 || v < 0 || u >= N || v >= N) return groundAt(x, z);
      const ix = Math.floor(u), iz = Math.floor(v), fx = u - ix, fz = v - iz;
      const hv = (i, j) => groundAt(-S / 2 + i * cell, -S / 2 + j * cell);   // (the grid's corners: exactly what was put into it)
      const ha = hv(ix, iz), hb = hv(ix, iz + 1), hc = hv(ix + 1, iz + 1), hd = hv(ix + 1, iz);
      return fx + fz <= 1 ? ha + (hd - ha) * fx + (hb - ha) * fz : hc + (hb - hc) * (1 - fx) + (hd - hc) * (1 - fz);
    }
    const made = new THREE.Group(); made.name = 'man-made'; root.add(made);   // the road and the house: can be hidden
    let farGeo;
    if (L.sea) {   // round the grid, but only on the land side: under the sea it would flicker through the water far off
      const z0 = L.seaAt + 30, H = S / 2, F = 45000, parts = [[-F, F, H, F], [-F, -H, z0, H], [H, F, z0, H]];   // [x0, x1, z0, z1]: south, west, east
      const pos = [], y0 = L.seaY ? L.seaY + 0.5 : 0;   // (with the sea far below, the sides slope down to it between you and the shore)
      if (y0) parts.splice(1, 2, [-F, -H, 0, H], [H, F, 0, H]);
      parts.forEach(([x0, x1, a, b]) => { if (b <= a) return; pos.push(x0, 0, a, x0, 0, b, x1, 0, b, x0, 0, a, x1, 0, b, x1, 0, a); });
      if (y0) [[-F, -H], [H, F]].forEach(([x0, x1]) => pos.push(x0, y0, z0, x0, 0, 0, x1, 0, 0, x0, y0, z0, x1, 0, 0, x1, y0, z0));
      farGeo = new THREE.BufferGeometry(); farGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); farGeo.computeVertexNormals();
    } else farGeo = new THREE.RingGeometry(S * 0.48, 45000, 64, 1).rotateX(-Math.PI / 2);
    const far = new THREE.Mesh(farGeo, mat(L.ground2, 0xf4f7fa)); far.material.side = THREE.DoubleSide; far.position.y = -0.5; root.add(far);
    if (L.sea) {   // the sea: a shiny plane at 0
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(90000, 45000).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: L.sea, shininess: 90, specular: 0x9fb8c8, flatShading: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }));   // (pushed back a hair: where they touch, the sand wins)
      sea.position.set(0, L.seaY || 0, L.seaAt - 22500 + 30); sea.userData.water = true; root.add(sea);
    }
    if (L.lake || L.river) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(S, S).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: L.lake || 0x4f7f6a, shininess: 70, specular: 0x8aa0aa, flatShading: true }));
      w.position.y = -0.25; root.add(w);
      mats.push([w.material, new THREE.Color(L.lake || 0x4f7f6a), new THREE.Color(0xdfe8ef)]);   // (frozen under snow)
    }
    if (L.road) {   // the road (dirt where there is no tar), north to south
      const tar = L.road === 0x5d6166, road = new THREE.Mesh(new THREE.PlaneGeometry(tar ? 6 : 4, S).rotateX(-Math.PI / 2), mat(L.road, 0xe8edf2));
      road.position.set(roadX, 0.04, 0); made.add(road);
      if (tar) { const lines = []; for (let z = -S / 2; z < S / 2; z += 8) lines.push(z); const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.15, 3).rotateX(-Math.PI / 2), mat(0xeeeeee, 0xf4f4f4), lines.length), o = new THREE.Object3D(); lines.forEach((z, i) => { o.position.set(roadX, 0.06, z); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); made.add(im); }
    }

    /* the mountains far off: a ring of faceted peaks, snow on the high ones */
    const mountMat = mat(L.mount, 0xe9eef3), capMat = mat(0xf4f7fa, 0xf4f7fa);
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * Math.PI * 2 + rnd() * 0.25, r = 2600 + rnd() * 1600, h = L.mountH[0] + rnd() * (L.mountH[1] - L.mountH[0]);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (L.sea && z < L.seaAt - 200) continue;   // not out at sea
      const m = new THREE.Mesh(new THREE.ConeGeometry(h * 2.2, h, 7 + Math.floor(rnd() * 3)), mountMat); m.position.set(x, h / 2 - 6, z); m.rotation.y = rnd() * 6; root.add(m);
      if (L.snowcap && h > (L.mountH[0] + L.mountH[1]) * 0.45) { const cap = new THREE.Mesh(new THREE.ConeGeometry(h * 2.2 * 0.32, h * 0.32, m.geometry.parameters.radialSegments), capMat); cap.position.set(x, h - h * 0.16 - 5.5, z); cap.rotation.y = m.rotation.y; root.add(cap); }
    }

    /* what grows: each kind of plant is a few parts, each part one InstancedMesh */
    const P_ = (geo, c, snowC) => ({ geo, m: mat(c, snowC) });
    const KINDS = {
      conifer:   () => [P_(new THREE.CylinderGeometry(0.2, 0.28, 2, 6).translate(0, 1, 0), 0x6b4a2f), P_(cones([[2.2, 3.2, 1.6], [1.7, 2.8, 3.4], [1.1, 2.3, 5.0]]), 0x2f6b3f, 0xe7eef3)],
      broadleaf: () => [P_(new THREE.CylinderGeometry(0.2, 0.3, 2.4, 6).translate(0, 1.2, 0), 0x6b4a2f), P_(new THREE.IcosahedronGeometry(2, 1).scale(1, 0.85, 1).translate(0, 3.8, 0), 0x3f7a3a, 0xdfe6e3)],
      rainforest:() => [P_(new THREE.CylinderGeometry(0.35, 0.55, 9, 6).translate(0, 4.5, 0), 0x5b4330), P_(blobs([[0, 10, 0, 3.6], [2.4, 9.2, 1, 2.6], [-2.2, 9.4, -1, 2.8], [0.5, 11.6, -0.6, 2.4]]), 0x2d6b2d)],
      palm:      () => [P_(palmTrunk(), 0x8a6a48), P_(fronds(), 0x3f9a4a, 0xd8e4dc)],
      acacia:    () => [P_(new THREE.CylinderGeometry(0.18, 0.3, 3.6, 5).translate(0, 1.8, 0), 0x6b4a2f), P_(new THREE.CylinderGeometry(4, 3.2, 0.9, 9).translate(0, 4.1, 0), 0x6f8a3a)],
      cactus:    () => [P_(cactus(), 0x4f8a4a)],
      olive:     () => [P_(new THREE.CylinderGeometry(0.22, 0.32, 1.4, 6).translate(0, 0.7, 0), 0x6b5a45), P_(new THREE.IcosahedronGeometry(1.7, 1).scale(1.1, 0.75, 1.1).translate(0, 2.2, 0), 0x8a9a6a)],
      bamboo:    () => [P_(merge([0, 1, 2, 3, 4, 5, 6].map(k => { const a = k * 2.4, r = k ? 0.5 + (k % 3) * 0.25 : 0, h = 6 + (k * 37 % 4); return new THREE.CylinderGeometry(0.07, 0.09, h, 5).translate(Math.cos(a) * r, h / 2, Math.sin(a) * r); })), 0x8aab4a),
                    P_(blobs([[0, 7.2, 0, 1.3], [0.9, 6.4, 0.5, 1.0], [-0.8, 6.6, -0.4, 1.0], [0.2, 8.2, -0.3, 0.9]]), 0x5f9a3a, 0xdfe6e3)],
      cypress:   () => [P_(new THREE.ConeGeometry(0.9, 8, 7).translate(0, 4.2, 0), 0x2f5a35)],
      birch:     () => [P_(new THREE.CylinderGeometry(0.13, 0.18, 3.4, 6).translate(0, 1.7, 0), 0xe8e4dc), P_(new THREE.IcosahedronGeometry(1.4, 1).scale(0.9, 1.3, 0.9).translate(0, 4.4, 0), 0x8fae4a, 0xe3e9e2)],
      shrub:     () => [P_(new THREE.IcosahedronGeometry(0.9, 0).scale(1, 0.7, 1).translate(0, 0.5, 0), 0x4f8a3e, 0xe6ece9)],
      dryshrub:  () => [P_(new THREE.IcosahedronGeometry(0.6, 0).scale(1, 0.6, 1).translate(0, 0.3, 0), 0x8a8a5a, 0xe6ece9)],
      lowshrub:  () => [P_(new THREE.IcosahedronGeometry(0.45, 0).scale(1.2, 0.45, 1.2).translate(0, 0.15, 0), 0x6f6a45, 0xeef2f4)],
      fern:      () => [P_(new THREE.ConeGeometry(1.1, 1.2, 5).translate(0, 0.6, 0), 0x3f8a3a)],
      grass:     () => [P_(new THREE.ConeGeometry(0.22, 0.7, 4).translate(0, 0.35, 0), 0xb9a55a, 0xeef2f4)],
      hedge:     () => [P_(new THREE.BoxGeometry(10, 1.4, 1.2).translate(0, 0.7, 0), 0x3f6f35, 0xe2e9e4)],
      mound:     () => [P_(new THREE.ConeGeometry(0.9, 3, 6).translate(0, 1.5, 0), 0xa86a3e)],
      rock:      () => [P_(new THREE.DodecahedronGeometry(0.9, 0).scale(1.3, 0.7, 1).translate(0, 0.3, 0), 0x8a8580, 0xe9edf0)],
      ice:       () => [P_(new THREE.OctahedronGeometry(1.6, 0).scale(1.4, 0.9, 1).translate(0, 0.5, 0), 0xcfe3ef)],
      sheep:     () => [P_(new THREE.IcosahedronGeometry(0.5, 0).scale(1.4, 0.9, 0.9).translate(0, 0.6, 0), 0xf2f0ea), P_(new THREE.BoxGeometry(0.28, 0.3, 0.3).translate(0.75, 0.75, 0), 0x2b2b2b)]
    };
    function merge(geos) { const pos = [], nor = []; geos.forEach(g0 => { const g1 = g0.index ? g0.toNonIndexed() : g0; pos.push(...g1.attributes.position.array); g0.dispose(); }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; }
    function cones(list) { return merge(list.map(([r, h, y]) => new THREE.ConeGeometry(r, h, 7).translate(0, y + h / 2, 0))); }
    function blobs(list) { return merge(list.map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, 0).translate(x, y, z))); }
    const palmTop = (() => { const t = 5 / 6, a = -0.12 - t * 0.15; return [t * t * 1.8 - Math.sin(a) * 0.65, 0.65 + 5 * 1.2 + Math.cos(a) * 0.65]; })();   // where the bent trunk ends: the crown goes there
    function palmTrunk() { const parts = []; for (let i = 0; i < 6; i++) { const t = i / 6, g0 = new THREE.CylinderGeometry(0.2 - t * 0.05, 0.24 - t * 0.05, 1.3, 6); g0.rotateZ(-0.12 - t * 0.15); g0.translate(t * t * 1.8, 0.65 + i * 1.2, 0); parts.push(g0); } return merge(parts); }
    function fronds() { const parts = []; for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, g0 = new THREE.ConeGeometry(0.5, 3.4, 4).rotateZ(Math.PI / 2 + 0.5).translate(1.6, 0, 0).scale(1, 1, 0.35).rotateY(a); g0.translate(palmTop[0], palmTop[1] - 0.1, 0); parts.push(g0); } return merge(parts); }
    function cactus() { return merge([new THREE.CylinderGeometry(0.35, 0.4, 4.5, 7).translate(0, 2.25, 0), new THREE.CylinderGeometry(0.22, 0.24, 1.6, 6).translate(0.9, 2.7, 0), new THREE.CylinderGeometry(0.22, 0.24, 0.6, 6).rotateZ(Math.PI / 2).translate(0.6, 2, 0),
      new THREE.CylinderGeometry(0.2, 0.22, 1.3, 6).translate(-0.85, 3.1, 0), new THREE.CylinderGeometry(0.2, 0.22, 0.6, 6).rotateZ(Math.PI / 2).translate(-0.55, 2.5, 0)]); }
    const clear = (x, z, r) => Math.hypot(x, z) > r && Math.abs(x - roadX) > 5 && Math.hypot(x - house.x, z - house.z) > 10 && !isWet(x, z)
      && !underWater(x, z, 0.15);   // (the drawn ground slopes under the water between its 40 m grid points near a shore: nothing grows where it is drawn under)
    function underWater(x, z, m) {   // is the ground as drawn here under (or within m of) a water surface?
      const h = surfaceAt(x, z);
      if (L.sea && z < L.seaAt + 30 && h < (L.seaY || 0) + m) return true;   // (the sea's plane only reaches to just past the shore)
      if ((L.lake || L.river) && h < -0.25 + m) return true;
      return false;
    }
    const house = { x: -12, z: -16 };
    for (let [kind, n, minR, maxR] of L.plants) {
      const parts = KINDS[kind](), list = [], big = !/grass|fern|shrub|lowshrub|dryshrub|rock|sheep|mound|ice/.test(kind);
      minR = Math.max(minR, big ? 24 : 7);   // a clearing round where you stand, so the trees don't fill the view
      for (let k = 0; k < n * 4 && list.length < n; k++) {
        const a = rnd() * Math.PI * 2, r = minR + Math.pow(rnd(), 1.6) * (maxR - minR), x = Math.cos(a) * r, z = Math.sin(a) * r;   // (more of them near)
        if (!clear(x, z, minR) || !keep(x, z, big)) continue;
        if (kind === 'sheep' && Math.hypot(x, z) > 140) continue;
        list.push([x, surfaceAt(x, z), z, (kind === 'hedge' ? 1 : 0.7 + rnd() * 0.7), rnd() * 6.283]);
      }
      const o = new THREE.Object3D();
      parts.forEach(pt => {
        const im = new THREE.InstancedMesh(pt.geo, pt.m, list.length);
        list.forEach(([x, y, z, k, ry], i) => { o.position.set(x, y - 0.05, z); o.rotation.set(0, ry, 0); o.scale.setScalar(k); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
        root.add(im);
      });
    }

    /* the house: the kind people build there */
    const H = new THREE.Group(); H.rotation.y = 0.35; made.add(H);
    { // stand it on the ground as drawn, level: at the highest corner, on a plinth down to the lowest (so it never sinks or floats)
      const cs = [[0, 0], [-5, -4], [5, -4], [-5, 4], [5, 4], [0, -4], [0, 4], [-5, 0], [5, 0]].map(([a, b]) => surfaceAt(house.x + a * Math.cos(0.35) + b * Math.sin(0.35), house.z - a * Math.sin(0.35) + b * Math.cos(0.35)));
      const top = Math.max(...cs), low = Math.min(...cs);
      H.position.set(house.x, top, house.z);
      if (top - low > 0.08) { const pl = new THREE.Mesh(new THREE.BoxGeometry(10.4, top - low + 0.6, 8.8), mat(new THREE.Color(L.ground).lerp(new THREE.Color(L.ground2), 0.5).multiplyScalar(0.92).getHex(), 0xe9edf0)); pl.position.set(house.x, (top + low) / 2 - 0.3, house.z); pl.rotation.y = 0.35; made.add(pl); }
    }
    const box = (w, h, d, c, x, y, z, snowC) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, snowC)); m.position.set(x, y + h / 2, z); H.add(m); return m; };
    const roof = (w, d, h, c, y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 1, 1, 4, 1).rotateY(Math.PI / 4).scale(w * 0.74, h, d * 0.74), mat(c, 0xf2f5f8)); m.position.y = y + h / 2; H.add(m); return m; };
    const win = (x, y, z, w, h, c) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(c || 0x9fc4dc)); m.position.set(x, y, z); H.add(m); return m; };
    ({
      cottage: () => { box(7, 3, 6, 0xe9dcc4, 0, 0, 0); roof(7.4, 6.4, 2.4, 0xa0453a, 3); win(-2, 1.6, 3.01, 1.2, 1); win(2, 1.6, 3.01, 1.2, 1); win(0, 1, 3.01, 1.1, 2, 0x6b4a2f); },
      stone:   () => { box(8, 3, 5.5, 0xb8b2a6, 0, 0, 0); roof(8.4, 5.9, 2.6, 0x4a4f57, 3); box(0.8, 1.6, 0.8, 0x9c968a, 2.6, 4.4, 0); win(-2.2, 1.6, 2.76, 1, 1); win(2.2, 1.6, 2.76, 1, 1); win(0, 1, 2.76, 1, 2, 0x3f5a3a); },
      barn:    () => { box(9, 4.5, 7, 0xa83a2e, 0, 0, 0); roof(9.4, 7.4, 3, 0x5a5f66, 4.5); win(0, 1.6, 3.51, 3, 3.2, 0xf1ece4); },
      cabin:   () => { box(6, 2.8, 5, 0x7a5232, 0, 0, 0); roof(6.6, 5.6, 2.6, 0x3f3a36, 2.8); win(-1.6, 1.5, 2.51, 1, 0.9, 0xf3d98a); win(1, 1, 2.51, 1, 2, 0x4a3220); box(0.6, 1.4, 0.6, 0x6f6a64, -1.8, 3.6, 0); },
      med:     () => { box(7, 3.2, 6, 0xf4f1ea, 0, 0, 0); box(7.3, 0.25, 6.3, 0xe9e4da, 0, 3.2, 0); box(3.5, 2.6, 3.5, 0xf4f1ea, 1.6, 3.4, -1); win(-2, 1.7, 3.01, 1, 1.1, 0x2a6fb0); win(0.6, 1.1, 3.01, 1.1, 2.2, 0x2a6fb0); },
      adobe:   () => { box(7, 3, 6, 0xc99a68, 0, 0, 0); box(7.2, 0.4, 6.2, 0xb98a58, 0, 3, 0); win(-1.8, 1.7, 3.01, 0.9, 0.9, 0x3a2a20); win(1.2, 1.1, 3.01, 1.1, 2.1, 0x5a3a26); },
      hut:     () => { const w = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 2.4, 10), mat(0xb07a4a)); w.position.y = 1.2; H.add(w); const r = new THREE.Mesh(new THREE.ConeGeometry(3.8, 2.8, 10), mat(0xc9a95a)); r.position.y = 3.8; H.add(r); win(0, 1, 3.02, 1, 1.9, 0x3a2a20); },
      yurt:    () => { const w = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 2, 12), mat(0xefe8d8, 0xf4f6f8)); w.position.y = 1; H.add(w); const r = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.4, 12), mat(0xe2d8c2, 0xf4f6f8)); r.position.y = 2.7; H.add(r); win(0, 0.9, 3.42, 1, 1.7, 0xc0392b); },
      stilt:   () => { [[-2.6, -2], [2.6, -2], [-2.6, 2], [2.6, 2]].forEach(([x, z]) => box(0.25, 2, 0.25, 0x5b4330, x, 0, z)); box(6, 2.6, 5, 0x9a7a4a, 0, 2, 0); const r = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.6, 4).rotateY(Math.PI / 4).scale(1.05, 1, 0.9), mat(0xc9a95a)); r.position.y = 5.9; H.add(r); },
      beach:   () => { box(4.5, 2.6, 4, 0x6fb7c9, 0, 0.4, 0); roof(5, 4.6, 1.6, 0xc9a95a, 3); [[-2, -1.8], [2, -1.8], [-2, 1.8], [2, 1.8]].forEach(([x, z]) => box(0.18, 0.5, 0.18, 0x8a6a48, x, 0, z)); win(0, 1.6, 2.41, 1, 1.8, 0xf3e3b5); },
      tropical:() => { box(7, 3, 6, 0xf2d27a, 0, 0, 0); roof(7.8, 7, 1.1, 0x9aa3a8, 3); [[-3.4, 3.4], [0, 3.4], [3.4, 3.4]].forEach(([x, z]) => box(0.2, 3, 0.2, 0xf4f1ea, x, 0, z)); win(-2, 1.7, 3.01, 1.1, 1, 0x3fa0a0); win(1, 1.1, 3.01, 1.1, 2.1, 0x7a4a2a); },
      mudbrick:() => { box(7, 2.8, 6, 0xa89478, 0, 0, 0); box(7.2, 0.4, 6.2, 0x968266, 0, 2.8, 0); box(2.8, 1.6, 2.8, 0xa89478, -1.8, 3.2, -1.2); win(1.4, 1.05, 3.01, 1.1, 2.1, 0x4a3a2a); win(-1.8, 1.8, 3.01, 0.7, 0.7, 0x2e2620); },
      nordic:  () => { box(6, 3, 5, 0xb8322a, 0, 0, 0); roof(6.4, 5.4, 3.2, 0x2f3338, 3); [-1.6, 1.6].forEach(x => { win(x, 1.7, 2.51, 1.1, 1.1, 0xf2f2ee); win(x, 1.7, 2.52, 0.8, 0.8, 0xf3d98a); }); win(0, 1, 2.51, 1, 2, 0xf2f2ee); box(0.6, 1.2, 0.6, 0x6f6a64, 1.8, 4.6, 0); },
      tiled:   () => { box(7, 2.8, 6, 0xe6ddc8, 0, 0, 0); roof(9.6, 8.6, 1.8, 0x3a3f46, 2.8); box(1.2, 0.3, 1.2, 0x3a3f46, 0, 4.55, 0); win(-2.2, 1.6, 3.01, 1.4, 1, 0x8a5a3a); win(0.6, 1.1, 3.01, 1.4, 2.2, 0x6a3a26); },
      tent:    () => { const t = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3.2, 4).rotateY(Math.PI / 4), mat(0xd35a2a, 0xe6a080)); t.position.y = 1.6; H.add(t); },
      station: () => { box(9, 3, 4, 0xe2561f, 0, 0.9, 0); [[-4, -1.6], [4, -1.6], [-4, 1.6], [4, 1.6]].forEach(([x, z]) => box(0.3, 0.9, 0.3, 0x4a4f57, x, 0, z)); [-3, -1, 1, 3].forEach(x => win(x, 2.6, 2.01, 1, 0.8, 0xbcd8ea)); const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4, 5), mat(0x9aa0a6)); ant.position.set(3.6, 5.9, 0); H.add(ant); }
    })[L.house]();

    scene.add(root);
    let snowy = null;
    function snow(on) {
      on = !!(on || L.snowAlways);
      if (on === snowy) return; snowy = on;
      mats.forEach(([m, c, sc]) => m.color.copy(on && sc ? sc : c));
      const ca = g.attributes.color, white = new THREE.Color(0xeef4fb), t2 = new THREE.Color();
      const wet = L.sea || L.lake || L.river;
      for (let i = 0; i < ca.count; i++) { t2.setRGB(groundCols[i * 3], groundCols[i * 3 + 1], groundCols[i * 3 + 2]); if (on && !(wet && P.getY(i) < 0.15)) t2.lerp(white, 0.92); ca.setXYZ(i, t2.r, t2.g, t2.b); }
      ca.needsUpdate = true;
    }
    snow(false);
    function dispose() {
      scene.remove(root);
      root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    const showMade = on => { made.visible = !!on; };
    if (opts && opts.made === false) showMade(false);
    return { id, info: STAGES[id], group: root, groundAt: surfaceAt, snow, dispose, house, showMade };
  }

  global.HouseSkyStages = { build, forClimate, STAGES };
})(typeof window !== 'undefined' ? window : globalThis);
