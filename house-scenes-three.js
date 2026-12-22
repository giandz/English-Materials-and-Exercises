/* ══════════════════════════════════════════════════════════════════════════
   house-scenes-three.js — the "people scenes" (street, party, classroom, beach, ski resort, restaurant) in 3D,
   for the 3D versions of the people-scenes activities. The places are built here; the people are
   house-character-three.js's own 3D house characters, set where the 2D activity puts them.

     const view = HouseScenes3D.create(THREE, hostElement, { onPick(person) });
     view.show(sceneId, people)   people as the 2D pages make them: { d (HouseCharacter), X, Y (where the
                                  feet are in the 2D picture, 1200 × 700), seated, role (a musician),
                                  onTable / noTable (a dining-table guest) … }
     view.reset()                 back to the starting view; view.angle('front' | 'left' | 'right' | 'above')
     view.place(X, Y)             → { x, z }: where a 2D picture point on the floor is, in px of the 3D world
     view.target(sceneId, name)   → [x, y, z] px: a named thing in the scene ('the window', 'the bus stop' …)
     view.png()                   a picture of the view
     view.destroy()

   Needs house-character.js, house-head-3d.js, house-items-three.js and house-character-three.js loaded first.

   THE 2D PICTURE IN 3D
   The 2D scenes are drawn at a raised, side-on game angle: a person whose feet are at height Y in the picture
   is drawn at scale s = 0.5 + 0.3 (Y − 330) / 370. Here that scale is turned into distance from a camera
   (distance = F / s), and X across the picture into x = (X − 600) / s, so from the starting camera everyone
   stands about where the 2D picture has them, and the walls behind are the 2D picture's own walls.
   Drag to look round, right-drag (or Shift + drag) to move, the wheel to zoom.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const PW = 1200, HZ = 330, F = 1110, ZC = 1708;
  const sOf = Y => Math.max(0.44, 0.5 + 0.3 * (Y - HZ) / 370);
  const zOf = Y => ZC - F / sOf(Y);
  const xOf = (X, Y) => (X - PW / 2) / sOf(Y);
  const ZW = zOf(HZ);   // the back wall (−512)

  /* ── the walls: the 2D pictures' own backgrounds, without what stands on the floor (that is built in 3D) ── */
  const win = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c || '#bcdcf0'}" stroke="#5a5a5a" stroke-width="2"/><path d="M${x + w / 2},${y}V${y + h}M${x},${y + h / 2}H${x + w}" stroke="#5a5a5a" stroke-width="1.5"/>`;
  const FONT = 'font-family="Helvetica, Arial, sans-serif"';
  function curtain(x0, x1, base) {   // a stage's curtain and valance, down to the wall's foot
    let folds = ''; for (let x = x0 + 34; x < x1 - 20; x += 28) folds += `M${x},118V${base}`;
    return `<rect x="${x0 + 12}" y="112" width="${x1 - x0 - 24}" height="${base - 112}" fill="#7a1f2b" stroke="#4a1019" stroke-width="2"/><path d="${folds}" stroke="#5e1620" stroke-width="2" fill="none"/><rect x="${x0 + 4}" y="104" width="${x1 - x0 - 8}" height="14" rx="4" fill="#c9a23a" stroke="#8c6d1c" stroke-width="2"/>`;
  }
  const WALLS = {
    street() { let s = `<rect width="${PW}" height="${HZ}" fill="#bfe3f5"/>`;
      const B = [[0, 250, '#d9a066'], [250, 300, '#c9d2d9'], [550, 230, '#e2c4a0'], [780, 420, '#b7c4a3']];
      B.forEach(([x, w, c], i) => { const top = [40, 10, 70, 30][i]; s += `<rect x="${x}" y="${top}" width="${w}" height="${HZ - top}" fill="${c}" stroke="#5a5a5a" stroke-width="2"/>`;
        for (let wx = x + 26; wx + 50 < x + w; wx += 78) for (let wy = top + 24; wy < 170; wy += 72) s += win(wx, wy, 50, 46);
        s += `<rect x="${x + w / 2 - 24}" y="238" width="48" height="92" fill="#6b4a2f" stroke="#3d2a1a" stroke-width="2"/><circle cx="${x + w / 2 + 14}" cy="286" r="3" fill="#e2b23a"/>`; });
      s += `<path d="M560,205H770L756,236H574Z" fill="#CC0000" stroke="#7a0000" stroke-width="2"/><rect x="590" y="244" width="60" height="56" fill="#bcdcf0" stroke="#5a5a5a" stroke-width="2"/>`;
      return s; },
    party() { let s = `<rect width="${PW}" height="${HZ}" fill="#f6dcc8"/><rect x="0" y="${HZ - 16}" width="${PW}" height="16" fill="#b98a55"/>`;
      s += win(120, 70, 150, 150) + `<rect x="380" y="60" width="330" height="70" rx="8" fill="#fff" stroke="#CC0066" stroke-width="3"/><text x="545" y="108" font-size="38" font-weight="700" text-anchor="middle" fill="#CC0066" ${FONT}>HAPPY BIRTHDAY</text>`;
      const c = ['#CC0000', '#FFCC00', '#0066CC', '#00CC66', '#FF66CC', '#6600CC'], sag = x => Math.round(14 + 34 * Math.abs(Math.sin(x / PW * Math.PI * 3)));
      let line = 'M0,14'; for (let x = 20; x <= PW; x += 20) line += `L${x},${sag(x)}`;
      s += `<path d="${line}" stroke="#7a5a3a" stroke-width="2" fill="none"/>`;
      for (let i = 0; i < 24; i++) { const x = 25 + i * 50; s += `<path d="M${x - 13},${sag(x)}h26l-13,30z" fill="${c[i % 6]}" stroke="#5a5a5a"/>`; }
      return s + curtain(742, 1172, HZ); },
    classroom() { let s = `<rect width="${PW}" height="${HZ}" fill="#e6edf1"/><rect x="0" y="${HZ - 14}" width="${PW}" height="14" fill="#8fa3ad"/>`;
      s += `<rect x="330" y="60" width="520" height="190" fill="#fff" stroke="#7b8790" stroke-width="6"/><text x="590" y="130" font-size="34" text-anchor="middle" fill="#0066CC" ${FONT}>What are you doing?</text><text x="590" y="186" font-size="30" text-anchor="middle" fill="#CC0000" ${FONT}>I'm learning English.</text><rect x="560" y="250" width="90" height="10" fill="#7b8790"/>`;
      s += `<rect x="70" y="96" width="120" height="${HZ - 96}" fill="#b98a55" stroke="#6e4a26" stroke-width="3"/><rect x="92" y="118" width="76" height="60" fill="#bcdcf0" stroke="#6e4a26" stroke-width="2"/><circle cx="172" cy="226" r="5" fill="#e2b23a"/>`;
      s += `<circle cx="960" cy="92" r="32" fill="#fff" stroke="#333" stroke-width="4"/><path d="M960,92V70M960,92L976,100" stroke="#333" stroke-width="3" stroke-linecap="round"/>`;
      return s; },
    restaurant() { let s = `<rect width="${PW}" height="${HZ}" fill="#6b2f3a"/><rect x="0" y="${HZ - 64}" width="${PW}" height="64" fill="#4a2028"/><rect x="0" y="${HZ - 68}" width="${PW}" height="6" fill="#c9a23a"/>`;
      s += `<rect x="90" y="70" width="120" height="170" fill="#1d2a4a" stroke="#c9a23a" stroke-width="5"/><path d="M150,70V240M90,155H210" stroke="#c9a23a" stroke-width="3"/><circle cx="182" cy="104" r="12" fill="#f4f1d0"/><path d="M84,64Q112,150 84,244H70V64ZM216,64Q188,150 216,244H230V64Z" fill="#c9a23a" stroke="#8c6d1c" stroke-width="2"/>`;
      s += `<rect x="1068" y="96" width="92" height="70" fill="#e9dcc0" stroke="#c9a23a" stroke-width="5"/><path d="M1076,152l22,-30l16,18l12,-10l26,22z" fill="#5fa45a"/>`;
      return s + curtain(366, 836, HZ); },
    beach() { const SEA = 228; let s = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd6f5"/><stop offset="1" stop-color="#d6f0fc"/></linearGradient></defs><rect width="${PW}" height="${SEA}" fill="url(#g)"/>`;
      [[180, 70, 1], [520, 46, 0.8], [800, 96, 0.7]].forEach(([x, y, k]) => { s += `<g transform="translate(${x} ${y}) scale(${k})" fill="#fff"><ellipse cx="0" cy="0" rx="60" ry="20"/><ellipse cx="-34" cy="-12" rx="30" ry="20"/><ellipse cx="22" cy="-18" rx="36" ry="24"/></g>`; });
      s += `<circle cx="1040" cy="78" r="46" fill="#FFDD55" stroke="#e8b800" stroke-width="2"/>`;
      s += `<rect x="0" y="${SEA}" width="${PW}" height="${HZ - SEA}" fill="#d6f0fc"/><rect x="0" y="${HZ - 6}" width="${PW}" height="6" fill="#2a8fcb"/>`;   /* the sea itself is a 3D plane out to the horizon */
      return s; },
    ski() { let s = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b7dcf6"/><stop offset="1" stop-color="#e4f3fc"/></linearGradient></defs><rect width="${PW}" height="${HZ}" fill="url(#g)"/>`;
      [[-60, 330, 150], [200, 420, 80], [520, 360, 120], [820, 460, 60], [1050, 300, 110]].forEach(([x, w, top]) => {
        s += `<path d="M${x},${HZ}L${x + w / 2},${top}L${x + w},${HZ}Z" fill="#8d9bab" stroke="#6b7887" stroke-width="2"/><path d="M${x + w / 2},${top}L${x + w / 2 - w * 0.16},${top + (HZ - top) * 0.3}l${w * 0.06},-9l${w * 0.05},12l${w * 0.05},-11l${w * 0.06},9Z" fill="#fff" stroke="#c9d6e2" stroke-width="1.5"/>`; });
      s += `<rect x="0" y="${HZ - 22}" width="${PW}" height="22" fill="#f6f9fc"/>`;
      s += `<path d="M0,${HZ - 40}L470,40" stroke="#333" stroke-width="2" fill="none"/>`;
      for (let k = 1; k < 4; k++) { const x = 470 * k / 4, y = HZ - 40 - (HZ - 80) * k / 4; s += `<rect x="${x - 4}" y="${y}" width="8" height="${HZ - y}" fill="#555"/>`; }
      for (let k = 0; k < 6; k++) { const x = 50 + k * 80, y = HZ - 40 - (HZ - 80) * x / 470; s += `<path d="M${x},${y}v22" stroke="#333" stroke-width="2"/><path d="M${x - 12},${y + 22}h24v9h-24z" fill="#CC0000" stroke="#7a0000"/>`; }
      return s; }
  };
  /* where each wall stands, how big (k: 3D px per 2D px, over the 2D picture's own 2) and what the floor is */
  const SCENES = {
    street: { cam: { pitch: 8, ty: 400, dist: 2350 }, wall: { z: -820, k: 2.5 }, sky: '#bfe3f5', floor: { col: '#d9d8d2', line: '#b9b8b0', step: 120, to: zOf(572) }, outdoor: true },
    party: { wall: { z: ZW, k: 1 }, floor: { col: '#cfa070', line: '#a97c4f', step: 90, planks: true }, side: '#f6dcc8' },
    classroom: { wall: { z: ZW, k: 1 }, floor: { col: '#d7d2c4', line: '#b8b2a2', step: 110 }, side: '#e6edf1' },
    beach: { cam: { pitch: 7, ty: 360, dist: 2350 }, wall: { z: -5200, k: 9 }, sky: '#c4e7fb', floor: { col: '#f1dca7', line: '#e6cf95', step: 0, from: -600 }, outdoor: true },
    ski: { cam: { pitch: 8, ty: 400, dist: 2400 }, wall: { z: -4200, k: 7.5 }, sky: '#cfe9fb', floor: { col: '#f6f9fc', line: '#e8eef4', step: 0 }, outdoor: true },
    restaurant: { wall: { z: ZW, k: 1 }, floor: { col: '#7d3a3a', line: '#662c2c', step: 120, planks: true }, side: '#6b2f3a' }
  };
  const wallPt = (sc, X, y) => { const W = SCENES[sc].wall, k = W.k * 2; return [(X - PW / 2) * k, (HZ - y) * k, W.z]; };
  /* named things to point at and stand next to: the 2D pages' targets, where they are in 3D (px) */
  function targets(sc) {
    const y0 = { street: 372, party: 440, classroom: 392, beach: 392, ski: 392, restaurant: 448 }[sc], zb = zOf(y0);
    const T = {
      street: { 'the street lamp': [xOf(122, 372) - 70, 690, zb - 90], 'the tree': [xOf(1053, 372) + 70, 470, zb - 110], 'the bus stop': [xOf(430, 372) - 70, 520, zb - 90],
        'the mailbox': [xOf(884, 372) + 60, 210, zb - 70], 'the red awning': wallPt('street', 665, 220) },
      party: { 'the window': wallPt('party', 195, 145), 'the cake': [xOf(560, 350), 220, zOf(350)], 'the balloons': [xOf(76, 372), 520, zOf(372)], 'the birthday sign': wallPt('party', 545, 95), 'the stage': [xOf(957, 372), 220, zOf(372)] },
      classroom: { 'the door': wallPt('classroom', 130, 200), 'the whiteboard': wallPt('classroom', 590, 155), 'the bookshelf': [xOf(1095, 360), 300, ZW + 40], 'the clock': wallPt('classroom', 960, 92) },
      beach: { 'the beach umbrella': [xOf(238, 392) - 20, 520, zb - 40], 'the palm tree': [xOf(1120, 392) + 50, 760, zb - 120], 'the sandcastle': [xOf(866, 392) + 70, 70, zb - 60], 'the sun': wallPt('beach', 1040, 78) },
      ski: { 'the snowman': [xOf(150, 392) - 70, 220, zb - 80], 'the pine tree': [xOf(1085, 392) + 90, 500, zb - 110], 'the lodge': [xOf(640, 360), 380, -900], 'the chairlift': wallPt('ski', 300, 130), 'the mountains': wallPt('ski', 960, 150) },
      restaurant: { 'the window': wallPt('restaurant', 150, 160), 'the chandelier': [xOf(250, 420), 760, -60], 'the plant': [xOf(1030, 448) - 10, 160, zOf(448) - 60], 'the stage': [xOf(600, 372), 160, zOf(372)] }
    };
    return T[sc] || {};
  }

  function create(THREE, host, opts) {
    opts = opts || {};
    const HC = global.HouseCharacter, HCT = global.HouseCharacterThree, I3 = global.HouseItems3D;
    if (!HC || !HCT || !global.HouseHead3D) throw new Error('HouseScenes3D needs house-character.js, house-head-3d.js and house-character-three.js loaded first.');
    const K = HCT.METRES_PER_PX;
    host.classList.add('hs3-host');
    host.innerHTML = '<canvas class="hs3-canvas"></canvas><div class="hs3-tags"></div>';
    if (!document.getElementById('house-scenes3d-styles')) {
      const st = document.createElement('style'); st.id = 'house-scenes3d-styles';
      st.textContent = `.hs3-host{ position:relative; aspect-ratio:12/7; overflow:hidden; touch-action:none; user-select:none; -webkit-user-select:none; cursor:grab; background:#cfd8de; }
.hs3-host.hs3-drag{ cursor:grabbing; }
.hs3-host .hs3-canvas{ position:absolute; inset:0; width:100%; height:100%; display:block; }
.hs3-host .hs3-tags{ position:absolute; inset:0; pointer-events:none; }
.hs3-tag{ position:absolute; transform:translate(-50%,-100%); background:#fff; color:#1a1a1a; border:1.5px solid #333; border-radius:999px; padding:1px 9px;
  font:700 clamp(10px,1.35vw,16px)/1.35 var(--font-sans, system-ui, sans-serif); white-space:nowrap; }`;
      document.head.appendChild(st);
    }
    const canvas = host.querySelector('.hs3-canvas'), tagEl = host.querySelector('.hs3-tags');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1));
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b0a0, 2.35));   // (three.js lights are physical: about π makes a white floor white)
    { const dl = new THREE.DirectionalLight(0xffffff, 1.5); dl.position.set(1, 2, 3); scene.add(dl); }
    const camera = new THREE.PerspectiveCamera(35, PW / 700, 0.1, 80);
    const crowd = HCT.crowd(THREE, { scene, renderer, max: 20, heads: 24, items: 24, atlas: 2048 });
    const world = new THREE.Group(); world.scale.setScalar(K); scene.add(world);
    let W = 1, H = 1, dirty = true, until = 0, cur = null, persons = [], tags = [];
    const measure = () => { const r = host.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); dirty = true; };
    const ro = global.ResizeObserver ? new ResizeObserver(measure) : null; if (ro) ro.observe(host); measure();

    /* ── materials: flat colours lit softly, with an outline a fixed number of pixels wide, like the people ── */
    const mats = {}, lineMats = {};
    const mat = (col, o) => { const key = col + (o ? JSON.stringify(o) : ''); return mats[key] || (mats[key] = new THREE.MeshLambertMaterial(Object.assign({ color: col }, o || {}))); };
    function lineMat(col) {
      const c = new THREE.Color(col).multiplyScalar(0.42);
      return lineMats[col] || (lineMats[col] = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { col: { value: c }, px: { value: 1.3 }, res: { value: new THREE.Vector2(1, 1) } },
        vertexShader: `attribute vec3 hn; uniform float px; uniform vec2 res; void main(){ vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * hn); vec4 cn = projectionMatrix * vec4(n, 0.0); vec2 d = cn.xy; float l = length(d); if (l > 1e-5) c.xy += d / l * px * 2.0 / res * c.w; gl_Position = c; }`,
        fragmentShader: `uniform vec3 col; void main(){ gl_FragColor = vec4(col, 1.0); }` }));
    }
    /* the outline's normals: every corner's normals averaged, so a box's outline has no gaps at its edges */
    function hullNormals(g) {
      const p = g.attributes.position, n = g.attributes.normal, map = new Map(), out = new Float32Array(p.count * 3);
      const key = i => Math.round(p.getX(i) * 100) + ',' + Math.round(p.getY(i) * 100) + ',' + Math.round(p.getZ(i) * 100);
      for (let i = 0; i < p.count; i++) { const k = key(i), a = map.get(k) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); map.set(k, a); }
      for (let i = 0; i < p.count; i++) { const a = map.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l; }
      g.setAttribute('hn', new THREE.BufferAttribute(out, 3));
    }
    function mesh(g, col, o) {   // o: { line: false, mat, at:[x,y,z], rot:[x,y,z] }
      o = o || {}; const m = new THREE.Mesh(g, o.mat || mat(col)), grp = new THREE.Group(); grp.add(m);
      if (o.line !== false) { if (!g.attributes.hn) hullNormals(g); const h = new THREE.Mesh(g, lineMat(o.lineCol || col)); grp.add(h); }
      if (o.at) grp.position.set(o.at[0], o.at[1], o.at[2]); if (o.rot) grp.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
      return grp;
    }
    /* builders, in px of the 3D world (x across, y up, z toward the starting camera) */
    const B = {
      g: null,
      add(o) { this.g.add(o); return o; },
      box(x, y, z, w, h, d, col, o) { return this.add(mesh(new THREE.BoxGeometry(w, h, d), col, Object.assign({ at: [x, y + h / 2, z] }, o))); },
      cyl(x, y0, z, y1, r0, r1, col, seg, o) { return this.add(mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, seg || 18), col, Object.assign({ at: [x, (y0 + y1) / 2, z] }, o))); },
      ball(x, y, z, r, col, sc, o) { const m = this.add(mesh(new THREE.SphereGeometry(r, 20, 14), col, Object.assign({ at: [x, y, z] }, o))); if (sc) m.scale.set(sc[0], sc[1], sc[2]); return m; },
      tube(a, b, r, col, o) {   // a round bar from a to b
        const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), L = A.distanceTo(Bv), m = mesh(new THREE.CylinderGeometry(r, r, L, 10), col, o);
        m.position.copy(A).add(Bv).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), Bv.clone().sub(A).normalize()); return this.add(m); },
      pieces(P, at, yaw, o) {   // house-items-three.js pieces (vertex colours in linear rgb)
        const grp = new THREE.Group();
        for (const p of P || []) {
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(p.col.map(v => Math.pow(v, 1 / 2.2)), 3));
          g.setIndex(p.idx); g.computeVertexNormals();
          grp.add(mesh(g, '#ffffff', { mat: mat('#ffffff', { vertexColors: true }), lineCol: '#555555', line: !p.noHull }));
        }
        grp.position.set(at[0], at[1], at[2]); grp.rotation.y = yaw || 0; if (o && o.scale) grp.scale.setScalar(o.scale);
        return this.add(grp);
      },
      plane(w, h, tex, at, o) {   // a picture on an upright plane facing +z
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: !!(o && o.alpha), side: o && o.both ? THREE.DoubleSide : THREE.FrontSide, depthWrite: !(o && o.alpha) }));
        m.position.set(at[0], at[1], at[2]); if (o && o.rotY) m.rotation.y = o.rotY; return this.add(m);
      }
    };
    const texOf = (draw, w, h, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; };
    /* an SVG drawn into a texture (its picture arrives a moment later) */
    function svgTex(svg, w, h, scale) {
      const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const img = new Image(); img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); t.needsUpdate = true; dirty = true; };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}">${svg}</svg>`);
      return t;
    }
    const labelTex = (txt, w, h, bg, fg, size) => texOf((g, W2, H2) => { g.fillStyle = bg; g.fillRect(0, 0, W2, H2); g.fillStyle = fg; g.font = `700 ${size}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W2 / 2, H2 / 2 + 2); }, w, h);

    /* ── the place: floor, walls, and the things standing in it ── */
    function floorTex(f, size) {
      return texOf((g, w, h) => { g.fillStyle = f.col; g.fillRect(0, 0, w, h);
        if (!f.step) { g.globalAlpha = 0.35; g.fillStyle = f.line; for (let i = 0; i < 900; i++) { g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } return; }
        g.strokeStyle = f.line; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 1.5); g.lineTo(w, 1.5); if (!f.planks) { g.moveTo(1.5, 0); g.lineTo(1.5, h); } else { g.moveTo(w * 0.5, 0); g.lineTo(w * 0.5, h / 2); } g.stroke();
        if (f.planks) { g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.moveTo(1.5, h / 2); g.lineTo(1.5, h); g.stroke(); }
      }, 256, 256, [size[0] / (f.step || 300) / (f.planks ? 4 : 1), size[1] / (f.step || 300)]);
    }
    function build(sc) {
      const S = SCENES[sc], g = new THREE.Group(); B.g = g;
      scene.background = new THREE.Color(S.sky || S.side || '#cccccc');
      const Wl = S.wall, ww = PW * 2 * Wl.k, wh = HZ * 2 * Wl.k;
      /* the floor, out to the wall (and further out for the open air) */
      const fz0 = S.floor.from != null ? S.floor.from : Wl.z, fz1 = S.floor.to != null ? S.floor.to : 900, fw = S.outdoor ? 40000 : ww, fd = fz1 - fz0;
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), new THREE.MeshLambertMaterial({ map: floorTex(S.floor, [fw, fd]) }));
      fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0, fz1 - fd / 2); g.add(fl);
      const wall = B.plane(ww, wh, svgTex(WALLS[sc](), PW, HZ, Math.min(4, 2.2 * Wl.k)), [0, wh / 2, Wl.z]);
      if (S.side) {   // side walls, beyond the starting view
        const sw = 1700; for (const sg of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, wh), new THREE.MeshBasicMaterial({ color: new THREE.Color(S.side).multiplyScalar(0.86) })); m.position.set(sg * ww / 2, wh / 2, Wl.z + sw / 2); m.rotation.y = -sg * Math.PI / 2; g.add(m); }
        const base = S.floor.line; for (const sg of [-1, 1]) B.box(sg * ww / 2 - sg * 4, 0, Wl.z + 850, 8, 26, 1700, base, { line: false });
      }
      (OBJECTS[sc] || (() => {}))(B, g, wall);
      return g;
    }
    const pine = (x, z, k) => { B.cyl(x, 0, z, 60 * k, 14 * k, 12 * k, '#6b4a2f', 10); B.cyl(x, 50 * k, z, 230 * k, 120 * k, 4 * k, '#2f6e45', 16); B.cyl(x, 170 * k, z, 330 * k, 86 * k, 2 * k, '#2f6e45', 16); B.cyl(x, 290 * k, z, 400 * k, 40 * k, 1 * k, '#ffffff', 14); };
    function stage(x0, x1) {   // a platform against the back wall, with two spotlights
      const zf = zOf(398), zb = ZW, hgt = 54, w = x1 - x0;
      B.box((x0 + x1) / 2, 0, (zf + zb) / 2, w, hgt, zf - zb, '#a9744a');
      B.box((x0 + x1) / 2, 0, zf - 4, w + 2, hgt - 4, 10, '#6e4628', { line: false });
      for (const [x, k] of [[x0 + 120, 1], [x1 - 120, -1]]) {
        B.box(x, 560, ZW + 30, 34, 30, 34, '#333333');
        const beam = new THREE.Mesh(new THREE.ConeGeometry(130, 520, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#FFF3B0', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
        beam.position.set(x + k * 90, 560 - 260 + hgt / 2, ZW + 110); beam.rotation.z = k * 0.33; B.g.add(beam);
      }
      return hgt;
    }
    const OBJECTS = {
      street(B) {
        const zc = zOf(572), zr = zOf(586);
        B.box(0, 0, (zc + zr) / 2, 12000, 18, zr - zc, '#9c9b94', { line: false });   // the kerb
        const road = new THREE.Mesh(new THREE.PlaneGeometry(12000, 1400), mat('#5c6066')); road.rotation.x = -Math.PI / 2; road.position.set(0, 0.5, zr + 700); B.g.add(road);
        for (let X = 30; X < PW; X += 150) { const m = new THREE.Mesh(new THREE.PlaneGeometry(110, 34), mat('#f2f2ee')); m.rotation.x = -Math.PI / 2; m.position.set(xOf(X + 58, 648), 1, zOf(648)); B.g.add(m); }
        const T = targets('street');
        { const [x, , z] = T['the street lamp']; B.cyl(x, 0, z, 16, 18, 16, '#3f4347', 12); B.cyl(x, 0, z, 700, 7, 6, '#3f4347', 10); B.tube([x, 700, z], [x + 60, 730, z], 6, '#3f4347'); B.ball(x + 80, 712, z, 26, '#ffe9a6', [1.2, 0.55, 1.2]); }
        { const [x, , z] = T['the tree']; B.cyl(x, 0, z, 300, 22, 16, '#6b4a2f', 12); B.ball(x, 420, z, 130, '#5fa45a'); B.ball(x - 90, 350, z + 20, 80, '#5fa45a'); B.ball(x + 95, 360, z - 10, 84, '#5fa45a'); }
        { const [x, , z] = T['the bus stop']; B.cyl(x, 0, z, 600, 6, 6, '#5f6870', 10); B.box(x, 480, z, 130, 90, 8, '#0066CC'); B.plane(118, 78, labelTex('BUS', 236, 156, '#0066CC', '#ffffff', 92), [x, 525, z + 4.5]); }
        { const [x, , z] = T['the mailbox']; B.cyl(x, 0, z, 110, 8, 8, '#5f6870', 10); B.box(x, 110, z, 70, 70, 90, '#CC0000'); B.cyl(x, 0, z, 1, 1, 1, '#000', 3, { line: false });
          const top = mesh(new THREE.CylinderGeometry(35, 35, 90, 18, 1, false, 0, Math.PI), '#CC0000', { at: [x, 180, z], rot: [Math.PI / 2, 0, Math.PI / 2] }); B.add(top); B.box(x, 160, z + 46, 40, 7, 2, '#7a0000', { line: false }); }
      },
      party(B) {
        const zt = zOf(352), xt = xOf(560, 352);
        B.cyl(xt, 0, zt, 3, 140, 140, '#f4f4f4', 30); B.cyl(xt, 160, zt, 172, 160, 160, '#ffffff', 30); B.cyl(xt, 60, zt, 164, 164, 162, '#f4f4f4', 30, { line: true });   // a round table with a cloth
        B.pieces(I3 && I3.item(THREE, 'cake', {}), [xt + 20 * 1.6, 172, zt], 0, { scale: 1.6 });
        for (const [X, y, c, k] of [[60, 520, '#CC0000', 0], [92, 600, '#FFCC00', 1], [1120, 560, '#0066CC', 2], [1152, 480, '#00CC66', 3], [1088, 460, '#FF66CC', 4]]) {
          const x = xOf(X, 372), z = zOf(372) - 60 - k * 18; B.ball(x, y, z, 46, c, [1, 1.2, 1]); B.tube([x, y - 56, z], [x + (k % 2 ? 6 : -6), 0, z], 1.2, '#777777', { line: false }); }
        stage(xOf(742, 372), xOf(1172, 372));
      },
      classroom(B) {
        const zb = ZW, x0 = xOf(1030, 360), x1 = xOf(1160, 360);   // the bookshelf, standing against the wall
        const w = x1 - x0, h = 420, d = 70, cx = (x0 + x1) / 2; B.box(cx, 0, zb + d / 2, w, h, d, '#c9a676');
        const cols = ['#CC0000', '#0066CC', '#00CC66', '#FFCC00', '#6600CC', '#FF6600'];
        for (let r = 0; r < 4; r++) { const y = 18 + r * 100; B.box(cx, y, zb + d / 2 + 2, w - 16, 6, d - 4, '#6e4a26', { line: false });
          for (let i = 0; i < 8; i++) B.box(x0 + 22 + i * (w - 44) / 7.5, y + 6, zb + d / 2 + 4, (w - 44) / 9, 62 + (i * 7) % 18, d - 20, cols[(i + r) % 6]); }
      },
      beach(B) {
        const T = targets('beach'), SEA0 = -600;
        const sea = new THREE.Mesh(new THREE.PlaneGeometry(14000, 4700), mat('#2f9bd6')); sea.rotation.x = -Math.PI / 2; sea.position.set(0, -2, SEA0 - 2350); B.g.add(sea);
        for (let r = 0; r < 6; r++) for (let i = -6; i < 7; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(220, 10), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 })); m.rotation.x = -Math.PI / 2; m.position.set(i * 520 + (r % 2) * 260, -1, SEA0 - 150 - r * 260 - r * r * 40); B.g.add(m); }
        { const m = new THREE.Mesh(new THREE.PlaneGeometry(14000, 70), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 })); m.rotation.x = -Math.PI / 2; m.position.set(0, -1, SEA0 - 20); B.g.add(m); }
        { const [x, , z] = T['the beach umbrella']; B.tube([x + 40, 0, z], [x - 10, 470, z], 6, '#7a5a3a');
          const can = mesh(new THREE.ConeGeometry(300, 120, 16, 1, true), '#CC0000', { at: [x - 12, 500, z] }); can.children[0].material = mat('#CC0000', { side: THREE.DoubleSide }); B.add(can);
          for (let i = 0; i < 8; i += 2) { const st = new THREE.Mesh(new THREE.ConeGeometry(301, 121, 16, 1, true, i / 8 * Math.PI * 2, Math.PI / 8), mat('#ffffff', { side: THREE.DoubleSide })); st.position.set(x - 12, 500, z); B.g.add(st); } }
        { const [x, , z] = T['the palm tree']; let p = [x, 0, z]; for (let i = 1; i <= 8; i++) { const q = [x - 40 * Math.sin(i / 8 * 2.4), i * 95, z]; B.tube(p, q, 24 - i * 1.2, '#8a6534'); p = q; }
          for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, leaf = B.ball(p[0] + Math.cos(a) * 130, p[1] - 30, p[2] + Math.sin(a) * 130, 1, '#3f9a4a'); leaf.scale.set(150, 18, 46); leaf.rotation.set(0, -a, -0.35); } B.ball(p[0], p[1] - 10, p[2], 28, '#6b4a2f'); }
        { const [x, , z] = T['the sandcastle']; B.box(x, 0, z, 150, 52, 90, '#e3c77e'); for (const dx of [-60, 60]) B.box(x + dx, 52, z, 30, 26, 30, '#e3c77e'); B.box(x, 52, z, 50, 46, 40, '#e3c77e'); B.tube([x, 98, z], [x, 150, z], 2, '#7a5a3a', { line: false }); B.box(x + 12, 132, z, 22, 14, 2, '#CC0000'); }
      },
      ski(B) {
        const T = targets('ski');
        { const z = -900, x = xOf(640, 360), w = 900, h = 420, d = 520; B.box(x, 0, z, w, h, d, '#8a5a3a');
          const roof = new THREE.Shape(); roof.moveTo(-w / 2 - 60, 0); roof.lineTo(0, 250); roof.lineTo(w / 2 + 60, 0); roof.lineTo(-w / 2 - 60, 0);
          const rg = new THREE.ExtrudeGeometry(roof, { depth: d + 80, bevelEnabled: false }); rg.translate(0, 0, -(d + 80) / 2); B.add(mesh(rg, '#6e4628', { at: [x, h, z] }));
          const sn = new THREE.Shape(); sn.moveTo(-w / 2 - 66, -4); sn.lineTo(0, 256); sn.lineTo(w / 2 + 66, -4); sn.lineTo(w / 2 + 40, -4); sn.lineTo(0, 226); sn.lineTo(-w / 2 - 40, -4);
          const sg = new THREE.ExtrudeGeometry(sn, { depth: 16, bevelEnabled: false }); B.add(mesh(sg, '#ffffff', { at: [x, h + 6, z + d / 2 + 34] }));
          const face = svgTex(`<rect width="900" height="420" fill="#8a5a3a"/>${[100, 330, 650].map(X => win(X, 150, 150, 120, '#ffe9a6')).join('')}<rect x="400" y="230" width="110" height="190" fill="#4e321f"/><rect x="300" y="40" width="300" height="70" rx="12" fill="#fff" stroke="#4e321f" stroke-width="5"/><text x="450" y="90" font-size="44" font-weight="700" text-anchor="middle" fill="#4e321f" ${FONT}>SKI LODGE</text>`, 900, 420, 1);
          B.plane(w, h, face, [x, h / 2, z + d / 2 + 1]); }
        [[830, -1500], [900, -1350], [1180, -1500], [200, -1700], [60, -1400]].forEach(([X, z]) => pine(xOf(X, 360), z, 1.2));
        { const [x, , z] = T['the pine tree']; pine(x, z, 1.5); }
        { const [x, , z] = T['the snowman']; B.ball(x, 52, z, 56, '#ffffff'); B.ball(x, 140, z, 40, '#ffffff'); B.ball(x, 206, z, 29, '#ffffff');
          B.ball(x - 10, 214, z + 25, 4, '#222222', null, { line: false }); B.ball(x + 10, 214, z + 25, 4, '#222222', null, { line: false });
          B.tube([x, 206, z + 26], [x, 202, z + 56], 4, '#FF6600'); B.cyl(x, 228, z, 234, 30, 30, '#222222', 16); B.cyl(x, 234, z, 270, 20, 20, '#222222', 16);
          B.cyl(x, 170, z, 180, 41, 39, '#CC0000', 16); B.tube([x - 36, 150, z], [x - 100, 196, z], 3, '#6b4a2f'); B.tube([x + 36, 150, z], [x + 100, 196, z], 3, '#6b4a2f'); }
      },
      restaurant(B) {
        const T = targets('restaurant');
        for (const X of [250, 950]) { const x = xOf(X, 420), y = 760, z = -60; B.tube([x, y + 600, z], [x, y + 40, z], 3, '#c9a23a', { line: false }); B.ball(x, y + 20, z, 80, '#c9a23a', [1, 0.38, 1]);
          for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; B.ball(x + Math.cos(a) * 70, y + 46, z + Math.sin(a) * 70, 9, '#FFF3B0', [1, 1.7, 1], { line: false }); } }
        { const [x, , z] = T['the plant']; B.cyl(x, 0, z, 70, 30, 40, '#8a5a3a', 16);
          for (const [dx, dy, a] of [[-50, 120, 0.6], [-20, 170, 0.2], [20, 175, -0.2], [50, 130, -0.6], [0, 110, 0]]) { const l = B.ball(x + dx * 0.6, 70 + dy * 0.6, z, 1, '#3f9a4a'); l.scale.set(18, 70, 10); l.rotation.z = a; } }
        stage(xOf(366, 372), xOf(836, 372));
      }
    };

    /* ── the people ── */
    const facingOf = d => { const t = d.torsoOrientation || 0; return Math.abs(t) >= 45 ? (t < 0 ? -90 : 90) : 0; };
    const STAGE_H = 54;
    function place(X, Y) { return { x: xOf(X, Y), z: zOf(Y) }; }
    function diningTable(x, z, yaw, food) {   // the 2D page's dining table: about 75 cm high, 80 across, a cloth and a candle
      const fx = Math.sin(yaw), fz = Math.cos(yaw), tx = x + fx * 128, tz = z + fz * 128, key = Math.round(tx / 8) + ',' + Math.round(tz / 8);
      if (!tablesAt.has(key)) { tablesAt.add(key);
        B.cyl(tx, 0, tz, 8, 42, 42, '#3a2a1c', 18); B.cyl(tx, 8, tz, 112, 7, 7, '#3a2a1c', 10);
        B.cyl(tx, 116, tz, 172, 100, 96, '#f4f4f2', 28); B.cyl(tx, 172, tz, 176, 98, 98, '#ffffff', 28, { line: false });
        B.cyl(tx, 176, tz, 178, 12, 12, '#c9a23a', 14, { line: false }); B.cyl(tx, 178, tz, 212, 3, 3, '#f4f1d0', 8); B.ball(tx, 220, tz, 4.5, '#FFCC00', [1, 1.8, 1], { line: false });
      }
      const px = tx - fx * 50, pz = tz - fz * 50; B.cyl(px, 176, pz, 178, 26, 26, '#ffffff', 22);
      if (food && I3) { const P = I3.item(THREE, food, {}); if (P) { let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (const p of P) for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p.pos[i + k]); mx[k] = Math.max(mx[k], p.pos[i + k]); }
        const grp = B.pieces(P, [0, 0, 0], 0); grp.children.forEach(c => c.position.set(-(mn[0] + mx[0]) / 2, -mn[1], -(mn[2] + mx[2]) / 2)); grp.position.set(px, 178, pz); grp.rotation.y = yaw + Math.PI / 2; } }
    }
    let tablesAt = new Set();
    function show(sc, people) {
      for (const q of persons) crowd.remove(q.cp); persons = [];
      if (cur) { cur.removeFromParent(); cur.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) o.material.map.dispose(); }); }
      tablesAt = new Set();
      cur = build(sc); world.add(cur); B.g = cur;
      tagEl.innerHTML = ''; tags = []; api.people = people;
      for (const p of people) {
        const d = p.d, X = p.X != null ? p.X : (p.fixed && p.fixed.X), Y = p.Y != null ? p.Y : (p.fixed && p.fixed.Y); if (X == null) continue;
        const at = place(X, Y), x = at.x, z = p.pose === 'driving' ? zOf(586) + 250 : at.z;   // a car keeps to the lane by the kerb
        const facing = facingOf(d), yaw = facing * Math.PI / 180, onStage = !!p.role;
        const cp = crowd.add(d, { x: x * K, y: onStage ? STAGE_H * K : 0, z: z * K, facing, action: null });
        cp.x3 = p.x3 || null;
        if (p.seated && SCENE_TABLE[sc] === 'desk' && I3) B.pieces(I3.prop(THREE, 'desk', { col: '#d9a86c', hipH: 104 }), [x, 0, z], yaw);
        if (p.seated && SCENE_TABLE[sc] === 'table') diningTable(x, z, yaw, p.onTable);
        const fit = HC.render(d, { fit: true }).match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
        const el = document.createElement('div'); el.className = 'hs3-tag'; el.textContent = d.name || ''; tagEl.appendChild(el);
        persons.push({ p, cp, el, x, z, y: onStage ? STAGE_H : 0, h: fit[3] - 16 });
      }
      if (sc !== shown) { shown = sc; reset(); }
      until = performance.now() + 4000; dirty = true;
    }
    let shown = null;
    const startOf = () => Object.assign({}, START, (SCENES[shown] || {}).cam || {});
    function reset() { setCam(startOf()); }
    const SCENE_TABLE = { classroom: 'desk', restaurant: 'table' };

    /* ── the camera: turned round a point, as in the 3D city builder ── */
    const START = { yaw: 0, pitch: 17, dist: 2150, tx: 0, ty: 230, tz: -120 };
    const cam = Object.assign({}, START);
    function placeCamera() {
      const ya = cam.yaw * Math.PI / 180, pi = cam.pitch * Math.PI / 180;
      camera.position.set((cam.tx + cam.dist * Math.sin(ya) * Math.cos(pi)) * K, (cam.ty + cam.dist * Math.sin(pi)) * K, (cam.tz + cam.dist * Math.cos(ya) * Math.cos(pi)) * K);
      camera.lookAt(cam.tx * K, cam.ty * K, cam.tz * K); camera.updateMatrixWorld();
    }
    function setCam(c) { Object.assign(cam, c); cam.pitch = Math.max(2, Math.min(80, cam.pitch)); cam.yaw = Math.max(-55, Math.min(55, cam.yaw)); cam.dist = Math.max(500, Math.min(4200, cam.dist));
      cam.tx = Math.max(-1400, Math.min(1400, cam.tx)); cam.tz = Math.max(-900, Math.min(700, cam.tz)); cam.ty = Math.max(0, Math.min(700, cam.ty)); dirty = true; }
    const ANGLES = { front: { yaw: 0, pitch: 17 }, left: { yaw: -45, pitch: 16 }, right: { yaw: 45, pitch: 16 }, above: { yaw: 0, pitch: 62 } };
    let drag = null;
    host.addEventListener('contextmenu', e => e.preventDefault());
    host.addEventListener('pointerdown', e => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: e.button !== 0 || e.shiftKey }; host.classList.add('hs3-drag'); try { host.setPointerCapture(e.pointerId); } catch (_) {} });
    host.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (drag.pan) { const k = cam.dist / H * 0.75, ya = cam.yaw * Math.PI / 180; setCam({ tx: cam.tx - dx * k * Math.cos(ya), tz: cam.tz + dx * k * Math.sin(ya), ty: cam.ty + dy * k }); }
      else setCam({ yaw: cam.yaw - dx * 0.3, pitch: cam.pitch + dy * 0.25 }); });
    const end = () => { drag = null; host.classList.remove('hs3-drag'); };
    host.addEventListener('pointerup', end); host.addEventListener('pointercancel', end);
    host.addEventListener('wheel', e => { e.preventDefault(); setCam({ dist: cam.dist * Math.exp((e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY) * 0.0012) }); }, { passive: false });

    /* ── drawing: only when something changed (and for a few seconds after a scene arrives, while faces and pictures load) ── */
    const v = new THREE.Vector3();
    function render() {
      placeCamera();
      for (const k in lineMats) lineMats[k].uniforms.res.value.set(W, H);
      crowd.update(camera, 0);
      renderer.render(scene, camera);
      for (const q of persons) {
        const P = q.cp.placed; let w = null;
        if (P && P.g && P.g.pts && P.g.pts.crown) { w = HCT.toWorld(P, P.g.pts.crown); v.set(w[0], w[1] + 26 * K, w[2]); }
        else v.set(q.x * K, (q.y + q.h + 20) * K, q.z * K);
        v.project(camera);
        const vis = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
        q.el.style.display = vis ? '' : 'none';
        if (vis) { q.el.style.left = ((v.x + 1) / 2 * W) + 'px'; q.el.style.top = ((1 - v.y) / 2 * H) + 'px'; }
      }
    }
    let raf = 0, dead = false;
    function loop() { if (dead) return; raf = requestAnimationFrame(loop); const t = performance.now(), busy = t < until || crowd.stats().pending > 0; if (dirty || busy) { dirty = false; render(); } }
    loop();
    const api = {
      show, place, target: (sc, name) => targets(sc)[name] || null, targets: sc => targets(sc),
      reset, angle(id) { const st = startOf(); if (ANGLES[id]) setCam(Object.assign(st, ANGLES[id], id === 'front' ? { pitch: st.pitch } : {})); },
      png() { render(); return canvas.toDataURL('image/png'); }, render,
      get camera() { return Object.assign({}, cam); }, setCamera: setCam, crowd,
      destroy() { dead = true; cancelAnimationFrame(raf); if (ro) ro.disconnect(); crowd.dispose(); renderer.dispose(); host.innerHTML = ''; }
    };
    return api;
  }
  global.HouseScenes3D = { create, place: (X, Y) => ({ x: xOf(X, Y), z: zOf(Y) }), targets, sOf };
})(typeof window !== 'undefined' ? window : globalThis);
