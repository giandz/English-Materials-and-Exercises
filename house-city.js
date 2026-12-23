/* ══════════════════════════════════════════════════════════════════════════
   house-city.js — the City Playground engine, shared.

   The procedural SVG city: auto-tiling roads, rail, highways, rivers, bridges,
   tunnels, places, routes between places, labels, pins, traffic, and the
   pan / zoom map view. Used by
     · a1_freer_directions_playground.html  — the editor (every tool)
     · a1_freer_backseat_driver_*.html       — the Backseat Driver games (map only)
   and by any page that wants the city map.

   On the page
     <link rel="stylesheet" href="house-city.css">     the map's own styles
     <div class="map-wrap">                             the map, with its zoom tools
       <svg id="mapSvg" viewBox="0 0 480 480"></svg>
       <div class="map-tools"> #zoomInBtn #zoomPct #zoomOutBtn #zoomFitBtn [#fullBtn] </div>
     </div>
     a script setting window.HouseCityConfig = { … }   optional, BEFORE the engine
     a script tag loading house-city.js                 after house.js

   HouseCityConfig (all optional)
     editor      true   false = a map to look at: no editing tools are wired, no
                        square reacts to a tap, empty squares are just grass, and
                        the playground's keys (1–7, F) are off. The editing tools
                        (hotbar, drawers, options and help dialogs) are only needed
                        on the page when this is true.
     retitle     true   false = leave the page's <h1> and <title> alone (the editor
                        writes "City Playground — 8×8" there).
     traffic     'auto' 'auto' = as the person last chose in the playground;
                        false = no traffic; true = traffic on.
     streetNames 'auto' 'auto' = as the person last chose in the playground
                        (default on); true / false = always on / off.
     render      'auto' 'auto' = as the person last chose (default 'fast');
                        'fast' = traffic drawn over the map on its own layer, and
                        the map slides while it pans or follows a car; 'classic' =
                        the old way: traffic drawn in the map, viewBox set every frame.

   The engine's functions and state are page globals (one classic script), so a
   game script loaded after it calls them directly: loadCity(city), grid,
   ROWS, COLS, CELL, mapView, applyMapView(), svgEl(), tripSamples(), …
   The ones a game is most likely to need are also on window.HouseCity.

   STREET NAMES
     Every row with a road running along it is a street ("Oak St.", "Park Rd.",
     "Rose Ln.", "Lake Dr.", "Sun Blvd."), every column with one is an avenue
     ("1st Ave."), written short as on signs and maps. A road broken into pieces
     keeps one name for its row or column. The names are put on the road with
     the 🏷️ Label tool's own labels, one per stretch (more on a long one), and
     redrawn after every change to the map. In the editor a person can drag one
     (it becomes an ordinary label, saved with the city) or tap it away (that
     name stays off until 🪧 is switched off and on). They are not saved.
       HouseCity.setStreetNamer(fn)   fn(kind, n, line) → the name, where kind is
                                      'street' | 'avenue', n counts the named rows
                                      (or columns) from the top (or left) from 0,
                                      and line is the row (or column) index.
                                      Default: by the row or column itself, so names
                                      never shift as roads are built: row 0 Main St.,
                                      row 1 Oak St., row 2 Park Rd.…; column 0 1st Ave.,
                                      column 1 2nd Ave.…
       HouseCity.streetName(r, c, axis)  the name of the road through square r,c
                                      along axis 'EW' (street) or 'NS' (avenue), or null
       HouseCity.inFull(name)         "Oak St." → "Oak Street", "1st Ave." → "First Avenue"
       HouseCity.setStreetNames(on)   show / hide the names (the playground saves it)
       HouseCity.redrawStreetNames()  draw them again now (it also happens by itself
                                      after any change to the map)
   ══════════════════════════════════════════════════════════════════════════ */
  let heights = null, heightsVer = 0, heldSig = '', heldP = null, heldWet = null, gridVer = 0, heldVer = -1; const HMIN = -60, HMAX = 200;          // (TERRAIN HEIGHTS, below)
  const CITY_CFG = Object.assign({ editor: true, retitle: true, traffic: 'auto', streetNames: 'auto' }, window.HouseCityConfig || {});

  // The editing tools are only on the editor's page. Everywhere else the engine
  // still wires them, so each missing one gets a stand-in that is never on the
  // page: wiring it, filling it or reading it does nothing.
  const UI_STANDIN = {};
  const UI_TAGS = { optionsDialog: 'dialog', helpDialog: 'dialog', loadInput: 'input', labelTextInput: 'input', trafficToggle: 'input',
    colsSelect: 'select', rowsSelect: 'select', pathColorSelect: 'select', lightStyle: 'select' };
  function UI(id) {
    return document.getElementById(id) || UI_STANDIN[id] || (UI_STANDIN[id] = document.createElement(UI_TAGS[id] || 'div'));
  }
  function UIslot(tool) {
    const el = document.querySelector('.slot[data-tool="' + tool + '"]');
    if (el) return el;
    const k = 'slot-' + tool;
    if (!UI_STANDIN[k]) { UI_STANDIN[k] = document.createElement('button'); UI_STANDIN[k].innerHTML = '<span class="slot-emoji"></span><span class="slot-word"></span>'; }
    return UI_STANDIN[k];
  }
  let COLS = 8, ROWS = 8;
  const CELL = 60;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const svg = document.getElementById('mapSvg');
  // the camera: a box round the map SVG and its overlays. A camera shift moves it with a CSS transform
  const camBox = (() => {
    if (!svg) return null;
    if (svg.parentNode && svg.parentNode.id === 'mapCamera') return svg.parentNode;
    const d = document.createElement('div');
    d.id = 'mapCamera';
    d.style.cssText = 'position:relative;transform-origin:0 0;';
    svg.parentNode.insertBefore(d, svg);
    d.appendChild(svg);
    const st = document.createElement('style');
    st.textContent = 'body.map-full #mapCamera{ width:100%; height:100%; }';
    document.head.appendChild(st);
    return d;
  })();
  // the map's own elements (never the traffic overlay's)
  const qsMain = sel => Element.prototype.querySelector.call(svg, sel);

  /* ═══════════════ STREET NAMES ═══════════════
     Rows with a road along them are streets, columns are avenues. Worked out
     from the grid after every change (batched to one pass per frame), never
     saved: the names follow the roads. */
  // As they are written on signs and maps: St., Rd., Ln., Dr., Blvd. and Ave.
  // (say them in full: "Oak Street", "First Avenue" — streetNameInFull())
  const STREET_NAMES = ['Main St.', 'Oak St.', 'Park Rd.', 'River Rd.', 'Hill Rd.', 'Lake Dr.', 'Pine St.', 'Rose Ln.', 'Maple St.', 'Market St.',
    'Bridge Rd.', 'Garden Ln.', 'Green St.', 'Mill Ln.', 'Elm St.', 'Sun Blvd.', 'King Blvd.', 'Queen St.', 'Spring Dr.', 'Forest Dr.'];
  const AVENUE_NAMES = ['1st Ave.', '2nd Ave.', '3rd Ave.', '4th Ave.', '5th Ave.', '6th Ave.', '7th Ave.', '8th Ave.', '9th Ave.', '10th Ave.',
    '11th Ave.', '12th Ave.', '13th Ave.', '14th Ave.', '15th Ave.', '16th Ave.', '17th Ave.', '18th Ave.', '19th Ave.', '20th Ave.'];
  const STREET_TYPES = { 'St.': 'Street', 'Rd.': 'Road', 'Ln.': 'Lane', 'Dr.': 'Drive', 'Blvd.': 'Boulevard', 'Ave.': 'Avenue' };
  const ORDINAL_WORDS = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth',
    'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth', 'Seventeenth', 'Eighteenth', 'Nineteenth', 'Twentieth'];
  // "Oak St." → "Oak Street", "1st Ave." → "First Avenue": a name as it is said
  function streetNameInFull(name) {
    return String(name || '').replace(/^(\d+)(st|nd|rd|th)\b/, (m, n) => ORDINAL_WORDS[+n] || m)
      .replace(/\b(St|Rd|Ln|Dr|Blvd|Ave)\.$/, m => STREET_TYPES[m] || m);
  }
  // by the row / column itself, so a name never changes when another road is built
  // (row 1 is always Oak St., column 3 always 4th Ave.)
  function defaultStreetNamer(kind, n, line) {
    return kind === 'street' ? STREET_NAMES[line % STREET_NAMES.length] : AVENUE_NAMES[line % AVENUE_NAMES.length];
  }
  let streetNamer = defaultStreetNamer;
  let streetNamesOn = (() => {
    if (CITY_CFG.streetNames === true || CITY_CFG.streetNames === false) return CITY_CFG.streetNames;
    try { return localStorage.getItem('city-playground-street-names') !== 'off'; } catch (e) { return true; }
  })();
  let streetIndex = { street: {}, avenue: {} };       // line → name
  let streetRunsCache = [];
  let streetQueued = false;

  // a road square joined to the next one along the row (dE) or column (dS)
  function roadLink(r, c, d) {
    const [dr, dc] = d === 'E' ? [0, 1] : [1, 0];
    const r2 = r + dr, c2 = c + dc;
    if (r2 >= ROWS || c2 >= COLS) return false;
    const a = grid[r][c], b = grid[r2][c2];
    if (!a || !b || a.kind === 'highway' || b.kind === 'highway') return false;
    const lot = x => x.kind === 'special' && x.special === 'parking';      // a parking lot isn't part of a street
    if (lot(a) || lot(b)) return false;
    return roadConnectsToward(a, d) && roadConnectsToward(b, OPPOSITE[d]);
  }
  // stretches of road along one row or column: [{kind, line, from, to}]
  function streetRuns() {
    const runs = [];
    for (let r = 0; r < ROWS; r++) {
      let start = null;
      for (let c = 0; c < COLS; c++) {
        const linked = c < COLS - 1 && roadLink(r, c, 'E');
        if (linked && start === null) start = c;
        if (!linked && start !== null) { runs.push({ kind: 'street', line: r, from: start, to: c }); start = null; }
      }
    }
    for (let c = 0; c < COLS; c++) {
      let start = null;
      for (let r = 0; r < ROWS; r++) {
        const linked = r < ROWS - 1 && roadLink(r, c, 'S');
        if (linked && start === null) start = r;
        if (!linked && start !== null) { runs.push({ kind: 'avenue', line: c, from: start, to: r }); start = null; }
      }
    }
    return runs;
  }
  function nameStreets() {
    streetRunsCache = streetRuns();
    streetIndex = { street: {}, avenue: {} };
    ['street', 'avenue'].forEach(kind => {
      const lines = [...new Set(streetRunsCache.filter(x => x.kind === kind).map(x => x.line))].sort((a, b) => a - b);
      lines.forEach((line, n) => { streetIndex[kind][line] = streetNamer(kind, n, line); });
    });
  }
  function streetName(r, c, axis) {
    const kind = axis === 'EW' ? 'street' : 'avenue', line = axis === 'EW' ? r : c, at = axis === 'EW' ? c : r;
    const run = streetRunsCache.find(x => x.kind === kind && x.line === line && at >= x.from && at <= x.to);
    return run ? streetIndex[kind][line] || null : null;
  }

  // a junction (or a special square: a bridge, a crossing…) is a poor place for a name
  function isCrossing(r, c) {
    if (grid[r][c].kind !== 'road') return true;
    const links = [roadLink(r, c, 'E'), c > 0 && roadLink(r, c - 1, 'E'), roadLink(r, c, 'S'), r > 0 && roadLink(r - 1, c, 'S')];
    return (links[0] || links[1]) && (links[2] || links[3]);
  }
  // Street names are put down with the 🏷️ Label tool's own labels (createLabel),
  // so they look and behave like the ones a person places: in the editor drag one
  // to move it (it is then a normal label, saved with the city) or tap it to take
  // it away (that street keeps no name until 🪧 is switched off and on again).
  // The ones still where they were put are redrawn after every change to the
  // map, and are not saved: they come back from the roads.
  const streetLabelsOff = new Set();     // names taken away by a tap, or by Clear labels
  function drawStreetNames() {
    streetQueued = false;
    if (!svg || typeof activeLabels === 'undefined') return;
    nameStreets();
    for (let i = activeLabels.length - 1; i >= 0; i--) {
      if (activeLabels[i].street) { activeLabels[i].group.remove(); activeLabels.splice(i, 1); }
    }
    if (!streetNamesOn) return;
    // a name a person already has on the map (moved, or saved and opened again) is not put down twice
    const placed = new Set(activeLabels.map(l => (l.group.querySelector('text') || {}).textContent));
    streetRunsCache.forEach(run => {
      const name = streetIndex[run.kind][run.line];
      if (!name || placed.has(name) || streetLabelsOff.has(name)) return;
      // the longest stretches of plain road between crossings, so a name sits
      // in the middle of a block, clear of the side roads (one name per 6
      // squares of road, at least one)
      const free = [];
      let st = null;
      for (let i = run.from; i <= run.to + 1; i++) {
        const [r, c] = run.kind === 'street' ? [run.line, i] : [i, run.line];
        const ok = i <= run.to && !isCrossing(r, c);
        if (ok && st === null) st = i;
        if (!ok && st !== null) { free.push([st, i - 1]); st = null; }
      }
      if (!free.length) free.push([run.from, run.to]);
      const len = run.to - run.from + 1, mid = (run.from + run.to) / 2;
      const count = Math.min(free.length, Math.max(1, Math.round(len / 6)));
      free.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]) || Math.abs((p[0] + p[1]) / 2 - mid) - Math.abs((q[0] + q[1]) / 2 - mid));
      free.slice(0, count).forEach(([f, t]) => {
        const at = (f + t) / 2;
        const [r, c] = run.kind === 'street' ? [run.line, at] : [at, run.line];
        let x = c * CELL + CELL / 2, y = r * CELL + CELL / 2;
        createLabel(x, y, name, run.kind === 'street' ? 'h' : 'v');
        const entry = activeLabels[activeLabels.length - 1];
        // keep the whole name on the map: a stretch at the edge pulls it back in
        const lab = entry.group.querySelector('text');
        let half = 0;
        try { half = lab.getComputedTextLength() / 2 + 4; } catch (e) { /* not drawn yet */ }
        if (half) {
          if (run.kind === 'street') x = Math.max(half, Math.min(COLS * CELL - half, x));
          else y = Math.max(half, Math.min(ROWS * CELL - half, y));
          lab.setAttribute('x', x); lab.setAttribute('y', y);
          if (run.kind === 'avenue') lab.setAttribute('transform', `rotate(-90, ${x}, ${y})`);
        }
        entry.street = true;
        entry.group.classList.add('street-label');
        getStreetLabelLayer().appendChild(entry.group);     // just above the roads, under everything that moves
      });
    });
  }
  function scheduleStreetNames() {
    if (streetQueued) return;
    streetQueued = true;
    requestAnimationFrame(drawStreetNames);
  }
  function setStreetNames(on) {
    streetNamesOn = !!on;
    if (streetNamesOn) streetLabelsOff.clear();       // switching it on again brings back the names taken away
    if (CITY_CFG.streetNames === 'auto') { try { localStorage.setItem('city-playground-street-names', on ? 'on' : 'off'); } catch (e) { /* ignore */ } }
    drawStreetNames();
  }


  const PLACE_CHIPS = [
    "🏫", "🍞", "🧰", "🌳", "🏦", "☕", "💊", "🧸", "👟", "🍦",
    "🍫", "🎁", "🎈", "🍰", "🐶", "🏥", "🏠", "🏢", "⛪",
    "🅿️", "🏪", "🍕", "🎮", "💇", "🐟", "⚓", "🚉", "🚇", "🚏", "✈️",
    "🍺", "🏛️", "💍", "🍽️"
  ];

  // Captions shown under each chip in the 🏗️ Build drawer only —
  // buildings on the map stay emoji-only so students name them out loud.
  const PLACE_NAMES = {
    "🏫": "school", "🍞": "bakery", "🧰": "hardware store", "🌳": "park",
    "🏦": "bank", "☕": "café", "💊": "pharmacy", "🧸": "toy store",
    "👟": "shoe store", "🍦": "ice cream shop", "🍫": "candy store",
    "🎁": "gift shop", "🎈": "party store", "🍰": "cake shop",
    "🐶": "pet shop", "🏥": "hospital", "🏠": "house", "🏢": "office",
    "⛪": "church", "🚉": "train station", "🅿️": "parking lot",
    "🏪": "conve\u00ADnience store", "🍕": "pizzeria", "🎮": "game store",
    "💇": "hair salon", "🐟": "fish market", "⚓": "ferry", "🚇": "subway", "🚏": "bus stop", "✈️": "airport",
    "🍺": "bar", "🏛️": "museum", "💍": "jewelry store", "🍽️": "restaurant"
  };

  const FERRY_SYMBOL = "⚓";
  function isFerryTerminal(cell) {
    return !!cell && cell.kind === 'building' && cell.symbol === FERRY_SYMBOL;
  }

  const TRAIN_SYMBOL = "🚉";
  function isTrainStation(cell) {
    return !!cell && cell.kind === 'building' && cell.symbol === TRAIN_SYMBOL;
  }

  const SUBWAY_SYMBOL = "🚇";
  function isSubwayStation(cell) {
    return !!cell && cell.kind === 'building' && cell.symbol === SUBWAY_SYMBOL;
  }

  const PIN_SYMBOL = "📍";
  // Six colors of the same pin emoji, made by rotating its hue with
  // a CSS filter rather than swapping in six different images. The
  // brightness boost lifts orange and yellow out of the muddy brown
  // and olive that a plain hue-rotate of the red pin produces.
  const PIN_COLORS = [
    { key: 'red',    label: 'Red',    rotate: 0,   bright: 1   },
    { key: 'orange', label: 'Orange', rotate: 30,  bright: 1.6 },
    { key: 'yellow', label: 'Yellow', rotate: 50,  bright: 2.3 },
    { key: 'green',  label: 'Green',  rotate: 120, bright: 1.2 },
    { key: 'blue',   label: 'Blue',   rotate: 210, bright: 1.1 },
    { key: 'purple', label: 'Purple', rotate: 265, bright: 1   },
  ];
  function pinFilter(info) {
    return info ? `hue-rotate(${info.rotate}deg) brightness(${info.bright})` : '';
  }

  let greenBg, terrainLayer;

  /* ═══════════════ TERRAIN (cosmetic ground colour) ═══════════════ */
  // Each square may carry cell.terrain = 'dirt' | 'sand' | 'snow' (no
  // value = grass). It is purely visual: nothing else reads it, and it
  // survives whatever road, river or place sits on the square.
  //
  // Borders are drawn marching-squares style. Samples sit at the centre of
  // every square; each "dual" cell between four neighbouring centres looks
  // at which of its corners have the terrain (a 4-bit case) and fills the
  // matching shape, cutting across at edge midpoints. Straight runs give
  // straight borders, and corners come out bevelled instead of stepped.
  // At the map edge the samples are clamped, so shapes run cleanly out to
  // the border.
  const TERRAINS = {
    dirt: { color: '#b58c5c', label: 'Dirt' },
    sand: { color: '#ead38e', label: 'Sand' },
    snow: { color: '#f3f6f9', label: 'Snow' }
  };
  const TERRAIN_ORDER = ['dirt', 'sand', 'snow'];

  // Marching-squares shape for one dual cell. Returns the outline as
  // [x, y, isMidpoint] vertices. Where the outline runs from one edge
  // midpoint to another it is drawn as a curve (see renderTerrain).
  function terrainPolygon(tl, tr, br, bl, x0, y0, x1, y1) {
    const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
    const TL = [x0, y0, 0], TR = [x1, y0, 0], BR = [x1, y1, 0], BL = [x0, y1, 0];
    const T = [xm, y0, 1], R = [x1, ym, 1], B = [xm, y1, 1], L = [x0, ym, 1];
    const code = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
    switch (code) {
      case 0: return null;
      case 1: return [L, B, BL];
      case 2: return [B, R, BR];
      case 3: return [L, R, BR, BL];
      case 4: return [T, TR, R];
      case 5: return [L, T, TR, R, B, BL];      // saddle: joined along the diagonal
      case 6: return [T, TR, BR, B];
      case 7: return [L, T, TR, BR, BL];
      case 8: return [TL, T, L];
      case 9: return [TL, T, B, BL];
      case 10: return [TL, T, R, BR, B, L];     // saddle: joined along the diagonal
      case 11: return [TL, T, R, BR, BL];
      case 12: return [TL, TR, R, L];
      case 13: return [TL, TR, R, B, BL];
      case 14: return [TL, TR, BR, B, L];
      case 15: return [TL, TR, BR, BL];
    }
  }

  function renderTerrain() {
    if (!terrainLayer) return;
    terrainLayer.innerHTML = '';
    const W = COLS * CELL, H = ROWS * CELL;
    const clampX = x => Math.max(0, Math.min(W, x)), clampY = y => Math.max(0, Math.min(H, y));
    const at = (r, c, t) => {
      r = Math.max(0, Math.min(ROWS - 1, r)); c = Math.max(0, Math.min(COLS - 1, c));
      return grid[r][c].terrain === t;
    };
    TERRAIN_ORDER.forEach(t => {
      let used = false;
      for (let r = 0; r < ROWS && !used; r++) for (let c = 0; c < COLS; c++) if (grid[r][c].terrain === t) { used = true; break; }
      if (!used) return;
      let d = '';
      for (let i = -1; i < ROWS; i++) {
        for (let j = -1; j < COLS; j++) {
          const x0 = j * CELL + CELL / 2, y0 = i * CELL + CELL / 2;
          const poly = terrainPolygon(at(i, j, t), at(i, j + 1, t), at(i + 1, j + 1, t), at(i + 1, j, t),
                                      x0, y0, x0 + CELL, y0 + CELL);
          if (!poly) continue;
          // Border segments (midpoint → midpoint) become quadratic curves
          // with their control point at the dual cell's centre. That makes
          // every curve leave each cell edge at a right angle — the same
          // direction a straight border crosses it — so neighbouring cells'
          // curves and straight runs join smoothly: single squares turn
          // into rounded blobs, corners into round bends.
          const qx = clampX(x0 + CELL / 2), qy = clampY(y0 + CELL / 2);
          d += 'M' + clampX(poly[0][0]) + ' ' + clampY(poly[0][1]);
          for (let k = 1; k <= poly.length; k++) {
            const a = poly[k - 1], b = poly[k % poly.length];
            const bx = clampX(b[0]), by = clampY(b[1]);
            d += (a[2] && b[2]) ? `Q${qx} ${qy} ${bx} ${by}` : `L${bx} ${by}`;
          }
          d += 'Z';
        }
      }
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', TERRAINS[t].color);
      // a hairline of the same colour hides anti-aliasing seams between
      // the little polygons
      p.setAttribute('stroke', TERRAINS[t].color);
      p.setAttribute('stroke-width', '1');
      p.setAttribute('stroke-linejoin', 'round');
      terrainLayer.appendChild(p);
    });
  }

  let terrainFrame = 0;
  function setTerrain(r, c, t) {
    const cell = grid[r][c];
    const next = (t && t !== 'grass') ? t : undefined;
    if (cell.terrain === next) return;
    if (next) cell.terrain = next; else delete cell.terrain;
    if (cell.kind === 'special' && cell.special && cell.special.indexOf('tunnel-') === 0) refreshTile(r, c);   // its bank takes the new ground colour
    if (!terrainFrame) terrainFrame = requestAnimationFrame(() => { terrainFrame = 0; renderTerrain(); });
  }

  function buildGreenBg() {
    greenBg = document.createElementNS(SVG_NS, "g");
    greenBg.setAttribute("id", "greenBg");
    const greenRect = document.createElementNS(SVG_NS, "rect");
    greenRect.setAttribute("x", 0); greenRect.setAttribute("y", 0);
    greenRect.setAttribute("width", COLS * CELL); greenRect.setAttribute("height", ROWS * CELL);
    greenRect.setAttribute("fill", "#8bc76b");
    greenBg.appendChild(greenRect);
    // cosmetic ground colours (dirt / sand / snow) sit between the grass
    // and the grid dots, and under every road, river and place
    terrainLayer = document.createElementNS(SVG_NS, "g");
    terrainLayer.setAttribute("id", "terrainLayer");
    greenBg.appendChild(terrainLayer);
    for (let i = 1; i < COLS; i++) {
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", i * CELL); line.setAttribute("x2", i * CELL);
      line.setAttribute("y1", 0); line.setAttribute("y2", ROWS * CELL);
      line.setAttribute("stroke", "rgba(0,0,0,0.17)"); line.setAttribute("stroke-width", "1.5"); // ≈ #6ea852 on grass, still visible on sand/snow
      line.setAttribute("stroke-dasharray", "2 6");
      greenBg.appendChild(line);
    }
    for (let i = 1; i < ROWS; i++) {
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("y1", i * CELL); line.setAttribute("y2", i * CELL);
      line.setAttribute("x1", 0); line.setAttribute("x2", COLS * CELL);
      line.setAttribute("stroke", "rgba(0,0,0,0.17)"); line.setAttribute("stroke-width", "1.5"); // ≈ #6ea852 on grass, still visible on sand/snow
      line.setAttribute("stroke-dasharray", "2 6");
      greenBg.appendChild(line);
    }
    svg.appendChild(greenBg);
    renderTerrain();
  }

  function applyTheme() {
    greenBg.style.display = "";
    document.querySelectorAll('.cell-hit').forEach(rect => {
      if (rect.dataset.hasBuilding) return;
      rect.setAttribute("fill", "transparent");
      rect.setAttribute("stroke", "none");
    });
  }

  function makeEmptyGrid(rows, cols) {
    const g = [];
    for (let r = 0; r < rows; r++) {
      g.push(new Array(cols).fill(null).map(() => ({ kind: null })));
    }
    return g;
  }

  let grid = makeEmptyGrid(ROWS, COLS);

  function buildGridDOM() {
    gridEpoch++;
    svg.innerHTML = "";
    removeOverlay();          // the traffic goes with the old map
    svg.setAttribute("viewBox", `0 0 ${COLS * CELL} ${ROWS * CELL}`);
    resetMapView();   // a new or resized grid starts fully in view

    buildGreenBg();

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const g = document.createElementNS(SVG_NS, "g");
        g.setAttribute("data-row", r);
        g.setAttribute("data-col", c);

        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("class", "cell-hit");
        rect.setAttribute("data-row", r);
        rect.setAttribute("data-col", c);
        rect.setAttribute("x", c * CELL + 1);
        rect.setAttribute("y", r * CELL + 1);
        rect.setAttribute("width", CELL - 2);
        rect.setAttribute("height", CELL - 2);
        rect.setAttribute("fill", "var(--color-background-primary)");
        rect.setAttribute("stroke", "var(--color-border-secondary)");
        rect.setAttribute("stroke-width", "1.5");
        rect.setAttribute("stroke-dasharray", "4 4");
        rect.style.pointerEvents = "all";
        g.appendChild(rect);

        const roadArt = document.createElementNS(SVG_NS, "g");
        roadArt.setAttribute("class", "road-art");
        roadArt.style.pointerEvents = "none";
        g.appendChild(roadArt);

        const text = document.createElementNS(SVG_NS, "text");
        text.setAttribute("class", "building-symbol");
        text.setAttribute("x", c * CELL + CELL / 2);
        text.setAttribute("y", r * CELL + CELL / 2);
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("dominant-baseline", "central");
        g.appendChild(text);

        const pin = document.createElementNS(SVG_NS, "text");
        pin.setAttribute("class", "pin-symbol");
        pin.setAttribute("x", c * CELL + CELL * 0.5);
        pin.setAttribute("y", r * CELL + CELL * -0.1);
        pin.setAttribute("text-anchor", "middle");
        pin.setAttribute("dominant-baseline", "central");
        g.appendChild(pin);
        attachPinInteraction(pin, r, c);

        svg.appendChild(g);
        attachCellInteraction(rect);
      }
    }

    applyTheme();
    // keep the heading and the browser tab in step with the grid
    if (CITY_CFG.retitle) {
      const h1 = document.querySelector('h1');
      if (h1) h1.textContent = `City Playground — ${COLS}×${ROWS}`;
      document.title = `City Playground — ${COLS}×${ROWS}`;
    }
    svg.classList.toggle('city-view-only', !CITY_CFG.editor);
    scheduleStreetNames();
  }

  buildGridDOM();

  // Resizes the grid to newCols x newRows. Growth/shrinkage is split
  // between the start and end of each axis (front gets floor(delta/2),
  // back gets the remainder) so existing content stays roughly
  // centered instead of being pushed into a corner. Any chip that
  // falls outside the new bounds after this shift is lost.
  function resizeGrid(newCols, newRows) {
    clearAllPaths();
    newCols = Math.max(3, Math.min(24, newCols));
    newRows = Math.max(3, Math.min(24, newRows));

    const frontChangeCols = Math.trunc((newCols - COLS) / 2);
    const frontChangeRows = Math.trunc((newRows - ROWS) / 2);
    const newGrid = makeEmptyGrid(newRows, newCols);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        if (cell.kind === null && !cell.terrain) continue;
        const nr = r + frontChangeRows, nc = c + frontChangeCols;
        if (nr < 0 || nr >= newRows || nc < 0 || nc >= newCols) continue;
        newGrid[nr][nc] = { kind: cell.kind, symbol: cell.symbol, special: cell.special, pin: cell.pin, lights: cell.lights };
        if (cell.terrain) newGrid[nr][nc].terrain = cell.terrain;
      }
    }

    // Labels live in the SVG, which is rebuilt below — note them down,
    // then put them back shifted along with the tiles (dropping any
    // that now fall outside the grid).
    const keptLabels = activeLabels.filter(l => !l.street).map(({ group }) => {
      const t = group.querySelector('text');
      return { text: t.textContent, x: Number(t.getAttribute('x')) + frontChangeCols * CELL,
               y: Number(t.getAttribute('y')) + frontChangeRows * CELL, o: t.hasAttribute('transform') ? 'v' : 'h' };
    });
    activeLabels.length = 0;

    if (heights) {                                     // the hills move with the squares
      const H = new Float32Array((newCols + 1) * (newRows + 1)), W0 = COLS + 1;
      for (let j = 0; j <= newRows; j++) for (let i = 0; i <= newCols; i++) { const oi = Math.max(0, Math.min(COLS, i - frontChangeCols)), oj = Math.max(0, Math.min(ROWS, j - frontChangeRows)); H[j * (newCols + 1) + i] = heights[oj * W0 + oi]; }
      heights = H; heldSig = ''; heldVer = -1; heightsVer++;
    }
    COLS = newCols; ROWS = newRows; grid = newGrid; gridVer++;
    buildGridDOM();
    keptLabels.forEach(l => {
      if (l.x < 0 || l.x > COLS * CELL || l.y < 0 || l.y > ROWS * CELL) return;
      createLabel(l.x, l.y, l.text, l.o);
    });

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        if (cell.kind === 'building') {
          setKind(r, c, 'building', { symbol: cell.symbol });
          if (cell.pin) setPin(r, c, cell.pin);
        }
        else if (cell.kind === 'road' || cell.kind === 'highway' || cell.kind === 'rail' || cell.kind === 'river' || cell.kind === 'special') setKind(r, c, cell.kind, { special: cell.special });
      }
    }
  }

  // a square's elements, looked up once (they are asked for all the time, and a big map has many)
  const cellEls = { hit: new Map(), group: new Map() };
  function cellEl(map, sel, r, c) {
    const k = r * 1000 + c, el = map.get(k);
    if (el && el.isConnected) return el;
    const now = qsMain(sel);
    if (now) map.set(k, now); else map.delete(k);
    return now;
  }
  function cellHit(r, c) {
    return cellEl(cellEls.hit, `.cell-hit[data-row="${r}"][data-col="${c}"]`, r, c);
  }
  function cellGroup(r, c) {
    return cellEl(cellEls.group, `g[data-row="${r}"][data-col="${c}"]`, r, c);
  }
  function cellRoadArt(r, c) {
    return cellGroup(r, c).querySelector('.road-art');
  }
  function cellText(r, c) {
    return cellGroup(r, c).querySelector('.building-symbol');
  }
  function cellPin(r, c) {
    return cellGroup(r, c).querySelector('.pin-symbol');
  }

  // ── Directional connectivity helpers ──
  // A plain 'road'/'river' tile always presents an opening on every
  // side. A 'special' tile (bridge/tunnel) only opens on specific
  // sides, since bridges carry road one way and river the other, and
  // tunnels only open where their entrance faces.
  function roadConnectsToward(cell, dir) {
    if (cell.kind === 'road' || cell.kind === 'highway') return true;
    if (cell.kind !== 'special') return false;
    const sp = cell.special;
    if (sp === 'bridge-h') return dir === 'E' || dir === 'W';
    if (sp === 'bridge-v') return dir === 'N' || dir === 'S';
    if (sp === 'tunnel-n') return dir === 'N';
    if (sp === 'tunnel-s') return dir === 'S';
    if (sp === 'tunnel-e') return dir === 'E';
    if (sp === 'tunnel-w') return dir === 'W';
    if (sp === 'parking') return true; // a parking lot is open on every side
    if (sp === 'roundabout' || sp === 'culdesac') return true; // (only the sides with a road joined on are used)
    if (sp === 'railcross-h') return dir === 'N' || dir === 'S'; // road crosses the E-W track
    if (sp === 'railcross-v') return dir === 'E' || dir === 'W'; // road crosses the N-S track
    if (sp === 'footroad-h') return dir === 'N' || dir === 'S';  // a footbridge over a N-S road
    if (sp === 'footroad-v') return dir === 'E' || dir === 'W';
    if (sp === 'overpass-h' || sp === 'overpass-v') return true;   // highway one way, the road beneath the other (kept apart in the graph)
    if (sp === 'foothighway-h') return dir === 'N' || dir === 'S';
    if (sp === 'foothighway-v') return dir === 'E' || dir === 'W';
    return false;
  }
  function riverConnectsToward(cell, dir) {
    if (cell.kind === 'river') return true;
    if (cell.kind !== 'special') return false;
    const sp = cell.special;
    if (sp === 'bridge-h') return dir === 'N' || dir === 'S';
    if (sp === 'bridge-v') return dir === 'E' || dir === 'W';
    if (sp === 'railbridge-h') return dir === 'N' || dir === 'S';
    if (sp === 'railbridge-v') return dir === 'E' || dir === 'W';
    if (sp === 'footwater-h') return dir === 'N' || dir === 'S';
    if (sp === 'footwater-v') return dir === 'E' || dir === 'W';
    return false; // tunnels and level crossings never carry river
  }
  // Railroad: plain rail tiles open on every side; level crossings and
  // rail bridges carry the track along their own axis only. A train
  // station also "accepts" track on any side, so a line drawn up to a
  // 🚉 visibly runs into it — trains can only get on and off there.
  function railConnectsToward(cell, dir) {
    if (cell.kind === 'rail') return true;
    if (isTrainStation(cell)) return true;
    if (cell.kind !== 'special') return false;
    const sp = cell.special;
    if (sp === 'railcross-h' || sp === 'railbridge-h') return dir === 'E' || dir === 'W';
    if (sp === 'railcross-v' || sp === 'railbridge-v') return dir === 'N' || dir === 'S';
    if (sp === 'footrail-h') return dir === 'N' || dir === 'S';    // a footbridge over N-S track
    if (sp === 'footrail-v') return dir === 'E' || dir === 'W';
    return false;
  }
  function isRailCarrier(cell) { // a non-building tile that has track on it
    return cell.kind !== 'building' && ['N', 'S', 'E', 'W'].some(d => railConnectsToward(cell, d));
  }
  function isRoadCarrier(cell) { // a tile a road route can stand on
    return cell.kind === 'road' || cell.kind === 'highway' || (cell.kind === 'special' && ['N', 'S', 'E', 'W'].some(d => roadConnectsToward(cell, d)));
  }

  const OPPOSITE = { N: 'S', S: 'N', E: 'W', W: 'E' };

  function cellExit(r, c, dir, connectFn) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return false;
    return connectFn(grid[r][c], dir);
  }

  function roadNeighbors(r, c) {
    return {
      N: cellExit(r - 1, c, 'S', roadConnectsToward),
      S: cellExit(r + 1, c, 'N', roadConnectsToward),
      E: cellExit(r, c + 1, 'W', roadConnectsToward),
      W: cellExit(r, c - 1, 'E', roadConnectsToward)
    };
  }
  function railNeighbors(r, c) {
    return {
      N: cellExit(r - 1, c, 'S', railConnectsToward),
      S: cellExit(r + 1, c, 'N', railConnectsToward),
      E: cellExit(r, c + 1, 'W', railConnectsToward),
      W: cellExit(r, c - 1, 'E', railConnectsToward)
    };
  }
  function riverNeighbors(r, c) {
    return {
      N: cellExit(r - 1, c, 'S', riverConnectsToward),
      S: cellExit(r + 1, c, 'N', riverConnectsToward),
      E: cellExit(r, c + 1, 'W', riverConnectsToward),
      W: cellExit(r, c - 1, 'E', riverConnectsToward)
    };
  }

  const ROAD_COLOR = "#6b6f76";
  const LANE_COLOR = "#f2f2f2";
  const SIDEWALK_COLOR = "#b8b5ad";
  const RIVER_COLOR = "#5b9bd5";
  const ARM_W = CELL * 0.34 * 1.25;          // road width, 25% wider
  const SIDEWALK_EXTRA = CELL * 0.10;         // sidewalk band on each side
  const RIVER_ARM_W = CELL * 0.9 * 0.75;      // river width, 25% narrower

  // Rivers are drawn with curves instead of square corners:
  //  · a bend (two perpendicular arms) is a quarter-ring of constant
  //    width pivoting on the tile corner, like a railroad curve;
  //  · a dead end or a lone pond gets a round end;
  //  · where three or four arms meet, each open inside corner gets a
  //    small concave fillet so the banks flow into each other.
  // Wide water still fills its corner quadrants exactly as before, so
  // lakes and wide rivers stay solid, and their outer corners round off.
  function riverSame(rr, cc) {
    if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) return true;
    const n = grid[rr][cc];
    return n.kind === 'river' || isWaterBridge(n);
  }
  function drawRiverTile(art, r, c, on) {
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
    const h = RIVER_ARM_W / 2;
    const dirs = ['N', 'S', 'E', 'W'].filter(k => on[k]);
    const V = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
    const quad = (d1, d2) => { // is this corner quadrant solid water?
      if (!on[d1] || !on[d2]) return false;
      const [a1, b1] = V[d1], [a2, b2] = V[d2]; // [dx, dy]
      return riverSame(r + b1, c + a1) && riverSame(r + b2, c + a2) && riverSame(r + b1 + b2, c + a1 + a2);
    };
    // a hairline outline in the same colour hides anti-aliasing seams between pieces
    const water = attrs => art.appendChild(svgEl(attrs.d ? 'path' : attrs.r ? 'circle' : 'rect', Object.assign({ fill: RIVER_COLOR, stroke: RIVER_COLOR, 'stroke-width': 0.8 }, attrs)));
    const CORNERS = [['N', 'E'], ['E', 'S'], ['S', 'W'], ['W', 'N']];

    // solid corner quadrants (wide water)
    CORNERS.forEach(([d1, d2]) => {
      if (!quad(d1, d2)) return;
      water({ x: V[d1][0] + V[d2][0] > 0 ? cx : x0, y: V[d1][1] + V[d2][1] > 0 ? cy : y0, width: CELL / 2, height: CELL / 2 });
    });

    if (dirs.length === 0) { water({ cx, cy, r: h }); return; }

    if (dirs.length === 1) {
      const [dx, dy] = V[dirs[0]];
      water(dx ? { x: dx > 0 ? cx : x0, y: cy - h, width: CELL / 2, height: 2 * h }
               : { x: cx - h, y: dy > 0 ? cy : y0, width: 2 * h, height: CELL / 2 });
      water({ cx, cy, r: h });
      return;
    }

    if (dirs.length === 2 && !(on.N && on.S) && !(on.E && on.W)) {
      // bend: quarter ring around the tile corner between the two arms
      const px = on.E ? x0 + CELL : x0, py = on.S ? y0 + CELL : y0;
      const angOf = d => { const m = edgeMid(r, c, d); return Math.atan2(m.y - py, m.x - px); };
      let t0 = angOf(dirs[0]), t1 = angOf(dirs[1]);
      let dt = t1 - t0; while (dt > Math.PI) dt -= 2 * Math.PI; while (dt < -Math.PI) dt += 2 * Math.PI;
      const R0 = CELL / 2 - h, R1 = CELL / 2 + h, N = 18;
      const outer = [], inner = [];
      for (let i = 0; i <= N; i++) {
        const t = t0 + dt * i / N;
        outer.push([px + R1 * Math.cos(t), py + R1 * Math.sin(t)]);
        inner.push([px + R0 * Math.cos(t), py + R0 * Math.sin(t)]);
      }
      const pts = outer.concat(inner.reverse());
      water({ d: 'M' + pts.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L') + 'Z' });
      return;
    }

    // straight, T-junction or crossing: the usual centre square + arms
    water({ x: cx - h, y: cy - h, width: 2 * h, height: 2 * h });
    dirs.forEach(k => {
      const [dx, dy] = V[k];
      water(dx ? { x: dx > 0 ? cx : x0, y: cy - h, width: CELL / 2, height: 2 * h }
               : { x: cx - h, y: dy > 0 ? cy : y0, width: 2 * h, height: CELL / 2 });
    });
    // concave fillets in the open inside corners between neighbouring arms
    const f = 9;
    CORNERS.forEach(([d1, d2]) => {
      if (!on[d1] || !on[d2] || quad(d1, d2)) return;
      const sx = V[d1][0] + V[d2][0], sy = V[d1][1] + V[d2][1];
      const px = cx + sx * h, py = cy + sy * h;          // where the two banks meet
      const ax = px + sx * f, by = py + sy * f;
      const sweep = sx * sy > 0 ? 0 : 1;
      water({ d: `M${px} ${py}L${ax} ${py}A${f} ${f} 0 0 ${sweep} ${px} ${by}Z` });
    });
  }

  // ── Curved roads (bends, T-junctions, crossroads) ──
  // Built like a railroad junction: every pair of open edges gets its own
  // band — a straight strip for opposite edges, a quarter ring around the
  // tile corner for neighbouring ones (centre radius CELL/2, so it meets
  // each edge midpoint exactly like a straight arm). The sidewalk is the
  // same set of bands, only wider, drawn first. A bend becomes one smooth
  // curve; a junction gets rounded inside corners instead of square ones.
  function quarterRingD(px, py, d1, d2, r, c, rIn, rOut) { return ptsD(quarterRingPts(px, py, d1, d2, r, c, rIn, rOut)); }
  const ptsD = P => 'M' + P.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L') + 'Z';
  function quarterRingPts(px, py, d1, d2, r, c, rIn, rOut) {
    const m1 = edgeMid(r, c, d1), m2 = edgeMid(r, c, d2);
    const t0 = Math.atan2(m1.y - py, m1.x - px);
    let dt = Math.atan2(m2.y - py, m2.x - px) - t0;
    while (dt > Math.PI) dt -= 2 * Math.PI; while (dt < -Math.PI) dt += 2 * Math.PI;
    const N = 16, outer = [], inner = [];
    for (let i = 0; i <= N; i++) {
      const t = t0 + dt * i / N;
      outer.push([px + rOut * Math.cos(t), py + rOut * Math.sin(t)]);
      inner.push([px + Math.max(0, rIn) * Math.cos(t), py + Math.max(0, rIn) * Math.sin(t)]);
    }
    return outer.concat(inner.reverse());
  }
  const CURVE_PAIRS = [['N', 'E'], ['E', 'S'], ['S', 'W'], ['W', 'N']];
  function curveCorner(r, c, d1, d2) { // the tile corner a d1–d2 curve pivots on
    const ds = [d1, d2];
    return { x: (ds.includes('E') ? c + 1 : c) * CELL, y: (ds.includes('S') ? r + 1 : r) * CELL };
  }
  function drawCurvedBands(art, r, c, on, width, color) {
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2, h = width / 2;
    // all the pieces as one shape (each turned the same way round, so they add up): no seams between them, and no
    // outline to hide seams with, so the band is exactly as wide as a straight road's where it meets the next square
    const parts = [];
    if (on.N && on.S) parts.push([[cx - h, y0], [cx + h, y0], [cx + h, y0 + CELL], [cx - h, y0 + CELL]]);
    if (on.E && on.W) parts.push([[x0, cy - h], [x0 + CELL, cy - h], [x0 + CELL, cy + h], [x0, cy + h]]);
    CURVE_PAIRS.forEach(([d1, d2]) => {
      if (!on[d1] || !on[d2]) return;
      const p = curveCorner(r, c, d1, d2);
      parts.push(quarterRingPts(p.x, p.y, d1, d2, r, c, CELL / 2 - h, CELL / 2 + h));
    });
    if (!parts.length) return;
    const turn = P => { let a = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; }); return a < 0 ? P.slice().reverse() : P; };
    art.appendChild(svgEl('path', { d: parts.map(P => ptsD(turn(P))).join(''), fill: color, 'fill-rule': 'nonzero' }));
  }
  function isRoadBend(on) {
    const n = ['N', 'S', 'E', 'W'].filter(k => on[k]).length;
    return n === 2 && !(on.N && on.S) && !(on.E && on.W);
  }

  function drawCurvedRoad(art, r, c, on, armW, color, opts) {
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
    const n = ['N', 'S', 'E', 'W'].filter(k => on[k]).length;
    if (opts.sidewalk) drawCurvedBands(art, r, c, on, armW + SIDEWALK_EXTRA * 2, SIDEWALK_COLOR);
    drawCurvedBands(art, r, c, on, armW, color);

    // lane line: a bend gets a dashed centre line along its curve; a
    // junction leaves the middle unpainted, like a real intersection
    if (opts.laneLines && n === 2) {
      const [d1, d2] = CURVE_PAIRS.find(([a, b]) => on[a] && on[b]);
      const p = curveCorner(r, c, d1, d2), m1 = edgeMid(r, c, d1), m2 = edgeMid(r, c, d2);
      const R = CELL / 2;
      const sweep = ((m1.x - p.x) * (m2.y - p.y) - (m1.y - p.y) * (m2.x - p.x)) > 0 ? 1 : 0;
      art.appendChild(svgEl('path', { d: `M${m1.x} ${m1.y}A${R} ${R} 0 0 ${sweep} ${m2.x} ${m2.y}`,
        fill: 'none', stroke: LANE_COLOR, 'stroke-width': 2, 'stroke-dasharray': '5 5' }));
    }

    // zebra crossings at the mouth of each arm of a junction
    if (opts.crossings && n >= 3) {
      const stripeCount = 4, stripeGap = armW / (stripeCount * 2 - 1), inset = 3, depth = 4;
      ['N', 'S', 'E', 'W'].forEach(k => {
        if (!on[k]) return;
        for (let i = 0; i < stripeCount; i++) {
          const along = -armW / 2 + i * stripeGap * 2;
          art.appendChild(svgEl('rect', (k === 'N' || k === 'S')
            ? { x: cx + along, y: k === 'N' ? y0 + inset : y0 + CELL - inset - depth, width: stripeGap, height: depth, fill: '#ffffff' }
            : { y: cy + along, x: k === 'W' ? x0 + inset : x0 + CELL - inset - depth, height: stripeGap, width: depth, fill: '#ffffff' }));
        }
      });
    }
  }

  function drawArmSet(art, cx, cy, r, c, on, armW, color, opts) {
    opts = opts || {};
    const x0 = c * CELL, y0 = r * CELL;
    const dirs = [
      { key: 'N', on: on.N, x: cx - armW / 2, y: r * CELL, w: armW, h: CELL / 2 },
      { key: 'S', on: on.S, x: cx - armW / 2, y: cy, w: armW, h: CELL / 2 },
      { key: 'W', on: on.W, x: c * CELL, y: cy - armW / 2, w: CELL / 2, h: armW },
      { key: 'E', on: on.E, x: cx, y: cy - armW / 2, w: CELL / 2, h: armW }
    ];
    const connectedCount = ['N', 'S', 'E', 'W'].filter(k => on[k]).length;

    // Corner fill: for each diagonal corner of this tile, if the two
    // orthogonal neighbors forming that corner AND the diagonal
    // neighbor between them are all the same kind as this tile, the
    // three of them plus this tile all meet at that corner point —
    // fill this tile's quadrant there so no background peeks through.
    if (opts.cornerFillKind) {
      const kind = opts.cornerFillKind;
      const sameKind = (rr, cc) => {
        // Off the edge of the map entirely — there's no tile there to
        // disagree with, and since both orthogonal arms of this corner
        // are already flowing here (whether from a real neighbor or
        // an edge extension), the corner should fill in rather than
        // leave a hole right at the border.
        if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) return true;
        if (kind === 'river' && isWaterBridge(grid[rr][cc])) return true;
        return grid[rr][cc].kind === kind;
      };
      const corners = [
        { need: ['N', 'E'], orth: [[r - 1, c], [r, c + 1]], diag: [r - 1, c + 1], x: cx, y: r * CELL },
        { need: ['N', 'W'], orth: [[r - 1, c], [r, c - 1]], diag: [r - 1, c - 1], x: c * CELL, y: r * CELL },
        { need: ['S', 'E'], orth: [[r + 1, c], [r, c + 1]], diag: [r + 1, c + 1], x: cx, y: cy },
        { need: ['S', 'W'], orth: [[r + 1, c], [r, c - 1]], diag: [r + 1, c - 1], x: c * CELL, y: cy }
      ];
      corners.forEach(corner => {
        const [d1, d2] = corner.need;
        if (!on[d1] || !on[d2]) return;
        // Both direct orthogonal neighbors must be plain matching-kind
        // tiles, not a bridge/tunnel — a special tile has its own
        // distinct sidewalk/hill styling at that shared edge, so
        // filling this corner as if it were an ordinary road/river
        // meeting point produces a stray patch of sidewalk that
        // doesn't actually connect to anything real.
        if (!sameKind(corner.orth[0][0], corner.orth[0][1])) return;
        if (!sameKind(corner.orth[1][0], corner.orth[1][1])) return;
        if (!sameKind(corner.diag[0], corner.diag[1])) return;
        const fillRect = document.createElementNS(SVG_NS, "rect");
        fillRect.setAttribute("x", corner.x); fillRect.setAttribute("y", corner.y);
        fillRect.setAttribute("width", CELL / 2); fillRect.setAttribute("height", CELL / 2);
        fillRect.setAttribute("fill", opts.sidewalk ? SIDEWALK_COLOR : color);
        art.appendChild(fillRect);
      });
    }

    // bends and junctions on ordinary road tiles are drawn curved
    if (opts.curved && (isRoadBend(on) || connectedCount >= 3)) {
      drawCurvedRoad(art, r, c, on, armW, color, opts);
      return;
    }

    // sidewalk band underneath each connected arm (roads only)
    if (opts.sidewalk) {
      const sw = armW + SIDEWALK_EXTRA * 2;
      const swCenter = document.createElementNS(SVG_NS, "rect");
      swCenter.setAttribute("x", cx - sw / 2); swCenter.setAttribute("y", cy - sw / 2);
      swCenter.setAttribute("width", sw); swCenter.setAttribute("height", sw);
      swCenter.setAttribute("fill", SIDEWALK_COLOR);
      art.appendChild(swCenter);
      dirs.forEach(d => {
        if (!d.on) return;
        const swArm = document.createElementNS(SVG_NS, "rect");
        if (d.key === 'N' || d.key === 'S') {
          swArm.setAttribute("x", cx - sw / 2); swArm.setAttribute("width", sw);
          swArm.setAttribute("y", d.y); swArm.setAttribute("height", d.h);
        } else {
          swArm.setAttribute("y", cy - sw / 2); swArm.setAttribute("height", sw);
          swArm.setAttribute("x", d.x); swArm.setAttribute("width", d.w);
        }
        swArm.setAttribute("fill", SIDEWALK_COLOR);
        art.appendChild(swArm);
      });
    }

    const center = document.createElementNS(SVG_NS, "rect");
    center.setAttribute("x", cx - armW / 2); center.setAttribute("y", cy - armW / 2);
    center.setAttribute("width", armW); center.setAttribute("height", armW);
    center.setAttribute("fill", color);
    art.appendChild(center);

    dirs.forEach(d => {
      if (!d.on) return;
      const arm = document.createElementNS(SVG_NS, "rect");
      arm.setAttribute("x", d.x); arm.setAttribute("y", d.y);
      arm.setAttribute("width", d.w); arm.setAttribute("height", d.h);
      arm.setAttribute("fill", color);
      art.appendChild(arm);
    });

    // Lane lines are drawn in a SEPARATE pass, after every arm rect
    // for this tile has already been placed. Drawing them interleaved
    // with the arms (one direction's line right after its own arm)
    // let a later direction's arm rect render on top of and clip an
    // earlier direction's line wherever they met near the center —
    // visible as broken/missing centerlines on corners and
    // T-junctions. Doing all arms first, then all lines, guarantees
    // every line renders above every arm regardless of direction order.
    if (opts.laneLines) {
      dirs.forEach(d => {
        if (!d.on) return;
        const line = document.createElementNS(SVG_NS, "line");
        if (d.key === 'N') { line.setAttribute("x1", cx); line.setAttribute("x2", cx); line.setAttribute("y1", r * CELL); line.setAttribute("y2", cy); }
        if (d.key === 'S') { line.setAttribute("x1", cx); line.setAttribute("x2", cx); line.setAttribute("y1", cy); line.setAttribute("y2", (r + 1) * CELL); }
        if (d.key === 'W') { line.setAttribute("y1", cy); line.setAttribute("y2", cy); line.setAttribute("x1", c * CELL); line.setAttribute("x2", cx); }
        if (d.key === 'E') { line.setAttribute("y1", cy); line.setAttribute("y2", cy); line.setAttribute("x1", cx); line.setAttribute("x2", (c + 1) * CELL); }
        line.setAttribute("stroke", LANE_COLOR);
        line.setAttribute("stroke-width", "2");
        line.setAttribute("stroke-dasharray", "5 5");
        art.appendChild(line);
      });
    }

    // pedestrian crossings at T-junctions and crossroads (3+ connections)
    if (opts.crossings) {
      const connectedCount = ['N', 'S', 'E', 'W'].filter(k => on[k]).length;
      if (connectedCount >= 3) {
        dirs.forEach(d => {
          if (!d.on) return;
          const stripeCount = 4;
          const stripeGap = armW / (stripeCount * 2 - 1);
          for (let i = 0; i < stripeCount; i++) {
            const stripe = document.createElementNS(SVG_NS, "rect");
            if (d.key === 'N' || d.key === 'S') {
              const yPos = d.key === 'N' ? cy - armW / 2 - 6 : cy + armW / 2 + 6 - 4;
              stripe.setAttribute("x", cx - armW / 2 + i * stripeGap * 2);
              stripe.setAttribute("y", yPos);
              stripe.setAttribute("width", stripeGap);
              stripe.setAttribute("height", 4);
            } else {
              const xPos = d.key === 'W' ? cx - armW / 2 - 6 : cx + armW / 2 + 6 - 4;
              stripe.setAttribute("y", cy - armW / 2 + i * stripeGap * 2);
              stripe.setAttribute("x", xPos);
              stripe.setAttribute("height", stripeGap);
              stripe.setAttribute("width", 4);
            }
            stripe.setAttribute("fill", "#ffffff");
            art.appendChild(stripe);
          }
        });
      }
    }

    if (!on.N && !on.S && !on.E && !on.W) {
      if (opts.sidewalk) {
        const swDot = document.createElementNS(SVG_NS, "circle");
        swDot.setAttribute("cx", cx); swDot.setAttribute("cy", cy);
        swDot.setAttribute("r", armW / 2 + SIDEWALK_EXTRA);
        swDot.setAttribute("fill", SIDEWALK_COLOR);
        art.appendChild(swDot);
      }
      const dot = document.createElementNS(SVG_NS, "circle");
      dot.setAttribute("cx", cx); dot.setAttribute("cy", cy);
      dot.setAttribute("r", armW / 2);
      dot.setAttribute("fill", color);
      art.appendChild(dot);
    }
  }

  // ── Railroad art ──
  const BALLAST_COLOR = "#b3a896";
  const TIE_COLOR = "#7a5534";
  const RAIL_COLOR = "#4f545b";
  const BALLAST_W = CELL * 0.26;   // track kept narrow so trains look in scale with the cars
  const RAIL_GAUGE = CELL * 0.12;   // distance between the two rails
  const TIE_LEN = CELL * 0.22;
  const TIE_W = 2.4;
  const TIE_SPACING = CELL / 8;

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  }
  function polyD(pts) { return pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' '); }

  // Each track is a centerline polyline. All ballast is drawn first,
  // then every tie, then every rail, so where tracks meet (junctions,
  // crossings) the rails always sit on top of the ties and gravel.
  // opts.ballast=false for tracks on a bridge deck; opts.railExtend
  // pushes the rails a little past the last point so arms meeting at
  // the tile centre join up without a gap.
  function drawTracks(art, tracks) {
    const normalAt = (pts, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      return { x: -dy / len, y: dx / len, tx: dx / len, ty: dy / len };
    };
    tracks.forEach(t => {
      if (t.ballast === false) return;
      art.appendChild(svgEl('path', { d: polyD(t.pts), fill: 'none', stroke: BALLAST_COLOR, 'stroke-width': BALLAST_W, 'stroke-linecap': 'butt', 'stroke-linejoin': 'round' }));
    });
    tracks.forEach(t => {
      // arc length along the polyline, then ties evenly spaced along it
      const cum = [0];
      for (let i = 1; i < t.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(t.pts[i].x - t.pts[i - 1].x, t.pts[i].y - t.pts[i - 1].y));
      const L = cum[cum.length - 1];
      const n = Math.max(1, Math.round(L / TIE_SPACING));
      for (let k = 0; k < n; k++) {
        const s = (k + 0.5) * L / n;
        let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
        const f = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
        const p = { x: t.pts[i - 1].x + (t.pts[i].x - t.pts[i - 1].x) * f, y: t.pts[i - 1].y + (t.pts[i].y - t.pts[i - 1].y) * f };
        const dx = t.pts[i].x - t.pts[i - 1].x, dy = t.pts[i].y - t.pts[i - 1].y, len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        art.appendChild(svgEl('line', { x1: p.x - nx * TIE_LEN / 2, y1: p.y - ny * TIE_LEN / 2, x2: p.x + nx * TIE_LEN / 2, y2: p.y + ny * TIE_LEN / 2, stroke: TIE_COLOR, 'stroke-width': TIE_W }));
      }
    });
    tracks.forEach(t => {
      const pts = t.pts.slice();
      if (t.railExtend) {
        const n = normalAt(pts, pts.length - 1), last = pts[pts.length - 1];
        pts.push({ x: last.x + n.tx * t.railExtend, y: last.y + n.ty * t.railExtend });
      }
      [-1, 1].forEach(side => {
        const off = pts.map((p, i) => { const n = normalAt(pts, i); return { x: p.x + n.x * side * RAIL_GAUGE / 2, y: p.y + n.y * side * RAIL_GAUGE / 2 }; });
        art.appendChild(svgEl('path', { d: polyD(off), fill: 'none', stroke: RAIL_COLOR, 'stroke-width': 1.7, 'stroke-linecap': 'butt' }));
      });
    });
  }

  function edgeMid(r, c, dir) {
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
    return { N: { x: cx, y: y0 }, S: { x: cx, y: y0 + CELL }, W: { x: x0, y: cy }, E: { x: x0 + CELL, y: cy } }[dir];
  }

  // Quarter-circle centreline joining two perpendicular edges of a
  // tile, pivoting on the tile corner between them (radius CELL/2, so
  // it meets each edge exactly at its midpoint, like a straight arm).
  function railCurvePts(r, c, d1, d2) {
    const a = edgeMid(r, c, d1), b = edgeMid(r, c, d2);
    const px = (d1 === 'E' || d2 === 'E' ? c + 1 : c) * CELL, py = (d1 === 'S' || d2 === 'S' ? r + 1 : r) * CELL;
    const R = CELL / 2;
    const a0 = Math.atan2(a.y - py, a.x - px), a1 = Math.atan2(b.y - py, b.x - px);
    let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const pts = [];
    for (let i = 0; i <= 16; i++) { const th = a0 + d * i / 16; pts.push({ x: px + R * Math.cos(th), y: py + R * Math.sin(th) }); }
    return pts;
  }

  function drawRailTile(art, r, c, on) {
    const cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
    const dirs = ['N', 'S', 'E', 'W'].filter(k => on[k]);

    if (dirs.length >= 2) {
      // Every pair of open edges gets its own continuous piece of
      // track: a straight line for opposite edges, a quarter-circle
      // curve for neighbouring ones. So a bend is one curve, a
      // T-junction is a straight plus two curves branching off it, and
      // a four-way junction is a diamond crossing plus four curves —
      // a train can run from any arm to any other without the rails
      // ever breaking or turning a sharp corner.
      const tracks = [];
      if (on.N && on.S) tracks.push({ pts: [edgeMid(r, c, 'N'), edgeMid(r, c, 'S')] });
      if (on.E && on.W) tracks.push({ pts: [edgeMid(r, c, 'W'), edgeMid(r, c, 'E')] });
      [['N', 'E'], ['E', 'S'], ['S', 'W'], ['W', 'N']].forEach(([d1, d2]) => {
        if (on[d1] && on[d2]) tracks.push({ pts: railCurvePts(r, c, d1, d2) });
      });
      drawTracks(art, tracks);
      return;
    }

    if (dirs.length === 0) {
      // lone tile: a short piece of track with buffer stops at both ends
      drawTracks(art, [{ pts: [{ x: cx - CELL * 0.3, y: cy }, { x: cx + CELL * 0.3, y: cy }] }]);
      [-1, 1].forEach(s => art.appendChild(svgEl('rect', { x: cx + s * CELL * 0.3 - (s > 0 ? 4 : 0), y: cy - TIE_LEN / 2, width: 4, height: TIE_LEN, fill: '#c0392b', rx: 1 })));
      return;
    }

    // dead end: one arm from the open edge to the centre
    drawTracks(art, dirs.map(k => ({ pts: [edgeMid(r, c, k), { x: cx, y: cy }] })));
    {
      // dead end: a red buffer stop across the end of the line
      const k = dirs[0], vertical = k === 'N' || k === 'S';
      art.appendChild(svgEl('rect', vertical
        ? { x: cx - TIE_LEN / 2, y: cy - 2, width: TIE_LEN, height: 4, fill: '#c0392b', rx: 1 }
        : { x: cx - 2, y: cy - TIE_LEN / 2, width: 4, height: TIE_LEN, fill: '#c0392b', rx: 1 }));
    }
  }

  const DOCK_COLOR = "#8b5e34";
  const DOCK_PLANK_COLOR = "#6b4423";

  // Draws a brown dock/pier over the side(s) of a water tile that
  // touch a ferry terminal, in place of the grass gap that would
  // otherwise show there. Drawn BEFORE the water arms (drawArmSet),
  // so any real flowing water on top still reads as water — the dock
  // only ends up visible in the true "bank" area next to the
  // terminal, plus a bit further in if there's no other water arm to
  // cover it, so a terminal on a small pond shows more dock and a
  // terminal beside a flowing river shows just enough to kill the
  // green border.
  // Is local point (x, y) inside this river tile's water? Mirrors the
  // shapes drawRiverTile draws (ignoring its tiny corner fillets).
  function riverWaterAt(r, c, on, x, y) {
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
    const h = RIVER_ARM_W / 2;
    const dirs = ['N', 'S', 'E', 'W'].filter(k => on[k]);
    const V = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
    // solid quadrants
    for (const [d1, d2] of [['N', 'E'], ['E', 'S'], ['S', 'W'], ['W', 'N']]) {
      if (!on[d1] || !on[d2]) continue;
      const [a1, b1] = V[d1], [a2, b2] = V[d2];
      if (!(riverSame(r + b1, c + a1) && riverSame(r + b2, c + a2) && riverSame(r + b1 + b2, c + a1 + a2))) continue;
      const qx = a1 + a2 > 0 ? cx : x0, qy = b1 + b2 > 0 ? cy : y0;
      if (x >= qx && x <= qx + CELL / 2 && y >= qy && y <= qy + CELL / 2) return true;
    }
    const inArm = k => {
      const [dx, dy] = V[k];
      return dx ? (Math.abs(y - cy) <= h && (dx > 0 ? x >= cx : x <= cx))
                : (Math.abs(x - cx) <= h && (dy > 0 ? y >= cy : y <= cy));
    };
    if (dirs.length === 0) return Math.hypot(x - cx, y - cy) <= h;
    if (dirs.length === 1) return inArm(dirs[0]) || Math.hypot(x - cx, y - cy) <= h;
    if (dirs.length === 2 && !(on.N && on.S) && !(on.E && on.W)) {
      const px = on.E ? x0 + CELL : x0, py = on.S ? y0 + CELL : y0;
      const d = Math.hypot(x - px, y - py);
      return d >= CELL / 2 - h && d <= CELL / 2 + h;
    }
    return (Math.abs(x - cx) <= h && Math.abs(y - cy) <= h) || dirs.some(inArm);
  }

  // Ferry docks: a wooden pier that starts at the terminal's edge and
  // runs out over the water. It is drawn on top of the river so it
  // visibly reaches into it, and it is as long as it needs to be — it
  // walks inward along the tile's centre line until it meets the water
  // (which may be further away at a bend or a rounded river end) and
  // then carries on a little way into it.
  const PIER_W = CELL * 0.42;
  function drawFerryDocks(art, r, c, on) {
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
    ['N', 'S', 'E', 'W'].forEach(dir => {
      const [dr, dc] = DIRVEC[dir];
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;
      if (!isFerryTerminal(grid[nr][nc])) return;

      // walk in from the terminal's edge until we're over water
      const along = t => ({
        N: [cx, y0 + t], S: [cx, y0 + CELL - t], W: [x0 + t, cy], E: [x0 + CELL - t, cy]
      })[dir];
      let bank = CELL / 2;
      for (let t = 0; t <= CELL; t += 1) {
        const [px, py] = along(t);
        if (riverWaterAt(r, c, on, px, py)) { bank = t; break; }
      }
      const depth = Math.min(CELL - 4, Math.max(CELL * 0.3, bank + CELL * 0.22));

      const g = svgEl('g', {});
      const vertical = dir === 'N' || dir === 'S';
      const rect = vertical
        ? { x: cx - PIER_W / 2, y: dir === 'N' ? y0 : y0 + CELL - depth, width: PIER_W, height: depth }
        : { x: dir === 'W' ? x0 : x0 + CELL - depth, y: cy - PIER_W / 2, width: depth, height: PIER_W };
      g.appendChild(svgEl('rect', Object.assign({ fill: DOCK_COLOR, stroke: DOCK_PLANK_COLOR, 'stroke-width': 1 }, rect)));
      // planks across the pier
      const planks = Math.max(3, Math.round(depth / 7));
      for (let i = 1; i < planks; i++) {
        const t = depth * i / planks;
        const [px, py] = along(t);
        g.appendChild(svgEl('line', vertical
          ? { x1: cx - PIER_W / 2 + 1, x2: cx + PIER_W / 2 - 1, y1: py, y2: py, stroke: DOCK_PLANK_COLOR, 'stroke-width': 1.2 }
          : { y1: cy - PIER_W / 2 + 1, y2: cy + PIER_W / 2 - 1, x1: px, x2: px, stroke: DOCK_PLANK_COLOR, 'stroke-width': 1.2 }));
      }
      art.appendChild(g);
    });
  }

  function drawRoadTile(r, c) {
    const art = cellRoadArt(r, c);
    art.innerHTML = "";
    const cell = grid[r][c];
    const cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;

    if (cell.kind === 'special') { drawSpecialTile(art, r, c, cell.special); return; }

    if (cell.kind === 'road') {
      const on = roadNeighbors(r, c);
      extendStraightToGridEdge(r, c, on);
      drawBuildingSidewalks(art, r, c, on);
      drawArmSet(art, cx, cy, r, c, on, ARM_W, ROAD_COLOR, { sidewalk: true, laneLines: true, crossings: true, cornerFillKind: 'road', curved: true });
      drawRampFlare(art, r, c, on);
      return;
    }

    if (cell.kind === 'highway') {
      const on = roadNeighbors(r, c);
      extendStraightToGridEdge(r, c, on);
      drawHighwayTile(art, r, c, on);
      return;
    }

    if (cell.kind === 'building') { drawAlleys(art, r, c); if (isAirport(cell)) { const p = airportPadSpot(r, c); drawHelipad(art, p.x, p.y, AIRPAD_R); } return; }

    if (cell.kind === 'rail') {
      const on = railNeighbors(r, c);
      extendStraightToGridEdge(r, c, on);
      drawRailTile(art, r, c, on);
      return;
    }

    if (cell.kind === 'river') {
      const on = riverNeighbors(r, c);
      extendWaterToGridEdges(r, c, on);
      drawRiverTile(art, r, c, on);
      drawFerryDocks(art, r, c, on); // on top of the water
      return;
    }
  }

  // ── Highway: darker blacktop, two lanes each way with a concrete barrier
  // down the middle, solid edge lines and no sidewalk. Bends and junctions
  // use the same rounded bands as ordinary roads; a junction (an
  // interchange) is left as plain blacktop.
  // four lanes about as wide as an ordinary road's (ARM_W / 2 each), plus the barrier
  const HW_W = 4 * (ARM_W / 2) + 3, HW_COLOR = '#45484e', HW_BARRIER = '#d9d4c7', HW_MARK = '#ededed', HW_DASH = '#f2c230';
  function drawHighwayTile(art, r, c, on) {
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2, h = HW_W / 2;
    const arms = ['N', 'S', 'E', 'W'].filter(d => on[d]), n = arms.length;
    const marks = [[0, 'barrier'], [-HW_W / 4, 'dash'], [HW_W / 4, 'dash'], [-(h - 1.6), 'edge'], [h - 1.6, 'edge']];
    const style = k => k === 'barrier' ? [{ stroke: '#7d7a70', 'stroke-width': 3.2 }, { stroke: HW_BARRIER, 'stroke-width': 2.2 }]
      : k === 'dash' ? [{ stroke: HW_DASH, 'stroke-width': 2, 'stroke-dasharray': '15 15' }] : [{ stroke: HW_MARK, 'stroke-width': 1 }];
    const line = (x1, y1, x2, y2, k) => style(k).forEach(a => art.appendChild(svgEl('line', Object.assign({ x1, y1, x2, y2, fill: 'none' }, a))));
    if (n === 0) { art.appendChild(svgEl('rect', { x: cx - h, y: cy - h, width: HW_W, height: HW_W, rx: 4, fill: HW_COLOR })); return; }
    if (n === 1) {                                  // a dead end: half a strip with a round end
      const d = arms[0], [dr, dc] = DIRVEC[d], m = edgeMid(r, c, d);
      art.appendChild(svgEl('rect', dr ? { x: cx - h, y: Math.min(cy, m.y), width: HW_W, height: CELL / 2 } : { x: Math.min(cx, m.x), y: cy - h, width: CELL / 2, height: HW_W }, { }));
      art.lastChild.setAttribute('fill', HW_COLOR);
      art.appendChild(svgEl('circle', { cx, cy, r: h, fill: HW_COLOR }));
      line(m.x, m.y, cx + dc * 2, cy + dr * 2, 'barrier');
      return;
    }
    drawCurvedBands(art, r, c, on, HW_W, HW_COLOR);
    if (n >= 3) { drawHighwayJunctionMarks(art, r, c, on); return; }
    if (on.N && on.S) { marks.forEach(([o, k]) => line(cx + o, y0, cx + o, y0 + CELL, k)); return; }
    if (on.E && on.W) { marks.forEach(([o, k]) => line(x0, cy + o, x0 + CELL, cy + o, k)); return; }
    // a bend: the same marks as arcs round the tile corner
    const [d1, d2] = CURVE_PAIRS.find(([a, b]) => on[a] && on[b]);
    const p = curveCorner(r, c, d1, d2), m1 = edgeMid(r, c, d1), m2 = edgeMid(r, c, d2);
    const u1 = { x: (m1.x - p.x) / (CELL / 2), y: (m1.y - p.y) / (CELL / 2) }, u2 = { x: (m2.x - p.x) / (CELL / 2), y: (m2.y - p.y) / (CELL / 2) };
    const sweep = (u1.x * u2.y - u1.y * u2.x) > 0 ? 1 : 0;
    marks.forEach(([o, k]) => {
      const rad = CELL / 2 + o;
      style(k).forEach(a => art.appendChild(svgEl('path', Object.assign({
        d: `M${p.x + u1.x * rad} ${p.y + u1.y * rad}A${rad} ${rad} 0 0 ${sweep} ${p.x + u2.x * rad} ${p.y + u2.y * rad}`, fill: 'none' }, a))));
    });
  }

  // A road meeting a highway: the last square of the road opens out like the
  // mouth of a ramp — the lane going onto the highway curving one way, the lane
  // coming off it the other — with a hatched island between them, so the road
  // runs smoothly into the interchange. Drawn as if the highway were to the
  // south, then turned.
  const RAMP_W = 24;                                                      // half the mouth's width, at the highway
  function meetsHighway(r, c, d) {
    const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1];
    if (!inGrid(nr, nc)) return false;
    const n = grid[nr][nc];
    return n.kind === 'highway' || (isOverpass(n) && overpassJoin(nr, nc));
  }
  // the side of road square (r, c) its ramp mouth opens on to the highway, or null
  function rampFlareDir(r, c, on) {
    if (!inGrid(r, c) || grid[r][c].kind !== 'road') return null;
    on = on || roadNeighbors(r, c);
    const arms = ['N', 'S', 'E', 'W'].filter(d => on[d]);
    if (arms.length !== 2 || on[OPPOSITE[arms[0]]] !== true) return null;
    const d = arms.find(k => meetsHighway(r, c, k));
    return !d || meetsHighway(r, c, OPPOSITE[d]) ? null : d;
  }
  // how far the middle of a lane in the mouth lies from the road's centre line, `e` short of the
  // highway's edge: halfway between the hatched island and the mouth's edge (as drawRampFlare draws them)
  const RAMP_BELL = (() => {
    const a = ARM_W / 2, P = [[a, 18], [a, 38], [RAMP_W - 2, 46], [RAMP_W, 60]], out = [];
    for (let k = 0; k <= 40; k++) { const t = k / 40, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      out.push([w.reduce((s, b, i) => s + b * P[i][1], 0), w.reduce((s, b, i) => s + b * P[i][0], 0)]); }
    return out;                                                          // [y from the far edge, half-width]
  })();
  function rampLaneAt(e) {
    const y = CELL - e;
    if (y <= 18) return ARM_W / 4;
    let half = RAMP_W;
    for (let k = 1; k < RAMP_BELL.length; k++) if (RAMP_BELL[k][0] >= y) { const [y0, x0] = RAMP_BELL[k - 1], [y1, x1] = RAMP_BELL[k]; half = x0 + (x1 - x0) * (y - y0) / ((y1 - y0) || 1); break; }
    const island = y <= 34 ? 0 : 6.5 * (y - 34) / (CELL - 34);
    return (island + half) / 2;
  }
  function drawRampFlare(art, r, c, on) {
    const d = rampFlareDir(r, c, on);
    if (!d) return;
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2, a = ARM_W / 2, sw = SIDEWALK_EXTRA;
    const turn = { S: 0, W: 90, N: 180, E: 270 }[d];
    const g = svgEl('g', turn ? { transform: `rotate(${turn} ${cx} ${cy})` } : {});
    const bell = (e, w) => `M${cx - a - e} ${y0 + 18} C${cx - a - e} ${y0 + 38} ${cx - w + 2} ${y0 + 46} ${cx - w} ${y0 + CELL} L${cx + w} ${y0 + CELL} C${cx + w - 2} ${y0 + 46} ${cx + a + e} ${y0 + 38} ${cx + a + e} ${y0 + 18} Z`;
    g.appendChild(svgEl('path', { d: bell(sw, RAMP_W + sw), fill: SIDEWALK_COLOR }));
    g.appendChild(svgEl('path', { d: bell(0, RAMP_W), fill: ROAD_COLOR }));
    // the hatched island between the lane on and the lane off
    const ax = cx, ay = y0 + 34, bw = 6.5;
    g.appendChild(svgEl('path', { d: `M${ax} ${ay} L${cx - bw} ${y0 + CELL} L${cx + bw} ${y0 + CELL} Z`, fill: ROAD_COLOR, stroke: '#f7f6f2', 'stroke-width': 1.2 }));
    [0.45, 0.7, 0.92].forEach(f => {                                     // chevrons
      const y = ay + (CELL - 34) * f, w = bw * f;
      g.appendChild(svgEl('path', { d: `M${cx - w} ${y} L${cx} ${y - 3} L${cx + w} ${y}`, fill: 'none', stroke: '#f7f6f2', 'stroke-width': 1 }));
    });
    // arrows: on to the highway (the lane on the right going down), and off it
    const arrow = (x, y, down) => g.appendChild(svgEl('path', { d: down
      ? `M${x} ${y - 5} L${x} ${y + 2} M${x - 2.2} ${y - 0.4} L${x} ${y + 2.6} L${x + 2.2} ${y - 0.4}`
      : `M${x} ${y + 5} L${x} ${y - 2} M${x - 2.2} ${y + 0.4} L${x} ${y - 2.6} L${x + 2.2} ${y + 0.4}`, fill: 'none', stroke: '#f7f6f2', 'stroke-width': 1.3, 'stroke-linecap': 'round' }));
    arrow(cx - a / 2 - 1, y0 + 28, true);
    arrow(cx + a / 2 + 1, y0 + 28, false);
    art.appendChild(g);
  }

  // A junction on the highway (an interchange with a road, or highways meeting):
  // where the highway runs straight through, its marks carry on across — the
  // lane dashes, the edge lines (open where a road comes in) and the barrier
  // (open for traffic turning across) — and every road coming in gets a stop
  // line across its lane at the highway's edge. Drawn E–W, turned for N–S.
  function drawHighwayJunctionMarks(art, r, c, on) {
    const isHw = (nr, nc, d) => {
      if (!inGrid(nr, nc)) return false;
      const n = grid[nr][nc];
      return n.kind === 'highway' || (isOverpass(n) && (overpassJoin(nr, nc) || overpassHighwayDir(n, OPPOSITE[d])));
    };
    const hwy = d => {
      if (!on[d]) return false;
      const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1];
      if (inGrid(nr, nc)) return isHw(nr, nc, d);
      const o = OPPOSITE[d];                                        // off the map: it runs on as it comes in
      return isHw(r + DIRVEC[o][0], c + DIRVEC[o][1], o);
    };
    const ew = hwy('E') && hwy('W'), ns = !ew && hwy('N') && hwy('S');
    const x0 = c * CELL, cx = x0 + CELL / 2, cy = r * CELL + CELL / 2, h = HW_W / 2, a = ARM_W / 2;
    const g = svgEl('g', ns ? { transform: `rotate(90 ${cx} ${cy})` } : {});
    const STY = { barrier: [{ stroke: '#7d7a70', 'stroke-width': 3.2 }, { stroke: HW_BARRIER, 'stroke-width': 2.2 }],
      dash: [{ stroke: HW_DASH, 'stroke-width': 2, 'stroke-dasharray': '15 15' }], edge: [{ stroke: HW_MARK, 'stroke-width': 1 }] };
    const L = (x1, y1, x2, y2, k) => STY[k].forEach(s => g.appendChild(svgEl('line', Object.assign({ x1, y1, x2, y2, fill: 'none' }, s))));
    const bar = (x1, y1, x2, y2) => g.appendChild(svgEl('line', { x1, y1, x2, y2, stroke: '#f7f6f2', 'stroke-width': 2.4 }));
    if (ew || ns) {
      // drawn E–W; turned 90° for N–S, where the drawing's north side is the real east
      const real = ns ? { N: 'E', S: 'W' } : { N: 'N', S: 'S' };
      const gapN = on[real.N], gapS = on[real.S], gap = gapN || gapS;
      const roadAt = d => { const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1]; return inGrid(nr, nc) && grid[nr][nc].kind !== 'highway' && !isOverpass(grid[nr][nc]); };
      const wN = roadAt(real.N) ? RAMP_W : a, wS = roadAt(real.S) ? RAMP_W : a, wB = Math.max(gapN ? wN : 0, gapS ? wS : 0);
      const parts = (y, open, k, w) => open ? [[x0, cx - w], [cx + w, x0 + CELL]].forEach(([p, q]) => L(p, y, q, y, k)) : L(x0, y, x0 + CELL, y, k);
      [-h / 2, h / 2].forEach(o => L(x0, cy + o, x0 + CELL, cy + o, 'dash'));
      parts(cy - (h - 1.6), gapN, 'edge', wN);
      parts(cy + (h - 1.6), gapS, 'edge', wS);
      parts(cy, gap, 'barrier', a);
      // stop lines across the lane coming in (on its right), at the highway's edge
      if (gapN) bar(cx - wN + 2, cy - h - 1.4, cx - (wN > a ? 8 : 1), cy - h - 1.4);
      if (gapS) bar(cx + (wS > a ? 8 : 1), cy + h + 1.4, cx + wS - 2, cy + h + 1.4);
    } else {
      // highways meeting at a bend or a T, with no straight run: a stop line on every arm
      ['N', 'S', 'E', 'W'].forEach(d => {
        if (!on[d]) return;
        const [dr, dc] = DIRVEC[d], e = h + 1.4;
        const ux = dr, uy = -dc;                                    // to the right of traffic coming in from that side
        const px = cx + dc * e, py = cy + dr * e, w = (hwy(d) ? h : a) - 1.5;
        bar(px + ux, py + uy, px + ux * w, py + uy * w);
      });
    }
    art.appendChild(g);
  }

  // the highway deck of an overpass, drawn E-W (callers turn it for '-v')
  function drawOverpassDeck(g, r, c, withShadow) {
    const x0 = c * CELL, cy = r * CELL + CELL / 2, h = HW_W / 2 + 1.6;
    if (withShadow) g.appendChild(svgEl('rect', { x: x0, y: cy - h + 3.5, width: CELL, height: 2 * h, fill: 'rgba(0,0,0,0.25)' }));
    g.appendChild(svgEl('rect', { x: x0, y: cy - h, width: CELL, height: 2 * h, fill: '#8f8b80' }));          // the deck's concrete edges
    drawHighwayTile(g, r, c, { N: false, S: false, E: true, W: true });
    [-1, 1].forEach(sd => g.appendChild(svgEl('line', { x1: x0, x2: x0 + CELL, y1: cy + sd * (h - 0.6), y2: cy + sd * (h - 0.6), stroke: '#5f5b52', 'stroke-width': 1.2 }))); // parapets
  }

  // ── Alleys: where two places stand side by side, a strip of sidewalk runs
  // along the edge they share, so people can walk between them.
  const ALLEY_HALF = 4.5;
  // five parking spaces, STALL_W wide and 16 deep, along the edge `side` of
  // square (r, c), going into that square
  function drawStalls(art, r, c, side) {
    const [dr, dc] = DIRVEC[side], ctr = cellCenter(r, c), n = { x: -dc, y: -dr }, u = { x: -n.y, y: n.x };
    const M = { x: ctr.x - n.x * CELL / 2, y: ctr.y - n.y * CELL / 2 }, D = 16;
    const corner = (a, b) => ({ x: M.x + u.x * a + n.x * b, y: M.y + u.y * a + n.y * b });
    const p0 = corner(-CELL / 2, 0), p1 = corner(CELL / 2, D);
    art.appendChild(svgEl('rect', { x: Math.min(p0.x, p1.x), y: Math.min(p0.y, p1.y), width: Math.abs(p1.x - p0.x), height: Math.abs(p1.y - p0.y), fill: SIDEWALK_COLOR }));
    for (let i = 0; i <= STALLS; i++) {
      const a = -CELL / 2 + i * STALL_W, q0 = corner(a, 1), q1 = corner(a, D - 1);
      art.appendChild(svgEl('line', { x1: q0.x, y1: q0.y, x2: q1.x, y2: q1.y, stroke: '#f7f6f2', 'stroke-width': 1.6 }));
    }
  }
  // The sides of place (r, c) that have parking spaces in front, as drawAlleys
  // draws them: { N: depth, … } — the depth (in map units) the spaces reach
  // into the square from that edge. Stalls along every road the place faces
  // (unless it has a lot next door, or is a place with no car parking), and a
  // home's driveway.
  function parkingSides(r, c) {
    const out = {}, cell = grid[r] && grid[r][c];
    if (!cell || cell.kind !== 'building') return out;
    const sym = cell.symbol;
    const faces = d => {
      const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1];
      if (!inGrid(nr, nc)) return false;
      const n = grid[nr][nc];
      return n.kind === 'road' || (n.kind === 'special' && roadConnectsToward(n, OPPOSITE[d]));
    };
    const stalls = !NO_CAR_PLACES.has(sym) && !NO_FRONT_PARKING.has(sym) && !['N', 'S', 'E', 'W'].some(d => lotAt(r + DIRVEC[d][0], c + DIRVEC[d][1]));
    ['N', 'S', 'E', 'W'].forEach(d => { if ((stalls || HOMES.has(sym)) && faces(d)) out[d] = 16; });
    return out;
  }
  // a home's driveway: bays `slots` of the five, along edge `side`
  function drawDriveway(art, r, c, side, slots) {
    const [dr, dc] = DIRVEC[side], ctr = cellCenter(r, c), n = { x: -dc, y: -dr }, u = { x: -n.y, y: n.x };
    const M = { x: ctr.x - n.x * CELL / 2, y: ctr.y - n.y * CELL / 2 }, D = 16;
    const corner = (a, b) => ({ x: M.x + u.x * a + n.x * b, y: M.y + u.y * a + n.y * b });
    const a0 = -CELL / 2 + slots[0] * STALL_W, a1 = -CELL / 2 + (slots[slots.length - 1] + 1) * STALL_W;
    const p0 = corner(a0, 0), p1 = corner(a1, D);
    art.appendChild(svgEl('rect', { x: Math.min(p0.x, p1.x), y: Math.min(p0.y, p1.y), width: Math.abs(p1.x - p0.x), height: Math.abs(p1.y - p0.y), fill: SIDEWALK_COLOR }));
    for (let k = 1; k < slots.length; k++) {
      const q0 = corner(a0 + k * STALL_W, 2), q1 = corner(a0 + k * STALL_W, D - 2);
      art.appendChild(svgEl('line', { x1: q0.x, y1: q0.y, x2: q1.x, y2: q1.y, stroke: '#f7f6f2', 'stroke-width': 1.2 }));
    }
  }
  function drawAlleys(art, r, c) {
    const x0 = c * CELL, y0 = r * CELL;
    // parking spaces along each road the place faces (unless a lot next door takes the cars)
    const sym = grid[r][c].symbol, shift = { x: 0, y: 0 };
    if (!NO_CAR_PLACES.has(sym) && !NO_FRONT_PARKING.has(sym) && !['N', 'S', 'E', 'W'].some(d => lotAt(r + DIRVEC[d][0], c + DIRVEC[d][1])))
      ['N', 'S', 'E', 'W'].forEach(d => {
        const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1];
        if (!inGrid(nr, nc)) return;
        const n = grid[nr][nc];
        if (n.kind === 'road' || (n.kind === 'special' && roadConnectsToward(n, OPPOSITE[d]))) {
          drawStalls(art, r, c, d);
          shift.x -= DIRVEC[d][1] * 8; shift.y -= DIRVEC[d][0] * 8;        // the emoji moves into the space that's left
        }
      });
    if (HOMES.has(sym))
      ['N', 'S', 'E', 'W'].forEach(d => {
        const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1];
        if (!inGrid(nr, nc)) return;
        const n = grid[nr][nc];
        if (n.kind === 'road' || (n.kind === 'special' && roadConnectsToward(n, OPPOSITE[d]))) drawDriveway(art, r, c, d, drivewaySlots(sym));
      });
    const t = cellGroup(r, c) && cellText(r, c);
    if (t) { t.setAttribute('x', c * CELL + CELL / 2 + shift.x); t.setAttribute('y', r * CELL + CELL / 2 + shift.y); }
    ['N', 'S', 'E', 'W'].forEach(d => {
      const [dr, dc] = DIRVEC[d], nr = r + dr, nc = c + dc;
      if (!inGrid(nr, nc) || grid[nr][nc].kind !== 'building') return;
      art.appendChild(svgEl('rect', d === 'N' ? { x: x0, y: y0, width: CELL, height: ALLEY_HALF }
        : d === 'S' ? { x: x0, y: y0 + CELL - ALLEY_HALF, width: CELL, height: ALLEY_HALF }
        : d === 'W' ? { x: x0, y: y0, width: ALLEY_HALF, height: CELL }
        : { x: x0 + CELL - ALLEY_HALF, y: y0, width: ALLEY_HALF, height: CELL }));
      art.lastChild.setAttribute('fill', SIDEWALK_COLOR);
    });
  }

  // Where a road tile touches a building, pave the gap between the
  // road and the building with sidewalk instead of leaving a strip of
  // grass, as if the place fronts onto the pavement. The paved area
  // runs from the road's centre to the building's edge, and sideways
  // as far as the road itself goes on this tile (edge to edge on a
  // through road, just the road's width at a dead end). Drawn before
  // the road, so the road and its normal sidewalk sit on top.
  // Buildings and parking lots both get paved right up to the road.
  function isPavedNeighbor(cell) {
    return cell.kind === 'building' || (cell.kind === 'special' && cell.special === 'parking');
  }
  function drawBuildingSidewalks(art, r, c, on) {
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
    const sw = ARM_W + SIDEWALK_EXTRA * 2;
    if (isRoadBend(on)) {
      const outside = ['N', 'S', 'E', 'W'].filter(k => !on[k]).some(k => {
        const nr = r + DIRVEC[k][0], nc = c + DIRVEC[k][1];
        return nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && isPavedNeighbor(grid[nr][nc]);
      });
      if (outside) {
        const [d1, d2] = CURVE_PAIRS.find(([a, b]) => on[a] && on[b]);
        const p = curveCorner(r, c, d1, d2), m1 = edgeMid(r, c, d1), m2 = edgeMid(r, c, d2);
        const rIn = CELL / 2 - sw / 2;
        // the three tile corners other than the pivot, in order around the tile
        const corners = [[x0, y0], [x0 + CELL, y0], [x0 + CELL, y0 + CELL], [x0, y0 + CELL]];
        const pi = corners.findIndex(q => q[0] === p.x && q[1] === p.y);
        const a1 = [p.x + (m1.x - p.x) / (CELL / 2) * rIn, p.y + (m1.y - p.y) / (CELL / 2) * rIn];
        const a2 = [p.x + (m2.x - p.x) / (CELL / 2) * rIn, p.y + (m2.y - p.y) / (CELL / 2) * rIn];
        // walk the tile outline from the corner after the pivot round to the one before it
        const ring = [1, 2, 3].map(k => corners[(pi + k) % 4]);
        // start/end on the pivot's two edges at radius rIn, joined by an arc
        const nextEdgePt = (Math.abs(a1[0] - ring[0][0]) < 0.01 || Math.abs(a1[1] - ring[0][1]) < 0.01) ? a1 : a2;
        const prevEdgePt = nextEdgePt === a1 ? a2 : a1;
        const sweep = ((nextEdgePt[0] - p.x) * (prevEdgePt[1] - p.y) - (nextEdgePt[1] - p.y) * (prevEdgePt[0] - p.x)) > 0 ? 0 : 1;
        const d = `M${prevEdgePt[0]} ${prevEdgePt[1]}A${rIn} ${rIn} 0 0 ${sweep} ${nextEdgePt[0]} ${nextEdgePt[1]}` +
                  ring.map(q => `L${q[0]} ${q[1]}`).join('') + 'Z';
        art.appendChild(svgEl('path', { d, fill: SIDEWALK_COLOR }));
      }
    }
    ['N', 'S', 'E', 'W'].forEach(dir => {
      const [dr, dc] = DIRVEC[dir];
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;
      if (!isPavedNeighbor(grid[nr][nc])) return;
      const a = { fill: SIDEWALK_COLOR };
      if (dir === 'N' || dir === 'S') {
        const left = on.W ? x0 : cx - sw / 2, right = on.E ? x0 + CELL : cx + sw / 2;
        Object.assign(a, { x: left, width: right - left, y: dir === 'N' ? y0 : cy, height: CELL / 2 });
      } else {
        const top = on.N ? y0 : cy - sw / 2, bottom = on.S ? y0 + CELL : cy + sw / 2;
        Object.assign(a, { y: top, height: bottom - top, x: dir === 'W' ? x0 : cx, width: CELL / 2 });
      }
      art.appendChild(svgEl('rect', a));
    });

    // Corner quadrants the strips above can't reach: pave the quarter
    // of the tile between two sides when both sides are paved (a road
    // arm or a building) and at least one of them — or the tile
    // diagonally across that corner — is a building. That covers a
    // bend with a place tucked inside it, and a dead end or cul-de-sac
    // with places on two neighbouring sides.
    const isBldg = (rr, cc) => rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && isPavedNeighbor(grid[rr][cc]);
    const side = (dir) => {
      const [dr, dc] = DIRVEC[dir];
      if (isBldg(r + dr, c + dc)) return 'bldg';
      return on[dir] ? 'arm' : null;
    };
    [['N', 'E'], ['N', 'W'], ['S', 'E'], ['S', 'W']].forEach(([d1, d2]) => {
      const s1 = side(d1), s2 = side(d2);
      if (!s1 || !s2) return;
      const diagBldg = isBldg(r + DIRVEC[d1][0] + DIRVEC[d2][0], c + DIRVEC[d1][1] + DIRVEC[d2][1]);
      if (s1 !== 'bldg' && s2 !== 'bldg' && !diagBldg) return;
      art.appendChild(svgEl('rect', {
        x: d2 === 'E' ? cx : x0, y: d1 === 'S' ? cy : y0,
        width: CELL / 2, height: CELL / 2, fill: SIDEWALK_COLOR
      }));
    });
  }

  // If a road tile sits on the grid border and has exactly one real
  // connection, extend it straight out to the border edge too — like
  // a road leading off the map — instead of stopping as a dead end
  // in the middle of the tile. Only applies to true straight-throughs:
  // it only ever extends in the direction directly opposite the
  // existing connection, never sideways, so corners/T-junctions/
  // crossroads are never affected.
  function extendStraightToGridEdge(r, c, on) {
    const connected = ['N', 'S', 'E', 'W'].filter(k => on[k]);
    if (connected.length !== 1) return;
    const dir = connected[0];
    const opp = OPPOSITE[dir];
    const oppIsOffGrid =
      (opp === 'N' && r === 0) ||
      (opp === 'S' && r === ROWS - 1) ||
      (opp === 'W' && c === 0) ||
      (opp === 'E' && c === COLS - 1);
    if (oppIsOffGrid) on[opp] = true;
  }

  // Water always extends off the edge of the map on every side it
  // touches — unlike roads, this isn't limited to straight-through
  // dead ends. A river tile sitting in a grid corner, for example,
  // is treated as continuing off-map in both directions at once.
  function extendWaterToGridEdges(r, c, on) {
    if (r === 0) on.N = true;
    if (r === ROWS - 1) on.S = true;
    if (c === 0) on.W = true;
    if (c === COLS - 1) on.E = true;
  }

  function refreshTile(r, c) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;
    drawRoadTile(r, c);
    scheduleTaxiways();
  }
  function refreshTileAndNeighbors(r, c) {
    // Refresh the full 3x3 neighborhood, not just the orthogonal +.
    // Corner-fill depends on a diagonal neighbor too, so the tile
    // diagonally opposite a newly-placed one (which only shares that
    // one corner point, not an edge) must also be recomputed whenever
    // anything around it changes — otherwise its inner corner can be
    // left unfilled even after the fill condition becomes true.
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        refreshTile(r + dr, c + dc);
      }
    }
  }

  const SPECIAL_TYPES = {
    "bridge-h": { label: "Bridge (horizontal)" },
    "bridge-v": { label: "Bridge (vertical)" },
    "parking": { label: "Parking lot", hidden: true },     // (made with the 🅿️ place chip)
    "railbridge-h": { label: "Rail bridge (horizontal)" },
    "railbridge-v": { label: "Rail bridge (vertical)" },
    "railcross-h": { label: "Railroad crossing (horizontal track)" },
    "railcross-v": { label: "Railroad crossing (vertical track)" },
    "tunnel-n": { label: "Tunnel (north entrance)" },
    "tunnel-e": { label: "Tunnel (east entrance)" },
    "tunnel-s": { label: "Tunnel (south entrance)" },
    "tunnel-w": { label: "Tunnel (west entrance)" },
    // one chip in the drawer; where it's dropped decides which of these it becomes
    "footbridge": { label: "Footbridge" },
    "footroad-h": { label: "Footbridge over a road", hidden: true },
    "footroad-v": { label: "Footbridge over a road", hidden: true },
    "footwater-h": { label: "Footbridge over water", hidden: true },
    "footwater-v": { label: "Footbridge over water", hidden: true },
    "footrail-h": { label: "Footbridge over railroad", hidden: true },
    "footrail-v": { label: "Footbridge over railroad", hidden: true },
    "foothighway-h": { label: "Footbridge over a highway", hidden: true },
    "foothighway-v": { label: "Footbridge over a highway", hidden: true },
    // made by drawing a road across a highway (or the other way round)
    "overpass-h": { label: "Highway over a road", hidden: true },
    "overpass-v": { label: "Highway over a road", hidden: true },
    // airport runway: lines up with the runway squares next to it, in a straight line only
    "runway": { label: "Runway" },
    // a roundabout: traffic goes round the island anticlockwise and leaves by any arm
    "roundabout": { label: "Roundabout" },
    // the end of a dead-end street, with a round turning space
    "culdesac": { label: "Cul-de-sac" },
    // 🚦 not a square of its own: dropped on a junction, it gives that junction its own kind of traffic lights (the next
    // one each time), instead of the one chosen in ⚙️ Options (cell.lights)
    "lights": { label: "Traffic lights (this junction’s own kind)" },
    // 🚁 a helipad: helicopters land on it (and on the ✈️ airport's pad, and on the roofs of tall places)
    "heliport": { label: "Heliport" }
  };
  // A footbridge takes its kind from what it's dropped on (or, on empty
  // ground, from what's next to it): over a road, water or track, its deck
  // running across whatever is underneath.
  function resolveFootbridge(r, c) {
    const cell = grid[r][c];
    const typeOf = n => !n ? null
      : (n.kind === 'highway' || (n.kind === 'special' && /^foothighway-/.test(n.special || ''))) ? 'highway'
      : (n.kind === 'river' || isWaterBridge(n)) ? 'water'
      : (n.kind === 'road' || (n.kind === 'special' && isRoadCarrier(n))) ? 'road'
      : isRailCarrier(n) ? 'rail' : null;
    const nb = d => { const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1]; return inGrid(nr, nc) ? grid[nr][nc] : null; };
    const m = cell.kind === 'special' && /^foot(highway|road|water|rail)-/.exec(cell.special || '');
    let type = m ? m[1] : typeOf(cell);
    if (!type) {
      const counts = {};
      ['N', 'S', 'E', 'W'].forEach(d => { const t = typeOf(nb(d)); if (t) counts[t] = (counts[t] || 0) + 1; });
      type = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || 'road';
    }
    const runs = d => typeOf(nb(d)) === type;
    const ns = (runs('N') ? 1 : 0) + (runs('S') ? 1 : 0), ew = (runs('E') ? 1 : 0) + (runs('W') ? 1 : 0);
    return `foot${type}-${ns >= ew ? 'h' : 'v'}`;          // what's underneath runs N-S → the deck crosses E-W
  }
  const FOOT_W = 9, FOOT_W_HIGHWAY = 14;                     // footbridge deck widths (a highway's is broader, on a pier in the median)
  function drawFootDeck(g, x0, cy, withShadow, w = FOOT_W) {
    if (withShadow) g.appendChild(svgEl('rect', { x: x0, y: cy - w / 2 + 3.2, width: CELL, height: w, fill: 'rgba(0,0,0,0.2)' }));
    g.appendChild(svgEl('rect', { x: x0, y: cy - w / 2, width: CELL, height: w, fill: '#e3d9cb' }));
    for (let i = 0; i < 5; i++) [x0 + 0.9 + i * 1.6, x0 + CELL - 0.9 - i * 1.6].forEach(x =>                 // steps at each end
      g.appendChild(svgEl('line', { x1: x, x2: x, y1: cy - w / 2 + 0.8, y2: cy + w / 2 - 0.8, stroke: 'rgba(0,0,0,0.22)', 'stroke-width': 0.5 })));
    if (w > FOOT_W) g.appendChild(svgEl('line', { x1: x0 + 9, x2: x0 + CELL - 9, y1: cy, y2: cy, stroke: 'rgba(0,0,0,0.12)', 'stroke-width': 0.6, 'stroke-dasharray': '2 2' })); // a line down the middle of the wide deck
    [-1, 1].forEach(sd => g.appendChild(svgEl('line', { x1: x0, x2: x0 + CELL, y1: cy + sd * w / 2, y2: cy + sd * w / 2, stroke: '#5d6d7e', 'stroke-width': 1.4 }))); // railings
  }
  const footDeckW = special => /^foothighway-/.test(special || '') ? FOOT_W_HIGHWAY : FOOT_W;

  // Tiles that carry water: plain river, and any bridge (the water
  // runs under it).
  function isWaterBridge(cell) {
    return !!cell && cell.kind === 'special' && /^((rail)?bridge|footwater)-[hv]$/.test(cell.special || '');
  }
  function carriesWater(rr, cc) {
    if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) return false;
    const n = grid[rr][cc];
    return n.kind === 'river' || isWaterBridge(n);
  }
  // A bridge only draws a river-wide strip of water under its deck. When
  // the tile beyond either end of the deck is water too (another bridge
  // span, or more river), fill that half of the tile with water so the
  // spans run on over open water instead of little islands of grass. Where
  // two spans meet, a short pier in the sidewalk colour pokes out from
  // under the deck. `ends` are the two world directions along the deck;
  // `deckW` is the deck's width. Drawn before the deck itself.
  function drawBridgeWater(art, r, c, ends, deckW) {
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
    ends.forEach(dir => {
      const [dr, dc] = { N: [-1, 0], S: [1, 0], E: [0, 1], W: [0, -1] }[dir];
      const nr = r + dr, nc = c + dc;
      if (!carriesWater(nr, nc)) return;
      const half = {
        N: { x: x0, y: y0, width: CELL, height: CELL / 2 },
        S: { x: x0, y: cy, width: CELL, height: CELL / 2 },
        W: { x: x0, y: y0, width: CELL / 2, height: CELL },
        E: { x: cx, y: y0, width: CELL / 2, height: CELL }
      }[dir];
      art.appendChild(svgEl('rect', Object.assign({ fill: RIVER_COLOR }, half)));
      if (isWaterBridge(grid[nr][nc])) {
        const pierW = deckW + 12, pierT = 4; // this tile's half of an 8-unit pier
        const pier = {
          N: { x: cx - pierW / 2, y: y0, width: pierW, height: pierT },
          S: { x: cx - pierW / 2, y: y0 + CELL - pierT, width: pierW, height: pierT },
          W: { x: x0, y: cy - pierW / 2, width: pierT, height: pierW },
          E: { x: x0 + CELL - pierT, y: cy - pierW / 2, width: pierT, height: pierW }
        }[dir];
        art.appendChild(svgEl('rect', Object.assign({ fill: SIDEWALK_COLOR }, pier)));
      }
    });
  }

  /* ── Airport and runways ──
     Runway squares join only in a straight line: no bends, no junctions
     (only an ✈️ airport may stand at a runway's side). An airport can only go right beside a runway with at least three
     squares in a row. */
  const PARK_SYMBOL = '🌳', AIRPORT_SYMBOL = '✈️', RUNWAY_W = 36, RUNWAY_COLOR = '#4b4e54';
  const isRunway = cell => !!cell && cell.kind === 'special' && cell.special === 'runway';
  const isAirport = cell => !!cell && cell.kind === 'building' && cell.symbol === AIRPORT_SYMBOL;
  /* 🚁 a helipad of radius R at (cx, cy): a dark disc, a white ring with a yellow edge, and a big white H */
  const HELI_GROUND = '#b9b6ae';
  function drawHelipad(art, cx, cy, R) {
    const g = svgEl('g', { class: 'helipad' });
    g.appendChild(svgEl('circle', { cx, cy, r: R, fill: '#4a4d52' }));
    g.appendChild(svgEl('circle', { cx, cy, r: R - 1.6, fill: 'none', stroke: '#f2c94c', 'stroke-width': 1.4 }));
    g.appendChild(svgEl('circle', { cx, cy, r: R * 0.72, fill: 'none', stroke: '#f5f5f5', 'stroke-width': 1.2 }));
    const h = R * 0.62, w = R * 0.42, t = R * 0.13;
    g.appendChild(svgEl('path', { d: `M ${cx - w} ${cy - h / 2} h ${t * 1.6} v ${h / 2 - t / 2} h ${2 * w - 3.2 * t} v ${-(h / 2 - t / 2)} h ${t * 1.6} v ${h} h ${-t * 1.6} v ${-(h / 2 - t / 2)} h ${-(2 * w - 3.2 * t)} v ${h / 2 - t / 2} h ${-t * 1.6} Z`, fill: '#f5f5f5' }));
    art.appendChild(g);
  }
  // the ✈️ airport's helipad: in the corner of its square away from the runway (map units)
  const AIRPAD_R = 10;
  function airportPadSpot(r, c) {
    const d = ['N', 'S', 'E', 'W'].find(k => isRunway(liveCell(r + DIRVEC[k][0], c + DIRVEC[k][1]))) || 'N';
    const sx = d === 'E' ? -1 : 1, sy = d === 'S' ? -1 : 1, m = AIRPAD_R + 3;
    return { x: c * CELL + (sx < 0 ? m : CELL - m), y: r * CELL + (sy < 0 ? m : CELL - m) };
  }
  // `get(r, c)` lets the rules test a change before it's made
  const liveCell = (r, c) => inGrid(r, c) ? grid[r][c] : null;
  function runwayDirs(r, c, get = liveCell) {
    return ['N', 'S', 'E', 'W'].filter(d => isRunway(get(r + DIRVEC[d][0], c + DIRVEC[d][1])));
  }
  // how many runway squares in a row along `axis` ('NS' | 'EW') through (r, c)
  function runwayRun(r, c, axis, get = liveCell) {
    if (!isRunway(get(r, c))) return 0;
    const [a, b] = axis === 'NS' ? ['N', 'S'] : ['W', 'E'];
    let n = 1;
    [a, b].forEach(d => { let rr = r + DIRVEC[d][0], cc = c + DIRVEC[d][1]; while (isRunway(get(rr, cc))) { n++; rr += DIRVEC[d][0]; cc += DIRVEC[d][1]; } });
    return n;
  }
  function airportAllowed(r, c, get = liveCell) {
    return ['N', 'S', 'E', 'W'].some(d => {
      const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1];
      return Math.max(runwayRun(nr, nc, 'NS', get), runwayRun(nr, nc, 'EW', get)) >= 3;
    });
  }
  function runwayAllowed(r, c, get = liveCell) {
    const around = [[r, c]].concat(runwayDirs(r, c, get).map(d => [r + DIRVEC[d][0], c + DIRVEC[d][1]]));
    // straight lines only: no square may join runway on two different axes
    return around.every(([rr, cc]) => { const d = runwayDirs(rr, cc, get); return !((d.includes('N') || d.includes('S')) && (d.includes('E') || d.includes('W'))); });
  }
  // would putting `what` ({kind, symbol, special}) on (r, c) break a rule? `also`: other squares changing at the same time
  function placementProblem(r, c, what, also) {
    const over = {};
    (also || []).forEach(([rr, cc, w]) => { over[rr + ',' + cc] = w; });
    over[r + ',' + c] = what;
    const get = (rr, cc) => over[rr + ',' + cc] || liveCell(rr, cc);
    if (what.kind === 'special' && what.special === 'lights') return lightsJunction(r, c) ? null : 'Traffic lights go on a junction';
    if (what.kind === 'building' && what.symbol === AIRPORT_SYMBOL && !airportAllowed(r, c, get)) return 'An airport needs 3 runway squares in a row beside it';
    if (what.kind === 'special' && what.special === 'runway' && !runwayAllowed(r, c, get)) return 'Runways only go in a straight line';
    return null;
  }
  function flashProblem(r, c, msg) {
    const g = svgEl('g', { 'pointer-events': 'none' });
    g.appendChild(svgEl('rect', { x: c * CELL + 2, y: r * CELL + 2, width: CELL - 4, height: CELL - 4, rx: 6, fill: 'rgba(229,57,53,0.25)', stroke: '#e53935', 'stroke-width': 2 }));
    const cx = c * CELL + CELL / 2, ty = r * CELL - 6 < 10 ? (r + 1) * CELL + 14 : r * CELL - 6;
    const t = svgEl('text', { x: cx, y: ty, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 700, fill: '#b71c1c', stroke: '#fff', 'stroke-width': 2.5, 'paint-order': 'stroke', 'font-family': 'system-ui, sans-serif' });
    t.textContent = msg; g.appendChild(t);
    svg.appendChild(g);
    setTimeout(() => g.remove(), 1800);
  }
  // place a chip if the rules allow it (otherwise flash why not); true if placed
  function tryPlace(r, c, kind, opts, also) {
    const what = { kind, symbol: opts && opts.symbol, special: opts && opts.special };
    const why = placementProblem(r, c, what, also);
    if (why) { flashProblem(r, c, why); return false; }
    return true;
  }
  // Roundabout: a ring of road round a grassy island, the arms joining it, and
  // "shark's teeth" (a yield line) across each lane coming in. Cul-de-sac: the
  // street ends in a round turning space.
  var RB_OUT = CELL / 2 - 2, RB_ISLAND = 11, CDS_R = 21;               // (var: the drawer's chips are drawn before this line runs)
  var circClipN = 0;
  function drawCircleTile(art, r, c, special, preview) {
    const DIRVEC = { N: [-1, 0], S: [1, 0], E: [0, 1], W: [0, -1] }, RB_OUT = CELL / 2 - 2, RB_ISLAND = 11, CDS_R = 21;
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
    const on = preview ? (special === 'roundabout' ? { N: true, S: true, E: true, W: true } : { N: false, S: true, E: false, W: false }) : roadNeighbors(r, c);
    if (!preview && special === 'culdesac' && !['N', 'S', 'E', 'W'].some(d => on[d])) on.S = true;
    drawArmSet(art, cx, cy, r, c, on, ARM_W, ROAD_COLOR, { sidewalk: true, laneLines: true, crossings: false });
    const mid = special === 'culdesac' && [...art.children].find(n => n.getAttribute('fill') === SIDEWALK_COLOR); if (mid) mid.remove();       // (the square of pavement in the middle: its corners stuck out past the ring)
    const R = special === 'roundabout' ? RB_OUT : CDS_R;
    // the pavement round the ring stays inside the square (it used to show on the squares beside it)
    const clipId = 'circClip' + (++circClipN);
    const clip = svgEl('clipPath', { id: clipId });
    clip.appendChild(svgEl('rect', { x: x0, y: y0, width: CELL, height: CELL }));
    art.appendChild(clip);
    art.appendChild(svgEl('circle', { cx, cy, r: R + SIDEWALK_EXTRA * 0.6, fill: SIDEWALK_COLOR, 'clip-path': `url(#${clipId})` }));
    art.appendChild(svgEl('circle', { cx, cy, r: R, fill: ROAD_COLOR }));
    ['N', 'S', 'E', 'W'].forEach(d => {                                  // the arms run on into the ring
      if (!on[d]) return;
      const [dr, dc] = DIRVEC[d];
      art.appendChild(svgEl('rect', dc ? { x: dc > 0 ? cx : x0, y: cy - ARM_W / 2, width: CELL / 2, height: ARM_W, fill: ROAD_COLOR }
        : { x: cx - ARM_W / 2, y: dr > 0 ? cy : y0, width: ARM_W, height: CELL / 2, fill: ROAD_COLOR }));
    });
    art.appendChild(svgEl('circle', { cx, cy, r: R, fill: ROAD_COLOR }));
    if (special === 'roundabout') {
      art.appendChild(svgEl('circle', { cx, cy, r: RB_ISLAND + 1.6, fill: '#d8d3c5' }));                 // the island's curb
      art.appendChild(svgEl('circle', { cx, cy, r: RB_ISLAND, fill: '#7fbf63' }));
      art.appendChild(svgEl('circle', { cx: cx - 3, cy: cy - 2, r: 3.2, fill: '#5e9e47' }));             // a bush or two
      art.appendChild(svgEl('circle', { cx: cx + 3.5, cy: cy + 2.5, r: 2.6, fill: '#5e9e47' }));
      ['N', 'S', 'E', 'W'].forEach(d => {                                // yield teeth across the lane coming in (on its right)
        if (!on[d]) return;
        const [dr, dc] = DIRVEC[d], e = RB_OUT + 1.5, ux = dr, uy = -dc;   // across the arm, to the right of traffic coming in
        for (let k = 0; k < 4; k++) {
          const o = 1.5 + k * 3, bx = cx + dc * e + ux * o, by = cy + dr * e + uy * o;
          art.appendChild(svgEl('path', { d: `M${bx} ${by} L${bx + ux * 2.4} ${by + uy * 2.4} L${bx + ux * 1.2 - dc * 2.4} ${by + uy * 1.2 - dr * 2.4} Z`, fill: '#f7f6f2' }));
        }
      });
    } else {
      art.appendChild(svgEl('circle', { cx, cy, r: 4, fill: '#d8d3c5' }));                               // a little island with a tree
      art.appendChild(svgEl('circle', { cx, cy, r: 2.8, fill: '#5e9e47' }));
    }
  }

  function drawRunwayTile(art, r, c, preview) {
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2, h = RUNWAY_W / 2;
    let dirs = preview ? ['E', 'W'] : runwayDirs(r, c);
    const has = d => dirs.includes(d);
    // taxiways to any airport beside it
    if (!preview) ['N', 'S', 'E', 'W'].forEach(d => {
      const [dr, dc] = DIRVEC[d];
      if (!isAirport(liveCell(r + dr, c + dc))) return;
      const tw = 14, ex = cx + dc * CELL / 2, ey = cy + dr * CELL / 2;
      art.appendChild(svgEl('rect', dc ? { x: Math.min(cx, ex), y: cy - tw / 2, width: CELL / 2, height: tw, fill: RUNWAY_COLOR } : { x: cx - tw / 2, y: Math.min(cy, ey), width: tw, height: CELL / 2, fill: RUNWAY_COLOR }));
      art.appendChild(svgEl('line', { x1: cx + dc * h, y1: cy + dr * h, x2: ex, y2: ey, stroke: '#fbc02d', 'stroke-width': 1.2 }));
    });
    const ns = has('N') || has('S');
    const g = svgEl('g', ns ? { transform: `rotate(90 ${cx} ${cy})` } : {});   // drawn E-W, turned for N-S
    g.appendChild(svgEl('rect', { x: x0, y: cy - h, width: CELL, height: RUNWAY_W, fill: RUNWAY_COLOR }));
    [-1, 1].forEach(sd => g.appendChild(svgEl('line', { x1: x0, x2: x0 + CELL, y1: cy + sd * (h - 2), y2: cy + sd * (h - 2), stroke: '#f2f2f2', 'stroke-width': 1.2 })));
    // each open end gets a threshold (piano keys) and the runway's number
    const ends = preview ? ['W', 'E'] : (ns ? ['N', 'S'] : ['W', 'E']).filter(d => !has(d));
    const num = { W: '09', E: '27', N: '18', S: '36' };
    let dashFrom = x0, dashTo = x0 + CELL;
    ends.forEach(d => {
      const west = d === 'W' || d === 'N', xe = west ? x0 : x0 + CELL, k = west ? 1 : -1;
      for (let i = 0; i < 6; i++) {
        const y = cy - h + 4 + i * ((RUNWAY_W - 8) / 6) + (i >= 3 ? 1.2 : 0);
        g.appendChild(svgEl('rect', { x: Math.min(xe + k * 2, xe + k * 10), y, width: 8, height: (RUNWAY_W - 8) / 6 - 1.6, fill: '#f2f2f2' }));
      }
      const tx = xe + k * 17;
      const t = svgEl('text', { x: 0, y: 0, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 8, 'font-weight': 700, fill: '#f2f2f2', 'font-family': 'ui-monospace, monospace', transform: `translate(${tx} ${cy}) rotate(${west ? 90 : -90})` });
      t.textContent = num[d]; g.appendChild(t);
      if (west) dashFrom = x0 + 24; else dashTo = x0 + CELL - 24;
    });
    if (dashTo > dashFrom) g.appendChild(svgEl('line', { x1: dashFrom, x2: dashTo, y1: cy, y2: cy, stroke: '#f2f2f2', 'stroke-width': 1.4, 'stroke-dasharray': '7 6' }));
    art.appendChild(g);
  }

  function drawSpecialTile(art, r, c, special, drawOpts) {
    const preview = !!(drawOpts && drawOpts.preview);
    const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
    const roadColor = ROAD_COLOR, riverColor = RIVER_COLOR;

    if (special === 'runway') { drawRunwayTile(art, r, c, preview); return; }
    if (special === 'lights') {                               // (only ever a chip: a crossroads and a traffic light)
      art.appendChild(svgEl('rect', { x: x0 + CELL / 2 - ARM_W / 2, y: y0, width: ARM_W, height: CELL, fill: roadColor }));
      art.appendChild(svgEl('rect', { x: x0, y: y0 + CELL / 2 - ARM_W / 2, width: CELL, height: ARM_W, fill: roadColor }));
      art.appendChild(svgEl('rect', { x: cx - 7, y: cy - 19, width: 14, height: 38, rx: 4, fill: '#1d1f22', stroke: '#000', 'stroke-width': 1 }));
      [['#ff3b30', -11], ['#ffcc00', 0], ['#34c759', 11]].forEach(([f, d]) => art.appendChild(svgEl('circle', { cx, cy: cy + d, r: 4.2, fill: f })));
      return;
    }
    if (special === 'roundabout' || special === 'culdesac') { drawCircleTile(art, r, c, special, preview); return; }
    if (special === 'heliport') {                             // 🚁 a concrete square, the pad on it: a ring and an H
      art.appendChild(svgEl('rect', { x: x0, y: y0, width: CELL, height: CELL, fill: HELI_GROUND }));
      drawHelipad(art, cx, cy, 20);
      return;
    }
    // Parking lot: a fully paved square in the sidewalk colour that
    // roads can enter from any side. Two rows of parking bays line the
    // top and bottom edges with a clear aisle through the middle, so
    // neighbouring lots join into one bigger lot.
    if (special === 'parking') {
      art.appendChild(svgEl('rect', { x: x0, y: y0, width: CELL, height: CELL, fill: SIDEWALK_COLOR }));
      const bays = 4, bayDepth = CELL * 0.27, bayW = CELL / bays;
      for (let i = 0; i <= bays; i++) {
        const x = x0 + i * bayW;
        art.appendChild(svgEl('line', { x1: x, x2: x, y1: y0, y2: y0 + bayDepth, stroke: '#f7f6f2', 'stroke-width': 2 }));
        art.appendChild(svgEl('line', { x1: x, x2: x, y1: y0 + CELL - bayDepth, y2: y0 + CELL, stroke: '#f7f6f2', 'stroke-width': 2 }));
      }
      return;
    }

    // Footbridge: drawn with what's underneath running N-S and the deck
    // crossing E-W; the '-v' kinds are the same art turned 90°. (The deck is
    // drawn again above the traffic, so cars, trains and ships pass under it.)
    // Overpass: the road runs N-S underneath and the highway crosses E-W on
    // its deck ('-v': turned 90°). The deck is drawn again above the traffic
    // beneath; cars on the highway are drawn above that.
    if ((special === 'overpass-h' || special === 'overpass-v') && !preview && overpassJoin(r, c)) {
      const on = roadNeighbors(r, c);                                    // an interchange: drawn as a highway junction
      extendStraightToGridEdge(r, c, on);
      drawHighwayTile(art, r, c, on);
      return;
    }
    if (special === 'overpass-h' || special === 'overpass-v') {
      const g = svgEl('g', special === 'overpass-v' ? { transform: `rotate(90 ${cx} ${cy})` } : {});
      const sw = ARM_W + SIDEWALK_EXTRA * 2;
      g.appendChild(svgEl('rect', { x: cx - sw / 2, y: y0, width: sw, height: CELL, fill: SIDEWALK_COLOR }));
      g.appendChild(svgEl('rect', { x: cx - ARM_W / 2, y: y0, width: ARM_W, height: CELL, fill: roadColor }));
      g.appendChild(svgEl('line', { x1: cx, x2: cx, y1: y0, y2: y0 + CELL, stroke: LANE_COLOR, 'stroke-width': 2, 'stroke-dasharray': '5 5' }));
      drawOverpassDeck(g, r, c, true);
      art.appendChild(g);
      return;
    }
    if (special === 'footbridge') special = 'footroad-h';            // the drawer's preview
    if (/^foot(highway|road|water|rail)-[hv]$/.test(special)) {
      const type = special.slice(4, special.indexOf('-'));
      const g = svgEl('g', special.endsWith('-v') ? { transform: `rotate(90 ${cx} ${cy})` } : {});
      if (type === 'highway') {
        drawHighwayTile(g, r, c, { N: true, S: true, E: false, W: false });
        g.appendChild(svgEl('rect', { x: cx - 1.8, y: cy - 3, width: 3.6, height: 6, rx: 0.6, fill: '#9e9a8e' }));   // the pier, on the median
      } else if (type === 'water') {
        g.appendChild(svgEl('rect', { x: cx - RIVER_ARM_W / 2, y: y0, width: RIVER_ARM_W, height: CELL, fill: riverColor }));
        const wet = svgEl('g', {}); art.appendChild(wet);
        if (!preview) drawBridgeWater(wet, r, c, special.endsWith('-v') ? ['N', 'S'] : ['E', 'W'], FOOT_W);
      } else if (type === 'road') {
        const sw = ARM_W + SIDEWALK_EXTRA * 2;
        g.appendChild(svgEl('rect', { x: cx - sw / 2, y: y0, width: sw, height: CELL, fill: SIDEWALK_COLOR }));
        g.appendChild(svgEl('rect', { x: cx - ARM_W / 2, y: y0, width: ARM_W, height: CELL, fill: roadColor }));
        g.appendChild(svgEl('line', { x1: cx, x2: cx, y1: y0, y2: y0 + CELL, stroke: LANE_COLOR, 'stroke-width': 2, 'stroke-dasharray': '5 5' }));
      } else {
        drawTracks(g, [{ pts: [{ x: cx, y: y0 }, { x: cx, y: y0 + CELL }] }]);
      }
      drawFootDeck(g, x0, cy, true, footDeckW(special));
      art.appendChild(g);
      return;
    }

    // Rail specials are drawn in their horizontal-track form; the
    // vertical versions are the same art rotated 90° about the centre.
    if (special.indexOf('railbridge-') === 0 || special.indexOf('railcross-') === 0) {
      const g = svgEl('g', special.endsWith('-v') ? { transform: `rotate(90 ${cx} ${cy})` } : {});
      art.appendChild(g);
      const track = { pts: [{ x: x0, y: cy }, { x: x0 + CELL, y: cy }] };

      if (special.indexOf('railbridge-') === 0) {
        // river runs across the track (N-S here); a wooden deck carries
        // the ties and rails over it, with a railing on each side
        g.appendChild(svgEl('rect', { x: cx - RIVER_ARM_W / 2, y: y0, width: RIVER_ARM_W, height: CELL, fill: riverColor }));
        const deckW = BALLAST_W + 6;
        // open water / piers at the deck ends — drawn in world space
        // (outside the rotated group) and before it
        const wet = svgEl('g', {});
        art.insertBefore(wet, g);
        if (!preview) drawBridgeWater(wet, r, c, special.endsWith('-v') ? ['N', 'S'] : ['E', 'W'], deckW);
        g.appendChild(svgEl('rect', { x: x0, y: cy - deckW / 2, width: CELL, height: deckW, fill: '#8a6d3b' }));
        [-1, 1].forEach(s => g.appendChild(svgEl('line', { x1: x0, x2: x0 + CELL, y1: cy + s * deckW / 2, y2: cy + s * deckW / 2, stroke: '#5c4626', 'stroke-width': 3 })));
        drawTracks(g, [Object.assign(track, { ballast: false })]);
        return;
      }

      // level crossing: track runs E-W here, the road crosses it N-S.
      // Gravel and ties first, then the road surface over them, then
      // the rails on top of the road, with white stop lines on each
      // side and the centre line broken where it meets the track.
      const sw = ARM_W + SIDEWALK_EXTRA * 2;
      g.appendChild(svgEl('rect', { x: x0, y: cy - BALLAST_W / 2, width: CELL, height: BALLAST_W, fill: BALLAST_COLOR }));
      drawTracks(g, [{ pts: track.pts, ballast: false }]);
      g.appendChild(svgEl('rect', { x: cx - sw / 2, y: y0, width: sw, height: CELL, fill: SIDEWALK_COLOR }));
      g.appendChild(svgEl('rect', { x: cx - ARM_W / 2, y: y0, width: ARM_W, height: CELL, fill: roadColor }));
      const gap = BALLAST_W / 2 + 7;
      g.appendChild(svgEl('line', { x1: cx, x2: cx, y1: y0, y2: cy - gap, stroke: LANE_COLOR, 'stroke-width': 2, 'stroke-dasharray': '5 5' }));
      g.appendChild(svgEl('line', { x1: cx, x2: cx, y1: y0 + CELL, y2: cy + gap, stroke: LANE_COLOR, 'stroke-width': 2, 'stroke-dasharray': '5 5' }));
      [-1, 1].forEach(s => g.appendChild(svgEl('rect', { x: cx - ARM_W / 2, y: cy + s * (BALLAST_W / 2 + 3) - 1.5, width: ARM_W, height: 3, fill: '#ffffff' })));
      [-1, 1].forEach(s => g.appendChild(svgEl('line', { x1: x0, x2: x0 + CELL, y1: cy + s * RAIL_GAUGE / 2, y2: cy + s * RAIL_GAUGE / 2, stroke: RAIL_COLOR, 'stroke-width': 1.7 })));
      return;
    }

    if (special === "bridge-h" || special === "bridge-v") {
      const river = document.createElementNS(SVG_NS, "rect");
      const sidewalk1 = document.createElementNS(SVG_NS, "rect");
      const sidewalk2 = document.createElementNS(SVG_NS, "rect");
      const road = document.createElementNS(SVG_NS, "rect");
      const rail1 = document.createElementNS(SVG_NS, "line");
      const rail2 = document.createElementNS(SVG_NS, "line");
      const sw = ARM_W + SIDEWALK_EXTRA * 2, RAIL_IN = 0.6;      // the railings: along the outer edge of the sidewalks (the 3D map's parapets), not over them
      if (special === "bridge-h") {
        // road runs horizontally (E-W); river must run perpendicular (N-S)
        river.setAttribute("x", cx - RIVER_ARM_W / 2); river.setAttribute("y", y0);
        river.setAttribute("width", RIVER_ARM_W); river.setAttribute("height", CELL);
        sidewalk1.setAttribute("x", x0); sidewalk1.setAttribute("y", cy - sw / 2);
        sidewalk1.setAttribute("width", CELL); sidewalk1.setAttribute("height", sw);
        road.setAttribute("x", x0); road.setAttribute("y", cy - ARM_W / 2);
        road.setAttribute("width", CELL); road.setAttribute("height", ARM_W);
        rail1.setAttribute("x1", x0); rail1.setAttribute("x2", x0 + CELL);
        rail1.setAttribute("y1", cy - sw / 2 + RAIL_IN); rail1.setAttribute("y2", cy - sw / 2 + RAIL_IN);
        rail2.setAttribute("x1", x0); rail2.setAttribute("x2", x0 + CELL);
        rail2.setAttribute("y1", cy + sw / 2 - RAIL_IN); rail2.setAttribute("y2", cy + sw / 2 - RAIL_IN);
      } else {
        // road runs vertically (N-S); river must run perpendicular (E-W)
        river.setAttribute("y", cy - RIVER_ARM_W / 2); river.setAttribute("x", x0);
        river.setAttribute("height", RIVER_ARM_W); river.setAttribute("width", CELL);
        sidewalk1.setAttribute("y", y0); sidewalk1.setAttribute("x", cx - sw / 2);
        sidewalk1.setAttribute("height", CELL); sidewalk1.setAttribute("width", sw);
        road.setAttribute("y", y0); road.setAttribute("x", cx - ARM_W / 2);
        road.setAttribute("height", CELL); road.setAttribute("width", ARM_W);
        rail1.setAttribute("y1", y0); rail1.setAttribute("y2", y0 + CELL);
        rail1.setAttribute("x1", cx - sw / 2 + RAIL_IN); rail1.setAttribute("x2", cx - sw / 2 + RAIL_IN);
        rail2.setAttribute("y1", y0); rail2.setAttribute("y2", y0 + CELL);
        rail2.setAttribute("x1", cx + sw / 2 - RAIL_IN); rail2.setAttribute("x2", cx + sw / 2 - RAIL_IN);
      }
      river.setAttribute("fill", riverColor);
      sidewalk1.setAttribute("fill", SIDEWALK_COLOR);
      art.appendChild(river);
      if (!preview) drawBridgeWater(art, r, c, special === "bridge-h" ? ['E', 'W'] : ['N', 'S'], sw);
      road.setAttribute("fill", "#8a6d3b");
      [rail1, rail2].forEach(l => { l.setAttribute("stroke", "#5c4626"); l.setAttribute("stroke-width", "1.2"); });
      art.appendChild(sidewalk1); art.appendChild(road); art.appendChild(rail1); art.appendChild(rail2);
      return;
    }

    // ── Tunnel: a road arm running in under a grassy bank, through a
    // concrete portal drawn like an overpass deck's edge (same concrete,
    // parapet lines and cast shadow as the road–highway underpass).
    const entranceDir = { "tunnel-n": "N", "tunnel-s": "S", "tunnel-e": "E", "tunnel-w": "W" }[special];
    const on = { N: false, S: false, E: false, W: false };
    on[entranceDir] = true; on[OPPOSITE[entranceDir]] = true;            // the road runs the whole square, up to the portal
    drawArmSet(art, cx, cy, r, c, on, ARM_W, roadColor, { sidewalk: true, laneLines: true, crossings: false });
    // drawn for an east entrance, then turned to face the real one
    const turn = { E: 0, S: 90, W: 180, N: 270 }[entranceDir];
    const g = svgEl('g', turn ? { transform: `rotate(${turn} ${cx} ${cy})` } : {});
    const band = 7, xe = x0 + band, mouthW = ARM_W + 2;                 // the portal right at the far end of the square
    // the bank is the same colour as the ground the tunnel is dug into
    const ground = preview ? null : grid[r] && grid[r][c] && grid[r][c].terrain;
    void ground;                                                       // (no bank left in the square: the hill begins past the portal)
    // the portal apron: concrete wing walls either side of the road, out half a square from the portal
    const sw = ARM_W / 2 + SIDEWALK_EXTRA, ax = xe + CELL / 2;
    [-1, 1].forEach(sd => {
      const yEdge = cy + sd * CELL / 2, yIn = cy + sd * sw, yEnd = cy + sd * (sw + 3);
      g.appendChild(svgEl('path', { d: `M ${xe} ${yEdge} L ${xe} ${yIn} L ${ax} ${yIn} L ${ax} ${yEnd} Z`, fill: '#a9a59a' }));
      g.appendChild(svgEl('line', { x1: xe, y1: yEdge, x2: ax, y2: yEnd, stroke: '#5f5b52', 'stroke-width': 1.2 }));      // top of the wing wall
      g.appendChild(svgEl('line', { x1: xe, y1: yIn, x2: ax, y2: yIn, stroke: 'rgba(0,0,0,0.25)', 'stroke-width': 1 }));     // foot of the wall
    });
    // the shadow cast onto the road lives in a layer above the traffic (see drawPortalShades), so vehicles pass through it
    if (preview) g.appendChild(svgEl('rect', { x: xe, y: y0, width: 3.5, height: CELL, fill: 'rgba(0,0,0,0.25)' }));
    g.appendChild(svgEl('rect', { x: xe - band, y: y0, width: band, height: CELL, fill: '#8f8b80' }));                  // concrete portal
    g.appendChild(svgEl('line', { x1: xe - 0.6, x2: xe - 0.6, y1: y0, y2: y0 + CELL, stroke: '#5f5b52', 'stroke-width': 1.2 }));   // parapet
    g.appendChild(svgEl('line', { x1: xe - band + 0.6, x2: xe - band + 0.6, y1: y0, y2: y0 + CELL, stroke: '#5f5b52', 'stroke-width': 1.2 }));
    // no other end: a red and white barrier across the mouth, and a no-entry sign on the road
    if (!preview && !tunnelMate(r, c)) {
      const n = 8, bh = mouthW / n;
      for (let i = 0; i < n; i++) g.appendChild(svgEl('rect', { x: xe + 1.4, y: cy - mouthW / 2 + i * bh, width: 4.2, height: bh + 0.05, fill: i % 2 ? '#f7f6f2' : '#d32f2f' }));
      g.appendChild(svgEl('rect', { x: xe + 1.4, y: cy - mouthW / 2, width: 4.2, height: mouthW, fill: 'none', stroke: '#5f5b52', 'stroke-width': 0.7 }));
      g.appendChild(svgEl('circle', { cx: xe + 15, cy, r: 6, fill: '#d32f2f', stroke: '#f7f6f2', 'stroke-width': 1.1 }));
      g.appendChild(svgEl('rect', { x: xe + 13.7, y: cy - 4, width: 2.6, height: 8, fill: '#f7f6f2' }));
    }
    art.appendChild(g);
  }

  // Reuses the exact same renderer used for tiles actually placed on
  // the grid (called with r=0, c=0 against a detached <g>, so it
  // never touches the live grid) — the preview is pixel-identical
  // to the real thing.
  function miniPreviewSVG(special) {
    const s = document.createElementNS(SVG_NS, "svg");
    s.setAttribute("viewBox", "0 0 " + CELL + " " + CELL);
    const tempArt = document.createElementNS(SVG_NS, "g");
    s.appendChild(tempArt);
    drawSpecialTile(tempArt, 0, 0, special, { preview: true }); // no neighbours in a drawer preview
    return s;
  }

  let currentTool = 'road'; // 'build' | 'road' | 'water' | 'path' | 'label' | 'pin'
  let roadMode = 'road';    // the Road slot paints 'road', 'rail' or 'highway' — tap it again for the next
  let waterBrush = 'water'; // the Water slot paints 'water', or a ground colour: 'grass' | 'dirt' | 'sand' | 'snow'
  let selectedPinColor = 'red'; // color the 📍 Pin tool stamps on a tap

  // The other end of the tunnel whose mouth is at (r, c): the first mouth further
  // along the line that opens back the other way, as { r, c } — or null, and then
  // the tunnel goes nowhere: its mouth is shut with a barrier, and nothing drives in.
  const TUNNEL_SIDE = { 'tunnel-n': 'N', 'tunnel-s': 'S', 'tunnel-e': 'E', 'tunnel-w': 'W' };
  const tunnelSide = (r, c) => (r >= 0 && r < ROWS && c >= 0 && c < COLS && grid[r][c].kind === 'special' && TUNNEL_SIDE[grid[r][c].special]) || null;
  function tunnelMate(r, c) {
    const d = tunnelSide(r, c);
    if (!d) return null;
    const far = OPPOSITE[d], [dr, dc] = DIRVEC[far];
    for (let rr = r + dr, cc = c + dc; rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS; rr += dr, cc += dc) if (tunnelSide(rr, cc) === far) return { r: rr, c: cc };
    return null;
  }
  // a square changed: a tunnel anywhere along its row or column may have gained or lost its other end
  function refreshTunnelsInLine(r, c) {
    for (let cc = 0; cc < COLS; cc++) if (cc !== c && /^[EW]$/.test(tunnelSide(r, cc) || '')) refreshTile(r, cc);
    for (let rr = 0; rr < ROWS; rr++) if (rr !== r && /^[NS]$/.test(tunnelSide(rr, c) || '')) refreshTile(rr, c);
  }

  // (the hills hold some squares flat: they must know, when one is done, that the map has changed — TERRAIN HEIGHTS)
  function setKind(r, c, kind, opts) { gridVer++; try { return setKind0(r, c, kind, opts); } finally { gridVer++; } }
  function setKind0(r, c, kind, opts) {
    if (kind === 'special' && opts && opts.special === 'lights') { nextLights(r, c); return; }        // 🚦 a junction's own lights: it stays a road
    if (kind !== 'road') delete grid[r][c].lights;
    if (kind === 'building' && opts && opts.symbol === '🅿️') { kind = 'special'; opts = { special: 'parking' }; }   // the 🅿️ chip lays a parking lot
    if (kind === 'special' && opts && opts.special === 'footbridge') opts = Object.assign({}, opts, { special: resolveFootbridge(r, c) });
    const cell = grid[r][c], wasTunnel = !!tunnelSide(r, c);
    cell.kind = kind;
    cell.symbol = opts && opts.symbol;
    cell.special = opts && opts.special;
    gridEpoch++;
    const rect = cellHit(r, c);
    const text = cellText(r, c);

    if (kind === 'building') {
      rect.dataset.hasBuilding = "1";
      text.textContent = opts.symbol;
      rect.setAttribute("fill", "var(--color-background-secondary)");
      rect.setAttribute("stroke", "var(--color-border-secondary)");
      rect.setAttribute("stroke-dasharray", "0");
    } else {
      delete rect.dataset.hasBuilding;
      text.textContent = "";
      text.setAttribute('x', c * CELL + CELL / 2); text.setAttribute('y', r * CELL + CELL / 2);
      rect.setAttribute("fill", "transparent");
      rect.setAttribute("stroke", "none");
      if (cell.pin) setPin(r, c, null); // a pin can't outlive the chip it sits on
    }

    if (kind === 'road' || kind === 'highway' || kind === 'rail' || kind === 'special' || kind === 'river') {
      refreshTileAndNeighbors(r, c);
    } else {
      cellRoadArt(r, c).innerHTML = "";
      refreshTileAndNeighbors(r, c);
    }
    // an overpass next door may now be an interchange, or not any more: the roads beyond it are drawn for that
    ['N', 'S', 'E', 'W'].forEach(d => { const a = r + DIRVEC[d][0], b = c + DIRVEC[d][1]; if (inGrid(a, b) && isOverpass(grid[a][b])) refreshTileAndNeighbors(a, b); });
    if (wasTunnel || tunnelSide(r, c)) refreshTunnelsInLine(r, c);
    scheduleStreetNames();
  }

  function clearCell(r, c) { gridVer++; try { return clearCell0(r, c); } finally { gridVer++; } }
  function clearCell0(r, c) {
    delete grid[r][c].lights;
    setKind(r, c, null);
  }

  // Laying road or track across what's already there:
  //  · road over track, or track over road → a level crossing;
  //  · road or track over water → a bridge / rail bridge.
  // `axis` ('NS' | 'EW') is the way the stroke is going, when known;
  // otherwise it's read from the squares around. Bridges, crossings,
  // tunnels and the like that are already there are left alone.
  function axisFrom(r, c, fn) {
    const n = cellExit(r - 1, c, 'S', fn), s = cellExit(r + 1, c, 'N', fn), e = cellExit(r, c + 1, 'W', fn), w = cellExit(r, c - 1, 'E', fn);
    const ns = (n ? 1 : 0) + (s ? 1 : 0), ew = (e ? 1 : 0) + (w ? 1 : 0);
    return ns > ew ? 'NS' : ew > ns ? 'EW' : null;
  }
  const CONNECT = { rail: railConnectsToward, river: riverConnectsToward,
    road: (cell, d) => cell.kind !== 'highway' && roadConnectsToward(cell, d),                   // (a highway alongside doesn't count as road)
    highway: (cell, d) => cell.kind === 'highway' || /^(overpass|foothighway)-/.test(cell.special || '') };
  function crossingSpecial(kind, under, ax) {
    if (kind === 'river') return (under === 'road' ? 'bridge-' : 'railbridge-') + (ax === 'EW' ? 'v' : 'h');      // water laid under a road or track: it's bridged (ax: the water's way)
    if (under === 'highway' || kind === 'highway') {                 // the highway always goes over
      const hwAx = kind === 'highway' ? ax : (ax === 'NS' ? 'EW' : 'NS');
      return 'overpass-' + (hwAx === 'EW' ? 'h' : 'v');
    }
    if (under === 'river') return (kind === 'road' ? 'bridge-' : 'railbridge-') + (ax === 'EW' ? 'h' : 'v');
    const track = kind === 'rail' ? ax : (ax === 'NS' ? 'EW' : 'NS');
    return 'railcross-' + (track === 'EW' ? 'h' : 'v');
  }
  function paintNetwork(r, c, kind, axis) {
    const cell = grid[r][c];
    if (cell.kind === 'building' || cell.kind === kind) return null;
    // (water across a straight piece of road or track: a bridge carries it over; a bend or a junction the water takes)
    const straight = () => { const f = CONNECT[cell.kind], n = cellExit(r - 1, c, 'S', f), s = cellExit(r + 1, c, 'N', f), e = cellExit(r, c + 1, 'W', f), w = cellExit(r, c - 1, 'E', f); return !((n || s) && (e || w)); };
    const crosses = ((kind === 'road' || kind === 'rail') && (cell.kind === 'river' || cell.kind === (kind === 'road' ? 'rail' : 'road')))
      || (kind === 'road' && cell.kind === 'highway') || (kind === 'highway' && cell.kind === 'road')
      || (kind === 'river' && (cell.kind === 'road' || cell.kind === 'rail') && straight());
    if (crosses) {
      const under = cell.kind;
      let ax = axis || axisFrom(r, c, CONNECT[kind]);
      if (!ax) { const u = axisFrom(r, c, CONNECT[under]); ax = u === 'NS' ? 'EW' : 'NS'; }   // across whatever is there
      setKind(r, c, 'special', { special: crossingSpecial(kind, under, ax) });
      return { r, c, kind, under };
    }
    if (cell.kind === 'special') return null;
    setKind(r, c, kind);
    return null;
  }
  // a crossing made earlier in this same stroke, now that we know which way the stroke went
  function reorientMade(made, axis) {
    if (!made || !axis) return;
    const sp = crossingSpecial(made.kind, made.under, axis), cell = grid[made.r][made.c];
    if (cell.kind === 'special' && cell.special !== sp) setKind(made.r, made.c, 'special', { special: sp });
  }
  // erasing road or track from a crossing or bridge leaves what was under it
  function unpaintNetwork(r, c, kind) {
    const cell = grid[r][c], sp = cell.special || '';
    if (cell.kind === 'special') {
      if (/^railcross-/.test(sp) && (kind === 'road' || kind === 'rail')) { setKind(r, c, kind === 'road' ? 'rail' : 'road'); return; }
      if (/^overpass-/.test(sp) && (kind === 'road' || kind === 'highway')) { setKind(r, c, kind === 'road' ? 'highway' : 'road'); return; }
      if (/^bridge-/.test(sp) && kind === 'road') { setKind(r, c, 'river'); return; }
      if (/^railbridge-/.test(sp) && kind === 'rail') { setKind(r, c, 'river'); return; }
      if (/^bridge-/.test(sp) && kind === 'river') { setKind(r, c, 'road'); return; }          // (erasing the water from under a bridge leaves the road)
      if (/^railbridge-/.test(sp) && kind === 'river') { setKind(r, c, 'rail'); return; }
      const carries = CONNECT[kind] && ['N', 'S', 'E', 'W'].some(d => CONNECT[kind](cell, d));
      if (!carries) return;
    }
    clearCell(r, c);
  }

  // Sets or clears the small colored pin overlaid on a building.
  // colorKey must match one of PIN_COLORS' keys, or be falsy to
  // remove the pin. Pins only make sense sitting on top of an actual
  // chip, so this doesn't touch grid[r][c].kind at all.
  function setPin(r, c, colorKey) {
    const cell = grid[r][c];
    cell.pin = colorKey || null;
    const pinEl = cellPin(r, c);
    if (!pinEl) return;
    if (cell.pin) {
      const info = PIN_COLORS.find(p => p.key === cell.pin);
      pinEl.textContent = PIN_SYMBOL;
      pinEl.style.filter = pinFilter(info);
      pinEl.style.pointerEvents = 'all';
    } else {
      pinEl.textContent = '';
      pinEl.style.filter = '';
      pinEl.style.pointerEvents = 'none';
    }
  }

  // A pin has its own small, separate hit target layered on top of
  // the building's own square, so it needs its own light gesture
  // handling rather than reusing attachCellInteraction: a plain tap
  // removes just the pin (never the building underneath), while path
  // or label tool clicks are handed off to the exact same functions
  // the cell itself would have called, so a pinned chip works as a
  // path endpoint or label target exactly like an unpinned one.
  function attachPinInteraction(pinEl, r, c) {
    let downX, downY, moved = false, pointerId = null;
    pinEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (currentTool === 'path') { handlePathClick(r, c); return; }
      if (currentTool === 'label') { placeLabelAtCell(r, c); return; }
      if (currentTool === 'pin') { handlePinClick(r, c); return; }
      downX = e.clientX; downY = e.clientY; moved = false;
      pointerId = e.pointerId;
      pinEl.setPointerCapture(e.pointerId);
    });
    pinEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) moved = true;
    });
    pinEl.addEventListener('pointerup', (e) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      if (!moved) setPin(r, c, null);
    });
    pinEl.addEventListener('pointercancel', () => { pointerId = null; });
  }

  function attachCellInteraction(rect) {
    const r = Number(rect.dataset.row), c = Number(rect.dataset.col);
    let mode = null;
    let moved = false;
    let startX, startY, ghost = null;
    let pointerId = null;
    let lastR = r, lastC = c, made = null;            // the square the stroke last laid, and any crossing it made there
    const strokeAxis = (tr, tc) => tr !== lastR && tc === lastC ? 'NS' : tr === lastR && tc !== lastC ? 'EW' : null;

    rect.addEventListener('pointerdown', (e) => {
      e.preventDefault();

      if (currentTool === 'path') {
        handlePathClick(r, c);
        return;
      }

      if (currentTool === 'label') {
        placeLabelAtCell(r, c);
        return;
      }

      if (currentTool === 'pin') {
        handlePinClick(r, c);
        return;
      }

      // Build tool: placed chips and special tiles can still be moved or
      // removed; anywhere else, a tap puts the chosen place or special
      // square there (the one picked last in the drawer: the badge on the
      // 🏗️ slot), and a drag puts one on each square it crosses, as Road
      // and Water paint.
      if (currentTool === 'build') {
        const k = grid[r][c].kind;
        if (k !== 'building' && k !== 'special') {
          if (!activeBuildChip) { flashProblem(r, c, 'Pick a place in 🏗️ Build first'); return; }
          moved = false; startX = e.clientX; startY = e.clientY; pointerId = e.pointerId; rect.setPointerCapture(e.pointerId);
          dropBuildChipAt(activeBuildChip, r, c);
          // (followed from the window: putting a place down redraws its square, which can drop the pointer's capture)
          let lr = r, lc = c; const id = e.pointerId;
          const mv = ev => {
            if (ev.pointerId !== id) return;
            const hit = document.elementsFromPoint(ev.clientX, ev.clientY).find(el => el.classList && el.classList.contains('cell-hit'));
            if (!hit) return;
            const tr = Number(hit.dataset.row), tc = Number(hit.dataset.col);
            if (tr === lr && tc === lc) return; lr = tr; lc = tc;
            if (activeBuildChip && grid[tr][tc].kind !== 'building' && grid[tr][tc].kind !== 'special') dropBuildChipAt(activeBuildChip, tr, tc);
          };
          const up = ev => { if (ev.pointerId !== id) return; window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); };
          window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
          pointerId = null; mode = null;
          return;
        }
      }

      moved = false;
      startX = e.clientX; startY = e.clientY;
      pointerId = e.pointerId;
      rect.setPointerCapture(e.pointerId);

      // Ground colour brushes: paint (or, starting on the same colour,
      // erase back to grass) on any square, whatever is on it — the
      // road, river or place there is left completely alone.
      if (currentTool === 'water' && waterBrush === 'raise') return;          // ⛰️ Raise/Lower: only on the 3D map (house-city-three.js)
      if (currentTool === 'water' && waterBrush !== 'water') {
        const same = waterBrush !== 'grass' && grid[r][c].terrain === waterBrush;
        mode = same ? 'terrain-erase' : 'terrain-paint';
        setTerrain(r, c, same ? 'grass' : waterBrush);
        return;
      }

      const cell = grid[r][c];
      const paintKind = currentTool === 'water' ? 'river' : roadMode;
      if (cell.kind === 'building') {
        mode = 'building-drag';
      } else if (cell.kind === 'special') {
        mode = 'special-drag';
      } else if (cell.kind === paintKind) {
        // Starting on a tile of the same kind is ambiguous: it may be the
        // start of an erase, or of a new branch drawn out of an existing
        // road. Wait for the drag to reach the next tile: if that tile
        // has the same kind, it's an erase (this tile and that one go);
        // otherwise it's painting, and this tile stays. A plain tap with
        // no drag still erases this one tile (see pointerup).
        mode = paintKind + '-pending';
      } else {
        // empty, or occupied by another network (road, rail, water) —
        // paint over it, replacing whichever was there
        mode = paintKind + '-paint';
        lastR = r; lastC = c;
        made = paintNetwork(r, c, paintKind, null);
      }
      lastR = r; lastC = c;
    });

    rect.addEventListener('pointermove', (e) => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;

      if (mode === 'building-drag') {
        if (!moved) {
          if (Math.hypot(dx, dy) < 6) return;
          moved = true;
          const screenRect = rect.getBoundingClientRect();
          ghost = document.createElement('div');
          ghost.className = 'chip dragging';
          ghost.textContent = grid[r][c].symbol;
          ghost.style.width = (screenRect.width * 0.8) + 'px';
          ghost.style.height = (screenRect.height * 0.8) + 'px';
          document.body.appendChild(ghost);
        }
        if (ghost) {
          ghost.style.left = (e.clientX - ghost.offsetWidth / 2) + 'px';
          ghost.style.top = (e.clientY - ghost.offsetHeight / 2) + 'px';
        }
        return;
      }

      if (mode === 'special-drag') {
        if (!moved) {
          if (Math.hypot(dx, dy) < 6) return;
          moved = true;
          const screenRect = rect.getBoundingClientRect();
          ghost = document.createElement('div');
          ghost.className = 'stamp-chip dragging';
          ghost.appendChild(miniPreviewSVG(grid[r][c].special));
          ghost.style.width = (screenRect.width * 0.8) + 'px';
          ghost.style.height = (screenRect.height * 0.8) + 'px';
          document.body.appendChild(ghost);
        }
        if (ghost) {
          ghost.style.left = (e.clientX - ghost.offsetWidth / 2) + 'px';
          ghost.style.top = (e.clientY - ghost.offsetHeight / 2) + 'px';
        }
        return;
      }

      if (mode === 'terrain-paint' || mode === 'terrain-erase') {
        if (!moved && Math.hypot(dx, dy) >= 6) moved = true;
        const els = document.elementsFromPoint(e.clientX, e.clientY);
        const targetRect = els.find(el => el.classList && el.classList.contains('cell-hit'));
        if (!targetRect) return;
        const tr = Number(targetRect.dataset.row), tc = Number(targetRect.dataset.col);
        if (mode === 'terrain-paint') setTerrain(tr, tc, waterBrush);
        else if (grid[tr][tc].terrain === waterBrush) setTerrain(tr, tc, 'grass');
        return;
      }

      if (mode && mode.endsWith('-pending')) {
        const els = document.elementsFromPoint(e.clientX, e.clientY);
        const targetRect = els.find(el => el.classList && el.classList.contains('cell-hit'));
        if (!targetRect) return;
        const tr = Number(targetRect.dataset.row), tc = Number(targetRect.dataset.col);
        if (tr === r && tc === c) return;            // still on the starting tile
        moved = true;
        const paintKind = mode.split('-')[0];
        const next = grid[tr][tc];
        if (next.kind === paintKind) {
          mode = paintKind + '-erase';
          clearCell(r, c);
          clearCell(tr, tc);
        } else {
          mode = paintKind + '-paint';
          const ax = strokeAxis(tr, tc);
          made = paintNetwork(tr, tc, paintKind, ax);
          lastR = tr; lastC = tc;
        }
        return;
      }

      if (mode && (mode.endsWith('-paint') || mode.endsWith('-erase'))) {
        if (!moved && Math.hypot(dx, dy) >= 6) moved = true;
        const els = document.elementsFromPoint(e.clientX, e.clientY);
        const targetRect = els.find(el => el.classList && el.classList.contains('cell-hit'));
        if (!targetRect) return;
        const tr = Number(targetRect.dataset.row), tc = Number(targetRect.dataset.col);
        const cell = grid[tr][tc];
        const paintKind = mode.split('-')[0];
        if (mode.endsWith('paint')) {
          if (tr === lastR && tc === lastC) return;
          const ax = strokeAxis(tr, tc);
          reorientMade(made, ax);                        // the square we came from, if it was a crossing
          if (cell.kind !== 'building' && cell.kind !== paintKind) made = paintNetwork(tr, tc, paintKind, ax);
          else made = null;
          lastR = tr; lastC = tc;
        } else if (mode.endsWith('erase') && (cell.kind === paintKind || cell.kind === 'special')) {
          unpaintNetwork(tr, tc, paintKind);
        }
      }
    });

    rect.addEventListener('pointerup', (e) => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      pointerId = null;

      // tap (never left the starting tile) on a tile of the same kind → erase it
      if (mode && mode.endsWith('-pending')) {
        clearCell(r, c);
        mode = null;
        return;
      }

      if (mode === 'building-drag') {
        if (!moved) {
          clearCell(r, c);
        } else if (ghost) {
          ghost.remove(); ghost = null;
          const els = document.elementsFromPoint(e.clientX, e.clientY);
          const dropRect = els.find(el => el.classList && el.classList.contains('cell-hit'));
          if (!dropRect) {
            // dropped off the grid entirely → remove the chip
            clearCell(r, c);
          } else {
            const tr = Number(dropRect.dataset.row), tc = Number(dropRect.dataset.col);
            if (tr === r && tc === c) {
              // dropped back on itself → no change
            } else if (grid[tr][tc].kind !== 'building' && tryPlace(tr, tc, 'building', { symbol: grid[r][c].symbol }, [[r, c, { kind: null }]])) {
              // empty, road, river, or special tile → place here,
              // replacing whatever road/river tile was underneath
              const symbol = grid[r][c].symbol;
              clearCell(r, c);
              clearCell(tr, tc);
              setKind(tr, tc, 'building', { symbol });
            }
            // dropped on another building → invalid move, snap back (no-op)
          }
        }
      }

      if (mode === 'special-drag') {
        if (!moved) {
          clearCell(r, c);
        } else if (ghost) {
          ghost.remove(); ghost = null;
          const els = document.elementsFromPoint(e.clientX, e.clientY);
          const dropRect = els.find(el => el.classList && el.classList.contains('cell-hit'));
          if (!dropRect) {
            // dropped off the grid entirely → remove the tile
            clearCell(r, c);
          } else {
            const tr = Number(dropRect.dataset.row), tc = Number(dropRect.dataset.col);
            if (tr === r && tc === c) {
              // dropped back on itself → no change
            } else if (grid[tr][tc].kind !== 'building' && tryPlace(tr, tc, 'special', { special: grid[r][c].special }, [[r, c, { kind: null }]])) {
              // empty, road, river, or another special tile → move
              // here, replacing whatever was underneath
              const special = grid[r][c].special;
              clearCell(r, c);
              clearCell(tr, tc);
              setKind(tr, tc, 'special', { special });
            }
            // dropped on a building → invalid move, snap back (no-op)
          }
        }
      }

      mode = null;
      moved = false;
    });

    rect.addEventListener('pointercancel', () => {
      if (ghost) { ghost.remove(); ghost = null; }
      pointerId = null; mode = null; moved = false;
    });
  }

  function buildPlacePool() {
    const container = UI('placePool');
    PLACE_CHIPS.forEach((sym) => {
      const chip = document.createElement('div');
      chip.className = 'chip place-chip';
      chip.dataset.symbol = sym;
      const name = PLACE_NAMES[sym] || '';
      chip.innerHTML = `<span class="place-chip-emoji" aria-hidden="true">${sym}</span>` +
                       `<span class="place-chip-name">${name}</span>`;
      chip.title = name;
      attachPoolChipEvents(chip);
      container.appendChild(chip);
    });
  }

  function attachPoolChipEvents(chip) {
    let dragGhost = null, moved = false, startX, startY, offsetX, offsetY, pointerId = null;

    chip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      moved = false;
      startX = e.clientX; startY = e.clientY;
      pointerId = e.pointerId;
      chip.setPointerCapture(e.pointerId);
    });

    chip.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (!moved) {
        if (Math.hypot(dx, dy) < 6) return;
        moved = true;
        const rect = chip.getBoundingClientRect();
        offsetX = startX - rect.left; offsetY = startY - rect.top;
        // captioned place chips shrink to a plain emoji tile while
        // dragging, so centre that tile under the pointer
        if (chip.classList.contains('place-chip')) { offsetX = 23; offsetY = 23; }
        collapseDrawerForDrag(); // get the drawer out of the way of the grid
        dragGhost = chip.cloneNode(true);
        dragGhost.classList.add('dragging');
        dragGhost.style.width = rect.width + 'px';
        dragGhost.style.height = rect.height + 'px';
        document.body.appendChild(dragGhost);
      }
      if (dragGhost) {
        dragGhost.style.left = (e.clientX - offsetX) + 'px';
        dragGhost.style.top = (e.clientY - offsetY) + 'px';
      }
    });

    chip.addEventListener('pointerup', (e) => {
      if (e.pointerId !== pointerId) return;
      // Reset before branching so a `return` below can never skip
      // this — otherwise the stale pointerId lets a later mouse
      // hover (no button held) be mistaken for a new drag, spawning
      // a ghost that's abandoned the moment the cursor leaves the chip.
      pointerId = null;
      const wasMoved = moved;
      moved = false;
      setActiveBuildChip({ type: 'place', value: chip.dataset.symbol });
      if (wasMoved && dragGhost) {
        const els = document.elementsFromPoint(e.clientX, e.clientY);
        const dropRect = els.find(el => el.classList && el.classList.contains('cell-hit'));
        if (dropRect) {
          const r = Number(dropRect.dataset.row), c = Number(dropRect.dataset.col);
          if (grid[r][c].kind !== 'building' && tryPlace(r, c, 'building', { symbol: chip.dataset.symbol })) {
            clearCell(r, c); // remove any road/river/special tile first
            setKind(r, c, 'building', { symbol: chip.dataset.symbol });
          }
        }
        dragGhost.remove(); dragGhost = null; endDrawerDrag();
      } else if (!wasMoved) {
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            if (grid[r][c].kind === null && !placementProblem(r, c, { kind: 'building', symbol: chip.dataset.symbol })) { setKind(r, c, 'building', { symbol: chip.dataset.symbol }); return; }
          }
        }
      }
    });

    chip.addEventListener('pointercancel', () => {
      if (dragGhost) { dragGhost.remove(); dragGhost = null; endDrawerDrag(); }
      pointerId = null; moved = false;
    });
  }

  function attachStampChipEvents(chip) {
    let dragGhost = null, moved = false, startX, startY, offsetX, offsetY, pointerId = null;

    chip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      moved = false;
      startX = e.clientX; startY = e.clientY;
      pointerId = e.pointerId;
      chip.setPointerCapture(e.pointerId);
    });

    chip.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (!moved) {
        if (Math.hypot(dx, dy) < 6) return;
        moved = true;
        const rect = chip.getBoundingClientRect();
        offsetX = startX - rect.left; offsetY = startY - rect.top;
        collapseDrawerForDrag(); // get the drawer out of the way of the grid
        dragGhost = chip.cloneNode(true);
        dragGhost.classList.add('dragging');
        dragGhost.style.width = rect.width + 'px';
        dragGhost.style.height = rect.height + 'px';
        document.body.appendChild(dragGhost);
      }
      if (dragGhost) {
        dragGhost.style.left = (e.clientX - offsetX) + 'px';
        dragGhost.style.top = (e.clientY - offsetY) + 'px';
      }
    });

    chip.addEventListener('pointerup', (e) => {
      if (e.pointerId !== pointerId) return;
      // Reset before branching — see attachPoolChipEvents for why.
      pointerId = null;
      const wasMoved = moved;
      moved = false;
      setActiveBuildChip({ type: 'special', value: chip.dataset.special });
      if (wasMoved && dragGhost) {
        const els = document.elementsFromPoint(e.clientX, e.clientY);
        const dropRect = els.find(el => el.classList && el.classList.contains('cell-hit'));
        if (dropRect) {
          const r = Number(dropRect.dataset.row), c = Number(dropRect.dataset.col);
          if (grid[r][c].kind !== 'building' && tryPlace(r, c, 'special', { special: chip.dataset.special })) {
            setKind(r, c, 'special', { special: chip.dataset.special });
          }
        }
        dragGhost.remove(); dragGhost = null; endDrawerDrag();
      } else if (!wasMoved) {
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            if (grid[r][c].kind === null && !placementProblem(r, c, { kind: 'special', special: chip.dataset.special })) { setKind(r, c, 'special', { special: chip.dataset.special }); return; }
          }
        }
      }
    });

    chip.addEventListener('pointercancel', () => {
      if (dragGhost) { dragGhost.remove(); dragGhost = null; endDrawerDrag(); }
      pointerId = null; moved = false;
    });
  }

  /* ═══════════════ BUILD SLOT: active chip ═══════════════ */
  // Whichever chip was last picked from the Build drawer (tapped or
  // dragged) becomes the "active chip". It shows as a small badge on the
  // 🏗️ Build slot, and dragging from the slot itself drops another copy
  // of it — no need to open the drawer again. A plain tap on the slot
  // still just selects Build / shows or hides its drawer.
  let activeBuildChip = null; // { type: 'place' | 'special', value }

  function setActiveBuildChip(ch) {
    activeBuildChip = ch;
    document.querySelectorAll('#placePool .chip, #stampPool .stamp-chip').forEach(el => {
      const on = (ch.type === 'place' && el.dataset.symbol === ch.value) || (ch.type === 'special' && el.dataset.special === ch.value);
      el.classList.toggle('is-selected', on);
    });
    const slot = UIslot('build');
    let badge = slot.querySelector('.slot-badge');
    if (!badge) { badge = document.createElement('span'); badge.className = 'slot-badge'; badge.setAttribute('aria-hidden', 'true'); slot.appendChild(badge); }
    badge.innerHTML = '';
    if (ch.type === 'place') badge.textContent = ch.value;
    else badge.appendChild(miniPreviewSVG(ch.value));
    const name = ch.type === 'place' ? (PLACE_NAMES[ch.value] || ch.value).replace(/\u00AD/g, '') : SPECIAL_TYPES[ch.value].label.toLowerCase();
    slot.title = `Build — drag from here to add another ${name}`;
    slot.setAttribute('aria-label', `Build (active: ${name})`);
  }

  function makeBuildGhost(ch) {
    const g = document.createElement('div');
    if (ch.type === 'place') { g.className = 'chip dragging'; g.textContent = ch.value; }
    else { g.className = 'stamp-chip dragging'; g.appendChild(miniPreviewSVG(ch.value)); }
    g.style.width = '46px'; g.style.height = '46px';
    document.body.appendChild(g);
    return g;
  }

  function dropBuildChipAt(ch, r, c) {
    if (grid[r][c].kind === 'building') return; // same rule as dropping from the drawer
    if (!tryPlace(r, c, ch.type === 'place' ? 'building' : 'special', ch.type === 'place' ? { symbol: ch.value } : { special: ch.value })) return;
    if (ch.type === 'place') { clearCell(r, c); setKind(r, c, 'building', { symbol: ch.value }); }
    else setKind(r, c, 'special', { special: ch.value });
  }

  function attachBuildSlotDrag(slot) {
    let pointerId = null, startX = 0, startY = 0, ghost = null;
    slot.addEventListener('pointerdown', (e) => {
      if (!activeBuildChip) return;
      pointerId = e.pointerId; startX = e.clientX; startY = e.clientY;
      slot.setPointerCapture(e.pointerId);
    });
    slot.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      if (!ghost) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
        ghost = makeBuildGhost(activeBuildChip);
      }
      ghost.style.left = (e.clientX - 23) + 'px';
      ghost.style.top = (e.clientY - 23) + 'px';
    });
    const finish = (e, drop) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      if (!ghost) return;
      ghost.remove(); ghost = null;
      // A mouse drag still ends in a click on the slot; ignore it so it
      // doesn't toggle the drawer. (Touch drags usually send no click at
      // all, so a time window is safer than a flag that might linger.)
      slot._dragEndedAt = performance.now();
      if (!drop) return;
      const els = document.elementsFromPoint(e.clientX, e.clientY);
      const hit = els.find(el => el.classList && el.classList.contains('cell-hit'));
      if (hit) dropBuildChipAt(activeBuildChip, Number(hit.dataset.row), Number(hit.dataset.col));
    };
    slot.addEventListener('pointerup', e => finish(e, true));
    slot.addEventListener('pointercancel', e => finish(e, false));
  }

  /* 🛣️ 🌊 Road and Water (and the ground colours) work the Build way too: drag from the slot and let go on a square to
     lay one square of whatever the slot shows there (the road, track or highway it's on; water, or a ground colour). */
  function attachPaintSlotDrag(slot, tool) {
    let pointerId = null, startX = 0, startY = 0, ghost = null;
    slot.addEventListener('pointerdown', (e) => {
      if (tool === 'water' && waterBrush === 'raise') return;                   // (⛰️ Raise/Lower has no square to drop)
      pointerId = e.pointerId; startX = e.clientX; startY = e.clientY;
      slot.setPointerCapture(e.pointerId);
    });
    slot.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      if (!ghost) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
        ghost = document.createElement('div'); ghost.className = 'chip dragging';
        const em = slot.querySelector('.slot-emoji'); ghost.textContent = em ? em.textContent : '';
        ghost.style.width = '46px'; ghost.style.height = '46px'; document.body.appendChild(ghost);
      }
      ghost.style.left = (e.clientX - 23) + 'px';
      ghost.style.top = (e.clientY - 23) + 'px';
    });
    const finish = (e, drop) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      if (!ghost) return;
      ghost.remove(); ghost = null;
      slot._dragEndedAt = performance.now();                                     // (not a tap on the slot)
      if (!drop) return;
      const els = document.elementsFromPoint(e.clientX, e.clientY);
      const hit = els.find(el => el.classList && el.classList.contains('cell-hit'));
      if (!hit) return;
      const r = Number(hit.dataset.row), c = Number(hit.dataset.col);
      if (tool === 'water' && waterBrush !== 'water') { setTerrain(r, c, waterBrush); return; }
      const kind = tool === 'water' ? 'river' : roadMode;
      if (grid[r][c].kind === 'building') { flashProblem(r, c, 'There’s a place there'); return; }
      paintNetwork(r, c, kind, null);
    };
    slot.addEventListener('pointerup', e => finish(e, true));
    slot.addEventListener('pointercancel', e => finish(e, false));
  }

  function buildStampPool() {
    const container = UI('stampPool');
    Object.keys(SPECIAL_TYPES).forEach(key => {
      if (SPECIAL_TYPES[key].hidden) return;
      const chip = document.createElement('div');
      chip.className = 'stamp-chip';
      chip.dataset.special = key;
      chip.title = SPECIAL_TYPES[key].label;
      chip.appendChild(miniPreviewSVG(key));
      attachStampChipEvents(chip);
      container.appendChild(chip);
    });
  }

  function attachPinChipEvents(chip) {
    let dragGhost = null, moved = false, startX, startY, offsetX, offsetY, pointerId = null;
    const colorKey = chip.dataset.pinColor;

    chip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      moved = false;
      startX = e.clientX; startY = e.clientY;
      pointerId = e.pointerId;
      chip.setPointerCapture(e.pointerId);
    });

    chip.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (!moved) {
        if (Math.hypot(dx, dy) < 6) return;
        moved = true;
        const rect = chip.getBoundingClientRect();
        offsetX = startX - rect.left; offsetY = startY - rect.top;
        collapseDrawerForDrag(); // get the drawer out of the way of the grid
        dragGhost = chip.cloneNode(true);
        dragGhost.classList.add('dragging');
        dragGhost.style.width = rect.width + 'px';
        dragGhost.style.height = rect.height + 'px';
        document.body.appendChild(dragGhost);
      }
      if (dragGhost) {
        dragGhost.style.left = (e.clientX - offsetX) + 'px';
        dragGhost.style.top = (e.clientY - offsetY) + 'px';
      }
    });

    chip.addEventListener('pointerup', (e) => {
      if (e.pointerId !== pointerId) return;
      // Reset before branching — see attachPoolChipEvents for why.
      pointerId = null;
      const wasMoved = moved;
      moved = false;
      if (wasMoved && dragGhost) {
        const els = document.elementsFromPoint(e.clientX, e.clientY);
        const dropRect = els.find(el => el.classList && el.classList.contains('cell-hit'));
        if (dropRect) {
          const r = Number(dropRect.dataset.row), c = Number(dropRect.dataset.col);
          // pins only make sense stacked on an existing chip
          if (grid[r][c].kind === 'building') setPin(r, c, colorKey);
        }
        dragGhost.remove(); dragGhost = null; endDrawerDrag();
      } else if (!wasMoved) {
        selectPinColor(colorKey);
      }
    });

    chip.addEventListener('pointercancel', () => {
      if (dragGhost) { dragGhost.remove(); dragGhost = null; endDrawerDrag(); }
      pointerId = null; moved = false;
    });
  }

  // Taps with the 📍 Pin tool: put the selected color on a place, swap
  // an existing pin to the selected color, or — tapping a pin of the
  // selected color — take it off again. Empty squares are ignored.
  function handlePinClick(r, c) {
    if (grid[r][c].kind !== 'building') return;
    setPin(r, c, grid[r][c].pin === selectedPinColor ? null : selectedPinColor);
  }

  function selectPinColor(key) {
    selectedPinColor = key;
    document.querySelectorAll('#pinPool .chip').forEach(ch => {
      const on = ch.dataset.pinColor === key;
      ch.classList.toggle('is-selected', on);
      ch.setAttribute('aria-checked', String(on));
    });
  }

  function buildPinPool() {
    const container = UI('pinPool');
    container.setAttribute('role', 'radiogroup');
    container.setAttribute('aria-label', 'Pin color');
    PIN_COLORS.forEach(info => {
      const chip = document.createElement('div');
      chip.className = 'chip';
      chip.setAttribute('role', 'radio');
      chip.dataset.pinColor = info.key;
      chip.title = info.label + ' pin';
      // tint only the emoji, so the chip's selection ring keeps its own color
      const glyph = document.createElement('span');
      glyph.textContent = PIN_SYMBOL;
      glyph.style.filter = pinFilter(info);
      chip.appendChild(glyph);
      attachPinChipEvents(chip);
      container.appendChild(chip);
    });
  }

  buildPlacePool();
  buildStampPool();
  buildPinPool();
  selectPinColor(selectedPinColor);

  UI('clearPinsBtn').addEventListener('click', () => {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c].pin) setPin(r, c, null);
  });

  UI('clearAllBtn').addEventListener('click', () => {
    clearAllPaths();
    clearAllLabels();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { clearCell(r, c); delete grid[r][c].terrain; }
    renderTerrain(); setHeights(null);
    UI('optionsDialog').close();
  });

  // Grid resize controls
  const colsSelect = UI('colsSelect');
  const rowsSelect = UI('rowsSelect');
  for (let n = 3; n <= 24; n++) {
    const optC = document.createElement('option'); optC.value = n; optC.textContent = n;
    if (n === COLS) optC.selected = true;
    colsSelect.appendChild(optC);
    const optR = document.createElement('option'); optR.value = n; optR.textContent = n;
    if (n === ROWS) optR.selected = true;
    rowsSelect.appendChild(optR);
  }
  UI('resizeBtn').addEventListener('click', () => {
    resizeGrid(Number(colsSelect.value), Number(rowsSelect.value));
    UI('optionsDialog').close();
  });

  /* ═══════════════════ PATHFINDING (Dijkstra) ═══════════════════ */

  const PATH_COLORS = [
    { emoji: "⚪", name: "white", hex: "#f2f2f2" },
    { emoji: "⚫", name: "black", hex: "#1a1a1a" },
    { emoji: "🔴", name: "red", hex: "#e53935" },
    { emoji: "🔵", name: "blue", hex: "#1e88e5" },
    { emoji: "🟤", name: "brown", hex: "#8d6e63" },
    { emoji: "🟣", name: "purple", hex: "#8e24aa" },
    { emoji: "🟢", name: "green", hex: "#43a047" },
    { emoji: "🟡", name: "yellow", hex: "#fdd835" },
    { emoji: "🟠", name: "orange", hex: "#fb8c00" }
  ];

  const DIRVEC = { N: [-1, 0], S: [1, 0], E: [0, 1], W: [0, -1] };
  function cellKey(r, c) { return r + ',' + c; }

  const pathColorSelect = UI('pathColorSelect');
  PATH_COLORS.forEach((pc, i) => {
    const opt = document.createElement('option');
    opt.value = pc.name;
    opt.textContent = `${pc.emoji} ${pc.name}`;
    pathColorSelect.appendChild(opt);
  });

  const pathStatus = UI('pathStatus');

  let pendingStart = null; // { r, c } of the first clicked building

  /* ═══════════════ LABEL TOOL (street names) ═══════════════ */

  let labelOrientation = 'h'; // 'h' or 'v'
  const activeLabels = []; // { group }

  const labelOrientBtn = UI('labelOrientToggle');
  const labelTextInput = UI('labelTextInput');
  const labelStatus = UI('labelStatus');

  labelOrientBtn.addEventListener('click', () => {
    labelOrientation = labelOrientation === 'h' ? 'v' : 'h';
    labelOrientBtn.textContent = labelOrientation === 'h' ? "↔️ Horizontal" : "↕️ Vertical";
  });

  // the street names: a layer of their own right above the squares (the roads), so
  // the routes, the cars, the people and everything else that moves go over them —
  // in either rendering style, whatever the page's labelsUnderTraffic says
  function getStreetLabelLayer() {
    let layer = qsMain('#streetLabelLayer');
    if (!layer) {
      layer = document.createElementNS(SVG_NS, "g");
      layer.setAttribute("id", "streetLabelLayer");
      const cells = Element.prototype.querySelectorAll.call(svg, ':scope > g[data-row]');
      const last = cells[cells.length - 1];
      if (last) svg.insertBefore(layer, last.nextSibling); else svg.appendChild(layer);
    }
    return layer;
  }
  function getLabelLayer() {
    let layer = qsMain('#labelLayer');
    if (!layer) {
      layer = document.createElementNS(SVG_NS, "g");
      layer.setAttribute("id", "labelLayer");
      svg.appendChild(layer); // appended last, so labels render over the map (and, unless labelsUnderTraffic, over the traffic: syncOverlay)
    }
    return layer;
  }

  // Converts a pointer event's screen coordinates into the SVG's own
  // coordinate space, so a dragged label can follow the pointer
  // exactly regardless of how the SVG is scaled on the page.
  function screenToSvgPoint(clientX, clientY) {
    if (cam && cam.shift && cam.want) {          // mid camera shift: worked out from the view itself (getScreenCTM may not see CSS transforms)
      const r = viewRect(), g = cam.want;
      return { x: g.x0 + (clientX - r.left - g.ox) / g.s, y: g.y0 + (clientY - r.top - g.oy) / g.s };
    }
    const pt = svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: clientX, y: clientY };
    const svgPt = pt.matrixTransform(ctm.inverse());
    return { x: svgPt.x, y: svgPt.y };
  }

  /* ═══════════ Pan, zoom and full screen ═══════════
     The view is the SVG's viewBox: a zoom factor (1 = whole grid fits) and
     the grid point at the centre of the screen. Hit-testing works through
     elementsFromPoint and getScreenCTM, which both follow the viewBox, so the
     tools need no changes.
       · mouse: wheel zooms at the pointer; right/middle button or Space +
         drag pans; Shift + wheel (or a sideways trackpad swipe) pans
       · touch: two fingers pinch and pan. A first finger is held back for
         a moment so a second one can join without painting a road; with
         Path or Pin a one-finger drag pans while zoomed in. */
  var mapView = null;
  /* ── The camera shift ──
     Moving the view without zooming (the camera following the car, a pan)
     used to set a new viewBox every frame, and a new viewBox repaints the
     whole map. Now the map is drawn once over a bigger area (twice the view
     each way), and the view is moved with a CSS transform on the SVGs, which
     the browser does without repainting anything. When the view gets near
     the edge of that area, the area is drawn again around it (every couple
     of seconds while driving). A moment after the view stops moving, it goes
     back to an exact viewBox with no transform, so a still map is exactly as
     before. A zoom, a resize or full screen always sets the view exactly. */
  var cam = { shift: false, k: 2, tx: 0, ty: 0, want: null, last: null, timer: 0, wrapOverflow: null };
  // the map's box on the screen as laid out, without the shift's transform
  function viewRect() {
    // the map turned round the car (house-drive.js, "car up"): its box as laid out, not as turned
    const rotor = camBox && camBox.parentNode && camBox.parentNode.id === 'mapRotor' && camBox.parentNode.style.transform ? camBox.parentNode : null;
    if (rotor) {
      const pr = rotor.parentNode.getBoundingClientRect(), width = svg.clientWidth || rotor.clientWidth, height = svg.clientHeight || rotor.clientHeight;
      return { left: pr.left, top: pr.top, width, height, right: pr.left + width, bottom: pr.top + height, x: pr.left, y: pr.top };
    }
    const r = svg.getBoundingClientRect();
    if (!cam || !cam.shift) return r;
    const left = r.left - cam.tx, top = r.top - cam.ty, width = r.width / cam.k, height = r.height / cam.k;
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top };
  }
  function endShift() {
    if (!cam.shift) return;
    cam.shift = false; cam.tx = cam.ty = 0;
    camBox.style.transform = ''; camBox.style.willChange = '';
    const par = camBox.parentNode;
    if (par && cam.wrapOverflow !== null) { par.style.overflow = cam.wrapOverflow; cam.wrapOverflow = null; }
  }
  // the view's window x0 y0 w h (map units), in a box bw × bh (px): set it exactly, or by a shift
  function setView(x0, y0, w, h, bw, bh, shiftOk) {
    const s = Math.min(bw / w, bh / h), ox = (bw - w * s) / 2, oy = (bh - h * s) / 2;
    const want = { x0, y0, w, h, s, ox, oy };
    clearTimeout(cam.timer);
    if (!shiftOk) {
      endShift();
      cam.want = want;
      svg.setAttribute('viewBox', `${x0.toFixed(2)} ${y0.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
      return;
    }
    const k = cam.k, ew = w * k, eh = h * k, edge = 0.04;
    let e = cam.shift && cam.area;
    const fx = e ? (x0 - e.x0) / (ew - w) : 0.5, fy = e ? (y0 - e.y0) / (eh - h) : 0.5;
    if (!e || fx < edge || fx > 1 - edge || fy < edge || fy > 1 - edge) {
      // (re)draw the bigger area, centred on the view
      e = cam.area = { x0: x0 + w / 2 - ew / 2, y0: y0 + h / 2 - eh / 2 };
      svg.setAttribute('viewBox', `${e.x0.toFixed(2)} ${e.y0.toFixed(2)} ${ew.toFixed(2)} ${eh.toFixed(2)}`);
      if (!cam.shift) {
        cam.shift = true;
        camBox.style.willChange = 'transform';
        const par = camBox.parentNode;
        if (par) { cam.wrapOverflow = par.style.overflow; par.style.overflow = 'hidden'; }   // the bigger drawing stays inside the map's frame
      }
    }
    // after scale(k) about the top left corner, the view's corner must land on the box's
    cam.tx = ox - k * ox - (x0 - e.x0) * s;
    cam.ty = oy - k * oy - (y0 - e.y0) * s;
    camBox.style.transform = `translate(${cam.tx.toFixed(2)}px, ${cam.ty.toFixed(2)}px) scale(${k})`;
    cam.want = want;
    // a moment after it stops moving: back to an exact view
    cam.timer = setTimeout(() => { if (!cam.shift || !cam.want) return; const g = cam.want, r = viewRect(); setView(g.x0, g.y0, g.w, g.h, r.width, r.height, false); syncOverlay(); }, 350);
  }
  const ZOOM_MAX = 6, TOUCH_HOLD = 120;
  function viewSize(z) {
    const W = COLS * CELL, H = ROWS * CELL, full = document.body.classList.contains('map-full');
    const r = viewRect();
    const ew = r.width || W, eh = full ? (r.height || H) : ew * H / W;
    const ppu = Math.min(ew / W, eh / H) * z;     // screen pixels per map unit
    return { w: ew / ppu, h: eh / ppu, ppu, W, H };
  }
  function resetMapView() { if (mapView) { mapView.z = 1; mapView.cx = null; mapView.cy = null; applyMapView(); } }
  function applyMapView() {
    if (!mapView) return;
    const full = document.body.classList.contains('map-full');
    svg.style.aspectRatio = full ? '' : `${COLS} / ${ROWS}`;
    const v = mapView, { w, h, W, H } = viewSize(v.z);
    if (v.cx == null) { v.cx = W / 2; v.cy = H / 2; }
    v.cx = w >= W ? W / 2 : Math.max(w / 2, Math.min(W - w / 2, v.cx));
    v.cy = h >= H ? H / 2 : Math.max(h / 2, Math.min(H - h / 2, v.cy));
    // only moved (same zoom, same box, still zoomed in): a camera shift; anything else: exactly
    const r = viewRect(), L = cam.last;
    const moveOnly = !classicRender && !!L && v.z > 1.001 && L.full === full && Math.abs(L.w - w) < 1e-6 && Math.abs(L.h - h) < 1e-6 &&
      Math.abs(L.bw - r.width) < 0.5 && Math.abs(L.bh - r.height) < 0.5;
    cam.last = { w, h, bw: r.width, bh: r.height, full };
    setView(v.cx - w / 2, v.cy - h / 2, w, h, r.width, r.height, moveOnly);
    svg.classList.toggle('zoomed', v.z > 1.001 || full);
    if (typeof syncOverlay === 'function') syncOverlay();
    const pct = UI('zoomPct'); if (pct) pct.textContent = Math.round(v.z * 100) + '%';
    const zi = UI('zoomInBtn'), zo = UI('zoomOutBtn');
    if (zi) zi.disabled = v.z >= ZOOM_MAX - 1e-3;
    if (zo) zo.disabled = v.z <= 1 + 1e-3;
  }
  const isZoomed = () => mapView && mapView.z > 1.001;
  // zoom to z keeping map point pt under the screen point (clientX, clientY)
  function zoomAt(pt, clientX, clientY, z) {
    z = Math.max(1, Math.min(ZOOM_MAX, z));
    const r = viewRect(), { w, h } = viewSize(z);
    const fx = r.width ? (clientX - r.left) / r.width : 0.5, fy = r.height ? (clientY - r.top) / r.height : 0.5;
    mapView.z = z; mapView.cx = pt.x - fx * w + w / 2; mapView.cy = pt.y - fy * h + h / 2;
    applyMapView();
  }
  function zoomCentre(f) {
    const r = viewRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    zoomAt(screenToSvgPoint(x, y), x, y, mapView.z * f);
  }
  function panBy(dxPx, dyPx) {
    const { ppu } = viewSize(mapView.z);
    mapView.cx -= dxPx / ppu; mapView.cy -= dyPx / ppu; applyMapView();
  }

  // full screen: the page's own map-only layout, plus the browser's real
  // full screen where it is allowed (not on iPhone, where only the layout applies)
  let fsViaApi = false;
  function setMapFull(on) {
    if (on === document.body.classList.contains('map-full')) return;
    if (on) {
      const hb = document.querySelector('.hotbar');
      document.documentElement.style.setProperty('--dock-h', ((hb ? hb.getBoundingClientRect().height : 70) + 24) + 'px');
      document.body.classList.add('map-full');
      const el = document.documentElement;
      if (el.requestFullscreen && !document.fullscreenElement) {
        fsViaApi = true; el.requestFullscreen().catch(() => { fsViaApi = false; });
      }
    } else {
      document.body.classList.remove('map-full');
      if (fsViaApi && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      fsViaApi = false;
    }
    const b = UI('fullBtn');
    if (b) { b.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); b.title = on ? 'Leave full screen (F)' : 'Full screen (F)'; }
    requestAnimationFrame(applyMapView);
  }
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && fsViaApi) { fsViaApi = false; setMapFull(false); }
    else requestAnimationFrame(applyMapView);
  });
  window.addEventListener('resize', () => requestAnimationFrame(applyMapView));

  UI('zoomInBtn').addEventListener('click', () => zoomCentre(1.5));
  UI('zoomOutBtn').addEventListener('click', () => zoomCentre(1 / 1.5));
  UI('zoomFitBtn').addEventListener('click', () => resetMapView());
  UI('fullBtn').addEventListener('click', () => setMapFull(!document.body.classList.contains('map-full')));

  // mouse wheel / trackpad
  svg.addEventListener('wheel', (e) => {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (!e.ctrlKey && isZoomed() && (e.shiftKey || Math.abs(dx) > Math.abs(dy) * 0.5)) {
      e.preventDefault(); panBy(-(e.shiftKey && !dx ? dy : dx), -(e.shiftKey && !dx ? 0 : dy)); return;
    }
    // zooming out of a map that's already whole lets the page scroll as usual
    if (!e.ctrlKey && dy > 0 && !isZoomed() && !document.body.classList.contains('map-full')) return;
    e.preventDefault();
    zoomAt(screenToSvgPoint(e.clientX, e.clientY), e.clientX, e.clientY, mapView.z * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)));
  }, { passive: false });

  // keyboard: + − 0 F, and Space held for dragging
  let spaceDown = false;
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') { if (!spaceDown) { spaceDown = true; document.body.classList.add('space-pan'); } if (t === document.body || !t.closest('button')) e.preventDefault(); return; }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomCentre(1.5); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomCentre(1 / 1.5); }
    else if (e.key === '0') { e.preventDefault(); resetMapView(); }
    else if ((e.key === 'f' || e.key === 'F') && document.getElementById('fullBtn')) { e.preventDefault(); setMapFull(!document.body.classList.contains('map-full')); }
    else if (e.key === 'Escape' && document.body.classList.contains('map-full') && !drawerOpen) setMapFull(false);
  });
  document.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; document.body.classList.remove('space-pan'); } });
  window.addEventListener('blur', () => { spaceDown = false; document.body.classList.remove('space-pan'); });
  svg.addEventListener('contextmenu', (e) => e.preventDefault());

  // pointer gestures, caught on the way down (capture) before any tile sees them
  const touches = new Map(), swallow = new Set();
  let held = null, pinch = null, drag = null;
  function replay(type, h, x, y) {
    const ev = new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y,
      pointerId: h.id, pointerType: 'touch', isPrimary: true, button: type === 'pointerdown' ? 0 : -1, buttons: type === 'pointerdown' ? 1 : 0 });
    ev.__replay = true;
    if (h.target.isConnected) h.target.dispatchEvent(ev);
  }
  function releaseHeld() {
    if (!held || held.released) return;
    clearTimeout(held.timer); held.released = true;
    replay('pointerdown', held, held.x, held.y);
  }
  function startPinch() {
    const [a, b] = [...touches.values()];
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    pinch = { d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), z0: mapView.z, pt: screenToSvgPoint(mx, my) };
  }
  function movePinch() {
    const [a, b] = [...touches.values()];
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    zoomAt(pinch.pt, mx, my, pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0);
  }
  const tapOnlyTool = () => currentTool === 'path' || currentTool === 'pin';

  svg.addEventListener('pointerdown', (e) => {
    if (e.__replay) return;
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      e.stopImmediatePropagation();
      if (touches.size === 1) {
        held = { id: e.pointerId, target: e.target, x: e.clientX, y: e.clientY, released: false };
        held.timer = setTimeout(releaseHeld, TOUCH_HOLD);
      } else if (touches.size === 2 && !drag) {
        e.preventDefault();
        if (held) {
          clearTimeout(held.timer);
          if (held.released) replay('pointercancel', held, held.x, held.y);   // stop a stroke that had already begun
          held = null;
        }
        touches.forEach((_, id) => swallow.add(id));
        startPinch();
      } else swallow.add(e.pointerId);
      return;
    }
    // mouse or pen: right / middle button, or Space + left, pans
    if (e.button === 1 || e.button === 2 || (e.button === 0 && spaceDown)) {
      e.preventDefault(); e.stopImmediatePropagation();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      svg.classList.add('panning');
      try { svg.setPointerCapture(e.pointerId); } catch (_) {}
    }
  }, true);

  svg.addEventListener('pointermove', (e) => {
    if (e.__replay) return;
    if (drag && e.pointerId === drag.id) {
      e.stopImmediatePropagation();
      panBy(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY;
      return;
    }
    if (e.pointerType !== 'touch' || !touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touches.size >= 2) { e.stopImmediatePropagation(); movePinch(); return; }
    if (swallow.has(e.pointerId)) { e.stopImmediatePropagation(); return; }
    if (held && held.id === e.pointerId && !held.released) {
      if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < 8) { e.stopImmediatePropagation(); return; }
      if (tapOnlyTool() && isZoomed()) {                 // Path / Pin: one finger drags the zoomed map
        clearTimeout(held.timer); held = null; swallow.add(e.pointerId);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: true };
        e.stopImmediatePropagation(); return;
      }
      releaseHeld();                                     // a road stroke: start it where the finger first landed
    }
  }, true);

  function endPointer(e) {
    if (e.__replay) return;
    if (drag && e.pointerId === drag.id) {
      drag = null; svg.classList.remove('panning');
      e.stopImmediatePropagation();
    }
    if (e.pointerType !== 'touch') return;
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (held && held.id === e.pointerId) {
      if (!held.released) {
        clearTimeout(held.timer);
        if (e.type === 'pointerup') releaseHeld();       // a tap: deliver it, then let this pointerup through
        else { held = null; return; }
      }
      held = null;
    }
    if (swallow.has(e.pointerId)) { swallow.delete(e.pointerId); e.stopImmediatePropagation(); }
  }
  svg.addEventListener('pointerup', endPointer, true);
  svg.addEventListener('pointercancel', endPointer, true);

  mapView = { z: 1, cx: null, cy: null };
  applyMapView();

  function placeLabelAtCell(r, c) {
    const text = labelTextInput.value.trim();
    if (!text) {
      labelStatus.textContent = "Type a name before placing a label.";
      return;
    }
    const cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
    createLabel(cx, cy, text, labelOrientation);
    labelStatus.textContent = "Type a name, then click a square to place another. Click a placed label to remove it, or drag to move it.";
  }

  function createLabel(x, y, text, orientation) {
    const layer = getLabelLayer();
    const group = document.createElementNS(SVG_NS, "g");

    const label = document.createElementNS(SVG_NS, "text");
    label.setAttribute("x", x); label.setAttribute("y", y);
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("dominant-baseline", "central");
    label.setAttribute("font-size", CELL * 0.32);
    label.setAttribute("font-family", "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif");
    label.setAttribute("font-weight", "700");
    label.setAttribute("fill", "#1a1a1a");
    label.setAttribute("paint-order", "stroke");
    label.setAttribute("stroke", "#ffffff");
    label.setAttribute("stroke-width", "3");
    label.setAttribute("stroke-linejoin", "round");
    label.textContent = text;
    if (orientation === 'v') {
      label.setAttribute("transform", `rotate(-90, ${x}, ${y})`);
    }
    group.appendChild(label);
    layer.appendChild(group);

    attachLabelDrag(group, label, orientation);
    activeLabels.push({ group });
  }

  // Snaps a coordinate to the center of the nearest grid cell along
  // that axis, clamped so the label can't snap past the edge of the grid.
  function snapToCellCenter(coord, cellCount) {
    let index = Math.round((coord - CELL / 2) / CELL);
    index = Math.max(0, Math.min(cellCount - 1, index));
    return index * CELL + CELL / 2;
  }

  function attachLabelDrag(group, label, orientation) {
    let moved = false, startClientX, startClientY, startSvg, pointerId = null;
    let startLabelX, startLabelY;
    if (!CITY_CFG.editor) { group.style.pointerEvents = 'none'; return; }   // a map to look at: labels stay put
    const entryOf = () => activeLabels.find(l => l.group === group);

    group.style.cursor = 'grab';
    group.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation(); // don't let the underlying cell's own handler fire too
      moved = false;
      startClientX = e.clientX; startClientY = e.clientY;
      startSvg = screenToSvgPoint(e.clientX, e.clientY);
      startLabelX = Number(label.getAttribute('x'));
      startLabelY = Number(label.getAttribute('y'));
      pointerId = e.pointerId;
      group.setPointerCapture(e.pointerId);
    });

    group.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startClientX, dy = e.clientY - startClientY;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (!moved) { const en = entryOf(); if (en && en.street) { en.street = false; group.classList.remove('street-label'); } }   // moved: a person's label now
      moved = true;
      const nowSvg = screenToSvgPoint(e.clientX, e.clientY);
      // Always compute from the total displacement since the drag
      // started (not frame-to-frame), so repeated snapping on the
      // constrained axis never compounds into drift or a laggy feel.
      let newX = startLabelX + (nowSvg.x - startSvg.x);
      let newY = startLabelY + (nowSvg.y - startSvg.y);
      // Horizontal labels move freely left/right but snap to the
      // vertical center of whichever row they're over; vertical
      // labels move freely up/down but snap to the horizontal
      // center of whichever column they're over.
      if (orientation === 'h') {
        newY = snapToCellCenter(newY, ROWS);
      } else {
        newX = snapToCellCenter(newX, COLS);
      }
      label.setAttribute('x', newX); label.setAttribute('y', newY);
      if (orientation === 'v') {
        label.setAttribute('transform', `rotate(-90, ${newX}, ${newY})`);
      }
    });

    group.addEventListener('pointerup', (e) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      if (!moved) {
        // simple tap → remove this label (a street name stays off until 🪧 is switched off and on)
        const en = entryOf();
        if (en && en.street) streetLabelsOff.add(label.textContent);
        group.remove();
        const idx = activeLabels.findIndex(l => l.group === group);
        if (idx !== -1) activeLabels.splice(idx, 1);
      }
      else if (group.parentNode && group.parentNode.id === 'streetLabelLayer') getLabelLayer().appendChild(group);   // a street name moved by hand: a person's label now, with theirs
      moved = false;
    });

    group.addEventListener('pointercancel', () => { pointerId = null; moved = false; });
  }

  function clearAllLabels() {
    activeLabels.forEach(l => { if (l.street) streetLabelsOff.add(l.group.querySelector('text').textContent); l.group.remove(); });
    activeLabels.length = 0;
  }
  UI('clearLabelsBtn').addEventListener('click', clearAllLabels);

  function updatePathStatus() {
    if (!pendingStart) {
      pathStatus.textContent = "Click a place chip to start a route.";
    } else {
      pathStatus.textContent = "Now click a second place chip to complete the route (or the same square to cancel).";
    }
  }

  // Returns the water (river) cells directly touching (r,c), each
  // tagged with the compass direction from (r,c) toward that water
  // cell — i.e. the direction perpendicular to the shore there.
  function adjacentWaterCells(r, c) {
    const out = [];
    ['N', 'S', 'E', 'W'].forEach(dir => {
      const [dr, dc] = DIRVEC[dir];
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;
      if (grid[nr][nc].kind === 'river') out.push({ dir, r: nr, c: nc });
    });
    return out;
  }

  // True if water flows from (r,c) toward its `dir` neighbor, using
  // the same mutual-agreement rule the renderer uses (riverNeighbors)
  // — so the water graph a ferry route travels always matches what's
  // actually drawn as connected water.
  function waterStep(r, c, dir) {
    const [dr, dc] = DIRVEC[dir];
    const nr = r + dr, nc = c + dc;
    if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return null;
    if (!riverConnectsToward(grid[r][c], dir)) return null;
    if (!riverConnectsToward(grid[nr][nc], OPPOSITE[dir])) return null;
    return { r: nr, c: nc };
  }

  // BFS across the connected body of water starting from a single
  // water cell — returns { dist, parent } where dist is
  // { "r,c": distance } in water-tile steps and parent is
  // { "r,c": "parentR,parentC" }, letting us reconstruct the actual
  // tile-by-tile route between two points (so a drawn ferry crossing
  // can hug the real shape of the water and steer around any land in
  // between, rather than cutting straight across it).
  function waterReachFrom(startR, startC) {
    const dist = { [cellKey(startR, startC)]: 0 };
    const parent = {};
    const queue = [{ r: startR, c: startC }];
    let qi = 0;
    while (qi < queue.length) {
      const cur = queue[qi++];
      const d = dist[cellKey(cur.r, cur.c)];
      ['N', 'S', 'E', 'W'].forEach(dir => {
        const nxt = waterStep(cur.r, cur.c, dir);
        if (!nxt) return;
        const k = cellKey(nxt.r, nxt.c);
        if (k in dist) return;
        dist[k] = d + 1;
        parent[k] = cellKey(cur.r, cur.c);
        queue.push(nxt);
      });
    }
    return { dist, parent };
  }

  // Builds an adjacency list over every road-like cell (plain roads
  // and bridges connect to their orthogonal neighbors; tunnel cells
  // additionally get one extra "underground" edge to whichever other
  // tunnel chip is found first scanning in a straight line away from
  // their entrance).
  // Rail track lives in its own layer of the graph, keyed "R:r,c", so
  // a level crossing is two separate nodes (road and rail) sharing a
  // square and a route can't hop between them mid-crossing. The only
  // way on or off the railroad is through a 🚉 station node.
  function railKey(r, c) { return 'R:' + r + ',' + c; }
  // a plain road square: routes turning there follow the road's curve
  function isCurvedRoadKey(k) {
    if (k.indexOf('R:') === 0) return false;
    const [rr, cc] = k.split(',').map(Number);
    return !!(grid[rr] && grid[rr][cc] && grid[rr][cc].kind === 'road');
  }
  function keyToRC(k) { return k.replace(/^[A-Z]:/, '').split(',').map(Number); }
  // An overpass square holds two separate ways: the highway along its deck
  // ('-h': east–west) on node 'H:r,c', and the road beneath on 'r,c'.
  const isOverpass = cell => !!cell && cell.kind === 'special' && /^overpass-[hv]$/.test(cell.special || '');
  const overpassHighwayDir = (cell, dir) => cell.special === 'overpass-h' ? (dir === 'E' || dir === 'W') : (dir === 'N' || dir === 'S');
  function roadNodeFor(r, c, dir) {
    const cell = grid[r][c];
    return isOverpass(cell) && !overpassJoin(r, c) && overpassHighwayDir(cell, dir) ? 'H:' + r + ',' + c : cellKey(r, c);
  }
  // An overpass whose road comes in from one side only (it meets the highway but
  // doesn't cross it) is an interchange instead: the road joins the highway, the
  // square is drawn as a highway junction and it is one node in the graph.
  function overpassJoin(r, c) {
    const cell = grid[r] && grid[r][c];
    if (!isOverpass(cell)) return false;
    const sides = cell.special === 'overpass-h' ? ['N', 'S'] : ['E', 'W'];
    return sides.filter(d => {
      const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1];
      if (!inGrid(nr, nc)) return true;                                 // the road runs on off the map
      const n = grid[nr][nc];
      return n.kind !== 'highway' && (n.kind === 'road' || n.kind === 'special') && roadConnectsToward(n, OPPOSITE[d]);
    }).length < 2;
  }

  function buildRoadGraph() {
    const adj = {};
    const ensure = (k) => { if (!adj[k]) adj[k] = []; };

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        if (!isRoadCarrier(cell)) continue;
        ensure(cellKey(r, c));

        // Surface edges: BOTH this cell and the neighbor must agree
        // to connect in that direction. Plain roads/rivers always
        // agree (roadConnectsToward returns true unconditionally for
        // kind 'road'), but bridges only agree along their own axis
        // and tunnels only agree on their single entrance side — so
        // a tunnel next to a plain road on an unrelated side must NOT
        // get a phantom edge there just because the road is willing.
        ['N', 'S', 'E', 'W'].forEach(dir => {
          if (!roadConnectsToward(cell, dir)) return;
          const [dr, dc] = DIRVEC[dir];
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;
          const neighborCell = grid[nr][nc];
          if (neighborCell.kind !== 'road' && neighborCell.kind !== 'highway' && neighborCell.kind !== 'special') return;
          if (!roadConnectsToward(neighborCell, OPPOSITE[dir])) return;
          const k1 = roadNodeFor(r, c, dir), k2 = roadNodeFor(nr, nc, OPPOSITE[dir]);
          ensure(k1); ensure(k2);
          adj[k1].push({ to: k2, weight: 1 });
        });

        if (cell.kind === 'special' && cell.special && cell.special.indexOf('tunnel-') === 0) {
          const entranceDir = { "tunnel-n": "N", "tunnel-s": "S", "tunnel-e": "E", "tunnel-w": "W" }[cell.special];
          const searchDir = OPPOSITE[entranceDir];
          const [dr, dc] = DIRVEC[searchDir], k1 = cellKey(r, c);
          let rr = r + dr, cc = c + dc, dist = 1;
          while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) {
            const other = grid[rr][cc];
            if (other.kind === 'special' && other.special && other.special.indexOf('tunnel-') === 0) {
              const otherEntranceDir = { "tunnel-n": "N", "tunnel-s": "S", "tunnel-e": "E", "tunnel-w": "W" }[other.special];
              // Only pair up if the other tunnel's own entrance faces
              // back along this same line (a matching N↔S or E↔W
              // pair) — otherwise its road stub points off in a
              // different direction entirely and there's no way to
              // actually drive into it from here. A misaligned tunnel
              // doesn't block the line either — the tunnel just runs
              // underneath it, so keep searching past it for a proper
              // match further along.
              if (otherEntranceDir === searchDir) {
                const k2 = cellKey(rr, cc);
                ensure(k2);
                adj[k1].push({ to: k2, weight: dist, tunnel: true });
                break;
              }
            }
            // Buildings, roads, rivers, and misaligned tunnels are all
            // above ground or otherwise irrelevant to the tunnel —
            // it simply passes underneath them, so the search
            // continues through every cell type without stopping.
            rr += dr; cc += dc; dist++;
          }
        }
      }
    }

    // Ferry terminals: each one is added as its own graph node, wired
    // into whatever road network sits next to it, and — separately —
    // linked directly to every OTHER terminal that shares a
    // connected body of water, the same way a tunnel pair lets a
    // route duck underground and re-emerge elsewhere. This lets a
    // route go start → road → terminal → (sail) → another terminal
    // → road → destination.
    const ferryTerminals = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (isFerryTerminal(grid[r][c])) ferryTerminals.push({ r, c });
      }
    }
    ferryTerminals.forEach(t => {
      const k1 = cellKey(t.r, t.c);
      ensure(k1);

      ['N', 'S', 'E', 'W'].forEach(dir => {
        const [dr, dc] = DIRVEC[dir];
        const nr = t.r + dr, nc = t.c + dc;
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;
        const neighborCell = grid[nr][nc];
        if (neighborCell.kind !== 'road' && neighborCell.kind !== 'special') return;
        if (!roadConnectsToward(neighborCell, OPPOSITE[dir])) return;
        const k2 = cellKey(nr, nc);
        ensure(k2);
        adj[k1].push({ to: k2, weight: 1 });
        adj[k2].push({ to: k1, weight: 1 });
      });
    });

    // Ferry-to-ferry water edges: BFS separately from each side of
    // each terminal that touches water, so that when a pair of
    // terminals connects, we know exactly which shore each of them
    // sails from (for a curve that leaves each dock perpendicular to
    // its shore) and the actual tile-by-tile water route between
    // them (so the curve can be shaped to hug that route and steer
    // around any land or islands in between, instead of cutting
    // straight across the water).
    const terminalEntries = ferryTerminals.map(t => ({
      t,
      entries: adjacentWaterCells(t.r, t.c).map(w => {
        const { dist, parent } = waterReachFrom(w.r, w.c);
        return { dir: w.dir, r: w.r, c: w.c, dist, parent };
      })
    }));
    terminalEntries.forEach(({ t, entries }) => {
      const k1 = cellKey(t.r, t.c);
      terminalEntries.forEach(({ t: other, entries: otherEntries }) => {
        if (other === t) return;
        let best = Infinity, bestFromDir = null, bestToDir = null, bestEntry = null, bestOtherEntry = null;
        entries.forEach(e => {
          otherEntries.forEach(oe => {
            const ok = cellKey(oe.r, oe.c);
            if (!(ok in e.dist)) return;
            const total = e.dist[ok] + 2; // +1 dock-to-water on each end
            if (total < best) { best = total; bestFromDir = e.dir; bestToDir = oe.dir; bestEntry = e; bestOtherEntry = oe; }
          });
        });
        if (best < Infinity) {
          // Walk the BFS parent chain back from the other terminal's
          // entry cell to this terminal's entry cell, giving the
          // ordered list of water tiles the route actually sails
          // through.
          const waterPath = [];
          const startKey = cellKey(bestEntry.r, bestEntry.c);
          let curKey = cellKey(bestOtherEntry.r, bestOtherEntry.c);
          while (curKey !== startKey) {
            const [rr, cc] = curKey.split(',').map(Number);
            waterPath.unshift({ r: rr, c: cc });
            curKey = bestEntry.parent[curKey];
          }
          waterPath.unshift({ r: bestEntry.r, c: bestEntry.c });
          adj[k1].push({ to: cellKey(other.r, other.c), weight: best, ferry: true, fromDir: bestFromDir, toDir: bestToDir, waterPath });
        }
      });
    });

    // Railroad: surface edges between track tiles, rail layer only.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        if (!isRailCarrier(cell)) continue;
        const k1 = railKey(r, c);
        ensure(k1);
        ['N', 'S', 'E', 'W'].forEach(dir => {
          if (!railConnectsToward(cell, dir)) return;
          const [dr, dc] = DIRVEC[dir];
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;
          const n = grid[nr][nc];
          if (!isRailCarrier(n) || !railConnectsToward(n, OPPOSITE[dir])) return;
          adj[k1].push({ to: railKey(nr, nc), weight: 1 });
        });
      }
    }

    // Train stations: a node of their own, wired both to the roads
    // beside them and to any track that runs into them.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!isTrainStation(grid[r][c])) continue;
        const k1 = cellKey(r, c);
        ensure(k1);
        ['N', 'S', 'E', 'W'].forEach(dir => {
          const [dr, dc] = DIRVEC[dir];
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;
          const n = grid[nr][nc];
          if (isRoadCarrier(n) && roadConnectsToward(n, OPPOSITE[dir])) {
            const k2 = cellKey(nr, nc); ensure(k2);
            adj[k1].push({ to: k2, weight: 1 }); adj[k2].push({ to: k1, weight: 1 });
          }
          if (isRailCarrier(n) && railConnectsToward(n, OPPOSITE[dir])) {
            const k2 = railKey(nr, nc); ensure(k2);
            adj[k1].push({ to: k2, weight: 1 }); adj[k2].push({ to: k1, weight: 1 });
          }
        });
      }
    }

    // Subway stations: the same idea as ferry terminals — each one
    // is its own graph node, wired into whatever road network sits
    // next to it — but with no medium to detect an entry point
    // against. A subway tunnels through anything, so instead of
    // requiring (and BFS-ing across) a connected surface feature
    // like water, every station simply connects directly to every
    // other station, weighted by the straight-line grid distance
    // between them.
    const subwayStations = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (isSubwayStation(grid[r][c])) subwayStations.push({ r, c });
      }
    }
    subwayStations.forEach(t => {
      const k1 = cellKey(t.r, t.c);
      ensure(k1);

      ['N', 'S', 'E', 'W'].forEach(dir => {
        const [dr, dc] = DIRVEC[dir];
        const nr = t.r + dr, nc = t.c + dc;
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;
        const neighborCell = grid[nr][nc];
        if (neighborCell.kind !== 'road' && neighborCell.kind !== 'special') return;
        if (!roadConnectsToward(neighborCell, OPPOSITE[dir])) return;
        const k2 = cellKey(nr, nc);
        ensure(k2);
        adj[k1].push({ to: k2, weight: 1 });
        adj[k2].push({ to: k1, weight: 1 });
      });

      subwayStations.forEach(other => {
        if (other === t) return;
        const weight = Math.abs(other.r - t.r) + Math.abs(other.c - t.c);
        adj[k1].push({ to: cellKey(other.r, other.c), weight, subway: true });
      });
    });

    return adj;
  }

  // Standard Dijkstra. Returns { dist, prev, prevTunnel } covering
  // every node reachable from startKey — prevTunnel[k] records
  // whether the edge used to reach k was a tunnel jump, so the drawn
  // path can render that segment as dashed (simple O(V^2) selection;
  // grids here are small enough that a priority queue isn't needed).
  function dijkstra(adj, startKey) {
    const dist = {}, prev = {}, prevTunnel = {}, prevFerry = {}, prevFerryMeta = {}, prevSubway = {}, visited = {};
    Object.keys(adj).forEach(k => { dist[k] = Infinity; });
    dist[startKey] = 0;

    while (true) {
      let u = null, best = Infinity;
      for (const k in dist) {
        if (!visited[k] && dist[k] < best) { best = dist[k]; u = k; }
      }
      if (u === null) break;
      visited[u] = true;
      (adj[u] || []).forEach(edge => {
        if (dist[u] + edge.weight < (dist[edge.to] === undefined ? Infinity : dist[edge.to])) {
          dist[edge.to] = dist[u] + edge.weight;
          prev[edge.to] = u;
          prevTunnel[edge.to] = !!edge.tunnel;
          prevFerry[edge.to] = !!edge.ferry;
          prevFerryMeta[edge.to] = edge.ferry ? { fromDir: edge.fromDir, toDir: edge.toDir, waterPath: edge.waterPath } : null;
          prevSubway[edge.to] = !!edge.subway;
        }
      });
    }
    return { dist, prev, prevTunnel, prevFerry, prevFerryMeta, prevSubway };
  }

  // Returns { path, tunnelFlags, ferryFlags, ferryMeta, subwayFlags }
  // where path is the sequence of node keys, and
  // tunnelFlags[i]/ferryFlags[i]/subwayFlags[i] tell whether the
  // edge from path[i] to path[i+1] was a tunnel jump, a ferry
  // crossing, or a subway hop; ferryMeta[i] carries { fromDir,
  // toDir, waterPath } for ferry segments — the shore-perpendicular
  // directions at each end plus the actual chain of water tiles
  // sailed through, used to shape the crossing as a curve that hugs
  // the real water and steers around any land in between — and is
  // null otherwise. Each array's length is path.length - 1.
  function reconstructPath(prev, prevTunnel, prevFerry, prevFerryMeta, prevSubway, targetKey) {
    const path = [targetKey];
    const reversedTunnelFlags = [];
    const reversedFerryFlags = [];
    const reversedFerryMeta = [];
    const reversedSubwayFlags = [];
    let cur = targetKey;
    while (prev[cur] !== undefined) {
      reversedTunnelFlags.push(!!prevTunnel[cur]);
      reversedFerryFlags.push(!!prevFerry[cur]);
      reversedFerryMeta.push(prevFerryMeta[cur] || null);
      reversedSubwayFlags.push(!!prevSubway[cur]);
      cur = prev[cur];
      path.unshift(cur);
    }
    return {
      path,
      tunnelFlags: reversedTunnelFlags.reverse(),
      ferryFlags: reversedFerryFlags.reverse(),
      ferryMeta: reversedFerryMeta.reverse(),
      subwayFlags: reversedSubwayFlags.reverse()
    };
  }

  // Finds a road/special cell orthogonally adjacent to a building.
  function findAdjacentRoadNode(r, c) {
    for (const dir of ['N', 'S', 'E', 'W']) {
      const [dr, dc] = DIRVEC[dir];
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) continue;
      const cell = grid[rr][cc];
      if (isRoadCarrier(cell)) return { r: rr, c: cc };
    }
    return null;
  }

  function cellCenter(r, c) {
    return { x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 };
  }

  const activePaths = []; // { startKey, endKey, color, group }

  function pathPairKey(aR, aC, bR, bC, color) {
    const a = cellKey(aR, aC), b = cellKey(bR, bC);
    const pair = [a, b].sort().join('|');
    return pair + '|' + color;
  }

  function handlePathClick(r, c) {
    if (grid[r][c].kind !== 'building') return; // only chips are valid endpoints

    if (!pendingStart) {
      pendingStart = { r, c };
      cellHit(r, c).setAttribute('stroke', PATH_COLORS.find(p => p.name === pathColorSelect.value).hex);
      cellHit(r, c).setAttribute('stroke-width', '4');
      updatePathStatus();
      return;
    }

    // restore the pending-start highlight before proceeding
    const wasStart = pendingStart;
    setKind(wasStart.r, wasStart.c, 'building', { symbol: grid[wasStart.r][wasStart.c].symbol });

    if (wasStart.r === r && wasStart.c === c) {
      // clicked the same chip again → cancel selection
      pendingStart = null;
      updatePathStatus();
      return;
    }

    const color = pathColorSelect.value;
    const existingIdx = activePaths.findIndex(p => p.key === pathPairKey(wasStart.r, wasStart.c, r, c, color));
    if (existingIdx !== -1) {
      // same start + finish + color as an existing path → erase it
      removePath(activePaths[existingIdx]);
    } else {
      computeAndDrawPath(wasStart, { r, c }, color);
    }

    pendingStart = null;
    updatePathStatus();
  }

  function getPathLayer() {
    let layer = qsMain('#pathLayer');
    if (!layer) {
      layer = document.createElementNS(SVG_NS, "g");
      layer.setAttribute("id", "pathLayer");
      svg.appendChild(layer); // always on top, since it's appended last
    }
    return layer;
  }

  function computeAndDrawPath(start, end, colorName) {
    const colorInfo = PATH_COLORS.find(p => p.name === colorName);
    // A 🚉 endpoint is itself a graph node (it links road and rail),
    // so routes start/end right at the station instead of at a road
    // beside it — otherwise a trip that leaves by train would first
    // walk out to the road and then double back into the station.
    const startIsStation = isTrainStation(grid[start.r][start.c]);
    const endIsStation = isTrainStation(grid[end.r][end.c]);
    const startNode = startIsStation ? { r: start.r, c: start.c } : findAdjacentRoadNode(start.r, start.c);
    const endNode = endIsStation ? { r: end.r, c: end.c } : findAdjacentRoadNode(end.r, end.c);

    let points = [];
    let tunnelFlags = []; // tunnelFlags[i] = segment points[i]→points[i+1] is a tunnel jump
    let ferryFlags = [];  // ferryFlags[i] = segment points[i]→points[i+1] is a ferry crossing
    let ferryMeta = [];   // ferryMeta[i] = { fromDir, toDir } for ferry segments, else null
    let subwayFlags = []; // subwayFlags[i] = segment points[i]→points[i+1] is a subway hop
    let railPoints = [];  // railPoints[i] = points[i] is a railroad tile (turns there are drawn curved)
    let reachedEnd = false;

    if (startNode && endNode) {
      const adj = buildRoadGraph();
      const startKey = cellKey(startNode.r, startNode.c);
      const endKey = cellKey(endNode.r, endNode.c);
      const { dist, prev, prevTunnel, prevFerry, prevFerryMeta, prevSubway } = dijkstra(adj, startKey);

      if (dist[endKey] !== undefined && dist[endKey] < Infinity) {
        const { path: routeKeys, tunnelFlags: routeTunnelFlags, ferryFlags: routeFerryFlags, ferryMeta: routeFerryDirs, subwayFlags: routeSubwayFlags } = reconstructPath(prev, prevTunnel, prevFerry, prevFerryMeta, prevSubway, endKey);
        points = routeKeys.map(k => {
          const [rr, cc] = keyToRC(k);
          return cellCenter(rr, cc);
        });
        railPoints = routeKeys.map(k => k.indexOf('R:') === 0 || isCurvedRoadKey(k));
        tunnelFlags = routeTunnelFlags;
        ferryFlags = routeFerryFlags;
        ferryMeta = routeFerryDirs;
        subwayFlags = routeSubwayFlags;
        reachedEnd = true;
      } else {
        // destination unreachable — stop the drawn path at the
        // farthest node we did reach
        let farthestKey = null, farthestDist = -1;
        for (const k in dist) {
          if (dist[k] < Infinity && dist[k] > farthestDist) { farthestDist = dist[k]; farthestKey = k; }
        }
        if (farthestKey) {
          const { path: routeKeys, tunnelFlags: routeTunnelFlags, ferryFlags: routeFerryFlags, ferryMeta: routeFerryDirs, subwayFlags: routeSubwayFlags } = reconstructPath(prev, prevTunnel, prevFerry, prevFerryMeta, prevSubway, farthestKey);
          points = routeKeys.map(k => {
            const [rr, cc] = keyToRC(k);
            return cellCenter(rr, cc);
          });
          railPoints = routeKeys.map(k => k.indexOf('R:') === 0 || isCurvedRoadKey(k));
          tunnelFlags = routeTunnelFlags;
          ferryFlags = routeFerryFlags;
          ferryMeta = routeFerryDirs;
          subwayFlags = routeSubwayFlags;
        }
      }
    }

    // Extend the line to touch the edge of the start/end chip (the
    // boundary shared with the adjacent road cell) instead of
    // stopping at the road cell's center, so it visually connects to
    // the chip's colored outline without crossing into the chip.
    // Station endpoints: the route's first/last point is the station
    // centre — pull it back to the station's edge instead.
    if (startIsStation) {
      if (points.length >= 2) points[0] = midpoint(points[0], points[1]);
      else { points = []; tunnelFlags = []; ferryFlags = []; ferryMeta = []; subwayFlags = []; railPoints = []; }
    }
    if (endIsStation && reachedEnd && points.length >= 2) {
      points[points.length - 1] = midpoint(points[points.length - 1], points[points.length - 2]);
    }

    if (points.length > 0 && startNode && !startIsStation) {
      const boundaryPoint = midpoint(cellCenter(start.r, start.c), points[0]);
      points.unshift(boundaryPoint);
      railPoints.unshift(false);
      tunnelFlags.unshift(false);
      ferryFlags.unshift(false);
      ferryMeta.unshift(null);
      subwayFlags.unshift(false);
    }
    if (reachedEnd && endNode && !endIsStation) {
      const boundaryPoint = midpoint(cellCenter(end.r, end.c), points[points.length - 1]);
      points.push(boundaryPoint);
      railPoints.push(false);
      tunnelFlags.push(false);
      ferryFlags.push(false);
      ferryMeta.push(null);
      subwayFlags.push(false);
    }

    drawPathVisual(points, tunnelFlags, ferryFlags, ferryMeta, subwayFlags, colorInfo, reachedEnd, start, end, colorName, railPoints);
  }

  function midpoint(a, b) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  // Draws a small filled triangle pointing from p1 toward p2, placed
  // at fraction t along that segment (0 = at p1, 1 = at p2).
  function appendArrow(group, p1, p2, t, colorHex) {
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const ux = dx / len, uy = dy / len;
    const cx = p1.x + dx * t, cy = p1.y + dy * t;
    const arrowLen = 16.5, arrowWidth = 12;
    const tipX = cx + ux * arrowLen / 2, tipY = cy + uy * arrowLen / 2;
    const backX = cx - ux * arrowLen / 2, backY = cy - uy * arrowLen / 2;
    const perpX = -uy, perpY = ux;
    const aX = backX + perpX * arrowWidth / 2, aY = backY + perpY * arrowWidth / 2;
    const bX = backX - perpX * arrowWidth / 2, bY = backY - perpY * arrowWidth / 2;
    const poly = document.createElementNS(SVG_NS, "polygon");
    poly.setAttribute("points", `${tipX},${tipY} ${aX},${aY} ${bX},${bY}`);
    poly.setAttribute("fill", colorHex);
    group.appendChild(poly);
  }

  function styleChipForPath(r, c, hex) {
    const rect = cellHit(r, c);
    rect.setAttribute('stroke', hex);
    rect.setAttribute('stroke-width', '4');
  }

  function resetChipStyle(r, c) {
    if (grid[r][c].kind !== 'building') return;
    setKind(r, c, 'building', { symbol: grid[r][c].symbol });
    // if another active path still uses this same chip as an
    // endpoint, keep it colored for that path instead of losing it
    const other = activePaths.find(p =>
      (p.startCell.r === r && p.startCell.c === c) ||
      (p.endCell && p.endCell.r === r && p.endCell.c === c)
    );
    if (other) styleChipForPath(r, c, other.hex);
  }

  // Builds an SVG path `d` string for a smooth curve through `pts`
  // (each {x,y}), where the direction of travel at the very first
  // and last point is pinned to exitDir/entryDir (unit vectors)
  // instead of being inferred from the neighboring points — used so
  // a ferry crossing casts off and lands perpendicular to the shore
  // at both ends. Interior points use a standard Catmull-Rom tangent
  // (direction of the chord between their neighbors), which keeps
  // the curve close to the straight segments between each pair of
  // waypoints — important here since those waypoints are actual
  // connected water tiles, so hugging them is what keeps the curve
  // out of any land or islands in between.
  function smoothPathThrough(pts, exitDir, entryDir) {
    const n = pts.length;
    const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
    const m = new Array(n);
    for (let i = 0; i < n; i++) {
      if (i === 0) {
        const len = dist(pts[0], pts[1]);
        m[i] = { x: exitDir.x * len, y: exitDir.y * len };
      } else if (i === n - 1) {
        const len = dist(pts[n - 2], pts[n - 1]);
        m[i] = { x: entryDir.x * len, y: entryDir.y * len };
      } else {
        // Standard Catmull-Rom tangent, but clamped to at most half
        // the shorter of the two adjacent segment lengths — this
        // keeps the curve from overshooting past a tight turn (e.g.
        // rounding a corner around an island) and dipping outside
        // the water tiles it's meant to hug.
        const inLen = dist(pts[i - 1], pts[i]);
        const outLen = dist(pts[i], pts[i + 1]);
        const tx = (pts[i + 1].x - pts[i - 1].x) / 2;
        const ty = (pts[i + 1].y - pts[i - 1].y) / 2;
        const tlen = Math.hypot(tx, ty);
        const maxLen = Math.min(inLen, outLen) * 0.5;
        const scale = tlen > 0 ? Math.min(1, maxLen / tlen) : 0;
        m[i] = { x: tx * scale, y: ty * scale };
      }
    }
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < n - 1; i++) {
      const c1 = { x: pts[i].x + m[i].x / 3, y: pts[i].y + m[i].y / 3 };
      const c2 = { x: pts[i + 1].x - m[i + 1].x / 3, y: pts[i + 1].y - m[i + 1].y / 3 };
      d += ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${pts[i + 1].x} ${pts[i + 1].y}`;
    }
    return d;
  }

  // Splits a straight hop into a subway-map-style "octilinear" route:
  // a 45° diagonal leg followed by a straight (horizontal or
  // vertical) leg, the classic schematic-map bend — or just the
  // original two points if the hop is already purely horizontal,
  // vertical, or a perfect diagonal.
  function octilinearPoints(p1, p2) {
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const adx = Math.abs(dx), ady = Math.abs(dy);
    if (adx === 0 || ady === 0 || adx === ady) return [p1, p2];
    const diag = Math.min(adx, ady);
    const mid = { x: p1.x + Math.sign(dx) * diag, y: p1.y + Math.sign(dy) * diag };
    return [p1, mid, p2];
  }

  function drawPathVisual(points, tunnelFlags, ferryFlags, ferryMeta, subwayFlags, colorInfo, reachedEnd, start, end, colorName, railPoints) {
    const layer = getPathLayer();
    const group = document.createElementNS(SVG_NS, "g");
    railPoints = railPoints || [];

    // Where a route turns 90° on a railroad tile, it follows the
    // track's curve: the corner is cut half a cell back on each side
    // and joined with a quarter-circle arc of radius CELL/2 — the
    // same arc the rails are drawn on.
    const R_CURVE = CELL / 2;
    const plainSeg = (i) => i >= 0 && i < points.length - 1 && !tunnelFlags[i] && !ferryFlags[i] && !subwayFlags[i];
    const segLen = (i) => Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    const unit = (a, b) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
    const curvedAt = points.map((p, k) => {
      if (!railPoints[k] || k === 0 || k === points.length - 1) return false;
      if (!plainSeg(k - 1) || !plainSeg(k)) return false;
      if (segLen(k - 1) < R_CURVE - 0.5 || segLen(k) < R_CURVE - 0.5) return false;
      const a = unit(points[k - 1], p), b = unit(p, points[k + 1]);
      return Math.abs(a.x * b.x + a.y * b.y) < 0.01; // perpendicular turn
    });
    const trimmed = (i) => {
      // segment i with its ends pulled back from any curved corner
      let p1 = points[i], p2 = points[i + 1];
      const u = unit(p1, p2);
      if (curvedAt[i]) p1 = { x: p1.x + u.x * R_CURVE, y: p1.y + u.y * R_CURVE };
      if (curvedAt[i + 1]) p2 = { x: p2.x - u.x * R_CURVE, y: p2.y - u.y * R_CURVE };
      return [p1, p2];
    };
    curvedAt.forEach((isCurve, k) => {
      if (!isCurve) return;
      const a = unit(points[k - 1], points[k]), b = unit(points[k], points[k + 1]);
      const from = { x: points[k].x - a.x * R_CURVE, y: points[k].y - a.y * R_CURVE };
      const to = { x: points[k].x + b.x * R_CURVE, y: points[k].y + b.y * R_CURVE };
      const sweep = (a.x * b.y - a.y * b.x) > 0 ? 1 : 0; // clockwise turn on screen
      const arc = document.createElementNS(SVG_NS, "path");
      arc.setAttribute("d", `M ${from.x} ${from.y} A ${R_CURVE} ${R_CURVE} 0 0 ${sweep} ${to.x} ${to.y}`);
      arc.setAttribute("fill", "none");
      arc.setAttribute("stroke", colorInfo.hex);
      arc.setAttribute("stroke-width", "4");
      arc.setAttribute("stroke-linecap", "round");
      group.appendChild(arc);
    });

    // Draw one line per segment (rather than a single polyline) so
    // tunnel-jump segments can be rendered dashed and ferry
    // crossings can be rendered as a curve, while the rest of the
    // route stays a plain straight line.
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = points[i], p2 = points[i + 1];
      const isTunnel = !!tunnelFlags[i];
      const isFerry = !!ferryFlags[i];
      const isSubway = !!subwayFlags[i];

      if (isFerry && ferryMeta[i]) {
        // A ferry crossing is a smooth curve that casts off from its
        // dock perpendicular to the shore, then hugs the actual
        // chain of connected water tiles the route sails through
        // (steering around any land or islands along the way),
        // before landing perpendicular to the shore at the far
        // terminal.
        const { fromDir, toDir, waterPath } = ferryMeta[i];
        const exitDir = { x: DIRVEC[fromDir][1], y: DIRVEC[fromDir][0] };
        const entryDir = { x: -DIRVEC[toDir][1], y: -DIRVEC[toDir][0] };
        const waypoints = (waterPath || []).map(w => cellCenter(w.r, w.c));
        const pts = [p1, ...waypoints, p2];
        const curve = document.createElementNS(SVG_NS, "path");
        curve.setAttribute("d", smoothPathThrough(pts, exitDir, entryDir));
        curve.setAttribute("fill", "none");
        curve.setAttribute("stroke", colorInfo.hex);
        curve.setAttribute("stroke-width", "4");
        curve.setAttribute("stroke-linecap", "round");
        curve.setAttribute("stroke-dasharray", "2 7");
        group.appendChild(curve);
        continue;
      }

      if (isSubway) {
        // A subway hop routes like a schematic transit map: straight
        // horizontal/vertical/45° runs joined at sharp angles, rather
        // than one line aimed straight at the far station.
        const bendPts = octilinearPoints(p1, p2);
        for (let j = 0; j < bendPts.length - 1; j++) {
          const a = bendPts[j], b = bendPts[j + 1];
          const seg = document.createElementNS(SVG_NS, "line");
          seg.setAttribute("x1", a.x); seg.setAttribute("y1", a.y);
          seg.setAttribute("x2", b.x); seg.setAttribute("y2", b.y);
          seg.setAttribute("stroke", colorInfo.hex);
          seg.setAttribute("stroke-width", "4");
          seg.setAttribute("stroke-linecap", "round");
          seg.setAttribute("stroke-dasharray", "5 5");
          group.appendChild(seg);
        }
        continue;
      }

      const [q1, q2] = trimmed(i);
      if (Math.hypot(q2.x - q1.x, q2.y - q1.y) < 0.5) continue; // fully taken up by curves
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", q1.x); line.setAttribute("y1", q1.y);
      line.setAttribute("x2", q2.x); line.setAttribute("y2", q2.y);
      line.setAttribute("stroke", colorInfo.hex);
      line.setAttribute("stroke-width", "4");
      line.setAttribute("stroke-linecap", "round");
      if (isTunnel) line.setAttribute("stroke-dasharray", "10 8");
      else if (isFerry) line.setAttribute("stroke-dasharray", "2 7");
      group.appendChild(line);
    }

    // Direction arrows on the first and last segments, showing which
    // way the route runs. If the whole route is a single segment,
    // offset the two arrows along it so they don't overlap.
    if (points.length >= 2) {
      const singleSegment = points.length === 2;
      const n = points.length;
      // use the straight (trimmed) part of the end segments, so an arrow
      // never floats off the line where a curve has cut the corner
      // If a curve eats the whole end segment, the arrow goes on the
      // middle of that curve instead, pointing along it.
      const arrowOnCurve = (k) => {
        const a = unit(points[k - 1], points[k]), b = unit(points[k], points[k + 1]);
        const P = points[k];
        const from = { x: P.x - a.x * R_CURVE, y: P.y - a.y * R_CURVE }, to = { x: P.x + b.x * R_CURVE, y: P.y + b.y * R_CURVE };
        const C = { x: P.x - a.x * R_CURVE + b.x * R_CURVE, y: P.y - a.y * R_CURVE + b.y * R_CURVE };
        const m = unit(C, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
        const mid = { x: C.x + m.x * R_CURVE, y: C.y + m.y * R_CURVE };
        const t = unit(from, to);
        appendArrow(group, { x: mid.x - t.x, y: mid.y - t.y }, { x: mid.x + t.x, y: mid.y + t.y }, 0.5, colorInfo.hex);
      };
      const [f1, f2] = trimmed(0), [l1, l2] = trimmed(n - 2);
      if (Math.hypot(f2.x - f1.x, f2.y - f1.y) >= 1) appendArrow(group, f1, f2, singleSegment ? 0.3 : 0.5, colorInfo.hex);
      else if (curvedAt[1]) arrowOnCurve(1);
      if (Math.hypot(l2.x - l1.x, l2.y - l1.y) >= 1) appendArrow(group, l1, l2, singleSegment ? 0.7 : 0.5, colorInfo.hex);
      else if (curvedAt[n - 2]) arrowOnCurve(n - 2);
    }

    layer.appendChild(group);

    // color the start chip always, and the end chip only if the
    // route actually reached it
    styleChipForPath(start.r, start.c, colorInfo.hex);
    if (reachedEnd) styleChipForPath(end.r, end.c, colorInfo.hex);

    activePaths.push({
      key: pathPairKey(start.r, start.c, end.r, end.c, colorName),
      group,
      hex: colorInfo.hex,
      startCell: { r: start.r, c: start.c },
      endCell: reachedEnd ? { r: end.r, c: end.c } : null,
      request: { start: { r: start.r, c: start.c }, end: { r: end.r, c: end.c }, color: colorName } // for saving
    });
  }

  function removePath(pathEntry) {
    pathEntry.group.remove();
    const idx = activePaths.indexOf(pathEntry);
    if (idx !== -1) activePaths.splice(idx, 1);
    resetChipStyle(pathEntry.startCell.r, pathEntry.startCell.c);
    if (pathEntry.endCell) resetChipStyle(pathEntry.endCell.r, pathEntry.endCell.c);
  }

  function clearAllPaths() {
    // copy first since removePath mutates activePaths as it goes
    [...activePaths].forEach(p => removePath(p));
    pendingStart = null;
  }

  UI('clearPathsBtn').addEventListener('click', clearAllPaths);

  /* ═══════════════ TRAFFIC (cosmetic vehicles and signals) ═══════════════ */
  // Decorative traffic. Nothing here ever changes the map or a saved city.
  //
  //  · Road vehicles — cars, pickups and semis — appear where a place meets a
  //    road, or where a road runs off the map, and drive to another such spot
  //    (semis only from one map edge to another). They route on the 🧭 Path
  //    tool's graph, road part only (roads, bridges, tunnels, level crossings,
  //    parking lots), keep to the right-hand lane, follow the road curves,
  //    vanish inside tunnels and queue behind whatever is in front.
  //  · Trains appear at a 🚉 station or where track runs off the map and run to
  //    another station or off the map, on the track part of the same graph.
  //    They don't stop for signals, but wait for anything on the track.
  //  · Every vehicle is a chain of units (a car is one; a semi is a tractor and
  //    a trailer; a train is a locomotive and wagons), each riding the route
  //    at its own distance behind the front.
  //  · Junctions (3+ arms) have traffic lights cycling between the north–south
  //    and east–west arms. Level crossings have crossbuck signals whose two red
  //    lamps flash while a train is within three squares and heading for the
  //    crossing, or on it. Road vehicles stop for red and flashing signals, and
  //    for yellow unless already at the line. Jams are allowed to happen.
  const CAR_COLORS = ['#e53935', '#1e88e5', '#fdd835', '#f5f5f5', '#263238', '#43a047', '#fb8c00', '#00897b', '#9e9e9e', '#8e24aa'];
  const CAB_COLORS = ['#c62828', '#1565c0', '#2e7d32', '#f9a825', '#37474f', '#ef6c00', '#6a1b9a', '#eceff1'];
  const TRAILER_COLORS = [['#eceff1', '#1e88e5'], ['#cfd8dc', '#e53935'], ['#fff8e1', '#2e7d32'], ['#e3f2fd', '#fb8c00'], ['#f5f5f5', '#6a1b9a']];
  const TRAIN_LIVERIES = [
    { body: '#c62828', roof: '#8e1c1c', stripe: '#ffe082' },
    { body: '#1565c0', roof: '#0d3c75', stripe: '#ffffff' },
    { body: '#2e7d32', roof: '#1b4d1e', stripe: '#ffd54f' },
    { body: '#eceff1', roof: '#90a4ae', stripe: '#e53935' }
  ];
  const ROAD_SPEED = 42, SEMI_SPEED = 34, TRAIN_SPEED = 50;   // map units per second (a square is 60)
  const CAR_LANE = ARM_W / 4;                  // centre line → middle of the right-hand lane
  const CAR_LEN = 13, CAR_WID = 7.4;
  const PICKUP_LEN = 15.5, PICKUP_WID = 7.8;
  const VAN_LEN = 15.5, VAN_WID = 7.9;          // ~5.3 m panel van
  const BUS_LEN = 34, BUS_WID = 8.6, BUS_SPEED = 32;   // ~12 m city bus
  const MOTO_LEN = 6.6, MOTO_WID = 3.2;         // ~2.2 m motorcycle with its rider
  const BUS_PLACES = new Set(['🏫', '🏥', '🚉', '🏢', '⚓', '🚇', '✈️']);   // buses only call at these, or run edge to edge
  const BUS_LIVERIES = [['#fbc02d', '#5d4a00'], ['#e53935', '#7f1d1b'], ['#1e88e5', '#0d47a1'], ['#43a047', '#1b5e20'], ['#f5f5f5', '#546e7a']];
  const VAN_COLORS = ['#f5f5f5', '#eceff1', '#cfd8dc', '#1e88e5', '#fdd835', '#e53935', '#263238'];
  const UTURN_SPEED = 9;                        // crawl through a U-turn
  const UTURN_REACH = 11;                       // a U-turn swings this far on past its turning point
  const TRACTOR_LEN = 11.5, TRAILER_LEN = 30, SEMI_WID = 8.4, HITCH_GAP = 1.2;
  const LOCO_LEN = 20, WAGON_LEN = 26, TRAIN_GAP = 2.4, TRAIN_WID = 9;
  const NO_CAR_PLACES = new Set(['🌳', '🚏']);  // a park is a place, but cars don't drive into trees (nor into a bus stop)
  // Following distance, in car lengths (one car = CAR_LEN): a vehicle starts
  // braking when the gap to whatever is ahead drops to half a car length, and
  // never closes it below a quarter of a car length.
  const BRAKE_GAP = 0.5 * 13, MIN_GAP = 0.25 * 13;
  // Inertia grows with size: acceleration falls off with total length, so a
  // car pulls away briskly, a semi or a train gathers speed slowly, and ships
  // slower still. Braking is about twice as strong as accelerating.
  function inertiaFor(totalLen, water) {
    // ships: much heavier for their size, and they can't brake hard either
    const accel = 30 * Math.pow(13 / totalLen, 0.9) * (water ? 0.18 : 1);
    return { accel, brake: accel * (water ? 1.6 : 2.2) };
  }
  const GIVE_UP_AFTER = 15;                    // seconds stuck before a vehicle squeezes past (never-ending gridlock guard)
  // Patience (0 = very impatient … 1 = very patient), one per road vehicle.
  // Impatient drivers go faster and give up waiting sooner: any road vehicle
  // stuck behind another for patienceTime() seconds backs up a little (semis
  // more slowly, the trailer tracking back along the cab's own path)
  // (if nothing is right behind it) to untangle the jam, then tries again.
  const REVERSE_SPEED = 12, SEMI_REVERSE_SPEED = 7;
  const speedFactor = p => 1.2 - 0.4 * p;          // ×1.2 (impatient) … ×0.8 (patient)
  const patienceTime = p => 2 + 5 * p;             // 2 s … 7 s before backing up
  const CROSSING_RANGE = 3 * CELL;             // crossing signals start flashing when a train is this close
  // junction light cycle (seconds): NS green, NS yellow, all red, EW green, EW yellow, all red
  const CYCLE = [5, 1.5, 1, 5, 1.5, 1], CYCLE_LEN = CYCLE.reduce((a, b) => a + b, 0);
  const LAMP_ON = { r: '#ff3b30', y: '#ffcc00', g: '#34c759' }, LAMP_OFF = { r: '#4a2323', y: '#4a4123', g: '#22432a' };
  const TAIL = { off: '#7a2a26', brake: '#ff2d1a', rev: '#ffffff' }; // rear lamps: driving, stopped, backing up

  let trafficOn = true, vehicles = [], vehLayer = null, sigLayer = null, signals = [], tunnelVehLayer = null;
  let extraObs = [];                                   // a game's own vehicles (HouseCity.setObstacles)
  // (a game's car can say which of the city's vehicles see it — not the ones on the highway over its tunnel, say)
  const withExtra = v => !extraObs.length ? vehicles : vehicles.concat(v ? extraObs.filter(o => !o.sees || o.sees(v)) : extraObs);
  let rafId = 0, lastT = 0, clock = 0, roadSpawnIn = 0.6, trainSpawnIn = 1.5;
  let netSig = '', carGraph = null, trainGraph = null, junctions = new Set();
  let footLayer = null, pedLayer = null, deckVehLayer = null;
  try {
    const saved = localStorage.getItem('city-playground-traffic');
    if (saved === 'off') trafficOn = false;
    else if (saved === null && window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) trafficOn = false;
  } catch (e) { /* storage blocked — keep the default */ }
  if (CITY_CFG.traffic === false || CITY_CFG.traffic === true) trafficOn = CITY_CFG.traffic;

  const inGrid = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;
  const rcOf = k => keyToRC(k);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  // gridEpoch goes up whenever a square changes (setKind) or the grid is rebuilt,
  // so the traffic loop only rebuilds the signature after a real change
  var gridEpoch = 0, sigEpoch = -1, sigCache = '';
  function gridSignature() {
    if (sigEpoch === gridEpoch && sigCache) return sigCache;
    sigEpoch = gridEpoch;
    let sig = COLS + 'x' + ROWS + ':';
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const g = grid[r][c];
      sig += (g.kind || '.') + (g.special || '') + (g.kind === 'building' ? g.symbol : '') + ';';
    }
    return (sigCache = sig);
  }

  // The Path tool's graph, split into its road part and its track part.
  function rebuildNetwork() {
    const full = buildRoadGraph();
    const isRoadKey = k => { if (k.indexOf('R:') === 0) return false; const [r, c] = rcOf(k); return inGrid(r, c) && isRoadCarrier(grid[r][c]); };
    const isRailKey = k => k.indexOf('R:') === 0;
    carGraph = {}; trainGraph = {};
    Object.keys(full).forEach(k => {
      if (isRoadKey(k)) carGraph[k] = full[k].filter(e => !e.ferry && !e.subway && isRoadKey(e.to));
      if (isRailKey(k)) trainGraph[k] = full[k].filter(e => isRailKey(e.to));
    });
    junctions = new Set();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (grid[r][c].kind !== 'road') continue;
      const on = roadNeighbors(r, c);
      if (['N', 'S', 'E', 'W'].filter(d => on[d]).length >= 3) junctions.add(cellKey(r, c));
    }
    buildSignals();
    buildRailBlocks();
    buildPedGraph();
    buildWaterGraph();
    shipWaterInfo();
    buildBridgeOverlay();
  }

  // ── endpoints ──
  // { kind:'outlet'|'edge', r, c (the place/station, or the border square),
  //   node (graph key of the first square driven on), nrc:[r,c] of that square,
  //   dir (outlet: place → its road/track · edge: the off-map side) }
  function offMapSides(r, c) {
    const out = [];
    if (r === 0) out.push('N'); if (r === ROWS - 1) out.push('S');
    if (c === 0) out.push('W'); if (c === COLS - 1) out.push('E');
    return out;
  }
  function roadEndpoints() {
    const pts = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const cell = grid[r][c];
      if (cell.kind === 'building' && !NO_CAR_PLACES.has(cell.symbol)) {
        ['N', 'S', 'E', 'W'].forEach(dir => {
          const nr = r + DIRVEC[dir][0], nc = c + DIRVEC[dir][1];
          if (!inGrid(nr, nc)) return;
          const n = grid[nr][nc];
          if (n.kind === 'road' || (n.kind === 'special' && roadConnectsToward(n, OPPOSITE[dir])))
            pts.push({ kind: 'outlet', r, c, node: cellKey(nr, nc), nrc: [nr, nc], dir });
        });
      }
      if (cell.kind === 'road' || cell.kind === 'highway') {
        const on = roadNeighbors(r, c);
        extendStraightToGridEdge(r, c, on);
        offMapSides(r, c).forEach(d => { if (on[d]) pts.push({ kind: 'edge', r, c, node: cellKey(r, c), nrc: [r, c], dir: d }); });
      }
    }
    return pts;
  }
  function trainEndpoints() {
    const pts = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const cell = grid[r][c];
      if (isTrainStation(cell)) {
        ['N', 'S', 'E', 'W'].forEach(dir => {
          const nr = r + DIRVEC[dir][0], nc = c + DIRVEC[dir][1];
          if (!inGrid(nr, nc)) return;
          const n = grid[nr][nc];
          if (isRailCarrier(n) && railConnectsToward(n, OPPOSITE[dir]))
            pts.push({ kind: 'outlet', r, c, node: railKey(nr, nc), nrc: [nr, nc], dir });
        });
      }
      if (isRailCarrier(cell)) {
        let on = { N: false, S: false, E: false, W: false };
        if (cell.kind === 'rail') { on = railNeighbors(r, c); extendStraightToGridEdge(r, c, on); }
        offMapSides(r, c).forEach(d => {
          if (cell.kind === 'rail' ? on[d] : railConnectsToward(cell, d))
            pts.push({ kind: 'edge', r, c, node: railKey(r, c), nrc: [r, c], dir: d });
        });
      }
    }
    return pts;
  }

  // ── trip geometry ──
  // Centre-line points: outer end (shared edge with the place/station, or a
  // square beyond the border), every square's centre, then the far end.
  function tripPolyline(from, rcs, tunnelInto, to) {
    const pts = [], hidden = [];
    const outerPt = e => {
      const p = cellCenter(e.r, e.c);
      if (e.kind === 'outlet') { const q = cellCenter(e.nrc[0], e.nrc[1]); return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }
      const [dr, dc] = DIRVEC[e.dir];
      return { x: p.x + dc * CELL, y: p.y + dr * CELL };
    };
    pts.push(outerPt(from)); hidden.push(false);
    rcs.forEach((rc, i) => { pts.push(cellCenter(rc[0], rc[1])); hidden.push(!!tunnelInto[i]); });
    pts.push(outerPt(to)); hidden.push(false);
    return { pts, hidden }; // hidden[i]: the segment ending at pts[i] runs underground
  }

  // Fine samples along the trip, 90° turns rounded into arcs of radius CELL/2
  // (the same curve the roads and tracks are drawn with), shifted sideways by
  // `lane`. Each sample remembers which square its centre line passes through.
  // round a roundabout or cul-de-sac: the kind of ring at a square (or null), the radius cars drive
  // round it at, and where a car peels off it into a parking space at S (facing `nose`)
  function ringKindAt(r, c) {
    if (!inGrid(r, c) || grid[r][c].kind !== 'special') return null;
    const sp = grid[r][c].special;
    return sp === 'roundabout' || sp === 'culdesac' ? sp : null;
  }
  const ringLaneR = kind => kind === 'roundabout' ? (RB_OUT + RB_ISLAND) / 2 + 1 : Math.max(9, CDS_R - 8);
  // how far before (and after) an arm a car joins (and leaves) the ring, as an angle (see ringPath)
  const ringJoinA = (kind, lane) => kind === 'culdesac' ? Math.PI / 2 - 0.25 : Math.asin(Math.min(0.9, Math.abs(lane == null ? CAR_LANE : lane) / ringLaneR(kind))) + 0.35;
  function ringPeelT(C, kind, S, nose) {
    // the point (going anticlockwise) from which the gentlest curve leads into the space
    const Rl = ringLaneR(kind), tS = Math.atan2(S.y - C.y, S.x - C.x);
    const ang = (ax, ay, bx, by) => Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
    let best = tS + 0.9, bestScore = Infinity;
    for (let d = 0.1; d <= 2.6; d += 0.05) {
      const t = tS + d, B = { x: C.x + Rl * Math.cos(t), y: C.y + Rl * Math.sin(t) }, tx = Math.sin(t), ty = -Math.cos(t);
      const vx = S.x - B.x, vy = S.y - B.y;
      const sc = ang(tx, ty, vx, vy) + ang(vx, vy, nose.x, nose.y) + d * 0.15;
      if (sc < bestScore) { bestScore = sc; best = t; }
    }
    return best;
  }
  // a point on the ring round square C (its island's middle) at angle t, to start a route from
  const ringStartPt = (C, kind, t) => ({ x: C.x + ringLaneR(kind) * Math.cos(t), y: C.y + ringLaneR(kind) * Math.sin(t), ringT: t });
  const ringAtPt = P => ringKindAt(Math.floor(P.y / CELL), Math.floor(P.x / CELL));

  function tripSamples(pts, hidden, lane, taper) {
    const R = CELL / 2, raw = [];
    const unit = (a, b) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l, l }; };
    const curved = pts.map((p, k) => {
      if (k === 0 || k === pts.length - 1 || hidden[k] || hidden[k + 1]) return false;
      const a = unit(pts[k - 1], p), b = unit(p, pts[k + 1]);
      return Math.abs(a.x * b.x + a.y * b.y) < 0.01 && a.l >= R - 0.5 && b.l >= R - 0.5;
    });
    // a route that doubles back on itself (rerouted after the streets changed)
    // makes a U-turn there: a half circle across to the other lane
    const uturn = pts.map((p, k) => {
      if (k === 0 || k === pts.length - 1) return false;
      const a = unit(pts[k - 1], p), b = unit(p, pts[k + 1]);
      return a.x * b.x + a.y * b.y < -0.99;
    });
    const push = (x, y, hid, ut) => raw.push({ x, y, hid, ut });
    const vRaw = [0];                              // raw index where the route passes each vertex
    // round a roundabout's island (or a cul-de-sac's turning space), anticlockwise
    const ringAt = (p, k) => {
      if (k === 0 || k === pts.length - 1 || hidden[k] || hidden[k + 1]) return null;
      const c = Math.floor(p.x / CELL), r = Math.floor(p.y / CELL);
      if (!inGrid(r, c) || grid[r][c].kind !== 'special') return null;
      const sp = grid[r][c].special;
      if (sp !== 'roundabout' && sp !== 'culdesac') return null;
      return Math.hypot(p.x - (c * CELL + CELL / 2), p.y - (r * CELL + CELL / 2)) < 1 ? sp : null;
    };
    const ring = pts.map((p, k) => ringAt(p, k));
    ring.forEach((g, k) => { if (g) { curved[k] = false; uturn[k] = false; } });
    // lane positions (already offset) round the ring: in from the square's edge (or from a point
    // already on the ring, opt.startT), out to an edge (or off the ring into a parking space, opt.stall)
    const ringPath = (C, ua, ub, kind, opt) => {
      opt = opt || {};
      const L = lane, Rl = ringLaneR(kind), out = [];
      const dl = Math.asin(Math.min(0.9, Math.abs(L) / Rl));
      const ta = Math.atan2(ua.y, ua.x), tb = Math.atan2(ub.y, ub.x);
      // a roundabout's island turns cars aside as they come in; a cul-de-sac's turning space is
      // joined almost head on, so the car drifts out to the circle and on round without a wobble
      const cds = kind === 'culdesac', jIn = ringJoinA(kind, L);
      const t1 = opt.startT != null ? opt.startT : ta - jIn;
      const norm = D => { while (D < 0.2) D += 2 * Math.PI; while (D > 2 * Math.PI + 0.2) D -= 2 * Math.PI; return D; };
      const D = norm(t1 - (opt.stall ? ringPeelT(C, kind, opt.stall.S, opt.stall.nose) : tb + jIn)) + 2 * Math.PI * (opt.loops || 0);
      const bz = (P0, P1, P2, P3) => {
        const n = Math.max(4, Math.ceil(Math.hypot(P3.x - P0.x, P3.y - P0.y) / 2));
        for (let j = 1; j <= n; j++) { const t = j / n, u = 1 - t; out.push({ x: u * u * u * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * P3.x, y: u * u * u * P0.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * P3.y }); }
      };
      const k = 7;
      if (opt.startT == null) {
        const hin = { x: -ua.x, y: -ua.y }, rin = { x: -hin.y, y: hin.x };
        const A0 = { x: C.x + ua.x * R + rin.x * L, y: C.y + ua.y * R + rin.y * L };
        const A1 = { x: C.x + Rl * Math.cos(t1), y: C.y + Rl * Math.sin(t1) }, tA = { x: Math.sin(t1), y: -Math.cos(t1) };
        const kA = cds ? Math.hypot(A1.x - A0.x, A1.y - A0.y) * 0.4 : k;
        bz(A0, { x: A0.x + hin.x * kA, y: A0.y + hin.y * kA }, { x: A1.x - tA.x * kA, y: A1.y - tA.y * kA }, A1);
      }
      const n = Math.max(2, Math.ceil(D * Rl / 2)), lap = 2 * Math.PI * (opt.loops || 0);
      const midJ = Math.round(n * (lap + (D - lap) / 2) / D);         // (the middle of the last time round)
      for (let j = opt.startT == null ? 1 : 0; j <= n; j++) {
        const th = t1 - D * j / n;
        out.push({ x: C.x + Rl * Math.cos(th), y: C.y + Rl * Math.sin(th), mid: opt.stall ? j === n : j === midJ });
      }
      const t2b = t1 - D, B0 = { x: C.x + Rl * Math.cos(t2b), y: C.y + Rl * Math.sin(t2b) }, tB = { x: Math.sin(t2b), y: -Math.cos(t2b) };
      if (opt.stall) {                                          // off the ring, nose first into the space
        const S = opt.stall.S, nz = opt.stall.nose, d = Math.hypot(S.x - B0.x, S.y - B0.y) * 0.42;
        bz(B0, { x: B0.x + tB.x * d, y: B0.y + tB.y * d }, { x: S.x - nz.x * d, y: S.y - nz.y * d }, S);
      } else {
        const rout = { x: -ub.y, y: ub.x };
        const B1 = { x: C.x + ub.x * R + rout.x * L, y: C.y + ub.y * R + rout.y * L };
        const kB = cds ? Math.hypot(B1.x - B0.x, B1.y - B0.y) * 0.4 : k;
        bz(B0, { x: B0.x + tB.x * kB, y: B0.y + tB.y * kB }, { x: B1.x - ub.x * kB, y: B1.y - ub.y * kB }, B1);
      }
      return out;
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], u = unit(a, b);
      const s0 = (curved[i] || ring[i]) ? R : 0, s1 = u.l - ((curved[i + 1] || ring[i + 1]) ? R : 0);
      if (i > 0 && !curved[i] && !ring[i]) vRaw[i] = raw.length;
      const onRing = (a.ringT != null && ring[i + 1]) || (ring[i] && b.stallNose);   // (that stretch is drawn by the ring)
      if (!onRing) for (let t = s0; t <= s1; t += 2) push(a.x + u.x * t, a.y + u.y * t, !!hidden[i + 1], t === s0 && uturn[i]);
      if (ring[i + 1]) {
        const nx = pts[i + 2], ub = unit(b, nx);
        const opt = { startT: a.ringT != null ? a.ringT : null, stall: nx.stallNose ? { S: nx, nose: nx.stallNose } : null, loops: b.loops || 0 };
        ringPath(b, { x: -u.x, y: -u.y }, ub, ring[i + 1], opt).forEach(q => { if (q.mid) vRaw[i + 1] = raw.length; raw.push({ x: q.x, y: q.y, hid: false, abs: true }); });
        if (vRaw[i + 1] == null) vRaw[i + 1] = raw.length - 1;
      }
      if (curved[i + 1]) {
        const nb = unit(b, pts[i + 2]);
        const from = { x: b.x - u.x * R, y: b.y - u.y * R };
        const ctr = { x: from.x + nb.x * R, y: from.y + nb.y * R };
        const a0 = Math.atan2(from.y - ctr.y, from.x - ctr.x), cross = u.x * nb.y - u.y * nb.x;
        for (let j = 1; j <= 12; j++) {
          const th = a0 + (cross > 0 ? 1 : -1) * (Math.PI / 2) * j / 12;
          if (j === 6) vRaw[i + 1] = raw.length;
          push(ctr.x + R * Math.cos(th), ctr.y + R * Math.sin(th), false);
        }
      }
    }
    vRaw[pts.length - 1] = raw.length;
    push(pts[pts.length - 1].x, pts[pts.length - 1].y, false);
    // optional taper: the lane offset eases to 0 over the first/last 24 units
    const rs = [0];
    for (let i = 1; i < raw.length; i++) rs.push(rs[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
    const rTot = rs[rs.length - 1];
    // road ramps: in a ramp mouth the lanes spread out to either side of the hatched island, and
    // ease back in over the interchange (straight across one, they stay spread)
    const flare = new Float64Array(raw.length);
    if (lane === CAR_LANE) {
      const cross = [];                                                  // where the route passes between a mouth and the highway
      for (let i = 1; i < raw.length; i++) {
        if (raw[i].abs || raw[i - 1].abs || raw[i].hid) continue;
        const r0 = Math.floor(raw[i - 1].y / CELL), c0 = Math.floor(raw[i - 1].x / CELL), r1 = Math.floor(raw[i].y / CELL), c1 = Math.floor(raw[i].x / CELL);
        if (r0 === r1 && c0 === c1) continue;
        const d0 = rampFlareDir(r0, c0), d1 = rampFlareDir(r1, c1);
        if (d0 && r0 + DIRVEC[d0][0] === r1 && c0 + DIRVEC[d0][1] === c1) cross.push({ s: rs[i], mouth: [r0, c0], hw: [r1, c1], into: true });
        else if (d1 && r1 + DIRVEC[d1][0] === r0 && c1 + DIRVEC[d1][1] === c0) cross.push({ s: rs[i], mouth: [r1, c1], hw: [r0, c0], into: false });
      }
      if (cross.length) {
        const ss = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x), W = rampLaneAt(0) - ARM_W / 4;
        for (let i = 0; i < raw.length; i++) {
          if (raw[i].abs) continue;
          const r = Math.floor(raw[i].y / CELL), c = Math.floor(raw[i].x / CELL);
          let ex = 0;
          cross.forEach((x, k) => {
            const e = Math.abs(rs[i] - x.s);
            if (r === x.mouth[0] && c === x.mouth[1]) ex = Math.max(ex, rampLaneAt(e) - ARM_W / 4);
            else if (r === x.hw[0] && c === x.hw[1]) {
              const y = cross[x.into ? k + 1 : k - 1];                   // straight across: on into the mouth on the far side
              if (y && y.into !== x.into && y.hw[0] === r && y.hw[1] === c && Math.abs(y.s - x.s) < CELL + 6) ex = Math.max(ex, W);
              else ex = Math.max(ex, W * (1 - ss(e / 36)));
            }
          });
          flare[i] = ex;
        }
      }
    }
    const laneAt = i => (lane + flare[i]) * Math.min(1, taper && taper.start ? rs[i] / 24 : 1, taper && taper.end ? (rTot - rs[i]) / 24 : 1);
    const out = [], rawOut = [], utIdx = [];
    const nearRing = i => { for (let d = -2; d <= 2; d++) { const q = raw[i + d]; if (q && q.abs) return true; } return false; };
    for (let i = 0; i < raw.length; i++) {
      rawOut[i] = out.length;
      const ln = laneAt(i);
      if (raw[i].ut && i > 0) {
        // U-turn: a long half loop swinging left from this lane, on past the
        // turning point and back into the other lane
        let j = i - 1; while (j > 0 && Math.hypot(raw[j].x - raw[i].x, raw[j].y - raw[i].y) < 0.5) j--;
        const u = unit(raw[j], raw[i]), rx = -u.y, ry = u.x, first = out.length, A = Math.max(UTURN_REACH, Math.abs(ln));
        for (let k = 0; k <= 16; k++) {
          const ph = Math.PI * k / 16, cs = Math.cos(ph), sn = Math.sin(ph);
          const x = raw[i].x + rx * ln * cs + u.x * A * sn, y = raw[i].y + ry * ln * cs + u.y * A * sn;
          let hx = -rx * ln * sn + u.x * A * cs, hy = -ry * ln * sn + u.y * A * cs; const hl = Math.hypot(hx, hy) || 1; hx /= hl; hy /= hl;
          out.push({ x, y, hx, hy, hid: false, r: Math.floor(raw[i].y / CELL), c: Math.floor(raw[i].x / CELL), ut: true });
        }
        utIdx.push([first, out.length - 1]);
        continue;
      }
      let pi = i - 1, ni = i + 1;
      while (pi > 0 && Math.hypot(raw[pi].x - raw[i].x, raw[pi].y - raw[i].y) < 0.3) pi--;
      while (ni < raw.length - 1 && Math.hypot(raw[ni].x - raw[i].x, raw[ni].y - raw[i].y) < 0.3) ni++;
      let p = raw[Math.max(0, pi)], n = raw[Math.min(raw.length - 1, ni)];
      // where the route doubles back (a U-turn), the points either side lie the same way: keep to the side it came from
      const bx = raw[i].x - p.x, by = raw[i].y - p.y, fx = n.x - raw[i].x, fy = n.y - raw[i].y;
      if (bx * fx + by * fy < 0 && Math.hypot(bx, by) > 0.01) n = raw[i];
      const l = Math.hypot(n.x - p.x, n.y - p.y) || 1, hx = (n.x - p.x) / l, hy = (n.y - p.y) / l;
      const lo = raw[i].abs ? 0 : ln;                       // (round a roundabout: already in lane)
      if (!raw[i].abs && ((i > 0 && raw[i - 1].abs) || (i < raw.length - 1 && raw[i + 1].abs))) {   // next to the ring: heading from the straight side only
        const pp = i > 0 && !raw[i - 1].abs ? raw[i - 1] : raw[i], nn = i < raw.length - 1 && !raw[i + 1].abs ? raw[i + 1] : raw[i];
        const l2 = Math.hypot(nn.x - pp.x, nn.y - pp.y);
        if (l2 > 0.01) { const gx = (nn.x - pp.x) / l2, gy = (nn.y - pp.y) / l2;
          out.push({ x: raw[i].x - gy * ln, y: raw[i].y + gx * ln, hx: gx, hy: gy, hid: raw[i].hid, r: Math.floor(raw[i].y / CELL), c: Math.floor(raw[i].x / CELL), ring: true }); continue; }
      }
      out.push({ x: raw[i].x - hy * lo, y: raw[i].y + hx * lo, hx, hy, hid: raw[i].hid,
                 r: Math.floor(raw[i].y / CELL), c: Math.floor(raw[i].x / CELL), ring: !!raw[i].abs || nearRing(i) || flare[i] > 0 || flare[Math.max(0, i - 2)] > 0 || flare[Math.min(raw.length - 1, i + 2)] > 0 });
    }
    let acc = 0;
    // where the ring's own lane points meet the straight's centre-line ones, take the heading from
    // the points as placed (from the raw points it snapped by ~60° at every roundabout/cul-de-sac edge)
    for (let i = 0; i < out.length; i++) {
      if (out[i].ut || !out[i].ring) continue;
      let j = i - 1, k = i + 1;
      while (j >= 0 && Math.hypot(out[j].x - out[i].x, out[j].y - out[i].y) < 0.3) j--;
      while (k < out.length && Math.hypot(out[k].x - out[i].x, out[k].y - out[i].y) < 0.3) k++;
      const P = j >= 0 ? out[j] : out[i], N = k < out.length ? out[k] : out[i], l = Math.hypot(N.x - P.x, N.y - P.y);
      if (l > 0.05) { out[i].hx = (N.x - P.x) / l; out[i].hy = (N.y - P.y) / l; }
    }
    out.forEach((q, i) => { if (i) acc += Math.hypot(q.x - out[i - 1].x, q.y - out[i - 1].y); q.s = acc; });
    out.vertexS = vRaw.map(ri => out[Math.min(out.length - 1, rawOut[Math.min(raw.length - 1, ri)])].s);
    out.uturns = utIdx.map(([a, b]) => ({ s0: out[a].s, s1: out[b].s }));
    return out;
  }
  function sampleAt(sm, s) { // position + heading at arc length s (clamped)
    if (s <= 0) return sm[0];
    if (s >= sm[sm.length - 1].s) return sm[sm.length - 1];
    let lo = 0, hi = sm.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sm[m].s <= s) lo = m; else hi = m; }
    const a = sm[lo], b = sm[hi], f = (s - a.s) / ((b.s - a.s) || 1);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, hx: a.hx + (b.hx - a.hx) * f, hy: a.hy + (b.hy - a.hy) * f, hid: a.hid && b.hid };
  }

  // Stop lines on a road trip: wherever it drives into a junction or a level
  // crossing from one of the sides that has a signal. `frontHalf` is half the
  // front unit's length, so its nose (not its middle) stops at the line.
  function signalSidesAt(r, c) {
    if (!inGrid(r, c)) return null;
    const cell = grid[r][c];
    if (junctions.has(cellKey(r, c))) { const on = roadNeighbors(r, c); return ['N', 'S', 'E', 'W'].filter(d => on[d]); }
    if (cell.kind === 'special' && cell.special === 'railcross-h') return ['N', 'S'];
    if (cell.kind === 'special' && cell.special === 'railcross-v') return ['E', 'W'];
    return null;
  }
  function roadStops(sm, frontHalf) {
    const stops = [];
    for (let i = 1; i < sm.length; i++) {
      const a = sm[i - 1], b = sm[i];
      if (a.r === b.r && a.c === b.c) continue;
      const sides = signalSidesAt(b.r, b.c);
      if (!sides) continue;
      const side = b.r < a.r ? 'S' : b.r > a.r ? 'N' : b.c < a.c ? 'E' : 'W'; // the side of the square we came in through
      if (sides.includes(side)) stops.push({ s: b.s - frontHalf - 1.5, r: b.r, c: b.c, side });
    }
    return stops;
  }

  // ── drawing (every unit drawn pointing along +x, centred on 0,0) ──
  const shadow = (L, W, rx) => svgEl('rect', { x: -L / 2 + 0.8, y: -W / 2 + 0.9, width: L, height: W, rx, fill: 'rgba(0,0,0,0.22)' });
  function lights(g, L, W) {
    [-1, 1].forEach(sd => {
      g.appendChild(svgEl('rect', { x: L / 2 - 1.1, y: sd * (W / 2 - 1.5) - 0.6, width: 1, height: 1.2, rx: 0.3, fill: '#fff6b0' }));
      g.appendChild(svgEl('rect', { x: -L / 2 + 0.1, y: sd * (W / 2 - 1.5) - 0.6, width: 0.9, height: 1.2, rx: 0.3, fill: TAIL.off, 'data-tail': '1' }));
    });
  }
  function makeCarEl(color) {
    const L = CAR_LEN, W = CAR_WID, g = svgEl('g', {});
    const dark = color === '#263238' ? '#11181c' : 'rgba(0,0,0,0.35)', glass = '#bcd9ec';
    g.appendChild(shadow(L, W, 2.4));
    g.appendChild(svgEl('rect', { x: -L / 2, y: -W / 2, width: L, height: W, rx: 2.4, fill: color, stroke: dark, 'stroke-width': 0.6 }));
    g.appendChild(svgEl('rect', { x: 1.2, y: -W / 2 + 0.9, width: 2.6, height: W - 1.8, rx: 0.9, fill: glass }));
    g.appendChild(svgEl('rect', { x: -3.6, y: -W / 2 + 0.8, width: 4.8, height: W - 1.6, rx: 1.1, fill: color, stroke: dark, 'stroke-width': 0.35 }));
    g.appendChild(svgEl('rect', { x: -5.4, y: -W / 2 + 1.1, width: 1.6, height: W - 2.2, rx: 0.7, fill: glass }));
    lights(g, L, W);
    return g;
  }
  function makeTaxiEl() {
    const g = makeCarEl('#fbc02d'), L = CAR_LEN, W = CAR_WID;
    for (let i = 0; i < 6; i++) [-1, 1].forEach(sd => g.appendChild(svgEl('rect', { x: -L / 2 + 1.6 + i * 1.6, y: sd * (W / 2 - 0.55) - 0.3, width: 0.8, height: 0.6, fill: i % 2 ? '#212121' : '#fbc02d' }))); // checker stripe
    g.appendChild(svgEl('rect', { x: -2.4, y: -1.7, width: 2.2, height: 3.4, rx: 0.5, fill: '#fff8c4', stroke: '#5d4a00', 'stroke-width': 0.35 }));   // roof sign
    return g;
  }
  function makePickupEl(color) {
    const L = PICKUP_LEN, W = PICKUP_WID, g = svgEl('g', {});
    const dark = color === '#263238' ? '#11181c' : 'rgba(0,0,0,0.35)', glass = '#bcd9ec';
    g.appendChild(shadow(L, W, 2));
    g.appendChild(svgEl('rect', { x: -L / 2, y: -W / 2, width: L, height: W, rx: 2, fill: color, stroke: dark, 'stroke-width': 0.6 }));
    // cab at the front: windscreen, roof, small rear window
    g.appendChild(svgEl('rect', { x: 3.2, y: -W / 2 + 0.9, width: 2.3, height: W - 1.8, rx: 0.8, fill: glass }));
    g.appendChild(svgEl('rect', { x: -0.4, y: -W / 2 + 0.8, width: 3.8, height: W - 1.6, rx: 1, fill: color, stroke: dark, 'stroke-width': 0.35 }));
    g.appendChild(svgEl('rect', { x: -1.5, y: -W / 2 + 1.3, width: 1, height: W - 2.6, rx: 0.4, fill: glass }));
    // open bed behind the cab
    g.appendChild(svgEl('rect', { x: -L / 2 + 0.9, y: -W / 2 + 0.9, width: L / 2 - 3.1, height: W - 1.8, rx: 0.6, fill: 'rgba(0,0,0,0.42)' }));
    g.appendChild(svgEl('line', { x1: -L / 2 + 2.6, x2: -2.4, y1: 0, y2: 0, stroke: 'rgba(255,255,255,0.18)', 'stroke-width': 0.6 }));
    lights(g, L, W);
    return g;
  }
  function makeVanEl(color) {
    const L = VAN_LEN, W = VAN_WID, g = svgEl('g', {});
    const dark = color === '#263238' ? '#11181c' : 'rgba(0,0,0,0.35)', glass = '#bcd9ec';
    g.appendChild(shadow(L, W, 1.8));
    g.appendChild(svgEl('rect', { x: -L / 2, y: -W / 2, width: L, height: W, rx: 1.8, fill: color, stroke: dark, 'stroke-width': 0.6 }));
    g.appendChild(svgEl('path', { d: `M${L / 2 - 3.6} ${-W / 2 + 0.9}L${L / 2 - 1.6} ${-W / 2 + 1.4}L${L / 2 - 1.6} ${W / 2 - 1.4}L${L / 2 - 3.6} ${W / 2 - 0.9}Z`, fill: glass })); // sloping windscreen
    g.appendChild(svgEl('rect', { x: -L / 2 + 0.8, y: -W / 2 + 0.8, width: L - 5.2, height: W - 1.6, rx: 0.8, fill: 'rgba(255,255,255,0.10)', stroke: dark, 'stroke-width': 0.3 })); // high box roof
    for (const x of [-3, 2]) g.appendChild(svgEl('line', { x1: x, x2: x, y1: -W / 2 + 1.2, y2: W / 2 - 1.2, stroke: 'rgba(0,0,0,0.14)', 'stroke-width': 0.5 }));     // roof ribs
    lights(g, L, W);
    return g;
  }
  function makeBusEl([body, trim]) {
    const L = BUS_LEN, W = BUS_WID, g = svgEl('g', {});
    g.appendChild(shadow(L, W, 2));
    g.appendChild(svgEl('rect', { x: -L / 2, y: -W / 2, width: L, height: W, rx: 2, fill: body, stroke: 'rgba(0,0,0,0.4)', 'stroke-width': 0.6 }));
    g.appendChild(svgEl('rect', { x: L / 2 - 2.2, y: -W / 2 + 0.8, width: 1.6, height: W - 1.6, rx: 0.6, fill: '#bcd9ec' }));            // big windscreen
    [-1, 1].forEach(sd => g.appendChild(svgEl('rect', { x: -L / 2 + 2, y: sd > 0 ? W / 2 - 1.5 : -W / 2 + 0.5, width: L - 5, height: 1, rx: 0.4, fill: '#9cc3dc', opacity: 0.85 }))); // side windows
    g.appendChild(svgEl('rect', { x: -L / 2 + 1.6, y: -W / 2 + 1.8, width: L - 4.6, height: W - 3.6, rx: 1, fill: 'rgba(255,255,255,0.16)' })); // roof
    g.appendChild(svgEl('rect', { x: -4, y: -2, width: 8, height: 4, rx: 0.8, fill: '#cfd8dc', stroke: trim, 'stroke-width': 0.4 }));       // air-conditioning unit
    for (const x of [-L / 2 + 5, L / 2 - 9]) g.appendChild(svgEl('rect', { x, y: -1.3, width: 3, height: 2.6, rx: 0.5, fill: 'rgba(0,0,0,0.22)' })); // roof hatches
    g.appendChild(svgEl('rect', { x: -L / 2 + 0.6, y: -W / 2 + 1.4, width: 0.8, height: W - 2.8, fill: trim }));                           // rear trim
    lights(g, L, W);
    return g;
  }
  function makeMotoEl(color) {
    const L = MOTO_LEN, g = svgEl('g', {});
    g.appendChild(svgEl('ellipse', { cx: 0.6, cy: 0.7, rx: L / 2, ry: 1.6, fill: 'rgba(0,0,0,0.22)' }));
    g.appendChild(svgEl('rect', { x: L / 2 - 1.8, y: -0.55, width: 1.8, height: 1.1, rx: 0.5, fill: '#212121' }));      // front tyre
    g.appendChild(svgEl('rect', { x: -L / 2, y: -0.6, width: 1.9, height: 1.2, rx: 0.5, fill: '#212121' }));           // rear tyre
    g.appendChild(svgEl('rect', { x: -L / 2 + 1.2, y: -0.9, width: L - 2.6, height: 1.8, rx: 0.9, fill: color, stroke: 'rgba(0,0,0,0.4)', 'stroke-width': 0.3 })); // tank and seat
    g.appendChild(svgEl('line', { x1: 1.9, x2: 1.9, y1: -1.6, y2: 1.6, stroke: '#424242', 'stroke-width': 0.5, 'stroke-linecap': 'round' }));        // handlebars
    g.appendChild(svgEl('ellipse', { cx: -0.5, cy: 0, rx: 1.1, ry: 1.6, fill: '#37474f', 'data-rider': '1' }));                            // rider's shoulders
    g.appendChild(svgEl('circle', { cx: 0.1, cy: 0, r: 0.95, fill: pick(['#fafafa', '#212121', '#e53935', '#1e88e5', '#fdd835']), stroke: 'rgba(0,0,0,0.4)', 'stroke-width': 0.25, 'data-rider': '1' })); // helmet
    g.appendChild(svgEl('circle', { cx: L / 2 - 0.2, cy: 0, r: 0.45, fill: '#fff6b0' }));
    g.appendChild(svgEl('rect', { x: -L / 2 - 0.1, y: -0.45, width: 0.6, height: 0.9, rx: 0.2, fill: TAIL.off, 'data-tail': '1' }));
    return g;
  }
  function makeTractorEl(color) {
    const L = TRACTOR_LEN, W = SEMI_WID, g = svgEl('g', {});
    g.appendChild(shadow(L, W, 1.6));
    g.appendChild(svgEl('rect', { x: -L / 2, y: -W / 2, width: L, height: W, rx: 1.6, fill: '#3b3f44' }));                    // chassis
    g.appendChild(svgEl('rect', { x: -0.6, y: -W / 2, width: L / 2 + 0.6, height: W, rx: 1.6, fill: color, stroke: 'rgba(0,0,0,0.4)', 'stroke-width': 0.5 })); // cab
    g.appendChild(svgEl('rect', { x: L / 2 - 2.1, y: -W / 2 + 0.9, width: 1.6, height: W - 1.8, rx: 0.6, fill: '#bcd9ec' }));                   // windscreen
    g.appendChild(svgEl('rect', { x: 0.4, y: -W / 2 + 1.1, width: L / 2 - 3, height: W - 2.2, rx: 0.8, fill: 'rgba(255,255,255,0.18)' }));      // roof fairing
    [-1, 1].forEach(sd => g.appendChild(svgEl('circle', { cx: -1.6, cy: sd * (W / 2 - 1.1), r: 0.8, fill: '#9e9e9e' })));                       // exhaust stacks
    g.appendChild(svgEl('circle', { cx: -L / 2 + 2.6, cy: 0, r: 1.5, fill: '#25282b' }));                                                       // fifth wheel
    [-1, 1].forEach(sd => g.appendChild(svgEl('rect', { x: L / 2 - 0.9, y: sd * (W / 2 - 1.4) - 0.6, width: 0.8, height: 1.2, rx: 0.3, fill: '#fff6b0' })));
    return g;
  }
  function makeTrailerEl(colors) {
    const [box, stripe] = colors, L = TRAILER_LEN, W = SEMI_WID, g = svgEl('g', {});
    g.appendChild(shadow(L, W, 1));
    g.appendChild(svgEl('rect', { x: -L / 2, y: -W / 2, width: L, height: W, rx: 1, fill: box, stroke: 'rgba(0,0,0,0.35)', 'stroke-width': 0.6 }));
    for (let x = -L / 2 + 3; x < L / 2 - 1; x += 3) g.appendChild(svgEl('line', { x1: x, x2: x, y1: -W / 2 + 0.5, y2: W / 2 - 0.5, stroke: 'rgba(0,0,0,0.10)', 'stroke-width': 0.5 })); // roof ribs
    g.appendChild(svgEl('rect', { x: -L / 2 + 4, y: -1, width: L - 8, height: 2, rx: 1, fill: stripe }));
    [-1, 1].forEach(sd => g.appendChild(svgEl('rect', { x: -L / 2 + 0.1, y: sd * (W / 2 - 1.5) - 0.6, width: 0.9, height: 1.2, rx: 0.3, fill: TAIL.off, 'data-tail': '1' })));
    return g;
  }
  function makeTrainUnitEl(liv, isLoco) {
    const L = isLoco ? LOCO_LEN : WAGON_LEN, W = TRAIN_WID, g = svgEl('g', {});
    g.appendChild(shadow(L, W, 2));
    if (isLoco) {
      // rounded nose at the front (+x), windscreen, roof grille, headlight
      g.appendChild(svgEl('path', { d: `M${-L / 2} ${-W / 2 + 1.2}Q${-L / 2} ${-W / 2} ${-L / 2 + 1.2} ${-W / 2}L${L / 2 - 4.5} ${-W / 2}Q${L / 2} ${-W / 2} ${L / 2} 0Q${L / 2} ${W / 2} ${L / 2 - 4.5} ${W / 2}L${-L / 2 + 1.2} ${W / 2}Q${-L / 2} ${W / 2} ${-L / 2} ${W / 2 - 1.2}Z`, fill: liv.body, stroke: 'rgba(0,0,0,0.4)', 'stroke-width': 0.6 }));
      g.appendChild(svgEl('path', { d: `M${L / 2 - 5.5} ${-W / 2 + 1.2}Q${L / 2 - 1.3} ${-W / 2 + 1.6} ${L / 2 - 1.3} 0Q${L / 2 - 1.3} ${W / 2 - 1.6} ${L / 2 - 5.5} ${W / 2 - 1.2}Z`, fill: '#bcd9ec' }));
      g.appendChild(svgEl('rect', { x: -L / 2 + 2, y: -W / 2 + 2, width: L - 10, height: W - 4, rx: 1, fill: liv.roof }));
      for (let x = -L / 2 + 3.5; x < L / 2 - 9; x += 2.4) g.appendChild(svgEl('line', { x1: x, x2: x, y1: -W / 2 + 2.6, y2: W / 2 - 2.6, stroke: 'rgba(0,0,0,0.35)', 'stroke-width': 0.6 }));
      g.appendChild(svgEl('rect', { x: L / 2 - 1.3, y: -0.7, width: 1.1, height: 1.4, rx: 0.4, fill: '#fff6b0' }));
    } else {
      // passenger coach: roof with a centre stripe and a row of vents
      g.appendChild(svgEl('rect', { x: -L / 2, y: -W / 2, width: L, height: W, rx: 1.6, fill: liv.body, stroke: 'rgba(0,0,0,0.4)', 'stroke-width': 0.6 }));
      g.appendChild(svgEl('rect', { x: -L / 2 + 1.2, y: -W / 2 + 1.6, width: L - 2.4, height: W - 3.2, rx: 1, fill: liv.roof }));
      g.appendChild(svgEl('line', { x1: -L / 2 + 1.2, x2: L / 2 - 1.2, y1: 0, y2: 0, stroke: liv.stripe, 'stroke-width': 0.9 }));
      for (let x = -L / 2 + 4; x < L / 2 - 3; x += 6) g.appendChild(svgEl('rect', { x: x - 1, y: -W / 2 + 2.2, width: 2, height: 1.3, rx: 0.3, fill: 'rgba(0,0,0,0.3)' }));
    }
    return g;
  }

  /* ── The traffic overlay ──
     Everything that moves (vehicles, people, trains, ships, planes, signals,
     the decks drawn over them) is drawn in a second SVG laid exactly over the
     map (#trafficSvg), on its own compositing layer. A moving car then only
     repaints that layer, which is nearly empty, instead of the map's
     thousands of road, building and terrain shapes under it.
     The two SVGs share size, position and viewBox (syncOverlay, every frame
     and on every zoom or pan). Unless labelsUnderTraffic, the labels and the
     route are mirrored above the traffic in a third SVG (#mapTopSvg) with
     <use>: the originals stay in the map, invisible but still tappable.
     Older page code that looks in the map SVG for the traffic layers
     (svg.querySelector('#signalLayer'), svg.insertBefore(x, thatLayer)) still
     works: those two calls on the map SVG also reach into the overlay. */
  var trafficSvg = null, topSvg = null, overlayKey = '', mirrorKey = '';   // (var: the map is first built before this line runs)
  /* Rendering style. 'fast' (the default): the traffic overlay above, and the camera shift
     (panning and following a car slide the drawn map instead of redrawing it every frame).
     'classic': the old way: everything that moves is drawn in the map SVG itself, under the
     labels, and every pan sets the map's viewBox again. Set with HouseCity.setRenderStyle(), or
     window.HouseCityConfig.render ('fast' | 'classic' | 'auto' = as the person last chose). */
  var classicRender = (() => {
    if (CITY_CFG.render === 'classic' || CITY_CFG.render === 'fast') return CITY_CFG.render === 'classic';
    try { return localStorage.getItem('city-playground-render') === 'classic'; } catch (e) { return false; }
  })();
  const layerHost = () => classicRender ? svg : trafficSvg;
  function setRenderStyle(style) {
    const classic = style === 'classic';
    if (CITY_CFG.render == null || CITY_CFG.render === 'auto') { try { localStorage.setItem('city-playground-render', classic ? 'classic' : 'fast'); } catch (e) { /* ignore */ } }
    if (classic === classicRender) return;
    classicRender = classic;
    // take the moving layers down; they are built again in the new place (the traffic starts afresh)
    const was = trafficOn;
    if (was) setTraffic(false);
    [trailLayer, shipLayer, bridgeLayer, vehLayer, footLayer, deckVehLayer, pedLayer, sigLayer, airLayer, shadeLayer].forEach(l => { if (l) l.remove(); });
    ['#tunnelCarClip', '#carDefs'].forEach(sel => { const el = Element.prototype.querySelector.call(svg, sel); if (el) el.remove(); });
    removeOverlay();
    if (cam) { clearTimeout(cam.timer); cam.last = null; }
    applyMapView();
    if (was) setTraffic(true);
  }
  const getRenderStyle = () => classicRender ? 'classic' : 'fast';
  const MIRRORED = ['labelLayer', 'pathLayer'];
  function ensureOverlay() {
    if (classicRender) { if (trafficSvg) removeOverlay(); return; }
    if (trafficSvg && trafficSvg.isConnected && trafficSvg.parentNode === svg.parentNode) return;
    removeOverlay();
    const mk = id => {
      const o = svgEl('svg', { id, 'aria-hidden': 'true', focusable: 'false', class: 'city-overlay' });
      o.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;overflow:hidden;will-change:transform;';
      return o;
    };
    trafficSvg = mk('trafficSvg');
    svg.parentNode.insertBefore(trafficSvg, svg.nextSibling);
    if (!CITY_CFG.labelsUnderTraffic) { topSvg = mk('mapTopSvg'); svg.parentNode.insertBefore(topSvg, trafficSvg.nextSibling); }
    overlayKey = mirrorKey = '';
    if (!svg._overlayShim) {
      svg._overlayShim = true;
      const nativeQS = Element.prototype.querySelector, nativeIB = Node.prototype.insertBefore;
      svg.querySelector = function (sel) { return nativeQS.call(this, sel) || (trafficSvg && trafficSvg.isConnected ? nativeQS.call(trafficSvg, sel) : null); };
      svg.insertBefore = function (node, ref) { return ref && ref.parentNode && ref.parentNode !== this ? ref.parentNode.insertBefore(node, ref) : nativeIB.call(this, node, ref); };
    }
    syncOverlay();
  }
  function removeOverlay() {
    Array.prototype.slice.call(svg.children).forEach(w => { if (!w.classList.contains('city-above')) return; while (w.firstChild) svg.insertBefore(w.firstChild, w); w.remove(); });
    if (trafficSvg) trafficSvg.remove();
    if (topSvg) topSvg.remove();
    trafficSvg = topSvg = null;
  }
  // keep the overlays exactly over the map: same box, same viewBox; and the mirrored layers mirrored
  function syncOverlay() {
    if (!trafficSvg || !trafficSvg.isConnected) return;
    // the overlays sit in the camera box with the map, at its top left corner, the map's size (as laid out)
    const r = viewRect();
    const box = [0, 0, r.width, r.height].map(n => n.toFixed(2)).join(' ');
    const vb = svg.getAttribute('viewBox') || '', key = box + '|' + vb;
    if (key !== overlayKey) {
      overlayKey = key;
      const [x, y, w, h] = box.split(' ');
      [trafficSvg, topSvg].forEach(o => {
        if (!o) return;
        o.style.left = x + 'px'; o.style.top = y + 'px'; o.style.width = w + 'px'; o.style.height = h + 'px';
        o.setAttribute('viewBox', vb);
        const pa = svg.getAttribute('preserveAspectRatio'); if (pa) o.setAttribute('preserveAspectRatio', pa);
      });
    }
    if (!topSvg) return;
    // the labels and the route, over the traffic: each original in an invisible wrapper (still tappable), a <use> of it on top
    const live = MIRRORED.map(id => document.getElementById(id)).filter(el => el && svg.contains(el));
    let k = '', moved = false;
    live.forEach(el => {
      if (!(el.parentNode && el.parentNode !== svg && el.parentNode.classList && el.parentNode.classList.contains('city-above'))) {
        const w = svgEl('g', { class: 'city-above', opacity: 0 });
        el.parentNode.insertBefore(w, el);
        w.appendChild(el);
        moved = true;
      }
      k += el.id + ';';
    });
    if (moved) Array.prototype.forEach.call(svg.children, w => { if (w.classList.contains('city-above') && !w.firstChild) w.remove(); });
    if (k !== mirrorKey) {
      mirrorKey = k;
      topSvg.innerHTML = '';
      live.forEach(el => { const u = svgEl('use', { href: '#' + el.id }); u.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#' + el.id); topSvg.appendChild(u); });
    }
  }
  window.addEventListener('resize', () => requestAnimationFrame(syncOverlay));

  function ensureLayers() {
    ensureOverlay();
    if (airLayer && airLayer.isConnected && vehLayer && vehLayer.isConnected && sigLayer && sigLayer.isConnected && shipLayer && shipLayer.isConnected && footLayer && footLayer.isConnected && deckVehLayer && deckVehLayer.isConnected && pedLayer && pedLayer.isConnected) return;
    // the map was rebuilt (resize, open file…): everything moving goes with it
    vehicles = []; signals = []; netSig = ''; peds = []; pedSigs = [];
    const host = layerHost();
    let defs = Element.prototype.querySelector.call(host, '#carDefs');
    if (!defs) { defs = svgEl('defs', { id: 'carDefs' }); host.insertBefore(defs, host.firstChild); }
    defs.innerHTML = '';
    const clip = svgEl('clipPath', { id: 'carClip' });
    clip.appendChild(svgEl('rect', { x: 0, y: 0, width: COLS * CELL, height: ROWS * CELL }));
    defs.appendChild(clip);
    trailLayer = svgEl('g', { id: 'trailLayer', 'clip-path': 'url(#carClip)' }); trails = [];
    shipLayer = svgEl('g', { id: 'shipLayer', 'clip-path': 'url(#carClip)' });
    bridgeLayer = svgEl('g', { id: 'bridgeDeckLayer' });
    vehLayer = svgEl('g', { id: 'carLayer', 'clip-path': 'url(#carClip)' });
    sigLayer = svgEl('g', { id: 'signalLayer' });
    footLayer = svgEl('g', { id: 'footbridgeLayer' });
    deckVehLayer = svgEl('g', { id: 'deckCarLayer', 'clip-path': 'url(#carClip)' });
    // vehicles going through a tunnel are drawn here, masked out from each
    // portal onwards, so they slide in under the portal and bank
    const tunnelClip = svgEl('g', { id: 'tunnelCarClip', 'clip-path': 'url(#carClip)' });
    tunnelVehLayer = svgEl('g', { id: 'tunnelCarLayer', mask: 'url(#tunnelMask)' });
    tunnelClip.appendChild(tunnelVehLayer);
    pedLayer = svgEl('g', { id: 'pedLayer', 'clip-path': 'url(#carClip)' });
    airLayer = svgEl('g', { id: 'airLayer', 'clip-path': 'url(#carClip)' }); planes = []; helis = [];
    // in the traffic overlay, over the whole map (the labels and the route are mirrored above it);
    // classic rendering: in the map itself, under the labels and the route
    const under = classicRender ? (qsMain('#labelLayer') || qsMain('#pathLayer')) : null;
    [trailLayer, shipLayer, bridgeLayer, vehLayer, tunnelClip, footLayer, deckVehLayer, pedLayer, sigLayer, airLayer].forEach(l => {
      l.style.pointerEvents = 'none';
      if (under) under.parentNode.insertBefore(l, under); else host.appendChild(l);
    });
    buildTunnelMask();
    drawPortalShades();
  }
  // the shadow each tunnel portal casts onto its road, drawn above the
  // vehicles so they drive through the shade
  let shadeLayer = null;
  function drawPortalShades() {
    if (!shadeLayer) shadeLayer = svgEl('g', { id: 'portalShadeLayer', 'pointer-events': 'none' });
    const after = layerHost() && Element.prototype.querySelector.call(layerHost(), '#tunnelCarClip');
    if (after) { if (after.nextSibling !== shadeLayer) after.parentNode.insertBefore(shadeLayer, after.nextSibling); }
    else if (!shadeLayer.isConnected) { const b = qsMain('#labelLayer') || qsMain('#pathLayer'); if (b) b.parentNode.insertBefore(shadeLayer, b); else svg.appendChild(shadeLayer); }
    shadeLayer.innerHTML = '';
    const ENT = { "tunnel-n": "N", "tunnel-s": "S", "tunnel-e": "E", "tunnel-w": "W" };
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const d = ENT[grid[r][c].special];
      if (grid[r][c].kind !== 'special' || !d) continue;
      const [dr, dc] = DIRVEC[d], ctr = cellCenter(r, c), back = PORTAL_OFF;   // the face is PORTAL_OFF past the centre, away from the entrance
      const fx = ctr.x - dc * back, fy = ctr.y - dr * back;
      shadeLayer.appendChild(svgEl('rect', dc
        ? { x: dc > 0 ? fx : fx - 3.5, y: r * CELL, width: 3.5, height: CELL, fill: 'rgba(0,0,0,0.25)' }
        : { x: c * CELL, y: dr > 0 ? fy : fy - 3.5, width: CELL, height: 3.5, fill: 'rgba(0,0,0,0.25)' }));
    }
  }

  // The mask over the tunnel layer: everything shows except the strip
  // underground between each pair of tunnel portals.
  const PORTAL_OFF = CELL / 2 - 7;               // the portal face, past the tunnel square's centre (the portal is at the far end of the square)
  function buildTunnelMask() {
    const defs = layerHost() && Element.prototype.querySelector.call(layerHost(), '#carDefs');
    if (!defs) return;
    let m = defs.querySelector('#tunnelMask');
    if (!m) { m = svgEl('mask', { id: 'tunnelMask', maskUnits: 'userSpaceOnUse', x: -CELL, y: -CELL, width: (COLS + 2) * CELL, height: (ROWS + 2) * CELL }); defs.appendChild(m); }
    m.innerHTML = '';
    m.appendChild(svgEl('rect', { x: -CELL, y: -CELL, width: (COLS + 2) * CELL, height: (ROWS + 2) * CELL, fill: '#fff' }));
    const ENT = { "tunnel-n": "N", "tunnel-s": "S", "tunnel-e": "E", "tunnel-w": "W" }, hw = CELL * 0.42;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const d = ENT[grid[r][c].special];
      if (grid[r][c].kind !== 'special' || !d) continue;
      // from this portal face, underground in the far direction, to the next tunnel facing back (or the map edge)
      const far = OPPOSITE[d], [dr, dc] = DIRVEC[far], ctr = cellCenter(r, c);
      const face = { x: ctr.x + dc * PORTAL_OFF, y: ctr.y + dr * PORTAL_OFF };
      let rr = r + dr, cc = c + dc, end = null;
      while (inGrid(rr, cc)) {
        if (grid[rr][cc].kind === 'special' && ENT[grid[rr][cc].special] === far) { const o = cellCenter(rr, cc); end = { x: o.x - dc * PORTAL_OFF, y: o.y - dr * PORTAL_OFF }; break; }
        rr += dr; cc += dc;
      }
      if (!end) end = { x: ctr.x + dc * CELL / 2, y: ctr.y + dr * CELL / 2 };       // (shut: nothing goes in)
      const x1 = dc ? Math.min(face.x, end.x) : ctr.x - hw, x2 = dc ? Math.max(face.x, end.x) : ctr.x + hw;
      const y1 = dr ? Math.min(face.y, end.y) : ctr.y - hw, y2 = dr ? Math.max(face.y, end.y) : ctr.y + hw;
      m.appendChild(svgEl('rect', { x: x1, y: y1, width: x2 - x1, height: y2 - y1, fill: '#000' }));
    }
  }
  // stretches of a route that run underground, as [from, to] distances along it
  function tunnelSpans(sm) {
    if (sm.tunSpans) return sm.tunSpans;
    const spans = [];
    let open = null;
    for (let i = 0; i < sm.length; i++) {
      if (sm[i].hid && open === null) open = sm[i].s;
      if (!sm[i].hid && open !== null) { spans.push([open, sm[i].s]); open = null; }
    }
    if (open !== null) spans.push([open, sm[sm.length - 1].s]);
    return (sm.tunSpans = spans);
  }
  // is any part of the vehicle in, or about to enter, a tunnel?
  function inTunnel(v) {
    if (v.type !== 'road' || !v.trip || !v.trip.tun || !v.trip.tun.some(Boolean) || !tunnelVehLayer) return false;
    const a = v.s - (v.length || 20) - 4, b = v.s + (v.half || 8) + 4;
    return tunnelSpans(v.sm).some(([s0, s1]) => b >= s0 - 12 && a <= s1 + 12);
  }

  // Signals stand on the right-hand corner of each approach. Junctions get a
  // three-lamp head pointing at the oncoming lane; level crossings get an
  // upright crossbuck (the white X) over a bar with two red lamps.
  let lightStyle = (() => { try { return localStorage.getItem('city-playground-lights2') || 'mastcount'; } catch (e) { return 'mastcount'; } })();
  let spanDone = new Set();
  // 🚦 a junction's own kind of lights (the 🚦 chip, dropped on it again and again: the next kind each time)
  const LIGHT_STYLES = ['mastcount', 'post', 'mast', 'span', 'countdown'];
  const LIGHT_NAMES = { mastcount: 'on a mast arm, with a countdown', post: 'on a post at the corner', mast: 'on a mast arm over the lane', span: 'hanging from span wires', countdown: 'with a countdown' };
  const lightsJunction = (r, c) => { if (!inGrid(r, c) || grid[r][c].kind !== 'road') return false; const on = roadNeighbors(r, c); return ['N', 'S', 'E', 'W'].filter(d => on[d]).length >= 3; };
  function nextLights(r, c) {
    if (!lightsJunction(r, c)) return;
    const cell = grid[r][c], now = cell.lights || lightStyle;
    cell.lights = LIGHT_STYLES[(LIGHT_STYLES.indexOf(now) + 1) % LIGHT_STYLES.length];
    netSig = '';                                         // the signals are stood up again on the next frame
    flashNote(r, c, '🚦 Lights ' + LIGHT_NAMES[cell.lights]);
  }
  function flashNote(r, c, msg) {                        // (as flashProblem, but good news)
    const cx = c * CELL + CELL / 2, ty = r * CELL - 6 < 10 ? (r + 1) * CELL + 14 : r * CELL - 6, g = svgEl('g', { 'pointer-events': 'none' });
    const t = svgEl('text', { x: cx, y: ty, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 700, fill: '#1b5e20', stroke: '#fff', 'stroke-width': 2.5, 'paint-order': 'stroke', 'font-family': 'system-ui, sans-serif' });
    t.textContent = msg; g.appendChild(t); svg.appendChild(g); setTimeout(() => g.remove(), 1800);
    if (window.HouseCity && typeof HouseCity.onNote === 'function') HouseCity.onNote(msg);
  }
  function buildSignals() {
    if (!sigLayer) return;
    sigLayer.innerHTML = ''; signals = []; spanDone = new Set();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const sides = signalSidesAt(r, c);
      if (!sides) continue;
      const crossing = grid[r][c].kind === 'special';
      sides.forEach(side => {
        const [dr, dc] = DIRVEC[side];
        const hx = -dc, hy = -dr;                 // direction of a vehicle coming in through `side`
        const m = edgeMid(r, c, side);
        const lat = ARM_W / 2 + (crossing ? 6.6 : 4.6);
        const x = m.x + hx * 6 + (-hy) * lat, y = m.y + hy * 6 + hx * lat;
        if (crossing) {
          const g = svgEl('g', { transform: `translate(${x.toFixed(2)} ${y.toFixed(2)})` });
          // crossbuck
          [35, -35].forEach(a => g.appendChild(svgEl('rect', { x: -6.2, y: -5.1, width: 12.4, height: 2.2, rx: 0.4, fill: '#ffffff', stroke: '#c62828', 'stroke-width': 0.55, transform: `rotate(${a} 0 -4)` })));
          // lamp bar with its two red lamps side by side
          g.appendChild(svgEl('rect', { x: -6.3, y: 0.6, width: 12.6, height: 4.4, rx: 2.2, fill: '#1d1f22', stroke: '#000', 'stroke-width': 0.4 }));
          const left = svgEl('circle', { cx: -3.3, cy: 2.8, r: 1.6, fill: LAMP_OFF.r });
          const right = svgEl('circle', { cx: 3.3, cy: 2.8, r: 1.6, fill: LAMP_OFF.r });
          g.appendChild(left); g.appendChild(right);
          sigLayer.appendChild(g);
          signals.push({ r, c, side, crossing: true, lamps: { left, right }, shown: '' });
        } else {
          // the head can stand in different places, depending on the style chosen in ⚙️ Options
          const ctr = cellCenter(r, c), rx = -hy, ry = hx;          // (rx, ry): to the driver's right
          const style = grid[r][c].lights || lightStyle;          // (a junction of its own kind, or the one in ⚙️ Options)
          const onJ = roadNeighbors(r, c), mastArm = style === 'mast' || style === 'mastcount', counting = style === 'countdown' || style === 'mastcount';
          // heads are turned 90° at a crossroads, and on a mast arm at T-junctions too
          const cross4 = (onJ.N && onJ.S && onJ.E && onJ.W) || mastArm;
          let hxp = x, hyp = y;
          if (mastArm || style === 'span') {
            if (mastArm) {                                          // over the middle of the street, on a long arm from the corner pole
              const IN = 10.4;                                      // just inside the zebra (3–7 in from the edge), clear of its stripes
              hxp = m.x + hx * IN; hyp = m.y + hy * IN;
              const px = x + hx * (IN - 6), py = y + hy * (IN - 6);   // the pole moves in with it, so the arm stays square
              sigLayer.appendChild(svgEl('line', { x1: px, y1: py, x2: hxp, y2: hyp, stroke: '#6b7782', 'stroke-width': 1.3, 'stroke-linecap': 'round' }));
              sigLayer.appendChild(svgEl('circle', { cx: px, cy: py, r: 1.9, fill: '#5f6b75', stroke: '#37474f', 'stroke-width': 0.4 }));
            } else {                                                // on the far side of the junction, facing the cars coming in
              hxp = ctr.x + hx * (ARM_W / 2 + 2) + rx * CAR_LANE; hyp = ctr.y + hy * (ARM_W / 2 + 2) + ry * CAR_LANE;
              if (!spanDone.has(r + ',' + c)) {
                spanDone.add(r + ',' + c);
                const k = PED_OFF + 4;
                [[-1, -1, 1, 1], [1, -1, -1, 1]].forEach(([ax, ay, bx, by]) => sigLayer.appendChild(svgEl('line', {
                  x1: ctr.x + ax * k, y1: ctr.y + ay * k, x2: ctr.x + bx * k, y2: ctr.y + by * k, stroke: '#37474f', 'stroke-width': 0.5 })));
                [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => sigLayer.appendChild(svgEl('circle', { cx: ctr.x + sx * k, cy: ctr.y + sy * k, r: 1.8, fill: '#5f6b75', stroke: '#37474f', 'stroke-width': 0.4 })));
              }
            }
          }
          const g = svgEl('g', { transform: `translate(${hxp.toFixed(2)} ${hyp.toFixed(2)}) rotate(${Math.atan2(hy, hx) * 180 / Math.PI + (cross4 ? 90 : 0)})` });
          g.appendChild(svgEl('rect', { x: -5.6, y: -2.4, width: 11.2, height: 4.8, rx: 1.6, fill: '#1d1f22', stroke: '#000', 'stroke-width': 0.4 }));
          const lamps = {};
          [['g', -3.5], ['y', 0], ['r', 3.5]].forEach(([k, lx]) => { lamps[k] = svgEl('circle', { cx: lx, cy: 0, r: 1.35, fill: LAMP_OFF[k] }); g.appendChild(lamps[k]); });
          let count = null;
          sigLayer.appendChild(g);
          if (counting) {                                            // seconds left, on a little upright display beside the head
            const off = (cross4 ? 5.6 : 2.4) + 3.1;                  // (half the head's width across, plus half the display)
            const dx = hxp + rx * off, dy = hyp + ry * off;
            const cg = svgEl('g', { transform: `translate(${dx.toFixed(2)} ${dy.toFixed(2)})` });
            cg.appendChild(svgEl('rect', { x: -2.6, y: -2.1, width: 5.2, height: 4.2, rx: 0.8, fill: '#111', stroke: '#000', 'stroke-width': 0.3 }));
            count = svgEl('text', { x: 0, y: 1.3, 'text-anchor': 'middle', 'font-size': 3.6, 'font-weight': 700, 'font-family': 'ui-monospace, monospace', fill: LAMP_ON.r });
            cg.appendChild(count);
            sigLayer.appendChild(cg);
          }
          signals.push({ r, c, side, crossing: false, lamps, shown: '', count, countShown: '', style });
        }
      });
    }
  }

  // ── signal states ──
  function junctionLight(r, c, side) {
    const t = (clock + ((r * 7 + c * 13) % CYCLE_LEN)) % CYCLE_LEN;
    let phase = 0, acc = 0;
    while (t >= acc + CYCLE[phase]) { acc += CYCLE[phase]; phase++; }
    const ns = side === 'N' || side === 'S';
    if (phase === 0) return ns ? 'g' : 'r';
    if (phase === 1) return ns ? 'y' : 'r';
    if (phase === 3) return ns ? 'r' : 'g';
    if (phase === 4) return ns ? 'r' : 'y';
    return 'r';
  }
  // seconds until this light changes colour (for the countdown style)
  function junctionRemaining(r, c, side) {
    const ns = side === 'N' || side === 'S';
    const stateAt = ph => ph === 0 ? (ns ? 'g' : 'r') : ph === 1 ? (ns ? 'y' : 'r') : ph === 3 ? (ns ? 'r' : 'g') : ph === 4 ? (ns ? 'r' : 'y') : 'r';
    const t = (clock + ((r * 7 + c * 13) % CYCLE_LEN)) % CYCLE_LEN;
    let phase = 0, acc = 0;
    while (t >= acc + CYCLE[phase]) { acc += CYCLE[phase]; phase++; }
    const now = stateAt(phase);
    let left = acc + CYCLE[phase] - t, p = (phase + 1) % CYCLE.length;
    while (stateAt(p) === now && left < CYCLE_LEN) { left += CYCLE[p]; p = (p + 1) % CYCLE.length; }
    return left;
  }
  // A level crossing is active while any part of a train is on it, or is
  // within three squares and heading towards it.
  function crossingActive(r, c) {
    const ctr = cellCenter(r, c);
    for (const v of vehicles) {
      if (v.type !== 'train') continue;
      for (const u of v.units) {
        if (!u.on) continue;
        const dx = ctr.x - u.x, dy = ctr.y - u.y, d = Math.hypot(dx, dy);
        if (d < CELL / 2 + u.len / 2) return true;                          // on the crossing
        if (d < CROSSING_RANGE && dx * u.hx + dy * u.hy > 0) return true;   // on its way to it
      }
    }
    return false;
  }
  // what a road vehicle at this stop line is told: 'g' go, 'y' yellow, 'r' stop
  function signalFor(r, c, side) {
    return grid[r][c].kind === 'special' ? (crossingActive(r, c) ? 'r' : 'g') : junctionLight(r, c, side);
  }

  // ── vehicles ──
  // A vehicle: { type:'road'|'train', units:[{len, wid, back, el, …}], sm,
  //   s (arc length of the front unit's centre), speed, stops, … }
  function makeVehicle(type, units, sm, trip, speed) {
    const g = svgEl('g', {});
    // rear units first, so the front one sits on top where they touch
    units.slice().reverse().forEach(u => g.appendChild(u.el));
    if (type === 'train') vehLayer.insertBefore(g, vehLayer.firstChild); // under road traffic, so cars at a crossing stay visible
    else vehLayer.appendChild(g);
    const last = units[units.length - 1];
    const v = {
      type, units, sm, el: g, s: 0, speed, waited: 0, stopIdx: 0, domain: 'land', trip,
      length: last.back + last.len / 2,                          // front unit's centre → rear bumper
      ...inertiaFor(units[0].len / 2 + last.back + last.len / 2, false),
      // already moving when coming in from off the map; rolling out slowly from a place or station
      vel: trip.from.kind === 'edge' ? speed : speed * 0.4,
      half: units[0].len / 2, wid: units[0].wid,
      stops: type === 'road' ? roadStops(sm, units[0].len / 2) : [],
      fade: type === 'train' ? 6 : 10,
      fadeIn: trip.from.kind === 'outlet', fadeOut: trip.to.kind === 'outlet',
      cells: trip.keys.map(k => { const [r, c] = rcOf(k); return [r, c, grid[r][c].kind]; }),
      pos: sm[0],
      bodies() { return this.units.filter(u => u.solid).map(u => ({ x: u.x, y: u.y, hx: u.hx, hy: u.hy, half: u.len / 2, wid: u.wid })); }
    };
    vehicles.push(v);
    return v;
  }
  function chain(parts) { // [[len, wid, el], …] → units spaced along the route
    let back = 0;
    return parts.map(([len, wid, el, gap], i) => {
      if (i > 0) back += parts[i - 1][0] / 2 + (gap || 0) + len / 2;
      return { len, wid, el, back, on: false };
    });
  }

  function pickTrip(graph, fromEnds, toEnds) {
    if (!fromEnds.length || !toEnds.length) return null;
    const from = pick(fromEnds);
    if (!graph[from.node]) return null;
    const { dist, prev, prevTunnel } = dijkstra(graph, from.node);
    const options = toEnds.filter(e => e !== from && dist[e.node] < Infinity &&
      !(e.kind === from.kind && e.r === from.r && e.c === from.c) &&
      !(e.kind === 'edge' && from.kind === 'edge' && e.node === from.node));
    if (!options.length) return null;
    const to = pick(options);
    const keys = [to.node], tun = [];
    while (keys[0] !== from.node) { tun.unshift(!!prevTunnel[keys[0]]); keys.unshift(prev[keys[0]]); }
    tun.unshift(false);
    return { from, to, keys, tun };
  }
  // Points along a vehicle unit's centre line, at most ~4.5 units apart, so
  // collision tests can't slip between the ends of a long trailer or wagon.
  function bodyPoints(b) {
    const n = Math.max(1, Math.ceil((2 * b.half - 2) / 4.5)), pts = [];
    for (let i = 0; i <= n; i++) {
      const t = -(b.half - 1) + (2 * b.half - 2) * i / n;
      pts.push([b.x + b.hx * t, b.y + b.hy * t, Math.abs(t)]);
    }
    return pts;
  }
  const tooClose = (x, y, d, domain = 'land') => withExtra().some(v => v.domain === domain && v.bodies().some(b => bodyPoints(b).some(([px, py]) => Math.hypot(px - x, py - y) < d)));

  function vehicleParts(kind) {
    let parts, speed;
    const patience = Math.random();
    if (kind === 'semi') {
      parts = [[TRACTOR_LEN, SEMI_WID, makeTractorEl(pick(CAB_COLORS))], [TRAILER_LEN, SEMI_WID, makeTrailerEl(pick(TRAILER_COLORS)), HITCH_GAP - 4.5]];
      speed = SEMI_SPEED * (1.1 - 0.2 * patience);
    } else if (kind === 'bus') {
      parts = [[BUS_LEN, BUS_WID, makeBusEl(pick(BUS_LIVERIES))]];
      speed = BUS_SPEED * (1.1 - 0.2 * patience);
    } else if (kind === 'moto') {
      parts = [[MOTO_LEN, MOTO_WID, makeMotoEl(pick(CAR_COLORS))]];
      speed = ROAD_SPEED * 1.1 * speedFactor(patience);
    } else if (kind === 'van') {
      parts = [[VAN_LEN, VAN_WID, makeVanEl(pick(VAN_COLORS))]];
      speed = ROAD_SPEED * 0.95 * speedFactor(patience);
    } else if (kind === 'pickup') {
      parts = [[PICKUP_LEN, PICKUP_WID, makePickupEl(pick(CAR_COLORS))]];
      speed = ROAD_SPEED * speedFactor(patience);
    } else if (kind === 'taxi') {
      parts = [[CAR_LEN, CAR_WID, makeTaxiEl()]];
      speed = ROAD_SPEED * speedFactor(patience);
    } else {
      parts = [[CAR_LEN, CAR_WID, makeCarEl(pick(CAR_COLORS))]];
      speed = ROAD_SPEED * speedFactor(patience);
    }
    return { parts, speed, patience };
  }
  // a car already sitting in a home's driveway: its driver comes out of the
  // house in a moment, gets in, and it backs out and drives off
  function spawnFromHome(kind) {
    const homes = roadEndpoints().filter(e => e.kind === 'outlet' && HOMES.has(grid[e.r][e.c].symbol) && carGraph[e.node]);
    if (!homes.length) return false;
    const to = pick(homes), token = {};
    const stall = reserveStall(kind, to, token);
    if (!stall) return false;
    const n = stall.nose, din = { x: n.y, y: -n.x };            // heading with the driveway on the right
    const C = cellCenter(to.nrc[0], to.nrc[1]);
    const rk = ringAtPt(C);
    const pts = [rk ? ringStartPt(C, rk, ringPeelT(C, rk, stall.S, stall.nose) + 0.8) : { x: C.x - din.x * CELL / 2, y: C.y - din.y * CELL / 2 }, C], hidden = [false, false];
    stall.din = din; stall.C = C; stall.cIdx = 1;
    if (rk) { pts.push({ x: stall.S.x, y: stall.S.y, stallNose: stall.nose }); hidden.push(false); }
    else approachPts(C, din, stall).forEach(q => { pts.push(q); hidden.push(false); });
    const sm = tripSamples(pts, hidden, CAR_LANE, { end: true }), total = sm[sm.length - 1].s;
    if (tooClose(stall.S.x, stall.S.y, CAR_LEN * 0.9)) { releaseStallOf(stall, token); return false; }
    const { parts, speed, patience } = vehicleParts(kind);
    const trip = { from: { kind: 'point' }, to, keys: [to.node], tun: [false], pts, hidden, pIdx: [1] };
    const v = makeVehicle('road', chain(parts), sm, trip, speed);
    v.patience = patience; v.rkind = kind; v.pull = 0; v.pullTarget = 0;
    v.canReverse = true; v.reverseSpeed = REVERSE_SPEED; v.stuckFor = 0; v.reversing = 0; v.cooldown = 0;
    parkSpots[stall.host.key][stall.i] = v; stall.sC = sm.vertexS[1];
    v.park = stall; v.fadeOut = false; v.fadeIn = false; v.s = total; v.vel = 0; v.parked = true;
    v.driver = { home: true }; v.visitUntil = clock + 1 + Math.random() * 9;   // still indoors
    v.el.querySelectorAll('[data-rider]').forEach(e => e.setAttribute('opacity', 0));
    return true;
  }
  function spawnRoadVehicle() {
    const ends = roadEndpoints();
    const maxRoad = Math.round(Math.min(18, Math.round(ends.length * 1.3)) * (CITY_CFG.trafficScale == null ? 1 : CITY_CFG.trafficScale));
    if (vehicles.filter(v => v.type === 'road').length >= maxRoad) return;
    const edges = ends.filter(e => e.kind === 'edge'), busEnds = ends.filter(busEnd);
    // semis only come in from one map edge and leave by another; buses run
    // between the edges and big places (school, hospital, stations…)
    const roll = Math.random();
    const kind = edges.length >= 2 && roll < 0.15 ? 'semi'
               : busEnds.length >= 2 && roll < 0.25 ? 'bus'
               : roll < 0.37 ? 'moto' : roll < 0.51 ? 'van' : roll < 0.68 ? 'pickup' : roll < 0.78 ? 'taxi' : 'car';
    if (PARKERS.has(kind) && Math.random() < 0.3 && spawnFromHome(kind)) return;
    const trip = kind === 'semi' ? pickTrip(carGraph, edges, edges) : kind === 'bus' ? pickTrip(carGraph, busEnds, busEnds) : pickTrip(carGraph, ends, ends);
    if (!trip) return;
    // going to a place? park in one of its spaces if one is free
    const token = {};
    let stall = reserveStall(kind, trip.to, token);
    if (stall && stall.host.node !== trip.to.node) {                 // a lot next door: drive there instead
      const { dist, prev, prevTunnel } = dijkstra(carGraph, trip.from.node);
      if (!(dist[stall.host.node] < Infinity)) { releaseStallOf(stall, token); stall = null; }
      else {
        const keys = [stall.host.node], tun = [];
        while (keys[0] !== trip.from.node) { tun.unshift(!!prevTunnel[keys[0]]); keys.unshift(prev[keys[0]]); }
        tun.unshift(false); trip.keys = keys; trip.tun = tun;
      }
    }
    const { pts, hidden } = drivePts([endpointOuter(trip.from)], [false], trip.keys, trip.tun, trip.to, stall);
    const sm = tripSamples(pts, hidden, CAR_LANE, stall ? { end: true } : undefined);
    Object.assign(trip, { pts, hidden, pIdx: trip.keys.map((_, i) => i + 1) });
    const { parts, speed, patience } = vehicleParts(kind);
    const wantSemi = kind === 'semi';
    // don't appear on top of someone, or pull out right in front of them
    const room = parts.reduce((a, p) => a + p[0], 0);
    if (tooClose(sm[0].x, sm[0].y, CAR_LEN * 1.4) || [14, 28, room + 6].some(d => { const q = sampleAt(sm, d); return tooClose(q.x, q.y, CAR_LEN * 1.1); })) { releaseStallOf(stall, token); return; }
    const v = makeVehicle('road', chain(parts), sm, trip, speed);
    v.patience = patience; v.rkind = kind; v.pull = 0; v.pullTarget = 0;
    if (stall) { parkSpots[stall.host.key][stall.i] = v; stall.sC = sm.vertexS[stall.cIdx]; v.park = stall; v.fadeOut = false; }
    if (kind === 'bus') v.busStops = busStopsFor(v);
    v.canReverse = true;
    v.reverseSpeed = wantSemi || kind === 'bus' ? SEMI_REVERSE_SPEED : REVERSE_SPEED;
    v.stuckFor = 0; v.reversing = 0; v.cooldown = 0;
    if (wantSemi) v.el.appendChild(v.units[1].el); // the trailer rests on top of the tractor's fifth wheel
  }

  function spawnTrain() {
    const ends = trainEndpoints();
    const maxTrains = Math.min(4, Math.floor(ends.length / 2));
    if (vehicles.filter(v => v.type === 'train').length >= maxTrains) return;
    const trip = pickTrip(trainGraph, ends, ends);
    if (!trip) return;
    const { pts, hidden } = tripPolyline(trip.from, trip.keys.map(rcOf), trip.tun, trip.to);
    const sm = tripSamples(pts, hidden, 0);
    if (tooClose(sm[0].x, sm[0].y, CELL * 1.5)) return;
    const liv = pick(TRAIN_LIVERIES), n = 4 + Math.floor(Math.random() * 13);   // 4 to 16 wagons
    const parts = [[LOCO_LEN, TRAIN_WID, makeTrainUnitEl(liv, true)]];
    for (let k = 0; k < n; k++) parts.push([WAGON_LEN, TRAIN_WID, makeTrainUnitEl(liv, false), TRAIN_GAP]);
    Object.assign(trip, { pts, hidden, pIdx: trip.keys.map((_, i) => i + 1) });
    const v = makeVehicle('train', chain(parts), sm, trip, TRAIN_SPEED);
    if (!signalTrain(v, true)) removeVehicle(v);    // its way isn't clear: try again later
  }

  function removeVehicle(v) {
    v.el.remove(); vehicles = vehicles.filter(o => o !== v);
    if (v.type === 'train') releaseTrain(v);
    if (v.park) releaseStall(v);
    if (v.hail && v.hail.ped) v.hail.ped.hailTaxi = null;
  }

  /* ── parking, taxis and bus stops ──
     · Cars, pickups, vans and motorbikes going to a place park in one of its
       five spaces (in a lot next door if there is one, otherwise along its
       front), nose in. The driver gets out and walks in, stays a while,
       comes back, and the car backs out and drives off somewhere else.
     · Taxis: someone on the sidewalk sometimes hails a passing empty taxi.
       It pulls in to the kerb beside them and they get in at the back; if
       it's going to a place, it drops them at the door.
     · Buses stop at each 🚏 on their kerb side: people get off at the front
       and the ones waiting get on at the back. */
  const PARKERS = new Set(['car', 'pickup', 'van', 'moto']);
  var STALLS = 5, STALL_W = 12;                                   // (var: the tiles are first drawn before this line runs)
  // homes, hospitals, big stores, flats, offices and schools have no parking spaces out front
  var NO_FRONT_PARKING = new Set(['🏠', '🏡', '🏘️', '🏥', '🏬', '🏢', '🏫', '🏣', '🏨']);
  // …but homes have a driveway by the corner: one bay (two for 🏘️), where the
  // family car is kept and visitors pull in
  var HOMES = new Set(['🏠', '🏡', '🏘️']);
  if (CITY_CFG.parkEverywhere) ['🏥', '🏬', '🏫', '🏣', '🏨'].forEach(s => NO_FRONT_PARKING.delete(s));
  function drivewaySlots(sym) { return sym === '🏘️' ? [3, 4] : [4]; }
  const LOT_BAYS = 4, LOT_BAY_W = CELL / 4, LOT_BAY_D = CELL * 0.27;   // a lot's own bays: four along the top edge, four along the bottom
  const STALL_IN = 8.5, TAXI_HAIL_CHANCE = 0.15, STOP_SYMBOL = '🚏';
  let parkSpots = {};
  function lotAt(r, c) { return inGrid(r, c) && grid[r][c].kind === 'special' && grid[r][c].special === 'parking'; }
  function endpointOuter(e) {
    const p = cellCenter(e.r, e.c);
    if (e.kind === 'outlet') { const q = cellCenter(e.nrc[0], e.nrc[1]); return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }
    const [dr, dc] = DIRVEC[e.dir];
    return { x: p.x + dc * CELL, y: p.y + dr * CELL };
  }
  // where cars visiting this place park: a lot next door, else its front on that road
  function parkingHosts(to) {
    const hosts = [], br = to.r, bc = to.c;
    ['N', 'S', 'E', 'W'].forEach(d => {
      const lr = br + DIRVEC[d][0], lc = bc + DIRVEC[d][1];
      if (lotAt(lr, lc) && carGraph && carGraph[cellKey(lr, lc)] && carGraph[cellKey(lr, lc)].length) hosts.push({ key: `L:${lr},${lc}`, node: cellKey(lr, lc), lot: true, r: lr, c: lc, side: OPPOSITE[d], br, bc, size: 2 * LOT_BAYS });
    });
    if (HOMES.has(grid[br][bc].symbol)) {
      const slots = drivewaySlots(grid[br][bc].symbol);
      return [{ key: `F:${br},${bc},${to.dir}`, node: to.node, lot: false, home: true, r: to.nrc[0], c: to.nrc[1], side: OPPOSITE[to.dir], br, bc, size: slots.length, slots }];
    }
    if (!hosts.length && !NO_FRONT_PARKING.has(grid[br][bc].symbol))
      hosts.push({ key: `F:${br},${bc},${to.dir}`, node: to.node, lot: false, r: to.nrc[0], c: to.nrc[1], side: OPPOSITE[to.dir], br, bc, size: STALLS });
    return hosts;
  }
  // space i: its middle S, and `nose`, the way a car parked in it faces (towards the place)
  function stallGeom(host, i) {
    if (host.lot) {                                                  // one of the lot's own bays, nose to the edge
      const x0 = host.c * CELL, y0 = host.r * CELL, top = i < LOT_BAYS;
      return { S: { x: x0 + (i % LOT_BAYS + 0.5) * LOT_BAY_W, y: top ? y0 + LOT_BAY_D / 2 : y0 + CELL - LOT_BAY_D / 2 }, nose: { x: 0, y: top ? -1 : 1 } };
    }
    const [dr, dc] = DIRVEC[host.side], n = { x: dc, y: dr }, u = { x: -n.y, y: n.x };
    const hc = cellCenter(host.r, host.c), M = { x: hc.x + n.x * CELL / 2, y: hc.y + n.y * CELL / 2 };
    const off = -2 * STALL_W + STALL_W * (host.slots ? host.slots[i] : i), depth = host.lot ? -STALL_IN : STALL_IN;
    return { S: { x: M.x + u.x * off + n.x * depth, y: M.y + u.y * off + n.y * depth }, nose: n, M };
  }
  function reserveStall(kind, to, owner) {
    if (!PARKERS.has(kind) || !to || to.kind !== 'outlet' || !grid[to.r] || grid[to.r][to.c].kind !== 'building') return null;
    for (const host of parkingHosts(to)) {
      const spots = parkSpots[host.key] || (parkSpots[host.key] = new Array(host.size).fill(null));
      const free = [];
      spots.forEach((o, i) => { if (!o || (o.type && o.type !== 'player' && !vehicles.includes(o))) free.push(i); });   // (a player's car is never "gone")
      if (!free.length) continue;
      const i = pick(free);
      spots[i] = owner;
      return Object.assign({ host, i }, stallGeom(host, i));
    }
    return null;
  }
  function releaseStallOf(st, owner) { if (!st) return; const sp = parkSpots[st.host.key]; if (sp && sp[st.i] === owner) sp[st.i] = null; }
  const releaseStall = v => releaseStallOf(v.park, v);
  function hostValid(h) {
    return inGrid(h.br, h.bc) && grid[h.br][h.bc].kind === 'building' && (!h.lot || lotAt(h.r, h.c)) && !!(carGraph && carGraph[h.node]);
  }
  // the curve from the middle of the host square into the space, nose first
  function approachPts(C, din, st) {
    const P1 = { x: C.x + din.x * 14, y: C.y + din.y * 14 }, P2 = { x: st.S.x - st.nose.x * 14, y: st.S.y - st.nose.y * 14 }, out = [];
    for (let k = 1; k <= 12; k++) {
      const t = k / 12, a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, c = 3 * (1 - t) * t * t, d = t ** 3;
      out.push({ x: a * C.x + b * P1.x + c * P2.x + d * st.S.x, y: a * C.y + b * P1.y + c * P2.y + d * st.S.y });
    }
    return out;
  }
  // a road route laid out as points: ending in the place as before, or in a parking space
  function drivePts(prefix, prefixHidden, keys, tun, to, stall) {
    const pts = prefix.slice(), hidden = prefixHidden.slice();
    keys.forEach((k, i) => { const [r, c] = rcOf(k); pts.push(cellCenter(r, c)); hidden.push(!!tun[i]); });
    if (stall) {
      const C = pts[pts.length - 1], P = pts[pts.length - 2] || C, l = Math.hypot(C.x - P.x, C.y - P.y) || 1;
      stall.din = { x: (C.x - P.x) / l, y: (C.y - P.y) / l }; stall.C = C; stall.cIdx = pts.length - 1;
      if (ringAtPt(C)) { pts.push({ x: stall.S.x, y: stall.S.y, stallNose: stall.nose }); hidden.push(false); }   // round the ring and off it into the space
      else approachPts(C, stall.din, stall).forEach(q => { pts.push(q); hidden.push(false); });
    } else { pts.push(endpointOuter(to)); hidden.push(false); }
    return { pts, hidden };
  }
  // set off again from the middle of square `node` (point C, facing din): a new
  // destination (not the place just visited), parking there if it can
  function newTripFrom(v, node, C, din, exclude) {
    if (!carGraph[node]) return false;
    const ends = roadEndpoints(), { dist, prev, prevTunnel } = dijkstra(carGraph, node);
    let pool = ends.filter(e => dist[e.node] < Infinity && !(e.kind === 'outlet' && exclude && e.r === exclude[0] && e.c === exclude[1]));
    const edgesP = pool.filter(e => e.kind === 'edge');
    if (edgesP.length && Math.random() < (v.rkind === 'taxi' ? 0.6 : 0.5)) pool = edgesP;
    if (!pool.length) return false;
    const to = pick(pool);
    let stall = reserveStall(v.rkind, to, v), target = stall ? stall.host.node : to.node;
    if (!(dist[target] < Infinity)) { releaseStallOf(stall, v); stall = null; target = to.node; }
    const keys = [target], tun = [];
    while (keys[0] !== node) { tun.unshift(!!prevTunnel[keys[0]]); keys.unshift(prev[keys[0]]); }
    tun.unshift(false);
    const rk = ringAtPt(C), here = rk && v.sm ? sampleAt(v.sm, v.s) : null;
    const P0 = here ? ringStartPt(C, rk, Math.atan2(here.y - C.y, here.x - C.x))      // on a ring: on round it from where the car is
                    : { x: C.x - din.x * CELL / 2, y: C.y - din.y * CELL / 2 };
    const { pts, hidden } = drivePts([P0], [false], keys, tun, to, stall);
    const sm = tripSamples(pts, hidden, CAR_LANE, stall ? { end: true } : undefined);
    v.sm = sm; v.s = here ? 0 : sm.vertexS[1];
    v.trip = { from: { kind: 'point' }, to, keys, tun, pts, hidden, pIdx: keys.map((_, i) => i + 1) };
    v.stops = roadStops(sm, v.half); v.stopIdx = 0;
    v.fadeIn = false; v.fadeOut = !stall && to.kind === 'outlet';
    v.park = stall; if (stall) stall.sC = sm.vertexS[stall.cIdx];
    v.cells = keys.map(k => { const [r, c] = rcOf(k); return [r, c, grid[r][c].kind]; });
    v.parked = false; v.backingOut = false; v.driver = null; v.returning = null; v.visitUntil = 0;
    if (v.rkind === 'bus') v.busStops = busStopsFor(v);
    return true;
  }
  // parked: the driver walks in, stays a while, walks back; then the car backs out
  function stepParked(v, dt, total) {
    v.vel = 0; v.stopped = true;
    const st = v.park;
    if (v.backingOut) {
      v.stopped = false;
      if (!blockedBehind(v)) v.s = Math.max(st.sC, v.s - REVERSE_SPEED * 0.8 * dt);
      if (v.s <= st.sC + 1e-3) {
        const h = st.host;
        releaseStall(v); v.park = null; v.parked = false; v.backingOut = false;
        if (!newTripFrom(v, h.node, st.C, st.din, [h.br, h.bc])) { removeVehicle(v); return; }
      }
      placeUnits(v, total);
      return;
    }
    const u = v.units[0], left = { x: u.hy, y: -u.hx };
    const side = { x: st.S.x + left.x * (u.wid / 2 + 1.4), y: st.S.y + left.y * (u.wid / 2 + 1.4) };
    let front = { x: side.x + st.nose.x * (u.len / 2 + 0.5), y: side.y + st.nose.y * (u.len / 2 + 0.5) };
    let inside = { x: st.S.x + st.nose.x * (u.len / 2 + 3), y: st.S.y + st.nose.y * (u.len / 2 + 3) };
    if (st.host.lot) {                                               // across the lot to the place next door
      const [dr, dc] = DIRVEC[st.host.side], lc = cellCenter(st.host.r, st.host.c);
      const edge = { x: lc.x + dc * CELL / 2, y: lc.y + dr * CELL / 2 };
      front = { x: (side.x + edge.x) / 2 * 0.5 + side.x * 0.5, y: (side.y + edge.y) / 2 * 0.5 + side.y * 0.5 };
      inside = { x: edge.x + dc * 3, y: edge.y + dr * 3 };
    }
    const rider = on => v.el.querySelectorAll('[data-rider]').forEach(e => e.setAttribute('opacity', on ? 1 : 0));
    // 🚪 where the 3D view has a building with a door: in at the door itself (HouseCity.doorWalk), not at the edge of its square
    const dw = st.host.br != null && window.HouseCity && HouseCity.doorWalk && HouseCity.doorWalk(st.host.br, st.host.bc, OPPOSITE[st.host.side]);
    const goIn = dw && dw.length ? [side, front, ...dw.slice().reverse()] : [side, front, inside], goOut = goIn.slice().reverse();
    if (!v.driver) {
      rider(false);                                                   // (a motorbike's rider gets off)
      v.driver = walkStraight(goIn, { role: 'driver', onArrive: () => { v.visitUntil = clock + 8 + Math.random() * 22; } });
    } else if (!v.visitUntil && !peds.includes(v.driver)) v.visitUntil = clock + 8;
    else if (v.visitUntil && clock > v.visitUntil && !v.returning) {
      v.returning = walkStraight(goOut, { role: 'driver', onArrive: () => { v.backingOut = true; rider(true); } });
      samePerson(v.returning, v.driver);                                // (the one who drove here goes back to it)
    } else if (v.returning && !v.backingOut && !peds.includes(v.returning)) { v.backingOut = true; rider(true); }
    placeUnits(v, total);
  }

  // someone new on their way, who is someone seen before: they take on that one's figure (and the 3D view's look of them)
  function samePerson(n, was) {
    if (!n || !was || !was.el || was === n) return;
    const kept = was.el; n.el.replaceWith ? (n.el.isConnected ? n.el.replaceWith(kept) : (pedLayer.appendChild(kept), n.el.remove())) : null;
    n.el = kept; n.feet = was.feet; n._look = was._look; n.speed = was.speed;
    placePed(n, 0);
  }
  // ── taxis ──
  function findHail(v, total) {
    if (v.passenger || v.hail || v.drop || v.dwell > 0) return;
    for (let d = 18; d <= 46; d += 2) {
      if (v.s + d > total - 30) return;
      const q = sampleAt(v.sm, v.s + d), r = Math.floor(q.y / CELL), c = Math.floor(q.x / CELL);
      if (!inGrid(r, c) || junctions.has(cellKey(r, c)) || grid[r][c].kind !== 'road') continue;
      for (const p of peds) {
        if (!p.wantsTaxi || p.hailTaxi || p.role || p.stay || p.chat || p.boarding) continue;
        const dx = p.pos.x - q.x, dy = p.pos.y - q.y, along = dx * q.hx + dy * q.hy, lat = -dx * q.hy + dy * q.hx;
        if (Math.abs(along) < 1.2 && lat > 5 && lat < 13 && !onTarmac(p.pos.x, p.pos.y)) {
          v.hail = { ped: p, s: v.s + d + 2.5 }; p.hailTaxi = v;
          return;
        }
      }
    }
  }
  const rearKerbDoor = (v, back) => {
    const u = v.units[0], rx = -u.hy, ry = u.hx;
    return { x: u.x - u.hx * back + rx * (u.wid / 2 + 1.1), y: u.y - u.hy * back + ry * (u.wid / 2 + 1.1) };
  };
  function planDrop(v) {
    const T = v.trip;
    if (!T || !T.to || T.to.kind !== 'outlet') return;
    const s = v.sm.vertexS[T.pIdx[T.keys.length - 1]];
    if (s > v.s + 25) v.drop = { s, to: T.to };
  }

  // ── buses ──
  function busStopsFor(v) {
    const T = v.trip, out = [];
    if (!T || !T.keys || !T.pIdx) return out;
    T.keys.forEach((k, i) => {
      if (i === 0 || i === T.keys.length - 1 || /^[A-Z]:/.test(k) || junctions.has(k)) return;
      const [r, c] = rcOf(k), pi = T.pIdx[i], a = T.pts[pi - 1], b = T.pts[pi + 1];
      if (!a || !b) return;
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, hx = (b.x - a.x) / l, hy = (b.y - a.y) / l;
      ['N', 'S', 'E', 'W'].forEach(d => {
        const [dr, dc] = DIRVEC[d], sr = r + dr, sc = c + dc;
        if (!inGrid(sr, sc) || grid[sr][sc].kind !== 'building' || grid[sr][sc].symbol !== STOP_SYMBOL) return;
        if (-hy * dc + hx * dr < 0.5) return;                      // only stops on the kerb side
        const s = v.sm.vertexS[pi] - (BUS_LEN / 2 - 4);           // front door level with the stop
        if (s < 30) return;
        out.push({ s, key: sr + ',' + sc, door: `D:${sr},${sc},${OPPOSITE[d]}`, done: false });
      });
    });
    return out.sort((a, b) => a.s - b.s);
  }
  const nextBusStop = v => v.busStops && v.busStops.find(b => !b.done && b.s > v.s - 1.5);
  const waitingAt = key => peds.filter(p => p.waitBus === key);

  // where a road vehicle must stop next for one of these reasons (or null)
  function scriptHold(v, total) {
    if (v.dwell > 0) return v.s;
    if (v.park && !v.parked) return total;
    if (v.hail) return v.hail.s;
    if (v.drop) return v.drop.s;
    const bs = nextBusStop(v);
    return bs ? bs.s : null;
  }
  // after moving: pull in to the kerb, and deal with arriving at a stop
  function afterMove(v, dt, total) {
    if (v.dwell > 0) v.dwell -= dt;
    const bs = nextBusStop(v), near = h => h && h.s - v.s < 22;
    v.pullTarget = (near(v.hail) || near(v.drop) || near(bs)) ? (v.rkind === 'bus' ? 2.2 : 2.6) : 0;
    v.pull = (v.pull || 0) + Math.max(-3 * dt, Math.min(3 * dt, v.pullTarget - (v.pull || 0)));
    const stoppedAt = s => Math.abs(v.s - s) < 1 && v.vel < 0.3;
    if (v.park && !v.parked && v.s >= total - 0.3) { v.parked = true; v.vel = 0; return; }
    if (v.rkind === 'taxi') {
      if (v.hail && !peds.includes(v.hail.ped)) v.hail = null;
      if (v.hail && !v.hail.boarding && stoppedAt(v.hail.s)) {           // pulled up beside them: in at the back
        const p = v.hail.ped; v.hail.boarding = true; p.boarding = true; p.boardVeh = v;
        repathPed(p, [{ x: p.pos.x, y: p.pos.y }, rearKerbDoor(v, CAR_LEN / 2 - 3.5)], q => {
          removePed(q); v.passenger = true; v.hail = null; v.dwell = 0.7; planDrop(v);
        });
      }
      if (v.drop && !v.drop.busy && stoppedAt(v.drop.s)) {               // out at the back, and in at the door
        v.drop.busy = true; v.dwell = 1.2;
        const to = v.drop.to, b = cellCenter(to.r, to.c), rc = cellCenter(to.nrc[0], to.nrc[1]);
        const nb = { x: Math.sign(b.x - rc.x), y: Math.sign(b.y - rc.y) }, M = { x: (b.x + rc.x) / 2, y: (b.y + rc.y) / 2 };
        const sd = Object.keys(DIRVEC).find(k => DIRVEC[k][0] === -Math.sign(b.y - rc.y) && DIRVEC[k][1] === -Math.sign(b.x - rc.x));
        const dw = sd && window.HouseCity && HouseCity.doorWalk && HouseCity.doorWalk(to.r, to.c, sd);          // 🚪 (in at its door, where it has one)
        walkStraight([rearKerbDoor(v, CAR_LEN / 2 - 3.5), ...(dw && dw.length ? dw.slice().reverse() : [{ x: M.x + nb.x * 3, y: M.y + nb.y * 3 }])], { role: 'passenger' });
        v.passenger = false;
      }
      if (v.drop && v.drop.busy && v.dwell <= 0) {                          // off again, somewhere new
        const d = v.drop, q = sampleAt(v.sm, v.s); v.drop = null;
        if (!newTripFrom(v, d.to.node, cellCenter(d.to.nrc[0], d.to.nrc[1]), { x: q.hx, y: q.hy }, [d.to.r, d.to.c])) removeVehicle(v);
        return;
      }
      if (!v.hail && !v.drop) findHail(v, total);
    }
    if (v.rkind === 'bus' && bs && (v.busAt === bs || stoppedAt(bs.s))) {
      if (v.busAt !== bs) { v.busAt = bs; bs.t = 0; bs.out = Math.floor(Math.random() * 4); bs.nextOut = 0.4; }
      bs.t += dt;
      const u = v.units[0], rx = -u.hy, ry = u.hx, kerb = BUS_WID / 2 + 1.1;
      if (bs.out > 0 && bs.t >= bs.nextOut) {                               // off at the front…
        const front = { x: u.x + u.hx * (BUS_LEN / 2 - 4) + rx * kerb, y: u.y + u.hy * (BUS_LEN / 2 - 4) + ry * kerb };
        spawnPedFrom(bs.door, [front]);
        bs.out--; bs.nextOut = bs.t + 0.7;
      }
      if (bs.out <= 0) {                                                     // …and on at the back
        const rear = { x: u.x - u.hx * (BUS_LEN / 2 - 6) + rx * kerb, y: u.y - u.hy * (BUS_LEN / 2 - 6) + ry * kerb };
        bs.boarders = bs.boarders || [];
        waitingAt(bs.key).forEach(p => { if (p.boarding) return; p.boarding = true; p.boardVeh = v; bs.boarders.push(p); repathPed(p, [{ x: p.pos.x, y: p.pos.y }, rear], q => removePed(q)); });
      }
      const boarding = (bs.boarders || []).some(p => peds.includes(p));
      if ((bs.out <= 0 && !boarding && bs.t > 2.5) || bs.t > 14) { bs.done = true; v.busAt = null; }
    }
  }

  /* ── rail signalling ──
     The track is cut into blocks, as in Factorio:
       · each junction (touching junction squares together) is one block;
       · each stretch of line between junctions is cut into blocks of at
         most RAIL_BLOCK squares.
     A rail signal stands at every block boundary, one for each direction.
     The signal in front of a junction is a chain signal: a train may go in
     only if it can also get into the block after the junction, so trains
     never stop inside a junction and block it for everyone else.
     A train holds (reserves) a block from the moment its signal clears until
     its last wagon has left it. And two trains whose routes would meet head
     on along the same stretch of line are never let out together: the second
     waits at its station (or off the map) until the first has cleared it.
     Lamps — rail signal: green free · yellow reserved for a train on its way ·
     red occupied. Chain signal: green clear right through · blue the junction
     is free but only some exits are · red don't go. */
  const RAIL_BLOCK = 4, TRAIN_GIVE_UP = 40;
  const LAMP_B = { on: '#40c4ff', off: '#163241' };
  let blockOf = {}, blocks = [], lineOf = {}, linePos = {}, lines = [], railSigs = {}, resv = {}, occ = {};

  function buildRailBlocks() {
    blockOf = {}; blocks = []; lineOf = {}; linePos = {}; lines = []; railSigs = {}; resv = {};
    if (!trainGraph) return;
    const nb = k => [...new Set((trainGraph[k] || []).map(e => e.to).filter(t => trainGraph[t]))];
    const isJ = k => nb(k).length >= 3;
    const keys = Object.keys(trainGraph);
    keys.forEach(k => {
      if (blockOf[k] !== undefined || !isJ(k)) return;
      const b = { id: blocks.length, junction: true, cells: [] }; blocks.push(b);
      const st = [k]; blockOf[k] = b.id;
      while (st.length) { const x = st.pop(); b.cells.push(x); nb(x).forEach(y => { if (blockOf[y] === undefined && isJ(y)) { blockOf[y] = b.id; st.push(y); } }); }
    });
    keys.forEach(k => {
      if (blockOf[k] !== undefined) return;
      const run = new Set([k]), st = [k];
      while (st.length) { const x = st.pop(); nb(x).forEach(y => { if (!isJ(y) && !run.has(y)) { run.add(y); st.push(y); } }); }
      const inRun = x => nb(x).filter(y => run.has(y));
      const start = [...run].find(x => inRun(x).length < 2) || k;
      const order = [start], seen = new Set([start]);
      for (;;) { const nx = inRun(order[order.length - 1]).find(y => !seen.has(y)); if (!nx) break; seen.add(nx); order.push(nx); }
      [...run].forEach(x => { if (!seen.has(x)) order.push(x); });      // (a closed loop: anything left over)
      const line = { id: lines.length, cells: order };
      const outsA = nb(order[0]).filter(y => !run.has(y)), outsB = nb(order[order.length - 1]).filter(y => !run.has(y));
      if (order.length === 1) { line.lowOut = outsA.slice(0, 1); line.highOut = outsA.slice(1); }
      else { line.lowOut = outsA; line.highOut = outsB; }
      lines.push(line);
      order.forEach((x, i) => { lineOf[x] = line.id; linePos[x] = i; });
      const n = Math.ceil(order.length / RAIL_BLOCK), size = Math.ceil(order.length / n);
      for (let i = 0; i < order.length; i += size) {
        const b = { id: blocks.length, junction: false, cells: order.slice(i, i + size), line: line.id }; blocks.push(b);
        b.cells.forEach(x => { blockOf[x] = b.id; });
      }
    });
    // a pair of signals at every boundary, on the right of the track for each direction
    keys.forEach(a => nb(a).forEach(b => {
      if (blockOf[a] === blockOf[b]) return;
      const [ra, ca] = rcOf(a), [rb, cb] = rcOf(b), dr = rb - ra, dc = cb - ca;
      if (Math.abs(dr) + Math.abs(dc) !== 1) return;                 // a tunnel: nothing to show
      const side = dr ? (dr > 0 ? 'S' : 'N') : (dc > 0 ? 'E' : 'W');
      const chain = blocks[blockOf[b]].junction, m = edgeMid(ra, ca, side), lat = BALLAST_W / 2 + 4.6;
      const x = m.x - dc * 5 + (-dr) * lat, y = m.y - dr * 5 + dc * lat;
      const g = svgEl('g', { transform: `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${Math.atan2(dr, dc) * 180 / Math.PI})` });
      g.appendChild(svgEl('line', { x1: 0, y1: 0, x2: 0, y2: -lat + BALLAST_W / 2 + 0.6, stroke: '#3a3f45', 'stroke-width': 0.9 }));   // bracket to the track
      g.appendChild(svgEl('rect', { x: -4.9, y: -2.1, width: 9.8, height: 4.2, rx: 2.1, fill: '#1d1f22',
        stroke: chain ? '#cfd8dc' : '#000', 'stroke-width': chain ? 0.8 : 0.4 }));
      const lamps = {};
      (chain ? [['g', -2.9], ['b', 0], ['r', 2.9]] : [['g', -2.9], ['y', 0], ['r', 2.9]]).forEach(([k, lx]) => {
        lamps[k] = svgEl('circle', { cx: lx, cy: 0, r: 1.15, fill: k === 'b' ? LAMP_B.off : LAMP_OFF[k] }); g.appendChild(lamps[k]);
      });
      if (sigLayer) sigLayer.appendChild(g);
      const exits = chain ? [...new Set(blocks[blockOf[b]].cells.flatMap(x => nb(x)).map(y => blockOf[y]))].filter(id => id !== blockOf[b] && id !== blockOf[a]) : [];
      railSigs[a + '>' + b] = { from: a, to: b, block: blockOf[b], chain, exits, lamps, shown: '', grantedTo: null };
    }));
  }

  // which blocks each train's units are in right now
  function railOccupancy() {
    occ = {};
    vehicles.forEach(v => {
      if (v.type !== 'train') return;
      v.units.forEach(u => {
        if (!u.on) return;
        bodyPoints({ x: u.x, y: u.y, hx: u.hx, hy: u.hy, half: u.len / 2 }).forEach(([px, py]) => {
          const b = blockOf[railKey(Math.floor(py / CELL), Math.floor(px / CELL))];
          if (b !== undefined) (occ[b] || (occ[b] = new Set())).add(v);
        });
      });
    });
    // a block is let go once its train has been in it and has now left
    Object.keys(resv).forEach(b => {
      const v = resv[b];
      if (!vehicles.includes(v)) { delete resv[b]; return; }
      if (occ[b] && occ[b].has(v)) v.entered.add(+b);
      else if (v.entered.has(+b)) { delete resv[b]; v.entered.delete(+b); }
    });
  }
  const blockFree = (b, v) => (!resv[b] || resv[b] === v) && (!occ[b] || [...occ[b]].every(o => o === v));
  const canReserve = (v, bl) => bl.every(b => blockFree(b, v));
  const reserveAll = (v, bl) => bl.forEach(b => { resv[b] = v; });
  /* ── pedestrians ──
     People walk the sidewalks between places (parks too) and the map edge.
     They keep to a network of points on the pavement: the corner islands
     of a junction, the sidewalk lines along a straight road, the outer arc
     round a bend. They cross a road only on a junction's zebra crossing, and
     only when the cars on the road they're crossing have a red light (their
     own signal shows the walking figure; the red hand flashes as the cars'
     green runs out, and then stays on). At a level crossing they wait while
     the lamps flash. Turning cars stop for anyone on a crossing. */
  const PED_OFF = ARM_W / 2 + SIDEWALK_EXTRA / 2;        // the middle of the sidewalk, from the road's centre line
  const PED_ZEBRA = 5;
  const PED_SCALE = 0.95 / 0.85;                         // head drawn at r 0.85 → same size as a motorcyclist's helmet (r 0.95)                                   // the zebra's middle, in from the edge of the square
  const QUADS = { NE: [1, -1, 'N', 'E'], NW: [-1, -1, 'N', 'W'], SE: [1, 1, 'S', 'E'], SW: [-1, 1, 'S', 'W'] };
  const QUAD_PAIRS = [['NE', 'NW', 'N'], ['SE', 'SW', 'S'], ['NE', 'SE', 'E'], ['NW', 'SW', 'W']];
  const SHIRTS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00897b', '#f5f5f5', '#37474f', '#ec407a'];
  const HAIR = ['#212121', '#4e342e', '#6d4c41', '#fbc02d', '#bdbdbd', '#d84315'];
  let peds = [], pedGraph = {}, pedPos = {}, pedDoors = [], pedSigs = [], pedSpawnIn = 1;

  function pedWalkable(cell) {
    if (cell.kind === 'road') return true;
    return cell.kind === 'special' && /^(bridge-|railcross-|parking$|footroad-|overpass-)/.test(cell.special || '');
  }
  const pedGround = cell => cell.kind === null || cell.kind === undefined;       // open ground (any terrain colour)
  const footKind = cell => cell.kind === 'special' && /^foot(highway|road|water|rail)-([hv])$/.exec(cell.special || '');
  const GROUND_COST = 1.6;                                                        // people prefer the sidewalk to the grass
  function pedArms(r, c) {
    const cell = grid[r][c], on = roadNeighbors(r, c);
    if (cell.kind === 'road') extendStraightToGridEdge(r, c, on);
    ['N', 'S', 'E', 'W'].forEach(d => {
      if (isOverpass(cell) && overpassHighwayDir(cell, d)) { on[d] = false; return; }   // under an overpass: only the road's own way
      if (cell.kind === 'special' && !roadConnectsToward(cell, d)) on[d] = false;
      if (cell.kind === 'special' && roadConnectsToward(cell, d) && !inGrid(r + DIRVEC[d][0], c + DIRVEC[d][1])) on[d] = true;
    });
    return on;
  }
  function buildPedGraph() {
    pedGraph = {}; pedPos = {}; pedDoors = [];
    const link = (a, b, via, cross) => {
      const w = [pedPos[a], ...(via || []), pedPos[b]].reduce((acc, p, i, arr) => i ? acc + Math.hypot(p.x - arr[i - 1].x, p.y - arr[i - 1].y) : 0, 0);
      (pedGraph[a] = pedGraph[a] || []).push({ to: b, w, via: via || [], cross });
      (pedGraph[b] = pedGraph[b] || []).push({ to: a, w, via: (via || []).slice().reverse(), cross });
    };
    const info = {};
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const cell = grid[r][c];
      if (!pedWalkable(cell)) continue;
      const on = pedArms(r, c), n = ['N', 'S', 'E', 'W'].filter(d => on[d]).length;
      if (!n && cell.special !== 'parking') continue;
      const cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2, bend = isRoadBend(on);
      const inner = bend ? Object.keys(QUADS).find(q => on[QUADS[q][2]] && on[QUADS[q][3]]) : null;
      info[r + ',' + c] = { on, n };
      Object.entries(QUADS).forEach(([q, [sx, sy, d1, d2]]) => {
        let x = cx + sx * PED_OFF, y = cy + sy * PED_OFF;
        if (cell.special === 'parking') { x = cx + sx * 15; y = cy + sy * 15; }
        else if (on[d1] && on[d2]) { x = cx + sx * 20; y = cy + sy * 20; }                        // corner island of a junction or bend
        else if (bend) {                                                                           // round the outside of a bend
          const [ix, iy] = QUADS[inner], px = cx + ix * CELL / 2, py = cy + iy * CELL / 2, l = Math.hypot(x - px, y - py);
          x = px + (x - px) / l * (CELL / 2 + PED_OFF); y = py + (y - py) / l * (CELL / 2 + PED_OFF);
        } else if (n === 1) {                                                                      // round a dead end
          const armNS = on.N || on.S, near = on[d1] || on[d2];
          if (near) { x = armNS ? cx + sx * PED_OFF : x; y = armNS ? y : cy + sy * PED_OFF; if (armNS) y = cy; else x = cx; }
          else { x = cx + sx * PED_OFF * 0.707; y = cy + sy * PED_OFF * 0.707; }
        }
        pedPos[`${r},${c},${q}`] = { x, y, r, c };
      });
    }
    Object.entries(info).forEach(([key, { on }]) => {
      const [r, c] = key.split(',').map(Number), cell = grid[r][c];
      const cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2, jn = junctions.has(cellKey(r, c));
      // round the square: along a side with no road; across an arm only on a junction's zebra
      QUAD_PAIRS.forEach(([q1, q2, d]) => {
        const a = `${r},${c},${q1}`, b = `${r},${c},${q2}`;
        if (cell.special === 'parking' || !on[d]) { link(a, b); return; }
        if (!jn) return;
        const [dr, dc] = DIRVEC[d], along = CELL / 2 - PED_ZEBRA, P1 = QUADS[q1], P2 = QUADS[q2];
        const end = P => dr ? { x: cx + P[0] * PED_OFF, y: cy + dr * along } : { x: cx + dc * along, y: cy + P[1] * PED_OFF };
        link(a, b, [end(P1), end(P2)], { r, c, d });
      });
      if (cell.special === 'parking') { link(`${r},${c},NE`, `${r},${c},SW`); link(`${r},${c},NW`, `${r},${c},SE`); }
      // along each arm to the next square, or off the map
      ['N', 'S', 'E', 'W'].forEach(d => {
        if (!on[d]) return;
        const [dr, dc] = DIRVEC[d], nr = r + dr, nc = c + dc;
        const sides = dr ? [['E', 1], ['W', -1]] : [['S', 1], ['N', -1]];
        sides.forEach(([sd]) => {
          const q = dr ? d + sd : sd + d, qq = dr ? OPPOSITE[d] + sd : sd + OPPOSITE[d];
          const a = `${r},${c},${q}`;
          if (!pedPos[a]) return;
          if (!inGrid(nr, nc)) {
            const x = `X:${r},${c},${q}`, p = pedPos[a];
            pedPos[x] = { x: dc ? c * CELL + CELL / 2 + dc * (CELL / 2 + 24) : p.x, y: dr ? r * CELL + CELL / 2 + dr * (CELL / 2 + 24) : p.y, exit: true };
            link(a, x); pedDoors.push({ node: x, edge: true });
            return;
          }
          const b = `${nr},${nc},${qq}`;
          if (pedPos[b] && info[nr + ',' + nc] && info[nr + ',' + nc].on[OPPOSITE[d]] && r * COLS + c < nr * COLS + nc) link(a, b);
        });
      });
    });

    // footbridges: a node at each end of the deck. Over a road, the deck also
    // joins the sidewalks on either side of it (no waiting for the lights).
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const m = footKind(grid[r][c]);
      if (!m) continue;
      const cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2, h = m[2] === 'h';
      const [dA, dB] = h ? ['W', 'E'] : ['N', 'S'];
      [dA, dB].forEach(d => { const [dr, dc] = DIRVEC[d]; pedPos[`F:${r},${c},${d}`] = { x: cx + dc * CELL / 2, y: cy + dr * CELL / 2, deck: true, r, c }; });
      if (m[1] !== 'road') { link(`F:${r},${c},${dA}`, `F:${r},${c},${dB}`); continue; }
      const side = d => { const [dr, dc] = DIRVEC[d]; return { x: cx + dc * PED_OFF, y: cy + dr * PED_OFF }; };
      const quadsOn = d => QUAD_PAIRS.find(([, , sd]) => sd === d).slice(0, 2).map(q => `${r},${c},${q}`).filter(k => pedPos[k]);
      [dA, dB].forEach(d => quadsOn(d).forEach(q => link(`F:${r},${c},${d}`, q, [side(d)])));
      // over the road on the deck, from one sidewalk to the other
      const across = h ? [['NW', 'NE'], ['SW', 'SE']] : [['NW', 'SW'], ['NE', 'SE']];
      across.forEach(([q1, q2]) => { if (pedPos[`${r},${c},${q1}`] && pedPos[`${r},${c},${q2}`]) link(`${r},${c},${q1}`, `${r},${c},${q2}`, [side(dA), side(dB)]); });
    }
    // open ground: a point in the middle of each empty square
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
      if (pedGround(grid[r][c])) pedPos[`G:${r},${c}`] = { x: c * CELL + CELL / 2, y: r * CELL + CELL / 2, ground: true, r, c };
    // the ways out of a square through one of its sides, each with the
    // points walked from the node to that edge
    const ports = (r, c, d) => {
      const cell = grid[r][c], cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
      if (pedGround(cell)) return [{ node: `G:${r},${c}`, via: [] }];
      const fk = footKind(cell);
      const out = [];
      if (fk && pedPos[`F:${r},${c},${d}`]) out.push({ node: `F:${r},${c},${d}`, via: [] });
      if (info[r + ',' + c] && !info[r + ',' + c].on[d]) {                       // a road's sidewalk, on a side it doesn't run to
        const [dr, dc] = DIRVEC[d], mid = { x: cx + dc * PED_OFF, y: cy + dr * PED_OFF };
        QUAD_PAIRS.find(([, , sd]) => sd === d).slice(0, 2).forEach(q => { if (pedPos[`${r},${c},${q}`]) out.push({ node: `${r},${c},${q}`, via: [mid] }); });
      }
      return out;
    };
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) ['S', 'E', 'N', 'W'].forEach(d => {
      const [dr, dc] = DIRVEC[d], nr = r + dr, nc = c + dc;
      if (!inGrid(nr, nc)) return;
      const A = grid[r][c], B = grid[nr][nc];
      // doors: a place with a way to walk up to it on that side
      if (B.kind === 'building' && A.kind !== 'building') {
        const pa = ports(r, c, d);
        if (!pa.length) return;
        const door = `D:${nr},${nc},${OPPOSITE[d]}`;
        if (!pedPos[door]) {
          const ex = c * CELL + CELL / 2 + dc * (CELL / 2 + 2), ey = r * CELL + CELL / 2 + dr * (CELL / 2 + 2);
          pedPos[door] = { x: ex, y: ey, door: true };
          pedDoors.push({ node: door, br: nr, bc: nc });
        }
        pa.forEach(p => link(p.node, door, p.via));
        return;
      }
      if (d === 'N' || d === 'W') return;                                     // (each pair of squares once)
      if (A.kind === 'building' || B.kind === 'building') return;
      if (info[r + ',' + c] && info[r + ',' + c].on[d]) return;              // road to road: already joined along the arm
      const pa = ports(r, c, d), pb = ports(nr, nc, OPPOSITE[d]);
      pa.forEach(a => pb.forEach(b => {
        if (a.node === b.node) return;
        const ground = pedPos[a.node].ground || pedPos[b.node].ground;
        const before = (pedGraph[a.node] || []).length;
        link(a.node, b.node, [...a.via, ...b.via.slice().reverse()]);
        if (ground) { pedGraph[a.node][before].w *= GROUND_COST; pedGraph[b.node][pedGraph[b.node].length - 1].w *= GROUND_COST; }
      }));
    });
    // alleys between neighbouring places: a path along each shared edge,
    // from grid corner to grid corner, with a door on each side of it
    const isB = (rr, cc) => inGrid(rr, cc) && grid[rr][cc].kind === 'building';
    const corner = (i, j) => { const k = `K:${i},${j}`; if (!pedPos[k]) pedPos[k] = { x: i * CELL, y: j * CELL, alley: true }; return k; };
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!isB(r, c)) continue;
      const segs = [];
      if (isB(r, c + 1)) segs.push([[c + 1, r], [c + 1, r + 1], [[r, c, 'E'], [r, c + 1, 'W']]]);
      if (isB(r + 1, c)) segs.push([[c, r + 1], [c + 1, r + 1], [[r, c, 'S'], [r + 1, c, 'N']]]);
      segs.forEach(([a, b, sides]) => {
        const ka = corner(...a), kb = corner(...b);
        link(ka, kb);
        const mid = { x: (pedPos[ka].x + pedPos[kb].x) / 2, y: (pedPos[ka].y + pedPos[kb].y) / 2 };
        sides.forEach(([br, bc, side]) => {
          const [dr, dc] = DIRVEC[side], door = `D:${br},${bc},${side}`;
          if (!pedPos[door]) { pedPos[door] = { x: mid.x - dc * 2, y: mid.y - dr * 2, door: true }; pedDoors.push({ node: door, br, bc }); }
          link(door, ka, [mid]); link(door, kb, [mid]);
        });
      });
    }
    // an alley's ends join whatever open squares meet at that corner
    Object.keys(pedPos).filter(k => k.startsWith('K:')).forEach(k => {
      const [i, j] = k.slice(2).split(',').map(Number);
      [[j - 1, i - 1, 'SE'], [j - 1, i, 'SW'], [j, i - 1, 'NE'], [j, i, 'NW']].forEach(([rr, cc, q]) => {
        if (!inGrid(rr, cc)) return;
        if (pedGround(grid[rr][cc])) {
          const g = `G:${rr},${cc}`, before = (pedGraph[k] || []).length;
          link(k, g); pedGraph[k][before].w *= GROUND_COST; pedGraph[g][pedGraph[g].length - 1].w *= GROUND_COST;
        } else if (pedPos[`${rr},${cc},${q}`]) link(k, `${rr},${cc},${q}`);
      });
    });
    buildPedSignals();
  }

  // walk / don't walk, for the zebra across arm d of junction (r, c):
  // walk while the cars on that road have red and the cross road has green
  function pedLight(r, c, d) {
    const st = junctionLight(r, c, d === 'N' || d === 'S' ? 'E' : 'N');
    return st === 'g' ? 'walk' : st === 'y' ? 'flash' : 'dont';
  }
  function buildPedSignals() {
    pedSigs = [];
    if (!sigLayer) return;
    junctions.forEach(key => {
      const [r, c] = rcOf(key), on = roadNeighbors(r, c), cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
      ['N', 'S', 'E', 'W'].forEach(d => {
        if (!on[d]) return;
        const [dr, dc] = DIRVEC[d];
        [-1, 1].forEach(sd => {
          const along = CELL / 2 - 2.2, perp = PED_OFF + 6.4;
          const x = cx + dc * along + (dr ? sd * perp : 0), y = cy + dr * along + (dc ? sd * perp : 0);
          const g = svgEl('g', { transform: `translate(${x.toFixed(2)} ${y.toFixed(2)})` });
          g.appendChild(svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 2.6, stroke: '#3a3f45', 'stroke-width': 0.6 }));
          g.appendChild(svgEl('rect', { x: -1.9, y: -2.2, width: 3.8, height: 3.8, rx: 0.7, fill: '#1d1f22', stroke: '#000', 'stroke-width': 0.3 }));
          // don't walk: a red figure standing still · walk: a green figure striding
          const hand = svgEl('g', {}), walk = svgEl('g', {});
          hand.appendChild(svgEl('circle', { cx: 0, cy: -1.3, r: 0.42, fill: '#ff3b30' }));
          hand.appendChild(svgEl('path', { d: 'M0 -0.75L0 0.45M0 0.45L-0.45 1.3M0 0.45L0.45 1.3M-0.75 0.15L-0.45 -0.6L0.45 -0.6L0.75 0.15', fill: 'none', stroke: '#ff3b30', 'stroke-width': 0.42, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
          walk.appendChild(svgEl('circle', { cx: 0.15, cy: -1.25, r: 0.42, fill: '#3ddc84' }));
          walk.appendChild(svgEl('path', { d: 'M0.1 -0.7L-0.15 0.35M-0.15 0.35L-0.85 1.25M-0.15 0.35L0.6 1.25M-0.75 -0.2L0.1 -0.6L0.85 -0.05', fill: 'none', stroke: '#3ddc84', 'stroke-width': 0.42, 'stroke-linecap': 'round' }));
          g.appendChild(hand); g.appendChild(walk);
          sigLayer.appendChild(g);
          pedSigs.push({ r, c, d, hand, walk, shown: '' });
        });
      });
    });
  }
  function updatePedSignals() {
    const blink = Math.floor(clock * 3) % 2;
    pedSigs.forEach(sg => {
      const st = pedLight(sg.r, sg.c, sg.d), show = st === 'walk' ? 'w' : st === 'flash' && blink ? 'off' : 'h';
      if (show === sg.shown) return;
      sg.shown = show;
      sg.walk.setAttribute('opacity', show === 'w' ? 1 : 0.07);
      sg.hand.setAttribute('opacity', show === 'h' ? 1 : 0.07);
    });
  }

  function makePedEl() {
    const g = svgEl('g', {}), shirt = pick(SHIRTS), feet = svgEl('g', {});
    g.appendChild(svgEl('ellipse', { cx: 0.5, cy: 0.6, rx: 1.4, ry: 1.9, fill: 'rgba(0,0,0,0.2)' }));
    [-1, 1].forEach(sd => feet.appendChild(svgEl('ellipse', { cx: 0, cy: sd * 0.75, rx: 0.75, ry: 0.42, fill: '#263238', 'data-foot': sd })));
    g.appendChild(feet);
    g.appendChild(svgEl('ellipse', { cx: 0, cy: 0, rx: 0.95, ry: 1.65, fill: shirt, stroke: 'rgba(0,0,0,0.35)', 'stroke-width': 0.25 }));   // shoulders
    g.appendChild(svgEl('circle', { cx: 0.1, cy: 0, r: 0.85, fill: pick(HAIR) }));                                                          // head
    return { g, feet: [...feet.children] };
  }
  function pedRoute(from) {
    const dist = { [from]: 0 }, prev = {}, prevEdge = {}, done = new Set(), q = [from];
    while (q.length) {
      let bi = 0; for (let i = 1; i < q.length; i++) if (dist[q[i]] < dist[q[bi]]) bi = i;
      const u = q.splice(bi, 1)[0];
      if (done.has(u)) continue; done.add(u);
      if (u !== from && (pedPos[u].door || pedPos[u].exit)) continue;     // doors and the map edge are only ever ends of a walk
      (pedGraph[u] || []).forEach(e => {
        const nd = dist[u] + e.w;
        if (dist[e.to] === undefined || nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; prevEdge[e.to] = e; q.push(e.to); }
      });
    }
    return { dist, prev, prevEdge };
  }
  // samples every unit or so along a list of points, with the arc length at each point
  function pedSamples(pts) {
    const sm = [], vS = [];
    let acc = 0;
    for (let i = 0; i < pts.length; i++) {
      vS[i] = acc;
      if (i === pts.length - 1) break;
      const a = pts[i], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l < 1e-6) continue;
      const hx = (b.x - a.x) / l, hy = (b.y - a.y) / l;
      for (let t = 0; t < l; t += 1) sm.push({ x: a.x + hx * t, y: a.y + hy * t, hx, hy, s: acc + t });
      acc += l;
    }
    const last = pts[pts.length - 1], pl = sm[sm.length - 1] || { hx: 1, hy: 0 };
    sm.push({ x: last.x, y: last.y, hx: pl.hx, hy: pl.hy, s: acc });
    return { sm, vS };
  }
  // a walk through the pedestrian network from startNode to a target chosen by choose(dist)
  function pedRouteNodes(startNode, choose) {
    const { dist, prev, prevEdge } = pedRoute(startNode);
    const to = choose(dist);
    if (!to) return null;
    const nodes = [to.node]; while (nodes[0] !== startNode) nodes.unshift(prev[nodes[0]]);
    const pts = [pedPos[nodes[0]]], marks = [];
    for (let i = 1; i < nodes.length; i++) {
      const e = prevEdge[nodes[i]];
      const seg = [...e.via, pedPos[nodes[i]]];
      if (e.cross) marks.push({ at: pts.length, end: pts.length + 1, ...e.cross });   // the zebra runs from via[0] to via[1]
      seg.forEach(p => pts.push(p));
      const P = pedPos[nodes[i]], Pp = pedPos[nodes[i - 1]];
      if (P.r !== undefined && !(Pp.r === P.r && Pp.c === P.c)) {                     // first point in a level crossing: wait there, short of the rails
        const cl = grid[P.r][P.c]; if (cl.kind === 'special' && /^railcross-/.test(cl.special)) marks.push({ at: pts.length - 1, rail: true, r: P.r, c: P.c });
      }
    }
    // 🚪 out of a place's own door and back in (where the 3D view has a building with one: HouseCity.doorWalk)
    const dw = window.HouseCity && window.HouseCity.doorWalk, inside = (k, way) => { if (!dw || !/^D:/.test(k)) return null; const [br, bc, sd] = k.slice(2).split(','); const P = dw(+br, +bc, sd, way); return P && P.length ? P : null; };
    const out = inside(nodes[0], 'out'), back = nodes.length > 1 && inside(nodes[nodes.length - 1], 'in');
    if (out) { pts.unshift(...out); marks.forEach(m => { m.at += out.length; if (m.end !== undefined) m.end += out.length; }); }
    if (back) pts.push(...back.slice().reverse());
    return { pts, marks, nodes, to };
  }
  const isStopDoor = d => d.br !== undefined && inGrid(d.br, d.bc) && grid[d.br][d.bc].symbol === STOP_SYMBOL;
  function pickPedTarget(start, dist, noStops) {
    const targets = pedDoors.filter(t => t.node !== start.node && dist[t.node] !== undefined && dist[t.node] > CELL && !(t.edge && start.edge) &&
      !(t.br !== undefined && t.br === start.br && t.bc === start.bc));
    const stops = noStops ? [] : targets.filter(t => isStopDoor(t) && waitingAt(t.br + ',' + t.bc).length < 6);
    const others = targets.filter(t => !isStopDoor(t));
    if (stops.length && Math.random() < 0.3) return pick(stops);
    return others.length ? pick(others) : null;
  }
  // 🪑 a bench to sit on at the end of the way (where the 3D view has one there: HouseCity.isSeat)
  const isParkDoor = d => d.br !== undefined && inGrid(d.br, d.bc) && grid[d.br][d.bc].symbol === PARK_SYMBOL;
  const onSeat = p => { const e = p.sm[p.sm.length - 1]; return !!(window.HouseCity && HouseCity.isSeat && HouseCity.isSeat(e.x, e.y)); };
  // at a bus stop: wait there for the bus (sitting on its bench, if there's room); in a park: sit on a bench a while
  const arriveAt = to => isStopDoor(to) ? (p => {
    const key = to.br + ',' + to.bc, taken = waitingAt(key).map(o => o.waitSlot);
    let slot = 0; while (taken.includes(slot)) slot++;                       // each waits in a spot of their own along the stop
    p.stay = true; p.waitBus = key; p.waitSlot = slot;
    p.latBase = ([0, 1, -1, 2, -2, 3, -3][slot] || 0) * 3.2;
    if (onSeat(p)) { p.seated = true; p.latBase = 0; }
  }) : isParkDoor(to) ? (p => {
    if (!onSeat(p)) return;
    p.stay = true; p.seated = true; p.latBase = 0; p.sitDoor = to; p.sitUntil = clock + 15 + Math.random() * 45;
  }) : null;
  // up off the bench, and out of the park from it: the same person (and look), on a new way
  function leaveSeat(p) {
    const d = p.sitDoor, e = p.sm[p.sm.length - 1];
    if (window.HouseCity) HouseCity.seatHint = { x: e.x, y: e.y };
    const r = d && pedPos[d.node] ? pedRouteNodes(d.node, dist => pickPedTarget(d, dist, true)) : null;
    if (window.HouseCity) HouseCity.seatHint = null;
    if (!r) { removePed(p); return; }
    const n = makePed(r.pts, r.marks, r.nodes, { onArrive: arriveAt(r.to) });
    n.el.remove(); n.el = p.el; n.feet = p.feet; n._look = p._look; n.speed = p.speed; n.fromSeat = true;      // (already there: no fading in)
    p.removed = true; peds = peds.filter(o => o !== p);
    peds.forEach(o => { if (o.overtaking === p) o.overtaking = null; if (o.passedBy === p) o.passedBy = null; if (o.meeting === p) o.meeting = null; if (o.chat && o.chat.o === p) o.chat = null; });
  }
  function makePed(pts, marks, nodes, opts = {}) {
    const { sm, vS } = pedSamples(pts);
    const waits = marks.map(m => m.rail
      ? { s: Math.max(0, vS[m.at] - 0.5), rail: true, r: m.r, c: m.c }
      : { s: Math.max(0, vS[m.at] - 0.8), sEnd: vS[m.end], r: m.r, c: m.c, d: m.d }).sort((a, b) => a.s - b.s);
    const { g, feet } = makePedEl();
    pedLayer.appendChild(g);
    const ped = {
      type: 'ped', domain: 'land', el: g, feet, sm, s: 0, speed: 4.5 + Math.random() * 2.2, vel: 0, waits, wi: 0,
      lat: 0, latBase: (Math.random() - 0.5) * 3.2, twist: 0, overtaking: null, passedBy: null, passSide: 0, meeting: null, meetSide: 0,
      chat: null, chatPlan: false, chatted: new Set(), passBlocked: false, step: Math.random() * 6, angle: Math.atan2(sm[0].hy, sm[0].hx), atSignal: false, waitingFor: null,
      cells: nodes.filter(n => pedPos[n].r !== undefined).map(n => { const P = pedPos[n]; return [P.r, P.c, grid[P.r][P.c].kind]; }),
      pos: { x: sm[0].x, y: sm[0].y, hx: sm[0].hx, hy: sm[0].hy },
      role: opts.role || null, onArrive: opts.onArrive || null, wantsTaxi: !!opts.wantsTaxi, stay: false, arrived: false,
      bodies() { return [{ x: this.pos.x, y: this.pos.y, hx: this.pos.hx, hy: this.pos.hy, half: 1.2 * PED_SCALE, wid: 3.2 * PED_SCALE }]; }
    };
    if (opts.role) ped.latBase = 0;
    ped.lat = ped.latBase;
    peds.push(ped);
    placePed(ped, 0);
    return ped;
  }
  const walkStraight = (pts, opts) => makePed(pts, [], [], opts);
  // send someone off along new points from where they stand
  function repathPed(p, pts, onArrive) {
    const { sm } = pedSamples(pts);
    Object.assign(p, { sm, s: 0, waits: [], wi: 0, cells: [], onArrive, arrived: false, stay: false, waitBus: null, hailTaxi: null, lat: 0, latBase: 0, chat: null, chatPlan: false });
    [p.overtaking, p.passedBy, p.meeting].forEach(o => { if (o) { if (o.overtaking === p) o.overtaking = null; if (o.passedBy === p) o.passedBy = null; if (o.meeting === p) o.meeting = null; } });
    p.overtaking = p.passedBy = p.meeting = null;
  }
  function removePed(p) {
    if (p.removed) return;
    p.removed = true; p.el.remove(); peds = peds.filter(o => o !== p);
    peds.forEach(o => { if (o.overtaking === p) o.overtaking = null; if (o.passedBy === p) o.passedBy = null; if (o.meeting === p) o.meeting = null; if (o.chat && o.chat.o === p) o.chat = null; });
    if (p.hailTaxi && p.hailTaxi.hail && p.hailTaxi.hail.ped === p) p.hailTaxi.hail = null;
  }
  function spawnPed() {
    if (!pedDoors.length || !pedLayer) return;
    const max = Math.min(18, 2 + Math.round(pedDoors.length * 1.5));
    if (peds.length >= max) return;
    const starts = pedDoors.filter(d => !isStopDoor(d));                 // (people come out of bus stops only off a bus)
    if (!starts.length) return;
    const start = pick(starts), r = pedRouteNodes(start.node, dist => pickPedTarget(start, dist));
    if (!r) return;
    makePed(r.pts, r.marks, r.nodes, { wantsTaxi: Math.random() < TAXI_HAIL_CHANCE, onArrive: arriveAt(r.to) });
  }
  // someone stepping off a bus at the front door, then walking on through the stop
  function spawnPedFrom(startNode, prefix) {
    if (!pedPos[startNode] || !pedLayer) return null;
    const r = pedRouteNodes(startNode, dist => pickPedTarget({ node: startNode }, dist, true));
    if (!r) return walkStraight([prefix[0], pedPos[startNode]], { role: 'passenger' });
    const n = prefix.length;
    return makePed(prefix.concat(r.pts), r.marks.map(m => Object.assign({}, m, { at: m.at + n, end: m.end !== undefined ? m.end + n : undefined })), r.nodes, { onArrive: arriveAt(r.to) });
  }
  // Overtaking: when someone faster comes up behind a slower walker going
  // the same way, the two step to opposite sides (a random side each time)
  // and turn their shoulders 30° to slip past each other; once the faster
  // one is clear, both drift back to their usual line.
  const PASS_LAT = 1.5, PASS_TWIST = Math.PI / 6;              // each sidesteps 1.5 → their lines end up 3 apart
  const CHAT_CHANCE = 0.2;
  // Is this point on the road surface (not the sidewalk)? Straight arms and the
  // middle of the square are counted; the curved corners are let off.
  function onTarmac(x, y) {
    const r = Math.floor(y / CELL), c = Math.floor(x / CELL);
    if (!inGrid(r, c)) return false;
    const cell = grid[r][c], sp = cell.special || '';
    const hw = cell.kind === 'highway' || /^foothighway-/.test(sp) ? HW_W / 2
      : (cell.kind === 'road' || (cell.kind === 'special' && isRoadCarrier(cell))) ? ARM_W / 2 : 0;
    if (!hw) return false;
    const dx = x - (c * CELL + CELL / 2), dy = y - (r * CELL + CELL / 2), on = roadNeighbors(r, c);
    if (Math.abs(dx) <= hw && Math.abs(dy) <= hw) return true;
    return (on.N && dy < 0 && Math.abs(dx) <= hw) || (on.S && dy > 0 && Math.abs(dx) <= hw) ||
           (on.E && dx > 0 && Math.abs(dy) <= hw) || (on.W && dx < 0 && Math.abs(dy) <= hw);
  }
  // Can p step out to `lat` (from its line) a couple of paces ahead? Not
  // onto the road (unless it's already on it, crossing at a zebra), and not
  // into someone else.
  function sideFree(p, lat, pair) {
    if (!lat) return true;
    const already = onTarmac(p.pos.x, p.pos.y);
    for (const ahead of [0.5, 2.5]) {
      const q = sampleAt(p.sm, Math.min(p.sm[p.sm.length - 1].s, p.s + ahead)), x = q.x - q.hy * lat, y = q.y + q.hx * lat;
      if (!already && onTarmac(x, y)) return false;
      if (peds.some(o => !pair.includes(o) && Math.hypot(o.pos.x - x, o.pos.y - y) < 2.6)) return false;
    }
    return true;
  }
  // choose who steps where: a random side first, then the other; if only one
  // of the two has room, that one steps the whole way alone
  function chooseSides(p, q, mirror) {
    const s0 = Math.random() < 0.5 ? 1 : -1, pair = [p, q];
    for (const s of [s0, -s0]) {
      const sq = mirror ? -s : s;
      if (sideFree(p, s * PASS_LAT, pair) && sideFree(q, sq * PASS_LAT, pair)) return [s, sq];
    }
    for (const s of [s0, -s0]) {
      if (sideFree(p, s * 2 * PASS_LAT, pair)) return [2 * s, 0];
      const sq = mirror ? -s : s;
      if (sideFree(q, sq * 2 * PASS_LAT, pair)) return [0, 2 * sq];
    }
    return null;
  }
  function pedOvertaking() {
    const rel = (p, o) => { const dx = o.pos.x - p.pos.x, dy = o.pos.y - p.pos.y, hx = Math.cos(p.angle), hy = Math.sin(p.angle);
      return { along: dx * hx + dy * hy, across: Math.abs(-dx * hy + dy * hx), same: hx * Math.cos(o.angle) + hy * Math.sin(o.angle) }; };
    // Overtaking: step to opposite sides and hurry past (see stepPeds)
    peds.forEach(p => {
      const o = p.overtaking;
      if (o) {                                                    // past (or apart)? both go back to normal
        const k = rel(p, o);
        if (!peds.includes(o) || k.along < -3.4 || Math.hypot(k.along, k.across) > 9 || k.same < 0.3) {
          p.overtaking = null; p.passBlocked = false; if (o.passedBy === p) o.passedBy = null;
        } else if (p.passBlocked) {                               // no room yet: keep looking for a gap
          const sides = chooseSides(p, o, true);
          if (sides) { [p.passSide, o.passSide] = sides; p.passBlocked = false; }
        }
        return;
      }
      if (p.vel < 0.8 || p.chat) return;
      for (const q of peds) {
        if (q === p || q.passedBy || q.overtaking === p || q.chat) continue;
        if (Math.abs(q.pos.x - p.pos.x) > 7.2 || Math.abs(q.pos.y - p.pos.y) > 7.2) continue;   // (too far to overtake: skip the sums)
        const k = rel(p, q);
        if (k.along > 0 && k.along < 6.5 && k.across < 2.8 && k.same > 0.6 && p.vel > q.vel + 0.35) {
          p.overtaking = q; q.passedBy = p;
          const sides = chooseSides(p, q, true);
          if (sides) { [p.passSide, q.passSide] = sides; p.passBlocked = false; }
          else { p.passSide = q.passSide = 0; p.passBlocked = true; }   // follow behind for now
          break;
        }
      }
    });
    // Meeting someone head-on: both sidestep to the same side of their own
    // way (opposite sides of the sidewalk) and carry on without stopping —
    // or, now and then, stop for a chat first.
    peds.forEach(p => {
      const o = p.meeting;
      if (o) {
        const k = rel(p, o);
        if (!p.chat && (!peds.includes(o) || k.along < -2.6 || Math.hypot(k.along, k.across) > 10 || k.same > -0.3)) {
          p.meeting = null; p.chatPlan = false; if (o.meeting === p) { o.meeting = null; o.chatPlan = false; }
        }
        return;
      }
      if (p.vel < 0.5 || p.chat) return;
      for (const q of peds) {
        if (q === p || q.meeting || q.vel < 0.5 || q.chat) continue;
        if (Math.abs(q.pos.x - p.pos.x) > 7.6 || Math.abs(q.pos.y - p.pos.y) > 7.6) continue;   // (too far to meet yet)
        const k = rel(p, q);
        if (k.along > 0 && k.along < 7 && k.across < 2.8 && k.same < -0.6) {
          p.meeting = q; q.meeting = p;
          const sides = chooseSides(p, q, false);
          [p.meetSide, q.meetSide] = sides || [0, 0];
          const chatty = !p.chatted.has(q) && Math.random() < CHAT_CHANCE && !onTarmac(p.pos.x, p.pos.y) && !onTarmac(q.pos.x, q.pos.y);
          p.chatPlan = q.chatPlan = chatty;
          break;
        }
      }
    });
    peds.forEach(p => {
      const passing = p.overtaking || p.passedBy, side = p.chat ? 0 : passing ? p.passSide : p.meeting ? p.meetSide : 0;
      p.latTarget = p.chat ? p.lat : side ? side * PASS_LAT : p.latBase;              // (chatting: stay put)
      p.twistTarget = Math.sign(side) * PASS_TWIST;                     // shoulders turned, each facing a little out to its own side
    });
  }
  function stepPeds(dt) {
    pedSpawnIn -= dt;
    if (pedSpawnIn <= 0) { pedSpawnIn = 0.7 + Math.random() * 1.6; spawnPed(); }
    pedOvertaking();
    peds.slice().forEach(p => {
      if (p.sitUntil && clock > p.sitUntil && !p.removed) { leaveSeat(p); return; }               // 🪑 up, and off again
      const total = p.sm[p.sm.length - 1].s;
      let limit = total;
      p.atSignal = false;
      // a chat: two people who meet stop face to face for a few seconds
      const m = p.meeting;
      if (!p.chat && p.chatPlan && m && peds.includes(m) && Math.hypot(m.pos.x - p.pos.x, m.pos.y - p.pos.y) < 5.2) {   // (a comfortable distance to talk at)
        const until = clock + 3 + Math.random() * 5;
        [p, m].forEach((a, i) => { a.chat = { o: i ? p : m, until, phase: Math.random() * 6 }; a.chatPlan = false; a.chatted.add(i ? p : m); });
      }
      if (p.chat) {
        if (clock > p.chat.until || !peds.includes(p.chat.o)) p.chat = null;
        else limit = p.s;
      }
      // hailing a taxi: stand at the kerb till it pulls up
      if (p.hailTaxi && !vehicles.includes(p.hailTaxi)) p.hailTaxi = null;
      if (p.hailTaxi && !p.boarding) limit = p.s;
      while (p.wi < p.waits.length && p.s > p.waits[p.wi].s + 0.3) p.wi++;
      const w = p.waits[p.wi];
      if (w && w.s - p.s < 2.5) {
        const ok = w.rail ? !crossingActive(w.r, w.c) : pedLight(w.r, w.c, w.d) === 'walk';
        if (!ok) { limit = w.s; p.atSignal = true; }
      }
      // a car right in front (pulling out of a driveway, say): wait for it
      if (limit > p.s) {
        const q = sampleAt(p.sm, p.s + 2.2), ax = q.x - q.hy * p.lat, ay = q.y + q.hx * p.lat;
        const blocked = withExtra().some(v => (v.type === 'road' || v.type === 'player') && !v.parked && v !== p.boardVeh && v.bodies().some(bd => {   // (not the one they're getting into)
          const dx = ax - bd.x, dy = ay - bd.y, al = dx * bd.hx + dy * bd.hy, ac = -dx * bd.hy + dy * bd.hx;
          return Math.abs(al) < bd.half + 1.8 && Math.abs(ac) < bd.wid / 2 + 1.8;
        }));
        if (blocked && !p.waits.some(x => !x.rail && p.s > x.s && p.s < x.sEnd)) limit = p.s;   // (never stops halfway over a zebra)
      }
      // hurry if the hand starts flashing while on the zebra
      let speed = p.speed;
      // overtaking: hang back behind the slower walker until the sidestep has
      // made room, then put on a burst of speed till clear
      const o = p.overtaking;
      if (o) {
        const ahead = (o.pos.x - p.pos.x) * Math.cos(p.angle) + (o.pos.y - p.pos.y) * Math.sin(p.angle);
        const room = !p.passBlocked && Math.abs(p.lat - o.lat) >= 2 * PASS_LAT * 0.85;
        if (!room && ahead > 0 && ahead < 3.4) speed = Math.min(speed, o.vel);
        else if (room) speed = Math.max(speed * 1.35, o.vel + 1.5);
      }
      if (p.waits.some(x => !x.rail && p.s > x.s && p.s < x.sEnd && pedLight(x.r, x.c, x.d) !== 'walk')) speed *= 1.6;
      if (p.swim) {                                                                 // 🏊 slower in the water; a pause out there, treading water
        const c = Math.floor(p.pos.x / CELL), r = Math.floor(p.pos.y / CELL);
        if (inGrid(r, c) && isWet(grid[r][c])) speed *= 0.45;
        const sp = p.swimPause;
        if (sp && p.s >= sp.s - 0.3) { if (sp.until == null) sp.until = clock + sp.dur; if (clock < sp.until) limit = Math.min(limit, p.s); else p.swimPause = null; }
      }
      const want = p.s >= limit - 0.05 ? 0 : speed;
      p.vel += Math.max(-12 * dt, Math.min(8 * dt, want - p.vel));
      const ds = Math.min(p.vel * dt, Math.max(0, limit - p.s));
      p.s += ds; p.step += ds * 0.9;
      if (p.s >= total - 0.01) {
        if (!p.arrived) { p.arrived = true; if (p.onArrive) p.onArrive(p); }
        if (p.removed) return;
        if (!p.stay) { removePed(p); return; }
      }
      placePed(p, dt);
    });
  }
  function placePed(p, dt) {
    const q = sampleAt(p.sm, p.s), total = p.sm[p.sm.length - 1].s;
    const lt = p.latTarget === undefined ? p.latBase : p.latTarget, tt = p.twistTarget || 0;
    p.lat += Math.max(-5.5 * dt, Math.min(5.5 * dt, lt - p.lat));   // a quick sidestep
    p.twist += (tt - p.twist) * Math.min(1, dt * 8);
    const x = q.x - q.hy * p.lat, y = q.y + q.hx * p.lat;
    let want = Math.atan2(q.hy, q.hx);
    if (p.hailTaxi && !p.boarding) want = Math.atan2(p.hailTaxi.pos.y - y, p.hailTaxi.pos.x - x);       // looking at the taxi, arm out
    else if (p.stay && p.waitBus) want += Math.PI;                                                      // waiting at the stop, facing the road
    if (p.chat) {                                                // face the other person, swaying a little as they talk
      const o = p.chat.o, ph = p.chat.phase;
      want = Math.atan2(o.pos.y - y, o.pos.x - x) + Math.sin(clock * 2.3 + ph) * 0.12 + Math.sin(clock * 5.3 + ph * 1.7) * 0.05;
      p.angle += angleDiff(p.angle, want) * Math.min(1, dt * 4);
    } else p.angle += angleDiff(p.angle, want) * Math.min(1, dt * 10);
    p.pos = { x, y, hx: Math.cos(p.angle), hy: Math.sin(p.angle) };
    const op = Math.max(0, Math.min(1, p.fromSeat ? 1 : p.s / 3, p.stay ? 1 : (total - p.s) / 3));          // (someone who stays where the way ends stays to be seen)
    p.el.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${((p.angle + p.twist) * 180 / Math.PI).toFixed(1)}) scale(${PED_SCALE})`);
    p.el.setAttribute('opacity', op.toFixed(2));
    const sw = p.vel > 0.3 ? Math.sin(p.step) * 0.9 : 0;
    p.feet.forEach(f => f.setAttribute('cx', (sw * +f.getAttribute('data-foot')).toFixed(2)));
  }
  function clearPeds() { peds.forEach(p => p.el.remove()); peds = []; }

  function releaseTrain(v) {
    Object.keys(resv).forEach(b => { if (resv[b] === v) delete resv[b]; });
    Object.values(railSigs).forEach(sg => { if (sg.grantedTo === v) sg.grantedTo = null; });
  }

  // the signals along a train's route, and the blocks each one asks for
  function trainSignals(v) {
    const keys = v.trip.keys, S = i => v.sm.vertexS[i + 1], list = [];
    const holdFrom = i => {          // the block entered at keys[i], plus — through junctions — the block after
      const out = []; let j = i, b = blockOf[keys[j]];
      while (b !== undefined) {
        if (!out.includes(b)) out.push(b);
        if (!blocks[b].junction) break;
        while (j < keys.length && blockOf[keys[j]] === b) j++;
        if (j >= keys.length) break;
        b = blockOf[keys[j]];
      }
      return out;
    };
    for (let i = 0; i + 1 < keys.length; i++) {
      const a = blockOf[keys[i]], b = blockOf[keys[i + 1]];
      if (b === undefined || a === b) continue;
      list.push({ s: (S(i) + S(i + 1)) / 2 - v.half - 4, key: keys[i] + '>' + keys[i + 1], blocks: holdFrom(i + 1), granted: false });
    }
    return { first: holdFrom(0), list };
  }
  // the stretches of line a train runs along, and which way
  function lineRuns(v) {
    const keys = v.trip.keys, runs = [];
    for (let i = 0; i < keys.length;) {
      const L = lineOf[keys[i]];
      if (L === undefined) { i++; continue; }
      let j = i; while (j + 1 < keys.length && lineOf[keys[j + 1]] === L) j++;
      const ln = lines[L];
      const pos = k => lineOf[k] === L ? linePos[k] : ln.lowOut.includes(k) ? -1 : ln.highOut.includes(k) ? ln.cells.length : null;
      let a = i > 0 ? pos(keys[i - 1]) : null, b = j + 1 < keys.length ? pos(keys[j + 1]) : null;
      if (a === null) a = linePos[keys[i]];
      if (b === null) b = linePos[keys[j]];
      runs.push({ line: L, dir: Math.sign(b - a), sOut: v.sm.vertexS[j + 1] + CELL / 2 });
      i = j + 1;
    }
    return runs;
  }
  function headOnConflict(v) {
    return vehicles.some(o => o !== v && o.type === 'train' && o.runs && o.runs.some(r =>
      r.dir && r.sOut > o.s - o.length && v.runs.some(n => n.line === r.line && n.dir && n.dir !== r.dir)));
  }
  const stopReach = v => v.vel * v.vel / (2 * v.brake) + 8;
  // set a train up for signalling; false if it can't safely start now
  function signalTrain(v, starting) {
    const T = trainSignals(v);
    v.sigs = T.list; v.sigIdx = 0; v.entered = v.entered || new Set(); v.sigWait = 0; v.runs = lineRuns(v);
    if (!starting) {
      v.sigs.forEach(sg => { if (sg.s < v.s + 0.5) sg.granted = true; });
      reserveAll(v, Object.keys(occ).filter(b => occ[b].has(v)).map(Number));
      return true;
    }
    const need = [...T.first];
    for (const sg of v.sigs) { if (sg.s < stopReach(v)) { need.push(...sg.blocks); sg.granted = true; } else break; }
    if (!canReserve(v, need) || headOnConflict(v)) return false;
    reserveAll(v, need);
    return true;
  }
  // per frame: how fast may this train go, given the signals ahead?
  function trainSignalLimit(v) {
    while (v.sigIdx < v.sigs.length && v.s > v.sigs[v.sigIdx].s + 0.5) {
      const sg = v.sigs[v.sigIdx];
      if (!sg.granted) { reserveAll(v, sg.blocks); sg.granted = true; }     // (ran past: claim it anyway)
      const rs = railSigs[sg.key]; if (rs && rs.grantedTo === v) rs.grantedTo = null;
      v.sigIdx++;
    }
    const reach = stopReach(v);
    for (let i = v.sigIdx; i < v.sigs.length; i++) {
      const sg = v.sigs[i];
      if (sg.s - v.s > reach) break;
      if (sg.granted) continue;
      if (canReserve(v, sg.blocks)) {
        reserveAll(v, sg.blocks); sg.granted = true;
        const rs = railSigs[sg.key]; if (rs) rs.grantedTo = v;
        continue;
      }
      return { s: Math.max(v.s, sg.s), sig: sg };
    }
    return null;
  }
  function updateRailSignals() {
    const busy = b => !!(occ[b] && occ[b].size) || !!resv[b];
    Object.values(railSigs).forEach(sg => {
      if (sg.grantedTo && !vehicles.includes(sg.grantedTo)) sg.grantedTo = null;
      let st;
      if (!sg.chain) st = occ[sg.block] && occ[sg.block].size ? 'r' : resv[sg.block] ? 'y' : 'g';
      else if (sg.grantedTo) st = 'g';
      else if (busy(sg.block)) st = 'r';
      else {
        const free = sg.exits.filter(b => !busy(b)).length;
        st = !sg.exits.length || free === sg.exits.length ? 'g' : free ? 'b' : 'r';
      }
      if (st === sg.shown) return;
      sg.shown = st;
      Object.keys(sg.lamps).forEach(k => sg.lamps[k].setAttribute('fill', k === st ? (k === 'b' ? LAMP_B.on : LAMP_ON[k]) : (k === 'b' ? LAMP_B.off : LAMP_OFF[k])));
    });
  }

  // ── rerouting after the streets change ──
  // A road vehicle whose way ahead is broken looks for another route to the
  // same destination from the first square it can still turn at; if there is
  // none it heads back to where it came from instead (a U-turn if need be).
  // Buses and semis fall back to any edge (or bus stop) they can reach; a car
  // with nowhere at all to go, or whose road was erased right under it, goes.
  const busEnd = e => e.kind === 'edge' || BUS_PLACES.has(grid[e.r][e.c].symbol);
  function rerouteRoad(v, ends) {
    const T = v.trip, keys = T.keys, R = CELL / 2;
    const sameEnd = e => e && ends.find(x => x.kind === e.kind && x.r === e.r && x.c === e.c && x.dir === e.dir);
    const pass = k => k === 0 ? !!carGraph[keys[0]] : !!(carGraph[keys[k - 1]] || []).some(e => e.to === keys[k]);
    const dest = sameEnd(T.to);
    const brokenAt = keys.findIndex((_, k) => !pass(k));
    if (dest && brokenAt < 0) return true;                       // nothing on our way changed
    const sAt = k => v.sm.vertexS[T.pIdx[k]];
    // erased from under the vehicle?
    const rear = v.s - v.length - 2, front = v.s + v.half + 2;
    for (let k = 0; k < keys.length; k++) if (!pass(k) && sAt(k) + R > rear && sAt(k) - R < front) return false;
    if (v.retreating) return true;
    // where may it still choose a new way? at the first square ahead whose
    // turn it hasn't started yet — or, if its road ends just ahead, at the
    // near edge of the gap, with a U-turn
    for (let k = 0; k < keys.length; k++) {
      if (!pass(k)) return false;
      if (sAt(k) - R - 2 > v.s) return planFrom(v, ends, k, false);
      const nextBroken = k + 1 < keys.length ? !pass(k + 1) : !dest;
      if (nextBroken) return planFrom(v, ends, k, true);
    }
    return false;
  }
  function planFrom(v, ends, k, edgeTurn) {
    const T = v.trip, start = T.keys[k];
    const { dist, prev, prevTunnel } = dijkstra(carGraph, start);
    const sameEnd = e => e && ends.find(x => x.kind === e.kind && x.r === e.r && x.c === e.c && x.dir === e.dir);
    const reach = e => e && dist[e.node] < Infinity && !(edgeTurn && e.node === start && e === sameEnd(T.to));
    let target = [sameEnd(T.to), sameEnd(T.from)].find(reach);
    if (!target) {
      const pool = ends.filter(e => reach(e) && (v.rkind === 'semi' ? e.kind === 'edge' : v.rkind === 'bus' ? busEnd(e) : true));
      if (!pool.length) return false;
      target = pick(pool);
    }
    const path = [target.node], ptun = [];
    while (path[0] !== start) { ptun.unshift(!!prevTunnel[path[0]]); path.unshift(prev[path[0]]); }
    ptun.unshift(false);
    const keys = T.keys.slice(0, k + 1).concat(path.slice(1)), tun = T.tun.slice(0, k + 1).concat(ptun.slice(1));
    const cut = T.pIdx[k];                                        // keep the route driven so far exactly as it was
    const pts = T.pts.slice(0, cut + 1), hidden = T.hidden.slice(0, cut + 1), pIdx = T.pIdx.slice(0, k + 1);
    const ctr = pts[cut];
    if (edgeTurn) {
      // turn round half a square on, just short of the gap
      const nx = T.pts[cut + 1] || ctr, l = Math.hypot(nx.x - ctr.x, nx.y - ctr.y);
      if (l < 1) return false;
      // on a straight, turn short of the end (the half circle stays on the road);
      // coming round a bend, keep the bend's full arm so its curve is kept
      const pv = pts[cut - 1], inBend = pv && Math.abs(((ctr.x - pv.x) * (nx.x - ctr.x) + (ctr.y - pv.y) * (nx.y - ctr.y)) /
                 ((Math.hypot(ctr.x - pv.x, ctr.y - pv.y) || 1) * l)) < 0.01;
      const R = CELL / 2;
      const d = Math.min(l, inBend ? R - 0.4 : R - UTURN_REACH - 1.5);
      pts.push({ x: ctr.x + (nx.x - ctr.x) / l * d, y: ctr.y + (nx.y - ctr.y) / l * d }, { x: ctr.x, y: ctr.y }); hidden.push(false, false);
    }
    const tail = tripPolyline(T.from, path.slice(1).map(rcOf), ptun.slice(1), target);
    for (let i = 1; i < tail.pts.length; i++) { pts.push(tail.pts[i]); hidden.push(tail.hidden[i]); if (i < tail.pts.length - 1) pIdx.push(pts.length - 1); }
    const sm = tripSamples(pts, hidden, CAR_LANE);
    // the new way must still lie ahead of the vehicle
    if (sm.uturns.some(u => u.s0 >= sm.vertexS[cut] - 1 && u.s0 < v.s + 1) || (!edgeTurn && sm.vertexS[cut] - CELL / 2 - 2 <= v.s)) return false;
    v.trip = { from: T.from, to: target, keys, tun, pts, hidden, pIdx };
    v.sm = sm; v.stops = roadStops(sm, v.half); v.stopIdx = 0;
    v.fadeOut = target.kind === 'outlet';
    v.cells = keys.map(key => { const [r, c] = rcOf(key); return [r, c, grid[r][c].kind]; });
    return true;
  }

  /* ── ships ── */
  // Ships come in from a random point where water runs off the map and either
  // sail out at another edge (preferably right across the map) or call at a
  // ⚓ ferry terminal: they berth beside its pier, wait a while, turn and
  // sail out again. They keep to the right on rivers and pass under bridges:
  // each bridge deck is redrawn above the ship layer, clipped to the deck,
  // so a ship slides beneath the road while cars drive over the top.
  const SHIP_SPEED = 20, SHIP_LANE = RIVER_ARM_W * 0.22, SHIP_TURN = 1.6; // turn rate, radians/second
  // Sizes on the same scale as the cars (a car, 13 units, is about 4.5 m):
  //  · boat  ~7 m, ferry ~13 m — keep to the right, may call at a pier
  //  · tow   ~33 m: a tug towing two container barges on a towline, the
  //          barges lashed one behind the other (with room between them to
  //          swing on bends); only passes through, fits any river
  //  · cargo ~30 m × 7 m container ship. Follows train rules: sails down the
  //          middle of each square, and only through "open water" — squares
  //          with water on all eight sides — or a pier, so it never enters
  //          rivers one or two squares wide.
  // `turn` is how fast (radians/second) it can swing round on the spot, and
  // `helm` how fast it can change heading while under way.
  const SHIP_KINDS = {
    boat:  { len: 20, wid: 7,  speed: 1.25, turn: 0.9,  helm: 1.1 },
    ferry: { len: 36, wid: 13, speed: 1,    turn: 0.35, helm: 0.6 },
    tow:   { len: 30, wid: 14, speed: 0.75, barges: 2, tugLen: 16, tugWid: 12, gap: 7, towLine: 14 },
    cargo: { len: 86, wid: 20, speed: 0.7,  turn: 0.2,  helm: 0.35, openWater: true }
  };
  const TRAIL_LIFE = 4;   // seconds a ship's trail takes to fade away
  const HULLS = ['#263238', '#1b5e20', '#8d1c1c', '#0d47a1', '#4e342e'];
  const BOX_COLORS = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#fb8c00', '#8e24aa', '#00897b', '#eceff1'];
  let shipLayer = null, bridgeLayer = null, trailLayer = null, waterGraph = null, shipSpawnIn = 2, trails = [];

  const waterKey = (r, c) => 'W:' + r + ',' + c;
  let deepGraph = null;
  // a square with water on all eight sides (off the map counts as water)
  function isOpenWater(r, c) {
    if (!carriesWater(r, c)) return false;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      if (inGrid(r + dr, c + dc) && !carriesWater(r + dr, c + dc)) return false;
    }
    return true;
  }
  function buildWaterGraph() {
    waterGraph = {}; deepGraph = {};
    // 🏊 the water off a beach is for the swimmers: boats keep out of it where there is any other way
    let bathing; try { bathing = new Set(beachSpots().map(b => waterKey(b.r + b.dr, b.c + b.dc))); } catch (e) { bathing = new Set(); }
    const dockSquares = new Set(shipDocks().map(d => d.node));
    const deepOk = (r, c) => isOpenWater(r, c) || dockSquares.has(waterKey(r, c));
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!carriesWater(r, c)) continue;
      const cell = grid[r][c], k = waterKey(r, c), deep = deepOk(r, c);
      waterGraph[k] = [];
      if (deep) deepGraph[k] = [];
      ['N', 'S', 'E', 'W'].forEach(d => {
        const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1];
        if (!carriesWater(nr, nc)) return;
        if (!(riverConnectsToward(cell, d) && riverConnectsToward(grid[nr][nc], OPPOSITE[d]))) return;
        // small craft would rather keep near a bank than the open-water channel
        waterGraph[k].push({ to: waterKey(nr, nc), weight: bathing.has(waterKey(nr, nc)) ? 9 : isOpenWater(nr, nc) ? 1.25 : 1 });
        if (deep && deepOk(nr, nc)) deepGraph[k].push({ to: waterKey(nr, nc), weight: 1 });
      });
    }
  }
  function shipEdges(openOnly) {
    const out = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!carriesWater(r, c) || (openOnly && !isOpenWater(r, c))) continue;
      offMapSides(r, c).forEach(d => { if (riverConnectsToward(grid[r][c], d)) out.push({ r, c, node: waterKey(r, c), dir: d }); });
    }
    // 🏊 not in and out across the swimmers' water, where there is another way
    let bathing = null; try { bathing = new Set(beachSpots().map(b => waterKey(b.r + b.dr, b.c + b.dc))); } catch (e) { }
    const dry = bathing ? out.filter(e => !bathing.has(e.node)) : out;
    return dry.length ? dry : out;
  }
  // Every pier: the water square beside a ferry terminal, and the berth where
  // a ship lies alongside the end of the pier (same geometry as drawFerryDocks).
  function shipDocks() {
    const out = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (grid[r][c].kind !== 'river') continue;
      const on = riverNeighbors(r, c); extendWaterToGridEdges(r, c, on);
      const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
      ['N', 'S', 'E', 'W'].forEach(dir => {
        const nr = r + DIRVEC[dir][0], nc = c + DIRVEC[dir][1];
        if (!inGrid(nr, nc) || !isFerryTerminal(grid[nr][nc])) return;
        const along = t => ({ N: [cx, y0 + t], S: [cx, y0 + CELL - t], W: [x0 + t, cy], E: [x0 + CELL - t, cy] })[dir];
        let bank = CELL / 2;
        for (let t = 0; t <= CELL; t++) { const [px, py] = along(t); if (riverWaterAt(r, c, on, px, py)) { bank = t; break; } }
        const depth = Math.min(CELL - 4, Math.max(CELL * 0.3, bank + CELL * 0.22));
        // how far out from the terminal's edge open water reaches (for swaying in)
        const or = r - DIRVEC[dir][0], oc = c - DIRVEC[dir][1];
        const farWater = carriesWater(or, oc) || !inGrid(or, oc) ? CELL * 1.6 : CELL - bank;
        out.push({ r, c, node: waterKey(r, c), dir, key: r + ',' + c + dir, depth, along, farWater });
      });
    }
    return out;
  }
  // Where a ship lies, parallel to the pier, before swaying in sideways: as
  // far out as about its own width (plus a little), but never past the far bank.
  function offBerthPoint(dock, kind, berth) {
    const K = SHIP_KINDS[kind], [dr, dc] = DIRVEC[dock.dir];
    const along = Math.min(CELL - K.wid / 2 - 1, dock.depth + K.wid / 2 + 1.5);       // berth's distance from the terminal edge
    const room = dock.farWater - (along + K.wid / 2) - 1;
    const sway = Math.max(3, Math.min(K.wid * 0.8 + 6, room));
    return { x: berth.x - dc * sway, y: berth.y - dr * sway };
  }
  function berthPoint(dock, kind) {
    const [x, y] = dock.along(Math.min(CELL - SHIP_KINDS[kind].wid / 2 - 1, dock.depth + SHIP_KINDS[kind].wid / 2 + 1.5));
    return { x, y };
  }
  // a point beyond the map edge — `extra` further out for long ships, so they appear whole
  const outerWaterPt = (e, extra = 0) => { const p = cellCenter(e.r, e.c), [dr, dc] = DIRVEC[e.dir]; return { x: p.x + dc * (CELL + extra), y: p.y + dr * (CELL + extra) }; };
  function waterPath(fromNode, toNode, graph) {
    const { dist, prev } = dijkstra(graph, fromNode);
    if (!(dist[toNode] < Infinity)) return null;
    const keys = [toNode];
    while (keys[0] !== fromNode) keys.unshift(prev[keys[0]]);
    return keys;
  }
  function graphWithout(graph, node) { // the same graph with one square closed
    const g = {};
    Object.keys(graph).forEach(k => { if (k !== node) g[k] = graph[k].filter(e => e.to !== node); });
    return g;
  }
  // a far-away exit, so most ships sail right across the map
  function farExit(fromNode, exclude, graph, openOnly) {
    const { dist } = dijkstra(graph, fromNode);
    const opts = shipEdges(openOnly).filter(e => dist[e.node] < Infinity && !(exclude && e.node === exclude.node && e.dir === exclude.dir));
    if (!opts.length) return null;
    opts.sort((a, b) => dist[b.node] - dist[a.node]);
    return pick(opts.slice(0, Math.max(1, Math.ceil(opts.length / 3))));
  }
  // Port side to the pier: the heading that puts the pier on the ship's left,
  // and the squares just "behind" and "ahead" of the pier along that heading.
  function dockHeading(dock) {
    const [dr, dc] = DIRVEC[dock.dir];          // from the water square towards the terminal
    const hx = -dr, hy = dc;                     // rotate a quarter turn: pier ends up on the left
    return { hx, hy, angle: Math.atan2(hy, hx),
             behind: waterKey(dock.r - hy, dock.c - hx), ahead: waterKey(dock.r + hy, dock.c + hx) };
  }

  // Ship drawings, each pointing along +x and centred on 0,0. Returns the
  // chain of parts, front first: [[length, width, element, gap before], …]
  const hullPath = (L, W, bow) => `M${-L / 2} ${-W / 2 + 1}Q${-L / 2} ${-W / 2} ${-L / 2 + 1} ${-W / 2}L${L / 2 - bow} ${-W / 2}Q${L / 2} ${-W / 2} ${L / 2} 0Q${L / 2} ${W / 2} ${L / 2 - bow} ${W / 2}L${-L / 2 + 1} ${W / 2}Q${-L / 2} ${W / 2} ${-L / 2} ${W / 2 - 1}Z`;
  const hullShadow = d => svgEl('path', { d, fill: 'rgba(0,0,0,0.25)', transform: 'translate(1.2 1.4)' });
  function drawBoat() {
    const L = SHIP_KINDS.boat.len, W = SHIP_KINDS.boat.wid, g = svgEl('g', {}), d = hullPath(L, W, W * 0.9);
    g.appendChild(hullShadow(d));
    g.appendChild(svgEl('path', { d, fill: pick(['#e53935', '#fb8c00', '#fdd835', '#43a047', '#f5f5f5', '#1e88e5']), stroke: 'rgba(0,0,0,0.45)', 'stroke-width': 0.6 }));
    g.appendChild(svgEl('path', { d: hullPath(L - 3, W - 2.4, W * 0.7), fill: 'rgba(255,255,255,0.22)', transform: 'translate(-0.6 0)' })); // deck
    g.appendChild(svgEl('rect', { x: -L / 2 + 4, y: -W / 2 + 1.3, width: 6, height: W - 2.6, rx: 1.2, fill: '#fafafa', stroke: 'rgba(0,0,0,0.3)', 'stroke-width': 0.4 })); // cabin
    g.appendChild(svgEl('rect', { x: -L / 2 + 8.6, y: -W / 2 + 1.7, width: 1.1, height: W - 3.4, fill: '#90caf9' }));   // windscreen
    g.appendChild(svgEl('rect', { x: -L / 2 + 0.2, y: -1.2, width: 1.6, height: 2.4, rx: 0.5, fill: '#37474f' }));      // outboard
    return [[L, W, g]];
  }
  function drawFerry() {
    const L = SHIP_KINDS.ferry.len, W = SHIP_KINDS.ferry.wid, g = svgEl('g', {}), d = hullPath(L, W, W * 0.75);
    g.appendChild(hullShadow(d));
    g.appendChild(svgEl('path', { d, fill: '#fafafa', stroke: '#1565c0', 'stroke-width': 1.3 }));
    g.appendChild(svgEl('rect', { x: -L / 2 + 3, y: -W / 2 + 2, width: L - 12, height: W - 4, rx: 2, fill: '#e3f2fd', stroke: 'rgba(0,0,0,0.2)', 'stroke-width': 0.5 })); // passenger deck
    for (let x = -L / 2 + 4.5; x < L / 2 - 10; x += 2.6)                                                                    // window rows
      [-1, 1].forEach(sd => g.appendChild(svgEl('rect', { x, y: sd * (W / 2 - 3) - 0.6, width: 1.6, height: 1.2, rx: 0.3, fill: '#1565c0' })));
    g.appendChild(svgEl('rect', { x: L / 2 - 11, y: -W / 2 + 3, width: 3.4, height: W - 6, rx: 1, fill: '#fafafa', stroke: '#1565c0', 'stroke-width': 0.5 })); // wheelhouse
    g.appendChild(svgEl('rect', { x: L / 2 - 8.6, y: -W / 2 + 3.6, width: 0.9, height: W - 7.2, fill: '#90caf9' }));
    [-1, 1].forEach(sd => g.appendChild(svgEl('circle', { cx: -L / 2 + 8, cy: sd * 2.4, r: 1.6, fill: '#e53935', stroke: '#212121', 'stroke-width': 0.5 }))); // funnels
    return [[L, W, g]];
  }
  function drawBarge(front, hull, shortLoad) {
    const L = SHIP_KINDS.tow.len, W = SHIP_KINDS.tow.wid, g = svgEl('g', {});
    const d = front ? hullPath(L, W, 6) : `M${-L / 2} ${-W / 2}L${L / 2} ${-W / 2}L${L / 2} ${W / 2}L${-L / 2} ${W / 2}Z`;
    g.appendChild(hullShadow(d));
    g.appendChild(svgEl('path', { d, fill: hull, stroke: 'rgba(0,0,0,0.5)', 'stroke-width': 0.6 }));
    g.appendChild(svgEl('rect', { x: -L / 2 + 1.2, y: -W / 2 + 1.2, width: L - (front ? 6.5 : 2.4), height: W - 2.4, fill: '#55595e' })); // hold
    const cols = [];
    for (let x = -L / 2 + 1.8; x < L / 2 - (front ? 6.5 : 2); x += 6.2) cols.push(x);
    if (shortLoad) cols.pop();                                       // second barge: front pair of boxes left off, the hold shows there
    for (const x of cols)                                                                                                  // two rows of containers
      [-1, 1].forEach(sd => g.appendChild(svgEl('rect', { x, y: sd > 0 ? 0.3 : -W / 2 + 1.8, width: 5.8, height: W / 2 - 2.1, rx: 0.3, fill: pick(BOX_COLORS), stroke: 'rgba(0,0,0,0.3)', 'stroke-width': 0.35 })));
    return g;
  }
  function drawTug(hull) {
    const K = SHIP_KINDS.tow, L = K.tugLen, W = K.tugWid, g = svgEl('g', {});
    // a towing tug: pointed bow (+x) with a fender, wheelhouse forward, and an
    // open after deck with the towing bitt the line is made fast to
    const d = hullPath(L, W, 6);
    g.appendChild(hullShadow(d));
    g.appendChild(svgEl('path', { d, fill: hull, stroke: 'rgba(0,0,0,0.5)', 'stroke-width': 0.6 }));
    g.appendChild(svgEl('path', { d: `M${L / 2 - 4.2} ${-W / 2 + 1.6}Q${L / 2 + 0.4} 0 ${L / 2 - 4.2} ${W / 2 - 1.6}`, fill: 'none', stroke: '#111', 'stroke-width': 1.4, 'stroke-linecap': 'round' })); // bow fender
    g.appendChild(svgEl('rect', { x: -L / 2 + 1.2, y: -W / 2 + 1.2, width: 6.4, height: W - 2.4, rx: 1, fill: 'rgba(0,0,0,0.18)' }));           // after deck
    g.appendChild(svgEl('rect', { x: -1.2, y: -W / 2 + 2, width: 7, height: W - 4, rx: 1.2, fill: '#fafafa', stroke: 'rgba(0,0,0,0.3)', 'stroke-width': 0.5 })); // wheelhouse
    g.appendChild(svgEl('rect', { x: 4.6, y: -W / 2 + 2.8, width: 1, height: W - 5.6, fill: '#90caf9' }));                                   // windows, looking ahead
    g.appendChild(svgEl('circle', { cx: -2.6, cy: 0, r: 1.2, fill: '#212121' }));                                                             // stack
    g.appendChild(svgEl('rect', { x: -L / 2 + 2.2, y: -1.6, width: 1.6, height: 3.2, rx: 0.4, fill: '#ffb300', stroke: '#5d4037', 'stroke-width': 0.4 })); // towing bitt
    return g;
  }
  function drawCargoShip() {
    const L = SHIP_KINDS.cargo.len, W = SHIP_KINDS.cargo.wid, g = svgEl('g', {}), d = hullPath(L, W, W * 1.1);
    g.appendChild(hullShadow(d));
    g.appendChild(svgEl('path', { d, fill: pick(HULLS), stroke: 'rgba(0,0,0,0.5)', 'stroke-width': 0.8 }));
    g.appendChild(svgEl('path', { d: hullPath(L - 3, W - 3, W * 0.95), fill: '#55595e', transform: 'translate(-0.5 0)' }));  // deck
    for (let x = -L / 2 + 15; x < L / 2 - 16; x += 6.4)                                                                    // three rows of containers
      [-1, 0, 1].forEach(row => g.appendChild(svgEl('rect', { x, y: row * 5.4 - 2.5, width: 6, height: 5, rx: 0.3, fill: pick(BOX_COLORS), stroke: 'rgba(0,0,0,0.3)', 'stroke-width': 0.35 })));
    g.appendChild(svgEl('rect', { x: -L / 2 + 3, y: -W / 2 + 2.5, width: 10, height: W - 5, rx: 1.2, fill: '#fafafa', stroke: 'rgba(0,0,0,0.35)', 'stroke-width': 0.5 })); // bridge
    g.appendChild(svgEl('rect', { x: -L / 2 + 11.2, y: -W / 2 + 3.4, width: 1.2, height: W - 6.8, fill: '#90caf9' }));      // bridge windows
    g.appendChild(svgEl('rect', { x: -L / 2 + 4.5, y: -2, width: 3.4, height: 4, rx: 0.8, fill: '#e53935', stroke: '#212121', 'stroke-width': 0.4 })); // funnel
    g.appendChild(svgEl('circle', { cx: L / 2 - 9, cy: 0, r: 1.1, fill: '#37474f' }));                                     // forecastle bollard
    return [[L, W, g]];
  }
  function makeShipParts(kind) {
    if (kind === 'boat') return drawBoat();
    if (kind === 'ferry') return drawFerry();
    if (kind === 'cargo') return drawCargoShip();
    // the tug leads; the barges follow on the towline, lashed nose to tail
    const K = SHIP_KINDS.tow, hull = pick(HULLS), parts = [[K.tugLen, K.tugWid, drawTug(pick(HULLS)), 0]];
    for (let i = 0; i < K.barges; i++) parts.push([K.len, K.wid, drawBarge(i === 0, hull, i === 1), i ? K.gap : K.towLine]);
    return parts;
  }

  // Bridge decks redrawn above the ships, each clipped to its own deck.
  function buildBridgeOverlay() {
    if (!bridgeLayer) return;
    bridgeLayer.innerHTML = '';
    const defs = Element.prototype.querySelector.call(layerHost(), '#carDefs');
    defs.querySelectorAll('[data-bclip]').forEach(n => n.remove());
    if (footLayer) footLayer.innerHTML = '';
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const cell = grid[r][c];
      if (isOverpass(cell) && !overpassJoin(r, c)) {
        if (!footLayer) continue;
        const cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
        const g = svgEl('g', cell.special === 'overpass-v' ? { transform: `rotate(90 ${cx} ${cy})` } : {});
        drawOverpassDeck(g, r, c, false);
        footLayer.appendChild(g);
        continue;
      }
      if (cell.kind === 'special' && /^foot(highway|road|water|rail)-/.test(cell.special || '')) {
        // a footbridge deck, lifted above everything that passes beneath it
        if (!footLayer) continue;
        const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
        const g = svgEl('g', cell.special.endsWith('-v') ? { transform: `rotate(90 ${cx} ${cy})` } : {});
        drawFootDeck(g, x0, cy, false, footDeckW(cell.special));
        footLayer.appendChild(g);
        continue;
      }
      if (!isWaterBridge(cell)) continue;
      const x0 = c * CELL, y0 = r * CELL, cx = x0 + CELL / 2, cy = y0 + CELL / 2;
      const half = cell.special.indexOf('rail') === 0 ? (BALLAST_W + 6) / 2 + 1.6 : (ARM_W + SIDEWALK_EXTRA * 2) / 2;
      const across = cell.special.endsWith('-h'); // deck runs E-W
      const id = 'bclip-' + r + '-' + c;
      const clip = svgEl('clipPath', { id, 'data-bclip': '1' });
      clip.appendChild(svgEl('rect', across ? { x: x0, y: cy - half, width: CELL, height: half * 2 } : { x: cx - half, y: y0, width: half * 2, height: CELL }));
      defs.appendChild(clip);
      const g = svgEl('g', { 'clip-path': `url(#${id})` });
      g.appendChild(cellRoadArt(r, c).cloneNode(true));
      bridgeLayer.appendChild(g);
    }
  }

  function makeShip(kind, sm, cells, extra) {
    const units = chain(makeShipParts(kind));
    const el = svgEl('g', {});
    let rope = null;
    if (kind === 'tow') { rope = svgEl('path', { fill: 'none', stroke: '#4e3b2a', 'stroke-width': 0.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); el.appendChild(rope); }
    units.slice().reverse().forEach(u => el.appendChild(u.el));
    shipLayer.appendChild(el);
    const last = units[units.length - 1], total = units[0].len / 2 + last.back + last.len / 2;
    const v = Object.assign({
      type: 'ship', domain: 'water', kind, units, sm, el, s: 0, waited: 0,
      speed: SHIP_SPEED * SHIP_KINDS[kind].speed * (0.9 + Math.random() * 0.2),
      half: units[0].len / 2, wid: Math.max(...units.map(u => u.wid)), length: last.back + last.len / 2, cells, pos: sm[0], rope,
      ...inertiaFor(total, true), vel: SHIP_SPEED * SHIP_KINDS[kind].speed,
      angle: Math.atan2(sm[0].hy, sm[0].hx), docked: 0, leg: 'out', trailFrom: null,
      bodies() {
        const b = this.units.filter(u => u.solid).map(u => ({ x: u.x, y: u.y, hx: u.hx, hy: u.hy, half: u.len / 2, wid: u.wid }));
        // a tow's towline counts too: nobody cuts in between the tug and its barges
        if (this.rope && this.ropeEnds) {
          const [a, c] = this.ropeEnds, l = Math.hypot(c.x - a.x, c.y - a.y) || 1;
          b.push({ x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, hx: (a.x - c.x) / l, hy: (a.y - c.y) / l, half: l / 2, wid: 3 });
        }
        return b;
      }
    }, extra || {});
    vehicles.push(v);
    return v;
  }
  const shipTotalLen = kind => { const K = SHIP_KINDS[kind];
    return kind === 'tow' ? K.tugLen + K.towLine + K.len * K.barges + K.gap * (K.barges - 1) : K.len; };
  const cellsOf = keys => keys.map(k => { const [r, c] = rcOf(k.slice(2)); return [r, c, grid[r][c].kind]; });

  // the water a new ship comes in over — off the map and into the first square — must be empty
  function spawnClear(sm, kind) {
    const K = SHIP_KINDS[kind], len = shipTotalLen(kind) + CELL;
    for (let d = 0; d <= len; d += 6) { const q = sampleAt(sm, d); if (tooClose(q.x, q.y, Math.max(K.wid || 0, 14) / 2 + 16, 'water')) return false; }
    return true;
  }
  function spawnShip(forceKind) {   // forceKind: optional, for trying out one kind
    const allEdges = shipEdges(false);
    if (!allEdges.length) return;
    const maxShips = Math.min(5, Math.max(1, Math.floor(allEdges.length / 2)));
    if (vehicles.filter(v => v.type === 'ship').length >= maxShips) return;
    const openEdges = shipEdges(true);
    let kind = forceKind || pick(['tow', 'tow', 'cargo', 'cargo', 'ferry', 'ferry', 'boat', 'boat']);
    if (kind === 'cargo' && !openEdges.length) { if (forceKind) return; kind = pick(['tow', 'ferry', 'boat']); }
    const K = SHIP_KINDS[kind], open = !!K.openWater;
    const graph = open ? deepGraph : waterGraph, edges = open ? openEdges : allEdges;
    const lane = open ? 0 : SHIP_LANE;            // cargo ships keep to the middle of the square
    const from = pick(edges);
    const first = cellCenter(from.r, from.c);
    if (tooClose(first.x, first.y, CELL + K.len / 2, 'water')) return;
    const start = outerWaterPt(from, shipTotalLen(kind));
    const centres = keys => keys.map(k => { const [r, c] = rcOf(k.slice(2)); return cellCenter(r, c); });

    // a pier call (not for tows): approach from the square behind the pier, so
    // the ship arrives heading along it with the pier on its port side
    if (kind !== 'tow' && Math.random() < 0.45) {
      const busy = new Set(vehicles.filter(v => v.type === 'ship' && v.dock && v.leg !== 'out').map(v => v.dock.key));
      const plans = shipDocks().filter(d => !busy.has(d.key) && graph[d.node]).map(dock => {
        const h = dockHeading(dock);
        const viaBehind = graph[h.behind] ? waterPath(from.node, h.behind, graphWithout(graph, dock.node)) : null;
        if (viaBehind) return { dock, keys: viaBehind.concat([dock.node]) };
        // otherwise come in from open water and swing round on the spot to lie
        // port side to (a cargo ship can only ever do this: the squares along
        // the bank beside a pier are too close to land for it)
        const direct = waterPath(from.node, dock.node, graph);
        return direct ? { dock, keys: direct } : null;
      }).filter(Boolean);
      if (plans.length) {
        const { dock, keys } = pick(plans);
        const pts = [start].concat(centres(keys));
        const berth = berthPoint(dock, kind), off = offBerthPoint(dock, kind, berth);
        pts[pts.length - 1] = off;
        const sm = tripSamples(pts, pts.map(() => false), lane, { end: true });
        if (!spawnClear(sm, kind)) return;
        makeShip(kind, sm, cellsOf(keys), { leg: 'toDock', dock, berth, offBerth: off, berthAngle: dockHeading(dock).angle, lane, open });
        return;
      }
    }
    const to = farExit(from.node, from, graph, open);
    if (!to) return;
    const keys = waterPath(from.node, to.node, graph);
    const pts = [start].concat(centres(keys), [outerWaterPt(to)]);
    const sm = tripSamples(pts, pts.map(() => false), lane);
    if (!spawnClear(sm, kind)) return;
    makeShip(kind, sm, cellsOf(keys), { lane, open });
  }

  // After the stay at the pier: plot a course to a far exit and cast off.
  function departShip(v) {
    const graph = v.open ? deepGraph : waterGraph, h = dockHeading(v.dock);
    // prefer an exit reached by carrying straight on (no turning round)
    let to = graph[h.ahead] ? farExit(v.dock.node, null, graphWithout(graph, h.behind), v.open) : null;
    let keys = to ? waterPath(v.dock.node, to.node, graphWithout(graph, h.behind)) : null;
    if (!keys) { to = farExit(v.dock.node, null, graph, v.open); keys = to ? waterPath(v.dock.node, to.node, graph) : null; }
    if (!keys) { removeVehicle(v); return; }
    const pts = [v.offBerth].concat(keys.slice(1).map(k => { const [r, c] = rcOf(k.slice(2)); return cellCenter(r, c); }), [outerWaterPt(to)]);
    v.sm = tripSamples(pts, pts.map(() => false), v.lane, { start: true });
    v.s = 0; v.leg = 'out'; v.casting = true; v.cells = cellsOf(keys); v.override = null; v.side = 0; v.sideWant = 0; v.yawOff = 0; v.yawRate = 0;
  }

  // Ships keep their distance: a following gap of 12 units plus a quarter of
  // their own length, and they start braking early enough to hold it with
  // their weak brakes. Passing ships keep a little extra room abeam.
  const SHIP_SIDE_ROOM = 4;
  const shipMinGap = v => 18 + 0.35 * shipTotalLen(v.kind);
  // Probes the course ahead — shifted sideways the way this ship is steering
  // (see shipOffsetAt) — for any other ship. `want` tries out another offset.
  function otherShipPoints(v) {
    const pts = [];
    vehicles.forEach(o => { if (o !== v && o.domain === 'water') o.bodies().forEach(b => bodyPoints(b).forEach(q => pts.push([q[0], q[1], b.wid, o]))); });
    return pts;
  }
  const shipReach = v => shipMinGap(v) + v.vel * v.vel / (2 * v.brake) + 20;
  function shipGapAhead(v, want, pts, from = 0, reach = shipReach(v), extra = 0) {
    pts = pts || otherShipPoints(v);
    if (!pts.length) return null;
    for (let d = from; d <= reach; d += 2) {
      const q = shipPoint(v, v.s + v.half + d, shipOffsetAt(v, v.half + d, want));
      for (const [px, py, bw, o] of pts) if (Math.hypot(px - q.x, py - q.y) < v.wid / 2 + bw / 2 - 0.6 + SHIP_SIDE_ROOM + extra) return { gap: d, veh: o };
    }
    return null;
  }

  /* ── giving way ──
     A ship can stand off its course to one side (v.side, + = starboard, the
     right). It changes only as it goes ahead — about one unit sideways for
     every three forward, so it shows as a steady sheer — or, when it's at a
     standstill, slowly, as if on its bow thrusters. It steers off when:
       · a ship is coming the other way on its course (both turn to starboard,
         as the rules of the road say, so they pass port to port);
       · it's closing on a ship that is stopped or much slower;
       · it has been held up for a couple of seconds (a jam).
     It picks the nearest offset that is clear of other ships and has water
     under the whole hull (starboard first), and goes back to its course once
     the other ship is past. */
  const SHEER_SLOPE = 3, SHEER_CRAB = 0.8, SHIP_PAD = 1.5, MAX_SIDE = 50;   // (the water under the hull is what really limits it)
  function shipOffsetAt(v, d, want) {
    const w = want === undefined ? (v.sideWant || 0) : want, cur = v.side || 0, dl = w - cur;
    return cur + Math.sign(dl) * Math.min(Math.abs(dl), Math.max(0, d) / SHEER_SLOPE);
  }
  function shipPoint(v, s, off) {
    const q = sampleAt(v.sm, s);
    return { x: q.x - q.hy * off, y: q.y + q.hx * off, hx: q.hx, hy: q.hy };
  }
  // is this point open water a hull can be over (not bank, not a pier)?
  let waterOn = {}, pierBoxes = [];
  function shipWaterInfo() {
    waterOn = {}; pierBoxes = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c].kind === 'river') {
      const on = riverNeighbors(r, c); extendWaterToGridEdges(r, c, on); waterOn[r + ',' + c] = on;
    }
    shipDocks().forEach(d => {
      const [x1, y1] = d.along(0), [x2, y2] = d.along(d.depth + 2), [dr, dc] = DIRVEC[d.dir];
      const w = 8;   // half the pier's width, with a little room
      pierBoxes.push({ x0: Math.min(x1, x2) - (dr ? w : 0), x1: Math.max(x1, x2) + (dr ? w : 0), y0: Math.min(y1, y2) - (dc ? w : 0), y1: Math.max(y1, y2) + (dc ? w : 0) });
    });
  }
  // the water as it is drawn (the bends' quarter rings, wide water's full corners): for the driver's own boat
  function waterDrawnAt(x, y) {
    const r = Math.floor(y / CELL), c = Math.floor(x / CELL);
    if (!inGrid(r, c)) return false;
    const n = grid[r][c];
    if (n.kind === 'river') { const on = riverNeighbors(r, c); extendWaterToGridEdges(r, c, on); return riverWaterAt(r, c, on, x, y); }
    if (!isWaterBridge(n)) return false;
    const deckH = /-h$/.test(n.special || ''), cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
    const wide = deckH ? (carriesWater(r, c - 1) && carriesWater(r, c + 1)) : (carriesWater(r - 1, c) && carriesWater(r + 1, c));
    return wide || (deckH ? Math.abs(x - cx) : Math.abs(y - cy)) <= RIVER_ARM_W / 2;
  }
  function navigable(x, y) {
    const r = Math.floor(y / CELL), c = Math.floor(x / CELL);
    if (!inGrid(r, c)) return true;                       // off the map: where ships come and go
    if (pierBoxes.some(b => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1)) return false;
    const n = grid[r][c];
    if (n.kind === 'river') return riverWaterAt(r, c, waterOn[r + ',' + c] || {}, x, y);
    if (!isWaterBridge(n)) return false;
    // under a bridge: the river's strip across the deck, or all of it over wide water
    const deckH = /-h$/.test(n.special || ''), cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
    const wide = deckH ? (carriesWater(r, c - 1) && carriesWater(r, c + 1)) : (carriesWater(r - 1, c) && carriesWater(r + 1, c));
    return wide || (deckH ? Math.abs(x - cx) : Math.abs(y - cy)) <= RIVER_ARM_W / 2;
  }
  // water under the whole hull all along the way to offset `want`?
  function roomFor(v, want) {
    const span = v.half + SHEER_SLOPE * Math.abs(want - (v.side || 0)) + 24, edge = v.wid / 2 + SHIP_PAD + 0.12 * v.half;   // (+ the swing of an angled hull)
    for (let d = -v.length; d <= span; d += 3) {
      const p = shipPoint(v, v.s + d, d < 0 ? (v.side || 0) : shipOffsetAt(v, d, want));
      if (!navigable(p.x - p.hy * edge, p.y + p.hx * edge) || !navigable(p.x + p.hy * edge, p.y - p.hx * edge)) return false;
    }
    return true;
  }
  function planDodge(v, total) {
    v.planIn = (v.planIn || 0) - 1;
    if (v.planIn > 0) return;
    v.planIn = 6;                                           // re-plan about ten times a second
    const cur = v.sideWant || 0;
    // nearly at the pier: back onto the course for the berthing
    if (v.leg === 'toDock' && total - v.s < 2 * shipTotalLen(v.kind) + 20) { v.sideWant = 0; return; }
    // plan with room to spare: a hull angled into its sheer swings its stern out a little
    const pts = otherShipPoints(v), reach = shipReach(v) + 25, spare = 5 + 0.15 * shipTotalLen(v.kind);
    const g = shipGapAhead(v, cur, pts, 0, reach);
    if (g) {
      const o = g.veh, oncoming = v.pos.hx * o.pos.hx + v.pos.hy * o.pos.hy < -0.3;
      const slow = o.vel < 0.5 || o.vel < v.speed * 0.5 || !!o.docked || ['aligning', 'swayIn', 'swayOut', 'docked'].includes(o.leg);
      if (!(oncoming || slow || v.waited > 2)) return;     // just following someone: keep station behind it
      const cands = [];
      for (let off = -MAX_SIDE; off <= MAX_SIDE; off += 2.5) if (Math.abs(off - cur) > 0.1) cands.push(off);
      const sideNow = v.side || 0;
      cands.sort((a, b) => (Math.abs(a - sideNow) + (a < sideNow ? 6 : 0)) - (Math.abs(b - sideNow) + (b < sideNow ? 6 : 0)));
      // stopped and jammed: it can step straight across on its thrusters first,
      // so try each offset as if already there (it won't go ahead till it is)
      const jammed = v.vel < 0.5 && v.waited > 1.5, sv = v.side;
      const tryOff = off => {
        if (jammed) v.side = off;
        // (jammed: a tight squeeze past is fine — the hull isn't swinging into a sheer)
        const ok = roomFor(v, off), h = ok ? shipGapAhead(v, off, pts, jammed ? -v.half - v.length : 0, reach, jammed ? 1 : spare) : null;
        v.side = sv;
        return { ok, h };
      };
      let best = null, bestGap = g.gap;
      for (const off of cands) {
        const { ok, h } = tryOff(off);
        if (!ok) continue;
        if (!h) { best = off; break; }
        if (v.waited > 2 && h.gap > bestGap + 6) { bestGap = h.gap; best = off; }   // jammed: anything that opens the way
      }
      if (best !== null) v.sideWant = best;
      return;
    }
    // clear ahead: drift back to the course once nothing is alongside or ahead of it
    if (cur !== 0) {
      const sv = v.side; v.side = 0;                      // try the course itself, alongside the whole hull and ahead
      const clear = !shipGapAhead(v, 0, pts, -v.half - v.length - 4, reach, spare);
      v.side = sv;
      if (clear) v.sideWant = 0;
    }
  }
  // How close this ship's hull is to any other ship (negative = touching).
  // Hulls are treated as capsules round each unit's centre line.
  function shipClearance(v) {
    let best = Infinity;
    const others = otherShipPoints(v);
    if (!others.length) return best;
    v.units.forEach(u => {
      if (!u.solid) return;
      const L = Math.max(0, u.len / 2 - u.wid / 2);
      others.forEach(([px, py, bw]) => {
        const dx = px - u.x, dy = py - u.y, t = Math.max(-L, Math.min(L, dx * u.hx + dy * u.hy));
        best = Math.min(best, Math.hypot(dx - u.hx * t, dy - u.hy * t) - u.wid / 2 - bw / 2);
      });
    });
    return best;
  }
  // move the actual offset towards the wanted one
  function steerSide(v, dt, moved) {
    const want = v.sideWant || 0, cur = v.side || 0, dl = want - cur;
    const step = moved / SHEER_SLOPE + (v.vel < 0.5 ? SHEER_CRAB * dt : 0);
    const nx = cur + Math.sign(dl) * Math.min(Math.abs(dl), step);
    // the hull swings a little towards the side it's sheering to
    const yaw = moved > 0.01 ? 0.6 * Math.atan2(nx - cur, moved) : 0;
    v.yawOff = (v.yawOff || 0) + (yaw - (v.yawOff || 0)) * Math.min(1, dt * 4);
    v.side = nx;
  }
  // how much of the course ahead bends away (0 = straight … 1 = a right angle or more)
  function bendAhead(v) {
    const a = sampleAt(v.sm, v.s), b = sampleAt(v.sm, v.s + v.half * 2 + 30);
    return Math.min(1, Math.abs(Math.atan2(a.hx * b.hy - a.hy * b.hx, a.hx * b.hx + a.hy * b.hy)) / (Math.PI / 2));
  }

  const angleDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  function stepShip(v, dt) {
    const total = v.sm[v.sm.length - 1].s;
    // Berthing, port side to:
    //  toDock   — on the approach; from 1.5 ship lengths out it yaws round to
    //             line its port side up with the pier as it slows
    //  aligning — stopped abreast of the berth but not quite lined up: finish the yaw
    //  swayIn   — lined up: slide sideways onto the berth
    //  docked   — lying at the pier
    //  swayOut  — slide sideways back off the berth, then cast off
    if (v.leg === 'aligning') {
      const before = { s: v.s, side: v.side || 0, angle: v.angle, yawOff: v.yawOff || 0, leg: v.leg, clear: shipClearance(v) };
      yawToward(v, v.berthAngle, SHIP_KINDS[v.kind].turn, dt);
      if (yawSettled(v, v.berthAngle)) { v.angle = v.berthAngle; v.yawRate = 0; v.leg = 'swayIn'; v.swayT = 0; }
      shipGuardedPlace(v, dt, false, true, before);
      return;
    }
    if (v.leg === 'swayIn' || v.leg === 'swayOut') {
      const a = v.leg === 'swayIn' ? v.offBerth : v.berth, b = v.leg === 'swayIn' ? v.berth : v.offBerth;
      const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      // sway speed: a gentle push that eases in and out (smaller ships move a bit quicker)
      const top = 24 / Math.sqrt(shipTotalLen(v.kind));   // boat ≈5.4, ferry 4, cargo ≈2.6 units/s at most
      v.swayT = Math.min(1, v.swayT + Math.max(0.25, top * Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, v.swayT)))) * dt / dist);
      v.override = { x: a.x + (b.x - a.x) * v.swayT, y: a.y + (b.y - a.y) * v.swayT }; v.yawRate = 0;
      if (v.swayT >= 1) {
        if (v.leg === 'swayIn') { v.leg = 'docked'; v.docked = 4 + Math.random() * 5; v.override = { x: v.berth.x, y: v.berth.y }; }
        else departShip(v);
      }
      placeShip(v, dt, false, true);
      return;
    }
    if (v.docked > 0) {                                   // lying at the pier
      v.docked -= dt;
      if (v.docked <= 0) { v.leg = 'swayOut'; v.swayT = 0; }
      placeShip(v, dt, false, true);
      return;
    }
    let desired = v.speed, mustMeet = false;
    const before = { s: v.s, side: v.side || 0, angle: v.angle, yawOff: v.yawOff || 0, leg: v.leg, clear: shipClearance(v) };
    const want = Math.atan2(sampleAt(v.sm, v.s + 6).hy, sampleAt(v.sm, v.s + 6).hx);
    // casting off: swing round to the new heading before getting under way
    if (v.casting) { if (Math.abs(angleDiff(v.angle, want)) > 0.45) desired = 0; else v.casting = false; }
    // coming in to the pier: slow down early enough to stop alongside it
    // (gently: about a third of full braking, so it glides in alongside)
    if (v.leg === 'toDock') desired = Math.min(desired, Math.max(1.5, Math.sqrt(2 * v.brake * 0.35 * Math.max(0, total - v.s))));
    // ease off before a bend: down to about half speed for a right-angle turn
    desired *= 1 - 0.45 * bendAhead(v);
    // the final approach: from 1.5 ship lengths out, yaw round so the port
    // side comes to face the pier (at the ship's helm rate)
    const yawing = v.leg === 'toDock' && total - v.s <= 1.5 * shipTotalLen(v.kind);
    if (yawing) yawToward(v, v.berthAngle, SHIP_KINDS[v.kind].helm, dt);
    // otherwise hold back while the hull is still swinging round to its course,
    // so it never slides along sideways (one-piece ships; tows follow the course)
    if (v.units.length === 1 && !v.casting && !yawing) {
      const p = sampleAt(v.sm, v.s), lag = Math.abs(angleDiff(v.angle, Math.atan2(p.hy, p.hx) + (v.yawOff || 0)));
      desired *= Math.max(0.12, 1 - lag / (Math.PI / 4));
    }
    // give way: stand off to one side of the course if a ship is in the way
    if ((!v.casting || v.waited > 2) && !yawing) planDodge(v, total); else if (yawing) v.sideWant = 0;
    // the ship ahead: brake (gently) to hold the following gap; match its speed if it's going our way
    const g = shipGapAhead(v), squeeze = v.waited >= GIVE_UP_AFTER, minGap = shipMinGap(v);
    if (g && !squeeze) {
      const sameWay = v.pos.hx * g.veh.pos.hx + v.pos.hy * g.veh.pos.hy > 0.7;
      desired = Math.min(desired, (sameWay ? g.veh.vel : 0) + Math.sqrt(2 * v.brake * Math.max(0, g.gap - minGap - 2))); // 2 units in hand
    }
    applyInertia(v, desired, dt, v.casting);
    let target = v.s + v.vel * dt;
    if (g && !squeeze) target = Math.min(target, v.s + Math.max(0, g.gap - 2));   // last-ditch: never touch
    if (target - v.s < v.vel * dt - 1e-6) v.vel = Math.max(0, (target - v.s) / dt);
    if (g && !squeeze && g.gap <= minGap + 2 && v.vel < 0.5) v.waited += dt; else if (v.vel > 0.5) v.waited = 0;
    const moving = v.vel > 0.3;
    steerSide(v, dt, target - v.s);
    v.s = target;
    if (v.leg === 'toDock' && v.s >= total - 0.3) {
      v.s = total; v.vel = 0; v.side = 0; v.sideWant = 0; v.yawOff = 0;
      if (yawSettled(v, v.berthAngle)) { v.angle = v.berthAngle; v.yawRate = 0; v.leg = 'swayIn'; v.swayT = 0; }
      else v.leg = 'aligning';                            // (still swinging, or not round yet: finish turning in place)
    }
    else if (v.s >= total + v.length + 4) { removeVehicle(v); return; }
    shipGuardedPlace(v, dt, moving || v.casting, yawing, before);
  }
  // Yaw with inertia: the turn rate (v.yawRate) builds up and dies away at an
  // angular acceleration that's lower the bigger the ship, and the helm eases
  // off early enough to come to rest on the new heading without overshooting.
  const shipSpinUp = v => 0.5 + shipTotalLen(v.kind) / 30;   // s to reach full turn rate: boat ≈1.2, ferry 1.7, cargo 3.4
  function yawToward(v, target, maxRate, dt) {
    const d = angleDiff(v.angle, target), alpha = maxRate / shipSpinUp(v);
    const rateWant = Math.sign(d) * Math.min(maxRate, Math.sqrt(2 * alpha * Math.abs(d)));
    const r = v.yawRate || 0, step = alpha * dt;
    v.yawRate = r + Math.max(-step, Math.min(step, rateWant - r));
    v.angle += v.yawRate * dt;
    if (Math.abs(angleDiff(v.angle, target)) < 0.004 && Math.abs(v.yawRate) < 0.02) { v.angle = target; v.yawRate = 0; }
  }
  // no helm: a swing in progress dies away
  function yawCoast(v, maxRate, dt) {
    const r = v.yawRate || 0; if (!r) return;
    const step = maxRate / shipSpinUp(v) * dt, nr = Math.abs(r) <= step ? 0 : r - Math.sign(r) * step;
    v.angle += (r + nr) / 2 * dt; v.yawRate = nr;
  }
  const yawSettled = (v, target) => Math.abs(angleDiff(v.angle, target)) < 0.01 && Math.abs(v.yawRate || 0) < 0.03;
  // Last safeguard: never make a move — ahead, sideways or turning — that
  // brings the hull nearer another ship once they are almost touching.
  // (A move that opens the gap is always allowed.)
  const SHIP_TOUCH = 1.5;
  function shipGuardedPlace(v, dt, underWay, keepAngle, before) {
    placeShip(v, dt, underWay, keepAngle);
    const now = shipClearance(v);
    if (now >= SHIP_TOUCH || now >= before.clear - 1e-3 || v.waited >= GIVE_UP_AFTER) return;
    v.waited += dt;                                       // held back: counts as a jam (it may then steer round)
    Object.assign(v, { s: before.s, side: before.side, angle: before.angle, yawOff: before.yawOff, vel: 0, leg: before.leg, yawRate: 0 });
    placeShip(v, dt, false, true);
  }
  // The towline, from the tug's bitt to a bridle on the lead barge's bow, and
  // the short lashings between the barges' corners.
  function drawTowLines(v) {
    const at = (u, along, across) => ({ x: u.x + u.hx * along - u.hy * across, y: u.y + u.hy * along + u.hx * across });
    const tug = v.units[0], K = SHIP_KINDS.tow, f = n => n.toFixed(2);
    const bitt = at(tug, -tug.len / 2 + 3, 0), b0 = v.units[1];
    const apex = at(b0, b0.len / 2 + 4, 0), cA = at(b0, b0.len / 2 - 2.5, -K.wid / 2 + 2), cB = at(b0, b0.len / 2 - 2.5, K.wid / 2 - 2);
    let d = `M${f(bitt.x)} ${f(bitt.y)}L${f(apex.x)} ${f(apex.y)}M${f(cA.x)} ${f(cA.y)}L${f(apex.x)} ${f(apex.y)}L${f(cB.x)} ${f(cB.y)}`;
    for (let i = 1; i + 1 < v.units.length; i++) {
      const a = v.units[i], b = v.units[i + 1];
      [-1, 1].forEach(sd => { const p = at(a, -a.len / 2 + 0.5, sd * (K.wid / 2 - 1.2)), q = at(b, b.len / 2 - 0.5, sd * (K.wid / 2 - 1.2)); d += `M${f(p.x)} ${f(p.y)}L${f(q.x)} ${f(q.y)}`; });
    }
    v.rope.setAttribute('d', d);
    v.ropeEnds = tug.solid && b0.solid ? [bitt, apex] : null;
  }
  function placeShip(v, dt, underWay, keepAngle) {
    if (v.units.length === 1) {
      const p = v.override || shipPoint(v, v.s, v.side || 0), u = v.units[0];
      const want = Math.atan2(p.hy, p.hx) + (v.override ? 0 : (v.yawOff || 0));
      const rate = v.casting ? SHIP_KINDS[v.kind].turn : SHIP_KINDS[v.kind].helm;
      if (v.override) v.yawRate = 0;                                    // alongside / sliding on to the berth
      else if (underWay && !keepAngle) yawToward(v, want, rate, dt);
      else if (!keepAngle) yawCoast(v, rate, dt);
      const hx = Math.cos(v.angle), hy = Math.sin(v.angle);
      Object.assign(u, { x: p.x, y: p.y, hx, hy, on: true, solid: true });
      v.pos = { x: p.x, y: p.y, hx, hy };
      u.el.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${(v.angle * 180 / Math.PI).toFixed(1)})`);
    } else {
      v.units.forEach((u, i) => {
        const p = shipPoint(v, v.s - u.back, v.side || 0);
        Object.assign(u, { x: p.x, y: p.y, hx: p.hx, hy: p.hy, on: true, solid: true });
        if (i === 0) v.pos = p;
        u.el.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${(Math.atan2(p.hy, p.hx) * 180 / Math.PI).toFixed(1)})`);
      });
      if (v.rope) drawTowLines(v);
    }
    // leave a trail on the water while under way. It is laid from a point
    // under the hull (just aft of the last unit's middle), so each new piece
    // is born hidden beneath the ship and slides out from under the stern
    // instead of popping into view behind it.
    // (a tow's wash comes from the tug, and the barges ride over it)
    const st = v.units[0], sx = st.x - st.hx * st.len * 0.15, sy = st.y - st.hy * st.len * 0.15;
    if (underWay && v.vel > 1 && !v.casting) {
      if (!v.trailFrom) v.trailFrom = { x: sx, y: sy };
      else if (Math.hypot(sx - v.trailFrom.x, sy - v.trailFrom.y) >= 3) {
        const el = svgEl('line', { x1: v.trailFrom.x.toFixed(2), y1: v.trailFrom.y.toFixed(2), x2: sx.toFixed(2), y2: sy.toFixed(2),
                                   stroke: '#ffffff', 'stroke-linecap': 'butt' }); // flat ends: pieces meet without doubling up
        trailLayer.appendChild(el);
        trails.push({ el, born: clock, w: st.wid });
        v.trailFrom = { x: sx, y: sy };
      }
    } else v.trailFrom = null;
  }
  // Trails spread out and fade over TRAIL_LIFE seconds, even after their ship has gone.
  function updateTrails() {
    trails = trails.filter(t => {
      const a = (clock - t.born) / TRAIL_LIFE;
      if (a >= 1) { t.el.remove(); return false; }
      t.el.setAttribute('stroke-width', (t.w * (0.45 + 0.6 * a)).toFixed(2));
      t.el.setAttribute('stroke-opacity', (0.55 * (1 - a) * (1 - a)).toFixed(3));
      return true;
    });
  }
  // ⛴️ the wake of a ship that isn't in the traffic (the driver's own, house-drive.js): laid as the traffic's are, from
  // just aft of (x, y) with the heading (hx, hy); w is that ship's own little record. With no traffic running, this
  // keeps the trails' clock going too.
  function layWake(w, x, y, hx, hy, len, wid, moving, dt) {
    ensureLayers(); if (!trafficOn) { clock += dt || 0; updateTrails(); }
    const l = Math.hypot(hx, hy) || 1, sx = x - hx / l * len * 0.15, sy = y - hy / l * len * 0.15;
    if (!moving) { w.from = null; return; }
    if (!w.from) { w.from = { x: sx, y: sy }; return; }
    if (Math.hypot(sx - w.from.x, sy - w.from.y) < 3) return;
    const el = svgEl('line', { x1: w.from.x.toFixed(2), y1: w.from.y.toFixed(2), x2: sx.toFixed(2), y2: sy.toFixed(2), stroke: '#ffffff', 'stroke-linecap': 'butt' });
    trailLayer.appendChild(el); trails.push({ el, born: clock, w: wid }); w.from = { x: sx, y: sy };
  }

  // Is anything just ahead of this vehicle's nose? Tests the back, middle and
  // front of every other unit, so something pulling out across the lane (or a
  // train across a crossing) is seen, not just its centre.
  function blockedAhead(v) {
    const me = v.pos, reachA = v.half + 4 + v.wid / 2;
    for (const o of withExtra(v)) {
      if (o === v || o.domain !== v.domain) continue;
      for (const b of o.bodies()) {
        if (Math.abs(b.x - me.x) > reachA + b.half + b.wid || Math.abs(b.y - me.y) > reachA + b.half + b.wid) continue;
        for (const [px, py] of bodyPoints(b)) {
          const dx = px - me.x, dy = py - me.y;
          const ahead = dx * me.hx + dy * me.hy, side = Math.abs(dx * me.hy - dy * me.hx);
          if (ahead > 0 && ahead < v.half + 4 && side < v.wid / 2 + b.wid / 2 - 0.6) return o;
        }
      }
    }
    return null;
  }
  // Distance from this vehicle's front bumper to the nearest thing in its
  // path — { gap, veh } or null. It probes along the vehicle's own route ahead
  // (not a straight line off the nose), so on a bend it reacts to what is in
  // its lane around the curve and ignores traffic in the other lane.
  function gapAhead(v) {
    const pts = [], reach = BRAKE_GAP + 3;
    // only what could be within reach of the front bumper: the probe never gets further from it than `reach`
    const f = sampleAt(v.sm, v.s + v.half), R = reach + v.wid / 2 + 1;
    const near = (b, extra) => Math.abs(b.x - f.x) <= R + extra && Math.abs(b.y - f.y) <= R + extra;
    withExtra(v).forEach(o => {
      if (o === v || o.domain !== v.domain) return;
      o.bodies().forEach(b => { if (near(b, (b.half || 0) + b.wid)) bodyPoints(b).forEach(q => pts.push([q[0], q[1], b.wid, o])); });
    });
    if (v.type === 'road') peds.forEach(o => o.bodies().forEach(b => { if (near(b, b.wid)) pts.push([b.x, b.y, b.wid, o]); }));   // stop for people on the crossing
    if (!pts.length) return null;
    for (let d = 0; d <= reach; d += 1) {
      const q = sampleAt(v.sm, v.s + v.half + d);
      for (const [px, py, bw, o] of pts) {
        if (Math.hypot(px - q.x, py - q.y) < v.wid / 2 + bw / 2 - 0.6) return { gap: Math.max(0, d - 1), veh: o };
      }
    }
    return null;
  }
  // Speed allowed by the gap ahead: full speed beyond the braking distance,
  // easing to a stop at the minimum clearance.
  function gapSpeed(v, g) {
    if (!g) return v.speed;
    if (g.gap <= MIN_GAP) return 0;
    if (g.gap >= BRAKE_GAP) return v.speed;
    return v.speed * Math.sqrt((g.gap - MIN_GAP) / (BRAKE_GAP - MIN_GAP));
  }
  // Move the velocity towards `desired` at this vehicle's own rates. Inside the
  // braking zone it may brake as hard as it must, so the clearance is never lost.
  function applyInertia(v, desired, dt, mustMeet) {
    if (desired > v.vel) v.vel = Math.min(desired, v.vel + v.accel * dt);
    else v.vel = mustMeet ? desired : Math.max(desired, v.vel - v.brake * dt);
  }

  // Is this vehicle simply in a queue at a light (or level crossing)? Follows
  // the chain of who-is-waiting-for-whom to its head.
  function queuedAtSignal(v) {
    for (let o = v, n = 0; o && n < 30; o = o.waitingFor, n++) if (o.atSignal) return true;
    return false;
  }

  // Is anything right behind this vehicle's rear bumper?
  function blockedBehind(v) {
    const u = v.units[v.units.length - 1];
    const rx = u.x - u.hx * u.len / 2, ry = u.y - u.hy * u.len / 2, reachB = 6 + u.wid / 2;
    for (const o of withExtra(v)) {
      if (o === v || o.domain !== v.domain) continue;
      for (const b of o.bodies()) {
        if (Math.abs(b.x - rx) > reachB + b.half + b.wid || Math.abs(b.y - ry) > reachB + b.half + b.wid) continue;
        for (const [px, py] of bodyPoints(b)) {
          const dx = px - rx, dy = py - ry;
          const behind = -(dx * u.hx + dy * u.hy), side = Math.abs(dx * u.hy - dy * u.hx);
          if (behind > -1 && behind < 6 && side < u.wid / 2 + b.wid / 2 - 0.6) return true;
        }
      }
    }
    return false;
  }

  // "Don't block the box": even on green, only drive into a junction or onto
  // a level crossing when the way through it — and this vehicle's length
  // beyond — is clear, so the queue waits behind the stop line instead of
  // gridlocking the junction (or stopping on the tracks).
  function boxClear(v, st) {
    const pts = [];
    // the stretch it probes: from the stop line to a square and its own length beyond
    const a = sampleAt(v.sm, st.s + v.half + 2), span = CELL + v.length + 10;
    withExtra(v).forEach(o => { if (o !== v && o.domain === v.domain) o.bodies().forEach(b => {
      if (Math.abs(b.x - a.x) > span + b.half + 6 || Math.abs(b.y - a.y) > span + b.half + 6) return;
      bodyPoints(b).forEach(q => pts.push(q));
    }); });
    if (!pts.length) return true;
    for (let d = st.s + v.half + 2; d <= st.s + CELL + v.length + v.half + 6; d += 4) {
      const q = sampleAt(v.sm, d);
      if (pts.some(([x, y]) => Math.hypot(x - q.x, y - q.y) < 5.5)) return false;
    }
    return true;
  }

  /* ── Aeroplanes ──
     Two kinds: a small high-wing single-engine plane (needs 3 runway squares
     in a row) and a big four-engine jet airliner (needs 5). A plane flies in
     from off the map, lines up with the runway a few squares out, lands,
     slows, and taxis into the ✈️ airport; or comes out of the airport, taxis
     to the end of the runway, turns round, takes off and flies away. Only one
     plane uses a runway at a time: nothing lands while a plane is taking off,
     and nothing takes off while one is landing. */
  let airLayer = null, planes = [], planeSpawnIn = 3;
  const PLANE = {
    small: { turn: 1.0, len: 20, span: 28, air: 58, td: 36, roll: 1.5, climb: 2.5, final: 2.6, need: 3 },
    big:   { turn: 3.0, len: 50, span: 46, air: 80, td: 50, roll: 3.0, climb: 3.5, final: 4.2, need: 5 }
  };
  const TAXI_SPEED = 18;
  const PLANE_LIVERIES = [['#e53935', '#1e3a8a'], ['#1e88e5', '#0d47a1'], ['#43a047', '#1b5e20'], ['#fb8c00', '#5d4037'], ['#8e24aa', '#311b92']];
  // drawn pointing along +x; `sh`: a flat shadow silhouette instead
  function makePlaneEl(kind, liv, sh) {
    const g = svgEl('g', {}), S = sh ? 'rgba(0,0,0,0.22)' : null;
    const f = (c) => S || c, st = sh ? {} : { stroke: 'rgba(0,0,0,0.35)', 'stroke-width': 0.4 };
    if (kind === 'small') {
      g.appendChild(svgEl('path', Object.assign({ d: 'M -9 -1 L -12 -5 L -10 -5 L -7.5 -1 Z M -9 1 L -12 5 L -10 5 L -7.5 1 Z', fill: f('#f5f5f5') }, st)));      // tailplane
      g.appendChild(svgEl('path', Object.assign({ d: 'M 10 0 C 10 -1.8 8 -2.2 5 -2.2 L -9 -0.9 L -10.5 0 L -9 0.9 L 5 2.2 C 8 2.2 10 1.8 10 0 Z', fill: f('#fafafa') }, st)));   // fuselage
      g.appendChild(svgEl('rect', Object.assign({ x: 0.5, y: -14, width: 4.6, height: 28, rx: 1.2, fill: f('#ffffff') }, st)));                                          // high wing
      if (!sh) {
        [-1, 1].forEach(sd => g.appendChild(svgEl('rect', { x: 0.5, y: sd > 0 ? 11 : -14, width: 4.6, height: 3, rx: 1, fill: liv[0] })));
        g.appendChild(svgEl('line', { x1: -9.5, x2: 3, y1: 0, y2: 0, stroke: liv[0], 'stroke-width': 0.9 }));
        g.appendChild(svgEl('rect', { x: 5.8, y: -1.4, width: 2.4, height: 2.8, rx: 0.8, fill: '#90caf9' }));               // windscreen
        g.appendChild(svgEl('line', { x1: 10.4, x2: 10.4, y1: -4, y2: 4, stroke: 'rgba(60,60,60,0.45)', 'stroke-width': 0.8, class: 'prop' }));
      }
    } else {
      g.appendChild(svgEl('path', Object.assign({ d: 'M -18 -1.5 L -25 -10 L -21.5 -10 L -14 -1.5 Z M -18 1.5 L -25 10 L -21.5 10 L -14 1.5 Z', fill: f('#eceff1') }, st)));    // swept tailplane
      g.appendChild(svgEl('path', Object.assign({ d: 'M 8 -2.6 L -9 -23 L -13.5 -23 L -6 -2.6 Z M 8 2.6 L -9 23 L -13.5 23 L -6 2.6 Z', fill: f('#eceff1') }, st)));          // swept wings
      if (!sh) [[-3.8, -8.5], [-8.2, -16], [-3.8, 8.5], [-8.2, 16]].forEach(([x, y]) => g.appendChild(svgEl('rect', { x: x - 1, y: y - 1.2, width: 6, height: 2.4, rx: 1.1, fill: '#9aa3ab', stroke: 'rgba(0,0,0,0.35)', 'stroke-width': 0.3 })));   // four engine pods
      g.appendChild(svgEl('path', Object.assign({ d: 'M 25 0 C 25 -2 23 -3 19 -3 L -21 -2.4 L -25 0 L -21 2.4 L 19 3 C 23 3 25 2 25 0 Z', fill: f('#fafafa') }, st)));      // fuselage
      if (!sh) {
        g.appendChild(svgEl('line', { x1: -21, x2: 20, y1: 0, y2: 0, stroke: liv[0], 'stroke-width': 1.6 }));               // the colour along its back
        g.appendChild(svgEl('path', { d: 'M -18 -0.8 L -25 -0.6 L -25 0.6 L -18 0.8 Z', fill: liv[1] }));                // fin, seen from above
        g.appendChild(svgEl('path', { d: 'M 23.4 -1.2 L 21.6 -1.8 L 21.6 1.8 L 23.4 1.2 Z', fill: '#263238' }));          // cockpit windows
      }
    }
    return g;
  }
  // the ✈️ airports, each with the runway (squares in a row) beside it
  function airportRunways() {
    const out = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!isAirport(grid[r][c])) continue;
      ['N', 'S', 'E', 'W'].forEach(d => {
        const ar = r + DIRVEC[d][0], ac = c + DIRVEC[d][1];
        if (!isRunway(liveCell(ar, ac))) return;
        ['NS', 'EW'].forEach(axis => {
          const L = runwayRun(ar, ac, axis);
          if (L < 3) return;
          const [bk, fw] = axis === 'NS' ? ['N', 'S'] : ['W', 'E'];
          let sr = ar, sc = ac;
          while (isRunway(liveCell(sr + DIRVEC[bk][0], sc + DIRVEC[bk][1]))) { sr += DIRVEC[bk][0]; sc += DIRVEC[bk][1]; }
          const cells = [];
          for (let i = 0; i < L; i++) cells.push([sr + DIRVEC[fw][0] * i, sc + DIRVEC[fw][1] * i]);
          const iA = cells.findIndex(([rr, cc]) => rr === ar && cc === ac);
          out.push({ ap: [r, c], cells, iA, key: cells[0].join(',') + axis });
        });
      });
    }
    return out;
  }
  // ── path building: a dense list of points, each with height (0–1), speed and opacity
  function bez(P0, P1, P2, P3, n) {
    const out = [];
    for (let k = 1; k <= n; k++) {
      const t = k / n, a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, cc = 3 * (1 - t) * t * t, d = t ** 3;
      out.push({ x: a * P0.x + b * P1.x + cc * P2.x + d * P3.x, y: a * P0.y + b * P1.y + cc * P2.y + d * P3.y });
    }
    return out;
  }
  function segLine(A, B) {
    const n = Math.max(1, Math.ceil(Math.hypot(B.x - A.x, B.y - A.y) / 2)), out = [];
    for (let k = 1; k <= n; k++) out.push({ x: A.x + (B.x - A.x) * k / n, y: A.y + (B.y - A.y) * k / n });
    return out;
  }
  const add = (P, k, v) => ({ x: P.x + v.x * k, y: P.y + v.y * k });
  const blen = (A, B) => Math.hypot(B.x - A.x, B.y - A.y);
  // legs: [{ pts, alt: t→h, v: t→speed, op: t→opacity }] → one sampled path
  function legsToPath(start, legs) {
    const path = [{ x: start.x, y: start.y, s: 0, alt: legs[0].alt(0), v: legs[0].v(0), op: legs[0].op ? legs[0].op(0) : 1 }];
    legs.forEach(L => {
      let prev = path[path.length - 1];
      const segLen = [];
      let tot = 0, q = prev;
      L.pts.forEach(p => { tot += blen(q, p); segLen.push(tot); q = p; });
      L.pts.forEach((p, i) => {
        const t = tot ? segLen[i] / tot : 1;
        const s = path[path.length - 1].s + blen(path[path.length - 1], p);
        path.push({ x: p.x, y: p.y, s, alt: L.alt(t), v: L.v(t), op: L.op ? L.op(t) : 1 });
      });
    });
    return path;
  }
  const lerp = (a, b) => t => a + (b - a) * t;
  const konst = a => () => a;
  function offMapPoint() {
    const W = COLS * CELL, H = ROWS * CELL, m = CELL * 1.6, side = pick(['N', 'S', 'E', 'W']);
    const t = 0.15 + Math.random() * 0.7;
    // th: the heading straight into the map from there
    return side === 'N' ? { x: W * t, y: -m, th: Math.PI / 2 } : side === 'S' ? { x: W * t, y: H + m, th: -Math.PI / 2 } : side === 'W' ? { x: -m, y: H * t, th: 0 } : { x: W + m, y: H * t, th: Math.PI };
  }
  // In the air a plane never turns tighter than radius R: the shortest way
  // from (p0, heading th0) to (p1, heading th1) made of a turn, a straight
  // and a turn (a Dubins path).
  function flightPath(p0, th0, p1, th1, R) {
    const TAU = 2 * Math.PI, mod = a => ((a % TAU) + TAU) % TAU;
    const ctr = (p, th, k) => ({ x: p.x + k * R * -Math.sin(th), y: p.y + k * R * Math.cos(th) });
    let best = null;
    [[1, 1], [-1, -1], [1, -1], [-1, 1]].forEach(([k0, k1]) => {
      const c0 = ctr(p0, th0, k0), c1 = ctr(p1, th1, k1), dx = c1.x - c0.x, dy = c1.y - c0.y, D = Math.hypot(dx, dy);
      let phi, L;
      if (k0 === k1) { phi = Math.atan2(dy, dx); L = D; }
      else {
        const a = R * (k1 - k0);
        if (D < Math.abs(a)) return;
        const al = Math.atan2(dy, dx); phi = al + Math.asin(-a / D); L = D * Math.cos(phi - al);
      }
      const d0 = mod((phi - th0) * k0), d1 = mod((th1 - phi) * k1), tot = R * (d0 + d1) + L;
      if (!best || tot < best.tot) best = { k0, k1, c0, c1, phi, d0, d1, tot };
    });
    const { k0, k1, c0, c1, phi, d0, d1 } = best, out = [];
    const on = (c, th, k) => ({ x: c.x + k * R * Math.sin(th), y: c.y - k * R * Math.cos(th) });
    const arc = (c, th, d, k) => { const n = Math.max(1, Math.ceil(R * d / 3)); for (let i = 1; i <= n; i++) out.push(on(c, th + k * d * i / n, k)); };
    arc(c0, th0, d0, k0);
    const t1 = on(c1, phi, k1);
    segLine(out.length ? out[out.length - 1] : p0, t1).forEach(q => out.push(q));
    arc(c1, phi, d1, k1);
    return out;
  }
  // the runway laid out for one movement: `dirSign` +1 goes from cells[0] to the far end
  function runwayFrame(rw, dirSign) {
    const cells = dirSign > 0 ? rw.cells : rw.cells.slice().reverse(), iA = dirSign > 0 ? rw.iA : rw.cells.length - 1 - rw.iA;
    const c0 = cellCenter(...cells[0]), c1 = cellCenter(...cells[1]);
    const u = { x: Math.sign(c1.x - c0.x), y: Math.sign(c1.y - c0.y) };
    const T = add(c0, -CELL / 2, u), A = cellCenter(...cells[iA]), AP = cellCenter(...rw.ap);
    const w = { x: Math.sign(AP.x - A.x), y: Math.sign(AP.y - A.y) };
    return { cells, iA, u, T, A, AP, w, L: cells.length };
  }
  /* Taxiways: from each side of the airport, along the runway on the
     airport's side, to beside each end of the runway and in onto it —
     wherever all the squares on the way are free. Planes use them to get
     between the airport and the runway ends; the short taxiway straight
     from the airport onto the runway stays too. */
  const freeCell = (r, c) => inGrid(r, c) && grid[r][c].kind === null;
  // the taxiway towards one end of the runway, in the order of `F.cells`: 'far' (past the airport) or 'near'
  function taxiTiles(F, which) {
    const js = [];
    if (which === 'far') for (let j = F.iA + 1; j < F.L; j++) js.push(j); else for (let j = F.iA - 1; j >= 0; j--) js.push(j);
    if (!js.length) return null;
    const tiles = js.map(j => [F.cells[j][0] + F.w.y, F.cells[j][1] + F.w.x]);
    return tiles.every(([r, c]) => freeCell(r, c)) ? tiles : null;
  }
  let taxiLayer = null, taxiQueued = false;
  function scheduleTaxiways() {
    if (taxiQueued) return;
    taxiQueued = true;
    Promise.resolve().then(() => { taxiQueued = false; try { drawTaxiways(); } catch (e) { /* the map is still being built */ } });
  }
  function drawTaxiways() {
    if (!taxiLayer || !taxiLayer.isConnected) {
      taxiLayer = svgEl('g', { id: 'taxiwayLayer', 'pointer-events': 'none' });
      // part of the map, under the labels and the route (and so under the traffic overlay)
      const lab = qsMain('#labelLayer') || qsMain('#pathLayer'), before = lab && (lab.parentNode === svg ? lab : lab.parentNode);
      if (before && before.parentNode === svg) svg.insertBefore(taxiLayer, before); else svg.appendChild(taxiLayer);
    }
    taxiLayer.innerHTML = '';
    drawPortalShades();
    airportRunways().forEach(rw => {
      const F = runwayFrame(rw, 1);
      ['near', 'far'].forEach(which => {
        if (!taxiTiles(F, which)) return;
        const end = which === 'far' ? F.L - 1 : 0, Ec = cellCenter(...F.cells[end]);
        const d = which === 'far' ? F.u : { x: -F.u.x, y: -F.u.y }, R = 10;
        const S = add(F.AP, CELL / 2, d), Et = add(Ec, CELL, F.w), Er = add(Ec, RUNWAY_W / 2, F.w);
        taxiLayer.appendChild(svgEl('path', { d: `M ${S.x} ${S.y} L ${Et.x} ${Et.y} L ${Er.x} ${Er.y}`, fill: 'none', stroke: RUNWAY_COLOR, 'stroke-width': 14, 'stroke-linejoin': 'round' }));
        const a = add(Et, -R, d), b = add(Et, -R, F.w);
        taxiLayer.appendChild(svgEl('path', { d: `M ${S.x} ${S.y} L ${a.x} ${a.y} Q ${Et.x} ${Et.y} ${b.x} ${b.y} L ${Er.x} ${Er.y}`, fill: 'none', stroke: '#fbc02d', 'stroke-width': 1.2 }));
      });
    });
  }
  const fadeIn = len => t => Math.min(1, t * len / 25), fadeOut = len => t => Math.min(1, (1 - t) * len / 25);
  // a ground route through corner points, each corner rounded off with radius R
  function groundLegs(pts, v, R = 10) {
    const legs = [];
    let from = pts[0];
    for (let i = 1; i < pts.length; i++) {
      const P = pts[i];
      if (i < pts.length - 1) {
        const Q = pts[i + 1], dIn = blen(from, P), dOut = blen(P, Q);
        const a = add(P, -R / dIn, { x: P.x - from.x, y: P.y - from.y }), b = add(P, R / dOut, { x: Q.x - P.x, y: Q.y - P.y });
        if (blen(from, a) > 0.5) legs.push({ pts: segLine(from, a), alt: konst(0), v: konst(v) });
        legs.push({ pts: bez(a, P, P, b, 10), alt: konst(0), v: konst(v) });
        from = b;
      } else legs.push({ pts: segLine(from, P), alt: konst(0), v: konst(v) });
    }
    return legs;
  }
  function arrivalPath(rw, P) {
    const E = offMapPoint();
    // with a taxiway past the far end: land either way that has one, roll to the end, and taxi back beside the runway
    const viaTaxi = [1, -1].map(sg => runwayFrame(rw, sg)).filter(F => taxiTiles(F, 'far'));
    if (viaTaxi.length && Math.random() < 0.8) {
      const F = pick(viaTaxi), { u, T, AP, w } = F, R = 10;
      const TD = add(T, 0.3 * CELL, u), FA = add(T, -P.final * CELL, u), Ec = cellCenter(...F.cells[F.L - 1]), Et = add(Ec, CELL, w);
      const legs = [
        { pts: flightPath(E, E.th, FA, Math.atan2(u.y, u.x), P.turn * CELL), alt: konst(1), v: konst(P.air) },
        { pts: segLine(FA, TD), alt: t => 1 - t, v: lerp(P.air, P.td) },
        { pts: segLine(TD, add(Ec, -R, u)), alt: konst(0), v: lerp(P.td, TAXI_SPEED) },
        ...groundLegs([add(Ec, -R, u), Ec, Et, AP], TAXI_SPEED)
      ];
      const last = legs[legs.length - 1], len = blen(last.pts[0], AP); last.op = fadeOut(len);
      const p = legsToPath(E, legs); p.taxi = taxiTiles(F, 'far'); return p;
    }
    // otherwise: land the way that leaves the longest roll to the short taxiway
    const dirSign = (rw.iA + 0.5) >= (rw.cells.length - rw.iA - 0.5) ? 1 : -1;
    const F = runwayFrame(rw, dirSign), { u, T, A, AP, w } = F;
    const TD = add(T, 0.3 * CELL, u), R = 10, turnIn = add(A, -R, u);
    const FA = add(T, -P.final * CELL, u);
    const legs = [
      { pts: flightPath(E, E.th, FA, Math.atan2(u.y, u.x), P.turn * CELL), alt: konst(1), v: konst(P.air) },
      { pts: segLine(FA, TD), alt: t => 1 - t, v: lerp(P.air, P.td) },
      { pts: segLine(TD, turnIn), alt: konst(0), v: lerp(P.td, TAXI_SPEED) },
      { pts: bez(turnIn, A, A, add(A, R, w), 10), alt: konst(0), v: konst(TAXI_SPEED) },
      { pts: segLine(add(A, R, w), AP), alt: konst(0), v: konst(TAXI_SPEED), op: t => Math.min(1, (1 - t) * 2.2) }
    ];
    return legsToPath(E, legs);
  }
  function takeoffLegs(F, P, S0) {
    const { u } = F, LO = add(S0, P.roll * CELL, u), C = add(LO, P.climb * CELL, u), X = offMapPoint();
    return [
      { pts: segLine(S0, LO), alt: konst(0), v: t => TAXI_SPEED * 0.5 + (P.td * 1.1 - TAXI_SPEED * 0.5) * Math.sqrt(t) },
      { pts: segLine(LO, C), alt: t => t, v: lerp(P.td * 1.1, P.air) },
      { pts: flightPath(C, Math.atan2(u.y, u.x), X, X.th + Math.PI, P.turn * CELL), alt: konst(1), v: konst(P.air) }   // leaves the map heading straight out
    ];
  }
  function departurePath(rw, P) {
    // with a taxiway to an end: taxi along it, turn onto the runway at that end, and take off towards the other
    const viaTaxi = [1, -1].map(sg => runwayFrame(rw, sg)).filter(F => taxiTiles(F, 'near'));
    if (viaTaxi.length && Math.random() < 0.8) {
      const F = pick(viaTaxi), { u, AP, w } = F, R = 10;
      const C0 = cellCenter(...F.cells[0]), Ct = add(C0, CELL, w), S0 = add(C0, R, u);
      const legs = groundLegs([AP, Ct, C0, S0], TAXI_SPEED);
      legs[0].op = fadeIn(blen(legs[0].pts[0], legs[0].pts[legs[0].pts.length - 1]) + 1);
      const p = legsToPath(AP, legs.concat(takeoffLegs(F, P, S0))); p.taxi = taxiTiles(F, 'near'); return p;
    }
    // otherwise: the short taxiway, back to the nearer end, turn round there
    const dirSign = rw.iA <= rw.cells.length - 1 - rw.iA ? 1 : -1;
    const F = runwayFrame(rw, dirSign), { u, T, A, AP, w } = F;
    const R = 10, n = { x: -u.y, y: u.x };
    const B = add(T, 26, u), S0 = add(T, 9, u);
    const legs = [
      { pts: segLine(AP, add(A, R, w)), alt: konst(0), v: konst(TAXI_SPEED), op: t => Math.min(1, t * 2.2) },
      { pts: bez(add(A, R, w), A, A, add(A, -R, u), 10), alt: konst(0), v: konst(TAXI_SPEED) },
    ];
    if (blen(add(A, -R, u), T) > 26 + R) legs.push({ pts: segLine(add(A, -R, u), B), alt: konst(0), v: konst(TAXI_SPEED) });
    const from = legs[legs.length - 1].pts[legs[legs.length - 1].pts.length - 1];
    legs.push({ pts: bez(from, add(add(from, -18, u), 20, n), add(add(S0, -18, u), 20, n), S0, 24), alt: konst(0), v: konst(TAXI_SPEED * 0.7) });   // turn round at the end
    return legsToPath(AP, legs.concat(takeoffLegs(F, P, S0)));
  }
  function spawnPlane(force) {
    const rws = airportRunways();
    if (!rws.length) return;
    const rw = pick(rws);
    if (planes.some(p => p.rwKey === rw.key)) return;               // one at a time on a runway
    const L = rw.cells.length, kinds = L >= PLANE.big.need ? ['small', 'big'] : ['small'];
    const kind = kinds.length > 1 && Math.random() < 0.45 ? 'big' : 'small', P = PLANE[kind];
    const arriving = force ? force === 'arr' : Math.random() < 0.5;
    // ✈️ a few tries (each comes from, or goes to, somewhere else off the map): the one that keeps furthest from the tall buildings
    const tall = tallBuildings(); let path = null, clash = 1e9;
    for (let i = 0; i < (tall.length ? 14 : 1) && clash > 0; i++) { const q = arriving ? arrivalPath(rw, P) : departurePath(rw, P), n = pathClash(q, tall); if (n < clash) { clash = n; path = q; } }
    const liv = pick(PLANE_LIVERIES);
    const shadow = makePlaneEl(kind, liv, true), body = makePlaneEl(kind, liv, false);
    const g = svgEl('g', {}); g.appendChild(shadow); g.appendChild(body);
    airLayer.appendChild(g);
    const pl = { kind, P, path, i: 0, s: 0, el: g, shadow, body, rwKey: rw.key, rw, arriving, hdg: 0, taxi: path.taxi };
    planes.push(pl);
    placePlane(pl);
  }
  function placePlane(pl) {
    const path = pl.path;
    while (pl.i < path.length - 2 && path[pl.i + 1].s < pl.s) pl.i++;
    const a = path[pl.i], b = path[Math.min(pl.i + 1, path.length - 1)], t = b.s > a.s ? Math.min(1, (pl.s - a.s) / (b.s - a.s)) : 0;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, alt = a.alt + (b.alt - a.alt) * t, op = a.op + (b.op - a.op) * t;
    if (b.s > a.s) pl.hdg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    const sc = 1 + 0.45 * alt, ox = 1 + alt * 20, oy = 1 + alt * 15;
    pl.body.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${pl.hdg.toFixed(1)}) scale(${sc.toFixed(3)})`);
    pl.shadow.setAttribute('transform', `translate(${(x + ox).toFixed(2)} ${(y + oy).toFixed(2)}) rotate(${pl.hdg.toFixed(1)})`);
    pl.el.setAttribute('opacity', op.toFixed(3));
    pl.alt = alt;
    const prop = pl.body.querySelector('.prop');
    if (prop) prop.setAttribute('transform', `translate(10.4 0) scale(1 ${(0.25 + 0.75 * Math.abs(Math.sin(clock * 40))).toFixed(2)}) translate(-10.4 0)`);
  }
  function removePlane(pl) { pl.el.remove(); planes = planes.filter(o => o !== pl); }
  function stepPlanes(dt) {
    if (!airLayer) return;
    planeSpawnIn -= dt;
    if (planeSpawnIn <= 0) { planeSpawnIn = 5 + Math.random() * 8; spawnPlane(); }
    planes.slice().forEach(pl => {
      const a = pl.path[pl.i], b = pl.path[Math.min(pl.i + 1, pl.path.length - 1)];
      const t = b.s > a.s ? Math.min(1, (pl.s - a.s) / (b.s - a.s)) : 0;
      pl.s += (a.v + (b.v - a.v) * t) * dt;
      if (pl.s >= pl.path[pl.path.length - 1].s) { removePlane(pl); return; }
      placePlane(pl);
    });
  }
  // the map changed: a plane whose runway or airport went away is gone too (unless it's already flying)
  function checkPlanes() {
    planes.slice().forEach(pl => {
      const ok = isAirport(liveCell(...pl.rw.ap)) && pl.rw.cells.every(([r, c]) => isRunway(liveCell(r, c))) && (!pl.taxi || pl.taxi.every(([r, c]) => freeCell(r, c)));
      if (!ok && !(pl.alt > 0.2)) removePlane(pl);
    });
  }

  /* ── 🚁 Helicopters ──
     They fly between the helipads: a 🚁 heliport square, the ✈️ airport's pad, and the flat roofs of the tall places
     (🏢 🏥 🏨). One comes in from off the map (or starts on a pad, its rotor winding up), lands at a pad or two, waits
     there — people get off and on at the pads on the ground — and flies off the map again. Heights `h` are in map
     units above the ground (the 3D map: hAt + h); `alt` = h / 78, as for the planes, for the 2D drawing.
     A 3D map with buildings tells where a roof's pad is: HouseCity.padAt(r, c) → { x, y, h } or null. */
  const HELI_ROOFS = new Set(['🏢', '🏥', '🏨']);
  const HELI = { cruise: 72, v: 32, accel: 9, climb: 13, turn: 1.5, roofH: 46 };
  /* 🏢 how tall the tall places are (🏢 🏥 🏨): 2 to 8 storeys, the same every time for a square; but never more than 3 in
     the row or the column of a runway, along the way it lies (the planes come in low there). A helipad goes only on the
     roof of one 6 storeys or more — and it is those that the helicopters and the planes keep away from.
     STOREY_H: map units a storey (the 3D map with buildings says exactly: HouseCity.roofTop). */
  const MAX_STOREYS = 8, PAD_STOREYS = 6, RUNWAY_CAP = 3, STOREY_H = 11.3;
  let storeyMemo = { ver: -1, at: new Map() };
  function runwayLine(r, c) {
    for (let cc = 0; cc < COLS; cc++) if (isRunway(grid[r][cc]) && (runwayRun(r, cc, 'EW') >= 2 || runwayRun(r, cc, 'NS') < 2)) return true;
    for (let rr = 0; rr < ROWS; rr++) if (isRunway(grid[rr][c]) && (runwayRun(rr, c, 'NS') >= 2 || runwayRun(rr, c, 'EW') < 2)) return true;
    return false;
  }
  function storeysAt(r, c) {
    if (!inGrid(r, c)) return null;
    const g = grid[r][c]; if (!g || g.kind !== 'building' || !HELI_ROOFS.has(g.symbol)) return null;
    if (storeyMemo.ver !== gridVer) storeyMemo = { ver: gridVer, at: new Map() };
    const k = r * 1000 + c; if (storeyMemo.at.has(k)) return storeyMemo.at.get(k);
    const h = Math.imul(((r * 73856093) ^ (c * 19349663)) >>> 0, 2654435761) >>> 0;
    let n = 2 + (h >>> 9) % (MAX_STOREYS - 1);
    if (runwayLine(r, c)) n = Math.min(n, RUNWAY_CAP);
    storeyMemo.at.set(k, n); return n;
  }
  const roofTopAt = (r, c) => { const t = window.HouseCity && HouseCity.roofTop && HouseCity.roofTop(r, c); return t > 0 ? t : (storeysAt(r, c) || 1) * STOREY_H + 1; };
  // the buildings that stand in the way up there: { key, r, c, x, y, top }
  function tallBuildings() {
    const out = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const n = storeysAt(r, c); if (n >= PAD_STOREYS) out.push({ key: r + ',' + c, r, c, x: (c + 0.5) * CELL, y: (r + 0.5) * CELL, top: roofTopAt(r, c) }); }
    return out;
  }
  // how much a flight path goes near them, too low (0: clear)
  function pathClash(path, tall) {
    if (!tall.length) return 0;
    let n = 0;
    for (let i = 0; i < path.length; i += 2) { const q = path[i], h = (q.alt || 0) * 78; tall.forEach(t => { if (h < t.top + 14 && Math.hypot(q.x - t.x, q.y - t.y) < CELL * 0.9) n++; }); }
    return n;
  }
  const isHeliport = cell => !!cell && cell.kind === 'special' && cell.special === 'heliport';
  let helis = [], heliSpawnIn = 3;
  const HELI_LIVERIES = [['#e53935', '#fafafa'], ['#1e88e5', '#fafafa'], ['#263238', '#fbc02d'], ['#fafafa', '#c62828'], ['#2e7d32', '#fafafa'], ['#fb8c00', '#37474f']];
  // drawn pointing along +x, 22 long, its rotor 22 across; `sh`: the flat shadow
  function makeHeliEl(liv, sh) {
    const g = svgEl('g', {}), f = c => (sh ? 'rgba(0,0,0,0.22)' : c), st = sh ? {} : { stroke: 'rgba(0,0,0,0.35)', 'stroke-width': 0.4 };
    if (!sh) [-1, 1].forEach(sd => g.appendChild(svgEl('rect', { x: -4.5, y: sd * 3.4 - 0.4, width: 10, height: 0.8, rx: 0.4, fill: '#455a64' })));            // skids
    g.appendChild(svgEl('path', Object.assign({ d: 'M -3 -0.7 L -12.5 -0.45 L -12.5 0.45 L -3 0.7 Z', fill: f(liv[0]) }, st)));                        // tail boom
    g.appendChild(svgEl('path', Object.assign({ d: 'M -11.6 -2.6 L -12.8 -2.6 L -12.8 2.6 L -11.6 2.6 Z', fill: f(liv[0]) }, st)));                       // tail fins
    g.appendChild(svgEl('ellipse', Object.assign({ cx: 1, cy: 0, rx: 6.2, ry: 2.9, fill: f(liv[0]) }, st)));                                            // the cabin
    if (!sh) {
      g.appendChild(svgEl('path', { d: 'M 3.2 -2.3 C 6.6 -2 7.4 -0.8 7.2 0 C 7.4 0.8 6.6 2 3.2 2.3 Z', fill: '#90caf9', stroke: 'rgba(0,0,0,0.3)', 'stroke-width': 0.3 }));   // windscreen
      g.appendChild(svgEl('rect', { x: -3, y: -2.95, width: 4.6, height: 0.7, fill: liv[1] })); g.appendChild(svgEl('rect', { x: -3, y: 2.25, width: 4.6, height: 0.7, fill: liv[1] }));
      g.appendChild(svgEl('line', { x1: -12.2, x2: -12.2, y1: 1.2, y2: 4.4, stroke: 'rgba(60,60,60,0.55)', 'stroke-width': 0.5, class: 'trotor' }));
    }
    const rot = svgEl('g', { class: 'rotor' });
    [0, 90].forEach(a => rot.appendChild(svgEl('rect', { x: -11, y: -0.45, width: 22, height: 0.9, rx: 0.4, fill: sh ? 'rgba(0,0,0,0.14)' : 'rgba(55,60,66,0.78)', transform: `rotate(${a})` })));
    if (!sh) rot.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 1, fill: '#37474f' }));
    const hub = svgEl('g', { transform: 'translate(0.5 0)' }); hub.appendChild(rot); g.appendChild(hub);
    return g;
  }
  // every helipad on the map: { key, r, c, x, y, h, ground }
  function heliPads() {
    const out = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const g = grid[r][c], key = r + ',' + c;
      if (isHeliport(g)) out.push({ key, r, c, x: (c + 0.5) * CELL, y: (r + 0.5) * CELL, h: 0, ground: true });
      else if (isAirport(g)) {
        const p = window.HouseCity && HouseCity.padAt && HouseCity.padAt(r, c);
        out.push(p ? { key, r, c, x: p.x, y: p.y, h: p.h, ground: !(p.h > 1) } : Object.assign({ key, r, c, h: 0, ground: true }, airportPadSpot(r, c)));
      } else if (g.kind === 'building' && HELI_ROOFS.has(g.symbol) && storeysAt(r, c) >= PAD_STOREYS) {
        const p = window.HouseCity && HouseCity.padAt && HouseCity.padAt(r, c);
        if (p !== null) out.push(p ? { key, r, c, x: p.x, y: p.y, h: p.h, ground: false } : { key, r, c, x: (c + 0.5) * CELL, y: (r + 0.5) * CELL, h: Math.max(HELI.roofH, roofTopAt(r, c) + 0.15), ground: false });
      }
    }
    return out;
  }
  const padTaken = (key, but) => helis.some(o => o !== but && o.stops.length && o.stops[0].key === key);
  function spawnHeli() {
    if (!airLayer) return;
    const pads = heliPads();
    if (!pads.length || helis.length >= Math.min(3, pads.length)) return;
    const free = pads.filter(p => !padTaken(p.key)); if (!free.length) return;
    const ground = free.filter(p => p.ground && !helis.some(o => Math.hypot(o.x - p.x, o.y - p.y) < 16));
    const startOn = ground.length && Math.random() < 0.35 ? pick(ground) : null;
    const first = startOn || pick(free), rest = free.filter(p => p !== first && p.key !== first.key);
    const stops = startOn ? (rest.length && Math.random() < 0.5 ? [pick(rest)] : []) : [first].concat(rest.length && Math.random() < 0.45 ? [pick(rest)] : []);
    const liv = pick(HELI_LIVERIES), shadow = makeHeliEl(liv, true), body = makeHeliEl(liv, false), g = svgEl('g', {});
    g.appendChild(shadow); g.appendChild(body); airLayer.appendChild(g);
    const from = startOn ? { x: startOn.x, y: startOn.y } : offMapPoint();
    const hl = { type: 'heli', el: g, body, shadow, liv, x: from.x, y: from.y, h: startOn ? startOn.h : HELI.cruise, hdg: startOn ? Math.random() * 6.28 : from.th, v: startOn ? 0 : HELI.v * 0.8,
      vh: 0, stops, exit: null, phase: startOn ? 'wait' : 'fly', wait: startOn ? 3 + Math.random() * 2 : 0, rpm: startOn ? 0 : 1, at: startOn || null, spin: Math.random() * 6, op: 1 };
    if (startOn) hl.stops.unshift(startOn);                          // (its first stop: where it stands)
    helis.push(hl);
    if (startOn) heliPeople(hl, startOn, false);
    placeHeli(hl);
  }
  // people at a pad on the ground: off the helicopter and away to the square's edge (`off`), or from the edge to it
  function heliPeople(hl, pad, off) {
    if (!pad.ground || !pedLayer) return;
    const n = 1 + (Math.random() < 0.4 ? 1 : 0);
    const edge = () => { const d = pick(['N', 'S', 'E', 'W'].filter(k => { const a = pad.r + DIRVEC[k][0], b = pad.c + DIRVEC[k][1]; return inGrid(a, b) && isRoadCarrier(grid[a][b]); }).concat(['S'])), cx = (pad.c + 0.5) * CELL, cy = (pad.r + 0.5) * CELL, j = (Math.random() - 0.5) * 20;
      return { x: cx + DIRVEC[d][1] * (CELL / 2 - 2) + (DIRVEC[d][0] ? j : 0), y: cy + DIRVEC[d][0] * (CELL / 2 - 2) + (DIRVEC[d][1] ? j : 0) }; };
    for (let i = 0; i < n; i++) {
      const sd = i ? -1 : 1, door = { x: pad.x - Math.sin(hl.hdg) * 4.5 * sd, y: pad.y + Math.cos(hl.hdg) * 4.5 * sd }, out = { x: pad.x - Math.sin(hl.hdg) * 8 * sd, y: pad.y + Math.cos(hl.hdg) * 8 * sd }, e = edge();
      const p = walkStraight(off ? [door, out, e] : [e, out, door], { role: 'passenger' });
      if (p) { p.heli = hl; if (!off) hl.boarding = (hl.boarding || 0) + 1; if (!off) p.onArrive = () => { hl.boarding = Math.max(0, (hl.boarding || 1) - 1); }; }
    }
  }
  function placeHeli(hl) {
    const alt = Math.max(0, hl.h) / 78, sc = 1 + 0.45 * alt, ox = 1 + alt * 20, oy = 1 + alt * 15, d = hl.hdg * 180 / Math.PI;
    hl.alt = alt;
    hl.body.setAttribute('transform', `translate(${hl.x.toFixed(2)} ${hl.y.toFixed(2)}) rotate(${d.toFixed(1)}) scale(${sc.toFixed(3)})`);
    hl.shadow.setAttribute('transform', `translate(${(hl.x + ox).toFixed(2)} ${(hl.y + oy).toFixed(2)}) rotate(${d.toFixed(1)})`);
    const W = COLS * CELL, H = ROWS * CELL, out = Math.max(0, -hl.x, hl.x - W, -hl.y, hl.y - H);
    hl.op = Math.max(0, Math.min(1, 1 - out / (CELL * 1.2)));
    hl.el.setAttribute('opacity', hl.op.toFixed(3));
    const a = (hl.spin * 180 / Math.PI) % 360;
    [hl.body, hl.shadow].forEach(b => { const r = b.querySelector('.rotor'); if (r) r.setAttribute('transform', `rotate(${a.toFixed(1)})`); });
    const tr = hl.body.querySelector('.trotor'); if (tr) tr.setAttribute('opacity', (0.3 + 0.7 * Math.abs(Math.sin(hl.spin * 3))).toFixed(2));
  }
  function removeHeli(hl) { hl.el.remove(); helis = helis.filter(o => o !== hl); }
  function stepHelis(dt) {
    if (!airLayer) return;
    heliSpawnIn -= dt;
    if (heliSpawnIn <= 0) { heliSpawnIn = 6 + Math.random() * 9; spawnHeli(); }
    helis.slice().forEach(hl => {
      hl.rpm += Math.max(-dt * 0.25, Math.min(dt * 0.5, (hl.phase === 'off' ? 0 : 1) - hl.rpm));
      hl.spin += dt * 34 * hl.rpm;
      const pad = hl.stops[0] || null;
      if (pad && !isHeliport(liveCell(pad.r, pad.c)) && window.HouseCity && HouseCity.padAt) { const q = HouseCity.padAt(pad.r, pad.c); if (q) { pad.x = q.x; pad.y = q.y; pad.h = q.h; pad.ground = !(q.h > 1); } }   // (a roof's pad, once its building is up)
      if (hl.phase === 'wait') {
        hl.v = 0;
        if (hl.rpm > 0.95 && !(hl.boarding > 0)) hl.wait -= dt;
        if (hl.wait <= 0) { hl.stops.shift(); hl.at = null; hl.phase = 'lift'; }
      } else if (hl.phase === 'lift') {                            // straight up, off the pad
        if (hl.base == null) hl.base = hl.h;
        const top = hl.base + 14;
        hl.h += HELI.climb * dt * Math.min(1, 0.35 + (hl.h - hl.base) / 6);
        if (hl.h >= top) { hl.phase = 'fly'; hl.base = null; }
      } else if (hl.phase === 'fly') {
        let tx, ty;
        if (pad) { tx = pad.x; ty = pad.y; } else { if (!hl.exit) hl.exit = offMapPoint(); tx = hl.exit.x; ty = hl.exit.y; }
        const dx = tx - hl.x, dy = ty - hl.y, dist = Math.hypot(dx, dy);
        // round the tall buildings it would fly into (not the one it is landing on): pushed off them, and sideways round them
        let wx = dx / (dist || 1), wy = dy / (dist || 1);
        if (!hl.tallAt || hl.tallAt !== gridVer) { hl.tall = tallBuildings(); hl.tallAt = gridVer; }
        const R0 = CELL * 1.05, ux = wx, uy = wy;
        hl.tall.forEach(t => {
          if ((pad && pad.key === t.key) || hl.h > t.top + 16) return;
          const bx = hl.x - t.x, by = hl.y - t.y, d = Math.hypot(bx, by) || 1; if (d > R0 * 1.7 || d > dist + CELL * 0.5) return;
          const k = Math.min(2.5, (R0 * 1.7 - d) / (R0 * 0.6)), sd = (-uy * -bx + ux * -by) > 0 ? -1 : 1;      // (the side away from it)
          wx += bx / d * k + -uy * sd * k * 1.3; wy += by / d * k + ux * sd * k * 1.3;
        });
        const want = Math.atan2(wy, wx), err = angleDiff(hl.hdg, want);
        hl.hdg += Math.max(-HELI.turn * dt, Math.min(HELI.turn * dt, err));
        const vWant = Math.min(HELI.v, pad ? Math.sqrt(2 * HELI.accel * 0.8 * Math.max(0, dist - 0.5)) : HELI.v) * Math.max(0.15, Math.cos(Math.min(1.5, Math.abs(err))));
        hl.v += Math.max(-HELI.accel * 1.2 * dt, Math.min(HELI.accel * dt, vWant - hl.v));
        let hWant = pad && dist < 20 ? pad.h + 12 : Math.max(HELI.cruise, (pad ? pad.h : 0) + 26);
        hl.tall.forEach(t => { if (!(pad && pad.key === t.key) && hl.h > t.top + 4 && Math.hypot(hl.x - t.x, hl.y - t.y) < CELL * 1.25) hWant = Math.max(hWant, t.top + 14); });   // (already over it: it stays over it)
        hl.h += Math.max(-HELI.climb * 0.8 * dt, Math.min(HELI.climb * dt, hWant - hl.h));
        hl.x += Math.cos(hl.hdg) * hl.v * dt; hl.y += Math.sin(hl.hdg) * hl.v * dt;
        if (pad && dist < 1.6 && hl.v < 3) { hl.phase = 'land'; hl.v = 0; }
        if (!pad && dist < 8) { removeHeli(hl); return; }
      } else if (hl.phase === 'land') {                            // straight down onto the pad
        hl.x += (pad.x - hl.x) * Math.min(1, dt * 2); hl.y += (pad.y - hl.y) * Math.min(1, dt * 2);
        const above = hl.h - pad.h;
        hl.h -= Math.min(above, Math.max(2.2, Math.min(HELI.climb * 0.7, above * 0.9)) * dt);
        if (above <= 0.02) { hl.h = pad.h; hl.phase = 'wait'; hl.at = pad; hl.wait = 4 + Math.random() * 4; heliPeople(hl, pad, true); if (Math.random() < 0.6) setTimeout(() => { if (helis.includes(hl) && hl.phase === 'wait') heliPeople(hl, pad, false); }, 1200); }
      }
      placeHeli(hl);
    });
  }

  /* ── 🏊 Swimmers at the beach ──
     Now and then someone on a sand square goes for a swim: only where the water beside it is more than two squares wide
     (a beach, not a stream), out into it a little way, a pause treading water, a swim about, and back to the sand.
     (The 3D map draws them swimming wherever the water is too deep to stand in: house-city-three.js swimAt.) */
  const isWet = cell => !!cell && (cell.kind === 'river' || cell.terrain === 'water');
  let beachMemo = { ver: -1, spots: [] }, swimSpawnIn = 4;
  function beachSpots() {
    if (beachMemo.ver === gridVer) return beachMemo.spots;
    const spots = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const g = grid[r][c]; if (g.kind || g.terrain !== 'sand') continue;
      ['N', 'S', 'E', 'W'].forEach(d => {
        const [dr, dc] = DIRVEC[d]; let n = 0;
        while (inGrid(r + dr * (n + 1), c + dc * (n + 1)) && isWet(grid[r + dr * (n + 1)][c + dc * (n + 1)])) n++;
        if (n >= 3) spots.push({ r, c, dr, dc, n });
      });
    }
    return (beachMemo = { ver: gridVer, spots }).spots;
  }
  function spawnSwimmer() {
    const spots = beachSpots();
    if (!spots.length || !pedLayer || peds.filter(q => q.swim).length >= 4) return;
    const b = pick(spots), cx = (b.c + 0.5) * CELL, cy = (b.r + 0.5) * CELL, side = { x: -b.dc, y: b.dr };      // (across the way into the water)
    const at = (along, across) => ({ x: cx + b.dc * along + side.x * across, y: cy + b.dr * along + side.y * across });
    // out no further than the shore side of the first water square: the ships keep to its lane (SHIP_LANE either side of the middle)
    // (and the boats keep out of that square where they can: buildWaterGraph)
    const reach = CELL - SHIP_LANE - 3;
    const j = (Math.random() - 0.5) * 30, out = CELL * 0.5 + (reach - CELL * 0.5) * (0.6 + 0.25 * Math.random()), far = Math.min(reach, out + 5 * Math.random());
    const pts = [at(-6 + Math.random() * 10, j), at(CELL * 0.5 + 4, j * 0.8), at(out, j * 0.6), at(far, j * 0.6 + (Math.random() - 0.5) * 30), at(out * 0.8, -j * 0.4), at(CELL * 0.5 + 4, -j * 0.5), at(-4 + Math.random() * 8, -j * 0.7)];
    const ped = walkStraight(pts, { role: 'swimmer' }); if (!ped) return;
    ped.swim = true; ped.speed = 3.6 + Math.random();
    let s0 = 0; for (let i = 1; i <= 2; i++) s0 += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    ped.swimPause = { s: s0, dur: 3 + Math.random() * 5, until: null };                                  // (a while treading water, out there)
  }
  function stepSwimmers(dt) {
    if (!pedLayer) return;
    swimSpawnIn -= dt;
    if (swimSpawnIn <= 0) { swimSpawnIn = 5 + Math.random() * 8; spawnSwimmer(); }
  }
  // the map changed: a helicopter whose pad went away takes off (or, still on its way, flies on to the next, or away)
  function checkHelis() {
    const keys = new Map(heliPads().map(p => [p.key, p]));
    helis.forEach(hl => {
      const gone = p => !keys.has(p.key) || Math.hypot(keys.get(p.key).x - p.x, keys.get(p.key).y - p.y) > 2 || Math.abs(keys.get(p.key).h - p.h) > 2;
      if (hl.phase === 'wait' && hl.stops[0] && gone(hl.stops[0])) { hl.wait = 0; }
      hl.stops = hl.stops.filter((p, i) => (i === 0 && hl.phase === 'wait') || !gone(p));
    });
  }

  function stepTraffic(t) {
    rafId = 0;
    if (!trafficOn) return;
    const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0); lastT = t; clock += dt;
    ensureLayers();
    syncOverlay();

    // map edited? vehicles whose route changed leave; signals and graphs are rebuilt
    const sig = gridSignature();
    if (sig !== netSig) {
      rebuildNetwork(); netSig = sig;
      buildTunnelMask();
      checkPlanes(); checkHelis();
      const ends = roadEndpoints();
      vehicles.slice().forEach(v => {
        if (v.type === 'road' && v.parked) { if (!hostValid(v.park.host)) removeVehicle(v); return; }
        if (v.type === 'road' && v.park) { releaseStall(v); v.park = null; v.fadeOut = !!(v.trip && v.trip.to && v.trip.to.kind === 'outlet'); }
        if (v.type === 'road' && v.hail) { v.hail.ped.hailTaxi = null; v.hail = null; }
        if (v.type === 'road') { v.drop = null; v.busAt = null; }
        if (v.type === 'road' && v.trip && v.trip.pts) { if (!rerouteRoad(v, ends)) { removeVehicle(v); return; } if (v.rkind === 'bus') v.busStops = busStopsFor(v); if (v.passenger) planDrop(v); }
        else if (v.cells.some(([r, c, k]) => !inGrid(r, c) || grid[r][c].kind !== k)) removeVehicle(v);
      });
      peds.slice().forEach(p => {
        const stopGone = p.waitBus && (() => { const [r, c] = p.waitBus.split(',').map(Number); return !inGrid(r, c) || grid[r][c].symbol !== STOP_SYMBOL; })();
        if (stopGone || p.cells.some(([r, c, k]) => !inGrid(r, c) || grid[r][c].kind !== k)) removePed(p);
      });
      // the blocks were redrawn: trains still running pick up the new signals
      railOccupancy();
      vehicles.forEach(v => { if (v.type === 'train' && v.trip) signalTrain(v, false); });
    }

    roadSpawnIn -= dt; trainSpawnIn -= dt;
    if (roadSpawnIn <= 0) { roadSpawnIn = 0.6 + Math.random() * 1.4; spawnRoadVehicle(); }
    if (trainSpawnIn <= 0) { trainSpawnIn = 3 + Math.random() * 4; spawnTrain(); }
    shipSpawnIn -= dt;
    if (shipSpawnIn <= 0) { shipSpawnIn = 4 + Math.random() * 5; spawnShip(); }
    stepPlanes(dt);
    stepHelis(dt);
    stepSwimmers(dt);

    railOccupancy();
    stepPeds(dt);
    vehicles.slice().forEach(v => {
      if (v.type === 'ship') { stepShip(v, dt); return; }
      const total = v.sm[v.sm.length - 1].s;
      if (v.cooldown > 0) v.cooldown -= dt;
      if (v.type === 'road' && v.parked) { stepParked(v, dt, total); return; }

      // backing up: slowly, for a short way, never past a stop line it has
      // already crossed (or out of the place it came from), and stopping at
      // once if anything comes up behind
      if (v.reversing > 0) {
        const minS = Math.max(v.fadeIn ? v.fade : 0, v.stopIdx > 0 ? v.stops[v.stopIdx - 1].s + 1 : 0);
        const step = Math.min(v.reverseSpeed * dt, v.reversing, v.s - minS);
        if (step <= 0 || blockedBehind(v)) v.reversing = 0;
        else { v.s -= step; v.reversing -= step; }
        v.vel = 0;
        if (v.reversing <= 0) {          // done backing up: stand still a while before going on
          v.reversing = 0;
          v.holdFor = patienceTime(v.patience) * 1.5;
          v.cooldown = v.holdFor + 1.2;
        }
        v.stopped = false;
        placeUnits(v, total);
        return;
      }

      // pulling out of a place but the way is blocked: go back in and try another time,
      // instead of waiting half-faded in the doorway
      if (v.retreating || (v.fadeIn && v.s < v.fade && v.type === 'road' && v.s > 0 && blockedAhead(v))) {
        v.retreating = true;
        v.s = Math.max(0, v.s - REVERSE_SPEED * 1.5 * dt);
        if (v.s <= 0) { removeVehicle(v); return; }
        v.stopped = false;
        placeUnits(v, total);
        return;
      }

      // standing still after backing up
      if (v.holdFor > 0) {
        v.holdFor -= dt;
        v.vel = 0;
        v.stopped = true;
        placeUnits(v, total);
        return;
      }

      let desired = v.speed, limitS = Infinity, mustMeet = false;
      if (v.type === 'road') {                         // put their foot down on the highway
        const q = sampleAt(v.sm, Math.max(0, v.s)), hr = Math.floor(q.y / CELL), hc = Math.floor(q.x / CELL);
        if (inGrid(hr, hc) && (grid[hr][hc].kind === 'highway' || /^foothighway-/.test(grid[hr][hc].special || '') ||
            (isOverpass(grid[hr][hc]) && v.trip && v.trip.keys.includes('H:' + hr + ',' + hc)))) desired *= 1.5;
      }
      v.atSignal = false;
      // road vehicles: brake smoothly for a stop line whose signal says stop
      // (looking ahead far enough to stop from full speed at its own braking rate)
      if (v.type === 'road') {
        while (v.stopIdx < v.stops.length && v.s > v.stops[v.stopIdx].s + 0.5) v.stopIdx++;
        const st = v.stops[v.stopIdx];
        const lookAhead = v.vel * v.vel / (2 * v.brake) + 4;
        if (st && st.s - v.s < lookAhead + 1) {
          const light = signalFor(st.r, st.c, st.side);
          const atLine = st.s - v.s < Math.max(2.5, v.vel * v.vel / (2 * v.brake * 1.6)); // too close to stop for a yellow
          if (light === 'r' || (light === 'y' && !atLine) || !boxClear(v, st)) {
            const d = Math.max(0, st.s - v.s);
            desired = Math.min(desired, Math.sqrt(2 * v.brake * d));
            limitS = Math.max(v.s, st.s);
            v.atSignal = d < 0.5;
          }
        }
      }
      // trains: stop at a signal that won't clear (and give up if it never does)
      if (v.type === 'train' && v.sigs) {
        const lim = trainSignalLimit(v);
        if (lim) {
          desired = Math.min(desired, Math.sqrt(2 * v.brake * Math.max(0, lim.s - v.s)));
          limitS = Math.min(limitS, lim.s);
          v.sigWait = v.vel < 0.5 ? v.sigWait + dt : 0;
          if (v.sigWait > TRAIN_GIVE_UP) { removeVehicle(v); return; }
        } else v.sigWait = 0;
      }
      // crawl round a U-turn, braking for it in good time
      if (v.sm.uturns) for (const u of v.sm.uturns) {
        if (v.s > u.s1) continue;
        desired = Math.min(desired, Math.sqrt(UTURN_SPEED * UTURN_SPEED + 2 * v.brake * 0.8 * Math.max(0, u.s0 - v.s)));
        break;
      }
      // parking, a taxi fare, a bus stop: brake to a stop there
      if (v.type === 'road') {
        const hold = scriptHold(v, total);
        if (hold !== null) {
          desired = Math.min(desired, Math.sqrt(2 * v.brake * Math.max(0, hold - v.s)));
          limitS = Math.min(limitS, Math.max(v.s, hold));
        }
      }
      // whatever is ahead: ease off inside half a car length, stop at a quarter
      const arriving = v.fadeOut && total - v.s < v.fade;
      const g = arriving ? null : gapAhead(v);
      const squeeze = v.waited >= GIVE_UP_AFTER;               // stuck for ages: nudge through
      if (g && !squeeze) {
        desired = Math.min(desired, gapSpeed(v, g));
        mustMeet = g.gap < BRAKE_GAP;
      }
      applyInertia(v, desired, dt, mustMeet);
      let target = Math.min(v.s + v.vel * dt, limitS);
      if (g && !squeeze) target = Math.min(target, v.s + Math.max(0, g.gap - MIN_GAP));
      if (target - v.s < v.vel * dt - 1e-6) v.vel = Math.max(0, (target - v.s) / dt);   // a hard limit took over
      const stuck = !!(g && !squeeze && g.gap <= MIN_GAP + 0.6 && v.vel < 0.5);
      v.waitingFor = stuck ? g.veh : null;
      if (stuck) v.waited += dt;
      else if (v.vel > 0.5) v.waited = 0;
      // stuck behind someone (not just waiting at a light) for too long → back up a bit
      if (v.canReverse) {
        v.stuckFor = (stuck && !queuedAtSignal(v)) ? v.stuckFor + dt : 0;
        if (v.stuckFor > patienceTime(v.patience) && v.cooldown <= 0 && !blockedBehind(v)) {
          v.reversing = 6 + Math.random() * 8;
          v.stuckFor = 0; v.waited = 0;
        }
      }
      v.stopped = v.vel < 0.3;
      v.s = target;
      if (v.s >= total + v.length) { removeVehicle(v); return; }
      if (v.type === 'road') { afterMove(v, dt, total); if (!vehicles.includes(v)) return; }

      placeUnits(v, total);
    });
    updateSignals();
    updateRailSignals();
    updatePedSignals();
    updateTrails();
    rafId = requestAnimationFrame(stepTraffic);
  }

  // each unit rides the route at its own distance behind the front;
  // units not yet out of (or already into) a place, station or tunnel are hidden
  // a road vehicle on an overpass's highway deck is drawn above the deck;
  // everywhere else (including under the deck) it stays in the usual layer
  function deckLayerFor(v) {
    if (v.type !== 'road' || !v.trip || !deckVehLayer) return vehLayer;
    const q = sampleAt(v.sm, Math.max(0, v.s)), r = Math.floor(q.y / CELL), c = Math.floor(q.x / CELL);
    return inGrid(r, c) && isOverpass(grid[r][c]) && v.trip.keys.includes('H:' + r + ',' + c) ? deckVehLayer : vehLayer;
  }
  function placeUnits(v, total) {
      const tun = inTunnel(v), lay = tun ? tunnelVehLayer : deckLayerFor(v);
      if (lay && v.el.parentNode !== lay) lay.appendChild(v.el);
      const pull = v.pull || 0;
      v.units.forEach((u, i) => {
        const su = v.s - u.back, q = sampleAt(v.sm, su);
        const p = pull ? { x: q.x - q.hy * pull, y: q.y + q.hx * pull, hx: q.hx, hy: q.hy, hid: q.hid, s: q.s } : q;
        Object.assign(u, { x: p.x, y: p.y, hx: p.hx, hy: p.hy });
        let op = (su < 0 || su > total || (p.hid && !tun)) ? 0 : 1;   // in a tunnel the mask hides it, right at the portal
        if (op) { if (v.fadeIn) op = Math.min(op, su / v.fade); if (v.fadeOut) op = Math.min(op, (total - su) / v.fade); }
        op = Math.max(0, Math.min(1, op));
        u.on = op > 0.05;
        u.solid = op > 0.99;
        if (i === 0) v.pos = p;
        const ops = op.toFixed(2);
        if (u._op !== ops) { u._op = ops; u.el.setAttribute('opacity', ops); }
        if (op > 0) {                                     // (an invisible unit is not moved: nothing to repaint)
          const tf = `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${(Math.atan2(p.hy, p.hx) * 180 / Math.PI).toFixed(1)})`;
          if (u._tf !== tf) { u._tf = tf; u.el.setAttribute('transform', tf); }
        }
      });
      // rear lamps: white while backing up, bright red while standing still, dim while driving
      const lamp = v.reversing > 0 || v.backingOut ? 'rev' : v.stopped ? 'brake' : 'off';
      if (v.type === 'road' && v.tailShown !== lamp) {
        v.tailShown = lamp;
        v.el.querySelectorAll('[data-tail]').forEach(t => t.setAttribute('fill', TAIL[lamp]));
      }
  }

  function updateSignals() {
    // update the lamps that changed
    const flash = Math.floor(clock * 2) % 2; // level-crossing lamps alternate twice a second
    signals.forEach(sg => {
      if (sg.crossing) {
        const st = crossingActive(sg.r, sg.c) ? 'f' + flash : 'off';
        if (st === sg.shown) return;
        sg.shown = st;
        sg.lamps.left.setAttribute('fill', st === 'f0' ? LAMP_ON.r : LAMP_OFF.r);
        sg.lamps.right.setAttribute('fill', st === 'f1' ? LAMP_ON.r : LAMP_OFF.r);
        return;
      }
      const st = junctionLight(sg.r, sg.c, sg.side);
      if (sg.count) {
        const n = String(Math.ceil(junctionRemaining(sg.r, sg.c, sg.side))), key = st + n;
        if (key !== sg.countShown) { sg.countShown = key; sg.count.textContent = n; sg.count.setAttribute('fill', LAMP_ON[st]); }
      }
      if (st === sg.shown) return;
      sg.shown = st;
      ['r', 'y', 'g'].forEach(k => sg.lamps[k].setAttribute('fill', k === st ? LAMP_ON[k] : LAMP_OFF[k]));
    });
  }

  function setTraffic(on) {
    trafficOn = on;
    if (CITY_CFG.traffic === 'auto') { try { localStorage.setItem('city-playground-traffic', on ? 'on' : 'off'); } catch (e) { /* ignore */ } }
    if (on) { lastT = 0; netSig = ''; if (!rafId) rafId = requestAnimationFrame(stepTraffic); }
    else {
      if (rafId) cancelAnimationFrame(rafId); rafId = 0;
      vehicles.forEach(v => v.el.remove()); vehicles = []; clearPeds(); pedSigs = []; parkSpots = {};
      planes.forEach(pl => pl.el.remove()); planes = [];
      helis.forEach(hl => hl.el.remove()); helis = [];
      if (sigLayer) sigLayer.innerHTML = ''; signals = []; railSigs = {}; resv = {}; occ = {};
      if (bridgeLayer) bridgeLayer.innerHTML = '';
      if (trailLayer) trailLayer.innerHTML = ''; trails = [];
      removeOverlay();
    }
  }
  const lightStyleSel = UI('lightStyle');
  lightStyleSel.value = lightStyle;
  lightStyleSel.addEventListener('change', () => {
    lightStyle = lightStyleSel.value;
    try { localStorage.setItem('city-playground-lights2', lightStyle); } catch (e) { /* ignore */ }
    netSig = '';                                         // redraw every signal on the next frame
  });
  const trafficToggle = UI('trafficToggle');
  trafficToggle.checked = trafficOn;
  trafficToggle.addEventListener('change', () => setTraffic(trafficToggle.checked));
  if (trafficOn) rafId = requestAnimationFrame(stepTraffic);

  /* ═══════════════ HOTBAR (bottom toolbar) ═══════════════ */
  // Six tool slots plus 🤏 Size. Build, Path, Label and Pin each own a
  // drawer that opens above the hotbar; Road and Water have none. Tapping
  // the tool that's already selected hides/shows its drawer, so it can be
  // tucked away when it covers the part of the map you're working on.
  const DRAWER_TOOLS = ['build', 'water', 'path', 'label', 'pin'];
  const toolSlots = Array.from(document.querySelectorAll('.slot[data-tool]'));
  const drawers = {};
  DRAWER_TOOLS.forEach(t => { drawers[t] = UI('drawer-' + t); });
  let drawerOpen = false;

  // Picking up a chip from a drawer collapses that drawer so it doesn't
  // cover the squares you want to drop on. While the drag is still going,
  // the drawer is only made invisible (not display:none), because the
  // chip being dragged lives inside it and keeps the pointer captured;
  // once the chip is dropped it's hidden properly. Tap the tool again
  // to bring the drawer back.
  let dragHidingDrawer = false;
  function collapseDrawerForDrag() {
    if (!drawerOpen) return;
    drawerOpen = false;
    dragHidingDrawer = true;
    renderDrawers();
  }
  function endDrawerDrag() {
    if (!dragHidingDrawer) return;
    dragHidingDrawer = false;
    renderDrawers();
  }

  function renderDrawers() {
    DRAWER_TOOLS.forEach(t => {
      const show = drawerOpen && currentTool === t;
      const d = drawers[t];
      if (show) { d.hidden = false; d.style.visibility = ''; }
      else if (dragHidingDrawer && !d.hidden) { d.style.visibility = 'hidden'; }
      else { d.hidden = true; d.style.visibility = ''; }
    });
    toolSlots.forEach(btn => {
      if (btn.hasAttribute('aria-controls')) {
        btn.setAttribute('aria-expanded', String(drawerOpen && btn.dataset.tool === currentTool));
      }
    });
    if (drawerOpen && currentTool === 'label' && window.matchMedia('(pointer: fine)').matches) {
      labelTextInput.focus({ preventScroll: true });
    }
  }

  // Water slot: shows whichever brush is picked in its drawer
  const BRUSH_FACE = { water: ['🌊', 'Water'], grass: ['🟩', 'Grass'], dirt: ['🟫', 'Dirt'], sand: ['🟨', 'Sand'], snow: ['⬜', 'Snow'], raise: ['⛰️', 'Raise'] };
  const waterSlot = UIslot('water');
  function selectBrush(b) {
    waterBrush = b;
    document.querySelectorAll('#brushRow .brush').forEach(el => el.setAttribute('aria-checked', String(el.dataset.brush === b)));
    waterSlot.querySelector('.slot-emoji').textContent = BRUSH_FACE[b][0];
    waterSlot.querySelector('.slot-word').textContent = BRUSH_FACE[b][1];
    const ro = document.getElementById('raiseOpts'); if (ro) ro.hidden = b !== 'raise';         // (the Raise/Lower tool's own settings)
    document.body.classList.toggle('raise-tool', b === 'raise');
  }
  document.querySelectorAll('#brushRow .brush').forEach(el => el.addEventListener('click', () => selectBrush(el.dataset.brush)));

  const roadSlot = UIslot('road');
  function renderRoadSlot() {
    const face = { road: ['🛣️', 'Road', 'Road — tap again for railroad'], rail: ['🛤️', 'Railroad', 'Railroad — tap again for highway'],
                   highway: ['🏎️', 'Highway', 'Highway — tap again for road'] }[roadMode];
    roadSlot.querySelector('.slot-emoji').textContent = face[0];
    roadSlot.querySelector('.slot-word').textContent = face[1];
    roadSlot.title = face[2];
  }

  function setTool(tool) {
    if (tool === currentTool) {
      // same slot again → toggle its drawer; the Road slot instead
      // flips between road and railroad
      if (DRAWER_TOOLS.includes(tool)) { drawerOpen = !drawerOpen; renderDrawers(); }
      if (tool === 'road') { roadMode = { road: 'rail', rail: 'highway', highway: 'road' }[roadMode]; renderRoadSlot(); }
      return;
    }
    currentTool = tool;
    drawerOpen = DRAWER_TOOLS.includes(tool);
    document.body.classList.toggle('map-pannable', tool === 'path' || tool === 'pin');
    toolSlots.forEach(btn => {
      const on = btn.dataset.tool === tool;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    if (tool !== 'path' && pendingStart) {
      // restore the pending-start highlight, same as a completed/cancelled click would
      const p = pendingStart;
      setKind(p.r, p.c, 'building', { symbol: grid[p.r][p.c].symbol });
      pendingStart = null;
    }
    updatePathStatus();
    renderDrawers();
  }

  toolSlots.forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn._dragEndedAt && performance.now() - btn._dragEndedAt < 350) return; // that was a drag from the slot, not a tap
      setTool(btn.dataset.tool);
    });
  });
  attachBuildSlotDrag(UIslot('build'));
  attachPaintSlotDrag(UIslot('road'), 'road'); attachPaintSlotDrag(UIslot('water'), 'water');

  document.querySelectorAll('.drawer-close').forEach(btn => {
    btn.addEventListener('click', () => { drawerOpen = false; renderDrawers(); });
  });

  // ⚙️ Options opens a dialog rather than becoming the current tool.
  const optionsDialog = UI('optionsDialog');
  const fileStatus = UI('fileStatus');
  function setFileStatus(msg, isError) {
    fileStatus.textContent = msg || '';
    fileStatus.classList.toggle('is-error', !!isError);
  }
  function openOptionsDialog() {
    colsSelect.value = COLS;
    rowsSelect.value = ROWS;
    setFileStatus('');
    optionsDialog.showModal();
  }
  UI('optionsSlot').addEventListener('click', openOptionsDialog);
  UI('optionsCloseX').addEventListener('click', () => optionsDialog.close());
  optionsDialog.addEventListener('click', (e) => { if (e.target === optionsDialog) optionsDialog.close(); }); // backdrop

  /* ═══════════════ SAVE / OPEN (JSON file) ═══════════════ */
  // File format, version 1:
  // { app: "city-playground", version: 1, cols, rows,
  //   cells:  [{ r, c, kind, symbol?, special?, pin? }]   (non-empty squares only)
  //   labels: [{ text, x, y, orientation: "h" | "v" }]    (SVG units)
  //   paths:  [{ start: {r,c}, end: {r,c}, color }] }     (re-routed on open)
  const SAVE_APP = 'city-playground', SAVE_VERSION = 1;

  function serializeCity() {
    const cells = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        if (!cell.kind && !cell.terrain) continue;
        const out = { r, c, kind: cell.kind || null };
        if (cell.terrain) out.terrain = cell.terrain;
        if (cell.kind === 'building') { out.symbol = cell.symbol; if (cell.pin) out.pin = cell.pin; }
        if (cell.kind === 'special') out.special = cell.special;
        if (cell.lights) out.lights = cell.lights;
        cells.push(out);
      }
    }
    const labels = activeLabels.filter(l => !l.street).map(({ group }) => {
      const t = group.querySelector('text');
      return {
        text: t.textContent,
        x: Number(t.getAttribute('x')), y: Number(t.getAttribute('y')),
        orientation: t.hasAttribute('transform') ? 'v' : 'h'
      };
    });
    const paths = activePaths.filter(p => p.request).map(p => p.request);
    const out = { app: SAVE_APP, version: SAVE_VERSION, savedAt: new Date().toISOString(), cols: COLS, rows: ROWS, cells, labels, paths }, hs = heightsOut();
    if (hs) out.heights = hs;
    return out;
  }

  function timestampForFilename(d) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
  }

  async function saveCity() {
    const json = JSON.stringify(serializeCity(), null, 2);
    const filename = `city-playground-${timestampForFilename(new Date())}.json`;
    const blob = new Blob([json], { type: 'application/json' });

    // Where the browser supports it, show a real "Save as" dialog with
    // the default name filled in; otherwise fall back to a download.
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: 'City Playground file', accept: { 'application/json': ['.json'] } }]
        });
        const w = await handle.createWritable();
        await w.write(blob); await w.close();
        setFileStatus(`Saved as ${handle.name}.`);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return; // user cancelled
        // e.g. not allowed inside an iframe — use a plain download instead
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFileStatus(`Downloaded ${filename}.`);
  }

  // Checks a parsed file and returns a clean copy, or throws with a
  // short, friendly reason. Anything unknown is skipped, not trusted.
  function validateCity(data) {
    if (!data || typeof data !== 'object' || data.app !== SAVE_APP) throw new Error("This isn't a City Playground file.");
    if (typeof data.version !== 'number' || data.version > SAVE_VERSION) throw new Error('This file was made by a newer version of the playground.');
    const cols = Math.round(Number(data.cols)), rows = Math.round(Number(data.rows));
    if (!(cols >= 3 && cols <= 24 && rows >= 3 && rows <= 24)) throw new Error('The grid size in this file is not valid.');
    const pinKeys = PIN_COLORS.map(p => p.key), colorNames = PATH_COLORS.map(p => p.name);
    const inGrid = (r, c) => Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < rows && c >= 0 && c < cols;
    // ground colour is stored per square and is independent of what's on it
    const terrain = (Array.isArray(data.cells) ? data.cells : [])
      .filter(x => x && inGrid(x.r, x.c) && Object.prototype.hasOwnProperty.call(TERRAINS, x.terrain))
      .map(x => ({ r: x.r, c: x.c, terrain: x.terrain }));
    const cells = (Array.isArray(data.cells) ? data.cells : []).filter(x => x && inGrid(x.r, x.c)).map(x => {
      if (x.kind === 'building' && typeof x.symbol === 'string' && x.symbol.length <= 16)
        return { r: x.r, c: x.c, kind: 'building', symbol: x.symbol, pin: pinKeys.includes(x.pin) ? x.pin : null };
      if (x.kind === 'special' && Object.prototype.hasOwnProperty.call(SPECIAL_TYPES, x.special))
        return { r: x.r, c: x.c, kind: 'special', special: x.special };
      if (x.kind === 'road' && LIGHT_STYLES.includes(x.lights)) return { r: x.r, c: x.c, kind: 'road', lights: x.lights };
      if (['road', 'highway', 'rail', 'river'].includes(x.kind)) return { r: x.r, c: x.c, kind: x.kind };
      return null;
    }).filter(Boolean);
    const maxX = cols * CELL, maxY = rows * CELL;
    const labels = (Array.isArray(data.labels) ? data.labels : []).filter(l =>
      l && typeof l.text === 'string' && l.text.trim() && isFinite(l.x) && isFinite(l.y)
    ).map(l => ({
      text: l.text.slice(0, 60),
      x: Math.min(maxX, Math.max(0, Number(l.x))), y: Math.min(maxY, Math.max(0, Number(l.y))),
      orientation: l.orientation === 'v' ? 'v' : 'h'
    }));
    const paths = (Array.isArray(data.paths) ? data.paths : []).filter(p =>
      p && p.start && p.end && inGrid(p.start.r, p.start.c) && inGrid(p.end.r, p.end.c) && colorNames.includes(p.color)
    ).map(p => ({ start: { r: p.start.r, c: p.start.c }, end: { r: p.end.r, c: p.end.c }, color: p.color }));
    // the hills: a height for every corner, or none
    const hs = Array.isArray(data.heights) && data.heights.length === (cols + 1) * (rows + 1) && data.heights.every(v => typeof v === 'number' && isFinite(v)) ? data.heights.slice() : null;
    return { cols, rows, cells, labels, paths, terrain, heights: hs };
  }

  function loadCity(city) {
    clearAllPaths();
    activeLabels.length = 0;          // their SVG goes with the rebuild below
    COLS = city.cols; ROWS = city.rows;
    grid = makeEmptyGrid(ROWS, COLS); gridVer++;
    buildGridDOM();
    // buildings first, then everything else, so roads and track
    // render already knowing which squares are places
    const order = x => x.kind === 'building' ? 0 : 1;
    city.cells.slice().sort((a, b) => order(a) - order(b)).forEach(x => {
      if (x.kind === 'building') setKind(x.r, x.c, 'building', { symbol: x.symbol });
      else if (x.kind === 'special') setKind(x.r, x.c, 'special', { special: x.special });
      else setKind(x.r, x.c, x.kind);
    });
    city.cells.forEach(x => { if (x.pin) setPin(x.r, x.c, x.pin); if (x.lights && grid[x.r][x.c].kind === 'road') grid[x.r][x.c].lights = x.lights; });
    netSig = '';
    (city.terrain || []).forEach(x => { grid[x.r][x.c].terrain = x.terrain; });
    renderTerrain();
    setHeights(city.heights || null);
    city.labels.forEach(l => createLabel(l.x, l.y, l.text, l.orientation));
    city.paths.forEach(p => {
      // a route only makes sense between two places
      if (grid[p.start.r][p.start.c].kind === 'building' && grid[p.end.r][p.end.c].kind === 'building') {
        computeAndDrawPath(p.start, p.end, p.color);
      }
    });
    colsSelect.value = COLS; rowsSelect.value = ROWS;
    updatePathStatus();
    noteStep();
  }

  /* ═══════════════ UNDO / REDO (the editor) ═══════════════
     A step is everything one gesture changed: a whole stroke of road, a place dragged
     to another square, a cleared map, an opened file, a new grid size. After each
     gesture the city is written down as it would be saved; if it is not what it was,
     that is a step. Going back changes only the squares, labels and routes that are
     different, so the traffic goes on and the rest of the map is not drawn again.
     Buttons ↶ ↷ beside the map's tools (made here), Ctrl/⌘ + Z, Ctrl/⌘ + Shift + Z, Ctrl + Y. */
  const STEPS = 200;
  const steps = { undo: [], redo: [], now: null, used: false, down: new Set(), timer: 0, busy: false, btns: null };
  function cityNow() {
    const s = serializeCity(); delete s.savedAt;
    s.off = [...streetLabelsOff];                       // the street names taken away
    return { text: JSON.stringify(s), namer: streetNamer, ways: activePaths.slice() };      // (the routes as they are drawn: later roads do not change them)
  }
  const stepsShut = () => document.body.classList.contains('is-driving') || !!document.querySelector('dialog[open]');
  function noteStep() {                                 // soon, when the gesture is over
    if (!CITY_CFG.editor || steps.busy || !steps.now) return;
    clearTimeout(steps.timer); steps.timer = setTimeout(keepStep, 0);
  }
  function keepStep() {
    clearTimeout(steps.timer);
    if (steps.down.size || !steps.now || steps.busy) return;
    const now = cityNow();
    if (now.text === steps.now.text) return;
    if (steps.used) { steps.undo.push(steps.now); if (steps.undo.length > STEPS) steps.undo.shift(); steps.redo.length = 0; }      // (a city the page itself opens at the start is not a step)
    steps.now = now; showSteps();
  }
  function goStep(from, to) {
    if (!CITY_CFG.editor || stepsShut() || steps.down.size) return false;
    keepStep(); const s = from.pop(); if (!s) return false;
    to.push(steps.now); steps.busy = true;
    try { restoreCity(s); } finally { steps.busy = false; }
    steps.now = cityNow(); showSteps(); return true;
  }
  const undoStep = () => goStep(steps.undo, steps.redo), redoStep = () => goStep(steps.redo, steps.undo);
  function restoreCity(step) {
    const s = JSON.parse(step.text), was = JSON.parse(cityNow().text), same = k => JSON.stringify(s[k]) === JSON.stringify(was[k]);
    streetNamer = step.namer;
    if (pendingStart) { const p = pendingStart; pendingStart = null; resetChipStyle(p.r, p.c); updatePathStatus(); }
    if (s.cols !== COLS || s.rows !== ROWS) {
      streetLabelsOff.clear(); s.off.forEach(n => streetLabelsOff.add(n));
      loadCity(Object.assign({}, s, { cells: s.cells.filter(x => x.kind), terrain: s.cells.filter(x => x.terrain) }));
      restoreWays(step); drawStreetNames(); return;
    }
    const at = {}; s.cells.forEach(x => { at[x.r + ',' + x.c] = x; });
    const changed = []; let ground = false;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const a = grid[r][c], b = at[r + ',' + c] || {};
      if ((a.terrain || '') !== (b.terrain || '')) { if (b.terrain) a.terrain = b.terrain; else delete a.terrain; ground = true; }
      if ((a.kind || null) !== (b.kind || null) || (a.kind === 'building' && a.symbol !== b.symbol) || (a.kind === 'special' && a.special !== b.special)) changed.push([r, c, b]);
    }
    changed.forEach(([r, c]) => { if (grid[r][c].kind) clearCell(r, c); });
    changed.sort((a, b) => (a[2].kind === 'building' ? 0 : 1) - (b[2].kind === 'building' ? 0 : 1)).forEach(([r, c, b]) => { if (b.kind) setKind(r, c, b.kind, { symbol: b.symbol, special: b.special }); });
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const p = (at[r + ',' + c] || {}).pin || null; if ((grid[r][c].pin || null) !== p) setPin(r, c, p); }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const l = (at[r + ',' + c] || {}).lights; if ((grid[r][c].lights || null) !== (l || null)) { if (l && grid[r][c].kind === 'road') grid[r][c].lights = l; else delete grid[r][c].lights; netSig = ''; } }
    if (ground) renderTerrain();
    if (JSON.stringify(heightsOut()) !== JSON.stringify(s.heights || null)) setHeights(s.heights || null);
    restoreWays(step);
    if (!same('labels')) {
      for (let i = activeLabels.length - 1; i >= 0; i--) if (!activeLabels[i].street) { activeLabels[i].group.remove(); activeLabels.splice(i, 1); }
      s.labels.forEach(l => createLabel(l.x, l.y, l.text, l.orientation));
    }
    streetLabelsOff.clear(); s.off.forEach(n => streetLabelsOff.add(n));
    drawStreetNames();
  }
  function restoreWays(step) {
    [...activePaths].forEach(p => { if (!step.ways.includes(p)) removePath(p); });
    step.ways.forEach(p => { if (!activePaths.includes(p)) activePaths.push(p); if (!p.group.isConnected) getPathLayer().appendChild(p.group); });
    activePaths.sort((a, b) => step.ways.indexOf(a) - step.ways.indexOf(b));
    activePaths.forEach(p => [p.startCell, p.endCell].forEach(q => { if (q && grid[q.r][q.c].kind === 'building') styleChipForPath(q.r, q.c, p.hex); }));
  }
  function showSteps() {
    const b = steps.btns; if (!b) return;
    b.undo.disabled = !steps.undo.length; b.redo.disabled = !steps.redo.length;
  }
  function wireSteps() {
    const tools = document.querySelector('.map-tools'); if (!CITY_CFG.editor || !tools) return;
    const css = document.createElement('style');
    css.textContent = '#mapSteps.map-tools{ flex-direction:row; left:52px; } body.map-full #mapSteps.map-tools{ left:calc(54px + env(safe-area-inset-left, 0px)); }' +
      ' @media (max-width:520px){ #mapSteps.map-tools{ left:40px; } body.map-full #mapSteps.map-tools{ left:calc(45px + env(safe-area-inset-left, 0px)); } } body.is-driving #mapSteps{ display:none; }';
    document.head.appendChild(css);
    const box = document.createElement('div'), mac = /Mac|iPhone|iPad/.test(navigator.platform || ''), key = mac ? '⌘' : 'Ctrl+';
    box.className = 'map-tools'; box.id = 'mapSteps'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Undo and redo');
    const make = (name, d, keys, run) => {
      const b = document.createElement('button'); b.type = 'button'; b.id = name.toLowerCase() + 'Btn'; b.setAttribute('aria-label', name); b.title = name + ' (' + keys + ')';
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; b.addEventListener('click', run); box.appendChild(b); return b;
    };
    steps.btns = { undo: make('Undo', 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', key + 'Z', undoStep), redo: make('Redo', 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', mac ? '⇧⌘Z' : 'Ctrl+Y', redoStep) };
    tools.parentNode.insertBefore(box, tools.nextSibling);
    const W = window, down = e => { steps.used = true; if (e.type === 'pointerdown') steps.down.add(e.pointerId); }, up = e => { steps.down.delete(e.pointerId); noteStep(); };
    W.addEventListener('pointerdown', down, true); W.addEventListener('pointerup', up, true); W.addEventListener('pointercancel', up, true);
    W.addEventListener('blur', () => { steps.down.clear(); });
    ['click', 'change', 'keyup', 'drop'].forEach(t => W.addEventListener(t, noteStep, true));
    W.addEventListener('keydown', e => {
      steps.used = true; const t = e.target, k = (e.key || '').toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || e.altKey || (k !== 'z' && k !== 'y')) return;
      if (t && ((t.tagName === 'INPUT' && !/^(checkbox|radio|range|button)$/.test(t.type)) || t.tagName === 'TEXTAREA' || t.isContentEditable) || stepsShut()) return;       // (typing has its own undo)
      e.preventDefault(); if (k === 'y' || e.shiftKey) redoStep(); else undoStep();
    });
    steps.now = cityNow(); showSteps();
  }

  const loadInput = UI('loadInput');
  UI('saveBtn').addEventListener('click', saveCity);
  UI('loadBtn').addEventListener('click', () => { loadInput.value = ''; loadInput.click(); });
  loadInput.addEventListener('change', () => {
    const file = loadInput.files && loadInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let city;
      try {
        city = validateCity(JSON.parse(reader.result));
      } catch (err) {
        setFileStatus(err instanceof SyntaxError ? "This file couldn't be read — it isn't valid JSON." : err.message, true);
        return;
      }
      loadCity(city);
      optionsDialog.close();
    };
    reader.onerror = () => setFileStatus("This file couldn't be read.", true);
    reader.readAsText(file);
  });

  const helpDialog = UI('helpDialog');
  UI('helpBtn').addEventListener('click', () => helpDialog.showModal());
  UI('helpCloseBtn').addEventListener('click', () => helpDialog.close());
  helpDialog.addEventListener('click', (e) => { if (e.target === helpDialog) helpDialog.close(); }); // backdrop

  // Number keys 1–7 pick a slot, like a game hotbar; Escape hides a drawer.
  const HOTKEYS = ['build', 'road', 'water', 'path', 'label', 'pin', 'options'];
  if (CITY_CFG.editor) document.addEventListener('keydown', (e) => {
    if (optionsDialog.open || helpDialog.open) return; // dialogs handle their own Escape
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (e.key === 'Escape') {
      if (typing) t.blur();
      if (drawerOpen) { drawerOpen = false; renderDrawers(); }
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = Number(e.key);
    if (n >= 1 && n <= HOTKEYS.length) {
      e.preventDefault();
      const target = HOTKEYS[n - 1];
      if (target === 'options') openOptionsDialog();
      else setTool(target);
    }
  });

  // Start on Road without toggling: mark the slot as selected directly.
  currentTool = null;
  if (CITY_CFG.editor) setTool('road');
  else { currentTool = 'path'; document.body.classList.add('map-pannable'); }

  // the 🪧 street names switch in ⚙️ Options (editor only)
  const streetNamesToggle = document.getElementById('streetNamesToggle');
  if (streetNamesToggle) {
    streetNamesToggle.checked = streetNamesOn;
    streetNamesToggle.addEventListener('change', () => setStreetNames(streetNamesToggle.checked));
  }

  wireSteps();

  /* ═══════════════ TERRAIN HEIGHTS (the 3D map's hills; the flat map keeps no account of them) ═══════════════
     A height for every corner of every square: heights[j * (COLS + 1) + i], corner (i across, j down), in map
     units; null: all flat. Between the corners the ground is bilinear. Some squares are heldP:
       flat  every corner the same: water, bridges, tunnels, junctions, bends, the ends of roads, every special
             square (a roundabout, a runway…), and an airport beside its runway (it is as high as the runway);
       ns/ew a straight road, highway or track, graded only along its way: its two corners on each end alike
             (no banking).
     Held corners make classes: corners that must be equal. When the squares change, each class takes the mean
     of its corners; when the Raise/Lower tool moves corners (HouseCity.moveHeights), a class moves as its most
     moved corner does. */
  function gradeOf(r, c) {
    const g = grid[r][c];
    if (g.kind === 'special') return 'flat';
    if (g.kind === 'river' || carriesWater(r, c)) return 'flat';
    if (g.kind === 'road' || g.kind === 'highway' || g.kind === 'rail') {
      const on = g.kind === 'rail' ? railNeighbors(r, c) : roadNeighbors(r, c), ns = on.N || on.S, ew = on.E || on.W;
      return ns && !ew ? 'ns' : ew && !ns ? 'ew' : 'flat';
    }
    if (g.kind === 'building' && g.symbol === PARK_SYMBOL) return 'flat';
    if (g.kind === 'building' && g.symbol === SUBWAY_SYMBOL) return 'flat';
    if (g.kind === 'building' && g.symbol === STOP_SYMBOL) return 'flat';                  // 🚏 a bus stop's shelter stands level              // 🚇 a station's stairs go straight down                // 🌳 a park: level
    if (g.kind === 'building' && g.symbol === AIRPORT_SYMBOL && ['N', 'S', 'E', 'W'].some(d => { const a = r + DIRVEC[d][0], b = c + DIRVEC[d][1]; return inGrid(a, b) && grid[a][b].kind === 'special' && grid[a][b].special === 'runway'; })) return 'flat';
    return 'free';
  }
  // the classes: for each corner, the index of its class's first corner
  function heldClasses() {
    if (heldP && heldVer === gridVer && heldP.length === (COLS + 1) * (ROWS + 1)) return heldP;          // (nothing on the map has changed)
    let sig = COLS + 'x' + ROWS + ':';
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const g = gradeOf(r, c); sig += g === 'free' && lotTile(r, c) ? 'P' : { flat: 'F', free: '.', ns: '|', ew: '-' }[g]; }
    heldVer = gridVer;
    if (heldP && sig === heldSig) return heldP;
    const W = COLS + 1, P = new Int32Array(W * (ROWS + 1)).map((_, i) => i), top = i => { while (P[i] !== i) { P[i] = P[P[i]]; i = P[i]; } return i; }, join = (a, b) => { a = top(a); b = top(b); if (a !== b) P[Math.max(a, b)] = Math.min(a, b); };
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const g = gradeOf(r, c), nw = r * W + c, ne = nw + 1, sw = nw + W, se = sw + 1;
      if (g === 'flat') { join(nw, ne); join(nw, sw); join(nw, se); }
      else if (g === 'ns') { join(nw, ne); join(sw, se); }
      else if (g === 'ew') { join(nw, sw); join(ne, se); }
    }
    for (let i = 0; i < P.length; i++) P[i] = top(i);
    heldWet = new Uint8Array(P.length);                // the classes with water in them: level, and moved only when picked
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c].kind === 'river' || carriesWater(r, c)) heldWet[P[r * W + c]] = 1;
    heldSig = sig; heldP = P;
    if (heights) settleHeights();
    return P;
  }
  function settleHeights() {                           // each class: the mean of its corners (and the parking no steeper than 10%)
    if (!heights) return;
    const moved = meanClasses(), lots = limitLots();
    if (moved || lots) heightsVer++;
  }
  function meanClasses() {
    const P = heldP, sum = new Float64Array(P.length), n = new Int32Array(P.length);
    for (let i = 0; i < P.length; i++) { sum[P[i]] += heights[i]; n[P[i]]++; }
    let moved = false;
    for (let i = 0; i < P.length; i++) { const v = sum[P[i]] / n[P[i]]; if (Math.abs(heights[i] - v) > 1e-6) { heights[i] = v; moved = true; } }
    return moved;
  }
  /* 🅿️ a place's parking spaces are never on a grade over 10%: each of its square's corners within 5% of a square's
     length of their mean (so no two more than 10% apart); the classes are evened out again after, a few times over */
  const LOT_GRADE = 0.1;
  const lotTile = (r, c) => Object.keys(parkingSides(r, c)).length > 0;
  function limitLots() {
    if (!heights || !heldP) return false;
    const W = COLS + 1, half = LOT_GRADE * CELL / 2, list = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (lotTile(r, c)) list.push(r * W + c);
    let moved = false;
    for (let it = 0; it < 10 && list.length; it++) {
      let any = false;
      list.forEach(k => {
        const q = [k, k + 1, k + W, k + W + 1], m = (heights[k] + heights[k + 1] + heights[k + W] + heights[k + W + 1]) / 4;
        q.forEach(i => { const v = Math.max(m - half, Math.min(m + half, heights[i])); if (Math.abs(v - heights[i]) > 1e-4) { heights[i] = v; any = true; } });
      });
      if (!any) break;
      moved = true; meanClasses();
    }
    return moved;
  }
  function heightAt(x, y) {                            // the ground's height at (x, y) of the map
    if (!heights) return 0;
    heldClasses();
    const W = COLS + 1, fx = Math.max(0, Math.min(COLS, x / CELL)), fy = Math.max(0, Math.min(ROWS, y / CELL));
    const i = Math.min(COLS - 1, Math.floor(fx)), j = Math.min(ROWS - 1, Math.floor(fy)), u = fx - i, v = fy - j, k = j * W + i;
    return (heights[k] * (1 - u) + heights[k + 1] * u) * (1 - v) + (heights[k + W] * (1 - u) + heights[k + W + 1] * u) * v;
  }
  /* the Raise/Lower tool: start from `from` (the heights when the drag began, or null), every corner moved by
     dy × its weight (a class by its most weighted corner) → the weights the classes ended up with */
  /* how much each class moves: all of it if one of its corners is picked (weight 1), otherwise the mean of its corners'
     weights — so a hill's edge lifts a junction a little — but water not at all: a river or a lake moves only when picked */
  function classWeights(weights) {
    const P = heldClasses(), N = P.length, sum = new Float32Array(N), n = new Int32Array(N), pick = new Uint8Array(N), out = new Float32Array(N);
    for (let i = 0; i < N; i++) { const w = weights[i] || 0; sum[P[i]] += w; n[P[i]]++; if (w > 0.999) pick[P[i]] = 1; }
    for (let i = 0; i < N; i++) out[i] = pick[P[i]] ? 1 : heldWet && heldWet[P[i]] ? 0 : sum[P[i]] / n[P[i]];
    return out;
  }
  function moveHeights(from, weights, dy) {
    const P = heldClasses(), N = P.length, base = from || heights || new Float32Array(N), cw = classWeights(weights);
    const h = new Float32Array(N), out = new Float32Array(N);
    let any = false;
    for (let i = 0; i < N; i++) { out[i] = cw[i]; h[i] = Math.max(HMIN, Math.min(HMAX, base[i] + dy * out[i])); if (Math.abs(h[i]) > 1e-4) any = true; }
    heights = any ? h : null; if (heights) limitLots(); heightsVer++;
    return out;
  }
  function setHeights(list) {                          // from a file or a step: an array, or null
    const N = (COLS + 1) * (ROWS + 1);
    heights = Array.isArray(list) && list.length === N && list.some(v => v) ? Float32Array.from(list, v => Math.max(HMIN, Math.min(HMAX, +v || 0))) : null;
    heldSig = ''; heldVer = -1; heldClasses(); heightsVer++;
  }
  /* ⛰️ hills for the map as it is (a generated city, say): the same number and amount always give the same hills.
     amount: 'gentle' | 'rolling' | 'steep' (anything else: flat, null). Two layers of smooth noise, with low ground left
     flat here and there, and the land coming down to the water, so rivers and lakes lie in valleys. What has to be
     flat or level (junctions, specials, water, parks, parking) is made so by setHeights. → a list for setHeights */
  const HILL_AMP = { gentle: 16, rolling: 34, steep: 60 };
  function makeHills(seed, amount) {
    const A = HILL_AMP[amount]; if (!A) return null;
    const W = COLS + 1, H = ROWS + 1;
    let st = (Math.imul((seed >>> 0) + 1, 2654435761) ^ 0x9e3779b9) >>> 0;
    const rnd = () => (st = (Math.imul(st, 1664525) + 1013904223) >>> 0) / 4294967296;
    const layer = step => {
      const gw = Math.ceil(W / step) + 2, gh = Math.ceil(H / step) + 2, v = Array.from({ length: gw * gh }, rnd), ox = rnd() * step, oy = rnd() * step, S = t => t * t * (3 - 2 * t);
      return (i, j) => { const x = (i + ox) / step, y = (j + oy) / step, a = Math.floor(x), b = Math.floor(y), u = S(x - a), w = S(y - b), g = (p, q) => v[q * gw + p];
        return (g(a, b) * (1 - u) + g(a + 1, b) * u) * (1 - w) + (g(a, b + 1) * (1 - u) + g(a + 1, b + 1) * u) * w; };
    };
    const big = layer(4.5), small = layer(2.2);
    // how far each corner is from the water, in squares (0: on a water square's corner)
    const far = new Float32Array(W * H).fill(1e9), q = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c].kind === 'river' || carriesWater(r, c)) [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]].forEach(([j, i]) => { if (far[j * W + i]) { far[j * W + i] = 0; q.push(j * W + i); } });
    for (let h = 0; h < q.length; h++) { const k = q[h], i = k % W, j = (k - i) / W; [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([di, dj]) => { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= W || b >= H) return; const d = far[k] + Math.hypot(di, dj); if (d < far[b * W + a] - 1e-6) { far[b * W + a] = d; q.push(b * W + a); } }); }
    const out = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const n = 0.72 * big(i, j) + 0.28 * small(i, j), land = Math.max(0, (n - 0.3) / 0.7), d = far[j * W + i], t = Math.min(1, d / 3);
      out.push(Math.round(A * land * (d > 1e8 ? 1 : t * t * (3 - 2 * t)) * 100) / 100);
    }
    return out;
  }
  function heightsOut() { if (!heights) return null; heldClasses(); return Array.from(heights, v => Math.round(v * 100) / 100); }

  window.HouseCity = {
    layWake, makeHills, heliPads, storeysAt, tallBuildings, waterDrawnAt,
    undo: undoStep, redo: redoStep,
    config: CITY_CFG, loadCity, validateCity, serializeCity: typeof serializeCity === 'function' ? serializeCity : null,
    setTraffic, applyMapView, resetMapView, clearAllPaths, drawPathVisual, setRenderStyle, getRenderStyle,
    setStreetNamer(fn) { streetNamer = fn || defaultStreetNamer; drawStreetNames(); },
    parkingSides, streetName, setStreetNames, redrawStreetNames: drawStreetNames, inFull: streetNameInFull,
    STREET_NAMES, AVENUE_NAMES,
    setObstacles(list) { extraObs = (list || []).slice(); },
    // the free parking spaces in front of place (r, c), on every road it faces:
    // [{ host, i, S (the space's middle), nose (the way a car parked there faces), road: [r, c] }]
    freeStalls(r, c) {
      const out = [];
      if (!grid[r] || !grid[r][c] || grid[r][c].kind !== 'building') return out;
      ['N', 'S', 'E', 'W'].forEach(d => {
        if (NO_CAR_PLACES.has(grid[r][c].symbol)) return;                // (a park has no spaces of its own — but maybe a lot, below)
        if (!parkingSides(r, c)[d]) return;                              // only the spaces drawn (none if it has a lot next door)
        const nr = r + DIRVEC[d][0], nc = c + DIRVEC[d][1];
        if (!inGrid(nr, nc)) return;
        const n = grid[nr][nc];
        if (!(n.kind === 'road' || (n.kind === 'special' && roadConnectsToward(n, OPPOSITE[d])))) return;
        const to = { kind: 'outlet', r, c, dir: d, nrc: [nr, nc], node: cellKey(nr, nc) };
        parkingHosts(to).forEach(host => {
          if (host.lot) return;                        // (lots: below — they need no traffic running)
          const spots = parkSpots[host.key] || (parkSpots[host.key] = new Array(host.size).fill(null));
          spots.forEach((o, i) => {
            const busy = o && !(o.type && o.type !== 'player' && !vehicles.includes(o));
            if (!busy) out.push(Object.assign({ host, i, road: [nr, nc] }, stallGeom(host, i)));
          });
        });
      });
      // its parking lots next door: four bays along the top edge, four along the bottom
      ['N', 'S', 'E', 'W'].forEach(d => {
        const lr = r + DIRVEC[d][0], lc = c + DIRVEC[d][1];
        if (!lotAt(lr, lc)) return;
        const host = { key: `L:${lr},${lc}`, lot: true, r: lr, c: lc, side: OPPOSITE[d], br: r, bc: c, size: 2 * LOT_BAYS };
        const spots = parkSpots[host.key] || (parkSpots[host.key] = new Array(host.size).fill(null));
        spots.forEach((o, i) => {
          const busy = o && !(o.type && o.type !== 'player' && !vehicles.includes(o));
          if (!busy) out.push(Object.assign({ host, i, road: [lr, lc] }, stallGeom(host, i)));
        });
      });
      return out;
    },
    holdStall(st, owner) {
      const sp = parkSpots[st.host.key] || (parkSpots[st.host.key] = new Array(st.host.size).fill(null));
      const o = sp[st.i];
      if (o && o !== owner && !(o.type && o.type !== 'player' && !vehicles.includes(o))) return false;
      sp[st.i] = owner; return true;
    },
    releaseStall(st, owner) { releaseStallOf(st, owner); },
    trafficBodies() {
      const out = [];
      vehicles.forEach(v => { if (v.domain === 'land') v.bodies().forEach(b => out.push(Object.assign({ kind: v.type }, b))); });
      peds.forEach(p => p.bodies().forEach(b => out.push(Object.assign({ kind: 'person', half: b.half || 1.2, hx: b.hx == null ? 1 : b.hx, hy: b.hy || 0 }, b))));
      return out;
    },
    signalAt(r, c, side) { return trafficOn && grid[r] && grid[r][c] ? signalFor(r, c, side) : null; },
    isJunction(r, c) { return junctions.has(cellKey(r, c)); },
    ARM_W, PORTAL_OFF,
    overpassJoin: (r, c) => overpassJoin(r, c),
    tunnelMate: (r, c) => tunnelMate(r, c),            // where the tunnel at (r, c) comes out, or null: it is shut
    get grid() { return grid; }, get rows() { return ROWS; }, get cols() { return COLS; }, CELL,
    // the 3D map's hills (TERRAIN HEIGHTS)
    heightAt, moveHeights, classWeights, setHeights, gradeOf, heldClasses, get heights() { if (heights) heldClasses(); return heights; }, get heightsVersion() { if (heights) heldClasses(); return heightsVer; },
    heightsDone: () => noteStep(),
    raising: () => currentTool === 'water' && waterBrush === 'raise',
  };

