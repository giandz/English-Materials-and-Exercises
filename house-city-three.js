/* ══════════════════════════════════════════════════════════════════════════
   house-city-three.js — the City Playground in 3D (three.js).

   house-city.js still runs the city: the grid, the tools, the routes, the labels,
   the traffic, the trains, ships and planes, saving and opening. This file draws
   it in 3D and passes what the pointer does on the 3D map on to the same tools,
   so every tool, tile, saved city and city generator works as it does on the flat map.

     <script src="house-city.js"></script>              the engine
     <script src="house-vehicles-three.js"></script>    the vehicle models
     <script src="house-people-three.js"></script>      the people
     <script src="house-city-three.js"></script>        this
     HouseCityThree.start().then(view => …)

   start({ three, stage })
     three   where three.js is (a URL), or three.js itself. Default: the page's
             <html data-h3d-three="…">, or jsDelivr, as the other 3D pages do
     stage   the element the canvas goes in. Default: the map's .map-wrap

   view.set3D(on)                 the 3D map, or the flat one
   view.cam                       { tx, tz, yaw, pitch, dist }: what the camera looks at, and from where
   view.turn(radians) · view.fit()

   THE PARTS
   · The ground is the flat map's own drawing (roads, rivers, markings, parking
     spaces), painted on the ground in squares of 4 × 4 tiles. Only the squares
     that changed are painted again. The rivers lie lower than the land, and the
     sidewalks stand a kerb's height above the road.
   · What stands up is modelled: bridges, overpasses and footbridges (arched, so
     ships, trains and lorries go under them), traffic lights, crossing signs,
     rail signals, pins — and the places, which are their emoji, standing up and
     turning to face you.
   · The tunnels are under the ground: the road goes down to each mouth, and a real
     tube joins the two, deeper where there is water above it. While the driver's car is in one, it shows through the
     ground. A tunnel with no other end is shut with a barrier.
   · Street names, labels and routes are laid on the ground by themselves, so that
     they can change without painting the ground again.
   · The vehicles and the people are put where the engine says they are, every frame.
   · Day and night: view.setHour(0 … 24) (view.hour), as in the House Builder: the same dark and the same
     sunrise and sunset colours at the same times. The sun goes round, the street lamps and the headlights
     come on, and they light what is round them (see DAY AND NIGHT below). On the playground a clock sets it.
   · The camera follows the driver's car as house-drive.js asks (HouseCity.driveCam):
     its zoom, north up or car up, and the 🎢 camera inertia of ⚙️ Options.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const CDN = 'https://cdn.jsdelivr.net/npm/three@0.186.0/build/three.module.min.js';
  const RIVER_DROP = 5.5;                        // how far the surface of the water lies below the land
  const TUN_CLEAR = 1 / 8;                       // the least ground between a river's bed and the roof of a tunnel under it, in river widths
  const KERB = 0.7;                              // how high the sidewalks stand: as much as the post of a pedestrian light is thick
  const TUN_ROOF = -2, TUN_H = 12.6, TUN_FLOOR = TUN_ROOF - TUN_H;      // a tunnel: its ceiling, its height, its road (the land is 0)
  const CH = 4;                                  // tiles across one painted square of ground
  const EMOJI_H = 43;                            // how tall a place's emoji stands (a tile is 60)
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  // from 0 to 1, starting and ending gently, with an even slope between (a ramp)
  const ramp = t => { const q = 0.22; t = clamp(t, 0, 1); return t < q ? t * t / (2 * q * (1 - q)) : t < 1 - q ? (t - q / 2) / (1 - q) : 1 - (1 - t) * (1 - t) / (2 * q * (1 - q)); };
  const AX = { EW: [1, 0], NS: [0, 1] };

  /* Which model each vehicle is: the engine's own drawing functions say so as they draw it.
     (Put in place as soon as this file loads, before the first vehicle sets off.) */
  const attr = (el, k) => el && el.getAttribute ? el.getAttribute(k) : null;
  const wrapFn = (name, spec) => {
    const f = global[name]; if (typeof f !== 'function' || f.__m3) return;
    const w = function () { const out = f.apply(this, arguments), el = Array.isArray(out) ? out[0][2] : out; try { el.m3 = spec(el, arguments); } catch (e) { /* drawn as a plain car */ } return out; };
    w.__m3 = true; global[name] = w;
  };
  /* 🛤️ the tracks, as the engine draws them (drawTracks: each a centre line): kept on the drawing they were drawn into,
     for the 3D map's rails (RAILS) */
  (() => {
    const f = global.drawTracks; if (typeof f !== 'function' || f.__rails) return;
    // (each kept with the drawing it made: when the tile is drawn again, that drawing is gone, and so are its tracks)
    const w = function (art, tracks) {
      const before = art && art.lastChild, out = f.apply(this, arguments);
      try { const el = art.lastChild !== before ? art.lastChild : null; art.__tracks = (art.__tracks || []).filter(t => !t.el || t.el.isConnected); art.__tracks.push(...tracks.map(t => ({ pts: t.pts.map(p => ({ x: p.x, y: p.y })), ext: t.railExtend || 0, el }))); } catch (e) { /* (just the picture) */ }
      return out;
    };
    w.__rails = true; global.drawTracks = w;
  })();
  const hullFill = el => { const p = el.querySelectorAll('path'); return attr(p[1], 'fill') || '#263238'; };
  const boxesOf = el => [...el.querySelectorAll('rect')].filter(r => BOX_COLORS.includes(attr(r, 'fill')) && +attr(r, 'width') >= 5 && +attr(r, 'width') < 6.5)
    .map(r => { const n = k => +attr(r, k); return [n('x') + n('width') / 2, n('y') + n('height') / 2, n('width'), n('height'), attr(r, 'fill')]; });
  wrapFn('makeCarEl', (el, a) => ({ kind: 'car', color: a[0] }));
  wrapFn('makeTaxiEl', () => ({ kind: 'taxi' }));
  wrapFn('makePickupEl', (el, a) => ({ kind: 'pickup', color: a[0] }));
  wrapFn('makeVanEl', (el, a) => ({ kind: 'van', color: a[0] }));
  wrapFn('makeBusEl', (el, a) => ({ kind: 'bus', body: a[0][0], trim: a[0][1] }));
  wrapFn('makeMotoEl', (el, a) => { const r = el.querySelectorAll('circle[data-rider]'); return { kind: 'moto', color: a[0], helmet: attr(r[0], 'fill') || '#fafafa' }; });
  wrapFn('makeTractorEl', (el, a) => ({ kind: 'tractor', color: a[0] }));
  wrapFn('makeTrailerEl', (el, a) => ({ kind: 'trailer', box: a[0][0], stripe: a[0][1] }));
  wrapFn('makeTrainUnitEl', (el, a) => ({ kind: a[1] ? 'loco' : 'coach', body: a[0].body, roof: a[0].roof, stripe: a[0].stripe }));
  wrapFn('drawBoat', el => ({ kind: 'boat', color: hullFill(el) }));
  wrapFn('drawFerry', () => ({ kind: 'ferry', len: SHIP_KINDS.ferry.len, wid: SHIP_KINDS.ferry.wid }));
  wrapFn('drawTug', (el, a) => ({ kind: 'tug', color: a[0], len: SHIP_KINDS.tow.tugLen, wid: SHIP_KINDS.tow.tugWid }));
  wrapFn('drawBarge', (el, a) => ({ kind: 'barge', color: a[1], front: !!a[0], len: SHIP_KINDS.tow.len, wid: SHIP_KINDS.tow.wid, boxes: boxesOf(el) }));
  wrapFn('drawCargoShip', el => ({ kind: 'cargo', color: hullFill(el), len: SHIP_KINDS.cargo.len, wid: SHIP_KINDS.cargo.wid, boxes: boxesOf(el) }));
  wrapFn('makePlaneEl', (el, a) => ({ kind: a[0] === 'big' ? 'jet' : 'plane', color: a[1][0], fin: a[1][1] }));
  wrapFn('makeHeliEl', (el, a) => ({ kind: 'heli', color: a[0][0], trim: a[0][1] }));
  /* The decks of overpasses and footbridges are drawn in a group of their own, so the
     ground under them and the decks over it can be painted apart. */
  ['drawOverpassDeck', 'drawFootDeck'].forEach(name => {
    const f = global[name]; if (typeof f !== 'function') return;
    global[name] = function (g, ...a) { const w = svgEl('g', { class: 'deck3d' }); g.appendChild(w); return f.call(this, w, ...a); };
  });

  function start(o) {
    o = o || {};
    const src = o.three || document.documentElement.getAttribute('data-h3d-three') || CDN;
    return (typeof src === 'string' ? import(new URL(src, document.baseURI).href) : Promise.resolve(src)).then(T => build(T, o));
  }

  function build(THREE, o) {
    const stage = o.stage || svg.closest('.map-wrap'), mapBox = camBox || svg;
    if (typeof setRenderStyle === 'function' && classicRender) setRenderStyle('fast');       // (the traffic must be on its own layer: it is not ground)
    /* tiles drawn before this file loaded have their decks mixed in with the ground: draw them again */
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const g = grid[r][c]; if (g.kind === 'special' && /^(overpass|foot)/.test(g.special)) refreshTile(r, c); }

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.localClippingEnabled = true;
    const canvas = renderer.domElement;
    canvas.id = 'city3d'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', '3D map of the city'); canvas.tabIndex = -1;
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;border-radius:inherit;';
    stage.insertBefore(canvas, stage.firstChild);

    /* ═══════════════ DAY AND NIGHT ═══════════════
       The dark is the House Builder's: every colour goes toward a dark blue (and toward orange at sunrise
       and sunset), but less where a lamp shines. The lamps are not three.js lights, as there can be
       hundreds: what they light is drawn from above into a small picture of the map, the light map (red:
       the light on the land, green: the light up on the bridges, blue: the red of the tail lamps), and
       every material looks up there how much light falls on it.
       material.userData.night: how much of the dark it takes. 1: all of it (if not set); 0: it shines by
       itself; less than 0: it is light added to the picture, and fades. (Set before it is first drawn.) */
    const NIGHT_DARK = 0.64, DUSK_TINT = 0.24;
    const lightMap = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false });
    const nU = { uNight: { value: 0 }, uDusk: { value: 0 }, uLightMap: { value: lightMap.texture }, uMapSize: { value: new THREE.Vector2(1, 1) } };
    const NIGHT = `
      uniform float uNight; uniform float uDusk; uniform sampler2D uLightMap; uniform vec2 uMapSize; varying vec3 vNight;
      vec3 nightfall(vec3 c, float k){
        if (uNight < 0.002 && uDusk < 0.002) return c;
        if (k < 0.0) return c * (1.0 - uNight * 1.1);
        vec2 at = vNight.xz / uMapSize; vec3 l = vec3(0.0);
        if (at.x > 0.0 && at.y > 0.0 && at.x < 1.0 && at.y < 1.0) l = texture2D(uLightMap, at).rgb;
        float y = vNight.y, low = 1.0 - smoothstep(5.0, 15.0, y), g = y < -7.0 ? 0.0 : clamp(l.r * low + l.g * smoothstep(4.0, 9.0, y), 0.0, 1.0);
        c = mix(c, vec3(0.031, 0.082, 0.212), uNight * k * (1.0 - g));
        c = mix(c, vec3(1.0, 0.824, 0.478), uNight * k * g * 0.2);
        c = mix(c, vec3(0.85, 0.1, 0.06), uNight * k * l.b * low * 0.6);
        return mix(c, vec3(1.0, 0.478, 0.18), uDusk * min(1.0, k + 0.2));
      }`;
    const atNight = (m, sh) => {
      const k = m.userData.night == null ? 1 : m.userData.night; Object.assign(sh.uniforms, nU);
      sh.vertexShader = 'varying vec3 vNight;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 nightAt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          nightAt = instanceMatrix * nightAt;
        #endif
        vNight = (modelMatrix * nightAt).xyz;`);
      /* (the lamps on a vehicle are in its own colours: that yellow is not darkened) */
      sh.fragmentShader = NIGHT + '\n' + sh.fragmentShader.replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
        float takes = ${k.toFixed(2)};
        ${m.vertexColors && !m.map ? 'if (distance(vColor.rgb, vec3(1.0, 0.896, 0.392)) < 0.02) takes = 0.0;' : ''}
        gl_FragColor.rgb = nightfall(gl_FragColor.rgb, takes);`);
    };
    const keyOf = m => '|night' + (m.userData.night == null ? 1 : m.userData.night) + (m.vertexColors ? 'v' : '');
    [THREE.MeshLambertMaterial, THREE.MeshBasicMaterial, THREE.MeshToonMaterial].forEach(T => {
      T.prototype.onBeforeCompile = function (sh) { atNight(this, sh); }; T.prototype.customProgramCacheKey = function () { return keyOf(this); };
    });
    /* a material that already changes its own shader: the night after that */
    function nightly(m) {
      if (m.userData.nightly || !Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) return m; m.userData.nightly = true;
      const own = m.onBeforeCompile, key = m.customProgramCacheKey; m.onBeforeCompile = (sh, r) => { own.call(m, sh, r); atNight(m, sh); };
      const k = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? key.call(m) : own.toString(); m.customProgramCacheKey = () => k + keyOf(m); return m;
    }
    const shines = (m, k) => { m.userData.night = k || 0; return m; };

    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 4, 6000);
    const sky = new THREE.Color('#cfe6f5');                  // by day; the hour changes it (nightFrame), not the page's light or dark theme
    scene.background = sky.clone();
    const air = new THREE.HemisphereLight(0xffffff, 0xb9b4a6, 1.75); scene.add(air);
    const sun = new THREE.DirectionalLight(0xffffff, 1.75); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.35;
    scene.add(sun, sun.target);

    let hour = 12, dark = 0;                                 // the time of day, 0 … 24; how dark it is, 0 … 1
    let sunR = 500;                                          // (how far the map reaches from its middle)
    /* the sun comes up in the east and goes down in the west; at noon it is where it always was */
    function sunAt() { const a = clamp((hour - 12) / 6.2, -1, 1), W = COLS * CELL, D = ROWS * CELL, t = dark > 0.97 ? 0.4 : a; sun.target.position.set(W / 2, 0, D / 2); sun.position.set(W / 2 + sunR * (-0.55 - 1.15 * t), sunR * (1.5 - 0.85 * t * t), D / 2 + sunR * 0.6); }

    /* what moves is cut off at the edge of the map, as it is on the flat one */
    const edge = [new THREE.Plane(new THREE.Vector3(1, 0, 0), 0), new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0), new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)];
    const vehMat = new THREE.MeshLambertMaterial({ vertexColors: true, clippingPlanes: edge });
    const XRAY = 1;                                          // the layer of what shows through the ground: the tunnel the driver is in
    scene.children.forEach(l => l.isLight && l.layers.enable(XRAY));
    const ghostMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthTest: false });
    const airMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const kit = HouseVehicles3D.kit(THREE, { material: vehMat });
    const crowd = HousePeople3D.crowd(THREE, { scene, max: 260, height: 7 });

    const world = new THREE.Group(), movers = new THREE.Group(), signalsG = new THREE.Group();
    scene.add(world, movers, signalsG);

    /* ═══════════════ the ground: the flat map, painted ═══════════════ */
    let chunks = [], board = null, dims = '', landSig = '', buildSig = null, skirt = null;
    const LAYERS = ['taxiwayLayer'], NAMES = ['streetLabelLayer', 'labelLayer'];      // (names and routes are laid on the ground by themselves: layNames, layRoutes)
    const ROUTES = ['pathLayer'], MARKS = ['nameLayer', 'gpsMarks', 'routeMarks'];
    const inAny = (n, ids) => ids.some(id => n.closest('#' + id));
    const ser = new XMLSerializer();
    /* the page's colours in the map's own art, as the light theme has them: the map looks the same in both themes */
    const lightVars = {}, lightVar = v => {
      if (!(v in lightVars)) { const H = document.documentElement, t = H.getAttribute('data-theme'); if (t !== 'light') H.setAttribute('data-theme', 'light'); lightVars[v] = getComputedStyle(H).getPropertyValue(v).trim(); if (t !== 'light') { if (t == null) H.removeAttribute('data-theme'); else H.setAttribute('data-theme', t); } }
      return lightVars[v];
    };
    const css = s => s.replace(/var\((--[\w-]+)[^)]*\)/g, (m, v) => lightVar(v) || 'transparent');
    const byId = id => Element.prototype.querySelector.call(svg, '#' + id);
    function layout() {                                  // a new map: new squares of ground
      dims = COLS + 'x' + ROWS;
      chunks.forEach(k => { k.mesh.geometry.dispose(); k.mat.dispose(); k.tex.dispose(); if (k.kerb) k.kerb.forEach(m => m.geometry.dispose()); if (k.deckMat) { k.deckMat.map.dispose(); k.deckMat.dispose(); } });
      if (board) { world.remove(board); board.traverse(m => m.geometry && m.geometry.dispose()); }
      board = new THREE.Group(); world.add(board); chunks = [];
      const W = COLS * CELL, D = ROWS * CELL, px = Math.max(COLS, ROWS) <= 12 ? 2048 : 1024;
      for (let r = 0; r < ROWS; r += CH) for (let c = 0; c < COLS; c += CH) {
        const nc = Math.min(CH, COLS - c), nr = Math.min(CH, ROWS - r), cv = document.createElement('canvas');
        cv.width = px * nc / CH; cv.height = px * nr / CH;
        const ctx = cv.getContext('2d'); ctx.fillStyle = '#8bc76b'; ctx.fillRect(0, 0, cv.width, cv.height);
        const tex = texture(cv), mat = bedded(new THREE.MeshLambertMaterial({ map: tex }));
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);       // (its shape: terrain)
        mesh.receiveShadow = true; board.add(mesh);
        chunks.push({ r, c, nr, nc, cv, ctx, tex, mat, mesh, dirty: true, busy: false, deckMat: null, cells: null, have: new Map(), land: '' });
      }
      landSig = ''; buildSig = null; art3.clear(); tiles.clear(); layers = null;      // (the new squares have no shape yet: stand() must give them one, even if the rivers and tunnels are as they were)
      edge[0].constant = 0.5; edge[1].constant = W + 0.5; edge[2].constant = 0.5; edge[3].constant = D + 0.5;
      const R = Math.hypot(W, D) / 2 + 30, s = sun.shadow.camera;
      sunR = R; sunAt(); nU.uMapSize.value.set(W, D);
      s.left = s.bottom = -R; s.right = s.top = R; s.near = 1; s.far = R * 3.4; s.updateProjectionMatrix();
    }
    function texture(cv) {
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return t;
    }
    /* What each tile draws, as text: { ground, deck, mask (its sidewalks: see below) }. Kept until the
       tile is drawn again, so that a change in one place costs only that place. */
    const art3 = new Map();
    function tileArt(r, c) {
      const key = r * 1000 + c; let q = art3.get(key); if (q) return q;
      art3.set(key, q = { ground: '', deck: '', mask: '' });
      const g = cellGroup(r, c); if (!g) return q;
      const art = g.querySelector('.road-art'), hit = g.querySelector('.cell-hit'), mouth = mouthOf(r, c);
      if (hit && hit.dataset.hasBuilding) { const h2 = hit.cloneNode(false); if (/^#/.test(attr(h2, 'stroke'))) { h2.setAttribute('stroke', 'var(--color-border-secondary)'); h2.removeAttribute('stroke-width'); } if (global.HousePlaces3D && global.HouseEngine && grid[r][c].symbol === '🌳') { h2.setAttribute('fill', 'none'); h2.setAttribute('stroke', 'none'); }      /* (a park, with buildings: on the grass) */ q.ground = css(ser.serializeToString(h2)); }   // (a route's colour round it: layRoutes)
      if (!art || !art.firstChild) return q;
      const a = art.cloneNode(true), decks = a.querySelectorAll('.deck3d');
      if (global.HousePlaces3D && global.HouseEngine && grid[r][c].kind === 'building') a.querySelectorAll('.helipad').forEach(n => n.remove());     // (🚁 with buildings: the airport's pad is on its roof)
      if (decks.length) {
        const d = art.cloneNode(true), prune = n => { if (n.classList && n.classList.contains('deck3d')) return true; let any = false; [...n.children].forEach(x => { if (prune(x)) any = true; else x.remove(); }); return any; };
        if (prune(d)) q.deck = css(ser.serializeToString(d)); decks.forEach(n => n.remove());
      }
      if (mouth && a.lastElementChild) a.lastElementChild.remove();                        // (a tunnel's portal is modelled)
      q.ground += css(ser.serializeToString(a));
      if (q.ground.includes(SIDEWALK_COLOR)) q.mask = maskArt(a, /^(roundabout|culdesac)$/.test(grid[r][c].special || '') ? ISLE : []);
      return q;
    }
    const svgOf = (x, y, w, h, pw, ph, body) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${pw}" height="${ph}" viewBox="${x} ${y} ${w} ${h}">${body}</svg>`;
    const toImage = s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); });
    const around = (k, f) => { for (let r = Math.max(0, k.r - 1); r <= Math.min(ROWS - 1, k.r + k.nr); r++) for (let c = Math.max(0, k.c - 1); c <= Math.min(COLS - 1, k.c + k.nc); c++) f(r, c); };
    async function paint(k) {
      k.busy = true; k.dirty = false;
      const X = k.c * CELL, Z = k.r * CELL, W = k.nc * CELL, H = k.nr * CELL, S = k.cv.width / W, all = k.cells; k.cells = new Set();
      try {
        const { base, over } = layerArt();
        /* which tiles are not as they were painted: the box round them, and a little more (some drawings reach over the edge) */
        const whole = !all || base + over !== k.base; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
        const look = (r, c) => { const t = tileArt(r, c).ground, key = r * 1000 + c; if (k.have.get(key) === t) return; k.have.set(key, t); x0 = Math.min(x0, c * CELL - 6); z0 = Math.min(z0, r * CELL - 6); x1 = Math.max(x1, (c + 1) * CELL + 6); z1 = Math.max(z1, (r + 1) * CELL + 6); };
        around(k, (r, c) => { if (whole || all.has(r * 1000 + c)) look(r, c); }); k.base = base + over;
        if (whole) { x0 = X; z0 = Z; x1 = X + W; z1 = Z + H; }
        x0 = Math.max(x0, X); z0 = Math.max(z0, Z); x1 = Math.min(x1, X + W); z1 = Math.min(z1, Z + H);
        if (x1 > x0 && z1 > z0) {
          /* (on whole points of the picture) */
          const px = Math.floor((x0 - X) * S), pz = Math.floor((z0 - Z) * S), pw = Math.ceil((x1 - X) * S) - px, ph = Math.ceil((z1 - Z) * S) - pz; let body = base;
          around(k, (r, c) => { if ((c + 1) * CELL + 12 > x0 && c * CELL - 12 < x1 && (r + 1) * CELL + 12 > z0 && r * CELL - 12 < z1) body += tileArt(r, c).ground; });
          const img = await toImage(svgOf(X + px / S, Z + pz / S, pw / S, ph / S, pw, ph, body + over)), full = pw * ph > k.cv.width * k.cv.height * 0.6 || !k.up || !on;
          if (full) { k.ctx.drawImage(img, px, pz, pw, ph); k.tex.needsUpdate = true; k.up = true; }
          else {                                           // only that part goes to the graphics card
            const cv = document.createElement('canvas'); cv.width = pw; cv.height = ph; cv.getContext('2d').drawImage(img, 0, 0, pw, ph); k.ctx.drawImage(cv, px, pz);
            const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; renderer.copyTextureToTexture(t, k.tex, null, new THREE.Vector2(px, k.cv.height - pz - ph)); t.dispose();
          }
        }
        await kerbs(k, whole ? null : all);
        if (k.deckMat) {
          let d = ''; around(k, (r, c) => { d += tileArt(r, c).deck; });
          if (d !== k.deck) { k.deck = d; const img = await toImage(svgOf(X, Z, W, H, k.cv.width, k.cv.height, d)), cv = k.deckMat.map.image, x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height); k.deckMat.map.needsUpdate = true; }
        }
      } catch (e) { console.error('3D ground', e); }
      k.busy = false;
    }
    const chunkAt = (r, c) => chunks.find(k => r >= k.r && r < k.r + k.nr && c >= k.c && c < k.c + k.nc);
    function dirtyCell(r, c) { art3.delete(r * 1000 + c); chunks.forEach(k => { if (r >= k.r - 1 && r <= k.r + k.nr && c >= k.c - 1 && c <= k.c + k.nc) { k.dirty = true; if (k.cells) k.cells.add(r * 1000 + c); } }); }
    /* what lies under and over all the tiles (the land, the taxiways): drawn again often, but seldom different */
    let layers = null;
    const layerArt = () => layers || (layers = { base: greenBg ? css(ser.serializeToString(greenBg)) : '', over: LAYERS.map(id => { const l = byId(id); return l && l.firstChild ? css(ser.serializeToString(l)) : ''; }).join('') });
    const dirtyLayers = () => { const was = layers; layers = null; const now = layerArt(); if (!was || was.base !== now.base || was.over !== now.over) chunks.forEach(k => { k.dirty = true; }); };

    /* anything drawn on the flat map: which ground to paint again, and whether what stands on it changed */
    let stale = true, namesStale = true, routesStale = true, marksStale = true;
    new MutationObserver(list => {
      if (dims !== COLS + 'x' + ROWS || list.some(m => m.target === svg && m.removedNodes.length > 4)) { stale = true; dims = ''; return; }
      let layered = false;
      for (const m of list) {
        let n = m.target; if (n.nodeType !== 1) n = n.parentNode;
        if (!n) continue;
        const kids = n === svg && m.type === 'childList' ? [...m.addedNodes, ...m.removedNodes] : [];
        if (inAny(n, ROUTES) || kids.some(q => ROUTES.includes(q.id)) || m.attributeName === 'stroke' && n.classList.contains('cell-hit')) routesStale = true;
        if (inAny(n, MARKS) || kids.some(q => MARKS.includes(q.id))) marksStale = true;
        if (/^stroke/.test(m.attributeName || '') && n.classList.contains('cell-hit')) continue;
        if (NAMES.some(id => n.closest('#' + id)) || (n === svg && m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].some(q => NAMES.includes(q.id)))) namesStale = true;
        if (n === svg) { if (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].some(q => LAYERS.includes(q.id) || (q.classList && q.classList.contains('city-above')))) layered = true; continue; }
        const cell = n.closest('g[data-row]');
        if (cell && m.attributeName === 'transform' && n.closest('.building-symbol, .pin-symbol')) continue;        // (only turned, to stay upright on the flat map)
        if (cell) { stale = true; if (!n.closest('.building-symbol, .pin-symbol')) dirtyCell(+cell.dataset.row, +cell.dataset.col); continue; }
        if (n.closest('#greenBg') || LAYERS.some(id => n.closest('#' + id))) layered = true;
      }
      if (layered) dirtyLayers();
    }).observe(svg, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['d', 'x', 'y', 'x1', 'y1', 'fill', 'stroke', 'stroke-width', 'transform', 'class', 'points', 'data-has-building', 'style'] });

    /* ═══════════════ the lie of the land ═══════════════
       Flat, but for the rivers: the surface of their water is RIVER_DROP lower, and the banks slope
       down to it from the edge of the river's tiles. Under the surface the bed goes on down: half a
       river's width deep in the middle of a river one tile wide, 3/4 where the water is two tiles
       wide, and a whole width where it is three or more (depthAt: by how far the shore is).
       Everything here works from the water the flat map draws. */
    const waterTile = (r, c) => inGrid(r, c) && carriesWater(r, c);
    /* 🌊 the swell from the open sea. Every body of water that runs off the map (up to 4) has its own: a wave comes in
       every 6–10 s, 1/32 to 1/8 of a square high, and dies down a little as it crosses that water. Which way it comes:
       · a river (long and narrow): along its longest axis, in from where it runs off the map (east before south before
         west before north, where there are several such ends);
       · open on two sides at right angles, or three: from the map's corner in that water, each way round the map's edge to
         the first point where the water gives way to land; the waves come in square to the line between those two points;
       · open on one side (or two facing ones): in from that side, square to it; all sea, or an island (water all round the
         edge): east before south before west before north.
       waveAt(x, z): how far it lifts the water there (never over the bank). What floats rides it as heavy as it is: a
       cargo ship hardly, a swimmer all the way. */
    const WAVE_SPEED = 25.2, WAVE_MAX = 8, BODY_MAX = 4;
    const swell = { sig: '', bodies: [], of: null, get side() { return this.bodies.length ? this.bodies[0].how : null; } };
    const SIDE_IN = { E: [-1, 0], W: [1, 0], S: [0, -1], N: [0, 1] };
    function seaBodies() {
      const sig = COLS + 'x' + ROWS + ':' + (typeof gridVer !== 'undefined' ? gridVer : 0); if (sig === swell.sig) return swell.bodies; swell.sig = sig;
      const W = COLS * CELL, H = ROWS * CELL, id = Array.from({ length: ROWS }, () => new Array(COLS).fill(-1)), comps = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (waterTile(r, c) && id[r][c] < 0) {
        const cells = [], q = [[r, c]]; id[r][c] = comps.length;
        while (q.length) { const [a, b] = q.pop(); cells.push([a, b]); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => { const na = a + dr, nb = b + dc; if (inGrid(na, nb) && id[na][nb] < 0 && waterTile(na, nb)) { id[na][nb] = comps.length; q.push([na, nb]); } }); }
        comps.push(cells);
      }
      // the map's edge, clockwise from the north-west corner: each square's stretch of it, and whether the water runs out there
      const per = [];
      for (let c = 0; c < COLS; c++) per.push({ r: 0, c, d: 'N', x: c * CELL, z: 0 });
      for (let r = 0; r < ROWS; r++) per.push({ r, c: COLS - 1, d: 'E', x: W, z: r * CELL });
      for (let c = COLS - 1; c >= 0; c--) per.push({ r: ROWS - 1, c, d: 'S', x: (c + 1) * CELL, z: H });
      for (let r = ROWS - 1; r >= 0; r--) per.push({ r, c: 0, d: 'W', x: 0, z: (r + 1) * CELL });
      const P = per.length, corners = { SE: COLS + ROWS, NE: COLS, SW: 2 * COLS + ROWS, NW: 0 };
      const out = (g, d) => g.kind !== 'river' || typeof riverConnectsToward !== 'function' || riverConnectsToward(g, d);
      const old = swell.bodies, bodies = [];
      comps.map((cells, k) => ({ cells, k })).sort((a, b) => b.cells.length - a.cells.length).forEach(({ cells, k }) => {
        if (bodies.length >= BODY_MAX) return;
        const wet = per.map(s => id[s.r][s.c] === k && out(grid[s.r][s.c], s.d)); if (!wet.some(Boolean)) return;
        const sides = new Set(per.filter((s, i) => wet[i]).map(s => s.d));
        const at = i => per[((i % P) + P) % P], W_ = i => wet[((i % P) + P) % P];
        let ax = 0, az = 0, how = '';
        // the shape: its middle, its longest axis, how long and how wide (in squares)
        let mx = 0, mz = 0; cells.forEach(([r, c]) => { mx += (c + 0.5) * CELL; mz += (r + 0.5) * CELL; }); mx /= cells.length; mz /= cells.length;
        let sxx = 0, szz = 0, sxz = 0; cells.forEach(([r, c]) => { const dx = (c + 0.5) * CELL - mx, dz = (r + 0.5) * CELL - mz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; });
        const th = 0.5 * Math.atan2(2 * sxz, sxx - szz), ex = Math.cos(th), ez = Math.sin(th);
        let lo = 1e9, hi = -1e9; cells.forEach(([r, c]) => { const t = (c + 0.5) * CELL * ex + (r + 0.5) * CELL * ez; lo = Math.min(lo, t); hi = Math.max(hi, t); });
        const len = (hi - lo) / CELL + 1, wide = cells.length / len;
        const pick = () => ['E', 'S', 'W', 'N'].find(d => sides.has(d));
        if (wet.every(Boolean)) { [ax, az] = SIDE_IN.E; how = 'E'; }                       // all sea, or an island
        else if (wide <= 2.2 && len >= 3 && len >= 2.5 * wide) {                             // a river: along it, in from its end
          const d = pick(), segs = per.filter((s, i) => wet[i] && s.d === d);
          const ox = segs.reduce((a, s) => a + s.x, 0) / segs.length, oz = segs.reduce((a, s) => a + s.z, 0) / segs.length, sg = (mx - ox) * ex + (mz - oz) * ez >= 0 ? 1 : -1;
          ax = ex * sg; az = ez * sg; how = 'river ' + d;
        } else {
          const cn = ['SE', 'NE', 'SW', 'NW'].find(n => W_(corners[n] - 1) && W_(corners[n]));
          const opp = (sides.has('E') && sides.has('W') || sides.has('N') && sides.has('S')) && sides.size === 2;
          if (cn && sides.size >= 2 && !opp) {                                                // in from the corner
            const v = corners[cn]; let f = v, b = v;
            for (let i = 0; i < P && !(W_(f - 1) && !W_(f)); i++) f++;                   // (round the edge one way, to the first water → land)
            for (let i = 0; i < P && !(W_(b) && !W_(b - 1)); i++) b--;                   // (and the other)
            const A = at(f), B = at(b), dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz) || 1, C = at(v);
            let nx = -dz / l, nz = dx / l; if (nx * ((A.x + B.x) / 2 - C.x) + nz * ((A.z + B.z) / 2 - C.z) < 0) { nx = -nx; nz = -nz; }
            ax = nx; az = nz; how = cn;
          } else { const d = pick(); [ax, az] = SIDE_IN[d]; how = d; }
        }
        // u: how far into this water, from where the waves come in
        let ulo = 1e9, uhi = -1e9; cells.forEach(([r, c]) => [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([i, j]) => { const u = ax * (c + i) * CELL + az * (r + j) * CELL; ulo = Math.min(ulo, u); uhi = Math.max(uhi, u); }));
        const key = how + ':' + ax.toFixed(3) + ',' + az.toFixed(3), was = old.find(o => o.key === key);
        bodies.push({ k, key, how, ax, az, b: -ulo, span: uhi - ulo, list: was ? was.list : [], next: was ? was.next : 1.5 + Math.random() * 3 });
      });
      swell.of = id.map(row => row.map(k => bodies.findIndex(o => o.k === k)));
      swell.bodies = bodies; return bodies;
    }
    const bodyAt = (x, z) => { const r = Math.floor(z / CELL), c = Math.floor(x / CELL); return swell.of && inGrid(r, c) ? swell.of[r][c] : -1; };
    function stepSwell(dt) {
      const bodies = seaBodies(), U = seaWaves.value, D = seaDir.value;
      bodies.forEach(o => {
        if ((o.next -= dt) <= 0) { o.next = 6 + Math.random() * 4; if (o.list.length < WAVE_MAX) { const half = CELL * (0.55 + Math.random() * 0.3) * 0.7; o.list.push({ u: -half, half, amp0: CELL * (1 / 32 + Math.random() * (1 / 8 - 1 / 32)) }); } }
        o.list.forEach(w => { w.u += WAVE_SPEED * dt; w.amp = w.amp0 * (1 - 0.45 * clamp(w.u / o.span, 0, 1)); });
        o.list = o.list.filter(w => w.u - w.half < o.span + 4);
      });
      for (let k = 0; k < BODY_MAX; k++) {
        const o = bodies[k]; D[k].set(o ? o.ax : 1, o ? o.az : 0, o ? o.b : 0, RIVER_DROP - 0.4);
        for (let i = 0; i < WAVE_MAX; i++) { const w = o && o.list[i]; U[k * WAVE_MAX + i].set(w ? w.u : -1e5, w ? w.amp : 0, w ? w.half : 1, 0); }
      }
    }
    function waveAt(x, z) {
      const k = bodyAt(x, z), o = k >= 0 && swell.bodies[k]; if (!o || !o.list.length) return 0;
      const u = o.ax * x + o.az * z + o.b; let h = 0;
      o.list.forEach(w => { const d = u - w.u; if (Math.abs(d) < w.half) h += w.amp * 0.5 * (1 + Math.cos(Math.PI * d / w.half)); });
      return Math.min(h, RIVER_DROP - 0.4);
    }
    // a hull (len long, heading hx, hz) on the swell: how far up, and its pitch (bow up +), as heavy as it is (k: 0 to 1)
    function floatOn(x, z, hx, hz, len, k) {
      if (!swell.bodies.some(o => o.list.length)) return { y: 0, pitch: 0 };
      const l = Math.hypot(hx, hz) || 1, a = len * 0.42, ux = hx / l, uz = hz / l;
      const hb = waveAt(x + ux * a, z + uz * a), hs = waveAt(x - ux * a, z - uz * a), hm = waveAt(x, z);
      return { y: k * (hm * 0.5 + (hb + hs) * 0.25), pitch: k * Math.atan2(hb - hs, 2 * a) };
    }
    const FLOAT_K = { boat: 0.85, tug: 0.6, ferry: 0.45, barge: 0.3, cargo: 0.08 };
    /* ⛴️ a ship's shadow on the bed: not the sun's shadow map (sharp at any depth) but a soft patch the hull's shape, as far
       off along the sun as the water is deep, and the deeper the water the more blurred and the fainter it is */
    const HULL_W = { boat: 6.5, tug: 7.5, ferry: 13, barge: 11, cargo: 17 }, SHADE_MAX = 12, shades = [];
    const shadeU = { value: Array.from({ length: SHADE_MAX * 2 }, () => new THREE.Vector4()) }, shadeN = { value: 0 };
    let shadeFrame = 0;
    // (drawn by the bed itself, bedded(): so it lies on the bed's slopes as they are)
    function shipShade(m, x, z, hx, hz, len, wid) {
      if (!m.userData.noCast) { m.traverse(q => { if (q.isMesh) q.castShadow = false; }); m.userData.noCast = true; }
      m.userData.body.castShadow = false;
      if (!m.visible || shades.length >= SHADE_MAX) return;
      const L = new THREE.Vector3().subVectors(sun.position, sun.target.position).normalize(), surf = -RIVER_DROP + hAt(x, z);
      const deep = Math.max(0.5, surf - (groundAt(x, z) + hAt(x, z))), up = Math.max(0.25, L.y), sx = x - L.x / up * deep, sz = z - L.z / up * deep;
      const d2 = Math.max(0.5, surf - (groundAt(sx, sz) + hAt(sx, sz))), l = Math.hypot(hx, hz) || 1;
      shades.push([sx, sz, hx / l, hz / l, len / 2, wid / 2, 0.6 + d2 * 0.22, 0.8 * (1 - 0.5 * clamp(d2 / 40, 0, 1)) * (1 - 0.8 * dark)]);
    }
    function shadesDone() {
      const U = shadeU.value; shadeN.value = shades.length;
      shades.forEach((q, i) => { U[i * 2].set(q[0], q[1], q[2], q[3]); U[i * 2 + 1].set(q[4], q[5], q[6], q[7]); });
      HouseCity._shades = shades.map(q => ({ blur: q[6], a: q[7] })); shades.length = 0;
    }
    HouseCity.waveAt = waveAt; HouseCity.shipShades = () => HouseCity._shades || []; HouseCity.swell = swell;
    /* the hills (house-city.js: TERRAIN HEIGHTS): everything here is worked out on flat ground, then raised by hAt.
       The ground is raised in terrain(); what stands, lies or is laid on it, in settle() (below); what moves, in surf(). */
    const hAt = (x, z) => (HouseCity.heights ? HouseCity.heightAt(x, z) : 0);
    const hillsSig = (r0, c0, r1, c1) => { const H = HouseCity.heights; if (!H) return ''; let s = 'h'; const W = COLS + 1; for (let j = Math.max(0, r0); j <= Math.min(ROWS, r1 + 1); j++) for (let i = Math.max(0, c0); i <= Math.min(COLS, c1 + 1); i++) s += Math.round(H[j * W + i] * 50) + ','; return s; };
    const boxDist = (x, z, x0, z0, x1, z1) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
    let waters = {};                                         // 'r,c' → how far a point of the tile is from its water
    function waterOf(r, c) {
      const key = r + ',' + c; if (waters[key]) return waters[key];
      const x0 = c * CELL, z0 = r * CELL, x1 = x0 + CELL, z1 = z0 + CELL, cx = x0 + CELL / 2, cz = z0 + CELL / 2, h = RIVER_ARM_W / 2, L = [], box = (...b) => L.push((x, z) => boxDist(x, z, ...b));
      const g = grid[r][c];
      if (g.kind === 'special') {                            // under a bridge: straight across, and on to the next water at its ends
        const ew = /-h$/.test(g.special);
        if (ew) { box(cx - h, z0, cx + h, z1); if (carriesWater(r, c - 1)) box(x0, z0, cx, z1); if (carriesWater(r, c + 1)) box(cx, z0, x1, z1); }
        else { box(x0, cz - h, x1, cz + h); if (carriesWater(r - 1, c)) box(x0, z0, x1, cz); if (carriesWater(r + 1, c)) box(x0, cz, x1, z1); }
      } else {                                               // the shapes of drawRiverTile
        const on = riverNeighbors(r, c); extendWaterToGridEdges(r, c, on);
        const V = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }, dirs = ['N', 'S', 'E', 'W'].filter(k => on[k]);
        const bend = dirs.length === 2 && !(on.N && on.S) && !(on.E && on.W);
        [['N', 'E'], ['E', 'S'], ['S', 'W'], ['W', 'N']].forEach(([a, b]) => {
          if (!on[a] || !on[b]) return; const sx = V[a][0] + V[b][0], sz = V[a][1] + V[b][1];
          if (riverSame(r + V[a][1], c + V[a][0]) && riverSame(r + V[b][1], c + V[b][0]) && riverSame(r + sz, c + sx)) { box(sx > 0 ? cx : x0, sz > 0 ? cz : z0, sx > 0 ? x1 : cx, sz > 0 ? z1 : cz); return; }
          if (bend) return;
          const px = cx + sx * h, pz = cz + sz * h, f = 9;   // the rounded inside corner
          L.push((x, z) => { const u = (x - px) * sx, v = (z - pz) * sz; return u < 0 || v < 0 || u > f || v > f ? 1e9 : Math.max(0, f - Math.hypot(u - f, v - f)); });
        });
        if (bend) { const px = on.E ? x1 : x0, pz = on.S ? z1 : z0; L.push((x, z) => Math.max(0, Math.abs(Math.hypot(x - px, z - pz) - CELL / 2) - h)); }
        else {
          if (dirs.length < 2) L.push((x, z) => Math.max(0, Math.hypot(x - cx, z - cz) - h)); else box(cx - h, cz - h, cx + h, cz + h);
          dirs.forEach(k => { const [a, b] = V[k]; if (a) box(a > 0 ? cx : x0, cz - h, a > 0 ? x1 : cx, cz + h); else box(cx - h, b > 0 ? cz : z0, cx + h, b > 0 ? z1 : cz); });
        }
      }
      return (waters[key] = (x, z) => { let d = 1e9; for (const f of L) d = Math.min(d, f(x, z)); return d; });
    }
    /* the shore near a tile: points of it, each with the way to the water, [x, z, nx, nz, …] */
    let shores = {}, shoresNear = {};
    function shoreOf(r, c) {
      const key = r + ',' + c; if (shores[key]) return shores[key];
      const f = waterOf(r, c), x0 = c * CELL, z0 = r * CELL, L = [], N = 24, st = CELL / N, e = 0.05;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {                                        // from the bank, straight to the water
        const x = x0 + (i + 0.5) * st, z = z0 + (j + 0.5) * st, d = f(x, z); if (d <= 0 || d > st * 1.1) continue;
        const gx = (f(x + e, z) - f(x - e, z)) / (2 * e), gz = (f(x, z + e) - f(x, z - e)) / (2 * e), l = Math.hypot(gx, gz); if (l < 0.6) continue;
        L.push(x - d * gx / l, z - d * gz / l, -gx / l, -gz / l);
      }
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dr, dc]) => {                                      // and where the water meets a tile of land
        if (!inGrid(r + dr, c + dc) || waterTile(r + dr, c + dc)) return;
        for (let i = 0; i < N; i++) { const u = (i + 0.5) * st, x = dc ? x0 + (dc > 0 ? CELL : 0) : x0 + u, z = dr ? z0 + (dr > 0 ? CELL : 0) : z0 + u; if (f(x - dc * 0.01, z - dr * 0.01) <= 0) L.push(x, z, -dc, -dr); }
      });
      return (shores[key] = L);
    }
    function shoreDist(x, z, r, c) {
      const key = r + ',' + c; let L = shoresNear[key];
      if (!L) { L = []; for (let a = r - 2; a <= r + 2; a++) for (let b = c - 2; b <= c + 2; b++) if (waterTile(a, b)) for (const v of shoreOf(a, b)) L.push(v); shoresNear[key] = L = Float32Array.from(L); }
      let m = 1e9, k = -1; for (let i = 0; i < L.length; i += 4) { const dx = x - L[i], dz = z - L[i + 1], d = dx * dx + dz * dz; if (d < m) { m = d; k = i; } }
      if (k < 0) return 1e3; const d = Math.sqrt(m); return d < 6 ? clamp((x - L[k]) * L[k + 2] + (z - L[k + 1]) * L[k + 3], 0, d) : d;
    }
    const RW = RIVER_ARM_W;                                  // a river's width
    /* d: how far the shore is. The middle of the water is RW/2 from it where it is one tile wide, and CELL/2 more for each tile after */
    const depthAt = d => { const a = RW / 2, u = Math.min(1, d / a); return RW / 2 * (1 - (1 - u) * (1 - u)) + RW / 4 * (smooth((d - a) / (CELL / 2)) + smooth((d - a - CELL / 2) / (CELL / 2))); };
    function groundAt(x, z) {                                // how high the ground is at (x, z): 0, the bank, or the bed under the water
      const e = 1e-4; let dW = 1e9, dL = CELL / 2, wet = false;
      const r0 = Math.max(0, Math.floor((z - e) / CELL)), r1 = Math.min(ROWS - 1, Math.floor((z + e) / CELL)), c0 = Math.max(0, Math.floor((x - e) / CELL)), c1 = Math.min(COLS - 1, Math.floor((x + e) / CELL));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { if (!waterTile(r, c)) return 0; wet = true; dW = Math.min(dW, waterOf(r, c)(x, z)); }
      if (!wet) return 0;
      if (dW < 1e-6) return -RIVER_DROP - depthAt(shoreDist(x, z, r0, c0));
      for (let r = r0 - 1; r <= r1 + 1; r++) for (let c = c0 - 1; c <= c1 + 1; c++) if (inGrid(r, c) && !waterTile(r, c)) dL = Math.min(dL, boxDist(x, z, c * CELL, r * CELL, (c + 1) * CELL, (r + 1) * CELL));
      if (dL < 1e-6) return 0;
      const t = dL / (dL + dW) * Math.min(1, dL / 3);
      return -RIVER_DROP * (0.35 * t + 0.65 * t * t);
    }
    const waterCode = (r, c) => !inGrid(r, c) ? '#' : !waterTile(r, c) ? '.' : grid[r][c].kind === 'special' ? grid[r][c].special.slice(-1) : 'r';
    const codesNear = (r0, c0, r1, c1) => { let s = ''; for (let a = r0; a <= r1; a++) for (let b = c0; b <= c1; b++) s += waterCode(a, b); return s; };
    const LINES = (() => { const b = (CELL - RIVER_ARM_W) / 2, l = []; for (let i = 0; i < 4; i++) l.push(b * i / 4); for (let i = 0; i <= 16; i++) l.push(b + RIVER_ARM_W * i / 16); for (let i = 1; i <= 4; i++) l.push(CELL - b + b * i / 4); return l; })();   // where a river's tile is cut: bank, water, bank
    const landCache = new Map();                             // the water around a tile → its heights and slopes
    const flatLand = (() => { const n = LINES.length, N = new Float32Array(n * n * 3); for (let i = 1; i < N.length; i += 3) N[i] = 1; return { Y: new Float32Array(n * n), N }; })();
    function landOf(r, c) {
      if (!/[^.#]/.test(codesNear(r - 1, c - 1, r + 1, c + 1))) return flatLand;                          // no water here
      const key = codesNear(r - 3, c - 3, r + 3, c + 3);
      let q = landCache.get(key); if (q) return q;
      const n = LINES.length, Y = new Float32Array(n * n), N = new Float32Array(n * n * 3), x0 = c * CELL, z0 = r * CELL, W = COLS * CELL, D = ROWS * CELL, e = 0.6;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, x = x0 + LINES[i], z = z0 + LINES[j];
        Y[k] = groundAt(x, z);
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {                                         // (on the tile's edge its neighbour must find the same slope: ask the land itself)
        const k = j * n + i, x = x0 + LINES[i], z = z0 + LINES[j], xa = Math.max(0, x - e), xb = Math.min(W, x + e), za = Math.max(0, z - e), zb = Math.min(D, z + e);
        if (i && j && i < n - 1 && j < n - 1) { const nx = -(Y[k + 1] - Y[k - 1]) / (LINES[i + 1] - LINES[i - 1]), nz = -(Y[k + n] - Y[k - n]) / (LINES[j + 1] - LINES[j - 1]), l = Math.hypot(nx, 1, nz); N[k * 3] = nx / l; N[k * 3 + 1] = 1 / l; N[k * 3 + 2] = nz / l; continue; }
        const nx = -(groundAt(xb, z) - groundAt(xa, z)) / (xb - xa), nz = -(groundAt(x, zb) - groundAt(x, za)) / (zb - za), l = Math.hypot(nx, 1, nz);
        N[k * 3] = nx / l; N[k * 3 + 1] = 1 / l; N[k * 3 + 2] = nz / l;
      }
      if (landCache.size > 600) landCache.clear();
      landCache.set(key, q = { Y, N }); return q;
    }
    /* ═══════════════ the tunnels: where they go ═══════════════
       mouths['r,c'] = { d (the side it opens on), ew, sg (+1: it opens toward +x or +z), mate }
       sinks['r,c']  = { ew, h(t): the height of the road t along the way from the tile's middle, half, mouth }:
                       the ramp down to a mouth — its own tile, and the road before it where that is a plain stretch
       bores         = the tubes: { ew, lo, hi, mid, floor(s) } */
    const SIDE = { 'tunnel-n': 'N', 'tunnel-s': 'S', 'tunnel-e': 'E', 'tunnel-w': 'W' };
    const mouthOf = (r, c) => (inGrid(r, c) && grid[r][c].kind === 'special' && SIDE[grid[r][c].special]) || null;
    const HALF = ARM_W / 2 + SIDEWALK_EXTRA;                  // a road and its sidewalks, from the middle
    let sinks = {}, bores = [];
    function mate(r, c) {
      const d = mouthOf(r, c), far = OPPOSITE[d], [dr, dc] = DIRVEC[far];
      for (let rr = r + dr, cc = c + dc; inGrid(rr, cc); rr += dr, cc += dc) if (mouthOf(rr, cc) === far) return [rr, cc];
      return null;
    }
    function findTunnels() {
      sinks = {}; bores = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const d = mouthOf(r, c); if (!d) continue;
        const [dr, dc] = DIRVEC[d], ew = !!dc, sg = dr + dc, q = [r + dr, c + dc], two = mate(r, c);
        const long = straight(q[0], q[1], ew) && grid[q[0]][q[1]].kind === 'road' && !bridgeKind(q[0] + dr, q[1] + dc) && !mouthOf(q[0] + dr, q[1] + dc);
        const ew2 = ew, mid = ((ew ? r : c) + 0.5) * CELL, face = ((ew ? c : r) + 0.5) * CELL - sg * PORTAL_OFF;
        /* the tube first: its road must be deep enough all the way, and that says how deep each mouth is */
        let bore = two && bores.find(b => b.key === two.join(',')), E = TUN_FLOOR;
        if (two && !bore) {
          const other = ((ew ? two[1] : two[0]) + 0.5) * CELL + sg * PORTAL_OFF, lo = Math.min(face, other), hi = Math.max(face, other);
          bores.push(bore = { ew, lo, hi, mid, floor: boreFloor(ew, mid, lo, hi), key: r + ',' + c, ends: [] });
        }
        if (bore) E = bore.floor(face);
        const from = -PORTAL_OFF + 9, to = long ? 78 : 30, h = a => E * (1 - ramp((a - from) / (to - from))), h7 = h(7);        // a: from the tile's middle, toward the way in
        /* the oblique walls beside the ramp, as the flat map draws them: how far out their top is. Out to the tile's edge at the portal, 3 from the road half a tile on, and less as the ramp comes up */
        const out = a => HALF + (a < 7 ? 3 + (CELL / 2 - HALF - 3) * clamp((7 - a) / 30, 0, 1) : 3 * clamp(h(a) / h7, 0, 1));
        const end = { r, c, ew, sg, h, to, E, out, face, mid, bore };                                                          // this way in
        sinks[r + ',' + c] = { ew, sg, half: HALF, h: t => h(t * sg), out: t => out(t * sg), mouth: { d, two }, end };
        if (long) sinks[q.join(',')] = { ew, sg, half: HALF, h: t => h(t * sg + CELL), out: t => out(t * sg + CELL), end };
        if (bore) bore.ends.push(end); else end.bore = { ew, shut: true, mid, ends: [end], key: 'x' + r + ',' + c };
      }
    }
    /* The road of a tube from lo to hi: as high as it can be, with its roof under the land — and, under water,
       at least TUN_CLEAR river widths under the bed — and no steeper than it has to be. */
    function boreFloor(ew, mid, lo, hi) {
      const ST = 3, n = Math.max(2, Math.ceil((hi - lo) / ST)), st = (hi - lo) / n, G = 0.6, w = Math.ceil(12 / st); let F = new Float32Array(n + 1);
      for (let i = 0; i <= n; i++) { const u = lo + st * i; let m = TUN_ROOF; for (const v of [-HALF - 1, -HALF / 2, 0, HALF / 2, HALF + 1]) { const g = ew ? groundAt(u, mid + v) : groundAt(mid + v, u); if (g < -0.01) m = Math.min(m, g - RW * TUN_CLEAR - 1); } F[i] = m - TUN_H; }      // (1: the roof's own thickness)
      const each = (A, f) => A.map((_, i) => f(i)), span = (A, i, w, f, a) => { for (let j = -w; j <= w; j++) a = f(a, A[clamp(i + j, 0, n)]); return a; };
      F = each(F, i => span(F, i, w, Math.min, 1e9));                                                      // a little wider than it needs, for the smoothing after
      for (let i = 1; i <= n; i++) F[i] = Math.min(F[i], F[i - 1] + G * st); for (let i = n - 1; i >= 0; i--) F[i] = Math.min(F[i], F[i + 1] + G * st);
      const h = Math.floor(w / 2); for (let q = 0; q < 2 && h; q++) { const A = F; F = each(A, i => span(A, i, h, (a, b) => a + b, 0) / (2 * h + 1)); }
      return u => { const t = clamp((u - lo) / st, 0, n), i = Math.min(n - 1, Math.floor(t)); return F[i] + (F[i + 1] - F[i]) * (t - i); };
    }
    const boreAt = (x, z) => bores.find(b => { const u = b.ew ? x : z, v = b.ew ? z : x; return u >= b.lo && u <= b.hi && Math.abs(v - b.mid) <= HALF + 1; });
    const sinkAt = (x, z) => sinks[Math.floor(z / CELL) + ',' + Math.floor(x / CELL)];
    /* where (x, z) is in its sink: { k, t (along), a (toward the way in), v (across) } */
    function inSink(x, z) { const k = sinkAt(x, z); if (!k) return null; const dx = x - (Math.floor(x / CELL) + 0.5) * CELL, dz = z - (Math.floor(z / CELL) + 0.5) * CELL, t = k.ew ? dx : dz; return { k, t, a: t * k.sg, v: k.ew ? dz : dx }; }
    /* free driving (house-drive.js): the walls beside a ramp stop the car */
    const wallAt = (x, z) => { const q = inSink(x, z); return !!q && !q.k.mouth && Math.abs(Math.abs(q.v) - HALF - 1) < 1.4 && q.k.h(q.t) < -0.8; };

    function terrain() {                                     // shape the ground (only the squares where the water or a ramp has changed)
      const n = LINES.length, W = COLS * CELL, D = ROWS * CELL; let tr = 0, tc = 0;
      const rim = []; for (let i = 0; i < n - 1; i++) rim.push([i, 0]); for (let i = 0; i < n - 1; i++) rim.push([n - 1, i]); for (let i = n - 1; i > 0; i--) rim.push([i, n - 1]); for (let i = n - 1; i > 0; i--) rim.push([0, i]);
      chunks.forEach(k => {
        let sg = codesNear(k.r - 3, k.c - 3, k.r + k.nr + 2, k.c + k.nc + 2) + hillsSig(k.r, k.c, k.r + k.nr, k.c + k.nc); for (let r = k.r; r < k.r + k.nr; r++) for (let c = k.c; c < k.c + k.nc; c++) { const q = sinks[r + ',' + c]; if (q) sg += r + ',' + c + q.sg + (q.mouth ? 'm' : '') + q.ew + q.end.E.toFixed(2) + q.end.to; const sw = subwayAt(r, c); if (sw) sg += 'U' + sw.hole.join(','); }
        if (sg === k.land) return; k.land = sg;
        const hills = !!HouseCity.heights;
        const P = [], N = [], U = [], I = [], B = [], put = (x, y, z, nx, ny, nz) => {
          if (hills) {                                    // raised: the slope of the hills added to the land's own
            const e = 0.5, gx = (hAt(x + e, z) - hAt(x - e, z)) / (2 * e), gz = (hAt(x, z + e) - hAt(x, z - e)) / (2 * e);
            if (gx || gz) { const ax = -nx / ny + gx, az = -nz / ny + gz, l = Math.hypot(ax, 1, az); nx = -ax / l; ny = 1 / l; nz = -az / l; }
            y += hAt(x, z);
          }
          B.push(waterTile(tr, tc) ? 1 : 0); P.push(x, y, z); N.push(nx, ny, nz); U.push((x - k.c * CELL) / (k.nc * CELL), 1 - (z - k.r * CELL) / (k.nr * CELL)); };
        for (let r = k.r; r < k.r + k.nr; r++) for (let c = k.c; c < k.c + k.nc; c++) {
          tr = r; tc = c; const x0 = c * CELL, z0 = r * CELL, b = P.length / 3;
          const sk = sinks[r + ',' + c];
          if (sk) {                                          // a ramp down to a tunnel: the road sinks between two strips of land
            const T = [...new Set(LINES.map(v => v - 30).concat(sk.mouth ? [-PORTAL_OFF * sk.sg, 7 * sk.sg] : []))].sort((a, b) => a - b);
            const at = (t, v) => sk.ew ? [x0 + 30 + t, z0 + 30 + v] : [x0 + 30 + v, z0 + 30 + t];
            for (let i = 0; i < T.length - 1; i++) {
              const t0 = T[i], t1 = T[i + 1]; if (sk.mouth && (t0 + t1) / 2 * sk.sg < -PORTAL_OFF) continue;      // (over the portal: concrete, see cutting)
              const strip = (a0, a1, b0, b1, y0, y1) => {                                                  // across from a to b (b > a), at t0 and at t1
                const b4 = P.length / 3, m = (y1 - y0) / (t1 - t0), l = Math.hypot(1, m);
                [[t0, a0, y0], [t0, b0, y0], [t1, b1, y1], [t1, a1, y1]].forEach(([t, v, y]) => { const [x, z] = at(t, v); put(x, y, z, sk.ew ? -m / l : 0, 1 / l, sk.ew ? 0 : -m / l); });
                if (sk.ew) I.push(b4, b4 + 1, b4 + 3, b4 + 3, b4 + 1, b4 + 2); else I.push(b4, b4 + 3, b4 + 1, b4 + 3, b4 + 2, b4 + 1);
              };
              strip(-HALF, -HALF, HALF, HALF, sk.h(t0), sk.h(t1));
              const o0 = sk.out(t0), o1 = sk.out(t1); if (o0 < 29.99 || o1 < 29.99) { strip(o0, o1, 30, 30, 0, 0); strip(-30, -30, -o0, -o1, 0, 0); }
            }
            continue;
          }
          const sw = !waterTile(r, c) && subwayAt(r, c);
          if (sw) {                                          // 🚇 a station: a grid with a hole in it, where the stairs go down
            const [hx0, hz0, hx1, hz1] = sw.hole, ln = (a, h0, h1) => [...new Set([...Array(25)].map((_, i) => a + i * 2.5).concat(LINES.map(v => a + v), [h0, h1]).map(v => +v.toFixed(3)))].sort((p, q) => p - q);
            const xs = ln(x0, hx0, hx1), zs = ln(z0, hz0, hz1), m = xs.length;
            for (const z of zs) for (const x of xs) put(x, 0, z, 0, 1, 0);
            for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < m - 1; i++) {
              const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2; if (cx > hx0 && cx < hx1 && cz > hz0 && cz < hz1) continue;
              const a = b + j * m + i; I.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
            }
            continue;
          }
          if (!waterTile(r, c) && hills && hillsSig(r, c, r, c).split(',').slice(0, 4).some((v, i, a) => v !== a[0])) {      // on a slope: a grid, its edges where a river's tile has them
            const G = [0, 1, 2, 3, 4, 8, 12, 16, 20, 21, 22, 23, 24].filter(i => i < n);
            for (const j of G) for (const i of G) put(x0 + LINES[i], 0, z0 + LINES[j], 0, 1, 0);
            const m = G.length; for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = b + j * m + i; I.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
            continue;
          }
          if (!waterTile(r, c)) {                            // flat: a fan, cut at its edges where a river's tile is, so that no gap shows between them
            put(x0 + CELL / 2, 0, z0 + CELL / 2, 0, 1, 0); rim.forEach(([i, j]) => put(x0 + LINES[i], 0, z0 + LINES[j], 0, 1, 0));
            for (let i = 0; i < rim.length; i++) I.push(b, b + 1 + (i + 1) % rim.length, b + 1 + i);
            continue;
          }
          const q = landOf(r, c);
          for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * n + i; put(x0 + LINES[i], q.Y[a], z0 + LINES[j], q.N[a * 3], q.N[a * 3 + 1], q.N[a * 3 + 2]); }
          for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = b + j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('wet', new THREE.Float32BufferAttribute(B, 1)); g.setIndex(I);
        g.computeBoundingSphere(); k.mesh.geometry.dispose(); k.mesh.geometry = g; k.mesh.userData.noSettle = true;
      });
      const all = dims + codesNear(0, 0, ROWS - 1, COLS - 1) + (HouseCity.heights ? HouseCity.heightsVersion : ''); if (all === landSig) return; landSig = all;
      /* the water: its surface, and its side where it runs off the map */
      [sea, seaEnd].forEach(m => { if (m) { board.remove(m); m.geometry.dispose(); } }); sea = seaEnd = null;
      const S = [], far = [], farC = [], y = -RIVER_DROP; let deep = 0;
      const SUB = 6;      // (a square's water in 6 × 6, for the swell to bend it)
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (waterTile(r, c)) for (let i = 0; i < SUB; i++) for (let j = 0; j < SUB; j++) { const x0 = c * CELL + i * CELL / SUB, z0 = r * CELL + j * CELL / SUB, x1 = x0 + CELL / SUB, z1 = z0 + CELL / SUB; S.push([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]]); }
      /* the sides of the map, with the rivers cut through */
      if (skirt) { board.remove(skirt); skirt.geometry.dispose(); }
      const P = [], C = [], grass = new THREE.Color(0x74a957), sand = new THREE.Color(0xb59a6c), soil = new THREE.Color(0x9b7a55), edges = [];
      const run = (cells, f) => { for (let q = 0; q < cells; q++) for (let i = 0; i < n - 1; i++) f(q * CELL + LINES[i], q * CELL + LINES[i + 1]); };
      run(COLS, (a, b) => { edges.push([a, D, b, D], [b, 0, a, 0]); }); run(ROWS, (a, b) => { edges.push([0, a, 0, b], [W, b, W, a]); });
      edges.forEach(e => { e.push(groundAt(e[0], e[1]), groundAt(e[2], e[3])); deep = Math.min(deep, e[4], e[5]); }); const low = Math.min(-RIVER_DROP - 10, deep - 6);
      edges.forEach(([ax, az, bx, bz, ya, yb]) => {
        const band = (a0, b0, a1, b1, col) => { P.push(ax, a0, az, ax, a1, az, bx, b1, bz, ax, a0, az, bx, b1, bz, bx, b0, bz); for (let i = 0; i < 6; i++) C.push(col.r, col.g, col.b); };
        band(ya, yb, ya - 2.4, yb - 2.4, Math.min(ya, yb) < y + 0.3 ? sand : grass); band(ya - 2.4, yb - 2.4, low, low, soil);
        if (ya < y - 0.01 || yb < y - 0.01) S.push([[ax, Math.min(ya, y), az], [bx, Math.min(yb, y), bz], [bx, y, bz], [ax, y, az]]);
        if (ya < y - 0.01 || yb < y - 0.01) { far.push([[ax, y, az], [bx, y, bz], [bx, Math.min(yb, y), bz], [ax, Math.min(ya, y), az]]); [y, y, yb, ya].forEach(v => { const t = smooth((y - v) / 25); farC.push(0.16 - 0.13 * t, 0.2 - 0.1 * t, 0.17 + 0.04 * t); }); }
      });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
      skirt = new THREE.Mesh(g, skirtMat); board.add(skirt);
      if (S.length) { const G = quadGeo(S), pos = G.attributes.position.array, top = new Float32Array(pos.length / 3); seaBodies(); for (let i = 0; i < top.length; i++) { if (Math.abs(pos[i * 3 + 1] - y) >= 0.01) continue; const px = pos[i * 3], pz = pos[i * 3 + 2], r = clamp(Math.floor(pz / CELL - 0.0001 * Math.sign(pz - ROWS * CELL / 2)), 0, ROWS - 1), c = clamp(Math.floor(px / CELL - 0.0001 * Math.sign(px - COLS * CELL / 2)), 0, COLS - 1); let k = swell.of ? swell.of[r][c] : -1; if (k < 0) { const r2 = clamp(Math.round(pz / CELL - 0.5), 0, ROWS - 1), c2 = clamp(Math.round(px / CELL - 0.5), 0, COLS - 1); k = swell.of ? swell.of[r2][c2] : -1; } top[i] = k + 1; }      /* (which water it is: its swell) */ G.setAttribute('top', new THREE.Float32BufferAttribute(top, 1)); sea = new THREE.Mesh(G, seaMat); sea.receiveShadow = true; board.add(sea); }
      if (far.length) { const G = quadGeo(far); G.setAttribute('color', new THREE.Float32BufferAttribute(farC, 3)); seaEnd = new THREE.Mesh(G, seaEndMat); board.add(seaEnd); }
    }
    /* The bed under the water: sand by the shore, darker and bluer the deeper it is. (wet: 1 on a river's tiles, where
       the flat map's painted water and bridges give way to it.) */
    function bedded(m) {
      m.onBeforeCompile = sh => {
        sh.uniforms.uSh = shadeU; sh.uniforms.uShN = shadeN;
        sh.vertexShader = 'attribute float wet; varying float vWet; varying float vDeep; varying vec2 vPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vWet = wet; vPos = transformed.xz; vDeep = ${(-RIVER_DROP).toFixed(1)} - transformed.y;`);
        sh.fragmentShader = 'varying float vWet; varying float vDeep; varying vec2 vPos; uniform vec4 uSh[24]; uniform int uShN;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          if (vWet > 0.5) {
            vec3 sand = vec3(0.58, 0.45, 0.26), mud = vec3(0.20, 0.25, 0.20), dark = vec3(0.015, 0.075, 0.19);
            float painted = 1.0 - smoothstep(0.12, 0.3, distance(diffuseColor.rgb, vec3(0.105, 0.328, 0.665)));          // the blue of the flat map
            diffuseColor.rgb = mix(diffuseColor.rgb, sand, max(painted, smoothstep(-0.9, -0.25, vDeep)));
            diffuseColor.rgb *= 1.0 + 0.16 * sin(vPos.x * 0.9 + 2.2 * sin(vPos.y * 0.23) + 1.3 * sin(vPos.x * 0.31)) * sin(vPos.y * 1.1 + 1.9 * sin(vPos.x * 0.27)) * smoothstep(0.0, 1.5, vDeep);          // ripples in the sand
            diffuseColor.rgb = mix(diffuseColor.rgb, mud, smoothstep(3.0, 16.0, vDeep) * 0.8); diffuseColor.rgb = mix(diffuseColor.rgb, dark, smoothstep(8.0, 38.0, vDeep));
            for (int i = 0; i < 12; i++) { if (i >= uShN) break;            // ⛴️ the ships' shadows, softer the deeper the water (shipShade)
              vec4 A = uSh[i * 2], B = uSh[i * 2 + 1]; vec2 d = vPos - A.xy, q = vec2(dot(d, A.zw), dot(d, vec2(-A.w, A.z)));
              vec2 k = abs(q) - B.xy + vec2(B.y); float sd = length(max(k, 0.0)) + min(max(k.x, k.y), 0.0) - B.y;
              diffuseColor.rgb *= 1.0 - B.w * (1.0 - smoothstep(-B.z, B.z, sd)); }
          }`);
      };
      m.customProgramCacheKey = () => 'hc3-bed'; return nightly(m);
    }
    let sea = null, seaEnd = null; const seaEndMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.FrontSide }), seaT = { value: 0 }, seaWaves = { value: Array.from({ length: 32 }, () => new THREE.Vector4(-1e5, 0, 1, 0)) }, seaDir = { value: Array.from({ length: 4 }, () => new THREE.Vector4(1, 0, 0, 5)) };
    const seaMat = new THREE.MeshLambertMaterial({ color: 0x3f93dd, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
    seaMat.onBeforeCompile = sh => {                         // (a slow shimmer, so that the surface can be seen)
      sh.uniforms.uT = seaT; sh.uniforms.uWv = seaWaves; sh.uniforms.uWd = seaDir; sh.uniforms.uSh = shadeU; sh.uniforms.uShN = shadeN;
      sh.vertexShader = 'varying vec3 vSea; varying float vWh; attribute float top; uniform vec4 uWv[32]; uniform vec4 uWd[4];\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vWh = 0.0;
        if (top > 0.5) { int k = int(top + 0.5) - 1; vec4 D = uWd[k]; float u = D.x * transformed.x + D.y * transformed.z + D.z, h = 0.0;            // 🌊 the swell of this water (waveAt)
          for (int i = 0; i < 8; i++) { vec4 w = uWv[k * 8 + i]; float d = u - w.x; if (abs(d) < w.z) h += w.y * 0.5 * (1.0 + cos(3.14159265 * d / w.z)); }
          vWh = min(h, D.w); transformed.y += vWh; }
        vSea = transformed;`);
      sh.fragmentShader = 'uniform float uT; varying vec3 vSea; varying float vWh; uniform vec4 uSh[24]; uniform int uShN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float w = sin(vSea.x * 0.33 + sin(vSea.z * 0.21 + uT * 0.5) * 1.6 + uT * 0.8) * sin(vSea.z * 0.41 + sin(vSea.x * 0.17 - uT * 0.4) * 1.9 - uT * 0.6);
        float shine = smoothstep(0.84, 1.0, w) * step(-5.6, vSea.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.95, 1.0), shine * 0.35); diffuseColor.a += shine * 0.08;
        float shade = 0.0;
        for (int i = 0; i < 12; i++) { if (i >= uShN) break;            // ⛴️ the ships' shadows down on the bed, seen through the water: softer the deeper (shipShade)
          vec4 A = uSh[i * 2], B = uSh[i * 2 + 1]; vec2 d = vSea.xz - A.xy, q = vec2(dot(d, A.zw), dot(d, vec2(-A.w, A.z)));
          vec2 k = abs(q) - B.xy + vec2(B.y); float sd = length(max(k, 0.0)) + min(max(k.x, k.y), 0.0) - B.y;
          shade = max(shade, B.w * (1.0 - smoothstep(-B.z, B.z, sd))); }
        diffuseColor.rgb *= 1.0 - shade * 0.85; diffuseColor.a += shade * 0.5;
        float crest = smoothstep(0.4, 6.0, vWh); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.86, 0.98), crest * 0.55); diffuseColor.a += crest * 0.3;      // 🌊 the swell's crest, lighter`);
    };
    const skirtMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

    /* ═══════════════ bridges: how high the way is ═══════════════
       lifts['r,c'] = [{ ew, w (half width), h(t): the height t along the way from the tile's middle,
       cls: 'over' (the highway of an overpass) · 'bridge' · 'foot', main: the bridge itself, not its ramp }] */
    let lifts = {};
    const straight = (r, c, ew, rail) => {               // a plain stretch of the same way, with nothing at its sides
      if (!inGrid(r, c)) return false;
      const g = grid[r][c]; if (g.kind !== (rail ? 'rail' : 'road') && g.kind !== 'highway') return false;
      const on = rail ? railNeighbors(r, c) : roadNeighbors(r, c);
      if (ew ? on.N || on.S : on.E || on.W) return false;
      return [[1, 0], [-1, 0]].every(([a]) => { const q = ew ? [r + a, c] : [r, c + a]; return !inGrid(...q) || !['building'].includes(grid[q[0]][q[1]].kind) && grid[q[0]][q[1]].special !== 'parking'; });
    };
    function bridgeKind(r, c) {
      if (!inGrid(r, c) || grid[r][c].kind !== 'special') return null;
      const s = grid[r][c].special, ew = /-h$/.test(s);
      if (/^overpass-/.test(s)) return overpassJoin(r, c) ? null : { t: 'over', ew, H: 13.5, flat: 19, w: HW_W / 2 + 1.6 };
      if (/^bridge-/.test(s)) return { t: 'bridge', ew, H: 4.8, flat: 12, ext: 26, w: ARM_W / 2 + SIDEWALK_EXTRA };
      if (/^railbridge-/.test(s)) return { t: 'railbridge', ew, rail: true, H: 4.8, flat: 12, ext: 34, w: (BALLAST_W + 6) / 2 + 0.6 };
      if (/^foot/.test(s)) return { t: 'foot', ew, H: /^footwater/.test(s) ? 5 : 13.5, flat: 17, ext: 0, w: footDeckW(s) / 2 + 0.4 };
      return null;
    }
    /* An overpass comes down slowly: over up to three squares of straight highway on each side. Two that are
       near each other share one deck: the highway does not come down between them. → { go }, or { far (how far
       from the middle it is down), n (how many squares that is) }; via: the squares between the two */
    const RAMP = 3;
    function overEnd(r, c, ew, s) {
      const at = k => ew ? [r, c + s * k] : [r + s * k, c], plain = q => { if (!inGrid(...q) || grid[q[0]][q[1]].kind !== 'highway') return false; const on = roadNeighbors(...q); return !(ew ? on.N || on.S : on.E || on.W); };
      let n = 0; while (n < 2 * RAMP && plain(at(n + 1))) n++;
      const next = at(n + 1), b = bridgeKind(...next);
      if (b && b.t === 'over' && b.ew === ew) { if (n < RAMP) return { go: true, via: Array.from({ length: n }, (_, i) => at(i + 1)) }; const k = Math.min(RAMP, (n + 1) / 2); return { far: 60 * k, n: Math.min(n, Math.ceil(k)) }; }
      if (!n && inGrid(...next) && (grid[next[0]][next[1]].kind === 'highway' || b === null && /^overpass-/.test(grid[next[0]][next[1]].special || ''))) return { far: 40, n: 1, flat: 13 };      // a junction or a bend right beside it: there is little room, so it begins sooner and ends later
      const off = !inGrid(...next) && n < 2; n = Math.min(n, RAMP);                         // (near the edge of the map it goes on past it)
      return { far: off ? 30 + 60 * RAMP - 4 : n ? 26 + 60 * n : 30, n };
    }
    const grade = t => { const b = 0.3; t = clamp(t, 0, 1); return t < b ? t * t / (2 * b * (1 - b)) : t < 1 - b ? (t - b / 2) / (1 - b) : 1 - (1 - t) * (1 - t) / (2 * b * (1 - b)); };      // an even slope, rounded at its two ends
    function putOver(r, c, b, put) {
      const ends = [-1, 1].map(s => overEnd(r, c, b.ew, s)), h = t => { const e = ends[t < 0 ? 0 : 1], a = Math.abs(t), f = e.flat || b.flat; return e.go || a <= f ? b.H : b.H * (1 - grade((a - f) / (e.far - f))); };
      const id = 'o' + b.ew + ends.map(e => e.go ? 'g' : e.far);
      put(r, c, { ew: b.ew, w: b.w, h, cls: 'over', main: b, id });
      ends.forEach((e, i) => {
        const s = i ? 1 : -1;
        if (e.go) { if (i) e.via.forEach(q => put(...q, { ew: b.ew, w: b.w, h: () => b.H, cls: 'over', id: 'v' })); return; }
        for (let k = 1; k <= e.n; k++) put(...(b.ew ? [r, c + s * k] : [r + s * k, c]), { ew: b.ew, w: b.w, h: t => h(s * k * CELL + t), cls: 'over', id: id + s * k });
      });
    }
    function findLifts() {
      lifts = {};
      const put = (r, c, L) => (lifts[r + ',' + c] = lifts[r + ',' + c] || []).push(L);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const b = bridgeKind(r, c); if (!b) continue;
        if (b.t === 'over') { putOver(r, c, b, put); continue; }
        const ends = [-1, 1].map(s => {
          const q = b.ew ? [r, c + s] : [r + s, c], n = bridgeKind(...q);
          if (n && n.t === b.t && n.ew === b.ew) return { go: true };                      // the bridge goes on
          if (!inGrid(...q)) return { far: b.t === 'foot' ? 30 : 30 + b.ext };               // off the map
          if (b.ext && straight(q[0], q[1], b.ew, b.rail)) return { far: 30 + b.ext, q };
          return { far: 30 };
        });
        const h = t => { const e = ends[t < 0 ? 0 : 1], a = Math.abs(t); return e.go || a <= b.flat ? b.H : b.H * (1 - smooth((a - b.flat) / (e.far - b.flat))); };
        put(r, c, { ew: b.ew, w: b.w, h, cls: b.t === 'foot' ? 'foot' : 'bridge', main: b, open: ends.map(e => e.go ? 30 : b.flat + 4), id: b.t + b.ew + ends.map(e => e.go ? 'g' : e.far) });
        ends.forEach((e, i) => { if (e.q) put(e.q[0], e.q[1], { ew: b.ew, w: b.w, cls: 'bridge', h: t => h((i ? 1 : -1) * CELL + t), id: 'r' + b.t + i }); });
      }
    }
    /* how high the way is at (x, z) for something going the way (hx, hz). who: 'car' · 'train' · 'ped' */
    function liftAt(x, z, hx, hz, who, under) {
      if (under) { const b = boreAt(x, z); if (b) return b.floor(b.ew ? x : z); }                      // under: in a tunnel
      const q = inSink(x, z); if (q && Math.abs(q.v) <= HALF + 0.5 && !(q.k.mouth && q.a < -PORTAL_OFF)) return q.k.h(q.t);
      const L = lifts[Math.floor(z / CELL) + ',' + Math.floor(x / CELL)]; if (!L) return 0;
      const dx = x - (Math.floor(x / CELL) + 0.5) * CELL, dz = z - (Math.floor(z / CELL) + 0.5) * CELL; let y = 0;
      for (const l of L) {
        const along = l.ew ? dx : dz, off = Math.abs(l.ew ? dz : dx);
        if (off > l.w + 0.5) continue;
        if (l.cls === 'foot' ? who !== 'ped' : l.cls === 'over' && who !== 'car') continue;
        if (l.cls !== 'bridge' && Math.abs(l.ew ? hx : hz) < 0.6) continue;                  // going across, under it
        y = Math.max(y, l.h(along));
      }
      return y;
    }

    /* ═══════════════ the sidewalks ═══════════════
       Everything the flat map paves in the sidewalk colour (and the island of a roundabout or a cul-de-sac) stands KERB above the road. Each square of
       ground is drawn once more, small, with the paving white and the rest black; the edge of the white
       is traced, and that shape is laid on top, with a kerb round it. (Bridges and ramps: strips.) */
    let strips = {}, stripSig = '';                          // the tiles whose sidewalks follow a slope
    const MPX = 2;                                           // the small drawing: points in a map unit
    const ISLE = ['#d8d3c5', '#7fbf63', '#5e9e47'];          // the island in the middle of a roundabout or a cul-de-sac: its kerb, the grass, the bushes
    function maskArt(a, also) {                                    // a tile's drawing (a copy of it: it is changed), its paving white and the rest black
      a.querySelectorAll('line, text, image').forEach(n => n.remove());
      a.querySelectorAll('rect, path, circle, ellipse, polygon, polyline').forEach(n => {
        if (n.closest('defs, clipPath')) return;
        const f = attr(n, 'fill'), st = attr(n, 'stroke'), w = +(attr(n, 'stroke-width') || 1), col = f === SIDEWALK_COLOR || also.includes(f) ? '#fff' : '#000';
        if (f === 'none') { if (st && w >= 6) n.setAttribute('stroke', '#000'); else n.remove(); return; }
        if (/^rgba/.test(f || '')) { n.remove(); return; }
        n.setAttribute('fill', col); if (st && w < 1 && f && f !== 'none') n.setAttribute('stroke', 'none'); else if (st) n.setAttribute('stroke', col);      // (a hairline round a piece, there to hide seams on the flat map, would make it wider than its neighbours here)
      });
      return ser.serializeToString(a);
    }
    /* the outlines of what is white in F (w × h points, the outermost ring black): closed loops, [x, y] in points */
    function outlines(F, w, h) {
      const next = new Map(), pt = new Map(), lerp = (a, b) => (a - 127.5) / (a - b);
      const hor = (i, j) => { const id = 2 * (j * w + i); if (!pt.has(id)) pt.set(id, [i + lerp(F[j * w + i], F[j * w + i + 1]), j]); return id; };
      const ver = (i, j) => { const id = 2 * (j * w + i) + 1; if (!pt.has(id)) pt.set(id, [i, j + lerp(F[j * w + i], F[(j + 1) * w + i])]); return id; };
      const WAY = { 1: 'LT', 14: 'TL', 2: 'TR', 13: 'RT', 4: 'RB', 11: 'BR', 8: 'BL', 7: 'LB', 3: 'LR', 12: 'RL', 6: 'TB', 9: 'BT', 5: 'LTRB', 10: 'TRBL' };
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
        const o = j * w + i, k = (F[o] > 127.5 ? 1 : 0) | (F[o + 1] > 127.5 ? 2 : 0) | (F[o + w + 1] > 127.5 ? 4 : 0) | (F[o + w] > 127.5 ? 8 : 0); if (!k || k === 15) continue;
        const e = q => q === 'T' ? hor(i, j) : q === 'B' ? hor(i, j + 1) : q === 'L' ? ver(i, j) : ver(i + 1, j), y = WAY[k];
        for (let q = 0; q < y.length; q += 2) next.set(e(y[q]), e(y[q + 1]));
      }
      const loops = [];
      while (next.size) { const l = []; let id = next.keys().next().value; while (next.has(id)) { l.push(pt.get(id)); const n = next.get(id); next.delete(id); id = n; } if (l.length > 3) loops.push(l); }
      return loops;
    }
    function thin(l, tol) {                                  // fewer points, the same shape (Douglas–Peucker)
      const keep = new Uint8Array(l.length), st = [], far = (a, b) => { let m = 0, at = -1; const [x0, y0] = l[a], [x1, y1] = l[b % l.length], L = Math.hypot(x1 - x0, y1 - y0); for (let i = a + 1; i < b; i++) { const d = L < 1e-6 ? Math.hypot(l[i][0] - x0, l[i][1] - y0) : Math.abs((x1 - x0) * (l[i][1] - y0) - (y1 - y0) * (l[i][0] - x0)) / L; if (d > m) { m = d; at = i; } } return [m, at]; };
      let o = 0, d = 0; l.forEach((p, i) => { const q = Math.hypot(p[0] - l[0][0], p[1] - l[0][1]); if (q > d) { d = q; o = i; } });
      keep[0] = keep[o] = 1; st.push([0, o], [o, l.length]);
      while (st.length) { const [a, b] = st.pop(), [m, at] = far(a, b); if (m > tol) { keep[at] = 1; st.push([a, at], [at, b]); } }
      return l.filter((p, i) => keep[i]);
    }
    const area = l => { let a = 0; for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
    const inside = (p, l) => { let k = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < (l[j][0] - l[i][0]) * (p[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) k = !k; return k; };
    const tiles = new Map(), TP = CELL * MPX + 1, TW = TP + 2; let maskCv = null;        // tiles: each tile's sidewalks, { src, F (TW × TW points), P, U, I, W }
    async function kerbs(k, only) {
      const todo = []; let x0 = 99, z0 = 99, x1 = -1, z1 = -1, changed = false;
      for (let r = k.r; r < k.r + k.nr; r++) for (let c = k.c; c < k.c + k.nc; c++) {
        const key = r * 1000 + c; if (only && !only.has(key)) continue;
        const src = strips[r + ',' + c] ? '' : tileArt(r, c).mask, old = tiles.get(key); if ((old ? old.src : '') === src) continue;
        changed = true; tiles.delete(key); if (!src) continue;
        todo.push([r, c, key, src]); x0 = Math.min(x0, c); x1 = Math.max(x1, c); z0 = Math.min(z0, r); z1 = Math.max(z1, r);
      }
      if (todo.length) {
        const e = 0.5 / MPX, nw = x1 - x0 + 1, nh = z1 - z0 + 1, w = nw * CELL * MPX + 1, h = nh * CELL * MPX + 1;
        const img = await toImage(svgOf(x0 * CELL - e, z0 * CELL - e, nw * CELL + 2 * e, nh * CELL + 2 * e, w, h, `<rect x="${x0 * CELL - 9}" y="${z0 * CELL - 9}" width="${nw * CELL + 18}" height="${nh * CELL + 18}" fill="#000"/>` + todo.map(t => t[3]).join('')));
        if (!maskCv) maskCv = document.createElement('canvas'); if (maskCv.width < w || maskCv.height < h) { maskCv.width = Math.max(w, maskCv.width); maskCv.height = Math.max(h, maskCv.height); }
        const x = maskCv.getContext('2d', { willReadFrequently: true }); x.clearRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
        for (const [r, c, key, src] of todo) tiles.set(key, trace(src, x.getImageData((c - x0) * CELL * MPX, (r - z0) * CELL * MPX, TP, TP).data, r, c, k));
      }
      if (changed) { kerbMesh(k); chunks.forEach(q => { if (q !== k && q.kerb && Math.abs(q.r - k.r) + Math.abs(q.c - k.c) === CH) kerbMesh(q); }); routesStale = kerbsNew = true; }       // (whether a kerb is needed at the edge depends on the next tile)
    }
    function trace(src, D, r, c, k) {
      const F = new Uint8Array(TW * TW), q = { src, F, P: [], U: [], I: [], W: [] }, ox = c * CELL, oz = r * CELL; let any = false;
      for (let j = 0; j < TP; j++) { const b = clamp(j, 1, TP - 2); for (let i = 0; i < TP; i++) { const v = D[(b * TP + clamp(i, 1, TP - 2)) * 4]; F[(j + 1) * TW + i + 1] = v; if (v > 127) any = true; } }        // (the points on the very edge are half the next tile's: the ones beside them instead)
      if (!any) return q;
      const loops = outlines(F, TW, TW).map(l => thin(l.map(([a, b]) => [clamp((a - 1) / MPX, 0, CELL), clamp((b - 1) / MPX, 0, CELL)]), 0.07)).filter(l => l.length > 2 && Math.abs(area(l)) > 1.5);
      const outer = loops.filter(l => area(l) < 0).map(l => ({ l, holes: [], A: -area(l) }));
      loops.filter(l => area(l) > 0).forEach(l => { const o = outer.filter(p => inside(l[0], p.l) && p.A > area(l)).sort((a, b) => a.A - b.A)[0]; if (o) o.holes.push(l); });
      outer.forEach(({ l, holes }) => {
        const all = [l, ...holes].flat(), b = q.P.length / 3, V = p => p.map(p => new THREE.Vector2(p[0], p[1]));
        all.forEach(p => { q.P.push(ox + p[0], KERB, oz + p[1]); q.U.push((ox + p[0] - k.c * CELL) / (k.nc * CELL), 1 - (oz + p[1] - k.r * CELL) / (k.nr * CELL)); });
        THREE.ShapeUtils.triangulateShape(V(l), holes.map(V)).forEach(([p, s, t]) => { const A = all[p], B = all[s], C = all[t], up = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]) > 0; q.I.push(b + p, b + (up ? s : t), b + (up ? t : s)); });
        const side = v => v < 0.02 ? -1 : v > CELL - 0.02 ? 1 : 0;
        [l, ...holes].forEach(p => p.forEach((a, i) => { const n = p[(i + 1) % p.length], ex = side(a[0]) && side(a[0]) === side(n[0]) ? side(a[0]) : 0, ez = side(a[1]) && side(a[1]) === side(n[1]) ? side(a[1]) : 0; q.W.push([ox + a[0], oz + a[1], ox + n[0], oz + n[1], ex, ez]); }));
      });
      return q;
    }
    function kerbMesh(k) {                                   // the sidewalks of one square of ground, from its tiles'
      if (k.kerb) { k.kerb.forEach(m => { m.parent && m.parent.remove(m); m.geometry.dispose(); }); k.kerb = null; }
      const P = [], U = [], I = [], W = [], wall = (a, b, c, d) => W.push([[a, 0, b], [c, 0, d], [c, KERB, d], [a, KERB, b]]);
      for (let r = k.r; r < k.r + k.nr; r++) for (let c = k.c; c < k.c + k.nc; c++) {
        const q = tiles.get(r * 1000 + c); if (!q || !q.I.length) continue; const b = P.length / 3;
        for (const v of q.P) P.push(v); for (const v of q.U) U.push(v); for (const v of q.I) I.push(v + b);
        for (const [ax, az, bx, bz, ex, ez] of q.W) {
          if (!ex && !ez) { wall(ax, az, bx, bz); continue; }
          const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 3)), dx = (bx - ax) / n, dz = (bz - az) / n; let from = -1;        // along the tile's edge: only where the next tile has no sidewalk
          for (let i = 0; i <= n; i++) { const open = i < n && !onKerb(ax + dx * (i + 0.5) + ex * 0.8, az + dz * (i + 0.5) + ez * 0.8); if (open && from < 0) from = i; if (!open && from >= 0) { wall(ax + dx * from, az + dz * from, ax + dx * i, az + dz * i); from = -1; } }
        }
      }
      if (!P.length || !k.mesh.parent) return;
      const g = new THREE.BufferGeometry(), N = new Float32Array(P.length); for (let i = 1; i < N.length; i += 3) N[i] = 1;
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
      k.kerb = [new THREE.Mesh(g, k.mat)]; if (W.length) k.kerb.push(new THREE.Mesh(quadGeo(W), MAT.kerb)); k.kerb.forEach(m => { m.receiveShadow = true; k.mesh.parent.add(m); });
    }
    /* is (x, z) on a sidewalk? 1, or 0 */
    function onKerb(x, z) {
      const r = Math.floor(z / CELL), c = Math.floor(x / CELL), s = strips[r + ',' + c];
      if (s) { const v = Math.abs(s.ew ? z - (r + 0.5) * CELL : x - (c + 0.5) * CELL); return v > ARM_W / 2 && v < HALF ? 1 : 0; }
      const q = inGrid(r, c) && tiles.get(r * 1000 + c); return q && q.F[(Math.round((z - r * CELL) * MPX) + 1) * TW + Math.round((x - c * CELL) * MPX) + 1] > 127 ? 1 : 0;
    }
    /* how high what stands at (x, z) stands: the way there, and the kerb (a little rounded, for the wheels) */
    /* 🏊 swimming: where the water is deeper than a person can stand in (more than SWIM_DEEP under its surface) → { y: the
       surface }, or null */
    const SWIM_DEEP = 3.2;
    function swimAt(x, z) { if (x < 0 || z < 0 || x >= COLS * CELL || z >= ROWS * CELL) return null; const g = groundAt(x, z); return g < -RIVER_DROP - SWIM_DEEP ? { y: -RIVER_DROP + hAt(x, z) - 0.2 + waveAt(x, z) } : null; }      // (a swimmer rides the swell all the way)
    HouseCity.swimAt = (x, y) => !!(HouseCity.view3d && swimAt(x, y));
    function surf(x, z, hx, hz, who, under) { return flatSurf(x, z, hx, hz, who, under) + hAt(x, z); }
    function flatSurf(x, z, hx, hz, who, under) {
      const y = liftAt(x, z, hx, hz, who, under);
      if (!under && y === 0) { const st = inStairs(x, z); if (st != null) return st; }      // 🚇 down a station's stairs
      if (under) { const b = boreAt(x, z); if (b) return y + (Math.abs((b.ew ? z : x) - b.mid) > ARM_W / 2 ? KERB : 0); }
      if (!under && y === 0 && !lifts[Math.floor(z / CELL) + ',' + Math.floor(x / CELL)]) { const g = groundAt(x, z); if (g < 0) return g; }      // on a river's bank: down its slope
      if (Math.abs(y) > 0.4 && !strips[Math.floor(z / CELL) + ',' + Math.floor(x / CELL)]) return y;        // up on a deck with no sidewalk
      return y + KERB * (onKerb(x - hx, z - hz) + onKerb(x, z) + onKerb(x + hx, z + hz)) / 3;
    }

    /* ═══════════════ what stands on the map ═══════════════ */
    const lam = c => new THREE.MeshLambertMaterial({ color: c });
    const MAT = { kerb: lam('#d3d0c8'), water: lam('#5b9bd5'), concrete: lam('#a9a59a'), apron: lam('#a9a59a'), portal: lam('#8f8b80'), seam: lam('#7f7b71'), soffit: lam('#b3afa4'), beam: lam('#98948a'), pad: lam('#a8a396'), lamp: shines(new THREE.MeshBasicMaterial({ color: 0xffe9ae, side: THREE.DoubleSide })), dark: lam('#5f5b52'), road: lam('#6b6f76'), walk: lam('#b8b5ad'), black: new THREE.MeshBasicMaterial({ color: 0x0b0c0e }), grass: lam('#7fbb60'),
      wood: lam('#5c4626'), rail: lam('#5d6d7e'), pole: lam('#5f6b75'), head: lam('#1d1f22'), white: lam('#ffffff'), shut: lam('#4b4e54'), red: lam('#c62828'), blob: new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.2, depthWrite: false }) };
    let fixed = null, emojis = [], pins = [], sig = '', font = false;
    const emojiCache = {};
    const add = (g, geo, mat, x, y, z, cast) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = !!cast; m.receiveShadow = true; g.add(m); return m; };
    function quadGeo(list) {       // [[a, b, c, d], …], each corner [x, y, z] (and [u, v] after it)
      const p = [], uv = [], idx = [];
      list.forEach(q => { const i = p.length / 3; q.forEach(v => { p.push(v[0], v[1], v[2]); uv.push(v[3] || 0, v[4] || 0); }); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    }
    for (const k of ['kerb', 'soffit', 'beam', 'apron', 'portal', 'seam', 'concrete', 'dark', 'wood', 'rail', 'walk']) MAT[k].side = THREE.DoubleSide;

    /* the two sidewalks of a straight tile that goes up or down; from, to: along it */
    function stripMesh(r, c, ew, h, lift, from, to) {
      const k = chunkAt(r, c), cx = (c + 0.5) * CELL, cz = (r + 0.5) * CELL, top = [], side = [], A = from == null ? -30 : from, B = to == null ? 30 : to, N = Math.max(2, Math.round((B - A) / 3));
      const P = (t, v, y) => { const x = cx + (ew ? t : v), z = cz + (ew ? v : t); return [x, y, z, (x - k.c * CELL) / (k.nc * CELL), 1 - (z - k.r * CELL) / (k.nr * CELL)]; }, face = q => ew ? q : q.slice().reverse();
      for (let i = 0; i < N; i++) {
        const t0 = A + (B - A) * i / N, t1 = A + (B - A) * (i + 1) / N, y0 = h(t0) + lift, y1 = h(t1) + lift;
        [-1, 1].forEach(s => {
          const a = Math.max(s * ARM_W / 2, s * HALF), b = Math.min(s * ARM_W / 2, s * HALF), e = s * ARM_W / 2;
          top.push(face([P(t0, a, y0 + KERB), P(t1, a, y1 + KERB), P(t1, b, y1 + KERB), P(t0, b, y0 + KERB)]));
          side.push([P(t0, e, y0 - 0.1), P(t1, e, y1 - 0.1), P(t1, e, y1 + KERB), P(t0, e, y0 + KERB)]);
        });
      }
      add(fixed, quadGeo(top), k.mat); add(fixed, quadGeo(side), MAT.kerb);
    }

    function deckMeshes(r, c, l) {
      const k = chunkAt(r, c), cx = (c + 0.5) * CELL, cz = (r + 0.5) * CELL, own = l.cls === 'foot' || (l.cls === 'over' && !!l.main);
      let mat = k.mat;
      if (own) {                                           // its own painting: the deck without the ground under it
        if (!k.deckMat) { const cv = document.createElement('canvas'); cv.width = k.cv.width; cv.height = k.cv.height; k.deckMat = new THREE.MeshLambertMaterial({ map: texture(cv) }); k.dirty = true; }
        mat = k.deckMat;
      }
      const P = (t, s, y) => { const x = cx + (l.ew ? t : s), z = cz + (l.ew ? s : t); return [x, y, z, (x - k.c * CELL) / (k.nc * CELL), 1 - (z - k.r * CELL) / (k.nr * CELL)]; };
      const top = [], side = [], rail = [], w = l.w, N = 20, flip = !l.ew;
      const face = q => flip ? q.slice().reverse() : q;
      if (l.cls === 'over') { overMeshes(l, P, face, mat); return; }
      const rh = l.cls === 'foot' ? 2.6 : 1.7, overWater = !!l.main && waterTile(r, c);
      const ends = l.ew ? [[r, c - 1], [r, c + 1]] : [[r - 1, c], [r + 1, c]], reach = ends.map(e => overWater && carriesWater(...e) ? 30 : RIVER_ARM_W / 2);       // the water under it, each way
      const low = (t, s) => { const q = P(t, s, 0); return overWater ? groundAt(q[0], q[2]) - 0.2 : 0; };
      for (let i = 0; i < N; i++) {
        const t0 = -30 + 60 * i / N, t1 = t0 + 60 / N, y0 = l.h(t0), y1 = l.h(t1); if (y0 < 0.05 && y1 < 0.05 && !overWater) continue;
        top.push(face([P(t0, w, y0 + 0.14), P(t1, w, y1 + 0.14), P(t1, -w, y1 + 0.14), P(t0, -w, y0 + 0.14)]));
        const tm = (t0 + t1) / 2, open = overWater && Math.abs(tm) < reach[tm < 0 ? 0 : 1] || l.main && !overWater && Math.abs(tm) < l.main.flat + 4 || l.main && (tm < 0 ? l.open[0] : l.open[1]) === 30;
        const b0 = y0 - 1.5, b1 = y1 - 1.5;
        [-1, 1].forEach(s => { const b0 = open ? y0 - 1.5 : Math.min(y0, low(t0, s * w)), b1 = open ? y1 - 1.5 : Math.min(y1, low(t1, s * w)); side.push([P(t0, s * w, b0), P(t1, s * w, b1), P(t1, s * w, y1 + 0.14), P(t0, s * w, y0 + 0.14)]);
          const a = w - (l.cls === 'bridge' ? 1.2 : 0.45); rail.push([P(t0, s * a, y0), P(t1, s * a, y1), P(t1, s * a, y1 + rh), P(t0, s * a, y0 + rh)], [P(t0, s * a, y0 + rh), P(t1, s * a, y1 + rh), P(t1, s * w, y1 + rh), P(t0, s * w, y0 + rh)], [P(t0, s * w, y0), P(t1, s * w, y1), P(t1, s * w, y1 + rh), P(t0, s * w, y0 + rh)]); });
        if (open) side.push([P(t0, w, b0), P(t1, w, b1), P(t1, -w, b1), P(t0, -w, b0)]);
      }
      if (!top.length) return;
      add(fixed, quadGeo(top), mat, 0, 0, 0, true); add(fixed, quadGeo(side), MAT.concrete, 0, 0, 0, true);
      add(fixed, quadGeo(rail), l.cls === 'foot' ? MAT.rail : MAT.wood, 0, 0, 0, true);
      if (strips[r + ',' + c] && !(sinks[r + ',' + c])) stripMesh(r, c, l.ew, l.h, 0.14);
      const b = l.main; if (!b) return;
      if (overWater) add(fixed, quadGeo([-1, 1].filter((s, i) => reach[i] < 30).map(s => { const t = s * RIVER_ARM_W / 2, y = l.h(t); return [P(t, w, -RIVER_DROP - 0.2), P(t, -w, -RIVER_DROP - 0.2), P(t, -w, y), P(t, w, y)]; })), MAT.concrete, 0, 0, 0, true);
      if (overWater) ends.forEach((e, i) => {                // between two spans: a pier, standing in the water
        const n = bridgeKind(...e); if (!n || n.ew !== b.ew || !n.t.includes('bridge')) return;
        const box = (wide, y0, y1) => { const q = P((i ? 1 : -1) * 28, 0, 0), m = new THREE.BoxGeometry(l.ew ? 4 : wide, y1 - y0, l.ew ? wide : 4); add(fixed, m, MAT.concrete, q[0], (y0 + y1) / 2, q[2], true); };
        const q0 = P((i ? 1 : -1) * 28, 0, 0), foot = groundAt(q0[0], q0[2]) - 1; box(w * 2 + 12.4, foot, -RIVER_DROP + 1.2); box(w * 2 - 1, -RIVER_DROP, b.H - 1.2);
      });
      if (b.t === 'foot' && b.w > 6) add(fixed, new THREE.BoxGeometry(2.4, b.H - 1.5, 2.4), MAT.concrete, cx, (b.H - 1.5) / 2, cz, true);
    }

    /* One square of an overpass: the deck, and under it what carries it: a slab on six beams, cross beams between
       them, and a row of columns every half square. Where it has come down too low to stand under, a solid
       ramp between walls. P(t along, s across, y): see deckMeshes */
    const BEAMS = [-24, -14.4, -4.8, 4.8, 14.4, 24], SLAB = 1, BEAM = 2.2, LOW = 6.2;
    function overMeshes(l, P, face, mat) {
      const top = [], conc = [], soffit = [], beam = [], rail = [], pad = [], lamp = [], w = l.w, N = 20, st = 60 / N, up = t => l.h(t) > LOW, h = l.h;
      for (let i = 0; i < N; i++) {
        const t0 = -30 + st * i, t1 = t0 + st, y0 = h(t0), y1 = h(t1), tm = (t0 + t1) / 2; if (y0 < 0.05 && y1 < 0.05) continue;
        const across = (s0, s1, d, to) => to.push([P(t0, s1, y0 - d), P(t1, s1, y1 - d), P(t1, s0, y1 - d), P(t0, s0, y0 - d)]), along = (s, d0, d1, to) => to.push([P(t0, s, y0 - d1), P(t1, s, y1 - d1), P(t1, s, y1 - d0), P(t0, s, y0 - d0)]);
        top.push(face([P(t0, w, y0 + 0.14), P(t1, w, y1 + 0.14), P(t1, -w, y1 + 0.14), P(t0, -w, y0 + 0.14)]));
        const open = up(tm);
        [-1, 1].forEach(s => {
          const a = w - 0.45; along(s * a, -1.7, 0, rail); across(s * a, s * w, -1.7, rail); along(s * w, -1.7, 0, rail);                       // the parapet
          if (open) { along(s * w, -0.14, 1.7, conc); across(s * w, s * (w - 0.7), 1.7, conc); along(s * (w - 0.7), SLAB, 1.7, conc); }            // the edge of the slab
          else conc.push([P(t0, s * w, 0), P(t1, s * w, 0), P(t1, s * w, y1 + 0.14), P(t0, s * w, y0 + 0.14)]);
        });
        if (!open !== !up(tm - st)) { const b = Math.max(0.3, y0 - (open ? SLAB : 0)); conc.push([P(t0, -w, 0), P(t0, w, 0), P(t0, w, b), P(t0, -w, b)]); }            // the wall at the end of the ramp
        if (!open) continue;
        across(-w + 0.7, w - 0.7, SLAB, soffit);
        BEAMS.forEach(s => { along(s - 0.55, SLAB, BEAM, beam); along(s + 0.55, SLAB, BEAM, beam); across(s - 0.85, s + 0.85, BEAM, beam); });
        if (i % 4 === 2) beam.push([P(t0, -24, y0 - SLAB), P(t0, 24, y0 - SLAB), P(t0, 24, y0 - BEAM + 0.3), P(t0, -24, y0 - BEAM + 0.3)]);
        if (!l.main) pad.push(face([P(t0, w, 0.1), P(t1, w, 0.1), P(t1, -w, 0.1), P(t0, -w, 0.1)]));                                          // (the flat map has the highway painted here)
      }
      if (!top.length) return;
      add(fixed, quadGeo(top), mat, 0, 0, 0, true); add(fixed, quadGeo(conc), MAT.concrete, 0, 0, 0, true); add(fixed, quadGeo(rail), MAT.concrete, 0, 0, 0, true);
      if (soffit.length) { add(fixed, quadGeo(soffit), MAT.soffit); add(fixed, quadGeo(beam), MAT.beam); }
      if (pad.length) add(fixed, quadGeo(pad), MAT.pad);
      /* the columns: on both sides of the road underneath, and then every half square */
      (l.main ? [-21.6, 21.6] : [-15, 15]).forEach(t => {
        if (!up(t - 2) || !up(t + 2)) return; const y = Math.min(h(t - 1.6), h(t + 1.6)) - BEAM, q = P(t, 0, 0);
        add(fixed, new THREE.BoxGeometry(l.ew ? 3.2 : 51, 1.5, l.ew ? 51 : 3.2), MAT.concrete, q[0], y - 0.75, q[2], true);
        [-20, -7, 7, 20].forEach(s => { const p = P(t, s, 0); add(fixed, new THREE.CylinderGeometry(1.25, 1.25, y - 1.4, 14), MAT.concrete, p[0], (y - 1.4) / 2, p[2], true); add(fixed, new THREE.BoxGeometry(3.6, 0.5, 3.6), MAT.beam, p[0], 0.25, p[2]); });
      });
      if (l.main) { const y = h(0) - SLAB - 0.04; [-6.4, 6.4].forEach(t => [-9.6, 9.6].forEach(s => lamp.push([P(t - 0.5, s - 1.8, y), P(t + 0.5, s - 1.8, y), P(t + 0.5, s + 1.8, y), P(t - 0.5, s + 1.8, y)]))); add(fixed, quadGeo(lamp), MAT.lamp); }      // lights for the road below
    }

    /* a ferry's pier: the painted one, level with the land, on posts over the water */
    function docks() {
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c].kind === 'river') {
        const on = riverNeighbors(r, c); extendWaterToGridEdges(r, c, on); const k = chunkAt(r, c);
        for (const d of ['N', 'S', 'E', 'W']) {
          const [dr, dc] = DIRVEC[d], q = [r + dr, c + dc]; if (!inGrid(...q) || !isFerryTerminal(grid[q[0]][q[1]])) continue;
          const cx = (c + 0.5) * CELL, cz = (r + 0.5) * CELL, at = (t, s, y) => { const x = cx + dc * (30 - t) + dr * s, z = cz + dr * (30 - t) + dc * s; return [x, y, z, (x - k.c * CELL) / (k.nc * CELL), 1 - (z - k.r * CELL) / (k.nr * CELL)]; };
          let bank = CELL / 2; for (let t = 0; t <= CELL; t++) { const p = at(t, 0, 0); if (riverWaterAt(r, c, on, p[0], p[2])) { bank = t; break; } }
          const L = Math.min(CELL - 4, Math.max(CELL * 0.3, bank + CELL * 0.22)), w = PIER_W / 2, A = at(0, -w, 0.12), B = at(L, -w, 0.12), C = at(L, w, 0.12), D = at(0, w, 0.12);
          const up = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) > 0; add(fixed, quadGeo([up ? [A, B, C, D] : [D, C, B, A]]), k.mat, 0, 0, 0, true);
          add(fixed, quadGeo([[A, B], [B, C], [C, D]].map(([a, b]) => [a, b, [b[0], -1.3, b[2]], [a[0], -1.3, a[2]]])), MAT.wood, 0, 0, 0, true);
          [[L - 1.2, -w + 1.2], [L - 1.2, w - 1.2], [bank + 1, -w + 1.2], [bank + 1, w - 1.2]].forEach(([t, s]) => { const p = at(t, s, 0); add(fixed, new THREE.CylinderGeometry(0.8, 0.8, (t > bank + 2 ? 1.6 : 0) - groundAt(p[0], p[2]) + 1, 8), MAT.wood, p[0], ((t > bank + 2 ? 1.6 : 0) + groundAt(p[0], p[2]) - 1) / 2, p[2], true); });
        }
      }
    }

    /* ═══════════════ the names ═══════════════
       Each street name and label is its own strip, laid along the ground (and over a bridge). To
       read the right way up from where the camera is, a strip only swaps its picture's corners:
       nothing is painted again. */
    const namePics = new Map(), namesG = new THREE.Group(); scene.add(namesG);
    let names = [];
    function namePic(text, fill, halo) {
      const key = text + '|' + fill + '|' + halo; let q = namePics.get(key); if (q) return q;
      const S = 8, px = CELL * 0.32 * S, f = `700 ${px}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif`, cv = document.createElement('canvas'); let x = cv.getContext('2d'); x.font = f;
      cv.width = Math.ceil(x.measureText(text).width + 6 * S); cv.height = Math.ceil(CELL * 0.48 * S); x = cv.getContext('2d');
      x.font = f; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 3 * S; x.strokeStyle = halo; x.fillStyle = fill; x.strokeText(text, cv.width / 2, cv.height / 2); x.fillText(text, cv.width / 2, cv.height / 2);
      q = { W: cv.width / S, H: cv.height / S, mat: shines(new THREE.MeshBasicMaterial({ map: texture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), 0.3) };
      namePics.set(key, q); return q;
    }
    function layNames() {
      const old = new Map(names.map(q => [q.key, q])); names = []; const used = new Set();                // (one that is as it was stays)
      activeLabels.forEach(l => {
        const e = l.group.querySelector('text'), text = e && e.textContent; if (!text || !l.group.isConnected) return;
        const m0 = /rotate\((-?[\d.]+)/.exec(attr(e, 'transform') || ''), v = !!m0 && Math.abs(Math.sin(m0[1] * Math.PI / 180)) > 0.7, hx = v ? 0 : 1, hz = v ? -1 : 0;       // along the name
        const q = namePic(text, attr(e, 'fill') || '#1a1a1a', attr(e, 'stroke') || '#ffffff'), x = +attr(e, 'x'), z = +attr(e, 'y'), n = Math.max(2, Math.ceil(q.W / 4)), P = [], I = []; used.add(q);
        const key = [text, v, x, z, attr(e, 'fill'), attr(e, 'stroke'), built].join('|'), was = old.get(key); if (was) { old.delete(key); names.push(was); return; }
        for (let i = 0; i <= n; i++) {
          const a = (i / n - 0.5) * q.W, px = x + hx * a, pz = z + hz * a, y = (liftAt(px, pz, hx, hz, 'car') || Math.max(-RIVER_DROP, groundAt(px, pz))) + 0.3;
          for (const s of [-0.5, 0.5]) P.push(px - hz * s * q.H, y, pz + hx * s * q.H);                                     // the top of the letters, then the foot
          if (i) { const b = i * 2; I.push(b - 2, b - 1, b, b, b - 1, b + 1); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((n + 1) * 4), 2)); g.setIndex(I);
        const m = new THREE.Mesh(g, q.mat); m.renderOrder = 2; namesG.add(m); names.push({ key, m, g, n, hx, hz, flip: null });
      });
      old.forEach(q => { namesG.remove(q.m); q.g.dispose(); });
      for (const [k, q] of namePics) if (!used.has(q) && namePics.size > 80) { q.mat.map.dispose(); q.mat.dispose(); namePics.delete(k); }
    }
    /* ═══════════════ the routes ═══════════════
       The lines and arrows of the 🧭 Path tool (and a game's GPS), as ribbons on the ground. */
    const routesG = new THREE.Group(); scene.add(routesG); const routeMat = {};
    const inkOf = c => routeMat[c] || (routeMat[c] = shines(new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), 0.15));
    let routeSig = '', built = 0, kerbsNew = false;                            // built: goes up each time the land, the bridges or the tunnels change
    function layRoutes() {
      const L0 = byId('pathLayer'); let sg = L0 && L0.firstChild ? L0.innerHTML + built : ''; const marked = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c].kind === 'building') { const h = cellHit(r, c), col = h && attr(h, 'stroke'); if (col && /^#/.test(col)) { marked.push([r, c, col]); sg += r + ',' + c + col; } }
      if (sg === routeSig && (!sg || !kerbsNew)) return; kerbsNew = false; routeSig = sg;
      routesG.children.forEach(m => m.geometry.dispose()); routesG.clear(); const Q = {}, inks = {};
      const high = (x, z, hx, hz) => { const s = strips[Math.floor(z / CELL) + ',' + Math.floor(x / CELL)]; return (liftAt(x, z, hx, hz, 'car') || (waterTile(Math.floor(z / CELL), Math.floor(x / CELL)) ? Math.max(-RIVER_DROP, groundAt(x, z)) : 0)) + (s && Math.abs(s.ew ? hz : hx) < 0.5 ? 0.2 : 0.2 + KERB * onKerb(x, z)) + 0.15; };
      const ribbon = (pts, w, col, dash) => {
        let s = 0; const on = dash && dash[0], per = dash && dash[0] + dash[1], q = Q[col] = Q[col] || [];
        for (let i = 1; i < pts.length; i++) {
          const [x0, z0] = pts[i - 1], [x1, z1] = pts[i], l = Math.hypot(x1 - x0, z1 - z0); if (l < 1e-6) continue;
          const ux = (x1 - x0) / l, uz = (z1 - z0) / l, nx = -uz * w / 2, nz = ux * w / 2, n = Math.ceil(l / 2);
          for (let k = 0; k < n; k++) {
            const a = l * k / n, b = l * (k + 1) / n + (i < pts.length - 1 || k < n - 1 ? 0.25 : 0); if (dash && (s + (a + b) / 2) % per > on) continue;
            const ax = x0 + ux * a, az = z0 + uz * a, bx = x0 + ux * b, bz = z0 + uz * b, ya = high(ax, az, ux, uz), yb = high(bx, bz, ux, uz);
            q.push([[ax - nx, ya, az - nz], [bx - nx, yb, bz - nz], [bx + nx, yb, bz + nz], [ax + nx, ya, az + nz]]);
          }
          s += l;
        }
      };
      const L = byId('pathLayer');
      if (L) L.querySelectorAll('line, path, polygon, polyline').forEach(e => {
        const col = attr(e, 'stroke') && attr(e, 'stroke') !== 'none' ? attr(e, 'stroke') : attr(e, 'fill'), dash = (attr(e, 'stroke-dasharray') || '').split(/[ ,]+/).map(Number).filter(v => v > 0);
        if (e.tagName === 'polygon') {                                                    // an arrow
          const p = (attr(e, 'points') || '').trim().split(/[ ,]+/).map(Number); if (p.length < 6) return; const x = (p[0] + p[2] + p[4]) / 3, z = (p[1] + p[3] + p[5]) / 3, l = Math.hypot(p[0] - x, p[1] - z) || 1, y = high(x, z, (p[0] - x) / l, (p[1] - z) / l) + 0.06;
          (Q[col] = Q[col] || []).push([[p[0], y, p[1]], [p[2], y, p[3]], [p[4], y, p[5]], [p[4], y, p[5]]]); return;
        }
        let T = 0; try { T = e.getTotalLength(); } catch (_) { return; }
        const n = e.tagName === 'line' ? 1 : Math.max(2, Math.ceil(T / 2.5)), pts = []; for (let i = 0; i <= n; i++) { const p = e.getPointAtLength(T * i / n); pts.push([p.x, p.y]); }
        ribbon(pts, +(attr(e, 'stroke-width') || 4), col, dash.length > 1 ? dash : null);
      });
      marked.forEach(([r, c, col]) => {                                                   // a place at the end of a route, outlined in its colour
        const a = c * CELL + 4, b = r * CELL + 4, e = CELL - 8; ribbon([[a, b], [a + e, b], [a + e, b + e], [a, b + e], [a, b]], 2.6, col);
      });
      for (const col in Q) { const m = new THREE.Mesh(quadGeo(Q[col]), inkOf(col)); m.renderOrder = 1; routesG.add(m); }
    }
    /* a game's marks: the names under the places (#nameLayer), a ring round where to go, 🚩 where the leg starts */
    const marksG = new THREE.Group(); scene.add(marksG); let signs = [], rings = [], flags = [];
    function putMarks() {
      marksG.traverse(m => { if (m.geometry && !m.isSprite && !m.userData.keep) m.geometry.dispose(); if (m.isSprite) m.material.dispose(); }); marksG.clear(); signs = []; rings = []; flags = [];
      const N = byId('nameLayer');
      if (N) N.querySelectorAll('text').forEach(e => { const q = namePic(e.textContent, '#1a1a1a', '#ffffff'), m = new THREE.Sprite(new THREE.SpriteMaterial({ map: q.mat.map, depthWrite: false })), k = 0.78; m.scale.set(q.W * k, q.H * k, 1); m.renderOrder = 5; marksG.add(m); signs.push({ m, x: +attr(e, 'x'), z: (Math.floor(+attr(e, 'y') / CELL) + 0.5) * CELL }); });
      svg.querySelectorAll('.dest-ring').forEach(e => { const m = new THREE.Mesh(new THREE.TorusGeometry(+attr(e, 'r') || 28, 1.5, 10, 56).rotateX(Math.PI / 2), shines(new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true }))); m.position.set(+attr(e, 'cx'), 2, +attr(e, 'cy')); marksG.add(m); rings.push(m); });
      svg.querySelectorAll('.leg-start').forEach(e => { const E = emoji(e.textContent), m = new THREE.Mesh(E.geo, E.mat); m.userData.keep = true; m.scale.setScalar(0.5); m.position.set(+attr(e, 'x'), 0.5, +attr(e, 'y')); marksG.add(m); flags.push(m); });
    }
    function turnMarks(now) {
      const s = Math.sin(cur.yaw), c = Math.cos(cur.yaw), show = !document.body.classList.contains('names-off');
      signs.forEach(q => { q.m.visible = show; q.m.position.set(q.x + s * 17, 4.5, q.z + c * 17); });
      rings.forEach(m => { const k = (1 + Math.sin(now / 1400 * 2 * Math.PI)) / 2; m.material.opacity = 0.4 + 0.6 * k; m.scale.setScalar(1.1 - 0.1 * k); }); flags.forEach(m => { m.rotation.y = cur.yaw; });
    }

    function turnNames() {                                   // past a quarter turn, the other way up (a little late, so that it never flickers)
      const c = Math.cos(cur.yaw), s = Math.sin(cur.yaw);
      names.forEach(q => {
        const d = q.hx * c - q.hz * s, f = q.flip == null ? d < -0.01 : q.flip ? d < 0.09 : d < -0.09; if (f === q.flip) return;
        q.flip = f; const u = q.g.attributes.uv; for (let i = 0; i <= q.n; i++) { const a = f ? 1 - i / q.n : i / q.n; u.setXY(i * 2, a, f ? 0 : 1); u.setXY(i * 2 + 1, a, f ? 1 : 0); } u.needsUpdate = true;
      });
    }

    /* ═══════════════ the tunnels: what is built ═══════════════ */
    const xk = { v: 0, bore: null };                         // the tunnel that shows through the ground, and how much (0 to 1)
    const boreCol = { road: '#565a61', walk: '#98958d', kerb: '#b5b2a9', wall: '#8d897f', band: '#c9c3b2', line: '#e6e6e6', roadR: '#6b6f76', walkR: '#b8b5ad', kerbR: '#d3d0c8', wallR: '#a9a59a', roof: '#6d6a62', lamp: '#ffe08a', rim: '#d8d3c4' };
    const boreMat = {}, seeMat = {};
    for (const k in boreCol) {
      const glow = k === 'lamp', o = { color: boreCol[k], side: k === 'line' || k === 'rim' ? THREE.DoubleSide : THREE.FrontSide };
      boreMat[k] = glow ? new THREE.MeshBasicMaterial(o) : new THREE.MeshLambertMaterial(o); shines(boreMat[k], glow ? 0 : /R$/.test(k) ? 0.6 : 0.3); seeMat[k] = boreMat[k].clone(); seeMat[k].transparent = true;
    }
    function boreMeshes(b) {
      const A = ARM_W / 2, P = (u, v, y) => b.ew ? [u, y, b.mid + v] : [b.mid - v, y, u];      // v: to the right, looking the way u goes up
      /* a stretch from lo to hi: its floor, sidewalks and walls (top(u): how high the walls go) */
      const stretch = (Q, lo, hi, floor, top, R, out) => {
        const put = (k, ...q) => (Q[k] = Q[k] || []).push(q), N = Math.max(4, Math.round((hi - lo) / 5));
        for (let i = 0; i < N; i++) {
          const u0 = lo + (hi - lo) * i / N, u1 = lo + (hi - lo) * (i + 1) / N, y0 = floor(u0), y1 = floor(u1), h0 = top(u0), h1 = top(u1), flat = (k, v0, v1, a0, a1) => put(k, P(u0, v1, a0), P(u1, v1, a1), P(u1, v0, a1), P(u0, v0, a0));
          flat('road' + R, -A, A, y0, y1); flat('walk' + R, A, HALF, y0 + KERB, y1 + KERB); flat('walk' + R, -HALF, -A, y0 + KERB, y1 + KERB);
          [-1, 1].forEach(s => {
            const up = (k, v, a0, a1, c0, c1) => { const q = [P(u0, v, a0), P(u1, v, a1), P(u1, v, c1), P(u0, v, c0)]; put(k, ...(s < 0 ? q : q.reverse())); };      // facing in
            up('kerb' + R, s * A, y0, y1, y0 + KERB, y1 + KERB); if (R) { const q = [P(u0, s * HALF, y0 + KERB), P(u1, s * HALF, y1 + KERB), P(u1, s * out(u1), h1), P(u0, s * out(u0), h0)]; put('wallR', ...(s < 0 ? q : q.reverse())); } else up('wall', s * HALF, y0 + KERB, y1 + KERB, h0, h1); if (!R) up('band', s * (HALF - 0.05), y0 + 3.2, y1 + 3.2, y0 + 4.6, y1 + 4.6);
            if (R) { const a0 = out(u0), a1 = out(u1), q = [P(u0, s * (a0 + 1.2), h0 + 0.05), P(u1, s * (a1 + 1.2), h1 + 0.05), P(u1, s * a1, h1 + 0.05), P(u0, s * a0, h0 + 0.05)]; put('rim' + s, ...q); } else flat('rim' + s, s > 0 ? HALF : -HALF - 1.6, s > 0 ? HALF + 1.6 : -HALF, h0, h1);
          });
          if (!R) put('roof', P(u0, -HALF, h0), P(u1, -HALF, h1), P(u1, HALF, h1), P(u0, HALF, h0));
        }
        for (let u = Math.ceil(lo / 10) * 10; u < hi - 5; u += 10) put('line', P(u, 1, floor(u) + 0.06), P(u + 5, 1, floor(u + 5) + 0.06), P(u + 5, -1, floor(u + 5) + 0.06), P(u, -1, floor(u) + 0.06));
        if (!R) for (let u = lo + 8; u < hi - 4; u += 16) [-1, 1].forEach(s => { const y = floor(u) + 9.6, v = s * (HALF - 0.12), q = [P(u - 1.8, v, y), P(u + 1.8, v, y), P(u + 1.8, v, y + 0.9), P(u - 1.8, v, y + 0.9)]; put('lamp', ...(s < 0 ? q : q.reverse())); });
      };
      const Q = {}, S = {}; b.see = []; b.extra = [];
      if (!b.shut) { stretch(Q, b.lo, b.hi, b.floor, u => b.floor(u) + TUN_H, ''); Object.assign(S, Q); for (const k in S) S[k] = S[k].slice(); }
      b.ends.forEach(e => { const far = e.face + e.sg * (PORTAL_OFF + e.to), f = u => e.h((u - e.face) * e.sg - PORTAL_OFF); stretch(S, Math.min(e.face, far), Math.max(e.face, far), f, u => Math.max(0, f(u)), 'R', u => e.out((u - e.face) * e.sg - PORTAL_OFF)); });       // through the ground: the ramps too
      for (const k in Q) if (!/^rim/.test(k)) add(fixed, quadGeo(Q[k]), boreMat[k]).receiveShadow = false;
      for (const k in S) if (k !== 'roof') { const m = add(fixed, quadGeo(S[k]), seeMat[k.replace(/-?1$/, '')]); m.receiveShadow = false; m.layers.set(XRAY); m.visible = false; if (/^rim/.test(k)) m.userData.rim = +k.slice(3); b.see.push(m); }
    }
    /* the tunnel (or ramp) to show through the ground now: b, or none. v: how much */
    function seeBore(b) {
      if (b && xk.bore !== b) { seeNone(); xk.bore = b; xk.v = 0; b.extra.forEach(m => m.layers.enable(XRAY)); }
      xk.on = !!b;
    }
    function seeNone() { if (xk.bore) { xk.bore.see.forEach(m => { m.visible = false; }); xk.bore.extra.forEach(m => m.layers.disable(XRAY)); } xk.bore = null; }

    function cutting(r, c, sk) {                             // the walls of a ramp, and at its foot the portal
      const cx = (c + 0.5) * CELL, cz = (r + 0.5) * CELL, P = (t, v, y) => sk.ew ? [cx + t, y, cz + v] : [cx + v, y, cz + t], wall = [], cap = [], foot = [], rail = [], sg = sk.sg, E = sk.end.E;
      const end = sk.mouth ? -PORTAL_OFF : -30, ts = a => a * sg, N = 24, q = (u, w, y) => P(ts(u), w, y);
      /* the oblique concrete walls: from the edge of the sidewalk up and out to the land, widest at the portal (as on the flat map) */
      for (let i = 0; i < N; i++) {
        const a0 = end + (30 - end) * i / N, a1 = end + (30 - end) * (i + 1) / N, y0 = sk.h(ts(a0)), y1 = sk.h(ts(a1)), o0 = sk.out(ts(a0)), o1 = sk.out(ts(a1)); if (y0 > -0.03 && y1 > -0.03) continue;
        [-1, 1].forEach(s => {
          const c0 = Math.min(30, o0 + 1.2), c1 = Math.min(30, o1 + 1.2), l0 = c0 - 1.2, l1 = c1 - 1.2, hi = 0.22;
          wall.push([q(a0, s * HALF, y0), q(a1, s * HALF, y1), q(a1, s * o1, 0.02), q(a0, s * o0, 0.02)]);
          cap.push([q(a0, s * l0, hi), q(a1, s * l1, hi), q(a1, s * c1, hi), q(a0, s * c0, hi)], [q(a0, s * l0, -0.1), q(a1, s * l1, -0.1), q(a1, s * l1, hi), q(a0, s * l0, hi)], [q(a0, s * c0, 0), q(a1, s * c1, 0), q(a1, s * c1, hi), q(a0, s * c0, hi)]);      // its top edge, dark
          foot.push([q(a0, s * (HALF - 0.5), y0 + KERB + 0.04), q(a1, s * (HALF - 0.5), y1 + KERB + 0.04), q(a1, s * HALF, y1 + KERB + 0.04), q(a0, s * HALF, y0 + KERB + 0.04)]);
          if (Math.min(y0, y1) < -1.2) { const m0 = s * (c0 - 0.6), m1 = s * (c1 - 0.6); [[1.3, 1.55], [2.3, 2.6]].forEach(([b0, b1]) => rail.push([q(a0, m0, b0), q(a1, m1, b0), q(a1, m1, b1), q(a0, m0, b1)])); if (i % 3 === 0) rail.push([q(a0, m0 - 0.15, 0.2), q(a0, m0 + 0.15, 0.2), q(a0, m0 + 0.15, 2.6), q(a0, m0 - 0.15, 2.6)], [q(a0 - 0.15, m0, 0.2), q(a0 + 0.15, m0, 0.2), q(a0 + 0.15, m0, 2.6), q(a0 - 0.15, m0, 2.6)]); }
        });
      }
      if (wall.length) { add(fixed, quadGeo(wall), MAT.apron); add(fixed, quadGeo(cap), MAT.dark); add(fixed, quadGeo(foot), MAT.seam); }
      if (rail.length) add(fixed, quadGeo(rail), MAT.rail, 0, 0, 0, true);
      stripMesh(r, c, sk.ew, sk.h, 0, sk.mouth && sg > 0 ? -PORTAL_OFF : -30, sk.mouth && sg < 0 ? PORTAL_OFF : 30);
      if (!sk.mouth) return;
      const box = (a, v, y, da, dv, dy, m, cast) => { const p = P(ts(a), v, y); return add(fixed, new THREE.BoxGeometry(sk.ew ? da : dv, dy, sk.ew ? dv : da), m, p[0], p[1], p[2], cast); }, X = -PORTAL_OFF, roof = E + TUN_H;
      /* the portal: the wall at the end of the ramp, with the way in, and the concrete across the top of it, level with the land */
      add(fixed, quadGeo([-1, 1].map(s => [q(X, s * HALF, E), q(X, s * 30, 0), q(X, s * HALF, 0), q(X, s * HALF, 0)])), MAT.portal);
      add(fixed, quadGeo([[q(X, -HALF, roof + 1.4), q(X, HALF, roof + 1.4), q(X, HALF, 0), q(X, -HALF, 0)], [q(X, -30, 0.03), q(X, 30, 0.03), q(-30, 30, 0.03), q(-30, -30, 0.03)]]), MAT.portal);
      add(fixed, quadGeo([X - 0.1, -29].map(a => [q(a, -30, 0.1), q(a, 30, 0.1), q(a - 1.1 + (a > -29 ? 0 : 0.1), 30, 0.1), q(a - 1.1 + (a > -29 ? 0 : 0.1), -30, 0.1)])), MAT.dark);                                                  // its two dark lines
      box(X + 0.4, 0, roof + 0.7, 2.2, HALF * 2, 1.4, MAT.concrete, true);                              // the beam over the way in: its top is just below the land
      box(X + 0.4, 0, roof + 1.45, 2.6, HALF * 2, 0.14, MAT.dark);
      [-1, 1].forEach(s => box(X + 0.4, s * (HALF - 0.7), E + TUN_H / 2, 2.2, 1.4, TUN_H, MAT.concrete, true));
      if (sk.mouth.two) return;
      const n0 = fixed.children.length;
      /* no other end: walled up, a red and white barrier across the road, and a no-entry sign */
      box(X - 0.6, 0, E + TUN_H / 2, 1, HALF * 2 - 2, TUN_H, MAT.shut);
      const b = X + 5, W = ARM_W + 3, n = 8;
      for (let i = 0; i < n; i++) [3.1, 5.6].forEach((y, k) => box(b, -W / 2 + W * (i + 0.5) / n, E + y, 0.6, W / n, 1.7, (i + k) % 2 ? MAT.white : MAT.red, true));
      [-1, 1].forEach(s => { box(b, s * (W / 2 - 1.4), E + 3.2, 0.9, 0.7, 6.8, MAT.pole, true); box(b, s * (W / 2 - 1.4), E + 0.4, 4.4, 1.2, 0.8, MAT.pole, true); });
      const disc = (rad, d, m) => { const p = P(ts(X + d), 0, E + 9.4), q = add(fixed, new THREE.CylinderGeometry(rad, rad, 0.3, 28).rotateZ(Math.PI / 2), m, p[0], p[1], p[2]); if (!sk.ew) q.rotation.y = Math.PI / 2; };
      disc(2.7, 0.2, MAT.white); disc(2.4, 0.35, MAT.red); box(X + 0.6, 0, E + 9.4, 0.3, 3.4, 0.9, MAT.white);
      sk.end.bore.extra = fixed.children.slice(n0);
    }

    /* a place's emoji, cut out and standing on its tile */
    function emoji(ch) {
      if (emojiCache[ch]) return emojiCache[ch];
      const S = 320, cv = document.createElement('canvas'); cv.width = cv.height = S;
      const x = cv.getContext('2d', { willReadFrequently: true });
      x.font = '230px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, S / 2, S / 2 + 14);
      const D = x.getImageData(0, 0, S, S).data; let x0 = S, x1 = 0, y0 = S, y1 = 0;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) if (D[(j * S + i) * 4 + 3] > 90) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
      if (x1 <= x0) { x0 = y0 = 0; x1 = y1 = S; }
      const w = x1 - x0, h = y1 - y0, k = EMOJI_H / Math.max(w * 0.92, h), W = w * k, H = h * k;
      const geo = new THREE.PlaneGeometry(W, H).translate(0, H / 2, 0), uv = geo.attributes.uv;
      for (let i = 0; i < 4; i++) uv.setXY(i, (x0 + uv.getX(i) * w) / S, 1 - (y1 - uv.getY(i) * h) / S);
      const map = texture(cv);
      return (emojiCache[ch] = { geo, W, H, mat: shines(new THREE.MeshBasicMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide }), 0.55) });
    }
    const pinCol = { red: '#e02f2f', orange: '#fb8c00', yellow: '#fdd835', green: '#34a853', blue: '#1e88e5', purple: '#8e24aa' };
    const pinGeo = [new THREE.ConeGeometry(5.4, 15, 20).rotateX(Math.PI).translate(0, 7.5, 0), new THREE.SphereGeometry(6.6, 22, 16).translate(0, 17, 0), new THREE.SphereGeometry(2.7, 14, 10)];

    const standing = new Map(), placesG = new THREE.Group(); world.add(placesG);      // standing: 'r,c' → a place and its pin, as they stand
    function stand() {                                       // put up what stands on the map, where it has changed
      /* the bridges, tunnels, piers and the shape of the land */
      const water = dims + codesNear(0, 0, ROWS - 1, COLS - 1); if (water !== waterSig) {
        const now = water.slice(dims.length), was = waterSig && waterSig.startsWith(dims) ? waterSig.slice(dims.length) : ''; waterSig = water;
        if (was.length !== now.length) { waters = {}; shores = {}; shoresNear = {}; }
        else for (let i = 0; i < now.length; i++) if (now[i] !== was[i]) { const r = Math.floor(i / COLS), c = i % COLS; for (let a = r - 3; a <= r + 3; a++) for (let b = c - 3; b <= c + 3; b++) { const k = a + ',' + b; delete shoresNear[k]; if (Math.abs(a - r) < 2 && Math.abs(b - c) < 2) { delete waters[k]; delete shores[k]; } } }
      }
      findLifts();
      let s = water; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const L = lifts[r + ',' + c], d = mouthOf(r, c); if (L) s += r + ',' + c + L.map(l => l.id);
        if (d) { const [a, b] = DIRVEC[d], q = [r + a, c + b]; s += r + ',' + c + d + (straight(q[0], q[1], !!b) && grid[q[0]][q[1]].kind === 'road' && !bridgeKind(q[0] + a, q[1] + b) && !mouthOf(q[0] + a, q[1] + b)); }
        if (isFerryTerminal(grid[r][c])) s += r + ',' + c + 'F';
        const sw = subwayAt(r, c); if (sw) s += r + ',' + c + 'U' + sw.hole.join(',');          // (🚇 a hole in the ground)
      }
      if (s !== buildSig) {
        buildSig = s; built++;
        if (fixed) { seeNone(); world.remove(fixed); fixed.traverse(m => { if (m.geometry) m.geometry.dispose(); }); }
        fixed = new THREE.Group(); world.add(fixed);
        findTunnels(); terrain(); docks(); namesStale = routesStale = true;
        const was = strips; strips = {}; Object.keys(lifts).forEach(k => lifts[k].forEach(l => { const [r, c] = k.split(',').map(Number); if (l.cls === 'bridge' && Math.abs(l.w - HALF) < 0.1) strips[r + ',' + c] = l; })); Object.assign(strips, sinks);
        for (const k in Object.assign({}, was, strips)) if (!was[k] !== !strips[k]) { const [r, c] = k.split(',').map(Number); dirtyCell(r, c); }
        bores.forEach(boreMeshes); Object.values(sinks).forEach(k => { if (k.mouth && !k.mouth.two) boreMeshes(k.end.bore); }); Object.keys(sinks).forEach(k => { const [r, c] = k.split(',').map(Number); cutting(r, c, sinks[k]); });
        Object.keys(lifts).forEach(k => { const [r, c] = k.split(',').map(Number); lifts[k].forEach(l => deckMeshes(r, c, l)); });
      }
      putLamps();
      { const rs = buildSig + '|' + gridVer; if (rs !== railSig) { railSig = rs; buildRails(); } }                  // 🛤️
      /* the places and the pins */
      const seen = new Set(); let moved = false;
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const t = cellText(r, c), ch = t && t.textContent.trim(), p = grid[r][c].pin; if (!ch && !p) continue;
        const key = r + ',' + c, id = (ch || '') + '|' + (p || '') + font + (ch && houses ? houseSig(r, c) : ''), now = standing.get(key); seen.add(key); if (now && now.id === id) continue;
        if (now) takeDown(now); moved = true;
        const G = new THREE.Group(), o = { id, G, emoji: null, pin: null }, x = (c + 0.5) * CELL, z = (r + 0.5) * CELL; let top = 4; placesG.add(G); standing.set(key, o);
        if (ch) {
          const B = houses ? building(r, c, ch) : null, k = B ? 0.5 : 1;          // (with a building: the emoji floats over its roof, smaller)
          const E = emoji(ch), g = new THREE.Group(); g.position.set(x, B ? B.top + 3 : 0.3, z); g.scale.setScalar(k); G.add(g);
          if (B) G.add(B.obj);
          const m = add(g, E.geo, E.mat, 0, 0.1, 0); m.userData = { r, c, W: E.W, H: E.H, over: !!B }; m.receiveShadow = false; o.emoji = m; if (B) m.visible = iconsOn;
          const b = add(G, blobGeo, MAT.blob, x, 0.32, z); b.scale.set(E.W * 0.44, 1, 7.5); b.receiveShadow = false; b.visible = !B; m.userData.blob = b; top = (B ? B.top + 3 : 0) + E.H * k + 2;
        }
        if (p) {
          const g = new THREE.Group(); g.position.set(x, top, z); g.userData = { r, c, top }; G.add(g); const m = pinMat[p] || (pinMat[p] = lam(pinCol[p] || pinCol.red));
          [0, 1].forEach(i => add(g, pinGeo[i], m, 0, 0, 0, true)); [1, -1].forEach(s => add(g, pinGeo[2], MAT.white, 0, 17, s * 4.9)); o.pin = g;
        }
      }
      for (const [key, o] of standing) if (!seen.has(key)) { takeDown(o); standing.delete(key); moved = true; }
      if (moved) { emojis = []; pins = []; standing.forEach(o => { if (o.emoji) emojis.push(o.emoji); if (o.pin) pins.push(o.pin); }); }
    }
    /* ═══════════════ the places as buildings (EXPERIMENTAL: house-places-three.js, with house-engine.js) ═══════════════
       A place is a House Builder house: its size the one that fits the space the parking leaves, its front to a road. */
    const houses = global.HousePlaces3D && global.HouseEngine ? global.HousePlaces3D : null, PER_M = CELL / 15;      // (a square of the map is 15 m)
    const roadSide = (r, c, d) => { const a = r + DIRVEC[d][0], b = c + DIRVEC[d][1]; if (!inGrid(a, b)) return false; const n = grid[a][b]; return n.kind === 'road' || n.kind === 'highway' || (n.kind === 'special' && roadConnectsToward(n, OPPOSITE[d])); };
    const parkOf = (r, c) => (HouseCity.parkingSides ? HouseCity.parkingSides(r, c) : {}) || {};
    const faceOf = (r, c) => ['S', 'E', 'W', 'N'].find(d => roadSide(r, c, d)) || 'S';

    /* 🚇 SUBWAY: a station is a stairway down into the ground, to a simple room under it, not a building. Laid out in
       its square's own frame (map units, its front toward the road +z, its middle where a building's would be): the
       opening |x| < SW_X, SW_Z0 < z < SW_Z1, the stairs down from its front edge to SW_D under the ground, and behind
       them the room. (terrain() leaves a hole for it; people walk down the stairs: flatSurf, HouseCity.doorWalk.) */
    const SW_X = 6, SW_Z0 = -10, SW_Z1 = 16, SW_D = 14, SW_RX = 20, SW_RZ = -24, SW_TOP = -3.5;
    let subV = -1; const subM = new Map();
    function subwayAt(r, c) {
      if (subV !== gridVer) { subV = gridVer; subM.clear(); }
      const k = r * 1000 + c; if (subM.has(k)) return subM.get(k);
      let o = null;
      if (houses && r >= 0 && c >= 0 && r < ROWS && c < COLS && grid[r][c].kind === 'building' && isSubwayStation(grid[r][c])) {
        const p = parkOf(r, c), x0 = c * CELL + (p.W || 0), x1 = (c + 1) * CELL - (p.E || 0), z0 = r * CELL + (p.N || 0), z1 = (r + 1) * CELL - (p.S || 0);
        const d = faceOf(r, c), turn = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 }[d], cs = Math.round(Math.cos(turn)), sn = Math.round(Math.sin(turn)), ox = (x0 + x1) / 2, oz = (z0 + z1) / 2;
        const toW = (lx, lz) => [ox + lx * cs + lz * sn, oz - lx * sn + lz * cs], toL = (x, z) => { const dx = x - ox, dz = z - oz; return [dx * cs - dz * sn, dx * sn + dz * cs]; };
        const a = toW(-SW_X, SW_Z0), b = toW(SW_X, SW_Z1);
        o = { r, c, d, turn, cs, sn, ox, oz, toW, toL, hole: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] };
      }
      subM.set(k, o); return o;
    }
    const stairY = lz => -clamp((SW_Z1 - lz) / (SW_Z1 - SW_Z0), 0, 1) * SW_D;
    function inStairs(x, z) {                              // the height of the stairs here (null: not on them)
      const s = subwayAt(Math.floor(z / CELL), Math.floor(x / CELL)); if (!s) return null;
      const [lx, lz] = s.toL(x, z); return Math.abs(lx) < SW_X && lz > SW_Z0 - 2 && lz < SW_Z1 ? stairY(lz) : null;
    }
    const swMat = {};
    const swM = (k, col, em) => swMat[k] || (swMat[k] = new THREE.MeshLambertMaterial({ color: col, emissive: new THREE.Color(col).multiplyScalar(em || 0), side: THREE.DoubleSide }));
    function subwayStation(sw) {
      const r = sw.r, c = sw.c, obj = new THREE.Group(), G = new THREE.Group(); obj.add(G); G.rotation.y = sw.turn; obj.position.set(sw.ox, 0, sw.oz);
      const Q = { wall: [], tile: [], floor: [], ceil: [], rail: [], step: [], lite: [], wood: [], band: [] };
      const quad = (k, a, b, cc, d) => Q[k].push([a, b, cc, d]);
      const box = (k, x0, x1, y0, y1, z0, z1) => { const v = (x, y, z) => [x, y, z];
        quad(k, v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1)); quad(k, v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)); quad(k, v(x0, y0, z0), v(x1, y0, z0), v(x1, y1, z0), v(x0, y1, z0));
        quad(k, v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0)); quad(k, v(x1, y0, z0), v(x1, y0, z1), v(x1, y1, z1), v(x1, y1, z0)); };
      const D = SW_D, F = -D;
      // the stairs: a step every 2 map units down, each a block from the floor up
      const N = Math.round(D / 1), L = SW_Z1 - SW_Z0;
      for (let i = 0; i < N; i++) { const za = SW_Z1 - (i + 1) * L / N, zb = SW_Z1 - i * L / N; box('step', -SW_X, SW_X, F - 0.5, -(i + 1) * D / N, za, zb); }
      // the shaft: its two sides, and over the way into the room, the ground's edge
      [-1, 1].forEach(sd => quad('wall', [sd * SW_X, 0, SW_Z0], [sd * SW_X, 0, SW_Z1], [sd * SW_X, F - 0.5, SW_Z1], [sd * SW_X, F - 0.5, SW_Z0]));
      quad('wall', [-SW_X, 0, SW_Z1], [SW_X, 0, SW_Z1], [SW_X, -1.2, SW_Z1], [-SW_X, -1.2, SW_Z1]);
      quad('wall', [-SW_X, 0, SW_Z0], [SW_X, 0, SW_Z0], [SW_X, SW_TOP, SW_Z0], [-SW_X, SW_TOP, SW_Z0]);
      // the room: tiled walls (a coloured band round them), a floor, a ceiling with strip lights, two benches
      const X = SW_RX, Z0 = SW_RZ, Z1 = SW_Z0, T = SW_TOP;
      quad('floor', [-X, F, Z0], [X, F, Z0], [X, F, Z1], [-X, F, Z1]); quad('ceil', [-X, T, Z0], [X, T, Z0], [X, T, Z1], [-X, T, Z1]);
      quad('tile', [-X, F, Z0], [X, F, Z0], [X, T, Z0], [-X, T, Z0]);
      [-1, 1].forEach(sd => quad('tile', [sd * X, F, Z0], [sd * X, F, Z1], [sd * X, T, Z1], [sd * X, T, Z0]));
      [[-X, -SW_X], [SW_X, X]].forEach(([a, b]) => quad('tile', [a, F, Z1], [b, F, Z1], [b, T, Z1], [a, T, Z1]));
      const bY0 = F + 5.6, bY1 = F + 6.6;
      quad('band', [-X, bY0, Z0 + 0.05], [X, bY0, Z0 + 0.05], [X, bY1, Z0 + 0.05], [-X, bY1, Z0 + 0.05]);
      [-1, 1].forEach(sd => quad('band', [sd * (X - 0.05), bY0, Z0], [sd * (X - 0.05), bY0, Z1], [sd * (X - 0.05), bY1, Z1], [sd * (X - 0.05), bY1, Z0]));
      [-12, 0, 12].forEach(x => quad('lite', [x - 4, T - 0.05, -18], [x + 4, T - 0.05, -18], [x + 4, T - 0.05, -16.8], [x - 4, T - 0.05, -16.8]));
      [-13, 13].forEach(x => { box('wood', x - 5, x + 5, F + 1.7, F + 2.1, Z0 + 1, Z0 + 3); box('wall', x - 4.6, x - 4, F, F + 1.7, Z0 + 1.2, Z0 + 2.8); box('wall', x + 4, x + 4.6, F, F + 1.7, Z0 + 1.2, Z0 + 2.8); box('wood', x - 5, x + 5, F + 2.1, F + 4.4, Z0 + 0.6, Z0 + 1); });
      // round the opening: a railing (open at the front), and a lamp post with a globe at each front corner
      const RT = 4, RW = 0.5;
      [-1, 1].forEach(sd => { box('rail', sd * (SW_X + RW / 2) - RW / 2, sd * (SW_X + RW / 2) + RW / 2, 0, RT, SW_Z0 - RW, SW_Z1); });
      box('rail', -SW_X - RW, SW_X + RW, 0, RT, SW_Z0 - RW, SW_Z0);
      for (let z = SW_Z0; z <= SW_Z1; z += 26 / 4) [-1, 1].forEach(sd => box('rail', sd * (SW_X + RW / 2) - 0.35, sd * (SW_X + RW / 2) + 0.35, RT, RT + 0.4, z - 0.35, z + 0.35));
      [-1, 1].forEach(sd => { box('rail', sd * (SW_X + 1.6) - 0.35, sd * (SW_X + 1.6) + 0.35, 0, 11, SW_Z1 - 0.35, SW_Z1 + 0.35); });
      const mats = { wall: swM('wall', '#a9a59a', 0.25), tile: swM('tile', '#ece8dc', 0.35), floor: swM('floor', '#77736c', 0.3), ceil: swM('ceil', '#cfccc4', 0.3), rail: swM('rail', '#2e6b3a'), step: swM('step', '#9d998f', 0.15), lite: shines(new THREE.MeshBasicMaterial({ color: 0xfffbea, side: THREE.DoubleSide })), wood: swM('wood', '#8a6243', 0.2), band: swM('band', '#2e7d32', 0.3) };
      for (const k in Q) if (Q[k].length) { const g = quadGeo(Q[k]); g.computeVertexNormals(); const m = new THREE.Mesh(g, mats[k]); m.castShadow = k === 'rail'; m.receiveShadow = k !== 'lite'; G.add(m); }
      [-1, 1].forEach(sd => { const b = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 8), shines(new THREE.MeshBasicMaterial({ color: 0xc8f5c8 }))); b.position.set(sd * (SW_X + 1.6), 12.2, SW_Z1); G.add(b); });
      // what the driver bumps into: the railing; who goes in and out: down the stairs (HouseCity.doorWalk)
      const rect = (ax, az, bx, bz) => { const p = sw.toW(ax, az), q = sw.toW(bx, bz); return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; };
      walls[r + ',' + c] = [rect(-SW_X - RW, SW_Z0 - RW, -SW_X, SW_Z1), rect(SW_X, SW_Z0 - RW, SW_X + RW, SW_Z1), rect(-SW_X - RW, SW_Z0 - RW, SW_X + RW, SW_Z0)];
      delete statues[r + ',' + c];
      doors[r + ',' + c] = { path: [[0, SW_Z0 - 2], [0, SW_Z0 + 1], [0, SW_Z1], [0, SW_Z1 + 3]].map(([x, z]) => { const p = sw.toW(x, z); return { x: p[0], y: p[1] }; }) };
      obj.userData.house = { size: 'S', face: sw.d, lot: 9 };
      return { obj, top: 14 };
    }
    const walls = {}, doors = {}, statues = {}, seats = {}, pads = {}, tops = {}, PAD_ON = /^(🏢|🏥|🏨|✈️)$/;
    let padM = null;
    function padMat() {                                    // 🚁 the pad drawn on a roof: the 2D map's own helipad
      if (padM) return padM;
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), C = 64;
      x.fillStyle = '#4a4d52'; x.beginPath(); x.arc(C, C, 63, 0, 7); x.fill();
      x.strokeStyle = '#f2c94c'; x.lineWidth = 5; x.beginPath(); x.arc(C, C, 57, 0, 7); x.stroke();
      x.strokeStyle = '#f5f5f5'; x.lineWidth = 4; x.beginPath(); x.arc(C, C, 45, 0, 7); x.stroke();
      x.fillStyle = '#f5f5f5'; x.font = '700 64px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', C, C + 3);
      return (padM = new THREE.MeshLambertMaterial({ map: texture(cv), transparent: true, alphaTest: 0.5 }));
    }
    /* where a helicopter lands on a building's roof (house-city.js: heliPads): { x, y, h }, null (no pad there: its roof isn't
       flat), or undefined (no buildings: the engine's own guess) */
    HouseCity.roofTop = (r, c) => (HouseCity.view3d && houses && grid[r] && grid[r][c] && grid[r][c].kind === 'building' ? tops[r + ',' + c] : undefined);
    HouseCity.padAt = (r, c) => { if (!(HouseCity.view3d && houses)) return undefined; const k = r + ',' + c; return k in pads ? pads[k] : undefined; };
    /* 🪑 BENCHES: the seats on a place's park benches (two to a bench): { x, z, yaw (the way the sitter faces), f: [fx, fz],
       held (until when, ms: someone is on their way) }. People going to a bus stop or a park make for a free one
       (HouseCity.doorWalk, 'in'), and sit there (the engine: arriveAt; drawn sitting: moveAll); people coming out of a
       park start from one (the one they sat on: HouseCity.seatHint) */
    const seatTaken = q => q.held > performance.now() || peds.some(p => !p.removed && p.sm && (e => Math.hypot(e.x - q.x, e.y - q.z) < 1)(p.sm[p.sm.length - 1]));
    HouseCity.isSeat = (x, y) => { for (const k in seats) for (const q of seats[k]) if (Math.hypot(q.x - x, q.z - y) < 1.2) return true; return false; };
    function seatWalk(S, s, way) {
      const F = S.frame, [dr, dc] = DIRVEC[s], lx = dc * F.cs - dr * F.sn, lz = dc * F.sn + dr * F.cs;
      let q = null; const h = HouseCity.seatHint;
      if (way === 'out') q = (h && S.find(o => Math.hypot(o.x - h.x, o.z - h.y) < 1.2)) || S[Math.floor(Math.random() * S.length)];
      else { const free = S.filter(o => !seatTaken(o)); if (!free.length) return null; q = free[Math.floor(Math.random() * free.length)]; q.held = performance.now() + 8000; }
      const P = [{ x: q.x, y: q.z }, { x: q.x + q.f[0] * 4, y: q.z + q.f[1] * 4 }];                         // the seat, the ground in front of it
      if (S.park) {                                                     // round the middle on a ring (not through the fountain), out to the side's edge
        const c = F.toW(F.cols / 2, F.rows / 2), R = 4.6 * 4, a0 = Math.atan2(P[1].y - c.y, P[1].x - c.x), e = F.toW(F.cols / 2 + lx * (F.cols / 2 - 0.6), F.rows / 2 + lz * (F.rows / 2 - 0.6)), a1 = Math.atan2(e.y - c.y, e.x - c.x);
        let d = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); const n = Math.max(1, Math.ceil(Math.abs(d) / 0.5));
        for (let i = 0; i <= n; i++) { const a = a0 + d * i / n; P.push({ x: c.x + Math.cos(a) * R, y: c.y + Math.sin(a) * R }); }
        P.push(e);
      }
      return P;
    }
    /* 🚪 the walk between a place's front door and its door on the map's footpaths (side s of square br, bc): from just
       inside, out onto the step, and round the building if that side isn't its front (house-city.js: pedRouteNodes) */
    HouseCity.doorWalk = (br, bc, s, way) => {
      const here = HouseCity.view3d && houses && grid[br] && grid[br][bc] && grid[br][bc].kind === 'building';
      if (here && DIRVEC[s] && /^(🚏|🌳)$/.test(grid[br][bc].symbol) && seats[br + ',' + bc] && seats[br + ',' + bc].length) return seatWalk(seats[br + ',' + bc], s, way);   // 🪑
      const q = here && doors[br + ',' + bc]; if (!q || !DIRVEC[s]) return null;
      if (q.path) return q.path.map(p => ({ x: p.x, y: p.y }));                             // (🚇 up the stairs)
      const [dr, dc] = DIRVEC[s], lx = dc * q.cs - dr * q.sn, lz = dc * q.sn + dr * q.cs, [ax, ay, bx, by] = q.box, m = 1.2, [dx, dy] = q.at;
      const P = [[dx, dy - 0.7], [dx, dy + 1.1]];
      if (lz < -0.5) { const sx = dx < (ax + bx) / 2 ? ax - m : bx + m; P.push([sx, by + m], [sx, ay - m]); }      // round to the back
      else if (lx < -0.5) P.push([ax - m, by + m]); else if (lx > 0.5) P.push([bx + m, by + m]);                     // round a corner
      return P.map(([x, y]) => q.toW(x, y));
    };
    let iconsOn = true; try { iconsOn = localStorage.getItem('house-city-icons') !== '0'; } catch (e) {}
    // the icons over the buildings: shown or not (the 🏷️ button)
    const setIcons = v => { iconsOn = !!v; try { localStorage.setItem('house-city-icons', iconsOn ? '1' : '0'); } catch (e) {} standing.forEach(o => { if (o.emoji && o.emoji.userData.over) o.emoji.visible = iconsOn; }); const b = document.getElementById('iconsBtn'); if (b) b.setAttribute('aria-pressed', String(iconsOn)); };
    HouseCity.houseWalls = (r, c) => (HouseCity.view3d && houses && grid[r] && grid[r][c] && grid[r][c].kind === 'building' ? walls[r + ',' + c] : null);
    function glow(m) {
      m.userData.glow = true;
      m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
        vec2 cellW = floor(vNight.xz / ${PER_M.toFixed(3)} + 0.001) + floor(vNight.y / ${(2.8 * PER_M).toFixed(3)}) * vec2(7.13, 3.31);
        float litW = step(0.4, fract(sin(dot(cellW, vec2(12.9898, 78.233))) * 43758.5453));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.8, 0.45), uNight * litW * 0.9);
        gl_FragColor.a = mix(gl_FragColor.a, 0.94, uNight * litW);`); };
      m.customProgramCacheKey = () => 'houseglow';
      nightly(m); m.needsUpdate = true;
    }
    function houseSig(r, c) { const p = parkOf(r, c); return (HouseCity.storeysAt ? (HouseCity.storeysAt(r, c) || '') + '|' : '') + hillsSig(r, c, r, c) + '|' + (grid[r][c].terrain || '') + '|' + ['N', 'E', 'S', 'W'].map(d => (p[d] ? 'P' : '') + (roadSide(r, c, d) ? 'R' : '-')).join(''); }
    function building(r, c, ch) {
      if (grid[r][c].kind !== 'building') return null;
      { const sw = subwayAt(r, c); if (sw) return subwayStation(sw); }                     // 🚇 a stairway, not a building
      const p = parkOf(r, c), x0 = c * CELL + (p.W || 0), x1 = (c + 1) * CELL - (p.E || 0), z0 = r * CELL + (p.N || 0), z1 = (r + 1) * CELL - (p.S || 0);
      const fit = houses.sizeFor(ch, (x1 - x0) / PER_M, (z1 - z0) / PER_M), seed = ((r * 73856093) ^ (c * 19349663)) >>> 0;
      const house = houses.design(ch, fit.size, seed, { terrain: grid[r][c].terrain || 'grass', storeys: HouseCity.storeysAt ? HouseCity.storeysAt(r, c) : null }); if (!house) return null;
      const b = houses.build(THREE, house), d = faceOf(r, c), turn = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 }[d];
      const obj = new THREE.Group(), mid = new THREE.Group(); obj.add(mid); mid.add(b.group); mid.rotation.y = turn;
      // in the middle of what the parking leaves, squeezed (across only, never in height) where the lot is wider than that
      obj.position.set((x0 + x1) / 2, onKerb((x0 + x1) / 2, (z0 + z1) / 2) ? KERB : 0, (z0 + z1) / 2);
      obj.scale.set(PER_M * Math.min(1, (x1 - x0) / (fit.lot * PER_M)), PER_M, PER_M * Math.min(1, (z1 - z0) / (fit.lot * PER_M)));
      obj.userData.house = { size: fit.size, face: d, lot: fit.lot };
      /* on a slope: a flat foundation, as high as the middle of the tile (the mean of its four corners: settle() puts it there), down to its lowest corner */
      const H = HouseCity.heights;
      if (H && house.solid && house.solid.length) {
        const W1 = COLS + 1, hs = [H[r * W1 + c], H[r * W1 + c + 1], H[(r + 1) * W1 + c], H[(r + 1) * W1 + c + 1]], drop = hs.reduce((a, v) => a + v, 0) / 4 - Math.min(...hs);
        if (drop > 0.15) {
          const xs = house.solid.flatMap(q => [q[0], q[2]]), ys = house.solid.flatMap(q => [q[1], q[3]]), m = 0.25, ax = Math.min(...xs) - m, bx = Math.max(...xs) + m, ay = Math.min(...ys) - m, by = Math.max(...ys) + m, hM = (drop + 0.8) / PER_M;
          const f = new THREE.Mesh(new THREE.BoxGeometry(bx - ax, hM, by - ay), MAT.concrete); f.position.set((ax + bx) / 2 - house.cols / 2, -hM / 2 + 0.06, (ay + by) / 2 - house.rows / 2); f.castShadow = f.receiveShadow = true; mid.add(f);
        }
      }
      // the outlines on the ground, in the map's own units (house-drive.js bumps into them: HouseCity.houseWalls)
      const cs = Math.round(Math.cos(turn)), sn = Math.round(Math.sin(turn)), kx = obj.scale.x, kz = obj.scale.z;
      walls[r + ',' + c] = (house.solid || []).map(([a, b, e, f]) => {
        const pts = [[a, b], [e, f]].map(([x, y]) => { const lx = x - house.cols / 2, lz = y - house.rows / 2; return [obj.position.x + (lx * cs + lz * sn) * kx, obj.position.z + (-lx * sn + lz * cs) * kz]; });
        return [Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][0], pts[1][0]), Math.max(pts[0][1], pts[1][1])];
      });
      // 🪑 the seats on its benches (seatWalk)
      delete seats[r + ',' + c];
      { const W = (x, y) => { const lx = x - house.cols / 2, lz = y - house.rows / 2; return { x: obj.position.x + (lx * cs + lz * sn) * kx, y: obj.position.z + (-lx * sn + lz * cs) * kz }; };
        const S = [];
        ((house.floors || []).find(f => f.level === 0) || { furniture: [] }).furniture.filter(f => f.type === 'parkbench').forEach(f => {
          const [fx, fy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][f.dir || 0], ax = -fy, ay = fx;            // (facing; along the bench)
          const wf = [fx * cs + fy * sn, -fx * sn + fy * cs];
          [-0.4, 0.4].forEach(t => { const p = W(f.x + ax * t - fx * 0.06, f.y + ay * t - fy * 0.06); S.push({ x: p.x, z: p.y, f: wf, yaw: Math.atan2(wf[1], wf[0]), held: 0 }); });
        });
        if (S.length) { S.frame = { toW: W, cs, sn, cols: house.cols, rows: house.rows }; S.park = ch === '🌳'; seats[r + ',' + c] = S; } }
      // 🗽 a park's statue: the figure on the pedestal, one of the crowd, all in its paint and standing still (moveAll)
      delete statues[r + ',' + c];
      (house.statues || []).forEach(q => {
        const lx = q.x - house.cols / 2, lz = q.y - house.rows / 2, P = global.HousePeople3D, col = q.color;
        if (!P || !P.person) return;
        const look = P.person({ fem: q.seed % 2 === 0, skin: col, hair: col, style: ['short', 'crew', 'bun', 'long'][q.seed % 4], upper: { col, arm: 1, hem: q.seed % 3 ? 0 : 60 }, lower: { col }, shoe: { col } });
        (statues[r + ',' + c] || (statues[r + ',' + c] = [])).push({ obj, look, x: obj.position.x + (lx * cs + lz * sn) * kx, z: obj.position.z + (-lx * sn + lz * cs) * kz, top: 1.05 * PER_M, yaw: Math.PI / 2 - turn + (q.dir || 0) * Math.PI / 2 });
      });
      // the front door (the middle one of the front's), for people going in and out (HouseCity.doorWalk)
      delete doors[r + ',' + c];
      const fl = (house.floors || []).find(f => f.level === 0), dr = fl ? fl.edges.filter(e => e.type === 'door' && e.o === 'h') : [];
      if (dr.length && house.solid && house.solid.length) {
        const top = Math.max(...dr.map(e => e.r)), row = dr.filter(e => e.r === top).sort((a, b) => a.c - b.c), e = row[Math.floor(row.length / 2)];
        const xs = house.solid.flatMap(q => [q[0], q[2]]), ys = house.solid.flatMap(q => [q[1], q[3]]);
        const q = doors[r + ',' + c] = { at: [e.c + 0.5, e.r], box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], cs, sn,
          toW: (x, y) => { const lx = x - house.cols / 2, lz = y - house.rows / 2; return { x: obj.position.x + (lx * cs + lz * sn) * kx, y: obj.position.z + (-lx * sn + lz * cs) * kz }; } };
        q.leaves = (b.doors || []).map(dd => ({ dd, w: q.toW(dd.at[0], dd.at[1]) }));       // 🚪 they open for whoever is at them (moveAll)
      }
      tops[r + ',' + c] = b.height * PER_M + obj.position.y;                              // (🚁 what a helicopter flies into: HouseCity.roofTop)
      // 🚁 a helipad on a tall place's flat roof (and the airport's): where helicopters land (HouseCity.padAt)
      delete pads[r + ',' + c];
      if (PAD_ON.test(ch) && (ch === '✈️' || (HouseCity.storeysAt && HouseCity.storeysAt(r, c) >= 6)) && house.solid && house.solid.length && b.lot) {
        const flat = !(house.floors || []).some(f => (f.roofs || []).some(q => q.type && q.type !== 'flat'));
        const xs = house.solid.flatMap(q => [q[0], q[2]]), ys = house.solid.flatMap(q => [q[1], q[3]]), lx = (Math.min(...xs) + Math.max(...xs)) / 2 - house.cols / 2, lz = (Math.min(...ys) + Math.max(...ys)) / 2 - house.rows / 2;
        const w = { x: obj.position.x + (lx * cs + lz * sn) * kx, z: obj.position.z + (-lx * sn + lz * cs) * kz }, room = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * Math.min(kx, kz);
        if (flat && room >= 22) {
          const top = b.height * PER_M + obj.position.y, R = Math.min(10, room * 0.4);
          pads[r + ',' + c] = { x: w.x, y: w.z, h: top + 0.15 };
          const d = new THREE.Mesh(new THREE.CircleGeometry(R, 32).rotateX(-Math.PI / 2), padMat()); d.position.set((w.x - obj.position.x) / kx, b.height + 0.04, (w.z - obj.position.z) / kz); d.scale.set(1 / kx, 1, 1 / kz); d.receiveShadow = true; obj.add(d);
        } else pads[r + ',' + c] = null;
      }
      // the windows light up at night: about three in five of them, the same ones every night
      b.group.traverse(m => { if (m.isMesh && m.material.userData.glass && !m.material.userData.glow) glow(m.material); });
      return { obj, top: b.height * PER_M };
    }
    const takeDown = o => placesG.remove(o.G), pinMat = {}, blobGeo = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2); let waterSig = null;      // (shapes and colours are shared: nothing to throw away)

    /* ═══════════════ lights and signals ═══════════════
       Stood up again when the engine makes new ones; the lamps take the engine's colours every frame. */
    let sigRef = null, railRef = null, pedRef = null, lamps = null, lampList = [], counts = [];
    const LON = { r: '#ff3b30', y: '#ffcc00', g: '#34c759', b: '#40c4ff', w: '#3ddc84' }, LOFF = { r: '#4a2323', y: '#4a4123', g: '#22432a', b: '#163241', w: '#1d3a2a' };
    const lampCol = {}; for (const k in LON) lampCol[k] = [new THREE.Color(LOFF[k]), new THREE.Color(LON[k])];
    const numCache = {};
    function number(n, st) {
      const k = n + st; if (numCache[k]) return numCache[k];
      const cv = document.createElement('canvas'); cv.width = 96; cv.height = 72; const x = cv.getContext('2d');
      x.fillStyle = '#111'; x.fillRect(0, 0, 96, 72); x.fillStyle = LON[st] || '#fff'; x.font = '700 62px ui-monospace, Menlo, Consolas, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 48, 40);
      return (numCache[k] = shines(new THREE.MeshBasicMaterial({ map: texture(cv) })));
    }
    let sigSig = '', heads = [];                             // heads: { sg }, the engine's signal each lamp listens to, in order
    const allSignals = () => [...signals, ...(pedSigs || []), ...Object.values(railSigs || {})];
    function standSignals() {
      const list = allSignals(), key = dims + lightStyle + list.map(q => [q.r, q.c, q.side, q.d, !!q.crossing, !!q.count, q.from, q.to, !!q.chain, q.style]).join(';');
      if (key === sigSig) { heads.forEach((h, i) => { h.sg = list[i]; }); sigRef = signals; railRef = railSigs; pedRef = pedSigs; return; }
      sigSig = key; heads = []; const hear = sg => { const h = { sg }; heads.push(h); return h; };
      signalsG.traverse(m => { if (m.geometry) m.geometry.dispose(); }); signalsG.clear(); lampList = []; counts = [];
      sigRef = signals; railRef = railSigs; pedRef = pedSigs;
      const B = { pole: [], head: [], white: [], red: [] };                                    // boxes and poles, joined into one mesh for each colour
      const put = (k, g) => B[k].push(g.index ? g.toNonIndexed() : g);
      const pole = (x, z, h, r) => put('pole', new THREE.CylinderGeometry(r || 0.6, (r || 0.6) * 1.2, h, 8).translate(x, h / 2, z));
      const arm = (x0, z0, x1, z1, y, r) => { const l = Math.hypot(x1 - x0, z1 - z0); if (l > 0.1) put('pole', new THREE.BoxGeometry(l, r || 0.8, r || 0.8).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, y, (z0 + z1) / 2)); };
      const block = (k, x, y, z, w, h, d, th, roll, off) => put(k, new THREE.BoxGeometry(d, h, w).rotateX(roll || 0).translate(off || 0, 0, 0).rotateY(-th).translate(x, y, z));   // w across, d deep, facing th
      const lamp = (x, y, z, r, k, on) => lampList.push({ x, y, z, r, k, on });
      const wires = new Set();
      signals.forEach(sg => {
        const H = hear(sg), [dr, dc] = DIRVEC[sg.side], hx = -dc, hz = -dr, m = edgeMid(sg.r, sg.c, sg.side), lat = ARM_W / 2 + (sg.crossing ? 6.6 : 4.6);
        const x = m.x + hx * 6 - hz * lat, z = m.y + hz * 6 + hx * lat, th = Math.atan2(-hz, -hx), fx = -hx, fz = -hz, sx = -hz, sz = hx;     // f: toward the traffic; s: to its right
        if (sg.crossing) {
          pole(x, z, 17, 0.55);
          [0.62, -0.62].forEach(a => { block('red', x + fx * 0.75, 14, z + fz * 0.75, 11.4, 2.5, 0.3, th, a); block('white', x + fx * 0.85, 14, z + fz * 0.85, 10.7, 1.8, 0.4, th, a); });
          block('head', x + fx * 0.5, 8.4, z + fz * 0.5, 10.6, 3.8, 1, th);
          [[-1, 'f0'], [1, 'f1']].forEach(([s, f]) => lamp(x + fx * 1.2 + sx * s * 3.1, 8.4, z + fz * 1.2 + sz * s * 3.1, 1.45, 'r', () => H.sg.shown === f));
          return;
        }
        let qx = x, qz = z, y = 11.6; const style = sg.style || lightStyle, styleMast = style === 'mast' || style === 'mastcount';      // (🚦 a junction may have its own kind)
        if (styleMast) {
          const IN = 10.4; qx = m.x + hx * IN; qz = m.y + hz * IN; const px = x + hx * (IN - 6), pz = z + hz * (IN - 6);
          qx += sx * CAR_LANE * 0.6; qz += sz * CAR_LANE * 0.6; y = 15.4; pole(px, pz, 20.4, 0.7); arm(px, pz, qx - sx * 1.2, qz - sz * 1.2, 19.8, 0.9);
        } else if (style === 'span') {
          const C = cellCenter(sg.r, sg.c), k = PED_OFF + 4; qx = C.x + hx * (ARM_W / 2 + 2) + sx * CAR_LANE; qz = C.y + hz * (ARM_W / 2 + 2) + sz * CAR_LANE; y = 15.6; put('pole', new THREE.CylinderGeometry(0.14, 0.14, 3, 5).translate(qx, 20.4, qz));
          if (!wires.has(sg.r + ',' + sg.c)) { wires.add(sg.r + ',' + sg.c); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i, q) => { pole(C.x + a * k, C.y + b * k, 22.4, 0.6); const n = q[(i + 1) % 4]; arm(C.x + a * k, C.y + b * k, C.x + n[0] * k, C.y + n[1] * k, 21.9, 0.25); if (i < 2) arm(C.x + a * k, C.y + b * k, C.x - a * k, C.y - b * k, 21.9, 0.25); }); }
        } else pole(x, z, 8, 0.6);
        block('head', qx, y, qz, 3.7, 9, 2, th);
        [['r', 2.8], ['y', 0], ['g', -2.8]].forEach(([k, d]) => lamp(qx + fx * 0.9, y + d, qz + fz * 0.9, 1.22, k, () => H.sg.shown === k));
        if (sg.count) {
          const nx = qx - sx * 4.4, nz = qz - sz * 4.4; block('head', nx, y + 2.2, nz, 5, 4, 1.2, th);
          const n = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.3), number('0', 'r')); n.position.set(nx + fx * 0.66, y + 2.2, nz + fz * 0.66); n.rotation.y = Math.atan2(fx, fz); signalsG.add(n); counts.push({ n, H, key: '' });
        }
      });
      (pedSigs || []).forEach((sg, i) => {
        const H = hear(sg), on = DIRVEC[sg.d], C = cellCenter(sg.r, sg.c), sd = pedSigs.slice(0, i).filter(q => q.r === sg.r && q.c === sg.c && q.d === sg.d).length ? 1 : -1;
        const along = CELL / 2 - 2.2, perp = PED_OFF + 6.4, x = C.x + on[1] * along + (on[0] ? sd * perp : 0), z = C.y + on[0] * along + (on[1] ? sd * perp : 0);
        const th = on[0] ? (sd > 0 ? Math.PI : 0) : (sd > 0 ? -Math.PI / 2 : Math.PI / 2), fx = Math.cos(th), fz = Math.sin(th);   // facing the people across the road
        pole(x, z, 7.4, 0.35); block('head', x + fx * 0.4, 8.3, z + fz * 0.4, 2.5, 4.4, 1.3, th);
        lamp(x + fx * 1, 9.3, z + fz * 1, 0.92, 'r', () => H.sg.shown === 'h'); lamp(x + fx * 1, 7.3, z + fz * 1, 0.92, 'w', () => H.sg.shown === 'w');
      });
      Object.values(railSigs || {}).forEach(sg => {
        const H = hear(sg), [ra, ca] = rcOf(sg.from), [rb, cb] = rcOf(sg.to), dr = rb - ra, dc = cb - ca, side = dr ? (dr > 0 ? 'S' : 'N') : (dc > 0 ? 'E' : 'W'), m = edgeMid(ra, ca, side), lat = BALLAST_W / 2 + 4.6;
        const x = m.x - dc * 5 - dr * lat, z = m.y - dr * 5 + dc * lat, fx = -dc, fz = -dr, th = Math.atan2(fz, fx);
        pole(x, z, 11, 0.45); if (sg.chain) block('white', x - fx * 0.1, 12.8, z - fz * 0.1, 4.2, 9.2, 1, th);
        block('head', x + fx * 0.5, 12.8, z + fz * 0.5, 3.2, 8.2, 1.4, th);
        [['r', 2.5], [sg.chain ? 'b' : 'y', 0], ['g', -2.5]].forEach(([k, d]) => lamp(x + fx * 1.2, 12.8 + d, z + fz * 1.2, 1.05, k, () => H.sg.shown === k));
      });
      for (const k in B) if (B[k].length) {
        const n = B[k].reduce((a, g) => a + g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3); let i = 0;
        B[k].forEach(g => { P.set(g.attributes.position.array, i); N.set(g.attributes.normal.array, i); i += g.attributes.position.array.length; g.dispose(); });
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        const m = new THREE.Mesh(g, MAT[k]); m.castShadow = true; signalsG.add(m);
      }
      lamps = null;
      if (lampList.length) {
        lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), shines(new THREE.MeshBasicMaterial()), lampList.length); lamps.frustumCulled = false;
        const M = new THREE.Matrix4(); lampList.forEach((l, i) => { M.makeScale(l.r, l.r, l.r).setPosition(l.x, l.y, l.z); lamps.setMatrixAt(i, M); lamps.setColorAt(i, lampCol[l.k][0]); l.st = false; }); signalsG.add(lamps);
      }
    }
    function lightUp() {
      if (signals !== sigRef || railSigs !== railRef || pedSigs !== pedRef) standSignals();
      let any = false;
      lampList.forEach((l, i) => { const on = l.on(); if (on !== l.st) { l.st = on; lamps.setColorAt(i, lampCol[l.k][on ? 1 : 0]); any = true; } });
      if (any) lamps.instanceColor.needsUpdate = true;
      counts.forEach(q => { if (q.key !== q.H.sg.countShown) { q.key = q.H.sg.countShown; if (q.key) q.n.material = number(q.key.slice(1), q.key[0]); } });
    }

    /* ═══════════════ what moves ═══════════════ */
    const models = new Map();                                // an engine drawing → its model
    let tick = 0;
    function modelFor(el, spec) {
      let m = models.get(el);
      if (!m) { m = kit.make(spec || { kind: 'car', color: '#1e88e5' }); m.rotation.order = 'YZX'; m.traverse(q => { if (q.material && q.material.isMeshBasicMaterial) shines(q.material); if (q.userData.nav === true) q.material.clippingPlanes = edge; }); movers.add(m); models.set(el, m); }
      m.userData.seen = tick; return m;
    }
    const dress = (m, mat, shadow) => { const b = m.userData.body; if (b.material !== mat) b.material = mat; b.castShadow = shadow !== false; };
    /* on the road at (x, z), facing (hx, hz), nose and tail at the height of the way under them */
    function ride(m, x, z, hx, hz, len, who, under) {
      const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l; const d = len * 0.33;
      const at = who === 'train' ? liftAt : flatSurf, A = at(x + hx * d, z + hz * d, hx, hz, who, under), B = at(x - hx * d, z - hz * d, hx, hz, who, under), a = A + hAt(x + hx * d, z + hz * d), b = B + hAt(x - hx * d, z - hz * d);
      m.position.set(x, (a + b) / 2 + (A > 0.8 || B > 0.8 ? 0.14 : 0.04) + (who === 'train' ? RAIL_H : 0), z); m.rotation.set(0, -Math.atan2(hz, hx), Math.atan2(a - b, 2 * d));
    }
    /* the layers of a model: in the tunnel that shows through the ground, or not */
    const show = (m, on) => { if (m.userData.seeThrough !== on) { m.userData.seeThrough = on; m.traverse(q => { if (on) q.layers.enable(XRAY); else q.layers.disable(XRAY); }); } };
    /* 🚪 a vehicle's doors: the driver's, while they get out of a parked car or back in; a taxi's back door while
       someone gets in or out; a bus's two doors while it is at a stop. A motorbike's rider is off it while it is
       parked (they pop off the seat, and back on). */
    const doorW = new THREE.Vector3(), DOOR_NEAR = 4.5, PED_SHOW = 0.35;      // (a door: within about a metre; someone is there once a third faded in)
    function vehDoors(v, m) {
      const P = m.userData.parts; if (!P) return;
      if (P.rider) { kit.door(m, 'rider', !!v.parked && !v.backingOut); return; }
      // (open only while someone who is to be seen stands right at it: getting in or out)
      const stopped = (v.vel || 0) < 0.3, near = (name, list) => { const p = P[name]; if (!p || !p.mid) return false; doorW.copy(p.mid); m.localToWorld(doorW); return list.some(q => q && q.pos && peds.includes(q) && +(attr(q.el, 'opacity') || 1) > PED_SHOW && Math.hypot(q.pos.x - doorW.x, q.pos.y - doorW.z) < DOOR_NEAR); };
      if (P.driver) kit.door(m, 'driver', !!v.parked && !v.backingOut && near('driver', [v.driver, v.returning]));
      if (v.rkind === 'bus') { const at = !!v.busAt && stopped; kit.door(m, 'front', at); kit.door(m, 'back', at); }
      else if (P.back) kit.door(m, 'back', stopped && !!(v.hail || v.drop) && near('back', peds));
    }
    function moveAll() {
      tick++;
      const t = clock;
      vehicles.forEach(v => {
        const tun = v.type === 'road' && inTunnel(v), water = v.type === 'ship';
        v.units.forEach(u => {
          if (u.x == null || !u.el) return;
          const m = modelFor(u.el, u.el.m3), op = water ? 1 : +(u._op == null ? 1 : u._op);
          m.visible = op > 0.04; if (!m.visible) return;
          if (water) { const l = Math.hypot(u.hx, u.hy) || 1, fl = floatOn(u.x, u.y, u.hx, u.hy, u.len || 20, FLOAT_K[u.el.m3.kind] != null ? FLOAT_K[u.el.m3.kind] : 0.5); m.position.set(u.x, Math.sin(t * 1.3 + u.x * 0.05) * 0.12 - RIVER_DROP + hAt(u.x, u.y) + fl.y, u.y); m.rotation.set(Math.sin(t * 0.9 + u.y * 0.04) * 0.012, -Math.atan2(u.hy / l, u.hx / l), fl.pitch); }
          else ride(m, u.x, u.y, u.hx, u.hy, u.len, v.type === 'train' ? 'train' : 'car', tun);
          m.scale.setScalar(op < 1 ? 0.35 + 0.65 * op : 1);                // out of a place's door (or a station): it grows as it comes
          dress(m, vehMat, !water); if (water && m.visible) shipShade(m, u.x, u.y, u.hx, u.hy, u.len || 20, HULL_W[u.el.m3.kind] || 9); show(m, !!xk.bore && (tun && boreAt(u.x, u.y) || (inSink(u.x, u.y) || { k: { end: {} } }).k.end.bore) === xk.bore);
          if (v.type === 'road') { kit.setTail(m, v.tailShown || 'off'); kit.roll(m, dtNow); if (u === v.units[0]) vehDoors(v, m); } m.userData.out = !!v.parked; m.userData.road = v.type === 'road';      // (a parked car has its lamps out)
        });
      });
      planes.forEach(pl => {
        const m = modelFor(pl.body, pl.body.m3), tf = attr(pl.body, 'transform') || '', q = /translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)/.exec(tf); if (!q) return;
        const op = +attr(pl.el, 'opacity'), alt = pl.alt || 0, y = alt * 78, dy = m.userData.y == null ? 0 : y - m.userData.y, dx = Math.hypot(+q[1] - m.position.x, +q[2] - m.position.z); m.userData.y = y;
        const want = dx > 0.02 ? clamp(Math.atan2(dy, dx), -0.3, 0.35) : 0, yaw = -q[3] * Math.PI / 180, ud = m.userData;
        let dw = ud.yaw == null ? 0 : yaw - ud.yaw; dw = Math.atan2(Math.sin(dw), Math.cos(dw)); ud.yaw = yaw; ud.pitch = (ud.pitch || 0) + (want - (ud.pitch || 0)) * 0.08; ud.bank = (ud.bank || 0) + ((alt > 0.15 ? clamp(-dw * 14, -0.5, 0.5) : 0) - (ud.bank || 0)) * 0.08;
        m.position.set(+q[1], y + 0.1 + hAt(+q[1], +q[2]), +q[2]); m.rotation.set(-ud.bank, yaw, ud.pitch);
        m.visible = op > 0.04; m.scale.setScalar(op < 1 ? 0.3 + 0.7 * op : 1); dress(m, airMat); kit.spin(m, t); gearFor(m, (pl.alt || 0) * 78, dtNow);
      });
      helis.forEach(hl => {                                                                    // 🚁
        const m = modelFor(hl.body, hl.body.m3), ud = m.userData, yaw = -hl.hdg;
        let dw = ud.yaw == null ? 0 : yaw - ud.yaw; dw = Math.atan2(Math.sin(dw), Math.cos(dw)); ud.yaw = yaw;
        const air = hl.h - (hl.at ? hl.at.h : -99) > 0.3;
        ud.pitch = (ud.pitch || 0) + ((air ? -clamp(hl.v / 32, -1, 1) * 0.16 : 0) - (ud.pitch || 0)) * 0.06;
        ud.bank = (ud.bank || 0) + ((air ? clamp(-dw * 22, -0.35, 0.35) : 0) - (ud.bank || 0)) * 0.08;
        m.position.set(hl.x, hl.h + hAt(hl.x, hl.y) + (hl.at && !hl.at.ground ? 0 : 0.05), hl.y); m.rotation.set(-ud.bank, yaw, ud.pitch);
        m.visible = hl.op > 0.04; dress(m, airMat); kit.spin(m, t, hl.rpm);
      });
      crowd.begin();
      peds.forEach(p => {
        if (!p._look) { const e = p.el.querySelectorAll('ellipse'), h = p.el.querySelector('circle'); p._look = HousePeople3D.look(1 + Math.floor(Math.random() * 1e6), { shirt: attr(e[e.length - 1], 'fill'), hair: attr(h, 'fill') }); }
        const op = +(attr(p.el, 'opacity') || 1), q = p.pos; if (op < PED_SHOW || q.x < 0 || q.y < 0 || q.x > COLS * CELL || q.y > ROWS * CELL) return;
        if (p.seated && p.stay && p.s >= p.sm[p.sm.length - 1].s - 0.1) {                    // 🪑 on a bench: sitting on its seat, facing the way it does
          let st = null; for (const k in seats) for (const o of seats[k]) if (Math.hypot(o.x - q.x, o.z - q.y) < 2.5) st = o;
          if (st) { crowd.draw(p._look, { x: st.x, y: surf(st.x, st.z, 1, 0, 'ped') + 0.06, z: st.z, yaw: st.yaw, phase: 0, stride: 0, pose: 'sit', t: t + (p.latBase || 0) }); return; }
        }
        const sw = swimAt(q.x, q.y);                                                         // 🏊 out of their depth: swimming
        if (sw) { p._y = null; crowd.draw(p._look, { x: q.x, y: sw.y, z: q.y, yaw: p.angle, phase: (p._sp = (p._sp || 0) + p.vel * dtNow * 0.9), stride: 0, pose: p.vel < 0.3 ? 'tread' : p.vel > 5 ? 'crawl' : 'breast', t: t + (p.latBase || 0) }); return; }
        const y = surf(q.x, q.y, q.hx, q.hy, 'ped'); p._y = p._y == null ? y : p._y + (y - p._y) * 0.4;
        const pP = { x: q.x, y: p._y + 0.06, z: q.y, yaw: p.angle + (p.twist || 0), phase: 0, stride: p.vel > 0.3 ? Math.min(1, p.vel / 4) : 0, pose: p.hailTaxi && !p.boarding ? 'hail' : p.chat ? 'talk' : null, t: t + (p.latBase || 0) };
        { const dd = p._lx == null ? 0 : Math.min(30, Math.hypot(q.x - p._lx, q.y - p._lz)), lam = crowd.gaitLen(p._look, pP); p._lx = q.x; p._lz = q.y; p._ph = (p._ph || 0) + (lam > 0.05 ? dd / lam : dd * 0.9); pP.phase = p._ph; }      // (the steps as long as the way they go: no sliding)
        crowd.draw(p._look, pP);          // (no growing or shrinking: there, or not)
      });
      player();
      const er = byId('errandWalker'), ep = er && poseOf(er);                                  // the one who runs the errands (out of the car, into the place, and back)
      if (ep) {
        const W = errand || (errand = { el: null }); if (W.el !== er) { const f = [...er.querySelectorAll('ellipse, circle')].map(q => attr(q, 'fill')).filter(q => /^#/.test(q)); Object.assign(W, { el: er, x: ep.x, z: ep.z, ph: 0, st: 0, look: HousePeople3D.look(11, { shirt: f[2], hair: f[5] }) }); }
        const d = Math.hypot(ep.x - W.x, ep.z - W.z); W.x = ep.x; W.z = ep.z; W.st += ((d > 0.01 ? 1 : 0) - W.st) * 0.25; { const lam = crowd.gaitLen(W.look, { stride: W.st, phase: W.ph }); W.ph += lam > 0.05 ? d / lam : d * 0.75; } const op = +(attr(er, 'opacity') || 1);
        if (op > PED_SHOW) crowd.draw(W.look, { x: ep.x, y: surf(ep.x, ep.z, Math.cos(ep.a), Math.sin(ep.a), 'ped') + 0.06, z: ep.z, yaw: ep.a, phase: W.ph, stride: W.st, t: clock });
      } else errand = null;
      { const who = peds.filter(p => p.pos && +(attr(p.el, 'opacity') || 1) > PED_SHOW).map(p => [p.pos.x, p.pos.y]); if (walker && walker.el && walker.el.isConnected) who.push([walker.x, walker.z]); if (errand && errand.el && errand.el.isConnected && +(attr(errand.el, 'opacity') || 1) > PED_SHOW) who.push([errand.x, errand.z]);
        for (const k in doors) (doors[k].leaves || []).forEach(L => L.dd.set(who.some(([x, z]) => Math.hypot(x - L.w.x, z - L.w.y) < DOOR_NEAR))); }      // 🚪 the places' doors open for whoever is right at them
      for (const k in statues) statues[k].forEach(q => {                                   // 🗽 the statues (while their park is up)
        let o = q.obj; while (o.parent) o = o.parent; if (o !== scene) return;
        crowd.draw(q.look, { x: q.x, y: q.obj.position.y + q.top, z: q.z, yaw: q.yaw, phase: 0, stride: 0, t: 0, scale: 1.25 });
      });
      crowd.end(camera, renderer);
      for (const [el, m] of models) if (m.userData.seen !== tick) { movers.remove(m); models.delete(el); }
      for (const m of models.values()) if (m.userData.nav) kit.lights(m, t);                   // 🔴🟢 planes' strobes
      wakes(t); ropes();
    }

    /* the wash behind the ships, and the towlines */
    const wash = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shines(new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), -1), 420);
    wash.frustumCulled = false; wash.count = 0; wash.renderOrder = 1; wash.material.clippingPlanes = edge; scene.add(wash);
    const wM = new THREE.Matrix4(), wQ = new THREE.Quaternion(), wP = new THREE.Vector3(), wS = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), wC = new THREE.Color(), wB = new THREE.Color('#ffffff');
    function wakes(t) {
      let n = 0;
      for (let i = Math.max(0, trails.length - 420); i < trails.length; i++) {
        const q = trails[i], e = q.el, a = clamp((t - q.born) / TRAIL_LIFE, 0, 1);
        if (!q.p3) q.p3 = ['x1', 'y1', 'x2', 'y2'].map(k => +attr(e, k));
        const [x1, y1, x2, y2] = q.p3, l = Math.hypot(x2 - x1, y2 - y1);
        wM.compose(wP.set((x1 + x2) / 2, 0.2 - RIVER_DROP + i * 0.0002 + hAt((x1 + x2) / 2, (y1 + y2) / 2) + waveAt((x1 + x2) / 2, (y1 + y2) / 2), (y1 + y2) / 2), wQ.setFromAxisAngle(UP, -Math.atan2(y2 - y1, x2 - x1)), wS.set(l + 0.3, 1, q.w * (0.45 + 0.6 * a)));
        wash.setMatrixAt(n, wM); wash.setColorAt(n++, wC.copy(wB).multiplyScalar(0.3 * (1 - a) * (1 - a)));
      }
      wash.count = n; wash.instanceMatrix.needsUpdate = true; if (wash.instanceColor) wash.instanceColor.needsUpdate = true;
    }
    const lineSet = (mat, max) => { const g = new THREE.BufferGeometry(), p = new THREE.BufferAttribute(new Float32Array(max * 6), 3); p.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', p); const l = new THREE.LineSegments(g, mat); l.frustumCulled = false; scene.add(l); return { l, p, g, n: 0, max }; };
    const rope = lineSet(new THREE.LineBasicMaterial({ color: 0x4e3b2a, clippingPlanes: edge }), 200);
    const pathSegs = (d, f) => { let x = 0, y = 0; (d || '').replace(/([ML])\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/g, (m, c, a, b) => { a = +a; b = +b; if (c === 'L') f(x, y, a, b); x = a; y = b; }); };
    function ropes() {
      rope.n = 0; const A = rope.p.array;
      vehicles.forEach(v => { if (v.rope) pathSegs(attr(v.rope, 'd'), (x0, y0, x1, y1) => { if (rope.n < rope.max) A.set([x0, 2.9 - RIVER_DROP + hAt(x0, y0), y0, x1, 2.9 - RIVER_DROP + hAt(x1, y1), y1], rope.n++ * 6); }); });
      rope.g.setDrawRange(0, rope.n * 2); rope.p.needsUpdate = true;
    }

    /* ── 🚘 the driver's own car (house-drive.js), its guide lines, and the camera that follows it ── */
    const guide = new THREE.Mesh(new THREE.BufferGeometry(), shines(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))); guide.frustumCulled = false; guide.renderOrder = 3; scene.add(guide);
    const gP = new THREE.BufferAttribute(new Float32Array(400 * 18), 3), gC = new THREE.BufferAttribute(new Float32Array(400 * 18), 3); guide.geometry.setAttribute('position', gP); guide.geometry.setAttribute('color', gC);
    let drive = null, walker = null, errand = null;
    const driverOpts = () => { try { return JSON.parse(localStorage.getItem('backseat-options') || '{}') || {}; } catch (e) { return {}; } };
    const poseOf = el => { const q = /translate\(\s*([-\d.]+)[ ,]+([-\d.]+)\s*\)(?:\s*rotate\(\s*([-\d.]+))?/.exec(attr(el, 'transform') || ''); return q ? { x: +q[1], z: +q[2], a: (+q[3] || 0) * Math.PI / 180 } : null; };
    function player() {
      const layer = $('playerCar'), on = !!layer && layer.isConnected; guide.visible = on;
      if (!on) { seeNone(); if (drive) { drive = null; cam.follow = null; fit(); } return; }
      const ghost = +(layer.style.opacity || 1) < 0.9; let first = null, down = null;
      [...layer.children].forEach(el => {
        if (el.classList.contains('way-guides') || el.classList.contains('way-ask')) return;
        const p = poseOf(el); if (!p) return;
        if (!el.m3) {                                            // on foot
          if (first) return; first = p; p.foot = true;
          const W = walker || (walker = { x: p.x, z: p.z, ph: 0, st: 0, el: null });
          if (W.el !== el) { W.el = el; W.look = el.person ? HousePeople3D.person(el.person) : HousePeople3D.look(7); }      // (house-drive.js says who it is)
          const d = Math.hypot(p.x - W.x, p.z - W.z), v = Math.min(60, d / Math.max(0.008, dtNow)); W.x = p.x; W.z = p.z;
          const swW = swimAt(p.x, p.z);                                                  // 🏊 the walker, swimming: treading water still, breaststroke, or (running) front crawl
          if (swW) { W.y = swW.y; p.y = swW.y; W.airH = 0; W.eyeK = 1; W.key = 'swim'; W.last = null;      // (the camera down at the water with them)
            W.sp = (W.sp || 0) + v * dtNow * (HouseCity.walkerRuns ? 0.55 : 0.8); HouseCity.walkerSwims = v < 0.5 ? 'tread' : HouseCity.walkerRuns ? 'crawl' : 'breast';
            crowd.draw(W.look, { x: p.x, y: swW.y, z: p.z, yaw: p.a, phase: W.sp, stride: 0, pose: HouseCity.walkerSwims, t: clock, scale: fp.k > 0.7 ? 0 : 1 }); return; }
          HouseCity.walkerSwims = null;
          W.y = surf(p.x, p.z, Math.cos(p.a), Math.sin(p.a), 'ped') * 0.4 + (W.y || 0) * 0.6;
          /* 🧎 crouching, lying down (each slow, or fast with 🏃), 🦘 in the air, 🤸 rolling (house-drive.js: HouseCity.walkerPose);
             from one to the next smoothly (the crowd's p.from, p.k); the walk's phase goes with the ground covered, by the
             pose's own step (crowd.gaitLen), so the feet do not slide; the eyes as low as the head */
          const WP = HouseCity.walkerPose || {}, air = WP.air, rl = WP.roll, low = WP.stance === 'crouch' || WP.stance === 'prone';
          const pose = rl ? 'roll' : air ? 'jump' : WP.stance === 'plank' ? 'plank' : WP.stance === 'throw' ? 'throw' : WP.stance === 'crouch' ? 'crouch' : WP.stance === 'prone' ? 'prone' : null, fast = !!WP.fast && low;
          const ref = WP.stance === 'crouch' ? (fast ? 9.8 : 5.3) : WP.stance === 'prone' ? (fast ? 5.9 : 2.2) : 7;      // (their own top speeds: a stride of 1)
          W.st += ((v > 0.4 ? (low ? clamp(v / ref, 0.5, 1) : clamp(v / 7, 0.6, 1.7)) : 0) - W.st) * 0.25;
          const r = 88 * crowd.unit * W.look.size; HouseCity.walkerRollR = r;
          let roll = 0, tuck = 1, lift = 0;
          const feet = a => Math.max(0, 227 * Math.cos(a) + 14 - 88) * crowd.unit * W.look.size;      // (stretched out, tipped a: high enough for the feet to be on the ground, not under it)
          if (rl) {                                                                        // turning over as it goes: as far round as it has rolled
            if (rl.flop) { const u = Math.min(1, rl.d / rl.D); roll = 0.8 + 0.7 * u; tuck = 0; lift = feet(roll) + 0.5 * r * Math.sin(Math.PI * u) * Math.min(1, u / 0.25) - 0.62 * r * u * u * (3 - 2 * u); }      // (low and long: off the feet, pushing)      // (a dive flat onto the front: low at the end, as lying down)
            else if (!rl.dive) roll = rl.d / r;
            else { const Ld = Math.max(0.5, rl.D - (2 * Math.PI - 1.55) * r); if (rl.d < Ld) { const u = rl.d / Ld; roll = 0.8 + 0.75 * u; tuck = 0; lift = feet(roll) + 0.55 * r * Math.sin(Math.PI * u) * Math.min(1, u / 0.25); } else { roll = 1.55 + (rl.d - Ld) / r; tuck = (q => q * q * (3 - 2 * q))(Math.min(1, (rl.d - Ld) / (1.2 * r))); } }
          }
          const ground = W.y + 0.06, yOff = (air ? air.h : 0) + lift, sc = fp.k > 0.7 ? 0 : 1;
          const P = { x: p.x, y: ground + yOff, ground, z: p.z, yaw: p.a, phase: W.ph, stride: W.st, run: !!HouseCity.walkerRuns, pose, fast, handsDown: !!WP.handsDown, u: WP.u || 0, air: air ? air.u : 0, leap: air && air.leap, roll, tuck, t: clock, scale: sc };
          const lam = crowd.gaitLen(W.look, P); W.ph += lam > 0.05 ? d / lam : d * 0.75; P.phase = W.ph;
          const key = (pose || 'walk') + (fast ? '+' : '') + (WP.handsDown ? 'h' : '');
          if (key !== W.key) { W.from = W.last; W.k = 0; W.tk = pose === 'jump' || pose === 'roll' || W.key === 'jump' ? 0.14 : pose === 'throw' || W.key === 'throw' ? 0.1 : pose === 'plank' || WP.handsDown || /^plank|h$/.test(W.key || '') ? 0.26 : 0.3; W.key = key; }
          W.k = Math.min(1, (W.k == null ? 1 : W.k) + dtNow / (W.tk || 0.3));
          // (the pose it comes from may itself be part way from another: kept as it was then, moved along with the walker)
          const here = q => { if (!q) return null; const o = Object.assign({}, q, { x: p.x, z: p.z, yaw: p.a, y: ground + (q.yOff || 0), ground, scale: sc }); o.from = here(q.from); return o; };
          if (W.from && W.k < 1) { P.from = here(W.from); P.k = W.k * W.k * (3 - 2 * W.k); }
          W.last = Object.assign({}, P, { yOff }); if (!(W.k < 1)) { W.last.from = null; W.last.k = null; }
          if (W.last.from && W.last.from.from) W.last.from.from = W.last.from.from.from = null;      // (two back at most)
          W.airH = yOff; W.eyeK = pose === 'roll' ? 0.35 : pose === 'plank' || pose === 'throw' ? 0.4 : pose === 'crouch' ? (fast ? 0.6 : 0.44) : pose === 'prone' ? (fast ? 0.42 : 0.2) : 1;
          crowd.draw(W.look, P); return;
        }
        if (el.m3.kind === 'moto') { const two = !!el.querySelector('[data-passenger]') && el.querySelector('[data-passenger]').style.display !== 'none'; if (!!el.m3.two !== two) { el.m3.two = two; const old = models.get(el); if (old) { movers.remove(old); models.delete(el); } } }      // (someone rides behind, or has got off)
        /* in a tunnel? In by a mouth, and till it comes out again (not on a street that crosses over it) */
        const b = boreAt(p.x, p.z), q0 = inSink(p.x, p.z); if (!b) el._in = !!(q0 && q0.k.mouth && q0.k.mouth.two && Math.abs(q0.v) < HALF && q0.k.h(q0.t) < q0.k.end.E / 2) ; const under = !!el._in;
        if (under && b) down = b; else if (q0 && Math.abs(q0.v) < HALF && !(q0.k.mouth && q0.a < -PORTAL_OFF) && q0.k.h(q0.t) < -2.5) down = down || q0.k.end.bore;      // down on a ramp: seen past the wall beside it
        if (el.m3.kind === 'loco' || el.m3.kind === 'coach') {                         // 🚆 the driver's train: on the rails, as the engine's own are
          const m = modelFor(el, el.m3), op = +(el.getAttribute('opacity') || 1); if (!first && el.m3.kind === 'loco') { first = p; p.m = m; p.kind = 'loco'; }
          m.userData.out = false; m.userData.road = false; m.visible = op > 0.05; p.under = false;
          if (m.visible) ride(m, p.x, p.z, Math.cos(p.a), Math.sin(p.a), el.m3.kind === 'loco' ? 20 : 26, 'train', false);
          if (p === first) p.y = m.position.y; m.userData.body.material = vehMat; return;
        }
        if ((el.m3.kind === 'plane' || el.m3.kind === 'jet') && el.planeAlt != null) {                       // ✈️ the driver's plane: at its height, banked and pitched as it flies
          const m = modelFor(el, el.m3), ud = m.userData; if (!first) { first = p; p.m = m; p.kind = el.m3.kind; } ud.out = false; ud.road = false; p.under = false;
          m.position.set(p.x, el.planeAlt + hAt(p.x, p.z), p.z); if (el.planeQuat) m.quaternion.set(el.planeQuat[0], el.planeQuat[1], el.planeQuat[2], el.planeQuat[3]); else m.rotation.set(el.planeBank || 0, -p.a, (el.planeGam || 0) * 1.4);      // (⭐ Expert: every way round)
          if (p === first) p.y = m.position.y; m.visible = true; m.userData.body.material = ghost && !fp.on ? ghostMat : vehMat;
          kit.spin(m, clock, el.planeRpm || 0); kit.surfaces(m, el.planeAil || 0, el.planeElev || 0, el.planeRud || 0); gearFor(m, el.planeAlt, dtNow); return;
        }
        if (el.m3.kind === 'heli') {                                                  // 🚁 the driver's helicopter, at its height
          const m = modelFor(el, el.m3), ud = m.userData; if (!first) { first = p; p.m = m; p.kind = 'heli'; } ud.out = false; ud.road = false; p.under = false;
          const yaw = -p.a; let dw = ud.yaw == null ? 0 : yaw - ud.yaw; dw = Math.atan2(Math.sin(dw), Math.cos(dw)); ud.yaw = yaw; const air = !el.heliLanded;
          ud.pitch = (ud.pitch || 0) + ((air ? (el.heliPitch != null ? el.heliPitch : -clamp((el.heliV || 0) / 57.5, -1, 1) * 0.225) : 0) - (ud.pitch || 0)) * 0.08;
          ud.bank = (ud.bank || 0) + ((air ? (el.heliBank != null ? -el.heliBank : -clamp((el.heliS || 0) / 57.5, -1, 1) * 0.2) : 0) - (ud.bank || 0)) * 0.08;     // (the rotor tilts the way the cyclic pushes it)
          m.position.set(p.x, (el.heliAlt || 0) + hAt(p.x, p.z) + 0.05, p.z); if (el.heliQuat) m.quaternion.set(el.heliQuat[0], el.heliQuat[1], el.heliQuat[2], el.heliQuat[3]); else m.rotation.set(-ud.bank, yaw, ud.pitch);
          if (p === first) p.y = m.position.y; m.visible = true; m.userData.body.material = ghost && !fp.on ? ghostMat : vehMat; kit.spin(m, clock, el.heliRpm || 0, el.heliTail); return;
        }
        if (/^(boat|tug|ferry|cargo|barge)$/.test(el.m3.kind)) {              // ⛴️ the driver's ship, on the water
          const m = modelFor(el, el.m3); if (!first) { first = p; p.m = m; p.kind = el.m3.kind; } m.userData.out = false; m.userData.road = false; p.under = false;
          const fl = floatOn(p.x, p.z, Math.cos(p.a), Math.sin(p.a), { boat: 14, tug: 16, ferry: 36, barge: 30, cargo: 86 }[el.m3.kind] || 20, FLOAT_K[el.m3.kind] != null ? FLOAT_K[el.m3.kind] : 0.5);      // 🌊 on the swell, as heavy as it is
          m.position.set(p.x, Math.sin(clock * 1.3 + p.x * 0.05) * 0.12 - RIVER_DROP + hAt(p.x, p.z) + fl.y, p.z); m.rotation.set(Math.sin(clock * 0.9 + p.z * 0.04) * 0.012, -p.a, fl.pitch);
          if (p === first) p.y = m.position.y; m.visible = true; m.userData.body.material = ghost && !fp.on ? ghostMat : vehMat;
          shipShade(m, p.x, p.z, Math.cos(p.a), Math.sin(p.a), { boat: 14, tug: 16, ferry: 36, barge: 30, cargo: 86 }[el.m3.kind] || 20, HULL_W[el.m3.kind] || 9); return;
        }
        const m = modelFor(el, el.m3); if (!first) { first = p; p.m = m; p.kind = el.m3.kind; } m.userData.out = false; m.userData.road = true; p.under = under;
        ride(m, p.x, p.z, Math.cos(p.a), Math.sin(p.a), { car: 13, taxi: 13, pickup: 15.5, van: 15.5, bus: 34, moto: 6.6, tractor: 11.5, trailer: 30 }[el.m3.kind] || 13, 'car', under); if (p === first) p.y = m.position.y; m.visible = true; show(m, (under || !!q0) && !!xk.bore);
        const gh = ghost && !under && !fp.on; m.userData.body.material = gh ? ghostMat : vehMat; m.renderOrder = gh ? 9 : 0;
        kit.roll(m, dtNow);
        const q = el.querySelector('[data-tail]'), f = q && attr(q, 'fill'); if (f) kit.setTail(m, f === TAIL.rev ? 'rev' : f === TAIL.brake ? 'brake' : 'off');
        const bl = m.userData.blink || (m.userData.blink = blinkers(m, el.m3)); ['L', 'R'].forEach(s => { const b = el.querySelector('.blinker-' + s); bl[s].visible = !!b && b.classList.contains('on'); });
      });
      seeBore(fp.on ? null : down);                          // (from the driver's seat: the tunnel itself)
      if (guide.layers.mask !== (xk.bore ? 3 : 1)) guide.layers.mask = xk.bore ? 3 : 1;
      const un = !!(first && first.under); let n = 0; const way = layer.querySelector('.way-guides'), hw = first && /^(heli|plane|jet)$/.test(first.kind) ? HouseCity.heliWay : null;
      heliTunnel(hw);                                        // 🚁 its way: squares in the air, not lines on the ground
      if (way && !hw) way.querySelectorAll('path').forEach(e => { wC.set(attr(e, 'stroke') || '#fff'); pathSegs(attr(e, 'd'), (x0, y0, x1, y1) => {
        if (n >= 400) return; const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l, nx = -uy * 0.7, nz = ux * 0.7, a = surf(x0, y0, ux, uy, 'car', un) + 0.4, b = surf(x1, y1, ux, uy, 'car', un) + 0.4;
        gP.array.set([x0 - nx, a, y0 - nz, x1 - nx, b, y1 - nz, x1 + nx, b, y1 + nz, x0 - nx, a, y0 - nz, x1 + nx, b, y1 + nz, x0 + nx, a, y0 + nz], n * 18); for (let i = 0; i < 6; i++) gC.array.set([wC.r, wC.g, wC.b], n * 18 + i * 3); n++; }); });
      guide.geometry.setDrawRange(0, n * 6); gP.needsUpdate = gC.needsUpdate = true;
      if (first) {
        const fresh = !drive; drive = first;
        if (fresh || tick % 30 === 0) cam.carUp = driverOpts().view === 'car';
        if (fresh) { cam.follow = { dist: first.foot ? 95 : 150, t: 0 }; cam.pitch = Math.min(cam.pitch, 0.75); }
      }
    }
    /* ✈️ the airliner's landing gear, by its height: down below one plane length (50), up above that and an eighth more
       (so it doesn't flap up and down at the line); it takes a few seconds to fold either way */
    const GEAR_DOWN = 50, GEAR_UP = 50 * 1.125;
    function gearFor(m, alt, dt) {
      const ud = m.userData; if (!ud.gear) return;
      if (ud.gearUp && alt < GEAR_DOWN) ud.gearUp = false; else if (!ud.gearUp && alt > GEAR_UP) ud.gearUp = true;
      if (ud.gk == null) ud.gk = ud.gearUp ? 1 : 0;
      ud.gk += Math.max(-dt / 3, Math.min(dt / 3, (ud.gearUp ? 1 : 0) - ud.gk)); kit.gear(m, ud.gk);
    }
    /* 🚁 the helicopter's way (house-drive.js: HouseCity.heliWay), as a tunnel: a square frame every TUN_STEP along it,
       square to the way it goes (level ones when it only climbs or comes down), red · yellow · green as the lines are */
    const TUN_MAX = 30, TUN_STEP = 9, TUN_A = 8, TUN_W = 0.7, TUN_Y = 4.5;
    const tunnel = new THREE.Mesh(new THREE.BufferGeometry(), shines(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })));
    tunnel.frustumCulled = false; tunnel.renderOrder = 4; scene.add(tunnel);
    const tP = new THREE.BufferAttribute(new Float32Array(TUN_MAX * 24 * 3), 3), tC = new THREE.BufferAttribute(new Float32Array(TUN_MAX * 24 * 3), 3);
    tunnel.geometry.setAttribute('position', tP); tunnel.geometry.setAttribute('color', tC);
    const tF = new THREE.Vector3(), tR = new THREE.Vector3(), tU = new THREE.Vector3(), tO = new THREE.Vector3(), tK = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], tI = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    function heliTunnel(pts) {
      let n = 0;
      if (pts && pts.length > 1) {
        const P = pts.map(q => ({ x: q.x, y: q.h + hAt(q.x, q.y) + TUN_Y, z: q.y, col: q.col, hx: q.hx, hy: q.hy }));
        let along = 0, next = 14;                              // (the first square a little way off: not round the helicopter itself)
        for (let i = 1; i < P.length && n < TUN_MAX; i++) {
          const a = P[i - 1], b = P[i], l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); if (l < 1e-4) continue;
          while (along + l >= next && n < TUN_MAX) {
            const f = (next - along) / l; tO.set(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f);
            tF.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
            tR.crossVectors(tF, UP); if (tR.lengthSq() < 0.02) tR.set(-b.hy, 0, b.hx); tR.normalize();
            tU.crossVectors(tR, tF).normalize();
            [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([s, t], k) => { tK[k].copy(tO).addScaledVector(tR, s * TUN_A).addScaledVector(tU, t * TUN_A); tI[k].copy(tO).addScaledVector(tR, s * (TUN_A - TUN_W)).addScaledVector(tU, t * (TUN_A - TUN_W)); });
            wC.set(b.col || '#fff');
            for (let k = 0; k < 4; k++) {
              const A = tK[k], B = tK[(k + 1) % 4], Bi = tI[(k + 1) % 4], Ai = tI[k], o = (n * 4 + k) * 18;
              tP.array.set([A.x, A.y, A.z, B.x, B.y, B.z, Bi.x, Bi.y, Bi.z, A.x, A.y, A.z, Bi.x, Bi.y, Bi.z, Ai.x, Ai.y, Ai.z], o);
              for (let v = 0; v < 6; v++) tC.array.set([wC.r, wC.g, wC.b], o + v * 3);
            }
            n++; next += TUN_STEP;
          }
          along += l;
        }
      }
      tunnel.visible = n > 0; tunnel.geometry.setDrawRange(0, n * 24); tP.needsUpdate = tC.needsUpdate = true;
    }
    const blinkMat = shines(new THREE.MeshBasicMaterial({ color: 0xffb300 })), blinkGeo = new THREE.BoxGeometry(0.9, 0.9, 1);
    function blinkers(m, spec) {
      const [L, W, y] = { car: [12.6, 3.7, 2.9], taxi: [12.6, 3.7, 2.9], pickup: [15, 3.9, 3.4], van: [15, 3.95, 3.6], bus: [33.4, 4.3, 3], moto: [5.4, 1.2, 2.8], tractor: [11, 4.2, 3.8], trailer: [29.6, 4.2, 3.4] }[spec.kind] || [12.6, 3.7, 2.9], out = {};
      [['L', -1], ['R', 1]].forEach(([k, s]) => { const g = new THREE.Group(); [-L / 2, L / 2].forEach(x => { const b = new THREE.Mesh(blinkGeo, blinkMat); b.position.set(x, y, s * (W - 0.2)); if (spec.kind === 'moto') b.scale.setScalar(0.6); g.add(b); }); g.visible = false; m.add(g); out[k] = g; });
      return out;
    }

    /* ═══════════════ the camera ═══════════════ */
    const cam = { tx: 0, tz: 0, yaw: 0, pitch: 0.74, dist: 800, follow: null, carUp: false, min: 45, max: 3000 };
    global.addEventListener('backseat-options', e => { if (e.detail && e.detail.k === 'view') cam.carUp = e.detail.v === 'car'; });      // (🧭 ⇄ 🚗 at once, from the dashboard)
    const ZOOM_MAX = 48, FOLLOW_MIN = 14;                   // following the car or the walker: how close it comes before the view goes through their eyes
    const cur = {};                                          // where it really is: it glides to cam
    let on = true, dtNow = 0.016, base = 800, homeZ = 0;
    const HOME = () => (camera.aspect < 1.25 ? 0.92 : 0.74);      // how steeply it looks down at first: a square map wants it steeper
    function fitDist() {                                     // how far back to be for the whole map (and what stands at its far edge) to show
      const W = COLS * CELL, D = ROWS * CELL, c = new THREE.PerspectiveCamera(camera.fov, camera.aspect || 1, 1, 9000), P = HOME(), v = new THREE.Vector3(); let best = { d: 1e9, tz: D / 2 };
      const pts = [[0, 0, 0], [W, 0, 0], [0, 46, 30], [W, 46, 30], [0, -8, D], [W, -8, D]];
      for (let q = 0; q <= 8; q++) {                         // looking at the middle, or a little nearer: whichever lets the map be biggest
        const tz = D * (0.48 + q * 0.02); let lo = 100, hi = 8000;
        for (let i = 0; i < 22; i++) {
          const d = (lo + hi) / 2; c.position.set(W / 2, Math.sin(P) * d, tz + Math.cos(P) * d); c.lookAt(W / 2, 4, tz); c.updateMatrixWorld();
          if (pts.every(p => { v.set(...p).project(c); return Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.96 && v.z < 1; })) hi = d; else lo = d;
        }
        if (hi < best.d - 1) best = { d: hi, tz };
      }
      homeZ = best.tz; return best.d;
    }
    let panTool = false;                                     // ✋ a drag moves the map
    function fit(jump) { setFp(false); if (cam.follow) cam.follow.px = cam.follow.pz = 0; base = fitDist(); Object.assign(cam, { tx: COLS * CELL / 2, tz: homeZ, dist: base, pitch: HOME(), yaw: 0, max: base * 1.6 }); if (cam.follow) cam.follow.dist = 150; if (jump) Object.assign(cur, { tx: cam.tx, tz: cam.tz, yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist }); pct(); }
    /* house-drive.js says where to look while it drives: { x, y, zoom, ang (how far the map is turned, car up), lift } */
    const dcam = () => (cam.follow && drive && HouseCity.driveCam) || null, followAt = z => Math.max(FOLLOW_MIN, 0.6 * Math.max(COLS, ROWS) * CELL / z / (2 * Math.tan(camera.fov * Math.PI / 360)));      // how far back for that zoom: about what the flat map shows, a little nearer
    const farOut = D => D.zoom < 1.08;                       // zoomed all the way out: the whole map
    function pct() {
      const D = dcam(), e = $('zoomPct'), d = cam.follow ? cam.follow.dist : cam.dist; if (e && on) { e.textContent = fp.on ? '👁' : Math.round((D ? D.zoom : base / d) * 100) + '%'; e.style.fontSize = fp.on ? '17px' : ''; e.title = fp.on ? 'Through the driver’s eyes' : ''; }
      const a = $('zoomInBtn'), b = $('zoomOutBtn'); if (on && a) a.disabled = cam.follow ? fp.on : d <= cam.min + 0.5; if (on && b) b.disabled = fp.on ? false : D ? D.zoom < 1.01 : d >= cam.max - 0.5;
    }
    function zoom(f) {
      const D = dcam(); if (cam.follow && drive && fpStep(f, D ? D.zoom > ZOOM_MAX - 0.1 : cam.follow.dist <= FOLLOW_MIN + 0.5)) return;
      if (D) { const z = clamp(D.zoom * f, 1, ZOOM_MAX); mapView.z *= z / D.zoom; D.zoom = z; pct(); return; }        // (the car's own zoom: it keeps it)
      if (cam.follow) cam.follow.dist = clamp(cam.follow.dist / f, FOLLOW_MIN, cam.max); else cam.dist = clamp(cam.dist / f, cam.min, cam.max); pct();
    }
    /* ── 👁 through the driver's eyes: one zoom step past the nearest view from behind (zoom out, and it
       is over). fp: { on, k (0: the view from behind … 1: the driver's), yaw, pitch (where the driver
       looks, from straight ahead: a drag, or ↺ ↻; it comes back by itself), hold (for how long yet) } */
    const fp = { on: false, k: 0, yaw: 0, pitch: 0, hold: 0, tip: 0, more: 0, at: 0 };
    const EYES = { car: [0.5, 4.95, -1.35], taxi: [0.5, 4.95, -1.35], pickup: [2.2, 5.6, -1.5], van: [3.1, 6.3, -1.7], bus: [17.35, 6.5, -1.9], moto: [1.25, 6.45, 0], tractor: [4.3, 7.4, -1.8], boat: [-1.5, 4.6, 0], tug: [0.5, 8, 0], ferry: [10, 11, 0], cargo: [-33, 18, 0], heli: [7.9, 4.3, 0], loco: [7.2, 9.6, -2.2], plane: [6.6, 7.3, 0], jet: [25.8, 5.2, 0] };      // (the aircraft: just in front of the windscreen, so no glass is in the way)      // in the model: forward, up, to the right
    const FOV = camera.fov, eyeP = new THREE.Vector3(), eyeQ = new THREE.Quaternion(), fpLook = new THREE.Quaternion(), eyeE = new THREE.Euler(0, 0, 0, 'YXZ');
    function setFp(v) {
      v = !!v && !!(cam.follow && drive); if (v === fp.on) return; fp.on = v; HouseCity.firstPerson = v; fp.more = 0; fp.at = performance.now(); fp.yaw = fp.pitch = 0;
      if (cam.follow) { cam.follow.px = cam.follow.pz = 0; cam.follow.t = 0; } document.body.classList.toggle('first-person', v); pct();
    }
    /* a zoom at the end of the way: a little more than the last step was needed, so that a wheel that runs on does not go in and out */
    function fpStep(f, near) {
      const now = performance.now(); if (now - fp.at > 600 || fp.more * Math.log(f) < 0) fp.more = 0;
      if (!fp.on && !(near && f > 1)) { fp.more = 0; fp.at = now; return false; }
      if (fp.on && f >= 1) return true;
      fp.more += Math.log(f); fp.at = now; if (Math.abs(fp.more) > 0.3) setFp(!fp.on); return true;
    }
    /* the meadow outside the map: from down here the edge of the board would be a cliff */
    const yon = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ color: '#86c766' })); yon.visible = false; yon.userData.of = ''; scene.add(yon);
    /* street signs at the crossings, as down here the names on the road are hard to read: two poles at
       each, and on each a green plate for each street, which runs the way its street goes */
    const plates = new THREE.Group(), plateMat = new Map(), plateGeo = new THREE.PlaneGeometry(1, 1), postGeo = new THREE.CylinderGeometry(0.22, 0.26, 1, 8); plates.visible = false; world.add(plates); let plateSig = '';
    function plate(text) {
      let q = plateMat.get(text); if (q) return q;
      const cv = document.createElement('canvas'), H = 128, f = "700 84px -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"; let x = cv.getContext('2d'); x.font = f;
      cv.width = Math.ceil(x.measureText(text).width + 56); cv.height = H; x = cv.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, cv.width, H); x.fillStyle = '#0b6b3a'; x.fillRect(6, 6, cv.width - 12, H - 12);
      x.font = f; x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, cv.width / 2, H / 2 + 5);
      q = { W: cv.width / H, mat: shines(new THREE.MeshBasicMaterial({ map: texture(cv) }), 0.2) }; plateMat.set(text, q); return q;
    }
    function putPlates() {
      const L = []; if (streetNamesOn) for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { if (grid[r][c].kind !== 'road' || !isCrossing(r, c)) continue; const h = streetName(r, c, 'EW'), v = streetName(r, c, 'NS'); if (h && v && h !== v && !streetLabelsOff.has(h) && !streetLabelsOff.has(v)) L.push([r, c, h, v]); }
      const sg = dims + JSON.stringify(L); if (sg === plateSig) return; plateSig = sg; plates.clear();
      L.forEach(([r, c, h, v]) => [-1, 1].forEach(s => {
        const x = (c + 0.5) * CELL + s * (HALF + 3), z = (r + 0.5) * CELL + s * (HALF + 3), post = new THREE.Mesh(postGeo, MAT.pole); post.scale.y = 11.4; post.position.set(x, 5.7, z); plates.add(post);
        [[h, 0, 10.4], [v, Math.PI / 2, 7.8]].forEach(([t, a, y]) => { const q = plate(t), T = 2.5; [0, Math.PI].forEach(b => { const m = new THREE.Mesh(plateGeo, q.mat); m.scale.set(q.W * T, T, 1); m.rotation.y = a + b; m.position.set(x + Math.sin(a + b) * 0.3, y, z + Math.cos(a + b) * 0.3); plates.add(m); }); });
      }));
    }
    function eyes(dt) {                                       // after the car has moved
      if (!drive && fp.on) setFp(false);
      fp.k = drive ? clamp(fp.k + (fp.on ? 1 : -1) * dt / 0.7, 0, 1) : 0; yon.visible = plates.visible = fp.k > 0.4; if (plates.visible && (!plateSig || tick % 30 === 0)) putPlates();
      if (!fp.k) { if (camera.fov !== FOV) { camera.fov = FOV; camera.updateProjectionMatrix(); } return; }
      if (yon.visible && yon.userData.of !== dims) {
        yon.userData.of = dims; const W = COLS * CELL, D = ROWS * CELL, B = 3500, y = -0.3, q = (x0, z0, x1, z1) => [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
        yon.geometry.dispose(); yon.geometry = quadGeo([q(-B, -B, W + B, 0), q(-B, D, W + B, D + B), q(-B, 0, 0, D), q(W, 0, W + B, D)]);
      }
      if (act || two) fp.hold = 0.5; else if ((fp.hold -= dt) < 0) { const e = Math.exp(-dt * 5); fp.yaw *= e; fp.pitch *= e; }
      const m = drive.m, e = smooth(fp.k); let up = 0;
      let roll = 0;
      if (m) { const v = EYES[drive.kind] || EYES.car; m.updateMatrixWorld(); eyeP.set(v[0], v[1], v[2]).applyMatrix4(m.matrixWorld); up = m.rotation.z; if (/^(heli|plane|jet)$/.test(drive.kind)) roll = -m.rotation.x; }      // (✈️ 🚁 banking: the view banks with it)
      else eyeP.set(drive.x + Math.cos(drive.a) * 0.5, (walker ? walker.y + (walker.airH || 0) + 6.4 * walker.look.size * (walker.eyeK || 1) : 6.4), drive.z + Math.sin(drive.a) * 0.5);
      fp.tip += (up - fp.tip) * (1 - Math.exp(-dt * 12)); fp.roll = (fp.roll || 0) + (roll - (fp.roll || 0)) * (1 - Math.exp(-dt * 12));
      if (m && /^(heli|plane|jet)$/.test(drive.kind)) {             // ✈️ 🚁 the aircraft: its own way round, whatever that is (looped, rolled, upside down), and a look about
        eyeQ.copy(m.quaternion).multiply(fpLook.setFromEuler(eyeE.set(-0.06 + fp.pitch, -Math.PI / 2 + fp.yaw, 0)));
      } else eyeQ.setFromEuler(eyeE.set(clamp(fp.tip - 0.06 + fp.pitch, -1.4, 1.4), -drive.a - Math.PI / 2 + fp.yaw, fp.roll));
      camera.position.lerp(eyeP, e); camera.quaternion.slerp(eyeQ, e);
      const wide = clamp(2 * Math.atan(Math.tan(0.68) / camera.aspect) * 180 / Math.PI, 48, 74);       // (about 78° from side to side, where the map's shape allows it)
      camera.fov = FOV + (wide - FOV) * e; camera.near = Math.max(0.35, camera.near * (1 - e)); camera.far = 5000; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      if (e > 0.5) { const face = (o, x, z) => { const a = Math.atan2(camera.position.x - x, camera.position.z - z); o.rotation.y = a; return a; }; emojis.forEach(q => { const g = q.parent.position; q.userData.blob.rotation.y = face(q, g.x, g.z); }); pins.forEach(g => face(g, g.position.x, g.position.z)); flags.forEach(q => face(q, q.position.x, q.position.z)); }
    }
    function place(dt) {
      let T = cam, rate = 14, sink = 0; const F = cam.follow, D = dcam();
      if (F && drive) {
        const ch = fp.on || (D ? D.ang != null : cam.carUp), yaw = !ch ? cam.yaw : D && D.ang != null ? D.ang * Math.PI / 180 : -drive.a - Math.PI / 2, ahead = ch ? 22 : 0, dist = D ? followAt(D.zoom) : F.dist, whole = !!D && farOut(D);
        if (ch && !F.tilted) cam.pitch = Math.min(cam.pitch, 0.5);
        if (whole) T = { tx: COLS * CELL / 2, tz: homeZ, yaw: cam.yaw, pitch: Math.max(cam.pitch, HOME()), dist: base };
        else { const k = ahead * dist / 150, x = D ? D.x : drive.x, z = D ? D.y : drive.z; T = { tx: x - Math.sin(yaw) * k, tz: z - Math.cos(yaw) * k, yaw, pitch: cam.pitch, dist }; cam.tx = drive.x; cam.tz = drive.z; }
        /* ✋ moved away from the car: till it has driven on a little */
        if (F.px || F.pz) { if (!panTool && !act && !two && Math.hypot(drive.x - F.ax, drive.z - F.az) > 12) { const e = Math.exp(-dt * 3); F.px *= e; F.pz *= e; if (Math.hypot(F.px, F.pz) < 0.05) F.px = F.pz = 0; } T.tx += F.px; T.tz += F.pz; if (T === cam) T = cam; }
        sink = whole ? 0 : /^(heli|plane|jet)$/.test(drive.kind) ? Math.max(0, (drive.y || 0) - hAt(drive.x, drive.z)) : clamp(Math.min(0, (drive.y || 0) - hAt(drive.x, drive.z)), -90, 0) * (F.px || F.pz ? 0 : 1);      // (🚁 up in the air with it)
        /* house-drive.js has smoothed it all already (and 🎢 inertia lives in that): so glide only into a new view, then follow it exactly */
        const key = (whole ? 'w' : 'f') + (ch ? 'c' : 'n') + (D ? '' : '-'); if (F.key !== key) { F.key = key; F.t = 0; } F.t = (F.t || 0) + (dt || 0);
        rate = D && !whole ? 5 + 400 * Math.pow(clamp((F.t - 0.3) / 1.2, 0, 1), 3) : 5;
        if (D && (Math.abs(D.zoom - (F.z || 0)) > 0.005 || tick % 20 === 0)) { F.z = D.zoom; pct(); }
      }
      const k = cur.dist == null || !dt ? 1 : 1 - Math.exp(-dt * rate);
      const dy = cur.yaw == null ? 0 : Math.atan2(Math.sin(T.yaw - cur.yaw), Math.cos(T.yaw - cur.yaw));
      if (k === 1) Object.assign(cur, { tx: T.tx, tz: T.tz, yaw: T.yaw, pitch: T.pitch, dist: T.dist });
      else { const soft = Math.min(k, 1 - Math.exp(-dt * 14)); cur.yaw += dy * (F && !cam.carUp && !(D && D.ang != null) ? soft : k); cur.pitch += (T.pitch - cur.pitch) * soft; ['tx', 'tz', 'dist'].forEach(q => { cur[q] += (T[q] - cur[q]) * k; }); }
      sink += hAt(T.tx, T.tz);                           // (on a hill: up there)
      cur.y = (cur.y || 0) + (sink - (cur.y || 0)) * (dt ? 1 - Math.exp(-dt * 6) : 1);                    // down in a deep tunnel with the car
      const c = Math.cos(cur.pitch) * cur.dist;
      HouseCity.viewYaw = cur.yaw;                           // (which way up the screen is: the walker's arrows go by it)
      camera.position.set(cur.tx + Math.sin(cur.yaw) * c, Math.sin(cur.pitch) * cur.dist + cur.y, cur.tz + Math.cos(cur.yaw) * c); camera.lookAt(cur.tx, 4 + cur.y, cur.tz);
      camera.near = Math.max(2, cur.dist * 0.04); camera.far = cur.dist + 4000;
      /* full screen: the controls cover part of the map, so the picture moves over by half of that */
      const L = D && D.lift ? D.lift / 2 : 0, w = size.w, h = size.h; if (L) camera.setViewOffset(w, h, 0, L, w, h); else if (camera.view && camera.view.enabled) camera.clearViewOffset();
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      /* the places and their pins turn to face you, standing up */
      const ry = cur.yaw; emojis.forEach(m => { m.rotation.y = ry; m.userData.blob.rotation.y = ry; }); pins.forEach(g => { g.rotation.y = ry; g.position.y = g.userData.top + 1.5 + Math.sin(performance.now() / 420) * 1.2; });
    }

    /* ═══════════════ the pointer ═══════════════
       A point on the screen → a point on the map → the engine's own square, label or pin, which
       gets the same pointer events it would get on the flat map. */
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hitP = new THREE.Vector3(), floor = new THREE.Plane(UP, 0);
    function aim(x, y) { const b = canvas.getBoundingClientRect(); ndc.set((x - b.left) / b.width * 2 - 1, 1 - (y - b.top) / b.height * 2); ray.setFromCamera(ndc, camera); return ray; }
    const bed = new THREE.Plane(UP, RIVER_DROP);
    function ground(x, y) {
      aim(x, y); if (!ray.ray.intersectPlane(floor, hitP)) return null;
      if (HouseCity.heights) {                           // on the hills: walk along the ray to where it meets them
        const o = ray.ray.origin, d = ray.ray.direction; if (d.y > -1e-4) return { x: hitP.x, y: hitP.z };
        let t = (o.y - hAt(hitP.x, hitP.z)) / -d.y;
        for (let i = 0; i < 12; i++) { const px = o.x + d.x * t, pz = o.z + d.z * t, e = o.y + d.y * t - hAt(px, pz); if (Math.abs(e) < 0.02) break; t += e / -d.y * 0.7; }
        hitP.set(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
      }
      return { x: hitP.x, y: hitP.z };
    }
    function cellAt(x, y) { let p = ground(x, y); if (!p) return null; if (ray.ray.intersectPlane(bed, hitP) && groundAt(hitP.x, hitP.z) < -RIVER_DROP * 0.9 && groundAt(p.x, p.y) < 0) p = { x: hitP.x, y: hitP.z }; const r = Math.floor(p.y / CELL), c = Math.floor(p.x / CELL); return inGrid(r, c) ? { r, c } : null; }
    function under(x, y) {                                     // what the finger is on
      aim(x, y); const g = ground(x, y);
      const ph = ray.intersectObjects(pins, true)[0]; if (ph) { const u = ph.object.parent.userData; return cellPin(u.r, u.c); }
      aim(x, y); const eh = ray.intersectObjects(emojis, false)[0];
      if (eh) { const u = eh.object.userData, q = eh.object.worldToLocal(eh.point.clone()); if (Math.abs(q.x) < u.W * 0.43) return cellHit(u.r, u.c); }
      if (!g) return null;
      for (let i = activeLabels.length - 1; i >= 0; i--) {
        const t = activeLabels[i].group.querySelector('text'), x0 = +attr(t, 'x'), y0 = +attr(t, 'y'), v = t.hasAttribute('transform'), b = t.getBBox(), hw = b.width / 2 + 2, hh = b.height / 2;
        if (Math.abs(g.x - x0) < (v ? hh : hw) && Math.abs(g.y - y0) < (v ? hw : hh)) return activeLabels[i].group;
      }
      const c = cellAt(x, y); return c ? cellHit(c.r, c.c) : null;
    }
    /* the engine asks the page what is under the pointer: on the 3D map, its square */
    const E0 = document.elementsFromPoint.bind(document), E1 = document.elementFromPoint.bind(document);
    document.elementsFromPoint = (x, y) => { const l = [...E0(x, y)]; if (!on) return l; const i = l.indexOf(canvas); if (i < 0) return l; const c = cellAt(x, y); l.splice(i, l.length, ...(c ? [cellHit(c.r, c.c), svg] : [])); return l; };
    document.elementFromPoint = (x, y) => { const e = E1(x, y); if (!on || e !== canvas) return e; const c = cellAt(x, y); return c ? cellHit(c.r, c.c) : e; };
    const flat = { pt: global.screenToSvgPoint, zoom: global.zoomCentre, reset: global.resetMapView };
    global.screenToSvgPoint = (x, y) => on ? (ground(x, y) || { x: 0, y: 0 }) : flat.pt(x, y);
    global.zoomCentre = f => on ? zoom(f) : flat.zoom(f);
    global.resetMapView = () => { flat.reset(); if (on) fit(); };

    function pass(type, el, e) {
      if (!el || !el.isConnected) return;
      if (!el.__held) { el.__held = true; const S = Element.prototype.setPointerCapture, Rl = Element.prototype.releasePointerCapture; el.setPointerCapture = function (id) { if (!on) return S.call(this, id); }; el.releasePointerCapture = function (id) { if (!on) return Rl.call(this, id); }; }      // (the canvas holds the pointer while the 3D map is on; back on the flat map, the square does again)
      const ev = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, button: type === 'pointerdown' ? 0 : -1, buttons: type === 'pointerup' ? 0 : 1 });
      ev.__replay = true; el.dispatchEvent(ev);                                   // __replay: not for the flat map's own pan and zoom
    }
    /* ═══════════════ ⛰️ RAISE / LOWER (the Terrain drawer) ═══════════════
       Point at a corner, an edge or a square (the drawer's Pick) and drag up or down. Smoothness: how far round it the
       ground goes along (in squares), less the further it is. What moves lights up: a dot on each corner, as bright as
       it moves (the corners held to it — a road's other side, a flat square's corners — as much as the one they follow). */
    const raiseOn = () => on && !!(HouseCity.raising && HouseCity.raising()) && CITY_CFG.editor !== false && !driving();
    const pickMode = () => { const b = document.querySelector('#raisePick [aria-checked="true"]'); return b ? b.dataset.pick : 'vertex'; };
    const smoothness = () => { const e = $('raiseSmooth'); return e ? +e.value || 0 : 0; };
    const raiseHover = { pick: null, sig: '' };
    (() => {
      const pk = $('raisePick'), sm = $('raiseSmooth'), out = $('raiseSmoothOut');
      if (pk) pk.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { pk.querySelectorAll('button').forEach(q => q.setAttribute('aria-checked', String(q === b))); raiseHover.sig = ''; }));
      if (sm) { const show = () => { if (out) out.textContent = sm.value; raiseHover.sig = ''; }; sm.addEventListener('input', show); show(); }
    })();
    const raiseDots = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: { px: { value: 400 } },
      vertexShader: 'attribute float a; attribute float s; varying float vA; varying float vS; uniform float px; void main(){ vA = a; vS = s; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(s * px / -mv.z, 3.0, 40.0); }',
      fragmentShader: 'varying float vA; varying float vS; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; vec3 c = mix(vec3(1.0, 0.5, 0.08), vec3(1.0), smoothstep(0.55, 0.75, r) * (1.0 - smoothstep(0.85, 1.0, r))); gl_FragColor = vec4(c, vA * (1.0 - smoothstep(0.88, 1.0, r))); }'
    }));
    raiseDots.frustumCulled = false; raiseDots.renderOrder = 20; raiseDots.visible = false; scene.add(raiseDots);
    const raiseLine = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xff7f11, transparent: true, depthTest: false }));
    raiseLine.frustumCulled = false; raiseLine.renderOrder = 21; raiseLine.visible = false; scene.add(raiseLine);
    const raiseFill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xff8f2a, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    raiseFill.frustumCulled = false; raiseFill.renderOrder = 19; raiseFill.visible = false; scene.add(raiseFill);
    // what the pointer is on: { kind, verts: [corner index…], key }
    function raisePick(x, y) {
      const g = ground(x, y); if (!g) return null;
      const fx = g.x / CELL, fz = g.y / CELL, W = COLS + 1, kind = pickMode();
      if (fx < -0.3 || fz < -0.3 || fx > COLS + 0.3 || fz > ROWS + 0.3) return null;
      const ci = v => clamp(v, 0, COLS), cj = v => clamp(v, 0, ROWS);
      if (kind === 'vertex') { const i = ci(Math.round(fx)), j = cj(Math.round(fz)); return { kind, verts: [j * W + i], key: 'v' + i + ',' + j }; }
      if (kind === 'tile') { const i = clamp(Math.floor(fx), 0, COLS - 1), j = clamp(Math.floor(fz), 0, ROWS - 1), k = j * W + i; return { kind, verts: [k, k + 1, k + W, k + W + 1], key: 't' + i + ',' + j, i, j }; }
      const ri = Math.round(fx), rj = Math.round(fz);
      if (Math.abs(fz - rj) < Math.abs(fx - ri)) { const i = clamp(Math.floor(fx), 0, COLS - 1), j = cj(rj), k = j * W + i; return { kind, verts: [k, k + 1], key: 'h' + i + ',' + j }; }
      const i = ci(ri), j = clamp(Math.floor(fz), 0, ROWS - 1), k = j * W + i; return { kind, verts: [k, k + W], key: 'e' + i + ',' + j };
    }
    // how much each corner moves: 1 on the pick, falling off over `smoothness` squares
    function raiseWeights(p) {
      const W = COLS + 1, N = W * (ROWS + 1), w = new Float32Array(N), R = smoothness(), sel = p.verts.map(k => [k % W, Math.floor(k / W)]);
      for (let k = 0; k < N; k++) {
        const i = k % W, j = Math.floor(k / W); let d = 1e9; for (const [a, b] of sel) d = Math.min(d, Math.hypot(i - a, j - b));
        w[k] = d < 1e-6 ? 1 : R > 0 && d < R + 1 ? 0.5 + 0.5 * Math.cos(Math.PI * d / (R + 1)) : 0;
      }
      return HouseCity.classWeights ? HouseCity.classWeights(w) : w;      // and the corners held to them, as they will move
    }
    const cornerAt = k => { const W = COLS + 1, x = (k % W) * CELL, z = Math.floor(k / W) * CELL; return [x, hAt(x, z) + 0.6, z]; };
    function drawRaise(p, w) {
      if (!p) { raiseDots.visible = raiseLine.visible = raiseFill.visible = false; return; }
      const P = [], A = [], S = [], sel = new Set(p.verts);
      for (let k = 0; k < w.length; k++) if (w[k] > 0.02) { P.push(...cornerAt(k)); A.push(sel.has(k) ? 1 : 0.15 + 0.8 * w[k]); S.push(sel.has(k) ? 9 : 6); }
      const g = raiseDots.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('a', new THREE.Float32BufferAttribute(A, 1)); g.setAttribute('s', new THREE.Float32BufferAttribute(S, 1));
      raiseDots.material.uniforms.px.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
      raiseDots.visible = P.length > 0;
      const L = [], n = 8, W = COLS + 1, seg = (a, b) => { for (let q = 0; q < n; q++) { const t0 = q / n, t1 = (q + 1) / n, x0 = a[0] + (b[0] - a[0]) * t0, z0 = a[1] + (b[1] - a[1]) * t0, x1 = a[0] + (b[0] - a[0]) * t1, z1 = a[1] + (b[1] - a[1]) * t1; L.push(x0, hAt(x0, z0) + 0.6, z0, x1, hAt(x1, z1) + 0.6, z1); } };
      const xy = k => [(k % W) * CELL, Math.floor(k / W) * CELL];
      if (p.kind === 'edge') seg(xy(p.verts[0]), xy(p.verts[1]));
      if (p.kind === 'tile') { const [a, b, c, d] = p.verts.map(xy); seg(a, b); seg(b, d); seg(d, c); seg(c, a); }
      raiseLine.geometry.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); raiseLine.visible = L.length > 0;
      if (p.kind === 'tile') {
        const F = [], x0 = p.i * CELL, z0 = p.j * CELL, m = 6, at = (u, v) => { const x = x0 + u * CELL / m, z = z0 + v * CELL / m; return [x, hAt(x, z) + 0.9, z]; };
        for (let v = 0; v < m; v++) for (let u = 0; u < m; u++) F.push([at(u, v + 1), at(u + 1, v + 1), at(u + 1, v), at(u, v)]);
        raiseFill.geometry.dispose(); raiseFill.geometry = quadGeo(F); raiseFill.visible = true;
      } else raiseFill.visible = false;
    }
    function raiseHoverAt(x, y) {
      if (!raiseOn()) { if (raiseHover.pick) { raiseHover.pick = null; raiseHover.sig = ''; drawRaise(null); } return; }
      const p = raisePick(x, y), sig = (p ? p.key : '-') + smoothness() + (HouseCity.heights ? HouseCity.heightsVersion : 0);
      if (sig === raiseHover.sig) return; raiseHover.sig = sig; raiseHover.pick = p; drawRaise(p, p ? raiseWeights(p) : null);
    }
    function raiseStart(e) {
      const p = raisePick(e.clientX, e.clientY); if (!p) return false;
      const H = HouseCity.heights;
      const hp = Math.max(200, canvas.getBoundingClientRect().height), g = ground(e.clientX, e.clientY), dist = g ? camera.position.distanceTo(new THREE.Vector3(g.x, hAt(g.x, g.y), g.y)) : cur.dist;
      act = { mode: 'raise', p, w: raiseWeights(p), raw: null, from: H ? Float32Array.from(H) : new Float32Array((COLS + 1) * (ROWS + 1)), y: e.clientY, k: 2 * dist * Math.tan(camera.fov * Math.PI / 360) / hp };      // (a pixel up the screen: about as much as it is there)
      raiseHover.pick = p; drawRaise(p, act.w); return true;
    }
    function raiseMove(e) { const dy = (act.y - e.clientY) * act.k; HouseCity.moveHeights(act.from, act.w, dy); drawRaise(act.p, act.w); }
    function raiseEnd() { if (HouseCity.heightsDone) HouseCity.heightsDone(); raiseHover.sig = ''; }
    canvas.addEventListener('pointerleave', () => { if (!act) { raiseHover.pick = null; raiseHover.sig = ''; drawRaise(null); } });
    const fingers = new Map(); let act = null, two = null;
    const driving = () => document.body.classList.contains('is-driving'), tapTool = () => currentTool === 'path' || currentTool === 'pin' || currentTool === 'label';
    const panBy = (x0, y0, x1, y1) => { if (fp.on) { orbit(x1 - x0, y1 - y0); return; } const a = ground(x0, y0), b = ground(x1, y1); if (!a || !b) return; const l = Math.hypot(a.x - b.x, a.y - b.y), m = cur.dist * 0.12, k = l > m ? m / l : 1, F = cam.follow;
      if (F) { const far = Math.max(COLS, ROWS) * CELL; if (!drive) return; F.px = clamp((F.px || 0) + (a.x - b.x) * k, -far, far); F.pz = clamp((F.pz || 0) + (a.y - b.y) * k, -far, far); F.ax = drive.x; F.az = drive.z; cur.tx += (a.x - b.x) * k; cur.tz += (a.y - b.y) * k; return; }
      cam.tx = clamp(cam.tx + (a.x - b.x) * k, 0, COLS * CELL); cam.tz = clamp(cam.tz + (a.y - b.y) * k, 0, ROWS * CELL); cur.tx = cam.tx; cur.tz = cam.tz; place(0); };
    const orbit = (dx, dy) => { if (fp.on) { fp.yaw = clamp(fp.yaw - dx * 0.005, -2.7, 2.7); fp.pitch = clamp(fp.pitch - dy * 0.004, -0.8, 0.8); return; }      /* through the driver's eyes: one looks the way one drags */ if (cam.follow && Math.abs(dy) > 0) cam.follow.tilted = true; cam.yaw -= dx * 0.007; cam.pitch = clamp(cam.pitch + dy * 0.005, 0.2, 1.45); };
    const begin = () => { if (act && act.mode === 'wait') { clearTimeout(act.timer); act.mode = 'edit'; pass('pointerdown', act.el, act.e0); } };
    const pair = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x) }; };
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault(); canvas.focus({ preventScroll: true }); if (document.activeElement && document.activeElement.blur && document.activeElement !== canvas) document.activeElement.blur();
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* a made-up event */ }
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) { if (act) { clearTimeout(act.timer); if (act.mode === 'edit') pass('pointercancel', act.el, e); if (act.mode === 'raise') { HouseCity.moveHeights(act.from, act.w, 0); raiseEnd(); } act = null; } two = pair(); return; }
      if (fingers.size > 2) return;
      const space = document.body.classList.contains('space-pan');
      if (e.button === 2 && !e.shiftKey || e.button === 1 && e.shiftKey || (space || panTool) && e.button === 0) { act = { mode: 'pan', x: e.clientX, y: e.clientY }; return; }
      if (e.button === 1 || e.button === 2) { act = { mode: 'orbit', x: e.clientX, y: e.clientY }; return; }
      if (raiseOn() && e.button === 0) { if (raiseStart(e)) return; act = { mode: 'orbit', x: e.clientX, y: e.clientY }; return; }      // ⛰️ off the map: turn the view
      const el = driving() || !CITY_CFG.editor && !document.body.classList.contains('is-dropping') ? null : under(e.clientX, e.clientY);
      if (!el) { act = { mode: 'orbit', x: e.clientX, y: e.clientY }; return; }       // off the map, or driving: turn the view
      const touch = e.pointerType === 'touch', e0 = { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: e.pointerType };
      act = { mode: 'wait', el, e0, x: e.clientX, y: e.clientY, tap: tapTool() && !el.classList.contains('street-label') && el.tagName !== 'g' };
      if (act.tap) return;                                                             // Path, Label and Pin: a tap works, a drag moves the map
      if (touch) act.timer = setTimeout(begin, 120); else begin();                     // (a finger waits a moment, in case a second one is coming)
    });
    canvas.addEventListener('pointermove', e => {
      const f = fingers.get(e.pointerId); if (!f) { if (!e.buttons) raiseHoverAt(e.clientX, e.clientY); return; } const x0 = f.x, y0 = f.y; f.x = e.clientX; f.y = e.clientY;
      if (act && act.mode === 'raise' && !two) { raiseMove(e); return; }
      if (two) {
        if (fingers.size < 2) return; const q = pair(); zoom(q.d / two.d); if (fp.on) { two = q; return; }
        let t = q.a - two.a; t = Math.atan2(Math.sin(t), Math.cos(t)); cam.yaw += t; cur.yaw = cam.follow ? cur.yaw : cam.yaw; panBy(two.x, two.y, q.x, q.y); two = q; return;
      }
      if (!act) return;
      if (act.mode === 'wait') {
        if (Math.hypot(e.clientX - act.x, e.clientY - act.y) < 8) return;
        if (act.tap) act.mode = 'pan'; else begin();
      }
      if (act.mode === 'pan' && panTool) canvas.style.cursor = 'grabbing';
      if (act.mode === 'pan') panBy(x0, y0, e.clientX, e.clientY);
      else if (act.mode === 'orbit') orbit(e.clientX - x0, e.clientY - y0);
      else if (act.mode === 'edit') pass('pointermove', act.el, e);
    });
    const lift = e => {
      if (panTool) canvas.style.cursor = 'grab';
      if (!fingers.delete(e.pointerId)) return;
      if (two) { if (fingers.size < 2) two = null; act = null; return; }
      if (!act) return; const up = e.type === 'pointerup';
      if (act.mode === 'raise') { raiseEnd(); act = null; return; }
      if (act.mode === 'wait' && up) begin();
      if (act.mode === 'edit') pass(up ? 'pointerup' : 'pointercancel', act.el, e);
      clearTimeout(act.timer); act = null;
    };
    canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('wheel', e => {
      e.preventDefault(); const u = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, f = Math.exp(-e.deltaY * u * (e.ctrlKey ? 0.01 : 0.0015));
      if (cam.follow) { zoom(f); return; }
      const d0 = cam.dist, g = ground(e.clientX, e.clientY); zoom(f);                    // toward the pointer
      if (g) { const k = 1 - cam.dist / d0; cam.tx = clamp(cam.tx + (g.x - cam.tx) * k, 0, COLS * CELL); cam.tz = clamp(cam.tz + (g.y - cam.tz) * k, 0, ROWS * CELL); }
    }, { passive: false });
    document.addEventListener('keydown', e => {
      const t = e.target; if (!on || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable) || driving() || cam.follow) return;
      if ((e.key === 'p' || e.key === 'P') && $('panBtn') && !e.ctrlKey && !e.metaKey && !e.altKey) { $('panBtn').click(); e.preventDefault(); return; }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (step) { if (t && t.closest && t.closest('[role="radiogroup"], [role="tablist"], [role="menu"], [role="listbox"]')) return; view.pan(...step); e.preventDefault(); return; }
      if (e.key === 'q' || e.key === 'Q') view.turn(Math.PI / 8); else if (e.key === 'e' || e.key === 'E') view.turn(-Math.PI / 8); else return;
      e.preventDefault();
    });

    /* ═══════════════ DAY AND NIGHT: the sky, the street lamps, the headlights ═══════════════ */
    const step = (a, b, x) => smooth((x - a) / (b - a));
    const skyAt = h => ({ dark: h < 12 ? 1 - step(5, 7.2, h) : step(17.6, 20.2, h), dusk: Math.min(1, Math.max(0, 1 - Math.abs(h - 18.7) / 1.5) + 0.7 * Math.max(0, 1 - Math.abs(h - 6.1) / 1.1)) });      // (as in the House Builder)
    function setHour(h) {
      hour = ((h % 24) + 24) % 24; const q = skyAt(hour); dark = q.dark; nU.uNight.value = dark * NIGHT_DARK; nU.uDusk.value = q.dusk * DUSK_TINT * (1 - dark * 0.6);
      sun.intensity = 1.75 * (1 - 0.8 * dark); air.intensity = 1.75 * (1 + 0.28 * dark); sunAt();                       // (at night the moon: a weak light)
    }
    /* stars and the moon: far away, round the camera */
    const heaven = (() => {
      let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, P = [], S = [];
      for (let i = 0; i < 700; i++) { const y = 0.02 + rnd() * 0.98, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y); P.push(Math.cos(a) * r, y, Math.sin(a) * r); S.push(1 + rnd() * rnd() * 2.2); }
      P.push(0.62, 0.42, -0.66); S.push(34);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(S, 1));
      const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { on: { value: 0 }, px: { value: 1 } },
        vertexShader: 'attribute float size; uniform float px; varying float big; void main(){ big = size; gl_PointSize = size * px; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; gl_Position.z *= 0.99999; }',
        fragmentShader: `uniform float on; varying float big; void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard;
          if (big > 20.0) { float sea = smoothstep(0.2, 0.05, length(q - vec2(-0.12, -0.1))) + smoothstep(0.14, 0.04, length(q - vec2(0.15, 0.12))); gl_FragColor = vec4(mix(vec3(0.98, 0.96, 0.86), vec3(0.82, 0.82, 0.78), sea * 0.7), on * smoothstep(1.0, 0.92, r)); }
          else gl_FragColor = vec4(0.95, 0.97, 1.0, on * (1.0 - r * 0.6) * 0.85); }` }));
      m.frustumCulled = false; m.renderOrder = -1; m.visible = false; scene.add(m); return m;
    })();

    /* the street lamps: one at each junction and bend, and one on every other square of a straight street, where
       there is no place to park in front of; on a highway in the strip in the middle, for both sides.
       { x, z: the post, y: the ground there, ax, az: the way its arm goes, tall, two, r: how far it lights } */
    const LAMP_H = 15, streetLamps = [], lampsG = new THREE.Group(); world.add(lampsG); let lampSig = '';

    /* 🛤️ RAILS: the two steel rails of every track, standing on its sleepers (which stay painted on the ground), from
       the centre lines the engine drew the tracks along (drawTracks, above). On a road (a level crossing) they lie
       flush with it. (The trains ride on top of them: ride.) */
    const RAIL_H = 0.6, RAIL_W = 0.8, railsG = new THREE.Group(); world.add(railsG); let railSig = '';
    const railMat = new THREE.MeshLambertMaterial({ color: '#7b8189', side: THREE.DoubleSide });
    function buildRails() {
      railsG.children.slice().forEach(m => { railsG.remove(m); m.geometry.dispose(); });
      const Q = [], G2 = RAIL_GAUGE / 2;
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        if (!isRailCarrier(grid[r][c]) && !isTrainStation(grid[r][c])) continue;        // (no track here now, whatever its old drawing still holds)
        const g = cellGroup(r, c), art = g && g.querySelector('.road-art'); if (!art) continue;
        const nodes = [art, ...art.querySelectorAll('g')];
        let T = nodes.flatMap(n => (n.__tracks || []).filter(t => !t.el || t.el.isConnected));
        if (!T.length && !art.__railTry && art.innerHTML.includes(RAIL_COLOR)) {          // (drawn before this file came: once more)
          art.__railTry = true; drawRoadTile(r, c); const a2 = g.querySelector('.road-art'); if (a2) { a2.__railTry = true; T = [a2, ...a2.querySelectorAll('g')].flatMap(n => (n.__tracks || []).filter(t => !t.el || t.el.isConnected)); }
        }
        const flush = grid[r][c].kind !== 'rail' && !(grid[r][c].special || '').includes('bridge');      // (across a road)
        T.forEach(t => {
          const pts = t.pts.slice(); if (pts.length < 2) return;
          if (t.ext) { const a = pts[pts.length - 2], b = pts[pts.length - 1], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; pts.push({ x: b.x + (b.x - a.x) / l * t.ext, y: b.y + (b.y - a.y) / l * t.ext }); }
          // cut long pieces short, so that the rails follow the ground up and down
          const P = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 5)); for (let k = 1; k <= n; k++) P.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n }); }
          const nrm = i => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / l, (b.x - a.x) / l, (b.x - a.x) / l, (b.y - a.y) / l]; };
          const base = P.map((p, i) => { const n = nrm(i), y = liftAt(p.x, p.y, n[2], n[3], 'train'); return y + (y > 0.8 ? 0.14 : 0.04); });
          const h = flush ? 0.12 : RAIL_H;
          [-1, 1].forEach(sd => {
            const at = (i, o, up) => { const n = nrm(i), q = P[i], d = sd * G2 + o; return [q.x + n[0] * d, base[i] + up, q.y + n[1] * d]; };
            for (let i = 0; i < P.length - 1; i++) {
              const w = RAIL_W / 2;
              Q.push([at(i, -w, h), at(i, w, h), at(i + 1, w, h), at(i + 1, -w, h)].reverse());        // the top
              Q.push([at(i, w, 0), at(i + 1, w, 0), at(i + 1, w, h), at(i, w, h)].reverse(), [at(i, -w, h), at(i + 1, -w, h), at(i + 1, -w, 0), at(i, -w, 0)].reverse());      // the sides
            }
          });
        });
      }
      if (!Q.length) return;
      const geo = quadGeo(Q); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, railMat); m.castShadow = true; m.receiveShadow = true; railsG.add(m);
    }
    function findLamps() {
      const L = [], near = (r, c, d) => { const a = r + DIRVEC[d][0], b = c + DIRVEC[d][1]; return inGrid(a, b) ? grid[a][b] : null; };
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const g = grid[r][c], k = r + ',' + c, x = (c + 0.5) * CELL, z = (r + 0.5) * CELL; if (sinks[k] || isOverpass(g)) continue;
        const put = (dx, dz, ax, az, o) => { const q = Object.assign({ x: x + dx, z: z + dz, ax, az, y: 0, tall: LAMP_H, r: 54 }, o); (lifts[k] || []).forEach(l => { if (l.cls !== 'foot') q.y = Math.max(q.y, l.h(l.ew ? dx : dz)); }); if (!q.y && onKerb(q.x, q.z)) q.y = KERB; L.push(q); };
        if (g.kind === 'special' && g.special === 'roundabout') { put(0, 0, 1, 0, { two: true, r: 52, y: KERB }); continue; }
        if (g.kind === 'special' && /^bridge-[hv]$/.test(g.special)) { const ew = g.special === 'bridge-h', s = (r + c) % 2 ? 1 : -1; put(ew ? 0 : s * 17.4, ew ? s * 17.4 : 0, ew ? 0 : -s, ew ? -s : 0); continue; }
        if (g.kind === 'highway') { const n = roadNeighbors(r, c), ew = n.E || n.W, ns = n.N || n.S; if (!(ew && ns) && (ew ? c : r) % 2 === 0) put(0, 0, ew ? 0 : 1, ew ? 1 : 0, { two: true, tall: 18, r: 62 }); continue; }
        if (g.kind !== 'road') continue;
        const n = roadNeighbors(r, c), D = ['N', 'S', 'E', 'W'].filter(d => n[d]), ew = n.E || n.W, ns = n.N || n.S;
        if (D.length > 2) { const e = HALF + 1.6, q = Math.SQRT1_2; put(e, -e, -q, q); continue; }                                      // a junction: its north-east corner (the street signs have the two others)
        if (ew && ns) { const sx = n.E ? -1 : 1, sz = n.S ? -1 : 1, q = Math.SQRT1_2; put(sx * 7, sz * 7, -sx * q, -sz * q); continue; }            // a bend: outside it
        if (!D.length || (ew ? c : r) % 2) continue;
        const free = d => { const q = near(r, c, d); return !q || q.kind !== 'building'; }, sides = ew ? ['N', 'S'] : ['W', 'E'], first = (ew ? c : r) % 4 ? 0 : 1, d = [sides[first], sides[1 - first]].find(free);
        if (d) { const [a, b] = DIRVEC[d]; put(b * 17.6, a * 17.6, -b, -a); continue; }
        /* places on both sides: between two of them, if the street goes on there */
        for (const t of [-1, 1]) { const q = ew ? [r, c + t] : [r + t, c]; if (inGrid(...q) && grid[q[0]][q[1]].kind === 'road' && !isCrossing(...q)) { const s = first ? 1 : -1; put(ew ? t * 29.4 : s * 17.8, ew ? s * 17.8 : t * 29.4, ew ? 0 : -s, ew ? -s : 0); break; } }
      }
      return L;
    }
    const postMat = new THREE.MeshLambertMaterial({ color: '#4a535c' }), bulbMat = shines(new THREE.MeshBasicMaterial({ color: '#ffffff' })), bulbOff = new THREE.Color('#c9ced2'), bulbOn = new THREE.Color('#ffe7a8');
    function putLamps() {
      const L = findLamps(), sg = dims + JSON.stringify(L); if (sg === lampSig) return; lampSig = sg;
      lampsG.children.forEach(m => m.geometry.dispose()); lampsG.clear(); streetLamps.length = 0; L.forEach(q => streetLamps.push(q)); if (!L.length) return;
      const P = [], N = [], B = [], BN = [], M = new THREE.Matrix4(), V = new THREE.Vector3();
      const part = (g, to, tn, mx) => { const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, n = q.attributes.normal; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(mx); to.push(V.x, V.y, V.z); V.fromBufferAttribute(n, i).transformDirection(mx); tn.push(V.x, V.y, V.z); } };
      const post = {}, arm = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -2.4, 0), new THREE.Vector3(0.2, 0.3, 0), new THREE.Vector3(5.2, 0.35, 0)), 8, 0.24, 6), head = new THREE.BoxGeometry(3.2, 0.5, 1.5).translate(6.1, 0.35, 0), bulb = new THREE.BoxGeometry(2.6, 0.24, 1.15).translate(6.1, 0.02, 0), foot = new THREE.CylinderGeometry(0.6, 0.75, 1.6, 8).translate(0, 0.8, 0);
      L.forEach(q => {
        const h = q.tall, a = -Math.atan2(q.az, q.ax); q.heads = [];
        part(post[h] || (post[h] = new THREE.CylinderGeometry(0.26, 0.4, h - 2.2, 8).translate(0, (h - 2.2) / 2, 0)), P, N, M.makeTranslation(q.x, q.y, q.z)); part(foot, P, N, M);
        (q.two ? [0, Math.PI] : [0]).forEach(b => { M.makeRotationY(a + b).setPosition(q.x, q.y + h, q.z); part(arm, P, N, M); part(head, P, N, M); part(bulb, B, BN, M); V.set(6.1, -0.2, 0).applyMatrix4(M); q.heads.push([V.x, V.y, V.z]); });
      });
      [[P, N, postMat], [B, BN, bulbMat]].forEach(([p, n, mat], i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); const m = new THREE.Mesh(g, mat); m.castShadow = !i; lampsG.add(m); });
    }

    /* the light map: a shape for each light. a: x, z, and the way it shines; b: how long and how wide, what it
       is (0: round, 1: the headlights' beam, 2: the red behind a car), and how strong; c: up on a bridge (0 … 1) */
    const MAXL = 1400, liA = new THREE.InstancedBufferAttribute(new Float32Array(MAXL * 4), 4), liB = new THREE.InstancedBufferAttribute(new Float32Array(MAXL * 4), 4), liC = new THREE.InstancedBufferAttribute(new Float32Array(MAXL), 1);
    const liG = new THREE.InstancedBufferGeometry(); liG.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); liG.setIndex([0, 1, 2, 0, 2, 3]);
    [['a', liA], ['b', liB], ['c', liC]].forEach(([k, q]) => { q.setUsage(THREE.DynamicDrawUsage); liG.setAttribute(k, q); });
    const lightMesh = new THREE.Mesh(liG, new THREE.ShaderMaterial({ uniforms: { size: nU.uMapSize }, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false,
      vertexShader: `attribute vec4 a; attribute vec4 b; attribute float c; uniform vec2 size; varying vec2 q; varying vec3 kind;
        void main(){ q = vec2(b.z < 0.5 ? position.x * 2.0 - 1.0 : position.x, position.y); kind = vec3(b.z, b.w, c);
          vec2 p = a.xy + a.zw * q.x * b.x + vec2(-a.w, a.z) * q.y * b.y; gl_Position = vec4(p / size * 2.0 - 1.0, 0.0, 1.0); }`,
      fragmentShader: `varying vec2 q; varying vec3 kind;
        void main(){ float f;
          if (kind.x < 0.5) { f = clamp(1.0 - length(q), 0.0, 1.0); f = min(1.0, f * f * (3.0 - 2.0 * f) * 1.45); }
          else if (kind.x < 1.5) {                           // two lamps side by side, each a cone that opens
            float w = 0.2 + 0.62 * q.x, s = 0.13; vec2 d = vec2(q.y - s, q.y + s) / w; vec2 e = exp(-d * d * 3.2);
            f = (e.x + e.y) * 0.62 * smoothstep(0.0, 0.05, q.x) * pow(1.0 - q.x, 1.1) * 2.1 * smoothstep(1.0, 0.82, abs(q.y)); }
          else f = exp(-q.y * q.y * 4.0) * (1.0 - q.x) * (1.0 - q.x) * smoothstep(1.0, 0.8, abs(q.y));
          f *= kind.y; float up = kind.z;
          gl_FragColor = kind.x > 1.5 ? vec4(0.0, 0.0, f * (1.0 - up), 1.0) : vec4(f * (1.0 - up * up), f * (1.0 - (1.0 - up) * (1.0 - up)), 0.0, 1.0); }` }));
    lightMesh.frustumCulled = false; const lightScene = new THREE.Scene(); lightScene.add(lightMesh); const lightCam = new THREE.Camera();
    /* the glow round each lamp, as one sees it: points, some way across */
    const MAXG = 1600, gloP = new THREE.BufferAttribute(new Float32Array(MAXG * 4), 4), gloC = new THREE.BufferAttribute(new Float32Array(MAXG * 4), 4), gloG = new THREE.BufferGeometry(); gloP.setUsage(THREE.DynamicDrawUsage); gloC.setUsage(THREE.DynamicDrawUsage);
    gloG.setAttribute('spot', gloP); gloG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXG * 3), 3)); gloG.setAttribute('tint', gloC);
    const glows = new THREE.Points(gloG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, clipping: true, clippingPlanes: edge, uniforms: { px: { value: 1 } },
      vertexShader: `attribute vec4 spot; attribute vec4 tint; uniform float px; varying vec4 T;
        #include <clipping_planes_pars_vertex>
        void main(){ T = tint; vec4 mvPosition = modelViewMatrix * vec4(spot.xyz, 1.0); gl_PointSize = min(spot.w * px / max(1.0, -mvPosition.z), 420.0); mvPosition.xyz *= 1.0 - min(0.02, 1.2 / max(1.0, -mvPosition.z)); gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
        }`,
      fragmentShader: `varying vec4 T;
        #include <clipping_planes_pars_fragment>
        void main(){
        #include <clipping_planes_fragment>
        float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float a = 1.0 - r; gl_FragColor = vec4(T.rgb, T.a * (a * a * 0.55 + smoothstep(0.3, 0.1, r) * 0.55)); }` })); glows.frustumCulled = false; glows.renderOrder = 5; scene.add(glows);

    /* where a vehicle has its lamps: they are the yellow (and, behind, the red) parts of its model → { head: [[x, y, z], …], tail: […], nose } */
    const lampsOf = new Map();
    function carLamps(m) {
      const g = m.userData.body.geometry; let q = lampsOf.get(g); if (q) return q; q = { head: [], tail: [] }; lampsOf.set(g, q);
      g.computeBoundingBox(); const P = g.attributes.position, C = g.attributes.color, Y = new THREE.Color('#fff3a8'), sum = {};
      for (let i = 0; i < P.count; i++) if (P.getX(i) > g.boundingBox.max.x * 0.6 && Math.abs(C.getX(i) - Y.r) + Math.abs(C.getY(i) - Y.g) + Math.abs(C.getZ(i) - Y.b) < 0.02) { const z = P.getZ(i), k = z > 0.8 ? 1 : z < -0.8 ? -1 : 0, e = sum[k] || (sum[k] = [0, 0, 0, 0]); e[0] = Math.max(e[0], P.getX(i)); e[1] += P.getY(i); e[2] += z; e[3]++; }
      let A = Object.values(sum); if (sum[1] && sum[-1]) A = [sum[1], sum[-1]]; else if (A.length > 1 && sum[0]) A = [sum[0]];
      A.forEach(e => q.head.push([e[0] + 0.1, e[1] / e[3], e[2] / e[3]]));
      const t = m.userData.tail && m.userData.tail.geometry; if (t) { t.computeBoundingBox(); const b = t.boundingBox, z = b.max.z - 0.75, y = (b.min.y + b.max.y) / 2; q.tail = z > 0.8 ? [[b.min.x - 0.1, y, z], [b.min.x - 0.1, y, -z]] : [[b.min.x - 0.1, y, 0]]; }
      return q;
    }
    const at3 = new THREE.Vector3(), look3 = new THREE.Vector3();
    function nightFrame() {
      const bg = scene.background, n = nU.uNight.value, d = nU.uDusk.value, lampOn = smooth((dark - 0.2) / 0.3);          // (the lamps come on as it gets dark)
      heaven.visible = dark > 0.3; glows.visible = lampOn > 0; bulbMat.color.copy(bulbOff).lerp(bulbOn, lampOn);
      if (n > 0.002 || d > 0.002) {                            // the sky
        const c = [bg.r, bg.g, bg.b], to = THREE.SRGBColorSpace; bg.getRGB(rgb, to); const e = Math.min(1, d / DUSK_TINT), a = Math.min(1, n * 1.42) * (1 - 0.55 * e);
        ['r', 'g', 'b'].forEach((k, i) => { let v = rgb[k]; v += ([0.031, 0.082, 0.212][i] - v) * a; v += ([1, 0.62, 0.42][i] - v) * e * 0.62; rgb[k] = v; }); bg.setRGB(rgb.r, rgb.g, rgb.b, to);
      }
      if (heaven.visible) { heaven.material.uniforms.on.value = smooth((dark - 0.3) / 0.6); heaven.material.uniforms.px.value = renderer.getPixelRatio() * Math.max(0.8, size.h / 700); }
      if (!lampOn) return;
      let L = 0, G = 0; const A = liA.array, B = liB.array, C = liC.array, P = gloP.array, T = gloC.array;
      const light = (x, z, dx, dz, len, wid, kind, f, y) => { if (L >= MAXL) return; A.set([x, z, dx, dz], L * 4); B.set([len, wid, kind, f * lampOn], L * 4); C[L++] = clamp((y - 4) / 5, 0, 1); };
      const glow = (x, y, z, r, cr, cg, cb, a) => { if (G >= MAXG || a < 0.02) return; P.set([x, y, z, r], G * 4); T.set([cr, cg, cb, a * lampOn], G++ * 4); };
      streetLamps.forEach(q => q.heads.forEach(h => { light(h[0], h[2], 1, 0, q.r, q.r, 0, q.two ? 0.8 : 0.95, q.y); glow(h[0], h[1] + hAt(h[0], h[2]), h[2], 9, 1, 0.82, 0.48, 0.85); }));
      for (const k in lifts) lifts[k].forEach(l => { if (l.cls === 'over' && l.main) { const [r, c] = k.split(',').map(Number); light((c + 0.5) * CELL, (r + 0.5) * CELL, 1, 0, 36, 36, 0, 0.75, 0); } });      // (the lights under an overpass)
      for (const m of models.values()) {
        if (!m.visible || !m.userData.body) continue;
        if (m.userData.nav) { m.updateMatrixWorld(); const big = m.scale.x; m.userData.nav.forEach(n => { if (!n.on) return; at3.set(n.p[0], n.p[1], n.p[2]).applyMatrix4(m.matrixWorld); const [r, g, b] = n.c === 'r' ? [1, 0.1, 0.08] : n.c === 'g' ? [0.1, 1, 0.3] : [1, 1, 1]; glow(at3.x, at3.y, at3.z, (n.strobe ? 14 : 5) * n.r / 0.4 * big, r, g, b, n.strobe ? 1 : 0.85); }); }      /* (nav lights and strobes) */
        if (m.userData.out) continue; const q = carLamps(m), y = m.position.y - hAt(m.position.x, m.position.z), big = m.scale.x;      /* (y: above the ground under it) */ if (!q.head.length && !q.tail.length) continue;
        m.updateMatrixWorld(); const a = m.rotation.y, fx = Math.cos(a), fz = -Math.sin(a), deep = y < -RIVER_DROP - 1; let see = null;
        const facing = p => { at3.set(p[0], p[1], p[2]).applyMatrix4(m.matrixWorld); look3.copy(camera.position).sub(at3).normalize(); return look3.x * fx + look3.z * fz; };
        if (q.head.length) {
          if (!deep) { at3.set(q.head[0][0] - 1, 0, 0).applyMatrix4(m.matrixWorld); light(at3.x, at3.z, fx, fz, 62 * big, 21 * big, 1, 1, y); }
          q.head.forEach(p => { see = facing(p); glow(at3.x, at3.y, at3.z, (q.head.length > 1 ? 4.6 : 5.5) * big, 1, 0.95, 0.78, clamp(see * 2.2 + 0.15, 0, 1)); });
        }
        if (m.userData.road && q.tail.length) {
          const st = m.userData.tailSt, w = st === 'rev', hard = st === 'brake';
          if (!deep) { at3.set(q.tail[0][0], 0, 0).applyMatrix4(m.matrixWorld); light(at3.x, at3.z, -fx, -fz, w ? 16 : hard ? 18 : 11, 8, w ? 1 : 2, w ? 0.5 : hard ? 0.9 : 0.45, y); }
          q.tail.forEach(p => { see = -facing(p); if (w) glow(at3.x, at3.y, at3.z, 3, 1, 1, 1, clamp(see * 2, 0, 1) * 0.8); else glow(at3.x, at3.y, at3.z, hard ? 4.2 : 2.8, 1, 0.12, 0.06, clamp(see * 2, 0, 1) * (hard ? 1 : 0.75)); });
        }
      }
      liG.instanceCount = L; liA.needsUpdate = liB.needsUpdate = liC.needsUpdate = true; gloG.setDrawRange(0, G); gloP.needsUpdate = gloC.needsUpdate = true;
      glows.material.uniforms.px.value = size.h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
      renderer.setRenderTarget(lightMap); renderer.render(lightScene, lightCam); renderer.setRenderTarget(null);
    }
    const rgb = { r: 0, g: 0, b: 0 };
    scene.traverse(m => { if (m.material && !Array.isArray(m.material) && (m.material.isMeshToonMaterial || m.material.isMeshLambertMaterial || m.material.isMeshBasicMaterial)) nightly(m.material); }); nightly(seaMat);

    /* the clock (the playground): the House Builder's. 🌗 beside ↶ ↷, or N, shows it and puts it away; the hands are
       dragged round, am / pm goes 12 hours on, ▶ lets a day go by in 4 minutes. Put away, the time stays as it is. */
    function wireClock() {
      const bar = $('mapSteps'), keep = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* (no storage) */ } return null; };
      if (!CITY_CFG.editor || !bar) return;
      const css = document.createElement('style');
      css.textContent = `.night-clock{ position:absolute; z-index:6; right:10px; bottom:10px; display:flex; flex-direction:column; align-items:center; gap:4px; padding:8px 8px 6px; border-radius:18px; background:var(--color-background-primary); border:1px solid var(--color-border-secondary); box-shadow:0 2px 8px rgba(0,0,0,.12); user-select:none; -webkit-user-select:none; }
        .night-clock[hidden], body:not(.city-3d) .night-clock{ display:none; }
        .night-clock .nc-face{ display:block; width:104px; height:104px; margin:0; touch-action:none; cursor:grab; border-radius:50%; } .nc-face:active{ cursor:grabbing; } .nc-face:focus-visible{ outline:2px solid var(--slot-accent); outline-offset:2px; }
        .nc-dial{ fill:#fdfcf8; stroke:#8a8f96; stroke-width:2; transition:fill .4s; } .nc-num{ font:600 9.5px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; fill:#3a3f45; text-anchor:middle; dominant-baseline:central; transition:fill .4s; }
        .nc-tick{ stroke:#8a8f96; stroke-width:1; } .nc-tick.big{ stroke-width:1.8; stroke:#5a6067; } .nc-hour, .nc-min{ stroke:#2b2f34; stroke-linecap:round; } .nc-hour{ stroke-width:4; } .nc-min{ stroke-width:2.6; } .nc-hub{ fill:#2b2f34; } .nc-sky{ font-size:14px; line-height:1; }
        .night-clock.is-night .nc-dial{ fill:#1d2a4a; stroke:#5d6b8c; } .night-clock.is-night .nc-num{ fill:#e6ecf8; } .night-clock.is-night .nc-tick{ stroke:#7f8db0; } .night-clock.is-night :is(.nc-hour, .nc-min){ stroke:#f3d27a; } .night-clock.is-night .nc-hub{ fill:#f3d27a; }
        .nc-row{ display:flex; align-items:center; gap:6px; } .nc-val{ font-size:0.8571rem; font-weight:700; color:var(--text-primary); font-variant-numeric:tabular-nums; min-width:4.4em; text-align:center; white-space:nowrap; }
        .nc-ampm{ padding:2px 7px; border-radius:100px; border:1px solid var(--color-border-secondary); background:var(--color-background-primary); color:var(--text-secondary); font-size:0.7143rem; font-weight:700; cursor:pointer; }
        .night-play{ width:28px; height:28px; padding:0; border-radius:50%; border:1px solid var(--color-border-secondary); background:var(--color-background-primary); color:var(--text-primary); cursor:pointer; font-size:13px; line-height:1; } .night-play[aria-pressed="true"]{ background:var(--slot-accent); color:#fff; border-color:var(--slot-accent); }
        #nightBtn{ font-size:17px; line-height:1; } #nightBtn[aria-pressed="true"]{ background:#1f5f8b; }
        body.is-driving #mapSteps.map-tools{ display:flex; } body.is-driving #mapSteps > :not(#nightBtn):not(#iconsBtn){ display:none; } body:not(.city-3d) #nightBtn, body:not(.city-3d) #iconsBtn{ display:none; }
        #iconsBtn{ font-size:16px; line-height:1; } #iconsBtn[aria-pressed="false"]{ opacity:.55; }
        body.map-full:not(.is-driving) .night-clock{ bottom:calc(92px + env(safe-area-inset-bottom, 0px)); }
        @media (max-width:520px){ .night-clock{ right:6px; bottom:6px; } .night-clock .nc-face{ width:88px; height:88px; } }
        body.is-driving .night-clock{ top:calc(54px + env(safe-area-inset-top, 0px)); left:calc(52px + env(safe-area-inset-left, 0px)); right:auto; bottom:auto; }`;
      document.head.appendChild(css);
      const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'nightBtn'; btn.className = 'only-3d'; btn.title = 'Time of day (N)'; btn.setAttribute('aria-label', 'Time of day'); btn.textContent = '🌗'; bar.appendChild(btn); bar.setAttribute('aria-label', 'Undo, redo and time of day');
      if (houses) {                                          // (the buildings version: the places' icons over the roofs)
        const ib = document.createElement('button'); ib.type = 'button'; ib.id = 'iconsBtn'; ib.className = 'only-3d'; ib.title = 'Show or hide the icons over the places'; ib.setAttribute('aria-label', 'Icons over the places'); ib.textContent = '🏷️';
        ib.setAttribute('aria-pressed', String(iconsOn)); ib.addEventListener('click', () => setIcons(!iconsOn)); bar.appendChild(ib); bar.setAttribute('aria-label', 'Undo, redo, time of day and icons');
      }
      const box = document.createElement('div'); box.className = 'night-clock'; box.id = 'nightFloat'; box.setAttribute('data-dict', 'off');
      const ticks = Array.from({ length: 60 }, (_, i) => { const a = i * Math.PI / 30, r0 = i % 5 ? 44 : 41.5, q = r => `${(Math.sin(a) * r).toFixed(2)}" y@="${(-Math.cos(a) * r).toFixed(2)}`; return `<line class="nc-tick${i % 5 ? '' : ' big'}" x1="${q(r0).replace('@', 1)}" x2="${q(46.5).replace('@', 2)}"/>`; }).join('');
      const nums = Array.from({ length: 12 }, (_, i) => { const a = (i + 1) * Math.PI / 6; return `<text class="nc-num" x="${(Math.sin(a) * 34).toFixed(2)}" y="${(-Math.cos(a) * 34).toFixed(2)}">${i + 1}</text>`; }).join('');
      box.innerHTML = `<svg class="nc-face" id="nightClock" viewBox="-52 -52 104 104" role="slider" tabindex="0" aria-label="Time of day" aria-valuemin="0" aria-valuemax="24"><title>Drag the long hand for the minutes, the short hand for the hours (← → a quarter of an hour)</title><circle class="nc-dial" r="49"/>${ticks}${nums}<line class="nc-hour" x1="0" y1="0" x2="0" y2="-22"/><line class="nc-min" x1="0" y1="0" x2="0" y2="-36"/><circle class="nc-hub" r="3.2"/></svg>
        <div class="nc-row"><span class="nc-sky" aria-hidden="true">☀️</span><button type="button" class="nc-ampm" title="Morning or afternoon (am / pm): 12 hours on or back" aria-label="Switch between am and pm">am</button><span class="nc-val">12:00</span><button type="button" class="night-play" aria-pressed="false" title="Let the day go by (a whole day in 4 minutes)" aria-label="Let the day go by">▶</button></div>`;
      stage.appendChild(box);
      const el = k => box.querySelector(k), face = el('.nc-face'), play = el('.night-play'); let saved = 0;
      const show = () => {
        const mins = Math.round(hour * 60) % 1440, pm = mins >= 720, q = skyAt(hour), text = (Math.floor(mins / 60) % 12 || 12) + ':' + String(mins % 60).padStart(2, '0') + (pm ? ' pm' : ' am');
        el('.nc-hour').setAttribute('transform', `rotate(${(mins / 60 % 12 * 30).toFixed(1)})`); el('.nc-min').setAttribute('transform', `rotate(${mins % 60 * 6})`);
        el('.nc-val').textContent = text; el('.nc-ampm').textContent = pm ? 'pm' : 'am'; el('.nc-sky').textContent = q.dark > 0.5 ? '🌙' : q.dusk > 0.3 ? '🌇' : '☀️'; box.classList.toggle('is-night', q.dark > 0.5);
        face.setAttribute('aria-valuenow', hour.toFixed(2)); face.setAttribute('aria-valuetext', text);
      };
      view.setHour = h => { setHour(h); show(); const now = Date.now(); clearTimeout(saved); saved = setTimeout(() => keep('house-city-clock', hour.toFixed(2)), 400); };
      view.setDayRun = v => { dayRun = !!v; play.setAttribute('aria-pressed', String(dayRun)); play.textContent = dayRun ? '⏸' : '▶'; };
      const open = v => { box.hidden = !v; btn.setAttribute('aria-pressed', String(v)); keep('house-city-night', v ? '1' : '0'); };
      btn.addEventListener('click', () => open(box.hidden)); play.addEventListener('click', () => view.setDayRun(!dayRun)); el('.nc-ampm').addEventListener('click', () => view.setHour(hour + 12));
      /* the hands: near the middle (or nearer the hour hand's tip) the hour hand, otherwise the minute hand. Past 12 the minute hand takes the hour with it, the hour hand goes from am to pm */
      let drag = null; const angle = e => { const b = face.getBoundingClientRect(), x = e.clientX - (b.left + b.width / 2), y = e.clientY - (b.top + b.height / 2); return { a: (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360, r: Math.hypot(x, y) / (b.width / 2) * 52 }; };
      const move = e => {
        if (!drag) return; const { a } = angle(e), mins = Math.round(hour * 60) % 1440;
        if (drag === 'min') { const m0 = mins % 60, m1 = Math.round(a / 6) % 60; let h = Math.floor(mins / 60); if (m0 > 45 && m1 < 15) h++; else if (m0 < 15 && m1 > 45) h--; view.setHour((h * 60 + m1) / 60); }
        else { const h0 = Math.floor(mins / 60) % 12, h1 = Math.floor(a / 30) % 12; let half = mins >= 720 ? 12 : 0; if (h0 >= 9 && h1 <= 2 || h0 <= 2 && h1 >= 9) half = 12 - half; view.setHour(half + h1 + mins % 60 / 60); }
      };
      face.addEventListener('pointerdown', e => {
        const { a, r } = angle(e), mins = Math.round(hour * 60) % 1440, off = (x, y) => Math.abs((x - y + 540) % 360 - 180);
        drag = r < 20 || r < 30 && off(a, mins / 60 % 12 * 30) < off(a, mins % 60 * 6) ? 'hour' : 'min'; try { face.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } view.setDayRun(false); e.preventDefault(); move(e);
      });
      face.addEventListener('pointermove', move); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => face.addEventListener(t, () => { drag = null; }));
      face.addEventListener('keydown', e => { const d = { ArrowRight: 0.25, ArrowUp: 0.25, ArrowLeft: -0.25, ArrowDown: -0.25, PageUp: 1, PageDown: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); view.setDayRun(false); view.setHour(Math.round((hour + d) * 4) / 4); } });
      document.addEventListener('keydown', e => { const t = e.target; if ((e.key === 'n' || e.key === 'N') && on && !e.ctrlKey && !e.metaKey && !e.altKey && !driving() && !document.querySelector('dialog[open]') && !(t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable))) { btn.click(); e.preventDefault(); } });
      const h = parseFloat(keep('house-city-clock')); view.setHour(h >= 0 && h <= 24 ? h : 12); open(keep('house-city-night') === '1');
    }
    let dayRun = false, dayShown = 0;

    /* ═══════════════ every frame ═══════════════ */
    const size = { w: 1, h: 1 };                             // of the map on the page (asking the page for it every frame makes it lay itself out again)
    function resize() {
      const w = size.w = Math.max(1, stage.clientWidth), h = size.h = Math.max(1, stage.clientHeight), was = camera.aspect;
      renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      if (Math.abs(was - camera.aspect) > 0.01 && Math.abs(cam.dist - base) < 1) { base = fitDist(); cam.dist = cur.dist = base; cam.tz = cur.tz = homeZ; cam.max = base * 1.6; pct(); }
    }
    new ResizeObserver(resize).observe(stage);
    let last = 0, paintAt = 0;
    let hillsV = 0;
    function refresh(now) {
      if (dims !== COLS + 'x' + ROWS) { layout(); stale = true; fit(true); sig = ''; }
      const hv = HouseCity.heights ? HouseCity.heightsVersion : 0;
      if (hv !== hillsV) { hillsV = hv; if (chunks.length && fixed) terrain(); stale = true; }        // (the hills moved: the ground, and the places' foundations)
      if (stale) {
        stale = false; let s = gridSignature() + 'v' + hv; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) s += grid[r][c].pin || '.'; if (font) s += 'f';
        if (s !== sig) { sig = s; stand(); return; }                                    // (one thing in a frame: what an edit changes is spread over a few)
      }
      if (marksStale) { marksStale = false; putMarks(); }
      if (namesStale) { namesStale = false; layNames(); return; }
      if (routesStale && !chunks.some(k => k.busy || k.dirty)) { routesStale = false; layRoutes(); return; }      // (on the new sidewalks)
      if (now > paintAt) { const k = chunks.filter(q => q.dirty && !q.busy); if (k.length) { paintAt = now + 60; k.forEach(paint); } }
    }
    /* ═══════════════ on the hills: what stands, lies or is laid on the ground ═══════════════
       Built as if the ground were flat; here raised to the hills. A thing put somewhere (a lamp, a tree, a place)
       goes up as a whole, by the height under it; a thing built where it lies (a sidewalk, a deck, a name, a route)
       goes up point by point. What was there before is kept (y0), so this can be done again as the hills change. */
    const settleRoots = () => [board, placesG, fixed, railsG, lampsG, signalsG, namesG, routesG, marksG];
    let settledV = -1;
    function settle() {
      const v = HouseCity.heights ? HouseCity.heightsVersion : 0, again = v !== settledV;
      if (!HouseCity.heights && settledV === 0) return;          // (flat, and nothing left raised)
      settledV = v;
      const walk = o => {
        if (!o || o.userData.noSettle) return;
        const moved = o.position.x || o.position.z || o.position.y || o.rotation.x || o.rotation.y || o.rotation.z || o.scale.x !== 1 || o.scale.y !== 1 || o.scale.z !== 1;
        const u = o.userData;
        if (moved && !(o.isPoints || o.isInstancedMesh)) {   // put somewhere: up as a whole
          if (u.hy !== o.position.y) { u.y0 = o.position.y; u.hy = null; }
          if (u.hy == null || again) { o.position.y = u.y0 + hAt(o.position.x, o.position.z); u.hy = o.position.y; }
          return;
        }
        if (o.isInstancedMesh) { sheetInst(o, again); return; }
        if (o.geometry && o.geometry.attributes && o.geometry.attributes.position) sheet(o.geometry, again);
        for (const k of o.children) walk(k);
      };
      for (const r of settleRoots()) if (r) for (const k of r.children) walk(k);
    }
    function sheet(g, again) {
      const p = g.attributes.position, u = g.userData;
      if (u.pv !== p.version || !u.y0 || u.y0.length !== p.count) { u.y0 = new Float32Array(p.count); for (let i = 0; i < p.count; i++) u.y0[i] = p.getY(i); again = true; }
      if (!again) return;
      for (let i = 0; i < p.count; i++) p.setY(i, u.y0[i] + hAt(p.getX(i), p.getZ(i)));
      p.needsUpdate = true; u.pv = p.version; if (g.boundingSphere) g.computeBoundingSphere(); if (g.boundingBox) g.computeBoundingBox();
    }
    const iM = new THREE.Matrix4();
    function sheetInst(o, again) {
      const a = o.instanceMatrix, u = o.userData;
      if (u.iv !== a.version || !u.y0 || u.y0.length !== o.count) { u.y0 = new Float32Array(o.count); for (let i = 0; i < o.count; i++) u.y0[i] = a.array[i * 16 + 13]; again = true; }
      if (!again) return;
      for (let i = 0; i < o.count; i++) a.array[i * 16 + 13] = u.y0[i] + hAt(a.array[i * 16 + 12], a.array[i * 16 + 14]);
      a.needsUpdate = true; u.iv = a.version;
    }
    function frame(now) {
      dtNow = last ? clamp((now - last) / 1000, 0, 0.1) : 0; last = now;
      shadeFrame++; refresh(now); place(dtNow); turnNames(); turnMarks(now);
      stepSwell(dtNow); lightUp(); moveAll(); shadesDone(); eyes(dtNow); seaT.value = clock;
      if (dayRun && (dayShown += dtNow) > 0.1) { view.setHour(hour + dayShown / 10); dayShown = 0; }                    // (24 hours in 240 seconds)
      scene.background.copy(sky);
      nightFrame(); settle();
      renderer.render(scene, camera);
      /* the tunnel the driver is in, over the top of everything: the ground lets it show */
      if (xk.bore) {
        xk.v = clamp(xk.v + (xk.on ? 1 : -1) * dtNow / 0.35, 0, 1);
        const vis = xk.v > 0, side = xk.bore.ew ? camera.position.z - xk.bore.mid : xk.bore.mid - camera.position.x; xk.bore.see.forEach(m => { m.visible = vis && !(m.userData.rim && m.userData.rim * side > 0); });      // (not the edge nearest the camera: it would cross the car)
        for (const k in seeMat) seeMat[k].opacity = xk.v;
        if (vis) {
          const bg = scene.background, sh = renderer.shadowMap.autoUpdate; scene.background = null; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; renderer.clearDepth(); camera.layers.set(XRAY);
          renderer.render(scene, camera);
          camera.layers.set(0); renderer.autoClear = true; renderer.shadowMap.autoUpdate = sh; scene.background = bg;
        } else if (!xk.on) seeNone();
      }
    }
    function loop(now) { if (on && !document.hidden && !view.manual) { try { frame(now); } catch (e) { if (!loop.told) { loop.told = true; console.error('3D city', e); } } } requestAnimationFrame(loop); }

    const view = { setIcons: v => setIcons(v), raiseHoverAt: (x, y) => raiseHoverAt(x, y), THREE, scene, camera, renderer, canvas, cam, cur, kit, crowd, manual: false, frame, fit, zoom, liftAt, under, cellAt, models, doorsOpen: () => Object.keys(doors).filter(k => (doors[k].leaves || []).some(L => L.dd.open)).join(' '), surf: (x, z) => surf(x, z, 1, 0, 'ped'), groundAt: (x, z) => groundAt(x, z),
      get on() { return on; }, get lifts() { return lifts; },
      turn(a) { if (fp.on) { fp.yaw = clamp(fp.yaw + a, -2.7, 2.7); fp.hold = 1.6; } else cam.yaw += a; },      // (in the driver's seat: a look to the side)
      get firstPerson() { return fp.on; }, set firstPerson(v) { setFp(v); }, fp,
      /* move over the map, to the right and down the screen: in steps of a tenth of what shows */
      pan(x, y) { if (cam.follow) return; const d = cam.dist * 0.08, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw); cam.tx = clamp(cam.tx + (x * c + y * s) * d, 0, COLS * CELL); cam.tz = clamp(cam.tz + (y * c - x * s) * d, 0, ROWS * CELL); },
      /* ✋ on: a drag moves the map, whatever the tool */
      get panning() { return panTool; }, set panning(v) { panTool = !!v; canvas.style.cursor = v ? 'grab' : ''; }, groundAt, depthAt, surf, onKerb, wallAt, get names() { return names; }, get bores() { return bores; }, get sinks() { return sinks; }, get seeing() { return xk.bore ? xk.v : 0; },
      /* where the driver's car is on the screen: { left, top, right, bottom } */
      carRect() { if (!drive || fp.on) return null; const b = canvas.getBoundingClientRect(), v = new THREE.Vector3(drive.x, 3, drive.z).project(camera), x = b.left + (v.x + 1) / 2 * b.width, y = b.top + (1 - v.y) / 2 * b.height, h = 9 / cur.dist * b.height * 1.75; return { left: x - h, right: x + h, top: y - h, bottom: y + h }; },
      /* the time of day, 0 … 24 */
      get hour() { return hour; }, get dark() { return dark; }, setHour, setDayRun(v) { dayRun = !!v; }, get dayRun() { return dayRun; }, streetLamps, lightMap,
      tilt() { if (fp.on) return; if (cam.follow) cam.follow.tilted = true; cam.pitch = cam.pitch > 1.1 ? 0.5 : cam.pitch > 0.6 ? 1.4 : 0.74; },
      ready: () => chunks.length > 0 && chunks.every(k => !k.dirty && !k.busy),
      set3D(v) {
        on = !!v; HouseCity.view3d = on; HouseCity.wallAt = on ? wallAt : null; canvas.style.display = on ? '' : 'none'; mapBox.style.visibility = on ? 'hidden' : ''; document.body.classList.toggle('city-3d', on);
        if (on) { resize(); pct(); } else flat.reset();
        requestAnimationFrame(() => global.dispatchEvent(new Event('resize')));
      } };
    /* the emoji font arrives a little later: cut the places out again with it */
    if (document.fonts && document.fonts.load) {
      const again = () => { font = !font; Object.values(emojiCache).forEach(E => { E.mat.map.dispose(); E.mat.dispose(); E.geo.dispose(); }); Object.keys(emojiCache).forEach(k => delete emojiCache[k]); sig = ''; stale = true; };
      document.fonts.load('40px "Noto Color Emoji"', PLACE_CHIPS.join('')).then(l => { if (l && l.length) again(); }).catch(() => {});
    }
    setHour(12); wireClock(); resize(); view.set3D(true); fit(true); requestAnimationFrame(loop);
    global.HouseCityThree.view = view;
    return view;
  }

  global.HouseCityThree = { start, view: null };
})(window);
