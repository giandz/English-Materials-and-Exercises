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
     v.showSetting(id | null)   ring the joint a body pose slider turns (its row id, as opts.joints.anatomy()
                 gives it: 'shFlexL', 'kneeR', 'neckRot' …), with its gauge and value, as when hovering the
                 part; null takes it away. The view does this by itself while a slider moves (see below).
     v.sliderRings (get / set)   whether moving a slider rings its joint (the ◎ button in the corner)
     v.png() → data URL of what the view shows
     v.dispose()

   opts.joints: posing by hand: hover a part to see the joint and movement it turns, drag it to move (see below).
   opts.sliderRing: true / false, the ◎ setting before the person has chosen one (true); their choice is kept in
   this browser (localStorage 'house-3d-slider-ring').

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
  .hcv3-views .hcv3-sep{ width:1px; margin:3px 2px; background:var(--color-border-secondary,#ddd); }
  .hcv3-views .hcv3-ringbtn{ font-size:.95rem; padding:0 8px; }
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
  const RING_KEY = 'house-3d-slider-ring';   // localStorage: whether moving a slider rings its joint ('1' / '0')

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
    bar.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) view(b.dataset.v); });
    function markView(id) { curView = id; for (const b of bar.querySelectorAll('button[data-v]')) b.setAttribute('aria-pressed', String(b.dataset.v === id)); }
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
      { fr: { f: 'foreArm' }, a: 'elbow', b: 'wrist', r: R => R.arm[1], pivot: 'elbow', end: 'wrist', probe: 'hand', moves: ['elbow'], twist: 'wristRot', side: 1 },
      { fr: { f: 'hand', own: 1, r: 'foreArm' }, a: 'wrist', b: 'hand', r: R => R.arm[2] + 3, pivot: 'wrist', end: 'hand', probe: 'hand', moves: ['wristFlex', 'wristDev'], twist: 'wristRot', side: 1 },
      { fr: { f: 'thigh', p: 'pelvis' }, a: 'hip', b: 'knee', r: R => R.leg[0], pivot: 'hip', end: 'knee', probe: 'ankle', moves: ['hipFlex', 'hipAbd'], twist: 'legRot', side: 1 },
      { fr: { f: 'shin' }, a: 'knee', b: 'ankle', r: R => R.leg[1], pivot: 'knee', end: 'ankle', probe: 'toe', moves: ['knee'], twist: 'legRot', side: 1 },
      /* the foot turns about the heel when it flexes (house-character-three.js: the heel sits under the ankle, the foot
         runs forward from it), and about the shin when it rotates: that ring goes round the ankle */
      { a: 'heel', b: 'toe', r: R => R.foot + 2, pivot: 'heel', end: 'toe', probe: 'toe', moves: ['ankleFlex', 'footRot'], twist: 'footRot', side: 1,
        rings: { footRot: { c: 'ankle', ax: 'shin', r: R => R.leg[2] * 2.2 } } },
      { fr: { f: 'head', p: 'chest' }, a: 'head', r: R => R.head, pivot: 'neck', end: 'crown', probe: 'crown', moves: ['neckFlex', 'neckLat'], twist: 'neckRot' },
      { fr: { f: 'head', p: 'chest' }, a: 'neck', b: 'anchor', r: R => R.neck + 2, pivot: 'neck', end: 'crown', probe: 'crown', moves: ['neckFlex', 'neckLat'], twist: 'neckRot' },
      { fr: { f: 'chest', p: 'body' }, a: 'waist', b: 'neck', r: R => R.chest * 0.9, pivot: 'waist', end: 'neck', probe: 'shoulderL', moves: ['trunk', 'trunkLat'], twist: 'torsoTwist' },
      { fr: { f: 'body', own: 1 }, a: 'pelvis', r: R => R.hips * 0.95, pivot: 'root', end: 'neck', probe: 'shoulderL', moves: ['bodyFlex', 'bodyLat'], twist: 'turn' },
      /* the pelvis on its own (pelvic tilt or obliquity, and its rotation): only for its sliders' rings, not picked by
         hovering (hovering the hips moves the whole body). Its tilt swings the legs about the root; its rotation rings the
         hips about the pelvis's own up */
      { fr: { f: 'pelvis', p: 'body' }, a: 'pelvis', r: R => R.hips * 0.95, pivot: 'root', end: 'kneeL', probe: 'kneeL', moves: ['pelvis'], twist: 'pelvisTwist', noPick: 1,
        rings: { pelvis: { c: 'root', r: R => R.hips * 1.5 }, pelvisTwist: { c: 'pelvis', ax: 'pelvis', r: R => R.hips * 1.5 } } }];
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
    /* past either end of a setting's range, a drag carries on from the other end instead of stopping there
       (for a full turn, −180° to 180°, that is the same place: the part just keeps turning) */
    const DEAD = 5;   // degrees past the end of a range that is not a full turn before it carries on from the other end
    const rollOver = (v, lo, hi) => { const n = hi - lo; return n > 0 && (v > hi || v < lo) ? ((v - lo) % n + n) % n + lo : v; };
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
    /* frames: how a setting turns the part it moves (house-character-three.js g.frames), for the ring's axis */
    const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
      sc: (a, k) => [a[0] * k, a[1] * k, a[2] * k], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
      len: a => Math.hypot(a[0], a[1], a[2]) };
    V.n = a => V.sc(a, 1 / (V.len(a) || 1));
    // the small turn that takes frame F0 to F1 (columns), as a rotation vector, radians
    function turnOf(F1, F0) {
      const M = (a, b) => F1[0][a] * F0[0][b] + F1[1][a] * F0[1][b] + F1[2][a] * F0[2][b];
      return [(M(2, 1) - M(1, 2)) / 2, (M(0, 2) - M(2, 0)) / 2, (M(1, 0) - M(0, 1)) / 2];
    }
    const W = (P, name) => HCT.toWorld(P, P.g.pts[name]);
    function screen(w) { const v = v3(w).project(camera); return [(v.x + 1) / 2 * box.clientWidth, (1 - v.y) / 2 * box.clientHeight]; }
    function pick(e) {
      const P = main.p && main.p.placed; if (!P || !P.g.pts || !P.g.pts.head) return null;
      place(); camera.updateMatrixWorld();
      const r = box.getBoundingClientRect(), ndc = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera);
      const O = ray.ray.origin, D = ray.ray.direction; let best = null;
      for (const part of PARTS) if (!part.noPick) for (const s of part.side ? ['L', 'R'] : ['']) {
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
    /* md: { alt, shift, lock } — Alt: the rotation; Shift: the movement plain dragging would not pick; lock: that movement's id, kept while dragging.
       One ring, one slider: a drag moves only the slider it is named after. Each setting turns the part about an axis that
       stays put while only that setting changes, so the ring (drawn about that axis) never wobbles. */
    function intent(h, md) {
      md = md || {}; const alt = !!md.alt && !!h.part.twist, shift = !alt && !!md.shift && h.part.moves.length > 1;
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
      const ro = h.part.rings && h.part.rings[it.row.id.replace(/[LR]$/, '')];   // a setting with a ring of its own (where and about what)
      const P0 = it.P0, piv = v3(W(P0, (ro ? ro.c : h.part.pivot) + h.s)), end0 = v3(W(P0, it.pt)), end1 = v3(W(it.G.P1, it.pt));
      let axis = end0.clone().sub(piv).cross(end1.clone().sub(end0)), centre = piv, rad = Math.min(0.32, Math.max(0.07, end0.distanceTo(piv) * 0.55));
      const along = v3(W(P0, (h.part.b || h.part.end) + (h.part.b ? h.s : ''))).sub(v3(W(P0, h.part.a + h.s)));
      if (it.twist || axis.length() < 1e-7) {   // a rotation: a ring round the part, halfway along it
        axis = along.lengthSq() > 1e-9 ? along.clone() : new THREE.Vector3(0, 1, 0);
        centre = v3(W(P0, h.part.a + h.s)).addScaledVector(along, 0.5); rad = h.part.r(P0.g.pts.R) * K * 2.2;
      }
      // the exact axis the slider turns the part about: from the part's frame before and after a 1° step (where the page has it)
      const fn = h.part.fr && h.part.fr.f, fk = fn && fn + (['head', 'chest', 'body', 'pelvis'].includes(fn) ? '' : h.s);
      const Fa = fk && P0.g.frames && P0.g.frames[fk], Fb = fk && it.G.P1.g.frames && it.G.P1.g.frames[fk];
      if (Fa && Fb) {
        const w = turnOf(Fb, Fa), lw = V.len(w);
        if (lw > 1e-6) { const pl = P0.g.pts[h.part.pivot + h.s]; axis = v3(HCT.toWorld(P0, [pl[0] + w[0] / lw * 50, pl[1] + w[1] / lw * 50, pl[2] + w[2] / lw * 50])).sub(piv); }
      }
      if (ro) {   // round the joint, about the axis of the part named (its own length; without one, the setting's own axis)
        const sx = ['pelvis'].includes(ro.ax) ? '' : h.s, Fr = ro.ax && P0.g.frames && P0.g.frames[ro.ax + sx], pl = P0.g.pts[ro.c + h.s];
        if (Fr) { const y = Fr[1]; axis = v3(HCT.toWorld(P0, [pl[0] + y[0] * 50, pl[1] + y[1] * 50, pl[2] + y[2] * 50])).sub(piv); }
        centre = piv; rad = ro.r(P0.g.pts.R) * K;
      }
      axis.normalize();
      /* while dragging (or while a slider moves it), the ring keeps the axis and the face it had when that began (it
         follows the joint, but never turns), so it doesn't wobble as the part moves; only the needle turns */
      const F0 = jd && jd.ring && jd.h === h ? jd.ring : sd && sd.ring && sd.h === h ? sd.ring : null;
      if (F0) axis = F0.axis.clone();
      /* the gauge: the needle along the part now (square to the axis), 0 where the angle shown would be 0 */
      const perp = v => v.clone().addScaledVector(axis, -v.dot(axis));
      const pRef = it.twist && !ro ? v3(W(P0, h.part.probe + h.s)).sub(centre) : end0.clone().sub(piv);
      let cur = perp(pRef);
      if (cur.length() < 1e-6) { cur = perp(new THREE.Vector3(0, 1, 0)); if (cur.length() < 1e-6) cur = perp(new THREE.Vector3(1, 0, 0)); }
      cur.normalize();
      const curNow = cur.clone();
      if (F0) cur = F0.b1.clone();   // the ring's own 0° direction, kept
      const e2c = axis.clone().cross(cur);   // a right-handed basis (cur, e2c, axis): angles counted about +axis
      const phi = Math.atan2(curNow.dot(e2c), curNow.dot(cur));   // where the needle is in that basis (0 when not dragging)
      // which way a + change of the shown angle turns the part about +axis
      const mv1 = (it.twist && !ro ? v3(W(it.G.P1, h.part.probe + h.s)).sub(centre) : end1.clone().sub(piv)).sub(pRef);
      const wsg = Math.sign(mv1.dot(axis.clone().cross(curNow))) || 1;
      const dir = F0 ? F0.dir : wsg;
      let shown, zeroAng;   // the angle written in the tip; where 0 is, from the needle (radians, about +axis)
      { const st = state(); shown = Math.round(valueOf(it.row, st.d, st.x3)); }   // the slider's own value
      if (F0) { zeroAng = F0.zero; rad = F0.rad; }   // while dragging, 0 stays where it was
      else zeroAng = -shown * Math.PI / 180 * dir;
      lastGeo = { axis: axis.clone(), b1: cur.clone(), zero: zeroAng, dir, rad };
      const M = new THREE.Matrix4().makeBasis(cur, e2c, axis); M.scale(new THREE.Vector3(rad, rad, rad)); M.setPosition(centre);
      gauge.matrix.copy(M); gauge.matrixWorldNeedsUpdate = true;
      gTurn.rotation.set(0, 0, zeroAng); needle.rotation.set(0, 0, phi);
      gauge.visible = true;
      // (a slider's ring doesn't name the keys: they are for dragging the part)
      const keys = it.fromSlider ? [] : [!it.other && !it.twist && h.part.moves.length > 1 ? 'Shift: ' + otherName(h) : '', h.part.twist && !it.twist ? 'Alt: rotation' : ''].filter(Boolean);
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
      if (hover) sd = null;   // the part under the pointer takes over from a slider's ring
      if (!hover && sd) return;   // (a slider's ring stays while the pointer is over nothing)
      box.classList.toggle('posing', !!hover); showRing(hover, it); touch();
    }
    function hoverMove(e) { lastMove = e; if (!hoverRaf) hoverRaf = requestAnimationFrame(doHover); }
    box.addEventListener('pointerleave', () => { if (jd) return; hover = null; lastMove = null; box.classList.remove('posing'); if (!sd) showRing(null); touch(); });
    for (const t of ['keydown', 'keyup']) global.addEventListener(t, e => { if ((e.key === 'Alt' || e.key === 'Shift') && lastMove && !jd) { if (e.key === 'Alt') e.preventDefault(); lastMove = { clientX: lastMove.clientX, clientY: lastMove.clientY, altKey: e.key === 'Alt' ? t === 'keydown' : !!lastMove.altKey, shiftKey: e.key === 'Shift' ? t === 'keydown' : !!lastMove.shiftKey }; doHover(); } });
    /* a drag keeps the movement it began with, whatever the pose turns into (a plain drag no longer switches between
       flexion and abduction halfway); pressing or letting go of Alt or Shift during the drag picks again */
    const lockOf = it => ({ alt: !!it.twist, shift: !!it.other, lock: it.base });
    function rePick(alt, shift) {
      if (!jd) return;
      const it = intent(jd.h, { alt, shift }); if (!it) return;
      jd.md = lockOf(it); jd.id = it.row.id; jd.v = null; jd.base = 0;
      jd.ring = null; showRing(jd.h, it); jd.ring = lastGeo; touch();
      if (JD.focus) JD.focus(it.row.id, it.row.k);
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
      sd = null;
      jd = { h: hover, id: it0.row.id, md: lockOf(it0), x: e.clientX, y: e.clientY, pid: e.pointerId, v: null };
      jd.altNow = !!e.altKey; jd.shiftNow = !!e.shiftKey;
      showRing(hover, it0); jd.ring = lastGeo;   // the ring's axis and face, kept for the whole drag
      if (JD.focus) JD.focus(it0.row.id, it0.row.k);   // the page shows (and lights up) the slider this drag moves
      try { box.setPointerCapture(e.pointerId); } catch (_) {}
      box.classList.add('grabbing'); e.preventDefault(); return true;
    }
    function jointMove(e) {
      const m = [e.clientX - jd.x, e.clientY - jd.y]; jd.x = e.clientX; jd.y = e.clientY;
      const it = intent(jd.h, jd.md); if (!it) return;
      const row = it.row, st = state();
      const full = row.hi - row.lo >= 360;
      if (jd.id !== row.id || jd.v == null) { jd.id = row.id; jd.v = valueOf(row, st.d, st.x3); jd.base = 0; }   // (the sliders change when the view turns into or out of profile)
      let g = it.G.g;
      if (!full && jd.base) {
        /* past a wrap the part jumped to the other end, so the pointer is followed as if it hadn't: the way the part would
           move at the angle as dragged (jd.v, beyond the range), so the same movement of the pointer keeps it going */
        const rv = (jd.v - row.o) / row.f, a = screen(W(probeWith(st, row.k, rv), it.pt)), b = screen(W(probeWith(st, row.k, rv + 1 / row.f), it.pt));
        g = [b[0] - a[0], b[1] - a[1]];
      }
      const gg = g[0] * g[0] + g[1] * g[1];
      let dv = gg > 0.002 ? (m[0] * g[0] + m[1] * g[1]) / gg : m[0] * 0.5;   // follow the pointer; with nothing to follow (a rotation of a straight limb), sideways drags turn it
      dv = Math.max(-15, Math.min(15, dv)); if (!dv) return;
      /* jd.v: the angle as dragged, kept unrounded so slow drags add up. A full turn (−180° to 180°) just carries on round;
         any other range holds at its end for DEAD degrees more, then carries on from the other end (jd.base: how far the
         wraps have moved the slider's value from the angle as dragged) */
      jd.v += dv;
      let nv;
      if (full) nv = jd.v = rollOver(jd.v, row.lo, row.hi);
      else {
        const P = row.hi - row.lo + DEAD; let val = jd.v - jd.base;
        if (val > row.hi + DEAD) { jd.base += P; val -= P; } else if (val < row.lo - DEAD) { jd.base -= P; val += P; }
        nv = Math.max(row.lo, Math.min(row.hi, val));
      }
      const before = valueOf(row, st.d, st.x3);
      if (Math.abs(nv - before) < 1e-9) return;
      JD.set(row.k, (nv - row.o) / row.f, row.id);
      if (Math.round(nv) !== Math.round(before)) showRing(jd.h, intent(jd.h, jd.md));
    }
    function jointUp() { if (!jd) return; jd = null; if (JD.focus) JD.focus(null); box.classList.remove('grabbing'); if (JD.end) JD.end(); if (lastMove) doHover(); }

    /* ── the ring for a slider ──
       Moving one of the page's body pose sliders rings the joint it turns, as hovering the part does: the gauge, the
       needle and the value, kept while the slider is held and for a moment after. The view finds the sliders itself: a
       range or number input whose id ends in _<row id> (cpA_shFlexL, r_A_kneeR, n_A_kneeR …), for the rows
       opts.joints.anatomy() lists. ◎ in the corner switches it on or off; the choice is kept in this browser. */
    let sliderRings = opts.sliderRing !== false;
    try { const v = global.localStorage.getItem(RING_KEY); if (v === '1' || v === '0') sliderRings = v === '1'; } catch (_) {}
    let sd = null, sdT = 0, sdHeld = false;   // sd: the slider's ring now { id, h, ring }; held: the pointer is on the slider
    // the part and the movement a slider's row turns: one of the part's movements, or its rotation
    function partFor(id) {
      const base = id.replace(/[LR]$/, ''), side = base !== id ? id.slice(-1) : '';
      for (const part of PARTS) if (!!part.side === !!side && part.moves.includes(base)) return { h: { part, s: side }, alt: false, base };
      for (const part of PARTS) if (!!part.side === !!side && part.twist === base) return { h: { part, s: side }, alt: true, base };
      return null;
    }
    function hideSlider() {
      clearTimeout(sdT); if (!sd) return;
      sd = null; if (!hover && !jd) { showRing(null); touch(); }
    }
    function showSetting(id) {
      if (!id) { hideSlider(); return; }
      if (!JD || jd || !main.p || !main.p.placed) return;
      const f = partFor(id); if (!f) { hideSlider(); return; }
      if (!sd || sd.id !== id) sd = { id, h: f.h, ring: null };
      place(); camera.updateMatrixWorld();
      const it = intent(sd.h, f.alt ? { alt: true } : { lock: f.base }); if (!it) { hideSlider(); return; }
      it.fromSlider = true;
      hover = null; box.classList.remove('posing');
      showRing(sd.h, it); if (!sd.ring) sd.ring = lastGeo;   // the ring's axis and face, kept while this slider moves
      touch();
    }
    const rowIdOf = el => {
      if (!JD || !el || !el.id || el.tagName !== 'INPUT' || (el.type !== 'range' && el.type !== 'number')) return null;
      const r = JD.anatomy().find(x => x.id && el.id.endsWith('_' + x.id));
      return r ? r.id : null;
    };
    const hideSoon = ms => { clearTimeout(sdT); sdT = setTimeout(() => { if (!sdHeld) hideSlider(); }, ms); };
    const onInput = e => { if (!sliderRings) return; const id = rowIdOf(e.target); if (!id) return; showSetting(id); if (!sdHeld) hideSoon(1500); };
    const onDown = e => { if (!sliderRings) return; const id = rowIdOf(e.target); if (!id || e.target.type !== 'range') return; sdHeld = true; clearTimeout(sdT); showSetting(id); };
    const onUp = () => { if (!sdHeld) return; sdHeld = false; hideSoon(900); };
    document.addEventListener('input', onInput);
    document.addEventListener('pointerdown', onDown);
    global.addEventListener('pointerup', onUp); global.addEventListener('pointercancel', onUp);
    // ◎: the switch, after the camera buttons (only where the character can be posed)
    const ringBtn = document.createElement('button');
    if (JD) {
      const sep = document.createElement('span'); sep.className = 'hcv3-sep'; sep.setAttribute('aria-hidden', 'true');
      ringBtn.type = 'button'; ringBtn.className = 'hcv3-ringbtn'; ringBtn.textContent = '◎';
      ringBtn.setAttribute('aria-label', 'Show the ring at the joint while a slider moves');
      bar.append(sep, ringBtn);
      ringBtn.addEventListener('click', e => { e.stopPropagation(); setSliderRings(!sliderRings); });
    }
    function syncRingBtn() {
      ringBtn.setAttribute('aria-pressed', String(sliderRings));
      ringBtn.title = sliderRings ? 'Moving a slider shows the ring at its joint (on). Click to turn it off.' : 'Moving a slider shows the ring at its joint (off). Click to turn it on.';
    }
    function setSliderRings(on) {
      sliderRings = !!on; syncRingBtn();
      try { global.localStorage.setItem(RING_KEY, sliderRings ? '1' : '0'); } catch (_) {}
      if (!sliderRings) hideSlider();
    }
    syncRingBtn();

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
      set, ghosts, view, touch, showSetting,
      get sliderRings() { return sliderRings; }, set sliderRings(on) { setSliderRings(on); },
      get camera() { return cam; },
      screenOf(name) { const P = main.p && main.p.placed; if (!P || !P.g.pts[name]) return null; place(); camera.updateMatrixWorld(); return screen(W(P, name)); },   // where a joint is on screen, px (for tests and tours)
      png() { renderNow(); return renderer.domElement.toDataURL('image/png'); },
      crowd, renderer, scene,
      dispose() {
        global.removeEventListener('house-items-ready', touch); clearTimeout(sdT);
        document.removeEventListener('input', onInput); document.removeEventListener('pointerdown', onDown);
        global.removeEventListener('pointerup', onUp); global.removeEventListener('pointercancel', onUp);
        if (ro) ro.disconnect(); cancelAnimationFrame(raf); crowd.dispose(); ghostCrowds.forEach(c => c && c.dispose()); renderer.dispose(); box.remove();
      }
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
  /* the 3D editors' presets: each POSES / EMOTION_POSES entry gets its 3D pose (house-character.js pose3dFull: the 3D
     extras, and for a preset with 3D joint changes every joint) in its extra, which the 3D keyframe editor applies with
     the preset. applyPose leaves those two out, so 2D drawing is unchanged. */
  (function () {
    const HC = global.HouseCharacter; if (!HC || !HC.pose3dFull) return;
    for (const p of [...HC.POSES, ...(HC.EMOTION_POSES || [])]) { const t = HC.pose3dFull(p); if (t) p.extra = Object.assign({}, p.extra, t); }
  })();
  /* a preset's 3D pose for the 3D editors: { joints (every joint, 3D changes included), x3 } (see above) */
  function preset3d(id) {
    const HC = global.HouseCharacter, p = HC && [...HC.POSES, ...(HC.EMOTION_POSES || [])].find(x => x.id === id);
    return p && p.extra && p.extra.x3 ? { joints: p.extra.joints || null, x3: Object.assign({}, p.extra.x3) } : null;
  }
  global.HouseCharacterView3D = { create, X3, mirrorX3, cleanX3, fold, neutralHead, preset3d };
})(typeof window !== 'undefined' ? window : globalThis);
