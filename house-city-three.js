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
     tube joins the two. While the driver's car is in one, it shows through the
     ground. A tunnel with no other end is shut with a barrier.
   · Street names, labels and routes are laid on the ground by themselves, so that
     they can change without painting the ground again.
   · The vehicles and the people are put where the engine says they are, every frame.
   · The camera follows the driver's car as house-drive.js asks (HouseCity.driveCam):
     its zoom, north up or car up, and the 🎢 camera inertia of ⚙️ Options.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const CDN = 'https://cdn.jsdelivr.net/npm/three@0.186.0/build/three.module.min.js';
  const RIVER_DROP = 5.5;                        // how far the rivers lie below the land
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

    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 4, 6000);
    const sky = { light: new THREE.Color('#cfe6f5'), dark: new THREE.Color('#1d2733') };
    scene.background = sky.light.clone();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b4a6, 1.75));
    const sun = new THREE.DirectionalLight(0xffffff, 1.75); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.35;
    scene.add(sun, sun.target);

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
    let chunks = [], board = null, dims = '', landSig = '', skirt = null;
    const LAYERS = ['taxiwayLayer'], NAMES = ['streetLabelLayer', 'labelLayer'];      // (names and routes are laid on the ground by themselves: layNames, layRoutes)
    const ROUTES = ['pathLayer'], MARKS = ['nameLayer', 'gpsMarks', 'routeMarks'];
    const inAny = (n, ids) => ids.some(id => n.closest('#' + id));
    const ser = new XMLSerializer();
    const css = s => s.replace(/var\((--[\w-]+)[^)]*\)/g, (m, v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || 'transparent');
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
        const tex = texture(cv), mat = new THREE.MeshLambertMaterial({ map: tex });
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);       // (its shape: terrain)
        mesh.receiveShadow = true; board.add(mesh);
        chunks.push({ r, c, nr, nc, cv, ctx, tex, mat, mesh, dirty: true, busy: false, deckMat: null });
      }
      landSig = '';
      edge[0].constant = 0.5; edge[1].constant = W + 0.5; edge[2].constant = 0.5; edge[3].constant = D + 0.5;
      const R = Math.hypot(W, D) / 2 + 30, s = sun.shadow.camera;
      sun.target.position.set(W / 2, 0, D / 2); sun.position.set(W / 2 - R * 0.55, R * 1.5, D / 2 + R * 0.6);
      s.left = s.bottom = -R; s.right = s.top = R; s.near = 1; s.far = R * 3.4; s.updateProjectionMatrix();
    }
    function texture(cv) {
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return t;
    }
    /* the drawing of one square of ground; deck: only the raised decks in it */
    function chunkSvg(k, deck) {
      const x = k.c * CELL, y = k.r * CELL, w = k.nc * CELL, h = k.nr * CELL, out = [];
      const prune = n => { if (n.classList && n.classList.contains('deck3d')) return true; let any = false; [...n.children].forEach(q => { if (prune(q)) any = true; else q.remove(); }); return any; };
      if (!deck && greenBg) out.push(ser.serializeToString(greenBg));
      for (let r = k.r - 1; r <= k.r + k.nr; r++) for (let c = k.c - 1; c <= k.c + k.nc; c++) {
        if (!inGrid(r, c)) continue;
        const g = cellGroup(r, c); if (!g) continue;
        const art = g.querySelector('.road-art'), hit = g.querySelector('.cell-hit');
        if (deck) { const a = art.cloneNode(true); if (prune(a)) out.push(ser.serializeToString(a)); continue; }
        if (hit && hit.dataset.hasBuilding) { const h2 = hit.cloneNode(false); if (/^#/.test(attr(h2, 'stroke'))) { h2.setAttribute('stroke', 'var(--color-border-secondary)'); h2.removeAttribute('stroke-width'); } out.push(ser.serializeToString(h2)); }   // (a route's colour round it: layRoutes)
        if (!art.firstChild) continue;
        if (art.querySelector('.deck3d') || mouthOf(r, c)) { const a = art.cloneNode(true); a.querySelectorAll('.deck3d').forEach(n => n.remove()); if (mouthOf(r, c) && a.lastElementChild) a.lastElementChild.remove(); out.push(ser.serializeToString(a)); }   // (a tunnel's portal is modelled)
        else out.push(ser.serializeToString(art));
      }
      if (!deck) LAYERS.forEach(id => { const l = byId(id); if (l && l.firstChild) out.push(ser.serializeToString(l)); });
      return css(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${k.cv.width}" height="${k.cv.height}" viewBox="${x} ${y} ${w} ${h}">${out.join('')}</svg>`);
    }
    const toImage = s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); });
    async function paint(k) {
      k.busy = true; k.dirty = false;
      try {
        const src = chunkSvg(k, false);
        if (src !== k.src) { const img = await toImage(src); k.ctx.drawImage(img, 0, 0, k.cv.width, k.cv.height); k.tex.needsUpdate = true; k.src = src; }      // (drawn again just the same: nothing to do)
        await kerbs(k);
        if (k.deckMat) { const d = await toImage(chunkSvg(k, true)), cv = k.deckMat.map.image, x = cv.getContext('2d'); x.drawImage(d, 0, 0, cv.width, cv.height); k.deckMat.map.needsUpdate = true; }
      } catch (e) { console.error('3D ground', e); }
      k.busy = false;
    }
    const chunkAt = (r, c) => chunks.find(k => r >= k.r && r < k.r + k.nr && c >= k.c && c < k.c + k.nc);
    function dirtyCell(r, c) { chunks.forEach(k => { if (r >= k.r - 1 && r <= k.r + k.nr && c >= k.c - 1 && c <= k.c + k.nc) k.dirty = true; }); }
    const dirtyAll = () => chunks.forEach(k => { k.dirty = true; });

    /* anything drawn on the flat map: which ground to paint again, and whether what stands on it changed */
    let stale = true, namesStale = true, routesStale = true, marksStale = true;
    new MutationObserver(list => {
      if (dims !== COLS + 'x' + ROWS || list.some(m => m.target === svg && m.removedNodes.length > 4)) { stale = true; dims = ''; return; }
      for (const m of list) {
        let n = m.target; if (n.nodeType !== 1) n = n.parentNode;
        if (!n) continue;
        const kids = n === svg && m.type === 'childList' ? [...m.addedNodes, ...m.removedNodes] : [];
        if (inAny(n, ROUTES) || kids.some(q => ROUTES.includes(q.id)) || m.attributeName === 'stroke' && n.classList.contains('cell-hit')) routesStale = true;
        if (inAny(n, MARKS) || kids.some(q => MARKS.includes(q.id))) marksStale = true;
        if (/^stroke/.test(m.attributeName || '') && n.classList.contains('cell-hit')) continue;
        if (NAMES.some(id => n.closest('#' + id)) || (n === svg && m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].some(q => NAMES.includes(q.id)))) namesStale = true;
        if (n === svg) { if (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].some(q => LAYERS.includes(q.id) || (q.classList && q.classList.contains('city-above')))) dirtyAll(); continue; }
        const cell = n.closest('g[data-row]');
        if (cell && m.attributeName === 'transform' && n.closest('.building-symbol, .pin-symbol')) continue;        // (only turned, to stay upright on the flat map)
        if (cell) { stale = true; if (!n.closest('.building-symbol, .pin-symbol')) dirtyCell(+cell.dataset.row, +cell.dataset.col); continue; }
        if (n.closest('#greenBg') || LAYERS.some(id => n.closest('#' + id))) dirtyAll();
      }
    }).observe(svg, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['d', 'x', 'y', 'x1', 'y1', 'fill', 'stroke', 'stroke-width', 'transform', 'class', 'points', 'data-has-building', 'style'] });

    /* ═══════════════ the lie of the land ═══════════════
       Flat, but for the rivers: their water is RIVER_DROP lower, and the banks slope down to it
       from the edge of the river's tiles. Everything here works from the water the flat map draws. */
    const waterTile = (r, c) => inGrid(r, c) && carriesWater(r, c);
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
    function groundAt(x, z) {                                // how high the ground is at (x, z): 0, or down to -RIVER_DROP
      const e = 1e-4; let dW = 1e9, dL = CELL / 2, wet = false;
      const r0 = Math.max(0, Math.floor((z - e) / CELL)), r1 = Math.min(ROWS - 1, Math.floor((z + e) / CELL)), c0 = Math.max(0, Math.floor((x - e) / CELL)), c1 = Math.min(COLS - 1, Math.floor((x + e) / CELL));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { if (!waterTile(r, c)) return 0; wet = true; dW = Math.min(dW, waterOf(r, c)(x, z)); }
      if (!wet) return 0;
      for (let r = r0 - 1; r <= r1 + 1; r++) for (let c = c0 - 1; c <= c1 + 1; c++) if (inGrid(r, c) && !waterTile(r, c)) dL = Math.min(dL, boxDist(x, z, c * CELL, r * CELL, (c + 1) * CELL, (r + 1) * CELL));
      if (dL < 1e-6) return 0;
      const t = dL / (dL + dW) * Math.min(1, dL / 3);
      return -RIVER_DROP * (0.45 * t + 0.55 * smooth(t));
    }
    const LINES = (() => { const b = (CELL - RIVER_ARM_W) / 2, l = []; for (let i = 0; i < 4; i++) l.push(b * i / 4); for (let i = 0; i <= 16; i++) l.push(b + RIVER_ARM_W * i / 16); for (let i = 1; i <= 4; i++) l.push(CELL - b + b * i / 4); return l; })();   // where a river's tile is cut: bank, water, bank
    const landCache = new Map();                             // the water around a tile → its heights and slopes
    function landOf(r, c) {
      let key = ''; for (let a = r - 2; a <= r + 2; a++) for (let b = c - 2; b <= c + 2; b++) key += !inGrid(a, b) ? '#' : !waterTile(a, b) ? '.' : grid[a][b].kind === 'special' ? grid[a][b].special.slice(-1) : 'r';
      let q = landCache.get(key); if (q) return q;
      const n = LINES.length, Y = new Float32Array(n * n), N = new Float32Array(n * n * 3), x0 = c * CELL, z0 = r * CELL, W = COLS * CELL, D = ROWS * CELL, e = 0.6;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, x = x0 + LINES[i], z = z0 + LINES[j], xa = Math.max(0, x - e), xb = Math.min(W, x + e), za = Math.max(0, z - e), zb = Math.min(D, z + e);
        Y[k] = groundAt(x, z);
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
        const from = -PORTAL_OFF + 9, to = long ? 78 : 30, h = a => TUN_FLOOR * (1 - ramp((a - from) / (to - from)));        // a: from the tile's middle, toward the way in
        const end = { r, c, ew, sg, h, to, face: ((ew ? c : r) + 0.5) * CELL - sg * PORTAL_OFF, mid: ((ew ? r : c) + 0.5) * CELL };       // this way in
        sinks[r + ',' + c] = { ew, sg, half: HALF, h: t => h(t * sg), mouth: { d, two }, end };
        if (long) sinks[q.join(',')] = { ew, sg, half: HALF, h: t => h(t * sg + CELL), end };
        if (!two) end.bore = { ew, shut: true, mid: end.mid, ends: [end], key: 'x' + r + ',' + c };
        if (two && (two[0] - r || two[1] - c) > 0) {
          const mid = ((ew ? r : c) + 0.5) * CELL, lo = ((ew ? c : r) + 0.5) * CELL + PORTAL_OFF, hi = ((ew ? two[1] : two[0]) + 0.5) * CELL - PORTAL_OFF, dips = [];
          for (let k = (ew ? c : r) + 1; k < (ew ? two[1] : two[0]); k++) if (waterTile(...(ew ? [r, k] : [k, c]))) dips.push([k * CELL, (k + 1) * CELL]);
          const deep = RIVER_DROP - 0.5, floor = u => { let w = 0; dips.forEach(([a, b]) => { const a0 = Math.max(lo, a - 50), b1 = Math.min(hi, b + 50); w = Math.max(w, Math.min(ramp((u - a0) / Math.max(1, a + 5 - a0)), ramp((b1 - u) / Math.max(1, b1 - b + 5)))); }); return TUN_FLOOR - deep * w; };      // (deeper under a river)
          bores.push({ ew, lo, hi, mid, floor, key: r + ',' + c, two });
        }
      }
      bores.forEach(b => { b.ends = [sinks[b.key].end, sinks[b.two.join(',')].end]; b.ends.forEach(e => { e.bore = b; }); });
    }
    const boreAt = (x, z) => bores.find(b => { const u = b.ew ? x : z, v = b.ew ? z : x; return u >= b.lo && u <= b.hi && Math.abs(v - b.mid) <= HALF + 1; });
    const sinkAt = (x, z) => sinks[Math.floor(z / CELL) + ',' + Math.floor(x / CELL)];
    /* where (x, z) is in its sink: { k, t (along), a (toward the way in), v (across) } */
    function inSink(x, z) { const k = sinkAt(x, z); if (!k) return null; const dx = x - (Math.floor(x / CELL) + 0.5) * CELL, dz = z - (Math.floor(z / CELL) + 0.5) * CELL, t = k.ew ? dx : dz; return { k, t, a: t * k.sg, v: k.ew ? dz : dx }; }
    /* free driving (house-drive.js): the walls beside a ramp stop the car */
    const wallAt = (x, z) => { const q = inSink(x, z); return !!q && !q.k.mouth && Math.abs(Math.abs(q.v) - HALF - 0.6) < 1 && q.k.h(q.t) < -0.8; };

    function terrain() {                                     // shape the ground (only when the water has changed)
      let s = dims; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) s += !waterTile(r, c) ? '.' : grid[r][c].kind === 'special' ? grid[r][c].special.slice(-1) : 'r';
      for (const k in sinks) s += k + (sinks[k].mouth ? sinks[k].mouth.d : sinks[k].sg);
      if (s === landSig) return; landSig = s; waters = {};
      const n = LINES.length, W = COLS * CELL, D = ROWS * CELL;
      const rim = []; for (let i = 0; i < n - 1; i++) rim.push([i, 0]); for (let i = 0; i < n - 1; i++) rim.push([n - 1, i]); for (let i = n - 1; i > 0; i--) rim.push([i, n - 1]); for (let i = n - 1; i > 0; i--) rim.push([0, i]);
      chunks.forEach(k => {
        const P = [], N = [], U = [], I = [], put = (x, y, z, nx, ny, nz) => { P.push(x, y, z); N.push(nx, ny, nz); U.push((x - k.c * CELL) / (k.nc * CELL), 1 - (z - k.r * CELL) / (k.nr * CELL)); };
        for (let r = k.r; r < k.r + k.nr; r++) for (let c = k.c; c < k.c + k.nc; c++) {
          const x0 = c * CELL, z0 = r * CELL, b = P.length / 3;
          const sk = sinks[r + ',' + c];
          if (sk) {                                          // a ramp down to a tunnel: the road sinks between two strips of land
            const cuts = extra => [...new Set(LINES.map(v => v - 30).concat(extra))].sort((a, b) => a - b), T = cuts(sk.mouth ? [-PORTAL_OFF * sk.sg] : []), S = cuts([-HALF, HALF]);
            const at = (t, v) => sk.ew ? [x0 + 30 + t, z0 + 30 + v] : [x0 + 30 + v, z0 + 30 + t];
            for (let i = 0; i < T.length - 1; i++) for (let j = 0; j < S.length - 1; j++) {
              const t0 = T[i], t1 = T[i + 1], v0 = S[j], v1 = S[j + 1], road = Math.abs(v0 + v1) / 2 < HALF, over = road && sk.mouth && (t0 + t1) / 2 * sk.sg < -PORTAL_OFF, b4 = P.length / 3;
              const y0 = road && !over ? sk.h(t0) : 0, y1 = road && !over ? sk.h(t1) : 0, m = (y1 - y0) / (t1 - t0), l = Math.hypot(1, m);
              [[t0, v0, y0], [t0, v1, y0], [t1, v1, y1], [t1, v0, y1]].forEach(([t, v, y]) => {
                const [x, z] = at(t, v); put(x, y, z, sk.ew ? -m / l : 0, 1 / l, sk.ew ? 0 : -m / l);
                if (over) { const [gx, gz] = at(t, HALF + 1 + (v + HALF) / (2 * HALF) * (28 - HALF)); U.splice(-2, 2, (gx - k.c * CELL) / (k.nc * CELL), 1 - (gz - k.r * CELL) / (k.nr * CELL)); }      // over the portal: the land beside it
              });
              if (sk.ew) I.push(b4, b4 + 1, b4 + 3, b4 + 3, b4 + 1, b4 + 2); else I.push(b4, b4 + 3, b4 + 1, b4 + 3, b4 + 2, b4 + 1);
            }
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
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
        k.mesh.geometry.dispose(); k.mesh.geometry = g;
      });
      /* the sides of the map, with the rivers cut through */
      if (skirt) { board.remove(skirt); skirt.geometry.dispose(); }
      const P = [], C = [], grass = new THREE.Color(0x74a957), wet = new THREE.Color(0x4a86c2), soil = new THREE.Color(0x9b7a55), low = -RIVER_DROP - 10;
      const wall = (ax, az, bx, bz) => {
        const ya = groundAt(ax, az), yb = groundAt(bx, bz), band = (a0, b0, a1, b1, col) => { P.push(ax, a0, az, ax, a1, az, bx, b1, bz, ax, a0, az, bx, b1, bz, bx, b0, bz); for (let i = 0; i < 6; i++) C.push(col.r, col.g, col.b); };
        band(ya, yb, ya - 2.4, yb - 2.4, Math.min(ya, yb) < -RIVER_DROP * 0.97 ? wet : grass); band(ya - 2.4, yb - 2.4, low, low, soil);
      };
      const run = (cells, f) => { for (let q = 0; q < cells; q++) for (let i = 0; i < n - 1; i++) f(q * CELL + LINES[i], q * CELL + LINES[i + 1]); };
      run(COLS, (a, b) => { wall(a, D, b, D); wall(b, 0, a, 0); }); run(ROWS, (a, b) => { wall(0, a, 0, b); wall(W, b, W, a); });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
      skirt = new THREE.Mesh(g, skirtMat); board.add(skirt);
    }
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
      if (/^overpass-/.test(s)) return overpassJoin(r, c) ? null : { t: 'over', ew, H: 13.5, flat: 18, ext: 46, w: HW_W / 2 + 1.6 };
      if (/^bridge-/.test(s)) return { t: 'bridge', ew, H: 4.8, flat: 12, ext: 26, w: ARM_W / 2 + SIDEWALK_EXTRA };
      if (/^railbridge-/.test(s)) return { t: 'railbridge', ew, rail: true, H: 4.8, flat: 12, ext: 34, w: (BALLAST_W + 6) / 2 + 0.6 };
      if (/^foot/.test(s)) return { t: 'foot', ew, H: /^footwater/.test(s) ? 5 : 13.5, flat: 17, ext: 0, w: footDeckW(s) / 2 + 0.4 };
      return null;
    }
    function findLifts() {
      lifts = {};
      const put = (r, c, L) => (lifts[r + ',' + c] = lifts[r + ',' + c] || []).push(L);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const b = bridgeKind(r, c); if (!b) continue;
        const ends = [-1, 1].map(s => {
          const q = b.ew ? [r, c + s] : [r + s, c], n = bridgeKind(...q);
          if (n && n.t === b.t && n.ew === b.ew) return { go: true };                      // the bridge goes on
          if (!inGrid(...q)) return { far: b.t === 'foot' ? 30 : 30 + b.ext };               // off the map
          if (b.ext && straight(q[0], q[1], b.ew, b.rail)) return { far: 30 + b.ext, q };
          return { far: 30 };
        });
        const h = t => { const e = ends[t < 0 ? 0 : 1], a = Math.abs(t); return e.go || a <= b.flat ? b.H : b.H * (1 - smooth((a - b.flat) / (e.far - b.flat))); };
        put(r, c, { ew: b.ew, w: b.w, h, cls: b.t === 'over' ? 'over' : b.t === 'foot' ? 'foot' : 'bridge', main: b, open: ends.map(e => e.go ? 30 : b.flat + 4) });
        ends.forEach((e, i) => { if (e.q) put(e.q[0], e.q[1], { ew: b.ew, w: b.w, cls: b.t === 'over' ? 'over' : 'bridge', h: t => h((i ? 1 : -1) * CELL + t) }); });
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
       Everything the flat map paves in the sidewalk colour stands KERB above the road. Each square of
       ground is drawn once more, small, with the paving white and the rest black; the edge of the white
       is traced, and that shape is laid on top, with a kerb round it. (Bridges and ramps: strips.) */
    let strips = {}, stripSig = '';                          // the tiles whose sidewalks follow a slope
    const MPX = 2;                                           // the small drawing: points in a map unit
    function maskSvg(k) {
      const out = [];
      for (let r = k.r - 1; r <= k.r + k.nr; r++) for (let c = k.c - 1; c <= k.c + k.nc; c++) {
        if (!inGrid(r, c)) continue;
        const g = cellGroup(r, c), art = g && g.querySelector('.road-art'), black = `<rect x="${c * CELL}" y="${r * CELL}" width="${CELL}" height="${CELL}" fill="#000"/>`;
        if (grid[r][c].kind === 'building') out.push(black);
        if (!art || !art.firstChild) continue;
        if (strips[r + ',' + c]) { out.push(black); continue; }
        const a = art.cloneNode(true); a.querySelectorAll('.deck3d, line, text, image').forEach(n => n.remove());
        a.querySelectorAll('rect, path, circle, ellipse, polygon, polyline').forEach(n => {
          if (n.closest('defs, clipPath')) return;
          const f = attr(n, 'fill'), st = attr(n, 'stroke'), w = +(attr(n, 'stroke-width') || 1), col = f === SIDEWALK_COLOR ? '#fff' : '#000';
          if (f === 'none') { if (st && w >= 6) n.setAttribute('stroke', '#000'); else n.remove(); return; }
          if (/^rgba/.test(f || '')) { n.remove(); return; }
          n.setAttribute('fill', col); if (st) n.setAttribute('stroke', col);
        });
        out.push(ser.serializeToString(a));
      }
      const e = 0.5 / MPX, w = k.nc * CELL, h = k.nr * CELL;
      return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w * MPX + 1}" height="${h * MPX + 1}" viewBox="${k.c * CELL - e} ${k.r * CELL - e} ${w + 2 * e} ${h + 2 * e}"><rect x="${k.c * CELL - 9}" y="${k.r * CELL - 9}" width="${w + 18}" height="${h + 18}" fill="#000"/>${out.join('')}</svg>`;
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
    let maskCv = null;
    async function kerbs(k) {
      const src = maskSvg(k); if (src === k.maskSrc) return; k.maskSrc = src;
      const w = k.nc * CELL * MPX + 1, h = k.nr * CELL * MPX + 1, img = await toImage(src);
      if (!maskCv) { maskCv = document.createElement('canvas'); maskCv.getContext('2d', { willReadFrequently: true }); }
      maskCv.width = w; maskCv.height = h; const x = maskCv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
      const D = x.getImageData(0, 0, w, h).data, F = new Uint8Array((w + 2) * (h + 2));
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) F[(j + 1) * (w + 2) + i + 1] = D[(j * w + i) * 4];
      k.mask = { F, w: w + 2 };
      const X = k.nc * CELL, Z = k.nr * CELL, u = v => Math.max(0, v), loops = outlines(F, w + 2, h + 2).map(l => thin(l.map(([a, b]) => [clamp((a - 1) / MPX, 0, X), clamp((b - 1) / MPX, 0, Z)]), 0.07)).filter(l => l.length > 2 && Math.abs(area(l)) > 1.5);
      const outer = loops.filter(l => area(l) < 0).map(l => ({ l, holes: [], A: -area(l) }));
      loops.filter(l => area(l) > 0).forEach(l => { const o = outer.filter(q => inside(l[0], q.l) && q.A > area(l)).sort((a, b) => a.A - b.A)[0]; if (o) o.holes.push(l); });
      const P = [], U = [], I = [], W = [], ox = k.c * CELL, oz = k.r * CELL;
      outer.forEach(({ l, holes }) => {
        const all = [l, ...holes].flat(), b = P.length / 3, V = q => q.map(p => new THREE.Vector2(p[0], p[1]));
        all.forEach(p => { P.push(ox + p[0], KERB, oz + p[1]); U.push(p[0] / X, 1 - p[1] / Z); });
        THREE.ShapeUtils.triangulateShape(V(l), holes.map(V)).forEach(([p, q, r]) => { const A = all[p], B = all[q], C = all[r], up = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]) > 0; I.push(b + p, b + (up ? q : r), b + (up ? r : q)); });
        [l, ...holes].forEach(q => q.forEach((p, i) => {
          const n = q[(i + 1) % q.length], gx = v => v < 0.02 ? 1 : v > X - 0.02 ? 2 : 0, gz = v => v < 0.02 ? 1 : v > Z - 0.02 ? 2 : 0;
          if (gx(p[0]) && gx(p[0]) === gx(n[0]) || gz(p[1]) && gz(p[1]) === gz(n[1])) { const e = gx(p[0]) && gx(p[0]) === gx(n[0]) ? (gx(p[0]) === 1 ? k.c === 0 : k.c + k.nc === COLS) : (gz(p[1]) === 1 ? k.r === 0 : k.r + k.nr === ROWS); if (!e) return; }     // where it goes on in the next square of ground
          W.push([[ox + p[0], 0, oz + p[1]], [ox + n[0], 0, oz + n[1]], [ox + n[0], KERB, oz + n[1]], [ox + p[0], KERB, oz + p[1]]]);
        }));
      });
      if (k.kerb) { k.kerb.forEach(m => { m.parent && m.parent.remove(m); m.geometry.dispose(); }); k.kerb = null; }
      if (!P.length || !k.mesh.parent) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((v, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
      k.kerb = [new THREE.Mesh(g, k.mat), new THREE.Mesh(quadGeo(W), MAT.kerb)]; k.kerb.forEach(m => { m.receiveShadow = true; k.mesh.parent.add(m); });
    }
    /* is (x, z) on a sidewalk? 1, or 0 */
    function onKerb(x, z) {
      const r = Math.floor(z / CELL), c = Math.floor(x / CELL), s = strips[r + ',' + c];
      if (s) { const v = Math.abs(s.ew ? z - (r + 0.5) * CELL : x - (c + 0.5) * CELL); return v > ARM_W / 2 && v < HALF ? 1 : 0; }
      const k = inGrid(r, c) && chunkAt(r, c); if (!k || !k.mask) return 0;
      return k.mask.F[(Math.round((z - k.r * CELL) * MPX) + 1) * k.mask.w + Math.round((x - k.c * CELL) * MPX) + 1] > 127 ? 1 : 0;
    }
    /* how high what stands at (x, z) stands: the way there, and the kerb (a little rounded, for the wheels) */
    function surf(x, z, hx, hz, who, under) {
      const y = liftAt(x, z, hx, hz, who, under);
      if (under) { const b = boreAt(x, z); if (b) return y + (Math.abs((b.ew ? z : x) - b.mid) > ARM_W / 2 ? KERB : 0); }
      if (Math.abs(y) > 0.4 && !strips[Math.floor(z / CELL) + ',' + Math.floor(x / CELL)]) return y;        // up on a deck with no sidewalk
      return y + KERB * (onKerb(x - hx, z - hz) + onKerb(x, z) + onKerb(x + hx, z + hz)) / 3;
    }

    /* ═══════════════ what stands on the map ═══════════════ */
    const lam = c => new THREE.MeshLambertMaterial({ color: c });
    const MAT = { kerb: lam('#d3d0c8'), water: lam('#5b9bd5'), concrete: lam('#a9a59a'), dark: lam('#5f5b52'), road: lam('#6b6f76'), walk: lam('#b8b5ad'), black: new THREE.MeshBasicMaterial({ color: 0x0b0c0e }), grass: lam('#7fbb60'),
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
    for (const k of ['kerb', 'concrete', 'dark', 'wood', 'rail', 'walk']) MAT[k].side = THREE.DoubleSide;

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
      const k = chunkAt(r, c), cx = (c + 0.5) * CELL, cz = (r + 0.5) * CELL, own = l.cls === 'foot' || (l.cls === 'over' && l.main);
      let mat = k.mat;
      if (own) {                                           // its own painting: the deck without the ground under it
        if (!k.deckMat) { const cv = document.createElement('canvas'); cv.width = k.cv.width; cv.height = k.cv.height; k.deckMat = new THREE.MeshLambertMaterial({ map: texture(cv) }); k.dirty = true; }
        mat = k.deckMat;
      }
      const P = (t, s, y) => { const x = cx + (l.ew ? t : s), z = cz + (l.ew ? s : t); return [x, y, z, (x - k.c * CELL) / (k.nc * CELL), 1 - (z - k.r * CELL) / (k.nr * CELL)]; };
      const top = [], side = [], rail = [], w = l.w, N = 20, flip = !l.ew;
      const face = q => flip ? q.slice().reverse() : q;
      const rh = l.cls === 'foot' ? 2.6 : 1.7, overWater = !!l.main && waterTile(r, c);
      const ends = l.ew ? [[r, c - 1], [r, c + 1]] : [[r - 1, c], [r + 1, c]], reach = ends.map(e => overWater && carriesWater(...e) ? 30 : RIVER_ARM_W / 2);       // the water under it, each way
      const low = (t, s) => { const q = P(t, s, 0); return overWater ? groundAt(q[0], q[2]) - 0.2 : 0; };
      for (let i = 0; i < N; i++) {
        const t0 = -30 + 60 * i / N, t1 = t0 + 60 / N, y0 = l.h(t0), y1 = l.h(t1); if (y0 < 0.05 && y1 < 0.05 && !overWater) continue;
        top.push(face([P(t0, w, y0 + 0.14), P(t1, w, y1 + 0.14), P(t1, -w, y1 + 0.14), P(t0, -w, y0 + 0.14)]));
        const tm = (t0 + t1) / 2, open = overWater && Math.abs(tm) < reach[tm < 0 ? 0 : 1] || l.main && !overWater && Math.abs(tm) < l.main.flat + 4 || l.main && (tm < 0 ? l.open[0] : l.open[1]) === 30;
        const b0 = y0 - 1.5, b1 = y1 - 1.5;
        [-1, 1].forEach(s => { const b0 = open ? y0 - 1.5 : Math.min(y0, low(t0, s * w)), b1 = open ? y1 - 1.5 : Math.min(y1, low(t1, s * w)); side.push([P(t0, s * w, b0), P(t1, s * w, b1), P(t1, s * w, y1 + 0.14), P(t0, s * w, y0 + 0.14)]);
          const a = w - 0.45; rail.push([P(t0, s * a, y0), P(t1, s * a, y1), P(t1, s * a, y1 + rh), P(t0, s * a, y0 + rh)], [P(t0, s * a, y0 + rh), P(t1, s * a, y1 + rh), P(t1, s * w, y1 + rh), P(t0, s * w, y0 + rh)], [P(t0, s * w, y0), P(t1, s * w, y1), P(t1, s * w, y1 + rh), P(t0, s * w, y0 + rh)]); });
        if (open) side.push([P(t0, w, b0), P(t1, w, b1), P(t1, -w, b1), P(t0, -w, b0)]);
      }
      if (!top.length) return;
      add(fixed, quadGeo(top), mat, 0, 0, 0, true); add(fixed, quadGeo(side), MAT.concrete, 0, 0, 0, true);
      add(fixed, quadGeo(rail), l.cls === 'foot' ? MAT.rail : l.cls === 'over' ? MAT.concrete : MAT.wood, 0, 0, 0, true);
      if (strips[r + ',' + c] && !(sinks[r + ',' + c])) stripMesh(r, c, l.ew, l.h, 0.14);
      const b = l.main; if (!b) return;
      /* the water under a bridge: the painted ground has the deck there */
      if (b.t === 'bridge' || b.t === 'railbridge') {
        const [a0, a1] = reach, y = -RIVER_DROP + 0.1;
        add(fixed, quadGeo([face([P(-a0, w + 2, y), P(a1, w + 2, y), P(a1, -w - 2, y), P(-a0, -w - 2, y)])]), MAT.water);
      }
      if (overWater) add(fixed, quadGeo([-1, 1].filter((s, i) => reach[i] < 30).map(s => { const t = s * RIVER_ARM_W / 2, y = l.h(t); return [P(t, w, -RIVER_DROP - 0.2), P(t, -w, -RIVER_DROP - 0.2), P(t, -w, y), P(t, w, y)]; })), MAT.concrete, 0, 0, 0, true);
      if (overWater) ends.forEach((e, i) => {                // between two spans: a pier, standing in the water
        const n = bridgeKind(...e); if (!n || n.ew !== b.ew || !n.t.includes('bridge')) return;
        const box = (wide, y0, y1) => { const q = P((i ? 1 : -1) * 28, 0, 0), m = new THREE.BoxGeometry(l.ew ? 4 : wide, y1 - y0, l.ew ? wide : 4); add(fixed, m, MAT.concrete, q[0], (y0 + y1) / 2, q[2], true); };
        box(w * 2 + 12.4, -RIVER_DROP - 0.5, -RIVER_DROP + 1.2); box(w * 2 - 1, -RIVER_DROP, b.H - 1.2);
      });
      if (b.t === 'foot' && b.w > 6) add(fixed, new THREE.BoxGeometry(2.4, b.H - 1.5, 2.4), MAT.concrete, cx, (b.H - 1.5) / 2, cz, true);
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
          [[L - 1.2, -w + 1.2], [L - 1.2, w - 1.2], [bank + 1, -w + 1.2], [bank + 1, w - 1.2]].forEach(([t, s]) => { const p = at(t, s, 0); add(fixed, new THREE.CylinderGeometry(0.8, 0.8, RIVER_DROP + 1.5, 8), MAT.wood, p[0], -RIVER_DROP / 2 + (t > bank + 2 ? 0.8 : -0.8), p[2], true); });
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
      q = { W: cv.width / S, H: cv.height / S, mat: new THREE.MeshBasicMaterial({ map: texture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }) };
      namePics.set(key, q); return q;
    }
    function layNames() {
      namesG.children.forEach(m => m.geometry.dispose()); namesG.clear(); names = []; const used = new Set();
      activeLabels.forEach(l => {
        const e = l.group.querySelector('text'), text = e && e.textContent; if (!text || !l.group.isConnected) return;
        const m0 = /rotate\((-?[\d.]+)/.exec(attr(e, 'transform') || ''), v = !!m0 && Math.abs(Math.sin(m0[1] * Math.PI / 180)) > 0.7, hx = v ? 0 : 1, hz = v ? -1 : 0;       // along the name
        const q = namePic(text, attr(e, 'fill') || '#1a1a1a', attr(e, 'stroke') || '#ffffff'), x = +attr(e, 'x'), z = +attr(e, 'y'), n = Math.max(2, Math.ceil(q.W / 4)), P = [], I = []; used.add(q);
        for (let i = 0; i <= n; i++) {
          const a = (i / n - 0.5) * q.W, px = x + hx * a, pz = z + hz * a, y = (liftAt(px, pz, hx, hz, 'car') || groundAt(px, pz)) + 0.3;
          for (const s of [-0.5, 0.5]) P.push(px - hz * s * q.H, y, pz + hx * s * q.H);                                     // the top of the letters, then the foot
          if (i) { const b = i * 2; I.push(b - 2, b - 1, b, b, b - 1, b + 1); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((n + 1) * 4), 2)); g.setIndex(I);
        const m = new THREE.Mesh(g, q.mat); m.renderOrder = 2; namesG.add(m); names.push({ g, n, hx, hz, flip: null });
      });
      for (const [k, q] of namePics) if (!used.has(q) && namePics.size > 80) { q.mat.map.dispose(); q.mat.dispose(); namePics.delete(k); }
    }
    /* ═══════════════ the routes ═══════════════
       The lines and arrows of the 🧭 Path tool (and a game's GPS), as ribbons on the ground. */
    const routesG = new THREE.Group(); scene.add(routesG); const routeMat = {};
    const inkOf = c => routeMat[c] || (routeMat[c] = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
    function layRoutes() {
      routesG.children.forEach(m => m.geometry.dispose()); routesG.clear(); const Q = {}, inks = {};
      const high = (x, z, hx, hz) => { const s = strips[Math.floor(z / CELL) + ',' + Math.floor(x / CELL)]; return (liftAt(x, z, hx, hz, 'car') || (waterTile(Math.floor(z / CELL), Math.floor(x / CELL)) ? groundAt(x, z) : 0)) + (s && Math.abs(s.ew ? hz : hx) < 0.5 ? 0.2 : 0.2 + KERB * onKerb(x, z)) + 0.15; };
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
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {                    // a place at the end of a route, outlined in its colour
        const g = cellGroup(r, c), h = g && g.querySelector('.cell-hit'), col = h && h.dataset.hasBuilding && attr(h, 'stroke'); if (!col || !/^#/.test(col)) continue;
        const a = c * CELL + 4, b = r * CELL + 4, e = CELL - 8; ribbon([[a, b], [a + e, b], [a + e, b + e], [a, b + e], [a, b]], 2.6, col);
      }
      for (const col in Q) { const m = new THREE.Mesh(quadGeo(Q[col]), inkOf(col)); m.renderOrder = 1; routesG.add(m); }
    }
    /* a game's marks: the names under the places (#nameLayer), a ring round where to go, 🚩 where the leg starts */
    const marksG = new THREE.Group(); scene.add(marksG); let signs = [], rings = [], flags = [];
    function putMarks() {
      marksG.traverse(m => { if (m.geometry && !m.isSprite && !m.userData.keep) m.geometry.dispose(); if (m.isSprite) m.material.dispose(); }); marksG.clear(); signs = []; rings = []; flags = [];
      const N = byId('nameLayer');
      if (N) N.querySelectorAll('text').forEach(e => { const q = namePic(e.textContent, '#1a1a1a', '#ffffff'), m = new THREE.Sprite(new THREE.SpriteMaterial({ map: q.mat.map, depthWrite: false })), k = 0.78; m.scale.set(q.W * k, q.H * k, 1); m.renderOrder = 5; marksG.add(m); signs.push({ m, x: +attr(e, 'x'), z: (Math.floor(+attr(e, 'y') / CELL) + 0.5) * CELL }); });
      svg.querySelectorAll('.dest-ring').forEach(e => { const m = new THREE.Mesh(new THREE.TorusGeometry(+attr(e, 'r') || 28, 1.5, 10, 56).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true })); m.position.set(+attr(e, 'cx'), 2, +attr(e, 'cy')); marksG.add(m); rings.push(m); });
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
      boreMat[k] = glow ? new THREE.MeshBasicMaterial(o) : new THREE.MeshLambertMaterial(o); seeMat[k] = boreMat[k].clone(); seeMat[k].transparent = true;
    }
    function boreMeshes(b) {
      const A = ARM_W / 2, P = (u, v, y) => b.ew ? [u, y, b.mid + v] : [b.mid - v, y, u];      // v: to the right, looking the way u goes up
      /* a stretch from lo to hi: its floor, sidewalks and walls (top(u): how high the walls go) */
      const stretch = (Q, lo, hi, floor, top, R) => {
        const put = (k, ...q) => (Q[k] = Q[k] || []).push(q), N = Math.max(4, Math.round((hi - lo) / 5));
        for (let i = 0; i < N; i++) {
          const u0 = lo + (hi - lo) * i / N, u1 = lo + (hi - lo) * (i + 1) / N, y0 = floor(u0), y1 = floor(u1), h0 = top(u0), h1 = top(u1), flat = (k, v0, v1, a0, a1) => put(k, P(u0, v1, a0), P(u1, v1, a1), P(u1, v0, a1), P(u0, v0, a0));
          flat('road' + R, -A, A, y0, y1); flat('walk' + R, A, HALF, y0 + KERB, y1 + KERB); flat('walk' + R, -HALF, -A, y0 + KERB, y1 + KERB);
          [-1, 1].forEach(s => {
            const up = (k, v, a0, a1, c0, c1) => { const q = [P(u0, v, a0), P(u1, v, a1), P(u1, v, c1), P(u0, v, c0)]; put(k, ...(s < 0 ? q : q.reverse())); };      // facing in
            up('kerb' + R, s * A, y0, y1, y0 + KERB, y1 + KERB); up('wall' + R, s * HALF, y0 + KERB, y1 + KERB, h0, h1); if (!R) up('band', s * (HALF - 0.05), y0 + 3.2, y1 + 3.2, y0 + 4.6, y1 + 4.6);
            flat('rim' + s, s > 0 ? HALF : -HALF - 1.6, s > 0 ? HALF + 1.6 : -HALF, h0, h1);
          });
          if (!R) put('roof', P(u0, -HALF, h0), P(u1, -HALF, h1), P(u1, HALF, h1), P(u0, HALF, h0));
        }
        for (let u = Math.ceil(lo / 10) * 10; u < hi - 5; u += 10) put('line', P(u, 1, floor(u) + 0.06), P(u + 5, 1, floor(u + 5) + 0.06), P(u + 5, -1, floor(u + 5) + 0.06), P(u, -1, floor(u) + 0.06));
        if (!R) for (let u = lo + 8; u < hi - 4; u += 16) [-1, 1].forEach(s => { const y = floor(u) + 9.6, v = s * (HALF - 0.12), q = [P(u - 1.8, v, y), P(u + 1.8, v, y), P(u + 1.8, v, y + 0.9), P(u - 1.8, v, y + 0.9)]; put('lamp', ...(s < 0 ? q : q.reverse())); });
      };
      const Q = {}, S = {}; b.see = []; b.extra = [];
      if (!b.shut) { stretch(Q, b.lo, b.hi, b.floor, u => b.floor(u) + TUN_H, ''); Object.assign(S, Q); for (const k in S) S[k] = S[k].slice(); }
      b.ends.forEach(e => { const far = e.face + e.sg * (PORTAL_OFF + e.to), f = u => e.h((u - e.face) * e.sg - PORTAL_OFF); stretch(S, Math.min(e.face, far), Math.max(e.face, far), f, u => Math.max(0, f(u)), 'R'); });       // through the ground: the ramps too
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
      const cx = (c + 0.5) * CELL, cz = (r + 0.5) * CELL, P = (t, v, y) => sk.ew ? [cx + t, y, cz + v] : [cx + v, y, cz + t], wall = [], cap = [], rail = [], sg = sk.sg;
      const end = sk.mouth ? -PORTAL_OFF : -30, ts = a => a * sg, N = 20;
      for (let i = 0; i < N; i++) {
        const a0 = end + (30 - end) * i / N, a1 = end + (30 - end) * (i + 1) / N, y0 = sk.h(ts(a0)), y1 = sk.h(ts(a1)); if (y0 > -0.03 && y1 > -0.03) continue;
        [-1, 1].forEach(s => {
          const v = s * HALF, o = s * (HALF + 1.2), q = (u, w, y) => P(ts(u), w, y), hi = 0.3;
          wall.push([q(a0, v, y0 - 0.2), q(a1, v, y1 - 0.2), q(a1, v, hi), q(a0, v, hi)]);
          cap.push([q(a0, v, hi), q(a1, v, hi), q(a1, o, hi), q(a0, o, hi)], [q(a0, o, 0), q(a1, o, 0), q(a1, o, hi), q(a0, o, hi)]);
          if (Math.min(y0, y1) < -1.2) { const m = s * (HALF + 0.6); [[1.3, 1.55], [2.3, 2.6]].forEach(([b0, b1]) => rail.push([q(a0, m, b0), q(a1, m, b0), q(a1, m, b1), q(a0, m, b1)])); if (i % 3 === 0) rail.push([q(a0, m - 0.15, 0.2), q(a0, m + 0.15, 0.2), q(a0, m + 0.15, 2.6), q(a0, m - 0.15, 2.6)], [q(a0 - 0.15, m, 0.2), q(a0 + 0.15, m, 0.2), q(a0 + 0.15, m, 2.6), q(a0 - 0.15, m, 2.6)]); }
        });
      }
      if (wall.length) { add(fixed, quadGeo(wall), MAT.concrete, 0, 0, 0, true); add(fixed, quadGeo(cap), MAT.kerb); }
      if (rail.length) add(fixed, quadGeo(rail), MAT.rail, 0, 0, 0, true);
      stripMesh(r, c, sk.ew, sk.h, 0, sk.mouth && sg > 0 ? -PORTAL_OFF : -30, sk.mouth && sg < 0 ? PORTAL_OFF : 30);
      if (!sk.mouth) return;
      const box = (a, v, y, da, dv, dy, m, cast) => { const p = P(ts(a), v, y); return add(fixed, new THREE.BoxGeometry(sk.ew ? da : dv, dy, sk.ew ? dv : da), m, p[0], p[1], p[2], cast); }, X = -PORTAL_OFF;
      box(X + 0.2, 0, TUN_ROOF + 0.7, 2.6, HALF * 2, 1.4, MAT.concrete, true);                          // the beam over the way in: its top is just below the land
      box(X + 0.2, 0, TUN_ROOF + 1.45, 3, HALF * 2, 0.14, MAT.dark);
      box(X - 0.6, 0, -0.3, 1, HALF * 2, 0.55, MAT.dark);                                                  // the edge of the land behind it
      [-1, 1].forEach(s => box(X + 0.2, s * (HALF - 0.7), TUN_FLOOR + TUN_H / 2, 2.4, 1.4, TUN_H, MAT.concrete, true));
      if (sk.mouth.two) return;
      const n0 = fixed.children.length;
      /* no other end: walled up, a red and white barrier across the road, and a no-entry sign */
      box(X - 0.6, 0, TUN_FLOOR + TUN_H / 2, 1, HALF * 2 - 2, TUN_H, MAT.shut);
      const b = X + 5, W = ARM_W + 3, n = 8;
      for (let i = 0; i < n; i++) [3.1, 5.6].forEach((y, k) => box(b, -W / 2 + W * (i + 0.5) / n, TUN_FLOOR + y, 0.6, W / n, 1.7, (i + k) % 2 ? MAT.white : MAT.red, true));
      [-1, 1].forEach(s => { box(b, s * (W / 2 - 1.4), TUN_FLOOR + 3.2, 0.9, 0.7, 6.8, MAT.pole, true); box(b, s * (W / 2 - 1.4), TUN_FLOOR + 0.4, 4.4, 1.2, 0.8, MAT.pole, true); });
      const disc = (rad, d, m) => { const p = P(ts(X + d), 0, TUN_FLOOR + 9.4), q = add(fixed, new THREE.CylinderGeometry(rad, rad, 0.3, 28).rotateZ(Math.PI / 2), m, p[0], p[1], p[2]); if (!sk.ew) q.rotation.y = Math.PI / 2; };
      disc(2.7, 0.2, MAT.white); disc(2.4, 0.35, MAT.red); box(X + 0.6, 0, TUN_FLOOR + 9.4, 0.3, 3.4, 0.9, MAT.white);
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
      return (emojiCache[ch] = { geo, W, H, mat: new THREE.MeshBasicMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide }) });
    }
    const pinCol = { red: '#e02f2f', orange: '#fb8c00', yellow: '#fdd835', green: '#34a853', blue: '#1e88e5', purple: '#8e24aa' };
    const pinGeo = [new THREE.ConeGeometry(5.4, 15, 20).rotateX(Math.PI).translate(0, 7.5, 0), new THREE.SphereGeometry(6.6, 22, 16).translate(0, 17, 0), new THREE.SphereGeometry(2.7, 14, 10)];

    function stand() {                                       // put up everything that stands on the map
      if (fixed) { world.remove(fixed); fixed.traverse(m => { if (m.geometry && !m.userData.keep) m.geometry.dispose(); }); }
      fixed = new THREE.Group(); world.add(fixed); emojis = []; pins = [];
      findLifts(); findTunnels(); terrain(); docks(); namesStale = routesStale = true; xk.bore = null;
      strips = {}; Object.keys(lifts).forEach(k => lifts[k].forEach(l => { const [r, c] = k.split(',').map(Number); if (l.cls === 'bridge' && Math.abs(l.w - HALF) < 0.1) strips[r + ',' + c] = l; })); Object.assign(strips, sinks);
      const ss = Object.keys(strips).sort().join(';'); if (ss !== stripSig) { stripSig = ss; dirtyAll(); }
      bores.forEach(boreMeshes); Object.values(sinks).forEach(k => { if (k.mouth && !k.mouth.two) boreMeshes(k.end.bore); }); Object.keys(sinks).forEach(k => { const [r, c] = k.split(',').map(Number); cutting(r, c, sinks[k]); });
      Object.keys(lifts).forEach(k => { const [r, c] = k.split(',').map(Number); lifts[k].forEach(l => deckMeshes(r, c, l)); });
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const t = cellText(r, c), ch = t && t.textContent.trim(), x = (c + 0.5) * CELL, z = (r + 0.5) * CELL; let top = 4;
        if (ch) {
          const E = emoji(ch), g = new THREE.Group(); g.position.set(x, 0.3, z); fixed.add(g);
          const m = add(g, E.geo, E.mat, 0, 0.1, 0); m.userData = { keep: true, r, c, W: E.W, H: E.H }; m.receiveShadow = false; emojis.push(m);
          const b = add(fixed, new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2).scale(E.W * 0.44, 1, 7.5), MAT.blob, x, 0.32, z); b.receiveShadow = false; m.userData.blob = b;
          top = E.H + 2;
        }
        const p = grid[r][c].pin;
        if (p) {
          const g = new THREE.Group(); g.position.set(x, top, z); g.userData = { r, c, top }; fixed.add(g); const m = lam(pinCol[p] || pinCol.red);
          [0, 1].forEach(i => { const q = add(g, pinGeo[i], m, 0, 0, 0, true); q.userData.keep = true; });
          [1, -1].forEach(s => { const q = add(g, pinGeo[2], MAT.white, 0, 17, s * 4.9); q.userData.keep = true; }); pins.push(g);
        }
      }
    }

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
      return (numCache[k] = new THREE.MeshBasicMaterial({ map: texture(cv) }));
    }
    function standSignals() {
      signalsG.traverse(m => { if (m.geometry) m.geometry.dispose(); }); signalsG.clear(); lampList = []; counts = [];
      sigRef = signals; railRef = railSigs; pedRef = pedSigs;
      const B = { pole: [], head: [], white: [], red: [] };                                    // boxes and poles, joined into one mesh for each colour
      const put = (k, g) => B[k].push(g.index ? g.toNonIndexed() : g);
      const pole = (x, z, h, r) => put('pole', new THREE.CylinderGeometry(r || 0.6, (r || 0.6) * 1.2, h, 8).translate(x, h / 2, z));
      const arm = (x0, z0, x1, z1, y, r) => { const l = Math.hypot(x1 - x0, z1 - z0); if (l > 0.1) put('pole', new THREE.BoxGeometry(l, r || 0.8, r || 0.8).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, y, (z0 + z1) / 2)); };
      const block = (k, x, y, z, w, h, d, th, roll, off) => put(k, new THREE.BoxGeometry(d, h, w).rotateX(roll || 0).translate(off || 0, 0, 0).rotateY(-th).translate(x, y, z));   // w across, d deep, facing th
      const lamp = (x, y, z, r, k, on) => lampList.push({ x, y, z, r, k, on });
      const styleMast = lightStyle === 'mast' || lightStyle === 'mastcount', wires = new Set();
      signals.forEach(sg => {
        const [dr, dc] = DIRVEC[sg.side], hx = -dc, hz = -dr, m = edgeMid(sg.r, sg.c, sg.side), lat = ARM_W / 2 + (sg.crossing ? 6.6 : 4.6);
        const x = m.x + hx * 6 - hz * lat, z = m.y + hz * 6 + hx * lat, th = Math.atan2(-hz, -hx), fx = -hx, fz = -hz, sx = -hz, sz = hx;     // f: toward the traffic; s: to its right
        if (sg.crossing) {
          pole(x, z, 17, 0.55);
          [0.62, -0.62].forEach(a => { block('red', x + fx * 0.75, 14, z + fz * 0.75, 11.4, 2.5, 0.3, th, a); block('white', x + fx * 0.85, 14, z + fz * 0.85, 10.7, 1.8, 0.4, th, a); });
          block('head', x + fx * 0.5, 8.4, z + fz * 0.5, 10.6, 3.8, 1, th);
          [[-1, 'f0'], [1, 'f1']].forEach(([s, f]) => lamp(x + fx * 1.2 + sx * s * 3.1, 8.4, z + fz * 1.2 + sz * s * 3.1, 1.45, 'r', () => sg.shown === f));
          return;
        }
        let qx = x, qz = z, y = 11.6;
        if (styleMast) {
          const IN = 10.4; qx = m.x + hx * IN; qz = m.y + hz * IN; const px = x + hx * (IN - 6), pz = z + hz * (IN - 6);
          qx += sx * CAR_LANE * 0.6; qz += sz * CAR_LANE * 0.6; y = 15.4; pole(px, pz, 20.4, 0.7); arm(px, pz, qx - sx * 1.2, qz - sz * 1.2, 19.8, 0.9);
        } else if (lightStyle === 'span') {
          const C = cellCenter(sg.r, sg.c), k = PED_OFF + 4; qx = C.x + hx * (ARM_W / 2 + 2) + sx * CAR_LANE; qz = C.y + hz * (ARM_W / 2 + 2) + sz * CAR_LANE; y = 15.6; put('pole', new THREE.CylinderGeometry(0.14, 0.14, 3, 5).translate(qx, 20.4, qz));
          if (!wires.has(sg.r + ',' + sg.c)) { wires.add(sg.r + ',' + sg.c); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i, q) => { pole(C.x + a * k, C.y + b * k, 22.4, 0.6); const n = q[(i + 1) % 4]; arm(C.x + a * k, C.y + b * k, C.x + n[0] * k, C.y + n[1] * k, 21.9, 0.25); if (i < 2) arm(C.x + a * k, C.y + b * k, C.x - a * k, C.y - b * k, 21.9, 0.25); }); }
        } else pole(x, z, 8, 0.6);
        block('head', qx, y, qz, 3.7, 9, 2, th);
        [['r', 2.8], ['y', 0], ['g', -2.8]].forEach(([k, d]) => lamp(qx + fx * 0.9, y + d, qz + fz * 0.9, 1.22, k, () => sg.shown === k));
        if (sg.count) {
          const nx = qx - sx * 4.4, nz = qz - sz * 4.4; block('head', nx, y + 2.2, nz, 5, 4, 1.2, th);
          const n = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.3), number('0', 'r')); n.position.set(nx + fx * 0.66, y + 2.2, nz + fz * 0.66); n.rotation.y = Math.atan2(fx, fz); signalsG.add(n); counts.push({ n, sg, key: '' });
        }
      });
      (pedSigs || []).forEach((sg, i) => {
        const on = DIRVEC[sg.d], C = cellCenter(sg.r, sg.c), sd = pedSigs.slice(0, i).filter(q => q.r === sg.r && q.c === sg.c && q.d === sg.d).length ? 1 : -1;
        const along = CELL / 2 - 2.2, perp = PED_OFF + 6.4, x = C.x + on[1] * along + (on[0] ? sd * perp : 0), z = C.y + on[0] * along + (on[1] ? sd * perp : 0);
        const th = on[0] ? (sd > 0 ? Math.PI : 0) : (sd > 0 ? -Math.PI / 2 : Math.PI / 2), fx = Math.cos(th), fz = Math.sin(th);   // facing the people across the road
        pole(x, z, 7.4, 0.35); block('head', x + fx * 0.4, 8.3, z + fz * 0.4, 2.5, 4.4, 1.3, th);
        lamp(x + fx * 1, 9.3, z + fz * 1, 0.92, 'r', () => sg.shown === 'h'); lamp(x + fx * 1, 7.3, z + fz * 1, 0.92, 'w', () => sg.shown === 'w');
      });
      Object.values(railSigs || {}).forEach(sg => {
        const [ra, ca] = rcOf(sg.from), [rb, cb] = rcOf(sg.to), dr = rb - ra, dc = cb - ca, side = dr ? (dr > 0 ? 'S' : 'N') : (dc > 0 ? 'E' : 'W'), m = edgeMid(ra, ca, side), lat = BALLAST_W / 2 + 4.6;
        const x = m.x - dc * 5 - dr * lat, z = m.y - dr * 5 + dc * lat, fx = -dc, fz = -dr, th = Math.atan2(fz, fx);
        pole(x, z, 11, 0.45); if (sg.chain) block('white', x - fx * 0.1, 12.8, z - fz * 0.1, 4.2, 9.2, 1, th);
        block('head', x + fx * 0.5, 12.8, z + fz * 0.5, 3.2, 8.2, 1.4, th);
        [['r', 2.5], [sg.chain ? 'b' : 'y', 0], ['g', -2.5]].forEach(([k, d]) => lamp(x + fx * 1.2, 12.8 + d, z + fz * 1.2, 1.05, k, () => sg.shown === k));
      });
      for (const k in B) if (B[k].length) {
        const n = B[k].reduce((a, g) => a + g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3); let i = 0;
        B[k].forEach(g => { P.set(g.attributes.position.array, i); N.set(g.attributes.normal.array, i); i += g.attributes.position.array.length; g.dispose(); });
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        const m = new THREE.Mesh(g, MAT[k]); m.castShadow = true; signalsG.add(m);
      }
      lamps = null;
      if (lampList.length) {
        lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial(), lampList.length); lamps.frustumCulled = false;
        const M = new THREE.Matrix4(); lampList.forEach((l, i) => { M.makeScale(l.r, l.r, l.r).setPosition(l.x, l.y, l.z); lamps.setMatrixAt(i, M); lamps.setColorAt(i, lampCol[l.k][0]); l.st = false; }); signalsG.add(lamps);
      }
    }
    function lightUp() {
      if (signals !== sigRef || railSigs !== railRef || pedSigs !== pedRef) standSignals();
      let any = false;
      lampList.forEach((l, i) => { const on = l.on(); if (on !== l.st) { l.st = on; lamps.setColorAt(i, lampCol[l.k][on ? 1 : 0]); any = true; } });
      if (any) lamps.instanceColor.needsUpdate = true;
      counts.forEach(q => { if (q.key !== q.sg.countShown) { q.key = q.sg.countShown; if (q.key) q.n.material = number(q.key.slice(1), q.key[0]); } });
    }

    /* ═══════════════ what moves ═══════════════ */
    const models = new Map();                                // an engine drawing → its model
    let tick = 0;
    function modelFor(el, spec) {
      let m = models.get(el);
      if (!m) { m = kit.make(spec || { kind: 'car', color: '#1e88e5' }); m.rotation.order = 'YZX'; movers.add(m); models.set(el, m); }
      m.userData.seen = tick; return m;
    }
    const dress = (m, mat, shadow) => { const b = m.userData.body; if (b.material !== mat) b.material = mat; b.castShadow = shadow !== false; };
    /* on the road at (x, z), facing (hx, hz), nose and tail at the height of the way under them */
    function ride(m, x, z, hx, hz, len, who, under) {
      const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l; const d = len * 0.33;
      const at = who === 'train' ? liftAt : surf, a = at(x + hx * d, z + hz * d, hx, hz, who, under), b = at(x - hx * d, z - hz * d, hx, hz, who, under);
      m.position.set(x, (a + b) / 2 + (a > 0.8 || b > 0.8 ? 0.14 : 0.04), z); m.rotation.set(0, -Math.atan2(hz, hx), Math.atan2(a - b, 2 * d));
    }
    /* the layers of a model: in the tunnel that shows through the ground, or not */
    const show = (m, on) => { if (m.userData.seeThrough !== on) { m.userData.seeThrough = on; m.traverse(q => { if (on) q.layers.enable(XRAY); else q.layers.disable(XRAY); }); } };
    function moveAll() {
      tick++;
      const t = clock;
      vehicles.forEach(v => {
        const tun = v.type === 'road' && inTunnel(v), water = v.type === 'ship';
        v.units.forEach(u => {
          if (u.x == null || !u.el) return;
          const m = modelFor(u.el, u.el.m3), op = water ? 1 : +(u._op == null ? 1 : u._op);
          m.visible = op > 0.04; if (!m.visible) return;
          if (water) { const l = Math.hypot(u.hx, u.hy) || 1; m.position.set(u.x, Math.sin(t * 1.3 + u.x * 0.05) * 0.12 - RIVER_DROP, u.y); m.rotation.set(Math.sin(t * 0.9 + u.y * 0.04) * 0.012, -Math.atan2(u.hy / l, u.hx / l), 0); }
          else ride(m, u.x, u.y, u.hx, u.hy, u.len, v.type === 'train' ? 'train' : 'car', tun);
          m.scale.setScalar(op < 1 ? 0.35 + 0.65 * op : 1);                // out of a place's door (or a station): it grows as it comes
          dress(m, vehMat); show(m, !!xk.bore && (tun && boreAt(u.x, u.y) || (inSink(u.x, u.y) || { k: { end: {} } }).k.end.bore) === xk.bore);
          if (v.type === 'road') kit.setTail(m, v.tailShown || 'off');
        });
      });
      planes.forEach(pl => {
        const m = modelFor(pl.body, pl.body.m3), tf = attr(pl.body, 'transform') || '', q = /translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)/.exec(tf); if (!q) return;
        const op = +attr(pl.el, 'opacity'), alt = pl.alt || 0, y = alt * 78, dy = m.userData.y == null ? 0 : y - m.userData.y, dx = Math.hypot(+q[1] - m.position.x, +q[2] - m.position.z); m.userData.y = y;
        const want = dx > 0.02 ? clamp(Math.atan2(dy, dx), -0.3, 0.35) : 0, yaw = -q[3] * Math.PI / 180, ud = m.userData;
        let dw = ud.yaw == null ? 0 : yaw - ud.yaw; dw = Math.atan2(Math.sin(dw), Math.cos(dw)); ud.yaw = yaw; ud.pitch = (ud.pitch || 0) + (want - (ud.pitch || 0)) * 0.08; ud.bank = (ud.bank || 0) + ((alt > 0.15 ? clamp(-dw * 14, -0.5, 0.5) : 0) - (ud.bank || 0)) * 0.08;
        m.position.set(+q[1], y + 0.1, +q[2]); m.rotation.set(-ud.bank, yaw, ud.pitch);
        m.visible = op > 0.04; m.scale.setScalar(op < 1 ? 0.3 + 0.7 * op : 1); dress(m, airMat); kit.spin(m, t);
      });
      crowd.begin();
      peds.forEach(p => {
        if (!p._look) { const e = p.el.querySelectorAll('ellipse'), h = p.el.querySelector('circle'); p._look = HousePeople3D.look(1 + Math.floor(Math.random() * 1e6), { shirt: attr(e[e.length - 1], 'fill'), hair: attr(h, 'fill') }); }
        const op = +(attr(p.el, 'opacity') || 1), q = p.pos; if (op < 0.05 || q.x < 0 || q.y < 0 || q.x > COLS * CELL || q.y > ROWS * CELL) return;
        const y = surf(q.x, q.y, q.hx, q.hy, 'ped'); p._y = p._y == null ? y : p._y + (y - p._y) * 0.4;
        crowd.draw(p._look, { x: q.x, y: p._y + 0.06, z: q.y, yaw: p.angle + (p.twist || 0), phase: p.step, stride: p.vel > 0.3 ? Math.min(1, p.vel / 4) : 0,
          pose: p.hailTaxi && !p.boarding ? 'hail' : p.chat ? 'talk' : null, t: t + (p.latBase || 0), scale: 0.4 + 0.6 * op });
      });
      player();
      const er = byId('errandWalker'), ep = er && poseOf(er);                                  // the one who runs the errands (out of the car, into the place, and back)
      if (ep) {
        const W = errand || (errand = { el: null }); if (W.el !== er) { const f = [...er.querySelectorAll('ellipse, circle')].map(q => attr(q, 'fill')).filter(q => /^#/.test(q)); Object.assign(W, { el: er, x: ep.x, z: ep.z, ph: 0, st: 0, look: HousePeople3D.look(11, { shirt: f[2], hair: f[5] }) }); }
        const d = Math.hypot(ep.x - W.x, ep.z - W.z); W.x = ep.x; W.z = ep.z; W.ph += d * 0.75; W.st += ((d > 0.01 ? 1 : 0) - W.st) * 0.25; const op = +(attr(er, 'opacity') || 1);
        if (op > 0.05) crowd.draw(W.look, { x: ep.x, y: surf(ep.x, ep.z, Math.cos(ep.a), Math.sin(ep.a), 'ped') + 0.06, z: ep.z, yaw: ep.a, phase: W.ph, stride: W.st, t: clock, scale: 0.4 + 0.6 * op });
      } else errand = null;
      crowd.end(camera, renderer);
      for (const [el, m] of models) if (m.userData.seen !== tick) { movers.remove(m); models.delete(el); }
      wakes(t); ropes();
    }

    /* the wash behind the ships, and the towlines */
    const wash = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 420);
    wash.frustumCulled = false; wash.count = 0; wash.renderOrder = 1; wash.material.clippingPlanes = edge; scene.add(wash);
    const wM = new THREE.Matrix4(), wQ = new THREE.Quaternion(), wP = new THREE.Vector3(), wS = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), wC = new THREE.Color(), wA = new THREE.Color('#5b9bd5'), wB = new THREE.Color('#ffffff');
    function wakes(t) {
      let n = 0;
      for (let i = Math.max(0, trails.length - 420); i < trails.length; i++) {
        const q = trails[i], e = q.el, a = clamp((t - q.born) / TRAIL_LIFE, 0, 1);
        if (!q.p3) q.p3 = ['x1', 'y1', 'x2', 'y2'].map(k => +attr(e, k));
        const [x1, y1, x2, y2] = q.p3, l = Math.hypot(x2 - x1, y2 - y1);
        wM.compose(wP.set((x1 + x2) / 2, 0.2 - RIVER_DROP + i * 0.0002, (y1 + y2) / 2), wQ.setFromAxisAngle(UP, -Math.atan2(y2 - y1, x2 - x1)), wS.set(l + 0.3, 1, q.w * (0.45 + 0.6 * a)));
        wash.setMatrixAt(n, wM); wash.setColorAt(n++, wC.copy(wA).lerp(wB, 0.55 * (1 - a) * (1 - a)));
      }
      wash.count = n; wash.instanceMatrix.needsUpdate = true; if (wash.instanceColor) wash.instanceColor.needsUpdate = true;
    }
    const lineSet = (mat, max) => { const g = new THREE.BufferGeometry(), p = new THREE.BufferAttribute(new Float32Array(max * 6), 3); p.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', p); const l = new THREE.LineSegments(g, mat); l.frustumCulled = false; scene.add(l); return { l, p, g, n: 0, max }; };
    const rope = lineSet(new THREE.LineBasicMaterial({ color: 0x4e3b2a, clippingPlanes: edge }), 200);
    const pathSegs = (d, f) => { let x = 0, y = 0; (d || '').replace(/([ML])\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/g, (m, c, a, b) => { a = +a; b = +b; if (c === 'L') f(x, y, a, b); x = a; y = b; }); };
    function ropes() {
      rope.n = 0; const A = rope.p.array;
      vehicles.forEach(v => { if (v.rope) pathSegs(attr(v.rope, 'd'), (x0, y0, x1, y1) => { if (rope.n < rope.max) A.set([x0, 2.9 - RIVER_DROP, y0, x1, 2.9 - RIVER_DROP, y1], rope.n++ * 6); }); });
      rope.g.setDrawRange(0, rope.n * 2); rope.p.needsUpdate = true;
    }

    /* ── 🚘 the driver's own car (house-drive.js), its guide lines, and the camera that follows it ── */
    const guide = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); guide.frustumCulled = false; guide.renderOrder = 3; scene.add(guide);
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
          const op = driverOpts(), W = walker || (walker = { x: p.x, z: p.z, ph: 0, st: 0, key: '' }), key = JSON.stringify(op.walker || op.pedestrian || op.color || '');
          if (W.key !== key) { W.key = key; const f = [...el.querySelectorAll('ellipse[fill], circle[fill]')].map(q => attr(q, 'fill')).filter(q => /^#[0-9a-f]{6}$/i.test(q)); W.look = HousePeople3D.look(7, { shirt: f[f.length - 2], hair: f[f.length - 1] }); }
          const d = Math.hypot(p.x - W.x, p.z - W.z), v = Math.min(60, d / Math.max(0.008, dtNow)); W.x = p.x; W.z = p.z; W.st += ((v > 0.5 ? clamp(v / 7, 0.6, 1.7) : 0) - W.st) * 0.25; W.ph += d * 0.75;
          W.y = surf(p.x, p.z, Math.cos(p.a), Math.sin(p.a), 'ped') * 0.4 + (W.y || 0) * 0.6;
          crowd.draw(W.look, { x: p.x, y: W.y + 0.06, z: p.z, yaw: p.a, phase: W.ph, stride: W.st, t: clock }); return;
        }
        if (el.m3.kind === 'moto') { const two = !!el.querySelector('[data-passenger]') && el.querySelector('[data-passenger]').style.display !== 'none'; if (!!el.m3.two !== two) { el.m3.two = two; const old = models.get(el); if (old) { movers.remove(old); models.delete(el); } } }      // (someone rides behind, or has got off)
        /* in a tunnel? In by a mouth, and till it comes out again (not on a street that crosses over it) */
        const b = boreAt(p.x, p.z), q0 = inSink(p.x, p.z); if (!b) el._in = !!(q0 && q0.k.mouth && q0.k.mouth.two && Math.abs(q0.v) < HALF && q0.k.h(q0.t) < TUN_FLOOR / 2) ; const under = !!el._in;
        if (under && b) down = b; else if (q0 && Math.abs(q0.v) < HALF && !(q0.k.mouth && q0.a < -PORTAL_OFF) && q0.k.h(q0.t) < -2.5) down = down || q0.k.end.bore;      // down on a ramp: seen past the wall beside it
        const m = modelFor(el, el.m3); if (!first) first = p; p.under = under;
        ride(m, p.x, p.z, Math.cos(p.a), Math.sin(p.a), { car: 13, taxi: 13, pickup: 15.5, van: 15.5, bus: 34, moto: 6.6, tractor: 11.5, trailer: 30 }[el.m3.kind] || 13, 'car', under); m.visible = true; show(m, (under || !!q0) && !!xk.bore);
        const gh = ghost && !under; m.userData.body.material = gh ? ghostMat : vehMat; m.renderOrder = gh ? 9 : 0;
        const q = el.querySelector('[data-tail]'), f = q && attr(q, 'fill'); if (f) kit.setTail(m, f === TAIL.rev ? 'rev' : f === TAIL.brake ? 'brake' : 'off');
        const bl = m.userData.blink || (m.userData.blink = blinkers(m, el.m3)); ['L', 'R'].forEach(s => { const b = el.querySelector('.blinker-' + s); bl[s].visible = !!b && b.classList.contains('on'); });
      });
      seeBore(down);
      if (guide.layers.mask !== (xk.bore ? 3 : 1)) guide.layers.mask = xk.bore ? 3 : 1;
      const un = !!(first && first.under); let n = 0; const way = layer.querySelector('.way-guides');
      if (way) way.querySelectorAll('path').forEach(e => { wC.set(attr(e, 'stroke') || '#fff'); pathSegs(attr(e, 'd'), (x0, y0, x1, y1) => {
        if (n >= 400) return; const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l, nx = -uy * 0.7, nz = ux * 0.7, a = surf(x0, y0, ux, uy, 'car', un) + 0.4, b = surf(x1, y1, ux, uy, 'car', un) + 0.4;
        gP.array.set([x0 - nx, a, y0 - nz, x1 - nx, b, y1 - nz, x1 + nx, b, y1 + nz, x0 - nx, a, y0 - nz, x1 + nx, b, y1 + nz, x0 + nx, a, y0 + nz], n * 18); for (let i = 0; i < 6; i++) gC.array.set([wC.r, wC.g, wC.b], n * 18 + i * 3); n++; }); });
      guide.geometry.setDrawRange(0, n * 6); gP.needsUpdate = gC.needsUpdate = true;
      if (first) {
        const fresh = !drive; drive = first;
        if (fresh || tick % 30 === 0) cam.carUp = driverOpts().view === 'car';
        if (fresh) { cam.follow = { dist: first.foot ? 95 : 150, t: 0 }; cam.pitch = Math.min(cam.pitch, 0.75); }
      }
    }
    const blinkMat = new THREE.MeshBasicMaterial({ color: 0xffb300 }), blinkGeo = new THREE.BoxGeometry(0.9, 0.9, 1);
    function blinkers(m, spec) {
      const [L, W, y] = { car: [12.6, 3.7, 2.9], taxi: [12.6, 3.7, 2.9], pickup: [15, 3.9, 3.4], van: [15, 3.95, 3.6], bus: [33.4, 4.3, 3], moto: [5.4, 1.2, 2.8], tractor: [11, 4.2, 3.8], trailer: [29.6, 4.2, 3.4] }[spec.kind] || [12.6, 3.7, 2.9], out = {};
      [['L', -1], ['R', 1]].forEach(([k, s]) => { const g = new THREE.Group(); [-L / 2, L / 2].forEach(x => { const b = new THREE.Mesh(blinkGeo, blinkMat); b.position.set(x, y, s * (W - 0.2)); if (spec.kind === 'moto') b.scale.setScalar(0.6); g.add(b); }); g.visible = false; m.add(g); out[k] = g; });
      return out;
    }

    /* ═══════════════ the camera ═══════════════ */
    const cam = { tx: 0, tz: 0, yaw: 0, pitch: 0.74, dist: 800, follow: null, carUp: false, min: 45, max: 3000 };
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
    function fit(jump) { base = fitDist(); Object.assign(cam, { tx: COLS * CELL / 2, tz: homeZ, dist: base, pitch: HOME(), yaw: 0, max: base * 1.6 }); if (cam.follow) cam.follow.dist = 150; if (jump) Object.assign(cur, { tx: cam.tx, tz: cam.tz, yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist }); pct(); }
    /* house-drive.js says where to look while it drives: { x, y, zoom, ang (how far the map is turned, car up), lift } */
    const dcam = () => (cam.follow && drive && HouseCity.driveCam) || null, followAt = z => Math.max(cam.min, 0.6 * Math.max(COLS, ROWS) * CELL / z / (2 * Math.tan(camera.fov * Math.PI / 360)));      // how far back for that zoom: about what the flat map shows, a little nearer
    const farOut = D => D.zoom < 1.08;                       // zoomed all the way out: the whole map
    function pct() {
      const D = dcam(), e = $('zoomPct'), d = cam.follow ? cam.follow.dist : cam.dist; if (e && on) e.textContent = Math.round((D ? D.zoom : base / d) * 100) + '%';
      const a = $('zoomInBtn'), b = $('zoomOutBtn'); if (on && a) a.disabled = D ? D.zoom > 7.9 : d <= cam.min + 0.5; if (on && b) b.disabled = D ? D.zoom < 1.01 : d >= cam.max - 0.5;
    }
    function zoom(f) {
      const D = dcam(); if (D) { const z = clamp(D.zoom * f, 1, 8); mapView.z *= z / D.zoom; D.zoom = z; pct(); return; }        // (the car's own zoom: it keeps it)
      if (cam.follow) cam.follow.dist = clamp(cam.follow.dist / f, cam.min, cam.max); else cam.dist = clamp(cam.dist / f, cam.min, cam.max); pct();
    }
    function place(dt) {
      let T = cam, rate = 14; const F = cam.follow, D = dcam();
      if (F && drive) {
        const ch = D ? D.ang != null : cam.carUp, yaw = !ch ? cam.yaw : D ? D.ang * Math.PI / 180 : -drive.a - Math.PI / 2, ahead = ch ? 22 : 0, dist = D ? followAt(D.zoom) : F.dist, whole = !!D && farOut(D);
        if (ch && !F.tilted) cam.pitch = Math.min(cam.pitch, 0.5);
        if (whole) T = { tx: COLS * CELL / 2, tz: homeZ, yaw: cam.yaw, pitch: Math.max(cam.pitch, HOME()), dist: base };
        else { const k = ahead * dist / 150, x = D ? D.x : drive.x, z = D ? D.y : drive.z; T = { tx: x - Math.sin(yaw) * k, tz: z - Math.cos(yaw) * k, yaw, pitch: cam.pitch, dist }; cam.tx = drive.x; cam.tz = drive.z; }
        /* house-drive.js has smoothed it all already (and 🎢 inertia lives in that): so glide only into a new view, then follow it exactly */
        const key = (whole ? 'w' : 'f') + (ch ? 'c' : 'n') + (D ? '' : '-'); if (F.key !== key) { F.key = key; F.t = 0; } F.t = (F.t || 0) + (dt || 0);
        rate = D && !whole ? 5 + 400 * Math.pow(clamp((F.t - 0.3) / 1.2, 0, 1), 3) : 5;
        if (D && (Math.abs(D.zoom - (F.z || 0)) > 0.005 || tick % 20 === 0)) { F.z = D.zoom; pct(); }
      }
      const k = cur.dist == null || !dt ? 1 : 1 - Math.exp(-dt * rate);
      const dy = cur.yaw == null ? 0 : Math.atan2(Math.sin(T.yaw - cur.yaw), Math.cos(T.yaw - cur.yaw));
      if (k === 1) Object.assign(cur, { tx: T.tx, tz: T.tz, yaw: T.yaw, pitch: T.pitch, dist: T.dist });
      else { const soft = Math.min(k, 1 - Math.exp(-dt * 14)); cur.yaw += dy * (F && !cam.carUp && !(D && D.ang != null) ? soft : k); cur.pitch += (T.pitch - cur.pitch) * soft; ['tx', 'tz', 'dist'].forEach(q => { cur[q] += (T[q] - cur[q]) * k; }); }
      const c = Math.cos(cur.pitch) * cur.dist;
      camera.position.set(cur.tx + Math.sin(cur.yaw) * c, Math.sin(cur.pitch) * cur.dist, cur.tz + Math.cos(cur.yaw) * c); camera.lookAt(cur.tx, 4, cur.tz);
      camera.near = Math.max(2, cur.dist * 0.04); camera.far = cur.dist + 4000;
      /* full screen: the controls cover part of the map, so the picture moves over by half of that */
      const L = D && D.lift ? D.lift / 2 : 0, w = stage.clientWidth || 1, h = stage.clientHeight || 1; if (L) camera.setViewOffset(w, h, 0, L, w, h); else if (camera.view && camera.view.enabled) camera.clearViewOffset();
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
    function ground(x, y) { aim(x, y); return ray.ray.intersectPlane(floor, hitP) ? { x: hitP.x, y: hitP.z } : null; }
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
      el.setPointerCapture = () => {}; el.releasePointerCapture = () => {};      // (the canvas holds the pointer)
      const ev = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, button: type === 'pointerdown' ? 0 : -1, buttons: type === 'pointerup' ? 0 : 1 });
      ev.__replay = true; el.dispatchEvent(ev);                                   // __replay: not for the flat map's own pan and zoom
    }
    const fingers = new Map(); let act = null, two = null;
    const driving = () => document.body.classList.contains('is-driving'), tapTool = () => currentTool === 'path' || currentTool === 'pin' || currentTool === 'label';
    const panBy = (x0, y0, x1, y1) => { if (cam.follow) return; const a = ground(x0, y0), b = ground(x1, y1); if (!a || !b) return; const l = Math.hypot(a.x - b.x, a.y - b.y), m = cam.dist * 0.12, k = l > m ? m / l : 1; cam.tx = clamp(cam.tx + (a.x - b.x) * k, 0, COLS * CELL); cam.tz = clamp(cam.tz + (a.y - b.y) * k, 0, ROWS * CELL); cur.tx = cam.tx; cur.tz = cam.tz; place(0); };
    const orbit = (dx, dy) => { if (cam.follow && Math.abs(dy) > 0) cam.follow.tilted = true; cam.yaw -= dx * 0.007; cam.pitch = clamp(cam.pitch + dy * 0.005, 0.2, 1.45); };
    const begin = () => { if (act && act.mode === 'wait') { clearTimeout(act.timer); act.mode = 'edit'; pass('pointerdown', act.el, act.e0); } };
    const pair = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x) }; };
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault(); canvas.focus({ preventScroll: true }); if (document.activeElement && document.activeElement.blur && document.activeElement !== canvas) document.activeElement.blur();
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* a made-up event */ }
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) { if (act) { clearTimeout(act.timer); if (act.mode === 'edit') pass('pointercancel', act.el, e); act = null; } two = pair(); return; }
      if (fingers.size > 2) return;
      const space = document.body.classList.contains('space-pan');
      if (e.button === 2 && !e.shiftKey || space && e.button === 0) { act = { mode: 'pan', x: e.clientX, y: e.clientY }; return; }
      if (e.button === 1 || e.button === 2) { act = { mode: 'orbit', x: e.clientX, y: e.clientY }; return; }
      const el = driving() || !CITY_CFG.editor && !document.body.classList.contains('is-dropping') ? null : under(e.clientX, e.clientY);
      if (!el) { act = { mode: 'orbit', x: e.clientX, y: e.clientY }; return; }       // off the map, or driving: turn the view
      const touch = e.pointerType === 'touch', e0 = { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: e.pointerType };
      act = { mode: 'wait', el, e0, x: e.clientX, y: e.clientY, tap: tapTool() && !el.classList.contains('street-label') && el.tagName !== 'g' };
      if (act.tap) return;                                                             // Path, Label and Pin: a tap works, a drag moves the map
      if (touch) act.timer = setTimeout(begin, 120); else begin();                     // (a finger waits a moment, in case a second one is coming)
    });
    canvas.addEventListener('pointermove', e => {
      const f = fingers.get(e.pointerId); if (!f) return; const x0 = f.x, y0 = f.y; f.x = e.clientX; f.y = e.clientY;
      if (two) {
        if (fingers.size < 2) return; const q = pair(); zoom(q.d / two.d);
        let t = q.a - two.a; t = Math.atan2(Math.sin(t), Math.cos(t)); cam.yaw += t; cur.yaw = cam.follow ? cur.yaw : cam.yaw; panBy(two.x, two.y, q.x, q.y); two = q; return;
      }
      if (!act) return;
      if (act.mode === 'wait') {
        if (Math.hypot(e.clientX - act.x, e.clientY - act.y) < 8) return;
        if (act.tap) act.mode = 'pan'; else begin();
      }
      if (act.mode === 'pan') panBy(x0, y0, e.clientX, e.clientY);
      else if (act.mode === 'orbit') orbit(e.clientX - x0, e.clientY - y0);
      else if (act.mode === 'edit') pass('pointermove', act.el, e);
    });
    const lift = e => {
      if (!fingers.delete(e.pointerId)) return;
      if (two) { if (fingers.size < 2) two = null; act = null; return; }
      if (!act) return; const up = e.type === 'pointerup';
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
      const t = e.target; if (!on || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || driving()) return;
      if (e.key === 'q' || e.key === 'Q') view.turn(Math.PI / 8); else if (e.key === 'e' || e.key === 'E') view.turn(-Math.PI / 8); else return;
      e.preventDefault();
    });

    /* ═══════════════ every frame ═══════════════ */
    function resize() {
      const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight), was = camera.aspect;
      renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      if (Math.abs(was - camera.aspect) > 0.01 && Math.abs(cam.dist - base) < 1) { base = fitDist(); cam.dist = cur.dist = base; cam.tz = cur.tz = homeZ; cam.max = base * 1.6; pct(); }
    }
    new ResizeObserver(resize).observe(stage);
    let last = 0, paintAt = 0;
    function refresh(now) {
      if (dims !== COLS + 'x' + ROWS) { layout(); stale = true; fit(true); sig = ''; }
      if (stale) {
        stale = false; let s = gridSignature(); for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) s += grid[r][c].pin || '.'; if (font) s += 'f';
        if (s !== sig) { sig = s; stand(); }
      }
      if (namesStale) { namesStale = false; layNames(); }
      if (routesStale) { routesStale = false; layRoutes(); }
      if (marksStale) { marksStale = false; putMarks(); }
      if (now > paintAt) { const k = chunks.filter(q => q.dirty && !q.busy); if (k.length) { paintAt = now + 60; k.forEach(paint); } }
    }
    function frame(now) {
      dtNow = last ? clamp((now - last) / 1000, 0, 0.1) : 0; last = now;
      refresh(now); place(dtNow); turnNames(); turnMarks(now);
      lightUp(); moveAll();
      const dark = document.documentElement.getAttribute('data-theme') === 'dark'; scene.background.copy(dark ? sky.dark : sky.light);
      renderer.render(scene, camera);
      /* the tunnel the driver is in, over the top of everything: the ground lets it show */
      if (xk.bore) {
        xk.v = clamp(xk.v + (xk.on ? 1 : -1) * dtNow / 0.35, 0, 1);
        const vis = xk.v > 0, side = xk.bore.ew ? camera.position.z - xk.bore.mid : xk.bore.mid - camera.position.x; xk.bore.see.forEach(m => { m.visible = vis && !(m.userData.rim && m.userData.rim * side > 0); });      // (not the edge nearest the camera: it would cross the car) for (const k in seeMat) seeMat[k].opacity = xk.v;
        if (vis) {
          const bg = scene.background, sh = renderer.shadowMap.autoUpdate; scene.background = null; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; renderer.clearDepth(); camera.layers.set(XRAY);
          renderer.render(scene, camera);
          camera.layers.set(0); renderer.autoClear = true; renderer.shadowMap.autoUpdate = sh; scene.background = bg;
        } else if (!xk.on) seeNone();
      }
    }
    function loop(now) { if (on && !document.hidden && !view.manual) { try { frame(now); } catch (e) { if (!loop.told) { loop.told = true; console.error('3D city', e); } } } requestAnimationFrame(loop); }

    const view = { THREE, scene, camera, renderer, canvas, cam, cur, kit, crowd, manual: false, frame, fit, zoom, liftAt, under, cellAt, models,
      get on() { return on; }, get lifts() { return lifts; },
      turn(a) { cam.yaw += a; }, groundAt, surf, onKerb, wallAt, get names() { return names; }, get bores() { return bores; }, get sinks() { return sinks; }, get seeing() { return xk.bore ? xk.v : 0; },
      /* where the driver's car is on the screen: { left, top, right, bottom } */
      carRect() { if (!drive) return null; const b = canvas.getBoundingClientRect(), v = new THREE.Vector3(drive.x, 3, drive.z).project(camera), x = b.left + (v.x + 1) / 2 * b.width, y = b.top + (1 - v.y) / 2 * b.height, h = 9 / cur.dist * b.height * 1.75; return { left: x - h, right: x + h, top: y - h, bottom: y + h }; },
      tilt() { if (cam.follow) cam.follow.tilted = true; cam.pitch = cam.pitch > 1.1 ? 0.5 : cam.pitch > 0.6 ? 1.4 : 0.74; },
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
    resize(); view.set3D(true); fit(true); requestAnimationFrame(loop);
    global.HouseCityThree.view = view;
    return view;
  }

  global.HouseCityThree = { start, view: null };
})(window);
