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
     v.view('front' | 'quarter' | 'side' | 'back' | 'top')   jump to a camera angle
     v.png() → data URL of what the view shows
     v.dispose()

   The camera: drag to turn round the character, right-drag or Shift + drag to move,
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
  .hcv3-msg{ position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:.85rem; color:var(--text-muted,#888); pointer-events:none; }`;
  const VIEWS = { front: [0, 0.12], quarter: [0.7, 0.22], side: [Math.PI / 2, 0.08], back: [Math.PI, 0.12], top: [0.35, 1.25] };
  const LABELS = [['front', 'Front'], ['quarter', '¾'], ['side', 'Side'], ['back', 'Back'], ['top', 'Above']];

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
    const crowd = global.HouseCharacterThree.crowd(THREE, { scene, renderer, max: 4, heads: 8 });
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
    const cam = { yaw: 0, pitch: 0.12, dist: 4.4, tx: 0, ty: 0.85, tz: 0 };
    let pose = { j: {}, turn: 0, head: 'front', nod: 0, x3: {} }, person = null, lookKey = '', dirty = true, raf = 0, curView = 'front';

    /* ── the character ── */
    const POSE_KEYS = ['joints', 'torsoOrientation', 'pelvisOrientation', 'head', 'headNod', 'back', 'flipped', 'eyebrows', 'eyes', 'mouth', 'lift', 'shift', 'x3', 'name', 'schema', 'pose3d', 'cast'];
    function set(character, o) {
      o = o || {};
      const HC = global.HouseCharacter, d = HC.normalize(character);
      const look = JSON.stringify(Object.keys(d).filter(k => !POSE_KEYS.includes(k)).sort().map(k => [k, d[k]]));
      if (!person) person = crowd.add(d, { action: () => pose, x: 0, z: 0 });
      else if (look !== lookKey) person.set({ character: d });
      lookKey = look;
      // the face changes without rebuilding the head (only its markings are repainted)
      person.data.eyebrows = d.eyebrows; person.data.eyes = d.eyes; person.data.mouth = d.mouth;
      const x3 = Object.assign({}, o.x3 || character.x3 || {});
      pose = { j: Object.assign({}, d.joints), turn: d.torsoOrientation || 0, head: character.head || d.head, nod: d.headNod || 0, x3 };
      person.facing = d.back ? 180 : 0;   // a back view: the body turned away from the picture's viewer
      person.y = Math.max(0, +o.lift || +character.lift || 0) / 100;
      person.x = (+o.shift || +character.shift || 0) / 100; person.ground = 0;
      touch();
    }

    /* ── drawing ── */
    function touch() { dirty = true; if (!raf) raf = requestAnimationFrame(frame); }
    function place() {
      const p = [cam.tx + cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw), cam.ty + cam.dist * Math.sin(cam.pitch), cam.tz + cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw)];
      camera.position.set(p[0], p[1], p[2]); camera.lookAt(cam.tx, cam.ty, cam.tz);
    }
    function resize() {
      const w = box.clientWidth || 300, h = box.clientHeight || 300;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); touch();
    }
    function frame() {
      raf = 0;
      if (!dirty && !crowd.stats().pending) return;
      dirty = false;
      place(); crowd.update(camera, 0); renderer.render(scene, camera);
      if (crowd.stats().pending) raf = requestAnimationFrame(frame);   // keep going while the head is being made
    }
    function renderNow() { place(); crowd.update(camera, 0); renderer.render(scene, camera); }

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

    /* ── orbit, pan, zoom ── */
    const pts = new Map(); let drag = null;
    box.addEventListener('contextmenu', e => e.preventDefault());
    box.addEventListener('pointerdown', e => {
      if (e.target.closest('.hcv3-views')) return;
      try { box.setPointerCapture(e.pointerId); } catch (_) {}
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      drag = { pan: e.button === 2 || e.button === 1 || e.shiftKey, pinch: null };
      box.classList.add('grabbing');
    });
    box.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId) || !drag) return;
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
      set, view, touch,
      get camera() { return cam; },
      png() { renderNow(); return renderer.domElement.toDataURL('image/png'); },
      crowd, renderer, scene,
      dispose() { if (ro) ro.disconnect(); cancelAnimationFrame(raf); crowd.dispose(); renderer.dispose(); box.remove(); }
    };
  }

  /* the 3D extras: their ids, labels and ranges, for the pages' sliders and timelines */
  const X3 = [
    ['turn', 'Whole body turn', -180, 180, 'Body'], ['torsoTwist', 'Torso twist', -90, 90, 'Body'], ['pelvisTwist', 'Pelvis twist', -90, 90, 'Body'],
    ['headYaw', 'Head turn', -90, 90, 'Head'], ['headTilt', 'Head tilt', -45, 45, 'Head'],
    ['shoulderLSwing', 'Left arm out of the picture', -180, 180, 'Left arm'], ['armLRoll', 'Left arm roll', -180, 180, 'Left arm'],
    ['shoulderRSwing', 'Right arm out of the picture', -180, 180, 'Right arm'], ['armRRoll', 'Right arm roll', -180, 180, 'Right arm'],
    ['hipLSwing', 'Left leg out of the picture', -120, 120, 'Left leg'], ['legLRoll', 'Left leg roll', -90, 90, 'Left leg'],
    ['hipRSwing', 'Right leg out of the picture', -120, 120, 'Right leg'], ['legRRoll', 'Right leg roll', -90, 90, 'Right leg']];
  /* the 3D extras of a mirrored pose: left and right swap; turns about an up axis or a limb change direction */
  function mirrorX3(x) {
    const o = {}, n = v => (v ? -v : 0);
    const sw = { shoulderLSwing: 'shoulderRSwing', shoulderRSwing: 'shoulderLSwing', hipLSwing: 'hipRSwing', hipRSwing: 'hipLSwing', armLRoll: 'armRRoll', armRRoll: 'armLRoll', legLRoll: 'legRRoll', legRRoll: 'legLRoll' };
    for (const k in x || {}) {
      if (!x[k]) continue;
      if (sw[k]) o[sw[k]] = /Roll$/.test(k) ? -x[k] : x[k];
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
  global.HouseCharacterView3D = { create, X3, mirrorX3, cleanX3 };
})(typeof window !== 'undefined' ? window : globalThis);
