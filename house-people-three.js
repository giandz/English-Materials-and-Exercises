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
          🧎 'crouch' (knees bent deep, leaning in; with a stride: crouch-walking) · 'prone' (lying on the front, on the
          elbows; with a stride: the military crawl, a knee and the other elbow drawn up in turn)
          🦘 'jump' (in the air, y: how high: air 0–1 through the jump, leap true: legs split, as from a walk or a run;
          else a hop: the knees drawn up, the arms up; ground: where the shadow falls) · 'roll' (a forward roll, tucked: roll, the turn so far, radians)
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
    let hc = 1, hs = 0, hy0 = 0, hz0 = 0, tc = 1, ts = 0, ty0 = 0;
    // (cu: the back curled forward, as much as cu by the shoulders, bending from the hips at cuY up: rolling)
    let cu = 0, cuY = 0, cuSkip = false, h2c = 1, h2s = 0, h2y = 0, h2z = 0;      // (h2: the head alone, about the top of the neck, before the nod)
    const cuA = y => cu ? cu * Math.max(0, Math.min(1.25, (y - cuY) / 112)) : 0;
    const cuP = v => { const a = cuA(v[1]); if (!a) return v; const c = Math.cos(a), s = Math.sin(a), y = v[1] - cuY, z = v[2]; return [v[0], cuY + y * c - z * s, y * s + z * c]; };      // (tc, ts: the upper body leaning forward about the hips at ty0: running)                // (the head alone, nodded forward (hs > 0) or back about the neck at (hy0, hz0), before the body's tip)
    function put(S, X, Y, Z, at, col) {
      if (S.n >= S.max) return -1;
      const i = S.n++, A = S.A, j = i * 16, C = S.C, ia = cuSkip ? 0 : cuA(at[1]), ic = Math.cos(ia), is = Math.sin(ia);
      const w = (v, k, p) => {
        let x = v[0], y = v[1], z = v[2];
        if (h2s) { if (p) { y -= h2y; z -= h2z; } const y1 = y * h2c - z * h2s; z = y * h2s + z * h2c; y = y1; if (p) { y += h2y; z += h2z; } }
        if (hs) { if (p) { y -= hy0; z -= hz0; } const y1 = y * hc - z * hs; z = y * hs + z * hc; y = y1; if (p) { y += hy0; z += hz0; } }
        if (ia) { if (p) y -= cuY; const y1 = y * ic - z * is; z = y * is + z * ic; y = y1 + (p ? cuY : 0); }
        if (ts) { if (p) y -= ty0; const y1 = y * tc - z * ts; z = y * ts + z * tc; y = y1 + (p ? ty0 : 0); }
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
      if (cu) { a = cuP(a); b = cuP(b); }          // (each end as far round the curl as it is)
      const Y = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(Y[0], Y[1], Y[2]) || 1, u = [Y[0] / l, Y[1] / l, Y[2] / l];
      let X = [1 - u[0] * u[0], -u[0] * u[1], -u[0] * u[2]]; const q = Math.hypot(X[0], X[1], X[2]) || 1; X = [X[0] / q, X[1] / q, X[2] / q];
      const Z = [X[1] * u[2] - X[2] * u[1], X[2] * u[0] - X[0] * u[2], X[0] * u[1] - X[1] * u[0]], e = r0 * (d || 1);
      cuSkip = !!cu; const i = put(tubes, [X[0] * r0, X[1] * r0, X[2] * r0], Y, [Z[0] * e, Z[1] * e, Z[2] * e], a, col); cuSkip = false;
      if (i >= 0) tubes.T.array[i * 2] = tubes.T.array[i * 2 + 1] = r1 / r0;
    }
    const EYE = lin('#1d1512'), LIP = lin('#a03a35');

    const TWO = 2 * Math.PI, wrapP = a => ((a % TWO) + TWO) % TWO, mixN = (a, b, f) => a + (b - a) * f, smooth = f => f * f * (3 - 2 * f);
    // a two-bone limb from A toward T (l1, l2 long), its middle joint bending toward bend: { m: the joint, e: the end }
    function ik(A, T, l1, l2, bend) {
      const dx = T[0] - A[0], dy = T[1] - A[1], dz = T[2] - A[2], d = Math.hypot(dx, dy, dz) || 1e-6, dc = Math.min(d, l1 + l2 - 0.01);
      const u = [dx / d, dy / d, dz / d], a = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
      const bd = bend[0] * u[0] + bend[1] * u[1] + bend[2] * u[2], b = [bend[0] - u[0] * bd, bend[1] - u[1] * bd, bend[2] - u[2] * bd], bl = Math.hypot(b[0], b[1], b[2]) || 1;
      return { m: [A[0] + u[0] * a + b[0] / bl * h, A[1] + u[1] * a + b[1] / bl * h, A[2] + u[2] * a + b[2] / bl * h], e: [A[0] + u[0] * dc, A[1] + u[1] * dc, A[2] + u[2] * dc] };
    }
    /* the legs of a pose, and how it goes over the ground: lam, how far it goes for each radian of phase (local px), and c,
       how far ahead of where it is going evenly it is just now — what a foot (a knee, an elbow, a hand) on the ground
       needs, so that it does not slide: the body goes as the limbs on the ground push it, unevenly if need be */
    function body(L, p) {
      const D = Math.PI / 180, TH = 86, SH = 82, W = L.w, hx = (L.fem ? 17 : 15.5) * W;
      const st = Math.min(1.8, p.stride || 0), ph = p.phase || 0, run = p.run != null ? !!p.run && st > 0.4 : st > 1.2, long = run && p.run != null, m = Math.min(1, st);
      const pose = p.pose, sit = pose === 'sit', sw = pose === 'tread' || pose === 'breast' || pose === 'crawl' ? pose : null, tt = p.t || 0;
      const crouch = pose === 'crouch', prone = pose === 'prone', fast = !!p.fast, jump = pose === 'jump', roll = pose === 'roll', leap = jump && !!p.leap;
      const tuck = jump ? Math.sin(Math.PI * Math.min(1, Math.max(0, p.air || 0))) : 0, rt = roll ? (p.tuck == null ? 1 : p.tuck) : 0;
      const u = (((ph / TWO) % 1) + 1) % 1, kick = u < 0.5 ? 0 : u < 0.8 ? (u - 0.5) / 0.3 : 1 - (u - 0.8) / 0.2;
      const legAt = (sd, hip, knee, out) => { const kn = [sd * (hx + out), -TH * Math.cos(hip), TH * Math.sin(hip)], a = hip - knee; return [kn, [sd * (hx + out * 0.7) * 0.95, kn[1] - SH * Math.cos(a), kn[2] + SH * Math.sin(a)], a]; };
      const side = sd => sd > 0 ? 0 : Math.PI;
      const g = { D, TH, SH, W, hx, st, ph, run, long, m, sit, sw, tt, crouch, prone, fast, jump, roll, leap, tuck, rt, u, kick, H: null, tip: 0, gh: 0, lean: (run ? 0 : 3 * m) * D, torso: 0, headTilt: 0, lam: 0, c: 0, F: 0, A: 0 };
      if (sit) { g.leg = sd => { const kn = [sd * hx, 0, TH]; return [kn, [sd * hx * 0.95, -SH, TH + 4], 0]; }; }
      else if (sw) {
        g.H = TH + SH + 19;
        g.leg = sd => {
          if (sw === 'tread') { const q = tt * 4.2 + side(sd); return legAt(sd, (32 + 12 * Math.sin(q)) * D, (62 + 30 * Math.cos(q)) * D, 8); }      // the eggbeater
          if (sw === 'breast') return legAt(sd, (4 + 34 * kick) * D, (4 + 112 * kick) * D, 26 * kick);                                        // the frog kick
          const q = ph * 1.6 + side(sd); return legAt(sd, 13 * Math.sin(q) * D, (8 + 14 * Math.max(0, Math.cos(q))) * D, 0);                // the flutter kick
        };
      }
      else if (crouch) {
        /* 🧎 crouching: still, a deep crouch (the head about as high as the shoulders when crouch-walking fast); slow, the
           same height, short steps; fast (p.fast), higher, longer steps, the head bowed. The feet flat, each on the ground
           going back evenly under the body (so the body goes evenly), then lifted and brought forward */
        const F = fast ? m : 0, Hc = mixN(58, 103, F), Z = m * mixN(34, 64, F), fb = mixN(16, 8, F) + Z * mixN(0.45, 0.1, F), lift = m * mixN(14, 28, F);      // (low: the steps mostly ahead, so the knee behind stays off the ground)      // (long, slow strides)
        Object.assign(g, { F, H: Hc, lean: 0, torso: 45 * D * F, crouchLean: 40,      /* (the upper body turned forward from the hips, not slanted, so the chest keeps its length: slow and still as the 40° slant looked, fast 45°) */ headTilt: 22.5 * D, bob: mixN(3, 4, F), lam: Z > 0.3 ? 2 * Z / Math.PI : 0 });
        g.leg = sd => {
          const pr = wrapP(ph + side(sd) - Math.PI / 2); let fz, fy = 0;
          if (pr < Math.PI) fz = fb + Z * (1 - 2 * pr / Math.PI); else { const v = (pr - Math.PI) / Math.PI; fz = fb - Z + 2 * Z * smooth(v); fy = lift * Math.sin(Math.PI * v); }
          const j = ik([sd * hx, 0, 0], [sd * (hx * 0.95 + 35), 19 - Hc + fy, fz], TH, SH, [sd * mixN(1.1, 0.25, F), 0, 1]);      // (low: the knees well apart)      // (the feet a head's width further apart)
          if (!g.nin) return [j.m, j.e, 0];
          /* 🥷 still: the ninja's crouch: the foot that was ahead at the last step (g.lead) flat ahead, its knee up; the other
             knee down on the ground, on the ball of that foot behind (blended away as it sets off) */
          let kn, an, fa = 0;
          if (sd === g.lead) { const q = ik([sd * hx, 0, 0], [sd * (hx * 0.95 + 39), 19 - Hc, 30], TH, SH, [sd * 0.2, 0, 1]); kn = q.m; an = q.e; }
          else { const ky = -(Hc - 13), kz = Math.sqrt(Math.max(0, TH * TH - ky * ky - 1600)); kn = [sd * (hx + 40), ky, kz]; an = [sd * (hx + 38), kn[1] + 14, kn[2] - Math.sqrt(SH * SH - 196)]; fa = -0.9; }
          const w = g.nin, L3 = (a, b) => a.map((v, i) => v + (b[i] - v) * w);
          return [L3(j.m, kn), L3(j.e, an), fa * w];
        };
        g.nin = p.handsDown ? 0 : 1 - smooth(Math.min(1, m * 1.4));
        { const sl = (40 + (p.handsDown ? 14 : 10 * g.nin)) * D; g.torso = mixN(Math.atan(Math.sin(sl)), 45 * D, F); }      // (still: leaning in 10° more; going down to the ground: both hands down)
        { const fzOf = sd => { const pr = wrapP(ph + side(sd) - Math.PI / 2); return pr < Math.PI ? 1 - 2 * pr / Math.PI : -1 + 2 * smooth((pr - Math.PI) / Math.PI); }; g.lead = fzOf(1) >= fzOf(-1) ? 1 : -1; }      // (which foot is ahead: the phase stays where the last step left it)
      }
      else if (prone) {
        /* 🐛 the crawl: on the front, the head up to look ahead; each elbow on the ground pulling evenly half the time, then
           lifted and reaching ahead, each knee with the other elbow (the body goes evenly, the knees and elbows stay where
           they are on the ground). Slow: the body an eighth of a head off the ground, the knees and elbows out wide; fast
           (p.fast): the knees drawn in, the elbows under the shoulders, the body half a head off the ground. The feet turned
           out, on their insides */
        const E = (fast ? 72 : 62) * m, t = 1.5, c2 = Math.cos(t), s2 = Math.sin(t), gh = 22 + (fast ? 35 : 9);
        const zAt = (yRel, hgt) => (yRel * c2 + gh - hgt) / s2;          // (how far down the tipped frame's z: so high off the ground, so far along the body from the hips)
        const f0 = q => { const pr = wrapP(q - Math.PI / 2); return pr < Math.PI ? 1 - pr / Math.PI : smooth((pr - Math.PI) / Math.PI); };
        const up0 = q => { const pr = wrapP(q - Math.PI / 2); return pr < Math.PI ? 0 : Math.sin(pr - Math.PI); };
        Object.assign(g, { H: TH + SH + 19, tip: t, gh, lean: 0, headTilt: -1.15 + 30 * D, bob: fast ? 4 : 3, lam: E / Math.PI, E, zAt, footOut: true });
        g.reach = sd => { const q = ph + (sd > 0 ? Math.PI : 0); return { d: E * f0(q), lift: 8 * m * up0(q) }; };
        g.leg = sd => {
          const q = ph + side(sd), f = f0(q), yk = (fast ? -68 : -82) + E * f, zk = zAt(yk, 12 + 6 * m * up0(q)), out = Math.sqrt(Math.max(0, TH * TH - yk * yk - zk * zk));
          const kn = [sd * (hx + out), yk, zk], ya = yk - SH * 0.96;
          return [kn, [kn[0] - sd * 6 * f * m, ya, zAt(ya, 13)], 0];
        };
      }
      else if (pose === 'throw') {
        /* 🦵 from the squat on the hands to the plank (p.u 0 → 1; back again to get up): the legs thrown back and the body
           tipping down as one, each leg worked out from where its foot is (no leg longer or shorter than it is), the
           hands staying on the ground */
        const u = smooth(Math.min(1, Math.max(0, p.u || 0))), tP = 1.155, t = tP * u, c2 = Math.cos(t), s2 = Math.sin(t), Hp = TH + SH + 19;
        const gh = mixN(58, Hp * Math.cos(tP) + 4, u), loc = (f, h) => [h * c2 + f * s2, -h * s2 + f * c2];
        Object.assign(g, { H: Hp, tip: t, gh, lean: 0, torso: Math.atan(Math.sin(54 * D)) * (1 - u), headTilt: mixN(7.5 * D, -0.5, u), throwU: u, loc });
        g.leg = sd => {
          const f = mixN(16, -(TH + SH) * Math.sin(tP), u), h = mixN(19, gh - (TH + SH) * Math.cos(tP), u) + 34 * Math.sin(Math.PI * u);
          const [y, z] = loc(f, h - gh), j = ik([sd * hx, 0, 0], [sd * mixN(hx * 0.95 + 35, hx * 0.95, u), y, z], TH, SH, [sd * mixN(1.1, 0.1, u), 0, 1]);
          return [j.m, j.e, 0];
        };
      }
      else if (pose === 'plank') {
        /* going down to the ground: on the hands, the arms straight, the legs thrown back, the body straight from the toes
           to the shoulders (then down onto the front) */
        const t = 1.155;
        Object.assign(g, { H: TH + SH + 19, tip: t, lean: 0, headTilt: -0.5, plank: true });
        g.gh = g.H * Math.cos(t) + 4;
        g.leg = sd => legAt(sd, 0, 4 * D, 2);
      }
      else if (roll) {
        Object.assign(g, { H: TH + SH + 19, lean: 0, torso: Math.atan(Math.sin(mixN(0, 52, rt) * D)), headTilt: mixN(-0.25, 0.55, rt) });      // (turned, not slanted: the chest keeps its length)
        g.leg = sd => legAt(sd, mixN(-14, 122, rt) * D, mixN(6, 140, rt) * D, 4);      // (stretched out: the legs a little behind, as they push off)
        // coming round to the end, the back and the head come up out of the tuck (onto the feet, not the face)
        const ar = ((p.roll || 0) % TWO + TWO) % TWO, rise = rt > 0 && (p.roll || 0) > 3 ? smooth(Math.min(1, Math.max(0, (ar - 5.0) / (TWO - 5.0)))) : 0;
        g.rise = rise; g.torso *= 1 - 0.75 * rise; g.headTilt = mixN(g.headTilt, 0.15, rise);
      }
      else if (jump) {
        Object.assign(g, { H: TH + SH + 19, lean: (leap ? 12 : 4) * D });
        g.leg = sd => leap ? (sd > 0 ? legAt(sd, (20 + 34 * tuck) * D, (10 + 14 * tuck) * D, 0) : legAt(sd, -(14 + 24 * tuck) * D, (30 + 50 * tuck) * D, 0)) : legAt(sd, 40 * tuck * D, 84 * tuck * D, 3);
      }
      else {
        /* the walk and the run: each foot on the ground going back evenly under the body (so it goes evenly, the foot
           where it is), then lifted (higher running) and brought forward; the hips as high as the leg on the ground
           lets them (they rise and fall a little), the knees bent to suit (both legs worked out from the feet) */
        const Z = m * (long ? 124 : run ? 112 : 92), lift = m * (long ? 74 : run ? 54 : 22), legL = (TH + SH) * (run ? 0.97 : 0.99);      // (long, slow strides)
        // running, the whole body leans into it (about 30°): the upper body from the hips (g.torso), the feet a little behind them
        const back = run ? 14 * m : 0;
        const foot = sd => { const pr = wrapP(ph + side(sd) - Math.PI / 2); if (pr < Math.PI) return { z: Z * (1 - 2 * pr / Math.PI) - back, y: 0, v: -1 };
          const v = (pr - Math.PI) / Math.PI; return { z: -Z + 2 * Z * smooth(v) - back, y: lift * Math.sin(Math.PI * v), v }; };
        // the hips: walking, rising a little over the foot on the ground; running, hardly at all (the knee takes it: no bouncing)
        const on = Math.cos(ph) < 0 ? foot(1) : foot(-1), lo = Math.sqrt(Math.max(legL * legL - (Z + back) ** 2, (legL * 0.64) ** 2)), hi = Math.sqrt(Math.max(legL * legL - on.z * on.z, (legL * 0.7) ** 2)), Hh = lo + (hi - lo) * (run ? 0.25 : 0.45);
        g.H = Hh + 19; g.lam = Z > 0.3 ? 2 * Z / Math.PI : 0; g.bob = long ? 5 : run ? 4.5 : 2.5; g.torso = run ? 30 * D * m : 0;      // (running only: not the fast crouch or crawl)
        g.leg = sd => {
          const f = foot(sd), j = ik([sd * hx, 0, 0], [sd * hx * 0.95, -Hh + f.y, f.z], TH, SH, [0, 0, 1]);
          return [j.m, j.e, f.v < 0 ? 0 : -0.55 * Math.sin(Math.PI * f.v) * Math.min(1, lift / 30)];
        };
      }
      return g;
    }

    function drawOne(L, p) {
      const k = L.size * (p.scale == null ? 1 : p.scale);
      if (k < 0.05 || nS >= MAX) return;
      K = U * k; cy = Math.cos(p.yaw); sy = Math.sin(p.yaw); ox = p.x; oz = p.z;
      const g = body(L, p), { D, TH, SH, W, hx, st, ph, run, long, sit, sw, tt, crouch, prone, fast, jump, roll, leap, tuck, rt, u, kick } = g, s = Math.sin(ph), leg = g.leg;
      const R = leg(1), Q = leg(-1), low = Math.min(R[1][1], Q[1][1]) - 19, H = g.H != null ? g.H : -low;      // the hips' height: the lower foot on the floor (or as the pose has it)
      oy = p.y; pc = 1; ps = 0; hc = 1; hs = 0; tc = 1; ts = 0; h2c = 1; h2s = 0; cu = roll ? 0.95 * rt * (1 - (g.rise || 0)) : 0; cuY = H;      // (rolling: the back rounded from the neck to the pelvis)
      if (prone || g.plank || g.throwU != null) { pc = Math.cos(g.tip); ps = Math.sin(g.tip); pv = H; oy = p.y - (H - g.gh) * K; }      // 🐛 lying on the front, or on the hands and knees: tipped about the hips, so high up
      if (roll) {                                        // 🤸 turning over about the middle, the ball of it on the ground: as tucked as it is, its lowest point there
        const a = p.roll || 0; pc = Math.cos(a); ps = Math.sin(a); pv = H + 40; oy = p.y + (88 - pv) * K;
        if (rt > 0) {
          const sl = Math.sin(g.lean), at = (y, r0) => [[0, y, sl * (y - H)], r0], u2 = v => [v[0], v[1] + H, v[2]];
          const tr = v => { const b = cuP(v); if (!g.torso) return b; const c = Math.cos(g.torso), sn = Math.sin(g.torso), y = b[1] - H; return [b[0], H + y * c - b[2] * sn, y * sn + b[2] * c]; };
          const pts = [[u2(R[1]), 10], [u2(Q[1]), 10], [u2(R[0]), 12], [u2(Q[0]), 12], at(H, 28)].map(([v, r0]) => [cuP(v), r0]).concat([at(H + 100, 30), at(H + 156, 35)].map(([v, r0]) => [tr(v), r0]));
          let lo = 1e9; pts.forEach(([b, r0]) => { const y = b[1] - pv; lo = Math.min(lo, y * pc - b[2] * ps + pv - r0); });
          oy = mixN(oy, p.y - lo * K, rt);
        }
      }
      ox += cy * g.c * K; oz += sy * g.c * K;      // (the body as far on as the limbs on the ground have taken it)
      if (sw) {                                          // 🏊 in the water: upright to the shoulders, or lying in it (tipped forward about the hips)
        const tip = sw === 'tread' ? 0.12 : sw === 'breast' ? 1.12 + 0.22 * (u > 0.75 || u < 0.05 ? 1 : 0) : 1.5;
        pc = Math.cos(tip); ps = Math.sin(tip); pv = H;
        oy = p.y - (sw === 'tread' ? H + 100 : H + 8) * K;
      }
      const up = v => [v[0], v[1] + H, v[2]], lean = g.lean, hemL = hemOf(L), hemC = L.bottom === 'dress' || L.hemTop ? L.shirt : L.legs, skirt = L.hem != null ? !!L.bareLegs : hemL > 0;
      const g2 = g;
      [[1, R], [-1, Q]].forEach(([sd, g]) => {
        const hip = [sd * hx, H, 0], kn = up(g[0]), an = up(g[1]), bare = skirt || L.bottom === 'shorts', c = skirt ? L.skin : L.legs;
        if (L.bottom === 'shorts') { const m = [(hip[0] + kn[0]) / 2, (hip[1] + kn[1]) / 2 - 12, hip[2] + (kn[2] - hip[2]) * 0.64]; tube(hip, m, 17 * W, 15.5 * W, L.legs); tube(m, kn, 13 * W, 11.5 * W, L.skin); }
        else tube(hip, kn, 16 * W, 12.5 * W, c);
        ball(kn[0], kn[1], kn[2], 12 * W, 12 * W, 12 * W, bare ? L.skin : L.legs);
        tube(kn, an, 12 * W, 9 * W, bare ? L.skin : L.legs);
        if (L.boot) tube([kn[0] + (an[0] - kn[0]) * 0.6, kn[1] + (an[1] - kn[1]) * 0.6, kn[2] + (an[2] - kn[2]) * 0.6], an, 13 * W, 11 * W, L.shoe);
        const f = Math.max(-0.5, Math.min(0.5, g[2])), hy = an[1] - 11;
        if (g2.footOut) put(balls, [0, 0, 10.5], [0, 9, 0], [sd * 20, 0, 0], [an[0] + sd * 9, an[1] - 4, an[2]], L.shoe);      // (lying down: the foot turned out, on its inside)
        else put(balls, [10.5, 0, 0], [0, 9 * Math.cos(f), 9 * Math.sin(f)], [0, -20 * Math.sin(-f), 20 * Math.cos(f)], [an[0], hy, an[2] + 10], L.shoe);
      });
      const unT = v => { if (!g.torso) return v; const c = Math.cos(-g.torso), sn = Math.sin(-g.torso), y = v[1] - H; return [v[0], H + y * c - v[2] * sn, y * sn + v[2] * c]; };      // (a point on the ground, or on a knee, as the turned upper body sees it)
      if (g.torso) { tc = Math.cos(g.torso); ts = Math.sin(g.torso); ty0 = H; }      // (running: the upper body leaning forward from the hips)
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
        else if (prone) {                                // on the elbows (slow: out wide; fast: under the shoulders), the forearms on the ground ahead; an elbow drawn up in turn, then pulling
          const r2 = g.reach(sd), ey = S[1] + (fast ? 2 : 18) + r2.d, hy2 = ey + 56;
          el = [S[0] + sd * (fast ? 12 : 30), ey, g.zAt(ey - H, 10 + r2.lift)]; ha = [sd * 16, hy2, g.zAt(hy2 - H, 9 + r2.lift)];
        }
        else if (roll) {                                 // tucked: hugging the knees; stretched out (the dive): reaching ahead
          const hug = [[S[0] + sd * 10, S[1] - 30, S[2] + 52], [sd * 22, H + 10, S[2] + 86]], out2 = [[S[0] + sd * 6, S[1] + 54, S[2] + 14], [sd * 14, S[1] + 108, S[2] + 22]];
          el = out2[0].map((v, i) => mixN(v, hug[0][i], rt)); ha = out2[1].map((v, i) => mixN(v, hug[1][i], rt));
        }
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
          if (crouch) { const F = g.F; a = (mixN(50 - 30 * g.m + 20 * g.m, 10, F) - mixN(8 * g.m, 12, F) * Math.sin(ph + (sd > 0 ? 0 : Math.PI))) * D; e = (mixN(34, 22, F) + 52 * g.m) * D; out = (mixN(12, 8, F) + 20 * g.m) * D; a -= g.torso * mixN(1, 0.6, F); }      /* (crouch-walking: the arms also out 20° from the sides) */      // (crouch-walking: the elbows bent, the forearms forward)      // (the arms hang as before, though the upper body is turned)      // (slow: the hands out by the knees; fast: low, hanging)
          if (jump && !leap) { a = (40 + 110 * tuck) * D; e = 18 * D; out = 14 * D; }                                       // a hop: the arms swing up
          if (leap) { a = (sd > 0 ? -38 : 64) * (0.5 + tuck) * D; e = 26 * D; out = 12 * D; }                                 // a leap: against the legs
          { const dx = sd * Math.sin(out), dy = -Math.cos(a) * Math.cos(out), dz = Math.sin(a) * Math.cos(out); el = [S[0] + 58 * dx, S[1] + 58 * dy, S[2] + 58 * dz]; }      // (out to the side as well as forward: the upper arm keeps its length)
          ha = [el[0] + sd * 2, el[1] - 52 * Math.cos(a + e), el[2] + 52 * Math.sin(a + e)];
          if (g.plank || g.throwU != null || (crouch && p.handsDown)) {   // both hands flat on the ground: under the shoulders (the plank), or ahead of the feet (squatting down), or on the way
            let T;
            if (g.throwU != null) { const u = g.throwU, c2 = Math.cos(g.tip), s2 = Math.sin(g.tip), f = mixN(74, 96, u), h = 11 - g.gh; T = [sd * mixN(hx + 26, sh + 4, u), H + h * c2 + f * s2, -h * s2 + f * c2]; }
            else if (g.plank) { const c2 = Math.cos(g.tip), s2 = Math.sin(g.tip), shH = g.gh + (S[1] - H) * c2 - S[2] * s2, f = 6, h = -(shH - 11); T = [sd * (sh + 4), S[1] + h * c2 + f * s2, S[2] - h * s2 + f * c2]; }
            else T = [sd * (hx + 26), 11, 74];
            const q = ik(S, unT(T), 58, 52, [sd * 0.8, -0.2, -0.4]); el = q.m; ha = q.e;
          }
          if (crouch && g.nin) {                         // 🥷 a forearm across the raised knee, the other hand just off the ground ahead
            let e2, h2;
            if (sd === g.lead) { const k2 = up((sd > 0 ? R : Q)[0]); e2 = unT([k2[0] + sd * 2, k2[1] + 13, k2[2] - 2]); h2 = unT([k2[0] + sd * 2 - sd * 16, k2[1] + 5, k2[2] + 44]); }
            else { const q = ik(S, unT([sd * (hx + 22), 16, 64]), 58, 52, [sd * 0.7, 0.3, -0.4]); e2 = q.m; h2 = q.e; }
            const w = g.nin; el = el.map((v, i) => v + (e2[i] - v) * w); ha = ha.map((v, i) => v + (h2[i] - v) * w);
          }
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
      const back = crouch ? 7.5 * D : 0;      // (every crouch: the head 15° back, half at the neck, half at the head)
      const nod = g.headTilt - back + (g.bob || 0) * D * g.m * Math.sin(2 * ph + 0.6);      // (bowed, or looking up from lying down; nodding a little with each step)
      if (nod) { hc = Math.cos(nod); hs = Math.sin(nod); hy0 = SHO - 8; hz0 = tz(SHO); }
      tube([0, SHO - 8, tz(SHO)], [0, SHO + 20, hz], 11, 10, L.skin);
      if (back) { h2c = Math.cos(-back); h2s = Math.sin(-back); h2y = SHO + 20; h2z = hz; }      // (the head a further 7.5° back, at the top of the neck)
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
      hc = 1; hs = 0; tc = 1; ts = 0; h2c = 1; h2s = 0;
      const si = nS++, a2 = shade.instanceMatrix.array, j = si * 16, rr = sw ? 0 : 44 * K;
      a2.fill(0, j, j + 16); a2[j] = rr; a2[j + 5] = 1; a2[j + 10] = rr; a2[j + 12] = ox; a2[j + 13] = (p.ground != null ? p.ground : p.y) + 0.12; a2[j + 14] = oz;      /* (in the air: the shadow on the ground) */ a2[j + 15] = 1;
    }
    /* from one pose to the next without a jump: p.from (the last pose, as drawn then) and p.k (0 → 1): every part of the
       body drawn both ways and put in between */
    function draw(L, p) {
      if (!p.from || !(p.k < 1)) return drawOne(L, p);
      const t0 = tubes.n, b0 = balls.n, s0 = nS;
      draw(L, p.from);          // (which may itself be on the way from another: no jump, whenever the pose changes)
      const nt = tubes.n - t0, nb = balls.n - b0, ns = nS - s0;
      const tA = tubes.A.slice(t0 * 16, (t0 + nt) * 16), tT = tubes.T.array.slice(t0 * 2, (t0 + nt) * 2), bA = balls.A.slice(b0 * 16, (b0 + nb) * 16), hA = shade.instanceMatrix.array.slice(s0 * 16, (s0 + ns) * 16);
      tubes.n = t0; balls.n = b0; nS = s0;
      drawOne(L, p);
      if (tubes.n - t0 !== nt || balls.n - b0 !== nb || nS - s0 !== ns) return;
      const k = p.k, mix = (arr, off, src) => { for (let i = 0; i < src.length; i++) arr[off + i] = src[i] + (arr[off + i] - src[i]) * k; };
      mix(tubes.A, t0 * 16, tA); mix(tubes.T.array, t0 * 2, tT); mix(balls.A, b0 * 16, bA); mix(shade.instanceMatrix.array, s0 * 16, hA);
    }
    // how far a person goes on the ground for each radian of the walk's phase, as they are now (world units)
    function gaitLen(L, p) { const g = body(L, p); return g.lam * U * L.size * (p.scale == null ? 1 : p.scale); }
    const v2 = new THREE.Vector2();
    return {
      group, draw, gaitLen, unit: U,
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
