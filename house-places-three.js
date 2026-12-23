/* ══════════════════════════════════════════════════════════════════════════
   house-places-three.js — the City Playground's places as real buildings, made
   with the House Builder (EXPERIMENTAL).

   Every place is a House Builder house (the builder's own save format), written
   here from a short description of the kind of place, at one of three sizes:

     large 15 × 15 m   the whole square of the map (no parking spaces)
     medium 12 × 12 m  parking along one road
     small 9 × 9 m     parking along two or more roads

   and a home is one of four houses (one or two storeys). house-engine.js says what
   is in it (engine.scene3D: walls, doors, windows, signs, roofs, trees… as boxes in
   metres); this file only draws the outside of it in the city's own three.js
   scene, with the city's light, shadows and night (MeshLambertMaterial).
   No interiors yet.

     HousePlaces3D.design(symbol, size, seed, { terrain, storeys })   (storeys: 🏢 🏥 🏨, how tall — house-city.js storeysAt)  → a saved house (JSON) or null (no building:
                                                 a bus stop). size: 'L' | 'M' | 'S' (homes: any)
     HousePlaces3D.sizeFor(symbol, freeW, freeD) → { size, lot } the size that suits the space
                                                 left by the parking (metres)
     HousePlaces3D.build(THREE, house, onReady) → { group, height, lot: [cols, rows], doors }
                                                 doors: the front doors, [{ at: [x, y] (metres), set(open) }]
                                                 group: metres, y up, the lot's middle at 0, its
                                                 front (the doors, the signs) toward +z.
                                                 onReady(): the signs and finishes are drawn
                                                 (they come a moment later)
                                                 The see-through materials (the windows) have userData.glass:
                                                 the city lights them up at night.
     house.statues                             a park's statue: [{ x, y (metres), dir, color: '#rrggbb', seed }]: the
                                                 pedestal is built here, the figure on it is the page's to draw
     house.solid                               the buildings' outlines on the ground, [x0, y0, x1, y1] in metres
     HousePlaces3D.FRONT_SIZE                  { L: 15, M: 12, S: 9 }

   Needs house-engine.js (loaded first). Colours are always the light theme's: the
   buildings don't change with the page's light / dark setting.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const SIZES = { L: 15, M: 12, S: 9 };

  /* ═══════════════ THE PLACES ═══════════════
     A shop: [sign words, emoji, sign colour, wall finish, roof, roof material, extras]
     extras: aframe (a sandwich board), cart (shopping carts), trees, awning-less… */
  const SHOPS = {
    '🍞': ['BAKERY', '🍞', 'yellow', 'masonry', 'flat', 'concrete', { aframe: '🥐' }],
    '🧰': ['HARDWARE', '🧰', 'red', 'cmu', 'shed', 'metal', { cart: true }],
    '☕': ['CAFÉ', '☕', 'black', 'lap', 'flat', 'concrete', { aframe: '☕', benches: true }],
    '💊': ['PHARMACY', '💊', 'green', 'concrete', 'flat', 'concrete', {}],
    '🧸': ['TOYS', '🧸', 'blue', 'vertical', 'gable', 'clay', {}],
    '👟': ['SHOES', '👟', 'black', 'cladding', 'flat', 'concrete', {}],
    '🍦': ['ICE CREAM', '🍦', 'white', 'tilepink', 'flat', 'concrete', { aframe: '🍦', benches: true }],
    '🍫': ['CANDY', '🍫', 'red', 'tilelemon', 'flat', 'concrete', {}],
    '🎁': ['GIFTS', '🎁', 'green', 'lap', 'gable', 'clay', {}],
    '🎈': ['PARTY', '🎈', 'yellow', 'vertical', 'flat', 'concrete', {}],
    '🍰': ['CAKES', '🍰', 'white', 'tilepeach', 'gable', 'clay', { aframe: '🍰' }],
    '🐶': ['PET SHOP', '🐶', 'blue', 'lap', 'gable', 'concrete', {}],
    '🏪': ['24/7', '🏪', 'green', 'cmu', 'flat', 'concrete', { cart: true }],
    '🍕': ['PIZZA', '🍕', 'red', 'masonry', 'gable', 'clay', { aframe: '🍕' }],
    '🎮': ['GAMES', '🎮', 'black', 'cladding', 'flat', 'concrete', {}],
    '💇': ['SALON', '💇', 'white', 'tilelilac', 'flat', 'concrete', {}],
    '🐟': ['FISH', '🐟', 'blue', 'vertical', 'gable', 'metal', {}],
    '🚉': ['STATION', '🚉', 'blue', 'concrete', 'gable', 'metal', { clere: true, big: true }],
    '⚓': ['FERRY', '⛴️', 'blue', 'cladding', 'shed', 'metal', { big: true }],
    '🚇': ['SUBWAY', '🚇', 'green', 'cmu', 'flat', 'concrete', { kiosk: true }],
    '✈️': ['AIRPORT', '✈️', 'blue', 'cladding', 'flat', 'concrete', { glass: true, big: true }],
    '🏬': ['MALL', '🏬', 'red', 'concrete', 'flat', 'concrete', { big: true }],
    '🏨': ['HOTEL', '🏨', 'blue', 'masonry', 'flat', 'concrete', { tall: true }],
    '🏣': ['POST OFFICE', '🏣', 'red', 'masonry', 'flat', 'concrete', {}],
    '🍺': ['BAR', '🍺', 'black', 'masonry', 'flat', 'concrete', { aframe: '🍺', benches: true }],
    '💍': ['JEWELRY', '💍', 'white', 'cladding', 'flat', 'concrete', {}],
    '🍽️': ['RESTAURANT', '🍽️', 'red', 'lap', 'gable', 'clay', { aframe: '🍽️', benches: true }]
  };
  const HOMES = new Set(['🏠', '🏡', '🏘️']);
  const NONE = new Set(['🅿️']);                           // no building: the emoji stays

  // a little seeded random, so a place always looks the same
  const rnd = seed => { let s = (seed >>> 0) || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

  /* ── a house being written ── */
  function Lot(cols, rows) {
    const floors = {}, solid = [];
    const F = L => floors[L] || (floors[L] = { level: L, edges: new Map(), roofs: [], furniture: [], appliances: [], columns: [] });
    const key = (o, r, c) => o + ':' + r + ':' + c;
    const lot = {
      cols, rows, F,
      edge(L, o, r, c, v) { F(L).edges.set(key(o, r, c), Object.assign({ o, r, c, type: 'wall' }, v)); },
      get(L, o, r, c) { return F(L).edges.get(key(o, r, c)); },
      /* the outside walls of a box, x0…x1 × y0…y1, finished outside with `fin`; open(side, i, n) → an edge's
         own settings (a window, a door) or null; side: 'front' (y1), 'back' (y0), 'left' (x0), 'right' (x1) */
      box(L, x0, y0, x1, y1, fin, open, inner) {
        const inn = inner || 'drywall';
        if (L === 0) solid.push([x0, y0, x1, y1]);
        for (let c = x0; c < x1; c++) {
          lot.edge(L, 'h', y0, c, Object.assign({ sides: { m: fin, p: inn } }, open('back', c - x0, x1 - x0) || {}));
          lot.edge(L, 'h', y1, c, Object.assign({ sides: { m: inn, p: fin } }, open('front', c - x0, x1 - x0) || {}));
        }
        for (let r = y0; r < y1; r++) {
          lot.edge(L, 'v', r, x0, Object.assign({ sides: { m: fin, p: inn } }, open('left', r - y0, y1 - y0) || {}));
          lot.edge(L, 'v', r, x1, Object.assign({ sides: { m: inn, p: fin } }, open('right', r - y0, y1 - y0) || {}));
        }
      },
      roof(L, x0, y0, x1, y1, type, material, dir) { F(L).roofs.push({ x0, y0, x1, y1, type, material, dir: dir || 0 }); },
      thing(L, o) { F(L).furniture.push(o); },
      appl(L, o) { F(L).appliances.push(o); },
      column(L, x, y, style) { F(L).columns.push(style ? { x, y, style } : { x, y }); },
      done() {
        const statues = (floors[0] ? floors[0].appliances : []).filter(o => o.type === 'statue').map(o => ({ x: o.x, y: o.y, dir: o.dir, color: { gray: '#a3a29d', green: '#6f9e88', brown: '#8a6243' }[o.color] || '#a3a29d', seed: o.seed }));
        return { app: 'house-builder', version: 12, cols, rows, solid, statues,     // solid: the buildings' outlines on the ground (metres), for bumping into
          floors: Object.keys(floors).map(Number).sort((a, b) => a - b).map(L => { const f = floors[L]; return Object.assign({}, f, { edges: [...f.edges.values()] }); }) };
      }
    };
    return lot;
  }
  const win = style => ({ type: 'window', style: style || 'casement' });
  const door = (style, swing) => ({ type: 'door', style: style || 'flush', swing: swing || 0, closed: true });
  // a row of windows along a side n long: every other one, in the middle
  const every = (i, n, k) => (n <= 2 ? i === Math.floor(n / 2) : (i - (n % 2 ? 0 : 0.5) - (n - 1) / 2) % (k || 2) === 0 && i > 0 && i < n - 1);

  /* ── a shop, at a size: the building in the middle of the lot, its front toward the street ── */
  function shop(sym, size, seed, o) {
    const [text, emoji, color, fin, roofType, roofMat, ex] = SHOPS[sym], S = SIZES[size], R = rnd(seed);
    const L = Lot(S, S), sign = { text, emoji, color };
    // the building: a metre from the sides, two in front (the pavement), one at the back
    let x0 = 1, x1 = S - 1, y0 = 1, y1 = S - 2;
    if (ex.kiosk) { x0 = Math.floor(S / 2) - 2; x1 = x0 + 4; y0 = Math.max(1, S - 7); }
    const storeys = ex.tall ? (o && o.storeys) || 3 : size === 'L' ? (ex.big || ex.kiosk ? 1 : 2) : 1;
    const W = x1 - x0, mid = Math.floor(W / 2) - (W % 2 ? 0 : 1);
    const doors = ex.big && W >= 8 ? [mid - 1, mid + 2] : [mid + (W % 2 ? 0 : 1) - (W % 2 ? 0 : 0)];
    // the fascia over the windows in the sign's colour, the words and emoji over the windows each side of the door(s)
    const named = new Set(doors.flatMap(d => [d - 1, d + 1])), blank = { text: '', emoji: '', color };
    const groundStyle = ex.clere ? 'clerestory' : ex.glass ? 'fullheight' : 'storefront';
    for (let lv = 0; lv < storeys; lv++) {
      L.box(lv, x0, y0, x1, y1, fin, (side, i, n) => {
        if (lv === 0 && side === 'front') {
          if (doors.includes(i)) return door(ex.big && W >= 10 ? 'revolving' : 'fullglass');
          return Object.assign(win(groundStyle), groundStyle === 'storefront' ? { sign: named.has(i) ? sign : blank } : {});
        }
        if (lv === 0 && side === 'back') return i === 1 ? door('flush') : null;
        if (ex.glass) return win('fullheight');
        if (lv === 0) return (side === 'left' || side === 'right') && n > 4 && every(i, n, 3) ? win(ex.clere ? 'clerestory' : 'casement') : null;
        return every(i, n) || (side === 'front' && i > 0 && i < n - 1) ? win(ex.tall ? 'casement' : 'casement') : null;
      });
    }
    // the roof, over the top storey
    const top = storeys - 1, rt = roofType === 'gable' && W > 9 ? 'gable' : roofType;
    L.roof(top, x0, y0, x1, y1, rt, roofMat, rt === 'gable' ? (W >= y1 - y0 ? 0 : 1) : rt === 'shed' ? 2 : 0);
    // out in front
    if (ex.aframe && S >= 12) L.thing(0, { type: 'aframe', x: x0 + 0.5, y: y1 + 1, dir: 2, sign: { text: 'OPEN', emoji: ex.aframe, color: color === 'black' ? 'white' : 'black' } });
    if (ex.benches && S >= 12) L.thing(0, { type: 'parkbench', x: x1 - 1.5, y: y1 + 1.2, dir: 2 });
    if (ex.cart) L.appl(0, { type: 'shoppingcart', x: x1 - 0.5, y: y1 + 1, dir: 3 });
    if (S >= 12 && !ex.kiosk) { L.appl(0, { type: R() < 0.5 ? 'oaktree' : 'pinetree', x: 0.5, y: S - 1, dir: 0 }); L.appl(0, { type: 'oaktree', x: S - 0.5, y: 0.5, dir: 0 }); }
    if (ex.kiosk) L.appl(0, { type: 'oaktree', x: 1, y: S - 1.5, dir: 0 });
    // a sign on a post by the street, where the shop's front can't carry one (or it is small)
    if (ex.kiosk || groundStyle !== 'storefront' || S >= 12) L.thing(0, { type: 'standsign', x: S >= 12 ? S - 1.5 : x1 + 0.5, y: S - 0.5, dir: 2, sign });
    return L.done();
  }

  /* ── the big places: one size, the whole square ── */
  function school() {
    const L = Lot(15, 15), sign = { text: 'SCHOOL', emoji: '🏫', color: 'blue' };
    for (let lv = 0; lv < 2; lv++) L.box(lv, 1, 1, 14, 11, 'masonry', (side, i, n) => {
      if (lv === 0 && side === 'front') return i === 6 ? door('halfglass') : i === 5 || i === 7 ? Object.assign(win('storefront'), { sign }) : every(i, n) ? win() : null;
      return every(i, n) ? win() : null;
    });
    L.roof(1, 1, 1, 14, 11, 'gable', 'clay', 0);
    L.appl(0, { type: 'oaktree', x: 1.5, y: 13.5, dir: 0 }); L.appl(0, { type: 'oaktree', x: 13.5, y: 13.5, dir: 0 });
    L.appl(0, { type: 'lamppost', x: 4.5, y: 12.5, dir: 0, on: true }); L.appl(0, { type: 'lamppost', x: 10.5, y: 12.5, dir: 0, on: true });
    L.thing(0, { type: 'parkbench', x: 3, y: 13.4, dir: 2 }); L.thing(0, { type: 'parkbench', x: 12, y: 13.4, dir: 2 });
    return L.done();
  }
  function hospital(seed, o) {
    const L = Lot(15, 15), sign = { text: 'HOSPITAL', emoji: '🏥', color: 'red' }, n = (o && o.storeys) || 3;
    for (let lv = 0; lv < n; lv++) L.box(lv, 1, 1, 14, 12, 'concrete', (side, i, n) => {
      if (lv === 0 && side === 'front') return i === 6 ? door('revolving') : Object.assign(win('storefront'), { sign: i === 5 || i === 7 ? sign : { text: '', emoji: '', color: 'red' } });
      return side === 'front' || every(i, n) ? win('fullheight') : null;
    });
    L.roof(n - 1, 1, 1, 14, 12, 'flat', 'concrete', 0);
    L.appl(0, { type: 'oaktree', x: 1, y: 14, dir: 0 }); L.appl(0, { type: 'oaktree', x: 14, y: 14, dir: 0 });
    return L.done();
  }
  function office(seed, o) {
    const L = Lot(15, 15), R = rnd(seed), fin = R() < 0.5 ? 'cladding' : 'concrete', n = (o && o.storeys) || 3;
    for (let lv = 0; lv < n; lv++) L.box(lv, 2, 2, 13, 12, fin, (side, i, n) => {
      if (lv === 0 && side === 'front') return i === 5 ? door('revolving') : win('fullheight');
      return win('fullheight');
    });
    L.roof(n - 1, 2, 2, 13, 12, 'flat', 'concrete', 0);
    L.appl(0, { type: 'pinetree', x: 1, y: 14, dir: 0 }); L.appl(0, { type: 'pinetree', x: 14, y: 14, dir: 0 });
    L.appl(0, { type: 'lamppost', x: 7.5, y: 13.5, dir: 0, on: true });
    return L.done();
  }
  function bank(size) {
    const S = SIZES[size], L = Lot(S, S), sign = { text: 'BANK', emoji: '🏦', color: 'green' };
    const x0 = 1, x1 = S - 1, y0 = 1, y1 = S - 3, mid = Math.floor((x1 - x0) / 2);
    const two = size === 'L';
    for (let lv = 0; lv < (two ? 2 : 1); lv++) L.box(lv, x0, y0, x1, y1, 'concrete', (side, i, n) => {
      if (lv === 0 && side === 'front') return i === mid ? door('fullglass') : i === mid - 1 ? Object.assign(win('fullheight'), { sign }) : every(i, n) ? win('fullheight') : null;
      return every(i, n) ? win(lv ? 'casement' : 'fullheight') : null;
    });
    // the portico: a roof out over the steps, on round columns
    const top = two ? 1 : 0;
    L.roof(top, x0, y0, x1, y1 + 2, 'gable', 'concrete', 1);
    for (let x = x0; x <= x1; x += Math.max(2, Math.floor((x1 - x0) / 3))) L.column(top, x, y1 + 2, 'round');
    L.column(top, x1, y1 + 2, 'round');
    if (two) for (let x = x0; x <= x1; x += Math.max(2, Math.floor((x1 - x0) / 3))) L.column(0, x, y1 + 2, 'round');
    if (two) L.column(0, x1, y1 + 2, 'round');
    L.thing(0, { type: 'standsign', x: S - 0.6, y: S - 0.5, dir: 2, sign });
    return L.done();
  }
  /* 🏛️ a museum: stone, a row of tall round columns across the front under a pediment (a gable roof brought forward) */
  function museum(size) {
    const S = SIZES[size], L = Lot(S, S), sign = { text: 'MUSEUM', emoji: '🏛️', color: 'white' };
    const x0 = 1, x1 = S - 1, y0 = 1, y1 = S - 4, mid = Math.floor((x1 - x0) / 2), two = size !== 'S';
    for (let lv = 0; lv < (two ? 2 : 1); lv++) L.box(lv, x0, y0, x1, y1, 'masonry', (side, i, n) => {
      if (lv === 0 && side === 'front') return i === mid ? door('louvered') : i === mid - 1 || i === mid + 1 ? Object.assign(win('fullheight'), { sign: i === mid - 1 ? sign : { text: '', emoji: '', color: 'white' } }) : null;
      if (side === 'front') return every(i, n) ? win(lv ? 'round' : 'clerestory') : null;
      return lv === 0 ? null : every(i, n, 3) ? win('clerestory') : null;
    });
    const top = two ? 1 : 0, step = 2;
    L.roof(top, x0, y0, x1, y1 + 3, 'gable', 'concrete', 1);
    for (let lv = 0; lv <= top; lv++) { for (let x = x0; x <= x1; x += step) L.column(lv, x, y1 + 3, 'round'); if ((x1 - x0) % step) L.column(lv, x1, y1 + 3, 'round'); }
    L.thing(0, { type: 'standsign', x: S - 0.6, y: S - 0.5, dir: 2, sign });
    if (S >= 12) { L.appl(0, { type: 'pinetree', x: 0.5, y: S - 0.5, dir: 0 }); L.appl(0, { type: 'lamppost', x: x0 + 0.5, y: S - 0.5, dir: 0, on: true }); }
    return L.done();
  }
  function church(size) {
    const S = SIZES[size], L = Lot(S, S), w = size === 'S' ? 5 : size === 'M' ? 6 : 7, x0 = Math.floor((S - w) / 2), x1 = x0 + w, y0 = 1, y1 = S - 2;
    for (let lv = 0; lv < 2; lv++) L.box(lv, x0, y0, x1, y1, 'masonry', (side, i, n) => {
      if (lv === 0 && side === 'front') return i === Math.floor(n / 2) ? door('louvered') : null;
      if (lv === 1 && side === 'front') return i === Math.floor(n / 2) ? win('round') : null;
      return (side === 'left' || side === 'right') && i % 2 === 1 ? win(lv ? 'round' : 'clerestory') : null;
    });
    // the nave's tall roof, and a bell tower at the front
    L.roof(1, x0, y0, x1, y1, 'gable', 'clay', 1);
    const tx = x1, ty = y1 - 2;
    if (S >= 12) {
      for (let lv = 0; lv < 3; lv++) L.box(lv, tx, ty, tx + 2, ty + 2, 'masonry', (side, i) => (lv === 2 && i === 0 && side !== 'left' ? win('round') : null));
      L.roof(2, tx, ty, tx + 2, ty + 2, 'gable', 'clay', 0);
    }
    L.appl(0, { type: 'pinetree', x: 1, y: S - 1, dir: 0 });
    if (S >= 12) L.appl(0, { type: 'pinetree', x: 1, y: 1.5, dir: 0 });
    return L.done();
  }
  /* a park; its trees suit its ground: oaks on grass (and dirt), pines on snow, palms on sand */
  const PARK_TREE = { grass: 'oaktree', dirt: 'oaktree', snow: 'pinetree', sand: 'palmtree' };
  function park(seed, ground) {
    const L = Lot(15, 15), R = rnd(seed);
    // two kinds: a fountain in the middle, or (every other park) a statue on its pedestal, facing the front
    const v = Math.imul(seed, 2654435761) >>> 0;
    if ((v >>> 15) & 1) L.appl(0, { type: 'statue', x: 7.5, y: 7.5, dir: 0, color: ['gray', 'green', 'brown'][(v >>> 17) % 3], seed: 1 + (v >>> 20) % 9973 });
    else L.appl(0, { type: 'fountain', x: 7.5, y: 7.5, dir: 0 });
    [[2.5, 2.5], [12.5, 2.5], [2.5, 12.5], [12.5, 12.5], [7.5, 1.5], [1.5, 7.5], [13.5, 7.5]].forEach(([x, y], i) =>
      L.appl(0, { type: PARK_TREE[ground] || 'oaktree', x, y, dir: 0 }));
    L.thing(0, { type: 'parkbench', x: 7.5, y: 10.5, dir: 2 }); L.thing(0, { type: 'parkbench', x: 7.5, y: 4.5, dir: 0 });
    L.thing(0, { type: 'parkbench', x: 4.5, y: 7.5, dir: 3 }); L.thing(0, { type: 'parkbench', x: 10.5, y: 7.5, dir: 1 });
    L.appl(0, { type: 'lamppost', x: 5, y: 12, dir: 0, on: true }); L.appl(0, { type: 'lamppost', x: 10, y: 3, dir: 0, on: true });
    return L.done();
  }
  /* ── a home: one of four houses on an 11 × 11 lot ── */
  const HOUSE_LOOKS = [
    // [storeys, width, depth, finish, roof, material, ridge, extras]
    [1, 8, 6, 'lap', 'gable', 'clay', 0, { porch: true }],
    [1, 7, 7, 'masonry', 'gable', 'concrete', 1, {}],
    [2, 7, 6, 'vertical', 'gable', 'clay', 0, { fence: true }],
    [2, 8, 6, 'masonry', 'shed', 'metal', 2, { tree: true }]
  ];
  function home(seed) {
    const [st, w, d, fin, roof, mat, dir, ex] = HOUSE_LOOKS[seed % 4], S = 11, L = Lot(S, S);
    const x0 = Math.floor((S - w) / 2), x1 = x0 + w, y0 = S - d - 3, y1 = S - 3, dc = 1 + (seed >> 2) % (w - 3);
    for (let lv = 0; lv < st; lv++) L.box(lv, x0, y0, x1, y1, fin, (side, i, n) => {
      if (lv === 0 && side === 'front') return i === dc ? door('halfglass') : i === dc + 2 || i === dc - 2 || (n > 6 && i === n - 2) ? win() : null;
      if (side === 'front' || side === 'back') return i % 2 === 1 && i < n - 1 ? win() : null;
      return i === Math.floor(n / 2) ? win() : null;
    });
    const t = st - 1;
    L.roof(t, x0, y0, x1, y1, roof, mat, dir);
    if (ex.porch) { L.roof(0, x0 + dc - 1, y1, x0 + dc + 2, y1 + 1, 'shed', mat, 2); L.column(0, x0 + dc - 1, y1 + 1); L.column(0, x0 + dc + 2, y1 + 1); }
    if (ex.fence) for (let c = 0; c < S; c++) if (c !== x0 + dc) L.edge(0, 'h', S - 1, c, { type: 'fence', style: 'picket' });
    L.appl(0, { type: seed % 3 ? 'oaktree' : 'pinetree', x: 1, y: 1.5, dir: 0 });
    if (ex.tree || seed % 2) L.appl(0, { type: 'oaktree', x: S - 1, y: S - 1.5, dir: 0 });
    L.appl(0, { type: 'lawnlight', x: x0 + dc + 0.5, y: y1 + 1.5, dir: 0, on: true });
    return L.done();
  }

  /* 🚏 a bus stop: a shelter by the street (four round columns under an open shed roof, sloping down to the back),
     two benches under it facing the street, and the stop's sign on its posts beside it */
  function busStop() {
    const L = Lot(15, 15);
    [[4, 11], [11, 11], [4, 14], [11, 14]].forEach(([x, y]) => L.column(0, x, y, 'round'));
    L.roof(0, 4, 11, 11, 14, 'openshed', 'metal', 0);
    L.thing(0, { type: 'parkbench', x: 6.5, y: 12.5, dir: 2 }); L.thing(0, { type: 'parkbench', x: 8.5, y: 12.5, dir: 2 });
    L.thing(0, { type: 'standsign', x: 12.5, y: 14.5, dir: 2, sign: { text: 'BUS', emoji: '🚌', color: 'blue' } });
    return L.done();
  }
  function design(sym, size, seed, o) {
    seed = seed | 0;
    if (NONE.has(sym)) return null;
    if (HOMES.has(sym)) return home(seed);
    if (sym === '🚏') return busStop();
    if (sym === '🏫') return school(seed);
    if (sym === '🏥') return hospital(seed, o);
    if (sym === '🏢') return office(seed, o);
    if (sym === '🌳') return park(seed, o && o.terrain);
    if (sym === '🏦') return bank(size || 'L');
    if (sym === '⛪') return church(size || 'L');
    if (sym === '🏛️') return museum(size || 'L');
    if (SHOPS[sym]) return shop(sym, size || 'L', seed, o);
    // anything else: a little shop with its emoji on the sign
    SHOPS[sym] = ['SHOP', sym, 'red', 'masonry', 'flat', 'concrete', {}];
    return shop(sym, size || 'L', seed);
  }
  // the size that fits the space the parking leaves (metres): a home always takes its own 11 m lot
  function sizeFor(sym, freeW, freeD) {
    if (HOMES.has(sym)) return { size: 'H', lot: 11 };
    const m = Math.min(freeW, freeD), size = m >= 14 ? 'L' : m >= 10 ? 'M' : 'S';
    return { size, lot: SIZES[size] };
  }

  /* ═══════════════ DRAWING THEM ═══════════════ */
  let eng = null;
  function engine() {
    if (eng) return eng;
    if (!global.HouseEngine) throw new Error('house-places-three.js needs house-engine.js');
    eng = global.HouseEngine.create({});
    // the engine's styles: its --slot-accent is the page's own colour, not the builder's
    const st = document.getElementById('house-engine-styles');
    if (st) st.textContent = st.textContent.replace(/--slot-accent(-soft)?\s*:[^;]*;/g, '');
    return eng;
  }
  function pieces(house) {
    const E = engine(), st = E.state, v = E.validateHouse(house);
    st.COLS = v.cols; st.ROWS = v.rows; st.floors = v.floors; st.lights = v.lights;
    st.level = E.LEVELS[E.LEVELS.length - 1]; st.rot = 0;
    st.showRoofs = true; st.showSlabs = true; st.wallsDown = false; st.cutout = false; st.showCeiling = false;
    st.currentTool = 'picture'; st.viewMode = 'iso';
    const stBy = {}, rmBy = {};
    E.LEVELS.forEach(L => { stBy[L] = E.displayState(L); rmBy[L] = E.computeAreas(stBy[L].edges); });
    return E.scene3D(stBy, rmBy);
  }
  // the light theme, whatever the page is showing (the colours are read while it is off)
  function light(fn) {
    const H = document.documentElement, t = H.getAttribute('data-theme');
    if (t !== 'light') H.setAttribute('data-theme', 'light');
    try { return fn(); } finally { if (t !== 'light') { if (t == null) H.removeAttribute('data-theme'); else H.setAttribute('data-theme', t); } }
  }
  // the engine's CSS colours: a material's three tones (left, right, top) as [r, g, b, a] (sRGB, 0–1)
  let reader = null;
  function colours() {
    if (reader) return reader;
    const svg = document.createElementNS(SVGNS, 'svg'), poly = document.createElementNS(SVGNS, 'polygon');
    svg.setAttribute('aria-hidden', 'true'); svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none';
    svg.appendChild(poly); document.body.appendChild(svg);
    const parse = s => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [v[0] / 255, v[1] / 255, v[2] / 255, v.length > 3 ? v[3] : 1]; };
    const cache = new Map(), read = cls => {
      if (cache.has(cls)) return cache.get(cls);
      poly.setAttribute('class', cls);
      const cs = getComputedStyle(poly), fill = cs.fill === 'none' ? null : parse(cs.fill), stroke = cs.stroke === 'none' ? null : parse(cs.stroke);
      const fo = parseFloat(cs.fillOpacity), op = parseFloat(cs.opacity);
      if (fill) fill[3] *= (isFinite(fo) ? fo : 1) * (isFinite(op) ? op : 1);
      const r = { fill, stroke, sw: parseFloat(cs.strokeWidth) || 1 }; cache.set(cls, r); return r;
    };
    const tc = new Map();
    reader = {
      read,
      tones(m) {
        if (tc.has(m)) return tc.get(m);
        const k = 'm-' + m, l = read(k + ' fl'), r = read(k + ' fr'), t = read(k + ' ft');
        const any = l.fill || r.fill || t.fill || [0.8, 0.8, 0.8, 1], o = m === 'none' ? null : { l: l.fill || r.fill || any, r: r.fill || l.fill || any, t: t.fill || l.fill || any };
        tc.set(m, o); return o;
      }
    };
    return reader;
  }
  // SVG art → an image (the engine's CSS goes in with it, with the light theme's variables)
  let css = null;
  function sheet() {
    if (css != null) return css;
    const el = document.getElementById('house-engine-styles'), cs = getComputedStyle(document.documentElement);
    let vars = '';
    for (let i = 0; i < cs.length; i++) { const n = cs[i]; if (n.indexOf('--') === 0) vars += n + ':' + cs.getPropertyValue(n) + ';'; }
    css = ':root{' + vars + '}' + (el ? el.textContent.replace(/html\[data-theme="dark"\][^{]*\{[^}]*\}/g, '') : '');
    return css;
  }
  function image(art, vb, w, h) {
    const doc = `<svg xmlns="${SVGNS}" viewBox="${vb.join(' ')}" width="${w}" height="${h}" preserveAspectRatio="none"><style><![CDATA[${sheet().replace(/]]>/g, '')}]]></style>${art}</svg>`;
    const url = URL.createObjectURL(new Blob([doc], { type: 'image/svg+xml' })), img = new Image();
    img.src = url;
    return img.decode().then(() => { URL.revokeObjectURL(url); return img; }, () => { URL.revokeObjectURL(url); return null; });
  }

  /* the finishes that repeat, [across, up] in metres (as house-three.js) */
  const WALL_TILE = { lap: [0.4, 0.2], vert: [0.15, 0.4], board: [0.12, 0.4], ctile: [0.2, 0.2], brick: [0.3, 0.3], cwall: [1.2, 0.6], cmu: [0.4, 0.4], clad: [0.2, 0.4] };
  const wallTile = m => !m ? null : WALL_TILE[m] ? { m, P: WALL_TILE[m] } : /^ctile./.test(m) ? { m, P: WALL_TILE.ctile } : null;
  const ROOF_TILE = { clay: { row: 0.22, bl: 0.28, cls: 'pat-rclay' }, concrete: { row: 0.3, bl: 0.4, cls: 'pat-rconc' }, metal: { row: 0.4, bl: 0.1, cls: 'pat-rmetal' } };

  const toLin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const made = new Map();                       // the house's JSON → what it is made of (shared by every copy)

  function build(T, house, onReady) {
    const key = JSON.stringify(house);
    let M = made.get(key);
    if (!M) { M = light(() => make(T, house)); made.set(key, M); }
    const group = new T.Group(), inner = new T.Group();
    inner.position.set(-house.cols / 2, 0, -house.rows / 2);
    group.add(inner);
    const piv = {};
    (M.doorInfo || []).forEach(d => { const p = new T.Group(); p.position.set(d.hx, 0, d.hz); inner.add(p); piv[d.id] = { p, d }; });
    const put = list => list.forEach(([g, m, o, id]) => { const me = new T.Mesh(g, m); Object.assign(me, o || {}); const q = id && piv[id]; if (q) { me.position.set(-q.d.hx, 0, -q.d.hz); q.p.add(me); } else inner.add(me); });
    put(M.meshes);
    if (M.decal) { put([M.decal]); put(M.doorDecals); }
    else M.ready.then(() => { if (M.decal) { put([M.decal]); put(M.doorDecals); if (onReady) onReady(); } });
    M.tiles.then(() => onReady && onReady());
    // 🚪 the front doors: open (swung in) or shut
    const doors = Object.values(piv).map(({ p, d }) => ({ at: d.at.slice(), open: false, set(o) { o = !!o; if (o === this.open) return; this.open = o; p.rotation.y = o ? d.ang : 0; } }));
    return { group, height: M.height, lot: [house.cols, house.rows], doors };
  }

  function make(T, house) {
    const E = engine(), C = colours(), K = E.TOP_K || 37, list = pieces(house);
    const buckets = new Map();                  // '' (plain colours), 'glass', or a finish
    // 🚪 the front doors' leaves (the doors along the front, on the ground floor) are kept apart, each on its hinge, so
    // that they can open (build: doors[].set)
    let curDoor = null; const leafBox = {};
    const FRONT = (() => { const fl = (house.floors || []).find(f => f.level === 0), dr = fl ? fl.edges.filter(e => e.type === 'door' && e.o === 'h') : []; if (!dr.length) return new Set(); const top = Math.max(...dr.map(e => e.r)); return new Set(dr.filter(e => e.r === top).map(e => 'h:' + e.r + ':' + e.c)); })();
    const bucket = k0 => { const k = curDoor ? 'D|' + curDoor + '|' + k0 : k0; return buckets.get(k) || (buckets.set(k, { P: [], N: [], C: [], U: [] }), buckets.get(k)); };
    const decals = [], tiles = new Map(), waits = [];
    let height = 0;
    // a point in the house (x, y, z up) → three.js (x, z, y)
    const vtx = (b, p, n, col, uv) => { b.P.push(p[0], p[2], p[1]); b.N.push(n[0], n[2], n[1]); if (col) b.C.push(toLin(col[0]), toLin(col[1]), toLin(col[2]), col[3]); b.U.push(uv ? uv[0] : 0, uv ? uv[1] : 0); if (p[2] > height) height = p[2]; };
    // a flat polygon, turned so it faces its normal (the swap of y and z is a mirror)
    function poly(k, pts, n, col, uvf) {
      if (pts.length < 3) return;
      const a = pts[0], b = pts[1], c = pts[2], u = [b[0] - a[0], b[2] - a[2], b[1] - a[1]], v = [c[0] - a[0], c[2] - a[2], c[1] - a[1]];
      const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], flip = cr[0] * n[0] + cr[1] * n[2] + cr[2] * n[1] < 0;
      const q = flip ? pts.slice().reverse() : pts, B = bucket(k);
      for (let i = 1; i < q.length - 1; i++) [q[0], q[i], q[i + 1]].forEach(p => vtx(B, p, n, col, uvf && uvf(p)));
    }
    function tris(k, pts, idx, n, col, uvf) { idx.forEach(t => poly(k, [pts[t[0]], pts[t[1]], pts[t[2]]], n, col, uvf)); }
    const glassy = col => col && col[3] < 0.99;
    const where = (col, plain) => (glassy(col) ? 'glass' : plain);

    const SIDE = { xm: [-1, 0, 0], xp: [1, 0, 0], ym: [0, -1, 0], yp: [0, 1, 0] };
    const tAxis = sd => (sd === 'ym' || sd === 'yp' ? 0 : 1);
    list.forEach(pc => {
      if (pc.kind === 'rail' || pc.kind === 'earth') return;
      if (pc.kind === 'slab' && pc.L === 0 && pc.boxes.some(b => /^(earth|lot|grass)$/.test(b.m))) return;     // (the lot: the city's own ground shows)
      if (pc.roof) { roof(pc.roof); return; }
      pc.boxes.forEach(bx => {
        curDoor = pc.L === 0 && FRONT.has(pc.src) && bx.m === 'door' && bx.z0 > 0.005 ? pc.src : null;
        if (curDoor) leafBox[curDoor] = bx;
        box(bx); curDoor = null;
      });
    });

    function roof(rf) {
      const all = rf.faces.flatMap(f => f.p), O = [0, 1, 2].map(k => all.reduce((s, q) => s + q[k], 0) / all.length);
      const tile = ROOF_TILE[rf.rmat] || ROOF_TILE.clay;
      rf.faces.forEach(f => {
        if (f.kind === 'bottom' || (f.kind === 'end' && /^open/.test(rf.type))) return;
        const p = f.p, u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...n) || 1; n = n.map(x => x / l);
        const Fm = [0, 1, 2].map(k => p.reduce((s, q) => s + q[k], 0) / p.length);
        if ((Fm[0] - O[0]) * n[0] + (Fm[1] - O[1]) * n[1] + (Fm[2] - O[2]) * n[2] < 0) n = n.map(x => -x);
        if (f.n) { const l2 = Math.hypot(...f.n) || 1; n = f.n.map(x => x / l2); }
        const t = C.tones(f.kind === 'end' ? 'rend' : rf.mat);
        if (f.o && f.kind !== 'side' && f.kind !== 'end' && rf.type !== 'flat') {
          // the tiles: rows along the slope
          const Lu = Math.hypot(...f.u), Lv = Math.hypot(...f.v), uu = f.u.map(x => x / (Lu * Lu)), vv = f.v.map(x => x / (Lv * Lv));
          const su = Lu / tile.bl, sv = Math.max(1, Math.round(Lv / tile.row)) / 2;
          const k = 'r:' + (rf.rmat || 'clay') + ':' + rf.mat;
          poly(k, p, n, null, q => { const d = [q[0] - f.o[0], q[1] - f.o[1], q[2] - f.o[2]]; return [(d[0] * uu[0] + d[1] * uu[1] + d[2] * uu[2]) * su, (d[0] * vv[0] + d[1] * vv[1] + d[2] * vv[2]) * sv]; });
          tileOf(k, { roof: rf.rmat || 'clay', tone: t.t || t.l });
          // an open roof is a sheet, seen from below too: its underside, a little under the slope, facing down
          if (/^open/.test(rf.type)) poly('', p.map(q => [q[0], q[1], q[2] - 0.05]).reverse(), n.map(x => -x), t.r || t.l);
        } else poly('', p, n, n[2] > 0.97 ? t.t : t.l);
      });
      (rf.raise || []).forEach(fc => {
        const p = fc.p, u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...n) || 1; n = n.map(x => x / l);
        if (fc.side && SIDE[fc.side]) n = SIDE[fc.side];
        const t = C.tones(fc.top ? 'wall' : fc.m || 'wall'), td = fc.side && wallTile(fc.m);
        if (td) { const ta = tAxis(fc.side), k = 'w:' + td.m; tileOf(k, { wall: td, tone: t.l }); poly(k, p, n, null, q => [q[ta] / td.P[0], q[2] / td.P[1]]); }
        else { poly('', p, n, t.l); poly('', p.slice().reverse(), n.map(x => -x), t.l); }
      });
    }

    function box(bx) {
      if (!bx.m && !bx.fm) return;
      const { x0, x1, y0, y1, z0, z1 } = bx;
      if (!(x1 > x0 && y1 > y0 && z1 >= z0)) return;
      if (bx.ball) {
        const t = C.tones(bx.m), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2, rz = (z1 - z0) / 2, NU = 10, NV = 6;
        const P3 = (i, j) => { const th = i / NU * Math.PI * 2, ph = -Math.PI / 2 + j / NV * Math.PI; return [cx + rx * Math.cos(ph) * Math.cos(th), cy + ry * Math.cos(ph) * Math.sin(th), cz + rz * Math.sin(ph)]; };
        for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
          const th = (i + 0.5) / NU * Math.PI * 2, ph = -Math.PI / 2 + (j + 0.5) / NV * Math.PI, n = [Math.cos(ph) * Math.cos(th) / rx, Math.cos(ph) * Math.sin(th) / ry, Math.sin(ph) / rz], l = Math.hypot(...n);
          poly(where(t.l, ''), [P3(i, j), P3(i + 1, j), P3(i + 1, j + 1), P3(i, j + 1)], n.map(v => v / l), t.l);
        }
        return;
      }
      if (bx.fronds) {
        const t = C.tones(bx.m), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = (x1 - x0) / 2, n = bx.fronds | 0, S = 5, h = z1 - z0;
        for (let i = 0; i < n; i++) {
          const th = (i + 0.3) / n * Math.PI * 2, ux = Math.cos(th), uy = Math.sin(th), wx = -uy, wy = ux;
          const at = (tt, side) => { const w = R * 0.17 * Math.sin(Math.PI * Math.min(1, tt * 1.15)) * side, z = z1 - h * tt * tt + 0.35 * h * tt * (1 - tt); return [cx + ux * R * tt + wx * w, cy + uy * R * tt + wy * w, z - Math.abs(w) * 0.25]; };
          for (let k = 0; k < S; k++) {
            const a = k / S, b = (k + 1) / S;
            [[-1, 0], [0, 1]].forEach(([s0, s1]) => { const q = [at(a, s0), at(b, s0), at(b, s1), at(a, s1)]; poly('', q, [0, 0, 1], t.t); poly('', q.slice().reverse(), [0, 0, -1], t.l); });
          }
        }
        return;
      }
      if (bx.cyl || bx.plant) {
        const m = bx.plant ? 'leaf' : bx.cyl === 'mat' ? bx.m : 'plinth', t = C.tones(m);      // (columns in stone: a bank's portico, a porch)
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = (x1 - x0) / 2, N = 12, topR = bx.plant ? R * 1.6 : bx.k != null ? R * Math.max(0, bx.k) : R;
        const slope = (R - topR) / Math.max(1e-6, z1 - z0), nl = Math.hypot(1, slope), k = where(t.l, '');
        for (let i = 0; i < N; i++) {
          const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2, am = (a0 + a1) / 2;
          const A = [cx + R * Math.cos(a0), cy + R * Math.sin(a0), z0], B = [cx + R * Math.cos(a1), cy + R * Math.sin(a1), z0];
          const Cc = [cx + topR * Math.cos(a1), cy + topR * Math.sin(a1), z1], D = [cx + topR * Math.cos(a0), cy + topR * Math.sin(a0), z1];
          poly(k, [A, B, Cc, D], [Math.cos(am) / nl, Math.sin(am) / nl, slope / nl], t.l);
          if (topR > 1e-4) poly(k, [[cx, cy, z1], D, Cc], [0, 0, 1], t.t);
        }
        return;
      }
      const hide = bx.hide || {}, sideMat = s => (bx.fm && bx.fm[s]) || bx.m;
      const corners = {
        ym: [[x1, y0, z0], [x0, y0, z0], [x0, y0, z1], [x1, y0, z1]], xp: [[x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1]],
        yp: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], xm: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]
      };
      if (!bx.topOnly) ['ym', 'xp', 'yp', 'xm'].forEach(sd => {
        const ta = tAxis(sd), lo = ta ? y0 : x0, hi = ta ? y1 : x1, len = hi - lo, n = SIDE[sd], m = sideMat(sd), t = C.tones(m), q = corners[sd];
        if (!t) return;
        const td = wallTile(m), k = td ? 'w:' + td.m : where(t.l, ''), uvf = td ? (p => [p[ta] / td.P[0], p[2] / td.P[1]]) : null;
        if (td) tileOf(k, { wall: td, tone: t.l });
        if (!hide[sd] && z1 - z0 > 1e-4) {
          if (bx.hole && len >= 0.6) {
            const r = 0.36, zc = bx.decoZ, tm = (lo + hi) / 2, N = 20, P2 = (tt, z) => (ta ? [q[0][0], tt, z] : [tt, q[0][1], z]);
            const contour = [[lo, z0], [hi, z0], [hi, z1], [lo, z1]].map(([a, b]) => new T.Vector2(a, b)), hole = [];
            for (let i = 0; i < N; i++) { const th = i / N * Math.PI * 2; hole.push(new T.Vector2(tm + r * Math.cos(th), zc + r * Math.sin(th))); }
            const idx = T.ShapeUtils.triangulateShape(contour, [hole]), pts3 = contour.concat(hole).map(v2 => P2(v2.x, v2.y));
            tris(k, pts3, idx, n, td ? null : t.l, uvf);
            const glass = C.read('deco-roundglass').fill || [0.7, 0.85, 0.95, 0.5], gp = [];
            for (let i = 0; i < N; i++) gp.push(P2(hole[i].x, hole[i].y));
            poly('glass', gp, n, glass);
          } else poly(k, q, n, td ? null : t.l, uvf);
        }
        // the decorations: windows' frames, doors, signs…
        const kind = bx.deco && len > 0.3 ? bx.deco : bx.fdeco && bx.front === sd ? bx.fdeco : null;
        if (kind && !hide[sd]) {
          const right = [-n[1], n[0]], flip = (ta ? right[1] : right[0]) > 0;
          const art = E.decoArt(kind, bx, len);
          if (art) {
            const a = ta ? [q[0][0], flip ? hi : lo] : [flip ? hi : lo, q[0][1]], b = ta ? [q[0][0], flip ? lo : hi] : [flip ? lo : hi, q[0][1]];
            const off = 0.004, c4 = [[a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], [a[0], a[1], z0]].map(p => [p[0] + n[0] * off, p[1] + n[1] * off, p[2]]);
            decals.push({ door: curDoor, key: kind + ':' + len.toFixed(3) + ':' + z0.toFixed(3) + ':' + z1.toFixed(3) + (bx.sign ? JSON.stringify(bx.sign) : ''),
              art: `<g transform="translate(0 ${(z1 * K).toFixed(3)}) scale(1 -1)">${art}</g>`, vb: [0, 0, len * K, (z1 - z0) * K], c4, n, w: len, h: z1 - z0 });
          }
        }
      });
      if (!bx.sidesOnly) {
        const t = C.tones(bx.mt || bx.m);
        if (t) poly(where(t.t, ''), [[x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1]], [0, 0, 1], t.t);
        if (bx.tp && t) {
          const art = E.topArt(bx.tp, bx);
          if (art) decals.push({ key: 't:' + bx.tp + ':' + (x1 - x0).toFixed(3) + 'x' + (y1 - y0).toFixed(3) + ':' + (bx.tint || ''), art, vb: [0, 0, (x1 - x0) * K, (y1 - y0) * K],
            c4: [[x0, y0, z1 + 0.003], [x1, y0, z1 + 0.003], [x1, y1, z1 + 0.003], [x0, y1, z1 + 0.003]], n: [0, 0, 1], w: x1 - x0, h: y1 - y0 });
        }
      }
    }

    /* the finishes' textures: one repeat each, the face's colour under the lines */
    function tileOf(k, o) {
      if (tiles.has(k)) return;
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const g = cv.getContext('2d'), tone = o.tone || [0.8, 0.8, 0.8, 1];
      g.fillStyle = `rgb(${tone.slice(0, 3).map(v => Math.round(v * 255)).join(',')})`; g.fillRect(0, 0, 128, 128);
      const tex = new T.CanvasTexture(cv); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
      tiles.set(k, tex);
      let art = null, vb = null;
      if (o.wall) { const s = E.texTile(o.wall.m, o.wall.P[0], o.wall.P[1]); if (s) { vb = [0, 0, o.wall.P[0], o.wall.P[1]]; art = `<g transform="matrix(1 0 0 -1 0 ${o.wall.P[1]})">${s}</g>`; } }
      if (o.roof) {
        const g2 = ROOF_TILE[o.roof] || ROOF_TILE.clay, sw = (C.read(g2.cls).sw / K).toFixed(4);
        let d;
        if (o.roof === 'metal') { d = 'M0 -1V2'; vb = [0, 0, 0.1, 0.4]; }
        else { const bl = g2.bl, rh = g2.row; d = `M-1 0H2M-1 ${rh}H2M-1 ${2 * rh}H2M0 0V${rh}M${bl} 0V${rh}M${bl / 2} ${rh}V${2 * rh}`; vb = [0, 0, bl, 2 * rh]; }
        art = `<path class="${g2.cls}" style="stroke-width:${sw};fill:none" d="${d}"/>`;
      }
      if (art) waits.push(image(art, vb, 128, 128).then(img => { if (img) { g.drawImage(img, 0, 0, 128, 128); tex.needsUpdate = true; } }));
    }

    // the meshes: the plain faces, the see-through ones, and one per finish
    const meshes = [];
    buckets.forEach((b, k0) => {
      if (!b.P.length) return;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(b.P, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(b.N, 3));
      let m; const dm = /^D\|([^|]*)\|(.*)$/.exec(k0), k = dm ? dm[2] : k0;
      if (k === '' || k === 'glass') {
        g.setAttribute('color', new T.Float32BufferAttribute(b.C, 4));
        m = k === 'glass' ? Object.assign(new T.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide }), { userData: { glass: true } })
          : new T.MeshLambertMaterial({ vertexColors: true });
      } else {
        g.setAttribute('uv', new T.Float32BufferAttribute(b.U, 2));
        m = new T.MeshLambertMaterial({ map: tiles.get(k) });
      }
      g.computeBoundingSphere();
      meshes.push([g, m, /\|glass$|^glass$/.test(k) ? { renderOrder: 2 } : { castShadow: true, receiveShadow: true }, dm ? dm[1] : null]);
    });
    // each front door: its hinge (the leaf's left end), and which way is in (the building's side of the line)
    const inside = (x, y) => (house.solid || []).some(q => x > q[0] && x < q[2] && y > q[1] && y < q[3]);
    const doorInfo = Object.keys(leafBox).map(id => { const bx = leafBox[id], r = +id.split(':')[1], cx = (bx.x0 + bx.x1) / 2; return { id, hx: bx.x0, hz: r, at: [cx, r], ang: inside(cx, r - 0.4) || !inside(cx, r + 0.4) ? 1.45 : -1.45 }; });

    /* the decorations: drawn into one picture (an atlas), on quads just in front of their faces */
    const M = { meshes, height, decal: null, doorDecals: [], doorInfo, tiles: Promise.all(waits) };
    const byKey = new Map(decals.map(d => [d.key, d])), uniq = [...byKey.values()];
    const PPM = 90;
    M.ready = Promise.all(uniq.map(d => {
      d.wpx = Math.max(8, Math.min(512, Math.round(d.w * PPM))); d.hpx = Math.max(8, Math.min(512, Math.round(d.h * PPM)));
      return image(d.art, d.vb, d.wpx, d.hpx).then(img => { d.img = img; });
    })).then(() => {
      const ok = uniq.filter(d => d.img);
      if (!ok.length) return;
      let size = 512, place;
      for (; size <= 4096; size *= 2) {
        place = new Map(); let x = 0, y = 0, row = 0, fits = true;
        for (const d of ok.slice().sort((a, b) => b.hpx - a.hpx)) {
          if (x + d.wpx + 4 > size) { x = 0; y += row; row = 0; }
          if (y + d.hpx + 4 > size) { fits = false; break; }
          place.set(d.key, [x + 2, y + 2]); x += d.wpx + 4; row = Math.max(row, d.hpx + 4);
        }
        if (fits) break;
      }
      const cv = document.createElement('canvas'); cv.width = cv.height = size;
      const g = cv.getContext('2d');
      ok.forEach(d => { const [px, py] = place.get(d.key); g.drawImage(d.img, px, py, d.wpx, d.hpx); });
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.flipY = false; tex.anisotropy = 4;
      const main = { P: [], N: [], UV: [] }, perDoor = {};
      decals.forEach(d => {
        const pl = place.get(d.key), e = byKey.get(d.key); if (!pl) return;
        const { P, N, UV } = d.door ? (perDoor[d.door] || (perDoor[d.door] = { P: [], N: [], UV: [] })) : main;
        const u0 = pl[0] / size, v0 = pl[1] / size, u1 = (pl[0] + e.wpx) / size, v1 = (pl[1] + e.hpx) / size, uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
        // (turned to face the right way: as poly() does)
        const a = d.c4[0], b = d.c4[1], c = d.c4[2], u = [b[0] - a[0], b[2] - a[2], b[1] - a[1]], v = [c[0] - a[0], c[2] - a[2], c[1] - a[1]];
        const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], flip = cr[0] * d.n[0] + cr[1] * d.n[2] + cr[2] * d.n[1] < 0;
        (flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).forEach(i => { const p = d.c4[i]; P.push(p[0], p[2], p[1]); N.push(d.n[0], d.n[2], d.n[1]); UV.push(...uv[i]); });
      });
      const geoOf = ({ P, N, UV }) => { const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(P, 3));
        geo.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
        geo.setAttribute('uv', new T.Float32BufferAttribute(UV, 2));
        geo.computeBoundingSphere(); return geo; };
      const mat = new T.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.04, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      M.decal = [geoOf(main), mat, { renderOrder: 1 }];
      M.doorDecals = Object.keys(perDoor).map(id => [geoOf(perDoor[id]), mat, { renderOrder: 1 }, id]);
    });
    return M;
  }

  global.HousePlaces3D = { design, sizeFor, build, pieces: h => light(() => pieces(h)), FRONT_SIZE: SIZES, HOMES, NONE };
})(window);
