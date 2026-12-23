/* ══════════════════════════════════════════════════════════════════════════
   HouseVN3D — the visual novel (house-vn.js) in 3D: the 3D house characters of house-character-three.js standing on
   3D stages, seen by one camera that frames each line.

     const vn = HouseVN3D.create(THREE, hostElement, script);    // the same script as HouseVN.create's

   Everything is house-vn.js's own: the lines, branches and questions, the text box and name tab, lip-sync,
   prosody, blinking, cues, the eased pose changes, places, thoughts, the past, inserts, auto-advance, the reading
   aids and the keys. What changes is what you see:
     · one 3D picture: the place (the built-in cafe, classroom and park are 3D rooms; any other backdrop stays the 2D
       picture, behind) with everyone standing on its floor, whole, in their pose and face;
     · everyone stands on an arc in front of the camera (house-vn.js's left, middle and right, two side by side where
       they share a side), all in one medium shot; the camera aims at the centroid of a (see-through) polygon through everyone's
       breastbone (someone walking in or out has one too, drawn toward the camera by the square of their distance from the semicircle) — a
       close-up line pushes in a little, a full shot opens out a little;
     · everyone turns to face whoever is speaking; the speaker faces whoever the line calls by name ("Good morning, Ben!"),
       or else the median point of the others (between two, their middle); everyone turns toward anyone who
       comes in: from about 6 m if they pass in front (10 to 2 o'clock), from about 2 m otherwise;
     · characters on the same side stand next to each other;
     · someone the next line brings on walks in during the line before it, from beside the picture, along a Dubins
       path (walking turns and straight lines) that joins the line from the arc's centre to their place a step behind
       it, so they are in place when their turn comes (a little brisker for a short line); if their line comes before
       they get there (the lines were skipped through), they fade out and come in the old way: walking in along that
       line, fading in. Someone a line's own cue brings on comes in that way too. Someone who leaves turns their back,
       steps out along their line and walks off the side of the picture, behind the others, without fading (fading
       as they go if the next line comes before they are off);
     · a call (stages3d: { bg: { split: ['rainynight', 'beach'] } }): both places, side by side, cut by a seam (the
       plane x = 0, drawn as a white line with 📞); the camera leans a little toward the speaker, so their place shows
       its depth past the seam;
     · the semicircle grows and shrinks with the number of people on it; those already there sidestep to their new
       places, and nobody walks or steps into anybody (they wait until the way is clear); someone next to a wide
       gesture (an arm out over 22.5°, the elbow straight) steps back out of its way, as far as the arm reaches out,
       until it is over; someone noticing a newcomer behind them looks over a shoulder instead of turning round;
     · at a scene cut (a caption or black card, insert, or a new backdrop) whoever is on at the start of the new scene
       is already standing in their place, whoever goes off at it is gone at once, and the camera cuts;
     · the camera stands about two and a half heads lower than the height that frames the waists at the top of the text box, and
       looks up a little to keep them there;
     · a shouted line gives the speaker a jolt;
     · a thought (think: true) is shown in a thought bubble over the thinker's head, with the people it is about drawn
       in it in 2D: line.bubble: ['sam', { who:'mia', pose:'em_joy', emotion:'joy' }] names them; without it, the
       people named in the line, the thinker for I / me / we, and the others on stage for he / she / they.

   Needs house-character.js, house-vn.js (with peek, to see the next line coming), house-head-3d.js and house-character-three.js (house-items-three.js
   for what the characters hold: house-character-three.js loads it itself if the page doesn't).

   3D options (script level; view3d can also be a cast member's own):
     view3d: { yaw: 0, pitch: 0 }   the camera turned round what it looks at (degrees); also the 🎥 panel's settings:
                                    height (m, ±1), zoom (×, 0.5–2), inertia (s, 0–2), fov (°, 20–75), radius (the
                                    semicircle's, m, 1.2–5), aimY (the aim point raised, m, ±1)
     cast member's patience: 0.5    how quickly they turn (0 quick … 1 slow and calm): the head first, the torso after it,
                                    and for more than 45° the whole body, shuffling the feet round
     turn3d: 0.6                    how far people turn toward the one they look at (1: all the way; 0: everyone faces
                                    the front, as in 2D). Profile poses keep their side.
     stage3d: false                 keep the 2D backdrops
     stages3d: { bg: 'kitchen' }    the 3D stage for a backdrop of the script's own (backgrounds: { bg: '<svg…>' }), or
                                    { id: 'kitchen', evening: true } for evening light; house-vn-stages-3d.js adds the
                                    stages vn-adapter.js's backdrops need
     preEnter3d: false              people come on as their line starts (walking in along their line, fading in)
   vn.setView({ yaw, pitch })       changes view3d while it plays
   Drag on the stage to turn the scene a little (up to 30° round, 12° up or down); a click still goes on.

   How it hooks in: house-vn.js still makes a sprite element for each character, with its place (style.left), shot
   (class), fades ('out') and speaker (z-index 50); those elements are kept hidden and read. Each time house-vn.js gives
   a sprite a new drawing, the character data that drawing was made from goes to that character's 3D figure. A sprite's
   removal is held back while the character walks off. The backdrop's element gets the 3D stage instead of the
   built-in pictures.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const POSE_KEYS = ['joints', 'torsoOrientation', 'pelvisOrientation', 'head', 'headNod', 'eyebrows', 'eyes', 'mouth', 'held', 'heldLeftGrip', 'heldRightGrip', 'thumbFlipL', 'thumbFlipR', 'name'];
  let lastData = null, wrapped = false;
  function wrapRender(HC) {   /* remember the character each drawing is made from (house-vn.js puts it in a sprite at once) */
    if (wrapped) return; wrapped = true;
    const orig = HC.render;
    HC.render = function (d) { lastData = d; return orig.apply(this, arguments); };
  }
  const CSS = `.vn-stage.vn3d .vn-cast .vn-ch{ visibility:hidden !important; }   /* (only in a 3D one: a 2D novel on the same page keeps its pictures) */
.vn3-layer{ position:absolute; inset:0; transition:filter .4s ease, opacity .4s ease; }
.vn3-layer > canvas, .vn3-layer > canvas.vn3-ghost{ pointer-events:none; }
.vn3-layer > canvas{ position:absolute; inset:0; width:100%; height:100%; display:block; }
.vn3-cambtn{ position:absolute; top:8px; left:8px; z-index:90; pointer-events:auto; font:inherit; font-size:15px; line-height:1; padding:6px 7px; border-radius:8px; cursor:pointer;
  border:1px solid rgba(0,0,0,.18); background:rgba(255,255,255,.82); }
.vn3-cambtn:focus-visible{ outline:2px solid var(--text-accent, #185fa5); outline-offset:2px; }
.vn3-campanel{ position:absolute; top:44px; left:8px; z-index:90; pointer-events:auto; display:grid; gap:6px; padding:10px 12px; border-radius:10px; font-size:12.5px;
  background:rgba(255,255,255,.94); color:#222; border:1px solid rgba(0,0,0,.15); box-shadow:0 4px 16px rgba(0,0,0,.2); }
.vn3-campanel[hidden]{ display:none; }
.vn3-campanel label{ display:grid; grid-template-columns:9.5em 8em 5.4em 4.8em; align-items:center; gap:8px; }
.vn3-campanel input[type=number]{ width:4.4em; font:inherit; padding:1px 3px; }
.vn3-campanel output{ font-variant-numeric:tabular-nums; color:#555; }
.vn3-camrow{ display:flex; justify-content:flex-end; align-items:center; gap:8px; } .vn3-camrow [data-said]{ color:#2f8f4a; margin-right:auto; } .vn3-camrow button{ font:inherit; padding:2px 10px; border-radius:6px; cursor:pointer; }
.vn3-campanel .vn3-dbg{ justify-content:flex-start; gap:14px; } .vn3-campanel .vn3-dbg > span{ width:9.5em; } .vn3-campanel .vn3-dbg label{ display:inline-flex; gap:5px; cursor:pointer; }
.vn3-seam{ position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:5; overflow:visible; }
.vn-stage.past .vn3-layer{ filter:sepia(.85) contrast(.95) brightness(1.03); }
.vn-stage.think .vn3-layer{ filter:saturate(.45) brightness(.96); }
.vn-stage.past.think .vn3-layer{ filter:sepia(.85) saturate(.6) brightness(.95); }
.vn-stage.gated .vn3-layer{ filter:blur(7px) saturate(.85); }
.vn3-think{ position:absolute; z-index:80; pointer-events:none; opacity:0; transform:translate(-50%, -100%) scale(.85); transition:opacity .35s ease, transform .35s ease; }
.vn3-think.on{ opacity:1; transform:translate(-50%, -100%) scale(1); }
.vn3-cloud{ display:flex; align-items:flex-end; gap:.4em; padding:.55em 1.1em .35em; background:var(--surface-2, #fff); border:2px solid var(--color-border-primary, #bbb);
  border-radius:48% 52% 46% 54% / 60% 55% 45% 40%; box-shadow:0 4px 16px rgba(0,0,0,.22); }
.vn3-cloud svg{ display:block; height:var(--vn3-h, 110px); width:auto; }
.vn3-dots{ position:absolute; inset:0; width:100%; height:100%; overflow:visible; pointer-events:none; z-index:79; transition:opacity .35s ease; }
.vn3-dots circle{ fill:var(--surface-2, #fff); stroke:var(--color-border-primary, #bbb); stroke-width:1.6; }
@media (prefers-reduced-motion: reduce){ .vn3-think, .vn3-layer{ transition:none !important; } }`;
  function injectCSS() { if (document.getElementById('house-vn3d-styles')) return; const st = document.createElement('style'); st.id = 'house-vn3d-styles'; st.textContent = CSS; document.head.appendChild(st); }
  const ease = (cur, goal, k) => cur + (goal - cur) * k;

  function create(THREE, host, script) {
    const HC = global.HouseCharacter, HCT = global.HouseCharacterThree, VN = global.HouseVN;
    if (!HC || !HCT || !VN || !global.HouseHead3D) throw new Error('HouseVN3D needs house-character.js, house-vn.js, house-head-3d.js and house-character-three.js loaded first.');
    injectCSS(); wrapRender(HC);
    const cast = (script && script.cast) || {};
    const REDUCED = global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const DPR = () => Math.min(2, global.devicePixelRatio || 1);
    const TURN = script.turn3d != null ? +script.turn3d : 0.6;
    /* one picture: the room and the people in one scene, one camera */
    const layer = document.createElement('div'); layer.className = 'vn3-layer';
    const canvas = document.createElement('canvas'); layer.appendChild(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(DPR()); renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight(0xffffff, 0xb8b0a0, 2.3), sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(2, 5, 4); scene.add(hemi, sun);
    const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 200);
    const crowd = HCT.crowd(THREE, { scene, renderer, max: 24, heads: 32, items: 24, atlas: 2048 });
    /* scene cuts: a caption or black card (insert), or a new backdrop. Whoever is on at the start of the scene after
       one is already standing in their place, whoever goes off at one is gone at once, and the camera cuts too */
    let bgCut = false, prevInsert = false, cutLine = false, snapCam = false;
    const cutting = leaving => inserting() || (leaving ? cutLine : prevInsert || bgCut);
    let vn = null;
    const sprites = new Map();   // element → sprite: { el, id, p, d, want, x, shown, entering, leaving, … }
    let raf = 0, dead = false, pendingTries = 0, stageEl = null, castEl = null, boxEl = null, creating = true, dirty = true;
    const profile = d => Math.abs(d.torsoOrientation || 0) >= 45;
    const sideFacing = d => { const t = d.torsoOrientation || 0; return Math.abs(t) >= 45 ? (t < 0 ? -90 : 90) : 0; };
    const lookKey = d => JSON.stringify(Object.keys(d).filter(k => !POSE_KEYS.includes(k)).sort().map(k => [k, d[k]]));
    const drag = { yaw: 0, pitch: 0 };
    /* the camera's settings (the 🎥 panel, or view3d: { height, zoom, inertia, fov, radius, aimY }); the reader's own are kept */
    const CAMDEF = { height: 0.2, zoom: 1.05, inertia: 0.5, fov: 35, radius: 3, aimY: -0.3 }, CAMKEY = 'house-vn3d-camera';
    const camSet = Object.assign({}, CAMDEF);
    for (const k of Object.keys(CAMDEF)) if (script.view3d && isFinite(+script.view3d[k])) camSet[k] = +script.view3d[k];
    try { const st = JSON.parse(localStorage.getItem(CAMKEY) || 'null'); if (st) for (const k of Object.keys(CAMDEF)) if (isFinite(+st[k])) camSet[k] = +st[k]; } catch (e) {}
    const lag = dt => camSet.inertia > 0.01 && !REDUCED ? Math.min(1, dt / camSet.inertia) : 1;   // the camera's easing: inertia is its time constant (s)
    const view = () => Object.assign({ yaw: 0, pitch: 0 }, script.view3d || {});

    /* ── where people stand: on an arc in front of the camera, like the 2D picture's left, middle and right ──
       house-vn.js's place across the stage (22 % left, 50 % middle, 78 % right, 13 % between neighbours) becomes an
       angle round the arc's centre, so a side's two people stand shoulder to shoulder and everyone is in the picture */
    const ARC = { cz: 3.7, r: 2.4, deg: 55, back: 1.0 }, CAM_Z = ARC.cz + ARC.back, OUT = 2.6;   // the arc's centre, its radius, its sweep; how far people walk in from
    /* house-vn.js brings the speaker to the front of its side's order, which would swap them with a neighbour: here a
       side's places (its wants) are kept and handed out in the order people came on, so nobody changes places */
    const sideOf = v => v < 36 ? 'L' : v > 64 ? 'R' : 'C';
    function slots() {
      const G = { L: [], C: [], R: [] };
      for (const sp of sprites.values()) if (sp.p && !sp.leaving && isFinite(sp.want)) G[sideOf(sp.want)].push(sp);
      for (const list of Object.values(G)) { const wants = list.map(q => q.want).sort((a, b) => a - b); list.sort((a, b) => a.order - b.order).forEach((q, k) => { q.slot = wants[k]; }); }
    }
    /* the semicircle grows and shrinks with the number of people on it: everyone in order from left to right (their
       side, then their place in it), shoulder to shoulder within a side (GAP_IN), a little further apart between
       sides (GAP_SIDE), the whole row centred in front of the camera; if it would wrap more than 70° either way,
       the circle gets bigger instead. Someone leaving keeps their place until they are a step away. */
    const GAP_IN = 0.66, GAP_SIDE = 1.15, GAP_CALL = 2.6 * 0.85, MAXA = 70 * Math.PI / 180;
    const onArc = sp => sp.p && isFinite(sp.slot != null ? sp.slot : sp.want) && (!sp.leaving || (!sp.leaving.done && (sp.leaving.s || 0) < 0.7 && !sp.leaving.cut));
    function arrange() {
      const list = [...sprites.values()].filter(onArc).sort((a, b) => ((isFinite(a.slot) ? a.slot : a.want) - (isFinite(b.slot) ? b.slot : b.want)) || a.order - b.order);
      let at = 0; const pos = list.map((q, i) => { if (i) at += sideOf(q.want) === sideOf(list[i - 1].want) ? GAP_IN : splitInfo ? GAP_CALL : GAP_SIDE; return at; });
      ARC.r = Math.max(camSet.radius, at / 2 / MAXA);   // (the radius setting, or more for a long row)
      list.forEach((q, i) => { q.ang = (pos[i] - at / 2) / ARC.r; });
    }
    const angleOf = sp => { if (isFinite(sp.ang)) return sp.ang; const v = isFinite(sp.slot) ? sp.slot : isFinite(sp.want) ? sp.want : 50; return (v - 50) / 50 * ARC.deg * Math.PI / 180; };
    /* walking speed that matches the stride (house-character-three.js's walk: 22° at the hips, 6.4 rad/s): no sliding */
    const HIP = 22 * Math.PI / 180, OMEGA = 6.4;
    const strideSpeed = sp => { const S = sp.p.spec, L = S ? (S.TH + S.SH) * HCT.METRES_PER_PX : 0.85; return 2 * L * Math.sin(HIP) * OMEGA / Math.PI * (sp.p.speed || 1); };
    const gaitSin = (sp, now) => Math.sin((now / 1000 + sp.p.t0) * (sp.p.speed || 1) * OMEGA);
    const spotAt = a => ({ x: ARC.r * Math.sin(a), z: ARC.cz - ARC.r * Math.cos(a), ux: Math.sin(a), uz: -Math.cos(a) });   // u: outward, away from the camera
    const facingTo = (sp, x, z) => Math.atan2(x - sp.p.x, z - sp.p.z) * 180 / Math.PI;
    const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
    const live = () => [...sprites.values()].filter(q => q.p && !q.leaving && q.el.isConnected);
    const onStage = () => live().filter(q => !q.el.classList.contains('out') || q.entering);
    const inserting = () => !!(stageEl && stageEl.classList.contains('inserting'));
    const speakerOf = () => inserting() ? null : onStage().find(q => q.el.style.zIndex === '50') || null;
    const shotOf = sp => ['closeup', 'medium', 'full'].find(c => sp.el.classList.contains(c)) || 'medium';
    /* the way someone faces: toward anyone walking in; listeners toward the speaker; the speaker toward the listeners;
       always partly toward the camera (turn3d: how much toward the one they look at). A 2D profile pose keeps its side. */
    /* someone standing notices someone walking in: from about 6 m when they pass in front of them (from their 10
       o'clock to their 2 o'clock, ±60° of where they look), from about 2 m otherwise; once noticed, they stay noticed
       until they are in their place (and on a call, only by people in the same place) */
    const NEAR_FRONT = 6, NEAR = 2;
    function notices(o, q) {
      if (!q.entering || q.entering.plan || q.entering.vanish || !q.p || !o.p || o.entering || o.leaving) return false;
      const seen = q.seenBy || (q.seenBy = new Set()); if (seen.has(o)) return true;
      if (splitInfo && Math.sign(o.p.x) !== Math.sign(q.p.x)) return false;
      const dx = q.p.x - o.p.x, dz = q.p.z - o.p.z, d = Math.hypot(dx, dz) || 1, g = (o.p.facing + (o.tw || 0) + (o.hd || 0)) * Math.PI / 180;
      if (d < ((dx * Math.sin(g) + dz * Math.cos(g)) / d >= 0.5 ? NEAR_FRONT : NEAR)) { seen.add(o); return true; }
      return false;
    }
    function turnOf(sp, now) {
      sp.bodyGoal = null;
      if (!sp.d) return 0;
      const front = facingTo(sp, camera.position.x, camera.position.z), prof = profile(sp.d) ? sideFacing(sp.d) : 0;
      if (!TURN || prof) return front + prof;
      const others = onStage().filter(q => q !== sp);
      const comer = others.find(q => notices(sp, q) || (q.arrived && now - q.arrived < 1400));
      const spk = speakerOf();
      /* the way they would face anyway: a listener toward the speaker; the speaker toward whoever they call by name in
         the line (see vocative), or else the median point of the others (between two, the middle of them) */
      let usual = front;
      const toward = (x, z, k) => front + wrap(facingTo(sp, x, z) - front) * k;
      if (spk && spk !== sp) usual = toward(spk.p.x, spk.p.z, TURN);
      else if (others.length) {
        const called = spk === sp && vocative && others.find(q => q.id === vocative);
        if (called) usual = toward(called.p.x, called.p.z, TURN);
        else { const med = a => { const v = a.slice().sort((m, n) => m - n), h = v.length >> 1; return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2; };
          usual = toward(med(others.map(q => q.p.x)), med(others.map(q => q.p.z)), spk === sp ? TURN : TURN * 0.6); }
      }
      if (comer && !sp.entering) {
        const toC = facingTo(sp, comer.p.x, comer.p.z);
        /* someone behind them: they don't turn round, they look over a shoulder (head and torso), and over the other one
           when the other passes to that side; the body stays as it was */
        if (Math.abs(wrap(toC - usual)) > 90) { sp.bodyGoal = usual; return toC; }
        return front + wrap(toC - front) * TURN;
      }
      return usual;
    }

    /* ── a sprite gets a new drawing: its character goes to the 3D figure ── */
    function take(sp, svg) {
      const d = lastData; lastData = null; if (!d || sp.leaving) return;
      sp.d = d;
      const lk = lookKey(d);
      if (!sp.p) {
        const s = spotAt(angleOf(sp)); sp.a = angleOf(sp);
        sp.p = crowd.add(d, { x: s.x, z: s.z, facing: 0, action: standAction(sp) }); sp.look = lk; sp.fade = 1;
        sp.p.facing = sp.goal = facingTo(sp, 0, CAM_Z); sp.px = s.x; sp.pz = s.z;
        if (!creating && !cutting() && !REDUCED) enter(sp); else sp.snapUntil = performance.now() + 500;   // a new scene: already in place
      } else if (lk !== sp.look) { sp.p.set({ character: d }); sp.look = lk; }
      const D = sp.p.data;
      for (const k of POSE_KEYS) if (k !== 'name' && d[k] !== undefined) D[k] = (k === 'joints' || k === 'held') ? Object.assign({}, d[k]) : d[k];
      const x3 = d.pose3d || d.x3; sp.baseX3 = x3 && typeof x3 === 'object' ? x3 : null;
      sp.baseJ3 = d.joints3d && typeof d.joints3d === 'object' ? d.joints3d : null;   // a preset's 3D joint changes (applyPose)
      kick();
    }
    /* ── turning: the head first, the torso after it, and for a turn of more than 45° the whole body, shuffling the
       feet round: the leading foot (on the side they turn to) lifts and turns half the way and goes down, then the
       trailing one lifts, turns all the way and goes down; the body turns with the feet as they go. How quickly
       is the cast member's patience (0 quick … 1 slow and calm; 0.5 if not given). ── */
    const patienceOf = sp => { const c = cast[sp.id] || {}, v = c.patience != null ? c.patience : c.character && c.character.patience; return isFinite(+v) && v !== '' && v != null ? Math.max(0, Math.min(1, +v)) : 0.5; };
    const smooth01 = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
    const KNEE = 22;   // how high a foot lifts (a little): the knee bent back this far (and the thigh a little forward)
    /* a pose's 3D extras and 3D joint changes move to the new pose's over a moment (as the 2D joint angles do),
       rather than jumping: each eases toward its value with a time constant of about 0.2 s (at once the first time) */
    function glide3d(sp) {
      const now = performance.now(), T = sp.baseX3 || {}, TJ = sp.baseJ3 || {};
      if (!sp.g3) { sp.g3 = { x: Object.assign({}, T), j: Object.assign({}, TJ), t: now }; return sp.g3.x; }
      const g = sp.g3, k = 1 - Math.exp(-Math.min(0.1, (now - g.t) / 1000) / 0.2); g.t = now;
      for (const [cur, tgt] of [[g.x, T], [g.j, TJ]]) for (const key of new Set([...Object.keys(cur), ...Object.keys(tgt)])) {
        const v = cur[key] || 0, d = wrap((tgt[key] || 0) - v), nv = Math.abs(d) < 0.05 ? (tgt[key] || 0) : v + d * k;
        if (nv) cur[key] = nv; else delete cur[key];
      }
      return g.x;
    }
    const settled3d = sp => { const T = sp.baseX3 || {}, TJ = sp.baseJ3 || {}, g = sp.g3;
      for (const [cur, tgt] of [[g.x, T], [g.j, TJ]]) for (const key of new Set([...Object.keys(cur), ...Object.keys(tgt)])) if ((cur[key] || 0) !== (tgt[key] || 0)) return false;
      return true; };
    function standAction(sp) {   /* their own pose (house-vn.js's), with the head, torso and feet turns on top */
      return () => {
        const d = sp.p.data, j = Object.assign({}, d.joints), X = Object.assign({}, glide3d(sp));
        for (const k in sp.g3.j) j[k] = (j[k] || 0) + sp.g3.j[k];
        X.headYaw = (X.headYaw || 0) + (sp.hd || 0);                     // + toward their left, as facing
        X.torsoTwist = (X.torsoTwist || 0) - (sp.tw || 0);               // (torsoTwist: + toward their right)
        const F = sp.feet;
        if (F) for (const [L, s] of [['L', 1], ['R', -1]]) {
          const rel = wrap(F[L].yaw - sp.p.facing), lift = F[L].lift;
          X['ankle' + L + 'Turn'] = (X['ankle' + L + 'Turn'] || 0) + s * rel;   // + toes out
          if (lift > 0.001) { X['hip' + L + 'Swing'] = (X['hip' + L + 'Swing'] || 0) + 7 * lift; j['knee' + L] = (j['knee' + L] || 0) + s * KNEE * lift; }
        }
        const O = sp.side && sp.side.off;   // a sidestep: each foot's offset from under the hip (toward their left, forward) and its lift
        if (O) { const len = legLen(sp); for (const [L, s] of [['L', 1], ['R', -1]]) {
          const o = O[L];
          j['hip' + L] = (j['hip' + L] || 0) - Math.atan2(o.lat, len) * 180 / Math.PI;                     // (the 2D hip angle: + takes either foot to their right)
          X['hip' + L + 'Swing'] = (X['hip' + L + 'Swing'] || 0) + Math.atan2(o.fwd, len) * 180 / Math.PI + 5 * o.lift;
          if (o.lift > 0.001) j['knee' + L] = (j['knee' + L] || 0) + s * KNEE * 0.6 * o.lift;
        } }
        return { j, turn: d.torsoOrientation || 0, head: d.head, nod: d.headNod || 0, x3: X, held: d.held };
      };
    }
    const legLen = sp => { const S = sp.p.spec; return S ? (S.TH + S.SH) * HCT.METRES_PER_PX : 0.85; };
    /* nobody walks into anybody: a step (or a walk) that would take someone nearer than CLEAR to someone else, and
       nearer than they are now, waits until the way is clear */
    const CLEAR = 0.5;
    const posOf = q => q.px != null && !q.entering && !q.leaving ? [q.px, q.pz] : [q.p.x, q.p.z];
    function blocked(sp, x, z, x0, z0) {
      for (const q of sprites.values()) {
        if (q === sp || !q.p || (q.leaving && (q.leaving.done || q.leaving.walking)) || q.el.classList.contains('out') && !q.leaving) continue;
        if (sp.entering && q.entering && q.order > sp.order) continue;   // two walking in: the first has the right of way
        const [qx, qz] = posOf(q), dn = Math.hypot(x - qx, z - qz);
        if (dn < CLEAR && dn < Math.hypot(x0 - qx, z0 - qz) - 1e-4) return true;
      }
      return false;
    }
    /* moving along the semicircle: sidesteps, like the turning shuffle but without the turn: the foot on the side they
       move to lifts and steps out (the body goes half the way), then the other one lifts and closes up to it */
    /* someone gesturing widely (an arm out to the side, over 22.5° from the body, the elbow straight) makes whoever
       stands on that side, within reach, step back out of the way (back and a little away), until a moment after */
    const REACH = 1.3;
    function wideArms(sp) {
      const d = sp.p && sp.p.data, j = d && d.joints; if (!j || Math.abs(d.torsoOrientation || 0) >= 45) return [];
      const out = [];
      for (const [L, abd] of [['L', -(j.shoulderL || 0)], ['R', j.shoulderR || 0]]) if (abd > 22.5 && abd < 160 && Math.abs(j['elbow' + L] || 0) < 25) out.push({ sd: L === 'L' ? 1 : -1, abd });   // sd +1: toward their left
      return out;
    }
    /* with some give, so nobody shuffles to and fro: the arm has to stay out a moment (ONSET) before anyone moves; whoever
       is moved stays moved until it has been down a while (HOLD), and while they are, a little further away still
       counts (REACH_KEEP); where they stand is judged from their own place on the arc, not from where they have
       stepped back to, and the way they step back stays the same until they come back */
    const ONSET = 120, HOLD = 1500, REACH_KEEP = 1.7;
    function gestures(now) {
      const here = [...sprites.values()].filter(q => q.p && !q.entering && !q.leaving && !q.el.classList.contains('out'));
      for (const g of here) {
        const wide = wideArms(g); g.wide = g.wide || {};
        for (const sd of [1, -1]) { if (wide.some(a => a.sd === sd)) { if (!g.wide[sd]) g.wide[sd] = now; } else g.wide[sd] = 0; }
        for (const { sd, abd } of wide) {
          /* how far back: as far as the arm reaches out to the side past where it counts (22.5°), and a little more */
          const S = g.p.spec, arm = S ? (S.UA + S.FA + 18) * HCT.METRES_PER_PX : 0.62, back = Math.min(0.7, 0.1 + 0.85 * arm * Math.max(0, Math.sin(abd * Math.PI / 180) - Math.sin(Math.PI / 8)));
          if (now - g.wide[sd] < ONSET) continue;
          const f = g.p.facing * Math.PI / 180, lx = Math.cos(f) * sd, lz = -Math.sin(f) * sd;   // the arm's way
          const gs = spotAt(angleOf(g));
          for (const q of here) {
            if (q === g) continue;
            const o = spotAt(angleOf(q)), dx = o.x - gs.x, dz = o.z - gs.z, dist = Math.hypot(dx, dz), held = q.push && q.push.by === g;
            if (dist > (held ? REACH_KEEP : REACH) || dx * lx + dz * lz < (held ? 0.15 : 0.35) * dist) continue;
            if (held) {   // a wider gesture while they are back: further back (never nearer, until it is over)
              q.push.until = now + HOLD;
              if (back > q.push.d + 0.03) { const k = back / q.push.d; q.push.x *= k; q.push.z *= k; q.push.d = back; }
              continue;
            }
            const vx = 0.8 * o.ux + 0.6 * dx / (dist || 1), vz = 0.8 * o.uz + 0.6 * dz / (dist || 1), n = Math.hypot(vx, vz) || 1;
            q.push = { x: vx / n * back, z: vz / n * back, d: back, until: now + HOLD, by: g };
          }
        }
      }
    }
    function sideStep(sp, dt, T, quick) {   /* quick: out of a gesture's way, in longer, quicker steps */
      if (!sp.side) {
        const dx = T.x - sp.px, dz = T.z - sp.pz, dist = Math.hypot(dx, dz);
        if (dist < 0.02) { sp.px = T.x; sp.pz = T.z; return false; }
        if (REDUCED) { sp.px = T.x; sp.pz = T.z; return true; }
        const w = Math.min(quick ? 0.32 : 0.24, dist), ux = dx / dist, uz = dz / dist;
        if (blocked(sp, sp.px + ux * w, sp.pz + uz * w, sp.px, sp.pz)) return true;   // wait for the way to clear
        const f = sp.p.facing * Math.PI / 180, lat = (ux * Math.cos(f) - uz * Math.sin(f)) * w, fwd = (ux * Math.sin(f) + uz * Math.cos(f)) * w;
        const lead = lat >= 0 ? 'L' : 'R';
        sp.side = { t: 0, d: quick ? 0.1 + 0.1 * patienceOf(sp) : 0.2 + 0.3 * patienceOf(sp), x0: sp.px, z0: sp.pz, ex: ux * w, ez: uz * w, lat, fwd, lead, trail: lead === 'L' ? 'R' : 'L', off: null };
      }
      const S = sp.side; S.t += dt;
      const u1 = smooth01(S.t / S.d), u2 = smooth01((S.t - S.d) / S.d), m = (u1 - u2) / 2;
      sp.px = S.x0 + S.ex * (u1 + u2) / 2; sp.pz = S.z0 + S.ez * (u1 + u2) / 2;
      const l1 = S.t < S.d ? Math.sin(Math.PI * S.t / S.d) : 0, l2 = S.t > S.d && S.t < 2 * S.d ? Math.sin(Math.PI * (S.t - S.d) / S.d) : 0;
      S.off = { [S.lead]: { lat: S.lat * m, fwd: S.fwd * m, lift: l1 }, [S.trail]: { lat: -S.lat * m, fwd: -S.fwd * m, lift: l2 } };
      if (S.t >= 2 * S.d) { sp.px = S.x0 + S.ex; sp.pz = S.z0 + S.ez; sp.side = null; }
      return true;
    }
    function turnStep(sp, dt, now) {
      const P = patienceOf(sp), G = sp.goal, k = (tau) => Math.min(1, dt / tau);
      let moving = false;
      /* a big turn: shuffle round */
      const B = sp.bodyGoal != null ? sp.bodyGoal : G;   // where the body goes (looking over a shoulder: it stays)
      if (!sp.shuffle && !sp.feet && !sp.side && Math.abs(wrap(B - sp.p.facing)) > 45 && !REDUCED) {
        const T = wrap(B - sp.p.facing), lead = T > 0 ? 'L' : 'R', trail = lead === 'L' ? 'R' : 'L', B0 = sp.p.facing;
        sp.shuffle = { t: 0, T, B0, lead, trail, d: 0.26 + 0.45 * P };
        sp.feet = { L: { yaw: B0, lift: 0 }, R: { yaw: B0, lift: 0 } };
      } else if (REDUCED && Math.abs(wrap(B - sp.p.facing)) > 45) sp.p.facing = B;
      if (sp.shuffle) {
        const S = sp.shuffle; S.t += dt;
        const u1 = smooth01(S.t / S.d), u2 = smooth01((S.t - S.d) / S.d), F = sp.feet;
        F[S.lead].yaw = S.B0 + S.T * 0.5 * u1; F[S.lead].lift = S.t < S.d ? Math.sin(Math.PI * S.t / S.d) : 0;
        F[S.trail].yaw = S.B0 + S.T * u2; F[S.trail].lift = S.t > S.d && S.t < 2 * S.d ? Math.sin(Math.PI * (S.t - S.d) / S.d) : 0;
        sp.p.facing = (F.L.yaw + F.R.yaw) / 2;   // the body turns with the feet
        if (S.t >= 2 * S.d) { sp.p.facing = S.B0 + S.T; sp.shuffle = null; sp.feet = null; }
        moving = true;
      }
      /* the rest of the way: the torso takes a third of it (up to 30°), the head the remainder (up to 60° more) */
      let rel = wrap(G - sp.p.facing);
      if (sp.bodyGoal != null) {   /* over a shoulder: at most 90° (torso 30, head 60), on the side they are on; it changes
                                      sides (the head swinging round through the front) once they are past straight behind */
        if (!sp.lookSide || Math.abs(rel) < 165) sp.lookSide = Math.sign(rel) || 1;
        rel = sp.lookSide * Math.min(90, Math.abs(rel));
      } else sp.lookSide = 0;
      const twGoal = Math.max(-30, Math.min(30, rel * 0.35)), hdGoal = Math.max(-60, Math.min(60, rel - twGoal));
      const th = 0.08 + 0.32 * P, tt = 0.22 + 0.7 * P;
      const dh = hdGoal - (sp.hd || 0), dtw = twGoal - (sp.tw || 0);
      if (Math.abs(dh) > 0.2) { sp.hd = (sp.hd || 0) + dh * k(th); moving = true; } else sp.hd = hdGoal;
      if (Math.abs(dtw) > 0.2) { sp.tw = (sp.tw || 0) + dtw * k(tt); moving = true; } else sp.tw = twGoal;
      return moving;
    }
    function enter(sp) {   /* comes on: from further out along their line from the arc's centre, walking in, fading in */
      sp.entering = { start: true }; sp.fade = 0;   // (where from is worked out on the next frame, once house-vn.js has given them their place)
    }
    /* goes off: turns its back, walks a step out along its line from the arc's centre, then away behind the others
       and off the side of the picture (the way they would have come in, backwards), without fading; if the next
       line comes before they are gone (the lines are skipped through), they fade out as they walk */
    function leave(sp) {
      if (sp.leaving || !sp.p) return;
      if (REDUCED || cutting(true)) { sp.leaving = { done: true, cut: true }; return; }
      const s = spotAt(sp.a); sp.p.speed = 1;
      const x0 = sp.p.x, z0 = sp.p.z, fOut = Math.atan2(s.uz, s.ux), A = { x: x0 + s.ux * 0.7, z: z0 + s.uz * 0.7 };
      const side = x0 < -0.05 ? -1 : x0 > 0.05 ? 1 : sp.want < 50 ? -1 : 1;
      const zE = Math.min(A.z, ARC.cz - ARC.r) - 0.6, tanW = Math.tan(camera.fov * Math.PI / 360) * camera.aspect, dist = Math.max(1, camera.position.z - zE);
      const xE = Math.max(-EDGE - 0.3, Math.min(EDGE + 0.3, camera.position.x + side * (dist * tanW + 1.6)));
      const D = dubins(A.x, A.z, fOut, xE, zE, side < 0 ? Math.PI : 0, RHO);
      const path = D.straight ? { x0, z0, f0: fOut, rho: RHO, segs: [{ k: 0, len: 5 }], len: 5 } : { x0, z0, f0: fOut, rho: RHO, segs: [{ k: 0, len: 0.7 }, ...D.segs], len: 0.7 + D.len };
      sp.entering = null; sp.push = null; sp.side = null;
      sp.leaving = { path, s: 0, f: side < 0 ? Math.PI : 0, face: Math.atan2(s.ux, s.uz) * 180 / Math.PI, walking: false };
    }
    let orderN = 0;
    /* someone still on their way out (or fading out) when they are wanted again — the lines were skipped through
       forward or back — is not drawn twice: the same figure turns round and walks back to their place (straight in, from
       where they are), or, if they are already well on their way, it is taken away and they come in afresh */
    const goingOut = id => [...sprites.values()].find(q => q.id === id && q.p && q.leaving && !q.leaving.done);
    function revive(sp, el, pre) {
      const s = spotAt(angleOf(sp)), far = Math.hypot(s.x - sp.p.x, s.z - sp.p.z);
      if (sp.el !== el) { sprites.delete(sp.el); Element.prototype.remove.call(sp.el); sp.el = el; }
      sp.pre = !!pre; sp.leaving = null; sp.removeWanted = false; sp.push = null; sp.side = null; sp.shown = !!pre; sp.early = true;
      sp.p.speed = 1; sp.p.visible = true;
      if (far > 0.25) { sp.entering = {}; sp.p.set({ action: 'walk' }); }   // (walking in as from behind their place, without the jump back there)
      else { sp.entering = null; sp.p.set({ action: standAction(sp) }); }
      sprites.set(el, sp);
      return sp;
    }
    function adopt(el) {   /* a new sprite: its drawings and its removal come here */
      if (sprites.has(el)) return;
      /* someone who came on early (see preEnter): the figure already walking in is theirs */
      const pre = [...sprites.values()].find(q => q.pre && q.id === el.dataset.id && !q.leaving);
      let sp = pre;
      const back = goingOut(el.dataset.id);
      if (back && pre) drop(back.el);   // (two of them: the one walking in stays)
      else if (back) {
        const s = spotAt(angleOf(back));
        if (Math.hypot(s.x - back.p.x, s.z - back.p.z) < 3 && back.fade > 0.05) sp = revive(back, el, false);
        else drop(back.el);
      }
      if (sp && sp === back) { /* (the figure going out is theirs again) */ }
      else if (pre) {
        sprites.delete(pre.el); pre.el.remove(); pre.el = el; pre.pre = false; pre.shown = false; pre.early = true;
        const E = pre.entering;
        /* their line has come before they got there (the last one was skipped through): the old way, fading in along their line */
        if (E && (E.plan || (E.path && E.path.len - E.s + APP > 1.4))) { if (E.plan || pre.fade < 0.05) { pre.entering = { start: true }; pre.fade = 0; pre.p.speed = 1; } else E.vanish = true; }
      } else sp = { order: ++orderN, el, id: el.dataset.id, p: null, d: null, look: '', want: 50, a: 0, shown: false, entering: null, leaving: null, arrived: 0, fade: 1, quake: 0 };
      sprites.set(el, sp);
      Object.defineProperty(el, 'innerHTML', { configurable: true, get() { return ''; }, set(v) { take(sp, String(v)); } });
      try { Object.defineProperty(el.style, 'left', { configurable: true, get() { return el.style.getPropertyValue('left'); }, set(v) { sp.want = parseFloat(v); el.style.setProperty('left', String(v)); kick(); } }); } catch (e) {}
      el.remove = function () { sp.removeWanted = true; if (!sp.leaving || sp.leaving.done) Element.prototype.remove.call(el); };
    }
    function drop(el) { const sp = sprites.get(el); if (!sp) return; sprites.delete(el); if (sp.p) crowd.remove(sp.p); if (sp.pre) el.remove(); else if (sp.leaving && el.isConnected) Element.prototype.remove.call(el); kick(); }

    /* ── coming on early: whoever the next line brings on walks in during this one, from off the picture, along a
       Dubins path (arcs of a walking turn and straight lines, the shortest such way) that ends on the line from the
       arc's centre to their place, a step behind it, and then straight in, so they are in place when their turn
       comes. They walk a little faster for a short line. If their line comes first (the lines were skipped
       through), they fade out where they are and come in the old way, fading in along their line. ── */
    const preBox = document.createElement('div'); preBox.hidden = true; layer.appendChild(preBox);
    const RHO = 0.55, APP = 1.0, EDGE = 5.4;   // the turning radius; the straight bit at the end; how far to the side they can start (the rooms are 12 m wide)
    const twoPi = Math.PI * 2, M = a => ((a % twoPi) + twoPi) % twoPi;
    /* along a path: x, z and heading f (the way (cos f, sin f) in x, z) after s metres */
    function along(P, s) {
      let x = P.x0, z = P.z0, f = P.f0;
      for (const g of P.segs) {
        const l = Math.max(0, Math.min(s, g.len));
        if (g.k) { const d = l / P.rho; x += g.k * P.rho * (Math.sin(f + g.k * d) - Math.sin(f)); z -= g.k * P.rho * (Math.cos(f + g.k * d) - Math.cos(f)); f += g.k * d; }
        else { x += Math.cos(f) * l; z += Math.sin(f) * l; }
        s -= l; if (s <= 0) break;
      }
      return { x, z, f };
    }
    function dubins(x0, z0, f0, x1, z1, f1, rho) {
      const dx = x1 - x0, dz = z1 - z0, d = Math.hypot(dx, dz) / rho, th = Math.atan2(dz, dx);
      const al = M(f0 - th), be = M(f1 - th), sa = Math.sin(al), sb = Math.sin(be), ca = Math.cos(al), cb = Math.cos(be), cab = Math.cos(al - be);
      const C = [];
      let q;
      if ((q = 2 + d * d - 2 * cab + 2 * d * (sa - sb)) >= 0) { const t = Math.atan2(cb - ca, d + sa - sb); C.push(['LSL', M(-al + t), Math.sqrt(q), M(be - t)]); }
      if ((q = 2 + d * d - 2 * cab + 2 * d * (sb - sa)) >= 0) { const t = Math.atan2(ca - cb, d - sa + sb); C.push(['RSR', M(al - t), Math.sqrt(q), M(-be + t)]); }
      if ((q = -2 + d * d + 2 * cab + 2 * d * (sa + sb)) >= 0) { const p = Math.sqrt(q), t = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, p); C.push(['LSR', M(-al + t), p, M(-be + t)]); }
      if ((q = d * d - 2 + 2 * cab - 2 * d * (sa + sb)) >= 0) { const p = Math.sqrt(q), t = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, p); C.push(['RSL', M(al - t), p, M(be - t)]); }
      if (Math.abs(q = (6 - d * d + 2 * cab + 2 * d * (sa - sb)) / 8) <= 1) { const p = M(twoPi - Math.acos(q)), t = M(al - Math.atan2(ca - cb, d - sa + sb) + p / 2); C.push(['RLR', t, p, M(al - be - t + p)]); }
      if (Math.abs(q = (6 - d * d + 2 * cab + 2 * d * (sb - sa)) / 8) <= 1) { const p = M(twoPi - Math.acos(q)), t = M(-al - Math.atan2(ca - cb, d + sa - sb) + p / 2); C.push(['LRL', t, p, M(be - al - t + p)]); }
      let best = null;
      for (const [w, a, b, c] of C) {
        const P = { x0, z0, f0, rho, segs: [...w].map((ch, i) => ({ k: ch === 'L' ? 1 : ch === 'R' ? -1 : 0, len: [a, b, c][i] * rho })) };
        P.len = P.segs.reduce((t, g) => t + g.len, 0);
        const e = along(P, P.len);
        if (Math.hypot(e.x - x1, e.z - z1) < 0.03 && Math.abs(Math.atan2(Math.sin(e.f - f1), Math.cos(e.f - f1))) < 0.05 && (!best || P.len < best.len)) best = P;
      }
      if (best) return best;
      const L = Math.hypot(dx, dz), P = { x0, z0, f0: th, rho, segs: [{ k: 0, len: L }], len: L, straight: true };   // (no such path: straight there)
      return P;
    }
    function preEnter(id, c, want, seconds) {
      const el = document.createElement('div'); el.className = 'vn-ch ' + (c.shot || 'medium'); el.dataset.id = id; preBox.appendChild(el);
      const back = goingOut(id);
      if (back && back.fade > 0.05) { const sp = revive(back, el, true); sp.want = want; kick(); return; }   // (still in sight on the way out: they come back)
      if (back) drop(back.el);
      const sp = { order: ++orderN, el, id, p: null, d: null, look: '', want, a: 0, shown: true, entering: { plan: true, seconds }, leaving: null, arrived: 0, fade: 1, quake: 0, pre: true };
      sprites.set(el, sp);
      const d = JSON.parse(JSON.stringify(c.data)); sp.d = d; sp.look = lookKey(d);
      sp.p = crowd.add(d, { x: 0, z: -40, facing: 0, action: 'walk' });
      kick();
    }
    function planPath(sp) {   /* from beside the picture, a little behind the arc, to a step behind their place */
      const E = sp.entering; E.plan = false;
      sp.a = angleOf(sp); const s = spotAt(sp.a), A = { x: s.x + s.ux * APP, z: s.z + s.uz * APP };
      const side = s.x < -0.05 ? -1 : s.x > 0.05 ? 1 : sp.want < 50 ? -1 : sp.want > 50 ? 1 : (sp.order % 2 ? 1 : -1);
      const z0 = Math.min(A.z, ARC.cz - ARC.r) - 0.6;
      const tanW = Math.tan(camera.fov * Math.PI / 360) * camera.aspect, dist = Math.max(1, camera.position.z - z0);
      const x0 = Math.max(-EDGE, Math.min(EDGE, camera.position.x + side * (dist * tanW + 0.9)));
      E.path = dubins(x0, z0, side < 0 ? 0 : Math.PI, A.x, A.z, Math.atan2(-s.uz, -s.ux), RHO); E.s = 0;
      sp.p.x = x0; sp.p.z = z0; sp.p.facing = sp.goal = side < 0 ? 90 : -90;
      /* in time for their line: a brisker walk for a short line before it (up to 1.6 times as fast) */
      sp.p.speed = 1;
      const v1 = strideSpeed(sp), need = (E.path.len + APP) / Math.max(1.2, (E.seconds || 3) * 0.9);
      sp.p.speed = Math.max(0.9, Math.min(1.6, need / v1));
    }
    function dismiss(sp) {   /* came on early for a line that is not coming after all (a jump, or back) */
      const E = sp.entering;
      if (E && (E.plan || (E.path && E.s < 1.0))) { drop(sp.el); return; }   // still off the picture: just gone
      sp.pre = true; leave(sp);
    }
    function preWanted(L) {   /* who the next line brings on, if it comes straight after this one: id → {c, want} */
      const out = new Map();
      if (REDUCED || script.preEnter3d === false || !vn || !vn.peek || (L && L.insert)) return out;
      const nx = vn.peek(); if (!nx || nx.line.insert) return out;
      const nbg = (script.backgrounds && script.backgrounds[nx.scene.bg]) || (VN.background && VN.background(nx.scene.bg));
      if (nbg && bgHtml != null && nbg !== bgHtml) return out;   // a new place: they will be standing there already
      const cues = new Set([...String((L && L.say) || '').matchAll(/\{(?:enter|spot):([\w-]+)/g)].map(m => m[1]));   // brought on by this line's own cues: as they are said
      const here = new Set([...sprites.values()].filter(q => q.p && !q.leaving && (q.pre || !q.shown || !q.el.classList.contains('out'))).map(q => q.id));   // (one just put on is 'out' for a moment)
      const groups = { left: [], center: [], right: [] };
      for (const [id, c] of nx.scene) (groups[c.at] || groups.center).push(id);
      const AT = { left: 22, center: 50, right: 78 };
      for (const [at, ids] of Object.entries(groups)) ids.forEach((id, k) => {
        if (here.has(id) && ![...sprites.values()].some(q => q.pre && q.id === id && !q.leaving)) return;
        /* put out on this line but back on the next (the lines skipped through, or back): not a second figure walking in;
           the one going out turns round when their line comes (revive) */
        if ([...sprites.values()].some(q => q.id === id && q.p && !q.pre && q.shown && !q.leaving && q.el.classList.contains('out'))) return;
        if (cues.has(id) || !cast[id]) return;
        out.set(id, { c: (nx.scene.rest && nx.scene.rest.get(id)) || nx.scene.get(id), want: AT[at] + (k - (ids.length - 1) / 2) * 13 });
      });
      return out;
    }
    function earlyComers(L) {
      const want = preWanted(L), talking = vn && vn.talking;
      for (const q of [...sprites.values()]) if (q.pre && !q.leaving && !want.has(q.id)) dismiss(q);
      for (const [id, o] of want) {
        const have = [...sprites.values()].find(q => q.pre && q.id === id && !q.leaving);
        if (have) { have.want = o.want; continue; }
        preEnter(id, o.c, o.want, talking ? talking.seconds : 3);
      }
    }
    /* seen walking in: on the last part of the way (the others look at them, the camera turns to them a little) */
    const arriving = q => !!q.entering && !q.entering.plan && !q.entering.vanish && !(q.entering.path && q.entering.path.len - q.entering.s > 1.6);

    /* ── the camera: everyone in a medium shot from in front of the arc, turning a little toward the speaker (and to
       anyone walking in); a close-up line pushes in a little, a full-shot line opens out a little ── */
    const cam = { pan: 0, fov: 42, ok: false, aim: null };
    /* the camera aims at the middle of everyone: a (see-through) polygon through the tips of their breastbones, and its
       centroid. Someone walking in or out has one too, drawn toward the camera the further they are from the semicircle.
       view3d.polygon: true (or ?vn3d-polygon in the address) shows it. On a call the camera leans a little toward the
       speaker, so the speaker's place shows its depth past the seam. */
    const polyGeo = new THREE.BufferGeometry(), poly = new THREE.Mesh(polyGeo, new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.28, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
    poly.visible = !!((script.view3d && script.view3d.polygon) || (global.location && /[?&]vn3d-polygon\b/.test(global.location.search))); poly.renderOrder = 20; poly.frustumCulled = false; scene.add(poly);
    /* debugging, like the polygon: the semicircle on the floor (the whole circle faint, its front half solid, the stretch
       people use bright, its centre and the camera marked), and where each person is meant to stand on it (a ring, in
       their colour, with a line from where they are now). view3d.arc: true, ?vn3d-arc in the address, or the 🎥 panel. */
    const arcDbg = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false }));
    arcDbg.visible = !!((script.view3d && script.view3d.arc) || (global.location && /[?&]vn3d-arc\b/.test(global.location.search))); arcDbg.renderOrder = 21; arcDbg.frustumCulled = false; scene.add(arcDbg);
    const DBG_COLS = [0xe11d48, 0x10b981, 0xf59e0b, 0x8b5cf6, 0x0ea5e9, 0xec4899, 0x84cc16];
    function drawArc() {
      if (!arcDbg.visible) return;
      const P = [], C = [], Y = 0.015, col = c => { const r = (c >> 16 & 255) / 255, g = (c >> 8 & 255) / 255, b = (c & 255) / 255; return [r, g, b]; };
      const seg = (a, b, c) => { P.push(a[0], Y, a[1], b[0], Y, b[1]); const k = col(c); C.push(...k, ...k); };
      const ring = (x, z, r, c, n) => { n = n || 24; for (let i = 0; i < n; i++) { const t0 = i / n * 2 * Math.PI, t1 = (i + 1) / n * 2 * Math.PI; seg([x + r * Math.cos(t0), z + r * Math.sin(t0)], [x + r * Math.cos(t1), z + r * Math.sin(t1)], c); } };
      const at = a => [ARC.r * Math.sin(a), ARC.cz - ARC.r * Math.cos(a)];
      let lo = 0, hi = 0; for (const sp of sprites.values()) if (onArc(sp) && isFinite(sp.ang)) { lo = Math.min(lo, sp.ang); hi = Math.max(hi, sp.ang); }
      for (let i = 0; i < 96; i++) {   // the circle: faint behind the centre, solid in front, bright where people stand
        const a0 = (i / 96 - 0.5) * 2 * Math.PI, a1 = ((i + 1) / 96 - 0.5) * 2 * Math.PI, m = (a0 + a1) / 2;
        if (Math.abs(m) > Math.PI / 2 && i % 2) continue;
        seg(at(a0), at(a1), Math.abs(m) > Math.PI / 2 ? 0x94a3b8 : m >= lo - 0.02 && m <= hi + 0.02 ? 0x2563eb : 0x60a5fa);
      }
      for (const a of [-MAXA, MAXA]) seg(at(a), [ARC.r * 0.9 * Math.sin(a), ARC.cz - ARC.r * 0.9 * Math.cos(a)], 0x2563eb);   // (the ±70° limit)
      seg([-0.15, ARC.cz], [0.15, ARC.cz], 0x334155); seg([0, ARC.cz - 0.15], [0, ARC.cz + 0.15], 0x334155);   // the centre
      ring(camera.position.x, camera.position.z, 0.12, 0x334155, 12);   // the camera, on the floor under it
      let i = 0;
      for (const sp of sprites.values()) {
        if (!sp.p || (sp.leaving && sp.leaving.done)) continue;
        const c = DBG_COLS[i++ % DBG_COLS.length];
        if (onArc(sp) || isFinite(sp.want)) { const s = spotAt(angleOf(sp)); ring(s.x, s.z, 0.2, c); ring(s.x, s.z, 0.04, c, 8); seg([s.x, s.z], [sp.p.x, sp.p.z], c); }
        ring(sp.p.x, sp.p.z, 0.08, c, 10);   // where they are now
      }
      const g = arcDbg.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    }
    const chestOf = sp => { const P = sp.p && sp.p.placed, g = P && P.g && P.g.pts; return g && g.sternum ? HCT.toWorld(P, g.sternum) : null; };
    /* everyone in the scene has a corner, walking in and out too; but it is drawn toward the camera (its x and z, at
       the chest's height) by how far they are from the semicircle's centre: its weight is the radius over that distance,
       so full on the semicircle and less the further out they are (radius / distance); nearer the centre than the
       semicircle it stays full, never more */
    function cornerWeight(sp) { const d = Math.hypot(sp.p.x, sp.p.z - ARC.cz); return d <= ARC.r ? 1 : ARC.r / d; }
    function centroid() {
      const V = [];
      for (const sp of sprites.values()) {
        if (!sp.p || (sp.leaving && sp.leaving.done)) continue;
        const c = chestOf(sp); if (!c) continue;
        const w = sp.entering || sp.leaving ? cornerWeight(sp) : 1, A = [camera.position.x, c[1], camera.position.z];
        V.push([A[0] + (c[0] - A[0]) * w, c[1], A[2] + (c[2] - A[2]) * w]);
      }
      if (!V.length) { poly.geometry.setDrawRange(0, 0); return null; }
      const mx = V.reduce((t, v) => t + v[0], 0) / V.length, mz = V.reduce((t, v) => t + v[2], 0) / V.length;
      V.sort((a, b) => Math.atan2(a[0] - mx, a[2] - mz) - Math.atan2(b[0] - mx, b[2] - mz));   // round the middle, in order
      const mean = [0, 1, 2].map(k => V.reduce((t, v) => t + v[k], 0) / V.length), tri = [];
      let A = 0; const C = [0, 0, 0];
      for (let i = 1; i < V.length - 1; i++) {   // a fan from the first corner; each triangle weighs by its area
        const a = V[0], b = V[i], c = V[i + 1], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const ar = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
        A += ar; for (let k = 0; k < 3; k++) C[k] += ar * (a[k] + b[k] + c[k]) / 3; tri.push(...a, ...b, ...c);
      }
      if (poly.visible) {
        if (V.length === 2) { const [a, b] = V; tri.push(...a, ...b, b[0], b[1] + 0.06, b[2], ...a, b[0], b[1] + 0.06, b[2], a[0], a[1] + 0.06, a[2]); }   // (two: a thin band between them)
        polyGeo.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3)); polyGeo.setDrawRange(0, tri.length / 3);
      }
      return A > 1e-4 ? C.map(v => v / A) : mean;
    }
    function boxNDC() {   /* the top of the text box, in the picture's −1…1: people stand just behind it */
      if (!boxEl || !stageEl) return -0.4;
      const s = stageEl.getBoundingClientRect(), b = boxEl.getBoundingClientRect(); if (!s.height || !b.height) return -0.4;
      return 1 - 2 * Math.min(0.9, (b.top - s.top) / s.height + 0.03);
    }
    function camGoal(now) {
      const spk = speakerOf(), comer = onStage().find(q => arriving(q) || (q.arrived && now - q.arrived < 900)), shot = spk ? shotOf(spk) : 'medium';
      const look = q => Math.atan2(q.p.x - camera.position.x, camera.position.z - q.p.z);
      return { pan: 0, fov: camSet.fov + (shot === 'closeup' ? -3 : shot === 'full' ? 3 : 0) };
    }
    /* the camera looks at the middle of the arc from a little above (PITCH0 + view3d's pitch), as far back as it must
       be for everyone on stage to be in the picture; the waist of whoever stands in the middle is at the top of the
       text box. The speaker pan turns it where it stands. */
    const PITCH0 = 11;
    let backNow = 0;
    function placeCamera(dt) {
      const V = view(); camera.fov = cam.fov; camera.updateProjectionMatrix();
      const tanH = Math.tan(cam.fov * Math.PI / 360), tanW = tanH * camera.aspect * 0.95, mid = ARC.cz - ARC.r;
      const pi = (PITCH0 + V.pitch + drag.pitch) * Math.PI / 180, yo = (V.yaw + drag.yaw) * Math.PI / 180;
      /* how far back: everyone (and an arm's length either side) inside the picture's width */
      let need = ARC.back + ARC.r;
      for (const sp of sprites.values()) if (sp.p && !sp.leaving && (!sp.entering || sp.pre || sp.early)) { const sx = spotAt(angleOf(sp)); need = Math.max(need, (Math.abs(sx.x) + 0.45) / tanW + (sx.z - mid)); }
      const goal = need / Math.max(0.2, camSet.zoom);   // zoom: nearer (> 1) or further (< 1) than everyone just fitting
      backNow = backNow && !snapCam ? backNow + (goal - backNow) * lag(dt || 1) : goal;
      const d0 = backNow / Math.cos(pi), h = d0 * Math.cos(pi), fx = -Math.sin(yo), fz = -Math.cos(yo), c = Math.cos(cam.pan), sn = Math.sin(cam.pan), low = boxNDC();
      const put = py => {   // the point looked at is py high over the middle of the arc; the pan turns the camera where it stands
        camera.position.set(Math.sin(yo) * h, py + d0 * Math.sin(pi), mid + Math.cos(yo) * h);
        camera.lookAt(camera.position.x + (fx * c - fz * sn) * h, py, camera.position.z + (fz * c + fx * sn) * h); camera.updateMatrixWorld();
      };
      /* the height that puts everyone's waist (their own, a hand over the hips; on average) at the top of the text box */
      const waists = [];
      for (const sp of sprites.values()) { const P = sp.p && !sp.leaving && sp.p.placed, g = P && P.g && P.g.pts; if (g && g.pelvis) { const w = HCT.toWorld(P, g.pelvis); waists.push([w[0], w[1] + 0.1, w[2]]); } }
      if (!waists.length) waists.push([0, 0.9, mid]);
      let lo = -1, hi = 4;
      for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; put(m); let ny = 0; for (const w of waists) ny += v3.set(w[0], w[1], w[2]).project(camera).y; if (ny / waists.length > low) lo = m; else hi = m; }
      put((lo + hi) / 2);
      /* then lower by their heads (on average): crown to neck, and a head again (crown to chin), looking up a little more to keep the
         waists where they were */
      let hs = 0, hn = 0;
      for (const sp of sprites.values()) { const P = sp.p && !sp.leaving && sp.p.placed, g = P && P.g && P.g.pts; if (g && g.crown && g.neck && g.head) { const cr = HCT.toWorld(P, g.crown)[1]; hs += cr - HCT.toWorld(P, g.neck)[1] + 2 * (cr - HCT.toWorld(P, g.head)[1]); hn++; } }
      const drop = hn ? hs / hn : 0.6, cx = camera.position.x, cy = camera.position.y - drop, cz = camera.position.z;
      const tx = cx + (fx * c - fz * sn) * h, tz = cz + (fz * c + fx * sn) * h;
      const aim = ty => { camera.position.set(cx, cy, cz); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld(); };
      lo = -2; hi = 4;
      for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; aim(m); let ny = 0; for (const w of waists) ny += v3.set(w[0], w[1], w[2]).project(camera).y; if (ny / waists.length > low) lo = m; else hi = m; }
      aim((lo + hi) / 2);
      /* then raised or lowered by the height setting, and turned to the polygon's centroid, which stays as high in the
         picture as it was */
      const T = cam.aim; let ny = 0;
      if (T) { v3.set(T[0], T[1], T[2]).project(camera); ny = Math.max(-0.9, Math.min(0.9, v3.y)); }
      if (camSet.height) { camera.position.y += camSet.height; camera.updateMatrixWorld(); }
      if (T) { camera.lookAt(T[0], T[1] + camSet.aimY, T[2]); camera.rotateX(-Math.atan(ny * tanH)); camera.updateMatrixWorld(); }   // (aimY: the point aimed at, raised or lowered)
    }

    /* ── fading: a fading person is drawn on their own, into a canvas of their own over the picture, at their opacity ── */
    const ghosts = [];
    function ghostCanvas(i) {
      if (!ghosts[i]) { const c = document.createElement('canvas'); c.className = 'vn3-ghost'; layer.appendChild(c); ghosts[i] = { c, ctx: c.getContext('2d') }; }
      return ghosts[i];
    }

    function kick() { if (!raf && !dead) raf = requestAnimationFrame(frame); }
    let lastT = 0;
    const v3 = new THREE.Vector3();
    /* wholly outside what the camera sees: a ball round the figure (1.1 m across the middle, from the feet to over the head) */
    const frustum = new THREE.Frustum(), projM = new THREE.Matrix4(), ball = new THREE.Sphere();
    function offCamera(sp) {
      camera.updateMatrixWorld(); projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(projM);
      ball.center.set(sp.p.x, 0.9 + (sp.p.y || 0), sp.p.z); ball.radius = 1.1;
      return !frustum.intersectsSphere(ball);
    }
    function frame(now) {
      raf = 0; if (dead || !stageEl) return;
      const dt = Math.min(0.1, lastT ? (now - lastT) / 1000 : 0.016); lastT = now;
      let busy = false;
      const w = layer.clientWidth || 1, h = layer.clientHeight || 1;
      if (canvas.width !== Math.round(w * DPR()) || canvas.height !== Math.round(h * DPR())) renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const hide = inserting(), fadeStep = dt / 1.1;
      slots(); arrange(); gestures(now);
      for (const sp of [...sprites.values()]) {
        if (!sp.p) continue;
        const out = !sp.pre && sp.el.classList.contains('out');
        if (!out && sp.leaving && !sp.leaving.done && !sp.removeWanted && !sp.pre) revive(sp, sp.el, false);   // (put back on while still going out)
        if (!out) sp.shown = true; else if (sp.shown && !sp.leaving) leave(sp);
        let base = null;
        if (sp.entering && sp.entering.plan) planPath(sp);
        if (sp.entering && sp.entering.vanish) {   // their line came first: fade out where they are, then in the old way
          sp.fade = Math.max(0, sp.fade - dt / 0.35);
          if (sp.fade <= 0) { sp.entering = { start: true }; sp.p.speed = 1; }
        }
        if (sp.entering && sp.entering.path) {   // along the way from off the picture
          const E = sp.entering, step = strideSpeed(sp) * dt, nx = along(E.path, Math.min(E.path.len, E.s + step));
          if (hide) { E.s = E.path.len; E.path = null; }
          else if (blocked(sp, nx.x, nx.z, sp.p.x, sp.p.z)) { if (!E.wait) { E.wait = true; sp.p.set({ action: standAction(sp) }); } }
          else {
            if (E.wait) { E.wait = false; sp.p.set({ action: 'walk' }); }
            E.s += step; sp.p.x = nx.x; sp.p.z = nx.z; sp.p.facing = sp.goal = Math.atan2(Math.cos(nx.f), Math.sin(nx.f)) * 180 / Math.PI;
            if (E.s >= E.path.len) E.path = null;   // then straight in, as below
          }
          busy = true; continue;
        }
        if (sp.entering && sp.entering.start) {   // behind their place, along its line from the arc's centre
          sp.entering.start = false; sp.a = angleOf(sp); const s0 = spotAt(sp.a);
          sp.p.x = s0.x + s0.ux * OUT; sp.p.z = s0.z + s0.uz * OUT; sp.p.set({ action: 'walk' });
          sp.p.facing = sp.goal = Math.atan2(-s0.ux, -s0.uz) * 180 / Math.PI;
        }
        if (sp.entering) {   // walking in, straight to their place, facing the way they walk, a stride's length a step
          sp.a = angleOf(sp); const s = spotAt(sp.a), dx = s.x - sp.p.x, dz = s.z - sp.p.z, left = Math.hypot(dx, dz), step = strideSpeed(sp) * dt;
          sp.fade = Math.min(1, sp.fade + fadeStep);
          /* they stop as their legs pass each other (feet together), on their place or a hand's breadth from it */
          const stop = hide || left < 0.02 || (left < 0.16 && Math.abs(gaitSin(sp, now)) < 0.2);
          const k = Math.min(step, left) / (left || 1), E = sp.entering;
          if (stop) { sp.p.x = sp.px = s.x; sp.p.z = sp.pz = s.z; sp.entering = null; sp.arrived = now; sp.fade = 1; sp.p.speed = 1; sp.p.set({ action: standAction(sp) }); sp.hd = sp.tw = 0; }
          else if (blocked(sp, sp.p.x + dx * k, sp.p.z + dz * k, sp.p.x, sp.p.z)) {   // someone in the way: stand and wait
            if (!E.wait) { E.wait = true; sp.p.set({ action: standAction(sp) }); }
          } else {
            if (E.wait) { E.wait = false; sp.p.set({ action: 'walk' }); }
            sp.p.x += dx * k; sp.p.z += dz * k; sp.p.facing = sp.goal = Math.atan2(dx, dz) * 180 / Math.PI;
          }
          busy = true;
        } else if (sp.leaving) {
          const L = sp.leaving;
          if (!L.done) {   // turn their back, then walk out along their line, fading
            const df = wrap(L.face - sp.p.facing);
            if (!L.walking && Math.abs(df) > 3) sp.p.facing += df * Math.min(1, dt * 7);
            else {
              if (!L.walking) { L.walking = true; sp.p.facing = L.face; sp.hd = sp.tw = 0; sp.feet = sp.shuffle = null; sp.p.set({ action: 'walk' }); }
              const step = strideSpeed(sp) * dt;
              if (L.s < L.path.len) { const nx = along(L.path, Math.min(L.path.len, L.s + step)); sp.p.x = nx.x; sp.p.z = nx.z; sp.p.facing = Math.atan2(Math.cos(nx.f), Math.sin(nx.f)) * 180 / Math.PI; L.f = nx.f; }
              else { sp.p.x += Math.cos(L.f) * step; sp.p.z += Math.sin(L.f) * step; }   // past the path's end: on the same way, until out of the picture
              L.s += step;
              if (L.fast) sp.fade = Math.max(0, sp.fade - dt / 0.5);   // skipped through: fading out as they go
              /* gone once they are wholly out of the picture (a ball round the whole figure outside the camera's view), and
                 only after the path, so they never vanish in sight; a long way past it, gone anyway */
              if ((L.s >= L.path.len && offCamera(sp)) || L.s > L.path.len + 14 || sp.fade <= 0 || hide) L.done = true;
            }
            busy = true;
          }
          if (L.done && sp.pre) { drop(sp.el); continue; }
          if (L.done && sp.removeWanted) { Element.prototype.remove.call(sp.el); continue; }
        } else {
          /* standing in their place: glide round the arc if it changed, and turn to whoever they look at */
          /* standing on the semicircle: sidestep to their place if it moved, and turn to whoever they look at */
          sp.a = angleOf(sp); base = spotAt(sp.a);
          if (sp.push && now < sp.push.until) base = { x: base.x + sp.push.x, z: base.z + sp.push.z, ux: base.ux, uz: base.uz }; else sp.push = null;   // out of a gesture's way
          if (sp.push) busy = true;
          if (sp.px == null) { sp.px = base.x; sp.pz = base.z; }
          const snap = sp.snapUntil && now < sp.snapUntil;
          if (snap) { sp.px = base.x; sp.pz = base.z; sp.side = null; busy = true; }
          else if (!sp.shuffle && sideStep(sp, dt, base, !!sp.push)) busy = true;
          sp.p.x = sp.px; sp.p.z = sp.pz;
          sp.goal = turnOf(sp, now);
          if (snap) { sp.p.facing = sp.goal; sp.hd = sp.tw = 0; sp.shuffle = sp.feet = null; }
          else if (turnStep(sp, dt, now)) busy = true;
        }
        if (sp.g3 && !settled3d(sp)) busy = true;   // its 3D pose still easing to the new one (glide3d)
        /* a shout: a jolt that dies away (house-vn.js shakes the speaker's picture: class quake) */
        if (sp.quake) { const t = (now - sp.quake) / 1000; if (t < 1) { sp.p.x += 0.035 * Math.exp(-t * 4) * Math.sin(t * 55); busy = true; } else sp.quake = 0; }
      }
      /* the camera turns to its goal */
      const g = camGoal(now), k = cam.ok && !snapCam ? lag(dt) : 1;
      for (const key of ['pan', 'fov']) { const d0 = g[key] - cam[key]; if (Math.abs(d0) > 1e-4) { cam[key] += d0 * k; busy = true; } else cam[key] = g[key]; }
      /* where it aims: the centroid (on a call, a third of the way to the speaker), followed smoothly */
      let goalAim = centroid(); drawArc();
      const spkNow = speakerOf();
      if (goalAim && splitInfo && spkNow) { const c = chestOf(spkNow); if (c) goalAim = goalAim.map((v, i) => v + (c[i] - v) * 0.35); }
      if (goalAim) {
        if (!cam.aim || snapCam || !cam.ok) cam.aim = goalAim.slice();
        else { let moved = false; for (let i = 0; i < 3; i++) { const d0 = goalAim[i] - cam.aim[i]; if (Math.abs(d0) > 1e-4) { cam.aim[i] += d0 * k; moved = true; } else cam.aim[i] = goalAim[i]; } if (moved) busy = true; }
      }
      cam.ok = true;
      placeCamera(dt); snapCam = false;
      if (splitInfo) seamPlanes();
      /* the people fading in or out, each on their own over the picture; then everyone else with the room */
      const fading = hide ? [] : [...sprites.values()].filter(sp => sp.p && sp.fade < 0.999 && !(sp.leaving && sp.leaving.done));
      const all = [...sprites.values()].filter(sp => sp.p);
      const bg = scene.background, polyShown = poly.visible, arcShown = arcDbg.visible;
      fading.forEach((sp, i) => {
        const G = ghostCanvas(i);
        for (const q of all) q.p.visible = q === sp;
        if (stageGroup) stageGroup.visible = false; scene.background = null; poly.visible = false; arcDbg.visible = false;
        if (splitInfo) renderer.clippingPlanes = [splitInfo.planeA.distanceToPoint(new THREE.Vector3(sp.p.x, 1, sp.p.z)) >= 0 ? splitInfo.planeA : splitInfo.planeB];   // (on a call: on their own side of the seam)
        crowd.update(camera, now / 1000); renderer.render(scene, camera); renderer.clippingPlanes = [];
        if (G.c.width !== canvas.width || G.c.height !== canvas.height) { G.c.width = canvas.width; G.c.height = canvas.height; }
        G.ctx.clearRect(0, 0, G.c.width, G.c.height); G.ctx.drawImage(canvas, 0, 0);
        G.c.style.opacity = (sp.fade * sp.fade * (3 - 2 * sp.fade)).toFixed(3); G.c.style.display = '';
      });
      for (let i = fading.length; i < ghosts.length; i++) ghosts[i].c.style.display = 'none';
      for (const q of all) q.p.visible = !hide && !fading.includes(q) && !(q.leaving && q.leaving.done);
      if (stageGroup) stageGroup.visible = true; scene.background = bg; poly.visible = polyShown; arcDbg.visible = arcShown;
      crowd.update(camera, now / 1000);
      if (splitInfo) {   /* a call: each place drawn on its own side of the seam (a plane through x = 0), with its own light */
        const S = splitInfo; renderer.autoClear = false; renderer.clear();
        for (const [g, other, spec, plane] of [[S.gA, S.gB, S.specA, S.planeA], [S.gB, S.gA, S.specB, S.planeB]]) {
          g.visible = true; other.visible = false; light(spec, S.evening); renderer.clippingPlanes = [plane]; renderer.clearDepth(); renderer.render(scene, camera);
        }
        renderer.clippingPlanes = []; S.gA.visible = S.gB.visible = true; renderer.autoClear = true;
        seamAt(w, h);
      } else { renderer.render(scene, camera); seam.style.display = 'none'; }
      /* the thinker's head, for the thought bubble */
      for (const sp of sprites.values()) {
        const P = sp.p && sp.p.placed, pts = P && P.g && P.g.pts;
        if (pts && pts.crown) {
          const c = HCT.toWorld(P, pts.crown); v3.set(c[0], c[1], c[2]).project(camera); sp.head = { x: (v3.x + 1) / 2 * w, y: (1 - v3.y) / 2 * h };
          if (pts.neck) { const n = HCT.toWorld(P, pts.neck); v3.set(n[0], n[1], n[2]).project(camera); const ny = (1 - v3.y) / 2 * h, r = Math.max(4, (ny - sp.head.y) / 2); sp.headBox = { left: sp.head.x - r, right: sp.head.x + r, top: sp.head.y, bottom: ny }; }
        }
      }
      think();
      if (crowd.stats().pending > 0 && pendingTries++ < 600) busy = true; else if (!busy) pendingTries = 0;
      if (stageKit && stageKit.loading > 0) busy = true;
      if (busy) kick();
    }
    global.addEventListener('house-items-ready', () => kick());

    /* ── the 3D stages ── */
    let stageGroup = null, stageId = null, stageKit = null, bgHtml = null, splitInfo = null;
    /* a call (two places side by side, house-vn-stages / vn-adapter's split backdrops): both stages, one each side of x = 0,
       each showing its middle (3 m along); drawn clipped by the seam, the white line (with 📞) where the plane is seen */
    const SPLIT = 3;
    const seam = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); seam.setAttribute('class', 'vn3-seam'); seam.setAttribute('aria-hidden', 'true'); seam.style.display = 'none'; layer.appendChild(seam);
    /* the seam is where x = 0 is seen at the arc's depth; each place is clipped by the plane through the camera and that
       line, so nothing of one place (however near or far) shows past the seam into the other */
    const seamPts = () => { const mid = ARC.cz - ARC.r; return [new THREE.Vector3(0, 0, mid), new THREE.Vector3(0, 3, mid - 1.5)]; };
    function seamPlanes() {
      const S = splitInfo, [P1, P2] = seamPts(), C = camera.position.clone();
      S.planeA.setFromCoplanarPoints(C, P1, P2);
      if (S.planeA.distanceToPoint(new THREE.Vector3(C.x - 5, 1, ARC.cz - ARC.r)) < 0) S.planeA.negate();
      S.planeB.copy(S.planeA).negate();
    }
    function seamAt(w, h) {
      const pr = (x, y, z) => { v3.set(x, y, z).project(camera); return [(v3.x + 1) / 2 * w, (1 - v3.y) / 2 * h]; };
      const [Q1, Q2] = seamPts(), a = pr(Q1.x, Q1.y, Q1.z), b = pr(Q2.x, Q2.y, Q2.z);
      const dy = b[1] - a[1] || 1e-6, xAt = y => a[0] + (b[0] - a[0]) * (y - a[1]) / dy, sw = Math.max(3, w * 0.005), r = w * 0.022, cy = h * 0.08;
      seam.setAttribute('viewBox', `0 0 ${w} ${h}`);
      seam.innerHTML = `<path d="M${xAt(-10).toFixed(1)},-10L${xAt(h + 10).toFixed(1)},${h + 10}" stroke="#fff" stroke-width="${sw.toFixed(1)}"/>`
        + `<circle cx="${xAt(cy).toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="#fff"/><text x="${xAt(cy).toFixed(1)}" y="${(cy + r * 0.38).toFixed(1)}" text-anchor="middle" font-size="${(r * 1.1).toFixed(1)}">📞</text>`;
      seam.style.display = '';
    }
    function light(spec, evening) {   /* the stage's own light (a dim room), and dimmer and bluer in the evening */
      const Lt = (spec && spec.light) || {}, ev = evening ? 0.62 : 1;
      hemi.intensity = (Lt.hemi != null ? Lt.hemi : 2.3) * ev; sun.intensity = (Lt.sun != null ? Lt.sun : 1.4) * ev;
      hemi.color.set(evening ? '#c8d0ff' : (Lt.color || '#ffffff'));
    }
    const skyOf = (spec, evening) => { const sky = new THREE.Color((spec && spec.sky) || '#cccccc'); if (evening) sky.lerp(new THREE.Color('#1a2550'), 0.45); return sky; };
    const STAGES = (global.HouseVN3D && global.HouseVN3D.STAGES) || {};
    const innerSet = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML').set;
    /* which 3D stage a backdrop is: script.stages3d names one for a backdrop of the script's own ({ bgName: 'kitchen' } or
       { bgName: { id: 'kitchen', evening: true } }); a built-in backdrop (cafe, classroom, park) is its own */
    function stageFor(html) {
      if (script.stage3d === false) return null;
      const own = script.backgrounds && Object.keys(script.backgrounds).find(k => script.backgrounds[k] === html), m = own && script.stages3d && script.stages3d[own];
      const o = m ? (typeof m === 'string' ? { id: m } : m) : null;
      if (o && o.split && STAGES[o.split[0]] && STAGES[o.split[1]]) return { key: 'split:' + o.split.join('|') + (o.evening ? '!' : ''), split: o.split, evening: !!o.evening };
      if (o && STAGES[o.id]) return { key: o.id + (o.evening ? '!' : ''), id: o.id, evening: !!o.evening };
      const b = Object.keys(STAGES).find(k => VN.background && VN.background(k) === html);
      return b ? { key: b, id: b, evening: false } : null;
    }
    function setBackdrop(bgEl, html) {
      const want = stageFor(html), id = want ? want.key : null;
      if (html !== bgHtml) { if (bgHtml != null && !creating) bgCut = true; bgHtml = html; }
      if (id !== stageId) {
        if (stageGroup) { scene.remove(stageGroup); stageKit.dispose(stageGroup); stageGroup = null; }
        stageId = id; splitInfo = null;
        if (id && want.split) {
          stageKit = Kit(THREE); stageGroup = new THREE.Group();
          const make = (sid, dx) => { const spec = STAGES[sid](THREE, stageKit, { evening: want.evening }), g = new THREE.Group(); g.add(spec.group); g.position.x = dx;
            const sky = new THREE.Mesh(new THREE.PlaneGeometry(600, 300), new THREE.MeshBasicMaterial({ color: skyOf(spec, want.evening) })); sky.position.set(-dx, 40, -90); g.add(sky);   // its sky, behind everything
            stageGroup.add(g); return [g, spec]; };
          const [gA, specA] = make(want.split[0], -SPLIT), [gB, specB] = make(want.split[1], SPLIT);
          splitInfo = { gA, gB, specA, specB, evening: want.evening, planeA: new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0), planeB: new THREE.Plane(new THREE.Vector3(1, 0, 0), 0) };
          scene.add(stageGroup); scene.background = null;
        } else if (id) {
          stageKit = Kit(THREE); const spec = STAGES[want.id](THREE, stageKit, { evening: want.evening }); stageGroup = spec.group; scene.add(stageGroup);
          /* the light: the stage's own (a dim room), and dimmer and bluer in the evening */
          const Lt = spec.light || {}, ev = want.evening ? 0.62 : 1;
          hemi.intensity = (Lt.hemi != null ? Lt.hemi : 2.3) * ev; sun.intensity = (Lt.sun != null ? Lt.sun : 1.4) * ev;
          hemi.color.set(want.evening ? '#c8d0ff' : (Lt.color || '#ffffff'));
          const sky = new THREE.Color(spec.sky || '#cccccc'); if (want.evening) sky.lerp(new THREE.Color('#1a2550'), 0.45);
          scene.background = sky;
        } else { scene.background = null; hemi.intensity = 2.3; sun.intensity = 1.4; hemi.color.set('#ffffff'); }
      }
      innerSet.call(bgEl, id ? '' : html);
      kick();
    }

    /* ── thought bubbles, with the people the thought is about in 2D ── */
    let bubble = null, dots = null, bubbleLine = null, lineNow = null, vocative = null;
    const PRON = { me: /\b(I|I'm|I've|I'll|me|my|we|we're|us|our)\b/i, them: /\b(he|she|they|him|her|them|his|hers|their)\b/i };
    const userOnLine = script.onLine;
    /* who the line calls by name (the vocative): a cast member's name (or its first word) followed by a comma, an
       exclamation or question mark, a colon, a semicolon or a dash, or after a comma at the end of a sentence
       ("Good morning, Ben!", "Tom, look", "Thanks, Ana.") — not the speaker's own */
    const reEsc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    function vocativeOf(L) {
      if (!L || !L.who || !L.say) return null;
      const text = String(L.say).replace(/\{[^}]*\}/g, '').replace(/\[([^\]\/]+)\/\w+\]/g, '$1');
      for (const [id, c] of Object.entries(cast)) {
        if (id === L.who || !c) continue;
        const names = [...new Set([c.name, c.name && String(c.name).split(/\s+/)[0], id].filter(n => n && String(n).length > 1))];
        for (const n of names) {
          const N = reEsc(String(n));
          if (new RegExp(`(^|[^\\p{L}])${N}\\s*[,!?;:…—–]`, 'iu').test(text) || new RegExp(`,\\s*${N}\\s*[.]`, 'iu').test(text)) return id;
        }
      }
      return null;
    }
    script.onLine = (i, L) => {
      lineNow = L; vocative = vocativeOf(L);
      const startOfScene = prevInsert || bgCut;
      cutLine = !!(L && L.insert) || bgCut; prevInsert = !!(L && L.insert); bgCut = false;
      if (startOfScene || cutLine) { snapCam = true; for (const q of sprites.values()) if (q.p && !q.leaving) q.snapUntil = performance.now() + 500; }
      for (const q of sprites.values()) if (q.leaving && !q.leaving.done) q.leaving.fast = true;   // still on the way out: fade from here
      try { earlyComers(L); } catch (e) { console.error(e); }
      kick(); if (typeof userOnLine === 'function') return userOnLine(i, L); };
    function bubbleCast(thinker, text) {
      const L = lineNow, out = [], seen = new Set();
      const put = (id, extra) => { if (!cast[id] || seen.has(id)) return; seen.add(id); out.push({ id, extra: extra || {} }); };
      if (L && Array.isArray(L.bubble)) { for (const b of L.bubble) typeof b === 'string' ? put(b) : b && put(b.who, b); return out; }
      const on = onStage().map(q => q.id), name = id => (cast[id].name || id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      for (const id of Object.keys(cast)) if (id !== thinker && new RegExp('\\b' + name(id) + '\\b', 'i').test(text) && (on.includes(id) || !Object.keys(cast).some(o => o !== id && cast[o].name === cast[id].name && on.includes(o)))) put(id);
      if (PRON.me.test(text) || new RegExp('\\b' + name(thinker) + '\\b', 'i').test(text)) put(thinker);
      if (PRON.them.test(text) || !out.length) for (const id of on) if (id !== thinker) put(id);
      if (!out.length) put(thinker);
      return out;
    }
    function think() {
      const thinker = stageEl.classList.contains('think') && onStage().find(q => q.el.classList.contains('thinker'));
      if (!thinker || inserting()) { if (bubble && bubble.classList.contains('on')) { bubble.classList.remove('on'); dots.style.opacity = '0'; } bubbleLine = null; return; }
      if (!bubble) {
        bubble = document.createElement('div'); bubble.className = 'vn3-think'; bubble.setAttribute('aria-hidden', 'true');
        dots = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); dots.setAttribute('class', 'vn3-dots'); dots.setAttribute('aria-hidden', 'true');
      }
      if (bubble.parentNode !== stageEl) { stageEl.appendChild(dots); stageEl.appendChild(bubble); }
      if (bubbleLine !== lineNow) {   // a new thought: who is in it
        bubbleLine = lineNow;
        const text = String((lineNow && lineNow.say) || '').replace(/\{[^}]*\}/g, ''), who = bubbleCast(thinker.id, text);
        bubble.innerHTML = '<div class="vn3-cloud">' + who.map(({ id, extra }) => {
          const q = onStage().find(s => s.id === id);
          let d = HC.normalize(JSON.parse(JSON.stringify(q && q.d ? q.d : (cast[id].character || {}))));
          if (extra.pose) d = HC.applyPose(d, extra.pose);
          if (extra.emotion) { const e = [HC.NEUTRAL_FACE, ...HC.EMOTIONS.flatMap(g => g[1])].find(x => x[0] === extra.emotion); if (e) { d.eyebrows = e[2]; d.eyes = e[3]; d.mouth = e[4]; } }
          if (d.mouth && !['smile', 'grin', 'rest', 'sad', 'o', 'frown'].includes(d.mouth)) d.mouth = 'smile';
          return HC.render(d, { fit: true });
        }).join('') + '</div>';
        bubble.classList.remove('on'); void bubble.offsetWidth;
      }
      /* over the thinker's head, toward the middle of the picture, inside it; dots from it down to the head */
      const W = stageEl.clientWidth, H = stageEl.clientHeight, hd = thinker.head || { x: W / 2, y: H * 0.3 };
      bubble.style.setProperty('--vn3-h', Math.round(H * 0.27) + 'px');
      const bw = bubble.offsetWidth, bh = bubble.offsetHeight, toward = hd.x < W / 2 ? 1 : -1;
      let x = hd.x + toward * Math.min(W * 0.16, bw * 0.45), y = hd.y - H * 0.05;
      if (y < bh + 8) { y = bh + 8; x = hd.x + toward * (bw / 2 + W * 0.07); }
      x = Math.max(bw / 2 + 8, Math.min(W - bw / 2 - 8, x));
      bubble.style.left = x + 'px'; bubble.style.top = y + 'px'; bubble.classList.add('on');
      const bx = x - toward * bw * 0.18, by = y - 4, n = 3;
      dots.innerHTML = Array.from({ length: n }, (_, i) => { const t = (i + 1) / (n + 1); return `<circle cx="${(bx + (hd.x - bx) * t).toFixed(1)}" cy="${(by + (hd.y - 6 - by) * t).toFixed(1)}" r="${(9 - i * 2.4) * Math.max(0.6, W / 960)}"/>`; }).join('');
      dots.style.opacity = '1';
    }

    /* ── catch house-vn.js's stage as it is put in the host, and each sprite as it is put on the stage ── */
    const hostAppend = host.appendChild;
    host.appendChild = function (root) {
      const q = s => root && root.querySelector && root.querySelector(s);
      castEl = q('.vn-cast'); stageEl = q('.vn-stage'); boxEl = q('.vn-box'); if (stageEl) stageEl.classList.add('vn3d');
      const bgEl = q('.vn-bg');
      if (bgEl) { bgEl.insertAdjacentElement('afterend', layer); Object.defineProperty(bgEl, 'innerHTML', { configurable: true, get() { return ''; }, set(v) { setBackdrop(bgEl, String(v)); } }); }
      if (castEl) {
        const add = castEl.appendChild;
        castEl.appendChild = function (el) { if (el && el.classList && el.classList.contains('vn-ch')) adopt(el); return add.call(this, el); };
        new MutationObserver(rs => {
          for (const r of rs) {
            for (const n of r.removedNodes) if (sprites.has(n)) drop(n);
            const sp = r.type === 'attributes' && sprites.get(r.target);
            if (sp && r.attributeName === 'class') { if (!sp.el.classList.contains('out')) sp.shown = true; else if (sp.shown && !sp.leaving) leave(sp); if (sp.el.classList.contains('quake') && !sp.quakeOn) sp.quake = performance.now(); sp.quakeOn = sp.el.classList.contains('quake'); }
          }
          kick(); }).observe(castEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
      }
      if (stageEl) new MutationObserver(() => kick()).observe(stageEl, { attributes: true, attributeFilter: ['class'] });
      return hostAppend.call(this, root);
    };
    try { vn = VN.create(host, script); } finally { host.appendChild = hostAppend; creating = false; }
    if (global.ResizeObserver) { const ro = new ResizeObserver(() => kick()); ro.observe(layer); vn._ro = ro; }
    /* a drag on the stage turns the scene a little; a click (no drag) still goes on to the next line */
    if (stageEl) {
      let D = null, moved = false;
      stageEl.addEventListener('pointerdown', e => { if (e.button !== 0 || e.target.closest('button, input, .vn-ask, .vn-box')) return; D = { x: e.clientX, y: e.clientY, yaw: drag.yaw, pitch: drag.pitch, id: e.pointerId }; moved = false; });
      stageEl.addEventListener('pointermove', e => {
        if (!D || e.pointerId !== D.id) return;
        const dx = e.clientX - D.x, dy = e.clientY - D.y;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        if (!moved) { moved = true; try { stageEl.setPointerCapture(e.pointerId); } catch (_) {} }
        drag.yaw = Math.max(-30, Math.min(30, D.yaw + dx * 0.15)); drag.pitch = Math.max(-12, Math.min(12, D.pitch - dy * 0.1)); kick();
      });
      const up = () => { D = null; };
      stageEl.addEventListener('pointerup', up); stageEl.addEventListener('pointercancel', up);
      stageEl.addEventListener('click', e => { if (moved) { moved = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);   // the end of a drag is not a click
    }
    const destroy = vn.destroy;
    vn.destroy = () => { if (dead) return; dead = true; cancelAnimationFrame(raf); if (vn._ro) vn._ro.disconnect(); destroy(); try { crowd.dispose(); } catch (e) {} if (stageGroup && stageKit) stageKit.dispose(stageGroup); renderer.dispose(); };
    vn.crowd = crowd;
    /* ── 🎥 the camera's settings, with their values: height, zoom, inertia, field of view, and how near the semicircle
       someone walking in must come before the camera takes them in. Kept for next time (this browser). ── */
    {
      const ROWS = [
        ['height', 'Height', -1, 1, 0.05, v => (v > 0 ? '+' : '') + v.toFixed(2) + ' m'],
        ['zoom', 'Zoom', 0.5, 2, 0.05, v => v.toFixed(2) + '×'],
        ['inertia', 'Inertia', 0, 2, 0.05, v => v.toFixed(2) + ' s'],
        ['fov', 'Field of view', 20, 75, 1, v => Math.round(v) + '°'],
        ['radius', 'Semicircle radius', 1.2, 5, 0.05, v => v.toFixed(2) + ' m'],
        ['aimY', 'Aim point height', -1, 1, 0.05, v => (v > 0 ? '+' : '') + v.toFixed(2) + ' m']];

      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'vn3-cambtn'; btn.textContent = '🎥'; btn.title = 'Camera settings'; btn.setAttribute('aria-expanded', 'false');
      const panel = document.createElement('div'); panel.className = 'vn3-campanel'; panel.hidden = true; panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', 'Camera settings');
      panel.innerHTML = ROWS.map(([k, l, a, b, st]) => `<label><span>${l}</span><input type="range" min="${a}" max="${b}" step="${st}" data-k="${k}"><input type="number" min="${a}" max="${b}" step="${st}" data-n="${k}" aria-label="${l}"><output data-o="${k}"></output></label>`).join('')
        + '<div class="vn3-camrow vn3-dbg"><span>Show</span><label><input type="checkbox" data-dbg="poly"> Polygon</label><label><input type="checkbox" data-dbg="arc"> Semicircle &amp; spots</label></div>'
        + '<div class="vn3-camrow"><span data-said aria-live="polite"></span><button type="button" data-copy>📋 Copy</button><button type="button" data-reset>Reset</button></div>';
      const show = () => ROWS.forEach(([k, , , , , f]) => { panel.querySelector(`[data-k="${k}"]`).value = camSet[k]; panel.querySelector(`[data-n="${k}"]`).value = +camSet[k].toFixed(2); panel.querySelector(`[data-o="${k}"]`).textContent = f(camSet[k]); });
      const save = () => { try { localStorage.setItem(CAMKEY, JSON.stringify(camSet)); } catch (e) {} global.dispatchEvent(new CustomEvent('house-vn3d-camera', { detail: { from: panel, set: Object.assign({}, camSet) } })); };
      global.addEventListener('house-vn3d-camera', e => { if (dead || e.detail.from === panel) return; Object.assign(camSet, e.detail.set); show(); kick(); });   // (every 3D novel on the page follows)
      const set = (k, v) => { const R = ROWS.find(r => r[0] === k); if (!R || !isFinite(v)) return; camSet[k] = Math.max(R[2], Math.min(R[3], v)); show(); save(); kick(); };
      /* everything, to paste: the values with their units, and the view3d line a script can start from */
      const text = () => ROWS.map(([k, l, , , , f]) => `${l}: ${f(camSet[k])}`).join('\n') + '\nview3d: ' + JSON.stringify(Object.fromEntries(Object.keys(CAMDEF).map(k => [k, +camSet[k].toFixed(3)])));
      const copy = () => {
        const t = text(), said = panel.querySelector('[data-said]'), done = ok => { said.textContent = ok ? 'Copied ✓' : 'Could not copy'; setTimeout(() => { said.textContent = ''; }, 1800); };
        const old = () => { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.remove(); done(ok); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(() => done(true), old); else old();
      };
      panel.addEventListener('input', e => { const k = e.target.dataset.k || e.target.dataset.n; if (k) set(k, parseFloat(e.target.value)); });
      /* the debugging drawings (see poly and arcDbg): switched on and off here, for this novel only */
      panel.addEventListener('change', e => { const w = e.target.dataset.dbg; if (!w) return; (w === 'poly' ? poly : arcDbg).visible = e.target.checked; if (w === 'poly' && !e.target.checked) polyGeo.setDrawRange(0, 0); kick(); });
      const showDbg = () => { panel.querySelector('[data-dbg=poly]').checked = poly.visible; panel.querySelector('[data-dbg=arc]').checked = arcDbg.visible; };
      panel.addEventListener('click', e => { if (e.target.closest('[data-reset]')) { Object.assign(camSet, CAMDEF); show(); save(); kick(); } if (e.target.closest('[data-copy]')) copy(); });
      /* nothing in the panel reaches the stage (a click there is not "next line", a drag is not a camera turn) */
      for (const ev of ['pointerdown', 'pointerup', 'click', 'keydown', 'wheel']) { panel.addEventListener(ev, e => e.stopPropagation()); btn.addEventListener(ev, e => e.stopPropagation()); }
      btn.addEventListener('click', () => { panel.hidden = !panel.hidden; btn.setAttribute('aria-expanded', String(!panel.hidden)); if (!panel.hidden) { show(); showDbg(); } });
      show(); layer.append(btn, panel);
      vn.camera3d = { get: () => Object.assign({}, camSet), set: o => { for (const k of Object.keys(o || {})) set(k, +o[k]); }, text };
    }
    /* where someone's head is on the stage (px from its top left), for things drawn over the picture */
    vn.headOf = id => { const sp = [...sprites.values()].find(q => q.id === id && q.p && !q.leaving && !q.pre && q.p.visible !== false); return sp && sp.headBox ? Object.assign({}, sp.headBox) : null; };
    vn.setView = v => { script.view3d = Object.assign({}, script.view3d || {}, v || {}); drag.yaw = drag.pitch = 0; kick(); };
    kick();
    return vn;
  }

  /* ══ the 3D stages: rooms in metres, x across, y up, z toward the camera; the actors stand about z = 1 in front ══ */
  function Kit(THREE) {
    const mats = {}, lines = {}, kit = { loading: 0 };
    const mat = (col, o) => { const k = col + (o ? JSON.stringify(o) : ''); return mats[k] || (mats[k] = new THREE.MeshLambertMaterial(Object.assign({ color: col }, o || {}))); };
    function lineMat(col) {
      return lines[col] || (lines[col] = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { col: { value: new THREE.Color(col).multiplyScalar(0.42) }, w: { value: 0.012 } },
        clipping: true,   // (a call's seam clips the outlines too)
        vertexShader: `#include <clipping_planes_pars_vertex>
attribute vec3 hn; uniform float w; void main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vec4 c = projectionMatrix * mvPosition; vec3 n = normalize(normalMatrix * hn); vec4 cn = projectionMatrix * vec4(n, 0.0); vec2 d = cn.xy; float l = length(d); if (l > 1e-5) c.xy += d / l * w * c.w * 0.18; gl_Position = c;
#include <clipping_planes_vertex>
}`,
        fragmentShader: `#include <clipping_planes_pars_fragment>
uniform vec3 col; void main(){
#include <clipping_planes_fragment>
gl_FragColor = vec4(col, 1.0); }` }));
    }
    function hull(g) {
      const p = g.attributes.position, n = g.attributes.normal, map = new Map(), out = new Float32Array(p.count * 3);
      const key = i => Math.round(p.getX(i) * 1000) + ',' + Math.round(p.getY(i) * 1000) + ',' + Math.round(p.getZ(i) * 1000);
      for (let i = 0; i < p.count; i++) { const k = key(i), a = map.get(k) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); map.set(k, a); }
      for (let i = 0; i < p.count; i++) { const a = map.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l; }
      g.setAttribute('hn', new THREE.BufferAttribute(out, 3));
    }
    const mesh = (g, col, o) => { o = o || {}; const grp = new THREE.Group(); grp.add(new THREE.Mesh(g, o.mat || mat(col)));
      if (o.line !== false) { hull(g); grp.add(new THREE.Mesh(g, lineMat(col))); }
      if (o.at) grp.position.set(...o.at); if (o.rot) grp.rotation.set(...o.rot); return grp; };
    kit.group = () => new THREE.Group();
    kit.box = (G, x, y, z, w, h, d, col, o) => { const m = mesh(new THREE.BoxGeometry(w, h, d), col, Object.assign({ at: [x, y + h / 2, z] }, o)); G.add(m); return m; };
    kit.cyl = (G, x, y0, z, y1, r0, r1, col, seg, o) => { const m = mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, seg || 18), col, Object.assign({ at: [x, (y0 + y1) / 2, z] }, o)); G.add(m); return m; };
    kit.ball = (G, x, y, z, r, col, sc, o) => { const m = mesh(new THREE.SphereGeometry(r, 20, 14), col, Object.assign({ at: [x, y, z] }, o)); if (sc) m.scale.set(...sc); G.add(m); return m; };
    kit.tube = (G, a, b, r, col, o) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 10), col, o);
      m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); G.add(m); return m; };
    /* a flat picture (an SVG, drawn into a texture) on a plane facing +z, or lying on the floor */
    kit.picture = (G, svg, w, h, at, o) => {
      o = o || {}; const px = o.px || 512, c = document.createElement('canvas'); c.width = px * (w / h > 1 ? Math.min(4, w / h) : 1); c.height = px * (w / h < 1 ? Math.min(4, h / w) : 1);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
      const img = new Image(); kit.loading++;
      img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); t.needsUpdate = true; kit.loading--; };
      img.onerror = () => { kit.loading--; };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${c.width}" height="${c.height}" viewBox="${o.vb || `0 0 ${w * 100} ${h * 100}`}" preserveAspectRatio="none">${svg}</svg>`);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), o.lit ? new THREE.MeshLambertMaterial({ map: t }) : new THREE.MeshBasicMaterial({ map: t, transparent: !!o.alpha }));
      m.position.set(...at); if (o.floor) m.rotation.x = -Math.PI / 2; if (o.rotY) m.rotation.y = o.rotY; G.add(m); return m;
    };
    /* a room: back wall, floor, side walls, skirting */
    kit.room = (G, o) => {
      const W = o.w || 12, D = o.d || 9, H = o.h || 4.2, zb = -(o.back || 3);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(o.floor)); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, zb + D / 2); G.add(floor);
      if (o.planks) for (let x = -W / 2; x <= W / 2; x += o.planks) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.02, D), mat(o.plankLine || '#000', { transparent: true, opacity: 0.25 })); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.002, zb + D / 2); G.add(l); }
      if (o.tiles) for (let z = zb; z < zb + D; z += o.tiles) { const l = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.02), mat(o.plankLine || '#000', { transparent: true, opacity: 0.2 })); l.rotation.x = -Math.PI / 2; l.position.set(0, 0.002, z); G.add(l); }
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat(o.wall)); wall.position.set(0, H / 2, zb); G.add(wall);
      for (const s of [-1, 1]) { const sw = new THREE.Mesh(new THREE.PlaneGeometry(D, H), mat(o.side || o.wall)); sw.rotation.y = -s * Math.PI / 2; sw.position.set(s * W / 2, H / 2, zb + D / 2); G.add(sw); }
      if (o.skirting) kit.box(G, 0, 0, zb + 0.03, W, 0.14, 0.06, o.skirting, { line: false });
      return { zb, W, H };
    };
    kit.dispose = g => g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) o.material.map.dispose(); });
    return kit;
  }
  const win = (x, y, w, h, sky) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${sky || '#bfe2f2'}" stroke="#fff" stroke-width="12"/><path d="M${x + w / 2},${y}V${y + h}M${x},${y + h / 2}H${x + w}" stroke="#fff" stroke-width="8"/>`;
  const STAGES = {
    cafe(THREE, K) {
      const G = K.group(), R = K.room(G, { wall: '#f1dcc0', floor: '#b98557', planks: 0.32, plankLine: '#7a4a2a', skirting: '#7a4a2a', back: 3 });
      const z = R.zb + 0.01;
      K.box(G, 0, 3.75, R.zb + 0.2, 12, 0.45, 0.4, '#7a4a2a', { line: false });   // the beam along the top
      K.picture(G, win(10, 10, 280, 180), 2.6, 1.7, [-3.6, 2.2, z]);
      K.picture(G, `<rect width="260" height="170" rx="10" fill="#3a3a3a" stroke="#6e4426" stroke-width="10"/><text x="130" y="46" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="30" letter-spacing="3" fill="#f3e7c8">MENU</text><g stroke="#f3e7c8" stroke-width="7" stroke-linecap="round"><path d="M40,78h130M40,104h160M40,130h110M40,150h140"/><path d="M205,78h15M210,104h10M200,130h20M205,150h15" stroke-width="6"/></g>`, 1.9, 1.24, [0, 2.45, z], { vb: '0 0 260 170' });
      for (const x of [-1.4, 1.6]) { K.tube(G, [x, 4.2, R.zb + 1.2], [x, 3.1, R.zb + 1.2], 0.01, '#333333', { line: false }); K.ball(G, x, 3.05, R.zb + 1.2, 0.18, '#c96a3a', [1, 0.7, 1]); K.ball(G, x, 2.94, R.zb + 1.2, 0.07, '#fff3a8', null, { line: false }); }
      // the counter on the right, with cups and a coffee machine
      const cx = 3.9, cz = R.zb + 0.75;
      K.box(G, cx, 0, cz, 3.6, 1.05, 0.9, '#a8744a'); K.box(G, cx, 1.05, cz, 3.7, 0.07, 1.0, '#6e4426');
      for (const dx of [-1.1, -0.6, 0.6]) K.cyl(G, cx + dx, 1.12, cz + 0.1, 1.24, 0.06, 0.07, '#ffffff', 14);
      K.box(G, cx + 1.1, 1.12, cz - 0.1, 0.5, 0.55, 0.45, '#555c63'); K.box(G, cx + 1.1, 1.5, cz + 0.13, 0.36, 0.08, 0.05, '#222222');
      K.box(G, cx, 2.0, R.zb + 0.15, 3.0, 0.06, 0.3, '#7a4a2a'); for (let i = 0; i < 5; i++) K.cyl(G, cx - 1.2 + i * 0.6, 2.06, R.zb + 0.15, 2.32 + (i % 2) * 0.08, 0.1, 0.1, ['#d9a066', '#c96a3a', '#d9a066', '#6aa86a', '#d9a066'][i], 12);
      // a little table and two chairs on the left, against the wall
      const tx = -3.9, tz = R.zb + 1.3;
      K.cyl(G, tx, 0, tz, 0.04, 0.3, 0.3, '#5e3a20'); K.cyl(G, tx, 0.04, tz, 0.72, 0.04, 0.04, '#5e3a20'); K.cyl(G, tx, 0.72, tz, 0.76, 0.42, 0.42, '#8a5a36');
      for (const s of [-1, 1]) { const x = tx + s * 0.75; K.box(G, x, 0.44, tz, 0.42, 0.05, 0.42, '#8a5a36'); for (const dx of [-0.17, 0.17]) for (const dz of [-0.17, 0.17]) K.box(G, x + dx, 0, tz + dz, 0.04, 0.44, 0.04, '#5e3a20', { line: false }); K.box(G, x + s * 0.19, 0.49, tz, 0.04, 0.5, 0.42, '#8a5a36'); }
      K.cyl(G, tx, 0.76, tz, 0.84, 0.05, 0.06, '#ffffff', 12);
      // a plant
      K.cyl(G, -1.9, 0, R.zb + 0.4, 0.4, 0.2, 0.25, '#c96a3a'); for (const a of [-0.5, 0, 0.5]) { const l = K.ball(G, -1.9 + a * 0.3, 0.75, R.zb + 0.4, 0.16, '#5e9e57', [1, 2.4, 0.6]); l.rotation.z = -a; }
      return { group: G, sky: '#f1dcc0', cam: { y: 1.5, z: 6.3, look: [0, 1.25, -0.6] } };
    },
    classroom(THREE, K) {
      const G = K.group(), R = K.room(G, { wall: '#e9e1cf', floor: '#b9946a', planks: 0.4, plankLine: '#8a6a46', skirting: '#8a6a46', back: 3 });
      const z = R.zb + 0.01;
      K.box(G, 0, 1.15, R.zb + 0.04, 4.0, 1.8, 0.08, '#7a5a36');
      K.picture(G, `<rect width="380" height="170" fill="#2f5a46"/><g stroke="#e9efe9" stroke-opacity=".75" stroke-width="5" fill="none" stroke-linecap="round"><path d="M40,60q30,-22 60,0t60,0"/><path d="M40,105h140M230,60h110M230,95h80"/></g><text x="230" y="145" font-family="Comic Sans MS, cursive" font-size="28" fill="#e9efe9" fill-opacity=".8">2 + 2 = 4</text>`, 3.8, 1.62, [0, 2.05, R.zb + 0.09], { vb: '0 0 380 170' });
      K.box(G, 0, 1.1, R.zb + 0.15, 3.0, 0.05, 0.12, '#7a5a36', { line: false });
      for (const x of [-4.1, 4.1]) K.picture(G, win(10, 10, 200, 280), 1.7, 2.3, [x, 2.0, z]);
      K.picture(G, `<circle cx="50" cy="50" r="44" fill="#fff" stroke="#555" stroke-width="7"/><path d="M50,50V22M50,50h22" stroke="#333" stroke-width="6" stroke-linecap="round"/>`, 0.5, 0.5, [0, 3.45, z], { alpha: true, vb: '0 0 100 100' });
      // the teacher's desk to one side, a bookcase to the other
      K.box(G, 3.6, 0, R.zb + 1.0, 1.6, 0.76, 0.75, '#8a5a36'); K.box(G, 3.6, 0.76, R.zb + 1.0, 1.7, 0.05, 0.8, '#6e4426');
      K.box(G, 3.3, 0.81, R.zb + 1.0, 0.3, 0.06, 0.22, '#c0504d'); K.box(G, 3.3, 0.87, R.zb + 1.0, 0.28, 0.05, 0.2, '#4f81bd'); K.ball(G, 4.0, 0.9, R.zb + 1.0, 0.09, '#cc3333');
      K.box(G, -3.8, 0, R.zb + 0.25, 1.3, 1.6, 0.4, '#8a5a36');
      for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) K.box(G, -4.33 + i * 0.17, 0.1 + r * 0.5, R.zb + 0.3, 0.13, 0.36 - (i % 3) * 0.04, 0.3, ['#c0504d', '#4f81bd', '#9bbb59', '#f2c94c', '#8064a2', '#4bacc6', '#d9b38c'][(i + r) % 7]);
      return { group: G, sky: '#e9e1cf', cam: { y: 1.5, z: 6.3, look: [0, 1.25, -0.6] } };
    },
    park(THREE, K) {
      const G = K.group();
      const grass = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), new THREE.MeshLambertMaterial({ color: '#7cc063' })); grass.rotation.x = -Math.PI / 2; grass.position.set(0, 0, -20); G.add(grass);
      const path = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 60), new THREE.MeshLambertMaterial({ color: '#d8c7a0' })); path.rotation.x = -Math.PI / 2; path.rotation.z = 0.35; path.position.set(1.5, 0.003, -20); G.add(path);
      // the sky and hills far away
      K.picture(G, `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ec9f0"/><stop offset="1" stop-color="#d9f0fb"/></linearGradient></defs><rect width="1600" height="600" fill="url(#s)"/><circle cx="1300" cy="140" r="60" fill="#fff3b0"/><ellipse cx="380" cy="150" rx="120" ry="36" fill="#fff"/><ellipse cx="460" cy="130" rx="90" ry="32" fill="#fff"/><ellipse cx="1000" cy="220" rx="100" ry="28" fill="#fff"/><path d="M0,600V480Q300,400 600,470T1200,450T1600,470V600Z" fill="#8fcf72"/>`, 80, 30, [0, 13, -30], { vb: '0 0 1600 600' });
      const tree = (x, z, k) => { K.cyl(G, x, 0, z, 2.2 * k, 0.2 * k, 0.15 * k, '#6e4426', 10); K.ball(G, x, 2.7 * k, z, 1.25 * k, '#3f9a4a'); K.ball(G, x - 0.8 * k, 2.2 * k, z + 0.2, 0.8 * k, '#4aa555'); K.ball(G, x + 0.85 * k, 2.3 * k, z - 0.1, 0.85 * k, '#4aa555'); };
      tree(-4.6, -2.5, 1.2); tree(4.9, -3.2, 1.1); tree(-9, -9, 1.3); tree(10, -10, 1.3); tree(1, -14, 1.4);
      // a bench at the back
      const bz = -2.2, bx = -0.5;
      for (const dx of [-0.8, 0.8]) { K.box(G, bx + dx, 0, bz, 0.08, 0.45, 0.45, '#444444', { line: false }); }
      K.box(G, bx, 0.43, bz, 1.9, 0.06, 0.45, '#8a5a36'); K.box(G, bx, 0.6, bz - 0.24, 1.9, 0.35, 0.05, '#8a5a36');
      for (let i = 0; i < 18; i++) { const x = -7 + (i * 37 % 140) / 10, zf = -1 - (i * 53 % 50) / 10; K.ball(G, x, 0.05, zf, 0.06, ['#ffd166', '#ef476f', '#ffffff'][i % 3], null, { line: false }); }
      return { group: G, sky: '#bfe3f7', cam: { y: 1.5, z: 6.3, look: [0, 1.35, -0.6] } };
    }
  };
  global.HouseVN3D = { create, STAGES };
})(window);
