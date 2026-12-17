/* ══════════════════════════════════════════════════════════════════════════
   house-character-three.js — the house-character.js people as real 3D figures
   in any three.js scene (a 3D house, a city, a plaza …), fast enough for crowds.

   Load after house-character.js. three.js is passed in, so the page decides where
   it comes from (house-3d.js loads it from jsDelivr):

     const crowd = HouseCharacterThree.crowd(THREE, { scene, renderer });
     const sam = crowd.add(samJSON, { x: 2, z: -1, facing: 90, action: 'walk' });
     sam.set({ x: 3, facing: 45, action: 'wave' });     // change anything later
     crowd.remove(sam);
     // every frame, before renderer.render(scene, camera):
     crowd.update(camera, seconds);

   add(character, opts)
     character   a HouseCharacter object (saved JSON is fine)
     x, y, z     where the feet are, in metres (y: the floor's height; the lowest point
                 of the body is put on it, so a sitting or lying pose lands on the floor)
     facing      degrees, 0 = toward +z, 90 = toward +x
     action      'stand' · 'walk' · 'run' · 'wave' · any HouseCharacter pose id
                 ('chair', 'floor', 'pointing', 'em_joy' …) · null: the character's own joints, turns,
                 head facing and nod · or a function (t, person) → { j: joints, turn: torsoOrientation,
                 head?: 'left' | 'front' | 'right', nod?: degrees, x3?: 3D extras }
     x3          3D extras on top of the 2D angles (degrees, all optional): wristLRoll, wristRRoll (the hand
                 turned about the forearm), wristLSwing, wristRSwing (the hand bent out of the picture plane);
                 ankleLFlex, ankleRFlex (plantar flexion, + toes down: front views; in profile the 2D ankle does it),
                 ankleLTurn, ankleRTurn (the foot turned about the shin, + toes out);
                 neckFlex (+ chin down: front views, with the 2D nod; in profile the 2D neck angle does it);
                 turn (the whole body, about
                 its own long axis, so a leaning body spins along its lean), bodyTilt and torsoTilt (the
                 whole body, or the torso, tipped toward the picture's viewer: forward in a front view,
                 to the side in a profile one — the plane the 2D lean and torso angles don't reach),
                 torsoTwist, pelvisTwist, shoulderLSwing, shoulderRSwing, hipLSwing, hipRSwing
                 (a limb out of the picture plane, + toward the picture's viewer), armLRoll, armRRoll,
                 legLRoll, legRRoll (a limb turned about its length), headYaw, headTilt; itemLRot, itemRRot (what a
                 hand holds, turned about its own length: house-items-three.js)
     speed       animation speed (1)
     visible     false hides the person
   options: scene, renderer, max (people, 600), heads (420), items (people holding an instrument or with a
   prop at once, 12: house-items-three.js, load it too to see them), line (outline px, 1.4), atlas (face-markings
   texture size, 4096: 512 is plenty for a crowd of one or two, and 64 times smaller on the GPU)
   crowd.people          everyone added
   crowd.stats()         { people, parts, heads, pending }
   crowd.dispose()

   HOW IT WORKS (and why it is fast)
   · Limbs, joints, hands and feet: a tapered tube and a sphere, GPU-instanced (one draw call
     each for all the people, one more each for the outlines: an inverted hull a fixed number
     of screen pixels wide, a darker shade of the part's colour, like the 2D drawings).
   · The trunk: two smooth lofted meshes per person (chest and belly; hips) shaped from the
     body's measurements, and the heads (house-head-3d.js, load it first: modelled skull,
     nose, ears, hair, hats; only the flat face markings are the 2D drawing's own, from an
     atlas) — all in one BatchedMesh with their outlines: one draw call.
   · Clothes are colours on the shapes (a half sleeve is the top half of the upper arm);
     skirts, dresses and coat tails are a flared tube that widens to keep the legs inside.
   · Poses: the 2D joint angles as they are. A front pose bends in the body's left–right
     plane, a profile pose (walking, running, sitting) front–back, so every 2D pose and
     keyframe animation works in 3D, and the person faces `facing` whatever the view.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  const K = 1.72 / 405.33;          // metres per stage px (an 'Average' person, 405 px, is 1.72 m)
  const DR = 0.62;                  // depth of the trunk against its width
  const SUIT = '#5d6b7a';
  const ATLAS_PX = 4096;            // the face-markings atlas, px (o.atlas: smaller, for a crowd of a few)

  /* the instruments and props (house-items-three.js): loaded from this file's own folder if the page hasn't loaded it */
  const ITEMS_SRC = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, 'house-items-three.js') : null; } catch (e) { return null; } })();
  function loadItems() {
    if (global.HouseItems3D || !ITEMS_SRC || typeof document === 'undefined') return;
    if ([...document.scripts].some(s => /house-items-three\.js/.test(s.src))) return;
    const el = document.createElement('script'); el.src = ITEMS_SRC;
    el.onload = () => global.dispatchEvent(new Event('house-items-ready'));   // views that draw only on change redraw then
    document.head.appendChild(el);
  }
  function crowd(THREE, o) {
    loadItems();
    o = o || {};
    const HC = global.HouseCharacter;
    if (!HC) throw new Error('HouseCharacterThree needs house-character.js loaded first.');
    const scene = o.scene, renderer = o.renderer, MAX = o.max || 600;
    const LINE = o.line != null ? o.line : 1.4;   // outline width, screen px

    /* ── shapes ── */
    const tubeGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); tubeGeo.translate(0, 0.5, 0);
    const ballGeo = new THREE.SphereGeometry(1, 14, 10);
    /* the palm (with the fingers, for a resting hand or a fist): one smooth piece. A unit sphere made fuller toward its
       ends (a superellipse of power 2.6 along y, so it reads as a flat slab with rounded ends, not an egg), a little
       narrower toward the fingertips (−y). Scaled like a ball (rx, ry, rz). */
    const palmGeo = new THREE.SphereGeometry(1, 16, 14);
    { const P = palmGeo.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const y = P.getY(i), rs = Math.sqrt(Math.max(0, 1 - y * y)), rq = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(y), 2.6)), 1 / 2.6);
        const k = (rs > 1e-6 ? rq / rs : 0) * (1 + 0.07 * y);
        P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k);
      }
      palmGeo.computeVertexNormals(); }
    const grad = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 3, 1);
    grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;

    const TAPER = 'attribute vec2 aTaper;\n';
    const taperCode = 'vec3 transformed = vec3(position); transformed.xz *= mix(vec2(1.0), aTaper, position.y);';
    function bodyMat(taper) {
      const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad });
      if (taper) m.onBeforeCompile = sh => { sh.vertexShader = TAPER + sh.vertexShader.replace('#include <begin_vertex>', taperCode); };
      m.customProgramCacheKey = () => taper ? 'hc3-taper' : 'hc3-plain';
      return m;
    }
    /* the outline: the back faces, pushed out along the normal by LINE screen pixels */
    const lineUni = { uLine: { value: LINE }, uPx: { value: 0.002 }, uOrtho: { value: 0 } };
    function lineMat(taper) {
      return new THREE.ShaderMaterial({
        uniforms: lineUni, side: THREE.BackSide,
        vertexShader: (taper ? TAPER : '') + `
          uniform float uLine, uPx, uOrtho; varying vec3 vCol;
          void main(){
            vec3 p = position;${taper ? ' p.xz *= mix(vec2(1.0), aTaper, position.y);' : ''}
            mat4 im = instanceMatrix;
            vec3 s = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
            vec3 n = normalize(mat3(modelMatrix) * (mat3(im) * (normal / (s * s))));
            vec4 wp = modelMatrix * im * vec4(p, 1.0);
            float d = uOrtho > 0.5 ? 1.0 : length(cameraPosition - wp.xyz);
            wp.xyz += n * uLine * uPx * d;
            gl_Position = projectionMatrix * viewMatrix * wp;
            #ifdef USE_INSTANCING_COLOR
              vCol = instanceColor;
            #else
              vCol = vec3(0.3);
            #endif
          }`,
        fragmentShader: `varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol * 0.42, 1.0);
          #include <colorspace_fragment>
        }`
      });
    }
    function instanced(geo, mat, n, taper) {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      if (taper) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 2).fill(1), 2); a.setUsage(THREE.DynamicDrawUsage); m.geometry = geo.clone(); m.geometry.setAttribute('aTaper', a); }
      m.frustumCulled = false; m.count = 0;
      return m;
    }
    const TUBES = MAX * 36, BALLS = MAX * 40;   // (the hand shapes: up to 5 tubes and 8 balls a hand)
    const PALMS = MAX * 2;
    const tubes = instanced(tubeGeo, bodyMat(true), TUBES, true), balls = instanced(ballGeo, bodyMat(false), BALLS, false), palms = instanced(palmGeo, bodyMat(false), PALMS, false);
    // outlines share the body's buffers: same matrices, colours and taper
    const tubesL = new THREE.InstancedMesh(tubes.geometry, lineMat(true), TUBES), ballsL = new THREE.InstancedMesh(ballGeo, lineMat(false), BALLS), palmsL = new THREE.InstancedMesh(palmGeo, lineMat(false), PALMS);
    [[tubesL, tubes], [ballsL, balls], [palmsL, palms]].forEach(([l, b]) => { l.instanceMatrix = b.instanceMatrix; l.instanceColor = b.instanceColor; l.frustumCulled = false; l.count = 0; });

    /* soft shadows under the feet */
    const shadowGeo = new THREE.CircleGeometry(0.3, 20); shadowGeo.rotateX(-Math.PI / 2);
    const shadows = new THREE.InstancedMesh(shadowGeo, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false }), MAX);
    shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage); shadows.frustumCulled = false; shadows.count = 0; shadows.renderOrder = -1;

    /* ── heads (house-head-3d.js) and trunks: one BatchedMesh, outlines included (see the top) ── */
    const H3 = global.HouseHead3D;
    if (!H3) throw new Error('HouseCharacterThree needs house-head-3d.js loaded first.');
    const ATLAS = o.atlas || ATLAS_PX;   // 4096 px holds hundreds of faces; 512 holds nine
    const FT = H3.FEAT, FCOLS = Math.floor(ATLAS / FT.pw), FCELLS = FCOLS * Math.floor(ATLAS / FT.ph);
    const atlas = new THREE.DataTexture(null, ATLAS, ATLAS);
    atlas.colorSpace = THREE.SRGBColorSpace; atlas.minFilter = THREE.LinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.generateMipmaps = false;
    atlas.needsUpdate = true;   // allocated on the GPU now (no pixels yet); pictures are copied in cell by cell
    if (renderer) renderer.initTexture(atlas);
    const headMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad, vertexColors: true });
    const HANG_MAX = 35 * Math.PI / 180;
    const HANG_IN = Math.sin(12 * Math.PI / 180);   // tails, plaits and curls: how far they may swing inward, toward the head   // long hair below the jaw: how far it may swing from the head toward hanging straight down
    headMat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, lineUni, { uAtlas: { value: atlas }, uCell: { value: new THREE.Vector2(FT.pw / ATLAS, FT.ph / ATLAS) }, uCols: { value: FCOLS }, uF: { value: new THREE.Vector4(FT.x0, FT.y0, FT.w, FT.h) } });
      sh.vertexShader = 'attribute float aDecal; attribute float aCell; attribute float aHull; attribute float aHang; attribute vec3 aPin; uniform float uLine, uPx, uOrtho; varying vec3 vLoc; varying vec3 vNo; varying float vDecal; varying float vCell; varying float vHull;\n' +
        sh.vertexShader
          /* hair that hangs (aHang: how much, 0–1; aPin: where from, in the head's own units): the head's turn is undone
             about the pin except its turn about the vertical, by that much, so long hair stays hanging and stretches
             between the head and its hanging part as the head nods or tilts */
          .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          mat3 hangQ = mat3(1.0);
          #ifdef USE_BATCHING
          if (aHang > 0.0) {
            mat3 M = mat3(modelMatrix * batchingMatrix);
            mat3 Mn = mat3(normalize(M[0]), normalize(M[1]), normalize(M[2]));
            // which way is down, in the head's own frame; the hair turns from hanging along the head's −y toward it,
            // but never more than HANG_MAX from the head, so it can't swing into it
            vec3 r = vec3(0.0, -1.0, 0.0), dn = normalize(transpose(Mn) * r);
            float c = clamp(dot(r, dn), -1.0, 1.0);
            if (c < ${Math.cos(HANG_MAX).toFixed(6)}) { vec3 pp = dn - r * c; pp = length(pp) > 1e-5 ? normalize(pp) : vec3(0.0, 0.0, 1.0);
              dn = r * ${Math.cos(HANG_MAX).toFixed(6)} + pp * ${Math.sin(HANG_MAX).toFixed(6)}; c = dot(r, dn); }
            vec3 k = cross(r, dn);
            mat3 Kx = mat3(0.0, k.z, -k.y, -k.z, 0.0, k.x, k.y, -k.x, 0.0);
            hangQ = mat3(1.0) + Kx + Kx * Kx * (1.0 / (1.0 + c));
            objectNormal = normalize(mix(objectNormal, hangQ * objectNormal, aHang));
          }
          #endif`)
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n if (aHang > 0.0) transformed = mix(transformed, aPin + hangQ * (transformed - aPin), aHang);\n vLoc = position; vNo = normal; vDecal = aDecal; vCell = aCell; vHull = aHull;')
          .replace('#include <project_vertex>', `#include <project_vertex>
          if (aHull > 0.5) {   // the outline: pushed out along the normal by uLine screen pixels
            #ifdef USE_BATCHING
              mat4 mm = modelMatrix * batchingMatrix;
            #else
              mat4 mm = modelMatrix;
            #endif
            vec4 wp = mm * vec4(transformed, 1.0);
            vec3 n = normalize(mat3(mm) * objectNormal);
            float d = uOrtho > 0.5 ? 1.0 : length(cameraPosition - wp.xyz);
            wp.xyz += n * uLine * uPx * d;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`);
      sh.fragmentShader = 'uniform sampler2D uAtlas; uniform vec2 uCell; uniform float uCols; uniform vec4 uF; varying vec3 vLoc; varying vec3 vNo; varying float vDecal; varying float vCell; varying float vHull;\n' +
        sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          if (vDecal > 0.5) {   // the face markings, laid on the front of the face only
            vec2 uv = vec2((vLoc.x - uF.x) / uF.z, (-vLoc.y - uF.y) / uF.w);
            if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
              vec4 t = texture2D(uAtlas, (vec2(mod(vCell, uCols), floor(vCell / uCols)) + uv) * uCell);
              float w = t.a * smoothstep(-0.1, 0.35, normalize(vNo).z);
              diffuseColor.rgb = mix(diffuseColor.rgb, t.rgb, w);
            }
          }`).replace('#include <dithering_fragment>', `#include <dithering_fragment>
          if (vHull > 0.5) gl_FragColor = linearToOutputTexel(vec4(vColor.rgb * 0.42, 1.0));`);
    };
    headMat.customProgramCacheKey = () => 'hc3-head-geo';
    const NH = o.heads || 420;
    const NI = o.items != null ? o.items : Math.min(NH, 12);   // people who may hold instruments or have a prop at once (house-items-three.js)
    const heads = new THREE.BatchedMesh(NH * 18 + NI * 3, NH * 13600 + NI * 9000, NH * 62000 + NI * 32000, headMat);   // heads (and their hanging hair: up to 13 pieces), each person's trunk (two smooth meshes), and what they hold
    heads.perObjectFrustumCulled = false; heads.frustumCulled = false; heads.sortObjects = false;
    /* A new instance starts with no transform (the identity) and visible: drawn like that it is the head
       (or trunk) at the size of its model units — stage px as metres, a giant — at the scene's origin.
       So every new instance is hidden until update() has put it in place. (Heads are made between frames,
       when a picture has loaded, so a frame could otherwise be drawn before they were placed.) */
    const addHidden = gid => { const id = heads.addInstance(gid); heads.setVisibleAt(id, false); return id; };
    const freeCells = Array.from({ length: FCELLS }, (_, i) => FCELLS - 1 - i), queue = [];
    let loading = 0, frame = 0;
    const cellCanvas = document.createElement('canvas'); cellCanvas.width = FT.pw; cellCanvas.height = FT.ph;
    const cellCtx = cellCanvas.getContext('2d'), cellTex = new THREE.CanvasTexture(cellCanvas);
    cellTex.colorSpace = THREE.SRGBColorSpace;
    const dstPos = new THREE.Vector2(), hm = new THREE.Matrix4();
    function paint(svg, cell) {
      return new Promise(res => {
        const img = new Image();
        img.onload = img.onerror = () => {
          cellCtx.clearRect(0, 0, FT.pw, FT.ph);
          if (img.width) cellCtx.drawImage(img, 0, 0, FT.pw, FT.ph);
          cellTex.needsUpdate = true;
          dstPos.set((cell % FCOLS) * FT.pw, Math.floor(cell / FCOLS) * FT.ph);
          renderer.copyTextureToTexture(cellTex, atlas, null, dstPos);
          res();
        };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      });
    }
    /* a person's head: the mesh (the first time), then the face markings */
    async function makeHead(p) {
      const h = p.head;
      loading++;
      try {
        const built = h.id == null ? H3.build(p.data) : { features: H3.features(p.data) };   // a new face only: just its markings
        if (h.id == null) {
          const addGeo = pieces => { const geo = headGeometry(THREE, pieces, h.cell); let gid;
            try { gid = heads.addGeometry(geo); } catch (e) { heads.optimize(); gid = heads.addGeometry(geo); }   // space of dropped heads is reclaimed when needed
            geo.dispose(); return gid; };
          /* hanging hair (pieces with a pin, house-head-3d.js): one mesh per pin, its origin at the pin, placed apart
             so it always hangs straight down (update()) */
          const groups = new Map(), fixed = [];
          for (const P of built.pieces) { if (!P.hang) { fixed.push(P); continue; } const key = P.hang.map(v => v.toFixed(2)).join(); if (!groups.has(key)) groups.set(key, { pin: P.hang, pieces: [] }); groups.get(key).pieces.push(P); }
          h.geo = addGeo(fixed);
          h.id = addHidden(h.geo);   // (shown once update() has placed it on the neck)
          h.hang = [...groups.values()].map(gp => {
            const pieces = gp.pieces.map(P => { const Q = Object.assign({}, P, { pos: P.pos.slice() }); for (let i = 0; i < Q.pos.length; i += 3) { Q.pos[i] -= gp.pin[0]; Q.pos[i + 1] -= gp.pin[1]; Q.pos[i + 2] -= gp.pin[2]; } return Q; });
            const geo = addGeo(pieces); return { pin: gp.pin, geo, id: addHidden(geo) };
          });
        }
        await paint(built.features, h.cell);
        if (h.dead) return;
        h.face = h.want; h.ready = true;
      } finally { loading--; }
    }
    /* the trunk: two smooth meshes per person (chest and belly; hips), made from the body's measurements
       (trunkPieces below), in the same BatchedMesh as the heads; rebuilt when the body or the clothes change */
    function trunkOf(p) {
      if (p.trunk) return p.trunk;
      const T = trunkPieces(p.spec), t = { ids: [], geos: [] };
      for (const pieces of [T.torso, T.pelvis]) {
        const geo = headGeometry(THREE, pieces, 0);
        let gid; try { gid = heads.addGeometry(geo); } catch (e) { heads.optimize(); gid = heads.addGeometry(geo); }
        t.geos.push(gid); t.ids.push(addHidden(gid)); geo.dispose();
      }
      return (p.trunk = t);
    }
    /* what the hands hold and the prop (house-items-three.js, if it is loaded): one mesh each, in the same BatchedMesh,
       made when the item, its colour or (for things sized to the floor: a microphone stand, a piano bench, a drum throne,
       a keyboard's stand) the height above the floor changes, and placed every frame:
         in the hand   in the hand's frame at the 2D grip point (10 px down the hand), turned about the palm's normal by
                       the grip angle (heldLeftGrip / heldRightGrip, or the item's own), as the 2D drawing turns it in the
                       picture; a handed instrument (guitar, violin …) in the right hand is its mirror image, as in 2D
         upright       standing straight up at the grip point, across the body (the box, the bongos, the accordion …)
         a stand       (cane items: the microphone stand) down to the floor when the hand is at a height a stand can
                       reach, otherwise across the fist, its base toward the floor, as in 2D
         a prop        on the floor under the hips, the person facing it (piano, drums, keyboard, microphone stand) */
    function itemPlan(p, g, held, x3) {
      const I = global.HouseItems3D; if (!I) return [];
      const d = p.data, S = p.spec, out = [], maxLen = (S.TH + S.SH + S.FT * 0.8 + S.WA + S.CH + 2 + 86 * S.HS) / 2;
      for (const [L, side, hk] of [['L', 1, 'left'], ['R', -1, 'right']]) {
        const id = held && held[hk], hf = g.hands && g.hands[L];
        if (!id || !hf || !I.has(id)) continue;
        const it = (HC.ITEMS && HC.ITEMS[id]) || {}, m = I.META[id] || {}, own = k => it[k] != null ? it[k] : m[k];
        const col = d[side > 0 ? 'heldLeftColor' : 'heldRightColor'] || own('col');
        const gs = d[side > 0 ? 'heldLeftGrip' : 'heldRightGrip'], grip = gs == null ? (own('grip') || 0) : gs;
        const mirror = !!own('handed') && side < 0;
        let mode = own('upright') ? 'up' : 'hand', phi = side * grip, len = 0;
        if (own('cane')) {
          len = hf.grip[1] - g.low;
          if (len <= maxLen && len >= maxLen * 0.35) { mode = 'up'; len = Math.round(len / 6) * 6; }
          else { mode = 'hand'; len = Math.round(maxLen); phi = hf.R[0][1] <= 0 ? 90 : -90; }
        }
        const rot = +((x3 || {})['item' + L + 'Rot'] || 0);   // the item turned about its own length (the 3D editors' item rotation)
        const nz = mode === 'hand' ? +(own('neck') || 0) : 0;   // a string instrument: its neck in the middle of the fist (house-items-three.js META)
        out.push({ k: L, key: [id, col, side, mirror, mode, len].join(), id, col, side, mirror, len, mode, phi, hf, rot, nz });
      }
      if (d.prop && I.hasProp(d.prop)) {
        const hipH = Math.max(0, Math.round(-g.low / 8) * 8), col = d.propColor || ((HC.PROPS && HC.PROPS[d.prop]) || {}).col || (I.META[d.prop] || {}).col;
        out.push({ k: 'P', key: ['prop', d.prop, col, hipH].join(), id: d.prop, col, hipH, mode: 'prop' });
      }
      return out;
    }
    function itemsOf(p, plan) {
      const I = global.HouseItems3D, st = p.items || (p.items = {}), want = new Set(plan.map(e => e.k));
      for (const k in st) if (!want.has(k)) { dropItem(st[k]); delete st[k]; }
      for (const e of plan) {
        let q = st[e.k];
        if (q && q.key !== e.key) { dropItem(q); q = null; delete st[e.k]; }
        if (!q) {
          const pieces = e.mode === 'prop' ? I.prop(THREE, e.id, { col: e.col, hipH: e.hipH }) : I.item(THREE, e.id, { col: e.col, side: e.side, mirror: e.mirror, len: e.len });
          if (!pieces) continue;
          const geo = headGeometry(THREE, pieces, 0);
          let gid; try { gid = heads.addGeometry(geo); } catch (err) { heads.optimize(); try { gid = heads.addGeometry(geo); } catch (err2) { gid = null; } }
          geo.dispose();
          if (gid == null) continue;   // no room left (raise the crowd's `items` option)
          // some of its points, for keeping it out of the body (itemFrame)
          const all = []; for (const P of pieces) if (!P.noHull) for (let i = 0; i < P.pos.length; i += 3) all.push([P.pos[i], P.pos[i + 1], P.pos[i + 2]]);
          const step = Math.max(1, Math.floor(all.length / 160)), samp = all.filter((_, i) => i % step === 0);
          q = st[e.k] = { key: e.key, geo: gid, id: addHidden(gid), samp };
        }
        q.e = e;
      }
      return st;
    }
    /* an item's frame (columns, and its origin), in the person's own stage px */
    function itemFrame(e, g, S, samp) {
      if (e.mode === 'prop') return { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1], o: [0, g.low, 0] };
      const R = e.hf.R, o = e.hf.grip;
      let F;
      if (e.mode === 'up') {   // upright, across the body (the torso's left–right, level)
        const t = e.hf.torso[0], l = Math.hypot(t[0], t[2]), X = l > 1e-3 ? [t[0] / l, 0, t[2] / l] : [1, 0, 0];
        F = { X, Y: [0, 1, 0], Z: [-X[2], 0, X[0]], o };
      } else {
        const r = e.phi * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        F = { X: [0, 1, 2].map(i => R[0][i] * c + R[1][i] * s), Y: [0, 1, 2].map(i => -R[0][i] * s + R[1][i] * c), Z: R[2], o };
      }
      if (e.rot) {   // turned about its own length (its y axis: along the fingers at grip 0, upright for an upright item), the same way in either hand
        const r = e.side * e.rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), X = F.X, Z = F.Z;
        F = { X: [0, 1, 2].map(i => X[i] * c - Z[i] * s), Y: F.Y, Z: [0, 1, 2].map(i => X[i] * s + Z[i] * c), o: F.o };
      }
      if (e.nz) {   // the neck through the fist: back by the neck's height over the instrument's face, to the fist's middle (0.2 px behind the palm's plane)
        const z = e.nz + 0.2; F = { X: F.X, Y: F.Y, Z: F.Z, o: [0, 1, 2].map(i => F.o[i] - F.Z[i] * z) };
      }
      return e.len === 0 && samp ? clearOfBody(F, g, S, samp) : F;
    }
    /* In 2D a held thing is simply drawn over the body (a cello or a guitar in front of the chest, a box or an accordion
       held at the hips, a boombox beside the thigh). Here, where it would go into the trunk or a thigh, it is first
       turned about the grip, its far end toward the front (so the hand stays on the neck of a cello), by as little as
       clears the body; if no turn up to 60° does (it is in the body right at the hand), it is moved forward instead, the
       torso's way (or back, if most of what is inside is behind the body's middle: an arm reaching behind). */
    function clearOfBody(F, g, S, samp) {
      const Rc = g.torsoR, w = g.torsoAt, Xt = Rc[0], Yt = Rc[1], Zt = Rc[2], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const B = Math.max(S.hw + S.lo, S.cw + S.ao) + 3, D = S.cw * DR * (S.td || 1) + S.ao + 3, y0 = -S.WA - 16, y1 = S.CH + 2;
      const thighs = ['L', 'R'].map(L => [g.pts['hip' + L], g.pts['knee' + L]]), TR = S.leg[0] + S.lo + 2.5;
      const test = F => {
        let fw = 0, bk = 0, n = 0, sumF = 0; const cen = [0, 0, 0];
        for (const v of samp) {
          const p = [F.o[0] + F.X[0] * v[0] + F.Y[0] * v[1] + F.Z[0] * v[2], F.o[1] + F.X[1] * v[0] + F.Y[1] * v[1] + F.Z[1] * v[2], F.o[2] + F.X[2] * v[0] + F.Y[2] * v[1] + F.Z[2] * v[2]];
          const d = [p[0] - w[0], p[1] - w[1], p[2] - w[2]], a = dot(d, Xt), h = dot(d, Yt), f = dot(d, Zt);
          let hit = false;
          if (h > y0 && h < y1 && Math.abs(a) < B) {   // the trunk: an ellipse across, front to back
            const e = D * Math.sqrt(1 - (a / B) * (a / B));
            if (Math.abs(f) < e) { hit = true; sumF += f; fw = Math.max(fw, e - f); bk = Math.max(bk, e + f); }
          }
          for (const [A, Bp] of thighs) {   // the thighs: round, hip to knee
            const ax = [Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]], L2 = dot(ax, ax) || 1, t = Math.max(0, Math.min(1, ((p[0] - A[0]) * ax[0] + (p[1] - A[1]) * ax[1] + (p[2] - A[2]) * ax[2]) / L2));
            const q = [p[0] - A[0] - ax[0] * t, p[1] - A[1] - ax[1] * t, p[2] - A[2] - ax[2] * t], qf = dot(q, Zt), side2 = dot(q, q) - qf * qf;
            if (side2 + qf * qf < TR * TR) { const e = Math.sqrt(TR * TR - side2); hit = true; sumF += qf; fw = Math.max(fw, e - qf); bk = Math.max(bk, e + qf); }
          }
          if (hit) { n++; cen[0] += p[0]; cen[1] += p[1]; cen[2] += p[2]; }
        }
        return { n, fw, bk, sumF, cen: n ? cen.map(c => c / n) : null };
      };
      const r0 = test(F);
      if (!r0.n) return F;
      // turn about the grip: the axis takes the far part toward the front
      const L = [r0.cen[0] - F.o[0], r0.cen[1] - F.o[1], r0.cen[2] - F.o[2]], ll = Math.hypot(L[0], L[1], L[2]);
      if (ll > 12 && r0.sumF / r0.n > -D * 0.3) {
        const ax = norm(cross(L, Zt));   // rotating L about this axis (right-handed) swings it toward +Zt
        const rotv = (v, A) => { const c = Math.cos(A), s = Math.sin(A), k = dot(ax, v), x = cross(ax, v); return [v[0] * c + x[0] * s + ax[0] * k * (1 - c), v[1] * c + x[1] * s + ax[1] * k * (1 - c), v[2] * c + x[2] * s + ax[2] * k * (1 - c)]; };
        for (let deg = 5; deg <= 60; deg += 5) {
          const A = deg * Math.PI / 180, G = { X: rotv(F.X, A), Y: rotv(F.Y, A), Z: rotv(F.Z, A), o: F.o };
          if (!test(G).n) return G;
        }
      }
      const k = r0.sumF / r0.n < -D * 0.3 ? -(r0.bk + 1) : r0.fw + 1;
      return Object.assign({}, F, { o: [F.o[0] + Zt[0] * k, F.o[1] + Zt[1] * k, F.o[2] + Zt[2] * k] });
    }
    function dropItem(q) { heads.deleteInstance(q.id); heads.deleteGeometry(q.geo); }
    function dropItems(p) { if (!p.items) return; for (const k in p.items) dropItem(p.items[k]); p.items = null; }
    function dropTrunk(p) { const t = p.trunk; if (!t) return; t.ids.forEach(i => heads.deleteInstance(i)); t.geos.forEach(g => heads.deleteGeometry(g)); p.trunk = null; }
    function dropHead(p) {
      const h = p.head; if (!h) return;
      h.dead = true;
      if (h.id != null) { heads.deleteInstance(h.id); heads.deleteGeometry(h.geo); }
      for (const q of h.hang || []) { heads.deleteInstance(q.id); heads.deleteGeometry(q.geo); }
      freeCells.push(h.cell); p.head = null;
    }

    const group = new THREE.Group(); group.name = 'house-characters';
    group.add(shadows, tubes, balls, palms, tubesL, ballsL, palmsL, heads);
    if (scene) scene.add(group);

    const people = [];
    function add(character, opts) {
      const p = { id: ++uid, data: null, spec: null, x: 0, y: 0, z: 0, facing: 0, action: 'stand', speed: 1, visible: true, t0: Math.random() * 10,
        set(v) { Object.assign(p, v); if (v.character) setChar(v.character); return p; }, head: null };
      setChar(character); Object.assign(p, opts || {});
      people.push(p); return p;
      function setChar(c) { p.data = HC.normalize(c); p.spec = bodySpec(HC, p.data); p.art = {}; dropHead(p); dropTrunk(p); dropItems(p); }
    }
    function remove(p) { const i = people.indexOf(p); if (i >= 0) people.splice(i, 1); dropHead(p); dropTrunk(p); dropItems(p); }

    /* ── every frame ── */
    const cam = new THREE.Vector3(), camDir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let nT = 0, nB = 0, nS = 0, nP = 0;
    const TM = tubes.instanceMatrix.array, TC = tubes.instanceColor.array, TT = tubes.geometry.attributes.aTaper.array;
    const PM = palms.instanceMatrix.array, PC = palms.instanceColor.array;
    const BM = balls.instanceMatrix.array, BC = balls.instanceColor.array, SM = shadows.instanceMatrix.array;
    function update(camera, time) {
      frame++; nT = nB = nS = nP = 0;
      camera.updateMatrixWorld(); camera.getWorldPosition(cam); camera.getWorldDirection(camDir);
      right.crossVectors(camDir, up).normalize();
      const ortho = !!camera.isOrthographicCamera, H = renderer ? renderer.getSize(new THREE.Vector2()).y : 600;
      lineUni.uOrtho.value = ortho ? 1 : 0;
      lineUni.uPx.value = ortho ? (camera.top - camera.bottom) / camera.zoom / H : 2 * Math.tan(camera.fov * Math.PI / 360) / H;
      const wants = [];
      for (const p of people) {
        if (!p.visible || nS >= MAX) continue;
        const t = (time + p.t0) * (p.speed || 1);
        const pose = poseFor(HC, p, t);
        const g = place(p.spec, pose, handsOf(HC, pose.held || p.data.held));
        const yaw = (p.facing || 0) * Math.PI / 180, cy = Math.cos(yaw), sy = Math.sin(yaw);   // (the 3D turn is the body's own: place())
        const ox = p.x || 0, oy = (p.y || 0) - g.low * K, oz = p.z || 0;
        p.placed = { g, ox, oy, oz, cy, sy };   // where everything went (for picking: house-character-view3d.js)
        // character local (stage px, y up) → world
        const W = (v, out, k) => { out[0] = (v[0] * cy + v[2] * sy) * k; out[1] = v[1] * k; out[2] = (-v[0] * sy + v[2] * cy) * k; return out; };
        const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], tr = [0, 0, 0];
        for (const s of g.parts) {
          W(s.X, a, K); W(s.Y, b, K); W(s.Z, c, K); W(s.at, tr, K);
          tr[0] += ox; tr[1] += oy; tr[2] += oz;
          if (s.tube) {
            if (nT >= TUBES) continue;
            const i = nT++;
            writeMat(TM, i, a, b, c, tr, s.r, s.len, s.r * (s.dr || 1));
            TT[i * 2] = s.t1; TT[i * 2 + 1] = s.t2 != null ? s.t2 : s.t1;
            setCol(TC, i, s.col);
          } else if (s.palm) {
            if (nP >= PALMS) continue;
            const i = nP++;
            writeMat(PM, i, a, b, c, tr, s.rx, s.ry, s.rz);
            setCol(PC, i, s.col);
          } else {
            if (nB >= BALLS) continue;
            const i = nB++;
            writeMat(BM, i, a, b, c, tr, s.rx, s.ry, s.rz);
            setCol(BC, i, s.col);
          }
        }
        // the trunk
        const trk = trunkOf(p);
        [[g.torsoR, g.torsoAt], [g.pelvisR, g.pelvisAt]].forEach(([R, at], k) => {
          const c0 = W(at, [0, 0, 0], K);
          W(R[0], a, K); W(R[1], b, K); W(R[2], c, K);
          hm.set(a[0], b[0], c[0], c0[0] + ox, a[1], b[1], c[1], c0[1] + oy, a[2], b[2], c[2], c0[2] + oz, 0, 0, 0, 1);
          heads.setMatrixAt(trk.ids[k], hm); heads.setVisibleAt(trk.ids[k], true);
        });
        trk.shown = frame;
        // what the hands hold, and the prop
        const plan = itemPlan(p, g, pose.held || p.data.held, pose.x3);
        if (plan.length || p.items) {
          const st = itemsOf(p, plan);
          for (const k in st) {
            const q = st[k], F = itemFrame(q.e, g, p.spec, q.samp), c0 = W(F.o, [0, 0, 0], K);
            W(F.X, a, K); W(F.Y, b, K); W(F.Z, c, K);
            hm.set(a[0], b[0], c[0], c0[0] + ox, a[1], b[1], c[1], c0[1] + oy, a[2], b[2], c[2], c0[2] + oz, 0, 0, 0, 1);
            heads.setMatrixAt(q.id, hm); heads.setVisibleAt(q.id, true); q.shown = frame;
          }
        }
        // shadow
        const si = nS++; writeMat(SM, si, [1, 0, 0], [0, 1, 0], [0, 0, 1], [ox, (p.ground != null ? p.ground : (p.y || 0)) + 0.004, oz], 1, 1, 1);   // ground: where the shadow falls, if not under the feet
        // the head: placed on the neck, turned with the trunk and the head tilt
        const face = p.data.eyebrows + '|' + p.data.eyes + '|' + p.data.mouth;
        if (!p.head && freeCells.length) p.head = { cell: freeCells.pop(), id: null, ready: false, want: face, face: null };
        const h = p.head;
        if (h) {
          h.want = face;
          if (h.face !== face && !h.queued) { h.queued = true; h.ready = h.id != null; wants.push({ p, dist: Math.hypot(cam.x - ox, cam.z - oz) }); }
          if (h.id != null && h.face !== null) {   // (a new head shows once its face is painted on: until then, the plain one)
            const hs = p.spec.HS * K, R = g.headR, c0 = W(g.head, [0, 0, 0], K);
            W(R[0], a, hs); W(R[1], b, hs); W(R[2], c, hs);
            hm.set(a[0], b[0], c[0], c0[0] + ox, a[1], b[1], c[1], c0[1] + oy, a[2], b[2], c[2], c0[2] + oz, 0, 0, 0, 1);
            heads.setMatrixAt(h.id, hm); heads.setVisibleAt(h.id, true); h.shown = frame;
            if (h.hang && h.hang.length) {
              /* hanging hair (tails, plaits, curls): pinned to the head, turned from hanging along the head's own −y toward
                 straight down — but not into the head: the part of that swing that would take it inward (toward the head's
                 middle, from where it is pinned) is held to HANG_IN; outward it swings freely */
              const an = [a[0] / hs, a[1] / hs, a[2] / hs], bn = [b[0] / hs, b[1] / hs, b[2] / hs], cn = [c[0] / hs, c[1] / hs, c[2] / hs];
              const dl = [-an[1], -bn[1], -cn[1]];   // down, in the head's frame
              for (const q of h.hang) {
                const pn = q.pin, oh = Math.hypot(pn[0], pn[2] + 4) || 1, out = [pn[0] / oh, 0, (pn[2] + 4) / oh];   // outward from the head's middle, level
                let d = dl.slice(); const inw = -(d[0] * out[0] + d[2] * out[2]);
                if (inw > HANG_IN) { d[0] += (inw - HANG_IN) * out[0]; d[2] += (inw - HANG_IN) * out[2]; const l = Math.hypot(d[0], d[1], d[2]) || 1; d = d.map(v => v / l); }
                // the turn taking −y to d (Rodrigues), as columns in the head's frame
                const cc = -d[1], k = [-d[2], 0, d[0]];   // −y × d
                let Rc;
                if (cc < -0.9999) Rc = [[1, 0, 0], [0, -1, 0], [0, 0, -1]];
                else {
                  const f = 1 / (1 + cc), Km = [[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]];
                  const R = [0, 1, 2].map(i => [0, 1, 2].map(j => (i === j ? 1 : 0) + Km[i][j] + f * (Km[i][0] * Km[0][j] + Km[i][1] * Km[1][j] + Km[i][2] * Km[2][j])));
                  Rc = [0, 1, 2].map(j => [R[0][j], R[1][j], R[2][j]]);   // its columns
                }
                const col = v => [a[0] * v[0] + b[0] * v[1] + c[0] * v[2], a[1] * v[0] + b[1] * v[1] + c[1] * v[2], a[2] * v[0] + b[2] * v[1] + c[2] * v[2]];
                const X = col(Rc[0]), Y = col(Rc[1]), Z = col(Rc[2]);
                const px = c0[0] + ox + a[0] * pn[0] + b[0] * pn[1] + c[0] * pn[2], py = c0[1] + oy + a[1] * pn[0] + b[1] * pn[1] + c[1] * pn[2], pz = c0[2] + oz + a[2] * pn[0] + b[2] * pn[1] + c[2] * pn[2];
                hm.set(X[0], Y[0], Z[0], px, X[1], Y[1], Z[1], py, X[2], Y[2], Z[2], pz, 0, 0, 0, 1);
                heads.setMatrixAt(q.id, hm); heads.setVisibleAt(q.id, true);
              }
            }
          }
        }
        if (!h || h.id == null || h.face === null) {   // while it is being made: a plain round head
          const R = g.headR, c0 = W(g.head, [0, 0, 0], K), r = 30 * p.spec.HS;
          if (nB < BALLS) { const i = nB++; W(R[0], a, K); W(R[1], b, K); W(R[2], c, K); c0[0] += ox; c0[1] += oy; c0[2] += oz; writeMat(BM, i, a, b, c, c0, r, r * 1.15, r); setCol(BC, i, p.spec.skin); }
        }
      }
      for (const p of people) {
        if (p.head && p.head.id != null && p.head.shown !== frame) { heads.setVisibleAt(p.head.id, false); for (const q of p.head.hang || []) heads.setVisibleAt(q.id, false); }
        if (p.trunk && p.trunk.shown !== frame) p.trunk.ids.forEach(i => heads.setVisibleAt(i, false));
        if (p.items) for (const k in p.items) if (p.items[k].shown !== frame) heads.setVisibleAt(p.items[k].id, false);
      }
      // make the heads still missing (or with a new expression), nearest first, a few a frame
      if (wants.length) queue.push(...wants);
      if (queue.length && renderer) {
        queue.sort((m, n) => m.dist - n.dist);
        const t0 = performance.now();   // a few heads a frame: about 5 ms each
        for (let k = 0; k < 6 && queue.length && loading < 6 && performance.now() - t0 < 8; k++) {
          const job = queue.shift(), h = job.p.head;
          if (!h || h.dead) continue;
          makeHead(job.p).then(() => { h.queued = false; });
        }
      }
      tubes.count = tubesL.count = nT; balls.count = ballsL.count = nB; shadows.count = nS;
      tubes.instanceMatrix.needsUpdate = tubes.instanceColor.needsUpdate = tubes.geometry.attributes.aTaper.needsUpdate = true;
      balls.instanceMatrix.needsUpdate = balls.instanceColor.needsUpdate = true;
      palms.count = palmsL.count = nP; palms.instanceMatrix.needsUpdate = palms.instanceColor.needsUpdate = true;
      tubesL.geometry.attributes.aTaper.needsUpdate = true;
      shadows.instanceMatrix.needsUpdate = true;
    }
    function stats() { return { people: people.length, parts: nT + nB, heads: people.filter(p => p.head && p.head.id != null).length, pending: queue.length + loading, drawCalls: 6 }; }
    function dispose() { group.removeFromParent(); [tubes, balls, palms, tubesL, ballsL, palmsL, shadows].forEach(m => { m.geometry.dispose(); m.material.dispose(); }); heads.dispose(); headMat.dispose(); atlas.dispose(); cellTex.dispose(); grad.dispose(); }
    /* probe(p, pose): where p's parts would go in that pose (as p.placed: local stage px, and how they map to the
       world), without drawing anything — for working out how a joint moves before moving it */
    function probe(p, pose) {
      const g = place(p.spec, pose, handsOf(HC, pose.held || p.data.held)), yaw = (p.facing || 0) * Math.PI / 180;
      return { g, ox: p.x || 0, oy: (p.y || 0) - g.low * K, oz: p.z || 0, cy: Math.cos(yaw), sy: Math.sin(yaw) };
    }
    return { add, remove, update, people, stats, dispose, group, probe };
  }
  let uid = 0;

  function writeMat(A, i, X, Y, Z, T, sx, sy, sz) {
    const o = i * 16;
    A[o] = X[0] * sx; A[o + 1] = X[1] * sx; A[o + 2] = X[2] * sx; A[o + 3] = 0;
    A[o + 4] = Y[0] * sy; A[o + 5] = Y[1] * sy; A[o + 6] = Y[2] * sy; A[o + 7] = 0;
    A[o + 8] = Z[0] * sz; A[o + 9] = Z[1] * sz; A[o + 10] = Z[2] * sz; A[o + 11] = 0;
    A[o + 12] = T[0]; A[o + 13] = T[1]; A[o + 14] = T[2]; A[o + 15] = 1;
  }
  /* colours are kept as linear rgb (three.js works in linear light) */
  const LIN = {};
  function lin(hex) {
    if (LIN[hex]) return LIN[hex];
    const n = parseInt(hex.slice(1), 16), f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return (LIN[hex] = [f(n >> 16), f((n >> 8) & 255), f(n & 255)]);
  }
  function setCol(A, i, c) { A[i * 3] = c[0]; A[i * 3 + 1] = c[1]; A[i * 3 + 2] = c[2]; }

  /* ── the body: sizes and colours, worked out once per person (as house-character.js's build) ── */
  function bodySpec(HC, d) {
    const kid = d.height === 0, hk = kid ? 0 : d.height - 1, wk = d.weight - 1, fem = d.bodyType === 'female' && !kid, KK = kid ? 0.8 : 1;
    const H = kid ? 0.72 : [0.86, 0.93, 1, 1.07, 1.14][hk], W = [0.82, 0.91, 1, 1.14, 1.3][wk] * (fem ? 0.93 : 1) * KK;
    const sw0 = [33, 36, 38, 41, 45][wk] * (fem ? 0.87 : 1) * KK, hw0 = [25, 28, 31, 37, 45][wk] * (fem ? 1.1 : 1) * KK * (kid ? 0.95 : 1);
    const cw = [27, 30, 32, 37, 43][wk] * (fem ? 0.92 : 1) * KK, ww = [21, 25, 28, 36, 46][wk] * (fem ? 0.82 : 1) * KK * (kid ? 1.05 : 1);
    const hx = hw0 * 0.5, HS = kid ? 0.9 : [0.96, 0.98, 1, 1.02, 1.04][hk];
    const nw = [8, 8.5, 9, 10, 11][wk] * (kid ? 0.85 : 1) * HS * ({ round: 1.05, square: 1.08, rectangle: 1.04, oblong: 0.95, heart: 0.9, diamond: 0.93, triangle: 1.1 }[d.faceShape] || 1);
    const dye = (g, c) => g && Object.assign({}, g, { col: c || g.col });
    let UG = dye(HC.UPPER[d.upperGarment], d.upperColor), LG = dye(HC.LOWER[d.lowerGarment], d.lowerColor), FW = dye(HC.FOOT[d.footwear], d.footwearColor);
    const swim = !!((UG && UG.swim) || (LG && LG.swim));
    if (swim && !UG && d.bodyType === 'female') UG = Object.assign({}, HC.UPPER.bikinitop, { col: LG.col });
    if (swim && !LG && UG && UG.bikini) LG = Object.assign({}, HC.LOWER.bikinibottom, { col: UG.col });
    const skin = (HC.SKIN.find(s => s.id === d.skin) || HC.SKIN[2]).hex;
    const sleeve = UG && UG.vest ? complement(UG.col) : UG && UG.col;
    const glove = d.accessories && d.accessories.length ? (d.gloveColor || HC.GLOVE_COL) : null;
    const C = x => lin(x);
    const bare = !UG && !LG && !FW;   // nothing on: the undersuit
    const top = UG ? (UG.bikini || UG.crop ? null : UG.col) : swim ? skin : SUIT;
    return {
      H, W, WA: 30 * H, CH: 84 * H, UA: 60 * H, FA: 54 * H, TH: 86 * H, SH: 82 * H, FT: 27.5 * (kid ? 0.8 : 1),
      shx: sw0 - 1, sw: sw0, cw, ww, hw: hw0, hx, fem, HS, nw, td: (fem ? [1, 1, 1, 1.15, 1.32] : [1, 1, 1, 1.17, 1.3])[wk],
      arm: [11 * W, 9 * W, 7 * W], leg: [Math.min(15 * W, hx + 2 + (W > 1 ? 4 : 0)), 11.5 * W, 8 * W], footR: 7 * Math.min(W, 1.12),
      ao: UG ? Math.min(UG.off, 3) : 0, lo: LG ? LG.off : 0,
      skin: C(skin),
      chest: C(UG ? UG.col : swim ? skin : SUIT), belly: C(top || skin),
      pelvis: C(LG ? LG.col : UG && (UG.onepiece || UG.tails) ? UG.col : swim ? skin : SUIT),
      armCov: UG ? UG.arm : swim ? 0 : 0.55, foreCov: UG ? (UG.fore || 0) : 0, sleeve: C(sleeve || SUIT),
      thighCov: LG ? (LG.skirt ? 0 : LG.thigh) : (UG && UG.onepiece) || swim ? 0 : 0.6, shinCov: LG && !LG.skirt ? (LG.shin || 0) : 0, legCol: C(LG ? LG.col : SUIT),
      foot: FW && FW.kind !== 'sandal' && FW.kind !== 'pump' ? C(FW.col) : C(skin), shoeOff: FW ? (FW.off || 0) : 0,
      pump: FW && FW.kind === 'pump' ? C(FW.col) : null,   // high heels: the shoe's colour (the foot itself is bare on top)
      hand: glove && /gloves/.test(d.accessories.join()) ? C(glove) : C(skin),
      thumbFlip: { L: !!d.thumbFlipL, R: !!d.thumbFlipR },   // the poser's "Reverse thumb position": the thumb on the hand's other edge
      skirts: [LG && LG.skirt ? { len: LG.skirt, flare: LG.flare || 0, col: C(LG.col), off: LG.off } : null,
               UG && UG.tails ? { len: UG.tails, flare: UG.flare || 0, col: C(UG.col), off: UG.off, tails: 1 } : null].filter(Boolean),
      bare
    };
  }
  const complement = hex => '#' + ((0xFFFFFF ^ parseInt(hex.slice(1), 16)) | 0x1000000).toString(16).slice(1);

  /* ── poses ── */
  function poseFor(HC, p, t) {
    const d = p.data, a = p.action;
    if (typeof a === 'function') return Object.assign({ turn: 0 }, a(t, p));
    if (a === 'walk' || a === 'run') return gait(t, a === 'run');
    if (a === 'wave') { const j = stand(t); Object.assign(j, { shoulderR: 125 + 4 * Math.sin(t * 7), elbowR: 55 + 25 * Math.sin(t * 7), wristR: 10 }); return { j, turn: 0 }; }
    if (a === 'stand' || a === undefined) return { j: stand(t), turn: 0 };
    const P = HC.POSES.find(q => q.id === a) || (HC.EMOTION_POSES || []).find(q => q.id === a);
    if (P) {
      if (P.face && !p._face) { Object.assign(d, P.face); p._face = 1; }
      const j = {}; HC.JOINTS.forEach(([k]) => { j[k] = P.joints[k] || 0; }); return { j, turn: P.turn || 0 };
    }
    return { j: Object.assign({}, d.joints), turn: d.torsoOrientation || 0, head: d.head, nod: d.headNod || 0, x3: p.x3 };
  }
  const STAND = { shoulderL: -8, elbowL: -5, shoulderR: 8, elbowR: 5 };
  function stand(t) { const s = Math.sin(t * 0.9); return Object.assign({ root: 1.2 * s, torso: -0.8 * s }, STAND); }
  /* a walk or run cycle, in profile (front–back) */
  function gait(t, run) {
    const ph = t * (run ? 9.5 : 6.4), s = Math.sin(ph), A = run ? 38 : 22;
    const knee = q => -(run ? 18 : 6) - (run ? 70 : 34) * Math.max(0, Math.cos(q));
    const j = { torso: run ? -10 : -3, hipL: A * s, hipR: -A * s, kneeL: knee(ph), kneeR: knee(ph + Math.PI),
      shoulderL: -(run ? 45 : 20) * s, shoulderR: (run ? 45 : 20) * s, elbowL: run ? 85 : 18, elbowR: run ? 85 : 18 };
    j.ankleL = 90 - j.hipL - j.kneeL; j.ankleR = 90 - j.hipR - j.kneeR;
    return { j, turn: -90 };
  }

  /* ── placing the parts for a pose ──
     All bones turn in one plane: the body's left–right plane for a front-view pose, its
     front–back plane for a profile pose. A turn of A degrees is clockwise as the 2D
     drawing shows it. Coordinates: stage px, x = the person's left, y up, z = forward. */
  /* the hand shapes: an empty hand rests, a hand holding something is closed round it, and the hand-shape
     "items" (house-character.js: hand_open, hand_point …) give their own */
  function handsOf(HC, held) {
    const kind = id => { if (!id) return 'rest'; const it = HC.ITEMS[id]; return it && it.hand ? it.hand : 'closed'; };
    held = held || {};
    return { L: kind(held.left), R: kind(held.right) };
  }
  function place(S, pose, hands) {
    hands = hands || { L: 'rest', R: 'rest' };
    const j = Object.assign({ root: 0, pelvis: 0, torso: 0, neck: 0 }, pose.j), prof = Math.abs(pose.turn || 0) >= 45;
    // e1: the drawing's right in 3D, v: toward the viewer of the drawing
    const e1 = prof ? [0, 0, pose.turn < 0 ? -1 : 1] : [1, 0, 0], v = prof ? [pose.turn < 0 ? 1 : -1, 0, 0] : [0, 0, 1];
    const rot = A => {   // the rotated x, y, z axes
      const r = A * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
      const f = p => { const a = p[0] * e1[0] + p[1] * e1[1] + p[2] * e1[2], b = p[1], w = p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
        const a2 = a * c + b * s, b2 = -a * s + b * c; return [a2 * e1[0] + w * v[0], b2 + a2 * e1[1] + w * v[1], a2 * e1[2] + w * v[2]]; };
      return [f([1, 0, 0]), f([0, 1, 0]), f([0, 0, 1])];
    };
    const mv = (R, p) => [R[0][0] * p[0] + R[1][0] * p[1] + R[2][0] * p[2], R[0][1] * p[0] + R[1][1] * p[1] + R[2][1] * p[2], R[0][2] * p[0] + R[1][2] * p[1] + R[2][2] * p[2]];
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], neg = a => [-a[0], -a[1], -a[2]];
    const parts = [], pts = [], PTS = {};   // PTS: the joints and the ends of the limbs, for picking (see probe)
    const FR = {};   // the parts' own frames (3×3 columns, local), for working out how a joint turns them (house-character-view3d.js)
    const HF = {};   // each hand's frame and grip point (for what it holds: house-items-three.js)
    // a tube from `at` along R's y (up) or −y (down), radius r1 → r2 (taper r2/r1), depth ratio dr
    const tube = (R, at, len, r1, r2, col, down, dr, t2) => parts.push(down
      ? { tube: 1, X: R[0], Y: neg(R[1]), Z: neg(R[2]), at, len, r: r1, t1: r2 / r1, t2: t2 != null ? t2 : r2 / r1, dr, col }
      : { tube: 1, X: R[0], Y: R[1], Z: R[2], at, len, r: r1, t1: r2 / r1, t2: t2 != null ? t2 : r2 / r1, dr, col });
    const ball = (R, at, rx, ry, rz, col) => parts.push({ X: R[0], Y: R[1], Z: R[2], at, rx, ry, rz, col });
    const palm = (R, at, rx, ry, rz, col) => parts.push({ palm: 1, X: R[0], Y: R[1], Z: R[2], at, rx, ry, rz, col });
    const mark = (p, r) => pts.push(p[1] - r);

    /* 3D extras (pose.x3, degrees; see the top): turns the 2D angles can't express */
    const X = pose.x3 || {};
    const cmp = (R, M) => [mv(R, M[0]), mv(R, M[1]), mv(R, M[2])];   // R, then M in R's own frame
    const axis = (u, A) => {   // rotation about unit axis u by A degrees (Rodrigues), as columns
      const r = A * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), k = 1 - c, [x, y, z] = u;
      return [[c + x * x * k, y * x * k + z * s, z * x * k - y * s], [x * y * k - z * s, c + y * y * k, z * y * k + x * s], [x * z * k + y * s, y * z * k - x * s, c + z * z * k]];
    };
    const UP = [0, 1, 0], AX = [1, 0, 0], AZ = [0, 0, 1], OUT = neg(e1);   // swinging about −e1 takes a hanging limb toward v
    const limbFrame = (R, A, swing, roll) => { let M = cmp(R, rot(A)); if (swing) M = cmp(M, axis(OUT, swing)); if (roll) M = cmp(M, axis(UP, roll)); return M; };
    /* the whole body: tipped toward the viewer (bodyTilt: about e1, which takes its up axis toward v), then
       leaned in the drawing's plane (the 2D root angle), then turned about its own long axis (turn) */
    let R0 = rot(j.root);
    if (X.bodyTilt) R0 = cmp(axis(e1, X.bodyTilt), R0);
    if (X.turn) R0 = cmp(R0, axis(UP, X.turn));
    let Rp = cmp(R0, rot(j.pelvis)), Rc = cmp(R0, rot(j.torso));
    if (X.torsoTilt) Rc = cmp(Rc, axis(e1, X.torsoTilt));   // the torso tipped toward the viewer, from the waist
    if (X.pelvisTwist) Rp = cmp(Rp, axis(UP, X.pelvisTwist));
    if (X.torsoTwist) Rc = cmp(Rc, axis(UP, X.torsoTwist));
    const waist = mv(R0, [0, S.WA, 0]), neck = add(waist, mv(Rc, [0, S.CH + 2, 0]));
    // trunk: drawn as two smooth meshes (trunkPieces), placed here: the chest and belly turn with the torso
    // from the waist joint, the hips with the pelvis from the root
    const pb = mv(Rp, [0, -4, 0]);
    mark(add(waist, mv(Rc, [0, S.CH + 2, 0])), 0);
    mark(pb, 15);
    // arms
    for (const [sd, L] of [[1, 'L'], [-1, 'R']]) {
      const [r1, r2, r3] = S.arm, ao = S.ao;
      const sh = add(waist, mv(Rc, [sd * S.shx, S.CH - 12, 0]));
      const Ru = limbFrame(Rc, j['shoulder' + L] || 0, X['shoulder' + L + 'Swing'], X['arm' + L + 'Roll']), elbow = add(sh, mv(Ru, [0, -S.UA, 0]));
      const Rf = cmp(Ru, rot(j['elbow' + L] || 0)), wrist = add(elbow, mv(Rf, [0, -S.FA, 0]));
      /* the hand: turned about the forearm (wrist roll), then bent in the drawing's plane (the 2D wrist angle), then
         out of it (wrist swing, + toward the picture's viewer): seen from the front that is deviation and then
         flexion; in profile, flexion and then deviation */
      let Rh = Rf; const wr = X['wrist' + L + 'Roll'], ws = X['wrist' + L + 'Swing'];
      if (wr) Rh = cmp(Rh, axis(UP, wr));
      Rh = cmp(Rh, rot(j['wrist' + L] || 0));
      if (ws) Rh = cmp(Rh, axis(OUT, ws));
      limb(Ru, sh, S.UA, r1, r2, S.armCov, ao, S.sleeve, S.skin);
      limb(Rf, elbow, S.FA, r2, r3, S.foreCov, ao, S.sleeve, S.skin);
      ball(Ru, sh, r1 + (S.armCov > 0 ? ao : 0), r1 + (S.armCov > 0 ? ao : 0), r1 + (S.armCov > 0 ? ao : 0), S.armCov > 0 ? S.sleeve : S.skin);
      const elbowCov = S.armCov >= 1 && S.foreCov > 0;
      ball(Rf, elbow, r2 + (elbowCov ? ao : 0), r2 + (elbowCov ? ao : 0), r2 + (elbowCov ? ao : 0), elbowCov ? S.sleeve : S.skin);
      // the wrist: a ball where the forearm meets the hand, so no gap opens between them however the wrist turns
      ball(Rf, wrist, r3 * 0.97, r3 * 0.97, r3 * 0.97, S.foreCov >= 1 ? S.sleeve : S.hand);
      ball(Rh, wrist, r3 * 0.92, r3 * 0.92, r3 * 0.92, S.hand);
      /* the thumb belongs to the hand: a left hand's thumb on its left edge, a right hand's on its right (palm toward
         the picture's viewer, fingers down), and it turns with the hand. No automatic flip as in 2D (where the thumb is
         moved to whichever edge faces the body): in 3D the wrist roll and the arm roll put it where it should be. */
      hand(Rh, wrist, hands[L] || 'rest', sd, S.hand, L);
      mark(wrist, 12);
      HF[L] = { R: Rh, grip: add(wrist, mv(Rh, [0, -10, 0])), torso: Rc };   // the 2D grip point: 10 px down the hand from the wrist
      Object.assign(PTS, { ['shoulder' + L]: sh, ['elbow' + L]: elbow, ['wrist' + L]: wrist, ['hand' + L]: add(wrist, mv(Rh, [0, -20, 0])) });
      Object.assign(FR, { ['upperArm' + L]: Ru, ['foreArm' + L]: Rf, ['hand' + L]: (hands[L] || 'rest') === 'rest' ? cmp(Rh, axis(UP, -sd * 90)) : Rh });   // (as the hand is drawn: a resting one turned palm in, see hand())
    }
    // legs
    for (const [sd, L] of [[1, 'L'], [-1, 'R']]) {
      const [r1, r2, r3] = S.leg, lo = S.lo;
      const hip = mv(Rp, [sd * S.hx, -2, 0]), sw = X['hip' + L + 'Swing'] || 0, rl = X['leg' + L + 'Roll'] || 0;
      /* the knee bends forward–back only, as a knee does: in profile that is the 2D knee angle as it is; seen from the
         front the 2D drawing bends it sideways (its knee flexion), so in 3D the same flexion takes the shin back out of
         the picture instead (sd × the 2D angle is the flexion, as the body pose sliders show it) */
      const kn = j['knee' + L] || 0;
      const Rt = limbFrame(Rp, j['hip' + L] || 0, sw, rl), Rs = cmp(Rt, prof ? rot(kn) : axis(OUT, -sd * kn)), knee = add(hip, mv(Rt, [0, -S.TH, 0])), ankle = add(knee, mv(Rs, [0, -S.SH, 0]));
      limb(Rt, hip, S.TH, r1, r2, S.thighCov, lo, S.legCol, S.skin);
      limb(Rs, knee, S.SH, r2 * 0.96, r3, S.shinCov, lo, S.legCol, S.skin);
      const kneeCov = S.thighCov >= 1 && S.shinCov > 0;
      ball(Rs, knee, r2 + (kneeCov ? lo : 0), r2 + (kneeCov ? lo : 0), r2 + (kneeCov ? lo : 0), kneeCov ? S.legCol : S.skin);
      // the foot: in profile it follows the ankle; seen from the front it points forward, a little out
      let FX, FY, FZ;
      if (prof) { const Ra = cmp(Rs, rot(j['ankle' + L] || 0)); FX = Ra[0]; FY = neg(Ra[1]); FZ = neg(Ra[2]); }
      else {   // the pelvis's way, with the leg's own swing and roll
        let Rf = Rp; if (sw) Rf = cmp(Rf, axis(OUT, sw)); if (rl) Rf = cmp(Rf, axis(UP, rl));
        FY = norm(mv(Rf, [sd * 0.18, -0.18, 1])); FX = norm(cross(mv(Rf, [0, 1, 0]), FY)); FZ = cross(FX, FY);
        // plantar flexion (+ toes down), here a 3D extra; in profile the 2D ankle angle does it
        const af = X['ankle' + L + 'Flex'];
        if (af) { const M = axis(FX, af); FY = mv(M, FY); FZ = mv(M, FZ); }
      }
      // the foot turned about the shin (+ toes out, either foot), in any view
      const aTurn = X['ankle' + L + 'Turn'];
      if (aTurn) { const M = axis(norm(mv(Rs, [0, 1, 0])), sd * aTurn); FX = mv(M, FX); FY = mv(M, FY); FZ = mv(M, FZ); }
      const fo = S.shoeOff, fa = S.footR + fo;
      const shinUp = mv(Rs, [0, 1, 0]);
      if (S.pump) {   // high heels tip the foot toe-down 20°, as in 2D: the heel stands on the stiletto, the toe on the floor
        const u = norm(add(shinUp, FY.map(q => -q * (shinUp[0] * FY[0] + shinUp[1] * FY[1] + shinUp[2] * FY[2]))));
        const c = Math.cos(20 * Math.PI / 180), s = Math.sin(20 * Math.PI / 180);
        FY = norm([FY[0] * c - u[0] * s, FY[1] * c - u[1] * s, FY[2] * c - u[2] * s]); FZ = cross(FX, FY);
      }
      /* the foot sits below the ankle as in 2D, where the ankle joint is about 23 px above the sole: the heel is
         HEEL px down the shin from the ankle, and the foot runs forward from there */
      const HEEL = 13 * (S.FT / 27.5), heel = add(ankle, mv(Rs, [0, -HEEL, 0]));
      ball(Rs, ankle, r3 + fo, r3 + fo, r3 + fo, S.foot);
      tube(Rs, heel, HEEL, fa, r3 + fo, S.foot, false);
      ball(Rs, heel, fa, fa, fa * 0.9, S.foot);
      const toe = add(heel, FY.map(q => q * S.FT));
      if (S.pump) parts.push({ tube: 1, X: FX, Y: FY, Z: FZ, at: heel, len: S.FT * 0.62, r: fa, t1: (fa + (6.8 - fa) * 0.62) / fa, dr: 0.8, col: S.foot });   // bare only as far as the shoe's throat
      else {
        parts.push({ tube: 1, X: FX, Y: FY, Z: FZ, at: heel, len: S.FT, r: fa, t1: (6.8 + fo) / fa, dr: 0.8, col: S.foot });
        ball([FX, FY, FZ], toe, 6.8 + fo, 6.8 + fo, (6.8 + fo) * 0.8, S.foot);
      }
      if (S.pump) {
        /* the pump: a shoe over the whole front of the foot (toes and the front of the dorsum), a cup round the heel,
           a thin sole under the arch between them, and a stiletto from the heel to the floor, thinning to a point.
           Only the instep shows, between the shoe's throat (just over halfway along the foot) and the ankle. */
        const pc = S.pump, Dn = norm(cross(FY, FX)), down = Dn[1] < 0 ? Dn : neg(Dn);   // toward the sole
        const along = k => add(heel, FY.map(q => q * S.FT * k));
        const r0 = fa + (6.8 - fa) * 0.46 + 0.9;   // the foot's half-width at the throat, plus the leather
        parts.push({ tube: 1, X: FX, Y: FY, Z: FZ, at: along(0.46), len: S.FT * 0.54, r: r0, t1: (6.8 + fo + 0.9) / r0, dr: 0.84, col: pc });   // the vamp
        ball([FX, FY, FZ], toe, 6.8 + fo + 0.9, 7.6, (6.8 + fo + 0.9) * 0.82, pc);                                   // the toe box, a little pointed
        ball(Rs, heel, fa + 0.9, fa + 1.2, fa * 0.9 + 0.9, pc);                                                        // the heel cup
        parts.push({ tube: 1, X: FX, Y: FY, Z: Dn, at: add(heel, down.map(q => q * fa * 0.62)), len: S.FT * 0.6, r: fa * 0.85, t1: 0.95, dr: 0.32, col: pc });   // the sole
        const stil = S.FT * Math.sin(20 * Math.PI / 180) + 6.8 - fa * 0.4, at = add(heel, mv(Rs, [0, -fa * 0.4, 0]));
        tube(Rs, add(at, FY.map(q => -q * fa * 0.3)), stil, 2.6, 0.55, pc, true);                 // the stiletto, at the back of the heel
        mark(add(at, mv(Rs, [0, -stil, 0])), 0);
      }
      mark(heel, fa); mark(toe, 6.8 + fo); mark(knee, r2);
      Object.assign(PTS, { ['hip' + L]: hip, ['knee' + L]: knee, ['ankle' + L]: ankle, ['heel' + L]: heel, ['toe' + L]: toe });
      Object.assign(FR, { ['thigh' + L]: Rt, ['shin' + L]: Rs });
      (S._k = S._k || {})[L] = { hip, knee, ankle };
    }
    // skirts, dresses, coat tails: a flared tube from the hips that keeps the legs inside it.
    // It flares just enough that no point of either leg above the hem pokes out of it, whatever the pose.
    for (const sk of S.skirts) {
      const tails = !!sk.tails;
      const startY = tails ? S.WA + 2 : S.WA * 0.35;          // coat tails start at the waist, over the trousers' top
      const len = S.TH * Math.min(sk.len, 1.9) + startY;
      const at = mv(Rp, [0, startY, 0]), dn = neg(Rp[1]);
      const top = Math.max(S.hw + sk.off, tails ? S.ww + S.ao + 1 : 0, tails ? S.hw + S.lo + 1.5 : 0) + 2, topz = top * DR * (S.td || 1);
      let rx = top + sk.flare, rz = topz + sk.flare * 0.6;
      // points along both legs (and their radii), in the skirt's own frame
      const smp = [];
      for (const L of ['L', 'R']) {
        const q = S._k[L], segs = [[q.hip, q.knee, S.leg[0] + S.lo, S.leg[1] + S.lo], [q.knee, q.ankle, S.leg[1] + S.lo, S.leg[2] + S.lo]];
        for (const [p0, p1, r0, r1] of segs) for (let t = 0; t <= 1; t += 0.2) {
          const p = [p0[0] + (p1[0] - p0[0]) * t - at[0], p0[1] + (p1[1] - p0[1]) * t - at[1], p0[2] + (p1[2] - p0[2]) * t - at[2]];
          const f = (p[0] * dn[0] + p[1] * dn[1] + p[2] * dn[2]) / len;
          if (f > 0.02 && f <= 1) smp.push([Math.abs(p[0] * Rp[0][0] + p[1] * Rp[0][1] + p[2] * Rp[0][2]), Math.abs(p[0] * Rp[2][0] + p[1] * Rp[2][1] + p[2] * Rp[2][2]), f, r0 + (r1 - r0) * t + 2]);
        }
      }
      // widen the hem a little at a time, along whichever axis the worst-poking point of a leg pokes out
      for (let it = 0; it < 60; it++) {
        let worst = 1, wx = 0;
        for (const [x, z, f, r] of smp) {
          const tx = Math.pow((x + r) / (top + (rx - top) * f), 2), tz = Math.pow((z + r) / (topz + (rz - topz) * f), 2);
          if (tx + tz > worst) { worst = tx + tz; wx = tx >= tz; }
        }
        if (worst <= 1) break;
        if (wx) rx *= 1.04; else rz *= 1.04;
      }
      // but no wider than a long skirt can swing: running in a gown, the legs come out of it
      rx = Math.min(rx, Math.max(top + sk.flare, 0.5 * len)); rz = Math.min(rz, Math.max(topz + sk.flare * 0.6, 0.6 * len));
      parts.push({ tube: 1, X: Rp[0], Y: dn, Z: neg(Rp[2]), at, len, r: top, t1: rx / top, t2: rz / topz, dr: DR * (S.td || 1), col: sk.col });   // as deep as the hips it covers (heavier people are deeper)
      // the join: a short tube from inside the trunk down to the hem's top, so seen from above there is no
      // open ring between the body and the skirt (where trousers under a coat would show)
      const yTop = tails ? S.WA + 16 : S.WA, rIn = S.ww + Math.min(S.ao, S.lo) - 0.8;
      parts.push({ tube: 1, X: Rp[0], Y: Rp[1], Z: Rp[2], at, len: yTop - startY, r: top, t1: rIn / top, t2: rIn / top, dr: DR * (S.td || 1), col: sk.col });
    }
    /* a hand, in its frame Rh: y up the arm (the fingers point down, −y), x across the palm, z out of the palm
       (+z; the knuckles are on −z). tx: which way (±x) the thumb sits. The shapes follow the 2D ones (house-character.js):
         rest      fingers together, a little curled, the thumb along them
         closed    a fist (an empty 'closed' hand, or one holding something)
         open      palm out, fingers spread, the thumb out to the side
         point / pointback   a fist with the index finger out (pointback: the back of the hand turned the other way) */
    function hand(Rh, wrist, kind, tx, col, L) {
      const sd = tx;
      if (S.thumbFlip && S.thumbFlip[L]) tx = -tx;
      if (kind === 'pointback') { kind = 'point'; tx = -tx; }
      /* an empty, resting hand hangs as a relaxed hand does: palm toward the body, thumb forward. The hand's frame (as the
         2D drawing has it, and as items are held) has the palm toward the body's front at rest, in any view, so the
         resting hand turns a quarter turn inward about the forearm */
      if (kind === 'rest') Rh = cmp(Rh, axis(UP, -sd * 90));
      const hw = Math.min(S.W, 1.12), at = (x, y, z) => add(wrist, mv(Rh, [x * hw, y, z]));
      const finger = (x, y, z, len, r, spread, curl) => {   // a tube from (x, y, z) down the hand, turned out by spread, curled by curl (+: toward the palm)
        let R = Rh; if (spread) R = cmp(R, axis(AZ, spread)); if (curl) R = cmp(R, axis(AX, -curl));
        tube(R, at(x, y, z), len, r, r * 0.85, col, true);
        ball(R, add(at(x, y, z), mv(R, [0, -len, 0])), r * 0.85, r * 0.85, r * 0.85, col);
      };
      const thumb = (y, len, out, curl) => finger(tx * 5.2, y, 0.5, len, 2.3 * hw, tx * out, curl);
      if (kind === 'closed' || kind === 'point') {
        palm(Rh, at(0, -9.2, -0.2), 6.6 * hw, 9, 5.4, col);                 // the fist: palm, folded fingers and knuckles, one piece
        thumb(-5, 7, 25, 35);
        if (kind === 'point') finger(tx * 3.2, -14, -1, 13, 1.9 * hw, -tx * 4, 0);
      } else if (kind === 'open') {
        palm(Rh, at(0, -8, 0), 6.4 * hw, 7.8, 3.4, col);                    // the palm, flat
        // the outer two (index, pinky) start further into the palm, where it is narrower, so no gap opens at their roots
        [[-4.5, 12.5, 12, -10.5], [-1.5, 11, 4, -14], [1.5, 10.5, -4, -14], [4.5, 12, -12, -10.5]].forEach(([x, len, sp, y]) =>
          finger(tx * x, y, 0, len, 1.75 * hw, -tx * sp, 0));
        thumb(-4, 9, 55, 0);
      } else {   // rest
        palm(Rh, at(0, -11.6, 0.4), 6.4 * hw, 11.4, 3.6, col);              // the palm and the fingers together, one piece
        thumb(-4, 9, 12, 10);
      }
      mark(at(0, -24, 0), 0);
    }
    function limb(R, at, len, ra, rb, cov, off, cc, skc) {
      if (cov <= 0) return tube(R, at, len, ra, rb, skc, true);
      if (cov >= 1) return tube(R, at, len, ra + off, rb + off, cc, true);
      const rm = ra + (rb - ra) * cov;
      tube(R, at, len * cov, ra + off, rm + off, cc, true);
      tube(R, add(at, mv(R, [0, -len * cov, 0])), len * (1 - cov), rm, rb, skc, true);
    }
    /* the neck and the head. Flexion (the 2D neck angle in profile, the nod from the front) and lateral flexion (the 2D
       neck angle from the front, the 3D head tilt in profile) are shared equally: the neck bends by half at its base,
       and the head bends by the other half at the head–neck anchor, ANCHOR px (× head size) up the neck — about halfway
       between the bottom of the head and the level of the ears; the head's centre is 50 px above the base of the neck.
       The nod and the tilt are about the head's own axes (after it turns to face its way); the 2D angle, in the
       drawing's plane. */
    const ANCHOR = 33;
    let yaw = X.headYaw || 0;   // the head's own turn: which way the 2D drawing has it face (pose.head), and the 3D extra
    if (pose.head) yaw += !prof ? ({ left: -90, right: 90 }[pose.head] || 0)
      : pose.turn < 0 ? ({ left: 0, right: 180, front: 90 }[pose.head] || 0) : ({ right: 0, left: 180, front: -90 }[pose.head] || 0);
    const nod = (pose.nod || 0) + (prof ? 0 : X.neckFlex || 0);   // the 3D neck flexion: front views (in profile the 2D neck angle does it)
    const half = R => {   // half the bend, in R's frame
      let M = cmp(R, rot((j.neck || 0) / 2));
      if (nod || X.headTilt) {
        if (yaw) M = cmp(M, axis(UP, yaw));
        if (nod) M = cmp(M, axis(AX, nod / 2));
        if (X.headTilt) M = cmp(M, axis(AZ, X.headTilt / 2));
        if (yaw) M = cmp(M, axis(UP, -yaw));
      }
      return M;
    };
    const Rn = half(Rc);
    tube(Rn, add(neck, mv(Rn, [0, -6, 0])), 40 * S.HS, S.nw + 1, S.nw, S.skin, false);
    const anchor = add(neck, mv(Rn, [0, ANCHOR * S.HS, 0]));
    let Rh = half(Rn);
    if (yaw) Rh = cmp(Rh, axis(UP, yaw));
    const head = add(anchor, mv(Rh, [0, (50 - ANCHOR) * S.HS, 0]));
    mark(head, 40 * S.HS);
    Object.assign(PTS, { root: [0, 0, 0], pelvis: pb, waist, neck, anchor, head, crown: add(head, mv(Rh, [0, 36 * S.HS, 0])),
      R: { arm: S.arm, leg: S.leg, foot: S.footR, chest: S.cw, hips: S.hw, neck: S.nw, head: 31 * S.HS } });
    Object.assign(FR, { body: R0, chest: Rc, pelvis: Rp, head: Rh });
    return { parts, pts: PTS, frames: FR, hands: HF, neck, head, headR: Rh, low: Math.min.apply(null, pts), torsoR: Rc, torsoAt: waist, pelvisR: Rp, pelvisAt: [0, 0, 0] };
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  /* ── the trunk, as two smooth lofted meshes ──
     Each is a stack of rounded cross-sections (a superellipse: wide and a little square, like the 2D
     drawing's torso), whose half-width and front and back depths follow smooth curves through the body's
     measurements: up from the waist joint to the shoulders (torso), and from below the hip joints up past
     the waist (pelvis; the two overlap there). Women: the waist narrowest just above the waist joint, the
     hips widest a little above the hip joints, the bust and the seat; heavier people: deeper, with a round
     belly. Coordinates are stage px, y up, z toward the front. */
  function trunkPieces(S) {
    const TD = DR * (S.td || 1), heavy = (S.td || 1) - 1, ao = S.ao, lo = S.lo;
    const wJ = S.fem ? S.ww + 1.5 : S.ww, FW = S.fem ? 5 : 4;
    const rMid = S.ww + (S.cw - S.ww) * (S.fem ? 0.4 : 0.55 / (1 - 34 / S.CH));
    const shw = Math.max(S.cw, S.shx + 2);
    /* a smooth curve through [y, v] points that never overshoots them (monotone cubic; flat beyond the ends) */
    const curve = P => {
      const n = P.length, d = [], m = [];
      for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
      for (let i = 0; i < n; i++) m.push(i === 0 || i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
      for (let i = 0; i < n - 1; i++) if (d[i]) {
        const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
        if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
      }
      return y => {
        if (y <= P[0][0]) return P[0][1];
        if (y >= P[n - 1][0]) return P[n - 1][1];
        let i = 0; while (P[i + 1][0] < y) i++;
        const h = P[i + 1][0] - P[i][0], t = (y - P[i][0]) / h, t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * P[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * P[i + 1][1] + (t3 - t2) * h * m[i + 1];
      };
    };
    const P = 2.15, N = 32;
    function loft(ys, w, f, b, col, capTop, capBot) {
      const piece = { pos: [], col: [], idx: [], nor: [], decal: 0 };
      const at = (th, y) => {   // a point of the surface
        const cs = Math.cos(th), sn = Math.sin(th);
        return [w(y) * Math.sign(cs) * Math.pow(Math.abs(cs), 2 / P), y, (sn >= 0 ? f(y) : b(y)) * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / P)];
      };
      ys.forEach((y, j) => {
        const c = col(y);
        for (let i = 0; i < N; i++) {
          const th = i / N * Math.PI * 2, p = at(th, y);
          // the normal, from the surface's slopes round the ring and up it (smooth across pieces and colours)
          const e = 0.02, u0 = at(th - e, y), u1 = at(th + e, y), v0 = at(th, y - 0.5), v1 = at(th, y + 0.5);
          const U = [u1[0] - u0[0], u1[1] - u0[1], u1[2] - u0[2]], V = [v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]];
          let nx = V[1] * U[2] - V[2] * U[1], ny = V[2] * U[0] - V[0] * U[2], nz = V[0] * U[1] - V[1] * U[0];
          if (nx * p[0] + nz * p[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
          { // shaded like the limbs, by which way it faces round the body (as a plain ellipse of this ring's size), and
            // not by its slope up and down except at the ends: the toon bands then run straight down the trunk, not in waves across it
            const l0 = Math.hypot(nx, ny, nz) || 1, cs = Math.cos(th), sn = Math.sin(th);
            const ex = cs, ez = sn / DR, el = Math.hypot(ex, ez) || 1;   // one shape for every ring, so the bands keep their place round the body
            const n0 = ny / l0, a0 = Math.min(1, Math.max(0, (Math.abs(n0) - 0.4) / 0.5));
            ny = n0 * a0 * a0 * (3 - 2 * a0); const sc = Math.sqrt(1 - ny * ny);   // only the steep ends (shoulders, crotch) tip up or down
            nx = ex / el * sc; nz = ez / el * sc;
          }
          const l = Math.hypot(nx, ny, nz) || 1;
          piece.pos.push(p[0], p[1], p[2]); piece.nor.push(nx / l, ny / l, nz / l);
          piece.col.push(c[0], c[1], c[2]);
        }
      });
      for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < N; i++) {
        const a = j * N + i, bq = j * N + (i + 1) % N, cq = (j + 1) * N + i, d = (j + 1) * N + (i + 1) % N;
        piece.idx.push(a, cq, bq, bq, cq, d);   // outward (checked: the normals point away from the axis)
      }
      const cap = (j, up) => {   // a flat centre point closes the end
        const y = ys[j], ci = piece.pos.length / 3, c = col(y); piece.pos.push(0, y + (up ? 1.5 : -1.5), (f(y) - b(y)) / 2); piece.col.push(c[0], c[1], c[2]); piece.nor.push(0, up ? 1 : -1, 0);
        for (let i = 0; i < N; i++) { const a = j * N + i, bq = j * N + (i + 1) % N; up ? piece.idx.push(ci, bq, a) : piece.idx.push(ci, a, bq); }
      };
      if (capTop) cap(ys.length - 1, true); if (capBot) cap(0, false);
      return piece;
    }
    const steps = (y0, y1, n) => Array.from({ length: n + 1 }, (_, i) => y0 + (y1 - y0) * i / n);
    /* torso: y from the waist joint */
    const CH = S.CH, bustY = CH - 35, bellyY = CH * 0.28;
    const tw = curve([[-8, wJ], [FW, S.ww], [CH * 0.55, rMid], [CH - 22, (S.cw + rMid) / 2 + 1], [CH - 12, shw], [CH - 4, shw - 2], [CH + 1, shw * 0.82], [CH + 4, shw * 0.5]].map(([y, v]) => [y, v + ao]));
    const bellyF = heavy > 0 ? 1 + heavy * (S.fem ? 0.2 : 0.4) : 1;   // a woman's front runs straighter from the bust to the hips
    const tfP = [[-8, wJ * TD], [FW, S.ww * TD], [bellyY, (S.ww + (rMid - S.ww) * 0.5) * TD * bellyF], [CH * 0.55, rMid * TD * (1 + heavy * 0.25)], [CH - 12, S.cw * TD], [CH + 1, S.cw * TD * 0.85], [CH + 4, S.cw * TD * 0.55]];
    if (S.fem) {   // the bust stands out in front of the chest
      const bump = 8.5 * S.W * (S.td || 1);
      const base = y => (rMid + (S.cw - rMid) * Math.max(0, Math.min(1, (y - CH * 0.55) / (CH - 12 - CH * 0.55)))) * TD;
      tfP.splice(3, 2, [bustY - 17, base(bustY - 17)], [bustY - 6, base(bustY - 6) + bump * 0.72], [bustY + 1, base(bustY + 1) + bump], [bustY + 9, base(bustY + 9) + bump * 0.62]);
      // above the bust the chest slopes back to the collarbone, as in 2D: however heavy, no deeper there than an average woman's
      tfP.splice(tfP.length - 2, 2, [CH - 7, S.cw * DR * 1.02 + bump * 0.08], [CH + 1, S.cw * DR * 0.78], [CH + 4, S.cw * DR * 0.5]);
    }
    const tf = curve(tfP.map(([y, v]) => [y, v + ao * TD])), tb = curve([[-8, wJ * TD], [FW, S.ww * TD], [CH * 0.5, rMid * TD], [CH - 12, S.cw * TD], [CH + 1, S.cw * TD * 0.85], [CH + 4, S.cw * TD * 0.55]].map(([y, v]) => [y, v + ao * TD]));
    const split = CH * 0.55, tys = steps(-8, CH + 4, 40);
    const torsoCol = y => (y < split ? S.belly : S.chest);
    let torso;
    if (S.belly === S.chest || String(S.belly) === String(S.chest)) torso = [loft(tys, tw, tf, tb, torsoCol, true, true)];
    else torso = [loft(steps(-8, split, 19), tw, tf, tb, () => S.belly, false, true), loft(steps(split, CH + 4, 21), tw, tf, tb, () => S.chest, true, false)];   // a sharp line where the top's colour changes
    /* pelvis: y from the root (the hip joints are 2 below it) */
    const hipR = S.hw, hipY = S.fem ? 13 : -4, WA = S.WA;
    const pw = curve((S.fem
      ? [[-18, hipR * 0.62], [-10, hipR * 0.86], [-2, hipR * 0.95], [hipY, hipR], [WA - 3, wJ + 1.5], [WA + 8, wJ]]
      : [[-18, hipR * 0.66], [-10, hipR * 0.9], [-4, hipR], [WA * 0.5, (hipR + wJ) / 2 + 1], [WA + 8, wJ]]).map(([y, v]) => [y, v + lo]));
    const pf = curve((S.fem
      ? [[-18, hipR * TD * 0.5], [-8, hipR * TD * (0.8 + heavy * 0.3)], [hipY, hipR * TD * (0.85 + heavy * 0.3)], [WA - 3, (wJ + 2) * TD * (1 + heavy * 0.15)], [WA + 8, wJ * TD]]
      : [[-18, hipR * TD * 0.55], [-8, hipR * TD * 0.9], [WA * 0.5, (hipR + wJ) / 2 * TD * (1 + heavy * 0.3)], [WA + 8, wJ * TD]]).map(([y, v]) => [y, v + lo * TD]));
    const pbk = curve((S.fem
      ? [[-18, hipR * TD * 0.6], [-6, hipR * TD * 1.02], [hipY - 4, hipR * TD * 0.95], [WA - 3, (wJ + 2) * TD], [WA + 8, wJ * TD]]
      : [[-18, hipR * TD * 0.6], [-6, hipR * TD * 1.0], [WA * 0.5, (hipR + wJ) / 2 * TD], [WA + 8, wJ * TD]]).map(([y, v]) => [y, v + lo * TD]));
    // above the waist joint, where it runs up under the torso, it tucks just inside it, so no edge shows
    const tuck = (pv, tv) => y => {
      const v = pv(y), k = Math.min(1, Math.max(0, (y - WA) / 5));
      return k ? v + (Math.min(v, tv(y - WA) - 1) - v) * k * k * (3 - 2 * k) : v;
    };
    // under a skirt, dress or coat tails it stays inside them (their tubes have flat sides, a little inside their round size)
    let pW = tuck(pw, tw), pF = tuck(pf, tf), pB = tuck(pbk, tb);
    for (const sk of S.skirts || []) {
      const startY = sk.tails ? WA + 2 : WA * 0.35;
      const top = Math.max(S.hw + sk.off, sk.tails ? S.ww + ao + 1 : 0, sk.tails ? S.hw + lo + 1.5 : 0) + 2, topz = top * TD;
      const inside = (v, lim) => y => y <= startY ? Math.min(v(y), lim * 0.92) : v(y);
      pW = inside(pW, top); pF = inside(pF, topz); pB = inside(pB, topz);
    }
    const pelvis = [loft(steps(-18, WA + 8, 26), pW, pF, pB, () => S.pelvis, false, true)];
    return { torso, pelvis };
  }

  /* ── a head's mesh, from its modelled pieces (house-head-3d.js) ──
     Normals per piece (pieces keep hard edges where they meet), then the outline: the same
     mesh again, reversed, marked aHull (the shader pushes it out and colours it dark). */
  function headGeometry(THREE, pieces, cell) {
    const pos = [], col = [], dec = [], idx = [], hw = [], pin = [];
    for (const P of pieces) {
      const o = pos.length / 3;
      for (let i = 0; i < P.pos.length / 3; i++) { hw.push(P.hangW ? P.hangW[i] : 0); const q = P.pin || [0, 0, 0]; pin.push(q[0], q[1], q[2]); }   // hair that hangs (see the shader)
      for (let i = 0; i < P.pos.length; i++) pos.push(P.pos[i]);
      for (let i = 0; i < P.col.length; i++) col.push(P.col[i]);
      for (let i = 0; i < P.pos.length / 3; i++) dec.push(P.decal);
      for (let i = 0; i < P.idx.length; i++) idx.push(P.idx[i] + o);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const n = pos.length / 3, nor = g.attributes.normal.array;
    if (pieces.every(P => P.nor)) { let k = 0; for (const P of pieces) for (let i = 0; i < P.nor.length; i++) nor[k++] = P.nor[i]; }   // smooth normals given (the trunk)
    const P2 = new Float32Array(n * 6), N2 = new Float32Array(n * 6), C2 = new Float32Array(n * 6), D2 = new Float32Array(n * 2), H2 = new Float32Array(n * 2), I2 = [];
    P2.set(pos); P2.set(pos, n * 3); N2.set(nor); N2.set(nor, n * 3); C2.set(col); C2.set(col, n * 3);
    D2.set(dec); H2.fill(1, n);
    for (let i = 0; i < idx.length; i += 3) I2.push(idx[i], idx[i + 1], idx[i + 2]);
    let t0 = 0;   // the outline: every piece's triangles again, reversed, except pieces with no outline (the eyeballs)
    for (const P of pieces) { const t1 = t0 + P.idx.length; if (!P.noHull) for (let i = t0; i < t1; i += 3) I2.push(idx[i] + n, idx[i + 2] + n, idx[i + 1] + n); t0 = t1; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P2, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N2, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(C2, 3));
    geo.setAttribute('aDecal', new THREE.BufferAttribute(D2, 1));
    geo.setAttribute('aHull', new THREE.BufferAttribute(H2, 1));
    geo.setAttribute('aCell', new THREE.BufferAttribute(new Float32Array(n * 2).fill(cell), 1));
    const HW = new Float32Array(n * 2), PN = new Float32Array(n * 6); HW.set(hw); HW.set(hw, n); PN.set(pin); PN.set(pin, n * 3);
    geo.setAttribute('aHang', new THREE.BufferAttribute(HW, 1));
    geo.setAttribute('aPin', new THREE.BufferAttribute(PN, 3));
    geo.setIndex(I2); g.dispose();
    return geo;
  }
  /* a placed point (local stage px) in the world, metres */
  const toWorld = (P, v) => [(v[0] * P.cy + v[2] * P.sy) * K + P.ox, v[1] * K + P.oy, (-v[0] * P.sy + v[2] * P.cy) * K + P.oz];
  global.HouseCharacterThree = { crowd, toWorld, METRES_PER_PX: K };
})(typeof window !== 'undefined' ? window : globalThis);
