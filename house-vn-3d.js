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
       they share a side), all in one medium shot; the camera turns a little toward whoever is speaking (a close-up line
       pushes in a little, a full shot opens out a little) and toward anyone who walks in;
     · everyone turns to face whoever is speaking (the speaker turns toward the listeners), and toward anyone who
       comes in while they walk to their place;
     · characters on the same side stand next to each other;
     · someone who comes on walks in toward the camera along their line from the arc's centre, fading in; someone who
       leaves turns their back and walks out along it, fading out;
     · the semicircle grows and shrinks with the number of people on it; those already there sidestep to their new
       places, and nobody walks or steps into anybody (they wait until the way is clear); someone next to a wide
       gesture (an arm out over 22.5°, the elbow straight) steps back out of its way until it is over;
     · at a scene cut (a caption or black card, insert, or a new backdrop) whoever is on at the start of the new scene
       is already standing in their place, whoever goes off at it is gone at once, and the camera cuts;
     · the camera stands about two and a half heads lower than the height that frames the waists at the top of the text box, and
       looks up a little to keep them there;
     · a shouted line gives the speaker a jolt;
     · a thought (think: true) is shown in a thought bubble over the thinker's head, with the people it is about drawn
       in it in 2D: line.bubble: ['sam', { who:'mia', pose:'em_joy', emotion:'joy' }] names them; without it, the
       people named in the line, the thinker for I / me / we, and the others on stage for he / she / they.

   Needs house-character.js, house-vn.js, house-head-3d.js and house-character-three.js (house-items-three.js
   for what the characters hold: house-character-three.js loads it itself if the page doesn't).

   3D options (script level; view3d can also be a cast member's own):
     view3d: { yaw: 0, pitch: 0 }   the camera turned round what it looks at (degrees)
     cast member's patience: 0.5    how quickly they turn (0 quick … 1 slow and calm): the head first, the torso after it,
                                    and for more than 45° the whole body, shuffling the feet round
     turn3d: 0.6                    how far people turn toward the one they look at (1: all the way; 0: everyone faces
                                    the front, as in 2D). Profile poses keep their side.
     stage3d: false                 keep the 2D backdrops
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
  const CSS = `.vn-stage .vn-cast .vn-ch{ visibility:hidden !important; }
.vn3-layer{ position:absolute; inset:0; transition:filter .4s ease, opacity .4s ease; }
.vn3-layer > canvas, .vn3-layer > canvas.vn3-ghost{ pointer-events:none; }
.vn3-layer > canvas{ position:absolute; inset:0; width:100%; height:100%; display:block; }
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
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b0a0, 2.3)); { const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(2, 5, 4); scene.add(dl); }
    const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 200);
    const crowd = HCT.crowd(THREE, { scene, renderer, max: 24, heads: 32, items: 24, atlas: 2048 });
    /* scene cuts: a caption or black card (insert), or a new backdrop. Whoever is on at the start of the scene after
       one is already standing in their place, whoever goes off at one is gone at once, and the camera cuts too */
    let bgCut = false, prevInsert = false, cutLine = false, snapCam = false;
    const cutting = leaving => inserting() || (leaving ? cutLine : prevInsert || bgCut);
    const sprites = new Map();   // element → sprite: { el, id, p, d, want, x, shown, entering, leaving, … }
    let raf = 0, dead = false, pendingTries = 0, stageEl = null, castEl = null, boxEl = null, creating = true, dirty = true;
    const profile = d => Math.abs(d.torsoOrientation || 0) >= 45;
    const sideFacing = d => { const t = d.torsoOrientation || 0; return Math.abs(t) >= 45 ? (t < 0 ? -90 : 90) : 0; };
    const lookKey = d => JSON.stringify(Object.keys(d).filter(k => !POSE_KEYS.includes(k)).sort().map(k => [k, d[k]]));
    const drag = { yaw: 0, pitch: 0 };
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
    const GAP_IN = 0.66, GAP_SIDE = 1.15, R0 = ARC.r, MAXA = 70 * Math.PI / 180;
    const onArc = sp => sp.p && isFinite(sp.slot != null ? sp.slot : sp.want) && (!sp.leaving || (!sp.leaving.done && sp.leaving.left > OUT - 0.7 && !sp.leaving.cut));
    function arrange() {
      const list = [...sprites.values()].filter(onArc).sort((a, b) => ((isFinite(a.slot) ? a.slot : a.want) - (isFinite(b.slot) ? b.slot : b.want)) || a.order - b.order);
      let at = 0; const pos = list.map((q, i) => { if (i) at += sideOf(q.want) === sideOf(list[i - 1].want) ? GAP_IN : GAP_SIDE; return at; });
      ARC.r = Math.max(R0, at / 2 / MAXA);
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
    function turnOf(sp, now) {
      if (!sp.d) return 0;
      const front = facingTo(sp, camera.position.x, camera.position.z), prof = profile(sp.d) ? sideFacing(sp.d) : 0;
      if (!TURN || prof) return front + prof;
      const others = onStage().filter(q => q !== sp);
      let target = null, k = TURN;
      const comer = others.find(q => q.entering || (q.arrived && now - q.arrived < 1400));
      const spk = speakerOf();
      if (comer && !sp.entering) target = comer.p;
      else if (spk && spk !== sp) target = spk.p;
      else if (others.length) { target = { x: others.reduce((t, q) => t + q.p.x, 0) / others.length, z: others.reduce((t, q) => t + q.p.z, 0) / others.length }; k = TURN * (spk ? 0.45 : 0.6); }
      if (!target) return front;
      return front + wrap(facingTo(sp, target.x, target.z) - front) * k;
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
      kick();
    }
    /* ── turning: the head first, the torso after it, and for a turn of more than 45° the whole body, shuffling the
       feet round: the leading foot (on the side they turn to) lifts and turns half the way and goes down, then the
       trailing one lifts, turns all the way and goes down; the body turns with the feet as they go. How quickly
       is the cast member's patience (0 quick … 1 slow and calm; 0.5 if not given). ── */
    const patienceOf = sp => { const c = cast[sp.id] || {}, v = c.patience != null ? c.patience : c.character && c.character.patience; return isFinite(+v) && v !== '' && v != null ? Math.max(0, Math.min(1, +v)) : 0.5; };
    const smooth01 = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
    const KNEE = 22;   // how high a foot lifts (a little): the knee bent back this far (and the thigh a little forward)
    function standAction(sp) {   /* their own pose (house-vn.js's), with the head, torso and feet turns on top */
      return () => {
        const d = sp.p.data, j = Object.assign({}, d.joints), X = Object.assign({}, sp.baseX3 || {});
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
    const REACH = 1.3, BACK = 0.38;
    function wideArms(sp) {
      const d = sp.p && sp.p.data, j = d && d.joints; if (!j || Math.abs(d.torsoOrientation || 0) >= 45) return [];
      const out = [];
      for (const [L, abd] of [['L', -(j.shoulderL || 0)], ['R', j.shoulderR || 0]]) if (abd > 22.5 && abd < 160 && Math.abs(j['elbow' + L] || 0) < 25) out.push(L === 'L' ? 1 : -1);   // +1: toward their left
      return out;
    }
    function gestures(now) {
      const here = [...sprites.values()].filter(q => q.p && !q.entering && !q.leaving && !q.el.classList.contains('out'));
      for (const g of here) for (const sd of wideArms(g)) {
        const f = g.p.facing * Math.PI / 180, lx = Math.cos(f) * sd, lz = -Math.sin(f) * sd;   // the arm's way
        for (const q of here) {
          if (q === g) continue;
          const dx = q.p.x - g.p.x, dz = q.p.z - g.p.z, dist = Math.hypot(dx, dz);
          if (dist > REACH || dx * lx + dz * lz < 0.35 * dist) continue;
          const o = spotAt(angleOf(q)), vx = 0.8 * o.ux + 0.6 * dx / (dist || 1), vz = 0.8 * o.uz + 0.6 * dz / (dist || 1), n = Math.hypot(vx, vz) || 1;
          q.push = { x: vx / n * BACK, z: vz / n * BACK, until: now + 900 };
        }
      }
    }
    function sideStep(sp, dt, T) {
      if (!sp.side) {
        const dx = T.x - sp.px, dz = T.z - sp.pz, dist = Math.hypot(dx, dz);
        if (dist < 0.02) { sp.px = T.x; sp.pz = T.z; return false; }
        if (REDUCED) { sp.px = T.x; sp.pz = T.z; return true; }
        const w = Math.min(0.24, dist), ux = dx / dist, uz = dz / dist;
        if (blocked(sp, sp.px + ux * w, sp.pz + uz * w, sp.px, sp.pz)) return true;   // wait for the way to clear
        const f = sp.p.facing * Math.PI / 180, lat = (ux * Math.cos(f) - uz * Math.sin(f)) * w, fwd = (ux * Math.sin(f) + uz * Math.cos(f)) * w;
        const lead = lat >= 0 ? 'L' : 'R';
        sp.side = { t: 0, d: 0.2 + 0.3 * patienceOf(sp), x0: sp.px, z0: sp.pz, ex: ux * w, ez: uz * w, lat, fwd, lead, trail: lead === 'L' ? 'R' : 'L', off: null };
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
      if (!sp.shuffle && !sp.feet && !sp.side && Math.abs(wrap(G - sp.p.facing)) > 45 && !REDUCED) {
        const T = wrap(G - sp.p.facing), lead = T > 0 ? 'L' : 'R', trail = lead === 'L' ? 'R' : 'L', B0 = sp.p.facing;
        sp.shuffle = { t: 0, T, B0, lead, trail, d: 0.26 + 0.45 * P };
        sp.feet = { L: { yaw: B0, lift: 0 }, R: { yaw: B0, lift: 0 } };
      } else if (REDUCED && Math.abs(wrap(G - sp.p.facing)) > 45) sp.p.facing = G;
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
      const rel = wrap(G - sp.p.facing), twGoal = Math.max(-30, Math.min(30, rel * 0.35)), hdGoal = Math.max(-60, Math.min(60, rel - twGoal));
      const th = 0.08 + 0.32 * P, tt = 0.22 + 0.7 * P;
      const dh = hdGoal - (sp.hd || 0), dtw = twGoal - (sp.tw || 0);
      if (Math.abs(dh) > 0.2) { sp.hd = (sp.hd || 0) + dh * k(th); moving = true; } else sp.hd = hdGoal;
      if (Math.abs(dtw) > 0.2) { sp.tw = (sp.tw || 0) + dtw * k(tt); moving = true; } else sp.tw = twGoal;
      return moving;
    }
    function enter(sp) {   /* comes on: from further out along their line from the arc's centre, walking in, fading in */
      sp.entering = { start: true }; sp.fade = 0;   // (where from is worked out on the next frame, once house-vn.js has given them their place)
    }
    function leave(sp) {   /* goes off: turns its back and walks out along its line, fading out */
      if (sp.leaving || !sp.p) return;
      if (REDUCED || cutting(true)) { sp.leaving = { done: true, cut: true }; return; }
      const s = spotAt(sp.a);
      sp.entering = null; sp.leaving = { left: OUT, ux: s.ux, uz: s.uz, face: Math.atan2(s.ux, s.uz) * 180 / Math.PI, walking: false };
    }
    let orderN = 0;
    function adopt(el) {   /* a new sprite: its drawings and its removal come here */
      if (sprites.has(el)) return;
      const sp = { order: ++orderN, el, id: el.dataset.id, p: null, d: null, look: '', want: 50, a: 0, shown: false, entering: null, leaving: null, arrived: 0, fade: 1, quake: 0 };
      sprites.set(el, sp);
      Object.defineProperty(el, 'innerHTML', { configurable: true, get() { return ''; }, set(v) { take(sp, String(v)); } });
      try { Object.defineProperty(el.style, 'left', { configurable: true, get() { return el.style.getPropertyValue('left'); }, set(v) { sp.want = parseFloat(v); el.style.setProperty('left', String(v)); kick(); } }); } catch (e) {}
      el.remove = function () { sp.removeWanted = true; if (!sp.leaving || sp.leaving.done) Element.prototype.remove.call(el); };
    }
    function drop(el) { const sp = sprites.get(el); if (!sp) return; sprites.delete(el); if (sp.p) crowd.remove(sp.p); kick(); }

    /* ── the camera: everyone in a medium shot from in front of the arc, turning a little toward the speaker (and to
       anyone walking in); a close-up line pushes in a little, a full-shot line opens out a little ── */
    const cam = { pan: 0, fov: 42, ok: false };
    function boxNDC() {   /* the top of the text box, in the picture's −1…1: people stand just behind it */
      if (!boxEl || !stageEl) return -0.4;
      const s = stageEl.getBoundingClientRect(), b = boxEl.getBoundingClientRect(); if (!s.height || !b.height) return -0.4;
      return 1 - 2 * Math.min(0.9, (b.top - s.top) / s.height + 0.03);
    }
    function camGoal(now) {
      const spk = speakerOf(), comer = onStage().find(q => q.entering || (q.arrived && now - q.arrived < 900)), shot = spk ? shotOf(spk) : 'medium';
      const look = q => Math.atan2(q.p.x - camera.position.x, camera.position.z - q.p.z);
      const pan = comer ? 0.35 * look(comer) : spk ? 0.16 * look(spk) : 0;   // (little enough that everyone stays in the picture)
      return { pan, fov: shot === 'closeup' ? 39 : shot === 'full' ? 45 : 42 };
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
      for (const sp of sprites.values()) if (sp.p && !sp.leaving && !sp.entering) { const sx = spotAt(angleOf(sp)); need = Math.max(need, (Math.abs(sx.x) + 0.45) / tanW + (sx.z - mid)); }
      const goal = need * Math.max(1, 1.0);
      backNow = backNow && !snapCam ? backNow + (goal - backNow) * Math.min(1, (dt || 1) * 2) : goal;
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
        const out = sp.el.classList.contains('out');
        if (!out) sp.shown = true; else if (sp.shown && !sp.leaving) leave(sp);
        let base = null;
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
          if (stop) { sp.p.x = sp.px = s.x; sp.p.z = sp.pz = s.z; sp.entering = null; sp.arrived = now; sp.fade = 1; sp.p.set({ action: standAction(sp) }); sp.hd = sp.tw = 0; }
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
              const step = strideSpeed(sp) * dt; L.left -= step; sp.p.x += L.ux * step; sp.p.z += L.uz * step;
              sp.fade = Math.max(0, sp.fade - fadeStep);
              if (L.left <= 0 || sp.fade <= 0) L.done = true;
            }
            busy = true;
          }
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
          else if (!sp.shuffle && sideStep(sp, dt, base)) busy = true;
          sp.p.x = sp.px; sp.p.z = sp.pz;
          sp.goal = turnOf(sp, now);
          if (snap) { sp.p.facing = sp.goal; sp.hd = sp.tw = 0; sp.shuffle = sp.feet = null; }
          else if (turnStep(sp, dt, now)) busy = true;
        }
        /* a shout: a jolt that dies away (house-vn.js shakes the speaker's picture: class quake) */
        if (sp.quake) { const t = (now - sp.quake) / 1000; if (t < 1) { sp.p.x += 0.035 * Math.exp(-t * 4) * Math.sin(t * 55); busy = true; } else sp.quake = 0; }
      }
      /* the camera turns to its goal */
      const g = camGoal(now), k = cam.ok && !snapCam ? Math.min(1, dt * (REDUCED ? 99 : 2.2)) : 1;
      for (const key of ['pan', 'fov']) { const d0 = g[key] - cam[key]; if (Math.abs(d0) > 1e-4) { cam[key] += d0 * k; busy = true; } else cam[key] = g[key]; }
      cam.ok = true;
      placeCamera(dt); snapCam = false;
      /* the people fading in or out, each on their own over the picture; then everyone else with the room */
      const fading = hide ? [] : [...sprites.values()].filter(sp => sp.p && sp.fade < 0.999 && !(sp.leaving && sp.leaving.done));
      const all = [...sprites.values()].filter(sp => sp.p);
      const bg = scene.background;
      fading.forEach((sp, i) => {
        const G = ghostCanvas(i);
        for (const q of all) q.p.visible = q === sp;
        if (stageGroup) stageGroup.visible = false; scene.background = null;
        crowd.update(camera, now / 1000); renderer.render(scene, camera);
        if (G.c.width !== canvas.width || G.c.height !== canvas.height) { G.c.width = canvas.width; G.c.height = canvas.height; }
        G.ctx.clearRect(0, 0, G.c.width, G.c.height); G.ctx.drawImage(canvas, 0, 0);
        G.c.style.opacity = (sp.fade * sp.fade * (3 - 2 * sp.fade)).toFixed(3); G.c.style.display = '';
      });
      for (let i = fading.length; i < ghosts.length; i++) ghosts[i].c.style.display = 'none';
      for (const q of all) q.p.visible = !hide && !fading.includes(q) && !(q.leaving && q.leaving.done);
      if (stageGroup) stageGroup.visible = true; scene.background = bg;
      crowd.update(camera, now / 1000);
      renderer.render(scene, camera);
      /* the thinker's head, for the thought bubble */
      for (const sp of sprites.values()) {
        const P = sp.p && sp.p.placed, pts = P && P.g && P.g.pts;
        if (pts && pts.crown) { const c = HCT.toWorld(P, pts.crown); v3.set(c[0], c[1], c[2]).project(camera); sp.head = { x: (v3.x + 1) / 2 * w, y: (1 - v3.y) / 2 * h }; }
      }
      think();
      if (crowd.stats().pending > 0 && pendingTries++ < 600) busy = true; else if (!busy) pendingTries = 0;
      if (stageKit && stageKit.loading > 0) busy = true;
      if (busy) kick();
    }
    global.addEventListener('house-items-ready', () => kick());

    /* ── the 3D stages ── */
    let stageGroup = null, stageId = null, stageKit = null, bgHtml = null;
    const STAGES = (global.HouseVN3D && global.HouseVN3D.STAGES) || {};
    const innerSet = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML').set;
    function setBackdrop(bgEl, html) {
      const id = script.stage3d === false ? null : Object.keys(STAGES).find(k => VN.background && VN.background(k) === html);
      if (html !== bgHtml) { if (bgHtml != null && !creating) bgCut = true; bgHtml = html; }
      if (id !== stageId) {
        if (stageGroup) { scene.remove(stageGroup); stageKit.dispose(stageGroup); stageGroup = null; }
        stageId = id;
        if (id) { stageKit = Kit(THREE); const spec = STAGES[id](THREE, stageKit); stageGroup = spec.group; scene.add(stageGroup); scene.background = new THREE.Color(spec.sky || '#cccccc'); }
        else scene.background = null;
      }
      innerSet.call(bgEl, id ? '' : html);
      kick();
    }

    /* ── thought bubbles, with the people the thought is about in 2D ── */
    let bubble = null, dots = null, bubbleLine = null, lineNow = null;
    const PRON = { me: /\b(I|I'm|I've|I'll|me|my|we|we're|us|our)\b/i, them: /\b(he|she|they|him|her|them|his|hers|their)\b/i };
    const userOnLine = script.onLine;
    script.onLine = (i, L) => {
      lineNow = L;
      const startOfScene = prevInsert || bgCut;
      cutLine = !!(L && L.insert) || bgCut; prevInsert = !!(L && L.insert); bgCut = false;
      if (startOfScene || cutLine) { snapCam = true; for (const q of sprites.values()) if (q.p && !q.leaving) q.snapUntil = performance.now() + 500; }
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
      castEl = q('.vn-cast'); stageEl = q('.vn-stage'); boxEl = q('.vn-box');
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
    let vn;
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
        vertexShader: `attribute vec3 hn; uniform float w; void main(){ vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * hn); vec4 cn = projectionMatrix * vec4(n, 0.0); vec2 d = cn.xy; float l = length(d); if (l > 1e-5) c.xy += d / l * w * c.w * 0.18; gl_Position = c; }`,
        fragmentShader: `uniform vec3 col; void main(){ gl_FragColor = vec4(col, 1.0); }` }));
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
      K.picture(G, `<rect width="260" height="170" rx="10" fill="#3a3a3a" stroke="#6e4426" stroke-width="10"/><g stroke="#f3e7c8" stroke-width="7" stroke-linecap="round"><path d="M35,40h140M35,75h180M35,110h120M35,145h160"/></g><text x="200" y="40" font-family="Georgia, serif" font-size="26" fill="#f3e7c8">MENU</text>`, 1.9, 1.24, [0, 2.45, z], { vb: '0 0 260 170' });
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
