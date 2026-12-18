/* ══════════════════════════════════════════════════════════════════════════
   house-three-people.js — the House Builder's people as real 3D figures in its
   three.js view (house-three.js), drawn by house-character-three.js.

   Load after house-character.js, house-character-3d.js, house-head-3d.js,
   house-character-three.js and house-three.js:

     const people3d = HouseThreePeople.create(view3d, engine)
     people3d.sync(pictures)     everyone to show, as the pictures the page already makes for
                                 house-character-3d.js (the SVG people): { character, level, key,
                                 x, y, z, facing, ground, seat, place, bed, side, bunk, swim, sink,
                                 bob, opacity } — see that file. The same list, so the page decides
                                 who is where (and how they are posed) once, for both views.
                                 A picture with statue: '#rrggbb' is a statue: drawn all in that one
                                 colour (its shading kept, from how light each part would be).
     people3d.dispose()

   Where they go, as in the SVG:
     standing / walking   feet at x, y (z above the floor: a stair, a landing), facing `facing`
     on a seat            hips on the cushion (house-character-3d.js's seatSpot), facing the seat's way
     in a bed or a bath   lying on their back, head on the pillow, eyes shut, under a duvet
                          (in a bath: in the water, a little foam over them)
     swimming             standing on the pool's bottom, the water just under the shoulders
   People drawn faint in the SVG (being put down, moved or erased; coming in or leaving) are
   drawn see-through here too. The figures are lit (a soft sky light and a sun), and dimmer at
   night; they stand in the house's own depth, so walls and furniture hide them by themselves.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const PX_PER_M = 405.33 / 1.72, K = 1 / PX_PER_M;   // house-character.js stage px ↔ metres
  const STAGE_GROUND = 550, WATER_Z = -0.15;          // the stage's ground line; a pool's water, below the floor
  const FAINT = 0.45;                                 // how solid a faint person is
  // what changes with the pose, not with who they are or what they wear
  const POSE_KEYS = ['joints', 'torsoOrientation', 'pelvisOrientation', 'head', 'headNod', 'back', 'flipped', 'eyebrows', 'eyes', 'mouth',
    'lift', 'shift', 'x3', 'name', 'schema', 'pose3d', 'cast', 'held', 'prop'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function create(view, engine, opts) {
    opts = opts || {};
    const T = view.THREE, HC = global.HouseCharacter, HCT = global.HouseCharacterThree, HC3D = global.HouseCharacter3D;
    if (!T || !HC || !HCT || !global.HouseHead3D) throw new Error('HouseThreePeople needs three.js (house-three.js), house-character.js, house-head-3d.js and house-character-three.js.');
    const renderer = view.renderer, S = engine.state;
    // the people's materials are lit and colour-managed (sRGB out); the house's own shaders don't
    // convert colours at all, so they look exactly as before
    renderer.outputColorSpace = T.SRGBColorSpace;

    const group = new T.Group(); group.name = 'house-people';
    view.scene.add(group);
    const hemi = new T.HemisphereLight(0xffffff, 0x8a8f99, 2.2), sun = new T.DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 6, 4); group.add(hemi, sun);
    const grad = new T.DataTexture(new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 3, 1);
    grad.minFilter = grad.magFilter = T.NearestFilter; grad.needsUpdate = true;

    /* two crowds: everyone solid, and the faint ones (see-through materials) */
    function makeCrowd(faint) {
      const c = HCT.crowd(T, { scene: group, renderer, max: faint ? 12 : 40, heads: faint ? 12 : 40, line: opts.line });
      if (faint) fade(c, FAINT);
      return c;
    }
    function fade(c, a) {
      c.group.traverse(o => {
        const m = o.material; if (!m || m._hbFaded) return;
        m._hbFaded = true; m.transparent = true;
        if (m.isShaderMaterial) m.fragmentShader = m.fragmentShader.replace('vCol * 0.42, 1.0)', 'vCol * 0.42, ' + a.toFixed(3) + ')');   // the outlines
        else if (m.isMeshBasicMaterial) m.opacity *= a;                                                                           // the shadows
        else {
          m.opacity = a;
          if (o.isBatchedMesh) {   // heads and trunks: their outline pass too
            const ob = m.onBeforeCompile;
            m.onBeforeCompile = (sh, r) => { ob.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('vColor.rgb * 0.42, 1.0)', 'vColor.rgb * 0.42, opacity)'); };
            m.customProgramCacheKey = () => 'hc3-head-geo-faint';
          }
        }
        m.needsUpdate = true;
      });
    }
    const solid = makeCrowd(false);
    let faint = null;
    /* statues: a crowd for each paint, whose materials draw everything (skin, hair, clothes, face) in that one
       colour, lit like everyone (its light and shade), its outline a darker shade of it */
    const statueCrowds = new Map();
    function statueCrowd(hex) {
      let c = statueCrowds.get(hex); if (c) return c;
      c = HCT.crowd(T, { scene: group, renderer, max: 24, heads: 24, atlas: 1024, line: opts.line });
      const col = new T.Color(hex);
      c._statueU = { value: new T.Vector3(col.r, col.g, col.b) };   // (linear, as three.js works in)
      paintStatue(c);
      statueCrowds.set(hex, c);
      return c;
    }
    // (again whenever the crowd may have made something new: hair, a hat, a held thing come with their own materials)
    function paintStatue(c) {
      const u = c._statueU;
      const PAINT = 'diffuseColor.rgb = uStatue * 0.6;\n';   // after the colours and the face markings, before the light (which brightens it about as much)
      c.group.traverse(o => {
        [].concat(o.material || []).forEach(m => paintMat(m));
      });
      function paintMat(m) {
        if (!m || m._hbStatue || m.isMeshBasicMaterial) return;   // (the shadows stay shadows)
        m._hbStatue = true;
        if (m.isShaderMaterial) {   // the outlines: a darker shade of the paint
          m.uniforms = Object.assign({}, m.uniforms, { uStatue: u });
          m.fragmentShader = 'uniform vec3 uStatue;\n' + m.fragmentShader.replace('vCol * 0.42', 'uStatue * 0.4');
        } else {
          const ob = m.onBeforeCompile, ok = m.customProgramCacheKey;
          m.onBeforeCompile = (sh, r) => {
            if (ob) ob.call(m, sh, r);
            sh.uniforms.uStatue = u;
            sh.fragmentShader = 'uniform vec3 uStatue;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', PAINT + '#include <emissivemap_fragment>')
              .replace('linearToOutputTexel(vec4(vColor.rgb * 0.42, 1.0))', 'linearToOutputTexel(vec4(uStatue * 0.4, 1.0))');   // (the heads' own outline pass)
          };
          m.customProgramCacheKey = () => (ok ? ok.call(m) : '') + '-statue';
        }
        m.needsUpdate = true;
      }
    }
    const headsOf = c => c.group.children.find(o => o.isBatchedMesh);

    /* ── who is where ── */
    const looks = new WeakMap(), pivs = new WeakMap();
    const lookOf = d => { let k = looks.get(d); if (k == null) { k = JSON.stringify(Object.keys(d).filter(n => !POSE_KEYS.includes(n)).sort().map(n => [n, d[n]])); looks.set(d, k); } return k; };
    const pivotsOf = d => { let p = pivs.get(d); if (!p) { p = HC.pivots(d); pivs.set(d, p); } return p; };
    const copy = c => HC.normalize(JSON.parse(JSON.stringify(c)));
    // a facing in the builder's degrees (clockwise from north, north = −y) for a direction (dx, dy) on the floor
    const facingOf = (dx, dy) => Math.atan2(dx, -dy) * 180 / Math.PI;

    /* where a picture's person goes → { d, x, y, facing, feet | root, ground, sleep? } (metres; root: the hips'
       height, for someone sitting or lying; feet: the lowest point's, for everyone else) */
    function resolve(o) {
      const L = o.level || 0, F = S.floors[L]; if (!F) return null;
      const base = engine.baseZ(L);
      if (o.bed != null) { const f = F.furniture[o.bed]; return f ? sleeper(o, f, base) : null; }
      let d = o.character, x = o.x, y = o.y, facing = o.facing, root = null, feet = base + (+o.z || 0);
      if (o.seat != null) {
        const f = F.furniture[o.seat]; if (!f) return null;
        const FU = engine.FURN[f.type] || {};
        const sp = HC3D && HC3D.seatSpot ? HC3D.seatSpot(engine, f, o.place, d)
          : (() => { const [sx, sy] = engine.furnPt(f, 0, 0); return { x: sx, y: sy, z: FU.levels && FU.levels[0] ? FU.levels[0].z : 0.45 }; })();
        x = sp.x; y = sp.y; facing = (f.dir || 0) * 90;
        root = base + sp.z + 16 * K;            // as in the SVG: the bottom of the pelvis (16 px under the hips' joint) on the cushion
      }
      if (o.swim) {
        // standing on the bottom with the water just under the shoulders (sink: part way, on a ladder; bob: treading water)
        const neckH = (STAGE_GROUND - pivotsOf(d).neck.y) * K, sink = o.sink != null ? clamp(+o.sink, 0, 1) : 1;
        feet = base + (WATER_Z - (neckH - 0.13)) * sink + (+o.bob || 0);
      }
      if (x == null || y == null) return null;
      return { d, x, y, facing: facing == null ? 135 : (typeof facing === 'number' ? facing : ({ N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 }[facing] || 0)),
        root, feet, ground: base + (+o.ground || 0) };
    }
    /* lying on the back in a bed (or a bath): a side-view pose (turned −90) tipped over by its whole-body
       joint, so the front faces up and the head points to the bed's head end; legs straight, toes up */
    const sleepLooks = new WeakMap();
    function sleeper(o, f, base) {
      const FU = engine.FURN[f.type], bath = f.type === 'bathtub';
      const memo = sleepLooks.get(o.character) || {}, mk = bath ? 'bath' : 'bed';
      let d = memo[mk];
      if (!d) {
        d = copy(o.character);
        if (bath) Object.assign(d, d.bodyType === 'female' ? { upperGarment: 'swimsuit', lowerGarment: null } : { upperGarment: null }, { scarf: null, headwear: null });   // in the bath: bare shoulders
        HC.JOINTS.forEach(([k]) => { d.joints[k] = 0; });
        Object.assign(d, { torsoOrientation: -90, pelvisOrientation: -90, head: 'left', headNod: 0, back: false, eyes: bath ? 'open' : 'closed', eyebrows: 'neutral', mouth: 'rest' });
        d.joints.ankleL = d.joints.ankleR = 90;
        d._neckRoot = (() => { const pv = HC.pivots(d); return Math.hypot(pv.neck.x - pv.root.x, pv.neck.y - pv.root.y) * K; })();
        d.joints.root = 90;
        memo[mk] = d; sleepLooks.set(o.character, memo);
      }
      const bw = FU.w, bd2 = FU.d / 2, half = bw >= 1.2 ? bw / 4 : 0;
      const zo = f.type === 'bunkbed' && (o.bunk === 'top' || o.bunk === 1) ? 0.9 : 0;   // the top bunk is 0.9 m higher
      const u = o.side === 0 || o.side === 'left' ? -half : o.side === 1 || o.side === 'right' ? half : 0;
      const hv = -bd2 + 0.42;                                    // where the neck is (as in the SVG)
      const [x, y] = engine.furnPt(f, u, hv + d._neckRoot);      // the hips, down the bed from there
      const a = engine.furnPt(f, 0, 0), b = engine.furnPt(f, 0, 1);
      const root = bath ? base + 0.4 : base + zo + 0.49 + 0.085; // on the mattress (or low in the bath, the face just out of the water)
      return { d, x, y, facing: facingOf(b[0] - a[0], b[1] - a[1]), root, feet: root, ground: base, sleep: { f, u, zo, base, bath, hv } };
    }

    /* ── keeping the crowds in step with the pictures ── */
    const entries = new Map();   // key → { cp, crowd, look, pose, root, off }
    let propSig = '';
    function sync(pics) {
      const seen = new Set(), sleeping = [];
      (pics || []).forEach((o, i) => {
        const r = resolve(o); if (!r) return;
        const isFaint = o.opacity != null && o.opacity < 0.95;
        let key = (o.key != null ? String(o.key) : 'i' + i) + (isFaint ? '~' : '');
        if (o.statue) key = 'statue:' + o.statue + ':' + key;   // (a new paint: a new figure, in that paint's crowd)
        while (seen.has(key)) key += '+';
        seen.add(key);
        const crowd = o.statue ? statueCrowd(o.statue) : isFaint ? (faint || (faint = makeCrowd(true))) : solid;
        let e = entries.get(key);
        if (e && e.crowd !== crowd) { e.crowd.remove(e.cp); entries.delete(key); e = null; }
        const look = lookOf(r.d);
        if (!e) {
          e = { crowd, look, pose: null, root: null, off: 0 };
          e.cp = crowd.add(r.d, { action: () => e.pose });
          entries.set(key, e);
        } else if (e.look !== look) { e.cp.set({ character: r.d }); e.look = look; }
        const cp = e.cp, d = r.d;
        cp.data.eyebrows = d.eyebrows; cp.data.eyes = d.eyes; cp.data.mouth = d.mouth;   // a new face repaints only the face
        e.pose = { j: Object.assign({}, d.joints), turn: d.torsoOrientation || 0, head: d.head || 'front', nod: d.headNod || 0 };
        // three.js: x = east, z = south (the builder's y), y up; a facing of 0 there is toward +z (south)
        cp.x = r.x; cp.z = r.y; cp.facing = 180 - r.facing; cp.ground = r.ground; cp.visible = true;
        e.root = r.root;
        cp.y = r.root == null ? r.feet : r.root + e.off;   // (the crowd puts the lowest point on y: off is how far the hips are above it)
        if (r.sleep) sleeping.push(Object.assign({ faint: isFaint }, r.sleep));
      });
      entries.forEach((e, k) => { if (!seen.has(k)) { e.crowd.remove(e.cp); entries.delete(k); } });
      props(sleeping);
      view.draw();
    }

    /* every frame: pose and place everyone; someone sitting or lying is moved up or down until their
       hips are where they should be (their pelvis's place is read back from the crowd) */
    const M4 = new T.Matrix4();
    const stop = view.onRender(cam => {
      dim();
      const t = performance.now() / 1000;
      for (let pass = 0; pass < 3; pass++) {
        solid.update(cam, t); if (faint) faint.update(cam, t);
        statueCrowds.forEach(c => { c.update(cam, t); paintStatue(c); });
        let again = false;
        entries.forEach(e => {
          if (e.root == null || !e.cp.trunk || !e.cp.visible) return;
          headsOf(e.crowd).getMatrixAt(e.cp.trunk.ids[1], M4);
          const hipY = M4.elements[13];
          e.off = e.cp.y - hipY;
          if (Math.abs(hipY - e.root) > 0.002) { e.cp.y = e.root + e.off; again = true; }
        });
        if (!again) break;
      }
      if (solid.stats().pending || (faint && faint.stats().pending) || [...statueCrowds.values()].some(c => c.stats().pending)) view.draw();   // heads still being made: draw again when they are
    });
    // the people's light follows the time of day: dimmer and a little blue at night, a little warm at dusk
    function dim() {
      const s = view.skyNow || { night: 0, dusk: 0 }, n = clamp(s.night / 0.64, 0, 1), k = clamp(s.dusk / 0.24, 0, 1);
      hemi.intensity = 2.2 * (1 - 0.6 * n); sun.intensity = 1.6 * (1 - 0.88 * n);
      hemi.color.setRGB(1 - 0.3 * n, 1 - 0.22 * n - 0.1 * k, 1 - 0.25 * k);
      sun.color.setRGB(1, 1 - 0.25 * k, 1 - 0.45 * k);
    }

    /* ── duvets over the sleepers, water and foam in a bath ── */
    const propGroup = new T.Group(); propGroup.name = 'house-people-props'; group.add(propGroup);
    const cssFill = cls => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), pg = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      svg.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden'; pg.setAttribute('class', cls); svg.appendChild(pg); document.body.appendChild(svg);
      const m = /rgba?\(([^)]+)\)/.exec(getComputedStyle(pg).fill || ''); svg.remove();
      return m ? m[1].split(/[ ,/]+/).slice(0, 3).map(v => +v / 255) : null;
    };
    const linColour = rgb => new T.Color().setRGB(rgb[0], rgb[1], rgb[2]).convertSRGBToLinear();
    function props(list) {
      const sig = JSON.stringify(list.map(s => [s.f.type, s.f.X, s.f.Y, s.f.dir, s.u, s.zo, s.base, s.faint]));
      if (sig === propSig) return;
      propSig = sig;
      propGroup.children.slice().forEach(m => { propGroup.remove(m); m.geometry.dispose(); m.material.dispose(); });
      if (!list.length) return;
      const duvet = linColour(cssFill('m-duvet ft') || [0.93, 0.93, 0.95]);
      list.forEach(s => {
        const P = (uu, vv, z) => { const [x, y] = engine.furnPt(s.f, uu, vv); return [x, z, y]; };
        const toon = (col, op) => new T.MeshToonMaterial({ color: col, gradientMap: grad, side: T.DoubleSide, transparent: op < 1, opacity: op });
        const op = s.faint ? FAINT : 1;
        if (s.bath) {
          // the water inside the tub's rim (7 cm in from the outside all round), and foam over the body
          const z = s.base + 0.47, q = [[-0.3, -0.775], [0.3, -0.775], [0.3, 0.775], [-0.3, 0.775]].map(([a, b]) => P(a, b, z));
          const g = new T.BufferGeometry();
          g.setAttribute('position', new T.Float32BufferAttribute([...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]], 3));
          const w = new T.Mesh(g, new T.MeshBasicMaterial({ color: linColour([0x8f / 255, 0xd0 / 255, 0xef / 255]), transparent: true, opacity: 0.55 * op, depthWrite: false, side: T.DoubleSide }));
          w.renderOrder = 6; propGroup.add(w);
          const fg = [], ball = new T.SphereGeometry(1, 10, 7);
          for (let k = 0; k < 22; k++) {
            const a = (k * 2.39996) % 1, b = (k * 0.618034) % 1, r = 0.035 + ((k * 0.37) % 0.5) * 0.04;
            const v = k < 8 ? s.hv + 0.02 + b * 0.05 : s.hv + 0.14 + b * 0.8, uu = k < 8 ? -0.24 + k * 0.068 : (a - 0.5) * 0.46;
            const m = ball.clone(); m.scale(r, r * 0.6, r); m.translate(...P(uu, v, z)); fg.push(m);
          }
          const foam = new T.Mesh(mergeGeos(fg), toon(new T.Color(1, 1, 1), op));
          ball.dispose(); fg.forEach(g2 => g2.dispose());
          propGroup.add(foam);
          return;
        }
        // a soft lump the width of one person, from the chest to the foot of the bed, its sides sloping in
        const bd2 = engine.FURN[s.f.type].d / 2, v0 = -bd2 + 0.5, v1 = bd2 - 0.03, SH = 0.31, FT = 0.25, H = 0.25, I = 0.09;
        const z0 = s.base + s.zo + 0.49, z1 = z0 + H, u = s.u;
        const B = [[u - SH, v0], [u + SH, v0], [u + FT, v1], [u - FT, v1]].map(([a, b]) => P(a, b, z0));
        const Tq = [[u - SH + I, v0 + I * 0.5], [u + SH - I, v0 + I * 0.5], [u + FT - I, v1 - I * 0.5], [u - FT + I, v1 - I * 0.5]].map(([a, b]) => P(a, b, z1));
        const pos = [];
        const quad = (a, b, c, d2) => pos.push(...a, ...b, ...c, ...a, ...c, ...d2);
        quad(Tq[0], Tq[1], Tq[2], Tq[3]);
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(B[i], B[j], Tq[j], Tq[i]); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
        propGroup.add(new T.Mesh(g, toon(duvet, op)));
      });
      view.draw();
    }
    // a few geometries as one (positions and normals; each made non-indexed)
    function mergeGeos(list) {
      const P = [], N = [];
      list.forEach(g => { const h = g.index ? g.toNonIndexed() : g; P.push(...h.attributes.position.array); N.push(...h.attributes.normal.array); if (h !== g) h.dispose(); });
      const out = new T.BufferGeometry();
      out.setAttribute('position', new T.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
      return out;
    }

    function dispose() {
      stop();
      entries.forEach(e => e.crowd.remove(e.cp)); entries.clear();
      solid.dispose(); if (faint) faint.dispose(); statueCrowds.forEach(c => c.dispose());
      props([]); group.removeFromParent(); grad.dispose();
      view.draw();
    }
    return { sync, dispose, get count() { return entries.size; }, crowds: () => [solid, faint, ...statueCrowds.values()].filter(Boolean) };
  }
  global.HouseThreePeople = { create };
})(typeof window !== 'undefined' ? window : globalThis);
