/* house-drive.js — the Backseat Driver car, for the City Playground: drop it on a
   road of the city on the map and drive it (built from the game's own script) */
/* ══════════════════════════════════════════════════════════════════════════
   BACKSEAT DRIVER — the game, on top of house-city.js (the City Playground
   engine, shared with the playground).

   The engine draws the tiles and the street names, keeps the grid and knows
   the road geometry. This script only
     · turns a city number into a city (generateCity), the same on every device,
     · loads it with the engine's own loadCity(),
     · gives the driver a car with pedals and indicators, and
     · gives the passenger a GPS: the route to the next stop.
   The two students are on two screens, so nothing is sent between them: the
   same city number gives both the same streets, the same places and the same
   stops in the same order. The ◀ ▶ beside "Stop 2 of 6" puts a screen back in
   step if one of them gets ahead.

   Levels (LEVELS below; each page builds one of them):
     · EASY   — 8×8, plain roads, no traffic, places with easy names.
     · MEDIUM — 12×12, a river with bridges, a railroad with level crossings
       and a train station, traffic (cars, buses, trains, people, traffic
       lights) that sees this car and that it bumps into, more places.
     · HARD   — 16×16, the full range of places and tiles (to do).
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  // the city generators (easy · medium · hard), shared with the playground: house-citygen.js
  const { LEVELS, generate, toCityData, streetNamer, legManeuvers, makeRng, shuffled, LOT_PLACES, DIRS4, DV, BACK, TO_LEFT, TO_RIGHT } = window.HouseCityGen;
  // 'game': a Backseat Driver page. 'playground': house-drive.js, the same car driven
  // round whatever city is on the City Playground's map (no stops, no passenger)
  // (a page picks the game, and its city, before this script: window.HouseDriveConfig = { mode: 'game', level: 'medium' })
  const DRIVE_CFG = window.HouseDriveConfig || {};
  const MODE = DRIVE_CFG.mode === 'game' ? 'game' : 'playground';
  const LEVEL = MODE === 'game' ? LEVELS[DRIVE_CFG.level || 'easy'] : { key: 'free', traffic: true };


  // (the engine is set up by HouseCityConfig on the page: a map only, no traffic, street names on)
  // (in the playground, the page has only the dashboard: anything else is a stand-in nobody sees)
  const STUBS = {};
  const $ = id => document.getElementById(id) || (MODE === 'game' ? null : (STUBS[id] || (STUBS[id] = document.createElement('div'))));
  const tripDone = () => S.city.stops.length > 0 && S.leg >= S.city.stops.length;
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const the = p => p.home ? 'home' : 'the ' + p.name;

  /* ═══════════════ state ═══════════════ */
  const S = { seed: null, role: null, city: null, leg: 0, screen: 'setup' };

  function seedText(n) { const s = String(n).padStart(6, '0'); return s.slice(0, 3) + ' ' + s.slice(3); }
  function parseSeed(t) { const d = String(t || '').replace(/\D/g, ''); return d.length === 6 ? Number(d) : null; }
  function randomSeed() { return Math.floor(Math.random() * 1000000); }

  /* ═══════════════ setup screen ═══════════════ */
  const seedInput = $('seedInput'), startBtn = $('startBtn');
  function setSeedField(n) { seedInput.value = seedText(n); checkSetup(); }
  seedInput.addEventListener('input', () => {
    const d = seedInput.value.replace(/\D/g, '').slice(0, 6);
    seedInput.value = d.length > 3 ? d.slice(0, 3) + ' ' + d.slice(3) : d;
    checkSetup();
  });
  $('newSeedBtn').addEventListener('click', () => setSeedField(randomSeed()));
  document.querySelectorAll('.role-btn').forEach(b => b.addEventListener('click', () => {
    S.role = b.dataset.role;
    document.querySelectorAll('.role-btn').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    checkSetup();
  }));
  function checkSetup() {
    const ok = parseSeed(seedInput.value) != null && !!S.role;
    startBtn.disabled = !ok;
    $('setupHint').textContent = parseSeed(seedInput.value) == null ? 'Write 6 numbers, or press 🎲.' : !S.role ? 'Choose: driver or passenger.' : 'Ready!';
  }
  startBtn.addEventListener('click', () => {
    const n = parseSeed(seedInput.value);
    if (n == null || !S.role) return;
    startGame(n, S.role, 0);
  });
  $('changeBtn').addEventListener('click', showSetup);

  function showSetup() {
    S.screen = 'setup';
    stopDriving();
    $('setup').hidden = false; $('game').hidden = true;
    if (S.seed != null) seedInput.value = seedText(S.seed);
    document.querySelectorAll('.role-btn').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.role === S.role)));
    checkSetup();
    window.scrollTo(0, 0);
  }

  /* ═══════════════ starting a trip ═══════════════ */
  // ── the activity frame (windscreen + dashboard, or the whole GPS) is never
  // taller or wider than the viewport: the map is square, so its side is the
  // smaller of the free width and the height left over by the frame's chrome
  function fitFrame() {
    if (S.screen !== 'game' || MODE !== 'game') return;
    const wrap = $('mapWrap'), driver = S.role === 'driver';
    const frame = driver ? $('driveFrame') : document.querySelector('.gps');
    // the height the frame may use; set when the window really changes size (see
    // queueFit), not as a phone's address bar slides in and out while scrolling
    const vh = fitSize.h, MARGIN = 12;
    const keepY = window.scrollY;               // measuring shrinks the page for a moment: keep the scroll where it is
    const room = vh - MARGIN * 2;
    frame.classList.remove('side'); frame.style.maxWidth = '';
    const avail = frame.parentElement.clientWidth;
    const pad = driver ? 16 : 20;
    const setSide = s => { wrap.style.width = s + 'px'; wrap.style.maxWidth = '100%'; };
    let side = avail;
    for (let i = 0; i < 3; i++) {               // chrome height depends on the width (wrapping)
      let chrome;
      if (driver) chrome = pad + $('dash').offsetHeight;   // windscreen padding + dashboard
      else {
        const cs = getComputedStyle(frame);
        chrome = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) +
          document.querySelector('.gps-head').offsetHeight + document.querySelector('.gps-foot').offsetHeight;
      }
      side = Math.max(140, Math.floor(Math.min(avail - pad, room - chrome)));
      setSide(side);
      frame.style.maxWidth = Math.min(avail, Math.max(side + pad, driver ? 400 : 340)) + 'px';
    }
    if (driver && fitSize.w > fitSize.h) {
      // a wide, short screen: try wheel | windscreen | pedals in one row
      frame.classList.add('side'); frame.style.maxWidth = '';
      setSide(100);
      const st = frame.querySelector('.steer'), ex = frame.querySelector('.steer-extra'), pe = frame.querySelector('.pedals');
      const sideChrome = Math.max(st.offsetWidth, ex.offsetWidth) + pe.offsetWidth + 24 + 24 + 2;   // gaps + padding
      const s2 = Math.floor(Math.min(avail - sideChrome, room - 16));
      const fits = Math.max(st.offsetHeight + ex.offsetHeight + 8, pe.offsetHeight) + 16 <= room;
      if (fits && s2 > side * 1.15) setSide(s2);
      else { frame.classList.remove('side'); setSide(side); frame.style.maxWidth = Math.min(avail, Math.max(side + pad, 400)) + 'px'; }
    } else if (!driver && fitSize.w > fitSize.h) {
      // a wide, short screen: the map beside the destination and the way
      frame.classList.add('side'); frame.style.maxWidth = '';
      setSide(100);
      const col = Math.max(document.querySelector('.gps-head').offsetWidth, document.querySelector('.gps-foot').offsetWidth);
      const colH = document.querySelector('.gps-head').offsetHeight + document.querySelector('.gps-foot').offsetHeight;
      const s2 = Math.floor(Math.min(avail - col - 12 - pad, room - pad));
      if (colH + pad <= room && s2 > side * 1.15) setSide(s2);
      else { frame.classList.remove('side'); setSide(side); frame.style.maxWidth = Math.min(avail, Math.max(side + pad, 340)) + 'px'; }
    }
    applyMapView();
    if (window.scrollY !== keepY) window.scrollTo(window.scrollX, keepY);
  }
  // Only a real change of window size refits the frame: a new width, or a
  // height change bigger than a phone's address bar. (Refitting as the address
  // bar shows and hides would resize the page under the finger while scrolling.)
  const fitSize = { w: window.innerWidth, h: window.innerHeight };
  let fitQueued = false;
  function queueFit() { if (fitQueued) return; fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fitFrame(); }); }
  function onWinResize() {
    const w = window.innerWidth, h = window.innerHeight;
    if (w === fitSize.w && Math.abs(h - fitSize.h) < 140) return;
    fitSize.w = w; fitSize.h = h;
    queueFit();
  }
  window.addEventListener('resize', onWinResize);
  window.addEventListener('orientationchange', () => setTimeout(onWinResize, 250));

  function startGame(seed, role, leg) {
    const city = generate(seed, LEVEL);
    if (!city) { $('setupHint').textContent = 'Sorry, try another number.'; return; }
    S.seed = seed; S.role = role; S.city = city; S.leg = leg || 0; S.screen = 'game';
    try { history.replaceState(null, '', '#city=' + String(seed).padStart(6, '0') + '&role=' + role); } catch (e) { /* file:// or sandbox */ }

    // the engine's own city format, with street names from the city number too
    HouseCity.setStreetNamer(streetNamer(seed));
    loadCity(toCityData(city));
    tunnelInfo = null;
    HouseCity.redrawStreetNames();

    $('setup').hidden = true; $('game').hidden = false;
    document.body.dataset.role = role;
    $(role === 'driver' ? 'driverMapSlot' : 'gpsMapSlot').appendChild($('mapWrap'));
    $('cityCode').textContent = seedText(seed);
    $('rolePill').textContent = role === 'driver' ? '🚗 Driver' : '🧭 Passenger';
    $('stopTotal').textContent = city.stops.length;

    fitFrame();
    if (role === 'driver') {
      mapView.z = 2.4; applyMapView();
      startDriving();
    } else {
      stopDriving();
      mapView.z = 1; applyMapView();
      drawNames();
    }
    showLeg();
    window.scrollTo(0, 0);
  }

  // ◀ ▶: put this screen back in step with the partner's
  $('legPrev').addEventListener('click', () => setLeg(S.leg - 1));
  $('legNext').addEventListener('click', () => setLeg(S.leg + 1));
  function setLeg(i) {
    if (!S.city) return;
    S.leg = Math.max(0, Math.min(S.city.stops.length, i));
    showLeg();
  }

  function showLeg() {
    queueFit();
    const city = S.city, done = S.leg >= city.stops.length;
    $('stopNow').textContent = Math.min(S.leg + 1, city.stops.length);
    $('legPrev').disabled = S.leg <= 0;
    $('legNext').disabled = done;
    $('finish').hidden = !done;
    document.body.classList.toggle('trip-done', done);
    if (S.role === 'passenger') showGps(); else showDriverLeg();
  }

  /* ═══════════════ PASSENGER: the GPS ═══════════════ */
  const ROUTE_COLOR = 'blue';
  let markLayer = null;

  function ensureMarkLayer() {
    if (markLayer && markLayer.isConnected) return markLayer;
    markLayer = svgEl('g', { id: 'gpsMarks', 'pointer-events': 'none' });
    svg.appendChild(markLayer);
    return markLayer;
  }

  // Place names under the pictures — on the passenger's map only. The driver
  // sees the pictures and has to understand the names.
  function drawNames() {
    const old = svg.querySelector('#nameLayer'); if (old) old.remove();
    const g = svgEl('g', { id: 'nameLayer', 'pointer-events': 'none' });
    S.city.places.concat([S.city.home]).forEach(p => {
      const t = svgEl('text', { x: p.c * CELL + CELL / 2, y: p.r * CELL + CELL - 4, class: 'place-name', 'text-anchor': 'middle' });
      t.textContent = p.name;
      g.appendChild(t);
    });
    svg.appendChild(g);
    document.body.classList.toggle('names-off', !$('namesToggle').checked);
  }
  $('namesToggle').addEventListener('change', () => document.body.classList.toggle('names-off', !$('namesToggle').checked));

  function showGps() {
    const city = S.city, i = S.leg;
    clearAllPaths();
    const ml = ensureMarkLayer(); ml.innerHTML = '';
    const nameLayer = svg.querySelector('#nameLayer');
    if (nameLayer) svg.appendChild(nameLayer);           // names above the route
    if (i >= city.stops.length) {
      $('gpsDest').innerHTML = '<span class="gps-emoji">🎉</span><span class="gps-words"><span class="gps-small">You are home!</span><b>Trip finished</b></span>';
      $('gpsTurns').innerHTML = '';
      $('arrivedBtn').hidden = true;
      return;
    }
    const from = i ? city.stops[i - 1] : city.home, to = city.stops[i], leg = city.legs[i];
    $('gpsDest').innerHTML = '<span class="gps-emoji">' + to.sym + '</span><span class="gps-words"><span class="gps-small">' +
      (to.home ? 'Last stop' : 'Stop ' + (i + 1)) + ' · go to</span><b>' + esc(the(to)) + '</b></span>';
    $('arrivedBtn').hidden = false;

    // the route, drawn with the playground's own path style
    const pts = [midpoint(cellCenter(from.r, from.c), cellCenter(leg[0].r, leg[0].c))];
    leg.forEach(p => pts.push(cellCenter(p.r, p.c)));
    pts.push(midpoint(cellCenter(leg[leg.length - 1].r, leg[leg.length - 1].c), cellCenter(to.r, to.c)));
    const flags = pts.map(() => false);
    leg.forEach((p, j) => { const q = leg[j + 1]; if (q && Math.abs(q.r - p.r) + Math.abs(q.c - p.c) > 1) flags[j + 1] = true; });   // through a tunnel: dashed
    const curved = pts.map((p, k) => k > 0 && k < pts.length - 1);
    drawPathVisual(pts, flags, flags.slice(), pts.map(() => null), flags.slice(), PATH_COLORS.find(p => p.name === ROUTE_COLOR), true,
      { r: from.r, c: from.c }, { r: to.r, c: to.c }, ROUTE_COLOR, curved);
    if (nameLayer) svg.appendChild(nameLayer);
    svg.appendChild(ml);

    // a pulsing ring on the place to go, and a flag where the leg starts
    const cx = to.c * CELL + CELL / 2, cy = to.r * CELL + CELL / 2;
    ml.appendChild(svgEl('circle', { cx, cy, r: CELL * 0.48, class: 'dest-ring' }));
    const st = svgEl('text', { x: from.c * CELL + CELL * 0.86, y: from.r * CELL + CELL * 0.2, class: 'leg-start', 'text-anchor': 'middle', 'dominant-baseline': 'central' });
    st.textContent = '🚩';
    ml.appendChild(st);

    // the turns, as pictures only: saying them is the passenger's job
    // the turns as pictures, each with the street it goes onto, as a GPS shows them
    const m = legManeuvers(leg, to);
    const road = st => st ? (HouseCity.streetName(st.at.r, st.at.c, st.axis) || '') : '';
    const chip = (icon, cls, label, street) => '<span class="turn-chip ' + (cls || '') + '" title="' + esc(label + (street ? ' · ' + HouseCity.inFull(street) : '')) + '" aria-label="' + esc(label + (street ? ', ' + HouseCity.inFull(street) : '')) + '">' +
      '<span class="turn-icon">' + icon + '</span>' + (street ? '<span class="turn-street">' + esc(street) + '</span>' : '') + '</span>';
    const sep = '<span class="turn-sep" aria-hidden="true">›</span>';
    let html = chip(from.sym, 'place', 'start', road(m.first));
    // the turns, and the bridges and level crossings on the way, in order
    const marks = [];
    leg.forEach((p, i) => {
      const cell = grid[p.r][p.c];
      if (cell.kind === 'highway' && i > 0 && grid[leg[i - 1].r][leg[i - 1].c].kind !== 'highway' && !isOverpassCell(grid[leg[i - 1].r][leg[i - 1].c]))
        marks.push({ i: i + 0.5, html: chip('🛣️', 'mark', 'onto the highway', '') });
      if (cell.kind !== 'special') return;
      if (/^bridge-/.test(cell.special)) marks.push({ i, html: chip('🌉', 'mark', 'over the bridge', '') });
      else if (TUN_DIR[cell.special] && leg[i + 1] && Math.abs(leg[i + 1].r - p.r) + Math.abs(leg[i + 1].c - p.c) > 1) marks.push({ i, html: chip('⛰️', 'mark', 'through the tunnel', '') });
      else if (/^railcross-/.test(cell.special)) marks.push({ i, html: chip('🛤️', 'mark', 'over the railroad tracks', '') });
    });
    // at a roundabout: which exit (counted anticlockwise from where the car comes in), not left or right
    const NEXT_EXIT = { S: 'E', E: 'N', N: 'W', W: 'S' };
    const ordinal = n => ['1st', '2nd', '3rd', '4th'][n - 1] || n + 'th';
    const rbAt = new Set();
    leg.forEach((p, i) => {
      const cell = grid[p.r][p.c];
      if (!(cell.kind === 'special' && cell.special === 'roundabout') || i === 0 || i === leg.length - 1) return;
      const prev = leg[i - 1], next = leg[i + 1];
      const from = prev.r < p.r ? 'N' : prev.r > p.r ? 'S' : prev.c > p.c ? 'E' : 'W';
      const to = next.r < p.r ? 'N' : next.r > p.r ? 'S' : next.c > p.c ? 'E' : 'W';
      const arms = roadExits(p.r, p.c);
      let n = 0, d = from;
      for (let k = 0; k < 4; k++) { d = NEXT_EXIT[d]; if (arms.includes(d)) n++; if (d === to) break; }
      const street = HouseCity.streetName(next.r, next.c, to === 'E' || to === 'W' ? 'EW' : 'NS') || '';
      rbAt.add(i);
      marks.push({ i, html: chip('🔄<small>' + n + '</small>', 'mark', 'at the roundabout, take the ' + ordinal(n) + ' exit', street) });
    });
    const steps = marks.concat(m.turns.filter(t => !rbAt.has(t.i)).map(t => ({ i: t.i, html: chip(t.t === 'L' ? '⬅️' : '➡️', '', t.t === 'L' ? 'left' : 'right', road(t)) })));
    steps.sort((a, b) => a.i - b.i).forEach(st => { html += sep + st.html; });
    html += sep + chip(to.sym + '<small>' + (m.side === 'L' ? '⬅️' : m.side === 'R' ? '➡️' : '⬆️') + '</small>', 'place dest',
      m.side === 'L' ? 'on the left' : m.side === 'R' ? 'on the right' : 'in front', road(m.lastRoad));
    $('gpsTurns').innerHTML = html;
  }

  $('arrivedBtn').addEventListener('click', () => {
    const to = S.city.stops[S.leg];
    toast('✅ ' + (to.home ? 'Home!' : capital(the(to)) + '!') + (S.leg + 1 < S.city.stops.length ? ' Next stop…' : ''));
    setLeg(S.leg + 1);
  });

  /* ═══════════════ DRIVER: the car ═══════════════ */
  // (how fast each vehicle speeds up, brakes, turns and grips: VEHICLES[…].p, with ⚙️ Options)
  const COAST = 14, AUTO = 70, CURVE_V = 28, UTURN_V = 11, VREV = 16, ACCEL_REV = 18;
  const GRIP_A = 40;            // sideways pull a tyre with grip 1 holds before the car runs wide (map units / s²)
  const input = { gas: false, brake: false, left: false, right: false, up: false, down: false, yawL: false, yawR: false };      // (brake: the train's too)      // (up, down: 🚁 the collective)
  const car = { verts: [], sm: null, s: 0, v: 0, signal: null, waiting: false, el: null, layer: null, still: 0, blink: 0, arrivedLeg: -1, L: CAR_LEN, W: CAR_WID };
  let driveRaf = 0, lastT = 0;

  const vtx = (r, c) => ({ x: c * CELL + CELL / 2, y: r * CELL + CELL / 2, r, c, cell: true });
  const lastV = () => car.verts[car.verts.length - 1];
  function headingOf(a, b) { const dx = b.x - a.x, dy = b.y - a.y; return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N'); }
  // a square the assisted car drives along: a road, a bridge or a crossing —
  // not a parking lot (it only goes into one to park)
  const isLot = cell => cell.kind === 'special' && cell.special === 'parking';
  const isLane = cell => isRoadCarrier(cell) && !isLot(cell);
  function roadExits(r, c) {
    const here = grid[r][c];
    return DIRS4.filter(d => {
      const rr = r + DV[d][0], cc = c + DV[d][1];
      return inGrid(rr, cc) && isLane(grid[rr][cc]) && roadConnectsToward(here, d) && roadConnectsToward(grid[rr][cc], BACK[d]);
    });
  }
  /* ── tunnels and overpasses (hard city) ──
     A tunnel mouth (special 'tunnel-n/s/e/w', open on that side) is paired with
     the first tunnel further along the line that opens back the other way: the
     car goes in at one and comes out of the other. At an overpass the road and
     the highway go straight across, one over the other. */
  const TUN_DIR = { 'tunnel-n': 'N', 'tunnel-s': 'S', 'tunnel-e': 'E', 'tunnel-w': 'W' };
  const tunnelDir = cell => cell && cell.kind === 'special' ? TUN_DIR[cell.special] || null : null;
  const isOverpassCell = cell => cell && cell.kind === 'special' && /^overpass-/.test(cell.special);
  // a real overpass (the road crosses under the highway) — not one where the road only meets the highway: that is an interchange
  const isOverpassAt = (r, c) => inGrid(r, c) && isOverpassCell(grid[r][c]) && !(HouseCity.overpassJoin && HouseCity.overpassJoin(r, c));
  function tunnelPartner(r, c) {
    const e = tunnelDir(grid[r][c]);
    if (!e) return null;
    const far = BACK[e], [dr, dc] = DV[far];
    for (let rr = r + dr, cc = c + dc; inGrid(rr, cc); rr += dr, cc += dc) if (tunnelDir(grid[rr][cc]) === far) return { r: rr, c: cc };
    return null;
  }

  // 🚧 a tunnel with no other end is shut: a barrier stands across its mouth, and the car bumps into it
  const shutTunnel = (r, c) => inGrid(r, c) && !!tunnelDir(grid[r][c]) && !tunnelPartner(r, c);
  // is the square the car decides about next a shut tunnel, with the car coming in at its mouth?
  function shutAhead() {
    const J = lastV(), Pv = car.verts[car.verts.length - 2];
    return !!(J && Pv && J.cell && shutTunnel(J.r, J.c) && headingOf(Pv, J) === BACK[tunnelDir(grid[J.r][J.c])]);
  }

  // the line the car follows through a list of squares, with a little straight
  // road past the last one, so that square is a proper corner of the line (its
  // arc length is exact) and never the end of it
  function samplesFor(verts) {
    const pts = verts.map(v => v.loops ? { x: v.x, y: v.y, loops: v.loops } : { x: v.x, y: v.y });
    const a = pts[pts.length - 2], b = pts[pts.length - 1], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    pts.push({ x: b.x + (b.x - a.x) / l * CELL / 2, y: b.y + (b.y - a.y) / l * CELL / 2 });
    return tripSamples(pts, pts.map(() => false), CAR_LANE, null);
  }
  function rebuild(cut) {
    const old = car.sm ? sampleAt(car.sm, car.s) : null;
    const want = car.sm ? car.s - (cut ? car.sm.vertexS[cut] : 0) : 0;       // about where it is on the new line
    car.sm = samplesFor(car.verts);
    if (old) {
      let best = 0, bd = Infinity;
      car.sm.forEach((q, i) => { const d = (q.x - old.x) ** 2 + (q.y - old.y) ** 2 + 0.002 * (q.s - want) ** 2; if (d < bd && q.hx * old.hx + q.hy * old.hy > 0) { bd = d; best = i; } });
      car.s = car.sm[best].s;
    }
    wayKey = '';
  }
  // forget the road far behind the car, so the list stays short
  function trim() {
    if (!car.sm) return 0;
    let i = 0;
    car.sm.vertexS.forEach((vs, k) => { if (vs <= car.s) i = k; });
    if (i > 6) { car.verts.splice(0, i - 6); return i - 6; }          // (a few squares kept, to back up along)
    return 0;
  }

  /* ── 🔄 roundabouts (and cul-de-sacs): the car goes round until it leaves ──
     Coming in it takes the exit straight across (at a cul-de-sac, the way back
     out). ⬅️ keeps it going round, ➡️ takes the next exit (so "the 3rd exit" is
     ➡️ just after passing the 2nd), ↩️ goes all the way round and back the way it
     came. With no exit straight across it goes round until ➡️. */
  const ARM_ANG = { E: 0, S: Math.PI / 2, W: Math.PI, N: -Math.PI / 2 };
  const ringOf = J => J && J.cell && typeof ringKindAt === 'function' && inGrid(J.r, J.c) ? ringKindAt(J.r, J.c) : null;
  const ringNorm = D => { while (D < 0.2) D += 2 * Math.PI; while (D > 2 * Math.PI + 0.2) D -= 2 * Math.PI; return D; };
  // how far round (radians, from joining the ring) the car leaves it for arm d, `loops` extra times round
  function ringReach(kind, din, d, loops) {
    const j = ringJoinA(kind);
    return ringNorm(ARM_ANG[BACK[din]] - j - (ARM_ANG[d] + j)) + 2 * Math.PI * (loops || 0);
  }
  // the exit to leave by, { d, loops }, for a car `phi` round the ring already (and `margin` to spare)
  function ringChoice(kind, din, exits, signal, phi, margin) {
    const ok = [];
    exits.forEach(d => { for (let L = 0; L < 4; L++) { const A = ringReach(kind, din, d, L); if (A > phi + margin) ok.push({ d, loops: L, A }); } });
    ok.sort((a, b) => a.A - b.A);
    if (!ok.length) return { d: exits[0], loops: 0, A: 0 };
    const first = d => ok.find(c => c.d === d);
    const stay = () => ok.find(c => c.A > phi + Math.PI) || ok[ok.length - 1];
    if (signal === 'U') return first(BACK[din]) || ok[0];
    if (signal === 'R') return ok[0];
    if (signal === 'L') return stay();
    if (exits.includes(din)) return first(din);
    if (exits.length === 1) return ok[0];
    return stay();
  }
  // on the ring: if the indicator now asks for another exit (or to stay on), the line ahead is
  // re-planned — right up to the moment the car starts to peel off for the exit it was taking
  // (the line behind, and so the car, stays exactly where it is). Anything already planned
  // past the exit is dropped and decided again.
  function ringSteer() {
    const n = car.verts.length;
    if (n < 3 || car.v < 0) return;
    let k = -1;
    for (let i = n - 2; i >= 1; i--) if (car.verts[i].ring) { k = i; break; }
    if (k < 0) return;
    const J = car.verts[k];
    if (J.done) return;
    const sm = car.sm, Rl = ringLaneR(J.ring);
    let s0 = null;                                                   // where the car joins the ring
    for (let i = 0; i < sm.length; i++) {
      const q = sm[i];
      if (q.s < sm.vertexS[k - 1]) continue;
      if (Math.abs(Math.hypot(q.x - J.x, q.y - J.y) - Rl) < 0.05) { s0 = q.s; break; }
    }
    if (s0 == null) return;
    const phi = (car.s - s0) / Rl;
    const cur = headingOf(J, car.verts[k + 1]);
    if (ringReach(J.ring, J.entry, cur, J.loops) <= phi) {          // peeling off: the ➡️ or ↩️ was for this ring
      J.done = true;
      if (car.signal === 'R' || car.signal === 'U') { car.signal = null; renderSignals(); }
      return;
    }
    const margin = 0.3 / Rl;                                         // (a hair: the car is placed after this, where it is now)
    if (ringReach(J.ring, J.entry, cur, J.loops) <= phi + margin) return;   // about to peel off: too late to change
    const ch = ringChoice(J.ring, J.entry, roadExits(J.r, J.c), car.signal, phi, margin);
    if (ch.d === cur && ch.loops === (J.loops || 0)) return;
    car.verts = car.verts.slice(0, k).concat([Object.assign({}, J, { loops: ch.loops }), vtx(J.r + DV[ch.d][0], J.c + DV[ch.d][1])]);
    car.sm = samplesFor(car.verts);
    car.lastPlan = null; car.waiting = false; wayKey = '';
  }

  // The square ahead: where does the car go next? Indicator first, then
  // straight on, then the only way the road goes. A T-junction with no
  // indicator on waits for one (→ null). A dead end, or ↩️, turns the car round.
  // Works on a copy, so the dotted "my way" line can look ahead the same way.
  // → { verts, signal } after that square, or null to wait.
  function planNext(verts, signal) {
    const J = verts[verts.length - 1], din = headingOf(verts[verts.length - 2], J);
    const jc = inGrid(J.r, J.c) ? grid[J.r][J.c] : null, te = J.cell && tunnelDir(jc);
    if (te && din === BACK[te]) {                                   // into a tunnel mouth: through to the other end
      const p = tunnelPartner(J.r, J.c);
      if (p) return { verts: verts.concat([vtx(p.r, p.c)]), signal };
      if (signal !== 'U') return null;                              // shut: on to the barrier (assistStep); ↩️ turns round before it
    }
    let ex = J.cell ? roadExits(J.r, J.c).filter(d => d !== BACK[din]) : [];
    if (J.cell && isOverpassAt(J.r, J.c)) ex = ex.filter(d => d === din);      // straight across, under or over the highway
    // a roundabout or a cul-de-sac: in and round the island, out by the exit ringChoice picks
    // (the indicator stays on while the car is on the ring: it can still be changed there)
    const rk = ringOf(J), back = J.cell ? roadExits(J.r, J.c) : [];
    if (rk && back.length) {
      const ch = ringChoice(rk, din, back, signal, 0, 0);
      const J2 = Object.assign({}, J, { loops: ch.loops, entry: din, ring: rk });
      return { verts: verts.slice(0, -1).concat([J2, vtx(J.r + DV[ch.d][0], J.c + DV[ch.d][1])]), signal };
    }
    // just off a ring, still before the car leaves it: a ➡️ or ↩️ is for the ring (it can still
    // change the exit there), so it doesn't count here; ringSteer switches it off as the car leaves
    const ringJ = verts.length > 2 && verts[verts.length - 2].ring ? verts[verts.length - 2] : null;
    const keep = signal;
    const masked = !!(ringJ && !ringJ.done && (signal === 'R' || signal === 'U'));
    if (masked) signal = null;
    // the road ends at a parking lot: wait for an indicator (into the lot), or ↩️
    if (!ex.length && signal !== 'U' && J.cell && lotArms(J.r, J.c, din).length) return null;
    if ((signal === 'U' && !te) || !ex.length) {
      const [dr, dc] = DV[din];
      const deadEnd = !ex.length, atEdge = deadEnd && !inGrid(J.r + dr, J.c + dc);   // the road runs off the map: turn at the edge
      const off = atEdge ? CELL / 2 - UTURN_REACH - 2 : deadEnd ? -UTURN_REACH : -4;
      const v = verts.slice(0, -1);
      v.push({ x: J.x + dc * off, y: J.y + dr * off, r: J.r, c: J.c, cell: false }, vtx(J.r - dr, J.c - dc));
      return { verts: v, signal: masked ? keep : signal === 'U' ? null : signal };
    }
    let out = null;
    if (signal === 'L' && ex.includes(TO_LEFT[din])) out = TO_LEFT[din];
    else if (signal === 'R' && ex.includes(TO_RIGHT[din])) out = TO_RIGHT[din];
    else if (ex.includes(din)) out = din;
    else if (ex.length === 1) out = ex[0];
    else return null;
    const used = (out === TO_LEFT[din] && signal === 'L') || (out === TO_RIGHT[din] && signal === 'R');
    return { verts: verts.concat([vtx(J.r + DV[out][0], J.c + DV[out][1])]), signal: masked ? keep : used ? null : signal };
  }
  /* 🧑‍✈️ a pilot (a page script, BackseatDrive.api.pilot) can drive the assisted car: at every
     square with a choice of ways, pilot.hold({ r, c, din, ex }) answers true (wait before it),
     'L' / 'R' / null (the indicator to use), or undefined (leave it as it is); pilot.onDecide
     hears every square the car commits to. */
  const pilot = { hold: null, onDecide: null, alignCost: null, lotPlace: null };     // lotPlace(): the place a parking lot should count for (where the car is going)     // alignCost(r, c, dir): extra cost of joining the road there, that way (out of a space)
  // ⏱️ how fast the car's world runs (1 real time, 0 stopped): a page can slow it down (BackseatDrive.api.timeScale)
  let simScale = 1;
  // 🧭 a page may let the view turn (car up) even while its own pilot drives (BackseatDrive.api.allowView)
  let viewWhenLocked = false;
  /* 🅿️ a road square can open into a parking lot at the side: a turn like any other for the driver
     (⬅️ ➡️ towards it turns into the lot and parks in it), and a road that ends at a lot waits for
     the indicator instead of turning round */
  function lotArms(r, c, din) {
    if (!inGrid(r, c) || !isLane(grid[r][c])) return [];
    return DIRS4.filter(d => d !== BACK[din] && inGrid(r + DV[d][0], c + DV[d][1]) && isLot(grid[r + DV[d][0]][c + DV[d][1]]) && roadConnectsToward(grid[r][c], d));
  }
  function intoLot(lr, lc) {
    if (parkMode || free.on || align || !car.sm) return false;
    const t = findParkTargets().find(x => x.spots.some(st => st.host && st.host.lot && st.host.r === lr && st.host.c === lc));
    if (!t) { toast('🅿️ You can’t park in that parking lot.'); return false; }
    parkTarget = t; parkPick = t.place; parkNow();
    return parkMode === 'in';
  }
  function decide() {
    const Jh = lastV(), Ph = car.verts[car.verts.length - 2];
    let pdin = null;
    if (Jh && Ph) pdin = headingOf(Ph, Jh);
    if (pilot.hold && Jh && Jh.cell && Ph && car.signal !== 'U' && inGrid(Jh.r, Jh.c)) {
      const ex = roadExits(Jh.r, Jh.c).filter(d => d !== BACK[pdin]);
      const ans = pilot.hold({ r: Jh.r, c: Jh.c, din: pdin, ex, lots: lotArms(Jh.r, Jh.c, pdin).filter(d => !(car.fromLot && car.fromLot.r === Jh.r + DV[d][0] && car.fromLot.c === Jh.c + DV[d][1])) });
      if (ans === true) return false;
      if (ans === 'L' || ans === 'R' || ans === 'U' || ans === null) car.signal = ans;
    }
    // ⬅️ / ➡️ towards a parking lot at this square: into the lot, and park
    const nearFrom = L => car.fromLot && Math.abs(L.r - car.fromLot.r) + Math.abs(L.c - car.fromLot.c) <= 1;
    if (Jh && Jh.cell && car.fromLot && !nearFrom(Jh) && !align) car.fromLot = null;     // past it now
    if (Jh && Jh.cell && Ph && (car.signal === 'L' || car.signal === 'R')) {
      const side = car.signal === 'L' ? TO_LEFT[pdin] : TO_RIGHT[pdin];
      const lr = Jh.r + DV[side][0], lc = Jh.c + DV[side][1];
      if (lotArms(Jh.r, Jh.c, pdin).includes(side) && !roadExits(Jh.r, Jh.c).includes(side) && !(car.fromLot && car.fromLot.r === lr && car.fromLot.c === lc) &&
          intoLot(Jh.r + DV[side][0], Jh.c + DV[side][1])) { renderSignals(); return true; }
    }
    if (car.sm && car.signal === 'U' && shutAhead() && car.s > car.sm.vertexS[car.verts.length - 1] - UTURN_REACH - 4) return false;   // too far in to turn: back up first
    const before = car.verts, signal = car.signal;
    const p = planNext(car.verts, car.signal);
    if (!p) return false;
    car.verts = p.verts;
    if (p.signal !== car.signal) { car.signal = p.signal; renderSignals(); }
    const cut = trim(); rebuild(cut);
    car.lastPlan = { before, signal, cut, after: car.verts };       // kept, so a late indicator can still change it (redecide)
    if (pilot.onDecide && Jh) { const L = lastV(); try { pilot.onDecide({ r: Jh.r, c: Jh.c, din: pdin, out: headingOf(Jh, L), uturn: !p.verts[p.verts.length - 2].cell || headingOf(Jh, L) === BACK[pdin], to: { r: L.r, c: L.c } }); } catch (e) { console.error(e); } }
    return true;
  }
  // The car decides what to do at a square a little before it gets there (it
  // has to: it is long, and it starts to turn before the middle of the square).
  // An indicator switched on just after that — while the car is still in the
  // square before the junction — changes the decision, as long as the car has
  // not started to go the old way: the new line must pass exactly where the car is now.
  function redecide() {
    const lp = car.lastPlan;
    if (!lp || lp.after !== car.verts || car.v < 0 || !car.sm) return false;
    const p = planNext(lp.before, car.signal);
    const verts = (p ? p.verts : lp.before).slice(lp.cut);
    const sm = samplesFor(verts), now = sampleAt(car.sm, car.s);
    // the car must still be (almost) on the new line: where the two ways part
    // is still ahead of it, or only just behind (then it slides over a hair)
    let best = -1, bd = Infinity;
    sm.forEach((q, i) => {
      if (Math.abs(q.s - car.s) > 6) return;
      const d = Math.hypot(q.x - now.x, q.y - now.y);
      if (d < bd && q.hx * now.hx + q.hy * now.hy > 0.99) { bd = d; best = i; }
    });
    if (best < 0 || bd > 1.2) return false;
    const s1 = sm[best].s;
    if (!p) {                                       // the new choice is to wait: only if it can still stop in time
      const stopS = sm.vertexS[verts.length - 1] - CELL / 2 - car.L / 2 - 1;
      if (s1 > stopS - car.v * car.v / (2 * AUTO)) return false;
    }
    car.verts = verts; car.sm = sm; car.s = s1;
    car.lastPlan = p ? { before: lp.before, signal: car.signal, cut: lp.cut, after: verts } : null;
    if (p && p.signal !== car.signal) car.signal = p.signal;
    car.waiting = !p;
    wayKey = '';
    renderSignals();
    return true;
  }

  /* ── 👣 my way: guide lines over the next couple of seconds, as the car will go ──
     Looked ahead with planNext(), indicator and all, so it bends when an
     indicator is on and stops at a T-junction that is still waiting for one. */
  let wayKey = '', waySm = null, wayEnd = 0, wayWaits = false;
  let showWay = (() => { try { return localStorage.getItem('backseat-show-way') !== 'off'; } catch (e) { return true; } })();
  function planWay() {
    let i = 0;
    car.sm.vertexS.forEach((vs, k) => { if (vs <= car.s) i = k; });
    const here = carCell();
    let verts = car.verts, signal = car.signal, guard = 0;
    // squares ahead of the car (not the one it is on)
    const ahead = v => v.filter((x, k) => k > i && !(x.r === here.r && x.c === here.c));   // (a U-turn point counts as its square)
    wayWaits = false;
    while (ahead(verts).length < 4 && guard++ < 8) {
      const p = planNext(verts, signal);
      if (!p) { wayWaits = true; break; }
      verts = p.verts; signal = p.signal;
    }
    waySm = verts === car.verts ? car.sm : samplesFor(verts);
    const a = ahead(verts);
    const idx = x => verts.indexOf(x);
    if (a.length >= 4) wayEnd = waySm.vertexS[idx(a[3])];                                        // as far as it has looked ahead
    else {
      wayEnd = waySm.vertexS[verts.length - 1] - CELL / 2 - car.L / 2 - 1;                    // where it will stop and wait
      const J = verts[verts.length - 1];
      if (wayWaits && J.cell && shutTunnel(J.r, J.c)) { wayWaits = false; wayEnd = waySm.vertexS[verts.length - 1] + PORTAL_OFF - 7; }       // (a shut tunnel: up to the barrier)
    }
  }
  /* The guide lines, as a back-up camera draws them: two lines the width of
     the car either side of where it will go, in three bands, with a short tick
     across at the end of each band. The bands are time at the speed the car is
     going now — red as far as it gets in half a second, yellow to 1 s, green
     to 1.5 s — so the lines grow as the car speeds up and shrink as it slows down.
     (Stopped, they show a little crawl's worth, so they never vanish.) A line
     cut short, at a T-junction or a wall, shows only the bands it reaches. */
  const GUIDE_COLORS = ['hsl(0, 50%, 50%)', 'hsl(60, 50%, 50%)', 'hsl(120, 50%, 50%)'];   // red · yellow · green
  const GUIDE_TIMES = [0.5, 1, 1.5];               // seconds: where red, yellow and green end
  const GUIDE_MIN_V = 8;                           // the speed the lines show when the car is (nearly) stopped
  function guideLength() { return Math.max(Math.abs(car.v), GUIDE_MIN_V) * GUIDE_TIMES[2]; }
  function hideWay() { car.wayEl.innerHTML = ''; car.wayAsk.setAttribute('opacity', 0); HouseCity.heliWay = null; }
  // pts: [{x, y, hx, hy}] from the car outwards, the way it moves
  // whole: the line runs its full length (nothing cut it short). Then the bands
  // are shares of the line as drawn, so the last one always ends exactly at its
  // end and its tick never comes and goes with rounding.
  function drawGuides(pts, whole) {
    car.wayEl.innerHTML = '';
    if (pts.length < 2) return;
    const v = Math.max(Math.abs(car.v), GUIDE_MIN_V);
    let ends = GUIDE_TIMES.map(t => v * t);
    const w = car.W / 2 + 1.4;
    // distance along the line at each point
    let along = 0;
    const P = pts.map((p, i) => { if (i) along += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y); return Object.assign({ s: along }, p); });
    // the point exactly `d` along the line (between two samples): the bands are cut there,
    // so a band's ends never jump from one frame to the next
    const at = d => {
      for (let i = 1; i < P.length; i++) if (P[i].s >= d) {
        const a = P[i - 1], b = P[i], f = b.s > a.s ? (d - a.s) / (b.s - a.s) : 0;
        return { s: d, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, hx: b.hx, hy: b.hy };
      }
      return null;
    };
    if (whole) ends = GUIDE_TIMES.map(t => along * t / GUIDE_TIMES[2]);
    const side = (p, sd) => [p.x - p.hy * w * sd, p.y + p.hx * w * sd];
    let from = 0;
    for (let k = 0; k < 3 && from < along; k++) {
      const z = Math.min(ends[k], along);
      const seg = [at(from) || P[0]].concat(P.filter(p => p.s > from && p.s < z), [at(z) || P[P.length - 1]]);
      const col = GUIDE_COLORS[k];
      [-1, 1].forEach(sd => {
        const d = seg.map((p, i) => (i ? 'L' : 'M') + side(p, sd).map(n => n.toFixed(2)).join(' ')).join(' ');
        car.wayEl.appendChild(svgEl('path', { d, class: 'guide', stroke: col }));
      });
      // the tick across at the far end of the band, pointing in — only where the band is complete
      if (ends[k] <= along + 1e-6) {
        const e = seg[seg.length - 1];
        [-1, 1].forEach(sd => {
          const [x0, y0] = side(e, sd), x1 = x0 + e.hy * 3 * sd, y1 = y0 - e.hx * 3 * sd;
          car.wayEl.appendChild(svgEl('path', { d: `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}`, class: 'guide', stroke: col }));
        });
      }
      from = z;
    }
  }
  function drawWay() {
    if (!car.wayEl) return;
    if (!showWay || tripDone() || align || parkMode || walking()) { hideWay(); return; }
    if (isTrain()) { car.wayEl.innerHTML = ''; car.wayAsk.setAttribute('opacity', 0); HouseCity.heliWay = null; return; }      // (🚆 its way: trainWay, as a route)
    if (flying() && free.on) { if (isPlane()) drawPlaneWay(); else drawHeliWay(); return; }
    HouseCity.heliWay = null;
    if (free.on) { drawFreeWay(); return; }
    const len = guideLength();
    if (car.v < -0.5 || (pedal.reversing && car.v <= 0.5)) {              // backing up: the way back, along the road it came
      const s0 = car.s - (car.trailer ? SEMI.rear : car.L / 2) - 1, s1 = Math.max(1, s0 - len);
      const pts = [];
      for (let q = s0; q > s1; q -= 2) { const p = sampleAt(car.sm, q); pts.push({ x: p.x, y: p.y, hx: -p.hx, hy: -p.hy }); }
      const pe = sampleAt(car.sm, s1);
      pts.push({ x: pe.x, y: pe.y, hx: -pe.hx, hy: -pe.hy });
      drawGuides(pts, s0 - s1 >= len - 0.01);
      car.wayAsk.setAttribute('opacity', 0);
      return;
    }
    const key = car.verts.length + ':' + car.verts.map(v => v.x + ',' + v.y).join(';') + '|' + car.signal;
    if (key !== wayKey) { wayKey = key; planWay(); }
    const s0 = car.s + car.L / 2 + 1, s1 = Math.max(s0, Math.min(wayEnd, s0 + len));
    const pts = [];
    for (let q = s0; q < s1; q += 2) pts.push(sampleAt(waySm, q));
    const pe = sampleAt(waySm, s1);
    pts.push(pe);
    drawGuides(pts, s1 - s0 >= len - 0.01);
    // a "?" where it will stop: left or right? (once the lines reach it)
    const ask = wayWaits && s1 >= wayEnd - 0.5;
    car.wayAsk.setAttribute('opacity', ask ? 1 : 0);
    car.wayAsk.setAttribute('transform', `translate(${(pe.x + pe.hx * 9).toFixed(1)} ${(pe.y + pe.hy * 9).toFixed(1)})`);
  }
  /* 🚁 the helicopter's way: where it goes in the next HELI_WAY_T seconds if the cyclic, the pedals and the collective
     stay as they are now (the same sums as heliStep). On the flat map: its track on the ground, red · yellow · green;
     in 3D (HouseCity.heliWay: [{ x, y, h, col }]): a tunnel of squares through the air, that house-city-three.js draws. */
  const HELI_WAY_T = 3;
  function drawHeliWay() {
    if (expert() && !car.auto) {
      const S = heliState(), k = car.ctl && car.ctl.expert ? car.ctl : heliExpertCtl(), dt = 0.05, col = t => GUIDE_COLORS[t <= HELI_WAY_T / 3 ? 0 : t <= HELI_WAY_T * 2 / 3 ? 1 : 2];
      const pts = [{ x: S.x, y: S.y, h: S.alt, col: col(0), hx: Math.cos(S.th), hy: Math.sin(S.th) }];
      for (let t = dt; t <= HELI_WAY_T + 1e-6; t += dt) { const e = heliExpertAdvance(S, k, dt); if (e.hit || e.wrapped) break; const sp = Math.hypot(S.vx, S.vy); pts.push({ x: S.x, y: S.y, h: S.alt, col: col(t), hx: sp > 0.5 ? S.vx / sp : Math.cos(S.th), hy: sp > 0.5 ? S.vy / sp : Math.sin(S.th) }); }
      HouseCity.heliWay = pts;
      const flat = pts.filter((q, i) => !i || Math.hypot(q.x - pts[0].x, q.y - pts[0].y) > car.L / 2 + 1);
      if (flat.length > 1) drawGuides(flat, true); else car.wayEl.innerHTML = '';
      car.wayAsk.setAttribute('opacity', 0); return;
    }
    const p = P(), dt = 0.05, c = car.cyc || { x: 0, y: 0 }, gx = c.x * p.vmax, gy = c.y * p.vmax;
    const ctl = car.ctl || { vh: 0, yaw: 0 }, wantVh = ctl.vh, wantYaw = ctl.yaw;
    let x = free.x, y = free.y, h = free.alt || 0, th = free.th, vx = car.vx || 0, vy = car.vy || 0, vh = car.vh || 0, yaw = car.yaw || 0;
    const col = t => GUIDE_COLORS[t <= HELI_WAY_T / 3 ? 0 : t <= HELI_WAY_T * 2 / 3 ? 1 : 2];
    const pts = [{ x, y, h, col: col(0), hx: Math.cos(th), hy: Math.sin(th) }];
    const air0 = h > heliFloor(x, y) + 0.4;
    for (let t = dt; t <= HELI_WAY_T + 1e-6; t += dt) {
      vh += Math.max(-30 * dt, Math.min(30 * dt, wantVh - vh));
      const fl = heliFloor(x, y); h = Math.max(fl, Math.min(HELI_MAX, h + vh * dt)); if (h <= fl && vh < 0) vh = 0;
      const air = air0 || h > fl + 0.4;
      if (air) {
        yaw += Math.max(-3 * dt, Math.min(3 * dt, wantYaw - yaw)); th += yaw * dt;
        const dx = gx - vx, dy = gy - vy, d = Math.hypot(dx, dy), a = (c.x || c.y ? p.accel : p.accel * 0.8) * dt;
        if (d > a) { vx += dx / d * a; vy += dy / d * a; } else { vx = gx; vy = gy; }
        const nx = x + vx * dt, ny = y + vy * dt;
        if (nx < 0 || ny < 0 || nx >= COLS * CELL || ny >= ROWS * CELL || heliHits(nx, ny, h)) break;
        x = nx; y = ny;
      }
      const sp = Math.hypot(vx, vy);
      pts.push({ x, y, h, col: col(t), hx: sp > 0.5 ? vx / sp : Math.cos(th), hy: sp > 0.5 ? vy / sp : Math.sin(th) });
    }
    HouseCity.heliWay = pts;
    // the flat map: its track on the ground (from just ahead of it)
    const flat = pts.filter((q, i) => !i || Math.hypot(q.x - pts[0].x, q.y - pts[0].y) > car.L / 2 + 1);
    if (flat.length > 1) drawGuides(flat, true); else car.wayEl.innerHTML = '';
    car.wayAsk.setAttribute('opacity', 0);
  }
  // free driving: where the car goes if the wheel stays as it is now
  // (backwards while backing up), up to anything in the way
  function drawFreeWay() {
    const back = car.v < -0.5 || (pedal.reversing && car.v <= 0.5), dir = back ? -1 : 1, st = steerAt(steerAngle(), car.v);
    let x = free.x, y = free.y, th = free.th;
    const len = guideLength();
    if (back && car.trailer) { drawTrailerWay(st, len); return; }
    x += Math.cos(th) * dir * (car.L / 2 + 1); y += Math.sin(th) * dir * (car.L / 2 + 1);
    const pts = [];
    let whole = false;
    for (let s = 0; ; ) {
      if (groundAt(x, y) === 'wall') break;
      pts.push({ x, y, hx: Math.cos(th) * dir, hy: Math.sin(th) * dir });
      const step = Math.min(2, len - s);
      if (step <= 1e-6) { whole = true; break; }                          // the whole length, to the end exactly
      const p = freeMove(st, x, y, th, dir * step); x = p.x; y = p.y; th = p.th;
      s += step;
    }
    drawGuides(pts, whole);
    car.wayAsk.setAttribute('opacity', 0);
  }
  // 🚛 backing a semi: the lines start at the back of the trailer and go where
  // the trailer will go with the wheel as it is now (it swings the other way)
  function drawTrailerWay(st, len) {
    let x = free.x, y = free.y, th = free.th, phi = car.trailer.phi, H = hitchAt(x, y, th);
    const rearOf = (H, phi) => ({ x: H.x - Math.cos(phi) * (SEMI.rear - SEMI.hitch + 1), y: H.y - Math.sin(phi) * (SEMI.rear - SEMI.hitch + 1) });
    const pts = [];
    let whole = false, s = 0, prev = rearOf(H, phi);
    for (let i = 0; i < 400; i++) {
      if (groundAt(prev.x, prev.y) === 'wall') break;
      pts.push({ x: prev.x, y: prev.y, hx: -Math.cos(phi), hy: -Math.sin(phi) });
      if (s >= len - 1e-6) { whole = true; break; }
      const p = freeMove(st, x, y, th, -0.5), H1 = hitchAt(p.x, p.y, p.th);
      phi = trailerAfter(phi, H, H1); H = H1; x = p.x; y = p.y; th = p.th;
      if (Math.abs(wrapA(th - phi)) > SEMI.JACK) break;               // it would jackknife there
      const r = rearOf(H, phi), ds = Math.hypot(r.x - prev.x, r.y - prev.y);
      if (s + ds > len) {                                            // the last bit, to the length exactly
        const f = (len - s) / ds; prev = { x: prev.x + (r.x - prev.x) * f, y: prev.y + (r.y - prev.y) * f }; s = len;
      } else { prev = r; s += ds; }
    }
    drawGuides(pts, whole);
    car.wayAsk.setAttribute('opacity', 0);
  }
  function setShowWay(on) {
    showWay = !!on;
    try { localStorage.setItem('backseat-show-way', on ? 'on' : 'off'); } catch (e) { /* private mode */ }
    $('wayBtn').setAttribute('aria-pressed', String(showWay));
    drawWay();
  }
  $('wayBtn').addEventListener('click', () => setShowWay(!showWay));
  $('parkBtn').addEventListener('click', () => parkNow());
  $('parkNextBtn').addEventListener('click', () => nextParkTarget());

  /* ── 🚛 the semi's trailer ──
     The trailer hangs on the tractor's fifth wheel (the hitch, a little in front
     of the tractor's back end) and its back wheels follow the hitch, as a real
     trailer's do: forwards it cuts the corners, backwards it swings the other
     way and can jackknife. With driver assist it simply follows the road, as
     the semis in the city's traffic do. */
  const SEMI = { hitch: TRACTOR_LEN / 2 - 2.6, c: 14.3, d: 24, L: TRAILER_LEN, W: SEMI_WID, JACK: 1.4 };
  SEMI.back = SEMI.hitch + SEMI.c;                       // tractor centre → trailer centre, along the road
  SEMI.rear = SEMI.back + SEMI.L / 2;                    // tractor centre → back of the trailer
  const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const hitchAt = (x, y, th) => ({ x: x - Math.cos(th) * SEMI.hitch, y: y - Math.sin(th) * SEMI.hitch });
  // the trailer's angle after the hitch moves from H0 to H1: its back wheels stay put and it swings to point at the hitch
  function trailerAfter(phi, H0, H1) {
    const ax = H0.x - Math.cos(phi) * SEMI.d, ay = H0.y - Math.sin(phi) * SEMI.d, dx = H1.x - ax, dy = H1.y - ay;
    return dx * dx + dy * dy < 1e-9 ? phi : Math.atan2(dy, dx);
  }
  const trailerPose = (H, phi) => ({ x: H.x - Math.cos(phi) * SEMI.c, y: H.y - Math.sin(phi) * SEMI.c, th: phi });
  function trailerBlocked(H, phi) {
    const p = trailerPose(H, phi), hx = Math.cos(phi), hy = Math.sin(phi), l = SEMI.L / 2, w = SEMI.W / 2;
    return [[l, w], [l, -w], [-l, w], [-l, -w], [0, w], [0, -w], [-l, 0]]
      .some(([a, b]) => groundAt(p.x + hx * a - hy * b, p.y + hy * a + hx * b) === 'wall');
  }
  // on the road (driver assist): the trailer on the lane behind the tractor
  function trailerOnRoad() {
    const q = sampleAt(car.sm, Math.max(0, car.s - SEMI.back));
    return { x: q.x, y: q.y, th: Math.atan2(q.hy, q.hx) };
  }
  function placeTrailer() {
    const t = car.trailer;
    if (!t) return;
    if (free.on || align) { t.phi = free.th; t.pose = trailerPose(hitchAt(free.x, free.y, free.th), t.phi); }
    else { t.pose = trailerOnRoad(); t.phi = t.pose.th; }
    t.ease = 0;
  }
  // each frame, after the tractor has moved (free driving moves the trailer itself, in freeStep)
  function updateTrailer(dt) {
    const t = car.trailer;
    if (!t || !t.pose) return;
    if (free.on && !align) return;
    if (align) {
      const H1 = hitchAt(free.x, free.y, free.th);
      t.phi = trailerAfter(t.phi, t.H || H1, H1); t.H = H1;
      t.pose = trailerPose(H1, t.phi);
      return;
    }
    const target = trailerOnRoad();
    if (t.ease > 0) {                                     // just back on the road: swing over to it, not jump
      t.ease = Math.max(0, t.ease - dt);
      const k = Math.min(1, dt * 6);
      t.pose = { x: t.pose.x + (target.x - t.pose.x) * k, y: t.pose.y + (target.y - t.pose.y) * k, th: t.pose.th + wrapA(target.th - t.pose.th) * k };
    } else t.pose = target;
    t.phi = t.pose.th;
  }
  function drawTrailer() {
    const t = car.trailer;
    if (!t || !t.pose) return;
    t.el.setAttribute('transform', `translate(${t.pose.x.toFixed(2)} ${t.pose.y.toFixed(2)}) rotate(${(t.pose.th * 180 / Math.PI).toFixed(1)})`);
  }

  function placeCarAtStart() {
    unpark();
    free.under = free.atMouth = false;
    const st = S.city.start, [dr, dc] = DV[st.dir];
    const a = vtx(st.r, st.c);
    car.verts = [{ x: a.x - dc * CELL, y: a.y - dr * CELL, r: st.r - dr, c: st.c - dc, cell: true }, a, vtx(st.r + dr, st.c + dc)];
    car.sm = null; rebuild();
    car.s = car.sm.vertexS[1]; car.v = 0; car.signal = null; car.waiting = false; car.still = 0; car.arrivedLeg = -1;
    const p = sampleAt(car.sm, car.s);
    Object.assign(free, { x: p.x, y: p.y, th: Math.atan2(p.hy, p.hx) });
    placeTrailer();
    renderSignals();
  }

  /* ── the car: type and colour from ⚙️ Options ── */
  // p: how it drives.
  //   accel  — how fast it speeds up (map units / s²; a square is 60)
  //   vmax   — top speed (map units / s)
  //   brake  — how hard it stops
  //   turnR  — the tightest turn at full lock, free driving (smaller = tighter)
  //   handling — how quickly the wheel turns while ⬅️ ➡️ are held (× the steering sensitivity)
  //   grip   — how much it can turn at speed before it runs wide; with driver
  //            assist, how fast it takes corners
  const VEHICLES = {
    car:    { label: '🚗 Car',        L: CAR_LEN,    W: CAR_WID,    make: c => makeCarEl(c),
              p: { accel: 30, vmax: 52, brake: 95, turnR: 22, handling: 1,    grip: 1 } },
    taxi:   { label: '🚕 Taxi',       L: CAR_LEN,    W: CAR_WID,    make: () => makeTaxiEl(), fixed: '#fbc02d',
              p: { accel: 32, vmax: 54, brake: 95, turnR: 21, handling: 1.05, grip: 1 } },
    pickup: { label: '🛻 Pickup',     L: PICKUP_LEN, W: PICKUP_WID, make: c => makePickupEl(c),
              p: { accel: 26, vmax: 50, brake: 82, turnR: 27, handling: 0.9,  grip: 0.85 } },
    van:    { label: '🚐 Van',        L: VAN_LEN,    W: VAN_WID,    make: c => makeVanEl(c),
              p: { accel: 22, vmax: 46, brake: 80, turnR: 26, handling: 0.85, grip: 0.8 } },
    moto:   { label: '🏍️ Motorbike',  L: MOTO_LEN,   W: MOTO_WID,   make: c => makeMotoTwoUp(c), smallLamps: true,
              p: { accel: 44, vmax: 60, brake: 85, turnR: 15, handling: 1.35, grip: 1.15 } },
    bus:    { label: '🚌 Bus',        L: BUS_LEN,    W: BUS_WID,    make: c => makeBusEl([c, shade(c, -0.45)]), big: true,
              p: { accel: 13, vmax: 38, brake: 60, turnR: 36, handling: 0.65, grip: 0.65 } },
    semi:   { label: '🚛 Semi',       L: TRACTOR_LEN, W: SEMI_WID,  make: c => makeTractorEl(c), trailer: true, big: true,
              p: { accel: 11, vmax: 40, brake: 55, turnR: 28, handling: 0.6,  grip: 0.7 } },
    // 🚶 on foot (the playground only): no wheel, pedals or indicators — a walking pad, and hair and clothes colours
    walker: { label: '🚶 Pedestrian', L: 3.4, W: 3.4, make: () => makeWalkerEl(), walker: true, playgroundOnly: true,
              p: { accel: 80, vmax: 14, brake: 160, turnR: 1, handling: 1, grip: 1 } }
  };
  /* ⛴️ ships (the playground, where the page asks for them: <html data-ships>): on the water only, steered by hand —
     they start on a water square, go wherever the water goes (under the bridges too), and nowhere else */
  const shipPaint = (g, c) => { const p = g.querySelectorAll('path')[1]; if (p && c) { p.setAttribute('fill', c); if (g.m3) g.m3.color = c; } return g; };
  Object.assign(VEHICLES, {
    boat:  { label: '🚤 Boat', L: 20, W: 7, make: c => shipPaint(drawBoat()[0][2], c), ship: true, playgroundOnly: true,
             p: { accel: 16, vmax: 44, brake: 30, turnR: 20, handling: 0.9, grip: 0.55 } },
    tug:   { label: '⚓ Tugboat', L: 16, W: 12, make: c => drawTug(c), ship: true, playgroundOnly: true,
             p: { accel: 10, vmax: 26, brake: 22, turnR: 18, handling: 0.8, grip: 0.5 } },
    ferry: { label: '⛴️ Ferry', L: 36, W: 13, make: () => drawFerry()[0][2], fixed: '#ffffff', ship: true, playgroundOnly: true, big: true,
             p: { accel: 7, vmax: 24, brake: 14, turnR: 40, handling: 0.55, grip: 0.45 } },
    cargo: { label: '🚢 Cargo ship', L: 86, W: 20, make: () => drawCargoShip()[0][2], fixed: '#263238', ship: true, playgroundOnly: true, big: true,
             p: { accel: 4, vmax: 20, brake: 8, turnR: 80, handling: 0.4, grip: 0.4 } }
  });
  if (MODE !== 'playground' || !document.documentElement.hasAttribute('data-ships') || typeof drawBoat !== 'function') ['boat', 'tug', 'ferry', 'cargo'].forEach(k => delete VEHICLES[k]);
  if (MODE !== 'playground') delete VEHICLES.walker;
  /* 🚁 the helicopter (the playground, where the city draws them: house-city.js makeHeliEl): flown by hand anywhere over
     the map — the cyclic (the walker's pad, arrows / WASD: it flies the way it is pushed), the anti-torque pedals (Q, E:
     its nose turns), the collective (Z up, X down; C: 🛬 auto-land: free.alt, in map units above the ground; on a helipad on a roof,
     above that). It lands where it comes down: on the ground, or a roof. */
  if (MODE === 'playground' && typeof makeHeliEl === 'function') VEHICLES.heli = { label: '🚁 Helicopter', L: 20, W: 8, make: c => makeHeliEl([c, '#fafafa'], false), heli: true, playgroundOnly: true,
    p: { accel: 15, vmax: 57.5, brake: 18, turnR: 8, handling: 1.2, grip: 1 } };      // (the cyclic: 25% more than at first, 12 and 46)
  /* ✈️ the plane (the small one the city flies: makePlaneEl 'small'): the same controls as the helicopter, but a throttle
     (Z more, X less: it stays where it is put) for the collective, rudder pedals (Q, E) for the anti-torque ones, and the
     yoke (the pad, arrows / WASD) for the cyclic: push for the nose down, pull for up, to the sides to roll (and so turn).
     It rolls on the ground (the rudder steers it there), lifts off once it is fast enough and pulled up, and stalls if
     it gets too slow up there. */
  if (MODE === 'playground' && typeof makePlaneEl === 'function') VEHICLES.airplane = { label: '🛩️ Airplane', L: 20, W: 28, make: c => makePlaneEl('small', [c, '#fafafa'], false), plane: true, playgroundOnly: true,
    p: { accel: 9, vmax: 76, brake: 18, turnR: 8, handling: 1.2, grip: 1 } };
  // ✈️ the airliner (makePlaneEl 'big'): flown as the small plane, but bigger, faster and slower to turn (PLJ)
  if (VEHICLES.airplane) VEHICLES.jet = { label: '✈️ Airliner', L: 50, W: 46, make: c => makePlaneEl('big', [c, '#1565c0'], false), plane: true, jet: true, playgroundOnly: true,
    p: { accel: 8, vmax: 112, brake: 18, turnR: 12, handling: 1, grip: 1 } };
  // 🚆 the train: a locomotive and its wagons (opts.wagons), on the railroad (see THE TRAIN)
  if (MODE === 'playground' && typeof makeTrainUnitEl === 'function') VEHICLES.train = { label: '🚆 Train', L: LOCO_LEN, W: TRAIN_WID, make: c => makeTrainUnitEl(trainLivery(), true), train: true, playgroundOnly: true,
    p: { accel: 9, vmax: 60, brake: 26, turnR: 30, handling: 1, grip: 1 } };
  const isHeli = () => !!(VEHICLES[opts.vehicle] && VEHICLES[opts.vehicle].heli);
  const isPlane = () => !!(VEHICLES[opts.vehicle] && VEHICLES[opts.vehicle].plane);
  const flying = () => isHeli() || isPlane();                                   // (an aircraft: 🚁 or ✈️)
  const aircraft = () => (isHeli() ? 'heli' : isPlane() ? 'plane' : VEHICLES[opts.vehicle] && VEHICLES[opts.vehicle].train ? 'train' : null);
  const HELI_MAX = 320, HELI_VH = 16;
  const walking = () => !!(VEHICLES[opts.vehicle] && VEHICLES[opts.vehicle].walker);
  const sailing = () => !!(VEHICLES[opts.vehicle] && VEHICLES[opts.vehicle].ship);
  const P = () => (VEHICLES[opts.vehicle] || VEHICLES.car).p;
  // 🏍️ in this game the motorbike carries two: the rider and a passenger behind
  function makeMotoTwoUp(color) {
    const g = makeMotoEl(color), riders = g.querySelectorAll('[data-rider]'), front = riders[0], frontHelmet = riders[riders.length - 1];
    // the passenger's shoulders tuck under the rider's back; their helmet, higher up, is seen whole on top
    const shoulders = svgEl('ellipse', { cx: -2.55, cy: 0, rx: 1.0, ry: 1.5, fill: '#5d4037', 'data-rider': '1', 'data-passenger': '1' });
    const helmet = svgEl('circle', { cx: -2.2, cy: 0, r: 0.85, fill: '#fafafa', stroke: 'rgba(0,0,0,0.45)', 'stroke-width': 0.25, 'data-rider': '1', 'data-passenger': '1' });
    g.insertBefore(shoulders, front);
    g.insertBefore(helmet, frontHelmet.nextSibling);
    return g;
  }
  // the big ones are for when you choose them: a new visit always starts in something smaller
  const NOT_DEFAULT = ['bus', 'semi'];
  // the colours, with their names: a little colour vocabulary on the side
  const COLORS = [['red', '#e53935'], ['blue', '#1e88e5'], ['yellow', '#fdd835'], ['white', '#f5f5f5'], ['black', '#263238'],
    ['green', '#43a047'], ['orange', '#fb8c00'], ['grey', '#9e9e9e'], ['purple', '#8e24aa'], ['pink', '#ec407a'], ['brown', '#795548']];
  // 🚶 the walker's hair colours (the clothes use COLORS)
  const HAIR_COLORS = [['black', '#212121'], ['brown', '#6d4c41'], ['blond', '#f2c94c'], ['red', '#c0392b'], ['grey', '#9e9e9e'], ['white', '#f0f0f0'],
    ['pink', '#ec407a'], ['blue', '#1e88e5'], ['green', '#43a047'], ['purple', '#8e24aa']];
  const hairHex = () => (!opts.hair && opts.person.hair) || (HAIR_COLORS.find(c => c[0] === opts.hair) || HAIR_COLORS[1])[1];
  const clothesHex = () => (!opts.clothes && opts.person.upper.col) || (COLORS.find(c => c[0] === opts.clothes) || COLORS[1])[1];
  const WALKER_SCALE = 0.95 / 0.85;  // the same size as the people in the traffic (house-city.js PED_SCALE)
  /* who the walker is: { fem, kid, size, w, skin, style (of the hair), beard, hat, glasses, bag, scarf, tie, upper, lower, shoe }, and, from a
     character file, name, and the file's own hair and upper.col. house-people-three.js (person) says what each is. The
     colours of the hair and the clothes are opts.hair and opts.clothes; '' is the character file's own. */
  const SKINS = ['#f7e0d2', '#f0cdb0', '#deb08a', '#bf8a5e', '#8e5d3d', '#553625'];      // (house-character.js: skin 1 … 6)
  const STYLES = { f: ['long', 'bob', 'bun', 'tail', 'pigtails', 'curly', 'long'], m: ['short', 'crew', 'quiff', 'curly', 'afro', 'bald', 'short'] };
  const PERSON0 = { fem: false, size: 1, w: 1, skin: '#deb08a', style: 'short', upper: { arm: 0.5 }, lower: { col: '#000066', leg: 'long' }, shoe: { col: '#f5f5f5' } };
  function randomPerson(fem) {
    const any = a => a[Math.floor(Math.random() * a.length)], p = x => Math.random() < x, kid = p(0.12), cloth = () => any(COLORS)[1], low = any(['#000066', '#37474f', '#212121', '#6d4c41', '#cccc66', '#1a3c5e']), q = Math.random();
    const u = { arm: any([0, 0.5, 0.5, 1]) }, l = { col: low, leg: 'long' };
    if (fem && q < 0.2) { u.hem = 69; u.onepiece = true; l.leg = 'bare'; } else if (fem && q < 0.42) { l.hem = any([40, 58, 76]); l.leg = 'bare'; l.col = cloth(); } else if (q < 0.62) l.leg = 'short'; else if (q > 0.88) { u.arm = 1; u.hem = 36; }
    const o = { fem, kid, size: kid ? 0.74 : 0.93 + Math.random() * 0.16, w: 0.88 + Math.random() * 0.3, skin: any(SKINS), style: any(fem ? STYLES.f : STYLES.m), upper: u, lower: l, shoe: { col: any(['#212121', '#f5f5f5', '#663300', '#c62828']), boot: p(0.15) } };
    if (p(0.25)) o.hat = { kind: any(['cap', 'cap', 'beanie', fem ? 'wide' : 'fedora']), col: cloth() };
    if (p(0.25)) o.glasses = { col: any(['#2b2b2b', '#15171a', '#8a5a2b']) };
    if (!fem && !kid && p(0.35)) o.beard = any(['moustache', 'goatee', 'beard', 'full']);
    if (p(0.2)) o.bag = cloth();
    return o;
  }
  /* A character made with the Character Poser (house-character.js, JSON), simplified: the body, the hair, the kind of
     clothes and their colours, hat, glasses, beard, bag. Not its pose, what it holds, the patterns or the face. null: it is not one. */
  const HAIR_HEX = { '1-0': '#17120f', '3-0': '#2e1f18', '4-0': '#46301f', '5-0': '#5e4128', '6-0': '#7b5a38', '7-0': '#9a7648', '8-0': '#b9955c', '9-0': '#d6b77c', '10-0': '#ead7a4', '9-1': '#cfc3a8', '8-4': '#c2a172', '5-6': '#5a3524', '5-7': '#7a4526', '7-77': '#b5551f', '6-88': '#8f1f1c', '5-99': '#5a2540', grey: '#9a9a98', white: '#e6e4de' };
  const HAIR_AS = { bald: 'bald', buzz: 'crew', crew: 'crew', short: 'short', sidepart: 'short', pompadour: 'quiff', curly: 'curly', afro: 'afro', bob: 'bob', long: 'long', ringlets: 'long', dreadlocks: 'long', ponytail: 'tail', bun: 'bun', pigtails: 'pigtails', braids: 'pigtails' };
  const BEARD_AS = { moustache: 'moustache', handlebar: 'moustache', soulpatch: 'goatee', goatee: 'goatee', chinstrap: 'beard', chops: 'beard', beard: 'beard', fullbeard: 'full' };
  const HAT_AS = { cap: ['cap', '#0066CC'], beanie: ['beanie', '#CC0000'], sunhat: ['wide', '#FFFFCC'], hardhat: ['hard', '#FFCC00'], fedora: ['fedora', '#666666'], bikehelmet: ['hard', '#CC0000'], headband: ['band', '#FF66CC'], bow: ['band', '#CC0000'], headphones: ['phones', '#333333'], headset: ['phones', '#333333'], skimask: ['mask', '#333333'] };
  const EYE_AS = { glasses: '#2b2b2b', round: '#8a5a2b', sunglasses: '#15171a', aviators: '#4d4a12', cycling: '#FF6600', sports: '#0066CC' };
  const UPPER_AS = {                                          // [its colour, how much of the arm it covers, the rest]
    tshirt: ['#CC0000', 0.5], polo: ['#00CC66', 0.5], shirt: ['#FFFFFF', 1], tank: ['#FFCC00', 0], coat: ['#0066CC', 1, { hem: 36 }], blouse: ['#CCCCFF', 1], sportstop: ['#FF66CC', 0], bikinitop: ['#FF66CC', 0, { bare: 'top' }],
    swimsuit: ['#0066CC', 0, { onepiece: true }], croptop: ['#FFCC00', 0.5, { bare: 'belly' }], croptank: ['#FF66CC', 0, { bare: 'belly' }], dress: ['#00CCCC', 0, { hem: 69, onepiece: true }], hoodie: ['#666666', 1], hoodieup: ['#666666', 1, { hood: true }],
    gown: ['#660066', 0, { hem: 150, onepiece: true }], vest: ['#666666', 1], jacket: ['#000066', 1, { hem: 21 }], jacketopen: ['#000066', 1, { hem: 21 }] };
  const LOWER_AS = { jeans: ['#000066', 'long'], trousers: ['#666666', 'long'], chinos: ['#CCCC66', 'long'], shorts: ['#000000', 'short'], cargopants: ['#666600', 'long'], trackpants: ['#000066', 'long'], bellbottoms: ['#0066CC', 'long'], bikinibottom: ['#FF66CC', 'bare'],
    swimbriefs: ['#000066', 'bare'], swimshorts: ['#00CCCC', 'short'], pleatedskirt: ['#FFFFFF', 'bare', 40], leggings: ['#000000', 'long'], skirt: ['#660066', 'bare', 76] };
  const SHOE_AS = { socks: ['#FFFFFF'], sneakers: ['#FFFFFF'], shoes: ['#000000'], boots: ['#663300', 1], hikingboots: ['#CC6600', 1], sandals: ['#CC6600'], platforms: ['#660066'], heels: ['#CC0000'] };
  function readCharacter(o) {
    if (Array.isArray(o)) o = o[0];
    if (o && typeof o === 'object' && o.character && typeof o.character === 'object') o = o.character;
    if (!o || typeof o !== 'object' || !(/^house-character\//.test(o.schema) || (o.bodyType && (o.hairStyle || o.skin)))) return null;
    const has = (t, k) => (typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k) ? t[k] : null), col = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d), n = (v, lo, hi, d) => { v = Math.round(Number(v)); return v >= lo && v <= hi ? v : d; };
    const acc = Array.isArray(o.accessories) ? o.accessories : [], h = n(o.height, 0, 5, 3), U = has(UPPER_AS, o.upperGarment), Lo = has(LOWER_AS, o.lowerGarment), F = has(SHOE_AS, o.footwear), hat = has(HAT_AS, o.headwear), eye = has(EYE_AS, o.eyewear);
    const swim = /^(bikini|swim)/.test(o.upperGarment || '') || /^(bikini|swim)/.test(o.lowerGarment || ''), skin = SKINS[n(o.skin, 1, 6, 3) - 1], SUIT = '#5d6b7a';
    const p = { name: typeof o.name === 'string' ? o.name.slice(0, 40) : '', file: true, fem: o.bodyType === 'female', kid: h === 0, size: h ? [0.86, 0.93, 1, 1.07, 1.14][h - 1] : 0.76, w: [0.82, 0.91, 1, 1.14, 1.3][n(o.weight, 1, 5, 3) - 1], skin,
      hair: has(HAIR_HEX, String(o.hairColor)) || '#46301f', style: has(HAIR_AS, o.hairStyle) || 'short', beard: h ? has(BEARD_AS, o.facialHair) : null };
    p.upper = U ? Object.assign({ col: col(o.upperColor, U[0]), arm: U[1] }, U[2]) : swim ? (p.fem && !U ? { col: col(o.lowerColor, Lo ? Lo[0] : SUIT), arm: 0, bare: 'top' } : { col: skin, arm: 0 }) : { col: SUIT, arm: 0.5 };
    p.lower = Lo ? { col: col(o.lowerColor, Lo[0]), leg: Lo[1], hem: Lo[2] || 0 } : { col: swim ? p.upper.col : SUIT, leg: swim || (U && U[2] && U[2].onepiece) ? 'bare' : 'short' };
    p.shoe = F ? { col: col(o.footwearColor, F[0]), boot: !!F[1] } : { col: skin };
    if (hat) p.hat = { kind: hat[0], col: col(o.headwearColor, hat[1]) };
    if (eye) p.glasses = { col: col(/^(glasses|round)$/.test(o.eyewear) ? null : o.eyewearColor, eye) };
    if (acc.includes('backpack')) p.bag = col(o.packColor, '#CC6600');
    if (acc.includes('scarf')) p.scarf = col(o.scarfColor, '#CC0000');
    if (acc.includes('tie')) p.tie = col(o.tieColor, '#CC0000');
    return p;
  }
  // seen from above, as the engine draws the city's people: shoulders (the clothes), head (the hair), two feet
  function makeWalkerEl() {
    const who = opts.person, skin = who.skin, g = svgEl('g', {}), body = svgEl('g', { transform: 'scale(' + (WALKER_SCALE * (who.kid ? 0.82 : 1)).toFixed(3) + ')' });
    g.person = Object.assign({}, who, { hair: hairHex(), upper: Object.assign({}, who.upper, { col: clothesHex() }) });      // (for the 3D map)
    body.appendChild(svgEl('ellipse', { cx: 0.5, cy: 0.6, rx: 1.4, ry: 1.9, fill: 'rgba(0,0,0,0.2)' }));
    [-1, 1].forEach(sd => body.appendChild(svgEl('ellipse', { cx: 0, cy: sd * 0.75, rx: 0.75, ry: 0.42, fill: who.shoe.col, stroke: 'rgba(0,0,0,0.35)', 'stroke-width': 0.12, 'data-foot': sd })));
    const shirt = clothesHex();
    body.appendChild(svgEl('ellipse', { cx: 0, cy: 0, rx: 0.95, ry: 1.65, fill: shirt, stroke: shirt === '#263238' ? '#000' : 'rgba(0,0,0,0.35)', 'stroke-width': 0.25 }));
    [-1, 1].forEach(sd => body.appendChild(svgEl('ellipse', { cx: 0.15, cy: sd * 1.45, rx: 0.42, ry: 0.32, fill: skin, stroke: 'rgba(0,0,0,0.25)', 'stroke-width': 0.15, 'data-hand': sd })));   // hands
    body.appendChild(svgEl('circle', { cx: 0.1, cy: 0, r: 0.85, fill: who.style === 'bald' ? skin : hairHex(), stroke: 'rgba(0,0,0,0.3)', 'stroke-width': 0.15 }));
    if (/^(long|tail|bun|bob)$/.test(who.style)) body.appendChild(svgEl('ellipse', { cx: -0.75, cy: 0, rx: 0.5, ry: who.style === 'tail' || who.style === 'bun' ? 0.32 : 0.72, fill: hairHex(), stroke: 'rgba(0,0,0,0.25)', 'stroke-width': 0.12 }));
    if (who.hat) body.appendChild(svgEl('circle', { cx: 0, cy: 0, r: who.hat.kind === 'wide' ? 1.25 : 0.78, fill: who.hat.col, stroke: 'rgba(0,0,0,0.35)', 'stroke-width': 0.15 }));
    body.appendChild(svgEl('ellipse', { cx: 0.62, cy: 0, rx: 0.22, ry: 0.42, fill: skin }));                            // the face, looking ahead
    g.appendChild(body);
    return g;
  }
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16), ch = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
    return '#' + ch.map(v => v.toString(16).padStart(2, '0')).join('');
  }
  function carBody() {
    const V = VEHICLES[opts.vehicle] || VEHICLES.car;
    if (V.walker) { car.L = V.L; car.W = V.W; return V.make(); }
    const color = V.fixed || (COLORS.find(c => c[0] === opts.color) || COLORS[0])[1];
    car.L = V.L; car.W = V.W;
    const body = V.make(color);
    // indicator lamps: front and back corners on each side (on a motorbike, little ones
    // on the ends of the handlebars and beside the tail lamp)
    if (V.smallLamps) [['L', -1], ['R', 1]].forEach(([side, sd]) => [[1.9, 1.55], [-car.L / 2 + 0.5, 0.75]].forEach(([x, y]) =>
      body.appendChild(svgEl('rect', { x: x - 0.3, y: sd * y - 0.25, width: 0.6, height: 0.5, rx: 0.2, class: 'blinker blinker-' + side }))));
    else [['L', -1], ['R', 1]].forEach(([side, sd]) => [car.L / 2 - 1.2, -car.L / 2 + 0.6].forEach(x =>
      body.appendChild(svgEl('rect', { x: x - 0.6, y: sd * (car.W / 2) - 0.75, width: 1.6, height: 1.5, rx: 0.4, class: 'blinker blinker-' + side }))));
    return body;
  }
  // 🚛 the semi's trailer: a white box with a stripe in the cab's colour, its own indicators at the back
  function trailerBody() {
    const V = VEHICLES[opts.vehicle] || VEHICLES.car;
    if (!V.trailer) return null;
    const color = (COLORS.find(c => c[0] === opts.color) || COLORS[0])[1];
    const el = makeTrailerEl(['#eceff1', color]);
    [['L', -1], ['R', 1]].forEach(([side, sd]) =>
      el.appendChild(svgEl('rect', { x: -SEMI.L / 2 + 0.4, y: sd * (SEMI.W / 2) - 0.75, width: 1.6, height: 1.5, rx: 0.4, class: 'blinker blinker-' + side })));
    return el;
  }
  function makeCar() {
    car.layer = svgEl('g', { id: 'playerCar', 'pointer-events': 'none' });
    // the guide lines go under the car
    car.wayEl = svgEl('g', { class: 'way-guides' });
    car.wayAsk = svgEl('g', { class: 'way-ask', opacity: 0 });
    car.wayAsk.appendChild(svgEl('circle', { r: 6.5 }));
    const q = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', y: 0.5 });
    q.textContent = '?';
    car.wayAsk.appendChild(q);
    car.layer.appendChild(car.wayEl);
    car.layer.appendChild(car.wayAsk);
    car.el = carBody();
    car.layer.appendChild(car.el);
    setTrailer();
    svg.appendChild(car.layer);
  }
  function setTrailer() {
    if (car.trailer) { car.trailer.el.remove(); car.trailer = null; }
    const el = trailerBody();
    if (!el) return;
    car.layer.appendChild(el);                       // over the tractor: the trailer rests on its fifth wheel
    car.trailer = { el, phi: 0, pose: null, ease: 0 };
    if (car.sm) placeTrailer();
  }
  // a new type or colour while driving: the same car, a new body
  function restyleCar() {
    if (!car.layer) return;
    const nb = carBody();
    car.layer.replaceChild(nb, car.el);
    car.el = nb;
    if (car.passengerOff) nb.querySelectorAll('[data-passenger]').forEach(e => { e.style.display = 'none'; });
    setTrailer();
    if (isTrain() && T) setWagons(); else { (car.wagons || []).forEach(w => w.remove()); car.wagons = []; }
    wayKey = '';
    if (car.sm) { drawCar(); drawWay(); }
  }

  /* ── 🚦 traffic (medium and up): the engine's cars, buses, trains and people
     see this car (they queue behind it and wait for it), and it bumps into them ── */
  /* ── 🚇 in a tunnel ──
     The bores between tunnel mouths, worked out once per city. While the car is
     in one (or passing under an overpass) it is drawn as a ghost, the bore's
     walls show around it, and so do the other vehicles in there. */
  let tunnelInfo = null;
  const PORTAL_OFF = HouseCity.PORTAL_OFF || CELL / 2 - 7;     // the portal face, past the tunnel square's middle (as the engine draws it)
  function tunnels() {
    if (tunnelInfo && tunnelInfo.city === S.city) return tunnelInfo.list;
    const list = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const e = tunnelDir(grid[r][c]);
      if (!e) continue;
      const p = tunnelPartner(r, c);
      if (!p || (p.r * COLS + p.c) < (r * COLS + c)) continue;     // each pair once
      const far = BACK[e], [dr, dc] = DV[far], a = { x: c * CELL + CELL / 2 + dc * PORTAL_OFF, y: r * CELL + CELL / 2 + dr * PORTAL_OFF };
      const b = { x: p.c * CELL + CELL / 2 - dc * PORTAL_OFF, y: p.r * CELL + CELL / 2 - dr * PORTAL_OFF };
      const ew = !!dc;
      list.push({ ew, lo: ew ? Math.min(a.x, b.x) : Math.min(a.y, b.y), hi: ew ? Math.max(a.x, b.x) : Math.max(a.y, b.y), mid: ew ? a.y : a.x, key: r + ',' + c,
        ends: [{ r, c }, { r: p.r, c: p.c }] });
    }
    tunnelInfo = { city: S.city, list };
    return list;
  }
  // the tunnel bore a point is in (within `band` of its middle line), if any
  function tunnelAt(x, y, band) {
    for (const t of tunnels()) {
      const along = t.ew ? x : y, across = t.ew ? y : x;
      if (along >= t.lo && along <= t.hi && Math.abs(across - t.mid) <= band) return t;
    }
    return null;
  }
  // free driving: in through a mouth, and out of the other one
  function updateUnder() {
    const wasMouth = free.atMouth;
    const c = Math.floor(free.x / CELL), r = Math.floor(free.y / CELL);
    free.atMouth = inGrid(r, c) && !!tunnelDir(grid[r][c]);
    const bore = tunnelAt(free.x, free.y, ARM_W / 2 + 1);
    if (bore && (free.under || wasMouth || free.atMouth)) free.under = true;
    else if (!bore) free.under = false;
  }
  function inTunnelNow() {
    if (!car.sm) return null;
    const p = carPose();
    const t = tunnelAt(p.x, p.y, CELL * 0.42);
    if (!t) return null;
    if (free.on && !align && !parkMode) return free.under ? t : null;
    return (t.ew ? Math.abs(p.hx) : Math.abs(p.hy)) > 0.7 ? t : null;     // along the bore — not on a street that crosses above it
  }
  // the way under an overpass, as a short tube: across the highway deck, along the road beneath
  function underTube() {
    if (!underOverpassNow()) return null;
    const here = carCell(), cell = grid[here.r][here.c], h = HW_W / 2 + 1.6;
    const cx = here.c * CELL + CELL / 2, cy = here.r * CELL + CELL / 2, ew = cell.special === 'overpass-v';   // (-v: the highway runs N–S, the road beneath E–W)
    return { ew, lo: (ew ? cx : cy) - h, hi: (ew ? cx : cy) + h, mid: ew ? cy : cx, key: 'u' + here.r + ',' + here.c, under: true };
  }
  function underOverpassNow() {
    if (!car.sm) return false;
    const here = carCell();
    if (!isOverpassAt(here.r, here.c)) return false;
    return !onHighway();
  }
  let viewEl = null, wallsEl = null, ghostsEl = null, viewKey = '';
  function renderTunnelView() {
    const t = inTunnelNow() || underTube();
    const op = (t || ghost) ? '0.5' : '';
    if (car.layer.style.opacity !== op) car.layer.style.opacity = op;
    if (!viewEl || !viewEl.isConnected) {
      viewEl = svgEl('g', { id: 'tunnelView', 'pointer-events': 'none' });
      wallsEl = svgEl('g', {}); ghostsEl = svgEl('g', {});
      viewEl.appendChild(wallsEl); viewEl.appendChild(ghostsEl);
      viewKey = '';
    }
    if (viewEl.nextSibling !== car.layer) car.layer.parentNode.insertBefore(viewEl, car.layer);
    // the walls of the tunnel (or of the way under the overpass)
    const key = t ? t.key : '';
    if (key !== viewKey) {
      viewKey = key;
      wallsEl.innerHTML = '';
      if (t) {
        const w = ARM_W / 2 + 3, L = t.hi - t.lo;
        const rect = t.ew ? { x: t.lo, y: t.mid - w, width: L, height: 2 * w } : { x: t.mid - w, y: t.lo, width: 2 * w, height: L };
        wallsEl.appendChild(svgEl('rect', Object.assign({ fill: 'rgba(28,28,34,0.62)' }, rect)));
        [-1, 1].forEach(sd => wallsEl.appendChild(svgEl('line', t.ew
          ? { x1: t.lo, x2: t.hi, y1: t.mid + sd * w, y2: t.mid + sd * w, stroke: '#cfc6b4', 'stroke-width': 1.6 }
          : { y1: t.lo, y2: t.hi, x1: t.mid + sd * w, x2: t.mid + sd * w, stroke: '#cfc6b4', 'stroke-width': 1.6 })));
        wallsEl.appendChild(svgEl('line', t.ew
          ? { x1: t.lo, x2: t.hi, y1: t.mid, y2: t.mid, stroke: 'rgba(255,255,255,0.45)', 'stroke-width': 1, 'stroke-dasharray': '5 5' }
          : { y1: t.lo, y2: t.hi, x1: t.mid, x2: t.mid, stroke: 'rgba(255,255,255,0.45)', 'stroke-width': 1, 'stroke-dasharray': '5 5' }));
        for (let q = t.lo + 8; q < t.hi - 4; q += 16) [-1, 1].forEach(sd =>                       // the lamps along the walls
          wallsEl.appendChild(svgEl('circle', t.ew ? { cx: q, cy: t.mid + sd * (w - 1.2), r: 0.9, fill: '#ffd54f' } : { cx: t.mid + sd * (w - 1.2), cy: q, r: 0.9, fill: '#ffd54f' })));
      }
    }
    // the other vehicles (and people) down there with it, as ghosts
    if (ghostsEl.firstChild) ghostsEl.textContent = '';
    if (t && LEVEL.traffic) {
      const want = t.under ? 'under' : 'tunnel';
      HouseCity.trafficBodies().forEach(o => {
        const along = t.ew ? o.x : o.y, across = t.ew ? o.y : o.x;
        if (along < t.lo - o.half || along > t.hi + o.half || Math.abs(across - t.mid) > CELL * 0.42) return;
        if (levelOf(o.x, o.y, o.hx, o.hy) !== want) return;
        const ang = Math.atan2(o.hy, o.hx) * 180 / Math.PI;
        const gEl = svgEl('g', { transform: `translate(${o.x.toFixed(1)} ${o.y.toFixed(1)}) rotate(${ang.toFixed(1)})` });
        if (o.kind === 'person') gEl.appendChild(svgEl('circle', { r: 1.6, fill: 'rgba(255,255,255,0.55)', stroke: 'rgba(255,255,255,0.9)', 'stroke-width': 0.5 }));
        else {
          gEl.appendChild(svgEl('rect', { x: -o.half, y: -o.wid / 2, width: 2 * o.half, height: o.wid, rx: 1.6, fill: 'rgba(255,255,255,0.32)', stroke: 'rgba(255,255,255,0.85)', 'stroke-width': 0.7 }));
          gEl.appendChild(svgEl('rect', { x: o.half - 4, y: -o.wid / 2 + 1, width: 2, height: o.wid - 2, rx: 0.6, fill: 'rgba(255,255,255,0.6)' }));   // windscreen: which way it faces
        }
        ghostsEl.appendChild(gEl);
      });
    }
  }

  let blockedFor = 0, ghost = false;
  // it is seen only by the vehicles on its own level: in a tunnel by the ones in the
  // tunnel (not the cars on the highway above), under an overpass by the ones under it
  const PLAYER_OBS = { type: 'player', domain: 'land', pos: { x: 0, y: 0, hx: 1, hy: 0 }, vel: 0, waitingFor: null, atSignal: false, bodies: () => playerBodies(),
    sees: v => !v || !v.pos || meets(playerLevel, levelOf(v.pos.x, v.pos.y, v.pos.hx, v.pos.hy)) };
  let playerLevel = 'ground';
  function playerBodies() {
    if (!car.sm) return [];
    const p = carPose(), out = [{ x: p.x, y: p.y, hx: p.hx, hy: p.hy, half: car.L / 2, wid: car.W }];
    const t = car.trailer;
    if (t && t.pose) out.push({ x: t.pose.x, y: t.pose.y, hx: Math.cos(t.pose.th), hy: Math.sin(t.pose.th), half: SEMI.L / 2, wid: SEMI.W });
    return out;
  }
  // how many points of other road users are inside this car (and what kind the last one was)
  // which level a body is on: in a tunnel, on an overpass's highway deck, on the road under it, or on the ground
  function levelOf(x, y, hx, hy) {
    const t = tunnelAt(x, y, CELL * 0.42);
    if (t && (t.ew ? Math.abs(hx) : Math.abs(hy)) > 0.7) return 'tunnel';
    const c = Math.floor(x / CELL), r = Math.floor(y / CELL), cell = inGrid(r, c) && grid[r][c];
    if (cell && isOverpassAt(r, c)) return (cell.special === 'overpass-h' ? Math.abs(hx) : Math.abs(hy)) > 0.7 ? 'deck' : 'under';
    return 'ground';
  }
  const meets = (a, b) => a === b || (a !== 'tunnel' && b !== 'tunnel' && (a === 'ground' || b === 'ground'));
  function myLevel() {
    if (inTunnelNow()) return 'tunnel';
    const p = carPose();
    const lv = levelOf(p.x, p.y, p.hx, p.hy);
    return lv === 'tunnel' ? 'ground' : lv;                       // (over a tunnel, on the street above it)
  }
  function trafficHit() {
    const mine = playerBodies(), res = { n: 0, kind: null };
    if (!mine.length) return res;
    if (flying() && free.alt > 3) return res;                         // 🚁 up in the air: over the traffic
    const lv = myLevel();
    const onFoot = walking() && free.on;
    HouseCity.trafficBodies().forEach(o => {
      if (onFoot && o.kind === 'person') return;                      // on foot: people step round each other
      if (!meets(lv, levelOf(o.x, o.y, o.hx, o.hy))) return;        // a car on the highway over the tunnel, say
      const step = Math.max(1, o.half / 3), rr = Math.max(0.5, o.wid / 2 - 0.4);
      for (let t = -o.half; t <= o.half + 1e-6; t += step) {
        const px = o.x + o.hx * t, py = o.y + o.hy * t;
        for (const b of mine) {
          const dx = px - b.x, dy = py - b.y;
          if (Math.abs(dx * b.hx + dy * b.hy) < b.half + rr && Math.abs(-dx * b.hy + dy * b.hx) < b.wid / 2 + rr) { res.n++; res.kind = o.kind; res.dot = o.hx * b.hx + o.hy * b.hy; }
        }
      }
    });
    return res;
  }
  function trafficBump(kind) {
    if (performance.now() - bumpAt < 1500) return;
    bumpAt = performance.now();
    toast(kind === 'person' ? '⚠️ Stop! Watch out for people crossing.' : kind === 'train' ? '🚂 Stop! Wait for the train.' : '💥 Bump! Watch out for the traffic.');
  }
  function syncObstacle() {
    if (!LEVEL.traffic || !car.sm) return;
    playerLevel = myLevel();
    const p = carPose();
    PLAYER_OBS.pos = flying() && free.alt > 3 ? { x: -1e5, y: -1e5, hx: 1, hy: 0 } : { x: p.x, y: p.y, hx: p.hx, hy: p.hy };      // (🚁 in the air: nothing in the traffic's way)
    PLAYER_OBS.vel = Math.max(0, car.v);
  }

  function startDriving() {
    if (LEVEL.traffic) HouseCity.setObstacles([PLAYER_OBS]);
    align = null; free.on = false;
    $('wayBtn').setAttribute('aria-pressed', String(showWay));
    makeCar();
    placeCarAtStart();
    setFreeMode(false);
    if (walking()) startWalking();
    drawCar();
    if (!driveRaf) { lastT = 0; driveRaf = requestAnimationFrame(step); }
  }
  function stopDriving() {
    HouseCity.driveCam = null;
    if (window.HouseCity && HouseCity.setObstacles) HouseCity.setObstacles([]);
    if (driveRaf) cancelAnimationFrame(driveRaf);
    driveRaf = 0;
    releaseAll();
  }

  // 🛣️ faster on the highway; ❄️ less grip in a snowy city
  const HW_FAST = 1.35;
  function onHighway() {
    if (free.under || (car.sm && tunnelAt(carPose().x, carPose().y, CELL * 0.42) && inTunnelNow())) return false;   // (in a tunnel under it)
    const here = carCell();
    if (!inGrid(here.r, here.c)) return false;
    const cell = grid[here.r][here.c], p = carPose();
    if (cell.kind === 'highway' || (isOverpassCell(cell) && !isOverpassAt(here.r, here.c))) return true;   // (an interchange square is highway)
    if (!isOverpassCell(cell)) return false;
    const ew = cell.special === 'overpass-h';
    return ew ? Math.abs(p.hx) > 0.7 : Math.abs(p.hy) > 0.7;          // on the deck, not the road beneath
  }
  const snowGrip = () => (S.city && S.city.theme === 'winter' ? 0.75 : 1);
  function curveCap(s) {
    const sm = car.sm;
    const k = Math.sqrt(P().grip * snowGrip());          // more grip, faster round corners
    for (const u of sm.uturns) if (s > u.s0 - 22 && s < u.s1) return UTURN_V * k;
    const a = sampleAt(sm, s), b = sampleAt(sm, s + 16);
    return a.hx * b.hx + a.hy * b.hy < 0.92 ? CURVE_V * k : Infinity;
  }

  // Pedals → speed, the same in both modes. Speed is signed: backwards is
  // below 0.
  // ⛽ Gas: the throttle opens the longer it is held (how fast: gas
  //    sensitivity; how it builds: the gas curve) and closes quickly when let
  //    go. The throttle sets how fast the car wants to go.
  // 🛑 Brake / ⏪ Reverse: one pedal. Held while moving, it brakes; still held
  //    once the car has stopped, it backs up. Let go, and the car rolls to a stop.
  const pedal = { throttle: 0, stillHeld: 0, reversing: false };
  // held at a stop this long before backing up — longer than the half-second
  // stop that counts as arriving, so stopping at a place with the brake held still arrives
  const REV_DELAY = 0.7;
  function pedals(dt, done, vmax) {
    const p = P(), gasFull = 3 / opts.gasSens;                                     // seconds to full throttle (0.6 s in the middle)
    pedal.throttle = input.gas ? Math.min(1, pedal.throttle + dt / gasFull) : Math.max(0, pedal.throttle - dt / 0.15);
    const thr = CURVES[opts.gasCurve].f(pedal.throttle);
    // the brake pedal: braking until stopped, then (still held) backing up
    if (input.brake) {
      if (car.v > 0.5) pedal.stillHeld = 0;
      else pedal.stillHeld += dt;
      if (car.v < -0.5 || pedal.stillHeld > REV_DELAY) pedal.reversing = true;
    } else { pedal.stillHeld = 0; if (car.v > -0.5) pedal.reversing = false; }
    let target = 0, rate = COAST;
    const revAcc = Math.min(ACCEL_REV, p.accel * 0.7), vrev = Math.min(VREV, p.vmax * 0.35);
    if (input.gas) { target = vmax * thr; rate = car.v < 0 ? p.brake : (car.v < target ? p.accel : COAST); }
    else if (input.brake && pedal.reversing) { target = -vrev; rate = car.v > 0 ? p.brake : revAcc; }
    else if (input.brake) { target = 0; rate = p.brake; }
    if (done) { target = 0; rate = p.brake; }
    if (car.v < target) car.v = Math.min(target, car.v + rate * dt);
    else if (car.v > target) car.v = Math.max(target, car.v - rate * dt);
  }

  function step(t) {
    driveRaf = requestAnimationFrame(step);
    const dt = (lastT ? Math.min(0.05, (t - lastT) / 1000) : 0) * simScale;
    lastT = t;
    if (!car.sm || S.screen !== 'game') return;
    const done = tripDone();

    // 🚦 traffic: remember where the car was, in case this frame's move runs into someone
    const before = LEVEL.traffic && !align ? trafficHit() : null;
    const was = before && { s: car.s, x: free.x, y: free.y, th: free.th, t: car.trailer && { phi: car.trailer.phi, pose: car.trailer.pose } };
    if (walking() && free.on) walkStep(dt);
    else if (align) alignStep(dt);
    else if (parkMode === 'parked') parkedStep();
    else if (free.on) freeStep(dt, done);
    else assistStep(dt, done);
    if (before) {
      if (!free.on) updateTrailer(dt);
      const after = trafficHit();
      // stuck nose to nose with someone who is waiting for this car (a car
      // pulling out across it, say) for a few seconds: squeeze past, see-through,
      // until clear — rather than both waiting for ever
      if (ghost && !after.n) ghost = false;
      if (after.n > before.n && !ghost) {                     // ran into a car, a train or a person: stay put
        car.s = was.s; Object.assign(free, { x: was.x, y: was.y, th: was.th });
        if (was.t) Object.assign(car.trailer, was.t);
        if (Math.abs(car.v) > 10) trafficBump(after.kind);
        car.v = 0;
        if (input.gas || input.brake) blockedFor += dt;
        // (never through a train or a person, nor through the back of a car queuing in front)
        if (blockedFor > 3 && after.kind !== 'train' && after.kind !== 'person' && Math.abs(after.dot) < 0.8) ghost = true;
      } else if (!after.n) blockedFor = 0;
    }

    updateTrailer(dt);
    syncObstacle();
    updateParkTarget(dt);
    car.blink = (car.blink + dt) % 0.8;
    car.still = Math.abs(car.v) < 0.8 ? car.still + dt : 0;
    checkArrival();
    // the car above the street names and the city's own traffic, but under the traffic lights
    // (with no traffic, above everything)
    const lights = svg.querySelector('#signalLayer');
    if (lights) { if (car.layer.nextSibling !== lights) svg.insertBefore(car.layer, lights); }
    else if (svg.lastChild !== car.layer) svg.appendChild(car.layer);
    renderTunnelView();
    $('brakeBtn').classList.toggle('rev', pedal.reversing && input.brake);
    drawCar();
    drawWay();
    renderDash();
    if (!walking()) updateProx(dt);
    if (free.on) renderWheel();
  }

  /* ── backing into a side road (driver assist): with ⬅️ or ➡️ on while reversing
     towards a junction, the back of the car swings into the road on that side — the
     way the wheel turns it, as in a real car (⬅️: the road on the car's left). The
     road behind the car is re-planned to come from there; the road ahead, and the
     car itself, stay where they are. Then, driving forward, the car decides afresh
     at the junction (see undoAhead): a three-point turn. ── */
  function reverseTurn() {
    const sg = car.signal;
    if (sg !== 'L' && sg !== 'R') return;
    const sm = car.sm, rear = (car.trailer ? SEMI.rear : car.L / 2), rearS = car.s - rear;
    // the square the back of the car is about to back into: the last one behind it on the line
    let k = -1;
    for (let i = car.verts.length - 2; i >= 1; i--) if (car.verts[i].cell && sm.vertexS[i] < rearS) { k = i; break; }
    if (k < 1) return;
    const J = car.verts[k], K = car.verts[k + 1];
    if (!J.cell || !K || !K.cell || !inGrid(J.r, J.c)) return;
    // how far the back is from J's square (the last sample on the line still in it)
    let sEnd = -1, iR = 0;
    while (iR < sm.length - 1 && sm[iR + 1].s <= rearS) iR++;
    if (sm[iR].r === J.r && sm[iR].c === J.c) return;        // the back is in it already: too late to turn there
    for (let i = iR; i >= 0; i--) if (sm[i].r === J.r && sm[i].c === J.c) { sEnd = sm[i].s; break; }
    if (sEnd < 0 || rearS - sEnd > 8) return;                 // not there yet (or already in it: too late)
    const h = headingOf(J, K), side = sg === 'L' ? TO_LEFT[h] : TO_RIGHT[h];
    if (!roadExits(J.r, J.c).includes(side)) return;
    const P = car.verts[k - 1];
    if (P && headingOf(P, J) === BACK[side]) return;         // it already came from that road
    const S = vtx(J.r + DV[side][0], J.c + DV[side][1]);
    const pre = [];
    const S2r = S.r + DV[side][0], S2c = S.c + DV[side][1];
    if (inGrid(S2r, S2c) && isLane(grid[S2r][S2c])) pre.push(vtx(S2r, S2c));
    else pre.push({ x: S.x + DV[side][1] * CELL / 2, y: S.y + DV[side][0] * CELL / 2, r: S.r, c: S.c, cell: false });   // (a dead end: as far as its end)
    pre.push(S, vtx(J.r, J.c));
    const verts = pre.concat(car.verts.slice(k + 1)), nsm = samplesFor(verts);
    car.s += nsm.vertexS[pre.length] - sm.vertexS[k + 1];   // the same place: K's arc doesn't change
    car.verts = verts; car.sm = nsm;
    car.signal = null; car.lastPlan = null; wayKey = '';
    renderSignals();
  }

  /* ── 📶 parking sensors: front-left and front-right above the steering wheel,
     rear-left and rear-right below it. Each bar lights 🟩🟨🟥 from its outer end
     inwards the closer something is on that side of the car's way — a vehicle or a
     person (with driver assist, along its lane), or (free driving) a wall, a building
     or the water. Something straight ahead (or behind) lights both bars. ── */
  const PROX_N = 6, PROX_RANGE = 30, PROX_L = ['🟩', '🟩', '🟨', '🟨', '🟥', '🟥'], PROX_R = ['🟥', '🟥', '🟨', '🟨', '🟩', '🟩'];
  let proxEl = null, proxRearEl = null, proxKey = '', proxTick = 0;
  let proxMissAt = -1e9;
  function ensureProx() {
    if (proxEl && proxEl.isConnected && proxRearEl && proxRearEl.isConnected) return proxEl;
    if (performance.now() - proxMissAt < 1000) return null;              // (no wheel on this page: look again in a second)
    const wrap = document.querySelector('#dash .wheel-wrap') || document.querySelector('.wheel-wrap');
    if (!wrap) { proxMissAt = performance.now(); return null; }
    const old = document.getElementById('proxStyle');
    if (old) old.remove();
    const st = document.createElement('style');
    st.id = 'proxStyle';
    st.textContent = '.wheel-wrap{ position:relative; padding-top:16px; padding-bottom:16px; }' +
      '.prox{ position:absolute; left:50%; transform:translateX(-50%); display:flex; gap:8px; justify-content:center; font-size:12px; line-height:1; letter-spacing:-1px; white-space:nowrap; }' +
      '#prox{ top:0; } #proxRear{ bottom:0; }' +
      '@media (max-width:420px){ .wheel-wrap{ padding-top:12px; padding-bottom:12px; } .prox{ font-size:8px; gap:4px; } }';
    document.head.appendChild(st);
    const bar = (id, label) => '<span id="' + id + '" title="' + label + '" aria-label="' + label + '"></span>';
    proxEl = document.getElementById('prox');
    if (!proxEl) { proxEl = document.createElement('div'); proxEl.id = 'prox'; wrap.insertBefore(proxEl, wrap.firstChild); }
    proxEl.className = 'prox';
    proxEl.innerHTML = bar('proxFL', 'Front left sensor') + bar('proxFR', 'Front right sensor');
    proxRearEl = document.getElementById('proxRear');
    if (!proxRearEl) { proxRearEl = document.createElement('div'); proxRearEl.id = 'proxRear'; wrap.appendChild(proxRearEl); }
    proxRearEl.className = 'prox';
    proxRearEl.innerHTML = bar('proxRL', 'Rear left sensor') + bar('proxRR', 'Rear right sensor');
    proxKey = '';
    return proxEl;
  }
  // how far ahead (dir 1) or behind (dir -1) the nearest thing is on the car's left and
  // on its right, from the bumper: { L, R } (Infinity: nothing in range). Sides are the
  // car's own, front or back; something across the middle counts for both.
  function proxDist(dir) {
    const out = { L: Infinity, R: Infinity };
    const bodies = (window.HouseCity && HouseCity.trafficBodies) ? HouseCity.trafficBodies() : [];
    const lv = typeof myLevel === 'function' ? myLevel() : null;
    const near = bodies.filter(o => !lv || meets(lv, levelOf(o.x, o.y, o.hx, o.hy)));
    const p0 = carPose(), w = car.W / 2, m = 1, mid = 0.6;
    const tr = car.trailer && car.trailer.pose;
    const reach = dir > 0 ? car.L / 2 : (car.trailer ? SEMI.rear : car.L / 2);
    const onPath = !free.on && !align && parkMode !== 'parked' && car.sm;
    const hit = (side, d) => { if (d < out[side]) out[side] = d; };
    for (let d = 0; d <= PROX_RANGE; d += 1.5) {
      if (out.L <= d && out.R <= d) break;
      let x, y, hx, hy;
      if (onPath) {
        const q = sampleAt(car.sm, car.s + dir * (reach + d));
        x = q.x; y = q.y; hx = q.hx; hy = q.hy;
      } else {
        const th = dir < 0 && tr ? tr.th : Math.atan2(p0.hy, p0.hx);
        hx = Math.cos(th); hy = Math.sin(th);
        const ox = dir < 0 && tr ? tr.x - hx * SEMI.L / 2 : p0.x + dir * p0.hx * reach;
        const oy = dir < 0 && tr ? tr.y - hy * SEMI.L / 2 : p0.y + dir * p0.hy * reach;
        x = ox + dir * hx * d; y = oy + dir * hy * d;
        // walls: the car's left half and its right half (the middle counts for both)
        const at = o => groundAt(x - hy * o, y + hx * o) === 'wall';
        if (at(0)) { hit('L', d); hit('R', d); }
        if (at(-w) || at(-w / 2)) hit('L', d);
        if (at(w) || at(w / 2)) hit('R', d);
      }
      for (const o of near) {
        const dx = o.x - x, dy = o.y - y;
        // the other body's extent along and across this point's heading
        const ca = Math.abs(o.hx * hx + o.hy * hy), cs = Math.abs(o.hx * -hy + o.hy * hx);
        const extAl = o.half * ca + o.wid / 2 * cs, extAc = o.half * cs + o.wid / 2 * ca;
        if (Math.abs(dx * hx + dy * hy) > extAl + 0.6) continue;
        const ac = dx * -hy + dy * hx;                      // across: + on the car's right
        const lo = ac - extAc, hi = ac + extAc;
        if (hi < -w - m || lo > w + m) continue;            // beside the car's way, not in it
        if (lo < mid) hit('L', d);
        if (hi > -mid) hit('R', d);
      }
    }
    return out;
  }
  function updateProx(dt) {
    const el = ensureProx();
    if (!el || !car.sm) return;
    proxTick -= dt;
    if (proxTick > 0) return;
    proxTick = 0.1;
    const lit = d => d === Infinity ? 0 : Math.max(1, Math.min(PROX_N, Math.ceil((PROX_RANGE - d) / PROX_RANGE * PROX_N + 0.001)));
    const f = proxDist(1), b = proxDist(-1);
    const n = [lit(f.L), lit(f.R), lit(b.L), lit(b.R)];
    const key = n.join('|');
    if (key === proxKey) return;
    proxKey = key;
    // each bar lights from its outer end (green) inwards
    const left = k => PROX_L.map((e, i) => i < k ? e : '⬛').join(''), right = k => PROX_R.map((e, i) => i >= PROX_N - k ? e : '⬛').join('');
    document.getElementById('proxFL').textContent = left(n[0]);
    document.getElementById('proxFR').textContent = right(n[1]);
    document.getElementById('proxRL').textContent = left(n[2]);
    document.getElementById('proxRR').textContent = right(n[3]);
  }

  /* ── backing up undoes the plan: a decision the car made for a square ahead
     (a turn, a U-turn, a roundabout exit) is taken back once the car has backed
     out of that square, so driving forward again it decides afresh — with the
     indicator as it is now. ── */
  function undoAhead() {
    let changed = false;
    for (let guard = 0; guard < 8; guard++) {
      const n = car.verts.length;
      if (n < 3) break;
      // the way ahead only differs from the edge of the square it was planned at: with
      // the car's front back out of that square, the plan can be made again (as soon as
      // it drives forward, with the indicator as it is then)
      const edge = car.sm.vertexS[n - 2] - CELL / 2;
      if (car.s + car.L / 2 > edge - 1) break;
      let v = car.verts.slice(0, -1);
      const J = v[v.length - 1];
      if (!J.cell) {                                    // a U-turn point: back to the square it stands for
        v = v.slice(0, -1);
        v.push({ x: J.r !== undefined ? J.c * CELL + CELL / 2 : J.x, y: J.r * CELL + CELL / 2, r: J.r, c: J.c, cell: true });
      } else if (J.ring || J.loops) {                   // a roundabout: plan it again from scratch
        v[v.length - 1] = { x: J.x, y: J.y, r: J.r, c: J.c, cell: true };
      }
      if (v.length < 2) break;
      car.verts = v;
      car.sm = samplesFor(car.verts);
      changed = true;
    }
    if (!changed) return;
    car.lastPlan = null; car.waiting = false; wayKey = '';
  }

  /* ── 🛟 driver assist (the default): the car keeps to its lane ── */
  function assistStep(dt, done) {
    // the next square: decide as late as possible, just before the car reaches it
    const vS = car.sm.vertexS[car.verts.length - 1], edgeS = vS - CELL / 2;
    if (car.v >= 0 && car.s >= edgeS - car.L / 2 - 4) car.waiting = !decide();
    else car.waiting = false;

    pedals(dt, done, P().vmax * (onHighway() ? HW_FAST : 1));
    const cap = curveCap(car.s);
    if (Math.abs(car.v) > cap) car.v = Math.sign(car.v) * Math.max(cap, Math.abs(car.v) - AUTO * dt);
    if (car.waiting && shutAhead()) {                          // 🚧 a shut tunnel: nothing stops the car but the barrier
      const barS = car.sm.vertexS[car.verts.length - 1] + PORTAL_OFF - 6 - car.L / 2;
      if (car.v > 0 && car.s + car.v * dt >= barS) { car.s = Math.min(car.s, barS); if (car.v > 5) bumpShut(); car.v *= -0.35; }
    } else if (car.waiting && car.v > 0) {
      const stopS = car.sm.vertexS[car.verts.length - 1] - CELL / 2 - car.L / 2 - 1;
      car.v = Math.min(car.v, Math.sqrt(2 * AUTO * Math.max(0, stopS - car.s)));
      if (car.s >= stopS) car.v = 0;
    }
    // backing up goes back along the way the car came, as far as it remembers
    const total = car.sm[car.sm.length - 1].s, minS = (car.trailer ? SEMI.rear : car.L / 2) + 2;
    car.s = Math.max(minS, Math.min(total - 0.01, car.s + car.v * dt));
    if (car.s <= minS && car.v < 0) car.v = 0;
    if (car.v < 0) { reverseTurn(); undoAhead(); }
    ringSteer();                                  // (after the move: an exit can be changed until the car is right at it)
  }

  /* ── 🚶 on foot: a walking pad (➡️⬅️⬇️⬆️↗️↘️↙️↖️, or drag from it to walk any
     way), or the arrow keys / WASD (two at once for the diagonals). The walker
     goes where it is told, as one sees it: up is up the screen, however the map is turned; on the sidewalks, the grass and across the streets;
     buildings, water and the edge of the map are in the way. ── */
  const walk = { pad: null, keys: { up: false, down: false, left: false, right: false }, phase: 0, v: 0, run: false, stance: 'stand', air: null, roll: null };
  /* 🧍 the walker's stance: standing (walking, running), 🧎 crouching (crouch-walking), lying down (the military crawl) —
     the control on the left (C, Z) — each slow, or fast with 🏃 Run (Shift): a low crouch-walk or a higher, quicker one; the
     low crawl or the high crawl on hands and knees. 🦘 The jump (Space, the button on the right): a hop on the spot, a leap
     from a walk or a run (further from a run), from crouch-walking a forward roll (from the fast one, a dive roll); lying
     down, it gets up. Not in the water. */
  const STANCE_SPEED = { stand: [1, 2.1], crouch: [0.38, 0.7], prone: [0.16, 0.42] };      // (slow, fast: times walking speed)
  function setStance(st) {
    if (!walking() || !free.on) return;
    if (st !== 'stand' && swimmable(free.x, free.y)) { toast('🏊 Not in the water'); return; }
    if (walk.roll || walk.air || walk.getup || walk.getdown) return;
    // from lying down: up on the hands (and knees), into a squat, and then up (or the crouch)
    // to the ground: a squat with both hands down, the legs thrown back (on the hands, straight), then down on the front
    if (st === 'prone' && walk.stance !== 'prone' && !walk.getdown) { walk.getdown = { t: 0 }; walk.stance = 'prone'; renderStance(); walkPose(); return; }
    if (walk.stance === 'prone' && st !== 'prone') { walk.getdown = null; walk.getup = { t: 0, to: st }; walk.stance = st; renderStance(); walkPose(); return; }
    walk.stance = st; renderStance(); walkPose();
  }
  function walkJump() {
    if (!walking() || !free.on || walk.air || walk.roll || walk.getup || walk.getdown) return;
    if (swimmable(free.x, free.y)) return;
    if (walk.stance === 'prone') { setStance('crouch'); return; }                 // (lying down: up first)
    const p = P(), moving = walk.v > p.vmax * 0.25;
    if (walk.stance === 'crouch' && moving) {                                     // 🤸 a forward roll, as far as once round (house-city-three.js: HouseCity.walkerRollR); from the fast crouch-walk, a dive first
      // fast: a dive roll, back up crouching; slow: a dive flat onto the front, and on in the crawl
      const r = HouseCity.walkerRollR || 1.5, dive = !!walk.run;
      walk.roll = dive ? { d: 0, D: 10 + (2 * Math.PI - 1.55) * r, dive } : { d: 0, D: 13, dive: true, flop: true }; walk.v = Math.max(walk.v, p.vmax * (dive ? 1.45 : 1.15)); walkPose(); return;
    }
    const runLeap = moving && walk.v > p.vmax * 1.3;
    walk.air = moving ? { t: 0, T: runLeap ? 0.72 : 0.6, h: runLeap ? 3.4 : 2.6, leap: true } : { t: 0, T: 0.5, h: 2.3, leap: false };
    if (moving) walk.v *= runLeap ? 1.12 : 1.18;
    walkPose();
  }
  // what the 3D walker does now (house-city-three.js: HouseCity.walkerPose)
  function walkPose() {
    const a = walk.air, r = walk.roll;
    const gd = walk.getdown;
    if (gd) { HouseCity.walkerPose = gd.t < 0.22 ? { stance: 'crouch', handsDown: true, fast: false, air: null, roll: null } : gd.t < 0.5 ? { stance: 'throw', u: (gd.t - 0.22) / 0.28, fast: false, air: null, roll: null } : gd.t < 0.56 ? { stance: 'plank', fast: false, air: null, roll: null } : { stance: 'prone', fast: false, air: null, roll: null }; return; }
    const gu = walk.getup;
    if (gu) { HouseCity.walkerPose = gu.t < 0.2 ? { stance: 'plank', fast: false, air: null, roll: null } : gu.t < 0.48 ? { stance: 'throw', u: 1 - (gu.t - 0.2) / 0.28, fast: false, air: null, roll: null } : gu.t < 0.66 ? { stance: 'crouch', handsDown: true, fast: false, air: null, roll: null } : { stance: 'crouch', fast: false, air: null, roll: null }; return; }      // (getting up, as going down backwards: 🐛 → pushed up on the hands → the feet in, a squat on the hands → a crouch → …)
    HouseCity.walkerPose = { stance: walk.stance, fast: !!walk.run, air: a ? { u: a.t / a.T, h: a.h * 4 * (a.t / a.T) * (1 - a.t / a.T), leap: a.leap } : null, roll: r ? { d: r.d, D: r.D, dive: r.dive, flop: !!r.flop } : null };
  }
  const RUN = 2.1;                     // 🏃 running: this many times walking speed
  function walkVector() {
    if (walk.pad) return walk.pad;
    const k = walk.keys, x = (k.right ? 1 : 0) - (k.left ? 1 : 0), y = (k.down ? 1 : 0) - (k.up ? 1 : 0), l = Math.hypot(x, y);
    return l ? { x: x / l, y: y / l, m: 1 } : null;
  }
  // which way up the screen is on the map: how far the view is turned (radians; 0: north is up)
  function viewYaw() { const a = HouseCity.view3d ? HouseCity.viewYaw : viewTurns() && camState.ang != null ? camState.ang * Math.PI / 180 : 0; return isFinite(a) ? a : 0; }
  /* 🏊 the water a walker can swim in: a river (under a bridge too), or water ground */
  function swimmable(x, y) {
    if (x < 0 || y < 0 || x >= COLS * CELL || y >= ROWS * CELL) return false;
    const c = Math.floor(x / CELL), r = Math.floor(y / CELL), cell = grid[r][c];
    return (waterish(cell) && inWater(r, c, x, y)) || cell.terrain === 'water';
  }
  function walkerBlocked(x, y) {
    const r = 1.5;
    return [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => groundAt(x + a, y + b) === 'wall' && !swimmable(x + a, y + b));
  }
  function walkStep(dt) {
    let v = walkVector(), go = 0; const p = P();
    if (HouseCity.firstPerson && v) {                           // 👁 through the walker's eyes (3D): left and right turn, up and down walk
      free.th = wrapA(free.th + v.x * v.m * dt * 2.4);
      const m = Math.abs(v.y) < 0.2 ? 0 : -v.y * v.m; v = null;
      if (m) { walk.dir = { x: Math.cos(free.th) * Math.sign(m), y: Math.sin(free.th) * Math.sign(m) }; go = Math.abs(m) * (m < 0 ? 0.6 : 1); }
    }
    if (HouseCity.firstPerson || walk.head == null || !viewTurns()) walk.head = free.th;
    if (v) {                                                    // from the screen to the map
      const a = viewYaw(), c = Math.cos(a), s = Math.sin(a);
      /* with the view that turns with the walker, only a step to the side turns it: going back, the walker comes toward us */
      walk.head = wrapA(walk.head + v.x * v.m * dt * 1.5);
      v = { x: v.x * c + v.y * s, y: v.y * c - v.x * s, m: v.m };
    }
    if (walk.air) { walk.air.t += dt; if (walk.air.t >= walk.air.T) { walk.air = null; walk.v *= 0.8; } v = null; go = 0; }      // 🦘 in the air: on the way it was going
    if (walk.getup) { walk.getup.t += dt; if (walk.getup.t >= 0.92) walk.getup = null; }
    if (walk.getdown) { walk.getdown.t += dt; if (walk.getdown.t >= 0.7) walk.getdown = null; }      // (getting up on the move: crawling, crouching, then on)
    if (walk.roll) { walk.roll.d += walk.v * dt; if (walk.roll.d >= walk.roll.D) { if (walk.roll.flop) { walk.stance = 'prone'; walk.v *= 0.3; renderStance(); } walk.roll = null; } v = null; go = 0; }
    const wet = swimmable(free.x, free.y);                      // 🏊 swimming: slower (the front crawl, running, a little less so)
    if (wet && walk.stance !== 'stand') { walk.stance = 'stand'; renderStance(); }
    if (wet && !walk.wasWet && performance.now() - (walk.swimHint || 0) > 20000) { walk.swimHint = performance.now(); toast('🏊 Swimming! Stop to tread water · hold Shift for the front crawl'); }
    walk.wasWet = wet;
    const gs = walk.getup ? (walk.getup.t < 0.3 ? STANCE_SPEED.prone[0] : STANCE_SPEED.crouch[0]) : walk.getdown ? STANCE_SPEED.prone[0] : null;
    const target = (v ? v.m : go) * p.vmax * (wet ? (walk.run ? RUN * 0.32 : 0.42) : gs != null ? gs : STANCE_SPEED[walk.stance][walk.run ? 1 : 0]);
    if (walk.air) { } else if (walk.roll) walk.v = walk.roll.flop ? walk.v : Math.max(p.vmax * 0.55, walk.v + (p.vmax * 0.6 - walk.v) * Math.min(1, dt * 1.2));      // (rolling: on, slowing, never stopping half way round)
    else walk.v += Math.max(-p.brake * 0.55 * dt, Math.min(p.accel * 0.6 * (walk.run ? 1.6 : 1) * dt, target - walk.v));      // (a little inertia: picking up speed and slowing down take a moment)
    if (v) {                                                    // turn to face the way (quickly), but walk that way at once
      const want = Math.atan2(v.y, v.x), d = wrapA(want - free.th);
      free.th = wrapA(free.th + Math.sign(d) * Math.min(Math.abs(d), dt * 14));
      walk.dir = { x: v.x, y: v.y };
    }
    const dir = walk.dir || { x: Math.cos(free.th), y: Math.sin(free.th) };
    const ds = walk.v * dt, nx = free.x + dir.x * ds, ny = free.y + dir.y * ds;
    if (!walkerBlocked(nx, ny)) { free.x = nx; free.y = ny; }
    else if (!walkerBlocked(nx, free.y)) free.x = nx;           // slide along a wall
    else if (!walkerBlocked(free.x, ny)) free.y = ny;
    else walk.v = 0;
    car.v = walk.v; walkPose();
    const g = groundAt(free.x, free.y);
    const byWater = wet || waterish(grid[Math.floor(free.y / CELL)][Math.floor(free.x / CELL)]) || [[10, 0], [-10, 0], [0, 10], [0, -10]].some(([a, b]) => swimmable(free.x + a, free.y + b));      // (by the water: on foot, one may swim)
    if (g === 'danger' && !byWater && walk.v > 1 && performance.now() - dangerAt > 3500) { dangerAt = performance.now(); toast('⚠️ Careful! Don’t walk here.'); }
    // the feet (and hands) swing while walking
    walk.phase += ds * (walk.run ? 0.75 : 0.9);
    const sw = walk.v > 0.5 ? Math.sin(walk.phase) * (walk.run ? 1.15 : 0.9) : 0;
    if (car.el) {
      car.el.querySelectorAll('[data-foot]').forEach(e => e.setAttribute('cx', (sw * +e.getAttribute('data-foot')).toFixed(2)));
      car.el.querySelectorAll('[data-hand]').forEach(e => e.setAttribute('cx', (0.15 - sw * 0.5 * +e.getAttribute('data-hand')).toFixed(2)));
    }
  }
  // from the car to the walker: out of any parking space, free on the map, a little zoomed in
  function startWalking() {
    if (parkMode === 'parked') leaveSpace();
    parkMode = null; align = null;
    const p = carPose();
    Object.assign(free, { x: p.x, y: p.y, th: Math.atan2(p.hy, p.hx), steer: 0, under: false, atMouth: false });
    // off the roadway, onto the sidewalk on the right, if there is one
    const sx = p.x - p.hy * 10, sy = p.y + p.hx * 10;
    if (!walkerBlocked(sx, sy)) { free.x = sx; free.y = sy; }
    free.on = true; car.v = 0; walk.v = 0; walk.dir = null; walk.head = null; car.signal = null; car.waiting = false; walk.stance = 'stand'; walk.air = walk.roll = walk.getup = walk.getdown = null; walkPose(); renderStance();
    input.gas = input.brake = input.left = input.right = input.up = input.down = input.yawL = input.yawR = false;
    if (mapView.z < 3.4) { mapView.z = 3.4; }
    wayKey = ''; hideWay();
    renderMode(); renderSignals(); renderPark(true);
  }
  // back in a vehicle: it drives itself back into the nearest lane (driver assist)
  function stopWalking() {
    walk.pad = null; walk.keys = { up: false, down: false, left: false, right: false }; walk.v = 0; walk.stance = 'stand'; walk.air = walk.roll = walk.getup = walk.getdown = null; HouseCity.walkerPose = null;
    renderPad(); renderStance();
    if (mapView.z > 2.4) mapView.z = 2.4;
    if (free.on) setFreeMode(false);
    renderMode();
  }
  // the pad: a tap on an arrow walks that way while held; dragging from the pad walks any way
  let padEl = null;
  const PAD = [['↖️', -1, -1], ['⬆️', 0, -1], ['↗️', 1, -1], ['⬅️', -1, 0], null, ['➡️', 1, 0], ['↙️', -1, 1], ['⬇️', 0, 1], ['↘️', 1, 1]];
  const PAD_NAMES = { '0,-1': 'up', '0,1': 'down', '-1,0': 'left', '1,0': 'right', '-1,-1': 'up and left', '1,-1': 'up and right', '-1,1': 'down and left', '1,1': 'down and right' };
  function ensurePad() {
    if (padEl && padEl.isConnected) return padEl;
    const dash = document.getElementById('dash');
    if (!dash || !VEHICLES.walker) return null;
    ensureLookBox();
    padEl = document.createElement('div');
    padEl.className = 'dpad'; padEl.id = 'dpad';
    padEl.setAttribute('role', 'group'); padEl.setAttribute('aria-label', 'Walk: hold an arrow, or drag from the pad');
    padEl.innerHTML = PAD.map(b => b ? '<button type="button" class="' + (b[1] && b[2] ? 'diag' : '') + '" data-dx="' + b[1] + '" data-dy="' + b[2] + '" aria-label="Walk ' + PAD_NAMES[b[1] + ',' + b[2]] + '" title="Walk ' + PAD_NAMES[b[1] + ',' + b[2]] + '">' + b[0] + '</button>'
      : '<span class="dpad-mid"><span class="dpad-knob" id="dpadKnob"></span></span>').join('');
    dash.insertBefore(padEl, dash.firstChild);
    noBuzz(padEl);                                   // (held a long time, like the pedals)
    // 🧍🧎 the stance (left of the pad) and 🦘 the jump (right of it)
    if (!document.getElementById('stanceCtl')) {
      const sc = document.createElement('div'); sc.className = 'stance-ctl'; sc.id = 'stanceCtl'; sc.setAttribute('role', 'radiogroup'); sc.setAttribute('aria-label', 'Stance');
      sc.innerHTML = [['stand', '🧍', 'Stand', 'Stand up: walk and run'], ['crouch', '🧎', 'Crouch · C', 'Crouch: crouch-walk (C)'], ['prone', '🐛', 'Lie · Z', 'Lie down: crawl (Z)']]
        .map(([k, e, l, t]) => '<button type="button" role="radio" data-stance="' + k + '" title="' + t + '" aria-label="' + t + '"><span class="pe">' + e + '</span><span>' + l + '</span></button>').join('');
      sc.addEventListener('click', e => { const b = e.target.closest('button[data-stance]'); if (b) setStance(b.dataset.stance); });
      const jb = document.createElement('button'); jb.type = 'button'; jb.className = 'pedal jump-btn'; jb.id = 'jumpBtn'; jb.title = 'Jump: a hop, a leap on the move, a roll when crouch-walking (Space)'; jb.setAttribute('aria-label', 'Jump (Space)');
      jb.innerHTML = '<span class="pe">🦘</span><span>Jump</span>';
      jb.addEventListener('pointerdown', e => { if (e.cancelable) e.preventDefault(); walkJump(); jb.classList.add('down'); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => jb.addEventListener(t, () => jb.classList.remove('down')));
      jb.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); walkJump(); } });
      dash.insertBefore(jb, padEl.nextSibling); dash.insertBefore(sc, padEl);
      if (!document.getElementById('stanceStyle')) {
        const st = document.createElement('style'); st.id = 'stanceStyle';
        st.textContent = '.stance-ctl, #dash .jump-btn{ display:none; }'
          + '#dash.walking .stance-ctl{ display:flex; flex-direction:column; gap:5px; } #dash.walking .jump-btn{ display:flex; }'
          + '.stance-ctl button{ width:66px; height:44px; border-radius:12px; background:#3a3f4a; border:2px solid #555c6a; color:#fff; display:flex; flex-direction:column; align-items:center; justify-content:center; font-size:.62rem; line-height:1.1; cursor:pointer; padding:0; }'
          + '.stance-ctl button .pe{ font-size:1.05rem; } .stance-ctl button[aria-checked="true"]{ background:#2b8a3e; border-color:#8ce99a; }'
          + '#dash .jump-btn{ width:66px; height:92px; flex-direction:column; align-items:center; justify-content:center; background:#e67700; border:2px solid #ffc078; color:#fff; border-radius:14px; font-size:.72rem; touch-action:none; }'
          + '#dash .jump-btn .pe{ font-size:1.3rem; } #dash .jump-btn.down{ filter:brightness(1.3); }';
        document.head.appendChild(st);
      }
      renderStance();
    }
    // 🏃 run: held down (as Shift is), beside ⚙️ Options, only on foot
    const extra = dash.querySelector('.steer-extra');
    if (extra && !document.getElementById('runBtn')) {
      const rb = document.createElement('button');
      rb.type = 'button'; rb.className = 'uturn-btn run-btn'; rb.id = 'runBtn';
      rb.setAttribute('aria-pressed', 'false'); rb.title = 'Hold to run (or hold Shift)';
      rb.textContent = '🏃 Run';
      const hold = on => e => { if (e.cancelable) e.preventDefault(); setRun(on); };
      rb.addEventListener('pointerdown', hold(true)); ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => rb.addEventListener(t, hold(false)));
      rb.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setRun(true); } }); rb.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') setRun(false); });
      extra.insertBefore(rb, extra.firstChild);
    }
    let drag = null;
    const knob = padEl.querySelector('#dpadKnob');
    function fromPoint(e) {
      const r = padEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = e.clientX - cx, dy = e.clientY - cy, R = r.width * 0.36, l = Math.hypot(dx, dy);
      return { dx, dy, l, R };
    }
    function setVec(x, y, m) { walk.pad = m > 0 ? { x, y, m } : null; renderPad(); }
    padEl.addEventListener('pointerdown', e => {
      if (!walking() && !flying()) return;
      e.preventDefault();
      try { padEl.setPointerCapture(e.pointerId); } catch (_) { }
      const b = e.target.closest('button');
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, btn: b, free: !b };
      padEl.classList.add('dragging');
      if (b) { const x = +b.dataset.dx, y = +b.dataset.dy, l = Math.hypot(x, y); setVec(x / l, y / l, 1); }
      else move(e);
    });
    function move(e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.free && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 8) drag.free = true;   // dragged off the arrow: any way
      if (!drag.free) return;
      const q = fromPoint(e);
      if (q.l < q.R * 0.18) { setVec(0, 0, 0); return; }
      setVec(q.dx / q.l, q.dy / q.l, Math.min(1, q.l / q.R));
    }
    padEl.addEventListener('pointermove', move);
    const up = e => { if (!drag || (e && e.pointerId !== drag.id)) return; drag = null; padEl.classList.remove('dragging'); setVec(0, 0, 0); };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => padEl.addEventListener(ev, up));
    padEl.addEventListener('contextmenu', e => e.preventDefault());
    return padEl;
  }
  function renderStance() { document.querySelectorAll('#stanceCtl button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.stance === walk.stance))); }
  function setRun(on) {
    walk.run = !!on; HouseCity.walkerRuns = walk.run;
    const rb = document.getElementById('runBtn');
    if (rb) rb.setAttribute('aria-pressed', String(walk.run));
    $('modePill').innerHTML = walk.run ? '🏃<span class="pill-word"> Running</span>' : '🚶<span class="pill-word"> Walking</span>';
  }
  // the knob leans the way the walker is going, and the arrow nearest that way lights up
  function renderPad() {
    if (!padEl) return;
    const v = walkVector(), knob = padEl.querySelector('#dpadKnob');
    let on = null;
    if (v) {
      const a = Math.round(Math.atan2(v.y, v.x) / (Math.PI / 4));
      const dx = Math.round(Math.cos(a * Math.PI / 4)), dy = Math.round(Math.sin(a * Math.PI / 4));
      on = dx + ',' + dy;
      if (knob) knob.style.transform = 'translate(' + (v.x * 14 * v.m).toFixed(1) + 'px,' + (v.y * 14 * v.m).toFixed(1) + 'px)';
    } else if (knob) knob.style.transform = '';
    padEl.querySelectorAll('button').forEach(b => b.classList.toggle('on', on === b.dataset.dx + ',' + b.dataset.dy));
  }

  /* ── 🎮 free driving: no assist. ⬅️ ➡️ steer while held; the car goes where
     it is pointed, slowly on the grass, and stops against buildings, water and
     the edge of the map ── */
  const free = { on: false, x: 0, y: 0, th: 0, steer: 0, under: false, atMouth: false };
  const VGRASS = 14;
  // what is under a point: 'road', 'grass' or 'wall'
  /* What is under a point: 'road', 'grass', 'danger' or 'wall'.
     'danger': somewhere a car can go but shouldn't — the railroad tracks, a
     river bank (and the bank beside a bridge). Slow, and a warning. The water
     itself, the buildings and the edge of the map are walls. */
  const waterish = cell => cell && (cell.kind === 'river' || (cell.kind === 'special' && /^(rail)?bridge-/.test(cell.special)));
  // the water of a river square: a band RIVER_ARM_W wide from the middle to each side the river goes on
  function inWater(r, c, x, y) {
    if (window.HouseCity && HouseCity.waterDrawnAt && HouseCity.waterDrawnAt(x, y)) return true;      // (the bends and wide water's corners, as drawn: no bumping on them)
    const cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2, h = RIVER_ARM_W / 2;
    if (Math.hypot(x - cx, y - cy) < h) return true;
    return DIRS4.some(d => {
      const rr = r + DV[d][0], cc = c + DV[d][1];
      if (inGrid(rr, cc) && !waterish(grid[rr][cc])) return false;
      if (!inGrid(rr, cc) && !waterish(grid[r - DV[d][0]] && grid[r - DV[d][0]][c - DV[d][1]])) return false;   // off the map: only where it flows on
      const [dr, dc] = DV[d];
      return dc ? (Math.abs(y - cy) < h && (x - cx) * dc >= 0) : (Math.abs(x - cx) < h && (y - cy) * dr >= 0);
    });
  }
  let groundRules = false;                                // ✈️ a plane on the ground: what a car may drive on
  function groundAt(x, y) {
    if (x < 0 || y < 0 || x >= COLS * CELL || y >= ROWS * CELL) return 'wall';
    if (flying() && !groundRules) return 'road';                                       // 🚁 ✈️ (heliStep, planeStep look after the roofs)
    if (sailing()) { const c = Math.floor(x / CELL), r = Math.floor(y / CELL); return waterish(grid[r][c]) && inWater(r, c, x, y) ? 'road' : 'wall'; }      // ⛴️ the water, and nothing else
    // in (or going into) a tunnel: the bore is road, and underground nothing else counts
    if (free.under || free.atMouth) {
      const st = tunnelAt(x, y, ARM_W / 2 + 1);
      if (st) return 'road';
      if (free.under && !tunnelDir(grid[Math.floor(y / CELL)][Math.floor(x / CELL)])) return 'wall';
    }
    const c = Math.floor(x / CELL), r = Math.floor(y / CELL), cell = grid[r][c];
    if (HouseCity.wallAt && HouseCity.wallAt(x, y)) return 'wall';                // (the 3D map: the walls beside a tunnel's ramp)
    if (cell.kind === 'special') {
      if (isLot(cell)) return 'road';                         // a parking lot: paved all over
      const sp = cell.special;
      if (sp === 'runway') return 'danger';                                            // an airport runway
      if (sp === 'roundabout' || sp === 'culdesac') {                                  // the ring (not the island), or the turning space
        const d = Math.hypot(x - (c * CELL + CELL / 2), y - (r * CELL + CELL / 2));
        if (sp === 'roundabout' && d < 12.5) return 'grass';
        if (d <= (sp === 'roundabout' ? CELL / 2 - 2 : 21)) return 'road';
      }
      // a road bridge, a level crossing, an overpass or a tunnel mouth: road on the roadway itself
      if (isRoadCarrier(cell)) {
        if (tunnelDir(cell)) {                                                          // past the portal: the hill — or the barrier of a shut tunnel
          const e = DV[tunnelDir(cell)], into = -((x - (c * CELL + CELL / 2)) * e[1] + (y - (r * CELL + CELL / 2)) * e[0]), shut = !tunnelPartner(r, c);
          if (into > PORTAL_OFF - (shut ? 6 : 1) && (shut || !(free.under || free.atMouth))) return 'wall';
        }
        const oy = y - (r * CELL + CELL / 2), ox = x - (c * CELL + CELL / 2), band = (isOverpassCell(cell) ? HW_W / 2 : ARM_W / 2) + 1;
        if ((roadConnectsToward(cell, 'E') || roadConnectsToward(cell, 'W')) && Math.abs(oy) <= band) return 'road';
        if ((roadConnectsToward(cell, 'N') || roadConnectsToward(cell, 'S')) && Math.abs(ox) <= band) return 'road';
        if (tunnelDir(cell)) return 'wall';                                             // the bank over the tunnel
        if (sp === 'roundabout' || sp === 'culdesac') return 'grass';                   // the corners outside the ring
        if (/^bridge-/.test(sp)) return inWater(r, c, x, y) ? 'wall' : 'danger';     // off the bridge: the water, or the bank
        return /^railcross-/.test(sp) ? 'danger' : 'wall';                            // beside the road: the tracks
      }
      if (/^railbridge-/.test(sp)) {                                                  // a railroad bridge: the deck (tracks) or the water
        const ew = /-h$/.test(sp), off = ew ? y - (r * CELL + CELL / 2) : x - (c * CELL + CELL / 2);
        return Math.abs(off) <= 9 || !inWater(r, c, x, y) ? 'danger' : 'wall';
      }
      return 'wall';
    }
    if (isRoadCarrier(cell)) return 'road';
    if (cell.kind === 'building') {
      // a building of the House Builder's (the 3D map's places, when it has them): its own walls
      const hw = HouseCity.houseWalls && HouseCity.houseWalls(r, c);
      if (hw) return hw.some(q => x > q[0] && x < q[2] && y > q[1] && y < q[3]) ? 'wall' : 'grass';
      // the building itself, not its pavement — nor its parking spaces, so a car can park in them
      const ix = x - c * CELL, iy = y - r * CELL, m = 9, park = parkingFor(r, c);
      return ix > (park.W || m) && ix < CELL - (park.E || m) && iy > (park.N || m) && iy < CELL - (park.S || m) ? 'wall' : 'grass';
    }
    if (cell.kind === 'river') return inWater(r, c, x, y) ? 'wall' : 'danger';
    if (cell.kind === 'rail') return 'danger';
    if (cell.terrain === 'water') return 'wall';
    return 'grass';
  }
  // parking spaces only change with the map, so they are worked out once per city
  let parkCache = {}, parkCity = null;
  function parkingFor(r, c) {
    if (parkCity !== S.city) { parkCache = {}; parkCity = S.city; }
    const k = r + ',' + c;
    return parkCache[k] || (parkCache[k] = HouseCity.parkingSides(r, c));
  }
  function carCorners(x, y, th) {
    const hx = Math.cos(th), hy = Math.sin(th), l = car.L / 2, w = car.W / 2;
    return [[l, w], [l, -w], [-l, w], [-l, -w], [l, 0], [-l, 0]].map(([a, b]) => [x + hx * a - hy * b, y + hy * a + hx * b]);
  }
  // ⛴️ a hull is no box: a pointed bow, the beam amidships, a rounded stern (so it goes round the bends and the corners of
  // the water as drawn, without its box's corners catching on the bank)
  function hullPoints(x, y, th) {
    const hx = Math.cos(th), hy = Math.sin(th), l = car.L / 2, w = car.W / 2 * 0.92;
    return [[l, 0], [l * 0.55, w * 0.75], [l * 0.55, -w * 0.75], [0, w], [0, -w], [-l * 0.75, w * 0.85], [-l * 0.75, -w * 0.85], [-l, 0]].map(([a, b]) => [x + hx * a - hy * b, y + hy * a + hx * b]);
  }
  /* ⛴️ a hull touching the bank slides along it (pushed off a little, away from where it touches), slowing, rather than
     sticking there: the water's corners and bends never hold a boat fast. A boat head-on into the bank still stops. */
  function shipGlance(n) {
    const hits = hullPoints(n.x, n.y, n.th).filter(([px, py]) => groundAt(px, py) === 'wall');
    if (!hits.length) return false;
    let ax = 0, ay = 0; hits.forEach(([px, py]) => { ax += n.x - px; ay += n.y - py; });
    const d = Math.hypot(ax, ay); if (d < 1e-6) return false;
    const ux = ax / d, uy = ay / d, hx = Math.cos(n.th), hy = Math.sin(n.th);
    if (Math.abs(ux * hx + uy * hy) > 0.85 && Math.abs(car.v) > 4) return false;          // (head-on: a bump)
    for (const k of [1, 2.2, 3.5]) for (const q of [{ x: n.x + ux * k, y: n.y + uy * k, th: n.th }, { x: free.x + ux * k, y: free.y + uy * k, th: n.th }, { x: free.x + ux * k, y: free.y + uy * k, th: free.th }])
      if (!freeBlocked(q.x, q.y, q.th)) { Object.assign(free, q); car.v *= 0.96; return true; }
    return false;
  }
  function freeBlocked(x, y, th) { return (sailing() ? hullPoints(x, y, th) : carCorners(x, y, th)).some(([px, py]) => groundAt(px, py) === 'wall'); }
  function steerInput() { return (input.right ? 1 : 0) - (input.left ? 1 : 0); }     // the keys / buttons held: -1, 0, 1
  // The wheel turns further the longer ⬅️ / ➡️ is held — full lock after
  // STEER_FULL seconds — and goes back to straight by itself when let go.
  // free.steer runs from -1 (full left) to 1 (full right).
  // How fast it turns is the steering sensitivity (1 s to full lock in the
  // middle), and how the turn builds up is the steering curve: free.steer is
  // the time held, steerAngle() what the wheels do with it.
  const STEER_BACK = 0.45;                        // seconds to straighten from full lock
  function updateSteer(dt) {
    const want = steerInput(), full = 5 / (opts.steerSens * P().handling);
    if (want) {
      const rate = (Math.sign(free.steer) === -want ? 2 : 1) / full;      // turning the other way: back through the middle faster
      free.steer = Math.max(-1, Math.min(1, free.steer + want * rate * dt));
    } else if (free.steer) {
      const back = dt / STEER_BACK;
      free.steer = Math.abs(free.steer) <= back ? 0 : free.steer - Math.sign(free.steer) * back;
    }
  }
  function steerAngle() { return Math.sign(free.steer) * CURVES[opts.steerCurve].f(Math.abs(free.steer)); }
  // what the wheels really do at speed v: past the grip, the car can't turn as
  // tight as the wheel says and runs wide
  function steerAt(st, v) {
    const p = P(), lim = p.turnR * GRIP_A * p.grip * snowGrip() / Math.max(1, v * v);
    return Math.sign(st) * Math.min(Math.abs(st), lim);
  }
  function freeMove(st, x, y, th, ds) {
    const nth = th + ds / P().turnR * st;
    return { x: x + Math.cos(nth) * ds, y: y + Math.sin(nth) * ds, th: nth };
  }
  /* 🚁 where a helicopter at (x, y) would come down on: a pad on a roof (its height), or the ground (0); and what it would
     fly into below `alt`: a building of the 3D map's that stands higher (HouseCity.roofTop) */
  function heliFloor(x, y) {
    const pads = (HouseCity.heliPads && HouseCity.heliPads()) || [];
    let f = 0; pads.forEach(p => { if (p.h > f && Math.hypot(p.x - x, p.y - y) < 11) f = p.h; });
    return f;
  }
  function heliHits(x, y, alt) {
    const c = Math.floor(x / CELL), r = Math.floor(y / CELL);
    if (!inGrid(r, c) || grid[r][c].kind !== 'building' || !HouseCity.roofTop) return false;
    const top = HouseCity.roofTop(r, c); if (!(top > alt + 0.5)) return false;
    const hw = HouseCity.houseWalls && HouseCity.houseWalls(r, c), m = 5;
    return !!hw && hw.some(q => x > q[0] - m && x < q[2] + m && y > q[1] - m && y < q[3] + m);
  }
  /* 🚁 flying: the cyclic (the pad / arrows / WASD) tilts the rotor, and the helicopter speeds up that way — as one sees
     it, up the screen is ahead (as for the walker; through its eyes, in 3D: ahead of its nose, and to the sides it slides);
     with the cyclic let go it slows to a hover. The pedals turn its nose (car.yaw), the collective lifts it. */
  /* ⭐ Expert, the helicopter as it really flies: the collective (Z more, X less: it stays where it is put) is the rotor's
     pull — about half holds it in the air, more climbs, less sinks; the cyclic tilts the rotor, and the pull, tilted, speeds
     it up that way (let go, the rotor levels, but it drifts on); more pull turns the nose too (the rotor's torque), which
     the pedals hold. A step of `dt` for S = { x, y, th, alt, vx, vy, vh, yaw, col, tf, ts } with k = { fw, sd, col, rud }. */
  /* ⭐ the aircraft's attitude, for Expert: a quaternion [x, y, z, w] in the 3D map's frame (x east, y up, z south — the
     model's forward is +x, its up +y, its right +z), so it can turn every way there is: loops, rolls, upside down */
  const Q = {
    mul: (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
    axis: (v, a) => { const l = Math.hypot(v[0], v[1], v[2]) || 1, s = Math.sin(a / 2) / l; return [v[0] * s, v[1] * s, v[2] * s, Math.cos(a / 2)]; },
    rot: (q, v) => { const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
      return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; },
    norm: q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return q.map(c => c / l); },
    // from a heading (the map's angle), a climb and a bank
    of: (th, gam, bank) => Q.mul(Q.mul(Q.axis([0, 1, 0], -th), Q.axis([0, 0, 1], gam || 0)), Q.axis([1, 0, 0], bank || 0)),
    // body-frame turns (rates in rad/s about its own forward x, up y, right z)
    body: (q, rx, ry, rz, dt) => { let r = q; if (rx) r = Q.mul(r, Q.axis([1, 0, 0], rx * dt)); if (ry) r = Q.mul(r, Q.axis([0, 1, 0], ry * dt)); if (rz) r = Q.mul(r, Q.axis([0, 0, 1], rz * dt)); return Q.norm(r); }
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // heading, climb and bank of an attitude (for the flat map, the readouts, the camera)
  function qAngles(q, th0) {
    const F = Q.rot(q, [1, 0, 0]), U = Q.rot(q, [0, 1, 0]), h = Math.hypot(F[0], F[2]);
    const th = h > 0.05 ? Math.atan2(F[2], F[0]) : Math.atan2(-U[2] * Math.sign(F[1]), -U[0] * Math.sign(F[1]));
    const Rh = [-Math.sin(th), 0, Math.cos(th)], Uh = cross(Rh, F);
    return { th: isFinite(th) ? th : th0, gam: Math.asin(Math.max(-1, Math.min(1, F[1]))), bank: Math.atan2(dot(U, Rh), dot(U, Uh)), F, U };
  }
  /* ⭐ Expert, the helicopter: the collective (Z more, X less: it stays where it is put) is the rotor's pull, along the
     rotor's axis — about half holds it up when level; the cyclic turns it (pushed: the nose goes down, to the side: it
     rolls) and it stays as it is left, every way round; the pedals turn its nose, and more pull swings it a little (the
     rotor's torque); moving, the tail fin turns it into the wind. S = { x, y, th, alt, vx, vy, vh, yaw, col, q } */
  function heliExpertAdvance(S, k, dt) {
    const out = {}, floor = heliFloor(S.x, S.y), ground = S.alt <= floor + 0.05;
    if (!S.q) S.q = Q.of(S.th, 0, 0);
    S.col = Math.max(0, Math.min(1, S.col + k.col * 0.25 * dt));
    const sp = Math.hypot(S.vx, S.vy), T = GRAV * S.col / 0.5 * (1 + 0.1 * Math.min(1, sp / 30));
    let A0 = qAngles(S.q, S.th), U = A0.U;
    const ay = T * U[1] - GRAV - 0.9 * S.vh;
    if (ground && ay <= 0 && S.vh <= 0) {                                         // on its skids: it stands level
      S.vh = 0; S.vx *= Math.max(0, 1 - dt * 6); S.vy *= Math.max(0, 1 - dt * 6); S.yaw = 0; S.alt = floor; S.q = Q.of(A0.th, 0, 0); S.th = A0.th; out.ground = true; return out;
    }
    const slip = sp > 4 ? wrapA(Math.atan2(S.vy, S.vx) - S.th) : 0, vane = Math.min(1, sp / 30) * Math.sin(slip) * 1.2;
    S.yaw += (k.rud * 1.5 - 0.45 * (S.col - 0.5) + vane - 1.8 * S.yaw) * dt;
    const soft = v => v * Math.abs(v) * 0.7;                                       // (gentle round the middle: a little stick, a little turn; at most 0.7 rad/s)
    S.rr = (S.rr || 0) + (soft(k.sd) - (S.rr || 0)) * Math.min(1, dt * 3); S.pr = (S.pr || 0) + (-soft(k.fw) - (S.pr || 0)) * Math.min(1, dt * 3);   // (roll and pitch rates: quick, but not at once)
    S.q = Q.body(S.q, S.rr, -S.yaw, S.pr, dt);
    const A = qAngles(S.q, S.th); U = A.U; S.th = A.th; out.tilt = Math.acos(Math.max(-1, Math.min(1, U[1])));
    S.vx += (T * U[0] - 0.18 * S.vx) * dt; S.vy += (T * U[2] - 0.18 * S.vy) * dt; S.vh += (T * U[1] - GRAV - 0.9 * S.vh) * dt;
    const nx = S.x + S.vx * dt, ny = S.y + S.vy * dt, na = S.alt + S.vh * dt;
    const ok = (x, y) => !heliHits(x, y, na);
    if (ok(nx, ny)) { S.x = nx; S.y = ny; }
    else { out.hit = Math.hypot(S.vx, S.vy) > 12; if (ok(nx, S.y)) { S.x = nx; S.vy = 0; } else if (ok(S.x, ny)) { S.y = ny; S.vx = 0; } else S.vx = S.vy = 0; }
    out.wrapped = heliWrap(S);
    const f2 = heliFloor(S.x, S.y);
    if (na <= f2) {
      out.landed = true; out.hard = S.vh < -12 || Math.hypot(S.vx, S.vy) > 16 || out.tilt > 0.4; out.crash = out.tilt > 1.2;
      S.alt = f2; S.vh = 0; S.rr = S.pr = 0; S.q = Q.of(S.th, 0, 0); if (out.hard) { S.vx *= 0.3; S.vy *= 0.3; }
    } else S.alt = Math.min(HELI_MAX, na);
    return out;
  }
  // 🚁 off one side of the map: back on at the other, as the planes do (true: it wrapped)
  function heliWrap(o) {
    const W = COLS * CELL, H = ROWS * CELL, x = ((o.x % W) + W) % W, y = ((o.y % H) + H) % H, w = x !== o.x || y !== o.y;
    o.x = x; o.y = y; return w;
  }
  function heliExpertCtl() {
    const c = walkVector();
    return { fw: c ? -c.y * c.m : 0, sd: c ? c.x * c.m : 0, col: (input.up ? 1 : 0) - (input.down ? 1 : 0), rud: (input.yawR ? 1 : 0) - (input.yawL ? 1 : 0), expert: true };
  }
  const heliState = () => ({ x: free.x, y: free.y, th: free.th, alt: free.alt || 0, vx: car.vx || 0, vy: car.vy || 0, vh: car.vh || 0, yaw: car.yaw || 0, col: car.col == null ? 0 : car.col, q: car.q ? car.q.slice() : null, rr: car.rr || 0, pr: car.pr || 0 });
  function heliExpertStep(dt) {
    const k = heliExpertCtl(), S = heliState(), was = S.alt > heliFloor(S.x, S.y) + 0.4, ev = heliExpertAdvance(S, k, dt);
    if (ev.wrapped) { car.trail = null; wayKey = ''; }
    Object.assign(free, { x: S.x, y: S.y, th: S.th, alt: S.alt }); Object.assign(car, { vx: S.vx, vy: S.vy, vh: S.vh, yaw: S.yaw, col: S.col, q: S.q, rr: S.rr, pr: S.pr, tilt: ev.tilt || 0 });
    const hx = Math.cos(free.th), hy = Math.sin(free.th);
    car.v = S.vx * hx + S.vy * hy; car.vs = -S.vx * hy + S.vy * hx; car.ctl = k; car.cyc = { x: 0, y: 0 };
    car.rpm = Math.min(1, (car.rpm || 0) + dt * 0.6);
    car.mainK = (car.mainK || 1) + ((0.75 + 0.55 * S.col + 0.15 * Math.min(1, car.tilt || 0)) - (car.mainK || 1)) * Math.min(1, dt * 3);
    car.tailK = (car.tailK || 1) + ((1 + 0.55 * k.rud + 0.5 * (S.col - 0.5)) - (car.tailK || 1)) * Math.min(1, dt * 4);
    if (ev.hit) bump();
    if (ev.landed && was) toast(ev.crash ? '💥 Crash! It came down on its side — keep the rotor up near the ground.' : ev.hard ? '💥 A hard landing! Come down slower: a little more collective (Z) near the ground.' : '🛬 Nice landing!');
    if (ev.ground && k.col > 0 && S.col < 0.5 && performance.now() - (car.colHint || 0) > 8000) { car.colHint = performance.now(); toast('⭐ Keep raising the collective (Z): at about half, it lifts.'); }
    free.steer = 0; free.under = free.atMouth = false;
  }
  function heliStep(dt, done) {
    if (free.alt == null) free.alt = 0;
    if (expert() && !car.auto) return heliExpertStep(dt);
    const floor = heliFloor(free.x, free.y), p = P();
    let c = walkVector(), tx = 0, ty = 0, wantVh = ((input.up ? 1 : 0) - (input.down ? 1 : 0)) * HELI_VH, yawIn = (input.yawR ? 1 : 0) - (input.yawL ? 1 : 0);
    if (car.auto && (c || wantVh || yawIn)) { car.auto = null; renderAutoLand(); toast('🚁 Autopilot off: you have the controls.'); }
    if (car.auto) { const a = autoLand(dt, floor, p); tx = a.tx; ty = a.ty; wantVh = a.vh; yawIn = a.yaw; c = tx || ty ? { x: tx, y: ty, m: 1 } : null; }
    else if (c) {                                              // the cyclic goes by the helicopter, not the view: ahead of its nose, and to its sides
      const fw = -c.y * c.m, sd = c.x * c.m, hx = Math.cos(free.th), hy = Math.sin(free.th);
      tx = hx * fw - hy * sd; ty = hy * fw + hx * sd;
    }
    car.cyc = { x: tx, y: ty }; car.ctl = { vh: wantVh, yaw: yawIn * 1.4 };
    // the rotors: faster for more lift (up, and the cyclic pushed), slower letting it down; the tail rotor with the pedals
    const lift = wantVh / HELI_VH, push = Math.min(1, Math.hypot(tx, ty));
    car.mainK = (car.mainK || 1) + ((0.85 + 0.3 * Math.max(0, lift) - 0.2 * Math.max(0, -lift) + 0.12 * push) - (car.mainK || 1)) * Math.min(1, dt * 3);
    car.tailK = (car.tailK || 1) + ((1 + 0.55 * yawIn) - (car.tailK || 1)) * Math.min(1, dt * 4);
    car.vh = (car.vh || 0) + Math.max(-30 * dt, Math.min(30 * dt, wantVh - (car.vh || 0)));
    free.alt = Math.max(floor, Math.min(HELI_MAX, free.alt + car.vh * dt));
    if (free.alt <= floor && car.vh < 0) car.vh = 0;
    const air = free.alt > floor + 0.4;
    car.rpm = Math.min(1, (car.rpm || 0) + dt * 0.6);
    let vx = car.vx || 0, vy = car.vy || 0;
    car.yaw = (car.yaw || 0) + Math.max(-3 * dt, Math.min(3 * dt, (air ? yawIn * 1.4 : 0) - (car.yaw || 0)));
    free.th = wrapA(free.th + car.yaw * dt);
    if (air) {
      const gx = tx * p.vmax, gy = ty * p.vmax, dx = gx - vx, dy = gy - vy, d = Math.hypot(dx, dy), a = (c ? p.accel : p.accel * 0.8) * dt;
      if (d > a) { vx += dx / d * a; vy += dy / d * a; } else { vx = gx; vy = gy; }
      const nx = free.x + vx * dt, ny = free.y + vy * dt;
      const ok = (x, y) => !heliHits(x, y, free.alt);
      if (ok(nx, ny)) { free.x = nx; free.y = ny; }
      else {                                                   // against a building: it slides along it
        if (Math.hypot(vx, vy) > 12) bump();
        if (ok(nx, free.y)) { free.x = nx; vy = 0; } else if (ok(free.x, ny)) { free.y = ny; vx = 0; } else vx = vy = 0;
      }
      if (heliWrap(free)) { car.trail = null; wayKey = ''; }
    } else {                                                   // on its skids: it stays put till it lifts
      vx *= Math.max(0, 1 - dt * 6); vy *= Math.max(0, 1 - dt * 6); if (Math.hypot(vx, vy) < 0.3) vx = vy = 0;
      if (!car.auto && (c || input.yawL || input.yawR) && performance.now() - (car.liftHint || 0) > 6000) { car.liftHint = performance.now(); toast('🚁 Lift off first: hold Z (or ⬆️ Up) to go up, X (⬇️ Down) to come down.'); }
    }
    car.vx = vx; car.vy = vy;
    const hx = Math.cos(free.th), hy = Math.sin(free.th);
    car.v = vx * hx + vy * hy; car.vs = -vx * hy + vy * hx;       // ahead, and to the right (for the tilt in 3D)
    free.steer = 0; free.under = free.atMouth = false;
  }
  /* 🛬 auto-landing (C, or the 🛬 Land button): to the nearest helipad — up first, above anything in the way, across to
     right over it (its nose the way it goes), and straight down onto it. Any control taken back turns it off. */
  /* ✈️ the plane, flown: one step of `dt` for a state S = { x, y, th, alt, spd, gam (the climb angle), bank, thr (0–1) }
     with the controls k = { sx (the yoke to the right, -1–1), sy (pushed: -1 … pulled: +1), thr (-1, 0, +1), rud (-1–1) }.
     The same sums show its way (drawPlaneWay): `quiet` there, no bumps. → what happened: { hit, landed, hard, stall } */
  // the small plane, and the airliner (bigger, faster, slower to turn): A() is the one being flown
  const PL = { vmax: 76, stall: 30, rotate: 36, accel: 10, bank: 0.8, bankRate: 1.5, pitch: 0.34, pitchRate: 0.9, climbDrag: 22, roll: 4, thrust: 14 };
  const PLJ = { vmax: 112, stall: 46, rotate: 54, accel: 8, bank: 0.6, bankRate: 0.85, pitch: 0.24, pitchRate: 0.5, climbDrag: 22, roll: 5, thrust: 12 };
  const A = () => (VEHICLES[opts.vehicle] && VEHICLES[opts.vehicle].jet ? PLJ : PL);
  const GRAV = 25;                                         // (map units a second², for ⭐ Expert: a little under real gravity)
  /* k.expert (⭐ Expert): the full model — the yoke rolls and pitches it at a rate (and the wings stay banked till rolled
     back), the lift is only as much as its speed gives, banked it sinks unless pulled, and the speed is the thrust less
     the drag and the climb. Without (🔰 Assisted): the yoke sets the bank and the climb, and let go it flies level.
     k.thrSet (the autopilot): a throttle to go to; k.brake: the wheel brakes; k.noWrap: no wrapping round the map. */
  function planeAdvance(S, k, dt, quiet) {
    const out = {}, P = A();
    if (k.thrSet != null) S.thr += Math.max(-0.6 * dt, Math.min(0.6 * dt, k.thrSet - S.thr)); else S.thr = Math.max(0, Math.min(1, S.thr + k.thr * 0.5 * dt));
    const floor = heliFloor(S.x, S.y), ground = S.alt <= floor + 0.05;
    if (k.expert && !ground) return planeExpertAir(S, k, dt, P, out);
    S.q = null;
    let a = Math.max(-P.accel, Math.min(P.accel, (S.thr * P.vmax - S.spd) * 0.45)) - P.climbDrag * Math.sin(S.gam);
    if (ground && S.thr < 0.05) a = -P.roll;
    if (ground && k.brake) a = -14;
    S.spd = Math.max(0, S.spd + a * dt);
    const L = Math.max(0, Math.min(1, (S.spd - P.stall) / 10));                    // how well the wings hold it up (0: stalled)
    if (!ground) {
      S.bank += Math.max(-P.bankRate * dt, Math.min(P.bankRate * dt, k.sx * P.bank - S.bank));
      const want = k.sy * P.pitch * L - (1 - L) * 0.4;
      S.gam += Math.max(-P.pitchRate * dt, Math.min(P.pitchRate * dt, want - S.gam));
      if (L < 0.3) out.stall = true;
      S.th = wrapA(S.th + Math.tan(S.bank) * 1.15 * Math.min(1.6, 45 / Math.max(S.spd, 20)) * dt + k.rud * 0.25 * dt);
    } else {
      S.bank = 0; S.gam = 0;
      S.th = wrapA(S.th + k.rud * 1.1 * Math.min(1, S.spd / 12) * dt);            // the nosewheel steers it
      if (S.spd >= P.rotate && k.sy > 0.2) { S.gam = 0.08; if (k.expert) S.q = Q.of(S.th, 0.08, 0); }   // pulled up, fast enough: off it goes
    }
    const hs = S.spd * Math.cos(S.gam), nx = S.x + Math.cos(S.th) * hs * dt, ny = S.y + Math.sin(S.th) * hs * dt;
    let na = S.alt + S.spd * Math.sin(S.gam) * dt;
    if (ground && S.gam <= 0) {                                                    // rolling: where a car could go
      groundRules = true; const g = groundAt(nx, ny); groundRules = false;
      if (g === 'wall') { out.hit = S.spd > 6; S.spd = 0; return out; }
      S.x = nx; S.y = ny; S.alt = floor; return out;
    }
    if (heliHits(nx, ny, na)) { out.hit = true; S.spd *= 0.3; S.gam = Math.min(S.gam, -0.2); return out; }
    const W = COLS * CELL, H = ROWS * CELL;
    if (k.noWrap) { S.x = nx; S.y = ny; }
    else { S.x = ((nx % W) + W) % W; S.y = ((ny % H) + H) % H; }                   // (off one side of the map: back on at the other)
    out.wrapped = S.x !== nx || S.y !== ny;
    const f2 = heliFloor(S.x, S.y);
    if (na <= f2) {                                                                // down: landed (or not so well)
      out.landed = true; out.hard = S.spd * Math.sin(-S.gam) > 9 || Math.abs(S.bank) > 0.35;
      na = f2; S.gam = 0; S.bank = 0; if (out.hard) S.spd *= 0.4;
    }
    S.alt = Math.min(HELI_MAX * 1.4, na);
    return out;
  }
  const expert = () => opts.flight === 'expert';
  /* ══════════════ 🚆 THE TRAIN (the playground): driven on the railroad ══════════════
     Put down on a track square, a locomotive and `opts.wagons` wagons behind it (default 3). Its controls (#dash.train):
     the forward/reverse lever (W / S, ↑ ↓: a little more each moment held, and it stays where it is left: the train keeps
     that speed), the steering stick (A / D, ← →: left · neutral · right — which way it goes at the next set of points) and
     the brakes (Space or X, held). It runs into a 🚉 station and disappears into it; there the stick picks the way out
     (shown as its way, drawn as the 🧭 Path tool draws a route), and the lever forward sets it off.
     Its route: `T.cells`, the squares it is on and has been on (and the next one ahead, chosen as it comes up); T.sm the
     samples along them (the engine's, as its own trains: curves on the rails' arcs); T.s the locomotive's place on them. */
  const TRAIN_VMAX = 60, TRAIN_ACC = 9, TRAIN_BRAKE = 26, TRAIN_ROLL = 1.2;
  const LEFT_OF = { N: 'W', W: 'S', S: 'E', E: 'N' }, RIGHT_OF = { N: 'E', E: 'S', S: 'W', W: 'N' };
  const isTrain = () => !!(VEHICLES[opts.vehicle] && VEHICLES[opts.vehicle].train);
  let T = null;
  const trainCell = (r, c) => inGrid(r, c) && (isTrainStation(grid[r][c]) || isRailCarrier(grid[r][c]));
  // the ways out of a square along the track (a 🚉 station: every track that runs into it)
  function railOuts(r, c) {
    const cell = grid[r][c], st = isTrainStation(cell);
    return ['N', 'S', 'E', 'W'].filter(d => {
      const a = r + DIRVEC[d][0], b = c + DIRVEC[d][1];
      if (!inGrid(a, b) || !railConnectsToward(cell, d)) return false;
      const n = grid[a][b];
      if (st) return isRailCarrier(n) && !isTrainStation(n) && railConnectsToward(n, OPPOSITE[d]);
      return (isRailCarrier(n) || isTrainStation(n)) && railConnectsToward(n, OPPOSITE[d]);
    });
  }
  // which way on from (r, c), come in heading `d`, with the stick at `stick` (-1 left, 0 straight on, 1 right)
  function railNext(r, c, d, stick) {
    const outs = railOuts(r, c).filter(o => o !== OPPOSITE[d]);
    if (!outs.length) return null;
    const pref = stick < 0 ? [LEFT_OF[d], d, RIGHT_OF[d]] : stick > 0 ? [RIGHT_OF[d], d, LEFT_OF[d]] : [d, LEFT_OF[d], RIGHT_OF[d]];
    return pref.find(o => outs.includes(o)) || outs[0];
  }
  const dirOf = (a, b) => (b[0] < a[0] ? 'N' : b[0] > a[0] ? 'S' : b[1] > a[1] ? 'E' : 'W');
  const trainLen = () => LOCO_LEN / 2 + (T ? T.wagons : 0) * (WAGON_LEN + TRAIN_GAP) + 4;
  // the samples along the route (and the virtual run into, or out of, a station)
  function trainSamples() {
    const pts = T.cells.map(([r, c]) => cellCenter(r, c));
    if (T.tailOut) pts.unshift(T.tailOut);
    if (T.headIn) pts.push(T.headIn);
    if (pts.length < 2) { const p = pts[0], d = DIRVEC[T.dir]; pts.push({ x: p.x + d[1] * 0.5, y: p.y + d[0] * 0.5 }); }
    T.sm = tripSamples(pts, pts.map(() => false), 0);
    T.total = T.sm[T.sm.length - 1].s;
  }
  // where the arc length of a point now is (after the route was rebuilt): the nearest sample, near the old place
  function reS(p, guess) {
    let best = guess, bd = 1e9;
    for (let i = 0; i < T.sm.length; i++) { const q = T.sm[i], d = Math.hypot(q.x - p.x, q.y - p.y) + Math.abs(q.s - guess) * 0.001; if (d < bd) { bd = d; best = q.s; } }
    return best;
  }
  function trainRebuild(keepHead) {
    const was = keepHead ? sampleAt(T.sm, T.s) : null, olds = T.s;
    trainSamples();
    if (was) { const ns = reS(was, olds), dlt = ns - olds; T.s = ns; T.hide = T.hide.map(h => [h[0] + dlt, h[1] + dlt]); }
    T.hide = T.hide.map(h => [Math.max(0, h[0]), h[1]]).filter(h => h[1] > 0);
  }
  // keep enough track ahead (the next square chosen by the stick) and behind (for the wagons); and not too much behind
  function trainExtend() {
    let changed = false;
    if (!T.headIn && T.total - T.s < CELL * 1.1) {
      const [r, c] = T.cells[T.cells.length - 1], prev = T.cells[T.cells.length - 2], d = prev ? dirOf(prev, [r, c]) : T.dir;
      if (isTrainStation(grid[r][c])) return;
      const o = railNext(r, c, d, T.stick);
      if (o) {
        const n = [r + DIRVEC[o][0], c + DIRVEC[o][1]];
        T.cells.push(n); changed = true;
        if (isTrainStation(grid[n[0]][n[1]])) {                 // 🚉 into a station: on through it, out of sight, till all of it is in
          const p = cellCenter(n[0], n[1]), u = DIRVEC[o], L = trainLen() + CELL;
          T.headIn = { x: p.x + u[1] * L, y: p.y + u[0] * L }; T.into = { r: n[0], c: n[1], dir: o };
        }
      }
    }
    if (!T.tailOut && T.s - trainLen() < CELL * 0.9) {
      const [r, c] = T.cells[0], nx = T.cells[1], d = nx ? dirOf(nx, [r, c]) : OPPOSITE[T.dir];
      if (!isTrainStation(grid[r][c])) { const o = railNext(r, c, d, 0); if (o && !isTrainStation(grid[r + DIRVEC[o][0]][c + DIRVEC[o][1]])) { T.cells.unshift([r + DIRVEC[o][0], c + DIRVEC[o][1]]); changed = true; } }      // (backing: never into a station)
    }
    if (T.cells.length > 4 && T.s - trainLen() > CELL * 3.2 && !T.tailOut) { T.cells.shift(); changed = true; }
    if (T.tailOut && T.s - trainLen() > CELL * 2.5 && T.cells.length > 3) { T.tailOut = null; T.cells.shift(); changed = true; }
    if (changed) { trainRebuild(true); trainWayDirty = true; }
    return changed;
  }
  let mapCityRef = null, nearRoadRef = null;
  const roadDir = rd => (isLane(grid[rd[0]][rd[1]]) && roadExits(rd[0], rd[1])[0]) || 'E';                                  // (the playground's mapCity, from where it lives)
  function startTrainAt(r, c) {
    const no = t => { window.BackseatDrive.whyNot = t; return false; };
    if (!inGrid(r, c) || isTrainStation(grid[r][c]) || !isRailCarrier(grid[r][c])) return no('🚆 Trains go on the railroad: drop it on a track square.');
    const road = nearRoadRef(r, c);
    const outs = railOuts(r, c); if (!outs.length) return no('🚆 That track goes nowhere: drop the train on a longer line.');
    // facing the way with the most track ahead
    const run = d0 => { let n = 0, rr = r, cc = c, d = d0; for (let i = 0; i < 12; i++) { const a = rr + DIRVEC[d][0], b = cc + DIRVEC[d][1]; if (!trainCell(a, b) || isTrainStation(grid[a][b])) break; n++; rr = a; cc = b; const o = railNext(rr, cc, d, 0); if (!o) break; d = o; } return n; };
    const dir = outs.slice().sort((a, b) => run(b) - run(a))[0];
    S.city = mapCityRef(road[0], road[1], roadDir(road)); S.role = 'driver'; S.leg = 0; S.screen = 'game'; S.seed = Date.now();
    tunnelInfo = null; document.body.dataset.role = 'driver'; mapView.z = 2.4;
    startDriving();
    T = { cells: [[r, c]], dir, s: 0, vel: 0, lever: 0, stick: 0, wagons: Math.max(0, Math.min(12, opts.wagons == null ? 3 : opts.wagons | 0)), hide: [], tailOut: null, headIn: null, into: null, station: null, units: [] };
    // track behind for the wagons (as far as there is), one square ahead; the locomotive at its square's middle (or on,
    // if the line ends behind it)
    { let cur = [r, c], hd = OPPOSITE[dir];
      for (let i = 0; i < 12 && i * CELL < trainLen() + CELL; i++) { const o = railNext(cur[0], cur[1], hd, 0); if (!o) break; const n = [cur[0] + DIRVEC[o][0], cur[1] + DIRVEC[o][1]]; if (isTrainStation(grid[n[0]][n[1]])) break; T.cells.unshift(n); cur = n; hd = o; } }
    { const n = [r + DIRVEC[dir][0], c + DIRVEC[dir][1]]; if (trainCell(n[0], n[1])) T.cells.push(n); }
    trainSamples();
    T.s = Math.min(T.total - 0.5, Math.max(reS(cellCenter(r, c), 0), trainLen()));
    setWagons();
    free.on = true; car.v = 0; car.signal = null; car.waiting = false; wayKey = ''; hideWay();
    trainPose(); renderMode(); renderPark(true); drawCar(); trainWayDirty = true;
    toast('🚆 W: the lever forward (it stays), S: back · A D: the points ahead (left · straight · right) · Space or X: brakes');
    return true;
  }
  // the wagons behind the locomotive: their own elements in the car's layer (the 3D map draws them as the engine's)
  function setWagons() {
    (car.wagons || []).forEach(w => w.remove()); car.wagons = [];
    if (!isTrain() || !T) return;
    const liv = trainLivery();
    for (let i = 0; i < T.wagons; i++) { const w = makeTrainUnitEl(liv, false); car.layer.insertBefore(w, car.el); car.wagons.push(w); }
  }
  function trainLivery() {
    const col = (COLORS.find(c => c[0] === opts.color) || COLORS[0])[1], dk = h => '#' + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.62).toString(16).padStart(2, '0')).join('');
    return { body: col, roof: dk(col), stripe: opts.color === 'yellow' || opts.color === 'white' ? '#263238' : '#ffe082' };
  }
  const hiddenAt = su => su < 0 || su > T.total || T.hide.some(h => su > h[0] && su < h[1]) || (!!T.into && T.sIn > 0 && su > T.sIn);      // (in the station, out of sight)
  function trainPose() {
    const q = sampleAt(T.sm, T.s), l = Math.hypot(q.hx, q.hy) || 1;
    Object.assign(free, { x: q.x, y: q.y, th: Math.atan2(q.hy / l, q.hx / l) });
  }
  // one step: the lever, the brakes, the end of the line, a station
  function trainStep(dt) {
    if (!T) return;
    if (T.station) { trainInStation(); return; }
    const up = input.up ? 1 : 0, dn = input.down ? 1 : 0;
    if (up || dn) T.lever = Math.max(-1, Math.min(1, Math.round((T.lever + (up - dn) * 0.6 * dt) * 1000) / 1000));
    const want = T.lever * TRAIN_VMAX, brake = input.brake;
    if (brake) T.vel = T.vel > 0 ? Math.max(0, T.vel - TRAIN_BRAKE * dt) : Math.min(0, T.vel + TRAIN_BRAKE * dt);
    else T.vel += Math.max(-TRAIN_ACC * dt, Math.min(TRAIN_ACC * dt, want - T.vel)) - Math.sign(T.vel) * Math.min(Math.abs(T.vel), (Math.abs(want) < 0.5 ? TRAIN_ROLL : 0) * dt);
    if (T.into) { T.sIn = reS(cellCenter(T.into.r, T.into.c), T.s) - CELL / 2; if (T.s > T.sIn) T.vel = Math.max(T.vel, 10); }      // (its nose in: on in, all the way)
    for (let i = 0; i < 4 && trainExtend(); i++);                     // (track enough laid out, both ways, before the ends count)
    let ns = T.s + T.vel * dt;
    const minS = T.tailOut ? 0 : trainLen();
    if (ns > T.total - 0.5 && !T.headIn) { if (T.vel > 6) { bump(); toast('🛑 The end of the line!'); } ns = T.total - 0.5; T.vel = 0; T.lever = Math.min(T.lever, 0); }
    if (ns < minS && T.vel < 0) { if (T.vel < -6) { bump(); toast('🛑 The end of the line!'); } ns = Math.max(T.s, minS); T.vel = 0; T.lever = Math.max(T.lever, 0); }
    // another train on the line just ahead: stop short
    const q = sampleAt(T.sm, ns), fwd = T.vel >= 0 ? 1 : -1, fx = q.x + q.hx * fwd * LOCO_LEN / 2, fy = q.y + q.hy * fwd * LOCO_LEN / 2;
    const tail = fwd < 0 ? sampleAt(T.sm, ns - trainLen()) : null;
    if (vehicles.some(v => v.type === 'train' && v.units.some(u => u.on && Math.hypot(u.x - (tail ? tail.x : fx), u.y - (tail ? tail.y : fy)) < u.len / 2 + 2))) { if (Math.abs(T.vel) > 6) bump(); T.vel = 0; ns = T.s; }
    T.s = ns;
    car.v = T.vel;
    trainExtend();
    if (T.into && T.s - trainLen() > T.sIn + 2) enterStation();
    trainPose();
  }
  /* 🚉 in the station: out of sight. The stick picks the way out (straight on, left, right, or back the way it came), the
     lever forward sets it off that way (it comes out of the station there) */
  function stationOuts() {
    const st = T.station, outs = railOuts(st.r, st.c), d = st.dir;
    const order = T.stick < 0 ? [LEFT_OF[d], d, RIGHT_OF[d], OPPOSITE[d]] : T.stick > 0 ? [RIGHT_OF[d], d, LEFT_OF[d], OPPOSITE[d]] : [d, LEFT_OF[d], RIGHT_OF[d], OPPOSITE[d]];
    return order.filter(o => outs.includes(o));
  }
  function enterStation() {
    const st = T.into;
    T.station = { r: st.r, c: st.c, dir: st.dir }; T.into = null; T.sIn = 0; T.vel = 0; T.lever = 0; car.v = 0;
    trainWayDirty = true; renderTrainDash();
    toast('🚉 In the station. The stick (A D) picks the way out · the lever forward (W) sets off');
  }
  function trainInStation() {
    T.vel = 0; car.v = 0;
    if (input.up) { const outs = stationOuts(); if (!outs.length) { if (performance.now() - (T.noOut || 0) > 4000) { T.noOut = performance.now(); toast('🚉 No track leads out of this station.'); } return; } leaveStation(outs[0]); }
  }
  function leaveStation(o) {
    const st = T.station, p = cellCenter(st.r, st.c), u = DIRVEC[o], L = trainLen() + CELL;
    T.station = null; T.headIn = null; T.dir = o;
    T.tailOut = { x: p.x - u[1] * L, y: p.y - u[0] * L };
    T.cells = [[st.r, st.c], [st.r + u[0], st.c + u[1]]];
    trainSamples();
    const sC = reS(p, L); T.s = sC; T.hide = [[-1, sC + CELL / 2]]; T.lever = Math.max(T.lever, 0.15); T.vel = 6;
    trainExtend(); trainPose(); trainWayDirty = true;
  }
  // a notch of the stick: left · neutral · right
  function trainStick(dx) { if (!T) return; T.stick = Math.max(-1, Math.min(1, T.stick + dx)); trainWayDirty = true; renderTrainDash(); }

  /* 🧭 its way: the track it will take from here, with the stick as it is now at every set of points (to the next
     station, or a dozen squares on), drawn on the map as the Path tool draws a route */
  let trainWayDirty = true, trainWayKey = '', trainWayEl = null;
  /* 🚆 its way (M): a dotted line along the track ahead, red · yellow · green as the other ways, from under the train (where
     it begins, the train hides it) on as far as the points set now take it, 10 squares at most. Drawn again only when the
     train comes into another square or the stick moves, not as it rolls: light on the 3D map, which lays the line again
     each time it changes. */
  function trainWay() {
    if (!T || !showWay) { if (trainWayEl) { trainWayEl.remove(); trainWayEl = null; trainWayKey = ''; } return; }
    let cells, start = null;
    const back = !T.station && T.vel < -0.5;
    if (T.station) { const o = stationOuts()[0]; if (!o) return clearTrainWay(); const st = T.station; start = cellCenter(st.r, st.c); cells = [[st.r, st.c], [st.r + DIRVEC[o][0], st.c + DIRVEC[o][1]]]; }
    else {
      // forwards from the locomotive's square, backwards from the last wagon's
      const q = sampleAt(T.sm, back ? Math.max(0, T.s - trainLen()) : T.s), r = Math.floor(q.y / CELL), c = Math.floor(q.x / CELL), i = T.cells.findIndex(([a, b]) => a === r && b === c);
      if (i < 0) return;
      const prev = back ? T.cells[i + 1] : T.cells[i - 1], here = cellCenter(r, c);
      start = prev ? (p => ({ x: (p.x + here.x) / 2, y: (p.y + here.y) / 2 }))(cellCenter(prev[0], prev[1])) : here;      // (the square's edge it came in by: under the train)
      cells = back ? T.cells.slice(0, i + 1).reverse() : T.cells.slice(i, i + 2);
      if (back) { const behind = []; let cur = T.cells[0], nx = T.cells[1]; for (let k = 0; k < 6 && cur && nx; k++) { const o = railNext(cur[0], cur[1], dirOf(nx, cur), 0); if (!o) break; const n = [cur[0] + DIRVEC[o][0], cur[1] + DIRVEC[o][1]]; if (isTrainStation(grid[n[0]][n[1]])) break; behind.push(n); nx = cur; cur = n; } cells = cells.concat(behind); }
    }
    for (let k = 0; !back && k < 10 && cells.length > 1; k++) {
      const [r, c] = cells[cells.length - 1], d = dirOf(cells[cells.length - 2], [r, c]);
      if (isTrainStation(grid[r][c])) break;
      const o = railNext(r, c, d, T.stick); if (!o) break;
      cells.push([r + DIRVEC[o][0], c + DIRVEC[o][1]]);
    }
    cells = cells.slice(0, 11);
    const key = cells.map(q => q.join(',')).join(';') + '|' + Math.round(start.x) + ',' + Math.round(start.y) + (back ? 'b' : '');
    if (key === trainWayKey && trainWayEl && trainWayEl.isConnected) return;
    trainWayKey = key;
    const pts = [start].concat(cells.slice(1).map(([r, c]) => cellCenter(r, c)));
    if (pts.length < 2) return clearTrainWay();
    const sm = tripSamples(pts, pts.map(() => false), 0), tot = sm[sm.length - 1].s;
    if (trainWayEl) trainWayEl.remove();
    const layer = getPathLayer(), g = svgEl('g', { class: 'train-way', 'pointer-events': 'none' });
    for (let k = 0; k < 3; k++) {                                    // near: red · then yellow · far: green
      const a = tot * k / 3, b = tot * (k + 1) / 3; let d = '';
      for (let q = a; q < b + 0.01; q += Math.min(4, b - a)) { const p = sampleAt(sm, Math.min(q, b)); d += (d ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }
      g.appendChild(svgEl('path', { d, fill: 'none', stroke: GUIDE_COLORS[k], 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': '2.2 7' }));
    }
    layer.appendChild(g); trainWayEl = g;
  }
  function clearTrainWay() { if (trainWayEl) { trainWayEl.remove(); trainWayEl = null; } trainWayKey = ''; }
  function drawTrain() {
    if (!T) return;
    const put = (el, su) => {
      const hid = hiddenAt(su), op = hid ? '0' : '1';
      if (el.getAttribute('opacity') !== op) el.setAttribute('opacity', op);
      if (hid) return;
      const q = sampleAt(T.sm, su);
      el.setAttribute('transform', `translate(${q.x.toFixed(2)} ${q.y.toFixed(2)}) rotate(${(Math.atan2(q.hy, q.hx) * 180 / Math.PI).toFixed(1)})`);
    };
    if (T.station) { put(car.el, -1); (car.wagons || []).forEach(w => put(w, -1)); }
    else {
      put(car.el, T.s);
      (car.wagons || []).forEach((w, i) => put(w, T.s - (LOCO_LEN / 2 + WAGON_LEN / 2 + TRAIN_GAP) - i * (WAGON_LEN + TRAIN_GAP)));
    }
    car.el.trainStation = !!T.station;
    trainWay(); renderTrainDash();
    camera(carPose());
  }
  /* 🔰 Assisted ⇄ ⭐ Expert, for the aircraft (the dashboard's pill, F): Assisted holds it steady (let go, it hovers or flies
     level, and the helicopter's height stays put); Expert is the full model (planeAdvance, heliExpertAdvance) */
  function setExpert(on) {
    opts.flight = on ? 'expert' : 'assist'; saveOpts();
    if (isHeli() && on) { car.col = 0.5 * Math.min(1, (free.alt || 0) > heliFloor(free.x, free.y) + 0.4 ? 1 : 0); car.q = null; car.rr = car.pr = 0; }
    if (!on) { car.q = null; car.pq = null; car.rr = car.pr = 0; }      // (in the air: the collective that holds it there)
    if (car.auto) { car.auto = null; renderAutoLand(); }
    toast(on ? '⭐ Expert: the full flight model — nothing holds it steady for you.' : '🔰 Assisted: let go and it ' + (isHeli() ? 'hovers.' : 'flies level.'));
    renderMode();
  }
  /* ⭐ Expert, the plane in the air: the yoke turns it about its own axes (pulled: the nose comes up, to the side: it
     rolls) — every way round, loops and rolls, and upside down; the rudder yaws it. The lift is what its speed gives
     (at most its weight, along its own up), gravity pulls down, and the path bends with the two: banked it turns and
     sinks unless pulled; slow, it stalls and the nose falls. The speed is the thrust less the drag, and the climb. */
  function planeExpertAir(S, k, dt, P, out) {
    if (!S.q) S.q = Q.of(S.th, S.gam, S.bank);
    const lc = Math.min(1.25, (S.spd / P.stall) ** 2 * 0.8), lift = GRAV * Math.min(1, lc);
    if (lc < 0.6) out.stall = true;
    // the pilot: rates about its own axes (they come on quickly, not at once)
    S.rr = (S.rr || 0) + (k.sx * P.bankRate * 1.4 - (S.rr || 0)) * Math.min(1, dt * 5);
    S.pr = (S.pr || 0) + (k.sy * P.pitchRate * 1.6 * Math.max(0.25, Math.min(1, lc)) - (S.pr || 0)) * Math.min(1, dt * 5);
    S.q = Q.body(S.q, S.rr, -k.rud * 0.35, S.pr, dt);
    // the path bends with the lift and gravity (across its forward line)
    let F = Q.rot(S.q, [1, 0, 0]); const U = Q.rot(S.q, [0, 1, 0]), g = [0, -GRAV, 0], gf = dot(g, F);
    const an = [lift * U[0] + g[0] - gf * F[0], lift * U[1] + g[1] - gf * F[1], lift * U[2] + g[2] - gf * F[2]], aL = Math.hypot(an[0], an[1], an[2]);
    if (aL > 1e-6) { const ax = cross(F, an); S.q = Q.norm(Q.mul(Q.axis(ax, aL / Math.max(S.spd, 8) * dt), S.q)); }
    F = Q.rot(S.q, [1, 0, 0]);
    S.spd = Math.max(0, S.spd + (S.thr * P.thrust - P.thrust * (S.spd / P.vmax) ** 2 + dot(g, F) * 0.8) * dt);
    const A = qAngles(S.q, S.th); S.th = A.th; S.gam = A.gam; S.bank = A.bank;
    const nx = S.x + F[0] * S.spd * dt, ny = S.y + F[2] * S.spd * dt; let na = S.alt + F[1] * S.spd * dt;
    if (heliHits(nx, ny, na)) { out.hit = true; S.spd *= 0.3; return out; }
    const W = COLS * CELL, H = ROWS * CELL;
    if (k.noWrap) { S.x = nx; S.y = ny; } else { S.x = ((nx % W) + W) % W; S.y = ((ny % H) + H) % H; }
    out.wrapped = S.x !== nx || S.y !== ny;
    const f2 = heliFloor(S.x, S.y);
    if (na <= f2) {                                                                // down: landed, or not so well (upside down: crashed)
      out.landed = true; const up = A.U[1];
      out.hard = S.spd * -F[1] > 9 || Math.abs(S.bank) > 0.35 || up < 0.8; out.crash = up < 0.2;
      na = f2; S.gam = 0; S.bank = 0; S.rr = S.pr = 0; S.q = null; if (out.hard) S.spd *= out.crash ? 0 : 0.4;
    }
    S.alt = Math.min(HELI_MAX * 1.4, na);
    return out;
  }
  function planeCtl() {
    const c = walkVector();
    return { sx: c ? c.x * c.m : 0, sy: c ? c.y * c.m : 0, thr: (input.up ? 1 : 0) - (input.down ? 1 : 0), rud: (input.yawR ? 1 : 0) - (input.yawL ? 1 : 0), expert: expert() };
  }
  /* 🛬 the plane's autopilot (C): to the nearest runway end it can land from, onto the line of the runway a good way out,
     down the slope to the threshold, and the brakes on the runway; 🔰 Assisted flying throughout. Any control taken back
     turns it off. */
  function runwayEnds() {
    const out = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!isRunway(grid[r][c])) continue;
      [['EW', 0, 1], ['NS', 1, 0]].forEach(([ax, dr, dc]) => {
        if (isRunway(liveCell(r - dr, c - dc))) return;                             // (its first square)
        let n = 0; while (isRunway(liveCell(r + dr * n, c + dc * n))) n++;
        if (n < 3) return;
        const a = { x: (c + 0.5) * CELL, y: (r + 0.5) * CELL }, b = { x: (c + dc * (n - 1) + 0.5) * CELL, y: (r + dr * (n - 1) + 0.5) * CELL };
        [[a, b], [b, a]].forEach(([p, q]) => { const ux = Math.sign(q.x - p.x), uy = Math.sign(q.y - p.y); out.push({ ux, uy, T: { x: p.x - ux * CELL / 2, y: p.y - uy * CELL / 2 }, len: n * CELL }); });
      });
    }
    return out;
  }
  function startPlaneAuto() {
    const ends = runwayEnds();
    if (!ends.length) { toast('✈️ There’s no runway on the map (three squares or more) to land on.'); return; }
    if ((free.alt || 0) <= heliFloor(free.x, free.y) + 0.05) { toast('✈️ You’re on the ground already.'); return; }
    let best = null, bc = 1e9;
    ends.forEach(e => { const E = { x: e.T.x - e.ux * CELL * 2.2, y: e.T.y - e.uy * CELL * 2.2 }, d = Math.hypot(E.x - free.x, E.y - free.y), turn = Math.abs(wrapA(Math.atan2(e.uy, e.ux) - free.th)); const c = d + turn * 60; if (c < bc) { bc = c; best = e; } });
    car.auto = { rw: best, phase: 'out' };
    renderAutoLand(); toast('🛬 Autopilot: lining up with the runway. Take the controls to stop.');
  }
  function planeAuto(S) {
    const R = car.auto.rw, P = A(), ux = R.ux, uy = R.uy, dx = S.x - R.T.x, dy = S.y - R.T.y, s = dx * ux + dy * uy, d = -dx * uy + dy * ux;
    const head = Math.atan2(uy, ux), k = { sx: 0, sy: 0, thr: 0, rud: 0, noWrap: true }, ground = S.alt <= heliFloor(S.x, S.y) + 0.05;
    if (car.auto.phase === 'roll' || ground) {                                     // on the runway: straight along it, braking
      car.auto.phase = 'roll'; k.thrSet = 0; k.brake = true; k.rud = Math.max(-1, Math.min(1, wrapA(head - S.th) * 3 - d * 0.04));
      if (S.spd < 0.5) { car.auto = null; renderAutoLand(); toast('🛬 Landed on the runway.'); }
      return k;
    }
    const TD = CELL * 0.3, rad = S.spd / Math.max(0.3, Math.tan(P.bank) * 1.15 * Math.min(1.6, 45 / Math.max(S.spd, 20))), out = Math.max(CELL * 2.5, rad * 3.5), look = Math.max(90, rad * 1.5);
    /* 'out': first out along the runway's line, well past where the final starts (room to turn onto it); then 'approach':
       for a point on that line `look` ahead of it (never tighter than it can turn); lined up near enough: 'final' */
    if (car.auto.phase === 'approach' && s > 0 && !(Math.abs(d) < 14 && Math.abs(wrapA(head - S.th)) < 0.4)) car.auto.phase = 'out';
    if (car.auto.phase === 'out' && s < -out + rad * 0.5) car.auto.phase = 'approach';
    let tx, ty;
    // out: beside the line, two turns' width off it (on the side it is), so the turn back onto it ends on it
    if (car.auto.phase === 'out') { if (!car.auto.side) car.auto.side = d < 0 ? -1 : 1; const o = out + rad * 0.5, w = 2 * rad * car.auto.side; tx = R.T.x - ux * o - uy * w; ty = R.T.y - uy * o + ux * w; }
    else { car.auto.side = 0; const a = s + look; tx = R.T.x + ux * a; ty = R.T.y + uy * a; }
    const want = Math.atan2(ty - S.y, tx - S.x), err = wrapA(want - S.th);
    k.sx = Math.max(-1, Math.min(1, err * 2.2)) * (car.auto.phase === 'final' && S.alt < 10 ? 0.4 : 1);      // (wings near level close to the ground)
    if (car.auto.phase === 'approach' && s < 0 && Math.abs(d) < 14 && Math.abs(wrapA(head - S.th)) < 0.35) car.auto.phase = 'final';
    const hold = Math.max(34, heliTops(S.x, S.y, S.x + Math.cos(S.th) * 80, S.y + Math.sin(S.th) * 80) + 12);
    let altWant = hold, vWant = P.stall + 22;
    if (car.auto.phase === 'final') { altWant = Math.min(hold, Math.max(0, (TD - (s + 25)) * 0.2)); vWant = P.stall + 9; }
    const gam = Math.max(-0.3, Math.min(0.25, Math.atan2(altWant - S.alt, 30)));
    k.sy = Math.max(-1, Math.min(1, gam / P.pitch));
    k.thrSet = Math.max(0, Math.min(1, vWant / P.vmax + (vWant - S.spd) * 0.03));
    if (car.auto.phase === 'final' && S.alt < 3) k.thrSet = 0;
    return k;
  }
  function planeStep(dt, done) {
    if (free.alt == null) free.alt = 0;
    let k = planeCtl();
    if (car.auto && (k.sx || k.sy || k.thr || k.rud)) { car.auto = null; renderAutoLand(); toast('✈️ Autopilot off: you have the controls.'); }
    const S = { x: free.x, y: free.y, th: free.th, alt: free.alt, spd: car.spd || 0, gam: car.gam || 0, bank: car.bank || 0, thr: car.thr || 0, q: car.pq ? car.pq.slice() : null, rr: car.rr || 0, pr: car.pr || 0 };
    if (car.auto) k = planeAuto(S);
    if (!car.auto && (free.x < 0 || free.y < 0 || free.x >= COLS * CELL || free.y >= ROWS * CELL)) k.noWrap = false;   // (the autopilot off out there: back on the map)
    const was = S.alt > heliFloor(S.x, S.y) + 0.05, ev = planeAdvance(S, k, dt);
    Object.assign(free, { x: S.x, y: S.y, th: S.th, alt: S.alt }); Object.assign(car, { spd: S.spd, gam: S.gam, bank: S.bank, thr: S.thr, pq: S.q, rr: S.rr, pr: S.pr });
    car.ctl = k; car.v = S.spd; car.vs = 0; car.rpm = Math.min(1, (car.rpm || 0) + dt * 0.8);
    if (ev.wrapped) { car.trail = null; wayKey = ''; }
    if (ev.hit) { bump(); if (performance.now() - (car.hitAt || 0) > 3000) { car.hitAt = performance.now(); toast(was ? '💥 Ouch! Fly round the tall buildings — or over them.' : '✈️ A plane can only roll where a car could go.'); } }
    if (ev.landed && was && !car.auto) toast(ev.crash ? '💥 Crash! It came down upside down.' : ev.hard ? '💥 A hard landing! Come down slower, with the wings level.' : '🛬 Nice landing!');
    if (ev.stall && !car.auto && performance.now() - (car.stallAt || 0) > 5000) { car.stallAt = performance.now(); toast('⚠️ Stall! Too slow to fly: more throttle (Z), and push the yoke a little.'); }
    if (!was && !(S.alt > heliFloor(S.x, S.y) + 0.05) && k.sy > 0.2 && S.spd < A().rotate && S.spd > 5 && performance.now() - (car.rotHint || 0) > 6000) { car.rotHint = performance.now(); toast('✈️ Faster first: more throttle (Z), then pull the yoke (↓) to lift off.'); }
    free.steer = 0; free.under = free.atMouth = false;
  }
  // ✈️ its way, for the next few seconds with the controls as they are (as the helicopter's: the tunnel in 3D)
  function drawPlaneWay() {
    const S = { x: free.x, y: free.y, th: free.th, alt: free.alt || 0, spd: car.spd || 0, gam: car.gam || 0, bank: car.bank || 0, thr: car.thr || 0, q: car.pq ? car.pq.slice() : null, rr: car.rr || 0, pr: car.pr || 0 }, k = car.ctl || planeCtl(), dt = 0.05;
    const col = t => GUIDE_COLORS[t <= HELI_WAY_T / 3 ? 0 : t <= HELI_WAY_T * 2 / 3 ? 1 : 2];
    const pts = [{ x: S.x, y: S.y, h: S.alt, col: col(0), hx: Math.cos(S.th), hy: Math.sin(S.th) }];
    for (let t = dt; t <= HELI_WAY_T + 1e-6; t += dt) {
      const e = planeAdvance(S, k, dt, true); if (e.hit || e.wrapped) break;
      pts.push({ x: S.x, y: S.y, h: S.alt, col: col(t), hx: Math.cos(S.th), hy: Math.sin(S.th) });
    }
    HouseCity.heliWay = pts;
    const flat = pts.filter((q, i) => !i || Math.hypot(q.x - pts[0].x, q.y - pts[0].y) > car.L / 2 + 1);
    if (flat.length > 1) drawGuides(flat, true); else car.wayEl.innerHTML = '';
    car.wayAsk.setAttribute('opacity', 0);
  }
  function heliTops(x0, y0, x1, y1) {                         // the highest roof on the straight way from one point to another
    let top = 0; const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8)), tall = (HouseCity.tallBuildings && HouseCity.tallBuildings()) || [];
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n, r = Math.floor(y / CELL), cc = Math.floor(x / CELL);
      const t = inGrid(r, cc) && grid[r][cc].kind === 'building' && HouseCity.roofTop ? HouseCity.roofTop(r, cc) : 0; if (t > top) top = t;
      tall.forEach(b => { if (b.top > top && Math.hypot(b.x - x, b.y - y) < CELL * 0.7) top = b.top; });
    }
    return top;
  }
  function startAutoLand() {
    if (!(flying() && free.on)) return;
    if (isPlane()) { if (car.auto) { car.auto = null; renderAutoLand(); toast('✈️ Autopilot off.'); } else startPlaneAuto(); return; }
    if (car.auto) { car.auto = null; renderAutoLand(); toast('🚁 Autopilot off.'); return; }
    const pads = (HouseCity.heliPads && HouseCity.heliPads()) || [];
    if (!pads.length) { toast('🚁 There’s no helipad on the map to land on: put a 🚁 Heliport down.'); return; }
    let best = null, bd = 1e9;
    pads.forEach(q => { const d = Math.hypot(q.x - free.x, q.y - free.y) + Math.abs(q.h - (free.alt || 0)) * 0.3; if (d < bd) { bd = d; best = q; } });
    if (Math.hypot(best.x - free.x, best.y - free.y) < 4 && (free.alt || 0) <= best.h + 0.5) { toast('🚁 You’re on a helipad already.'); return; }
    const cruise = Math.min(HELI_MAX, Math.max(best.h + 20, free.alt || 0, heliTops(free.x, free.y, best.x, best.y) + 14));
    car.auto = { pad: best, phase: 'go', cruise };
    renderAutoLand();
    const where = isAirport(grid[best.r][best.c]) ? 'the airport' : best.ground ? 'the heliport' : 'the roof of the ' + (PLACE_NAMES[grid[best.r][best.c].symbol] || 'building');
    toast('🛬 Autopilot: landing at ' + where + '. Take the controls to stop.');
  }
  function autoLand(dt, floor, p) {
    const A = car.auto, live = ((HouseCity.heliPads && HouseCity.heliPads()) || []).find(q => q.key === A.pad.key);
    if (!live) { car.auto = null; renderAutoLand(); toast('🚁 That helipad has gone: you have the controls.'); return { tx: 0, ty: 0, vh: 0, yaw: 0 }; }
    A.pad = live;
    const dx = live.x - free.x, dy = live.y - free.y, d = Math.hypot(dx, dy), alt = free.alt || 0, out = { tx: 0, ty: 0, vh: 0, yaw: 0 };
    if (A.phase === 'go') {
      out.vh = Math.max(-HELI_VH, Math.min(HELI_VH, (A.cruise - alt) * 1.5));
      if (alt >= A.cruise - 6 || alt > live.h + 30) {          // high enough: across
        const v = Math.min(p.vmax, Math.sqrt(2 * p.accel * 0.7 * Math.max(0, d - 0.3)), d * 1.6) / p.vmax;
        out.tx = dx / (d || 1) * v; out.ty = dy / (d || 1) * v;
        if (d > 15) { const err = wrapA(Math.atan2(dy, dx) - free.th); out.yaw = Math.max(-1, Math.min(1, err * 1.5)); }
      }
      if (d < 1.5 && Math.hypot(car.vx || 0, car.vy || 0) < 2) A.phase = 'down';
    } else {                                                   // right over it: down
      out.tx = dx * 0.06; out.ty = dy * 0.06;
      out.vh = -Math.max(2.5, Math.min(HELI_VH, (alt - live.h) * 0.8));
      if (alt <= Math.max(floor, live.h) + 0.05) { car.auto = null; car.vx = car.vy = 0; renderAutoLand(); toast('🛬 Landed.'); }
    }
    return out;
  }
  function renderAutoLand() { const b = document.getElementById('heliAutoBtn'); if (b) { b.setAttribute('aria-pressed', String(!!car.auto)); b.classList.toggle('on', !!car.auto); } }
  function freeStep(dt, done) {
    if (isTrain()) return trainStep(dt);
    if (isPlane()) return planeStep(dt, done);
    if (flying()) return heliStep(dt, done);
    const ground = groundAt(free.x, free.y), onGrass = ground !== 'road';
    if (ground === 'danger' && performance.now() - dangerAt > 3500) { dangerAt = performance.now(); toast('⚠️ Danger! You shouldn’t drive here!'); }
    const vg = Math.min(offRoadSpeed(free.x, free.y), P().vmax);
    pedals(dt, done, onGrass ? vg : P().vmax * (onHighway() ? HW_FAST : 1));
    if (onGrass && Math.abs(car.v) > vg) car.v = Math.sign(car.v) * Math.max(vg, Math.abs(car.v) - P().brake * dt);
    updateSteer(dt);
    const n = freeMove(steerAt(steerAngle(), car.v), free.x, free.y, free.th, car.v * dt);
    const t = car.trailer;
    let phi = null, H1 = null;
    if (t) { H1 = hitchAt(n.x, n.y, n.th); phi = trailerAfter(t.phi, hitchAt(free.x, free.y, free.th), H1); }
    if (t && Math.abs(wrapA(n.th - phi)) > SEMI.JACK && Math.abs(wrapA(n.th - phi)) > Math.abs(wrapA(free.th - t.phi))) {
      car.v = 0; jackknife();                                         // folding up any further: stop
    } else if (sailing() && freeBlocked(n.x, n.y, n.th) && shipGlance(n)) {                                 // ⛴️ glancing off the bank
    } else if (freeBlocked(n.x, n.y, n.th) || (t && trailerBlocked(H1, phi))) { if (Math.abs(car.v) > 12) bump();   /* (a gentle touch while parking is no bump) */ car.v = 0; }
    else { Object.assign(free, n); if (t) { t.phi = phi; t.pose = trailerPose(H1, phi); } }
    updateUnder();
    if (sailing() && window.HouseCity && HouseCity.layWake) HouseCity.layWake(car.wake || (car.wake = {}), free.x, free.y, Math.cos(free.th), Math.sin(free.th), car.L, car.W, Math.abs(car.v) > 1, dt);      // ⛴️ a wake, as the traffic's ships leave
  }
  // off the road, how fast: slower on sand and snow
  const OFF_SPEED = { dirt: 13, sand: 9, snow: 9 };
  function offRoadSpeed(x, y) {
    const c = Math.floor(x / CELL), r = Math.floor(y / CELL);
    const t = inGrid(r, c) && grid[r][c].terrain;
    return (t && OFF_SPEED[t]) || VGRASS;
  }
  let jackAt = 0, dangerAt = 0;
  function jackknife() {
    if (performance.now() - jackAt < 2500) return;
    jackAt = performance.now();
    toast('⚠️ Jackknife! Drive forward to straighten the trailer.');
  }
  let bumpAt = 0;
  function bumpShut() {
    if (performance.now() - bumpAt < 1500) return;
    bumpAt = performance.now();
    toast('🚧 Bump! This tunnel is closed. Back up with ⏪ Reverse.');
  }
  function bump() {
    if (performance.now() - bumpAt < 1500) return;
    bumpAt = performance.now();
    toast('💥 Bump! Back up with ⏪ Reverse.');
  }

  // Switching modes: free driving starts from where the car is; driver
  // assist puts it back in the lane of the nearest road square, facing the
  // way of the road closest to where the car points.
  function setFreeMode(on) {
    if (walking() && free.on) { renderMode(); return; }        // on foot: no driving modes
    if (sailing() && free.on) { if (!on) toast('⛴️ A ship has no lanes: steer it yourself.'); renderMode(); return; }
    if (isTrain() && free.on) { renderMode(); return; }                 // (🚆 on the rails: nothing to switch)
    if (flying() && free.on) { setExpert(!expert()); return; }
    if (align) return;                                         // already on its way back to the lane (or into a space)
    if (!on && free.on && free.under) { if (!alignInTunnel()) toast('🚇 Drive out of the tunnel first.'); return; }
    if (parkMode === 'parked') {
      if (on) { leaveSpace(); parkMode = null; renderMode(); renderPark(); }   // drive off from the space yourself
      else backOut();
      return;
    }
    if (on === free.on && car.sm) { renderMode(); return; }
    input.left = input.right = false;
    free.steer = 0;
    if (on) {
      const p = sampleAt(car.sm, car.s);
      Object.assign(free, { x: p.x, y: p.y, th: Math.atan2(p.hy, p.hx) });
      car.signal = null; car.waiting = false;
      free.on = true;
      if (car.trailer && car.trailer.pose) { car.trailer.phi = car.trailer.pose.th; car.trailer.pose = trailerPose(hitchAt(free.x, free.y, free.th), car.trailer.phi); }
    } else if (car.sm) {
      startAlign();                                            // the car drives itself back into a lane, then assist takes over
      return;
    } else free.on = false;
    wayKey = '';
    renderMode(); renderSignals();
  }

  /* ── back to driver assist: the car finds the nearest place it can join a
     lane, and drives itself there (forwards, or backwards if forwards is
     blocked — out of a parking space, say), lining up with the lane ── */
  const ALIGN_V = 24, ALIGN_V_BACK = 14;
  let align = null;      // { segs:[{poses:[{x,y,th,s}], len, back}], seg, at, then:{verts, s} }

  // every way the car could join a lane near it: a road square, a way along it,
  // and how far along — scored by distance, and by how far the car would have to turn
  function laneOptions() {
    const out = [], hx = Math.cos(free.th), hy = Math.sin(free.th);
    const r0 = Math.floor(free.y / CELL), c0 = Math.floor(free.x / CELL);
    for (let rad = 1; rad <= Math.max(ROWS, COLS) && !out.length; rad += 2) {
      for (let r = r0 - rad; r <= r0 + rad; r++) for (let c = c0 - rad; c <= c0 + rad; c++) {
        if (!inGrid(r, c) || !isLane(grid[r][c])) continue;
        const ways = roadExits(r, c);
        (ways.length ? ways : DIRS4).forEach(dir => {
          const [dr, dc] = DV[dir], cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
          const ahead = inGrid(r + dr, c + dc) && isLane(grid[r + dr][c + dc]);
          const proj = (free.x - cx) * dc + (free.y - cy) * dr;                       // how far along the road the car is
          const lx = cx - dr * CAR_LANE, ly = cy + dc * CAR_LANE;                       // the right-hand lane through the square
          const side = Math.abs((free.x - lx) * -dr + (free.y - ly) * dc);              // how far the car is from it
          const lead = Math.max(16, Math.min(40, side * 1.4));                          // join a little further on, not right beside
          [1, -1].forEach(way => {                                                      // forwards, or backwards
            let along = proj + way * lead;
            along = Math.max(-CELL / 2 + 4, Math.min(ahead ? CELL : -2, along));
            const tx = lx + dc * along, ty = ly + dr * along;
            const turn = 1 - (hx * dc + hy * dr);                                       // 0 = already facing that way
            const cost = Math.hypot(tx - free.x, ty - free.y) + 30 * turn + (way < 0 ? 25 : 0);
            out.push({ r, c, dir, along, tx, ty, way, cost });
          });
        });
      }
    }
    return out.sort((a, b) => a.cost - b.cost);
  }
  // the lane (as the assist follows it) for an option, and where on it the car joins
  function laneFor(o) {
    const [dr, dc] = DV[o.dir], a = vtx(o.r, o.c);
    const verts = [{ x: a.x - dc * CELL, y: a.y - dr * CELL, r: o.r - dr, c: o.c - dc, cell: true }, a];
    if (inGrid(o.r + dr, o.c + dc) && isLane(grid[o.r + dr][o.c + dc])) verts.push(vtx(o.r + dr, o.c + dc));
    else verts.push({ x: a.x + dc * 4, y: a.y + dr * 4, r: o.r, c: o.c, cell: false }, vtx(o.r - dr, o.c - dc));   // a dead end: turn round here
    const sm = samplesFor(verts);
    let best = 0, bd = Infinity;
    sm.forEach((q, i) => { const d = (q.x - o.tx) ** 2 + (q.y - o.ty) ** 2; if (d < bd && q.hx * dc + q.hy * dr > 0.7) { bd = d; best = i; } });
    return { verts, sm, s: sm[best].s, pose: sm[best] };
  }
  // a smooth curve from a pose to the lane: leaving along the heading (or
  // straight back, way -1), arriving along the lane
  function alignCurve(start, o, lane, way) {
    const P0 = { x: start.x, y: start.y }, P3 = { x: lane.pose.x, y: lane.pose.y };
    const hx = Math.cos(start.th), hy = Math.sin(start.th), ex = lane.pose.hx, ey = lane.pose.hy;
    const k = Math.max(8, Math.hypot(P3.x - P0.x, P3.y - P0.y) / 2.4), w = way;
    const P1 = { x: P0.x + w * hx * k, y: P0.y + w * hy * k }, P2 = { x: P3.x - w * ex * k, y: P3.y - w * ey * k };
    const poses = [];
    let len = 0, prev = null;
    for (let i = 0; i <= 48; i++) {
      const t = i / 48, u = 1 - t;
      const x = u * u * u * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * P3.x;
      const y = u * u * u * P0.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * P3.y;
      const dx = 3 * u * u * (P1.x - P0.x) + 6 * u * t * (P2.x - P1.x) + 3 * t * t * (P3.x - P2.x);
      const dy = 3 * u * u * (P1.y - P0.y) + 6 * u * t * (P2.y - P1.y) + 3 * t * t * (P3.y - P2.y);
      let th = (!dx && !dy) ? (i ? poses[i - 1].th : start.th) : Math.atan2(dy, dx) + (w < 0 ? Math.PI : 0);   // backing: it points against the way it moves
      if (prev) len += Math.hypot(x - prev.x, y - prev.y);
      poses.push({ x, y, th, s: len });
      prev = { x, y };
    }
    return { poses, len, back: w < 0 };
  }
  // the car backing straight up from where it is, `dist` long
  function backStraight(start, dist) {
    const poses = [], hx = Math.cos(start.th), hy = Math.sin(start.th);
    for (let i = 0; i <= 8; i++) { const d = dist * i / 8; poses.push({ x: start.x - hx * d, y: start.y - hy * d, th: start.th, s: d }); }
    return { poses, len: dist, back: true };
  }
  // a part the car can really drive: nothing in the way, and no tighter a
  // turn than a car can make (a turning circle of about MIN_R)
  const MIN_R = 13;
  function clear(seg, skip) {
    const ps = seg.poses;
    for (let i = 1; i < ps.length; i++) {
      if (i > (skip || 0) && freeBlocked(ps[i].x, ps[i].y, ps[i].th)) return false;
      let d = ps[i].th - ps[i - 1].th;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const ds = ps[i].s - ps[i - 1].s;
      if (ds > 0.01 && Math.abs(d) / ds > 1 / MIN_R) return false;
    }
    return true;
  }
  // Back to driver assist inside a tunnel: the nearest lane is the tunnel's own
  // (the ordinary search looks for road squares on the surface, and would steer
  // the car up through the hill to the street above). The car lines up with the
  // right-hand lane of the bore, the way it is facing, and drives on.
  function alignInTunnel() {
    const t = tunnelAt(free.x, free.y, ARM_W / 2 + 1);
    if (!t) return false;
    const fwd = (t.ew ? Math.cos(free.th) : Math.sin(free.th)) >= 0;          // towards the far (higher) end?
    const [lo, hi] = t.ends.slice().sort((p, q) => (t.ew ? p.c - q.c : p.r - q.r));
    const entry = fwd ? lo : hi, exit = fwd ? hi : lo, e = tunnelDir(grid[entry.r][entry.c]);
    const out = { r: entry.r + DV[e][0], c: entry.c + DV[e][1] };
    if (!inGrid(out.r, out.c)) return false;
    const verts = [vtx(out.r, out.c), vtx(entry.r, entry.c), vtx(exit.r, exit.c)];
    const sm = samplesFor(verts);
    // join the lane a little ahead, further if the car is well off it
    let best = 0, bd = Infinity;
    sm.forEach((q, i) => { const d = (q.x - free.x) ** 2 + (q.y - free.y) ** 2; if (d < bd) { bd = d; best = i; } });
    const lead = Math.max(14, Math.min(36, Math.sqrt(bd) * 1.6));
    const s = Math.min(sm[sm.length - 1].s - 1, sm[best].s + lead), q = sampleAt(sm, s);
    const seg = curveTo({ x: free.x, y: free.y, th: free.th }, { x: q.x, y: q.y, th: Math.atan2(q.hy, q.hx) }, 0.4);
    const facing = Math.cos(free.th) * q.hx + Math.sin(free.th) * q.hy > 0.3;
    if (!facing || !clear(seg, 0)) { finishAlign({ verts, s: sm[best].s, back: false }); return true; }   // already in line (or turned round): straight in
    align = { segs: [seg], seg: 0, at: 0, then: { verts, s } };
    if (car.trailer) car.trailer.H = hitchAt(free.x, free.y, free.th);
    input.left = input.right = false;
    renderMode(); renderSignals();
    return true;
  }
  function startAlign() {
    // Every way of getting there is tried — straight into the lane; backing
    // straight out a little first (out of a parking space, off a wall) and
    // then in; or backing into it in one curve, as you leave a parking space —
    // and the shortest wins, backing up counting a little extra.
    const all = laneOptions();
    const opts = all.filter(o => o.way > 0).slice(0, 16), backs = all.filter(o => o.way < 0).slice(0, 10);
    const start = { x: free.x, y: free.y, th: free.th };
    const cost = segs => segs.reduce((t, g) => t + g.len * (g.back ? 1.6 : 1), 0) + (segs.length - 1) * 20;
    let plan = null;
    // joining the road facing a dead end (or the map's edge) costs extra: out of a space the car faces the open road
    // (and a page's pilot may say which way it wants to go: pilot.alignCost(r, c, dir))
    const extra = o => {
      const [dr, dc] = DV[o.dir], open = inGrid(o.r + dr, o.c + dc) && isLane(grid[o.r + dr][o.c + dc]);
      let x = open ? 0 : 70;
      if (pilot.alignCost) { const v = pilot.alignCost(o.r, o.c, o.dir); if (v != null && isFinite(v)) x += v; }
      return x;
    };
    const consider = (segs, lane, o) => { const c = cost(segs) + (o ? extra(o) : 0); if (!plan || c < plan.cost) plan = { segs, lane, cost: c }; };
    for (const backUp of [0, 10, 18, 26, 34]) {
      const pre = backUp ? backStraight(start, backUp) : null;
      if (pre && !clear(pre, 2)) break;                        // can't even back up that far
      const from = pre ? pre.poses[pre.poses.length - 1] : start;
      for (const o of opts) {
        const lane = laneFor(o), seg = alignCurve(from, o, lane, 1);
        if (clear(seg, pre ? 0 : 4)) consider(pre ? [pre, seg] : [seg], lane, o);
      }
    }
    for (const o of backs) {
      const lane = laneFor(o), seg = alignCurve(start, o, lane, -1);
      if (clear(seg, 4)) consider([seg], lane, o);
    }
    if (!plan) {                                             // nowhere it can drive to: put it in the nearest lane straight away
      const o = laneOptions()[0];
      if (!o) return;
      const lane = laneFor(o);
      finishAlign({ verts: lane.verts, s: lane.s, back: false });
      return;
    }
    align = { segs: plan.segs, seg: 0, at: 0, then: { verts: plan.lane.verts, s: plan.lane.s } };
    if (car.trailer) car.trailer.H = hitchAt(free.x, free.y, free.th);
    input.left = input.right = false;
    renderMode(); renderSignals();
    $('modeNote').textContent = '🛟 Back to the lane…';
  }
  function alignStep(dt) {
    const seg = align.segs[align.seg], last = align.seg === align.segs.length - 1;
    const v = seg.back ? ALIGN_V_BACK : ALIGN_V;
    // speed up gently, and slow down at the end of each part (a stop between backing up and going)
    const left = seg.len - align.at, cur = (seg.back ? -1 : 1) * car.v;
    const sp = Math.max(5, Math.min(v, Math.max(0, cur) + 40 * dt, left * 2 + (last && !seg.back ? 10 : 5)));
    car.v = seg.back ? -sp : sp;
    align.at = Math.min(seg.len, align.at + sp * dt);
    const ps = seg.poses;
    let i = 1;
    while (i < ps.length - 1 && ps[i].s < align.at) i++;
    const a = ps[i - 1], b = ps[i], f = b.s > a.s ? (align.at - a.s) / (b.s - a.s) : 1;
    let dth = b.th - a.th;
    while (dth > Math.PI) dth -= 2 * Math.PI;
    while (dth < -Math.PI) dth += 2 * Math.PI;
    Object.assign(free, { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, th: a.th + dth * f });
    if (align.at < seg.len) return;
    if (!last) { align.seg++; align.at = 0; car.v = 0; return; }
    const t = align.then; t.back = seg.back; align = null;
    if (t.park) finishPark(t.park); else finishAlign(t);
  }
  function finishAlign(t) {
    car.verts = t.verts; car.sm = null; rebuild();
    car.s = t.s;
    car.v = t.back ? 0 : Math.max(0, car.v);
    car.signal = null; car.waiting = false;
    free.on = false;
    free.under = free.atMouth = false;
    parkMode = null;
    if (car.trailer) car.trailer.ease = 0.8;
    wayKey = '';
    renderMode(); renderSignals();
  }
  function renderMode() {
    const wk = walking() && free.on;
    ensurePad();
    if ($('dash').classList.contains('walking') !== wk) $('dash').classList.toggle('walking', wk);
    $('dash').classList.toggle('flying', flying() && free.on);                       // 🚁 ✈️ the aircraft's controls
    $('dash').classList.toggle('plane', isPlane() && free.on);
    labelControls();
    const top = document.querySelector('#drivePanel .drive-top b'), hint = document.querySelector('#drivePanel .drive-hint');
    if (top) { if (!top.dataset.car) top.dataset.car = top.textContent; top.textContent = wk ? '🚶 Walking' : top.dataset.car; }
    const stopB = document.getElementById('driveStopBtn');
    if (stopB) { if (!stopB.dataset.car) stopB.dataset.car = stopB.textContent; stopB.textContent = wk ? '✕ Stop walking' : stopB.dataset.car; }
    if (hint) { if (!hint.dataset.car) hint.dataset.car = hint.textContent; hint.textContent = isPlane() && free.on ? '✈️ ↑ ↓ ← → / WASD or the pad: the yoke (↓ pull: nose up · ↑ push: nose down · ← → roll) · Z more throttle, X less · Q ↶ E ↷: the rudder pedals · M my way · V north up / plane up · O options' : flying() && free.on ? '🚁 ↑ ↓ ← → / WASD or the pad: the cyclic (fly that way) · Z up, X down: the collective · Q ↶ E ↷: the pedals (turn) · C 🛬 auto-land · M my way · V north up / heli up · O options' : wk ? '↑ ↓ ← → / WASD walk (two at once: diagonally) · drag from the pad to walk any way · hold Shift to run · Space jump · C crouch · Z lie down · O options · Esc stop' : hint.dataset.car; }
    if (wk) {
      setRun(walk.run);
      $('modePill').title = 'On foot';
      $('modeNote').textContent = '';
      $('keysNote').textContent = 'Keyboard: ↑ ↓ ← → or W A S D walk (hold two for a diagonal) · hold Shift to run · Space jump (a hop, a leap, a roll when crouching) · C crouch · Z lie down · O options · Esc stop';
      renderPad();
      return;
    }
    const freeUi = free.on && !parkMode;                      // (parking with driver assist is still driver assist)
    document.querySelectorAll('#modeSeg button').forEach(b => b.setAttribute('aria-checked', String((b.dataset.mode === 'free') === freeUi)));
    $('modeNote').textContent = parkMode === 'in' ? '🅿️ Parking…' : parkMode === 'parked' ? '🅿️ Parked. Press ↩️ Back out or ⏪ Reverse to drive on.' : align ? '🛟 Back to the lane…' : free.on
      ? 'You steer. ⬅️ ➡️: hold longer to turn more.'
      : 'The car keeps to its lane. ⬅️ ➡️ turn at the next corner.';
    $('dash').classList.toggle('train', isTrain() && free.on);
    if (isTrain() && free.on) {
      $('modePill').innerHTML = '🚆<span class="pill-word"> On the rails</span>'; $('modePill').title = 'The train: the lever (W S), the points (A D), the brakes (Space)'; $('modeNote').textContent = '';
      if (hint) hint.textContent = '🚆 W the lever forward, S back (it stays where it is put) · A D the points ahead: left · straight on · right · Space or X brakes · M its way · V north up / train up · O options';
      renderTrainDash(); return;
    }
    if (flying() && free.on) {                                  // 🔰 ⇄ ⭐ for the aircraft
      $('modePill').innerHTML = expert() ? '⭐<span class="pill-word"> Expert</span>' : '🔰<span class="pill-word"> Assisted</span>';
      $('modePill').title = (expert() ? 'Expert: the full flight model' : 'Assisted: it holds itself steady') + ' · press to switch (F)';
      $('modeNote').textContent = ''; return;
    }
    $('modePill').innerHTML = align ? '🛟<span class="pill-word"> Back to the lane…</span>' : freeUi ? '🎮<span class="pill-word"> Free driving</span>' : '🛟<span class="pill-word"> Driver assist</span>';
    $('modePill').title = (freeUi ? 'Free driving' : 'Driver assist') + ' · press to switch (F)';
    $('dash').classList.toggle('free', freeUi);
    document.querySelectorAll('.free-only').forEach(el => el.classList.toggle('off', !freeUi));
    renderPark();
    $('sigL').setAttribute('aria-label', freeUi ? 'Steer left (hold)' : 'Turn left at the next corner');
    $('sigR').setAttribute('aria-label', freeUi ? 'Steer right (hold)' : 'Turn right at the next corner');
    $('sigL').title = freeUi ? 'Steer left — hold longer to turn more (←)' : 'Turn left (←)';
    $('sigR').title = freeUi ? 'Steer right — hold longer to turn more (→)' : 'Turn right (→)';
    $('keysNote').textContent = freeUi
      ? 'Keyboard: ↑ gas · ↓ / S brake, hold to reverse · ← → steer (hold longer to turn more) · F assist · M my way · O options'
      : 'Keyboard: ↑ gas · ↓ / S brake, hold to reverse · ← → turn · U U-turn · P park / back out · N another place · F free driving · M my way · O options';
  }
  document.querySelectorAll('#modeSeg button').forEach(b => b.addEventListener('click', () => setFreeMode(b.dataset.mode === 'free')));

  function carPose() {
    if (free.on) return { x: free.x, y: free.y, hx: Math.cos(free.th), hy: Math.sin(free.th) };
    return sampleAt(car.sm, car.s);
  }
  function carCell() {
    if (free.on) return { r: Math.floor(free.y / CELL), c: Math.floor(free.x / CELL) };
    const p = sampleAt(car.sm, car.s);
    const x = p.x + p.hy * CAR_LANE, y = p.y - p.hx * CAR_LANE;      // back to the middle of the road
    return { r: Math.floor(y / CELL), c: Math.floor(x / CELL) };
  }

  /* Arriving: the car has to PARK at the place —
     · with driver assist, with 🅿️ Park at (it parks itself: finishPark), or
     · in free driving, parked by hand in one of its spaces (its square), or —
       a bus or a semi, which don't fit in a space — pulled in at the curb beside it. */
  function checkArrival() {
    if (S.leg >= S.city.stops.length || car.arrivedLeg === S.leg) return;
    const to = S.city.stops[S.leg];
    if (parkMode === 'parked') { if (car.parkedAt && car.parkedAt.place === to) arrive(to); return; }
    if (!free.on || parkMode || align || car.still < 0.4) return;
    const here = carCell();
    const inLot = inGrid(here.r, here.c) && isLot(grid[here.r][here.c]) && Math.abs(here.r - to.r) + Math.abs(here.c - to.c) === 1;   // in its parking lot
    if ((here.r === to.r && here.c === to.c) || inLot || atCurbBeside(to)) arrive(to);
  }
  function arrive(to) {
    car.arrivedLeg = S.leg;
    toast('📍 ' + (to.home ? 'You are home!' : 'You parked at ' + the(to) + '!'));
    setLeg(S.leg + 1);
  }
  // a big vehicle stopped at the curb of the road square beside place `to`, facing along it
  function atCurbBeside(to) {
    const p = carPose(), here = carCell();
    if (Math.abs(here.r - to.r) + Math.abs(here.c - to.c) !== 1) return false;
    const nx = to.c - here.c, ny = to.r - here.r;                       // from the road towards the place
    const toRoad = nx > 0 ? 'W' : nx < 0 ? 'E' : ny > 0 ? 'N' : 'S';      // the place's side facing this road
    const hasLot = DIRS4.some(d2 => inGrid(to.r + DV[d2][0], to.c + DV[d2][1]) && isLot(grid[to.r + DV[d2][0]][to.c + DV[d2][1]]));
    if (!VEHICLES[opts.vehicle].big && (HouseCity.parkingSides(to.r, to.c)[toRoad] || hasLot)) return false;   // it has spaces (or a lot): park there
    if (Math.abs(p.hx * nx + p.hy * ny) > 0.35) return false;            // not along the road
    const edge = (nx ? (here.c + (nx > 0 ? 1 : 0)) * CELL : (here.r + (ny > 0 ? 1 : 0)) * CELL);
    const d = Math.abs((nx ? p.x : p.y) - edge);
    return d < CELL / 2 - ARM_W / 2 + car.W / 2 + 4;
  }

  /* ═══════ 🅿️ PARKING (driver assist) ═══════
     The 🅿️ button names the nearest place by the road, and which side it is
     on: "Park at: 🏥 Hospital on the left". Pressed, the car picks a free
     parking space in front of it (one the city's own cars then leave alone),
     and drives itself in, nose first. A bus or a semi pulls in at the curb
     instead (only on the right: it doesn't cross the road). Once parked the
     button says ↩️ Back out: the car backs out and joins the lane again. */
  let parkMode = null;                 // null · 'in' (driving into the space) · 'parked'
  let parkTarget = null, parkTick = 0, parkLabel = '';
  const capital1 = s => s.charAt(0).toUpperCase() + s.slice(1);
  function namedPlaceAt(r, c) {
    const all = S.city.places.concat([S.city.home]).filter(Boolean);
    return all.find(p => p.r === r && p.c === c) || null;
  }
  // the named places beside the road the car is on (or the next squares of it), nearest first
  function findParkTargets() {
    if (!car.sm || free.on || align) return [];
    const p = sampleAt(car.sm, car.s), big = !!VEHICLES[opts.vehicle].big;
    let i = 0;
    car.sm.vertexS.forEach((vs, k) => { if (vs <= car.s + CELL / 2) i = k; });
    const here = carCell(), cells = [here];
    for (let k = i + 1; k < car.verts.length && cells.length < 3; k++) {
      const v = car.verts[k];
      if (v.cell && !cells.some(q => q.r === v.r && q.c === v.c)) cells.push({ r: v.r, c: v.c });
    }
    const found = [];
    cells.forEach(R => {
      if (!inGrid(R.r, R.c) || !isLane(grid[R.r][R.c])) return;
      const rc = grid[R.r][R.c];
      if (rc.kind === 'highway' || isOverpassCell(rc) || tunnelDir(rc) || rc.special === 'roundabout') return;      // no parking off the highway, a roundabout or a tunnel mouth
      DIRS4.forEach(d => {
        const nr = R.r + DV[d][0], nc = R.c + DV[d][1];
        if (!inGrid(nr, nc)) return;
        // the place itself beside the road — or a parking lot beside the road, for the big places next to it
        const cands = [];
        const pl = namedPlaceAt(nr, nc);
        if (pl) cands.push({ pl, lot: null });
        if (isLot(grid[nr][nc])) DIRS4.forEach(d2 => {
          const p2 = namedPlaceAt(nr + DV[d2][0], nc + DV[d2][1]);
          if (p2) cands.push({ pl: p2, lot: [nr, nc] });                  // (any place next to a lot parks there)
        });
        cands.forEach(({ pl, lot }) => {
          const at = { x: nc * CELL + CELL / 2, y: nr * CELL + CELL / 2 };     // the square to drive into
          const dx = at.x - p.x, dy = at.y - p.y, along = dx * p.hx + dy * p.hy, across = p.hx * dy - p.hy * dx;
          const side = Math.abs(across) < CELL * 0.4 && along > 0 ? 'ahead' : across > 0 ? 'right' : 'left';
          let spots = [];
          if (lot) { if (!big) spots = HouseCity.freeStalls(pl.r, pl.c).filter(st => st.host.lot && st.host.r === lot[0] && st.host.c === lot[1]); }
          else {
            // a space in front of it — or, for a bus or a semi, or a place with no
            // spaces (a park), the curb on the right. (A big place's car park is its lot.)
            const hasLot = DIRS4.some(d2 => inGrid(pl.r + DV[d2][0], pl.c + DV[d2][1]) && isLot(grid[pl.r + DV[d2][0]][pl.c + DV[d2][1]]));
            if (!big && hasLot) return;
            spots = big ? [] : HouseCity.freeStalls(pl.r, pl.c).filter(st => !st.host.lot && st.road[0] === R.r && st.road[1] === R.c);
            // (all its spaces taken: the curb will do)
            if (!spots.length && side === 'right') spots = [curbSpot(R, d)].filter(Boolean);
          }
          if (!spots.length) return;
          const score = Math.hypot(dx, dy) + Math.max(0, -along) * 2;     // (places already behind the car count as further away)
          const prev = found.find(f => f.place === pl);
          if (!prev) found.push({ place: pl, side, spots, score, big });
          else if (score < prev.score) Object.assign(prev, { side, spots, score });
        });
      });
    });
    return found.sort((a, b) => a.score - b.score);
  }
  // the place the button parks at: the nearest, or the one chosen with ⇄
  let parkList = [], parkPick = null;
  function findParkTarget() {
    parkList = findParkTargets();
    if (!parkList.length) return null;
    return parkList.find(t => t.place === parkPick) || parkList[0];
  }
  function nextParkTarget() {
    if (parkList.length < 2) return;
    const i = parkList.indexOf(parkTarget);
    parkTarget = parkList[(i + 1) % parkList.length];
    parkPick = parkTarget.place;
    renderPark();
  }
  // a bus or a semi: at the curb of road square R, beside the place (direction d from R), facing the way the car goes
  function curbSpot(R, d) {
    const p = sampleAt(car.sm, car.s);
    const nx = DV[d][1], ny = DV[d][0];                                  // towards the place
    const hx = ny, hy = -nx;                                             // the road's way with the place on the right
    if (hx * p.hx + hy * p.hy < 0.5) return null;
    const off = ARM_W / 2 - car.W / 2 - 0.8, ahead = CELL / 2 - car.L / 2 - 2;
    const cx = R.c * CELL + CELL / 2, cy = R.r * CELL + CELL / 2;
    return { curb: true, T: { x: cx + nx * off + hx * ahead, y: cy + ny * off + hy * ahead, th: Math.atan2(hy, hx) } };
  }
  // where the car ends up in a space: nose in, its front just short of the place's wall
  function spaceTarget(st) {
    if (st.curb) return st.T;
    const STALL_IN = 8.5, depth = Math.min(STALL_IN, 15 - car.L / 2);
    return { x: st.S.x + st.nose.x * (depth - STALL_IN), y: st.S.y + st.nose.y * (depth - STALL_IN), th: Math.atan2(st.nose.y, st.nose.x) };
  }
  // the lane as poses, from s0 to s1 (backwards if s1 < s0: the car backs up, still facing forwards)
  function lanePoses(s0, s1) {
    const poses = [], dir = Math.sign(s1 - s0), n = Math.max(2, Math.ceil(Math.abs(s1 - s0) / 2));
    for (let k = 0; k <= n; k++) {
      const q = sampleAt(car.sm, s0 + (s1 - s0) * k / n);
      poses.push({ x: q.x, y: q.y, th: Math.atan2(q.hy, q.hx), s: Math.abs(s1 - s0) * k / n });
    }
    return { poses, len: Math.abs(s1 - s0), back: dir < 0 };
  }
  // a smooth curve between two poses, forwards
  function curveTo(A, T, kf) {
    const d = Math.hypot(T.x - A.x, T.y - A.y), k = Math.max(6, d * kf);
    const P0 = A, P1 = { x: A.x + Math.cos(A.th) * k, y: A.y + Math.sin(A.th) * k };
    const P2 = { x: T.x - Math.cos(T.th) * k, y: T.y - Math.sin(T.th) * k }, P3 = T;
    const poses = [];
    let len = 0, prev = null;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, u = 1 - t;
      const x = u * u * u * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * P3.x;
      const y = u * u * u * P0.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * P3.y;
      const dx = 3 * u * u * (P1.x - P0.x) + 6 * u * t * (P2.x - P1.x) + 3 * t * t * (P3.x - P2.x);
      const dy = 3 * u * u * (P1.y - P0.y) + 6 * u * t * (P2.y - P1.y) + 3 * t * t * (P3.y - P2.y);
      const th = (!dx && !dy) ? (i ? poses[i - 1].th : A.th) : Math.atan2(dy, dx);
      if (prev) len += Math.hypot(x - prev.x, y - prev.y);
      poses.push({ x, y, th, s: len });
      prev = { x, y };
    }
    return { poses, len, back: false };
  }
  // the best way in: along the lane a little (or back a little) first, then a curve into the space
  function planPark(target) {
    const total = car.sm[car.sm.length - 1].s, minS = (car.trailer ? SEMI.rear : car.L / 2) + 2;
    const pre = [];
    for (let lead = 0; lead <= 72; lead += 6) if (car.s + lead < total - 1) pre.push(lead);
    for (let back = 8; back <= 32; back += 8) if (car.s - back > minS) pre.push(-back);
    let plan = null;
    target.spots.forEach(st => {
      const T = spaceTarget(st);
      pre.forEach(lead => {
        const first = lead ? lanePoses(car.s, car.s + lead) : null;
        const A = first ? first.poses[first.poses.length - 1] : (q => ({ x: q.x, y: q.y, th: Math.atan2(q.hy, q.hx) }))(sampleAt(car.sm, car.s));
        [0.3, 0.42, 0.55].forEach(kf => {
          const seg = curveTo(A, T, kf);
          if (!clear(seg, 0)) return;
          const segs = first ? [first, seg] : [seg];
          const cost = segs.reduce((t, g) => t + g.len * (g.back ? 1.8 : 1), 0) + (segs.length - 1) * 12;
          if (!plan || cost < plan.cost) plan = { segs, cost, st, T };
        });
      });
    });
    return plan;
  }
  function parkNow() {
    if (parkMode === 'parked') { backOut(); return; }
    if (parkMode || align || free.on || !car.sm) return;
    const target = parkTarget || findParkTarget();
    if (!target) { toast('🅿️ There is no place to park here.'); return; }
    parkPick = null;
    const plan = planPark(target);
    if (!plan || (!plan.st.curb && !HouseCity.holdStall(plan.st, PLAYER_OBS))) { toast('🅿️ Sorry, you can’t park there from here. Try again a little before it.'); return; }
    const q = sampleAt(car.sm, car.s);
    Object.assign(free, { x: q.x, y: q.y, th: Math.atan2(q.hy, q.hx), steer: 0 });
    free.on = true; parkMode = 'in';
    car.signal = null; car.waiting = false;
    car.v = Math.max(0, car.v);
    align = { segs: plan.segs, seg: 0, at: 0, then: { park: { place: target.place, st: plan.st, T: plan.T } } };
    if (car.trailer) { car.trailer.H = hitchAt(free.x, free.y, free.th); car.trailer.phi = car.trailer.pose ? car.trailer.pose.th : free.th; }
    renderMode(); renderSignals();
  }
  function finishPark(pk) {
    // a parking lot serves every place next to it: parked in one, the car is at the place it's going to
    // (if that is one of them), whichever place's button sent it in
    if (pk.st && pk.st.host && pk.st.host.lot) {
      const lr = pk.st.host.r, lc = pk.st.host.c;
      const near = DIRS4.map(d => namedPlaceAt(lr + DV[d][0], lc + DV[d][1])).filter(Boolean);
      const want = (pilot.lotPlace && pilot.lotPlace()) || S.city.stops[S.leg];
      const hit = want && near.find(p => p.r === want.r && p.c === want.c);
      if (hit) pk = Object.assign({}, pk, { place: hit });
    }
    Object.assign(free, { x: pk.T.x, y: pk.T.y, th: pk.T.th });
    car.v = 0; car.still = 0;
    parkMode = 'parked'; car.parkedAt = pk;
    renderMode();
    const to = S.city.stops[S.leg];
    if (!S.city.stops.length) toast('🅿️ You parked at ' + the(pk.place) + '.');
    else if (!to || pk.place !== to) toast('🅿️ You parked at ' + the(pk.place) + '. Is this the right place?');
    // (the right place: checkArrival() sees it on the next frame)
  }
  function parkedStep() {
    car.v = 0;
    if (input.brake) { backOut(); return; }                    // ⏪ Reverse backs out of the space too
    if (input.gas && performance.now() - parkHintAt > 3000) { parkHintAt = performance.now(); toast('↩️ Press Back out or ⏪ Reverse to drive on.'); }
  }
  let parkHintAt = 0;
  function leaveSpace() {
    if (car.parkedAt && car.parkedAt.st && !car.parkedAt.st.curb) HouseCity.releaseStall(car.parkedAt.st, PLAYER_OBS);
    car.parkedAt = null;
  }
  function backOut() {
    if (parkMode !== 'parked') return;
    // the lot the car leaves: no turning straight back into it (until the car is past it)
    const st = car.parkedAt && car.parkedAt.st;
    car.fromLot = st && st.host && st.host.lot ? { r: st.host.r, c: st.host.c } : null;
    leaveSpace();
    parkMode = 'out';
    startAlign();                                             // back out and into the lane, as when leaving free driving
    if (!align) parkMode = null;
    renderMode();
  }
  function unpark() {
    if (window.HouseCity && HouseCity.releaseStall) leaveSpace();
    parkMode = null; car.parkedAt = null;
  }
  /* 🅿️ the places to park at, as a column of buttons between the wheel and the pedals:
     one per place by the road ahead (nearest first, ⬅️ ➡️ ⬆️ which side). The one P parks
     at (⇄ / N picks another) is outlined. Parking, parked and backing out: one button. */
  let parkStack = null, parkStackKey = '';
  function ensureParkStack() {
    if (parkStack && parkStack.isConnected) return parkStack;
    const dash = document.getElementById('dash'), btn = document.getElementById('parkBtn');
    if (!dash || !btn) return null;
    if (!document.getElementById('parkStackStyle')) {
      const st = document.createElement('style');
      st.id = 'parkStackStyle';
      st.textContent =
        '#dash.dash{ grid-template-columns:auto minmax(0, auto) auto; grid-template-areas:"steer park pedals" "extra extra extra" "ask ask ask"; }' +
        '#parkStack{ grid-area:park; display:flex; flex-direction:column; gap:4px; align-items:stretch; justify-content:center; max-width:190px; min-width:0; }' +
        '#parkStack:empty, #parkStack:not(:has(button:not([hidden]))){ display:none; }' +
        '#parkStack button{ font-size:.75rem; font-weight:700; padding:4px 8px; line-height:1.2; text-align:left; white-space:normal; color:#fff; border-radius:8px;' +
        ' background:#1c5d99; border:1px solid #4dabf7; }' +
        '#parkStack button.picked{ box-shadow:0 0 0 2px #ffd43b; }' +
        '#parkStack button.parked{ background:#2b8a3e; border-color:#8ce99a; }' +
        '#parkStack button:disabled{ opacity:.6; }' +
        '.drive-frame.side{ grid-template-areas:"steer screen pedals" "extra screen pedals" "park screen pedals"; grid-template-rows:1fr auto auto; }' +
        '.drive-frame.side #parkStack{ align-self:start; }' +
        '@media (max-width:480px){ #dash.dash{ grid-template-columns:auto auto; grid-template-areas:"steer pedals" "park park" "extra extra" "ask ask"; }' +
        ' #parkStack{ flex-direction:row; flex-wrap:wrap; justify-content:center; max-width:none; } }';
      document.head.appendChild(st);
    }
    parkStack = document.createElement('div');
    parkStack.id = 'parkStack';
    parkStack.setAttribute('role', 'group');
    parkStack.setAttribute('aria-label', 'Park at');
    const pedals = dash.querySelector('.pedals');
    dash.insertBefore(parkStack, pedals || null);
    parkStack.appendChild(btn);
    return parkStack;
  }
  function renderPark(force) {
    const btn = $('parkBtn');
    if (!btn) return;
    const stack = ensureParkStack();
    let label = '', dis = false, show = true, list = false;
    if (parkMode === 'parked') label = '↩️ Back out';
    else if (parkMode === 'in') { label = '🅿️ Parking…'; dis = true; }
    else if (parkMode === 'out' || align) { label = '↩️ Backing out…'; dis = true; show = parkMode === 'out'; }
    else if (free.on) show = false;
    else if (parkList.length) { list = true; show = false; }
    else show = false;                                          // nowhere to park here: nothing to show
    btn.hidden = !show;
    $('parkNextBtn').hidden = true;
    if (show) {
      if (label !== parkLabel || force) { btn.textContent = label; parkLabel = label; }
      btn.disabled = dis;
      btn.classList.toggle('parked', parkMode === 'parked');
    }
    if (!stack) return;
    const side = t => t.side === 'ahead' ? '⬆️' : t.side === 'left' ? '⬅️' : '➡️';
    const items = list ? parkList : [];
    const key = items.map(t => t.place.sym + t.place.name + t.side + (t === parkTarget ? '*' : '')).join('|');
    if (key === parkStackKey && !force) return;
    parkStackKey = key;
    stack.querySelectorAll('.park-pick').forEach(b => b.remove());
    items.forEach((t, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'park-pick' + (t === parkTarget ? ' picked' : '');
      b.textContent = '🅿️ ' + t.place.sym + ' ' + capital1(t.place.name) + ' ' + side(t);
      b.title = 'Park at ' + the(t.place) + (t.side === 'ahead' ? ', ahead' : ', on the ' + t.side) + (i === 0 ? ' (P)' : '');
      b.addEventListener('click', () => { parkTarget = t; parkPick = t.place; parkNow(); });
      stack.appendChild(b);
    });
  }
  // every few frames: which place would the button park at now?
  function updateParkTarget(dt) {
    parkTick -= dt;
    if (parkTick > 0) return;
    parkTick = 0.15;
    parkTarget = (!parkMode && !free.on && !align) ? findParkTarget() : null;
    if (!parkTarget) { parkPick = null; parkList = []; }
    renderPark();
  }


  /* ═══════ 🧭 the view while driving ═══════
     North up (the map stays still, the car turns) or car up (the car stays pointing up the
     screen and the map turns round it), and, if chosen, a little zoom out the faster the car
     goes. The map turns in a box round the engine's camera (#mapRotor): it is drawn bigger
     (zoomed out by ROT_K) and scaled back up, so the turned square still fills the frame.
     The places' pictures turn back the other way, so they stay upright. */
  let ROT_K = Math.SQRT2 + 0.01; const SPEED_ZOOM = 0.45;
  // full screen: the controls over the map push the car up by half their height (--drive-lift, set by the page),
  // so it sits in the middle of the map you can see
  function driveLift() {
    if (hud.panel) return hud.lift;                          // (the playgrounds' floating dashboard: hudFrame)
    if (!document.body.classList.contains('map-full')) return 0;
    const v = parseFloat(document.documentElement.style.getPropertyValue('--drive-lift'));
    return isFinite(v) ? v : 0;
  }
  /* 🎮 the floating dashboard (#drivePanel.drive-panel, the playgrounds) out of the way of the map.
     · It is a HUD (.hud), on a phone, a tablet or a computer: the controls in the screen's bottom
       corners (left: the wheel, the collective and pedals, the train's lever; right: the pedals, the cyclic or the walker's
       pad, the train's points and brakes), a slim bar at the top, and nothing across the middle.
     · Either way the map's camera looks a little off centre (--drive-lift, driveLift), so that what you drive is in the
       middle of the part of the map you can see: not under the controls, nor off the bottom of the screen.
     · The map's own buttons (zoom, turn, 2D …) stay: the controls on the left move over beside them where they would meet.
     · A control the car goes under turns see-through. */
  const hud = { panel: null, lift: 0, t: 0, mq: null, scrolled: false };
  function hudOn() { return !!(hud.mq && hud.mq.matches); }
  function hudSetup() {
    const panel = document.querySelector('.drive-panel#drivePanel');
    if (!panel || !document.getElementById('dash')) return;
    hud.panel = panel;
    hud.mq = window.matchMedia('all');      // (everywhere now: a phone, a tablet or a computer)
    const apply = () => { panel.classList.toggle('hud', hudOn()); document.body.classList.toggle('drive-hud', hudOn()); };
    if (hud.mq.addEventListener) hud.mq.addEventListener('change', apply); else hud.mq.addListener(apply);
    apply();
    if (document.getElementById('hudStyle')) return;
    const st = document.createElement('style'); st.id = 'hudStyle';
    const H = '.drive-panel.hud', E = 'calc(8px + env(safe-area-inset-bottom, 0px))', L = 'var(--hud-lb, calc(8px + env(safe-area-inset-left, 0px)))', LT = 'var(--hud-lt, calc(8px + env(safe-area-inset-left, 0px)))', R = 'calc(8px + env(safe-area-inset-right, 0px))';
    st.textContent = [
      H + '{ left:0 !important; right:0; top:0; bottom:0 !important; width:auto !important; max-height:none !important; overflow:visible !important; transform:none !important; pointer-events:none; background:none; opacity:1 !important; z-index:1100 !important; }',
      H + ' > *, ' + H + ' #dash > *{ pointer-events:auto; }',
      H + ' .drive-top{ position:fixed; top:calc(6px + env(safe-area-inset-top, 0px)); left:' + LT + '; width:max-content; max-width:calc(100vw - 150px); border-radius:14px; padding:3px 6px 3px 12px; gap:8px; flex-wrap:nowrap; background:rgba(35,38,45,.86); }',
      H + ' .drive-top .drive-hint{ max-width:min(560px, calc(100vw - 340px)); font-size:.72rem; line-height:1.25; }',
      '@media (pointer: coarse), (max-width: 760px){ ' + H + ' .drive-top .drive-hint{ display:none; } }', H + ' .drive-top .action-btn{ padding:3px 10px; font-size:.8rem; }',
      // the controls: one row, in the middle at the bottom, the stick (the wheel, the cyclic, the pad, the points) in the
      // middle and its pedals either side, all on the bottom line; scaled down to fit (--hud-k, hudFrame)
      H + ' #dash{ display:flex !important; position:fixed; left:0; right:0; margin-inline:auto !important; bottom:' + E + '; transform:none !important; width:max-content; align-items:flex-end; justify-content:center; gap:8px; background:none !important; padding:0 !important; pointer-events:none; grid-template-columns:none !important; grid-template-areas:none !important; }',
      H + ' #dash > *{ position:relative; margin:0 !important; grid-area:auto !important; }',
      H + ' #dash > :not(.steer-extra):not(.ask-note), ' + H + ' #dash .pedals > *{ zoom:var(--hud-k, 1); }',
      H + ' #dash .steer-extra{ position:fixed; transform:none; top:calc(42px + env(safe-area-inset-top, 0px)); left:' + LT + '; width:max-content; max-width:calc(100vw - 150px); justify-content:flex-start; flex-wrap:wrap; background:rgba(35,38,45,.7); border-radius:999px; padding:3px 6px; }',
      H + ' #dash .ask-note{ position:absolute; bottom:100%; left:50%; transform:translateX(-50%); width:max-content; max-width:60vw; text-shadow:0 1px 3px #000; pointer-events:none; margin-bottom:6px !important; }',
      H + ' #dash .pedals{ display:contents !important; }',
      H + ' #dash.walking .pedals > *, ' + H + ' #dash.flying .pedals > *, ' + H + ' #dash.train .pedals > *{ display:none !important; }',
      H + ' #dash > *{ align-self:flex-end !important; }',
      H + ' #dash #brakeBtn, ' + H + ' #dash #heliYawLBtn, ' + H + ' #dash .train-lever, ' + H + ' #dash .stance-ctl{ order:1; }',
      H + ' #dash .steer, ' + H + ' #dash .dpad, ' + H + ' #dash .train-stick{ order:2; }',
      H + ' #dash #gasBtn, ' + H + ' #dash #heliYawRBtn, ' + H + ' #dash .train-brake, ' + H + ' #dash .jump-btn{ order:3; }',
      H + ' #dash .heli-col{ order:0; }',
      H + ' #dash .steer, ' + H + ' #dash .train-stick, ' + H + ' #dash .train-lever, ' + H + ' #dash .stance-ctl{ background:rgba(43,47,55,.82); border-radius:18px; padding:6px; }',
      H + ' #dash .heli-col{ background:rgba(43,47,55,.6); border-radius:16px; padding:4px; }',
      H + ' .car-drawer{ position:fixed; left:50%; top:50%; transform:translate(-50%, -50%); width:min(420px, calc(100vw - 24px)); max-height:calc(100vh - 110px); overflow-y:auto; margin:0 !important; z-index:5; }',
      // see-through, one control at a time (the whole panel never fades)
      '.drive-panel .hud-see{ opacity:.3 !important; transition:opacity .25s ease; } .drive-panel .hud-see:hover, .drive-panel .hud-see:focus-within{ opacity:.85 !important; }',
      H + '.drive-see-through{ opacity:1 !important; }'
    ].join('\n');
    document.head.appendChild(st);
  }
  function hudMap() {
    const c3 = document.getElementById('city3d');
    if (HouseCity.view3d && c3 && c3.offsetParent !== null) return c3;
    const sv = document.getElementById('mapSvg'); return sv && (sv.closest('.map-wrap') || sv);
  }
  function hudCarRect() {
    const v3 = window.HouseCityThree && HouseCityThree.view;
    if (HouseCity.view3d && v3 && v3.carRect) return v3.carRect();
    const layer = car.layer; if (!layer) return null; let r = null;
    [...layer.children].forEach(c => { if (c.classList.contains('way-guides') || c.classList.contains('way-ask')) return; const b = c.getBoundingClientRect(); if (!b.width && !b.height) return;
      r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; });
    return r;
  }
  // the left-hand controls (at the top, at the bottom) beside the map's buttons, where they would meet them
  function hudBeside() {
    const root = document.documentElement.style, tools = [...document.querySelectorAll('.map-tools')].find(e => e.offsetParent !== null);
    const t = tools && tools.getBoundingClientRect(), dash = document.getElementById('dash');
    const groups = { '--hud-lt': [hud.panel.querySelector('.drive-top'), dash.querySelector('.steer-extra')] };
    for (const v in groups) {
      let top = 1e9, bottom = -1e9;
      groups[v].forEach(e => { if (!e) return; const b = e.getBoundingClientRect(); if (!b.width || !b.height) return; top = Math.min(top, b.top); bottom = Math.max(bottom, b.bottom); });
      const meet = t && t.width && top < bottom && t.top < bottom + 4 && t.bottom > top - 4 && t.left < 120;
      const want = meet ? Math.round(t.right + 6) + 'px' : '';
      if (root.getPropertyValue(v) !== want) { if (want) root.setProperty(v, want); else root.removeProperty(v); }
    }
  }
  function hudFrame() {
    if (!hud.panel) return;
    if (hud.panel.hidden || S.screen !== 'game') { hud.lift = 0; hud.scrolled = false; document.documentElement.style.removeProperty('--hud-lt'); document.documentElement.style.removeProperty('--hud-lb'); document.documentElement.style.removeProperty('--hud-k'); hud.panel.querySelectorAll('.hud-see').forEach(e => e.classList.remove('hud-see')); return; }
    const now = performance.now(); if (now - hud.t < 150) return; hud.t = now;
    const map = hudMap(); if (!map) { hud.lift = 0; return; }
    const isHud = hud.panel.classList.contains('hud'), m = map.getBoundingClientRect();
    if (isHud) hudBeside();
    // a phone: once, bring the map's top to the top of the screen, for the most map above the controls
    if (isHud && !hud.scrolled) { hud.scrolled = true; setTimeout(() => { const b = map.getBoundingClientRect(); if (Math.abs(b.top) > 4) window.scrollBy({ top: b.top - 4, behavior: 'smooth' }); }, 450); }
    const dash = document.getElementById('dash'), ped = dash.querySelector('.pedals');
    if (isHud) {                                                  // (the row: no wider than the screen, nor over 3/5 of its height)
      const k0 = +getComputedStyle(document.documentElement).getPropertyValue('--hud-k') || 1, b = dash.getBoundingClientRect();
      if (b.width && b.height) {
        const k = Math.max(0.55, Math.min(1, (innerWidth - 16) / (b.width / k0), innerHeight * 0.6 / (b.height / k0)));
        const q = Math.round(k * 50) / 50; if (Math.abs(q - k0) > 0.019) { if (q >= 1) document.documentElement.style.removeProperty('--hud-k'); else document.documentElement.style.setProperty('--hud-k', q); }
      }
    }
    const ctl = isHud ? [hud.panel.querySelector('.drive-top'), ...[...dash.children].filter(e => e !== ped), ...(ped ? ped.children : [])] : [hud.panel];
    let top = Math.max(m.top, 0), bottom = Math.min(m.bottom, innerHeight);
    const mid = (m.left + m.right) / 2, band = (m.right - m.left) * 0.17, c = hudCarRect(), pad = 8;
    ctl.forEach(e => {
      if (!e || e.hidden) return; const b = e.getBoundingClientRect(); if (!b.width || !b.height || getComputedStyle(e).display === 'none') return;
      if (b.right < mid - band || b.left > mid + band || b.bottom < top || b.top > bottom) return;      // (not across the middle of the map)
      if (b.top + b.height / 2 > (top + bottom) / 2) bottom = Math.min(bottom, b.top); else top = Math.max(top, b.bottom);
    });
    if (bottom - top < 80) { const k = (top + bottom) / 2; top = k - 40; bottom = k + 40; }
    hud.lift = Math.round(2 * ((m.top + m.bottom) / 2 - (top + bottom) / 2));
    (isHud ? ctl : [...dash.children]).forEach(e => {
      if (!e || !e.classList) return; const b = e.getBoundingClientRect();
      e.classList.toggle('hud-see', !!c && isHud && b.width > 0 && c.right > b.left - pad && c.left < b.right + pad && c.bottom > b.top - pad && c.top < b.bottom + pad);
    });
  }
  // the map's size on the page, kept up to date by a ResizeObserver: reading it every frame
  // (clientWidth) made the browser lay the page out again in the middle of each frame
  const mapSize = { el: null, w: 0, h: 0, ro: null };
  function mapBox() {
    const el = document.getElementById('mapSvg');
    if (el !== mapSize.el) {
      if (mapSize.ro) mapSize.ro.disconnect();
      mapSize.el = el; mapSize.ro = null;
      if (el && window.ResizeObserver) {
        mapSize.ro = new ResizeObserver(() => { mapSize.w = el.clientWidth; mapSize.h = el.clientHeight; });
        mapSize.ro.observe(el);
      }
      mapSize.w = el ? el.clientWidth : 0; mapSize.h = el ? el.clientHeight : 0;
    } else if (!mapSize.ro && el) { mapSize.w = el.clientWidth; mapSize.h = el.clientHeight; }
    return mapSize;
  }
  function viewPx() {
    const W = COLS * CELL, H = ROWS * CELL, mb = mapBox();
    const w = mb.w || 1, h = document.body.classList.contains('map-full') ? (mb.h || w) : w * H / W;
    return { w, h, ppu: z => Math.min(w / W, h / H) * z };
  }
  // how much bigger the turned map is drawn, so it still covers the whole frame (a wide or tall frame needs more)
  function rotK() { const v = viewPx(), l = Math.abs(driveLift()); return Math.hypot(v.w, v.h + l) / Math.min(v.w, v.h) + 0.01; }     // at top speed: 1 / (1 + 0.45) of the zoom
  const camState = { layer: null, base: null, set: null, K: 1, f: 1, ang: null, t: 0, symAng: null };
  const amt = k => { const v = +opts[k]; return isFinite(v) ? Math.max(0, Math.min(10, v)) : 2; };      // the 0–10 sliders (5: as it was first made)
  const wrapDeg = a => { while (a > 180) a -= 360; while (a < -180) a += 360; return a; };
  function viewTurns() {
    const lk = typeof locked !== 'undefined' && locked && !viewWhenLocked;     // (a page's pilot drives: not the learner's view, unless the page allows it)
    return opts.view === 'car' && !lk && S.role === 'driver';
  }
  function camera(p) {
    if (!hud.mq) hudSetup(); hudFrame();
    const now = performance.now(), dt = (camState.t ? Math.min(0.1, (now - camState.t) / 1000) : 0) * (typeof simScale !== 'undefined' ? simScale : 1);
    camState.t = now;
    if (camState.layer !== car.layer) Object.assign(camState, { layer: car.layer, base: null, set: null, K: 1, f: 1, ang: null });
    ROT_K = rotK();
    const in3d = !!HouseCity.view3d;                       // the 3D map has its own camera: it is told where to look
    const rot = viewTurns(), K = rot && !in3d ? ROT_K : 1;
    // the zoom the person asked for (with + / −, or a page), as seen on the screen
    if (camState.base == null) camState.base = mapView.z;
    else if (camState.set != null && Math.abs(mapView.z - camState.set) > 1e-4) camState.base = mapView.z * camState.K / camState.f;
    const want = opts.speedZoom ? 1 / (1 + SPEED_ZOOM * (amt('zoomAmt') / 5) * Math.min(1, Math.abs(car.v) / (P().vmax * 1.2))) : 1;
    camState.f += (want - camState.f) * (dt ? Math.min(1, dt * 2.2) : 1);
    if (Math.abs(camState.f - want) < 1e-3) camState.f = want;
    mapView.z = camState.base * camState.f / K;
    camState.set = mapView.z; camState.K = K;
    // 🎢 camera inertia: the camera follows the car on a soft spring, pushed by how the car's
    // speed and direction change (not by the speed itself). Speeding up, the car runs ahead of
    // the middle of the view; braking, it slides back behind it; round a corner it swings out.
    // At a steady speed it settles back in the middle.
    const c = cameraLag(p, dt);
    if (rot) turnAngle(p, dt); else if (in3d) camState.ang = null;
    HouseCity.driveCam = { x: c.x, y: c.y, zoom: camState.base * camState.f, ang: rot ? camState.ang : null, lift: driveLift() };
    if (in3d) { mapView.cx = c.x; mapView.cy = c.y; return; }
    const lift = rot ? 0 : driveLift();                    // (north up: the camera looks a little lower, so the car shows higher)
    mapView.cx = c.x; mapView.cy = c.y + (lift ? lift / 2 / viewPx().ppu(mapView.z) : 0); applyMapView();
    turnMap(rot, p, dt, c);
  }
  const INERTIA = { gain: 0.3, maxShare: 0.11, w: 6, zeta: 0.75, tauV: 0.06, tauA: 0.12 };
  function inertiaOn() {
    const lk = typeof locked !== 'undefined' && locked;
    return !!opts.camInertia && !lk && S.role === 'driver';
  }
  function cameraLag(p, dt) {
    const L = camState.lag || (camState.lag = { pp: null, vel: { x: 0, y: 0 }, acc: { x: 0, y: 0 }, o: { x: 0, y: 0 }, ov: { x: 0, y: 0 } });
    const on = inertiaOn();
    const jump = !L.pp || Math.hypot(p.x - L.pp.x, p.y - L.pp.y) > CELL;
    if (!on || jump) {                                   // off, or a jump (a new trip, a teleport): centred again
      Object.assign(L, { pp: { x: p.x, y: p.y }, vel: { x: 0, y: 0 }, acc: { x: 0, y: 0 }, o: { x: 0, y: 0 }, ov: { x: 0, y: 0 }, primed: false });
      return { x: p.x, y: p.y };
    }
    if (!dt) return { x: p.x - L.o.x, y: p.y - L.o.y };
    // velocity and acceleration from the car's own movement, smoothed a little (frame jitter)
    const kv = 1 - Math.exp(-dt / INERTIA.tauV), ka = 1 - Math.exp(-dt / INERTIA.tauA);
    const vx = (p.x - L.pp.x) / dt, vy = (p.y - L.pp.y) / dt;
    L.pp = { x: p.x, y: p.y };
    const nvx = L.vel.x + (vx - L.vel.x) * kv, nvy = L.vel.y + (vy - L.vel.y) * kv;
    if (L.primed) {
      const ax = (nvx - L.vel.x) / dt, ay = (nvy - L.vel.y) / dt;
      L.acc.x += (ax - L.acc.x) * ka; L.acc.y += (ay - L.acc.y) * ka;
    }
    L.vel = { x: nvx, y: nvy }; L.primed = true;
    // where the car would sit off the middle: along its acceleration, no further than a share of the view
    const pk = amt('panAmt') / 5;                         // 🎢 pan slider: 0 none · 5 as first made · 10 twice as much
    const viewW = COLS * CELL / Math.max(0.2, mapView.z), lim = viewW * INERTIA.maxShare * pk;
    let tx = L.acc.x * INERTIA.gain * pk, ty = L.acc.y * INERTIA.gain * pk;
    const tl = Math.hypot(tx, ty);
    if (tl > lim) { tx *= lim / tl; ty *= lim / tl; }
    // a damped spring towards it (a touch of overshoot, as a body settling in a seat)
    const w = INERTIA.w, z = INERTIA.zeta, h = Math.min(dt, 1 / 30);
    for (let t = 0; t < dt - 1e-6; t += h) {
      const s = Math.min(h, dt - t);
      L.ov.x += (w * w * (tx - L.o.x) - 2 * z * w * L.ov.x) * s;
      L.ov.y += (w * w * (ty - L.o.y) - 2 * z * w * L.ov.y) * s;
      L.o.x += L.ov.x * s; L.o.y += L.ov.y * s;
    }
    return { x: p.x - L.o.x, y: p.y - L.o.y };
  }
  // car up: how far the view is turned (camState.ang), following the car
  function turnAngle(p, dt) {
    const target = wrapDeg(-90 - Math.atan2(p.hy, p.hx) * 180 / Math.PI);
    if (camState.ang == null) { camState.ang = target; camState.angV = 0; }
    else if (inertiaOn() && amt('rotAmt') > 0) {
      // 🌀 rotational inertia: the view turns after the car on a soft spring, so a turn is felt —
      // the car swings round on the screen first, then the map catches up (with a touch of overshoot)
      const w = 14 / (1 + amt('rotAmt') * 0.45), z = 0.62, h = 1 / 60;
      for (let t = 0; t < dt - 1e-6; t += h) {
        const st = Math.min(h, dt - t);
        camState.angV += (w * w * wrapDeg(target - camState.ang) - 2 * z * w * camState.angV) * st;
        camState.ang = wrapDeg(camState.ang + camState.angV * st);
      }
    } else { camState.angV = 0; camState.ang = wrapDeg(camState.ang + wrapDeg(target - camState.ang) * Math.min(1, dt * 7)); }
  }
  function turnMap(on, p, dt, c) {
    c = c || p;
    const camBoxEl = document.getElementById('mapCamera');
    if (!camBoxEl) return;
    let R = document.getElementById('mapRotor');
    const wrapEl = camBoxEl.closest('.map-wrap') || camBoxEl.parentNode;
    if (!on) {
      if (R && R.style.transform) { R.style.transform = ''; wrapEl.classList.remove('map-rotating'); uprightSymbols(null); camState.ang = null; applyMapView(); }
      return;
    }
    if (!R) {
      R = document.createElement('div');
      R.id = 'mapRotor';
      R.style.cssText = 'position:relative;transform-origin:50% 50%;';
      camBoxEl.parentNode.insertBefore(R, camBoxEl);
      R.appendChild(camBoxEl);
      if (!document.getElementById('mapRotorStyle')) {
        const st = document.createElement('style'); st.id = 'mapRotorStyle';
        st.textContent = '.map-wrap.map-rotating{ overflow:hidden !important; } body.map-full #mapRotor{ height:100%; }';
        document.head.appendChild(st);
      }
    }
    wrapEl.classList.add('map-rotating');
    // the car, from the middle of the view (the view stops at the edge of the map; the car doesn't)
    const svgEl = document.getElementById('mapSvg'), W = COLS * CELL, H = ROWS * CELL;
    const mb = mapBox(), ew = mb.w || R.clientWidth, eh = document.body.classList.contains('map-full') ? (mb.h || ew) : ew * H / W;
    const ppu = Math.min(ew / W, eh / H) * mapView.z;
    const dx = (c.x - mapView.cx) * ppu, dy = (c.y - mapView.cy) * ppu;      // (the camera's point: the car, or a little off it with 🎢 inertia)
    const lift = driveLift();
    R.style.transform = `translate(0px, ${(-lift / 2).toFixed(1)}px) rotate(${camState.ang.toFixed(2)}deg) scale(${ROT_K}) translate(${(-dx).toFixed(1)}px, ${(-dy).toFixed(1)}px)`;
    if (camState.symAng == null || Math.abs(wrapDeg(camState.ang - camState.symAng)) > 1.5) uprightSymbols(camState.ang);
  }
  // the places' pictures (and pins) stay upright on the screen while the map turns
  function uprightSymbols(ang) {
    camState.symAng = ang;
    document.querySelectorAll('#mapSvg .building-symbol, #mapSvg .pin-symbol').forEach(t => {
      if (ang == null) { if (t.hasAttribute('data-upright')) { t.removeAttribute('transform'); t.removeAttribute('data-upright'); } return; }
      if (t.hasAttribute('transform') && !t.hasAttribute('data-upright')) return;      // (one that is turned for its own reasons)
      t.setAttribute('data-upright', '1');
      t.setAttribute('transform', `rotate(${(-ang).toFixed(1)} ${t.getAttribute('x')} ${t.getAttribute('y')})`);
    });
    // street names turn with their road, but never read upside down: past a quarter turn they flip round
    document.querySelectorAll('#mapSvg .street-label text').forEach(t => {
      if (!t.hasAttribute('data-tf')) t.setAttribute('data-tf', t.getAttribute('transform') || '');
      const base = t.getAttribute('data-tf'), m = /rotate\((-?[\d.]+)/.exec(base), a0 = m ? +m[1] : 0;
      const flip = ang != null && Math.abs(wrapDeg(a0 + ang)) > 95;
      const tf = flip ? `rotate(${a0 + 180} ${t.getAttribute('x')} ${t.getAttribute('y')})` : base;
      if ((t.getAttribute('transform') || '') !== tf) { if (tf) t.setAttribute('transform', tf); else t.removeAttribute('transform'); }
    });
  }
  /* the two choices, in the ⚙️ Options drawer (kept with the other options on this device) */
  function addViewOptions() {
    const grid = document.querySelector('#carDrawer .opt-grid');
    if (!grid || document.getElementById('optViewBox')) return;
    const box = document.createElement('div');
    box.className = 'opt-box wide'; box.id = 'optViewBox';
    box.innerHTML = '<div class="opt-label">🧭 View</div>' +
      '<div class="seg" id="viewSeg" role="radiogroup" aria-label="View"><button type="button" role="radio" data-view="north">🗺️ North up</button>' +
      '<button type="button" role="radio" data-view="car">🚗 Car up (the map turns)</button></div>' +
      '<label class="slider-row" style="cursor:pointer;"><input type="checkbox" id="optSpeedZoom" style="flex:0 0 auto;width:18px;height:18px;"> <span>🔍 Zoom out a little when going fast</span></label>' +
      '<label class="slider-row view-amt" style="padding-left:26px;" title="How far the view zooms out at top speed"><span>How much</span><input type="range" id="optZoomAmt" min="1" max="10" step="1"><b id="optZoomAmtVal">5</b></label>' +
      '<label class="slider-row" style="cursor:pointer;"><input type="checkbox" id="optCamInertia" style="flex:0 0 auto;width:18px;height:18px;"> <span>🎢 Camera inertia: feel the car speed up, brake and turn</span></label>' +
      '<label class="slider-row view-amt" style="padding-left:26px;" title="How far the car moves off the middle as it speeds up, brakes and turns (0: not at all)"><span>↔️ Pan</span><input type="range" id="optPanAmt" min="0" max="10" step="1"><b id="optPanAmtVal">5</b></label>' +
      '<label class="slider-row view-amt" style="padding-left:26px;" title="Car up: how slowly the map turns after the car (0: straight away)"><span>🌀 Rotation</span><input type="range" id="optRotAmt" min="0" max="10" step="1"><b id="optRotAmtVal">5</b></label>' +
      '<div class="opt-note">Car up: the car always points up the screen and the map turns round it (V).</div>';
    grid.appendChild(box);
    box.querySelectorAll('#viewSeg button').forEach(b => b.addEventListener('click', () => setOpt('view', b.dataset.view)));
    box.querySelector('#optSpeedZoom').addEventListener('change', e => setOpt('speedZoom', e.target.checked));
    box.querySelector('#optCamInertia').addEventListener('change', e => setOpt('camInertia', e.target.checked));
    [['optZoomAmt', 'zoomAmt'], ['optPanAmt', 'panAmt'], ['optRotAmt', 'rotAmt']].forEach(([id, k]) => box.querySelector('#' + id).addEventListener('input', e => setOpt(k, +e.target.value)));
    syncView();
  }
  function syncView() {
    document.querySelectorAll('#viewSeg button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.view === (opts.view === 'car' ? 'car' : 'north'))));
    const vp = document.getElementById('viewPill');
    if (vp) { const up = opts.view === 'car'; vp.innerHTML = up ? '🚗<span class="pill-word"> Car up</span>' : '🧭<span class="pill-word"> North up</span>'; vp.title = (up ? 'Car up: the map turns with the car' : 'North up: the map stays still') + ' · press to switch (V)'; vp.setAttribute('aria-pressed', String(up)); }
    const cb = document.getElementById('optSpeedZoom'); if (cb) cb.checked = !!opts.speedZoom;
    const ci = document.getElementById('optCamInertia'); if (ci) ci.checked = !!opts.camInertia;
    [['optZoomAmt', 'zoomAmt', !opts.speedZoom], ['optPanAmt', 'panAmt', !opts.camInertia], ['optRotAmt', 'rotAmt', !opts.camInertia || opts.view !== 'car']].forEach(([id, k, off]) => {
      const el = document.getElementById(id); if (!el) return;
      el.value = amt(k); el.disabled = off; el.closest('label').style.opacity = off ? '0.45' : '';
      const b = document.getElementById(id + 'Val'); if (b) b.textContent = amt(k);
    });
  }

  function carParts() {
    const tr = car.trailer && car.trailer.el, p = car._parts;
    if (p && p.el === car.el && p.tr === tr && p.layer === car.layer) return p;
    const q = sel => Array.prototype.slice.call(car.layer.querySelectorAll(sel));
    return (car._parts = { el: car.el, tr, layer: car.layer, tail: q('[data-tail]'), L: q('.blinker-L'), R: q('.blinker-R'), lamp: null, bl: null, br: null });
  }
  function drawCar() {
    const p = carPose();
    if (walking()) {
      // on the flat map: bigger in the air, smaller crouching or rolling, long lying down
      const wa = walk.air, kx = wa ? 1 + 0.32 * Math.sin(Math.PI * wa.t / wa.T) : walk.roll ? 0.8 : walk.stance === 'crouch' ? 0.86 : walk.stance === 'prone' ? 1.35 : 1, ky = wa ? kx : walk.stance === 'prone' && !walk.roll ? 0.78 : kx;
      car.el.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${(free.th * 180 / Math.PI).toFixed(1)})` + (kx !== 1 || ky !== 1 ? ` scale(${kx.toFixed(3)} ${ky.toFixed(3)})` : ''));
      const a = walk.head == null ? free.th : walk.head;
      camera(Object.assign({}, p, { hx: Math.cos(a), hy: Math.sin(a) }));
      return;
    }
    if (isTrain()) { drawTrain(); return; }
    const ang = Math.atan2(p.hy, p.hx) * 180 / Math.PI;
    if (isPlane()) {                                           // ✈️ bigger the higher it flies, its propeller turning with the throttle
      const alt = Math.max(0, free.alt || 0), sc = 1 + 0.45 * alt / 78, k = car.ctl || {};
      car.el.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${ang.toFixed(1)}) scale(${sc.toFixed(3)})`);
      const pr = car.el.querySelector('.prop'), th = car.thr || 0; car.spin = (car.spin || 0) + (car.rpm || 0) * (0.2 + th) * 0.7;
      if (pr) pr.setAttribute('transform', `translate(10.4 0) scale(1 ${(0.25 + 0.75 * Math.abs(Math.sin(car.spin))).toFixed(2)}) translate(-10.4 0)`);
      Object.assign(car.el, { planeAlt: alt, planeThr: th, planeRpm: (car.rpm || 0) * (0.25 + th), planeBank: car.bank || 0, planeGam: car.gam || 0, planeQuat: car.pq || null, planeAil: k.sx || 0, planeElev: k.sy || 0, planeRud: k.rud || 0 });
      updateHeliDash();
      camera(p);
      return;
    }
    if (flying()) {                                            // 🚁 bigger the higher it flies (as the city's are), its rotor turning
      const alt = Math.max(0, free.alt || 0), sc = 1 + 0.45 * alt / 78;
      car.el.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${ang.toFixed(1)}) scale(${sc.toFixed(3)})`);
      car.spin = (car.spin || 0) + (car.rpm || 0) * (car.mainK || 1) * 0.55; const ro = car.el.querySelector('.rotor'); if (ro) ro.setAttribute('transform', `rotate(${((car.spin * 57.3) % 360).toFixed(1)})`);
      Object.assign(car.el, { heliAlt: alt, heliRpm: (car.rpm || 0) * (car.mainK || 1), heliTail: (car.rpm || 0) * (car.tailK || 1), heliV: car.v, heliS: car.vs || 0, heliYaw: car.yaw || 0, heliQuat: expert() && !car.auto && car.q ? car.q : null, heliLanded: alt <= heliFloor(free.x, free.y) + 0.4 });
      updateHeliDash();
      camera(p);
      return;
    }
    car.el.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${ang.toFixed(1)})`);
    // rear lamps: white while backing up, red when braking or stopped
    const lamp = car.v < -0.5 || (pedal.reversing && input.brake) ? TAIL.rev : (input.brake || Math.abs(car.v) < 0.5) ? TAIL.brake : TAIL.off;
    // the lamps are looked up once per body (a new car or colour, a trailer), and only touched when they change
    const parts = carParts();
    if (parts.lamp !== lamp) { parts.lamp = lamp; parts.tail.forEach(e => e.setAttribute('fill', lamp)); }
    drawTrailer();
    const on = car.blink < 0.4, st = free.on ? steerInput() || (Math.abs(steerAngle()) > 0.25 ? Math.sign(free.steer) : 0) : 0;
    const bl = on && (car.signal === 'L' || car.signal === 'U' || st < 0), br = on && (car.signal === 'R' || st > 0);
    if (parts.bl !== bl) { parts.bl = bl; parts.L.forEach(e => e.classList.toggle('on', bl)); }
    if (parts.br !== br) { parts.br = br; parts.R.forEach(e => e.classList.toggle('on', br)); }
    // the camera follows the car (north up or car up, and the speed zoom)
    camera(p);
  }

  function showDriverLeg() {
    const done = S.leg >= S.city.stops.length;
    $('driverStop').innerHTML = done
      ? '🎉 <b>Trip finished!</b> You drove to every stop.'
      : (S.leg === 0 ? 'Start the car. Your passenger knows the way.' : 'Stop ' + (S.leg + 1) + ' of ' + S.city.stops.length + '. Ask your passenger: <i>Where now?</i>');
  }

  /* ── the dashboard ── */
  function renderSignals() {
    const st = free.on ? steerInput() : 0;
    $('sigL').setAttribute('aria-pressed', String(free.on ? st < 0 : car.signal === 'L'));
    $('sigR').setAttribute('aria-pressed', String(free.on ? st > 0 : car.signal === 'R'));
    $('sigU').setAttribute('aria-pressed', String(car.signal === 'U'));
    renderWheel();
  }
  // the steering wheel: with driver assist it shows the indicator; when driving freely, how far it is turned
  let wheelDeg = null;
  function renderWheel() {
    const deg = free.on ? Math.round(steerAngle() * 120) : (car.signal === 'L' ? -35 : car.signal === 'R' ? 35 : car.signal === 'U' ? -90 : 0);
    if (deg === wheelDeg) return;
    wheelDeg = deg;
    $('wheel').style.transform = 'rotate(' + deg + 'deg)';
    $('wheel').classList.toggle('live', free.on);
  }
  function setSignal(sg) {
    if (free.on || align) return;
    // Pressing the way the indicator already shows keeps it on (no toggling);
    // pressing the other way once puts the wheel back to straight. (⬅️ ➡️
    // also cancel a ↩️ U-turn.)
    const opposite = { L: 'R', R: 'L' };
    if (car.signal === sg) return;
    car.signal = car.signal && (opposite[car.signal] === sg || (car.signal === 'U' && sg !== 'U')) ? null : sg;
    redecide();
    renderSignals();
  }
  // ⬅️ ➡️: an indicator to switch on with driver assist; held down to steer when driving freely
  function steerBtn(btn, side) {
    btn.addEventListener('click', () => setSignal(side));
    btn.addEventListener('pointerdown', e => {
      if (!free.on) return;
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch (_) { }
      input[side === 'L' ? 'left' : 'right'] = true; renderSignals();
    });
    const up = () => { if (!free.on) return; input[side === 'L' ? 'left' : 'right'] = false; renderSignals(); };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => btn.addEventListener(ev, up));
    btn.addEventListener('contextmenu', e => e.preventDefault());
  }
  steerBtn($('sigL'), 'L');
  steerBtn($('sigR'), 'R');
  $('sigU').addEventListener('click', () => setSignal('U'));

  let lastDash = '';
  function renderDash() {
    const ask = !free.on && car.waiting && !shutAhead() && car.v < 0.5 && !car.signal;
    const bars = Math.round(Math.abs(car.v) / 54 * 6), back = car.v < -0.5;
    const key = bars + '|' + ask + '|' + back;
    if (key === lastDash) return;
    lastDash = key;
    // the speed as 🟩🟩🟨🟨🟥🟥 (⬜ backing up), like the proximity bars
    const SPEED_ON = ['🟩', '🟩', '🟨', '🟨', '🟥', '🟥'];
    $('speedBars').textContent = SPEED_ON.map((e, i) => i < bars ? (back ? '⬜' : e) : '⬛').join('');
    if (!document.getElementById('speedEmojiStyle')) {
      const st = document.createElement('style');
      st.id = 'speedEmojiStyle';
      st.textContent = '#dash #speedBars{ display:block; height:auto; font-size:12px; line-height:1; letter-spacing:-1px; white-space:nowrap; }' +
        '@media (max-width:420px){ #dash #speedBars{ font-size:8px; } }';
      document.head.appendChild(st);
    }
    $('speedBars').classList.toggle('back', back);
    $('dash').classList.toggle('ask', ask);
  }

  function holdPedal(btn, key) {
    const down = e => { e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch (_) { } input[key] = true; btn.classList.add('down'); };
    const up = () => { input[key] = false; btn.classList.remove('down'); };
    btn.addEventListener('pointerdown', down);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => btn.addEventListener(ev, up));
    btn.addEventListener('contextmenu', e => e.preventDefault());
    noBuzz(btn);
  }
  // 📳 Android buzzes when it sees a long press (it is getting ready for a context menu or a text
  // selection). Cancelling the touch itself stops it noticing the long press at all; the control
  // still works, through its pointer events.
  function noBuzz(el) {
    if (!el) return;
    el.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    el.addEventListener('selectstart', e => e.preventDefault());
    el.style.webkitUserSelect = el.style.userSelect = 'none'; el.style.webkitTouchCallout = 'none';
  }
  holdPedal($('gasBtn'), 'gas');
  holdPedal($('brakeBtn'), 'brake');
  /* 🚁 the helicopter's own controls, while flying it (#dash.flying), in place of the wheel and the pedals:
     on the left the collective, ⬆️ Up (Z) and ⬇️ Down (X), with the height between them, and 🛬 Land (C); the walker's pad for the cyclic
     (the rotor tilts, and the helicopter flies that way: arrows / WASD); and either side of it the anti-torque pedals,
     ↶ (Q) and ↷ (E), that turn its nose */
  (function heliControls() {
    const dash = document.getElementById('dash'); if (!dash) return;
    const box = document.createElement('div'); box.className = 'heli-col'; box.id = 'heliCol';
    box.innerHTML = '<button type="button" class="pedal" id="heliUpBtn" aria-label="Collective up (Z)" title="Collective: up (Z)"><span class="pe">⬆️</span><span>Up · Z</span></button>'
      + '<span class="heli-alt" id="heliAlt">0 m</span><div class="emoji-bar" id="heliBar" role="img" title="Throttle" style="display:flex;flex-direction:column;align-items:center;font-size:11px;line-height:1.08;padding:2px 3px;border-radius:7px;background:#6c7380;user-select:none;"></div>'
      + '<button type="button" class="pedal" id="heliDownBtn" aria-label="Collective down (X)" title="Collective: down (X)"><span class="pe">⬇️</span><span>Down · X</span></button>'
      + '<button type="button" class="pedal heli-auto" id="heliAutoBtn" aria-pressed="false" aria-label="Auto-land at the nearest helipad (C)" title="Auto-land at the nearest helipad (C)"><span class="pe">🛬</span><span>Land · C</span></button>';
    const yaw = (id, area, pe, word, key) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'pedal heli-yaw'; b.id = id; b.style.gridArea = area;
      b.setAttribute('aria-label', 'Pedal: turn ' + word + ' (' + key + ')'); b.title = 'Anti-torque pedal: turn ' + word + ' (' + key + ')'; b.innerHTML = '<span class="pe">' + pe + '</span><span>' + key + '</span>'; return b; };
    const yl = yaw('heliYawLBtn', 'yawl', '↶', 'left', 'Q'), yr = yaw('heliYawRBtn', 'yawr', '↷', 'right', 'E');
    dash.insertBefore(yr, dash.firstChild); dash.insertBefore(yl, dash.firstChild); dash.insertBefore(box, dash.firstChild);
    holdPedal(document.getElementById('heliUpBtn'), 'up'); holdPedal(document.getElementById('heliDownBtn'), 'down');
    holdPedal(yl, 'yawL'); holdPedal(yr, 'yawR');
    const au = document.getElementById('heliAutoBtn'); au.addEventListener('click', e => { e.preventDefault(); startAutoLand(); }); noBuzz(au);
    if (!document.getElementById('heliColStyle')) {
      const st = document.createElement('style'); st.id = 'heliColStyle';
      st.textContent = '.heli-col, #dash .heli-yaw{display:none}'
        + '#dash.flying{ grid-template-columns:auto auto auto auto !important; grid-template-areas:"col yawl steer yawr" "extra extra extra extra" !important; }'
        + '#dash.flying .steer, #dash.flying .pedals, #dash.flying .ask-note, #dash.flying #sigU, #dash.flying .park-row, #dash.flying #parkStack, #dash.flying .park-btn, #dash.flying .park-next{ display:none !important; }'
        + '#dash.flying .dpad{ display:grid; } #dash.flying .heli-col{ display:flex; } #dash.flying .heli-yaw{ display:flex; }'
        + '.heli-col{grid-area:col;flex-direction:column;align-items:center;gap:3px}'
        + '.heli-col .pedal, #dash .heli-yaw{width:54px;height:46px;background:#1864ab;border:2px solid #74c0fc;flex-direction:column;align-items:center;justify-content:center;font-size:.68rem;color:#fff;border-radius:12px;touch-action:none;user-select:none;-webkit-user-select:none}'
        + '#dash .heli-yaw{height:70px;background:#5f3dc4;border-color:#b197fc;align-self:center}'
        + '.heli-col .pedal .pe, #dash .heli-yaw .pe{font-size:1.1rem;line-height:1}.heli-col .pedal.down, #dash .heli-yaw.down{filter:brightness(1.35)}'
                + '.heli-col .heli-auto{background:#2b8a3e;border-color:#8ce99a;margin-top:4px}.heli-col .heli-auto.on{background:#e8590c;border-color:#ffc078}'
        + '.heli-alt{font:700 .72rem/1 ui-monospace,monospace;color:#e9ecef;background:#212529;border-radius:6px;padding:2px 5px;min-width:3.4em;text-align:center}';
      document.head.appendChild(st);
    }
  })();
  /* the controls' names, for what is being driven: on foot the pad walks; in the helicopter it is the cyclic, with the
     collective and the anti-torque pedals; in the plane the yoke, with the throttle and the rudder pedals */
  const YOKE_NAMES = { '0,-1': 'push (nose down)', '0,1': 'pull (nose up)', '-1,0': 'roll left', '1,0': 'roll right', '-1,-1': 'push and roll left', '1,-1': 'push and roll right', '-1,1': 'pull and roll left', '1,1': 'pull and roll right' };
  const CYCLIC_NAMES = { '0,-1': 'forward', '0,1': 'back', '-1,0': 'left', '1,0': 'right', '-1,-1': 'forward and left', '1,-1': 'forward and right', '-1,1': 'back and left', '1,1': 'back and right' };
  let labelsFor = '';
  function labelControls() {
    const kind = free.on ? (walking() ? 'walk' : aircraft() || 'car') : 'car'; if (kind === labelsFor || !padEl) return; labelsFor = kind;
    padEl.setAttribute('aria-label', kind === 'heli' ? 'Cyclic: hold an arrow, or drag from the pad' : kind === 'plane' ? 'Yoke: hold an arrow, or drag from the pad' : 'Walk: hold an arrow, or drag from the pad');
    padEl.querySelectorAll('button[data-dx]').forEach(b => { const k = b.dataset.dx + ',' + b.dataset.dy, t = kind === 'heli' ? 'Cyclic: ' + CYCLIC_NAMES[k] : kind === 'plane' ? 'Yoke: ' + YOKE_NAMES[k] : 'Walk ' + PAD_NAMES[k]; b.setAttribute('aria-label', t); b.title = t; });
    const set = (id, pe, word, title) => { const b = document.getElementById(id); if (!b) return; b.innerHTML = '<span class="pe">' + pe + '</span><span>' + word + '</span>'; b.title = title; b.setAttribute('aria-label', title); };
    if (kind === 'plane') {
      set('heliUpBtn', '⏫', 'Throttle · Z', 'Throttle: more (Z)'); set('heliDownBtn', '⏬', 'Throttle · X', 'Throttle: less (X)');
      set('heliYawLBtn', '↶', 'Q', 'Rudder pedal: left (Q)'); set('heliYawRBtn', '↷', 'E', 'Rudder pedal: right (E)');
    } else {
      set('heliUpBtn', '⬆️', 'Up · Z', 'Collective: up (Z)'); set('heliDownBtn', '⬇️', 'Down · X', 'Collective: down (X)');
      set('heliYawLBtn', '↶', 'Q', 'Anti-torque pedal: turn left (Q)'); set('heliYawRBtn', '↷', 'E', 'Anti-torque pedal: turn right (E)');
    }
    heliAltShown = '';
  }
  /* the throttle as a column of emoji, top to bottom: the train's lever both ways (🟩 forward over the ⬜ middle, 🟥 back
     under it), an aircraft's from nothing up (🟩) */
  function emojiBar(v, signed) {
    const out = [];
    if (signed) { for (let k = 4; k >= 1; k--) out.push(v >= (k - 0.5) / 4 ? '🟩' : '⬛'); out.push('⬜'); for (let k = 1; k <= 4; k++) out.push(v <= -(k - 0.5) / 4 ? '🟥' : '⬛'); }
    else for (let k = 8; k >= 1; k--) out.push(v >= (k - 0.5) / 8 ? '🟩' : '⬛');
    return out.map(e => '<span>' + e + '</span>').join('');
  }
  let barShown = '', trainShown = '';
  function setBar(id, v, signed) { const e = document.getElementById(id); if (!e) return; const h = emojiBar(v, signed); if (e._h !== h) { e._h = h; e.innerHTML = h; e.setAttribute('aria-label', 'Throttle ' + Math.round(v * 100) + '%'); } }
  /* 🚆 the train's own controls (#dash.train): the lever (⏫ W, ⏬ S, with its emoji bar), the stick (⬅️ ⬆️ ➡️: the points
     ahead, or the way out of a station) and the brakes */
  (function trainControls() {
    const dash = document.getElementById('dash'); if (!dash || !VEHICLES.train) return;
    const lev = document.createElement('div'); lev.className = 'train-lever'; lev.id = 'trainLever';
    lev.innerHTML = '<button type="button" class="pedal" id="trainUpBtn" title="The lever: forward (W)" aria-label="Lever forward (W)"><span class="pe">⏫</span><span>W</span></button>'
      + '<div class="emoji-bar" id="trainBar" role="img"></div>'
      + '<button type="button" class="pedal" id="trainDownBtn" title="The lever: back (S)" aria-label="Lever back (S)"><span class="pe">⏬</span><span>S</span></button>';
    const stk = document.createElement('div'); stk.className = 'train-stick'; stk.id = 'trainStick'; stk.setAttribute('role', 'radiogroup'); stk.setAttribute('aria-label', 'The points ahead');
    stk.innerHTML = [[-1, '⬅️', 'Left (A)'], [0, '⬆️', 'Straight on'], [1, '➡️', 'Right (D)']].map(([v, e, t]) => '<button type="button" role="radio" data-stick="' + v + '" title="' + t + '" aria-label="' + t + '">' + e + '</button>').join('')
      + '<span class="train-speed" id="trainSpeed">0 km/h</span>';
    const brk = document.createElement('button'); brk.type = 'button'; brk.className = 'pedal train-brake'; brk.id = 'trainBrakeBtn'; brk.title = 'Brakes (Space or X)'; brk.setAttribute('aria-label', 'Brakes (Space or X)');
    brk.innerHTML = '<span class="pe">🛑</span><span>Brake</span>';
    dash.insertBefore(brk, dash.firstChild); dash.insertBefore(stk, dash.firstChild); dash.insertBefore(lev, dash.firstChild);
    holdPedal(document.getElementById('trainUpBtn'), 'up'); holdPedal(document.getElementById('trainDownBtn'), 'down'); holdPedal(brk, 'brake');
    stk.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { if (T) { T.stick = +b.dataset.stick; trainWayDirty = true; renderTrainDash(); } }));
    if (!document.getElementById('trainCtlStyle')) {
      const st = document.createElement('style'); st.id = 'trainCtlStyle';
      st.textContent = '.train-lever, .train-stick, #dash .train-brake{ display:none; }'
        + '#dash.train{ grid-template-columns:auto auto auto !important; grid-template-areas:"lever stick brake" "extra extra extra" !important; }'
        + '#dash.train .steer, #dash.train .pedals, #dash.train .ask-note, #dash.train #sigU, #dash.train .park-row, #dash.train #parkStack, #dash.train .park-btn, #dash.train .park-next, #dash.train .dpad, #dash.train .heli-col, #dash.train .heli-yaw{ display:none !important; }'
        + '#dash.train .train-lever{ display:flex; } #dash.train .train-stick{ display:flex; } #dash.train .train-brake{ display:flex; }'
        + '.train-lever{ grid-area:lever; flex-direction:column; align-items:center; gap:3px; }'
        + '.train-lever .pedal{ width:54px; height:42px; background:#5c3d1e; border:2px solid #d9a066; color:#fff; flex-direction:column; align-items:center; justify-content:center; font-size:.68rem; border-radius:12px; touch-action:none; }'
        + '.train-lever .pedal .pe, #dash .train-brake .pe{ font-size:1.1rem; line-height:1; } .train-lever .pedal.down, #dash .train-brake.down{ filter:brightness(1.35); }'
        + '.emoji-bar{ display:flex; flex-direction:column; align-items:center; font-size:14px; line-height:1.08; letter-spacing:0; user-select:none; padding:3px 4px; border-radius:8px; background:#6c7380; }'
        + '.train-stick{ grid-area:stick; flex-direction:row; flex-wrap:wrap; justify-content:center; align-items:center; gap:6px; max-width:190px; }'
        + '.train-stick button{ width:52px; height:52px; font-size:1.3rem; border-radius:14px; background:#3a3f4a; border:2px solid #555c6a; color:#fff; cursor:pointer; }'
        + '.train-stick button[aria-checked="true"]{ background:#2b8a3e; border-color:#8ce99a; }'
        + '.train-speed{ flex-basis:100%; text-align:center; font-weight:700; font-size:.78rem; color:#e9ecef; white-space:nowrap; }'
        + '#dash .train-brake{ grid-area:brake; width:70px; height:96px; flex-direction:column; align-items:center; justify-content:center; background:#c92a2a; border:2px solid #ffa8a8; color:#fff; border-radius:14px; font-size:.72rem; touch-action:none; }'
        + '.heli-col .emoji-bar{ margin:2px 0; font-size:11px; }';
      document.head.appendChild(st);
    }
  })();
  function renderTrainDash() {
    if (!T) return;
    setBar('trainBar', T.lever, true);
    const k = T.stick + '|' + (T.station ? 's' : '') + '|' + !!input.brake + '|' + Math.round(Math.abs(T.vel) / 4 * 3.6);
    if (k === trainShown) return; trainShown = k;
    document.querySelectorAll('#trainStick button').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.stick === T.stick)));
    const sp = document.getElementById('trainSpeed'); if (sp) sp.textContent = T.station ? '🚉 In the station' : Math.round(Math.abs(T.vel) / 4 * 3.6) + ' km/h' + (T.vel < -0.5 ? ' ◀' : '');
    const b = document.getElementById('trainBrakeBtn'); if (b) b.classList.toggle('down', !!input.brake);
  }
  let heliAltShown = '';
  function updateHeliDash() {
    const d = document.getElementById('dash'); if (d && !d.classList.contains('flying')) d.classList.add('flying');
    setBar('heliBar', isPlane() ? car.thr || 0 : expert() && !car.auto ? car.col || 0 : Math.max(0, Math.min(1, 0.5 + ((car.ctl && car.ctl.vh) || 0) / HELI_VH / 2)), false);      // (the throttle; the collective)
    const t = Math.round(Math.max(0, free.alt || 0) / 4) + ' m' + (isPlane() ? ' · ' + Math.round((car.thr || 0) * 100) + '%' : expert() ? ' · ' + Math.round((car.col || 0) * 100) + '%' : ''); if (t !== heliAltShown) { heliAltShown = t; const e = document.getElementById('heliAlt'); if (e) e.textContent = t; }
  }
  function releaseAll() {
    input.gas = input.brake = input.left = input.right = input.up = input.down = input.yawL = input.yawR = false;
    walk.pad = null; walk.keys = { up: false, down: false, left: false, right: false }; renderPad();
    document.querySelectorAll('.pedal.down').forEach(b => b.classList.remove('down'));
    if (car.el) renderSignals();
  }
  window.addEventListener('blur', releaseAll);

  // keyboard: ↑ / W gas · ↓ / S / space brake, then reverse · ← → / A D indicators (held: steering, in free driving)
  // · U U-turn · F free driving / driver assist · M my way · O options
  const KEYS = { ArrowUp: 'gas', w: 'gas', W: 'gas', ArrowDown: 'brake', ' ': 'brake', s: 'brake', S: 'brake' };
  const PEDAL_BTN = { gas: 'gasBtn', brake: 'brakeBtn' };
  const COLLECTIVE = { z: 'up', Z: 'up', x: 'down', X: 'down', q: 'yawL', Q: 'yawL', e: 'yawR', E: 'yawR' }, COLLECTIVE_BTN = { up: 'heliUpBtn', down: 'heliDownBtn', yawL: 'heliYawLBtn', yawR: 'heliYawRBtn' };      // 🚁 collective, pedals
  const STEER = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
  const WALK_KEYS = { ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
  let locked = false;          // a pilot drives: the keys and the pedals do nothing
  let escStops = true;         // Esc stops driving (the playground); a page can keep the car on the road
  window.addEventListener('keydown', e => {
    if (locked || S.screen !== 'game' || S.role !== 'driver' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (MODE === 'playground') {
      if (e.key === 'Escape' && !escStops) return;          // (the page's own Esc: leaving full screen, say)
      e.stopImmediatePropagation();                       // (not the editor's tools, zoom or full screen)
      if (e.key === 'Escape') { e.preventDefault(); window.BackseatDrive.stop(); return; }
    }
    if (walking() && free.on) {                              // on foot: 8-way walking, the options, and nothing else
      const k = WALK_KEYS[e.key];
      if (k) { e.preventDefault(); walk.keys[k] = true; renderPad(); return; }
      if (!e.repeat && (e.key === 'o' || e.key === 'O')) { e.preventDefault(); openDrawer(!drawerOpen()); }
      if (e.key === 'Shift') { setRun(true); return; }
      if (!e.repeat && (e.key === 'v' || e.key === 'V')) { e.preventDefault(); setOpt('view', opts.view === 'car' ? 'north' : 'car'); }
      if (!e.repeat && e.key === ' ') { e.preventDefault(); walkJump(); return; }                                                  // 🦘
      if (!e.repeat && (e.key === 'c' || e.key === 'C')) { e.preventDefault(); setStance(walk.stance === 'crouch' ? 'stand' : 'crouch'); return; }      // 🧎
      if (!e.repeat && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); setStance(walk.stance === 'prone' ? 'stand' : 'prone'); return; }       // 🐛
      return;
    }
    if (isTrain() && free.on) {                              // 🚆 the lever, the stick, the brakes, and the options
      const k = e.key;
      if (k === 'w' || k === 'W' || k === 'ArrowUp') { e.preventDefault(); input.up = true; return; }
      if (k === 's' || k === 'S' || k === 'ArrowDown') { e.preventDefault(); input.down = true; return; }
      if (k === ' ' || k === 'x' || k === 'X') { e.preventDefault(); input.brake = true; renderTrainDash(); return; }
      if (!e.repeat && (k === 'a' || k === 'A' || k === 'ArrowLeft')) { e.preventDefault(); trainStick(-1); return; }
      if (!e.repeat && (k === 'd' || k === 'D' || k === 'ArrowRight')) { e.preventDefault(); trainStick(1); return; }
      if (!e.repeat && (k === 'o' || k === 'O')) { e.preventDefault(); openDrawer(!drawerOpen()); }
      if (!e.repeat && (k === 'v' || k === 'V')) { e.preventDefault(); setOpt('view', opts.view === 'car' ? 'north' : 'car'); }
      if (!e.repeat && (k === 'm' || k === 'M')) { e.preventDefault(); setShowWay(!showWay); }
      return;
    }
    if (flying() && free.on) {                               // 🚁 the cyclic (the walker's keys), the collective, the pedals, and the options
      const k = WALK_KEYS[e.key];
      if (k) { e.preventDefault(); walk.keys[k] = true; renderPad(); return; }
      if (COLLECTIVE[e.key]) { e.preventDefault(); input[COLLECTIVE[e.key]] = true; const b = document.getElementById(COLLECTIVE_BTN[COLLECTIVE[e.key]]); if (b) b.classList.add('down'); return; }
      if (!e.repeat && (e.key === 'o' || e.key === 'O')) { e.preventDefault(); openDrawer(!drawerOpen()); }
      if (!e.repeat && (e.key === 'v' || e.key === 'V')) { e.preventDefault(); setOpt('view', opts.view === 'car' ? 'north' : 'car'); }
      if (!e.repeat && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); setShowWay(!showWay); }          // (🗺️ My way: the tunnel)
      if (!e.repeat && (e.key === 'c' || e.key === 'C')) { e.preventDefault(); startAutoLand(); }              // 🛬
      if (!e.repeat && (e.key === 'f' || e.key === 'F')) { e.preventDefault(); setExpert(!expert()); }       // 🔰 ⇄ ⭐
      return;
    }
    if (KEYS[e.key]) { e.preventDefault(); input[KEYS[e.key]] = true; $(PEDAL_BTN[KEYS[e.key]]).classList.add('down'); return; }
    if (STEER[e.key] && free.on) { e.preventDefault(); input[STEER[e.key]] = true; renderSignals(); return; }
    if (e.repeat) return;
    if (STEER[e.key]) { e.preventDefault(); setSignal(STEER[e.key] === 'left' ? 'L' : 'R'); }
    else if (e.key === 'u' || e.key === 'U') { e.preventDefault(); setSignal('U'); }
    else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); setFreeMode(!free.on); }
    else if (e.key === 'm' || e.key === 'M') { e.preventDefault(); setShowWay(!showWay); }
    else if (e.key === 'o' || e.key === 'O') { e.preventDefault(); openDrawer(!drawerOpen()); }
    else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); parkNow(); }
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); nextParkTarget(); }
    else if (e.key === 'v' || e.key === 'V') { e.preventDefault(); setOpt('view', opts.view === 'car' ? 'north' : 'car'); }
  }, MODE === 'playground');
  window.addEventListener('blur', () => { if (walk.run) setRun(false); });
  window.addEventListener('keyup', e => {
    if (MODE === 'playground' && S.screen === 'game') e.stopImmediatePropagation();
    if (WALK_KEYS[e.key]) { walk.keys[WALK_KEYS[e.key]] = false; renderPad(); }
    if (e.key === 'Shift' && walk.run) setRun(false);
    if (KEYS[e.key]) { input[KEYS[e.key]] = false; $(PEDAL_BTN[KEYS[e.key]]).classList.remove('down'); }
    if (STEER[e.key]) { input[STEER[e.key]] = false; renderSignals(); }
    if (COLLECTIVE[e.key]) { input[COLLECTIVE[e.key]] = false; const b = document.getElementById(COLLECTIVE_BTN[COLLECTIVE[e.key]]); if (b) b.classList.remove('down'); }
    if (isTrain()) { const k = e.key; if (k === 'w' || k === 'W' || k === 'ArrowUp') input.up = false; if (k === 's' || k === 'S' || k === 'ArrowDown') input.down = false; if (k === ' ' || k === 'x' || k === 'X') { input.brake = false; renderTrainDash(); } }
  }, MODE === 'playground');

  /* ═══════════════ ⚙️ OPTIONS (the driver's drawer) ═══════════════
     Driving mode, the car (type and colour), and how the steering and the gas
     respond: sensitivity (how fast they build up while held) and curve (how
     the build-up feels). Kept on this device between trips. */
  // response curves: time held (0–1) → how much (0–1)
  const CURVES = {
    linear: { label: 'Linear',            f: u => u },
    exp:    { label: 'Slow start (exp.)', f: u => (Math.exp(3 * u) - 1) / (Math.exp(3) - 1) },
    log:    { label: 'Quick start (log)', f: u => Math.log(1 + 9 * u) / Math.log(10) },
    scurve: { label: 'S-curve',           f: u => u * u * (3 - 2 * u) },
    square: { label: 'Squared',           f: u => u * u },
    sqrt:   { label: 'Square root',       f: u => Math.sqrt(u) }
  };
  const OPT_DEFAULTS = { wagons: 3, flight: 'assist', view: 'north', speedZoom: false, camInertia: false, zoomAmt: 2, panAmt: 2, rotAmt: 2, vehicle: 'car', color: 'red', hair: 'brown', clothes: 'blue', person: PERSON0, steerSens: 5, steerCurve: 'linear', gasSens: 5, gasCurve: 'linear' };
  const OPT_KEY = 'backseat-options';
  const opts = (() => {
    let o = {};
    try { o = JSON.parse(localStorage.getItem(OPT_KEY) || '{}') || {}; } catch (e) { o = {}; }
    o = Object.assign({}, OPT_DEFAULTS, o);
    if (!VEHICLES[o.vehicle] || NOT_DEFAULT.includes(o.vehicle)) o.vehicle = 'car';
    if (!o.person || typeof o.person !== 'object' || !o.person.upper || !o.person.lower || !o.person.shoe || !o.person.skin) o.person = PERSON0;
    if (!HAIR_COLORS.some(c => c[0] === o.hair) && !(o.hair === '' && o.person.file)) o.hair = 'brown';
    if (!COLORS.some(c => c[0] === o.clothes) && !(o.clothes === '' && o.person.file)) o.clothes = 'blue';
    if (!CURVES[o.steerCurve]) o.steerCurve = 'linear';
    if (!CURVES[o.gasCurve]) o.gasCurve = 'linear';
    o.steerSens = Math.max(1, Math.min(10, +o.steerSens || 5));
    o.gasSens = Math.max(1, Math.min(10, +o.gasSens || 5));
    return o;
  })();
  function saveOpts() { try { localStorage.setItem(OPT_KEY, JSON.stringify(opts)); } catch (e) { /* private mode */ } }

  function curveIcon(name) {                                              // a little graph of the curve
    let d = '';
    for (let i = 0; i <= 20; i++) { const u = i / 20; d += (i ? 'L' : 'M') + (2 + u * 40).toFixed(1) + ' ' + (26 - CURVES[name].f(u) * 24).toFixed(1); }
    return '<svg viewBox="0 0 44 28" aria-hidden="true"><path d="M2 26H42M2 26V2" class="ax"/><path d="' + d + '" class="cv"/></svg>';
  }
  function fillOptions() {
    $('optVehicle').innerHTML = Object.keys(VEHICLES).map(k => '<option value="' + k + '">' + VEHICLES[k].label + '</option>').join('');
    $('optColor').innerHTML = COLORS.map(c => '<option value="' + c[0] + '">' + c[0] + '</option>').join('');
    ['optSteerCurve', 'optGasCurve'].forEach(id => { $(id).innerHTML = Object.keys(CURVES).map(k => '<option value="' + k + '">' + CURVES[k].label + '</option>').join(''); });
    syncOptions();
  }
  // the vehicle's stats, as ●●●○○ against the other vehicles
  const STAT_DEFS = [
    ['Top speed', p => p.vmax], ['Acceleration', p => p.accel],
    ['Handling', p => p.handling / p.turnR], ['Grip', p => p.grip]
  ];
  function vehicleStats(key) {
    if (VEHICLES[key].walker) return '<span class="walk-note">🚶 On foot: walk on the sidewalks, the grass and across the streets. Buildings and water are in the way. Watch out for the cars!</span>';
    const all = Object.values(VEHICLES).filter(v => !v.walker).map(v => v.p), me = VEHICLES[key].p;
    return STAT_DEFS.map(([label, f]) => {
      const xs = all.map(f), lo = Math.min(...xs), hi = Math.max(...xs);
      const n = 1 + Math.round(4 * (f(me) - lo) / ((hi - lo) || 1));
      return '<span>' + label + '</span><span class="dots" aria-label="' + n + ' of 5">' + '●'.repeat(n) + '<i>' + '●'.repeat(5 - n) + '</i></span>';
    }).join('');
  }
  // 🚶 hair and clothes, in the place of the car's colour when on foot
  function ensureLookBox() {
    if (!VEHICLES.walker || document.getElementById('optLookBox')) return;
    const colBox = $('optColor').closest && $('optColor').closest('.opt-box');
    if (!colBox || !colBox.parentNode) return;
    const box = document.createElement('div');
    box.className = 'opt-box';
    box.id = 'optLookBox';
    // the boxes only a vehicle needs: hidden on foot
    [colBox, $('optGasSens').closest('.opt-box'), $('modeSeg').closest('.opt-box'), $('optSteerSens').closest('.opt-box')]
      .forEach(b => { if (b && b.classList) b.classList.add('car-only'); });
    box.innerHTML = '<div class="opt-label">Pedestrian</div>' +
      '<div class="seg" id="genderSeg" role="radiogroup" aria-label="Man or woman"><button type="button" role="radio" data-g="m">👨 Man</button><button type="button" role="radio" data-g="f">👩 Woman</button></div>' +
      '<div class="look-btns"><button type="button" id="lookRoll" title="Somebody new: hair, clothes and all">🎲 New pedestrian</button><button type="button" id="lookLoad" title="A character saved from the Character Poser (.json)">📂 Load character</button>' +
      '<input type="file" id="lookFile" accept=".json,application/json" hidden></div><div class="look-name" id="lookName" hidden></div>' +
      '<label class="row look-row"><span class="look-word">💇 Hair</span><span class="swatch" id="hairSwatch"></span><select id="optHair" aria-label="Hair colour"></select></label>' +
      '<label class="row look-row"><span class="look-word">👕 Clothes</span><span class="swatch" id="clothesSwatch"></span><select id="optClothes" aria-label="Clothes colour"></select></label>';
    colBox.parentNode.insertBefore(box, colBox.nextSibling);
    const names = list => '<option value="" hidden>as in the file</option>' + list.map(c => '<option value="' + c[0] + '">' + c[0] + '</option>').join('');
    $('optHair').innerHTML = names(HAIR_COLORS);
    $('optClothes').innerHTML = names(COLORS);
    const wear = (person, hair, clothes) => { opts.person = person; opts.hair = hair; opts.clothes = clothes; saveOpts(); syncOptions(); restyleCar(); };
    box.querySelectorAll('#genderSeg button').forEach(b => b.addEventListener('click', () => {
      const fem = b.dataset.g === 'f', p = opts.person; if (!!p.fem === fem) return;
      const q = Object.assign({}, p, { fem });
      if (!p.file) { q.style = (fem ? STYLES.f : STYLES.m).includes(p.style) ? p.style : (fem ? 'long' : 'short'); if (fem) delete q.beard; else if (p.lower.leg === 'bare') { q.lower = Object.assign({}, p.lower, { leg: 'long', hem: 0 }); q.upper = { arm: p.upper.arm }; } }
      else if (fem) delete q.beard;
      wear(q, opts.hair, opts.clothes);
    }));
    $('lookRoll').addEventListener('click', () => {            // somebody else, of the same gender
      const any = a => a[Math.floor(Math.random() * a.length)]; wear(randomPerson(!!opts.person.fem), any(HAIR_COLORS.slice(0, Math.random() < 0.85 ? 5 : HAIR_COLORS.length))[0], any(COLORS)[0]);
    });
    $('lookLoad').addEventListener('click', () => $('lookFile').click());
    $('lookFile').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
      const r = new FileReader();
      r.onerror = () => toast('📂 Sorry, I couldn’t read that file.');
      r.onload = () => { let p = null; try { p = readCharacter(JSON.parse(r.result)); } catch (err) { p = null; } if (!p) { toast('📂 That isn’t a character file. Save one from the Character Poser (JSON).'); return; } wear(p, '', ''); toast('🚶 ' + (p.name || 'Your character') + ' is here!'); };
      r.readAsText(f);
    });
    $('optHair').addEventListener('change', e => setOpt('hair', e.target.value));
    $('optClothes').addEventListener('change', e => setOpt('clothes', e.target.value));
    if (!document.getElementById('walkStyle')) {
      const st = document.createElement('style');
      st.id = 'walkStyle';
      st.textContent = '#optLookBox .look-row{ display:flex; align-items:center; gap:6px; margin-top:4px; }' +
        '#optLookBox .look-word{ min-width:5.2em; font-size:.8rem; }' +
        '#optLookBox .look-btns{ display:flex; flex-wrap:wrap; gap:6px; margin:7px 0 2px; } #optLookBox .look-btns button{ font:600 .8rem/1.2 inherit; font-family:inherit; padding:7px 11px; border-radius:999px; border:1px solid #555c6a; background:#3a3f4a; color:#fff; cursor:pointer; }' +
        '#carDrawer.walking #optVehicle{ flex:0 0 auto; } #optLookBox .look-btns button:hover{ background:#4a505d; } #optLookBox .look-btns input[hidden]{ display:none; } #optLookBox .look-name{ font-size:.78rem; opacity:.85; margin-top:4px; } #optLookBox .look-name[hidden]{ display:none; }' +
        '.walk-note{ grid-column:1 / -1; font-size:.75rem; line-height:1.4; opacity:.85; }' +
        /* on foot: only the walking pad, the options and the mode pill */
        '#dash.walking{ grid-template-columns:auto !important; grid-template-areas:"steer" "extra" !important; }' +
        '#dash.walking .steer, #dash.walking .pedals, #dash.walking .ask-note, #dash.walking #sigU, #dash.walking #wayBtn,' +
        ' #dash.walking .park-row, #dash.walking #parkStack, #dash.walking .park-btn, #dash.walking .park-next{ display:none !important; }' +
        '#carDrawer.walking .car-only, #carDrawer.walking > .opt-note{ display:none !important; } #optLookBox{ display:none; } #carDrawer.walking #optLookBox{ display:block; }' +
        '.dpad{ grid-area:steer; justify-self:center; display:none; grid-template-columns:repeat(3, 50px); grid-template-rows:repeat(3, 50px); gap:4px;' +
        ' position:relative; touch-action:none; user-select:none; -webkit-user-select:none; padding:6px; border-radius:50%; background:rgba(255,255,255,.06); }' +
        '#dash.walking .dpad{ display:grid; }' +
        '#dash .run-btn{ display:none; } #dash.walking .run-btn{ display:inline-block; }' +
        '#dash .run-btn[aria-pressed="true"]{ background:#e8590c !important; border-color:#ffc078 !important; }' +
        '.dpad button{ width:50px; height:50px; padding:0; border-radius:14px; font-size:1.35rem; line-height:1; background:#3a3f4a; border:2px solid #555c6a; color:#fff; touch-action:none; cursor:pointer; }' +
        '.dpad button.diag{ border-radius:50%; font-size:1.1rem; }' +
        '.dpad button.on{ background:#2b8a3e; border-color:#8ce99a; }' +
        '.dpad .dpad-mid{ display:flex; align-items:center; justify-content:center; }' +
        '.dpad .dpad-knob{ width:30px; height:30px; border-radius:50%; background:#e9ecef; border:3px solid #868e96; box-shadow:0 2px 6px rgba(0,0,0,.4); transition:transform .12s ease; pointer-events:none; }' +
        '.dpad.dragging .dpad-knob{ transition:none; }' +
        '@media (max-width:420px){ .dpad{ grid-template-columns:repeat(3, 44px); grid-template-rows:repeat(3, 44px); } .dpad button{ width:44px; height:44px; } }';
      document.head.appendChild(st);
    }
  }
  /* 🚃 how many wagons behind the train's locomotive (0–12, 3 at first): beside the vehicle, while the train is chosen */
  function ensureWagons() {
    if (document.getElementById('optWagons') || !VEHICLES.train) return;
    const sel = document.getElementById('optVehicle'); if (!sel || !sel.parentNode) return;
    const row = document.createElement('label'); row.className = 'opt-label wagons-row'; row.id = 'optWagonsRow';
    row.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:6px;';
    row.innerHTML = '🚃 Wagons <input type="number" id="optWagons" min="0" max="12" step="1" style="width:4.2em;font:inherit;padding:3px 6px;border-radius:6px;">';
    sel.parentNode.insertBefore(row, sel.nextSibling);
    document.getElementById('optWagons').addEventListener('change', e => {
      const n = Math.max(0, Math.min(12, Math.round(+e.target.value || 0))); e.target.value = n; opts.wagons = n; saveOpts();
      if (T) { T.wagons = n; setWagons(); for (let i = 0; i < 6 && trainExtend(); i++); drawCar(); }
    });
  }
  function syncOptions() {
    syncView();
    ensureLookBox();
    ensureWagons();
    if (document.getElementById('optWagonsRow')) { document.getElementById('optWagonsRow').style.display = VEHICLES[opts.vehicle] && VEHICLES[opts.vehicle].train ? 'flex' : 'none'; document.getElementById('optWagons').value = opts.wagons == null ? 3 : opts.wagons; }
    const wk = !!VEHICLES[opts.vehicle].walker;
    if ($('optLookBox')) {
      $('optHair').value = opts.hair; $('optClothes').value = opts.clothes;
      document.querySelectorAll('#genderSeg button').forEach(b => b.setAttribute('aria-checked', String((b.dataset.g === 'f') === !!opts.person.fem)));
      $('lookName').hidden = !opts.person.file; $('lookName').textContent = opts.person.file ? '📄 ' + (opts.person.name || 'A character') + ', from a file' : '';
      $('hairSwatch').style.background = hairHex(); $('clothesSwatch').style.background = clothesHex();
    }
    $('carDrawer').classList.toggle('walking', wk);
    const vl = document.querySelector('label[for="optVehicle"]');
    if (vl && MODE === 'playground') vl.textContent = 'Vehicle';
    $('vehStats').innerHTML = vehicleStats(opts.vehicle);
    $('optVehicle').value = opts.vehicle;
    $('optColor').value = opts.color;
    const fixed = !!VEHICLES[opts.vehicle].fixed;
    $('optColor').disabled = fixed;
    const col = fixed ? VEHICLES[opts.vehicle].fixed : (COLORS.find(c => c[0] === opts.color) || COLORS[0])[1];
    $('colorSwatch').style.background = col;
    $('optSteerSens').value = opts.steerSens; $('steerSensVal').textContent = opts.steerSens;
    $('optGasSens').value = opts.gasSens; $('gasSensVal').textContent = opts.gasSens;
    $('optSteerCurve').value = opts.steerCurve; $('steerCurveIcon').innerHTML = curveIcon(opts.steerCurve);
    $('optGasCurve').value = opts.gasCurve; $('gasCurveIcon').innerHTML = curveIcon(opts.gasCurve);
  }
  function setOpt(k, v) {
    const wasWalking = walking(), wasSailing = sailing(), wasFlying = aircraft();
    opts[k] = v; saveOpts(); syncOptions();
    try { window.dispatchEvent(new CustomEvent('backseat-options', { detail: { k, v } })); } catch (e) { /* (an old browser: the 3D view looks again soon) */ }
    if (k === 'vehicle' || k === 'color' || k === 'hair' || k === 'clothes') restyleCar();
    if (k === 'vehicle' && car.sm && S.screen === 'game') {
      if (aircraft() !== wasFlying) { toast(isTrain() ? '🚆 Drop the train again: on a track square.' : isHeli() ? '🚁 Drop the helicopter again: anywhere on the map.' : isPlane() ? '✈️ Drop the plane again: on a runway is best.' : '🚗 Drop it again, on a road.'); window.BackseatDrive.stop(); return; }
      if (sailing() !== wasSailing) { toast(sailing() ? '⛴️ Drop the ship again, on the water.' : '🚗 Drop it again, on a road.'); window.BackseatDrive.stop(); return; }
      if (walking() && !wasWalking) startWalking(); else if (!walking() && wasWalking) stopWalking();
    }
  }
  /* the dashboard's pills are switches too: 🛟 Driver assist ⇄ 🎮 Free driving (as F), and 🧭 North up ⇄ 🚗 Car up (as V),
     the one beside it (a page with the pill as a plain label gets it as a button) */
  (function dashPills() {
    const pill = document.getElementById('modePill'); if (!pill) return;
    let btn = pill;
    if (pill.tagName !== 'BUTTON') { btn = document.createElement('button'); btn.type = 'button'; btn.id = 'modePill'; btn.className = pill.className; btn.innerHTML = pill.innerHTML; pill.replaceWith(btn); }
    btn.classList.add('pill-btn');
    btn.addEventListener('click', () => { if (walking()) return; setFreeMode(!free.on); });
    let vb = document.getElementById('viewPill');
    if (!vb) { vb = document.createElement('button'); vb.type = 'button'; vb.id = 'viewPill'; vb.className = 'mode-pill pill-btn'; btn.after(vb); }
    vb.addEventListener('click', () => setOpt('view', opts.view === 'car' ? 'north' : 'car'));
    if (!document.getElementById('pillBtnStyle')) {
      const st = document.createElement('style'); st.id = 'pillBtnStyle';
      st.textContent = '.mode-pill.pill-btn{ background:transparent; font-family:inherit; line-height:inherit; cursor:pointer; } .mode-pill.pill-btn:hover{ border-color:#8b93a3; color:#fff; } .mode-pill.pill-btn:focus-visible{ outline:2px solid #74c0fc; outline-offset:2px; }';
      document.head.appendChild(st);
    }
    syncView();
  })();
  $('optVehicle').addEventListener('change', e => setOpt('vehicle', e.target.value));
  $('optColor').addEventListener('change', e => setOpt('color', e.target.value));
  $('optSteerSens').addEventListener('input', e => setOpt('steerSens', +e.target.value));
  $('optGasSens').addEventListener('input', e => setOpt('gasSens', +e.target.value));
  $('optSteerCurve').addEventListener('change', e => setOpt('steerCurve', e.target.value));
  $('optGasCurve').addEventListener('change', e => setOpt('gasCurve', e.target.value));
  $('optReset').addEventListener('click', () => { const was = walking(); Object.assign(opts, OPT_DEFAULTS); saveOpts(); syncOptions(); restyleCar(); if (was && car.sm) stopWalking(); });
  const drawerOpen = () => !$('carDrawer').hidden;
  function openDrawer(on) {
    $('carDrawer').hidden = !on;
    $('optsBtn').setAttribute('aria-expanded', String(on));
    if (on) { syncOptions(); renderMode(); }
  }
  $('optsBtn').addEventListener('click', () => openDrawer(!drawerOpen()));
  $('optClose').addEventListener('click', () => openDrawer(false));
  fillOptions();

  /* ── 🖥️ how the map is drawn (house-city.js's render style): Fast (the traffic on its
     own layer, the map sliding as the camera follows the car) or Classic (the old way).
     Added by this script to the driver's ⚙️ Options and, in a game, beside the
     passenger's 🏷️ Names, so every page that uses it has it. The choice is kept on
     this device, and the same for the playground and the three Backseat Driver games.
     (The playground's own ⚙️ Options has it already: then nothing is added.) */
  const renderSels = [];
  function syncRender() { const v = HouseCity.getRenderStyle(); renderSels.forEach(s => { s.value = v; }); }
  function renderSelect(id, cls) {
    const sel = document.createElement('select');
    sel.id = id; if (cls) sel.className = cls;
    sel.innerHTML = '<option value="fast">Fast</option><option value="classic">Classic</option>';
    sel.addEventListener('change', () => { HouseCity.setRenderStyle(sel.value); syncRender(); });
    renderSels.push(sel);
    return sel;
  }
  function addRenderOption() {
    if (document.documentElement.hasAttribute('data-city3d') || !window.HouseCity || !HouseCity.setRenderStyle || document.getElementById('renderStyle')) return;
    const grid = document.querySelector('#carDrawer .opt-grid');
    if (grid && !document.getElementById('optRender')) {
      const box = document.createElement('div');
      box.className = 'opt-box wide';
      box.innerHTML = '<label class="opt-label" for="optRender">🖥️ Drawing</label><div class="row"></div>' +
        '<div class="opt-note">Fast: smooth, best for most devices. Classic: the old way of drawing the map — try it if something looks wrong. Changing it starts the traffic again.</div>';
      box.querySelector('.row').appendChild(renderSelect('optRender'));
      grid.appendChild(box);
    }
    const btns = MODE === 'game' && document.querySelector('.gps-btns');
    if (btns && !document.getElementById('gpsRender')) {
      const lab = document.createElement('label');
      lab.className = 'names-check';
      lab.title = 'How the map is drawn: Fast, or Classic (the old way)';
      lab.append('🖥️ ');
      const sel = renderSelect('gpsRender');
      sel.setAttribute('aria-label', 'Drawing: fast or classic');
      sel.style.cssText = 'font:inherit;font-size:.8rem;padding:2px 4px;border-radius:6px;border:1px solid #555c6a;background:#1e2127;color:#fff;';
      lab.appendChild(sel);
      btns.insertBefore(lab, btns.firstChild.nextSibling);
    }
    syncRender();
  }
  addRenderOption();
  addViewOptions();

  /* ═══════════════ shared bits ═══════════════ */
  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  let toastTimer = 0;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }
  $('newTripBtn').addEventListener('click', () => { S.seed = randomSeed(); showSetup(); setSeedField(S.seed); });
  $('againBtn').addEventListener('click', () => startGame(S.seed, S.role, 0));

  /* ═══════════════ start ═══════════════ */
  // A reload keeps the city and the role: #city=482917&role=driver
  if (MODE === 'game') {
    const h = /city=(\d{6})/.exec(location.hash), hr = /role=(driver|passenger)/.exec(location.hash);
    if (h && hr) startGame(Number(h[1]), hr[1], 0);
    else { setSeedField(randomSeed()); showSetup(); }
  } else {
    /* ═══ the playground: drop the car on a road of the city on the map, and drive ═══ */
    const NAMES = {};
    LEVELS.hard.places.forEach(([s, n]) => { NAMES[s] = n; });
    Object.assign(NAMES, { '🏡': 'home', '🏠': 'house', '🏢': 'office', '🚉': 'train station', '✈️': 'airport', '⚓': 'ferry', '🚇': 'subway', '🚏': 'bus stop' });
    mapCityRef = mapCity; nearRoadRef = nearRoad;
    /* the trip's start, for those that need no road (on foot, the ships, the aircraft, the train): the nearest road
       square if there is one, else just where they are */
    function nearRoad(r, c) {
      let road = null, best = 1e9;
      for (let a = 0; a < ROWS; a++) for (let b = 0; b < COLS; b++) if (isLane(grid[a][b]) && roadExits(a, b).length) { const d = Math.abs(a - r) + Math.abs(b - c); if (d < best) { best = d; road = [a, b]; } }
      return road || [r, c];
    }
    function mapCity(r0, c0, dir) {
      const places = [];
      let snow = 0, cells = 0;
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        cells++; if (cell.terrain === 'snow') snow++;
        if (cell.kind === 'building' && cell.symbol) places.push({ sym: cell.symbol, name: NAMES[cell.symbol] || 'place', r, c });
      }
      return { n: Math.max(ROWS, COLS), places, fillers: [], stops: [], legs: [], home: null, start: { r: r0, c: c0, dir }, theme: snow > cells / 2 ? 'winter' : 'green' };
    }
    /* ⛴️ a ship on water square (r, c): the trip is worked out from the nearest road (as a car's would be), then the ship is
       put on the water there, its bow along the river, steered by hand */
    function startShip(r, c) {
      const no = t => { window.BackseatDrive.whyNot = t; return false; };
      if (!inGrid(r, c) || !waterish(grid[r][c])) return no('⛴️ Ships go on the water: drop it on a water square.');
      const road = nearRoad(r, c);
      S.city = mapCity(road[0], road[1], roadDir(road)); S.role = 'driver'; S.leg = 0; S.screen = 'game'; S.seed = Date.now();
      tunnelInfo = null; document.body.dataset.role = 'driver'; mapView.z = 2.4;
      startDriving();
      const x = c * CELL + CELL / 2, y = r * CELL + CELL / 2, ew = ['E', 'W'].some(d => { const q = [r + DV[d][0], c + DV[d][1]]; return inGrid(...q) && waterish(grid[q[0]][q[1]]); });
      Object.assign(free, { x, y, th: ew ? 0 : Math.PI / 2, steer: 0, under: false, atMouth: false, on: true });
      car.v = 0; car.signal = null; car.waiting = false; wayKey = ''; hideWay();
      renderMode(); renderPark(true); drawCar();
      return true;
    }
    /* 🚁 the helicopter on square (r, c): on its helipad (a roof's, up there), or on the ground in the square's middle */
    function startHeli(r, c) {
      const no = t => { window.BackseatDrive.whyNot = t; return false; };
      if (!inGrid(r, c)) return no('🚁 Drop the helicopter on the map.');
      const road = nearRoad(r, c);
      S.city = mapCity(road[0], road[1], roadDir(road)); S.role = 'driver'; S.leg = 0; S.screen = 'game'; S.seed = Date.now();
      tunnelInfo = null; document.body.dataset.role = 'driver'; mapView.z = 2.4;
      startDriving();
      const pad = ((HouseCity.heliPads && HouseCity.heliPads()) || []).find(p => p.r === r && p.c === c);
      const x = pad ? pad.x : c * CELL + CELL / 2, y = pad ? pad.y : r * CELL + CELL / 2;
      Object.assign(free, { x, y, th: -Math.PI / 2, steer: 0, under: false, atMouth: false, on: true, alt: pad ? pad.h : 0 });
      car.v = 0; car.vh = 0; car.vx = car.vy = car.vs = car.yaw = 0; car.col = 0; car.q = null; car.rr = car.pr = 0; car.auto = null; car.ctl = null; renderAutoLand(); car.rpm = 0; car.signal = null; walk.pad = null; walk.keys = { up: false, down: false, left: false, right: false }; car.waiting = false; wayKey = ''; hideWay();
      renderMode(); renderPark(true); drawCar();
      toast('🚁 Z (⬆️ Up) to lift off, X (⬇️ Down) to come down · arrows / WASD or the pad: the cyclic · Q ↶ E ↷ turn · C 🛬 auto-land');
      return true;
    }
    function startPlane(r, c) {
      const no = t => { window.BackseatDrive.whyNot = t; return false; };
      if (!inGrid(r, c)) return no('✈️ Drop the plane on the map.');
      const road = nearRoad(r, c);
      S.city = mapCity(road[0], road[1], roadDir(road)); S.role = 'driver'; S.leg = 0; S.screen = 'game'; S.seed = Date.now();
      tunnelInfo = null; document.body.dataset.role = 'driver'; mapView.z = 2.4;
      startDriving();
      // on a runway: lined up along it, at the end with the most of it ahead
      const rw = typeof isRunway === 'function' && isRunway(grid[r][c]), ew = rw && (isRunway(liveCell(r, c - 1)) || isRunway(liveCell(r, c + 1))), ns = rw && (isRunway(liveCell(r - 1, c)) || isRunway(liveCell(r + 1, c)));
      let x = c * CELL + CELL / 2, y = r * CELL + CELL / 2, th = -Math.PI / 2;
      if (rw) {
        const run = (dr, dc) => { let n = 0, a = r + dr, b = c + dc; while (isRunway(liveCell(a, b))) { n++; a += dr; b += dc; } return n; };
        if (ew || !ns) { const e = run(0, 1), w = run(0, -1); th = e >= w ? 0 : Math.PI; } else { const so = run(1, 0), no = run(-1, 0); th = so >= no ? Math.PI / 2 : -Math.PI / 2; }
      }
      groundRules = true; const g0 = groundAt(x, y); groundRules = false;
      if (g0 === 'wall' && !rw) return no('✈️ Put the plane down where a car could go: a runway, a road or the grass.');
      Object.assign(free, { x, y, th, steer: 0, under: false, atMouth: false, on: true, alt: 0 });
      car.v = 0; car.spd = 0; car.gam = 0; car.bank = 0; car.thr = 0; car.pq = null; car.rr = car.pr = 0; car.auto = null; renderAutoLand(); car.rpm = 0; car.ctl = null; car.signal = null; walk.pad = null; walk.keys = { up: false, down: false, left: false, right: false }; car.waiting = false; wayKey = ''; hideWay();
      renderMode(); renderPark(true); drawCar();
      toast('✈️ Z: more throttle, X: less · on the runway, fast enough, pull the yoke (↓) to lift off · ← → roll · Q E rudder');
      return true;
    }
    /* 🚶 someone on foot on an empty square (its middle) or a place (at its door, or out in front of it): the trip is
       worked out from the nearest road, as a ship's is */
    function startOnFoot(r, c) {
      const no = t => { window.BackseatDrive.whyNot = t; return false; }, cell = grid[r][c];
      const road = nearRoad(r, c);
      const cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2; let spot = null, th = 0;
      if (cell.kind === 'building') {
        const side = ['S', 'E', 'W', 'N'].find(d => { const q = [r + DV[d][0], c + DV[d][1]]; return inGrid(...q) && isLane(grid[q[0]][q[1]]); }) || 'S';
        const P = HouseCity.doorWalk && HouseCity.doorWalk(r, c, side);
        if (P && P.length > 1) { spot = P[1]; th = Math.atan2(P[1].y - P[0].y, P[1].x - P[0].x); }           // (on the step, out of the door)
        else { spot = { x: cx + DV[side][1] * (CELL / 2 - 4), y: cy + DV[side][0] * (CELL / 2 - 4) }; th = Math.atan2(DV[side][0], DV[side][1]); }
      } else spot = { x: cx, y: cy };
      S.city = mapCity(road[0], road[1], roadDir(road)); S.role = 'driver'; S.leg = 0; S.screen = 'game'; S.seed = Date.now();
      tunnelInfo = null; document.body.dataset.role = 'driver'; mapView.z = 2.4;
      startDriving();
      // somewhere to stand: the spot, or the nearest free one round it
      let at = spot;
      if (walkerBlocked(at.x, at.y)) for (let k = 1, found = false; k < 24 && !found; k++) for (let i = 0; i < 12 && !found; i++) { const a = i / 12 * Math.PI * 2, q = { x: spot.x + Math.cos(a) * k * 1.5, y: spot.y + Math.sin(a) * k * 1.5 }; if (!walkerBlocked(q.x, q.y)) { at = q; found = true; } }
      Object.assign(free, { x: at.x, y: at.y, th, steer: 0, under: false, atMouth: false, on: true });
      car.v = 0; walk.v = 0; walk.dir = null; walk.head = null; wayKey = ''; hideWay();
      renderMode(); renderPark(true); drawCar();
      return true;
    }
    window.BackseatDrive = {
      // drop the car on road square (r, c), facing along the road
      start(r, c) {
        window.BackseatDrive.whyNot = '';
        if (sailing()) return startShip(r, c);
        if (isTrain()) return startTrainAt(r, c);
        if (isPlane()) return startPlane(r, c);
        if (flying()) return startHeli(r, c);
        if (walking() && inGrid(r, c) && (!grid[r][c].kind || grid[r][c].kind === 'building')) return startOnFoot(r, c);        // 🚶 on foot: an empty square, or a place, will do too
        if (!inGrid(r, c) || !isLane(grid[r][c])) return false;
        const ex = roadExits(r, c), dir = ex[0] || 'E';
        S.city = mapCity(r, c, dir); S.role = 'driver'; S.leg = 0; S.screen = 'game'; S.seed = Date.now();
        tunnelInfo = null;
        document.body.dataset.role = 'driver';
        mapView.z = 2.4;
        startDriving();
        renderMode(); renderPark(true);
        return true;
      },
      stop() {
        if (S.screen !== 'game') return;
        stopDriving();
        S.screen = 'off';
        if (window.HouseCity && HouseCity.setObstacles) HouseCity.setObstacles([]);
        if (car.layer) { car.layer.remove(); car.layer = null; }
        car.wagons = []; T = null; clearTrainWay(); if ($('dash')) $('dash').classList.remove('train');
        if (viewEl) viewEl.remove();
        unpark(); align = null; free.on = false; free.under = free.atMouth = false;
        walk.pad = null; walk.v = 0; if ($('dash')) $('dash').classList.remove('walking', 'flying'); input.up = input.down = input.yawL = input.yawR = false;
        delete document.body.dataset.role;
        if (HouseCity.resetMapView) HouseCity.resetMapView();
        if (typeof window.BackseatDrive.onStop === 'function') window.BackseatDrive.onStop();
      },
      get driving() { return S.screen === 'game'; },
      get sailing() { return sailing(); },
      get flying() { return flying(); }, get aircraft() { return aircraft(); },                       // 🚁 the vehicle chosen is the helicopter: it starts anywhere
      get walking() { return walking(); },                    // 🚶 on foot: roads, empty squares and places                    // ⛴️ the vehicle chosen is a ship: it starts on the water
      // for a page that drives the car itself (or watches it): see "a pilot" above
      api: {
        pilot, input, car, free, get train() { return T; },
        lock(on) { locked = !!on; if (locked) releaseAll(); },
        escapeStops(on) { escStops = !!on; },
        // a page's choice of vehicle (and colour) for this visit: not saved as the person's own choice
        // the passenger (the one riding behind, on a motorbike) gets off and back on
        passenger(on) { car.passengerOff = !on; if (car.layer) car.layer.querySelectorAll('[data-passenger]').forEach(e => { e.style.display = on ? '' : 'none'; }); },
        ride(kind, color) {
          if (!VEHICLES[kind]) return;
          const wasWalking = walking();
          opts.vehicle = kind; if (color && COLORS.some(c => c[0] === color)) opts.color = color;
          syncOptions(); restyleCar();
          if (car.sm && S.screen === 'game') { if (walking() && !wasWalking) startWalking(); else if (!walking() && wasWalking) stopWalking(); }
        },
        signal(sg) { car.signal = sg || null; redecide(); renderSignals(); },
        pose: () => (car.sm ? carPose() : null),
        cell: () => (car.sm ? carCell() : null),
        heading() { const p = car.sm && carPose(); if (!p) return null; return Math.abs(p.hx) > Math.abs(p.hy) ? (p.hx > 0 ? 'E' : 'W') : (p.hy > 0 ? 'S' : 'N'); },
        // the next square the assisted car has already chosen to drive into, and the way it goes in ({ r, c, d }), or null
        ahead() {
          if (!car.sm || free.on || align || parkMode) return null;
          const here = carCell();
          let i = 0; car.sm.vertexS.forEach((vs, k) => { if (vs <= car.s) i = k; });
          for (let k = i + 1; k < car.verts.length; k++) {
            const v = car.verts[k];
            if (v.cell && !(v.r === here.r && v.c === here.c)) return { r: v.r, c: v.c, d: headingOf(car.verts[k - 1], v) };
          }
          return null;
        },
        // the square the car will decide about next (a junction ahead), and how far it is from the
        // point where it decides: { r, c, din, ex, dist } — or null (parked, free driving, …)
        upcoming() {
          if (!car.sm || free.on || align || parkMode || car.verts.length < 2) return null;
          const J = lastV(), Pv = car.verts[car.verts.length - 2];
          if (!J.cell || !inGrid(J.r, J.c)) return null;
          const din = headingOf(Pv, J), decideS = car.sm.vertexS[car.verts.length - 1] - CELL / 2 - car.L / 2 - 4;
          return { r: J.r, c: J.c, din, ex: roadExits(J.r, J.c).filter(d => d !== BACK[din]), lots: lotArms(J.r, J.c, din), dist: decideS - car.s };
        },
        allowView(on) { viewWhenLocked = !!on; },
        get view() { return opts.view === 'car' ? 'car' : 'north'; },
        set view(v) { setOpt('view', v === 'car' ? 'car' : 'north'); },
        // the zoom as seen on the screen (car up draws the map smaller and scales it back up)
        setZoom(z) {
          camState.base = z; camState.set = null;
          const K = viewTurns() && !HouseCity.view3d ? ROT_K : 1;
          mapView.z = z * (camState.f || 1) / K; camState.set = mapView.z; camState.K = K;
          applyMapView();
        },
        get timeScale() { return simScale; },
        set timeScale(v) { simScale = Math.max(0, Math.min(1, +v || 0)); },
        exits: (r, c) => (inGrid(r, c) && isLane(grid[r][c]) ? roadExits(r, c) : []),
        isLane: (r, c) => inGrid(r, c) && isLane(grid[r][c]),
        lots: (r, c, din) => lotArms(r, c, din),
        parkOptions: () => (parkMode || free.on || align ? [] : findParkTargets().map(t => ({ place: t.place, side: t.side }))),
        parkAt(place) {
          if (parkMode || free.on || align || !car.sm) return false;
          const t = findParkTargets().find(x => x.place === place || (x.place.r === place.r && x.place.c === place.c));
          if (!t) return false;
          parkTarget = t; parkPick = t.place; parkNow();
          return parkMode === 'in';
        },
        backOut() { backOut(); },
        get parkMode() { return parkMode; },
        get parkedAt() { return car.parkedAt ? car.parkedAt.place : null; },
        get aligning() { return !!align; },
        get waiting() { return !!car.waiting; },
        setFree(on) { setFreeMode(!!on); }
      }
    };
  }

  // for the tests
  window.BackseatDriver = { generateCity: s => generate(s, LEVEL), state: S, car, input, free, walk, walking, readCharacter, opts, setOpt: (k, v) => setOpt(k, v), LEVEL, legManeuvers, park: () => ({ mode: parkMode, target: parkTarget && parkTarget.place, list: parkList.map(t => t.place) }), parkNow, nextParkTarget, _park: { levelOf: (...a) => levelOf(...a), trafficHit: () => trafficHit(), ghost: () => ({ ghost, blockedFor }), findParkTarget, planPark, spaceTarget, curveTo, clear, freeBlocked, groundAt } };
})();
