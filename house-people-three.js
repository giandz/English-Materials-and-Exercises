/* ══════════════════════════════════════════════════════════════════════════
   house-people-three.js — a light crowd for the 3D city: the people of
   house-character-three.js, simplified. Same build (the same bone lengths, in
   the same proportions), the same walk, toon shading and outline, skin and hair
   colours, but with far fewer parts, a plain face (two eyes and a smile), no
   head textures and nothing else to load. Everyone is drawn with five draw
   calls, however many there are.

     const P = HousePeople3D.crowd(THREE, { scene, max: 300, height: 7 });
     P.begin();
     P.draw(look, { x, y, z, yaw, phase, stride, pose, t, scale });   // once for each person, every frame
     P.end(camera, renderer);

   look   HousePeople3D.look(seed, { shirt, hair })  who they are: worked out once, always the
          same for the same number; shirt and hair colours can be given
          HousePeople3D.person(spec)  one person as described (the walker of house-drive.js, see
          its readCharacter): clothes, hair, hat, glasses and beard of a character file, simplified
   yaw    radians, as the map turns
   run    true: running with long strides (false: walking, whatever the stride); left out: running when the stride is over 1.2: 0 = +x, π/2 = +z
   phase  the walk cycle (radians); stride 0 (standing) … 1 (walking) … 1.8 (running)
   pose   null · 'hail' (one arm up) · 'talk' (hands moving) · 'sit' (on a seat: thighs level, hands in the lap; y the floor)
          🏊 swimming (y: the water's surface): 'tread' (upright, treading water: the legs beating round, the hands sculling),
          'breast' (breaststroke: lying in the water, the frog kick and the arms' sweep, by phase), 'crawl' (front crawl:
          flat out, the flutter kick and the arms going round, by phase)
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const SKIN = ['#f7e0d2', '#f0cdb0', '#deb08a', '#bf8a5e', '#8e5d3d', '#553625'];
  const HAIR = ['#17120f', '#2e1f18', '#46301f', '#5e4128', '#9a7648', '#d6b77c', '#b5551f', '#9a9a98'];
  const TOP = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00897b', '#f5f5f5', '#37474f', '#ec407a'];
  const LEGS = ['#000066', '#37474f', '#212121', '#6d4c41', '#cccc66', '#455a64', '#1a3c5e'];
  const SHOE = ['#212121', '#f5f5f5', '#663300', '#c62828'];
  const FULL = 405;                         // px: an average person in the character files
  const LIN = {};
  const lin = hex => LIN[hex] || (LIN[hex] = (n => [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }))(parseInt(hex.slice(1), 16)));

  function look(seed, o) {
    let s = (seed * 2654435761) >>> 0; o = o || {};
    const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296, pick = a => a[Math.floor(rnd() * a.length)];
    rnd(); rnd();
    const fem = rnd() < 0.5, kid = rnd() < 0.1, skin = pick(SKIN), hair = o.hair || pick(HAIR), w = 0.92 + rnd() * 0.24;
    const L = { fem, kid, w, size: kid ? 0.74 : 0.94 + rnd() * 0.12, skin: lin(skin), hair: lin(hair), shirt: lin(o.shirt || pick(TOP)), legs: lin(pick(LEGS)), shoe: lin(pick(SHOE)) };
    const r = rnd();
    L.bottom = o.bottom || (fem ? (r < 0.22 ? 'dress' : r < 0.45 ? 'skirt' : r < 0.6 ? 'shorts' : 'trousers') : (r < 0.25 ? 'shorts' : 'trousers'));
    L.sleeve = rnd() < 0.4;                                         // long sleeves
    L.style = pick(fem ? ['long', 'bob', 'bun', 'tail', 'long', 'afro'] : ['short', 'short', 'crew', 'afro', 'bald', 'short']);
    if (rnd() < 0.15) { L.cap = lin(pick(TOP)); if (L.style === 'bun' || L.style === 'afro') L.style = 'short'; }
    L.bag = rnd() < 0.18 ? lin(pick(['#cc6600', '#1a3c5e', '#37474f', '#8e24aa'])) : null;
    return L;
  }
  /* the skirt of a dress, a skirt or a coat: how far down from the hips it goes (0: none) */
  const hemOf = L => L.hem != null ? L.hem : L.bottom === 'dress' ? 74 : L.bottom === 'skirt' ? 58 : 0;

  /* spec: { fem, kid, size, w, skin, hair, style, beard, hat: { kind, col }, glasses: { col }, bag, scarf, tie,
     upper: { col, arm (how much of the arm it covers, 0 … 1), bare ('top': a band across the chest, 'belly': a crop top), hem (how far it
     hangs below the hips), hood }, lower: { col, leg: 'long' | 'short' | 'bare', hem }, shoe: { col, boot } }; colours as #rrggbb */
  function person(q) {
    const c = h => (h ? lin(h) : null), u = q.upper || {}, l = q.lower || {}, s = q.shoe || {};
    return { fem: !!q.fem, kid: !!q.kid, w: q.w || 1, size: q.size || 1, skin: c(q.skin || '#deb08a'), hair: c(q.hair || '#2e1f18'), shirt: c(u.col || '#5d6b7a'), legs: c(l.col || '#5d6b7a'), shoe: c(s.col || q.skin || '#deb08a'),
      boot: !!s.boot, bottom: l.leg === 'short' ? 'shorts' : 'trousers', bareLegs: l.leg === 'bare', arm: u.arm == null ? 0.5 : u.arm, bare: u.bare || null, hood: !!u.hood,
      hem: Math.max(u.hem || 0, l.hem || 0), hemTop: (u.hem || 0) > (l.hem || 0), hipTop: !!u.onepiece || (u.hem || 0) > 50, style: q.style || 'short', beard: q.beard || null, hat: q.hat ? { kind: q.hat.kind, col: c(q.hat.col) } : null,
      glasses: q.glasses ? c(q.glasses.col) : null, bag: c(q.bag), scarf: c(q.scarf), tie: c(q.tie) };
  }

  function crowd(THREE, o) {
    o = o || {};
    const MAX = o.max || 300, U = (o.height || 7) / FULL, LINE = o.line == null ? 1.1 : o.line;
    const grad = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 3, 1);
    grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
    const TAPER = 'attribute vec2 aTaper;\n', bend = 'transformed.xz *= mix(vec2(1.0), aTaper, position.y);';
    const uni = { uLine: { value: LINE }, uPx: { value: 0.001 } };
    const solid = taper => {
      const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad });
      if (taper) m.onBeforeCompile = sh => { sh.vertexShader = TAPER + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + bend); };
      m.customProgramCacheKey = () => 'hp3-' + taper;
      return m;
    };
    /* the outline: the back faces, pushed out by a fixed number of screen pixels, in a darker shade */
    const line = taper => new THREE.ShaderMaterial({ uniforms: uni, side: THREE.BackSide,
      vertexShader: (taper ? TAPER : '') + `uniform float uLine, uPx; varying vec3 vCol;
        void main(){ vec3 p = position;${taper ? ' p.xz *= mix(vec2(1.0), aTaper, position.y);' : ''}
          vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vec3 n = normalize(mat3(instanceMatrix) * (normal / (s * s)));
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          wp.xyz += n * min(uLine * uPx * length(cameraPosition - wp.xyz), 0.16);
          vCol = instanceColor; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: 'varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol * 0.35, 1.0);\n#include <colorspace_fragment>\n}' });
    const tubeG = new THREE.CylinderGeometry(1, 1, 1, 9, 1, true).translate(0, 0.5, 0), ballG = new THREE.SphereGeometry(1, 10, 8);
    const group = new THREE.Group(); group.name = 'people';
    function set(geo, n, taper) {
      const g = geo.clone(), T = taper ? new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2) : null;
      if (T) { T.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aTaper', T); }
      const m = new THREE.InstancedMesh(g, solid(taper), n), l = new THREE.InstancedMesh(g, line(taper), n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      l.instanceMatrix = m.instanceMatrix; l.instanceColor = m.instanceColor;
      m.frustumCulled = l.frustumCulled = false; m.count = l.count = 0;
      group.add(m, l);
      return { m, l, T, n: 0, max: n, A: m.instanceMatrix.array, C: m.instanceColor.array };
    }
    const tubes = set(tubeG, MAX * 16, true), balls = set(ballG, MAX * 20, false);
    const shG = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
    const shade = new THREE.InstancedMesh(shG, new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.2, depthWrite: false }), MAX);
    shade.frustumCulled = false; shade.count = 0; shade.renderOrder = 2; group.add(shade);
    if (o.scene) o.scene.add(group);

    /* where the person being drawn is: local px (x to their right, y up, z forward) → the world.
       (right, up, forward is a left-handed frame, so X goes in the other way round: the shapes are the same either way) */
    let cy = 1, sy = 0, ox = 0, oy = 0, oz = 0, K = U, nS = 0, pc = 1, ps = 0, pv = 0;      // (pc, ps, pv: the body tipped forward about its hips, pv high: swimming)
    function put(S, X, Y, Z, at, col) {
      if (S.n >= S.max) return -1;
      const i = S.n++, A = S.A, j = i * 16, C = S.C;
      const w = (v, k, p) => {
        let x = v[0], y = v[1], z = v[2];
        if (ps) { if (p) y -= pv; const y2 = y * pc - z * ps; z = y * ps + z * pc; y = y2 + (p ? pv : 0); }      // (tipped forward: the head ahead, the front down)
        A[j + k] = (z * cy - x * sy) * K; A[j + k + 1] = y * K; A[j + k + 2] = (z * sy + x * cy) * K; A[j + k + 3] = p;
      };
      w([-X[0], -X[1], -X[2]], 0, 0); w(Y, 4, 0); w(Z, 8, 0); w(at, 12, 1);
      A[j + 12] += ox; A[j + 13] += oy; A[j + 14] += oz;
      C[i * 3] = col[0]; C[i * 3 + 1] = col[1]; C[i * 3 + 2] = col[2];
      return i;
    }
    const ball = (x, y, z, rx, ry, rz, col) => put(balls, [rx, 0, 0], [0, ry, 0], [0, 0, rz], [x, y, z], col);
    /* a limb from a to b, thick r0 → r1; d: how deep it is against how wide */
    function tube(a, b, r0, r1, col, d) {
      const Y = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(Y[0], Y[1], Y[2]) || 1, u = [Y[0] / l, Y[1] / l, Y[2] / l];
      let X = [1 - u[0] * u[0], -u[0] * u[1], -u[0] * u[2]]; const q = Math.hypot(X[0], X[1], X[2]) || 1; X = [X[0] / q, X[1] / q, X[2] / q];
      const Z = [X[1] * u[2] - X[2] * u[1], X[2] * u[0] - X[0] * u[2], X[0] * u[1] - X[1] * u[0]], e = r0 * (d || 1);
      const i = put(tubes, [X[0] * r0, X[1] * r0, X[2] * r0], Y, [Z[0] * e, Z[1] * e, Z[2] * e], a, col);
      if (i >= 0) tubes.T.array[i * 2] = tubes.T.array[i * 2 + 1] = r1 / r0;
    }
    const EYE = lin('#1d1512'), LIP = lin('#a03a35');

    function draw(L, p) {
      const k = L.size * (p.scale == null ? 1 : p.scale);
      if (k < 0.05 || nS >= MAX) return;
      K = U * k; cy = Math.cos(p.yaw); sy = Math.sin(p.yaw); ox = p.x; oz = p.z;
      const W = L.w, st = Math.min(1.8, p.stride || 0), ph = p.phase || 0, run = p.run != null ? !!p.run && st > 0.4 : st > 1.2, long = run && p.run != null, s = Math.sin(ph), D = Math.PI / 180;
      const TH = 86, SH = 82, hx = (L.fem ? 17 : 15.5) * W;
      /* the walk of house-character-three.js: thigh and shin angles, front to back */
      const sit = p.pose === 'sit';                     /* sitting (on a bench): thighs level, shins straight down, hands in the lap */
      const sw = p.pose === 'tread' || p.pose === 'breast' || p.pose === 'crawl' ? p.pose : null, tt = p.t || 0;
      // 🏊 the strokes: u, the stroke's cycle (0–1) — the breaststroke's glide, pull and kick go by it
      const u = (((ph / (2 * Math.PI)) % 1) + 1) % 1, kick = u < 0.5 ? 0 : u < 0.8 ? (u - 0.5) / 0.3 : 1 - (u - 0.8) / 0.2;
      const legAt = (sd, hip, knee, out) => { const kn = [sd * (hx + out), -TH * Math.cos(hip), TH * Math.sin(hip)], a = hip - knee; return [kn, [sd * (hx + out * 0.7) * 0.95, kn[1] - SH * Math.cos(a), kn[2] + SH * Math.sin(a)], a]; };
      const A = (long ? 52 : run ? 38 : 24) * Math.min(1, st), leg = sd => {      /* long: a runner's long strides (p.run) */
        if (sit) { const kn = [sd * hx, 0, TH]; return [kn, [sd * hx * 0.95, -SH, TH + 4], 0]; }
        if (sw === 'tread') { const q = tt * 4.2 + (sd > 0 ? 0 : Math.PI); return legAt(sd, (32 + 12 * Math.sin(q)) * D, (62 + 30 * Math.cos(q)) * D, 8); }      // the eggbeater
        if (sw === 'breast') return legAt(sd, (4 + 34 * kick) * D, (4 + 112 * kick) * D, 26 * kick);                                        // the frog kick
        if (sw === 'crawl') { const q = ph * 1.6 + (sd > 0 ? 0 : Math.PI); return legAt(sd, 13 * Math.sin(q) * D, (8 + 14 * Math.max(0, Math.cos(q))) * D, 0); }   // the flutter kick
        const q = ph + (sd > 0 ? 0 : Math.PI), hip = A * Math.sin(q) * D, knee = ((run ? 18 : 5) + (long ? 95 : run ? 70 : 34) * Math.max(0, Math.cos(q))) * Math.min(1, st) * D;
        const kn = [sd * hx, -TH * Math.cos(hip), TH * Math.sin(hip)], a = hip - knee;
        return [kn, [sd * hx * 0.95, kn[1] - SH * Math.cos(a), kn[2] + SH * Math.sin(a)], a];
      };
      const R = leg(1), Q = leg(-1), low = Math.min(R[1][1], Q[1][1]) - 19, H = sw ? TH + SH + 19 : -low;      // the hips' height: the lower foot on the floor
      oy = p.y; pc = 1; ps = 0;
      if (sw) {                                          // 🏊 in the water: upright to the shoulders, or lying in it (tipped forward about the hips)
        const tip = sw === 'tread' ? 0.12 : sw === 'breast' ? 1.12 + 0.22 * (u > 0.75 || u < 0.05 ? 1 : 0) : 1.5;
        pc = Math.cos(tip); ps = Math.sin(tip); pv = H;
        oy = p.y - (sw === 'tread' ? H + 100 : H + 8) * K;
      }
      const up = v => [v[0], v[1] + H, v[2]], lean = (run ? 14 : 3 * Math.min(1, st)) * D, hemL = hemOf(L), hemC = L.bottom === 'dress' || L.hemTop ? L.shirt : L.legs, skirt = L.hem != null ? !!L.bareLegs : hemL > 0;
      [[1, R], [-1, Q]].forEach(([sd, g]) => {
        const hip = [sd * hx, H, 0], kn = up(g[0]), an = up(g[1]), bare = skirt || L.bottom === 'shorts', c = skirt ? L.skin : L.legs;
        if (L.bottom === 'shorts') { const m = [(hip[0] + kn[0]) / 2, (hip[1] + kn[1]) / 2 - 12, hip[2] + (kn[2] - hip[2]) * 0.64]; tube(hip, m, 17 * W, 15.5 * W, L.legs); tube(m, kn, 13 * W, 11.5 * W, L.skin); }
        else tube(hip, kn, 16 * W, 12.5 * W, c);
        ball(kn[0], kn[1], kn[2], 12 * W, 12 * W, 12 * W, bare ? L.skin : L.legs);
        tube(kn, an, 12 * W, 9 * W, bare ? L.skin : L.legs);
        if (L.boot) tube([kn[0] + (an[0] - kn[0]) * 0.6, kn[1] + (an[1] - kn[1]) * 0.6, kn[2] + (an[2] - kn[2]) * 0.6], an, 13 * W, 11 * W, L.shoe);
        const f = Math.max(-0.5, Math.min(0.5, g[2])), hy = an[1] - 11;
        put(balls, [10.5, 0, 0], [0, 9 * Math.cos(f), 9 * Math.sin(f)], [0, -20 * Math.sin(-f), 20 * Math.cos(f)], [an[0], hy, an[2] + 10], L.shoe);
      });
      /* the trunk, leaning a little into the walk */
      const tz = y => Math.sin(lean) * (y - H), WA = H + 30, SHO = H + 112, cw = (L.fem ? 29 : 34) * W, ww = (L.fem ? 23 : 29) * W, hw = (L.fem ? 32 : 30) * W;
      const low2 = L.bottom === 'dress' || L.hipTop ? L.shirt : L.legs, belly = L.bare ? L.skin : L.shirt;
      ball(0, H + 4, 0, hw, 20, hw * 0.68, low2);
      tube([0, H + 4, 0], [0, WA + 8, tz(WA)], hw, ww, low2, 0.66);
      if (hemL) { const hem = Math.max(6, H - hemL), sw = hw + (hemL < 45 ? 5 : 10 + Math.max(0, hemL - 74) * 0.08) + 12 * Math.min(1, st) * Math.min(1, hemL / 58); tube([0, H + 12, 0], [0, hem, 0], hw + (hemL < 45 ? 2 : 0), sw, hemC, 0.8); }
      tube([0, WA - 4, tz(WA)], [0, SHO - 12, tz(SHO)], ww + 1, cw, belly, 0.66);
      if (L.bare) tube([0, WA + (L.bare === 'top' ? 42 : 30), tz(WA + 35)], [0, WA + (L.bare === 'top' ? 60 : 72), tz(SHO)], cw + 0.5, cw + 1.5, L.shirt, 0.67);
      ball(0, SHO - 12, tz(SHO), cw + 2, 14, cw * 0.66, L.bare === 'top' ? L.skin : L.shirt);
      if (L.tie) { const y = SHO - 8, f = cw * 0.66 + 3; tube([0, y, tz(y) + f - 2], [0, y - 62, tz(y - 62) + f], 3.2, 6, L.tie, 0.4); }
      if (L.scarf) ball(0, SHO + 4, tz(SHO) + 1, 19, 9, 18, L.scarf);
      if (L.bag) { const y = WA + 46; put(balls, [24, 0, 0], [0, 34, 0], [0, 0, 14], [0, y, tz(y) - cw * 0.66 - 9], L.bag); }
      /* arms: swinging against the legs; hailing a taxi; talking */
      const sh = (L.fem ? 34 : 40) * W, t = p.t || 0;
      [1, -1].forEach(sd => {
        let a = -(run ? 45 : 24) * Math.min(1, st) * Math.sin(ph + (sd > 0 ? 0 : Math.PI)) * D, e = (run ? 85 : 16) * D, out = 7 * D;
        const S = [sd * sh, SHO - 14, tz(SHO)];
        let el, ha;
        if (p.pose === 'hail' && sd > 0) { const w = Math.sin(t * 7) * 8; el = [S[0] + 22, S[1] + 50, S[2] + 12]; ha = [el[0] + 4 + w, el[1] + 52, el[2] + 6]; }
        else if (sw) {                                   // 🏊 the arms: sculling, the breaststroke's sweep, the crawl's windmill
          const lerp = (a2, b2, f) => a2.map((v, i) => v + (b2[i] - v) * f), sm2 = f => f * f * (3 - 2 * f);
          if (sw === 'tread') { const w = tt * 4.2 + sd; el = [S[0] + sd * 44, S[1] - 26, S[2] + 18]; ha = [el[0] + sd * 28 * Math.cos(w), el[1] - 8, el[2] + 30 + 12 * Math.sin(w)]; }
          else if (sw === 'breast') {
            const ext = [sd * 12, SHO + 112, tz(SHO) + 26], side = [sd * 82, SHO + 22, tz(SHO) + 40], chest = [sd * 14, SHO - 10, tz(SHO) + 44];
            ha = u < 0.35 ? lerp(ext, side, sm2(u / 0.35)) : u < 0.55 ? lerp(side, chest, sm2((u - 0.35) / 0.2)) : u < 0.75 ? lerp(chest, ext, sm2((u - 0.55) / 0.2)) : ext;
            el = [(S[0] + ha[0]) / 2 + sd * 18, (S[1] + ha[1]) / 2, (S[2] + ha[2]) / 2 + 16];
          } else {
            const a2 = ph * 0.8 + (sd > 0 ? 0 : Math.PI), c2 = Math.cos(a2), s2 = Math.sin(a2);
            ha = [S[0] + sd * 6, S[1] + 108 * c2, S[2] + 100 * s2];
            el = [(S[0] + ha[0]) / 2 + sd * 22, (S[1] + ha[1]) / 2, (S[2] + ha[2]) / 2 + (s2 < 0 ? -26 : 10)];      // (over the water: the elbow high)
          }
        }
        else {
          if (p.pose === 'talk') { a = (10 + 8 * Math.sin(t * 2.1 + sd)) * D; e = (70 + 26 * Math.sin(t * 3.3 + sd * 1.7)) * D; }
          if (sit) { a = 22 * D; e = 58 * D; out = 4 * D; }
          el = [S[0] + sd * 58 * Math.sin(out), S[1] - 58 * Math.cos(a), S[2] + 58 * Math.sin(a)];
          ha = [el[0] + sd * 2, el[1] - 52 * Math.cos(a + e), el[2] + 52 * Math.sin(a + e)];
        }
        const arm = L.arm == null ? (L.sleeve ? 1 : 0.5) : L.arm, up2 = arm > 0 ? L.shirt : L.skin, lo2 = arm > 0.6 ? L.shirt : L.skin;
        ball(S[0], S[1], S[2], 12.5 * W, 12.5 * W, 12.5 * W, up2);
        tube(S, el, 12 * W, 10 * W, up2);
        ball(el[0], el[1], el[2], 9.8 * W, 9.8 * W, 9.8 * W, lo2);
        tube(el, ha, 9.6 * W, 7.6 * W, lo2);
        ball(ha[0], ha[1], ha[2], 10, 11, 9, L.skin);
      });
      /* neck, head, hair (a little bigger than life, so faces read from far away) */
      const hz = tz(SHO) + 3, hy = SHO + 44, r = 35;
      tube([0, SHO - 8, tz(SHO)], [0, SHO + 20, hz], 11, 10, L.skin);
      ball(0, hy, hz, r * 0.9, r, r * 0.92, L.skin);
      [1, -1].forEach(sd => { ball(sd * 12, hy + 3, hz + r * 0.82, 3.6, 5, 3, EYE); ball(sd * r * 0.9, hy - 1, hz - 2, 4.5, 7.5, 5, L.skin); });
      ball(0, hy - 13, hz + r * 0.78, 7.5, 2.2, 3, LIP); ball(0, hy - 4, hz + r * 0.9, 3.6, 4.5, 4.5, L.skin);
      const h = L.hair, S = L.style;
      if (S !== 'bald') {
        const t2 = S === 'crew' || L.hat && L.hat.kind !== 'band' ? 1.5 : 4.5;
        ball(0, hy + 8, hz - 6, r * 0.92 + t2, r * 0.86 + t2, r * 0.9 + t2, h);
        if (S === 'long') { tube([0, hy + 4, hz - 15], [0, hy - 72, hz - 21], 33, 29, h, 0.52); ball(0, hy - 72, hz - 21, 29, 9, 15, h); }
        if (S === 'bob') { tube([0, hy + 6, hz - 10], [0, hy - 28, hz - 12], 37, 35, h, 0.74); ball(0, hy - 28, hz - 12, 35, 8, 26, h); }
        if (S === 'bun') ball(0, hy + 38, hz - 18, 15, 14, 15, h);
        if (S === 'tail') { ball(0, hy + 10, hz - 40, 9, 9, 9, h); tube([0, hy + 10, hz - 42], [0, hy - 44, hz - 48], 10, 5, h); }
        if (S === 'afro') ball(0, hy + (L.hat ? 4 : 15), hz - 10, r * 1.28, r * (L.hat ? 0.85 : 1.16), r * 1.14, h);
        if (S === 'curly') { ball(0, hy + 12, hz - 8, r * 1.1, r * (L.hat ? 0.8 : 1), r * 1.04, h); }
        if (S === 'quiff' && !L.hat) ball(0, hy + 32, hz + 6, 24, 14, 24, h);
        if (S === 'pigtails') [1, -1].forEach(sd => { ball(sd * 34, hy + 4, hz - 8, 8, 8, 8, h); tube([sd * 35, hy + 4, hz - 9], [sd * 39, hy - 62, hz - 6], 9, 5, h); });
      }
      if (L.beard) {
        if (L.beard !== 'beard') ball(0, hy - 8.5, hz + r * 0.86, 10, 3, 3.5, h);
        if (L.beard === 'goatee') ball(0, hy - 27, hz + r * 0.6, 9, 9, 8, h);
        if (L.beard === 'beard' || L.beard === 'full') { ball(0, hy - 18, hz + 6, r * 0.9, r * (L.beard === 'full' ? 0.72 : 0.52), r * 0.86, h); ball(0, hy - 14, hz + r * 0.93, 8, 2.4, 3, LIP); ball(0, hy - 7, hz + r * 0.86, 12, 3.4, 4, h); }
      }
      if (L.glasses) [1, -1].forEach(sd => { ball(sd * 12.5, hy + 3, hz + r * 0.88, 9.5, 7.5, 3.4, L.glasses); tube([sd * 20, hy + 4, hz + r * 0.78], [sd * r * 0.92, hy + 3, hz - 4], 1.6, 1.6, L.glasses); });
      if (L.hood) { ball(0, hy + 4, hz - 9, r + 8, r + 9, r + 4, L.shirt); ball(0, hy - 34, hz - 10, r, 16, r * 0.8, L.shirt); }
      if (L.hat) {
        const K2 = L.hat.kind, C2 = L.hat.col, brim = (w, d, y) => ball(0, hy + (y || 13), hz - 3, r + w, 2.6, r + d, C2);
        if (K2 === 'cap') { ball(0, hy + 13, hz - 4, r + 5, r * 0.86 + 5, r + 4, C2); ball(0, hy + 14, hz + r + 4, 23, 3, 17, C2); }
        else if (K2 === 'beanie') { ball(0, hy + 13, hz - 4, r + 4, r + 4, r + 4, C2); tube([0, hy + 9, hz - 4], [0, hy + 19, hz - 4], r + 5, r + 5, C2); }
        else if (K2 === 'wide') { brim(26, 26); ball(0, hy + 15, hz - 3, r + 2, r * 0.82, r + 2, C2); }
        else if (K2 === 'hard') { brim(8, 12); ball(0, hy + 14, hz - 3, r + 5, r * 0.95, r + 5, C2); }
        else if (K2 === 'fedora') { brim(17, 18); tube([0, hy + 13, hz - 3], [0, hy + 43, hz - 3], r + 2, r - 6, C2); ball(0, hy + 43, hz - 3, r - 6, 4, r - 6, C2); }
        else if (K2 === 'band') tube([0, hy + 13, hz - 3], [0, hy + 20, hz - 3], r + 5, r + 4, C2);
        else if (K2 === 'phones') { [1, -1].forEach(sd => { ball(sd * (r + 3), hy, hz - 2, 7, 12, 11, C2); tube([sd * (r + 4), hy + 4, hz - 2], [sd * r * 0.72, hy + 34, hz - 2], 3.5, 3.5, C2); }); tube([-r * 0.74, hy + 34, hz - 2], [r * 0.74, hy + 34, hz - 2], 3.5, 3.5, C2); }
        else if (K2 === 'mask') { ball(0, hy + 17, hz - 1, r + 3, r - 8, r + 2, C2); ball(0, hy - 16, hz, r + 1, r - 12, r + 2.5, C2); ball(0, hy, hz - 10, r + 3, r + 3, r - 3, C2); }
      }
      if (L.cap) { ball(0, hy + 13, hz - 4, r + 5, r * 0.86 + 5, r + 4, L.cap); ball(0, hy + 14, hz + r + 4, 23, 3, 17, L.cap); }
      const si = nS++, a2 = shade.instanceMatrix.array, j = si * 16, rr = sw ? 0 : 44 * K;
      a2.fill(0, j, j + 16); a2[j] = rr; a2[j + 5] = 1; a2[j + 10] = rr; a2[j + 12] = ox; a2[j + 13] = p.y + 0.12; a2[j + 14] = oz; a2[j + 15] = 1;
    }
    const v2 = new THREE.Vector2();
    return {
      group, draw,
      begin() { tubes.n = balls.n = nS = 0; },
      end(camera, renderer) {
        uni.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, renderer.getSize(v2).y);
        [tubes, balls].forEach(S => { S.m.count = S.l.count = S.n; S.m.instanceMatrix.needsUpdate = S.m.instanceColor.needsUpdate = true; if (S.T) S.T.needsUpdate = true; });
        shade.count = nS; shade.instanceMatrix.needsUpdate = true;
      },
      get count() { return nS; }
    };
  }
  global.HousePeople3D = { crowd, look, person, SKIN, HAIR, TOP };
})(typeof window !== 'undefined' ? window : globalThis);
