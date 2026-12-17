/* ══════════════════════════════════════════════════════════════════════════
   house-character-view3d.js — one house character in a small 3D view you can
   look round, for the 3D poser and the 3D keyframe editor.

   Load after house-character.js, house-head-3d.js and house-character-three.js.
   three.js is passed in (the pages import it: data-h3d-three on <html> or jsDelivr).

     const v = HouseCharacterView3D.create(THREE, container, { onChange })
     v.set(character, { x3, lift, shift })   show this character in this pose:
                 character   a HouseCharacter object (its joints, turns, head facing, nod, face)
                 x3          the 3D extras (house-character-three.js: turn, torsoTwist, …)
                 lift        cm above the floor, shift cm sideways (the keyframe editor's own fields)
     v.ghosts([{ character, x3, lift, shift, opacity, tint }, …])   onion skin: other poses (the frames
                 before and after, say) drawn as see-through ghosts round the character; [] for none.
                 opacity 0–1 (0.4), tint a '#rrggbb' colour the ghost is washed with (a light blue).
                 Up to 24. Each ghost is a crowd of one, with a small face texture, kept for reuse.
     v.view('front' | 'quarter' | 'side' | 'back' | 'top')   jump to a camera angle
     v.png() → data URL of what the view shows
     v.dispose()

   opts.joints: posing by hand: hover a part to see the joint and movement it turns, drag it to move (see below).

   The camera: drag to turn round the character (away from it, when posing by hand is on), right-drag or Shift + drag to move,
   wheel or pinch to zoom, double-click to frame the character again. The buttons in the
   corner jump to the usual angles. It draws only when something changed.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const STYLE = `
  .hcv3{ position:relative; width:100%; height:100%; overflow:hidden; touch-action:none; cursor:grab; }
  .hcv3.grabbing{ cursor:grabbing; }
  .hcv3 canvas{ display:block; width:100%; height:100%; }
  .hcv3-views{ position:absolute; left:8px; top:8px; display:flex; flex-wrap:wrap; gap:2px; padding:3px; z-index:2;
    border-radius:100px; background:var(--color-background-primary,#fff); border:1px solid var(--color-border-secondary,#ddd); box-shadow:0 2px 8px rgba(0,0,0,.12); }
  .hcv3-views button{ min-width:0; height:26px; padding:0 9px; border:0; border-radius:100px; background:transparent; color:var(--text-primary,#222);
    font:600 .7333rem/1 var(--font-sans,sans-serif); cursor:pointer; }
  .hcv3-views button:hover{ background:var(--surface-1,#f4f4f4); }
  .hcv3-views button[aria-pressed="true"]{ background:var(--color-background-info,#e6f1fb); color:var(--color-text-info,#185fa5); }
  .hcv3.posing{ cursor:pointer; } .hcv3.posing.grabbing{ cursor:grabbing; }
  .hcv3-tip{ position:absolute; z-index:3; pointer-events:none; padding:3px 9px; border-radius:100px; white-space:nowrap;
    font:600 .7333rem/1.3 var(--font-sans,sans-serif); color:#fff; background:rgba(24,95,165,.92); box-shadow:0 2px 8px rgba(0,0,0,.18); }
  .hcv3-tip small{ font-weight:400; opacity:.8; margin-left:6px; }
  .hcv3-tip .hcv3-deg{ display:inline-block; min-width:2.6em; margin-left:6px; padding:0 5px; border-radius:100px; background:rgba(255,255,255,.22); font-variant-numeric:tabular-nums; text-align:center; }
  .hcv3-tip[hidden]{ display:none; }
  .hcv3-msg{ position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:.85rem; color:var(--text-muted,#888); pointer-events:none; }`;
  const VIEWS = { front: [0, 0.12], quarter: [0.7, 0.22], side: [Math.PI / 2, 0.08], back: [Math.PI, 0.12], top: [0.35, 1.25] };
  const LABELS = [['front', 'Front'], ['quarter', '¾'], ['side', 'Side'], ['back', 'Back'], ['top', 'Above']];
  const GHOST_MAX = 24, GHOST_OP = 0.4, GHOST_TINT = '#8fb8ff';   // onion skin: how many, how solid and what colour by default
  // what changes with the pose, not with who they are or what they wear
  const POSE_KEYS = ['joints', 'torsoOrientation', 'pelvisOrientation', 'head', 'headNod', 'back', 'flipped', 'eyebrows', 'eyes', 'mouth', 'lift', 'shift', 'x3', 'name', 'schema', 'pose3d', 'cast'];

  function create(THREE, host, opts) {
    opts = opts || {};
    if (!document.getElementById('hcv3-style')) { const st = document.createElement('style'); st.id = 'hcv3-style'; st.textContent = STYLE; document.head.appendChild(st); }
    const box = document.createElement('div'); box.className = 'hcv3'; host.appendChild(box);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1));
    box.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(3, 6, 4); scene.add(sun);
    // the floor: a soft disc with a few rings, so the turns read
    const floorMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.05, depthWrite: false });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.002; scene.add(floor);
    const rings = new THREE.Group();
    [0.5, 1, 1.5].forEach(r => { const g = new THREE.RingGeometry(r - 0.004, r + 0.004, 64); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.12, depthWrite: false })); m.rotation.x = -Math.PI / 2; rings.add(m); });
    // a small arrow on the floor: the way the picture's viewer is (the 2D drawing's front)
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 3), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
    arrow.rotation.set(Math.PI / 2, 0, 0); arrow.position.set(0, 0.001, 1.62); rings.add(arrow);
    scene.add(rings);
    const HCT = global.HouseCharacterThree;
    const crowd = HCT.crowd(THREE, { scene, renderer, max: 4, heads: 8 });
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
    const cam = { yaw: 0, pitch: 0.12, dist: 4.4, tx: 0, ty: 0.85, tz: 0 };
    let person = null, lookKey = '', pose = null, dirty = true, raf = 0, curView = 'front';

    /* ── a character and its pose, as the crowd takes them ── */
    function posed(character, o) {
      o = o || {};
      const HC = global.HouseCharacter, d = HC.normalize(character);
      const look = JSON.stringify(Object.keys(d).filter(k => !POSE_KEYS.includes(k)).sort().map(k => [k, d[k]]));
      const x3 = Object.assign({}, o.x3 || character.x3 || {});
      return {
        d, look,
        pose: { j: Object.assign({}, d.joints), turn: d.torsoOrientation || 0, head: character.head || d.head, nod: d.headNod || 0, x3 },
        facing: d.back ? 180 : 0,   // a back view: the body turned away from the picture's viewer
        y: Math.max(0, +o.lift || +character.lift || 0) / 100,
        x: (+o.shift || +character.shift || 0) / 100
      };
    }
    // put a posed character on a crowd's person (made the first time); the face changes without rebuilding the head
    function apply(entry, c, r) {
      if (!entry.p) { entry.p = c.add(r.d, { action: () => entry.pose, x: 0, z: 0 }); entry.look = r.look; }
      else if (r.look !== entry.look) { entry.p.set({ character: r.d }); entry.look = r.look; }
      const p = entry.p;
      p.data.eyebrows = r.d.eyebrows; p.data.eyes = r.d.eyes; p.data.mouth = r.d.mouth;
      entry.pose = r.pose;
      p.facing = r.facing; p.y = r.y; p.x = r.x; p.ground = 0;
    }
    const main = { p: null, look: '', pose: null };
    function set(character, o) {
      main.char = character; main.opts = o || {};   // kept for posing by hand (below)
      apply(main, crowd, posed(character, o));
      person = main.p; pose = main.pose; lookKey = main.look;
      touch();
    }

    /* ── onion skin: ghosts, each in a crowd of its own (a crowd's materials are shared by everyone in it) whose
          materials are see-through and washed with the ghost's colour; opacity and colour can change at any time ── */
    const ghostCrowds = [], ghostOf = [];
    function ghostCrowd(i) {
      if (ghostCrowds[i]) return ghostCrowds[i];
      const c = HCT.crowd(THREE, { scene, renderer, max: 1, heads: 1, atlas: 512 });
      const mats = { toon: [], lines: [], shadow: [] };
      c.group.traverse(ob => {
        const m = ob.material; if (!m || m._hcvGhost) return;
        m._hcvGhost = true; m.transparent = true;
        if (m.isShaderMaterial) {   // the outlines: their alpha from a uniform of their own
          m.uniforms.uGhostA = { value: 1 };
          m.fragmentShader = 'uniform float uGhostA;\n' + m.fragmentShader.replace('vCol * 0.42, 1.0)', 'vCol * 0.42, uGhostA)');
          mats.lines.push(m);
        } else if (m.isMeshBasicMaterial) mats.shadow.push(m);
        else {
          mats.toon.push(m);
          if (ob.isBatchedMesh) {   // heads and trunks: their outline pass too
            const ob0 = m.onBeforeCompile;
            m.onBeforeCompile = (sh, r) => { ob0.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('vColor.rgb * 0.42, 1.0)', 'vColor.rgb * 0.42, opacity)'); };
            m.customProgramCacheKey = () => 'hc3-head-geo-ghost';
          }
        }
        m.needsUpdate = true;
      });
      c._mats = mats; c._look = '';
      return (ghostCrowds[i] = c);
    }
    const tintCol = new THREE.Color(), white = new THREE.Color(1, 1, 1);
    function paintGhost(c, op, tint) {
      const look = op.toFixed(3) + tint; if (c._look === look) return; c._look = look;
      tintCol.set(tint);
      c._mats.toon.forEach(m => { m.opacity = op; m.color.copy(white).lerp(tintCol, 0.55); if (m.emissive) m.emissive.copy(tintCol).multiplyScalar(0.22); });
      c._mats.lines.forEach(m => { m.uniforms.uGhostA.value = op; });
      c._mats.shadow.forEach(m => { m.opacity = 0.16 * op; });
    }
    function ghosts(list) {
      list = (list || []).filter(g => g && g.character).slice(0, GHOST_MAX);
      const n = Math.max(list.length, ghostOf.length);
      for (let i = 0; i < n; i++) {
        const g = list[i];
        if (!g) { if (ghostOf[i] && ghostOf[i].p) ghostOf[i].p.visible = false; continue; }
        const c = ghostCrowd(i);
        paintGhost(c, g.opacity != null ? Math.max(0.02, Math.min(1, +g.opacity)) : GHOST_OP, g.tint || GHOST_TINT);
        if (!ghostOf[i]) ghostOf[i] = { p: null, look: '', pose: null };
        apply(ghostOf[i], c, posed(g.character, g));
        ghostOf[i].p.visible = true;
      }
      touch();
    }

    /* ── drawing ── */
    function touch() { dirty = true; if (!raf) raf = requestAnimationFrame(frame); }
    global.addEventListener('house-items-ready', touch);   // the instruments arrived (house-character-three.js loads them): draw them
    function place() {
      const p = [cam.tx + cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw), cam.ty + cam.dist * Math.sin(cam.pitch), cam.tz + cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw)];
      camera.position.set(p[0], p[1], p[2]); camera.lookAt(cam.tx, cam.ty, cam.tz);
    }
    function resize() {
      const w = box.clientWidth || 300, h = box.clientHeight || 300;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); touch();
    }
    const pending = () => crowd.stats().pending + ghostCrowds.reduce((s, c) => s + (c ? c.stats().pending : 0), 0);
    function updateAll() { crowd.update(camera, 0); ghostCrowds.forEach(c => c && c.update(camera, 0)); }
    let busy = false;   // a head was still being made at the last frame
    function frame() {
      raf = 0;
      const now = pending() > 0;
      // a frame after the last head is done too: it is what puts the new head (and its face) on the stage
      if (!dirty && !now && !busy) return;
      dirty = false;
      place(); updateAll(); renderer.render(scene, camera);
      busy = pending() > 0;
      if (busy || now) raf = requestAnimationFrame(frame);   // keep going while a head is being made, and once more after
    }
    function renderNow() { place(); updateAll(); renderer.render(scene, camera); }

    /* ── camera buttons ── */
    const bar = document.createElement('div'); bar.className = 'hcv3-views'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Camera');
    bar.innerHTML = LABELS.map(([id, l]) => `<button type="button" data-v="${id}" aria-pressed="${id === 'front'}" title="Look from ${id === 'quarter' ? 'three-quarters' : id === 'top' ? 'above' : 'the ' + id}">${l}</button>`).join('');
    box.appendChild(bar);
    bar.addEventListener('click', e => { const b = e.target.closest('button'); if (b) view(b.dataset.v); });
    function markView(id) { curView = id; for (const b of bar.children) b.setAttribute('aria-pressed', String(b.dataset.v === id)); }
    function view(id) {
      const v = VIEWS[id]; if (!v) return;
      Object.assign(cam, { yaw: v[0], pitch: v[1], dist: id === 'top' ? 5 : 4.4, tx: 0, ty: 0.85, tz: 0 });
      markView(id); touch();
    }

    /* ── posing by hand ──
       opts.joints = { anatomy() → the page's body pose sliders [{ id, label, k, f, o, lo, hi }] (shown value = f × the
       setting k + o; k a joint id, 'x3.…' or 'headNod'), set(k, value, id) to change a setting, enabled() (optional),
       end() (optional: a drag is over) }. Hovering a part of the character rings the joint it turns about and names
       the movement (the one that moves it most as the camera sees it; with Shift held, the joint's other movement — for a
       joint that turns three ways, such as the shoulder, the wrist, the hip or the neck; with Alt held, the part's rotation
       about its own length); dragging moves that setting so the part follows the pointer. With Shift the movement is kept
       for the whole drag. Shift + drag on the background still moves the camera. */
    const JD = opts.joints || null, K = HCT.METRES_PER_PX;
    const PARTS = [   // a: b: the capsule picked (b omitted: a ball); pivot → end: what the movement swings; probe: what a rotation swings
      { fr: { f: 'upperArm', p: 'chest' }, a: 'shoulder', b: 'elbow', r: R => R.arm[0], pivot: 'shoulder', end: 'elbow', probe: 'wrist', moves: ['shFlex', 'shAbd'], twist: 'armRot', side: 1 },
      { a: 'elbow', b: 'wrist', r: R => R.arm[1], pivot: 'elbow', end: 'wrist', probe: 'hand', moves: ['elbow'], twist: 'wristRot', side: 1 },
      { fr: { f: 'hand', own: 1, r: 'foreArm' }, a: 'wrist', b: 'hand', r: R => R.arm[2] + 3, pivot: 'wrist', end: 'hand', probe: 'hand', moves: ['wristFlex', 'wristDev'], twist: 'wristRot', side: 1 },
      { fr: { f: 'thigh', p: 'pelvis' }, a: 'hip', b: 'knee', r: R => R.leg[0], pivot: 'hip', end: 'knee', probe: 'ankle', moves: ['hipFlex', 'hipAbd'], twist: 'legRot', side: 1 },
      { a: 'knee', b: 'ankle', r: R => R.leg[1], pivot: 'knee', end: 'ankle', probe: 'toe', moves: ['knee'], twist: 'legRot', side: 1 },
      { a: 'heel', b: 'toe', r: R => R.foot + 2, pivot: 'ankle', end: 'toe', probe: 'toe', moves: ['ankleFlex', 'footRot'], twist: 'footRot', side: 1 },
      { fr: { f: 'head', p: 'chest' }, a: 'head', r: R => R.head, pivot: 'neck', end: 'crown', probe: 'crown', moves: ['neckFlex', 'neckLat'], twist: 'neckRot' },
      { fr: { f: 'head', p: 'chest' }, a: 'neck', b: 'anchor', r: R => R.neck + 2, pivot: 'neck', end: 'crown', probe: 'crown', moves: ['neckFlex', 'neckLat'], twist: 'neckRot' },
      { fr: { f: 'chest', p: 'body' }, a: 'waist', b: 'neck', r: R => R.chest * 0.9, pivot: 'waist', end: 'neck', probe: 'shoulderL', moves: ['trunk', 'trunkLat'], twist: 'torsoTwist' },
      { fr: { f: 'body', own: 1 }, a: 'pelvis', r: R => R.hips * 0.95, pivot: 'root', end: 'neck', probe: 'shoulderL', moves: ['bodyFlex', 'bodyLat'], twist: 'turn' }];
    const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
    /* the ring round the joint, with a gauge: a tick every 5°, a longer one every 45°, the longest at 0 (the setting's
       0, or for a swing the limb where all three settings are 0), and a needle where the part is now */
    const GBLUE = 0x2a7de1, gmat = o => Object.assign(new THREE.LineBasicMaterial({ color: GBLUE, depthTest: false, transparent: true, opacity: o }), {});
    const gauge = new THREE.Group(); gauge.matrixAutoUpdate = false; gauge.visible = false; scene.add(gauge);
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 72), new THREE.MeshBasicMaterial({ color: GBLUE, depthTest: false, transparent: true, opacity: 0.9 }));
    const tickGeo = (major) => { const v = [];
      for (let a = 0; a < 360; a += 5) { const isM = a % 45 === 0; if (isM !== major) continue; const r0 = a === 0 ? 0.62 : isM ? 0.8 : 0.9, r1 = a === 0 ? 1.14 : 1, t = a * Math.PI / 180;
        v.push(Math.cos(t) * r0, Math.sin(t) * r0, 0, Math.cos(t) * r1, Math.sin(t) * r1, 0); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g; };
    const ticksMinor = new THREE.LineSegments(tickGeo(false), gmat(0.55)), ticksMajor = new THREE.LineSegments(tickGeo(true), gmat(1));
    const needle = new THREE.Group();
    { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1.2, 0, 0], 3));
      needle.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xe8590c, depthTest: false })));
      const tipM = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xe8590c, depthTest: false })); tipM.position.x = 1.2; needle.add(tipM); }
    const gTurn = new THREE.Group(); gTurn.add(ticksMinor, ticksMajor);   // the ticks turn so 0 is where it should be
    gauge.add(ringMesh, gTurn, needle);
    gauge.traverse(o => { o.renderOrder = 999; });
    const tip = document.createElement('div'); tip.className = 'hcv3-tip'; tip.hidden = true; box.appendChild(tip);
    let hover = null, jd = null;
    const wrapD = v => ((v + 180) % 360 + 360) % 360 - 180;
    const rawOf = (k, d, x3) => k.startsWith('x3.') ? +(x3[k.slice(3)] || 0) : k === 'headNod' ? +(d.headNod || 0) : +((d.joints || {})[k] || 0);
    const isJ = k => !k.startsWith('x3.') && k !== 'headNod';
    const valueOf = (row, d, x3) => { const v = row.f * rawOf(row.k, d, x3) + row.o; return isJ(row.k) ? wrapD(v) : v; };
    function state() { const d = global.HouseCharacter.normalize(main.char); return { d, x3: Object.assign({}, main.opts.x3 || main.char.x3 || {}) }; }
    // where everything would go with setting k at raw value v
    function probeWith(st, k, v) { return probeMany(st, { [k]: v }); }
    function probeMany(st, kv) {
      const d = JSON.parse(JSON.stringify(st.d)), x3 = Object.assign({}, st.x3);
      for (const k in kv) { const v = kv[k]; if (k.startsWith('x3.')) x3[k.slice(3)] = v; else if (k === 'headNod') d.headNod = v; else d.joints[k] = v; }
      const r = posed(d, Object.assign({}, main.opts, { x3 }));
      return crowd.probe(main.p, r.pose);
    }
    /* ── joints that turn three ways (shoulder, wrist, hip, neck, trunk, whole body) ──
       Their three settings are angles applied one after another, so once a limb is out at an angle a setting no longer
       moves it the way its name says (with the arm straight forward, the shoulder's 2D angle only turns it about its
       length). So dragging moves the part about anatomical axes instead, and works out how much of each setting that
       takes: flexion about the parent's side-to-side axis, abduction (or lateral flexion, deviation) about its
       front-to-back one, both kept square to the limb (where one of them would run along the limb, the horizontal
       movement about the up axis takes its place: horizontal flexion or abduction), and rotation about the limb's own
       length. The wrist and the whole body use their own axes: the wrist bends toward the palm or the thumb whichever
       way the hand is turned. */
    const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
      sc: (a, k) => [a[0] * k, a[1] * k, a[2] * k], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
      len: a => Math.hypot(a[0], a[1], a[2]) };
    V.n = a => V.sc(a, 1 / (V.len(a) || 1));
    // the small turn that takes frame F0 to F1 (columns), as a rotation vector, radians
    function turnOf(F1, F0) {
      const M = (a, b) => F1[0][a] * F0[0][b] + F1[1][a] * F0[1][b] + F1[2][a] * F0[2][b];
      return [(M(2, 1) - M(1, 2)) / 2, (M(0, 2) - M(2, 0)) / 2, (M(1, 0) - M(0, 1)) / 2];
    }
    // the settings' amounts (raw units) that turn the part by 1° about axis t: damped least squares on the three turns
    function solve3(J, t) {
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
      for (let i = 0; i < 3; i++) { b[i] = V.dot(J[i], t); for (let k = 0; k < 3; k++) A[i][k] = V.dot(J[i], J[k]); }
      const lam = 1e-4 * (A[0][0] + A[1][1] + A[2][2]) / 3 + 1e-14;   // just enough to stay solvable at a gimbal lock for (let i = 0; i < 3; i++) A[i][i] += lam;
      const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      const D = det(A); if (!D) return [0, 0, 0];
      const d = [0, 1, 2].map(c => det(A.map((r, i) => r.map((v, k) => k === c ? b[i] : v))) / D);
      const big = Math.max(...d.map(Math.abs)); return big > 12 ? d.map(v => v * 12 / big) : d;   // near a lock: no wild jumps
    }
    const strip = l => l.replace(/\s*\(.*\)\s*/, '');
    function intent3(h, md, alt, shift) {
      const rows = JD.anatomy(), byId = id => rows.find(r => r.id === id + (h.part.side && !/[LR]$/.test(id) ? h.s : ''));
      const R3 = [byId(h.part.moves[0]), byId(h.part.moves[1]), byId(h.part.twist)];
      if (R3.some(r => !r)) return null;
      const st = state(), P0 = crowd.probe(main.p, posed(st.d, Object.assign({}, main.opts, { x3: st.x3 })).pose);
      const FR = P0.g.frames || {}, fr = h.part.fr, side = n => n + (['head', 'chest', 'body', 'pelvis'].includes(n) ? '' : h.s), F = FR[side(fr.f)];
      if (!F) return null;
      const u = V.n(F[1]), rotAx = V.n((FR[side(fr.r || fr.f)] || F)[1]);
      // the two swing axes, and whether each has become the horizontal movement
      let ax, horiz = [false, false];
      if (fr.own) ax = [V.n(F[0]), V.n(F[2])];
      else {
        const Pf = FR[side(fr.p)], pr = v => V.sub(v, V.sc(u, V.dot(v, u)));
        let a1 = pr(Pf[0]), a2 = pr(Pf[2]); const l1 = V.len(a1), l2 = V.len(a2);
        if (l1 < 0.4 && l1 < l2) { a2 = V.n(a2); a1 = V.n(V.cross(u, a2)); } else if (l2 < 0.4) { a1 = V.n(a1); a2 = V.n(V.cross(u, a1)); } else { a1 = V.n(a1); a2 = V.n(a2); }
        ax = [a1, a2]; horiz = ax.map(a => Math.abs(V.dot(a, V.n(Pf[1]))) > 0.75);
      }
      // how each setting turns the part (per raw unit)
      const raw0 = R3.map(r => rawOf(r.k, st.d, st.x3)), DL = 2;
      const J = R3.map((r, i) => { const P = probeWith(st, r.k, raw0[i] + DL); const Fk = P.g.frames[side(fr.f)]; return V.sc(turnOf(Fk, F), 1 / DL); });
      const cand = (slot, a, pt) => {
        const d = solve3(J, V.sc(a, Math.PI / 180)), kv = {};
        R3.forEach((r, i) => { kv[r.k] = raw0[i] + d[i]; });
        const P1 = probeMany(st, kv), s0 = screen(W(P0, pt)), s1 = screen(W(P1, pt)), g = [s1[0] - s0[0], s1[1] - s0[1]];
        const row = slot === 2 ? R3[2] : R3[slot];
        let label = strip(row.label);
        const hz = slot < 2 && (md.axis ? md.horiz : horiz[slot]);
        if (hz) label = label.replace(/(lateral flexion|flexion|abduction|deviation)/, 'horizontal $1');
        const ri = slot === 2 ? 2 : slot;
        /* + is the movement's anatomical + (flexion forward, abduction out, lateral flexion to the left, wrist flexion
           toward the palm, deviation toward the thumb), as the turn about a that takes the part's resting direction that way */
        let sgnA = 1;
        if (slot < 2) {
          const B = fr.own ? F : Pf0, up = ['head', 'neck', 'waist', 'pelvis'].includes(h.part.a), sx = h.s === 'R' ? -1 : 1;
          const rest = V.sc(B[1], up ? 1 : -1), lat = V.sc(B[0], sx), fwd = B[2], tow = slot === 0 ? fwd : (h.part.a === 'wrist' ? lat : (up ? B[0] : lat));
          const ref = hz ? (slot === 0 ? V.cross(lat, fwd) : V.cross(fwd, lat)) : V.cross(rest, tow);
          sgnA = Math.sign(V.dot(a, ref)) || 1;
        }
        return { row, label, pt, G: { g, P1 }, m: Math.hypot(g[0], g[1]), twist: slot === 2, other: false, base: 's' + slot, P0, ax: a, horiz: hz,
          multi: { rows: R3, d }, dShown: slot < 2 ? sgnA : row.f * d[ri], rest: slot < 2 ? Pr : null, fwd: hz && Pf0 ? Pf0[2] : null };
      };
      // the pose with all three settings at 0: where the gauge's 0 is for a swing
      const Pr = probeMany(st, Object.fromEntries(R3.map(r => [r.k, (0 - r.o) / r.f]))), Pf0 = fr.own ? null : FR[side(fr.p)];
      // dragging: the axis chosen when the drag began, kept to the end (or until Alt or Shift changes)
      if (md.axis) { const sl = +md.lock.slice(1), c = cand(sl, md.axis, sl === 2 ? h.part.probe + h.s : h.part.end + h.s); c.other = !!md.shift; return c; }
      if (alt) return cand(2, rotAx, h.part.probe + h.s);
      const pt = h.part.end + h.s;
      const all = [cand(0, ax[0], pt), cand(1, ax[1], pt)].sort((a, b) => b.m - a.m);
      if (shift) { all[1].other = true; return all[1]; }
      return all[0];
    }
    const W = (P, name) => HCT.toWorld(P, P.g.pts[name]);
    function screen(w) { const v = v3(w).project(camera); return [(v.x + 1) / 2 * box.clientWidth, (1 - v.y) / 2 * box.clientHeight]; }
    function pick(e) {
      const P = main.p && main.p.placed; if (!P || !P.g.pts || !P.g.pts.head) return null;
      place(); camera.updateMatrixWorld();
      const r = box.getBoundingClientRect(), ndc = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera);
      const O = ray.ray.origin, D = ray.ray.direction; let best = null;
      for (const part of PARTS) for (const s of part.side ? ['L', 'R'] : ['']) {
        const a = v3(W(P, part.a + s)), b = part.b ? v3(W(P, part.b + s)) : a.clone(), rad = part.r(P.g.pts.R) * K;
        // the closest points of the ray and the segment a–b
        const u = b.clone().sub(a), w0 = O.clone().sub(a), A = D.dot(D), B = D.dot(u), C = u.dot(u), Dd = D.dot(w0), E = u.dot(w0);
        const den = A * C - B * B; let sc, tc;
        if (C < 1e-9) { sc = -Dd / A; tc = 0; } else { sc = den > 1e-9 ? (B * E - C * Dd) / den : 0; tc = (A * E - B * Dd) / den; if (den <= 1e-9) tc = E / C; }
        tc = Math.max(0, Math.min(1, tc)); sc = Math.max(0, (u.dot(D) * tc - Dd) / A);
        const p1 = O.clone().addScaledVector(D, sc), p2 = a.clone().addScaledVector(u, tc), dist = p1.distanceTo(p2);
        if (dist < rad && (!best || sc < best.t)) best = { part, s, t: sc };
      }
      return best;
    }
    // the slider a hovered part moves, and how its end moves on screen per degree of it
    // md: { alt, shift, lock } — Alt: the rotation; Shift: the movement plain dragging would not pick; lock: that movement's id, kept while dragging
    function intent(h, md) {
      md = md || {}; const alt = !!md.alt && !!h.part.twist, shift = !alt && !!md.shift && h.part.moves.length > 1;
      if (h.part.fr && JD) { const r = intent3(h, md, alt, shift); if (r) return r; }
      const rows = JD.anatomy(), byId = id => rows.find(r => r.id === id);
      const st = state(), P0 = crowd.probe(main.p, posed(st.d, Object.assign({}, main.opts, { x3: st.x3 })).pose);   // as it is now (the last frame drawn may be older)
      const grad = (row, pt) => { const raw = rawOf(row.k, st.d, st.x3), P1 = probeWith(st, row.k, raw + 1 / row.f);
        const s0 = screen(W(P0, pt)), s1 = screen(W(P1, pt)); return { g: [s1[0] - s0[0], s1[1] - s0[1]], P1 }; };
      const ids = alt ? [h.part.twist] : md.lock ? [md.lock] : h.part.moves;
      const all = [];
      for (const id of ids) { const row = byId(id + (h.part.side && !/[LR]$/.test(id) ? h.s : '')); if (!row) continue;
        const pt = (alt ? h.part.probe : h.part.end) + h.s, G = grad(row, pt), m = Math.hypot(G.g[0], G.g[1]);
        all.push({ row, pt, G, m, twist: alt, other: shift, base: id, P0, dShown: 1 }); }
      if (!all.length) return null;
      all.sort((a, b) => b.m - a.m);
      return shift && !md.lock && all.length > 1 ? all[1] : all[0];
    }
    let lastGeo = null;   // the gauge as last drawn, kept by a drag (see showRing)
    function showRing(h, it) {
      if (!it) { gauge.visible = false; tip.hidden = true; return; }
      const P0 = it.P0, piv = v3(W(P0, h.part.pivot + h.s)), end0 = v3(W(P0, it.pt)), end1 = v3(W(it.G.P1, it.pt));
      let axis = end0.clone().sub(piv).cross(end1.clone().sub(end0)), centre = piv, rad = Math.min(0.32, Math.max(0.07, end0.distanceTo(piv) * 0.55));
      const along = v3(W(P0, (h.part.b || h.part.end) + (h.part.b ? h.s : ''))).sub(v3(W(P0, h.part.a + h.s)));
      if (it.twist || axis.length() < 1e-7) {   // a rotation: a ring round the part, halfway along it
        axis = along.lengthSq() > 1e-9 ? along.clone() : new THREE.Vector3(0, 1, 0);
        centre = v3(W(P0, h.part.a + h.s)).addScaledVector(along, 0.5); rad = h.part.r(P0.g.pts.R) * K * 2.2;
      }
      axis.normalize();
      /* while dragging, the ring keeps the axis and the face it had when the drag began (it follows the joint, but never
         turns), so it doesn't wobble as the part moves; only the needle turns */
      const F0 = jd && jd.ring && jd.h === h ? jd.ring : null;
      if (F0) axis = F0.axis.clone();
      /* the gauge: the needle along the part now (square to the axis), 0 where the angle shown would be 0 */
      const perp = v => v.clone().addScaledVector(axis, -v.dot(axis));
      const pRef = it.twist ? v3(W(P0, h.part.probe + h.s)).sub(centre) : end0.clone().sub(piv);
      let cur = perp(pRef);
      if (cur.length() < 1e-6) { cur = perp(new THREE.Vector3(0, 1, 0)); if (cur.length() < 1e-6) cur = perp(new THREE.Vector3(1, 0, 0)); }
      cur.normalize();
      const curNow = cur.clone();
      if (F0) cur = F0.b1.clone();   // the ring's own 0° direction, kept
      const e2c = axis.clone().cross(cur);   // a right-handed basis (cur, e2c, axis): angles counted about +axis
      const phi = Math.atan2(curNow.dot(e2c), curNow.dot(cur));   // where the needle is in that basis (0 when not dragging)
      // which way a + change of the shown angle turns the part about +axis
      const mv1 = (it.twist ? v3(W(it.G.P1, h.part.probe + h.s)).sub(centre) : end1.clone().sub(piv)).sub(pRef);
      const wsg = Math.sign(mv1.dot(axis.clone().cross(curNow))) || 1;
      const dir = F0 ? F0.dir : wsg * (Math.sign(it.dShown || 1) || 1);
      let shown, zeroAng;   // the angle written in the tip; where 0 is, from the needle (radians, about +axis)
      let restV = null;
      if (it.rest) { restV = perp(v3(W(it.rest, it.pt)).sub(v3(W(it.rest, h.part.pivot + h.s)))); if (restV.length() < 0.25 * end0.distanceTo(piv)) restV = null; }
      if (it.rest && (it.horiz || !restV) && it.fwd) {   // a horizontal movement: counted from straight forward
        const pv = P0.g.pts[h.part.pivot + h.s], f = v3(HCT.toWorld(P0, [pv[0] + it.fwd[0] * 50, pv[1] + it.fwd[1] * 50, pv[2] + it.fwd[2] * 50])).sub(piv);
        const fp = perp(f); restV = fp.length() > 1e-6 ? fp : restV;
      }
      if (F0) {   // the 0 stays where it was; the angle is how far the needle is from it
        zeroAng = F0.zero; rad = F0.rad;
        shown = F0.fromRest ? Math.round((phi - zeroAng) * 180 / Math.PI * dir) : (() => { const st = state(); return Math.round(valueOf(it.row, st.d, st.x3)); })();
      } else if (restV) { restV.normalize(); zeroAng = Math.atan2(restV.dot(e2c), restV.dot(cur)); shown = Math.round(-zeroAng * 180 / Math.PI * dir); }
      else { const st = state(); shown = Math.round(valueOf(it.row, st.d, st.x3)); zeroAng = -shown * Math.PI / 180 * dir; }
      lastGeo = { axis: axis.clone(), b1: cur.clone(), zero: zeroAng, dir, rad, fromRest: F0 ? F0.fromRest : !!restV };
      const M = new THREE.Matrix4().makeBasis(cur, e2c, axis); M.scale(new THREE.Vector3(rad, rad, rad)); M.setPosition(centre);
      gauge.matrix.copy(M); gauge.matrixWorldNeedsUpdate = true;
      gTurn.rotation.set(0, 0, zeroAng); needle.rotation.set(0, 0, phi);
      gauge.visible = true;
      const keys = [!it.other && !it.twist && h.part.moves.length > 1 ? 'Shift: ' + otherName(h) : '', h.part.twist && !it.twist ? 'Alt: rotation' : ''].filter(Boolean);
      tip.innerHTML = (it.label || it.row.label.replace(/\s*\(.*\)\s*/, '')) + ` <b class="hcv3-deg">${shown}°</b>` + (keys.length ? '<small>' + keys.join(' · ') + '</small>' : '');
      const sc = screen([centre.x, centre.y, centre.z]);
      tip.hidden = false;
      // beside the gauge, clear of it: past its edge as the camera sees it
      const sR = Math.max(...[cur, e2c].map(v => { const q = screen([centre.x + v.x * rad, centre.y + v.y * rad, centre.z + v.z * rad]); return Math.hypot(q[0] - sc[0], q[1] - sc[1]); }));
      const tw = tip.offsetWidth, th = tip.offsetHeight, bw = box.clientWidth;
      let tx, ty;
      if (sc[0] + sR + 10 + tw <= bw - 6) { tx = sc[0] + sR + 10; ty = sc[1] - sR - th / 2; }        // to the right of the ring
      else if (sc[0] - sR - 10 - tw >= 4) { tx = sc[0] - sR - 10 - tw; ty = sc[1] - sR - th / 2; }   // to its left
      else { tx = Math.max(4, Math.min(bw - tw - 6, sc[0] - tw / 2)); ty = sc[1] - sR - th - 6; if (ty < 4) ty = sc[1] + sR + 6; }   // above it, or under it
      tip.style.left = tx + 'px'; tip.style.top = Math.max(4, ty) + 'px';
    }
    // the name of the movement Shift would give (the one plain dragging doesn't), short
    function otherName(h) {
      const it = intent(h, { shift: true }); if (!it) return '';
      return (it.label || it.row.label).replace(/\s*\(.*\)\s*/, '').replace(/\s*\(.*\)\s*/, '').replace(/^(Shoulder|Thigh|Wrist|Neck|Trunk|Whole-body|Hip|Ankle|Foot)\s+/i, '').toLowerCase();
    }
    const md = e => ({ alt: !!e.altKey, shift: !!e.shiftKey });
    const posingOn = () => JD && (!JD.enabled || JD.enabled()) && main.p && main.p.placed;
    let hoverRaf = 0, lastMove = null;
    function doHover() {
      hoverRaf = 0; const e = lastMove; if (!e || jd) return;
      const h = posingOn() ? pick(e) : null;
      const it = h ? intent(h, md(e)) : null;
      hover = h && it ? Object.assign(h, { it }) : null;
      box.classList.toggle('posing', !!hover); showRing(hover, it); touch();
    }
    function hoverMove(e) { lastMove = e; if (!hoverRaf) hoverRaf = requestAnimationFrame(doHover); }
    box.addEventListener('pointerleave', () => { if (jd) return; hover = null; lastMove = null; box.classList.remove('posing'); showRing(null); touch(); });
    for (const t of ['keydown', 'keyup']) global.addEventListener(t, e => { if ((e.key === 'Alt' || e.key === 'Shift') && lastMove && !jd) { if (e.key === 'Alt') e.preventDefault(); lastMove = { clientX: lastMove.clientX, clientY: lastMove.clientY, altKey: e.key === 'Alt' ? t === 'keydown' : !!lastMove.altKey, shiftKey: e.key === 'Shift' ? t === 'keydown' : !!lastMove.shiftKey }; doHover(); } });
    /* a drag keeps the movement it began with, whatever the pose turns into (a plain drag no longer switches between
       flexion and abduction halfway); pressing or letting go of Alt or Shift during the drag picks again */
    const lockOf = it => ({ alt: !!it.twist, shift: !!it.other, lock: it.base, axis: it.ax || null, horiz: !!it.horiz });
    function rePick(alt, shift) {
      if (!jd) return;
      const it = intent(jd.h, { alt, shift }); if (!it) return;
      jd.md = lockOf(it); jd.id = it.row.id; jd.v = null; jd.raw = null;
      jd.ring = null; showRing(jd.h, it); jd.ring = lastGeo; touch();
    }
    for (const t of ['keydown', 'keyup']) global.addEventListener(t, e => {
      if (!jd || (e.key !== 'Alt' && e.key !== 'Shift') || e.repeat) return;
      if (e.key === 'Alt') e.preventDefault();
      const alt = e.key === 'Alt' ? t === 'keydown' : !!jd.altNow, shift = e.key === 'Shift' ? t === 'keydown' : !!jd.shiftNow;
      jd.altNow = alt; jd.shiftNow = shift; rePick(alt, shift);
    });
    function jointDown(e) {
      if (!posingOn() || e.button !== 0) return false;
      if (e.pointerType !== 'mouse' || !hover || !!hover.it.other !== (!!e.shiftKey && !e.altKey && hover.part.moves.length > 1)) { lastMove = e; hover = null; doHover(); }   // touch: no hover first
      if (!hover) return false;   // (Shift on the background: the camera pans)
      const it0 = hover.it;
      jd = { h: hover, id: it0.row.id, md: lockOf(it0), x: e.clientX, y: e.clientY, pid: e.pointerId, v: null };
      jd.altNow = !!e.altKey; jd.shiftNow = !!e.shiftKey;
      showRing(hover, it0); jd.ring = lastGeo;   // the ring's axis and face, kept for the whole drag
      try { box.setPointerCapture(e.pointerId); } catch (_) {}
      box.classList.add('grabbing'); e.preventDefault(); return true;
    }
    function jointMove(e) {
      const m = [e.clientX - jd.x, e.clientY - jd.y]; jd.x = e.clientX; jd.y = e.clientY;
      const it = intent(jd.h, jd.md); if (!it) return;
      if (it.multi) return jointMove3(it, m);
      const row = it.row, st = state();
      if (jd.id !== row.id || jd.v == null) { jd.id = row.id; jd.v = valueOf(row, st.d, st.x3); }   // (the sliders change when the view turns into or out of profile)
      const g = it.G.g, gg = g[0] * g[0] + g[1] * g[1];
      let dv = gg > 0.02 ? (m[0] * g[0] + m[1] * g[1]) / gg : m[0] * 0.5;   // follow the pointer; with nothing to follow (a rotation of a straight limb), sideways drags turn it
      dv = Math.max(-15, Math.min(15, dv));
      const nv = Math.max(row.lo, Math.min(row.hi, jd.v + dv));   // kept unrounded here, so slow drags add up
      if (nv === jd.v) return;
      jd.v = nv;
      const before = valueOf(row, st.d, st.x3);
      JD.set(row.k, (nv - row.o) / row.f, row.id);
      if (Math.round(nv) !== Math.round(before)) showRing(jd.h, intent(jd.h, jd.md));
    }
    // a three-way joint: every setting moves by its share of the anatomical turn (kept unrounded, so slow drags add up)
    function jointMove3(it, m) {
      const st = state(), { rows, d } = it.multi;
      if (!jd.raw) jd.raw = {};
      for (const r of rows) if (jd.raw[r.k] == null) jd.raw[r.k] = rawOf(r.k, st.d, st.x3);
      const g = it.G.g, gg = g[0] * g[0] + g[1] * g[1];
      let dv = gg > 0.002 ? (m[0] * g[0] + m[1] * g[1]) / gg : m[0] * 0.5;   // (a short part, such as the hand, moves little per degree)
      dv = Math.max(-15, Math.min(15, dv)); if (!dv) return;
      const out = [];
      rows.forEach((r, i) => {
        let raw = jd.raw[r.k] + d[i] * dv;
        if (!(isJ(r.k) && r.lo <= -180 && r.hi >= 180)) {   // a setting with limits: kept inside them (as the slider shows it)
          const shown = Math.max(r.lo, Math.min(r.hi, r.f * raw + r.o)); raw = (shown - r.o) / r.f;
        }
        jd.raw[r.k] = raw;
        if (Math.round(raw) !== Math.round(rawOf(r.k, st.d, st.x3))) out.push({ k: r.k, raw, id: r.id });
      });
      if (!out.length) return;
      if (JD.setMany) JD.setMany(out); else out.forEach(o => JD.set(o.k, o.raw, o.id));
      showRing(jd.h, intent(jd.h, jd.md));
    }
    function jointUp() { if (!jd) return; jd = null; box.classList.remove('grabbing'); if (JD.end) JD.end(); if (lastMove) doHover(); }

    /* ── orbit, pan, zoom ── */
    const pts = new Map(); let drag = null;
    box.addEventListener('contextmenu', e => e.preventDefault());
    box.addEventListener('pointermove', e => { if (jd) { if (e.pointerId === jd.pid) jointMove(e); return; } if (!e.buttons) hoverMove(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(t, e => { if (jd && e.pointerId === jd.pid) jointUp(); });
    box.addEventListener('pointerdown', e => {
      if (e.target.closest('.hcv3-views')) return;
      if (jointDown(e)) return;
      try { box.setPointerCapture(e.pointerId); } catch (_) {}
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      drag = { pan: e.button === 2 || e.button === 1 || e.shiftKey, pinch: null };
      box.classList.add('grabbing');
    });
    box.addEventListener('pointermove', e => {
      if (jd || !pts.has(e.pointerId) || !drag) return;
      const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size >= 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (drag.pinch) cam.dist = Math.max(1.2, Math.min(14, cam.dist * drag.pinch / d));
        drag.pinch = d; markView(''); touch(); return;
      }
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
      if (drag.pan) {
        const s = cam.dist * 0.0018, c = Math.cos(cam.yaw), si = Math.sin(cam.yaw);
        cam.tx -= dx * s * c; cam.tz += dx * s * si; cam.ty += dy * s;
      } else { cam.yaw -= dx * 0.009; cam.pitch = Math.max(-0.4, Math.min(1.5, cam.pitch + dy * 0.007)); }
      markView(''); touch();
    });
    const up = e => { pts.delete(e.pointerId); if (!pts.size) { drag = null; box.classList.remove('grabbing'); } };
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up); box.addEventListener('lostpointercapture', up);
    box.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.max(1.2, Math.min(14, cam.dist * Math.exp((e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY) * 0.0012))); markView(''); touch(); }, { passive: false });
    box.addEventListener('dblclick', e => { if (!e.target.closest('.hcv3-views')) { cam.tx = 0; cam.tz = 0; cam.ty = 0.85; cam.dist = 4.4; touch(); } });

    const ro = global.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(box); else global.addEventListener('resize', resize);
    resize();

    return {
      set, ghosts, view, touch,
      get camera() { return cam; },
      screenOf(name) { const P = main.p && main.p.placed; if (!P || !P.g.pts[name]) return null; place(); camera.updateMatrixWorld(); return screen(W(P, name)); },   // where a joint is on screen, px (for tests and tours)
      png() { renderNow(); return renderer.domElement.toDataURL('image/png'); },
      crowd, renderer, scene,
      dispose() { global.removeEventListener('house-items-ready', touch); if (ro) ro.disconnect(); cancelAnimationFrame(raf); crowd.dispose(); ghostCrowds.forEach(c => c && c.dispose()); renderer.dispose(); box.remove(); }
    };
  }

  /* the 3D extras: their ids, labels and ranges, for the pages' sliders and timelines */
  const X3 = [
    ['turn', 'Whole body turn (about its own long axis)', -180, 180, 'Body'], ['bodyTilt', 'Whole body tilt toward the viewer', -90, 90, 'Body'],
    ['torsoTilt', 'Torso tilt toward the viewer', -90, 90, 'Body'], ['torsoTwist', 'Torso twist', -90, 90, 'Body'], ['pelvisTwist', 'Pelvis twist', -90, 90, 'Body'],
    ['headYaw', 'Head turn', -90, 90, 'Head'], ['headTilt', 'Head tilt', -75, 75, 'Head'], ['neckFlex', 'Neck flexion (front views)', -75, 75, 'Head'],
    ['shoulderLSwing', 'Left arm out of the picture', -180, 180, 'Left arm'], ['armLRoll', 'Left arm roll', -180, 180, 'Left arm'],
    ['wristLSwing', 'Left hand out of the picture', -90, 90, 'Left arm'], ['wristLRoll', 'Left wrist roll', -180, 180, 'Left arm'],
    ['shoulderRSwing', 'Right arm out of the picture', -180, 180, 'Right arm'], ['armRRoll', 'Right arm roll', -180, 180, 'Right arm'],
    ['wristRSwing', 'Right hand out of the picture', -90, 90, 'Right arm'], ['wristRRoll', 'Right wrist roll', -180, 180, 'Right arm'],
    ['hipLSwing', 'Left leg out of the picture', -120, 120, 'Left leg'], ['legLRoll', 'Left leg roll', -90, 90, 'Left leg'],
    ['hipRSwing', 'Right leg out of the picture', -120, 120, 'Right leg'], ['legRRoll', 'Right leg roll', -90, 90, 'Right leg'],
    ['ankleLFlex', 'Left foot flexion (front views)', -90, 90, 'Left leg'], ['ankleLTurn', 'Left foot rotation', -90, 90, 'Left leg'],
    ['ankleRFlex', 'Right foot flexion (front views)', -90, 90, 'Right leg'], ['ankleRTurn', 'Right foot rotation', -90, 90, 'Right leg'],
    ['itemLRot', 'Left hand item rotation', -180, 180, 'Left arm'], ['itemRRot', 'Right hand item rotation', -180, 180, 'Right arm']];
  /* the 3D extras of a mirrored pose: left and right swap; turns about an up axis or a limb change direction
     (a tilt toward the viewer stays as it is: forward stays forward, and a profile's sideways tilt changes side
     with the profile itself) */
  function mirrorX3(x) {
    const o = {}, n = v => (v ? -v : 0);
    const sw = { shoulderLSwing: 'shoulderRSwing', shoulderRSwing: 'shoulderLSwing', hipLSwing: 'hipRSwing', hipRSwing: 'hipLSwing', armLRoll: 'armRRoll', armRRoll: 'armLRoll', wristLSwing: 'wristRSwing', wristRSwing: 'wristLSwing', wristLRoll: 'wristRRoll', wristRRoll: 'wristLRoll', ankleLFlex: 'ankleRFlex', ankleRFlex: 'ankleLFlex', ankleLTurn: 'ankleRTurn', ankleRTurn: 'ankleLTurn', legLRoll: 'legRRoll', legRRoll: 'legLRoll', itemLRot: 'itemRRot', itemRRot: 'itemLRot' };
    for (const k in x || {}) {
      if (!x[k]) continue;
      if (sw[k]) o[sw[k]] = /Roll$/.test(k) ? -x[k] : x[k];   // (an item's rotation is each hand's own, so it mirrors as it is)
      else o[k] = ['turn', 'torsoTwist', 'pelvisTwist', 'headYaw', 'headTilt'].includes(k) ? n(x[k]) : x[k];
    }
    return o;
  }
  /* a clean copy: known ids, numbers in range, zeros left out */
  function cleanX3(x) {
    const o = {};
    if (!x || typeof x !== 'object') return o;
    for (const [k, , lo, hi] of X3) { const v = Math.round(Number(x[k])); if (v && isFinite(v)) o[k] = Math.max(lo, Math.min(hi, v)); }
    return o;
  }
  /* The 3D editors have no head facing, head nod or back view (2D settings): each pose's head faces the way its own
     body does (neutralHead: front for a front view, the profile's own side in profile), and fold() turns a character
     that has them (a preset, an older file) into the same pose with 3D turns instead: head facing → head turn,
     head nod → neck flexion (front views) or the neck angle (profile), back view → a half turn of the whole body.
     d is a HouseCharacter object; returns { d, x3 }, copies. */
  const neutralHead = t => Math.abs(t || 0) < 45 ? 'front' : t < 0 ? 'left' : 'right';
  function fold(d, x3) {
    d = JSON.parse(JSON.stringify(d || {})); x3 = Object.assign({}, x3 || {});
    const t = d.torsoOrientation || 0, prof = Math.abs(t) >= 45, cl = (v, a) => Math.max(-a, Math.min(a, Math.round(v)));
    const wrap = v => ((v + 180) % 360 + 360) % 360 - 180;
    const yaw = !prof ? ({ left: -90, right: 90 }[d.head] || 0) : t < 0 ? ({ right: 180, front: 90 }[d.head] || 0) : ({ left: 180, front: -90 }[d.head] || 0);
    if (yaw) x3.headYaw = cl(wrap((x3.headYaw || 0) + yaw), 90);
    const nod = d.headNod || 0;
    if (nod) { if (!prof) x3.neckFlex = cl((x3.neckFlex || 0) + nod, 75); else { d.joints = d.joints || {}; d.joints.neck = wrap(Math.round((d.joints.neck || 0) + (t < 0 ? -nod : nod))); } }
    if (d.back) x3.turn = wrap((x3.turn || 0) + 180);
    d.head = neutralHead(t); d.headNod = 0; d.back = false;
    return { d, x3: cleanX3(x3) };
  }
  global.HouseCharacterView3D = { create, X3, mirrorX3, cleanX3, fold, neutralHead };
})(typeof window !== 'undefined' ? window : globalThis);
