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
     (person.lowPin: px, if set, where the floor is in the person's own px — instead of under the lowest point of the
      pose: a seated musician whose feet go up onto pedals stays on the bench)
     (person.blink = false: no blinking; else the face blinks by itself every few seconds, the eye markings repainted)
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

  /* ── necklines (the trunk's shader) ──
     A top's neckline, as the 2D drawing's chest front has it (house-character.js): an opening (U, V, or the open
     jacket's long trapezoid) filled with what shows through it (skin, the shirt under a jacket, a coat's lining), its
     lower edge outlined, and the lines and dots drawn on the front (a jacket's or coat's front edge, buttons, a shirt's
     placket, a hoodie's strings, a tie in a jacket's V). In the trunk's own coordinates (stage px, x the person's left,
     y up from the waist joint); Yd is how far below the neckline's top. Per person, 4 texels of uNeck (trunkPieces):
       0  kind (1 U, 2 V, 3 open jacket, 4 strings only), top y, depth, half-width at the top
       1  the opening's colour (linear), its edge line's width (0: none)
       2  the tie's colour, flags (1 tie, 2 front edge from the V down, 4 coat buttons, 8 jacket buttons,
          16 light front edge, 32 placket, 64 hoodie strings)
       3  the open jacket's half-width at the hem, the hem's depth (Yd), the placket's end (Yd), the chest's height */
  /* ── fabric patterns (house-character.js patDef): the second colour's share at p (stage px on the cloth), fw: fwidth(p);
     ctr: a floral's dark flower middles. Periods as in 2D: stripes 9, checks and dots 12, flowers 20 ── */
  const PAT_GLSL = `
    float hcStripe(float t, float w) { w = clamp(w, 0.002, 0.25); float f = fract(t);
      return smoothstep(-w, w, f) - smoothstep(0.5 - w, 0.5 + w, f) + smoothstep(1.0 - w, 1.0 + w, f); }
    float hcDot(vec2 v, float r, float w) { return 1.0 - smoothstep(r - w, r + w, length(v)); }
    float hcPat(float id, vec2 p, vec2 fw, out float ctr) {
      ctr = 0.0; float w = clamp(max(fw.x, fw.y) * 0.75, 0.05, 3.0);
      if (id < 1.5) return hcStripe(p.x / 9.0, fw.x * 0.75 / 9.0);
      if (id < 2.5) return hcStripe(p.y / 9.0, fw.y * 0.75 / 9.0);
      if (id < 3.5) { float a = hcStripe(p.x / 12.0, fw.x * 0.75 / 12.0), b = hcStripe(p.y / 12.0, fw.y * 0.75 / 12.0); return a * b + (1.0 - a) * (1.0 - b); }
      if (id < 4.5) { vec2 q = mod(p, 12.0); return max(hcDot(q - 3.0, 2.1, w), hcDot(q - 9.0, 2.1, w)); }
      vec2 q = mod(p, 20.0); float m = 0.0;
      for (int k = 0; k < 2; k++) { vec2 v = q - (k == 0 ? vec2(5.0) : vec2(15.0));
        for (int i = 0; i < 5; i++) { float t = float(i) * 1.25664; m = max(m, hcDot(v - 2.6 * vec2(cos(t), sin(t)), 1.9, w)); }
        ctr = max(ctr, hcDot(v, 1.5, w)); }
      return m;
    }
    float hcPeriod(float id) { return id < 2.5 ? 9.0 : id < 4.5 ? 12.0 : 20.0; }`;
  const NECK_GLSL = `
          if (dcl > 1.5 && dcl < 2.5 && vLoc.z > 0.0) {
            int ci = int(vCell + 0.5);
            vec4 n0 = texelFetch(uNeck, ivec2(0, ci), 0), n1 = texelFetch(uNeck, ivec2(1, ci), 0), n2 = texelFetch(uNeck, ivec2(2, ci), 0), n3 = texelFetch(uNeck, ivec2(3, ci), 0);
            int kind = int(n0.x + 0.5), fl = int(n2.w + 0.5);
            float X = vLoc.x, ax = abs(X), Yd = n0.y - vLoc.y, px = nkPx;
            vec3 c = diffuseColor.rgb, dk = c * 0.45;
            float sd = -1e4;
            if (kind == 1) { float w = n0.w, t = clamp((X / w + 1.0) * 0.5, 0.0, 1.0), dep = -1.0 + 2.0 * t * (1.0 - t) * (n0.z + 1.0); sd = min(dep - Yd, w - ax); }
            else if (kind == 2) { float a = n0.w, D = n0.z + 1.0; sd = (a * (1.0 - (Yd + 1.0) / D) - ax) * D / sqrt(D * D + a * a); }
            else if (kind == 3) { float a = n0.w, Hd = n3.y + 1.0, dw = n3.x - a; sd = (a + dw * clamp((Yd + 1.0) / Hd, 0.0, 1.0) - ax) * Hd / sqrt(Hd * Hd + dw * dw); }
            if (sd > -1e3) {
              c = mix(c, n1.rgb, smoothstep(-px, px, sd));
              if (n1.w > 0.0) c = mix(c, dk, (1.0 - smoothstep(n1.w * 0.5 - px, n1.w * 0.5 + px, abs(sd))) * step(-0.5, Yd));
            }
            if ((fl & 1) != 0 && Yd > 2.0 && sd > -1.0) {   // the tie: the knot, then the blade widening to the V's edge
              float hw = Yd < 8.0 ? 3.4 - (Yd - 2.0) * 0.2 : 2.2 + 0.04 * (Yd - 8.0), td = min(hw - ax, sd);
              c = mix(c, n2.rgb, smoothstep(-px, px, td));
              float tl = max(1.0 - smoothstep(0.45 - px, 0.45 + px, abs(hw - ax)), (1.0 - smoothstep(0.45 - px, 0.45 + px, abs(Yd - 8.0))) * step(ax, 2.2));
              c = mix(c, n2.rgb * 0.45, tl * step(-0.2, sd));
            }
            float ln = 1.0 - smoothstep(0.6 - px, 0.6 + px, ax);   // a line down the middle
            if ((fl & 2) != 0) c = mix(c, dk, ln * step(n0.z, Yd));
            if ((fl & 16) != 0) c = mix(c, vec3(0.49), ln * step(8.0, Yd));
            if ((fl & 32) != 0) c = mix(c, dk, ln * step(4.0, Yd) * step(Yd, n3.z));
            float bt = 1e4;
            if ((fl & 4) != 0) bt = min(length(vec2(X - 5.0, vLoc.y - n3.w * 0.4)), length(vec2(X - 5.0, vLoc.y - n3.w * 0.16)));
            if ((fl & 8) != 0) bt = min(length(vec2(X - 4.5, Yd - n0.z - 10.0)), length(vec2(X - 4.5, Yd - n0.z - 24.0)));
            c = mix(c, dk, 1.0 - smoothstep(1.9 - px, 1.9 + px, bt));
            if ((fl & 64) != 0) {   // a hoodie's strings
              float sl = max((1.0 - smoothstep(0.9 - px, 0.9 + px, abs(X + 4.0))) * step(9.0, Yd) * step(Yd, 27.0), (1.0 - smoothstep(0.9 - px, 0.9 + px, abs(X - 4.0))) * step(9.0, Yd) * step(Yd, 24.0));
              c = mix(c, vec3(0.87), sl);
            }
            diffuseColor.rgb = c;
          }`;
  /* a glint on metal, glass and the eyes: a small hard-edged highlight (toon-style) from a light up and to the right of
     the camera; added to the lit colour, so it stays white whatever the part's colour */
  /* (the light: a little up and to the right of the camera, so on an eye the glint falls where the 2D drawing's catchlight
     was, up and right of the iris's middle; SPEC_LO, SPEC_HI: how small the glint is, as cosines) */
  const SPEC_GLSL = k => `
#ifndef SPEC_L
#define SPEC_L vec3(0.2, 0.35, 0.9)
#endif
if (${k}) { vec3 Lh = normalize(SPEC_L), Hh = normalize(Lh + normalize(vViewPosition));
            float sp = smoothstep(SPEC_LO, SPEC_HI, dot(normalize(normal), Hh)); gl_FragColor.rgb += vec3(0.85) * sp * SPEC_W; }`;
  /* reflections (shine 3: metal, 4: a lacquer's clear coat): the stage round it, made up (no environment map): the floor,
     the red curtains, the dark hall above, the key and rim lights as bright spots and a band of lights overhead, seen the way
     the surface mirrors the view. Metal takes its own colour from what it reflects; a clear coat adds the reflection over
     the colour, more at a grazing angle (Fresnel). */
  const REFL_GLSL = `
if (vHull < 0.5 && lvl > 2.5) {
  vec3 nV = normalize(normal), vV = normalize(vViewPosition), rW = inverseTransformDirection(reflect(-vV, nV), viewMatrix);
  float ry = rW.y;
  vec3 env = mix(vec3(0.34, 0.2, 0.12), vec3(0.5, 0.16, 0.18), smoothstep(-0.3, 0.05, ry));
  env = mix(env, vec3(0.14, 0.13, 0.15), smoothstep(0.08, 0.5, ry));
  vec3 kL = normalize(vec3(-0.45, 0.72, 0.53)); env += vec3(1.0, 0.93, 0.8) * (1.8 * pow(max(dot(rW, kL), 0.0), 30.0) + 0.45 * pow(max(dot(rW, kL), 0.0), 4.0));
  env += vec3(0.75, 0.84, 1.0) * 0.8 * pow(max(dot(rW, normalize(vec3(0.47, 0.59, -0.71))), 0.0), 20.0);
  env += vec3(1.0, 0.95, 0.86) * 0.55 * smoothstep(0.6, 0.66, ry) * (1.0 - smoothstep(0.78, 0.84, ry));
  float fr = pow(1.0 - max(dot(nV, vV), 0.0), 4.0);
  vec3 lin = lvl < 3.5 ? diffuseColor.rgb * (0.35 + 1.6 * env) + env * fr * 0.35 : vec3(0.0);
  if (lvl < 3.5) gl_FragColor.rgb = mix(gl_FragColor.rgb, pow(max(lin, 0.0), vec3(1.0 / 2.2)), 0.8);
  else gl_FragColor.rgb += pow(env * (0.04 + 0.5 * fr), vec3(1.0 / 2.2)) * 0.4;
}`;
  /* a low-spec device (little memory, few cores, data saver on, or WebGL drawn by the CPU): no glints, to spare it */
  let lowSpecV = null;
  function lowSpec(renderer) {
    if (lowSpecV !== null) return lowSpecV;
    const n = global.navigator || {};
    let soft = false;
    try { const gl = renderer && renderer.getContext(), ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      soft = !!(ext && /swiftshader|llvmpipe|software|softpipe/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))); } catch (e) {}
    return (lowSpecV = soft || (n.deviceMemory && n.deviceMemory < 4) || (n.hardwareConcurrency && n.hardwareConcurrency < 4) || !!(n.connection && n.connection.saveData));
  }
  function crowd(THREE, o) {
    loadItems();
    o = o || {};
    /* glints on metal, glass, polished leather and the eyes (SPEC_GLSL): o.shine true / false, or left out for: on, unless the
       device is a low-spec one (lowSpec) */
    const SHINE = o.shine != null ? !!o.shine : !lowSpec(o.renderer);
    const spec = k => SHINE ? SPEC_GLSL(k) : '';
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
    /* a D: the half of a tube (or ball) toward its +z flattened into a squarer curve (a superellipse, power 4), so a shoe's
       upper is flat underneath and meets its sole; aShape 1. Tubes: the cross-section (x, z); balls: about z. */
    const DSHAPE = (tube) => `
      vec3 hcDp(vec3 p) { if (p.z <= 0.0) return p;
        ${tube ? 'return vec3(sign(p.x) * sqrt(abs(p.x)), p.y, sqrt(p.z));' : 'float r = length(p.xy); float r2 = sqrt(r); return vec3(r > 1e-4 ? p.xy * (r2 / r) : p.xy, sqrt(p.z));'} }
      vec3 hcDn(vec3 p, vec3 n) { if (p.z <= 0.0) return n; vec3 q = hcDp(p);
        ${tube ? 'return normalize(vec3(q.x * q.x * q.x, n.y, q.z * q.z * q.z));' : 'float r = length(q.xy); return normalize(vec3(q.xy * r * r, q.z * q.z * q.z));'} }`;
    const taperCode = 'vec3 transformed = vec3(position); transformed.xz *= mix(vec2(1.0), aTaper, position.y);';
    function bodyMat(taper) {
      const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad });
      m.onBeforeCompile = sh => {   // (aShine: 1 on jewellery and the watch's face, see SPEC_GLSL)
        /* a garment's pattern on the cloth: round the tube (or ball) a whole number of repeats, along it in px; a side stripe
           (id 6 + where the body's outside is, as a fraction of a turn) 3 px wide down the outside */
        sh.vertexShader = (taper ? TAPER : '') + 'attribute float aShape; attribute float aShine; attribute vec4 aPat; attribute vec2 aUv; varying float vShine; varying vec4 vPat; varying vec2 vFab; varying vec3 vLp; varying float vRr;\n'
          + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n if (aShape > 0.5) objectNormal = hcDn(position, objectNormal);')
          .replace('#include <begin_vertex>', (taper ? taperCode.replace('vec3 transformed = vec3(position);', 'vec3 transformed = aShape > 0.5 ? hcDp(position) : vec3(position);') : '#include <begin_vertex>\n if (aShape > 0.5) transformed = hcDp(position);') + `
          vShine = aShine; vPat = aPat; vLp = position; vRr = 1.0; vFab = vec2(0.0);
          #ifdef USE_INSTANCING
          if (aPat.w > 0.5) { float rr = length(instanceMatrix[0].xyz) / ${K.toFixed(8)}, ll = length(instanceMatrix[1].xyz) / ${K.toFixed(8)}, P = hcPeriodV(floor(aPat.w)), nn = max(1.0, floor(6.28319 * rr / P + 0.5));
            vRr = rr; vFab = vec2(aUv.x * nn * P, ${taper ? 'aUv.y * ll' : 'aUv.y * 3.14159 * ll'}); }
          #endif`).replace('void main() {', 'float hcPeriodV(float id) { return id < 2.5 ? 9.0 : id < 4.5 ? 12.0 : 20.0; }\n' + DSHAPE(taper) + '\nvoid main() {');
        sh.fragmentShader = 'varying float vShine; varying vec4 vPat; varying vec2 vFab; varying vec3 vLp; varying float vRr;\n' + PAT_GLSL + '\n#define SPEC_W (vShine > 1.5 ? 0.6 : 1.0)\n#define SPEC_LO (vShine > 1.5 ? 0.986 : 0.95)\n#define SPEC_HI (vShine > 1.5 ? 0.996 : 0.968)\n'
          + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          { vec2 fw = fwidth(vFab);
            if (vPat.w > 0.5) { float id = floor(vPat.w), ctr = 0.0, m;
              if (id > 5.5) { float ph0 = fract(vPat.w) * 6.28319 - 3.14159, a = atan(vLp.z, vLp.x), dd = abs(mod(a - ph0 + 3.14159, 6.28319) - 3.14159) * vRr; m = 1.0 - smoothstep(0.9, 2.1, dd); }
              else m = hcPat(id, vFab, fw, ctr);
              diffuseColor.rgb = mix(diffuseColor.rgb, vPat.rgb, m); diffuseColor.rgb = mix(diffuseColor.rgb, vPat.rgb * 0.33, ctr); } }`)
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + spec('vShine > 0.5'));
      };
      m.customProgramCacheKey = () => (taper ? 'hc3-taper' : 'hc3-plain') + (SHINE ? '' : '-matte');
      return m;
    }
    /* the outline: the back faces, pushed out along the normal by LINE screen pixels */
    const lineUni = { uLine: { value: LINE }, uPx: { value: 0.002 }, uOrtho: { value: 0 } };
    function lineMat(taper) {
      return new THREE.ShaderMaterial({
        uniforms: lineUni, side: THREE.BackSide, clipping: true,   // (clipping planes clip the outline too)
        vertexShader: (taper ? TAPER : '') + `
          #include <clipping_planes_pars_vertex>
          uniform float uLine, uPx, uOrtho; varying vec3 vCol; attribute float aShape;
          ${DSHAPE(taper)}
          void main(){
            vec3 p = aShape > 0.5 ? hcDp(position) : position;${taper ? ' p.xz *= mix(vec2(1.0), aTaper, position.y);' : ''}
            vec3 nrm = aShape > 0.5 ? hcDn(position, normal) : normal;
            mat4 im = instanceMatrix;
            vec3 s = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
            vec3 n = normalize(mat3(modelMatrix) * (mat3(im) * (nrm / (s * s))));
            vec4 wp = modelMatrix * im * vec4(p, 1.0);
            float d = uOrtho > 0.5 ? 1.0 : length(cameraPosition - wp.xyz);
            wp.xyz += n * uLine * uPx * d;
            vec4 mvPosition = viewMatrix * wp;
            gl_Position = projectionMatrix * mvPosition;
            #include <clipping_planes_vertex>
            #ifdef USE_INSTANCING_COLOR
              vCol = instanceColor;
            #else
              vCol = vec3(0.3);
            #endif
          }`,
        fragmentShader: `#include <clipping_planes_pars_fragment>
          varying vec3 vCol; void main(){
          #include <clipping_planes_fragment>
          gl_FragColor = vec4(vCol * 0.42, 1.0);
          #include <colorspace_fragment>
        }`
      });
    }
    function instanced(geo, mat, n, taper) {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      if (taper) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 2).fill(1), 2); a.setUsage(THREE.DynamicDrawUsage); m.geometry = geo.clone(); m.geometry.setAttribute('aTaper', a); }
      { const a = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); a.setUsage(THREE.DynamicDrawUsage); m.geometry.setAttribute('aShine', a); }
      { const a = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); a.setUsage(THREE.DynamicDrawUsage); m.geometry.setAttribute('aShape', a); }   // 1: a D (DSHAPE)
      { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); m.geometry.setAttribute('aPat', a);   // a garment's pattern: its second colour, the pattern (see PAT_GLSL)
        if (!m.geometry.attributes.aUv) m.geometry.setAttribute('aUv', m.geometry.attributes.uv); }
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
    const ATLAS = o.atlas || ATLAS_PX;
    const NH = o.heads || 420;
    /* the face markings are painted at up to 3× their base size (H3.FEAT: 140 × 160 px a face), as sharp as the atlas
       allows while it still holds a cell for every head (o.heads): 3× for a few people, about 1.3× for 420 at 4096 px.
       o.faceRes caps it. Mipmapped, so faces far off stay smooth instead of shimmering. */
    const FT = H3.FEAT, fit = r => Math.floor(ATLAS / (Math.round(FT.pw * r / 4) * 4)) * Math.floor(ATLAS / (Math.round(FT.ph * r / 4) * 4));
    let RES = Math.min(o.faceRes || 3, ATLAS / FT.ph); while (RES > 0.25 && fit(RES) < NH) RES -= 0.05;
    const CW = Math.round(FT.pw * RES / 4) * 4, CHH = Math.round(FT.ph * RES / 4) * 4;
    const FCOLS = Math.floor(ATLAS / CW), FCELLS = FCOLS * Math.floor(ATLAS / CHH);
    const atlas = new THREE.DataTexture(null, ATLAS, ATLAS);
    atlas.colorSpace = THREE.SRGBColorSpace; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter;
    atlas.generateMipmaps = true;   // (so the GPU texture has its mipmap levels)
    atlas.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;
    atlas.needsUpdate = true;   // allocated on the GPU now (no pixels yet); pictures are copied in cell by cell
    if (renderer) renderer.initTexture(atlas);
    atlas.mipmapsAutoUpdate = false;   // the mipmaps are made again once a frame after faces were painted (update()), not once per face
    let mipDirty = false;
    function remip() {
      mipDirty = false; const tp = renderer.properties.get(atlas); if (!tp.__webglTexture) return;
      const gl = renderer.getContext(); renderer.state.bindTexture(gl.TEXTURE_2D, tp.__webglTexture); gl.generateMipmap(gl.TEXTURE_2D); renderer.state.unbindTexture();
    }
    /* the necklines (trunkPieces): 4 texels a person, read by the trunk's shader (aCell is its row) */
    const neckTex = new THREE.DataTexture(new Float32Array(6 * MAX * 4), 6, MAX, THREE.RGBAFormat, THREE.FloatType);   // a row a person: 4 texels the neckline, 2 the top's and bottom's patterns
    neckTex.minFilter = neckTex.magFilter = THREE.NearestFilter; neckTex.needsUpdate = true;
    const neckRows = Array.from({ length: MAX }, (_, i) => MAX - 1 - i);
    const headMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad, vertexColors: true });
    const HANG_MAX = 35 * Math.PI / 180;
    const HANG_IN = Math.sin(12 * Math.PI / 180);   // tails, plaits and curls: how far they may swing inward, toward the head   // long hair below the jaw: how far it may swing from the head toward hanging straight down
    headMat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, lineUni, { uAtlas: { value: atlas }, uNeck: { value: neckTex }, uCell: { value: new THREE.Vector2(CW / ATLAS, CHH / ATLAS) }, uCols: { value: FCOLS }, uF: { value: new THREE.Vector4(FT.x0, FT.y0, FT.w, FT.h) } });
      sh.vertexShader = 'attribute float aPat; varying float vPatS; attribute vec2 aUv3; varying vec2 vUv3;\nattribute float aDecal; attribute float aCell; attribute float aHull; attribute float aHang; attribute vec3 aPin; uniform float uLine, uPx, uOrtho; varying vec3 vLoc; varying vec3 vNo; varying float vDecal; varying float vCell; varying float vHull;\n' +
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
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n if (aHang > 0.0) transformed = mix(transformed, aPin + hangQ * (transformed - aPin), aHang);\n vLoc = position; vNo = normal; vDecal = aDecal; vCell = aCell; vHull = aHull; vPatS = aPat; vUv3 = aUv3;')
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
      sh.fragmentShader = 'varying float vPatS; varying vec2 vUv3;\n' + PAT_GLSL + '\nuniform sampler2D uAtlas; uniform highp sampler2D uNeck; uniform vec2 uCell; uniform float uCols; uniform vec4 uF; varying vec3 vLoc; varying vec3 vNo; varying float vDecal; varying float vCell; varying float vHull;\n' +
        sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          float lvl = floor((vDecal + 0.5) / 10.0), shn = step(0.5, lvl), shn2 = 1.0 - step(0.5, abs(lvl - 2.0)), dcl = vDecal - 10.0 * lvl, wDec = 0.0, tA = 0.0;   // (aDecal + 10: shiny, + 20: a softer, smaller glint, as polished leather's; see SPEC_GLSL)
          vec2 uv = vec2((vLoc.x - uF.x) / uF.z, (-vLoc.y - uF.y) / uF.w), uvX = dFdx(uv) * uCell, uvY = dFdy(uv) * uCell;   // (derivatives outside the branches: the mipmap level)
          float nkPx = 0.5 * (fwidth(vLoc.x) + fwidth(vLoc.y)) + 1e-4;
          vec2 uv3X = dFdx(vUv3) * uCell, uv3Y = dFdy(vUv3) * uCell;
          if (dcl > 2.5 && dcl < 3.5) {   // a printed page: its picture over it
            vec4 t3 = textureGrad(uAtlas, (vec2(mod(vCell, uCols), floor(vCell / uCols)) + clamp(vUv3, 0.0, 1.0)) * uCell, uv3X, uv3Y);
            diffuseColor.rgb = mix(diffuseColor.rgb, t3.rgb, t3.a);
          }
          /* a garment's pattern on the trunk: round it (the angle about its middle, a whole number of repeats round) and down
             it in px; a bottom's side stripe down the side seams of the hips */
          float pA = atan(vLoc.x, vLoc.z), pFa = min(fwidth(pA), fwidth(atan(-vLoc.x, -vLoc.z))), pFy = fwidth(vLoc.y);
          if (vPatS > 0.5 && vHull < 0.5) {
            int pci = int(vCell + 0.5); vec4 pt = texelFetch(uNeck, ivec2(vPatS > 1.5 ? 5 : 4, pci), 0);
            float pid = mod(pt.w, 100.0), circ = floor(pt.w / 100.0), ctr = 0.0, m = 0.0;
            if (pid > 5.5) { if (vPatS > 1.5 && vLoc.y > -16.0) m = 1.0 - smoothstep(0.9, 2.1, abs(vLoc.z)); }
            else if (pid > 0.5) { float P = hcPeriod(pid), nn = max(1.0, floor(circ / P + 0.5)), k = nn * P / 6.28319;
              m = hcPat(pid, vec2(pA * k, -vLoc.y), vec2(pFa * k, pFy), ctr); }
            diffuseColor.rgb = mix(diffuseColor.rgb, pt.rgb, m); diffuseColor.rgb = mix(diffuseColor.rgb, pt.rgb * 0.33, ctr);
          }
          ${NECK_GLSL}
          if (dcl > 0.5 && dcl < 1.5) {   // the face markings, laid on the front of the face only
            if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
              vec4 t = textureGrad(uAtlas, (vec2(mod(vCell, uCols), floor(vCell / uCols)) + uv) * uCell, uvX, uvY);
              float w = (shn > 0.5 ? min(1.0, t.a / 0.9) : t.a) * smoothstep(-0.1, 0.35, normalize(vNo).z);   // (an eye's white and iris are drawn 90% opaque: full here)
              diffuseColor.rgb = mix(diffuseColor.rgb, t.rgb, w); wDec = w; tA = t.a;
            }
          }`).replace('#include <dithering_fragment>', `#include <dithering_fragment>
          if (vHull > 0.5) gl_FragColor = linearToOutputTexel(vec4(vColor.rgb * 0.42, 1.0));
          /* on an eye: only on its white and iris (drawn 90% opaque, 99% one over the other: the pupil, lashes and lid lines over
             them are opaque, house-head-3d.js), and as
             small as the 2D catchlight (0.7 across an eyeball about 6 round: the normal within about 6.5° of the half-way vector) */
          #define SPEC_W (dcl > 0.5 ? wDec * (1.0 - smoothstep(0.993, 0.997, tA)) : shn2 > 0.5 ? 0.55 : 1.0)
          #define SPEC_LO (dcl > 0.5 ? 0.9958 : shn2 > 0.5 ? 0.978 : 0.95)
          #define SPEC_L (shn2 > 0.5 ? vec3(0.55, 0.8, 0.35) : vec3(0.2, 0.35, 0.9))   // (a helmet's glint: up on its crown, clear of the visor)
          #define SPEC_HI (dcl > 0.5 ? 0.9972 : shn2 > 0.5 ? 0.994 : 0.968)
          ${spec('vHull < 0.5 && shn > 0.5')}
          ${SHINE ? REFL_GLSL : ''}`);   // (on an eye, only where the eye is drawn: not on the lid)
    };
    headMat.customProgramCacheKey = () => 'hc3-head-geo' + (SHINE ? '' : '-matte');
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
    const cellCanvas = document.createElement('canvas'); cellCanvas.width = CW; cellCanvas.height = CHH;
    const cellCtx = cellCanvas.getContext('2d'), cellTex = new THREE.CanvasTexture(cellCanvas);
    cellTex.colorSpace = THREE.SRGBColorSpace;
    const dstPos = new THREE.Vector2(), hm = new THREE.Matrix4();
    function paint(svg, cell) {
      return new Promise(res => {
        const img = new Image();
        img.onload = img.onerror = () => {
          cellCtx.clearRect(0, 0, CW, CHH);
          if (img.width) cellCtx.drawImage(img, 0, 0, CW, CHH);
          cellTex.needsUpdate = true;
          dstPos.set((cell % FCOLS) * CW, Math.floor(cell / FCOLS) * CHH);
          renderer.copyTextureToTexture(cellTex, atlas, null, dstPos);
          mipDirty = true;
          res();
        };
        // drawn at the cell's own size (the SVG's width and height), so it is rasterized sharp, not scaled up
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/^(<svg[^>]*?) width="[\d.]+" height="[\d.]+"/, `$1 width="${CW}" height="${CHH}"`));
      });
    }
    /* a person's head: the mesh (the first time), then the face markings */
    async function makeHead(p) {
      const h = p.head;
      loading++;
      try {
        /* a new face only: just its markings (the eyeballs are the same whatever the eyes' shape: house-head-3d.js), painted
           as h.want says (the brows, the eyes, a blink's closed eyes, the mouth) */
        let old = null; const want = h.want, [wb, we, wm] = want.split('|'), fd = Object.assign({}, p.data, { eyebrows: wb, eyes: we, mouth: wm });
        const built = h.id == null ? H3.build(fd) : { features: H3.features(fd) };
        if (h.id == null) {
          const addGeo = pieces => { const geo = headGeometry(THREE, pieces, h.cell); let gid;
            try { gid = heads.addGeometry(geo); } catch (e) { heads.optimize(); gid = heads.addGeometry(geo); }   // space of dropped heads is reclaimed when needed
            geo.dispose(); return gid; };
          /* hanging hair (pieces with a pin, house-head-3d.js): one mesh per pin, its origin at the pin, placed apart
             so it always hangs straight down (update()) */
          const groups = new Map(), fixed = [];
          const glassP = built.pieces.filter(P => P.glass);
          if (h.glass) { glass.deleteInstance(h.glass.id); glass.deleteGeometry(h.glass.geo); h.glass = null; }
          if (glassP.length) { const gg = glassGeometry(THREE, glassP); let gid; try { gid = glass.addGeometry(gg); } catch (e) { glass.optimize(); gid = glass.addGeometry(gg); }
            gg.dispose(); const id = glass.addInstance(gid); glass.setVisibleAt(id, false); h.glass = { geo: gid, id }; }
          for (const P of built.pieces) { if (P.glass) continue; if (!P.hang) { fixed.push(P); continue; } const key = P.hang.map(v => v.toFixed(2)).join(); if (!groups.has(key)) groups.set(key, { pin: P.hang, pieces: [] }); groups.get(key).pieces.push(P); }
          h.geo = addGeo(fixed);
          h.id = addHidden(h.geo);   // (shown once update() has placed it on the neck)
          h.hang = [...groups.values()].map(gp => {
            const pieces = gp.pieces.map(P => { const Q = Object.assign({}, P, { pos: P.pos.slice() }); for (let i = 0; i < Q.pos.length; i += 3) { Q.pos[i] -= gp.pin[0]; Q.pos[i + 1] -= gp.pin[1]; Q.pos[i + 2] -= gp.pin[2]; } return Q; });
            const geo = addGeo(pieces); return { pin: gp.pin, geo, id: addHidden(geo) };
          });
        }
        if (old) {   // the old head stays shown until the new one has been placed (update())
          h.swap = old; }
        await paint(built.features, h.cell);
        if (h.dead) return;
        h.face = want; h.ready = true;
      } finally { loading--; }
    }
    /* the trunk: two smooth meshes per person (chest and belly; hips), made from the body's measurements
       (trunkPieces below), in the same BatchedMesh as the heads; rebuilt when the body or the clothes change */
    function trunkOf(p) {
      if (p.trunk) return p.trunk;
      const T = trunkPieces(p.spec), t = { ids: [], geos: [] };
      if (p.neckRow == null && neckRows.length) p.neckRow = neckRows.pop();
      const row = p.neckRow != null ? p.neckRow : 0;
      if (p.neckRow != null) {
        const D = neckTex.image.data; D.set(T.neck || new Float32Array(16), row * 24);
        for (const k of [1, 2]) { const P = p.spec.pats[k], o = row * 24 + 12 + k * 4;   // texel 4 the top's, 5 the bottom's: second colour, id + 100 × round the trunk
          D[o] = P ? P.c2[0] : 0; D[o + 1] = P ? P.c2[1] : 0; D[o + 2] = P ? P.c2[2] : 0; D[o + 3] = P ? P.id + 100 * p.spec.patC : 0; }
        neckTex.needsUpdate = true; }
      else for (const P of T.torso.concat(T.pelvis)) if (P.pat) P.pat.fill(0);   // (no row left: plain)
      if (p.neckRow == null) for (const P of T.torso) if (P.decal === 2) P.decal = 0;   // (no row left: plain)
      for (const pieces of [T.torso, T.pelvis]) {
        const geo = headGeometry(THREE, pieces, row);
        let gid; try { gid = heads.addGeometry(geo); } catch (e) { heads.optimize(); gid = heads.addGeometry(geo); }
        t.geos.push(gid); t.ids.push(addHidden(gid)); geo.dispose();
      }
      if (T.tie) {   // the tie: its own mesh, its origin at the knot, so it can hang (update())
        const pin = T.tie.pin, pieces = T.tie.pieces.map(P => Object.assign({}, P, { pos: P.pos.map((v, i) => v - pin[i % 3]) }));
        const geo = headGeometry(THREE, pieces, row); let gid; try { gid = heads.addGeometry(geo); } catch (e) { heads.optimize(); gid = heads.addGeometry(geo); }
        geo.dispose(); t.geos.push(gid); t.ids.push(addHidden(gid)); t.tie = { pin, id: t.ids[t.ids.length - 1] };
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
        out.push({ k: L, key: [id, col, side, mirror, mode, len, d.name || ''].join(), id, col, side, mirror, len, mode, phi, hf, rot, nz, d });   // (d: a printed page's photo is chosen by the holder's name)
      }
      if (d.prop && I.hasProp(d.prop)) {
        const hipH = Math.max(0, Math.round(-g.low / 8) * 8), col = d.propColor || ((HC.PROPS && HC.PROPS[d.prop]) || {}).col || (I.META[d.prop] || {}).col;
        out.push({ k: 'P', key: ['prop', d.prop, col, hipH, Math.round(S.hw)].join(), id: d.prop, col, hipH, hw: S.hw, mode: 'prop' });   // (hw: skis and a snowboard sit under the feet)
      }
      return out;
    }
    /* sitting in a vehicle (house-items-three.js META[id].seat: the seat's height over the road): the body is lifted so the
       seat is under the hips and the wheels are on the floor (the vehicle is built from the hips down: see vehicle()) */
    function liftOf(p, g) {
      const I = global.HouseItems3D, id = p.data && p.data.prop, m = I && id && I.META[id];
      if (!m || m.seat == null || !I.hasProp(id)) return 0;
      const hipH = Math.max(0, Math.round(-g.low / 8) * 8); return m.seat - (hipH - 13);
    }
    function itemsOf(p, plan) {
      const I = global.HouseItems3D, st = p.items || (p.items = {}), want = new Set(plan.map(e => e.k));
      for (const k in st) if (!want.has(k)) { dropItem(st[k]); delete st[k]; }
      for (const e of plan) {
        let q = st[e.k];
        if (q && q.key !== e.key) { dropItem(q); q = null; delete st[e.k]; }
        if (!q) {
          const pieces = e.mode === 'prop' ? I.prop(THREE, e.id, { col: e.col, hipH: e.hipH, hw: e.hw }) : I.item(THREE, e.id, { col: e.col, side: e.side, mirror: e.mirror, len: e.len, d: e.d });
          if (!pieces) continue;
          /* a printed page (P.tex, decal 3): its picture painted into a face cell of its own, if one is free (else plain) */
          let tcell = null; const texP = pieces.find(P => P.tex);
          if (texP) { if (freeCells.length && renderer) tcell = freeCells.pop(); else for (const P of pieces) if (P.tex) P.decal = 0; }
          /* see-through parts (a vehicle's windows, P.glass) go in the glass mesh, as eyewear lenses do */
          const glassP = pieces.filter(P => P.glass); let gq = null;
          if (glassP.length) { const gg = glassGeometry(THREE, glassP); let ggid = null; try { ggid = glass.addGeometry(gg); } catch (e) { try { glass.optimize(); ggid = glass.addGeometry(gg); } catch (e2) { ggid = null; } }
            gg.dispose(); if (ggid != null) { const gi = glass.addInstance(ggid); glass.setVisibleAt(gi, false); gq = { geo: ggid, id: gi }; } }
          const geo = headGeometry(THREE, pieces.filter(P => !P.glass), tcell != null ? tcell : 0);
          let gid; try { gid = heads.addGeometry(geo); } catch (err) { heads.optimize(); try { gid = heads.addGeometry(geo); } catch (err2) { gid = null; } }
          geo.dispose();
          if (gid == null) { if (gq) { glass.deleteInstance(gq.id); glass.deleteGeometry(gq.geo); } continue; }   // no room left (raise the crowd's `items` option)
          // some of its points, for keeping it out of the body (itemFrame)
          const all = []; for (const P of pieces) if (!P.noHull) for (let i = 0; i < P.pos.length; i += 3) all.push([P.pos[i], P.pos[i + 1], P.pos[i + 2]]);
          const step = Math.max(1, Math.floor(all.length / 160)), samp = all.filter((_, i) => i % step === 0);
          q = st[e.k] = { key: e.key, geo: gid, id: addHidden(gid), samp, cell: tcell, ready: tcell == null, glass: gq };
          if (tcell != null) { const qq = q; paint(texP.tex, tcell).then(() => { qq.ready = true; }); }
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
    function dropItem(q) { heads.deleteInstance(q.id); heads.deleteGeometry(q.geo); if (q.glass) { glass.deleteInstance(q.glass.id); glass.deleteGeometry(q.glass.geo); q.glass = null; } if (q.cell != null) { freeCells.push(q.cell); q.cell = null; } }
    function dropItems(p) { if (!p.items) return; for (const k in p.items) dropItem(p.items[k]); p.items = null; }
    function dropTrunk(p) { const t = p.trunk; if (!t) return; t.ids.forEach(i => heads.deleteInstance(i)); t.geos.forEach(g => heads.deleteGeometry(g)); p.trunk = null; }
    function dropHead(p) {
      const h = p.head; if (!h) return;
      h.dead = true;
      if (h.id != null) { heads.deleteInstance(h.id); heads.deleteGeometry(h.geo); }
      if (h.glass) { glass.deleteInstance(h.glass.id); glass.deleteGeometry(h.glass.geo); h.glass = null; }
      for (const q of h.hang || []) { heads.deleteInstance(q.id); heads.deleteGeometry(q.geo); }
      if (h.swap) { heads.deleteInstance(h.swap.id); heads.deleteGeometry(h.swap.geo); for (const q of h.swap.hang || []) { heads.deleteInstance(q.id); heads.deleteGeometry(q.geo); } h.swap = null; }
      freeCells.push(h.cell); p.head = null;
    }

    const group = new THREE.Group(); group.name = 'house-characters';
    /* glass (eyewear lenses, house-head-3d.js P.glass): see-through, tinted, with the light's highlight and a sheen that
       grows toward the edges (a reflection of the sky), one instance per head, placed with it */
    const glassMat = new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, shininess: 120, specular: SHINE ? 0xffffff : 0x000000 });
    glassMat.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        { vec3 vd = normalize(vViewPosition); float fr = pow(1.0 - abs(dot(normalize(normal), vd)), 3.0);
          float sky = smoothstep(-0.2, 0.9, normalize(normal).y) * 0.25;
          outgoingLight = mix(outgoingLight, vec3(1.0), clamp(fr * 0.55 + sky, 0.0, 0.8));
          diffuseColor.a = clamp(diffuseColor.a + fr * 0.5 + sky * 0.5, 0.0, 1.0); }
        #include <opaque_fragment>`);
    };
    glassMat.customProgramCacheKey = () => 'hc3-glass';
    const glass = new THREE.BatchedMesh(NH + NI, NH * 400 + NI * 600, NH * 1200 + NI * 1200, glassMat);   // eyewear lenses, and vehicles' windows
    glass.perObjectFrustumCulled = false; glass.frustumCulled = false; glass.renderOrder = 2;
    group.add(shadows, tubes, balls, palms, tubesL, ballsL, palmsL, heads, glass);
    if (scene) scene.add(group);

    const people = [];
    function add(character, opts) {
      const p = { id: ++uid, data: null, spec: null, x: 0, y: 0, z: 0, facing: 0, action: 'stand', speed: 1, visible: true, t0: Math.random() * 10,
        set(v) { Object.assign(p, v); if (v.character) setChar(v.character); return p; }, head: null };
      setChar(character); Object.assign(p, opts || {});
      people.push(p); return p;
      function setChar(c) { p.data = HC.normalize(c); p.spec = bodySpec(HC, p.data); p.art = {}; dropHead(p); dropTrunk(p); dropItems(p); }
    }
    function remove(p) { const i = people.indexOf(p); if (i >= 0) people.splice(i, 1); dropHead(p); dropTrunk(p); dropItems(p); if (p.neckRow != null) { neckRows.push(p.neckRow); p.neckRow = null; } }

    /* ── every frame ── */
    const cam = new THREE.Vector3(), camDir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let nT = 0, nB = 0, nS = 0, nP = 0;
    const TM = tubes.instanceMatrix.array, TC = tubes.instanceColor.array, TT = tubes.geometry.attributes.aTaper.array;
    const PM = palms.instanceMatrix.array, PC = palms.instanceColor.array;
    const BM = balls.instanceMatrix.array, BC = balls.instanceColor.array, SM = shadows.instanceMatrix.array;
    const TSH = tubes.geometry.attributes.aShine.array, BSH = balls.geometry.attributes.aShine.array;
    const TPA = tubes.geometry.attributes.aPat.array, BPA = balls.geometry.attributes.aPat.array;
    const TDS = tubes.geometry.attributes.aShape.array, BDS = balls.geometry.attributes.aShape.array;
    // a part's pattern (aPat): its garment's second colour and pattern, or nothing
    const setPat = (A, i, S, s) => { const k = S.patOf && S.patOf.get(s.col), P = k && S.pats[k], o = i * 4;
      if (!P) { A[o + 3] = 0; return; } A[o] = P.c2[0]; A[o + 1] = P.c2[1]; A[o + 2] = P.c2[2]; A[o + 3] = P.id === 6 ? 6 + (s.ph != null ? s.ph : 0.5) : P.id; };
    function update(camera, time) {
      frame++; nT = nB = nS = nP = 0;
      if (mipDirty && renderer) remip();
      camera.updateMatrixWorld(); camera.getWorldPosition(cam); camera.getWorldDirection(camDir);
      right.crossVectors(camDir, up).normalize();
      const ortho = !!camera.isOrthographicCamera, H = renderer ? renderer.getSize(new THREE.Vector2()).y : 600;
      lineUni.uOrtho.value = ortho ? 1 : 0;
      lineUni.uPx.value = ortho ? (camera.top - camera.bottom) / camera.zoom / H : 2 * Math.tan(camera.fov * Math.PI / 360) / H;
      const wants = [], nowS = performance.now() / 1000;   // (real time, for blinking)
      for (const p of people) {
        if (!p.visible || nS >= MAX) continue;
        const t = (time + p.t0) * (p.speed || 1);
        const pose = poseFor(HC, p, t);
        const g = place(p.spec, pose, handsOf(HC, pose.held || p.data.held));
        if (p.lowPin != null) g.low = p.lowPin;   // (a performer whose feet leave the floor for pedals: the floor stays where it was)
        const yaw = (p.facing || 0) * Math.PI / 180, cy = Math.cos(yaw), sy = Math.sin(yaw);   // (the 3D turn is the body's own: place())
        /* pose.shift (px, the person's own frame): the whole body moved, as when a performer sways over planted feet */
        const sh = pose.shift, ox = (p.x || 0) + (sh ? (sh[0] * cy + sh[2] * sy) * K : 0), oy = (p.y || 0) - g.low * K + liftOf(p, g) * K + (sh ? sh[1] * K : 0), oz = (p.z || 0) + (sh ? (-sh[0] * sy + sh[2] * cy) * K : 0);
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
            TT[i * 2] = s.t1; TT[i * 2 + 1] = s.t2 != null ? s.t2 : s.t1; TSH[i] = s.shine || 0; setPat(TPA, i, p.spec, s); TDS[i] = s.dshape ? 1 : 0;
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
            setCol(BC, i, s.col); BSH[i] = s.shine || 0; setPat(BPA, i, p.spec, s); BDS[i] = s.dshape ? 1 : 0;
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
        if (trk.tie) {
          /* the tie hangs from its knot as hair and earrings do: from lying down the chest toward straight down, but never into
             the chest (no swing toward the torso's back), and at most 70° from the chest */
          const R = g.torsoR, c0 = W(g.torsoAt, [0, 0, 0], K); W(R[0], a, K); W(R[1], b, K); W(R[2], c, K);
          let d = [-a[1] / K, -b[1] / K, -c[1] / K];   // down, in the torso's frame
          if (d[2] < 0) { d[2] = 0; const l = Math.hypot(d[0], d[1]) || 1; d = [d[0] / l, d[1] / l, 0]; if (l < 1e-3) d = [0, -1, 0]; }
          const lim = Math.cos(70 * Math.PI / 180); if (-d[1] < lim) { const h = Math.hypot(d[0], d[2]) || 1, s2 = Math.sin(70 * Math.PI / 180); d = [d[0] / h * s2, -lim, d[2] / h * s2]; }
          const cc = -d[1], kx = [-d[2], 0, d[0]];
          let Rc;
          if (cc < -0.9999) Rc = [[1, 0, 0], [0, -1, 0], [0, 0, -1]];
          else { const f = 1 / (1 + cc), Km = [[0, -kx[2], kx[1]], [kx[2], 0, -kx[0]], [-kx[1], kx[0], 0]];
            const M = [0, 1, 2].map(i => [0, 1, 2].map(j => (i === j ? 1 : 0) + Km[i][j] + f * (Km[i][0] * Km[0][j] + Km[i][1] * Km[1][j] + Km[i][2] * Km[2][j])));
            Rc = [0, 1, 2].map(j => [M[0][j], M[1][j], M[2][j]]); }
          const col = v => [a[0] * v[0] + b[0] * v[1] + c[0] * v[2], a[1] * v[0] + b[1] * v[1] + c[1] * v[2], a[2] * v[0] + b[2] * v[1] + c[2] * v[2]];
          const X = col(Rc[0]), Y = col(Rc[1]), Z = col(Rc[2]), pn = trk.tie.pin, pw = col(pn);
          hm.set(X[0], Y[0], Z[0], c0[0] + ox + pw[0], X[1], Y[1], Z[1], c0[1] + oy + pw[1], X[2], Y[2], Z[2], c0[2] + oz + pw[2], 0, 0, 0, 1);
          heads.setMatrixAt(trk.tie.id, hm); heads.setVisibleAt(trk.tie.id, true);
        }
        // what the hands hold, and the prop
        const plan = itemPlan(p, g, pose.held || p.data.held, pose.x3);
        if (plan.length || p.items) {
          const st = itemsOf(p, plan);
          for (const k in st) {
            const q = st[k], F = itemFrame(q.e, g, p.spec, q.samp), c0 = W(F.o, [0, 0, 0], K);
            W(F.X, a, K); W(F.Y, b, K); W(F.Z, c, K);
            hm.set(a[0], b[0], c[0], c0[0] + ox, a[1], b[1], c[1], c0[1] + oy, a[2], b[2], c[2], c0[2] + oz, 0, 0, 0, 1);
            heads.setMatrixAt(q.id, hm); heads.setVisibleAt(q.id, q.ready !== false); q.shown = frame;   // (a page shows once its picture is on)
            if (q.glass) { glass.setMatrixAt(q.glass.id, hm); glass.setVisibleAt(q.glass.id, true); }
          }
        }
        // shadow
        const si = nS++; writeMat(SM, si, [1, 0, 0], [0, 1, 0], [0, 0, 1], [ox, (p.ground != null ? p.ground : (p.y || 0)) + 0.004, oz], 1, 1, 1);   // ground: where the shadow falls, if not under the feet
        // the head: placed on the neck, turned with the trunk and the head tilt
        /* blinking (person.blink !== false): the eyes close for 0.14 s every 2–6 s of real time, now and then twice;
           not when they are closed already, nor far from the camera */
        let eyes = p.data.eyes;
        if (p.blink !== false && eyes !== 'closed' && eyes !== 'happy') {
          const B = p._blink || (p._blink = { next: nowS + 1 + Math.random() * 3, until: 0 });
          if (nowS > B.next && Math.hypot(cam.x - ox, cam.z - oz) < 9) { B.until = nowS + 0.14; B.next = nowS + (Math.random() < 0.15 ? 0.3 : 2 + Math.random() * 4); }
          if (nowS < B.until) eyes = 'closed';
        }
        const face = p.data.eyebrows + '|' + eyes + '|' + p.data.mouth;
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
            if (h.glass) { glass.setMatrixAt(h.glass.id, hm); glass.setVisibleAt(h.glass.id, true); }
            if (h.swap && h.ready) { heads.deleteInstance(h.swap.id); heads.deleteGeometry(h.swap.geo); for (const q of h.swap.hang || []) { heads.deleteInstance(q.id); heads.deleteGeometry(q.geo); } h.swap = null; }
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
          if (nB < BALLS) { const i = nB++; W(R[0], a, K); W(R[1], b, K); W(R[2], c, K); c0[0] += ox; c0[1] += oy; c0[2] += oz; writeMat(BM, i, a, b, c, c0, r, r * 1.15, r); setCol(BC, i, p.spec.skin); BPA[i * 4 + 3] = 0; BSH[i] = 0; BDS[i] = 0; }
        }
      }
      for (const p of people) {
        if (p.head && p.head.glass && p.head.shown !== frame) glass.setVisibleAt(p.head.glass.id, false);
        if (p.head && p.head.id != null && p.head.shown !== frame) { heads.setVisibleAt(p.head.id, false); for (const q of p.head.hang || []) heads.setVisibleAt(q.id, false); }
        if (p.trunk && p.trunk.shown !== frame) p.trunk.ids.forEach(i => heads.setVisibleAt(i, false));
        if (p.items) for (const k in p.items) if (p.items[k].shown !== frame) { heads.setVisibleAt(p.items[k].id, false); if (p.items[k].glass) glass.setVisibleAt(p.items[k].glass.id, false); }
      }
      // make the heads still missing first (so a new person's face is never kept waiting by others who keep changing
      // expression, as singers do with every syllable), then the new expressions, nearest first, a few a frame
      if (wants.length) queue.push(...wants);
      if (queue.length && renderer) {
        const fresh = q => q.p.head && q.p.head.face === null ? 0 : 1;
        queue.sort((m, n) => fresh(m) - fresh(n) || m.dist - n.dist);
        const t0 = performance.now();   // a few heads a frame: about 5 ms each
        for (let k = 0; k < 6 && queue.length && loading < 6 && performance.now() - t0 < 8; k++) {
          const job = queue.shift(), h = job.p.head;
          if (!h || h.dead) continue;
          makeHead(job.p).catch(e => { if (global.console) console.warn('house-character-three: a head could not be made', e); }).finally(() => { h.queued = false; });   // (on a failure it is tried again, not left faceless)
        }
      }
      tubes.count = tubesL.count = nT; balls.count = ballsL.count = nB; shadows.count = nS;
      tubes.instanceMatrix.needsUpdate = tubes.instanceColor.needsUpdate = tubes.geometry.attributes.aTaper.needsUpdate = true;
      balls.instanceMatrix.needsUpdate = balls.instanceColor.needsUpdate = balls.geometry.attributes.aShine.needsUpdate = true;
      tubes.geometry.attributes.aShine.needsUpdate = tubes.geometry.attributes.aPat.needsUpdate = balls.geometry.attributes.aPat.needsUpdate = true;
      tubes.geometry.attributes.aShape.needsUpdate = balls.geometry.attributes.aShape.needsUpdate = true;
      palms.count = palmsL.count = nP; palms.instanceMatrix.needsUpdate = palms.instanceColor.needsUpdate = true;
      tubesL.geometry.attributes.aTaper.needsUpdate = true;
      shadows.instanceMatrix.needsUpdate = true;
    }
    function stats() { return { people: people.length, parts: nT + nB, heads: people.filter(p => p.head && p.head.id != null).length, pending: queue.length + loading, drawCalls: 6 }; }
    function dispose() { group.removeFromParent(); [tubes, balls, palms, tubesL, ballsL, palmsL, shadows].forEach(m => { m.geometry.dispose(); m.material.dispose(); }); heads.dispose(); headMat.dispose(); glass.dispose(); glassMat.dispose(); atlas.dispose(); neckTex.dispose(); cellTex.dispose(); grad.dispose(); }
    /* probe(p, pose): where p's parts would go in that pose (as p.placed: local stage px, and how they map to the
       world), without drawing anything — for working out how a joint moves before moving it */
    function probe(p, pose) {
      const g = place(p.spec, pose, handsOf(HC, pose.held || p.data.held)), yaw = (p.facing || 0) * Math.PI / 180;
      if (p.lowPin != null) g.low = p.lowPin;
      return { g, ox: p.x || 0, oy: (p.y || 0) - g.low * K + liftOf(p, g) * K, oz: p.z || 0, cy: Math.cos(yaw), sy: Math.sin(yaw) };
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
    const cw = [27, 30, 32, 37, 43][wk] * (fem ? 0.92 : 1) * KK, ww = [21, 25, 28, 36, 46][wk] * (fem ? 0.78 : 1) * KK * (kid ? 1.05 : 1);
    const hx = hw0 * 0.5, HS = kid ? 0.9 : [0.96, 0.98, 1, 1.02, 1.04][hk];
    const nw = [8, 8.5, 9, 10, 11][wk] * (kid ? 0.85 : 1) * HS * ({ round: 1.05, square: 1.08, rectangle: 1.04, oblong: 0.95, heart: 0.9, diamond: 0.93, triangle: 1.1 }[d.faceShape] || 1);
    const dye = (g, c) => g && Object.assign({}, g, { col: c || g.col });
    let UG = dye(HC.UPPER[d.upperGarment], d.upperColor), LG = dye(HC.LOWER[d.lowerGarment], d.lowerColor), FW = dye(HC.FOOT[d.footwear], d.footwearColor);
    const swim = !!((UG && UG.swim) || (LG && LG.swim));
    /* fabric patterns (house-character.js paint()): the pattern and second colour of each garment; a bikini's other half,
       added here, wears its partner's */
    const patOf = (g, pat, c2) => { if (!g) return null; const id = pat && pat !== 'plain' ? PAT_ID[pat] : g.stripe ? 6 : 0;
      return id ? { id, c2: c2 || (HC.colour2Default ? HC.colour2Default(g.col) : '#FFFFFF') } : null; };
    let patU = patOf(UG, d.upperPattern, d.upperColor2), patL = patOf(LG, d.lowerPattern, d.lowerColor2);
    if (swim && !UG && d.bodyType === 'female') { UG = Object.assign({}, HC.UPPER.bikinitop, { col: LG.col }); patU = patL; }
    if (swim && !LG && UG && UG.bikini) { LG = Object.assign({}, HC.LOWER.bikinibottom, { col: UG.col }); patL = patU; }
    const skin = (HC.SKIN.find(s => s.id === d.skin) || HC.SKIN[2]).hex;
    const sleeve = UG && UG.vest ? complement(UG.col) : UG && UG.col;
    const glove = d.accessories && d.accessories.length ? (d.gloveColor || HC.GLOVE_COL) : null;
    const C = x => lin(x);
    const bare = !UG && !LG && !FW;   // nothing on: the undersuit
    const top = UG ? (UG.bikini || UG.crop ? null : UG.col) : swim ? skin : SUIT;
    const spec = {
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
      /* the sole under the foot (not for socks or heels: the pump has its own): how thick, its colour; a sandal's straps */
      shoeShine: d.footwear === 'shoes',   // dress shoes: polished, they catch the light
      sole: FW && (FW.kind === 'sandal' || FW.kind === 'closed') ? { t: FW.kind === 'sandal' ? 2.8 : (FW.platform ? FW.platform + 2.5 : d.footwear === 'sneakers' ? 3.6 : d.footwear === 'shoes' ? 2 : 3),
        col: C(FW.kind === 'sandal' ? shadeHex(FW.col, -0.15) : d.footwear === 'sneakers' ? '#ececec' : shadeHex(FW.col, FW.platform ? -0.4 : -0.3)), strap: FW.kind === 'sandal' ? C(FW.col) : null } : null,
      pump: FW && FW.kind === 'pump' ? C(FW.col) : null,   // high heels: the shoe's colour (the foot itself is bare on top)
      hand: C(skin), handC: { L: glove && d.accessories.includes('glovesL') ? C(glove) : C(skin), R: glove && d.accessories.includes('glovesR') ? C(glove) : C(skin) },
      /* the accessories (house-character.js ACCESSORIES) and their colours; the face's (make-up) are in the face markings,
         the earrings in house-head-3d.js */
      acc: Object.fromEntries((d.accessories || []).map(a => [a, 1])), gold: C('#e2b23a'), gem: C('#fffbe0'),
      tieC: C(d.tieColor || HC.TIE_COL || '#CC0000'), packC: C(d.packColor || HC.PACK_COL || '#CC6600'),
      scarf: (HC.scarfColours ? HC.scarfColours(d.scarfColor || HC.SCARF_COL || '#CC0000') : ['#CC0000', '#00CC00', '#0000CC']).map(C),
      thumbFlip: { L: !!d.thumbFlipL, R: !!d.thumbFlipR },   // the poser's "Reverse thumb position": the thumb on the hand's other edge
      skirts: [LG && LG.skirt ? { len: LG.skirt, flare: LG.flare || 0, col: C(LG.col), off: LG.off } : null,
               UG && UG.tails ? { len: UG.tails, flare: UG.flare || 0, col: C(UG.col), off: UG.off, tails: 1, dress: (UG.flare || 0) >= 10 } : null].filter(Boolean),
      bare, cropTop: !!(UG && UG.crop), bikiniTop: !!(UG && UG.bikini),
      /* the top's neckline and what goes with it (trunkPieces) */
      neck: UG && !UG.bikini ? { kind: UG.neck, hem: UG.hem || 0, placket: UG.placket || 0, col: UG.col, hoodUp: !!UG.hoodUp,
        tie: d.accessories && d.accessories.includes('tie') ? C(d.tieColor || HC.TIE_COL || '#CC0000') : null } : null
    };
    /* which of the colours above are a patterned garment's: 1 the top's pattern, 2 the bottom's (pats[1], pats[2]). The
       sleeves under a vest are the shirt's (plain, as in 2D); a crop top's or bikini's bare belly is skin */
    spec.pats = [null, patU && { id: patU.id, c2: C(patU.c2) }, patL && { id: patL.id, c2: C(patL.c2) }];
    spec.patOf = new Map();
    /* (colours are shared arrays, one a hex: a top and trousers of the same colour would be one. So each garment colour gets
       its own copy, to tell them apart) */
    if (patU || patL) { for (const k of ['chest', 'belly', 'sleeve', 'pelvis', 'legCol']) spec[k] = spec[k].slice(); for (const sk of spec.skirts) sk.col = sk.col.slice(); }
    const mark = (c, k) => { if (c && spec.pats[k] && !spec.patOf.has(c)) spec.patOf.set(c, k); };
    if (UG) { mark(spec.chest, 1); if (top === UG.col) mark(spec.belly, 1); if (!UG.vest) mark(spec.sleeve, 1); }
    if (LG) { mark(spec.pelvis, 2); mark(spec.legCol, 2); } else if (UG && (UG.onepiece || UG.tails)) mark(spec.pelvis, 1);
    for (const sk of spec.skirts) mark(sk.col, sk.tails ? 1 : 2);
    spec.patC = Math.round(2 * Math.PI * ww * 1.05);   // round the trunk (px): the pattern repeats a whole number of times round it, so no seam
    return spec;
  }
  const PAT_ID = { vstripes: 1, hstripes: 2, checkered: 3, polka: 4, floral: 5, sidestripe: 6 };
  const shadeHex = (hex, f) => { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; const t = f < 0 ? 0 : 255, a = Math.abs(f);
    r = Math.round(r + (t - r) * a); g = Math.round(g + (t - g) * a); b = Math.round(b + (t - b) * a); return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1); };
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
    const kind = id => { if (!id) return 'rest'; const it = HC.ITEMS[id]; return it && it.hand ? it.hand : 'hold'; };   // (an empty hand's own shape, or a fist round what it holds)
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
    const shiny = n => { for (let i = parts.length - n; i < parts.length; i++) parts[i].shine = 1; };   // the last n parts: metal or glass

    /* 3D extras (pose.x3, degrees; see the top): turns the 2D angles can't express */
    const X = pose.x3 || {};
    const cmp = (R, M) => [mv(R, M[0]), mv(R, M[1]), mv(R, M[2])];   // R, then M in R's own frame
    const axis = (u, A) => {   // rotation about unit axis u by A degrees (Rodrigues), as columns
      const r = A * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), k = 1 - c, [x, y, z] = u;
      return [[c + x * x * k, y * x * k + z * s, z * x * k - y * s], [x * y * k - z * s, c + y * y * k, z * y * k + x * s], [x * z * k + y * s, y * z * k - x * s, c + z * z * k]];
    };
    const UP = [0, 1, 0], AX = [1, 0, 0], AZ = [0, 0, 1], OUT = neg(e1);   // swinging about −e1 takes a hanging limb toward v
    const capFrame = (Z, up) => { const k = up[0] * Z[0] + up[1] * Z[1] + up[2] * Z[2], Y = norm([up[0] - Z[0] * k, up[1] - Z[1] * k, up[2] - Z[2] * k]); return [cross(Y, Z), Y, Z]; };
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
    /* how far a forearm and hand go into the trunk (0: clear), for the arm at shoulder angle A, elbow E, swing sw and roll rl */
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    function inTrunk(Rc, waist, p, r) {
      const q = [p[0] - waist[0], p[1] - waist[1], p[2] - waist[2]], lx = dot(q, Rc[0]), ly = dot(q, Rc[1]), lz = dot(q, Rc[2]);
      if (ly > S.CH - 4 || ly < -64) return 0;
      const w = (ly >= -6 ? S.ww + (Math.max(S.cw, S.shx + 2) - S.ww) * Math.max(0, Math.min(1, ly / S.CH)) + S.ao : S.hw + S.lo) - 1;
      const dp = w * DR * (S.td || 1) + (S.fem && ly > S.CH * 0.45 ? 6 : 2);
      const m = (lx / (w + r)) ** 2 + (lz / (dp + r)) ** 2;
      return m < 1 ? 1 - m : 0;
    }
    function armClear(S, Rc, waist, sh, A, E, sw, rl, limbFrame, L) {
      const [, r2, r3] = S.arm;
      const pen = (dsw, drl) => {
        const Ru = limbFrame(Rc, A, sw + dsw, rl + drl), el = add(sh, mv(Ru, [0, -S.UA, 0])), Rf = cmp(Ru, rot(E)), fd = mv(Rf, [0, -1, 0]);
        let t = inTrunk(Rc, waist, el, r2 * 0.8);
        for (const k of [0.4, 0.75, 1]) t += inTrunk(Rc, waist, add(el, fd.map(v => v * S.FA * k)), r2 + (r3 - r2) * k);
        return t + inTrunk(Rc, waist, add(el, fd.map(v => v * (S.FA + 16))), r3 * 0.9);
      };
      const prev = (S._armFix || (S._armFix = {}))[L] || [0, 0];
      if (pen(0, 0) < 0.06) { S._armFix[L] = [0, 0]; return [0, 0]; }
      let best = null;
      for (let a = 0; a <= 90; a += 10) for (const b of [0, 25, -25, 50, -50, 75, -75, 100, -100]) {
        const p = pen(a, b), c = (p > 0.02 ? 1000 * p : 0) + a + 0.35 * Math.abs(b) + 0.4 * (Math.abs(a - prev[0]) + 0.35 * Math.abs(b - prev[1]));
        if (!best || c < best[2]) best = [a, b, c];
      }
      S._armFix[L] = [best[0], best[1]];
      return [best[0], best[1]];
    }
    // arms
    for (const [sd, L] of [[1, 'L'], [-1, 'R']]) {
      const [r1, r2, r3] = S.arm, ao = S.ao;
      const sh = add(waist, mv(Rc, [sd * S.shx, S.CH - 12, 0]));
      /* a 2D arm is drawn in the picture's plane, so a hand brought across the body (arms crossed, a hand on the chest
         or the other arm) would go through it in 3D: the arm is brought forward instead, flexed at the shoulder and
         turned about its length so the elbow's bend carries the forearm in front of the body: the least of both that
         clears it (and near what it was last time, so it doesn't flip about). Not in profile poses; x3.noArmFix: off. Not for an
         arm whose pose already says how it swings or rolls in 3D (a 3D preset, or one posed in a 3D editor): it is where it was put. */
      let sw0 = X['shoulder' + L + 'Swing'] || 0, rl0 = X['arm' + L + 'Roll'] || 0;
      if (!prof && !X.noArmFix && !sw0 && !rl0) { const f = armClear(S, Rc, waist, sh, j['shoulder' + L] || 0, j['elbow' + L] || 0, sw0, rl0, limbFrame, L); sw0 += f[0]; rl0 += f[1]; }
      const Ru = limbFrame(Rc, j['shoulder' + L] || 0, sw0, rl0), elbow = add(sh, mv(Ru, [0, -S.UA, 0]));
      const Rf = cmp(Ru, rot(j['elbow' + L] || 0)), wrist = add(elbow, mv(Rf, [0, -S.FA, 0]));
      /* the hand: turned about the forearm (wrist roll), then bent in the drawing's plane (the 2D wrist angle), then
         out of it (wrist swing, + toward the picture's viewer): seen from the front that is deviation and then
         flexion; in profile, flexion and then deviation */
      let Rh = Rf; const wr = X['wrist' + L + 'Roll'], ws = X['wrist' + L + 'Swing'];
      if (wr) Rh = cmp(Rh, axis(UP, wr));
      Rh = cmp(Rh, rot(j['wrist' + L] || 0));
      if (ws) Rh = cmp(Rh, axis(OUT, ws));
      limb(Ru, sh, S.UA, r1, r2, S.armCov, ao, S.sleeve, S.skin);
      /* the forearm flattens toward the wrist, as a wrist does: wider across the palm than through it (WD), its flat
         turned as the hand is (an empty hand turned palm in, see hand()) */
      const hk = hands[L] || 'rest', RhT = hk !== 'hold' ? cmp(Rh, axis(UP, -sd * 90)) : Rh, WD = 0.74;
      /* (the hand's own across-the-palm direction, square to the forearm; with the hand bent far over at the wrist that
         direction can run along the forearm, so the hand's other side axis turned a quarter round the forearm is added in:
         between the two the flat never collapses to a sliver) */
      let Rfo; { const Y = Rf[1], pr = v => { const k = v[0] * Y[0] + v[1] * Y[1] + v[2] * Y[2]; return [v[0] - Y[0] * k, v[1] - Y[1] * k, v[2] - Y[2] * k]; };
        const px = pr(RhT[0]), pz = cross(Y, pr(RhT[2])), Xo = norm([px[0] + pz[0], px[1] + pz[1], px[2] + pz[2]]); Rfo = [Xo, Y, cross(Xo, Y)]; }
      limb(Rfo, elbow, S.FA, r2, r3, S.foreCov, ao, S.sleeve, S.skin, WD);
      ball(Ru, sh, r1 + (S.armCov > 0 ? ao : 0), r1 + (S.armCov > 0 ? ao : 0), r1 + (S.armCov > 0 ? ao : 0), S.armCov > 0 ? S.sleeve : S.skin);
      const elbowCov = S.armCov >= 1 && S.foreCov > 0;
      ball(Rf, elbow, r2 + (elbowCov ? ao : 0), r2 + (elbowCov ? ao : 0), r2 + (elbowCov ? ao : 0), elbowCov ? S.sleeve : S.skin);
      // the wrist: a ball where the forearm meets the hand, so no gap opens between them however the wrist turns
      const HC_ = S.handC ? S.handC[L] : S.hand;
      ball(Rfo, wrist, r3 * 0.97, r3 * 0.97, r3 * 0.97 * WD, S.foreCov >= 1 ? S.sleeve : HC_);
      ball(RhT, wrist, r3 * 0.92, r3 * 0.92, r3 * 0.92 * WD, HC_);
      /* the thumb belongs to the hand: a left hand's thumb on its left edge, a right hand's on its right (palm toward
         the picture's viewer, fingers down), and it turns with the hand. No automatic flip as in 2D (where the thumb is
         moved to whichever edge faces the body): in 3D the wrist roll and the arm roll put it where it should be. */
      hand(Rh, wrist, hands[L] || 'rest', sd, HC_, L);
      /* ── accessories on the arm (house-character.js): a watch and a bracelet just above the wrist, a glove's cuff, an elbow pad ── */
      const AC = S.acc || {}, ra = t => r2 + (r3 - r2) * t + (S.foreCov >= t ? ao : 0), dzA = t => 1 + (WD - 1) * t;   // (dzA: how deep for its width, t of the way)   // the forearm's radius t of the way to the wrist
      const along = d0 => add(elbow, mv(Rf, [0, -d0, 0]));
      /* the back of the wrist: away from the palm (as the hand is drawn), square to the forearm */
      const Rhd = (hands[L] || 'rest') !== 'hold' ? cmp(Rh, axis(UP, -sd * 90)) : Rh, fa = mv(Rf, [0, 1, 0]);
      let bw = neg(Rhd[2]); { const k = bw[0] * fa[0] + bw[1] * fa[1] + bw[2] * fa[2]; bw = norm([bw[0] - fa[0] * k, bw[1] - fa[1] * k, bw[2] - fa[2] * k]); }
      const faceFrame = Z => { const Y0 = fa, k = Y0[0] * Z[0] + Y0[1] * Z[1] + Y0[2] * Z[2], Y = norm([Y0[0] - Z[0] * k, Y0[1] - Z[1] * k, Y0[2] - Z[2] * k]); return [cross(Y, Z), Y, Z]; };
      if (AC['watch' + L]) {   // a dark strap 6 wide, 4–10 px above the wrist, and a white face with a grey rim and its hands
        const t0 = (S.FA - 7) / S.FA, rr = ra(t0) + 1.2, rd = ra(t0) * dzA(t0) + 1.2, c = along(S.FA - 7), F = faceFrame(bw), p = k => add(c, bw.map(v => v * k * rd / rr));
        tube(Rfo, along(S.FA - 10), 6, rr, rr * 0.98, lin('#2b2b2b'), true, rd / rr, 1);   // (round the flattened wrist: the face on its back, rd out)
        ball(F, p(rr - 0.2), 5.2, 5.2, 1.3, lin('#6d7278')); ball(F, p(rr + 0.5), 4.3, 4.3, 1.1, lin('#f4f4f2')); shiny(2);
        tube(F, p(rr + 1.5), 2.5, 0.35, 0.35, lin('#333333'), false, 1); tube([F[1], neg(F[0]), F[2]], p(rr + 1.5), 1.8, 0.35, 0.35, lin('#333333'), false, 1);
      }
      if (AC['bracelet' + L]) { const t0 = (S.FA - 2) / S.FA, rr = ra(t0) + 1, rd = ra(t0) * dzA(t0) + 1; tube(Rfo, along(S.FA - 3.4), 3, rr, rr * 0.98, S.gold, true, rd / rr, 1); shiny(1); }   // right by the hand, below a watch
      if (AC['gloves' + L]) tube(Rfo, add(wrist, mv(Rf, [0, 5, 0])), 8, r3 + 2, r3 + 2, HC_, true, (r3 * WD + 2) / (r3 + 2), 1);   // the glove's cuff
      if (AC['elbowpad' + L]) {   // a dark pad round the elbow, 26 long, and a grey cap over its point
        const rr = r2 + 3.2 + (S.armCov >= 1 ? ao : 0), u = neg(Ru[1]), f = neg(Rf[1]);
        tube(Ru, add(sh, mv(Ru, [0, -(S.UA - 11), 0])), 11, rr, rr, lin('#3a3f45'), true); tube(Rf, elbow, 11, rr, rr * 0.96, lin('#3a3f45'), true); ball(Rf, elbow, rr, rr, rr, lin('#3a3f45'));
        let pd = [u[0] - f[0], u[1] - f[1], u[2] - f[2]]; pd = Math.hypot(...pd) > 0.3 ? norm(pd) : neg(Ru[2]);
        ball(capFrame(pd, add(u, f)), add(elbow, pd.map(v => v * (rr - 0.6))), r2 * 0.7, 7.5, 1.6, lin('#6b7279'));
      }
      mark(wrist, 12);
      HF[L] = { R: Rh, grip: add(wrist, mv(Rh, [0, -10, 0])), torso: Rc };   // the 2D grip point: 10 px down the hand from the wrist
      Object.assign(PTS, { ['shoulder' + L]: sh, ['elbow' + L]: elbow, ['wrist' + L]: wrist, ['hand' + L]: add(wrist, mv(Rh, [0, -20, 0])) });
      Object.assign(FR, { ['upperArm' + L]: Ru, ['foreArm' + L]: Rf, ['hand' + L]: (hands[L] || 'rest') !== 'hold' ? cmp(Rh, axis(UP, -sd * 90)) : Rh });   // (as the hand is drawn: an empty one turned palm in, see hand())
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
      if ((S.acc || {})['kneepad' + L]) {   // a dark pad round the knee, 30 long, and a grey cap over the kneecap
        const rr = r2 + 3.5 + (kneeCov ? lo : 0), u = neg(Rt[1]), f = neg(Rs[1]);
        tube(Rt, add(hip, mv(Rt, [0, -(S.TH - 13), 0])), 13, rr, rr, lin('#3a3f45'), true); tube(Rs, knee, 13, rr, rr * 0.96, lin('#3a3f45'), true); ball(Rs, knee, rr, rr, rr, lin('#3a3f45'));
        let pd = [u[0] - f[0], u[1] - f[1], u[2] - f[2]]; pd = Math.hypot(...pd) > 0.3 ? norm(pd) : Rt[2];
        ball(capFrame(pd, add(u, f)), add(knee, pd.map(v => v * (rr - 0.6))), r2 * 0.7, 8.5, 1.8, lin('#6b7279'));
      }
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
      let toe = add(heel, FY.map(q => q * S.FT));
      if (S.pump) parts.push({ tube: 1, X: FX, Y: FY, Z: FZ, at: heel, len: S.FT * 0.62, r: fa, t1: (fa + (6.8 - fa) * 0.62) / fa, dr: 0.8, col: S.foot });   // bare only as far as the shoe's throat
      else {
        /* the foot bends at the ball (70% of the way to the toes): pointed down (plantar flexion) its front turns back up a
           little, up to 20°, as a foot (and its sole) flexes on tiptoe */
        /* the sole's side: square to the foot, away from the ankle (in the plane of the shin and the foot) */
        let sN; { const k = shinUp[0] * FY[0] + shinUp[1] * FY[1] + shinUp[2] * FY[2], v = [shinUp[0] - FY[0] * k, shinUp[1] - FY[1] * k, shinUp[2] - FY[2] * k];
          sN = Math.hypot(v[0], v[1], v[2]) > 1e-4 ? neg(norm(v)) : FZ; }
        const fdep = S.sole && !S.sole.strap ? 0.8 : Math.hypot(sN[0] * FX[0] + sN[1] * FX[1] + sN[2] * FX[2], 0.8 * (sN[0] * FZ[0] + sN[1] * FZ[1] + sN[2] * FZ[2]));   // how far the foot reaches that way, per unit of its radius
        const flex = Math.max(0, Math.min(60, Math.asin(Math.max(-1, Math.min(1, -FY[1]))) * 180 / Math.PI)), bend = flex * 0.33 * Math.PI / 180;
        const FY2 = norm(FY.map((q, i) => q * Math.cos(bend) - sN[i] * Math.sin(bend))), FZ2 = cross(FX, FY2);
        const KB = 0.7, rT = 6.8 + fo, rB = fa + (rT - fa) * KB, ballP = add(heel, FY.map(q => q * S.FT * KB));
        toe = add(ballP, FY2.map(q => q * S.FT * (1 - KB)));
        /* in a soled shoe the upper is a D, flat underneath (its +z toward the sole: DSHAPE), so it meets the sole all round;
           a bare foot, a sock or a sandal stays oval */
        const Dsh = !!(S.sole && !S.sole.strap), sN2f = sN.map((q, i) => q * Math.cos(bend) + FY[i] * Math.sin(bend));
        const fr = (Y, n) => Dsh ? [cross(Y, n), Y, n] : [FX, Y, cross(FX, Y)];
        { const [X1, Y1, Z1] = fr(FY, sN), [X2, Y2, Z2] = fr(FY2, sN2f);
          parts.push({ tube: 1, X: X1, Y: Y1, Z: Z1, at: heel, len: S.FT * KB, r: fa, t1: rB / fa, dr: 0.8, col: S.foot, dshape: Dsh });
          parts.push({ X: X1, Y: Y1, Z: Z1, at: ballP, rx: rB, ry: rB, rz: rB * 0.8, col: S.foot, dshape: Dsh });
          parts.push({ tube: 1, X: X2, Y: Y2, Z: Z2, at: ballP, len: S.FT * (1 - KB), r: rB, t1: rT / rB, dr: 0.8, col: S.foot, dshape: Dsh });
          parts.push({ X: X2, Y: Y2, Z: Z2, at: toe, rx: rT, ry: rT, rz: rT * 0.8, col: S.foot, dshape: Dsh });
          if (S.shoeShine) for (let q = parts.length - 4; q < parts.length; q++) parts[q].shine = 2;   // (polished leather: a smaller, softer glint than jewellery's)
          if (Dsh) parts.push({ X: X1, Y: Y1, Z: Z1, at: heel, rx: fa, ry: fa, rz: fa * 0.8, col: S.foot, dshape: 1 }); }   // (the heel's flat underside, inside the round heel ball)
        const SO = S.sole;
        if (SO) {
          /* the sole: a slab the foot's outline (0.6 wider), SO.t thick, under it from behind the heel to in front of the toes,
             in two parts that bend with the foot at the ball; its rounded ends flattened balls */
          /* a closed shoe's sole also runs up round the upper's flat underside, E higher (a rand, as on a real shoe), so no gap
             shows between them from any side; its underside stays where it was */
          const E = S.sole.strap ? 0 : 0.45 * fa * fdep, t2 = SO.t / 2 + E / 2, under = (p, k, n) => add(p, n.map(q => q * (k * fdep + SO.t - 0.2 - t2)));
          const rH = fa + 0.6, rb2 = rB + 0.6, rt2 = rT + 0.6;
          const seg = (at, Y, n, len, ra, rb, k0, k1) => { const X = cross(Y, n); parts.push({ tube: 1, X, Y, Z: n, at: under(at, k0, n), len, r: ra, t1: rb / ra, dr: t2 / ra, t2: 1, col: SO.col }); };   // (as thick all along)
          seg(heel, FY, sN, S.FT * KB, rH, rb2, fa, rB);
          seg(ballP, FY2, sN.map((q, i) => q * Math.cos(bend) + FY[i] * Math.sin(bend)), S.FT * (1 - KB), rb2, rt2, rB, rT);
          const ellip = (c, Y, n, r) => { const X = cross(Y, n); parts.push({ X, Y, Z: n, at: c, rx: r, ry: r, rz: t2, col: SO.col }); };
          ellip(under(heel, fa, sN), FY, sN, rH);
          const sN2 = sN.map((q, i) => q * Math.cos(bend) + FY[i] * Math.sin(bend));
          ellip(under(ballP, rB, sN), FY, sN, rb2);
          ellip(under(toe, rT, sN2), FY2, sN2, rt2);
          if (SO.strap) {   // a sandal's two straps across the foot, as in 2D: over the instep and across the toes, 3.4 wide
            const strap = (p, Y, n, r) => { const X = cross(Y, n); parts.push({ tube: 1, X, Y, Z: n, at: add(p, Y.map(q => -q * 1.7)), len: 3.4, r: r + 0.7, t1: 1, t2: 1, dr: (0.8 * r + 0.7) / (r + 0.7), col: SO.strap }); };
            strap(add(heel, FY.map(q => q * S.FT * 0.28)), FY, sN, fa + (rT - fa) * 0.28);
            strap(add(ballP, FY2.map(q => q * (S.FT * (1 - KB) - 2))), FY2, sN2, rT);
          }
          mark(under(heel, fa, sN), t2); mark(under(toe, rT, sN2), t2);   // (its underside: SO.t below the foot)
        }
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
    /* the join from the skirt's top (radius r0) up into the trunk at the waist (radius r1), len above it: for a skirt or a
       dress a rounded hip (straight up out of the skirt, curving in, and level again into the waist), in short tubes; coat tails a plain cone */
    const roundJoin = (Rp, at, len, r0, r1, dr, col, plain) => {
      if (plain || r0 <= r1) { parts.push({ tube: 1, X: Rp[0], Y: Rp[1], Z: Rp[2], at, len, r: r0, t1: r1 / r0, t2: r1 / r0, dr, col }); return; }
      const N = 8, R = u => r1 + (r0 - r1) * (1 - u * u * (3 - 2 * u));   // (level at both ends: no corner at the waist, none at the hips)
      for (let i = 0; i < N; i++) { const u0 = i / N, u1 = (i + 1) / N, ra = R(u0), rb = R(u1);
        parts.push({ tube: 1, X: Rp[0], Y: Rp[1], Z: Rp[2], at: add(at, mv(Rp, [0, len * u0, 0])), len: len / N + (i < N - 1 ? 0.3 : 0), r: ra, t1: rb / ra, t2: rb / ra, dr, col }); }
    };
    for (const sk of S.skirts) {
      const tails = !!sk.tails, coat = tails;
      const startY = tails ? S.WA + 2 : S.WA * 0.35;          // coat tails (and a dress's skirt) start at the waist, over the trousers' top
      const len = S.TH * Math.min(sk.len, 1.9) + startY;
      const at = mv(Rp, [0, startY, 0]), dn = neg(Rp[1]);
      const top = Math.max(S.hw + sk.off, tails ? S.ww + S.ao + 1 : 0, tails ? S.hw + S.lo + 1.5 : 0) + 2, topz = top * DR * (S.td || 1);
      const coatT = tails && !sk.dress;   // (a coat's tails hang close: barely flared, a smaller margin round the legs, and no wider than a little past the hips)
      let rx = top + (coatT ? 1 : sk.flare), rz = topz + (coatT ? 0.6 : sk.flare * 0.6);
      /* the thighs' way: hanging (standing, walking) the skirt is one flared tube down from the hips, as below. With the
         thighs up (sitting, a kick: the thighs more than about 32° from the hips' down on average) it follows them instead:
         down over the hips, out along the thighs over both of them to the knees, and the rest hanging from the knees,
         with rounded joins, so it can't drop through a seat or leave the thighs bare */
      { const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], kL = S._k.L, kR = S._k.R, dT = norm(add(norm(sub3(kL.knee, kL.hip)), norm(sub3(kR.knee, kR.hip)))), cT = dT[0] * dn[0] + dT[1] * dn[1] + dT[2] * dn[2];
        if (cT < 0.85 && !sk._hang) {
          const DD = DR * (S.td || 1), base = mv(Rp, [0, -4, 0]), h1 = startY + 4;   // the hips: from the skirt's top down to the hip joints
          const rW = S.ww + Math.min(S.ao, S.lo) + 0.6;   // (a dress's waist)
          if (sk.dress) {   /* a dress over the hips: in from the waist in one round curve out to the hips' width (no square shoulders, no flat sides) */
            const N = 7, R = u => rW + (top - rW) * Math.pow(Math.sin(Math.PI / 2 * u), 0.6);
            for (let i = 0; i < N; i++) { const u0 = i / N, u1 = (i + 1) / N, ra = R(u0), rb = R(u1);
              parts.push({ tube: 1, X: Rp[0], Y: dn, Z: neg(Rp[2]), at: add(at, dn.map(v => v * h1 * u0)), len: h1 / N + (i < N - 1 ? 0.3 : 0), r: ra, t1: rb / ra, t2: rb / ra, dr: DD, col: sk.col }); }
          } else parts.push({ tube: 1, X: Rp[0], Y: dn, Z: neg(Rp[2]), at, len: h1, r: top, t1: 1, t2: 1, dr: DD, col: sk.col });
          const rLeg = Math.max(S.leg[0], S.leg[1]) + S.lo + 2.5, wT = Math.max(top, S.hx + rLeg), lT = Math.min(len - h1, Math.max(S.TH + 2, 0));
          /* along the thighs: across both (the hips' left–right), its depth from the hips' to a thigh's */
          let Xs = Rp[0]; { const k = Xs[0] * dT[0] + Xs[1] * dT[1] + Xs[2] * dT[2]; Xs = norm([Xs[0] - dT[0] * k, Xs[1] - dT[1] * k, Xs[2] - dT[2] * k]); }
          const Zs = cross(Xs, dT), zT0 = Math.max(topz, top * DD), zT1 = rLeg;
          parts.push({ X: Rp[0], Y: Rp[1], Z: Rp[2], at: base, rx: Math.max(top, wT), ry: Math.max(topz, rLeg) * 0.95, rz: topz, col: sk.col });   // the round seat of it
          parts.push({ tube: 1, X: Xs, Y: dT, Z: Zs, at: base, len: lT, r: wT, t1: (wT + sk.flare * 0.25) / wT, t2: zT1 / zT0, dr: zT0 / wT, col: sk.col });
          const rest = len - h1 - lT;
          if (rest > 4) {   // the rest from the knees, a little flared
            /* (along the shins: straight down from a seat's knees, out along the legs sitting on the floor) */
            const dS = norm(add(norm(sub3(kL.ankle, kL.knee)), norm(sub3(kR.ankle, kR.knee))));
            const kn = add(base, dT.map(v => v * lT)), Dn = dS[1] < -0.2 ? norm([dS[0] * 0.5, dS[1], dS[2] * 0.5]) : dS, wK = wT + sk.flare * 0.25;
            let Xd = Xs; { const k = Xd[0] * Dn[0] + Xd[1] * Dn[1] + Xd[2] * Dn[2]; Xd = norm([Xd[0] - Dn[0] * k, Xd[1] - Dn[1] * k, Xd[2] - Dn[2] * k]); }
            const Zd = cross(Xd, Dn);
            parts.push({ X: Xs, Y: dT, Z: Zs, at: kn, rx: wK, ry: zT1, rz: zT1, col: sk.col });   // over the knees
            parts.push({ tube: 1, X: Xd, Y: Dn, Z: Zd, at: kn, len: rest, r: wK, t1: (wK + sk.flare * 0.5) / wK, t2: (zT1 + sk.flare * 0.3) / zT1, dr: zT1 / wK, col: sk.col });
          }
          const yTop = coat ? S.WA + 16 : S.WA + (tails ? 4 : 0), rIn = S.ww + Math.min(S.ao, S.lo) - 0.8;   // (the join to the trunk, as below)
          roundJoin(Rp, at, yTop - startY, sk.dress ? Math.max(rW, rIn) : top, rIn, DR * (S.td || 1), sk.col, coat);
          continue;
        } }
      // points along both legs (and their radii), in the skirt's own frame
      const smp = [];
      for (const L of ['L', 'R']) {
        const q = S._k[L], segs = [[q.hip, q.knee, S.leg[0] + S.lo, S.leg[1] + S.lo], [q.knee, q.ankle, S.leg[1] + S.lo, S.leg[2] + S.lo]];
        for (const [p0, p1, r0, r1] of segs) for (let t = 0; t <= 1; t += 0.2) {
          const p = [p0[0] + (p1[0] - p0[0]) * t - at[0], p0[1] + (p1[1] - p0[1]) * t - at[1], p0[2] + (p1[2] - p0[2]) * t - at[2]];
          const f = (p[0] * dn[0] + p[1] * dn[1] + p[2] * dn[2]) / len;
          if (f > 0.02 && f <= 1) smp.push([Math.abs(p[0] * Rp[0][0] + p[1] * Rp[0][1] + p[2] * Rp[0][2]), Math.abs(p[0] * Rp[2][0] + p[1] * Rp[2][1] + p[2] * Rp[2][2]), f, r0 + (r1 - r0) * t + (coatT ? 0.5 : 2)]);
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
      /* stretchy enough for a leg up to 45° from straight down (forward, back or out to the side) to stay inside; further
         than that, running in a gown or kicking, the leg comes out of it */
      const reach = Math.tan(45 * Math.PI / 180) * len + S.leg[1] + S.lo + 2;
      rx = Math.min(rx, Math.max(top + sk.flare, reach)); rz = Math.min(rz, Math.max(topz + sk.flare * 0.6, reach));
      if (coatT) { rx = Math.min(rx, top + 5); rz = Math.min(rz, topz + 4); }
      parts.push({ tube: 1, X: Rp[0], Y: dn, Z: neg(Rp[2]), at, len, r: top, t1: rx / top, t2: rz / topz, dr: DR * (S.td || 1), col: sk.col });   // as deep as the hips it covers (heavier people are deeper)
      // the join: a short tube from inside the trunk down to the hem's top, so seen from above there is no
      // open ring between the body and the skirt (where trousers under a coat would show)
      const yTop = coat ? S.WA + 16 : S.WA + (tails ? 4 : 0), rIn = S.ww + Math.min(S.ao, S.lo) - 0.8;
      roundJoin(Rp, at, yTop - startY, top, rIn, DR * (S.td || 1), sk.col, coat);
    }
    /* a hand, in its frame Rh: y up the arm (the fingers point down, −y), x across the palm, z out of the palm
       (+z; the knuckles are on −z). tx: which way (±x) the thumb sits. The shapes follow the 2D ones (house-character.js):
         rest      fingers together, a little curled, the thumb along them
         closed    a fist (an empty 'closed' hand, or one holding something)
         open      palm out, fingers spread, the thumb out to the side
         point     a fist with the index finger out
         hold      a fist round something held (as closed, but as the item is held: not turned)
       (an old 'pointback' is drawn as point) */
    function hand(Rh, wrist, kind, tx, col, L) {
      const sd = tx;
      if (S.thumbFlip && S.thumbFlip[L]) tx = -tx;
      if (kind === 'pointback') kind = 'point';
      /* an empty, resting hand hangs as a relaxed hand does: palm toward the body, thumb forward. The hand's frame (as the
         2D drawing has it, and as items are held) has the palm toward the body's front at rest, in any view, so the
         resting hand turns a quarter turn inward about the forearm. Every empty hand shape (closed, open, pointing) turns
         the same way, so a hand keeps its orientation when its shape changes; only a hand holding something does not */
      if (kind === 'hold') kind = 'closed'; else Rh = cmp(Rh, axis(UP, -sd * 90));
      const hw = Math.min(S.W, 1.12), at = (x, y, z) => add(wrist, mv(Rh, [x * hw, y, z]));
      const finger = (x, y, z, len, r, spread, curl) => {   // a tube from (x, y, z) down the hand, turned out by spread, curled by curl (+: toward the palm)
        let R = Rh; if (spread) R = cmp(R, axis(AZ, spread)); if (curl) R = cmp(R, axis(AX, -curl));
        tube(R, at(x, y, z), len, r, r * 0.85, col, true);
        ball(R, add(at(x, y, z), mv(R, [0, -len, 0])), r * 0.85, r * 0.85, r * 0.85, col);
      };
      const thumb = (y, len, out, curl) => finger(tx * 5.2, y, 0.5, len, 2.3 * hw, tx * out, curl);
      /* the wrist into the hand: from the forearm's round end, widening across the palm and flattening to its depth, so the
         hand grows out of the arm without a step */
      { const rw = S.arm[2], fist = kind === 'closed' || kind === 'point', L0 = 3, WD = 0.74;   // (from 3 px up the arm, as wide and as deep as the wrist)
        tube(Rh, at(0, L0, 0), 9 + L0, rw, (fist ? 6.4 : 6.1) * hw, col, true, WD, (fist ? 5 : 3.5) / (rw * WD)); }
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
      /* a ring on the ring finger (the third from the thumb), as in 2D: a gold band round it and a sparkling stone on its back */
      if ((S.acc || {})['ring' + L] && !(S.acc || {})['gloves' + L]) {
        if (kind === 'open') {
          const R = cmp(Rh, axis(AZ, tx * 4)), base = add(at(-tx * 1.5, -14, 0), mv(R, [0, -3.5, 0])), r = 1.75 * hw;
          ball(R, base, r + 0.55, 1.2, r + 0.55, S.gold); ball(R, add(base, mv(R, [0, 0, -(r + 0.7)])), 1.3, 1.3, 0.9, S.gem); shiny(2);
        } else {
          const fist = kind !== 'rest', x = -tx * (fist ? 3.2 : 1.65), y = fist ? -12.6 : -19.5, z = fist ? -0.2 : 0.4, rz = (fist ? 5.4 : 3.6) + 0.5;
          ball(Rh, at(x, y, z), 2.6, 1.3, rz, S.gold); ball(Rh, at(x, y, z - rz - 0.3), 1.5, 1.5, 0.9, S.gem); shiny(2);
        }
      }
      mark(at(0, -24, 0), 0);
    }
    /* dz: how deep the limb's end is for its width (along R's z: 1 round; the forearm flattens toward the wrist) */
    function limb(R, at, len, ra, rb, cov, off, cc, skc, dz) {
      dz = dz || 1;
      if (cov <= 0) return tube(R, at, len, ra, rb, skc, true, 1, rb * dz / ra);
      if (cov >= 1) return tube(R, at, len, ra + off, rb + off, cc, true, 1, (rb * dz + off) / (ra + off));
      const rm = ra + (rb - ra) * cov, dm = 1 + (dz - 1) * cov;
      tube(R, at, len * cov, ra + off, rm + off, cc, true, 1, (rm * dm + off) / (ra + off));
      tube(R, add(at, mv(R, [0, -len * cov, 0])), len * (1 - cov), rm, rb, skc, true, dm, rb * dz / (rm * dm));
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
    {
      const AC = S.acc || {}, nr = y => S.nw + 1 - (y + 6) / (40 * S.HS);   // the neck's radius y up from its base
      if (AC.choker) {   // a black band 5–9 px up the neck, a small gold pendant at the front
        tube(Rn, add(neck, mv(Rn, [0, 5, 0])), 4, nr(5) + 0.6, nr(9) + 0.6, lin('#1b1b1b'), false);
        ball(Rn, add(neck, mv(Rn, [0, 3.6, nr(4) + 1])), 2.2, 2.2, 1.2, S.gold); shiny(1);
      }
      if (AC.scarf) {   // the scarf's wrap round the base of the neck: three rolls in its three colours (its hanging end: trunkPieces)
        /* as the 2D wrap (from 10 up the neck to its base, a little wider at the bottom), the colours in its order top to
           bottom; the lowest roll rests on the shoulders */
        const sc = S.scarf, at = y => add(neck, mv(Rn, [0, y, 1])), r = y => S.nw + 7 + (10 - y) * 0.2;
        [[10, 4, 0], [4, 0, 1], [0, -2, 0], [-2, -5, 2], [-5, -9, 0]].forEach(([y1, y0, c]) => tube(Rn, at(y0), y1 - y0, r(y0), r(y1), sc[c], false, 0.98));
        ball(Rn, at(-8.5), r(-8) * 1.0, 2.4, r(-8) * 0.98, sc[0]);   // its bottom edge, resting on the chest: no gap between it and the chest in front
        ball(Rn, at(9.6), r(10) * 0.98, 2.2, r(10) * 0.9, sc[0]);   // its top, closing the band round the neck
      }
    }
    const anchor = add(neck, mv(Rn, [0, ANCHOR * S.HS, 0]));
    let Rh = half(Rn);
    if (yaw) Rh = cmp(Rh, axis(UP, yaw));
    const head = add(anchor, mv(Rh, [0, (50 - ANCHOR) * S.HS, 0]));
    mark(head, 40 * S.HS);
    Object.assign(PTS, { root: [0, 0, 0], pelvis: pb, waist, neck, anchor, head, crown: add(head, mv(Rh, [0, 36 * S.HS, 0])),
      sternum: add(waist, mv(Rc, [0, S.CH * 0.6, (S.cw + S.ao) * DR * (S.td || 1) + 1])),   // the tip of the breastbone, on the chest's front
      R: { arm: S.arm, leg: S.leg, foot: S.footR, chest: S.cw, hips: S.hw, neck: S.nw, head: 31 * S.HS } });
    Object.assign(FR, { body: R0, chest: Rc, pelvis: Rp, head: Rh });
    /* a side stripe runs down the outside of a sleeve or a trouser leg: which way that is round each patterned part (its
       angle about the part's own length, from its x toward its z, as a fraction of a turn) */
    if (S.patOf && S.patOf.size) for (const s of parts) { const k = S.patOf.get(s.col); if (!k) continue;
      const Rr = k === 1 && s.col !== S.pelvis ? Rc : Rp, o = Rr === Rc ? waist : [0, 0, 0], X0 = Rr[0];
      const sg = (s.at[0] - o[0]) * X0[0] + (s.at[1] - o[1]) * X0[1] + (s.at[2] - o[2]) * X0[2] >= 0 ? 1 : -1;
      const ox = sg * (X0[0] * s.X[0] + X0[1] * s.X[1] + X0[2] * s.X[2]), oz = sg * (X0[0] * s.Z[0] + X0[1] * s.Z[1] + X0[2] * s.Z[2]);
      s.ph = (Math.atan2(oz, ox) + Math.PI) / (2 * Math.PI) * 0.999; }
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
      const piece = { pos: [], col: [], idx: [], nor: [], decal: 0, pat: [] };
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
          piece.pos.push(p[0], p[1], p[2]); piece.nor.push(nx / l, ny / l, nz / l); piece.pat.push((S.patOf && S.patOf.get(c)) || 0);
          piece.col.push(c[0], c[1], c[2]);
        }
      });
      for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < N; i++) {
        const a = j * N + i, bq = j * N + (i + 1) % N, cq = (j + 1) * N + i, d = (j + 1) * N + (i + 1) % N;
        piece.idx.push(a, cq, bq, bq, cq, d);   // outward (checked: the normals point away from the axis)
      }
      const cap = (j, up) => {   // a flat centre point closes the end
        const y = ys[j], ci = piece.pos.length / 3, c = col(y), dy = 1.5 * Math.min(1, w(y) / 6);   // (a ring already closed to a point, as the rounded crotch: no peak under it)
        piece.pos.push(0, y + (up ? dy : -dy), (f(y) - b(y)) / 2); piece.col.push(c[0], c[1], c[2]); piece.nor.push(0, up ? 1 : -1, 0); piece.pat.push((S.patOf && S.patOf.get(c)) || 0);
        for (let i = 0; i < N; i++) { const a = j * N + i, bq = j * N + (i + 1) % N; up ? piece.idx.push(ci, bq, a) : piece.idx.push(ci, a, bq); }
      };
      if (capTop) cap(ys.length - 1, true); if (capBot) cap(0, false);
      return piece;
    }
    const steps = (y0, y1, n) => Array.from({ length: n + 1 }, (_, i) => y0 + (y1 - y0) * i / n);
    /* torso: y from the waist joint */
    const CH = S.CH, bustY = CH - 35, bellyY = CH * 0.28;
    /* below the waist joint the torso tucks inside the hips (for a woman the hips carry the curve from the waist out to
       them, as in 2D: a torso flaring there would show as a bump above the hips) */
    const wB = S.fem ? S.ww - 1 : wJ;
    const tw = curve([[-8, wB], [FW, S.ww], [CH * 0.55, rMid], [CH - 22, (S.cw + rMid) / 2 + 1], [CH - 12, shw], [CH - 4, shw - 2], [CH + 1, shw * 0.82], [CH + 4, shw * 0.5]].map(([y, v]) => [y, v + ao]));
    const bellyF = heavy > 0 ? 1 + heavy * (S.fem ? 0.2 : 0.4) : 1;   // a woman's front runs straighter from the bust to the hips
    const tfP = [[-8, wB * TD], [FW, S.ww * TD], [bellyY, (S.ww + (rMid - S.ww) * 0.5) * TD * bellyF], [CH * 0.55, rMid * TD * (1 + heavy * 0.25)], [CH - 12, S.cw * TD], [CH + 1, S.cw * TD * 0.85], [CH + 4, S.cw * TD * 0.55]];
    /* a heavy man's front, as the 2D side view: one smooth curve from the chest over the belly, no dip between them */
    if (!S.fem && heavy > 0) { tfP[2][1] = tfP[3][1] = Math.max(tfP[2][1], tfP[3][1]);
      const k = Math.min(1, heavy / 0.3); tfP[1][1] = Math.max(tfP[1][1], tfP[2][1] * (1 - 0.01 * k)); tfP[0][1] = Math.max(tfP[0][1], tfP[2][1] * (1 - 0.03 * k)); }   // (down into the hips)
    if (S.fem) {   // the bust stands out in front of the chest
      const bump = 11.5 * S.W * (S.td || 1);   // (as far out as the 2D side view's bust)
      const base = y => (rMid + (S.cw - rMid) * Math.max(0, Math.min(1, (y - CH * 0.55) / (CH - 12 - CH * 0.55)))) * TD;
      /* a round curve, not a point: a long gentle slope from above, full over the middle and fuller still underneath, rounding
         off there more quickly (heavier at the bottom, as a bust hangs) */
      tfP.splice(3, 2, [bustY - 9, base(bustY - 9) + bump * 0.5], [bustY - 4, base(bustY - 4) + bump * 0.9], [bustY + 1, base(bustY + 1) + bump],
        [bustY + 6, base(bustY + 6) + bump * 0.88], [bustY + 13, base(bustY + 13) + bump * 0.45], [bustY + 21, base(bustY + 21)]);
      // above the bust the chest slopes back to the collarbone, as in 2D: however heavy, no deeper there than an average woman's
      tfP.splice(tfP.length - 2, 2, [CH - 7, S.cw * DR * 1.02 + bump * 0.08], [CH + 1, S.cw * DR * 0.78], [CH + 4, S.cw * DR * 0.5]);
    }
    const tf = curve(tfP.map(([y, v]) => [y, v + ao * TD])), tb = curve([[-8, wB * TD], [FW, S.ww * TD], [CH * 0.5, rMid * TD], [CH - 12, S.cw * TD], [CH + 1, S.cw * TD * 0.85], [CH + 4, S.cw * TD * 0.55]].map(([y, v]) => [y, v + ao * TD]));
    /* where the top's colour ends: a crop top at its 2D hem (56 below the chest's top), a bikini top at 48; else the belly line */
    const split = S.cropTop ? CH - 52 * S.H : S.bikiniTop ? CH - 44 * S.H : CH * 0.55, tys = steps(-8, CH + 4, 40);
    const torsoCol = y => (y < split ? S.belly : S.chest);
    let torso;
    if (S.belly === S.chest || String(S.belly) === String(S.chest)) torso = [loft(tys, tw, tf, tb, torsoCol, true, true)];
    else torso = [loft(steps(-8, split, 19), tw, tf, tb, () => S.belly, false, true), loft(steps(split, CH + 4, 21), tw, tf, tb, () => S.chest, true, false)];   // a sharp line where the top's colour changes

    /* ── the neckline (see NECK_GLSL) and the shapes standing out of the chest: a jacket's lapels, a shirt's collar,
       a hoodie's hood lying round the neck (or, up, its neck covering the skin up to the chin). From the 2D chest
       front (house-character.js), in the same units: top is the 2D neckline's top, Yd how far below it. */
    let neck = null, tie = null; const extra = [];
    const NK = S.neck, A = S.acc || {}, top = CH + 3;
    /* a point on the front (or the back) of a loft at (x, y), lifted off it by lift, and which way the surface faces there */
    const surfOf = (w, f, b, ymax) => (x, y, lift, back) => {
      if (ymax != null) y = Math.min(ymax, y);
      const W = w(y), F = back ? b(y) : f(y), cs = Math.sign(x) * Math.pow(Math.min(1, Math.abs(x) / W), P / 2), sn = Math.sqrt(Math.max(0, 1 - cs * cs)) * (back ? -1 : 1);
      const n = norm([cs, 0, sn / DR]);
      return { p: [x + n[0] * lift, y, F * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / P) + n[2] * lift], n };
    };
    const surf = surfOf(tw, tf, tb, CH + 4);
    const mkP = () => ({ pos: [], col: [], idx: [], nor: [], decal: 0 });
    const putV = (pc, p, nn, c) => { pc.pos.push(p[0], p[1], p[2]); pc.nor.push(nn[0], nn[1], nn[2]); pc.col.push(c[0], c[1], c[2]); return pc.pos.length / 3 - 1; };
    const triTo = (pc, a, b, c, want) => {   // a triangle, turned to face want
      const g = j => pc.pos.slice(j * 3, j * 3 + 3), P0 = g(a), P1 = g(b), P2 = g(c);
      const nn = cross([P1[0] - P0[0], P1[1] - P0[1], P1[2] - P0[2]], [P2[0] - P0[0], P2[1] - P0[1], P2[2] - P0[2]]);
      if (nn[0] * want[0] + nn[1] * want[1] + nn[2] * want[2] < 0) pc.idx.push(a, c, b); else pc.idx.push(a, b, c); };
    const dark = c => c.map(v => v * 0.3);
    /* a flat piece lying on a surface (sf): a convex outline (points [x, y]), lift0 → lift1 above it, its edges leaning
       out to the bottom (1.1 px) so that from the front they show as the 2D drawing's dark outline */
    const slab = (sf, poly, lift0, lift1, col, back) => {
      const pc = mkP(), n = 4, m = poly.length, C = poly.reduce((a, q) => [a[0] + q[0] / m, a[1] + q[1] / m], [0, 0]), ec = dark(col);
      for (const [lift, sg] of [[lift1, 1], [lift0, -1]]) for (let e = 0; e < m; e++) {
        const P1 = poly[e], P2 = poly[(e + 1) % m], at = (i, j) => [C[0] + (P1[0] - C[0]) * i / n + (P2[0] - C[0]) * j / n, C[1] + (P1[1] - C[1]) * i / n + (P2[1] - C[1]) * j / n], id = {};
        for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) { const q = at(i, j), f = sf(q[0], q[1], lift, back); id[i + ',' + j] = putV(pc, f.p, f.n.map(v => v * sg), col); }
        for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) {
          const q = at(i + 1 / 3, j + 1 / 3), w = sf(q[0], q[1], 0, back).n.map(v => v * sg);
          triTo(pc, id[i + ',' + j], id[(i + 1) + ',' + j], id[i + ',' + (j + 1)], w);
          if (i + j < n - 1) triTo(pc, id[(i + 1) + ',' + j], id[(i + 1) + ',' + (j + 1)], id[i + ',' + (j + 1)], w);
        }
      }
      for (let e = 0; e < m; e++) { const E0 = poly[e], E1 = poly[(e + 1) % m];
        for (let k = 0; k < n; k++) {
          const ed = t => [E0[0] + (E1[0] - E0[0]) * t, E0[1] + (E1[1] - E0[1]) * t], a2 = ed(k / n), b2 = ed((k + 1) / n), mm = ed((k + 0.5) / n);
          let o2 = norm([E1[1] - E0[1], -(E1[0] - E0[0]), 0]); if (o2[0] * (mm[0] - C[0]) + o2[1] * (mm[1] - C[1]) < 0) o2 = o2.map(v => -v);   // square to the edge, outward
          const ob = q => [q[0] + o2[0] * 1.1, q[1] + o2[1] * 1.1], a3 = ob(a2), b3 = ob(b2);
          const q = [sf(a2[0], a2[1], lift1, back).p, sf(b2[0], b2[1], lift1, back).p, sf(b3[0], b3[1], lift0, back).p, sf(a3[0], a3[1], lift0, back).p].map(pp => putV(pc, pp, o2, ec));
          triTo(pc, q[0], q[1], q[2], o2); triTo(pc, q[0], q[2], q[3], o2);
        } }
      return pc;
    };
    /* a strap or a chain along points pts: an elliptical section, rw across and rt off the surface (its normals nr) */
    const band = (pts, nr, rw, rt, col, closed) => {
      const pc = mkP(), M = 8, n = pts.length, rows = [];
      for (let i = 0; i < n; i++) {
        const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], T = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
        let N = nr ? nr[i] : [0, 0, 1]; const d0 = N[0] * T[0] + N[1] * T[1] + N[2] * T[2]; N = norm([N[0] - T[0] * d0, N[1] - T[1] * d0, N[2] - T[2] * d0]);
        const B = cross(T, N), row = [];
        for (let k = 0; k < M; k++) { const t = k / M * Math.PI * 2, c = Math.cos(t), s2 = Math.sin(t);
          row.push(putV(pc, [pts[i][0] + B[0] * c * rw + N[0] * s2 * rt, pts[i][1] + B[1] * c * rw + N[1] * s2 * rt, pts[i][2] + B[2] * c * rw + N[2] * s2 * rt], norm([B[0] * c / rw + N[0] * s2 / rt, B[1] * c / rw + N[1] * s2 / rt, B[2] * c / rw + N[2] * s2 / rt]), col)); }
        rows.push(row);
      }
      for (let i = 0; i < (closed ? n : n - 1); i++) { const A2 = rows[i], B2 = rows[(i + 1) % n];
        for (let k = 0; k < M; k++) { const k2 = (k + 1) % M, want = pc.nor.slice(A2[k] * 3, A2[k] * 3 + 3); triTo(pc, A2[k], B2[k], B2[k2], want); triTo(pc, A2[k], B2[k2], A2[k2], want); } }
      if (!closed) for (const [i, j] of [[0, 1], [n - 1, n - 2]]) {   // the ends, closed flat
        const T = norm([pts[i][0] - pts[j][0], pts[i][1] - pts[j][1], pts[i][2] - pts[j][2]]), c = putV(pc, pts[i], T, col);
        const ring = rows[i].map(v => putV(pc, pc.pos.slice(v * 3, v * 3 + 3), T, col));
        for (let k = 0; k < M; k++) triTo(pc, c, ring[k], ring[(k + 1) % M], T);
      }
      return pc;
    };
    /* a rounded box (a superellipsoid of power e) at c with half-sizes r */
    const sbox = (c, r, e, col) => {
      const pc = mkP(), nu = 24, nv = 12, sp = (v, q) => Math.sign(v) * Math.pow(Math.abs(v), q), id = [];
      for (let j = 0; j <= nv; j++) { const v = -Math.PI / 2 + Math.PI * j / nv, row = [];
        for (let i = 0; i < nu; i++) { const u = Math.PI * 2 * i / nu, cv = Math.cos(v), sv = Math.sin(v), cu = Math.cos(u), su = Math.sin(u);
          row.push(putV(pc, [c[0] + r[0] * sp(cv, 2 / e) * sp(cu, 2 / e), c[1] + r[1] * sp(sv, 2 / e), c[2] + r[2] * sp(cv, 2 / e) * sp(su, 2 / e)],
            norm([sp(cv, 2 - 2 / e) * sp(cu, 2 - 2 / e) / r[0], sp(sv, 2 - 2 / e) / r[1], sp(cv, 2 - 2 / e) * sp(su, 2 - 2 / e) / r[2]]), col)); }
        id.push(row); }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const i2 = (i + 1) % nu, want = pc.pos.slice(id[j][i] * 3, id[j][i] * 3 + 3).map((v, k) => v - c[k]);
        triTo(pc, id[j][i], id[j][i2], id[j + 1][i2], want); triTo(pc, id[j][i], id[j + 1][i2], id[j + 1][i], want); }
      return pc;
    };
    const Yd = (x, d) => [x, top - d];   // a 2D chest-front point (x, how far below the neckline's top) as the torso's [x, y]
    /* the torso's top surface over (x, z): the highest of its rings that (x, z) is inside (its top cap rises 1.5 to the middle) */
    const topAt = (x, z) => {
      const inside = y => Math.pow(Math.abs(x) / tw(y), P) + Math.pow(Math.abs(z) / (z >= 0 ? tf(y) : tb(y)), P);
      const yT = CH + 4, q = inside(yT); if (q <= 1) return yT + 1.5 * (1 - Math.pow(q, 1 / P));
      for (let y = yT; y > CH - 30; y -= 0.25) if (inside(y) <= 1) return y;
      return CH - 30;
    };
    /* round the neck from the neckline's front ends (x = ±a, on the chest at zE) behind it: from the left end (x = a) out
       round the side, across the back Rb behind the neck's middle and round to the right end, never nearer the neck's middle
       than the ends or Rb (so it can't run into the neck) */
    const behind = (a, zE, Rb, n) => { const o = [], pE = Math.atan2(zE, a), rE = Math.hypot(a, zE);
      for (let i = 0; i <= n; i++) { const t = i / n, ph = pE - t * (Math.PI + 2 * pE), e = Math.pow(Math.max(0, 1 - Math.min(t, 1 - t) / 0.16), 2), r = Rb + (rE - Rb) * e;
        o.push([r * Math.cos(ph), r * Math.sin(ph)]); } return o; };   // (out at the ends, close round the neck the rest of the way)
    if (NK) {
      const nw = S.nw, Dn = new Float32Array(16), col = S.chest;
      const set = (kind, depth, a, fill, line, flags, tie, w1, hemD, plk) => {
        Dn.set([kind, top, depth, a, fill[0], fill[1], fill[2], line, tie ? tie[0] : 0, tie ? tie[1] : 0, tie ? tie[2] : 0, flags, w1 || 0, hemD || 0, plk || 0, CH]);
        neck = Dn; };
      const hemD = top + NK.hem, comp = lin(complement(NK.col)), tie = NK.tie;
      switch (NK.kind) {
        case 'crew': set(1, 9, nw + 2, S.skin, 2.4, 0); break;
        case 'scoop': set(1, 26, nw + 5, S.skin, 1.3, 0); break;
        case 'vneck': set(2, 24, nw + 3, S.skin, 1.3, 0); break;
        case 'lapel': set(2, 34, nw + 3, lin('#ece8df'), 1.3, 2 | 4); break;
        case 'suit': case 'vest': set(2, CH * 0.42, nw + 3, comp, 1.3, 2 | 8 | (tie ? 1 : 0), tie); break;
        case 'suitopen': set(3, 0, nw + 3, comp, 1.3, 16, null, (S.cw + S.ao) * 0.4, hemD); break;
        case 'collar': set(2, 9, nw + 1, S.skin, 0, NK.placket ? 32 : 0, null, 0, 0, 4 + (hemD - 4) * NK.placket); break;
        case 'hood': set(4, 0, 0, col, 0, 64); break;
      }
      const a = nw + 3, tri = (p, q, r, l0, l1) => extra.push(slab(surf, [Yd(...p), Yd(...q), Yd(...r)], l0, l1, col));
      if (NK.kind === 'suit') { const D = CH * 0.42; for (const k of [-1, 1]) tri([k * a, -1], [0, D], [k * (a + 9), D * 0.42], 0.1, 1.1); }
      if (NK.kind === 'suitopen') { const w1 = (S.cw + S.ao) * 0.4, hh = hemD + 1; for (const k of [-1, 1]) tri([k * a, -1], [k * (a + (w1 - a) * 0.5), -1 + hh * 0.5], [k * (a + 11), -1 + hh * 0.22], 0.1, 1.1); }
      if (NK.kind === 'collar') for (const k of [-1, 1]) tri([k * (nw + 3), -1], [0, 6], [k * (nw - 1), 14], 0.1, 1.5);
      /* a ring of cloth round the neck, through the points at(φ) (angle round the body, 0 the left, π/2 the front), radius r(φ) */
      const ring = (yAt, rAt, n) => {
        const pc = mkP(), M = 10;
        for (let i = 0; i < n; i++) {
          const th = i / n * Math.PI * 2, y = yAt(th), cs = Math.cos(th), sn = Math.sin(th), yy = Math.min(CH + 4, y);
          const x0 = tw(yy) * Math.sign(cs) * Math.pow(Math.abs(cs), 2 / P), z0 = (sn >= 0 ? tf(yy) : tb(yy)) * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / P);
          const out = norm([cs, 0, sn / DR]), r = rAt(th), c0 = [x0 + out[0] * r * 0.45, y, z0 + out[2] * r * 0.45];
          for (let k = 0; k < M; k++) { const t = k / M * Math.PI * 2, d = [out[0] * Math.cos(t), Math.sin(t), out[2] * Math.cos(t)]; putV(pc, [c0[0] + d[0] * r, c0[1] + d[1] * r, c0[2] + d[2] * r], d, col); }
        }
        for (let i = 0; i < n; i++) for (let k = 0; k < M; k++) { const i2 = (i + 1) % n, k2 = (k + 1) % M, A2 = i * M + k, B2 = i2 * M + k, C2 = i2 * M + k2, D2 = i * M + k2, want = pc.nor.slice(A2 * 3, A2 * 3 + 3); triTo(pc, A2, D2, B2, want); triTo(pc, B2, D2, C2, want); }
        extra.push(pc);
      };
      /* the hood, down: lying round the neck, low in front (as the 2D front's fold, 13 below the top), thick behind */
      if (NK.kind === 'hood' && !NK.hoodUp) ring(th => { const s2 = Math.sin(th); return s2 > 0 ? top - 1 - 12 * Math.pow(s2, 1.6) : top + 1 + 2 * (-s2); }, th => { const s2 = Math.sin(th); return s2 > 0 ? 3.6 : 3.6 + 4.4 * (-s2); }, 40);
      /* the hood, up: its neck, round the neck from the shoulders up to the chin (the hood itself: house-head-3d.js) */
      if (NK.kind === 'hood' && NK.hoodUp) {
        const pc = mkP(), n = 28, rows = 8, y0 = CH - 4, y1 = CH + 4 + 30 * S.HS;
        for (let j = 0; j <= rows; j++) { const v = j / rows, y = y0 + (y1 - y0) * v, r = nw + 8 - 4 * v, zc = 1.5 * v;
          for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2, d = [Math.cos(t), 0, Math.sin(t)]; putV(pc, [d[0] * r, y, zc + d[2] * r * 0.92], d, col); } }
        for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const i2 = (i + 1) % n, A2 = j * n + i, B2 = j * n + i2, C2 = (j + 1) * n + i2, D2 = (j + 1) * n + i, want = pc.nor.slice(A2 * 3, A2 * 3 + 3); triTo(pc, A2, D2, B2, want); triTo(pc, B2, D2, C2, want); }
        extra.push(pc);
      }
      /* ── round the neck: what the 2D front can't show. The neckline's binding (a crew neck's rib, a thin edge for a scoop
         or a V) from one end of the front's painted neckline round the back of the neck to the other; a collar standing
         round the back of the neck (a shirt's or a polo's, a jacket's, a coat's) up from the shoulders, from the front
         collar's points round. Each on the torso's top surface (topAt). ── */
      const shadeC = (c, k) => c.map(v => v * k);
      const frontD = { crew: x => { const w = nw + 2, t = (x / w + 1) / 2; return -1 + 2 * t * (1 - t) * 10; },
        scoop: x => { const w = nw + 5, t = (x / w + 1) / 2; return -1 + 2 * t * (1 - t) * 27; },
        vneck: x => -1 + 25 * (1 - Math.abs(x) / (nw + 3)), vest: x => -1 + (CH * 0.42 + 1) * (1 - Math.abs(x) / (nw + 3)) };
      const aOf = { crew: nw + 2, scoop: nw + 5, vneck: nw + 3, vest: nw + 3 }[NK.kind];
      const bind = (a, d, rw, rt, c, lift) => {   // the binding: front on the chest, then round the back
        const pts = [], nr = [];
        for (let i = 0; i <= 16; i++) { const x = -a + 2 * a * i / 16, f = surf(x, top - Math.max(-1, d(x)), lift); pts.push(f.p); nr.push(f.n); }
        const zE = surf(a, top + 1, 0).p[2];
        for (const [x, z] of behind(a, zE, nw + 2 + (a - nw - 2) * 0.5, 30).slice(1, -1)) {   // (the front ran from −a to a; behind() runs from a back round to −a, so the loop closes)
          const y = topAt(x, z), r = Math.hypot(x, z) || 1; pts.push([x, y + lift * 0.8, z]); nr.push(norm([x / r * 0.35, 1, z / r * 0.35])); }
        extra.push(band(pts, nr, rw, rt, c, true));
      };
      if (aOf) bind(aOf, frontD[NK.kind], NK.kind === 'crew' ? 1.5 : 1.0, NK.kind === 'crew' ? 0.9 : 0.55, shadeC(col, NK.kind === 'crew' ? 0.88 : 0.8), NK.kind === 'crew' ? 0.7 : 0.4);
      const collarH = { collar: 6, lapel: 8, suit: 6, suitopen: 6 }[NK.kind];
      if (collarH) {   // a collar standing up round the back of the neck, folded over, leaning out a little, lower toward the front
        const a = NK.kind === 'collar' ? nw + 3 : nw + 3.5, zE = surf(a, top - 1, 0).p[2], pts = [], nr = [];
        for (const [x, z] of behind(a, zE, nw + 2.4, 30)) {
          const r = Math.hypot(x, z) || 1, u = [x / r, 0, z / r], back = Math.max(0, -z / r), h = collarH * (0.3 + 0.7 * Math.sqrt(back)), y0 = topAt(x, z) - 0.6;
          pts.push([x + u[0] * (1 + h * 0.12), y0 + h / 2, z + u[2] * (1 + h * 0.12)]); nr.push(norm([u[0], 0.12, u[2]]));
          pts[pts.length - 1].h = h;
        }
        const pc = band(pts, nr, collarH / 2, 1.1, col, false);
        /* (band() makes one width all along: squash it toward its base where the collar is lower, toward the front) */
        const M = 8; for (let i = 0; i < pts.length; i++) { const k = pts[i].h / collarH, c0 = pts[i];
          for (let m = 0; m < M; m++) { const j = (i * M + m) * 3; pc.pos[j + 1] = c0[1] + (pc.pos[j + 1] - c0[1]) * k; } }
        extra.push(pc);
      }
      if (neck) torso.forEach(pc => { pc.decal = 2; });
    }
    /* ── accessories on the trunk (house-character.js: the necklace, the tie, the scarf's hanging end, the backpack) ── */
    {
      const nw = S.nw, inV = NK && (NK.kind === 'suit' || NK.kind === 'vest');
      /* a tie (a jacket's or a vest's is in its V: NECK_GLSL): from the collar, 5 below the neckline's top, the knot and then
         the blade, widening to 5.2 and ending in a point, 1.05 × the chest's height long */
      if (A.tie && !inV) {
        const L = CH * 1.05, tc = S.tieC;
        tie = { pin: surf(0, top - 5, 0.6).p, pieces: [slab(surf, [Yd(-3.4, 5), Yd(3.4, 5), Yd(2.2, 11), Yd(-2.2, 11)], 0.3, 1.0, tc),
          slab(surf, [Yd(-2.2, 11), Yd(2.2, 11), Yd(5.2, 5 + L - 9), Yd(0, 5 + L), Yd(-5.2, 5 + L - 9)], 0.2, 0.9, tc)] };   // (it hangs: update())
      }
      /* a necklace: a gold chain hanging in a curve 12 deep below the neck (its ends round behind the neck), a round pendant */
      if (A.necklace) {
        const pts = [], nr = [];
        for (let i = 0; i <= 14; i++) { const t = i / 14, x = (-nw - 1) * (1 - t) + (nw + 1) * t, d = 1 + 2 * t * (1 - t) * 23, f = surf(x, top - d, 1.6); pts.push(f.p); nr.push(f.n); }
        { const zE = surf(nw + 1, top - 1, 1.6).p[2];   // round the back of the neck, lying on the shoulders (topAt)
          for (const [x, z] of behind(nw + 1, zE, nw + 2.3, 26).slice(1, -1)) { const r = Math.hypot(x, z) || 1; pts.push([x, topAt(x, z) + 0.9, z]); nr.push(norm([x / r * 0.3, 1, z / r * 0.3])); } }
        const ch = band(pts, nr, 0.95, 0.95, S.gold, true), pf = surf(0, top - 13, 2.4), pd = sbox(pf.p, [3.6, 3.6, 1.7], 2, S.gold);
        ch.shine = pd.shine = 1; extra.push(ch, pd);
      }
      /* the scarf's hanging end: down the chest from the collar, 13 wide, a little to the left and leaning 4°, in 7 px bands of
         its three colours, with a fringe (the wrap round the neck: place()) */
      if (A.scarf) {
        const L = CH * 0.95, W = 13, x0 = nw * 0.35, c4 = Math.cos(4 * Math.PI / 180), s4 = Math.sin(4 * Math.PI / 180);
        const at = (x, y) => Yd(x0 + x * c4 + y * s4, -1 - x * s4 + y * c4);   // (from under the wrap)
        for (let y = 0, i = 0; y < L - 6; y += 7, i++) { const y2 = Math.min(L - 6, y + 7); extra.push(slab(surf, [at(0, y), at(W, y), at(W, y2), at(0, y2)], 1.6, 2.8, S.scarf[i % 3])); }
        for (let i = 0; i < 5; i++) { const x = 1.5 + i * 2.5; extra.push(slab(surf, [at(x - 0.7, L - 6.5), at(x + 0.7, L - 6.5), at(x + 0.7, L), at(x - 0.7, L)], 1.8, 2.6, S.scarf[0])); }
      }
      /* a backpack on the back (from the shoulder blades, 10 above the shoulders, to just above the waist; nearly as wide as
         the chest) with a pocket on it, and its straps over the shoulders and down the chest, the loose ends hanging */
      if (A.backpack) {
        const pc = S.packC, e = S.cw + S.ao, pw = e * 0.95 * 0.92, y1 = CH + 6, y0 = CH * 0.1, ym = (y0 + y1) / 2, rz = 9;
        const bz = -tb(Math.min(CH - 12, ym)) - rz * 0.6;
        extra.push(sbox([0, ym, bz], [pw, (y1 - y0) / 2, rz], 3.2, pc));
        extra.push(sbox([0, y0 + 17, bz - rz + 0.8], [pw * 0.6, 9, 3.6], 3.2, pc.map(v => v * 0.72)));
        const yTop = x => { let y = CH + 4; while (y > CH - 12 && tw(y) < Math.abs(x) + 1) y -= 0.5; return y; };
        for (const k of [-1, 1]) {
          const xs = k * S.sw * 0.6, xe = k * e * 0.82, pts = [], nr = [];
          for (let i = 0; i <= 6; i++) { const t = i / 6, y = CH * 0.5 + (CH + 1 - CH * 0.5) * t, x = xe + (xs - xe) * t * t, f = surf(x, Math.min(y, yTop(x)), 1.4); pts.push(f.p); nr.push(f.n); }
          const yt = yTop(xs); pts.push([xs, yt + 1.6, 0]); nr.push([0, 1, 0]);
          for (let i = 0; i <= 3; i++) { const y = Math.min(yt, CH + 1) - i * 3, f = surf(xs, y, 1.4, true); pts.push(f.p); nr.push(f.n); }
          extra.push(band(pts, nr, 2.2, 0.9, pc));
          const lp = [], ln = []; for (let i = 0; i <= 3; i++) { const f = surf(xe, CH * 0.5 - 16 * i / 3, 2); lp.push(f.p); ln.push(f.n); }
          extra.push(band(lp, ln, 1.1, 0.8, pc));
        }
      }
    }
    torso.push(...extra);
    /* pelvis: y from the root (the hip joints are 2 below it) */
    const hipR = S.hw, hipY = S.fem ? 13 : -4, WA = S.WA;
    const pw = curve((S.fem
      ? (() => {   /* the hips widest low, at the top of the thighs (about the outer thigh's width there: no knob over it), and from there
           up to the waist in one round curve, steep only near the top: sin^0.85 of the way down from the waist */
          const Wd = S.hx + S.leg[0] - 0.5, y0 = -3, out = [[-18, Wd * 0.55], [-10, Wd * 0.84]];   // (just inside the outer thigh: the side runs on down the thigh, no step)
          for (const u of [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.74, 0.85, 0.94, 1]) out.push([y0 + (WA - y0) * u, (S.ww - 0.5) + (Wd - S.ww + 0.5) * Math.pow(Math.sin(Math.PI / 2 * (1 - u)), 0.85)]);
          out.push([WA + 8, S.ww - 1]); return out; })()
      : [[-18, hipR * 0.66], [-10, hipR * 0.9], [-4, hipR], [WA * 0.5, (hipR + wJ) / 2 + 1], [WA + 8, wJ]]).map(([y, v]) => [y, v + lo]));
    const pf = curve((S.fem
      ? [[-18, hipR * TD * 0.5], [-8, hipR * TD * (0.8 + heavy * 0.3)], [hipY, hipR * TD * (0.85 + heavy * 0.3)], [WA, (S.ww - 0.5) * TD * (1 + heavy * 0.15)], [WA + 8, (S.ww - 1) * TD]]
      : [[-18, hipR * TD * 0.55], [-8, hipR * TD * 0.9], [WA * 0.5, (hipR + wJ) / 2 * TD * (1 + heavy * 0.3)], [WA + 8, wJ * TD]]).map(([y, v]) => [y, v + lo * TD]));
    const pbk = curve((S.fem
      ? [[-18, hipR * TD * 0.6], [-6, hipR * TD * 1.02], [hipY - 4, hipR * TD * 0.95], [WA, (S.ww - 0.5) * TD], [WA + 8, (S.ww - 1) * TD]]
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
    /* below the hips' widest (y yb) the pelvis closes in one round curve, a quarter ellipse RB deep, at its sides, front and
       back alike: the bottom follows on from the hips' own curve, with no waist above a knob and no flat base */
    const yb = S.fem ? -4 : -4, RB = S.fem ? 21 : 19, rnd = v => { const v0 = v(yb); return y => y >= yb ? v(y) : v0 * Math.sqrt(Math.max(1e-6, 1 - Math.pow((yb - y) / RB, 2))); };
    pW = rnd(pW); pF = rnd(pF); pB = rnd(pB);
    const pYs = [1, 0.995, 0.98, 0.95, 0.9, 0.83, 0.74, 0.63, 0.5, 0.36, 0.2].map(k => yb - RB * k).concat(steps(yb, WA + 8, 24));
    const pelvis = [loft(pYs, pW, pF, pB, () => S.pelvis, false, false)];   // (its bottom ring is a point: no cap)
    /* a fanny pack: a belt round the hips (9 below the waist joint) and a pouch in front, 26 wide, with a zip */
    if (A.fannypack) {
      const pc = S.packC, y = WA - 9, psf = surfOf(pW, pF, pB), pts = [], nr = [];
      for (let i = 0; i < 40; i++) { const th = i / 40 * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th), x = pW(y) * Math.sign(cs) * Math.pow(Math.abs(cs), 2 / P), z = (sn >= 0 ? pF(y) : pB(y)) * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / P), n = norm([cs, 0, sn / DR]);
        pts.push([x + n[0] * 1.2, y, z + n[2] * 1.2]); nr.push(n); }
      pelvis.push(band(pts, nr, 2.5, 1, pc, true));
      const zf = psf(0, y, 0).p[2];
      pelvis.push(sbox([0, y - 2.5, zf + 3.2], [13, 7.5, 4.5], 3.4, pc));
      pelvis.push(band([[-9.5, y - 1, zf + 7.6], [9.5, y - 1, zf + 7.6]], [[0, 0, 1], [0, 0, 1]], 0.45, 0.35, dark(pc)));
    }
    return { torso, pelvis, neck, tie };
  }

  /* ── a head's mesh, from its modelled pieces (house-head-3d.js) ──
     Normals per piece (pieces keep hard edges where they meet), then the outline: the same
     mesh again, reversed, marked aHull (the shader pushes it out and colours it dark). */
  function headGeometry(THREE, pieces, cell) {
    const pos = [], col = [], dec = [], pat = [], uv3 = [], idx = [], hw = [], pin = [];
    for (const P of pieces) {
      const o = pos.length / 3;
      for (let i = 0; i < P.pos.length / 3; i++) { hw.push(P.hangW ? P.hangW[i] : 0); const q = P.pin || [0, 0, 0]; pin.push(q[0], q[1], q[2]); }   // hair that hangs (see the shader)
      for (let i = 0; i < P.pos.length; i++) pos.push(P.pos[i]);
      for (let i = 0; i < P.col.length; i++) col.push(P.col[i]);
      for (let i = 0; i < P.pos.length / 3; i++) { const sv = P.shineV ? P.shineV[i] : (P.shine || 0); dec.push(P.decal + (sv ? (sv >= 3.5 ? 40 : sv >= 2.5 ? 30 : sv > 1.5 ? 20 : 10) : 0)); /* (+30: metal that reflects, +40: a lacquer's clear coat) */ pat.push(P.pat ? P.pat[i] : 0); uv3.push(P.uv2 ? P.uv2[i * 2] : 0, P.uv2 ? P.uv2[i * 2 + 1] : 0); }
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
    { const A = new Float32Array(n * 2); A.set(pat); geo.setAttribute('aPat', new THREE.BufferAttribute(A, 1)); }
    { const A = new Float32Array(n * 4); A.set(uv3); A.set(uv3, n * 2); geo.setAttribute('aUv3', new THREE.BufferAttribute(A, 2)); }   // a printed page's picture: where on it (decal 3)   // a garment's pattern: 1 the top's, 2 the bottom's (the trunk)
    geo.setAttribute('aHull', new THREE.BufferAttribute(H2, 1));
    geo.setAttribute('aCell', new THREE.BufferAttribute(new Float32Array(n * 2).fill(cell), 1));
    const HW = new Float32Array(n * 2), PN = new Float32Array(n * 6); HW.set(hw); HW.set(hw, n); PN.set(pin); PN.set(pin, n * 3);
    geo.setAttribute('aHang', new THREE.BufferAttribute(HW, 1));
    geo.setAttribute('aPin', new THREE.BufferAttribute(PN, 3));
    geo.setIndex(I2); g.dispose();
    return geo;
  }
  /* the lenses' mesh: positions, normals, colours with their opacity (rgba) */
  function glassGeometry(THREE, pieces) {
    const pos = [], col = [], idx = [];
    for (const P of pieces) { const o = pos.length / 3;
      for (let i = 0; i < P.pos.length; i++) pos.push(P.pos[i]);
      for (let i = 0; i < P.pos.length / 3; i++) col.push(P.col[i * 3], P.col[i * 3 + 1], P.col[i * 3 + 2], P.alpha ? P.alpha[i] : 0.4);
      for (let i = 0; i < P.idx.length; i++) idx.push(P.idx[i] + o); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  /* a placed point (local stage px) in the world, metres */
  const toWorld = (P, v) => [(v[0] * P.cy + v[2] * P.sy) * K + P.ox, v[1] * K + P.oy, (-v[0] * P.sy + v[2] * P.cy) * K + P.oz];
  global.HouseCharacterThree = { lowSpec, crowd, toWorld, METRES_PER_PX: K };
  /* in 3D a hand is seen from every side, so "pointing (back of hand)" is just pointing: the 3D pages don't offer it
     (house-character.js's own list, as the poser and keyframe pages read it; a saved one is drawn as pointing) */
  /* the vehicles from the City Playground (house-items-three.js), offered as props on the 3D pages too (house-character.js
     knows only the car, and draws nothing for the others in 2D) */
  { const HC = global.HouseCharacter, V = [['taxi', 'Taxi', '#fbc02d'], ['pickup', 'Pickup truck', '#1565C0'], ['van', 'Van', '#FFFFFF'], ['bus', 'Bus', '#1e88e5'],
      ['motorcycle', 'Motorcycle', '#CC0000'], ['truck', 'Truck (cab)', '#c62828'], ['semi', 'Truck and trailer', '#c62828']];
    if (HC && HC.PROPS) for (const [id, label, col] of V) if (!HC.PROPS[id]) HC.PROPS[id] = { label, col, only3d: true }; }
  { const HC = global.HouseCharacter;
    if (HC && Array.isArray(HC.ITEM_CATS)) for (const c of HC.ITEM_CATS) if (Array.isArray(c[1])) { const i = c[1].indexOf('hand_pointback'); if (i >= 0) c[1].splice(i, 1); } }
})(typeof window !== 'undefined' ? window : globalThis);
