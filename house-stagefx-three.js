/* ══════════════════════════════════════════════════════════════════════════
   house-stagefx-three.js — stage lights and effects for three.js stages (the MIDI performer's): a disco ball, spotlights
   (fixed or moving, with or without a gobo), a fog machine, a strobe light and a laser. No post-processing: beams are
   additive cones, light on the floor is an additive pool (the gobo's picture in it), fog is soft sprites, and the
   spotlights and the strobe also light the scene with real lights.

     const fx = HouseStageFX.create(THREE, scene, { stageR: 4.6, curtainR: 5.6 })
     const o = fx.add(type, { x, z, facing, …options })   type: 'discoball' | 'spot' | 'fog' | 'strobe' | 'laser'
         spot: { moving: false, gobo: false, color: 'mood' | '#rrggbb', tilt: 38 (degrees below level), spread: 13 (half-angle) }
         discoball: { color: '#ffffff' | 'mood', speed: 0.12 (turns a second) }
         fog: { amount: 0.6 }   strobe: { follow: true (only in lively parts) }   laser: { color: '#33ff66' | 'mood' | 'rainbow', beams: 8, sweep: false (tilting up and down in time) }
     o.x, o.z, o.facing (degrees: 0 faces +z, the audience), o.opts: change them, then o.place()
     fx.remove(o) · fx.objects · fx.update(t, info) every frame
       info: { playing, beat (from the start, fractional), inBar (0 the downbeat), num (beats a bar), bpm, A (arousal −1…1),
               mood: '#rrggbb' (the mood's colour), dt (seconds since the last frame, real time) }
     fx.haze: 0 … 1, how much fog is in the air (beams show more in it)
     Mounting: a spotlight, a strobe or a laser stands on a tripod (opts.height: how high, a telescopic pole) or hangs from the
     truss (opts.mount 'truss': a box truss round the stage on four towers, fx.truss.h high, shown while anything hangs from
     it; such a light stays on the truss: its x, z snap to it). o.mount('stand' | 'truss'); o.handle() → [x, y, z] the height
     handle; o.range() → [lo, hi]; o.height(); o.setHeight(h) (on the truss: the truss's own height, fx.setTruss(h)).
     The disco ball hangs on its cable, opts.height up.
     Tilt: opts.tilt (degrees down from level; a laser's fan and a strobe tip down by it too); o.aimHandle() → [x, y, z] a handle
     out along its aim; o.head(); o.setTilt(degrees); o.tiltRange.
     fx.setStage('round' | 'rect'): the walls the beams and reflections meet, and the truss's size.
   Strobe flashes are kept to at most three a second (photosensitivity: WCAG 2.3.1).
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const TYPES = {
    discoball: { label: 'Disco ball', icon: '🪩', ring: 0.45, pick: [3.0, 2.0] },
    spot: { label: 'Spotlight', icon: '🔦', ring: 0.42, pick: [1.9, 1.0] },
    fog: { label: 'Fog machine', icon: '🌫️', ring: 0.4, pick: [0.2] },
    strobe: { label: 'Strobe light', icon: '⚡', ring: 0.4, pick: [1.2, 0.6] },
    laser: { label: 'Laser', icon: '🟢', ring: 0.4, pick: [1.0, 0.5] }
  };
  function create(THREE, scene, o) {
    o = o || {}; const stageR = o.stageR || 4.6, curtainR = o.curtainR || 5.6;
    const objects = [], api = { objects, haze: 0.3, add, remove, update, TYPES, showTruss: false };
    const S2 = 0.15;   // (half the truss's thickness: its lower chords are this far under its height)
    /* ── shared bits ── */
    const canvasTex = (draw, n) => { const c = document.createElement('canvas'); c.width = c.height = n || 128; draw(c.getContext('2d'), c.width); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const soft = canvasTex((g, n) => { const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.55, 'rgba(255,255,255,0.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, n, n); });
    const puff = canvasTex((g, n) => { for (let i = 0; i < 14; i++) { const x = n / 2 + (Math.random() - 0.5) * n * 0.4, y = n / 2 + (Math.random() - 0.5) * n * 0.4, rr = n * (0.18 + Math.random() * 0.2), r = g.createRadialGradient(x, y, 0, x, y, rr);
      r.addColorStop(0, 'rgba(255,255,255,0.22)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, n, n); } });
    /* gobos: a star, a ring of dots, a break-up of leaves (the picture in the light; its beams split into as many rays) */
    const GOBOS = [
      { rays: 5, tex: canvasTex((g, n) => { g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.translate(n / 2, n / 2); g.fillStyle = '#fff'; g.beginPath();
          for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? n * 0.18 : n * 0.46; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); g.filter = 'blur(2px)'; }) },
      { rays: 8, tex: canvasTex((g, n) => { g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.fillStyle = '#fff'; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.arc(n / 2 + Math.cos(a) * n * 0.32, n / 2 + Math.sin(a) * n * 0.32, n * 0.08, 0, 7); g.fill(); }
          g.beginPath(); g.arc(n / 2, n / 2, n * 0.1, 0, 7); g.fill(); }) },
      { rays: 11, tex: canvasTex((g, n) => { g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.beginPath(); g.arc(n / 2, n / 2, n * 0.47, 0, 7); g.clip(); g.fillStyle = '#fff';
          let s = 7; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280; for (let i = 0; i < 26; i++) { g.save(); g.translate(n * (0.1 + rnd() * 0.8), n * (0.1 + rnd() * 0.8)); g.rotate(rnd() * 6.3); g.beginPath(); g.ellipse(0, 0, n * 0.09, n * 0.035, 0, 0, 7); g.fill(); g.restore(); } }) }];
    const BEAM_VS = `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
    const BEAM_FS = `uniform vec3 uCol; uniform float uA, uRays, uRot; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() { float along = 1.0 - vUv.y, face = abs(dot(normalize(vN), normalize(vV)));
        float a = uA * pow(face, 1.6) * (1.0 - along * 0.75) * smoothstep(0.0, 0.04, along);
        if (uRays > 0.5) a *= 0.25 + 0.75 * smoothstep(0.35, 0.65, abs(fract(vUv.x * uRays + uRot) - 0.5) * 2.0);
        gl_FragColor = vec4(uCol * a, 1.0); }`;
    const beamMat = () => new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Color() }, uA: { value: 0 }, uRays: { value: 0 }, uRot: { value: 0 } }, vertexShader: BEAM_VS, fragmentShader: BEAM_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const coneGeo = new THREE.CylinderGeometry(0.03, 1, 1, 32, 1, true); coneGeo.translate(0, -0.5, 0);   // (its tip at the origin, opening down −y, 1 long, 1 wide at the end)
    const metal = new THREE.MeshPhongMaterial({ color: 0x2b2d31, specular: 0x666666, shininess: 60 }), steel = new THREE.MeshPhongMaterial({ color: 0x9aa0a8, specular: 0xaaaaaa, shininess: 80 });
    const MOODY = c => c === 'mood';
    const colOf = (ob, info, i) => { const c = ob.opts.color; if (c === 'rainbow') return new THREE.Color().setHSL(((i || 0) * 0.13 + (info.beat || 0) * 0.05) % 1, 1, 0.55);
      return new THREE.Color(MOODY(c) ? (info.mood || '#ffffff') : (c || '#ffffff')); };
    const up = new THREE.Vector3(0, 1, 0), tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
    /* where a ray from p along d (unit) first meets the floor or the curtain round the stage (and which: 'floor' | 'wall') */
    /* the stage's shape (setStage): round (a curtain all round behind, radius curtainR) or rectangular (a backdrop behind at
       z = back, wings at x = ±side) */
    const stage = { shape: 'round', back: -3.9, side: 5.3 };
    function hitOf(p, d, maxL) {
      let L = maxL || 14, kind = null, nrm = up;
      if (d.y < -1e-4) { const t = -p.y / d.y; if (t > 0 && t < L) { L = t; kind = 'floor'; } }
      if (stage.shape === 'rect') {
        const tryW = (t, n) => { if (t > 0 && t < L && p.y + d.y * t < 4.6) { L = t; kind = 'wall'; nrm = n; } };
        if (d.z < -1e-4) tryW((stage.back - p.z) / d.z, new THREE.Vector3(0, 0, 1));
        if (d.x > 1e-4) tryW((stage.side - p.x) / d.x, new THREE.Vector3(-1, 0, 0)); if (d.x < -1e-4) tryW((-stage.side - p.x) / d.x, new THREE.Vector3(1, 0, 0));
      } else { const a = d.x * d.x + d.z * d.z; if (a > 1e-6) { const b = 2 * (p.x * d.x + p.z * d.z), c = p.x * p.x + p.z * p.z - curtainR * curtainR, q = b * b - 4 * a * c;
        if (q > 0) { const t = (-b + Math.sqrt(q)) / (2 * a); if (t > 0 && t < L && p.y + d.y * t < 4.4) { L = t; kind = 'wall'; const at = p.clone().addScaledVector(d, t); nrm = new THREE.Vector3(-at.x, 0, -at.z).normalize(); } } } }
      return { L, kind, at: p.clone().addScaledVector(d, L), nrm: kind === 'floor' ? up : nrm };
    }
    /* a beam (cone) from p along d, L long, opening to half-angle `half` */
    function setBeam(mesh, p, d, L, half) { mesh.position.copy(p); tmpQ.setFromUnitVectors(tmpV.set(0, -1, 0), d); mesh.quaternion.copy(tmpQ); const w = Math.tan(half) * L; mesh.scale.set(w, L, w); }
    /* a pool of light where the beam meets the floor (stretched the way it comes in) */
    const poolGeo = new THREE.PlaneGeometry(1, 1); poolGeo.rotateX(-Math.PI / 2);
    function setPool(mesh, hit, d, L, half) {
      if (hit.kind !== 'floor') { mesh.visible = false; return; }
      mesh.visible = true; const w = 2 * Math.tan(half) * L, k = Math.min(3, 1 / Math.max(0.3, -d.y));
      mesh.position.set(hit.at.x, 0.006, hit.at.z); mesh.rotation.set(0, Math.atan2(d.x, d.z), 0); mesh.scale.set(w, 1, w * k);
    }
    const poolMat = tex => new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });

    /* a tripod stand: three legs splayed out from a collar 0.42 m up (their feet out on the floor), and a pole up to the
       fixture; setH(h) makes the pole as tall as asked (a telescopic stand) */
    function tripod(g) {
      const st = new THREE.Group(); g.add(st);
      const TH = 0.42, LL = 0.56, th = Math.asin(Math.min(0.95, 0.36 / LL));
      for (let i = 0; i < 3; i++) { const a = i * 2.0944 + 0.5, dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), foot = dir.clone().multiplyScalar(0.02 + LL * Math.sin(th)), top = new THREE.Vector3(dir.x * 0.02, TH, dir.z * 0.02);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 1, 8), metal); leg.position.copy(foot).add(top).multiplyScalar(0.5); leg.position.y = TH / 2;
        leg.quaternion.setFromUnitVectors(up, top.clone().sub(foot).normalize()); leg.scale.y = top.distanceTo(foot); st.add(leg);
        const shoe = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 10), metal); shoe.position.set(foot.x, 0.006, foot.z); st.add(shoe); }
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 12), metal); collar.position.y = TH; st.add(collar);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1, 10), metal), inner = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 10), steel); st.add(pole, inner);
      st.setH = h => { const lo = TH, mid = Math.min(h, TH + 1.05); pole.position.y = (lo + mid) / 2; pole.scale.y = Math.max(0.01, mid - lo); inner.visible = h > mid + 0.01; inner.position.y = (mid + h) / 2; inner.scale.y = Math.max(0.01, h - mid); };
      return st; }
    /* the truss: a box truss (four tubes, braced in zigzags) round the stage at truss.h; lights hang from it. On the
       rectangular stage a rectangle on four towers; on the round stage a ring (centre cx, cz, radius r) on two towers,
       one at each side */
    /* cross: the trusses across the stage, put up for a light dragged in over it — { kind: 'x' (running across, side to side,
       at z = pos) | 'z' (running front to back, at x = pos) | 'd' (a diameter of the ring, at ang degrees) }: on either axis at
       most three, at a quarter, a half and three quarters of the way; one diameter, in steps of 60° */
    const truss = { h: 3.4, ring: true, cx: 0, cz: 0, r: stageR - 0.35, x0: -3.4, x1: 3.4, z0: -3.0, z1: 1.6, cross: [] };
    const trussMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshPhongMaterial({ color: 0xb8bec6, specular: 0x999999, shininess: 70 }), 2600); trussMesh.frustumCulled = false; trussMesh.visible = false; scene.add(trussMesh);
    let trussBuilt = -1;
    function buildTruss() {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), A = new THREE.Vector3(), B = new THREE.Vector3(), sc = new THREE.Vector3(); let n = 0;
      const tube = (a, b, r) => { if (n >= 2600) return; A.set(...a); B.set(...b); const L = A.distanceTo(B); q.setFromUnitVectors(up, B.clone().sub(A).normalize()); m4.compose(A.clone().add(B).multiplyScalar(0.5), q, sc.set(r, L, r)); trussMesh.setMatrixAt(n++, m4); };
      const S = 0.15, bay = 0.42;
      /* a straight box truss from p to q (its four chords S off its axis, side and up) */
      const run = (p, e, sideV, upV) => { const L = Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]), dv = [(e[0] - p[0]) / L, (e[1] - p[1]) / L, (e[2] - p[2]) / L], nb = Math.max(1, Math.round(L / bay));
        const at = (t, a, b) => [p[0] + dv[0] * t + sideV[0] * a + upV[0] * b, p[1] + dv[1] * t + sideV[1] * a + upV[1] * b, p[2] + dv[2] * t + sideV[2] * a + upV[2] * b];
        const C = [[-S, -S], [S, -S], [S, S], [-S, S]]; for (const [a, b] of C) tube(at(0, a, b), at(L, a, b), 0.022);
        for (let k = 0; k < nb; k++) { const t0 = k * L / nb, t1 = (k + 1) * L / nb; for (let f = 0; f < 4; f++) { const c0 = C[f], c1 = C[(f + 1) % 4]; tube(at(k % 2 ? t1 : t0, ...c0), at(k % 2 ? t0 : t1, ...c1), 0.011); } } };
      const H = truss.h, { x0, x1, z0, z1 } = truss;
      for (const c of truss.cross) { const [a, b] = crossEnds(c), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), side = [-dz / l, 0, dx / l];
        run([a[0] + dx / l * S, H, a[1] + dz / l * S], [b[0] - dx / l * S, H, b[1] - dz / l * S], side, [0, 1, 0]); }
      if (truss.ring) { const { cx, cz, r } = truss, N = Math.max(12, Math.round(2 * Math.PI * r / bay)), P = i => { const a = i * 2 * Math.PI / N; return [cx + r * Math.cos(a), H, cz + r * Math.sin(a)]; };
        for (let i = 0; i < N; i++) { const a = (i + 0.5) * 2 * Math.PI / N; run(P(i), P(i + 1), [Math.cos(a), 0, Math.sin(a)], [0, 1, 0]); }
        for (const sx of [-1, 1]) run([cx + sx * r, 0.05, cz], [cx + sx * r, H - S, cz], [1, 0, 0], [0, 0, 1]);
        trussMesh.count = n; trussMesh.instanceMatrix.needsUpdate = true; trussBuilt = trussKey(); return; }
      run([x0 - S, H, z0], [x1 + S, H, z0], [0, 0, 1], [0, 1, 0]); run([x0 - S, H, z1], [x1 + S, H, z1], [0, 0, 1], [0, 1, 0]);
      run([x0, H, z0 + S], [x0, H, z1 - S], [1, 0, 0], [0, 1, 0]); run([x1, H, z0 + S], [x1, H, z1 - S], [1, 0, 0], [0, 1, 0]);
      for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) run([x, 0.05, z], [x, H - S, z], [1, 0, 0], [0, 0, 1]);
      trussMesh.count = n; trussMesh.instanceMatrix.needsUpdate = true; trussBuilt = trussKey(); }
    const trussKey = () => truss.h + '|' + truss.ring + '|' + truss.r + '|' + truss.cross.map(c => c.kind + c.pos + ':' + (c.ang || 0)).join(',');
    /* a cross truss's two ends (x, z), on the ring or the rectangle */
    function crossEnds(c) { const { cx, cz, r, x0, x1, z0, z1 } = truss;
      if (c.kind === 'd') { const a = c.ang * Math.PI / 180; return [[cx - r * Math.cos(a), cz - r * Math.sin(a)], [cx + r * Math.cos(a), cz + r * Math.sin(a)]]; }
      if (truss.ring) { const off = c.kind === 'x' ? c.pos - cz : c.pos - cx, h = Math.sqrt(Math.max(0, r * r - off * off)); return c.kind === 'x' ? [[cx - h, c.pos], [cx + h, c.pos]] : [[c.pos, cz - h], [c.pos, cz + h]]; }
      return c.kind === 'x' ? [[x0, c.pos], [x1, c.pos]] : [[c.pos, z0], [c.pos, z1]]; }
    const onLine = (c, x, z) => { const [a, b] = crossEnds(c), dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)), px = a[0] + dx * t, pz = a[1] + dz * t; return [px, pz, Math.hypot(px - x, pz - z)]; };
    /* where cross trusses may go: a quarter, a half, three quarters of the way across (and the diameter, in 60° steps) */
    const slots = kind => { const { cx, cz, r, x0, x1, z0, z1 } = truss; if (truss.ring) return [-0.5, 0, 0.5].map(k => (kind === 'x' ? cz : cx) + k * r);
      return [0.25, 0.5, 0.75].map(k => kind === 'x' ? z0 + (z1 - z0) * k : x0 + (x1 - x0) * k); };
    /* the point on the truss nearest (x, z), and the way a light there faces (in, toward the middle of the stage) */
    /* (x, z) dragged in over the stage (create): onto the nearest cross truss; well inside and far from any, a new one put up for
       it (the nearest slot free on either axis, or the diameter), if the limits allow */
    function trussSnap(x, z, create) {
      const P = perimSnap(x, z); let best = { p: P, d: Math.hypot(P[0] - x, P[1] - z) };
      for (const c of truss.cross) { const q = onLine(c, x, z); if (q[2] < best.d) best = { p: [q[0], q[1], P[2]], d: q[2] }; }
      if (create && best.d > 0.55 && Math.hypot(P[0] - x, P[1] - z) > 0.7) { let pick = null, pd = 1e9;
        for (const kind of ['x', 'z']) { if (truss.cross.filter(c => c.kind === kind).length >= 3) continue;
          for (const pos of slots(kind)) { if (truss.cross.some(c => c.kind === kind && Math.abs(c.pos - pos) < 0.01)) continue; const d = Math.abs((kind === 'x' ? z : x) - pos); if (d < pd) { pd = d; pick = { kind, pos }; } } }
        if (truss.ring && !truss.cross.some(c => c.kind === 'd')) { let a = Math.atan2(z - truss.cz, x - truss.cx) * 180 / Math.PI; a = ((Math.round(a / 60) * 60) % 180 + 180) % 180;
          const c = { kind: 'd', pos: 0, ang: a }, q = onLine(c, x, z); if (q[2] < pd - 0.05 && a !== 0 && a !== 90) { pd = q[2]; pick = c; } }   // (0° and 90° are the middle slots of the two axes)
        if (pick) { truss.cross.push(pick); const q = onLine(pick, x, z); best = { p: [q[0], q[1], P[2]], d: q[2] }; } }
      return best.p; }
    /* drop the cross trusses no light hangs from (once nothing is being dragged on them) */
    function pruneCross() { const before = truss.cross.length;
      truss.cross = truss.cross.filter(c => objects.some(ob => onTruss(ob) && onLine(c, ob.x, ob.z)[2] < 0.02));
      return before !== truss.cross.length; }
    function perimSnap(x, z) {
      if (truss.ring) { const { cx, cz, r } = truss, a = Math.atan2(z - cz, x - cx), px = cx + r * Math.cos(a), pz = cz + r * Math.sin(a);
        return [px, pz, (Math.atan2(cx - px, cz - pz + 0.3) * 180 / Math.PI + 360) % 360]; }
      const { x0, x1, z0, z1 } = truss, cl = (v, a, b) => Math.max(a, Math.min(b, v)), cand = [[cl(x, x0, x1), z0], [cl(x, x0, x1), z1], [x0, cl(z, z0, z1)], [x1, cl(z, z0, z1)]];
      let best = cand[0], bd = 1e9; for (const c of cand) { const d = Math.hypot(c[0] - x, c[1] - z); if (d < bd) { bd = d; best = c; } }
      return [best[0], best[1], (Math.atan2(-best[0], -best[1] + 0.3) * 180 / Math.PI + 360) % 360]; }
    /* a hanging clamp and rod from the truss's lower chords down to a fixture at y */
    function hanger(g) { const h = new THREE.Group(); g.add(h); const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.34), metal), rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 8), steel); h.add(clamp, rod);
      h.setY = (y0, y1) => { clamp.position.y = y0 - 0.03; rod.position.y = (y0 + y1) / 2; rod.scale.y = Math.max(0.01, y0 - y1); }; return h; }
    const DEFH = { spot: 1.9, strobe: 1.3, laser: 1.0, discoball: 3.2 }, RANGE = { spot: [1.1, 3.0], strobe: [0.6, 2.6], laser: [0.5, 2.4], discoball: [2.0, 5.2], truss: [2.8, 6.0] };
    const onTruss = ob => ob.opts.mount === 'truss' && ob.type !== 'fog' && ob.type !== 'discoball';
    /* how high the fixture is (its head), the handle that sets it, and setting it (on the truss: the truss's own height) */
    const headY = ob => onTruss(ob) ? truss.h - 0.42 : (ob.opts.height || DEFH[ob.type] || 1);

    /* ── the fixtures ── */
    const BUILD = {
      /* a mirror ball hanging 3.2 m up on its cable, turning; its reflections: spots that sweep over the floor and the curtain */
      discoball(ob) {
        const g = ob.group, R = 0.26; let H = 3.2;
        const geo = new THREE.IcosahedronGeometry(R, 3).toNonIndexed(), cols = []; for (let i = 0; i < geo.attributes.position.count; i += 3) { const v = 0.55 + Math.random() * 0.45; for (let k = 0; k < 3; k++) cols.push(v, v, v); }
        geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); geo.computeVertexNormals();
        const ball = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, specular: 0xffffff, shininess: 120, emissive: 0x222222 })); ball.position.y = H; g.add(ball);
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1), steel); g.add(cable);
        const N = 160, dirs = []; for (let i = 0; i < N; i++) { const y = -0.05 - 0.95 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996; dirs.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
        const dots = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.09, 0.09), new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), N); dots.frustumCulled = false; scene.add(dots);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), nrm = new THREE.Vector3(), c = new THREE.Color();
        let ang = 0;
        ob.tick = (t, info) => {
          H = headY(ob); ball.position.y = H; const top = Math.max(H + 1.6, trussMesh.visible ? truss.h : 0); cable.position.y = (H + R + top) / 2; cable.scale.y = top - H - R;
          ang += (info.dt || 0) * (ob.opts.speed || 0.12) * Math.PI * 2; ball.rotation.y = ang;
          const p = new THREE.Vector3(ob.x, H, ob.z), cy = Math.cos(ang), sy = Math.sin(ang), col = colOf(ob, info);
          ob.rays = { p, ang, dirs, col };
          for (let i = 0; i < N; i++) { const d0 = dirs[i], d = tmpV.set(d0.x * cy + d0.z * sy, d0.y, -d0.x * sy + d0.z * cy).clone(), h = hitOf(p, d, 12);
            if (!h.kind) { m4.makeScale(0, 0, 0); dots.setMatrixAt(i, m4); continue; }
            nrm.copy(h.nrm); q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nrm);
            const s = 0.6 + h.L * 0.12; sc.set(s, s, s); h.at.addScaledVector(nrm, 0.01); m4.compose(h.at, q, sc); dots.setMatrixAt(i, m4);
            dots.setColorAt(i, c.copy(col).multiplyScalar(0.45 + 0.4 * Math.sin(i * 12.9 + t * 3))); }
          dots.instanceMatrix.needsUpdate = true; if (dots.instanceColor) dots.instanceColor.needsUpdate = true; };
        ob.free = () => { scene.remove(dots); dots.geometry.dispose(); };
      },
      /* a spotlight on a stand (1.9 m): fixed, aimed where it faces and tilted down; moving, it sweeps (figure eights in time
         with the beat); with a gobo, its picture is in the pool of light and the beam splits into rays, turning */
      spot(ob) {
        const g = ob.group, stand = tripod(g), hang = hanger(g);
        const yoke = new THREE.Group(); g.add(yoke);
        const fork = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.05), metal); fork.position.y = -0.12; yoke.add(fork);
        const fork2 = fork.clone(); fork2.position.y = 0.12; yoke.add(fork2);   // (the yoke's top bar: where a truss clamp holds it)
        for (const sx of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.26, 0.05), metal); arm.position.set(sx * 0.15, 0, 0); yoke.add(arm); }
        const head = new THREE.Group(); yoke.add(head);
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.34, 20), metal); can.rotation.x = Math.PI / 2; head.add(can);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095, 20), new THREE.MeshBasicMaterial({ color: 0xffffff })); lens.position.z = 0.171; head.add(lens);
        const beam = new THREE.Mesh(coneGeo, beamMat()); beam.frustumCulled = false; scene.add(beam);
        const gobo = GOBOS[ob.n % GOBOS.length], gtex = gobo.tex.clone(), pool = new THREE.Mesh(poolGeo, poolMat(soft)); gtex.center.set(0.5, 0.5); pool.frustumCulled = false; scene.add(pool);
        const light = new THREE.SpotLight(0xffffff, 0, 16, 0.3, 0.5, 1.1); scene.add(light, light.target);
        ob.tick = (t, info) => {
          const O = ob.opts, half = (O.spread || 13) * Math.PI / 180, b = info.beat || 0, mov = !!O.moving, tr = onTruss(ob), y = headY(ob);
          stand.visible = !tr; hang.visible = tr; if (tr) hang.setY(truss.h - S2, y + 0.12); else stand.setH(y - 0.12);
          yoke.position.y = y;
          const pan = mov ? 34 * Math.sin(b * Math.PI / 4) : 0, tilt = (O.tilt != null ? O.tilt : 38) + (mov ? 14 * Math.sin(b * Math.PI / 2 + 0.7) : 0);
          yoke.rotation.y = pan * Math.PI / 180; head.rotation.x = Math.min(89, tilt) * Math.PI / 180;
          head.updateWorldMatrix(true, false);
          const p = new THREE.Vector3(0, 0, 0.17).applyMatrix4(head.matrixWorld), d = new THREE.Vector3(0, 0, 1).transformDirection(head.matrixWorld).normalize(), h = hitOf(p, d, 14), col = colOf(ob, info);
          setBeam(beam, p, d, h.L, half); setPool(pool, h, d, h.L, half); ob.emit = { p: p.clone(), d: d.clone(), L: h.L, tan: Math.tan(half), col: col.clone() };
          const u = beam.material.uniforms; u.uCol.value.copy(col); u.uA.value = 0.07 + 0.32 * api.haze; u.uRays.value = O.gobo ? gobo.rays : 0; u.uRot.value = O.gobo && mov ? b * 0.25 : 0;
          pool.material.map = O.gobo ? gtex : soft; gtex.rotation = O.gobo && mov ? b * 0.8 : 0; pool.material.color.copy(col).multiplyScalar(O.gobo ? 0.9 : 0.55);
          lens.material.color.copy(col);
          light.color.copy(col); light.intensity = 26; light.angle = half * 1.1; light.position.copy(p); light.target.position.copy(h.at); light.target.updateMatrixWorld();
        };
        ob.free = () => { scene.remove(beam, pool, light, light.target); beam.material.dispose(); pool.material.dispose(); light.dispose && light.dispose(); };
      },
      /* a fog machine on the floor: puffs of fog roll out along the floor the way it faces and fill the air (the haze) — a
         burst every 8 bars while the music plays, and more in lively parts */
      fog(ob) {
        const g = ob.group, body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.45), metal); body.position.y = 0.09; g.add(body);
        const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.08, 12), steel); noz.rotation.x = Math.PI / 2; noz.position.set(0, 0.11, 0.26); g.add(noz);
        const N = 70, parts = [], mat = new THREE.SpriteMaterial({ map: puff, color: 0xcfd3da, transparent: true, depthWrite: false, opacity: 0 });
        for (let i = 0; i < N; i++) { const s = new THREE.Sprite(mat.clone()); s.visible = false; scene.add(s); parts.push({ s, life: 0, max: 1, v: new THREE.Vector3() }); }
        let acc = 0, lastBurst = -99;
        ob.tick = (t, info) => {
          const dt = Math.min(0.1, info.dt || 0), bar = Math.floor((info.beat || 0) / (info.num || 4)), A = info.A || 0;
          const burst = info.playing && (bar % 8 === 0 || A > 0.55) && (info.beat || 0) - lastBurst < 999 ? 1 : 0;
          const rate = (info.playing ? (burst ? 14 : 2.5) : 0.6) * (ob.opts.amount != null ? ob.opts.amount : 0.6);
          acc += rate * dt; const f = (ob.facing || 0) * Math.PI / 180, dir = new THREE.Vector3(Math.sin(f), 0, Math.cos(f));
          while (acc > 1) { acc -= 1; const q = parts.find(q => q.life <= 0); if (!q) break; q.life = q.max = 5 + Math.random() * 4; q.s.visible = true;
            q.s.position.set(ob.x + dir.x * 0.3, 0.12, ob.z + dir.z * 0.3); q.v.copy(dir).multiplyScalar(0.5 + Math.random() * 0.5).add(new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.02 + Math.random() * 0.05, (Math.random() - 0.5) * 0.25)); }
          let live = 0;
          for (const q of parts) { if (q.life <= 0) continue; q.life -= dt; if (q.life <= 0) { q.s.visible = false; continue; } live++;
            const k = 1 - q.life / q.max; q.s.position.addScaledVector(q.v, dt); q.v.multiplyScalar(1 - 0.35 * dt); const s = 0.35 + k * 2.2; q.s.scale.set(s, s * 0.7, 1); q.s.position.y = Math.max(q.s.position.y, s * 0.25);
            if (Math.hypot(q.s.position.x, q.s.position.z) > curtainR - 0.4) q.v.multiplyScalar(0.8);
            q.s.material.opacity = 0.22 * Math.sin(Math.PI * Math.min(1, k * 1.3)); }
          ob.hazeFrom = live / N; };
        ob.parts = parts; ob.base = new THREE.Color(0xcfd3da);
        ob.free = () => { for (const q of parts) { scene.remove(q.s); q.s.material.dispose(); } };
      },
      /* a strobe: a white panel that flashes on the beat (lighting the stage for a moment), at most three times a second;
         following the music, it flashes only in lively parts */
      strobe(ob) {
        const g = ob.group, stand = tripod(g), hang = hanger(g), unit = new THREE.Group(); g.add(unit);
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.12), metal); unit.add(box);
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.14), new THREE.MeshBasicMaterial({ color: 0x333333 })); panel.position.z = 0.061; unit.add(panel);
        const light = new THREE.PointLight(0xffffff, 0, 14, 1.2); light.position.set(0, 0, 0.3); unit.add(light);
        let lastFlash = -9, lastBeat = 0;
        ob.tick = (t, info) => {
          const tr = onTruss(ob), y = headY(ob); stand.visible = !tr; hang.visible = tr; if (tr) hang.setY(truss.h - S2, y + 0.09); else stand.setH(y - 0.09);
          unit.position.y = y; unit.rotation.x = (ob.opts.tilt || 0) * Math.PI / 180;   // (tipped down by its tilt)
          const b = info.beat || 0, now = performance.now() / 1000, spb = 60 / Math.max(30, info.bpm || 120);
          const every = Math.max(1, Math.pow(2, Math.ceil(Math.log2(Math.max(1, 0.34 / spb))))), lively = !ob.opts.follow || (info.A || 0) > 0.25;   // (beats between flashes: never faster than 3 a second)
          if (info.playing && lively && Math.floor(b / every) !== Math.floor(lastBeat / every) && now - lastFlash > 0.34) lastFlash = now;
          lastBeat = b; const on = now - lastFlash < 0.045;
          panel.material.color.setHex(on ? 0xffffff : 0x333333); light.intensity = on ? 60 : 0;
          ob.flash = on ? { p: new THREE.Vector3(ob.x, y, ob.z), col: new THREE.Color(1, 1, 1), d: new THREE.Vector3(0, 0, 1).transformDirection(unit.matrixWorld).normalize() } : null; unit.updateWorldMatrix(true, false); };
        ob.free = () => { light.dispose && light.dispose(); };
      },
      /* a laser: a fan of thin beams from a box on a stand, sweeping and changing pattern every bar (a fan swinging side to
         side, a fan scanning up and down, a turning tunnel, a flickering fan), where they meet the floor or the curtain a dot.
         The box tips with its tilt and the beams leave it round where it points; with sweep on it tilts up and down in time
         (12° each way, once every two bars) */
      laser(ob) {
        const g = ob.group, stand = tripod(g), hang = hanger(g), box = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.3), metal), lens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 16), new THREE.MeshBasicMaterial({ color: 0x223322 })); lens.position.z = 0.151; box.add(lens); g.add(box);
        const NB = 16, beamGeo = new THREE.CylinderGeometry(0.006, 0.006, 1, 5, 1, true); beamGeo.translate(0, -0.5, 0);
        const beams = new THREE.InstancedMesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), NB); beams.frustumCulled = false; scene.add(beams);
        const dots = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.06, 0.06), new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), NB); dots.frustumCulled = false; scene.add(dots);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), sc = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
        ob.tick = (t, info) => {
          const n = Math.max(2, Math.min(NB, ob.opts.beams || 8)), b = info.beat || 0, bar = Math.floor(b / (info.num || 4)), pat = info.playing ? bar % 4 : 0, f = (ob.facing || 0) * Math.PI / 180;
          const tr = onTruss(ob), y = headY(ob); stand.visible = !tr; hang.visible = tr; if (tr) hang.setY(truss.h - S2, y + 0.07); else stand.setH(y - 0.07); box.position.y = y;
          const sw = ob.opts.sweep && info.playing ? 12 * Math.sin(b * Math.PI / (info.num || 4)) : 0, dip = -((ob.opts.tilt || 0) + sw) * Math.PI / 180;
          ob.curTilt = (ob.opts.tilt || 0) + sw; box.rotation.x = -dip;
          const p = new THREE.Vector3(ob.x + Math.sin(f) * Math.cos(dip) * 0.16, y + Math.sin(dip) * 0.16, ob.z + Math.cos(f) * Math.cos(dip) * 0.16), vis = 0.35 + 0.65 * api.haze;
          const em = ob.beams = ob.beams || []; em.length = 0;
          for (let i = 0; i < NB; i++) {
            if (i >= n || (pat === 3 && Math.floor(b * 4 + i) % 2)) { m4.makeScale(0, 0, 0); beams.setMatrixAt(i, m4); dots.setMatrixAt(i, m4); continue; }
            const k = n > 1 ? i / (n - 1) - 0.5 : 0; let yaw, el;
            if (pat === 0) { yaw = k * 1.0 + 0.45 * Math.sin(b * Math.PI / 2); el = 0.02; }
            else if (pat === 1) { yaw = k * 1.1; el = 0.15 * Math.sin(b * Math.PI / 2); }
            else if (pat === 2) { const a = i / n * Math.PI * 2 + b * 0.8; yaw = Math.cos(a) * 0.35; el = Math.sin(a) * 0.18; }
            else { yaw = k * 1.2; el = -0.03; }
            el += dip; const d = new THREE.Vector3(Math.sin(f + yaw) * Math.cos(el), Math.sin(el), Math.cos(f + yaw) * Math.cos(el)).normalize(), h = hitOf(p, d, 13);
            em.push({ p, d: d.clone(), L: h.L, col: colOf(ob, info, i).clone() });
            q.setFromUnitVectors(tmpV.set(0, -1, 0), d); m4.compose(p, q, sc.set(1, h.L, 1)); beams.setMatrixAt(i, m4); beams.setColorAt(i, c.copy(colOf(ob, info, i)).multiplyScalar(vis));
            if (h.kind) { const nn = h.nrm.clone(); q.setFromUnitVectors(Z, nn); h.at.addScaledVector(nn, 0.01); m4.compose(h.at, q, sc.set(1, 1, 1)); dots.setMatrixAt(i, m4); dots.setColorAt(i, c.copy(colOf(ob, info, i))); }
            else { m4.makeScale(0, 0, 0); dots.setMatrixAt(i, m4); } }
          beams.instanceMatrix.needsUpdate = dots.instanceMatrix.needsUpdate = true; if (beams.instanceColor) beams.instanceColor.needsUpdate = true; if (dots.instanceColor) dots.instanceColor.needsUpdate = true; };
        ob.free = () => { scene.remove(beams, dots); beams.geometry.dispose(); dots.geometry.dispose(); };
      }
    };
    api.stage = stage; api.setStage = shape => { stage.shape = shape; Object.assign(truss, shape === 'rect' ? { ring: false, x0: -4.3, x1: 4.3, z0: -3.0, z1: 2.3 } : { ring: true, cx: 0, cz: 0, r: stageR - 0.35 }); truss.cross = []; trussBuilt = -1; };
    api.truss = truss; api.trussSnap = (x, z) => trussSnap(x, z); api.setTruss = h => { truss.h = Math.max(RANGE.truss[0], Math.min(RANGE.truss[1], h)); };
    let count = 0;
    function add(type, opts) {
      if (!BUILD[type]) return null;
      const ob = { type, n: count++, x: 0, z: 0, facing: 0, opts: {}, group: new THREE.Group(), ringR: TYPES[type].ring, tick: null, free: null };
      Object.assign(ob, { x: opts.x || 0, z: opts.z || 0, facing: opts.facing || 0 }); Object.assign(ob.opts, opts); delete ob.opts.x; delete ob.opts.z; delete ob.opts.facing;
      ob.place = () => { if (onTruss(ob)) { const sn = trussSnap(ob.x, ob.z, !!ob.dragging); ob.x = sn[0]; ob.z = sn[1]; } ob.group.position.set(ob.x, 0, ob.z); ob.group.rotation.y = ob.facing * Math.PI / 180; };
      /* its height handle (where to drag it up and down), the heights it can have, and setting one (on the truss: the truss) */
      ob.handle = () => [ob.x, onTruss(ob) ? truss.h + 0.2 : headY(ob) + (type === 'discoball' ? 0.34 : 0.16), ob.z];
      ob.range = () => onTruss(ob) ? RANGE.truss : RANGE[type] || [0, 0];
      ob.height = () => onTruss(ob) ? truss.h : headY(ob);
      ob.setHeight = h => { const r = ob.range(); h = Math.max(r[0], Math.min(r[1], h)); if (onTruss(ob)) api.setTruss(h); else ob.opts.height = h; };
      ob.canLift = type !== 'fog';
      const TILT0 = { spot: [38, 55], laser: [-10, 25], strobe: [0, 30] }[type] || [0, 0];
      ob.mount = m => { ob.opts.mount = m; if (m === 'truss') { const sn = trussSnap(ob.x, ob.z); ob.x = sn[0]; ob.z = sn[1]; ob.facing = Math.round(sn[2] / 5) * 5; ob.opts.tilt = Math.max(ob.opts.tilt || 0, TILT0[1]); } else ob.opts.tilt = Math.min(ob.opts.tilt != null ? ob.opts.tilt : TILT0[0], TILT0[0] + 7); };
      /* its tilt handle: a point out along where it aims (its middle aim: a moving light's sweep is round it), and setting
         the tilt (degrees down from level) */
      ob.canTilt = type === 'spot' || type === 'laser' || type === 'strobe';
      ob.tiltRange = { spot: [-10, 89], laser: [-40, 80], strobe: [-30, 80] }[type] || [0, 0];
      ob.head = () => [ob.x, headY(ob), ob.z];
      ob.aimHandle = () => { const f = ob.facing * Math.PI / 180, tl = (ob.opts.tilt || 0) * Math.PI / 180, r = type === 'spot' ? 0.75 : 0.6, h = ob.head(); return [h[0] + Math.sin(f) * Math.cos(tl) * r, h[1] - Math.sin(tl) * r, h[2] + Math.cos(f) * Math.cos(tl) * r]; };
      ob.setTilt = d => { ob.opts.tilt = Math.round(Math.max(ob.tiltRange[0], Math.min(ob.tiltRange[1], d))); };
      if (ob.opts.tilt == null) ob.opts.tilt = ({ spot: 38, laser: -10 })[type] || 0;
      if (type === 'laser' && ob.opts.restore && ob.opts.lv == null) ob.opts.tilt -= 11;   // (a setup saved before the box tipped with its beams: the same aim)
      if (type === 'laser') ob.opts.lv = 2;
      const restore = ob.opts.restore; delete ob.opts.restore;   // (from a saved setup: a light out over the stage puts its cross truss back up)
      scene.add(ob.group); BUILD[type](ob); if (opts.mount === 'truss') { if (restore) { ob.opts.mount = 'truss'; ob.facing = opts.facing || 0; } else ob.mount('truss'); }
      ob.dragging = !!restore; ob.place(); ob.dragging = false; objects.push(ob); return ob;
    }
    function remove(ob) { const i = objects.indexOf(ob); if (i < 0) return; objects.splice(i, 1); scene.remove(ob.group); if (ob.free) ob.free();
      ob.group.traverse(m => { if (m.geometry && m.geometry !== coneGeo && m.geometry !== poolGeo) m.geometry.dispose(); }); }
    /* the fog lit by the lights: each puff takes the colours of the beams (spotlights, lasers) passing through it and the strobe's
       flash, added together (a sum of light, so red and green make yellow), its own grey dimmed under them; at most twice as much
       light as the puff's own, no channel past full, and a lit puff a little more opaque */
    const tint = new THREE.Color(), tv = new THREE.Vector3();
    function tintFog() {
      const fogs = objects.filter(ob => ob.type === 'fog' && ob.parts); if (!fogs.length) return;
      const spots = objects.filter(ob => ob.type === 'spot' && ob.emit), lasers = objects.filter(ob => ob.type === 'laser' && ob.beams && ob.beams.length), flashes = objects.filter(ob => ob.type === 'strobe' && ob.flash);
      for (const F of fogs) for (const q of F.parts) { if (q.life <= 0) continue; const s = q.s, P = s.position, rad = s.scale.x * 0.45; tint.setRGB(0, 0, 0); let w = 0;
        for (const ob of spots) { const E = ob.emit; tv.copy(P).sub(E.p); const al = tv.dot(E.d); if (al <= 0 || al > E.L) continue; const perp = Math.sqrt(Math.max(0, tv.lengthSq() - al * al)), R = al * E.tan + rad;
          if (perp >= R) continue; const k = Math.pow(1 - perp / R, 1.5) * Math.min(1, al / 0.6) * 0.95; tint.r += E.col.r * k; tint.g += E.col.g * k; tint.b += E.col.b * k; w += k; }
        for (const ob of lasers) for (const B of ob.beams) { tv.copy(P).sub(B.p); const al = tv.dot(B.d); if (al <= 0 || al > B.L) continue; const perp = Math.sqrt(Math.max(0, tv.lengthSq() - al * al)); if (perp >= rad) continue;
          const k = 0.5 * (1 - perp / rad); tint.r += B.col.r * k; tint.g += B.col.g * k; tint.b += B.col.b * k; w += k; }
        for (const ob of flashes) { const d = P.distanceTo(ob.flash.p), k = Math.max(0, 1 - d / 7) * 1.2; tint.r += k; tint.g += k; tint.b += k; w += k; }
        const lit = Math.min(2, w), sc = w > 2 ? 2 / w : 1, own = 1 - 0.45 * Math.min(1, lit);
        s.material.color.setRGB(Math.min(1, F.base.r * own + tint.r * sc * 0.6), Math.min(1, F.base.g * own + tint.g * sc * 0.6), Math.min(1, F.base.b * own + tint.b * sc * 0.6));
        s.material.opacity *= 1 + 0.5 * Math.min(1, lit); } }
    /* ── glare and dazzle: each light seen by the camera (info.cam) glows where it shines from (a spotlight's lens, the laser's
       aperture, the strobe's panel as it flashes, a glint on the disco ball), the more the straighter it points at the camera,
       hidden by what stands in front of it; and when a beam, a laser beam, a reflection off the ball or a flash comes straight
       into the camera, the view is dazzled: a wash of its colour that comes at once and fades over half a second
       (api.dazzle: { k, col, p }, for the page to draw over the picture) ── */
    const glareTex = canvasTex((g, n) => { const c = n / 2, r = g.createRadialGradient(c, c, 0, c, c, c); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.12, 'rgba(255,255,255,0.8)'); r.addColorStop(0.4, 'rgba(255,255,255,0.18)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'lighter';
      for (const [w, a] of [[n * 0.012, 0], [n * 0.012, Math.PI / 2], [n * 0.006, Math.PI / 4], [n * 0.006, -Math.PI / 4]]) { g.save(); g.translate(c, c); g.rotate(a); const l = g.createLinearGradient(-c, 0, c, 0); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,0.9)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect(-c, -w, n, w * 2); g.restore(); } }, 256);
    const glares = [], glareAt = i => { while (glares.length <= i) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glareTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sp.renderOrder = 5; scene.add(sp); glares.push(sp); } return glares[i]; };
    api.dazzle = { k: 0, col: new THREE.Color(1, 1, 1), p: new THREE.Vector3() };
    const gv = new THREE.Vector3(), gc = new THREE.Color();
    /* a laser beam dazzles within about 1° of the camera (fully under ½°), a reflection off the ball within about 1.2°: passing flashes */
    function glareAndDazzle(cam, dt) {
      let n = 0, dz = 0; const dcol = new THREE.Color(0, 0, 0), dp = new THREE.Vector3();
      const glow = (p, col, k, size) => { if (k < 0.02) return; const sp = glareAt(n++), toC = gv.copy(cam.position).sub(p), dist = toC.length(); sp.visible = true;
        sp.position.copy(p).addScaledVector(toC.normalize(), 0.18); const sc = (size || 0.35) * (0.5 + 1.6 * k) * Math.min(1.6, 0.4 + dist * 0.12); sp.scale.set(sc, sc, 1); sp.material.color.copy(col).multiplyScalar(Math.min(1.4, 0.35 + k)); sp.material.opacity = Math.min(1, k * 1.2); };
      let src = '';
      const hit = (p, col, k, s) => { if (k <= dz) return; dz = k; dcol.copy(col); dp.copy(p); src = s; };
      for (const ob of objects) {
        if (ob.type === 'spot' && ob.emit) { const E = ob.emit, toC = gv.copy(cam.position).sub(E.p), dist = toC.length(); toC.normalize(); const cosA = toC.dot(E.d), half = Math.atan(E.tan), c0 = Math.cos(half * 1.5);
          const k = cosA > c0 ? 0.3 + 0.7 * Math.pow((cosA - c0) / (1 - c0), 1.5) : cosA > 0 ? 0.08 + 0.14 * cosA : 0.03; glow(E.p, E.col, k, 0.3);
          if (cosA > Math.cos(half)) hit(E.p, E.col, Math.pow((cosA - Math.cos(half)) / (1 - Math.cos(half)), 1.2) * (0.55 + 0.45 * Math.max(0, 1 - dist / 14)), 'spot'); }
        if (ob.type === 'laser' && ob.beams && ob.beams.length) { let best = 0, bc = null, bp = null;
          for (const B of ob.beams) { const toC = gv.copy(cam.position).sub(B.p), dist = toC.length(); toC.normalize(); const cosA = toC.dot(B.d), k = cosA > 0.99997 ? 1 : cosA > 0.99985 ? (cosA - 0.99985) / 0.00012 : 0; if (k > best) { best = k; bc = B.col; bp = B.p; } }
          const B0 = ob.beams[0]; glow(B0.p, B0.col, 0.15 + 0.85 * best, 0.18); if (best > 0) hit(bp, bc, best, 'laser'); }
        if (ob.type === 'strobe' && ob.flash) { const F = ob.flash, toC = gv.copy(cam.position).sub(F.p); toC.normalize(); const cosA = F.d ? toC.dot(F.d) : 0.5; glow(F.p, F.col, 0.5 + 0.5 * Math.max(0, cosA), 0.6); if (cosA > 0.3) hit(F.p, F.col, 0.45 + 0.4 * cosA, 'strobe'); }
        if (ob.type === 'discoball' && ob.rays) { const R = ob.rays, cy = Math.cos(R.ang), sy = Math.sin(R.ang), toC = gv.copy(cam.position).sub(R.p).normalize(); let best = -1;
          for (const d0 of R.dirs) { const c = (d0.x * cy + d0.z * sy) * toC.x + d0.y * toC.y + (-d0.x * sy + d0.z * cy) * toC.z; if (c > best) best = c; }
          const k = best > 0.99996 ? 1 : best > 0.99978 ? (best - 0.99978) / 0.00018 : 0;
          glow(R.p.clone().addScaledVector(toC, 0.26), R.col, 0.06 + 0.9 * k, 0.22); if (k > 0) hit(R.p, R.col, 0.75 * k, 'discoball'); }
      }
      for (let i = n; i < glares.length; i++) glares[i].visible = false;
      const D = api.dazzle, rise = dz > D.k; D.k += (dz - D.k) * Math.min(1, dt * (rise ? 30 : 2.2)); if (rise && dz > 0.05) { D.col.lerp(dcol, 0.6); D.p.copy(dp); D.src = src; } }
    function update(t, info) {
      info = info || {};
      /* the haze: what the fog machines have put in the air, slowly clearing */
      const fogs = objects.filter(ob => ob.type === 'fog'), target = fogs.length ? Math.min(1, 0.3 + fogs.reduce((s, ob) => s + (ob.hazeFrom || 0), 0) * 1.4) : 0.3;
      api.haze += (target - api.haze) * Math.min(1, (info.dt || 0.016) * 0.6);
      trussMesh.visible = objects.some(onTruss) || !!api.showTruss; if (trussMesh.visible && trussBuilt !== trussKey()) buildTruss();
      for (const ob of objects) ob.place();
      if (!objects.some(ob => ob.dragging)) pruneCross();
      for (const ob of objects) if (ob.tick) ob.tick(t, info);
      tintFog();
      if (info.cam) glareAndDazzle(info.cam, info.dt || 0.016);
    }
    return api;
  }
  global.HouseStageFX = { create, TYPES };
})(typeof window !== 'undefined' ? window : globalThis);
