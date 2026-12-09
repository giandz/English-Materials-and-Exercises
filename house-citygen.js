/* ════════════════════════════════════════════════════════════════════════
   house-citygen.js — seeded city generators for the City Playground engine
   (house-city.js): EASY 8×8, MEDIUM 12×12, HARD 16×16.

   A city number (0–999999) always builds the same city, on any device: the
   Backseat Driver games use it so two students share a city, and the
   playground uses it to build one to look at or change.

     HouseCityGen.generate(number, HouseCityGen.LEVELS.medium) → city (or null)
     HouseCityGen.toCityData(city)            → for HouseCity.loadCity()
     HouseCityGen.streetNamer(number)         → for HouseCity.setStreetNamer()
   ════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  /* ═══════════════ CITY GENERATOR (seed → the same city on every device) ═══════════════
     Everything here is worked out from the city number alone, with its own
     random-number generator (never Math.random), so the driver's screen and the
     passenger's screen build exactly the same streets, places and stops. */
  const DIRS4 = ['N', 'E', 'S', 'W'];
  const DV = { N: [-1, 0], S: [1, 0], E: [0, 1], W: [0, -1] };
  const BACK = { N: 'S', S: 'N', E: 'W', W: 'E' };
  const TO_LEFT = { N: 'W', W: 'S', S: 'E', E: 'N' };
  const TO_RIGHT = { N: 'E', E: 'S', S: 'W', W: 'N' };

  function makeRng(seed) {           // mulberry32
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(arr, rand) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // Road lines across the map: 1–2 squares in from the edge, then every 3rd or
  // 4th square, so each block is one or two places deep and every place in a
  // block touches a road.
  function roadLines(rand, n) {
    const out = [];
    let p = 1 + Math.floor(rand() * 2);
    while (p <= n - 2) { out.push(p); p += 2 + Math.floor(rand() * 2); }
    return out;
  }

  function makeGeo(n) {
    const K = (r, c) => r * n + c;
    const RC = k => [Math.floor(k / n), k % n];
    const inside = (r, c) => r >= 0 && r < n && c >= 0 && c < n;
    // (no closures or arrays made per call: these run thousands of times per city)
    const nbrs = (road, k) => {
      const r = (k / n) | 0, c = k - r * n, o = [];
      if (r > 0 && road.has(k - n)) o.push('N');
      if (c < n - 1 && road.has(k + 1)) o.push('E');
      if (r < n - 1 && road.has(k + n)) o.push('S');
      if (c > 0 && road.has(k - 1)) o.push('W');
      return o;
    };
    const deg = (road, k) => {
      const r = (k / n) | 0, c = k - r * n;
      return (r > 0 && road.has(k - n) ? 1 : 0) + (c < n - 1 && road.has(k + 1) ? 1 : 0) +
        (r < n - 1 && road.has(k + n) ? 1 : 0) + (c > 0 && road.has(k - 1) ? 1 : 0);
    };
    return { n, K, RC, inside, nbrs, deg };
  }

  // Shortest drive from one place to another: from any road square beside
  // `from` to any road square beside `to`. A turn costs a little extra, so of
  // two equally short ways the one with fewer turns wins. No U-turns.
  // net (hard cities): { type: Map(square → 'hw' | 'over' | 'tun'), entr: Map(tunnel → its
  // entrance side), partner: Map(tunnel → the tunnel at the other end) }. A highway is
  // quicker; at an overpass the road and the highway go straight on (no turning);
  // a tunnel is entered by its mouth and comes out of the other tunnel's.
  /* The search itself: Dijkstra over (square, way in) states, with an indexed
     binary heap. It pops the states in exactly the order the first version (a
     list scanned for the lowest cost, the earliest-added first on a tie) did, so
     every city number still builds the same city. A search from one place runs
     once and answers for every place it reaches (routesFrom), in the order it
     found them, so choosing the stops does not search again for each place it
     tries. */
  const DI = { N: 0, E: 1, S: 2, W: 3 }, DN = ['N', 'E', 'S', 'W'];
  function searchFrom(geo, road, from, net) {
    const { n, inside } = geo, N = n * n;
    const T = k => net ? net.type.get(k) : undefined;
    const starts = [];
    DIRS4.forEach(d => { const r = from.r + DV[d][0], c = from.c + DV[d][1]; if (inside(r, c) && road.has(r * n + c) && !T(r * n + c)) starts.push(r * n + c); });
    const S = N * 5, dist = new Float64Array(S).fill(Infinity), seq = new Int32Array(S), prev = new Int32Array(S).fill(-1);
    const done = new Uint8Array(S), pos = new Int32Array(S).fill(-1), heap = [];
    let nseq = 0;
    const less = (a, b) => dist[a] < dist[b] || (dist[a] === dist[b] && seq[a] < seq[b]);
    const up = i => { const x = heap[i]; while (i > 0) { const p = (i - 1) >> 1; if (!less(x, heap[p])) break; heap[i] = heap[p]; pos[heap[i]] = i; i = p; } heap[i] = x; pos[x] = i; };
    const down = i => {
      const x = heap[i], L = heap.length;
      for (;;) {
        let m = 2 * i + 1; if (m >= L) break;
        if (m + 1 < L && less(heap[m + 1], heap[m])) m++;
        if (!less(heap[m], x)) break;
        heap[i] = heap[m]; pos[heap[i]] = i; i = m;
      }
      heap[i] = x; pos[x] = i;
    };
    // a state's place in the queue is its first push: a cheaper cost found later keeps it
    const push = (s, cost, from) => { dist[s] = cost; if (from >= 0) prev[s] = from; if (pos[s] < 0) { seq[s] = nseq++; heap.push(s); up(heap.length - 1); } else up(pos[s]); };
    starts.forEach(k => push(k * 5 + 4, 0, -1));
    const firstAt = new Int32Array(N).fill(-1), firstState = new Int32Array(N).fill(-1);   // the first state popped on each square, and when
    let pops = 0, abortAt = Infinity;
    while (heap.length) {
      const s = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; pos[last] = 0; down(0); }
      pos[s] = -2;
      done[s] = 1;
      const k = (s / 5) | 0, di = s - k * 5, d = di === 4 ? '-' : DN[di], here = pops++;
      if (firstAt[k] < 0) { firstAt[k] = here; firstState[k] = s; }
      const r = (k / n) | 0, c = k - r * n, tk = T(k), ds = dist[s];
      if (tk === 'tun' && d === BACK[net.entr.get(k)]) {            // in at the mouth: through to the other end
        const p = net.partner.get(k);
        if (p == null) continue;
        const pr = (p / n) | 0, pc = p - pr * n, ns = p * 5 + di, cost = ds + Math.abs(pr - r) + Math.abs(pc - c);
        if (dist[ns] === Infinity || cost < dist[ns] - 1e-9) { if (!done[ns]) push(ns, cost, s); }
        continue;
      }
      for (let q = 0; q < 4; q++) {
        const nd = DN[q];
        if (d !== '-' && nd === BACK[d]) continue;
        if (tk === 'over' && d !== '-' && nd !== d) continue;
        if (tk === 'tun' && nd !== net.entr.get(k)) continue;
        const rr = r + DV[nd][0], cc = c + DV[nd][1];
        if (!inside(rr, cc)) continue;
        const kk = rr * n + cc;
        if (!road.has(kk)) continue;
        const tn = T(kk);
        if (tn === 'tun' && nd !== BACK[net.entr.get(kk)]) continue;
        const step = tn === 'hw' && tk === 'hw' ? 0.5 : 1;
        const ns = kk * 5 + q, cost = ds + step + (d !== '-' && nd !== d ? 0.6 : 0);
        if (dist[ns] === Infinity || cost < dist[ns] - 1e-9) { if (!done[ns]) push(ns, cost, s); else { dist[ns] = cost; prev[ns] = s; } }
      }
    }
    return { geo, road, net, starts, firstAt, firstState, prev, abortAt };
  }
  // the way from the search's place to `to`, as routeBetween gives it
  function routeTo(run, to) {
    const { geo, road, net } = run, { n, inside } = geo;
    if (!run.starts.length) return null;
    const T = k => net ? net.type.get(k) : undefined;
    let best = -1, at = Infinity;
    DIRS4.forEach(d => {
      const r = to.r + DV[d][0], c = to.c + DV[d][1], k = r * n + c;
      if (!inside(r, c) || !road.has(k) || T(k)) return;
      const f = run.firstAt[k];
      if (f >= 0 && f < at) { at = f; best = run.firstState[k]; }
    });
    if (best < 0 || at > run.abortAt) return null;
    const path = [];
    for (let s = best; s >= 0; s = run.prev[s]) { const k = (s / 5) | 0; path.unshift({ r: (k / n) | 0, c: k % n }); }
    return path;
  }
  function routeBetween(geo, road, from, to, net) {
    return routeTo(searchFrom(geo, road, from, net), to);
  }
  // one search per place, kept while the map stays the same
  function router(geo, road, net) {
    const runs = new Map();
    return (from, to) => {
      let run = runs.get(from);
      if (!run) { run = searchFrom(geo, road, from, net); runs.set(from, run); }
      return routeTo(run, to);
    };
  }

  function connected(geo, road, links) {
    if (!road.size) return false;
    const n = geo.n, seen = new Uint8Array(n * n), q = [];
    const first = road.values().next().value;
    let count = 0;
    const see = m => { if (!seen[m]) { seen[m] = 1; count++; q.push(m); } };
    see(first);
    while (q.length) {
      const k = q.pop(), r = (k / n) | 0, c = k - r * n;
      if (r > 0 && road.has(k - n)) see(k - n);
      if (c < n - 1 && road.has(k + 1)) see(k + 1);
      if (r < n - 1 && road.has(k + n)) see(k + n);
      if (c > 0 && road.has(k - 1)) see(k - 1);
      if (links && links.has(k)) see(links.get(k));
    }
    return count === road.size;
  }

  // places with a parking lot next door instead of spaces in front (as the engine's NO_FRONT_PARKING)
  const LOT_PLACES = ['🏥', '🏫', '🏬', '🏣', '🏨', '🌳'];          // (and a park: no spaces in front of the trees)
  const TUN_ENT = { N: 'tunnel-n', S: 'tunnel-s', E: 'tunnel-e', W: 'tunnel-w' };

  function generateCity(seedNum, L) {
    const rand = makeRng((seedNum * 2654435761) ^ L.salt);
    const n = L.size, geo = makeGeo(n), { K, RC } = geo;
    for (let attempt = 0; attempt < (L.attempts || 80); attempt++) {
      const rows = roadLines(rand, n), cols = roadLines(rand, n);
      let road = new Set();
      // a river and a railroad (medium and up): each straight across the map
      // between two road lines, so the roads cross them — on a few bridges and
      // level crossings; the other roads stop at the water or the tracks
      let river = null, railway = null, hwy = null;
      const lineAt = (used, lo, hi, avoid) => {
        const opts = [];
        for (let i = lo; i <= hi; i++) if (!used.includes(i) && !(avoid && avoid(i))) opts.push(i);
        return opts.length ? opts[Math.floor(rand() * opts.length)] : null;
      };
      // HARD: a highway along one of the road lines, edge to edge; the river and the
      // railroad then run the same way as it (a highway has no bridges or crossings)
      if (L.highway) {
        const horiz = rand() < 0.5, lines = (horiz ? rows : cols).filter(i => i >= 4 && i <= n - 5);
        if (!lines.length) continue;
        hwy = { horiz, k: lines[Math.floor(rand() * lines.length)] };
      }
      if (L.river) {
        const horiz = hwy ? hwy.horiz : rand() < 0.5, k = lineAt(horiz ? rows : cols, 2, n - 3, i => hwy && Math.abs(i - hwy.k) < 3);
        if (k == null) continue;
        river = { horiz, k };
      }
      if (L.rail) {
        const horiz = hwy ? hwy.horiz : river ? (rand() < 0.65 ? !river.horiz : river.horiz) : rand() < 0.5;
        const k = lineAt(horiz ? rows : cols, 1, n - 2, i => (river && river.horiz === horiz && Math.abs(i - river.k) < 3) || (hwy && Math.abs(i - hwy.k) < 3));
        if (k == null) continue;
        railway = { horiz, k };
      }
      const onLine = (line, k) => { const [r, c] = RC(k); return line.horiz ? r === line.k : c === line.k; };
      rows.forEach(r => { for (let c = 0; c < n; c++) road.add(K(r, c)); });
      cols.forEach(c => { for (let r = 0; r < n; r++) road.add(K(r, c)); });

      // the stretches of road between crossings (and from the last crossing to the edge)
      const segs = [];
      const cut = (line, across, horiz) => {
        const br = [-1].concat(across, [n]);
        for (let i = 0; i < br.length - 1; i++) {
          const a = br[i] + 1, b = br[i + 1] - 1;
          if (a > b) continue;
          const cells = [];
          for (let j = a; j <= b; j++) cells.push(horiz ? K(line, j) : K(j, line));
          segs.push({ cells, stub: br[i] === -1 || br[i + 1] === n });
        }
      };
      rows.forEach(r => cut(r, cols, true));
      cols.forEach(c => cut(c, rows, false));

      // take some stretches away for corners, T-junctions and dead ends,
      // as long as every road still joins up
      shuffled(segs, rand).forEach(s => {
        if (rand() >= (s.stub ? L.dropStub : L.dropInner)) return;
        if (hwy && s.cells.some(k => onLine(hwy, k))) return;             // the highway stays whole
        const trial = new Set(road);
        s.cells.forEach(k => trial.delete(k));
        // a square left with no road beside it goes too (only a neighbour of the stretch can be one)
        s.cells.forEach(k => {
          const r = (k / n) | 0, c = k - r * n;
          [r > 0 ? k - n : -1, c < n - 1 ? k + 1 : -1, r < n - 1 ? k + n : -1, c > 0 ? k - 1 : -1].forEach(m => { if (m >= 0 && trial.has(m) && !geo.deg(trial, m)) trial.delete(m); });
        });
        if (trial.size >= n * 2 && connected(geo, trial)) road = trial;
      });

      // the river and the railroad cut across: some crossings stay (bridges,
      // level crossings), the others are taken away
      const water = new Set(), track = new Set(), special = new Map();
      const lay = (line, set) => { for (let j = 0; j < n; j++) set.add(line.horiz ? K(line.k, j) : K(j, line.k)); };
      // `other`: the line crossing this one (the railroad across the river, say):
      // at least one crossing on each side of it, so neither half of the city
      // is only reached the long way round
      const keepSome = (line, range, name, other) => {
        const xs = [...road].filter(k => { const [r, c] = RC(k); return line.horiz ? r === line.k : c === line.k; });
        const want = range[0] + Math.floor(rand() * (range[1] - range[0] + 1)), mixed = shuffled(xs, rand);
        const first = [];
        if (other && other.horiz !== line.horiz) {
          const sideOf = k => { const [r, c] = RC(k); return (other.horiz ? r : c) < other.k; };
          [true, false].forEach(sd => { const k = mixed.find(x => sideOf(x) === sd); if (k != null) first.push(k); });
        }
        const keep = new Set(first.concat(mixed.filter(k => !first.includes(k))).slice(0, Math.max(want, first.length)));
        xs.forEach(k => { if (keep.has(k)) { special.set(k, name); water.delete(k); track.delete(k); } else road.delete(k); });
      };
      if (river) { lay(river, water); keepSome(river, L.bridges, river.horiz ? 'bridge-v' : 'bridge-h', railway); }      // (a bridge is named by its road)
      if (railway) {
        lay(railway, track);
        keepSome(railway, L.crossings, railway.horiz ? 'railcross-h' : 'railcross-v', river);                        // (a crossing by its track)
        if (river) track.forEach(k => { if (water.has(k)) { water.delete(k); special.set(k, railway.horiz ? 'railbridge-h' : 'railbridge-v'); } });
      }
      if (river || railway) {
        let changed = true;                 // no road square left on its own
        while (changed) { changed = false; road.forEach(k => { if (!geo.nbrs(road, k).length) { road.delete(k); special.delete(k); changed = true; } }); }
        if (!connected(geo, road)) continue;
      }
      // the highway: its squares, the roads it crosses going under it (overpasses),
      // and two interchanges where they meet it
      const net = { type: new Map(), entr: new Map(), partner: new Map() }, hwSet = new Set(), runway = [], keepClear = new Set(), hill = new Set();
      let airport = null;
      if (hwy) {
        const line = [...road].filter(k => onLine(hwy, k));
        line.forEach(k => { hwSet.add(k); net.type.set(k, 'hw'); });
        const across = line.filter(k => { const [r, c] = RC(k); return DIRS4.some(d => (hwy.horiz ? DV[d][0] : DV[d][1]) && road.has(K(r + DV[d][0], c + DV[d][1])) && geo.inside(r + DV[d][0], c + DV[d][1])); });
        // a road that only meets the highway (from one side) always joins it there;
        // of the roads that cross it, a couple join it and the others go under
        const bothSides = k => { const [r, c] = RC(k); return (hwy.horiz ? ['N', 'S'] : ['E', 'W']).every(d => { const rr = r + DV[d][0], cc = c + DV[d][1]; return !geo.inside(rr, cc) || road.has(K(rr, cc)); }); };
        const crossing = across.filter(bothSides);
        const inter = new Set(shuffled(crossing, rand).slice(0, L.interchanges || 2));
        across.forEach(k => { if (bothSides(k) && !inter.has(k)) { net.type.set(k, 'over'); special.set(k, hwy.horiz ? 'overpass-h' : 'overpass-v'); hwSet.delete(k); } });
        if (across.length - crossing.length + inter.size < 1) continue;
      }
      // a tunnel: an avenue (across the highway's way) dives under a hill — and under
      // the street it crossed there — and comes out two blocks on
      if (L.tunnel) {
        const lines = hwy ? (hwy.horiz ? cols : rows) : cols, ups = hwy ? (hwy.horiz ? rows : cols) : rows, alongHoriz = !!(hwy && !hwy.horiz);
        const specialLines = [hwy, river, railway].filter(Boolean);
        let made = false;
        for (const ln of shuffled(lines, rand)) {
          for (let i = 0; i + 2 < ups.length && !made; i++) for (const span of [2, 3]) {
            if (made || i + span >= ups.length) continue;
            const R1 = ups[i], R3 = ups[i + span], a = R1 + 1, b = R3 - 1;
            if (b - a < 2 || specialLines.some(s => s.k === a || s.k === b || s.k === R1 || s.k === R3)) continue;
            const at = j => alongHoriz ? K(ln, j) : K(j, ln);      // squares along the avenue
            let whole = true;
            for (let j = R1; j <= R3; j++) if (!road.has(at(j)) || ((j <= a || j >= b) && special.has(at(j)))) whole = false;
            if (!whole) continue;
            // underground: the avenue goes; the streets above stay, and so do the
            // river, the railroad and the highway it passes under
            const trial = new Set(road), back = [];
            for (let j = a + 1; j < b; j++) {
              const k = at(j), sl = specialLines.find(s => s.k === j);
              if (sl) { trial.delete(k); back.push([k, sl]); }
              else if (!ups.includes(j)) trial.delete(k);
            }
            back.forEach(([k, sl]) => { if (sl === hwy) trial.add(k); });
            const links = new Map([[at(a), at(b)], [at(b), at(a)]]);
            if (!connected(geo, trial, links)) continue;
            road = trial;
            back.forEach(([k, sl]) => {
              special.delete(k);
              if (sl === river) water.add(k);
              else if (sl === railway) track.add(k);
              else if (sl === hwy) { hwSet.add(k); net.type.set(k, 'hw'); }
            });
            const fwd = alongHoriz ? 'E' : 'S', bk = BACK[fwd];
            special.set(at(a), TUN_ENT[bk]); special.set(at(b), TUN_ENT[fwd]);       // each open towards the road it is entered from
            net.type.set(at(a), 'tun'); net.type.set(at(b), 'tun');
            net.entr.set(at(a), bk); net.entr.set(at(b), fwd);
            net.partner.set(at(a), at(b)); net.partner.set(at(b), at(a));
            for (let j = a + 1; j < b; j++) {
              hill.add(at(j));
              [-1, 1].forEach(o => { const rr = alongHoriz ? ln + o : j, cc = alongHoriz ? j : ln + o; if (geo.inside(rr, cc)) hill.add(K(rr, cc)); });
            }
            made = true;
          }
          if (made) break;
        }
        if (!made) continue;
      }
      // an airport: a runway along the edge of the map (the same way as the highway),
      // with the ✈️ terminal beside it and a road to it
      if (L.airport) {
        const busyLines = [hwy, river, railway].filter(Boolean);
        const ends = [];
        [true, false].forEach(H => {
          const lines = H ? rows : cols;
          const par = busyLines.filter(l => l.horiz === H).map(l => l.k);
          [[0, 1], [n - 1, n - 2]].forEach(([e, inn]) => { if (!lines.includes(inn) && !par.includes(inn) && !par.includes(e)) ends.push({ H, e, in: inn }); });
        });
        if (!ends.length) continue;
        const len = L.runway || 4;
        const opts = [];
        ends.forEach(o => {
          const at = (line, j) => o.H ? K(line, j) : K(j, line);
          const cross = busyLines.filter(l => l.horiz !== o.H).map(l => l.k);       // lines running into this edge
          for (let s = 1; s + len <= n - 1; s++) {
            let okSpan = true;
            for (let j = s - 1; j <= s + len; j++) if (cross.includes(j)) okSpan = false;
            if (!okSpan) continue;
            for (let j = s; j < s + len; j++) {
              const k = at(o.in, j);
              if (road.has(k) || special.has(k) || water.has(k) || track.has(k)) continue;
              const [r, c] = RC(k);
              const byRoad = DIRS4.some(d => { const rr = r + DV[d][0], cc = c + DV[d][1]; return geo.inside(rr, cc) && road.has(K(rr, cc)) && !net.type.get(K(rr, cc)) && K(rr, cc) !== at(o.e, j); });
              if (byRoad) opts.push({ o, s, j, at });
            }
          }
        });
        if (!opts.length) continue;
        const pick = opts[Math.floor(rand() * opts.length)], { o, at } = pick;
        for (let j = pick.s; j < pick.s + len; j++) {
          const k = at(o.e, j);
          road.delete(k); special.delete(k); net.type.delete(k);
          runway.push(k);
          keepClear.add(at(o.in, j));
        }
        let changed = true;
        while (changed) { changed = false; road.forEach(k => { if (!geo.nbrs(road, k).length && !net.partner.has(k)) { road.delete(k); special.delete(k); net.type.delete(k); changed = true; } }); }
        if (!connected(geo, road, net.partner)) continue;
        const [ar, ac] = RC(at(o.in, pick.j));
        airport = { sym: L.airport[0], name: L.airport[1], r: ar, c: ac };
      }
      // roundabouts at some crossings, and cul-de-sacs at the end of some dead-end streets
      if (L.roundabouts || L.culdesacs) {
        const plain = k => road.has(k) && !special.has(k) && !net.type.get(k);
        const nb = k => { const [r, c] = RC(k); return DIRS4.map(d => [r + DV[d][0], c + DV[d][1]]).filter(([rr, cc]) => geo.inside(rr, cc)).map(([rr, cc]) => K(rr, cc)); };
        const ringish = k => special.get(k) === 'roundabout' || special.get(k) === 'culdesac';
        const rbs = shuffled([...road].filter(k => plain(k) && geo.nbrs(road, k).length >= 3 && nb(k).filter(x => road.has(x)).every(x => plain(x) && !nb(x).some(ringish))), rand);
        let made = 0;
        for (const k of rbs) {
          if (made >= (L.roundabouts || 0)) break;
          if (nb(k).some(x => ringish(x) || nb(x).some(ringish))) continue;    // not too close to another
          special.set(k, 'roundabout'); made++;
        }
        const edgeOf = k => { const [r, c] = RC(k); return r === 0 || c === 0 || r === n - 1 || c === n - 1; };
        let cds = 0;
        for (const k of shuffled([...road].filter(k => plain(k) && geo.nbrs(road, k).length === 1 && !edgeOf(k)), rand)) {
          if (cds >= (L.culdesacs || 0)) break;
          const back = nb(k).find(x => road.has(x));
          if (!back || !plain(back) || ringish(back)) continue;
          special.set(k, 'culdesac'); cds++;
        }
      }
      const blocked = k => road.has(k) || water.has(k) || track.has(k) || special.has(k) || runway.includes(k) || keepClear.has(k);

      // places go on squares beside a road
      const cand = [];
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (blocked(K(r, c))) continue;
        if (DIRS4.some(d => { const rr = r + DV[d][0], cc = c + DV[d][1]; return geo.inside(rr, cc) && road.has(K(rr, cc)) && !net.type.get(K(rr, cc)); })) cand.push({ r, c });
      }
      if (cand.length < L.nPlaces + 6) continue;
      // not too much empty land: most squares should be a road or beside one
      if (n * n - road.size - water.size - track.size - cand.length > n * n * L.maxEmpty) continue;
      // and some real junctions to give directions at
      if ([...road].filter(k => geo.nbrs(road, k).length >= 3 && !net.type.get(k)).length < L.minJunctions) continue;
      let spots = shuffled(cand, rand);
      // the train station: beside the track (and a road)
      let station = null;
      if (railway && L.station) {
        const s = spots.find(p => DIRS4.some(d => track.has(K(p.r + DV[d][0], p.c + DV[d][1])) && geo.inside(p.r + DV[d][0], p.c + DV[d][1])));
        if (!s) continue;
        station = Object.assign({ sym: L.station[0], name: L.station[1] }, s);
        spots = spots.filter(p => p !== s);
      }
      const home = Object.assign({ sym: L.home[0], name: L.home[1], home: true }, spots[0]);
      const extra = (station ? 1 : 0) + (airport ? 1 : 0);
      const places = shuffled(L.places, rand).slice(0, L.nPlaces - extra).map((p, i) => Object.assign({ sym: p[0], name: p[1] }, spots[i + 1]));
      if (station) places.push(station);
      if (airport) places.push(airport);
      const nPl = places.length;
      // big places (hospital, school, big stores) have no parking spaces of
      // their own: each gets a parking lot next door, on a square beside a road
      const lots = [];
      let lotsOk = true;
      const free0 = spots.slice(nPl + 1 - extra);
      places.forEach(p => {
        if (!LOT_PLACES.includes(p.sym) || !lotsOk) return;
        const opts = free0.filter(s => !lots.includes(s) && Math.abs(s.r - p.r) + Math.abs(s.c - p.c) === 1);
        if (!opts.length) { lotsOk = false; return; }
        lots.push(opts[Math.floor(rand() * opts.length)]);
      });
      if (!lotsOk) continue;
      const fillers = [];
      free0.filter(s => !lots.includes(s)).forEach(s => { const x = rand(); if (x < L.fillerChance) fillers.push(Object.assign({ sym: x < L.fillerChance * 0.75 ? L.fillers[0] : L.fillers[1] }, s)); });

      // the stops: a different place each time, never just next door
      const stops = [];
      const routeBetween = router(geo, road, net);          // (shadows the one above: same answers, one search per place)
      let cur = home, ok = true, pool = places.slice();
      for (let i = 0; i < L.nStops; i++) {
        const order = shuffled(pool, rand);
        let pickP = null;
        for (const p of order) { const rt = routeBetween(cur, p); if (rt && rt.length >= L.minLeg) { pickP = p; break; } }
        if (!pickP) pickP = order.find(p => routeBetween(cur, p));
        if (!pickP) { ok = false; break; }
        stops.push(pickP); pool = pool.filter(p => p !== pickP); cur = pickP;
      }
      if (!ok) continue;
      stops.push(home);                                   // …and back home at the end
      const legs = stops.map((s, i) => routeBetween(i ? stops[i - 1] : home, s));
      if (legs.some(l => !l || l.length < 1)) continue;
      const r0 = legs[0], a = r0[0], b = r0[1] || r0[0];
      const startDir = b.r < a.r ? 'N' : b.r > a.r ? 'S' : b.c > a.c ? 'E' : b.c < a.c ? 'W' : DIRS4.find(d => road.has(K(a.r + DV[d][0], a.c + DV[d][1]))) || 'E';
      return {
        n, road: [...road].map(k => { const [r, c] = RC(k); return special.has(k) ? { r, c, special: special.get(k) } : hwSet.has(k) ? { r, c, highway: true } : { r, c }; }),
        runway: runway.map(k => { const [r, c] = RC(k); return { r, c }; }),
        hill: [...hill].map(k => { const [r, c] = RC(k); return { r, c }; }),
        water: [...water].map(k => { const [r, c] = RC(k); return { r, c }; }),
        track: [...track].map(k => { const [r, c] = RC(k); return { r, c }; }),
        railBridges: [...special].filter(([k]) => !road.has(k)).map(([k, sp]) => { const [r, c] = RC(k); return { r, c, special: sp }; }),
        home, places, fillers, lots: lots.map(s => ({ r: s.r, c: s.c })), stops, legs, start: { r: a.r, c: a.c, dir: startDir }
      };
    }
    return null;
  }

  // What the GPS shows for a leg: where it starts, the turns in order, and
  // which side the place is on. Each step says which square it is on and which
  // way the car is going there, so the page can look up the street name.
  function legManeuvers(leg, dest) {
    const dirs = [];
    for (let i = 1; i < leg.length; i++) {
      const a = leg[i - 1], b = leg[i];
      dirs.push(b.r < a.r ? 'N' : b.r > a.r ? 'S' : b.c > a.c ? 'E' : 'W');
    }
    const axis = d => (d === 'E' || d === 'W') ? 'EW' : 'NS';
    const turns = [];
    for (let i = 1; i < dirs.length; i++) {
      const t = dirs[i] === TO_LEFT[dirs[i - 1]] ? 'L' : dirs[i] === TO_RIGHT[dirs[i - 1]] ? 'R' : null;
      if (t) turns.push({ t, i, at: leg[i + 1], axis: axis(dirs[i]) });     // the road turned onto (i: the square where it turns)
    }
    let side = null;
    const last = leg[leg.length - 1], d = dirs[dirs.length - 1];
    if (d) {
      const toDest = dest.r < last.r ? 'N' : dest.r > last.r ? 'S' : dest.c > last.c ? 'E' : 'W';
      side = toDest === TO_LEFT[d] ? 'L' : toDest === TO_RIGHT[d] ? 'R' : 'A';
    }
    return { turns, side, first: dirs[0] ? { at: leg[0], axis: axis(dirs[0]) } : null, lastRoad: d ? { at: last, axis: axis(d) } : null };
  }

  const EASY_PLACES = [
    ['🏫', 'school'], ['🍞', 'bakery'], ['🌳', 'park'], ['🏦', 'bank'],
    ['☕', 'café'], ['💊', 'pharmacy'], ['🏥', 'hospital'], ['🧸', 'toy store'],
    ['👟', 'shoe store'], ['🍦', 'ice cream shop'], ['🐶', 'pet shop'], ['⛪', 'church']
  ];
  const MEDIUM_PLACES = EASY_PLACES.concat([
    ['🧰', 'hardware store'], ['🍫', 'candy store'], ['🎁', 'gift shop'], ['🎈', 'party store'],
    ['🍰', 'cake shop'], ['🏪', 'convenience store'], ['🍕', 'pizzeria'], ['🎮', 'game store'],
    ['💇', 'hair salon'], ['🐟', 'fish market']
  ]);
  const LEVELS = {
    easy: {
      key: 'easy', size: 8, salt: 0x0E45E,
      nPlaces: 9,            // places on the map with a name
      nStops: 5,             // stops before going back home
      minLeg: 4,             // a leg is at least this many road squares long
      dropStub: 0.55,        // chance a road running off the map is taken away
      dropInner: 0.22,       // chance a stretch between two crossings is taken away
      maxEmpty: 0.16,        // at most this much of the map far from any road
      minJunctions: 4,
      fillerChance: 0.6,     // houses and offices on the other roadside squares
      home: ['🏡', 'home'],
      fillers: ['🏠', '🏢'],
      places: EASY_PLACES
    },
    // MEDIUM: 12×12, a river with a few bridges, a railroad with level
    // crossings and a train station, traffic (cars, buses, trains, people) and
    // traffic lights, and more places
    medium: {
      key: 'medium', size: 12, salt: 0x3ED1A,
      nPlaces: 14, nStops: 6, minLeg: 6,
      dropStub: 0.5, dropInner: 0.18, maxEmpty: 0.12, minJunctions: 8,
      fillerChance: 0.65,
      river: true, bridges: [2, 3],          // how many roads cross the river (bridges)
      rail: true, crossings: [2, 3],         // … and the railroad (level crossings)
      station: ['🚉', 'train station'],
      roundabouts: 1, culdesacs: 2,
      traffic: true,
      home: ['🏡', 'home'],
      fillers: ['🏠', '🏢'],
      places: MEDIUM_PLACES
    },
    // HARD: 16×16, everything — a highway (with overpasses and two interchanges),
    // a tunnel under a hill, an airport with its runway, the river and the railroad,
    // traffic, and the full range of places
    hard: {
      key: 'hard', size: 16, salt: 0x4A7D5, attempts: 250,
      nPlaces: 18, nStops: 7, minLeg: 7,
      dropStub: 0.45, dropInner: 0.15, maxEmpty: 0.2, minJunctions: 10,
      fillerChance: 0.7,
      highway: true, interchanges: 2,
      river: true, bridges: [2, 3],
      rail: true, crossings: [2, 3],
      station: ['🚉', 'train station'],
      tunnel: true,
      airport: ['✈️', 'airport'], runway: 4,
      roundabouts: 2, culdesacs: 3,
      traffic: true,
      home: ['🏡', 'home'],
      fillers: ['🏠', '🏢'],
      places: MEDIUM_PLACES
    }
  };

  /* ═══════════════ TERRAIN (every level) ═══════════════
     The ground colour, from the city number too (its own random numbers, so the
     streets and places don't change): a green city with a patch of dirt or two, a
     meadow with more, a sandy desert town, or a snowy winter one. Sandy banks
     along the river, and the hill over a tunnel. (The engine draws it; the game
     also drives a little differently on it — slower on sand and snow, less grip
     in the snow.) */
  const THEMES = ['green', 'green', 'meadow', 'desert', 'winter'];
  function makeTerrain(city, seedNum, L) {
    const rnd = makeRng((seedNum * 40503) ^ L.salt ^ 0x7E44A1), n = city.n;
    const theme = THEMES[Math.floor(rnd() * THEMES.length)];
    const base = theme === 'desert' ? 'sand' : theme === 'winter' ? 'snow' : null;
    const t = Array.from({ length: n }, () => new Array(n).fill(base));
    const blob = (kind, count, r0, r1) => {
      for (let i = 0; i < count; i++) {
        const cr = rnd() * n, cc = rnd() * n, rad = r0 + rnd() * (r1 - r0);
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (Math.hypot(r + 0.5 - cr, c + 0.5 - cc) < rad) t[r][c] = kind;
      }
    };
    if (theme === 'green') blob('dirt', 1, 1.2, 2);
    if (theme === 'meadow') blob('dirt', 4, 1.5, 2.6);
    if (theme === 'desert') blob('dirt', 2, 1.2, 2.2);
    if (theme !== 'winter') (city.water || []).forEach(p => DIRS4.forEach(d => {
      const r = p.r + DV[d][0], c = p.c + DV[d][1];
      if (r >= 0 && c >= 0 && r < n && c < n) t[r][c] = 'sand';
      t[p.r][p.c] = 'sand';
    }));
    (city.hill || []).forEach(p => { t[p.r][p.c] = theme === 'winter' ? 'snow' : 'dirt'; });
    const cells = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (t[r][c]) cells.push({ r, c, terrain: t[r][c] });
    return { theme, cells };
  }
  // the generator, with the ground added
  function generate(seedNum, L) {
    const city = generateCity(seedNum, L);
    if (!city) return null;
    const tr = makeTerrain(city, seedNum, L);
    city.theme = tr.theme; city.terrain = tr.cells;
    return city;
  }

  // a generated city in the engine's own format (HouseCity.loadCity)
  function toCityData(city) {
    const cells = [];
    city.road.forEach(p => cells.push(p.special ? { r: p.r, c: p.c, kind: 'special', special: p.special }
      : p.highway ? { r: p.r, c: p.c, kind: 'highway' } : { r: p.r, c: p.c, kind: 'road' }));
    (city.water || []).forEach(p => cells.push({ r: p.r, c: p.c, kind: 'river' }));
    (city.track || []).forEach(p => cells.push({ r: p.r, c: p.c, kind: 'rail' }));
    (city.railBridges || []).forEach(p => cells.push({ r: p.r, c: p.c, kind: 'special', special: p.special }));
    (city.lots || []).forEach(p => cells.push({ r: p.r, c: p.c, kind: 'special', special: 'parking' }));
    (city.runway || []).forEach(p => cells.push({ r: p.r, c: p.c, kind: 'special', special: 'runway' }));
    city.places.concat(city.fillers, [city.home]).forEach(p => cells.push({ r: p.r, c: p.c, kind: 'building', symbol: p.sym }));
    return { cols: city.n, rows: city.n, cells, labels: [], paths: [], terrain: (city.terrain || []).slice() };
  }
  // street names from the city number: the streets get names in a shuffled
  // order, the avenues are numbered from the left (1st Ave., 2nd Ave.…)
  function streetNamer(seedNum) {
    const HC = window.HouseCity || {}, names = HC.STREET_NAMES || [], aves = HC.AVENUE_NAMES || [];
    const words = shuffled(names, makeRng(seedNum ^ 0x5717EE7));
    return (kind, i) => kind === 'street' ? words[i % words.length] : aves[i % aves.length];
  }

  window.HouseCityGen = {
    LEVELS, generate, generateCity, makeTerrain, toCityData, streetNamer, legManeuvers, routeBetween,
    makeRng, shuffled, LOT_PLACES, DIRS4, DV, BACK, TO_LEFT, TO_RIGHT
  };
})();
