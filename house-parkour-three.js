/* ══════════════════════════════════════════════════════════════════════════
   house-parkour-three.js — parkour for the playground's pedestrian (house-people-three.js).

   Two parts, each usable without the other:

     HouseParkour.world(boxes, { pools, slopes })   the place: solid boxes in metres, y up. It works out by itself
         every edge that can be held (edges), and answers what is under, over and ahead of a point.
         HouseParkour.fromScene(engine, pieces)     the same from a House Builder's own scene (engine.scene3D()),
         so anything built there can be climbed: walls, roofs, furniture, and house-parkour-pieces.js's pieces.
     HouseParkour.runner(world, { look, crowd })    the person: step(dt, input) moves them, draw() says how they look
         now (what crowd.draw takes). No three.js in it: it runs in Node too (that is how it is tested).
         input  { x, y (−1 … 1: right, forward, as the camera sees it; holding on to something: along it, and up or down),
                  cam (the camera's yaw), run, crouchHeld, jump, crouch, prone, drop, eject, emote ('hail' or 'talk') }
                (jump … eject: true only on the frame they are pressed)
         runner.on(name, detail)   called with the name of each move as it starts
     (house-parkour-game.js has the view, its camera, the controls and the clock)

   ── the moves ──
     On the ground   everything the playground's walker does: walk, jog, run, crouch, crawl (low and high), getting up and
                     down, hop, leap, dive roll, dive to the ground, swim (treading water, breaststroke, front crawl)
     Over things     step vault, speed vault, kong vault; climbing onto things
     Edges           hang from any edge: the feet on the wall where there is a wall for them (braced), by the hands only where
                     there is none (free hang, slower); shimmy along it, round its corners and across to the next edge, higher, lower
                     or beside; climb up, drop, leap sideways or up; back eject: jump back to an edge opposite; side eject: along the wall
     Hanging ropes   climb up and down, swing (they really swing: the weight, the length and the push count), let go
     Ropes on walls  (pkvropew) climb up and down, rappel down in jumps; one hand on the rope and running on the wall, to and fro in an arc; side eject
     Bars and ropes  swing and let go, crawling along under a rope upside down, monkey bars, walking along them, hanging from them
     Walls           wall run along, wall run up (the boost to reach a high edge), tic tac (bouncing off), wall shimmy on a
                     narrow ledge, the climbing wall, ladders and poles
     Low gaps        crouches, crawls or slides under by itself
     Landing         a roll after a long fall; a soft mat

   ── poses ──
   Every pose is a "rig": the joint angles of the walker's animation editor (walker-keyframes-3d.html), so the timed moves are
   clips in the same format: HouseParkour.CLIPS (also put with HousePeople3D.CLIPS, for the editor to open). A clip saved
   there takes the place of the one here: HouseParkour.setClip('kongVault', json). The hands and feet that hold something are then
   put exactly on it (inverse kinematics), whoever the person is and whatever they hold: runner.contacts says where, for
   other figures (the full-detail characters) to do the same.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const PX = 1.75 / 405;                                   // metres per px of the 405 px figure
  const RAD = Math.PI / 180, TAU = 2 * Math.PI;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, f) => a + (b - a) * f, smooth = f => { f = clamp(f, 0, 1); return f * f * (3 - 2 * f); };
  const wrap = a => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
  const G = 12.5;                                          // (a little more than the real thing: jumps feel less floaty)

  /* ═══════════════ THE WORLD ═══════════════ */
  const DRAWN_ONLY = new Set(['none', 'pkhold', 'pkhold2', 'pkhold3', 'pkflag', 'pkiron']);
  const PAD = { pkstart: 'start', pkcheck: 'check', pkfinish: 'finish' };
  function world(list, o) {
    o = o || {};
    const boxes = [], ropes = [], pads = [], slopes = o.slopes || [], pools = o.pools || [];
    list.forEach(b => {
      if (DRAWN_ONLY.has(b.m) || !(b.x1 - b.x0 > 0.004 && b.z1 - b.z0 > 0.004)) return;
      if (PAD[b.m]) { if (b.y1 - b.y0 < 0.2) pads.push({ kind: PAD[b.m], x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, y: b.y1, x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, dir: b.dir || 0 }); return; }
      if (/^pkvrope/.test(b.m)) { ropes.push({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, top: b.y1, len: b.y1 - b.y0, tx: 0, tz: 0, vx: 0, vz: 0, held: 0, by: /w$/.test(b.m) }); return; }
      boxes.push(Object.assign({ i: boxes.length }, b));
    });
    /* a grid of 1 m squares, to find the boxes near a point quickly */
    /* doors and gates: the leaf turns about its hinge from O0 (shut, lying along ds) to O1 (open, standing out along dn); a: how far
       open (0-1), to: where it is going, a0: how the house has it. A box in the way while it is shut, another while it stands open.
       A revolving door (rev) has its middle at c, and a is the angle its wings are at */
    const doors = (o.doors || []).map((d, i) => {
      d = Object.assign({ i, th: 0.05, a: 0, rate: 1.7, v: 0 }, d); d.a0 = d.to = d.a; const bx = (O, u) => { const e = [O[0] + u[0] * d.W, O[1] + u[1] * d.W], t = d.th / 2, px = Math.abs(u[1]) * t, pz = Math.abs(u[0]) * t; return { x0: Math.min(O[0], e[0]) - px, x1: Math.max(O[0], e[0]) + px, z0: Math.min(O[1], e[1]) - pz, z1: Math.max(O[1], e[1]) + pz, y0: d.y, y1: d.y + d.h, m: 'door', door: d }; };
      if (d.rev) { d.a = d.a0 = d.to = 0; d.shut = { x0: d.c[0] - 0.4, x1: d.c[0] + 0.4, z0: d.c[1] - 0.4, z1: d.c[1] + 0.4, y0: d.y, y1: d.y + d.h, m: 'door', door: d }; d.wide = null; d.mid = d.c; }
      else { d.shut = bx(d.O0, d.ds); d.wide = bx(d.O1, d.dn); d.shut.off = d.a > 0.12; d.wide.off = d.a < 0.92 || !!d.win && !d.low; d.mid = [d.O0[0] + d.ds[0] * d.W / 2, d.O0[1] + d.ds[1] * d.W / 2]; }
      [d.shut, d.wide].forEach(b => { if (b) { b.i = boxes.length; boxes.push(b); } }); return d;
    });
    /* where the leaf is at a: { o, u (along it), w (across it) } */
    function doorAt(d, a) {
      if (d.rev) return { o: d.c, u: [Math.cos(a), Math.sin(a)], w: [-Math.sin(a), Math.cos(a)] };
      const c = Math.cos(a * Math.PI / 2), s = Math.sin(a * Math.PI / 2), u = [d.ds[0] * c + d.dn[0] * s, d.ds[1] * c + d.dn[1] * s], k = clamp(a * 3, 0, 1); return { o: [mix(d.O0[0], d.O1[0], k), mix(d.O0[1], d.O1[1], k)], u, w: [-u[1], u[0]] };
    }
    function doorStep(d, dt) {
      if (d.rev) { if (!d.held) { d.a += d.v * dt; d.v *= 1 - Math.min(1, 1.6 * dt); if (Math.abs(d.v) < 0.02) d.v = 0; } return; }
      if (d.a === d.to) { d.v = 0; return; } const sg = Math.sign(d.to - d.a), left = Math.abs(d.to - d.a); d.v += (sg * d.rate * clamp(left * 5, 0.25, 1) - d.v) * Math.min(1, dt * 14); const n = d.a + d.v * dt; d.a = (d.to - n) * sg <= 0 ? d.to : clamp(n, 0, 1);
      d.shut.off = d.a > 0.12; d.wide.off = d.a < 0.92 || !!d.win && !d.low;
    }
    const grid = new Map(), stamp = new Int32Array(boxes.length + 1); let tick = 0;
    boxes.forEach(b => { for (let i = Math.floor(b.x0); i <= Math.floor(b.x1); i++) for (let j = Math.floor(b.z0); j <= Math.floor(b.z1); j++) { const k = i * 4096 + j; (grid.get(k) || grid.set(k, []).get(k)).push(b); } });
    function near(x0, x1, z0, z1, fn) {      // fn(box) for each box touching the square; it stops when fn says true
      tick++;
      for (let i = Math.floor(x0); i <= Math.floor(x1); i++) for (let j = Math.floor(z0); j <= Math.floor(z1); j++) {
        const L = grid.get(i * 4096 + j); if (!L) continue;
        for (const b of L) { if (stamp[b.i] === tick || b.off) continue; stamp[b.i] = tick; if (b.x1 > x0 && b.x0 < x1 && b.z1 > z0 && b.z0 < z1 && fn(b)) return b; }
      }
      return null;
    }
    const pool = (x, z) => pools.find(p => x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) || null;
    const slopeY = (s, x, z) => { for (let i = 0; i < s.p.length; i++) { const a = s.p[i], b = s.p[(i + 1) % s.p.length]; if (((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) * s.w < -1e-6) return null; } return s.a * x + s.b * z + s.c; };
    /* the highest thing to stand on under (x, z), no higher than top: { y, b } */
    /* (furniture counts only from above: under the feet (foot.y), or all: whatever can be got onto) */
    const foot = { y: 0 };
    function ground(x, z, r, top, all) {
      const w = pool(x, z), out = { y: w ? w.y0 : 0, b: null, soft: false };
      if (out.y > top) out.y = -99;
      near(x - r, x + r, z - r, z + r, b => { if (b.soft && !all && b.y1 > foot.y + 0.06) return; if (b.y1 <= top && b.y1 > out.y && b.m !== 'pkpole' && b.m !== 'pkrung') { out.y = b.y1; out.b = b; } });
      for (const s of slopes) { if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue; const y = slopeY(s, x, z); if (y != null && y <= top + 0.15 && y > out.y) { out.y = y; out.b = null; out.slope = s; } }
      out.soft = !!(out.b && out.b.m === 'pkmat');
      return out;
    }
    /* is there room for a body r wide from y0 to y1? → the box in the way, or null */
    const block = (x, z, r, y0, y1, skip) => near(x - r, x + r, z - r, z + r, b => !b.soft && b.y1 > y0 && b.y0 < y1 && b !== skip && !(skip && skip.has && skip.has(b)));
    const room = (x, z, r, y) => { let t = 99; near(x - r, x + r, z - r, z + r, b => { if (!b.soft && b.y0 >= y - 0.02 && b.y0 < t) t = b.y0; }); for (const s of slopes) { const q = slopeY(s, x, z); if (q != null && q - 0.12 > y + 0.3 && q - 0.12 < t) t = q - 0.12; } return t - y; };      // (how high it is over y)
    /* the first box a straight line meets: { t (how far), nx, ny, nz, b } */
    function ray(x, y, z, dx, dy, dz, max, pass, soft) {
      let best = null; const ex = x + dx * max, ez = z + dz * max;
      near(Math.min(x, ex) - 0.01, Math.max(x, ex) + 0.01, Math.min(z, ez) - 0.01, Math.max(z, ez) + 0.01, b => {
        if (b.soft && !soft || pass && pass(b)) return;
        let t0 = -1e9, t1 = 1e9, ax = -1, sg = 0;
        for (const [p, d, lo, hi, a] of [[x, dx, b.x0, b.x1, 0], [y, dy, b.y0, b.y1, 1], [z, dz, b.z0, b.z1, 2]]) {
          if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return; continue; }
          let a0 = (lo - p) / d, a1 = (hi - p) / d; if (a0 > a1) { const q = a0; a0 = a1; a1 = q; }
          if (a0 > t0) { t0 = a0; ax = a; sg = -Math.sign(d); } if (a1 < t1) t1 = a1;
          if (t0 > t1) return;
        }
        if (t0 < 0 || t0 > max || (best && t0 >= best.t)) return;
        best = { t: t0, nx: ax === 0 ? sg : 0, ny: ax === 1 ? sg : 0, nz: ax === 2 ? sg : 0, b };
      });
      return best;
    }
    /* ── the edges: along x or z (ax), at c across, facing n (±1), y up, from a to b ── */
    const raw = [];
    boxes.forEach(b => {
      if (b.m === 'pkrung' || b.m === 'pkpole' || b.m === 'pkmat' || b.m === 'stair' || b.m === 'door' || b.soft || b.y1 < 0.85) return;
      const h = b.y1 - b.y0;
      for (const ax of ['x', 'z']) {
        const a0 = ax === 'x' ? b.x0 : b.z0, a1 = ax === 'x' ? b.x1 : b.z1, c0 = ax === 'x' ? b.z0 : b.x0, c1 = ax === 'x' ? b.z1 : b.x1, thick = c1 - c0;
        if (a1 - a0 < 0.02) continue;
        let bar = h <= 0.13 && thick <= 0.13 && a1 - a0 >= 0.5;
        if (bar) { const md = (a0 + a1) / 2, my = (b.y0 + b.y1) / 2; if ([c0 - 0.03, c1 + 0.03].some(c => ax === 'x' ? near(md - 0.05, md + 0.05, c - 0.01, c + 0.01, k => k !== b && k.y0 < my && k.y1 > my) : near(c - 0.01, c + 0.01, md - 0.05, md + 0.05, k => k !== b && k.y0 < my && k.y1 > my))) bar = false; }      // (a strip along a wall is a ledge)
        const strip = h <= 0.13 && thick <= 0.13 && !bar;
        if (strip && thick < 0.05) continue;      // (a stub)
        if (thick < 0.02) continue;
        for (const n of [-1, 1]) {
          const c = n > 0 ? c1 : c0, cuts = [];
          const q = (o0, o1) => [Math.min(c + n * o0, c + n * o1), Math.max(c + n * o0, c + n * o1)];
          const look = (o0, o1, y0, y1) => { const [p0, p1] = q(o0, o1); near(ax === 'x' ? a0 : p0, ax === 'x' ? a1 : p1, ax === 'x' ? p0 : a0, ax === 'x' ? p1 : a1, k => { if (k !== b && !k.soft && !(k.door && k.door.win) && k.y1 > y0 && k.y0 < y1) cuts.push(ax === 'x' ? [k.x0, k.x1] : [k.z0, k.z1]); }); };
          look(-0.07, 0, b.y1 + 0.015, b.y1 + 0.12);          // no room for the hands on top
          look(0.005, 0.16, b.y1 - 0.12, b.y1 + 0.1);         // or something against its face
          let iv = [[a0, a1]];
          cuts.forEach(([u, v]) => { iv = iv.flatMap(([p0, p1]) => v <= p0 || u >= p1 ? [[p0, p1]] : [[p0, u], [v, p1]].filter(w => w[1] - w[0] > 0.01)); });
          iv.forEach(([p0, p1]) => raw.push({ ax, c, n, y: b.y1, a: p0, b: p1, bar, m: b.m }));
        }
      }
    });
    (o.eaves || []).forEach(e => raw.push(e));
    // pieces of the same edge joined into one
    const key = e => e.ax + e.n + (e.bar ? 'b' : ''), groups = new Map(), edges = [];
    raw.forEach(e => (groups.get(key(e)) || groups.set(key(e), []).get(key(e))).push(e));
    groups.forEach(L => {
      L.sort((p, q) => Math.round((p.y - q.y) * 40) || Math.round((p.c - q.c) * 40) || p.a - q.a);
      let cur = null;
      L.forEach(e => { if (cur && Math.abs(cur.y - e.y) < 0.03 && Math.abs(cur.c - e.c) < 0.03 && e.a <= cur.b + 0.06) cur.b = Math.max(cur.b, e.b); else { cur = Object.assign({}, e); edges.push(cur); } });
    });
    const good = edges.filter(e => e.b - e.a >= 0.18); good.forEach((e, i) => { e.id = i; });
    /* a hanging rope is a pendulum: tilted by (tx, tz) radians, turning at (vx, vz) a second; held: how far down the person's
       weight is (0: nobody). ropeAt: its point d down from the top. Under the feet the loose end trails, more upright */
    function ropeAt(r, d) {
      const line = (tx, tz, l) => { const m = Math.hypot(tx, tz), k = m > 1e-6 ? Math.sin(m) / m : 1; return [tx * k * l, -Math.cos(m) * l, tz * k * l]; };
      const e = r.held ? Math.min(r.len, r.held + (r.wall ? 0.12 : 1.1)) : r.len, p = line(r.tx, r.tz, Math.min(d, e)), q = d > e ? line(r.tx * 0.35 - r.vx * 0.12, r.tz * 0.35 - r.vz * 0.12, d - e) : [0, 0, 0];
      return [r.x + p[0] + q[0], r.top + p[1] + q[1], r.z + p[2] + q[2]];
    }
    /* how much swing there is in it: 1 is just enough to get up level with where it hangs from (90°) */
    function ropeEnergy(r) { const L = r.held ? r.held + 0.5 : r.len * 0.67; return 1 - Math.cos(Math.hypot(r.tx, r.tz)) + (r.vx * r.vx + r.vz * r.vz) * L / (2 * G); }
    function ropeStep(r, dt) {
      const L = r.held ? r.held + 0.5 : r.len * 0.67, m = Math.hypot(r.tx, r.tz), k = G / L * (m > 1e-6 ? Math.sin(m) / m : 1), f = r.held ? 0.1 : 0.55;
      r.vx -= (k * r.tx + f * r.vx) * dt; r.vz -= (k * r.tz + f * r.vz) * dt; r.tx += r.vx * dt; r.tz += r.vz * dt;
      const x = ropeEnergy(r) - 1; if (x > 0) { const d = Math.exp(-Math.min(6, x * 9) * dt); r.vx *= d; r.vz *= d; }      // (more than a swing up to level has: it is used up little by little, with no stop to run into)
      if (r.wall) { const w = r.wall.n, a = r.tx * w[0] + r.tz * w[1], v = r.vx * w[0] + r.vz * w[1]; if (a < 0) { r.tx -= w[0] * a; r.tz -= w[1] * a; } if (a <= 0 && v < 0) { r.vx -= w[0] * v; r.vz -= w[1] * v; } }      // (not into the wall)
      const n = Math.hypot(r.tx, r.tz); if (n > 1.9) { r.tx *= 1.9 / n; r.tz *= 1.9 / n; }
    }
    /* a rope down a wall (pkvropew): the wall beside it, n the way out of it, t along it (to the right, seen from in front); it lies 7 cm off it */
    ropes.forEach(r => {
      if (!r.by) return; let h = null, n = null; for (const y of [r.top - 0.5, r.top - r.len / 2, r.top - r.len + 0.4]) for (const q of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = ray(r.x, y, r.z, -q[0], 0, -q[1], 0.95, b => b.x1 - b.x0 < 0.6 && b.z1 - b.z0 < 0.6 && b.m !== 'wall'); if (k && !k.ny && (!h || k.t < h.t - 1e-6)) { h = k; n = q; } }
      if (!h) return; r.x -= n[0] * (h.t - 0.07); r.z -= n[1] * (h.t - 0.07); r.wall = { n, t: [n[1], -n[0]], c: n[0] ? r.x - n[0] * 0.07 : r.z - n[1] * 0.07 };
    });
    // the ladders: rungs over one another. { ax, c (across), u (along), y0, top, rungs, skip }
    const ladders = []; boxes.forEach(b => { if (b.m !== 'pkrung') return; const ax = b.x1 - b.x0 > b.z1 - b.z0 ? 'x' : 'z', u = ax === 'x' ? (b.x0 + b.x1) / 2 : (b.z0 + b.z1) / 2, c = ax === 'x' ? (b.z0 + b.z1) / 2 : (b.x0 + b.x1) / 2; const l = ladders.find(q => q.ax === ax && Math.abs(q.u - u) < 0.05 && Math.abs(q.c - c) < 0.05 && b.y0 < q.top + 0.6 && b.y1 > q.y0 - 0.6); if (l) { l.y0 = Math.min(l.y0, b.y0); l.top = Math.max(l.top, b.y1); l.rungs.push(b); } else ladders.push({ ax, u, c, y0: b.y0, top: b.y1, rungs: [b] }); });
    ladders.forEach(l => { l.skip = new Set(l.rungs); const x = l.ax === 'x' ? l.u : l.c, z = l.ax === 'x' ? l.c : l.u; near(x - 0.45, x + 0.45, z - 0.45, z + 0.45, q => { if (q.m === 'pkdark' && (q.x1 - q.x0) < 0.12 && (q.z1 - q.z0) < 0.12) l.skip.add(q); }); });
    return { foot, doors, doorAt, doorStep, ladders, ropes, ropeAt, ropeStep, ropeEnergy, boxes, pads, slopes, pools, edges: good, near, ground, block, room, ray, pool, slopeY };
  }
  /* an edge's point at s, its way out (normal), and the way along it */
  const eP = (e, s) => e.ax === 'x' ? [s, e.y, e.c] : [e.c, e.y, s], eN = e => e.ax === 'x' ? [0, e.n] : [e.n, 0], eT = e => e.ax === 'x' ? [1, 0] : [0, 1], eS = (e, x, z) => e.ax === 'x' ? x : z;

  /* from the House Builder: its scene in the engine's own axes (x, y across the floor, z up) */
  function fromScene(engine, pieces) {
    const list = [], slopes = [], eaves = [], doors = [];
    /* the furniture (the house's own list; the parkour pieces are not): it is in nobody's way, only something to stand on or to vault.
       Trees and lamp posts stay solid. By floor and place, as the scene's pieces have no name */
    const things = new Map(), cloths = [], at4 = (L, r) => r ? L + ':' + [r.x0, r.x1, r.y0, r.y1].map(v => Math.round(v * 200)).join() : '';
    if (engine.furnRect && engine.state) (engine.LEVELS || []).forEach(L => { const F = engine.state.floors[L]; if (!F) return;
      (F.furniture || []).forEach(f => { if ((engine.FURN[f.type] || {}).parkour) return; const cloth = engine.isDressing && engine.isDressing(f.type); things.set(at4(L, engine.furnRect(f)), cloth ? 'cloth' : 'soft'); if (cloth && f.closed) cloths.push({ key: L + f.ek, L, kind: f.type, r: engine.furnRect(f) }); });
      (F.appliances || []).forEach(a => { if (!/tree|lamppost|cactus|statue|fountain/.test(a.type)) things.set(at4(L, engine.applRect(a)), 'soft'); }); });
    /* a door or a gate among the pieces: the leaf as it is drawn, and which way it opens (from the house's own list). → true when it is one */
    const doorOf = pc => {
      const v = typeof pc.src === 'string' && engine.state && engine.state.floors[pc.L] && engine.state.floors[pc.L].edges && engine.state.floors[pc.L].edges.get(pc.src); if (!v) return false; const B = pc.boxes || [], e = engine.parseKey(pc.src), h = e.o === 'h', gate = v.type === 'fence' && v.gate, leaf = gate ? B : B.filter(b => b.m === 'door');
      if (v.type === 'door' && B.some(b => b.m === 'rdwing')) {
        const g = B.find(b => b.m === 'rdglass') || B.find(b => b.m === 'rdwing'); doors.push({ rev: true, key: pc.L + pc.src, c: [(g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2], y: Math.min(...B.map(b => b.z0)), h: 2.04 }); B.forEach(b => { if (b.z0 > (g.z1 - 0.01) || b.m === 'wall') solid(b, pc); }); return true;
      }
      // a casement, or a window down to the floor: one leaf, hinged at the side, opening outwards. (A round, a high or a shop window stays shut)
      if (v.type === 'window') {
        const g = B.find(b => /^glass/.test(b.m || '') && (b.deco === 'mullion' || b.deco === 'transom')); if (!g || g.z1 - g.z0 < 1) return false;
        const line = h ? e.r : e.c, m = h ? (g.x0 + g.x1) / 2 : (g.y0 + g.y1) / 2, in_ = q => engine.roomCellsAt ? engine.roomCellsAt(pc.L, h ? m : line + q * 0.4, h ? line + q * 0.4 : m) : null, cg = in_(1) && !in_(-1) ? -1 : 1, at = (s, c) => h ? [s, c] : [c, s], s = h ? g.x0 : g.y0;
        doors.push({ win: true, low: g.deco === 'transom', key: pc.L + pc.src, ds: h ? [1, 0] : [0, 1], dn: h ? [0, cg] : [cg, 0], room: !!(in_(1) || in_(-1)), fy: Math.min(...B.map(b => b.z0)), y: g.z0, h: g.z1 - g.z0, th: 0.05, a: 0, W: h ? g.x1 - g.x0 : g.y1 - g.y0, O0: at(s, line), O1: at(s + 0.035, line + cg * 0.1),
          drawn: { x0: g.x0 - 0.012, x1: g.x1 + 0.012, z0: g.y0 - 0.012, z1: g.y1 + 0.012, y0: g.z0 - 0.004, y1: g.z1 + 0.006 } });
        B.forEach(b => { if (b !== g) solid(b, pc); }); return true;
      }
      if (!(v.type === 'door' || gate) || !leaf.length) return false;
      const x0 = Math.min(...leaf.map(b => b.x0)), x1 = Math.max(...leaf.map(b => b.x1)), y0 = Math.min(...leaf.map(b => b.y0)), y1 = Math.max(...leaf.map(b => b.y1)), z0 = Math.min(...leaf.map(b => b.z0)), z1 = Math.max(...leaf.map(b => b.z1));
      const far = v.swing & 1, neg = (v.swing >> 1) & 1, open = gate ? !!v.open : !v.closed, dn = h ? [0, neg ? -1 : 1] : [neg ? -1 : 1, 0], ds = h ? [far ? -1 : 1, 0] : [0, far ? -1 : 1], off = gate ? 0.05 : 0.08, line = h ? e.r : e.c, d = { key: pc.L + pc.src, gate, ds, dn, y: z0, h: z1 - z0, th: gate ? 0.07 : 0.05, a: open ? 1 : 0 };
      const at = (s, c) => h ? [s, c] : [c, s], sg = h ? ds[0] : ds[1], cg = h ? dn[1] : dn[0];
      if (open) { const s = h ? (x0 + x1) / 2 : (y0 + y1) / 2; d.W = h ? y1 - y0 : x1 - x0; d.O1 = at(s, cg > 0 ? (h ? y0 : x0) : (h ? y1 : x1)); d.O0 = at(s - sg * 0.035, line); }
      else { const s = h ? (far ? x1 : x0) : (far ? y1 : y0); d.W = h ? x1 - x0 : y1 - y0; d.O0 = at(s, line); d.O1 = at(s + sg * 0.035, line + cg * off); }
      d.drawn = { x0: x0 - 0.012, x1: x1 + 0.012, z0: y0 - 0.012, z1: y1 + 0.012, y0: z0 - 0.004, y1: z1 + 0.006 }; doors.push(d); if (!gate) B.forEach(b => { if (b.m !== 'door') solid(b, pc); }); return true;
    };
    const solid = (b, pc, dir) => { if (!b.m && !b.fm || b.ball || b.fronds || b.topOnly) return; const k = b.cyl ? 0.12 * (b.x1 - b.x0) : 0; list.push({ x0: b.x0 + k, x1: b.x1 - k, z0: b.y0 + k, z1: b.y1 - k, y0: b.z0, y1: b.z1, m: b.m || 'wall', dir: dir || 0, k: pc.kind }); };
    const flight = pc => typeof pc.src !== 'string' || /^stair/.test(pc.src);      // (a railing's rail is made of the stairs' wood too)
    pieces.forEach(pc => {
      if (/\bgone\b|\bghost\b/.test(pc.cls || '')) return;
      if (pc.roof) {
        const all = pc.roof.faces.flatMap(f => f.p), mid = [0, 1, 2].map(k => all.reduce((s, q) => s + q[k], 0) / all.length);
        pc.roof.faces.forEach(f => {
          const p = f.p; if (f.kind === 'bottom' || p.length < 3) return;
          const u = [0, 1, 2].map(k => p[1][k] - p[0][k]), v = [0, 1, 2].map(k => p[2][k] - p[0][k]);
          let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l);
          if (n[2] < 0) n = n.map(q => -q);
          const c0 = p.reduce((s, q) => s + q[2], 0) / p.length;
          if (n[2] < 0.35 || c0 < mid[2]) return;             // (only what faces up)
          const pts = p.map(q => [q[0], q[1]]); let ar = 0; pts.forEach((q, i) => { const r = pts[(i + 1) % pts.length]; ar += q[0] * r[1] - r[0] * q[1]; });
          slopes.push({ p: pts, w: Math.sign(ar) || 1, a: -n[0] / n[2], b: -n[1] / n[2], c: p[0][2] + (n[0] * p[0][0] + n[1] * p[0][1]) / n[2], x0: Math.min(...pts.map(q => q[0])), x1: Math.max(...pts.map(q => q[0])), z0: Math.min(...pts.map(q => q[1])), z1: Math.max(...pts.map(q => q[1])) });
          // its level lower edges can be held
          const lo = Math.min(...p.map(q => q[2])), cx = pts.reduce((s, q) => s + q[0], 0) / pts.length, cz = pts.reduce((s, q) => s + q[1], 0) / pts.length;
          p.forEach((q, i) => { const r = p[(i + 1) % p.length]; if (Math.abs(q[2] - r[2]) > 0.01 || q[2] > lo + 0.02) return;
            if (Math.abs(q[1] - r[1]) < 0.01) eaves.push({ ax: 'x', c: q[1], n: q[1] > cz ? 1 : -1, y: q[2], a: Math.min(q[0], r[0]), b: Math.max(q[0], r[0]), bar: false, m: 'roof' });
            else if (Math.abs(q[0] - r[0]) < 0.01) eaves.push({ ax: 'z', c: q[0], n: q[0] > cx ? 1 : -1, y: q[2], a: Math.min(q[1], r[1]), b: Math.max(q[1], r[1]), bar: false, m: 'roof' }); });
        });
        return;
      }
      if (doorOf(pc)) return;
      // a pad faces the way its flag's corner says (its post stands at the back left)
      const what = things.get(at4(pc.L, pc.fp)); if (what === 'cloth') return;      // (curtains and blinds: the game moves them out of the way)
      let dir = 0; const pad = (pc.boxes || []).find(b => PAD[b.m]), post = pad && pc.boxes.find(b => b.m === 'pkflag');
      if (post) { const e = post.x0 + post.x1 > pad.x0 + pad.x1, s = post.y0 + post.y1 > pad.y0 + pad.y1; dir = e ? (s ? Math.PI : Math.PI / 2) : s ? -Math.PI / 2 : 0; }
      (pc.boxes || []).forEach(b => {
        if (!b.m && !b.fm) return; if (b.ball || b.fronds || b.topOnly) return;
        const k = b.cyl ? 0.12 * (b.x1 - b.x0) : 0;
        list.push({ x0: b.x0 + k, x1: b.x1 - k, z0: b.y0 + k, z1: b.y1 - k, y0: b.z0, y1: b.z1, m: b.m === 'stair' && !flight(pc) ? 'handrail' : b.m || 'wall', dir, k: pc.kind, soft: what === 'soft' });
      });
      (pc.rails || []).forEach(([x1, y1, z1, x2, y2, z2]) => { if (Math.abs(z1 - z2) < 0.01) list.push({ x0: Math.min(x1, x2) - 0.02, x1: Math.max(x1, x2) + 0.02, z0: Math.min(y1, y2) - 0.02, z1: Math.max(y1, y2) + 0.02, y0: z1 - 0.02, y1: z1 + 0.02, m: 'rail' }); });
    });
    cloths.forEach(c => { const d = doors.find(q => q.key === c.key); if (!d) return; const h = !!d.ds[0], z = engine.baseZ ? engine.baseZ(c.L) : d.fy; (d.cloth = d.cloth || []).push({ kind: c.kind, x0: c.r.x0 - 0.02, x1: c.r.x1 + 0.02, z0: c.r.y0 - 0.03, z1: c.r.y1 + 0.03, y0: z + 0.03, y1: z + 2.5, mid: h ? (c.r.x0 + c.r.x1) / 2 : (c.r.y0 + c.r.y1) / 2, h }); });
    const F0 = engine.state && engine.state.floors && engine.state.floors[0];
    const pools = (F0 && F0.pools || []).map(q => ({ x0: q.c0, x1: q.c1, z0: q.r0, z1: q.r1, y0: -1.45, top: -0.12 }));
    return world(list.filter(b => !(b.k === 'slab' && b.y1 <= 0.03) && !/^water/.test(b.m) && b.k !== 'pool'), { slopes, eaves, pools, doors });
  }

  /* ═══════════════ POSES ═══════════════
     A rig: the animation editor's settings (HousePeople3D.RIG), lengths in px of the 405 px figure, angles in degrees. */
  const BODY = ['y', 'z', 'x', 'pitch', 'turn', 'torso', 'curl', 'neck', 'head'], ARM = ['shFlex', 'shAbd', 'armRot', 'elbow'], LEG = ['hipFlex', 'hipAbd', 'legRot', 'knee', 'ankle', 'footOut'];
  const IDS = [...BODY, ...['R', 'L'].flatMap(k => ARM.map(a => a + k)), ...['R', 'L'].flatMap(k => LEG.map(a => a + k))];
  const REST = {}; IDS.forEach(k => { REST[k] = 0; }); Object.assign(REST, { y: 187, shAbdR: 7, shAbdL: 7, elbowR: 14, elbowL: 14 });
  /* a pose written short: { y, torso …, aR: [flexion, abduction, rotation, elbow], aL, lR: [flexion, abduction, rotation, knee, ankle, foot out], lL } */
  function pose(o) {
    const r = Object.assign({}, REST);
    for (const k in o) {
      if (k === 'aR' || k === 'aL') o[k].forEach((v, i) => { r[ARM[i] + k[1]] = v; });
      else if (k === 'lR' || k === 'lL') o[k].forEach((v, i) => { r[LEG[i] + k[1]] = v; });
      else r[k] = o[k];
    }
    return r;
  }
  const clipOf = (length, keys, loop) => { const tracks = {}; const P = keys.map(([f, o]) => [f, pose(o)]);
    IDS.forEach(k => { let K = P.map(([f, p]) => [f, p[k]]); if (K.every(x => Math.abs(x[1] - K[0][1]) < 1e-6)) K = [[0, K[0][1]]]; tracks[k] = K; });
    return { fps: 60, length, loop: !!loop, ease: 'cubic', tracks }; };
  /* the timed moves. In a vault the hips' height is over the thing vaulted (y 0: level with its top) */
  const CLIPS = {
    speedVault: clipOf(36, [
      [0, { y: 60, torso: 30, neck: -14, aR: [50, 12, 0, 20], aL: [-25, 12, 0, 40], lR: [70, 6, 0, 95, 10], lL: [-22, 4, 0, 30, 25] }],
      [11, { y: 46, torso: 34, pitch: 6, neck: -18, aR: [30, 12, 0, 6], aL: [40, 34, 0, 40], lR: [92, 26, 0, 58, 15], lL: [58, -18, 0, 34, 25] }],
      [21, { y: 48, torso: 26, pitch: 0, neck: -12, aR: [-20, 16, 0, 6], aL: [50, 30, 0, 45], lR: [84, 10, 0, 74, 5], lL: [86, -6, 0, 40, 15] }],
      [36, { y: 80, torso: 20, neck: -6, aR: [-40, 14, 0, 40], aL: [40, 12, 0, 60], lR: [12, 2, 0, 22, 10], lL: [62, 2, 0, 58, 0] }]]),
    stepVault: clipOf(30, [
      [0, { y: 108, torso: 20, neck: -8, aR: [40, 10, 0, 40], aL: [-30, 10, 0, 40], lR: [88, 2, 0, 88, 0], lL: [-20, 0, 0, 24, 20] }],
      [13, { y: 116, torso: 30, neck: -10, aR: [28, 12, 0, 24], aL: [20, 14, 0, 50], lR: [66, 2, 0, 104, -12], lL: [50, 0, 0, 98, 20] }],
      [30, { y: 128, torso: 18, neck: -6, aR: [-30, 10, 0, 40], aL: [45, 10, 0, 50], lR: [-18, 0, 0, 30, 25], lL: [54, 2, 0, 42, 0] }]]),
    kongVault: clipOf(42, [
      [0, { y: 48, pitch: 34, torso: 24, neck: -44, aR: [112, 10, 0, 22], aL: [112, 10, 0, 22], lR: [6, 4, 0, 40, 30], lL: [-26, 4, 0, 26, 30] }],
      [12, { y: 64, pitch: 56, torso: 14, neck: -54, aR: [108, 8, 0, 4], aL: [108, 8, 0, 4], lR: [34, 14, 0, 70, 40], lL: [26, 14, 0, 66, 40] }],
      [23, { y: 58, pitch: 26, torso: 30, neck: -36, aR: [30, 12, 0, 6], aL: [30, 12, 0, 6], lR: [118, 10, 0, 130, 20], lL: [116, 10, 0, 130, 20] }],
      [42, { y: 88, pitch: 0, torso: 20, neck: -8, aR: [-46, 18, 0, 24], aL: [-46, 18, 0, 24], lR: [70, 4, 0, 52, 0], lL: [36, 4, 0, 44, 8] }]]),
    climbUp: clipOf(50, [                                 // (y over the edge held; the hands are put on it)
      [0, { y: -150, torso: 0, neck: -20, aR: [165, 8, 0, 40], aL: [165, 8, 0, 40], lR: [48, 8, 10, 70, 10], lL: [60, 8, 10, 92, 10] }],
      [16, { y: -58, torso: 22, neck: -24, aR: [95, 24, 0, 110], aL: [95, 24, 0, 110], lR: [18, 6, 0, 44, 30], lL: [74, 6, 0, 96, 10] }],
      [28, { y: 34, torso: 48, neck: -34, aR: [30, 16, 0, 30], aL: [30, 16, 0, 30], lR: [84, 22, 20, 116, 10], lL: [2, 4, 0, 26, 40] }],
      [38, { y: 74, torso: 54, neck: -36, aR: [26, 14, 0, 14], aL: [26, 14, 0, 14], lR: [112, 14, 10, 124, -8], lL: [12, 4, 0, 74, 40] }],
      [50, { y: 150, torso: 24, neck: -14, aR: [10, 10, 0, 24], aL: [10, 10, 0, 24], lR: [46, 4, 0, 62, 10], lL: [38, 4, 0, 74, 20] }]]),
    wallUp: clipOf(24, [
      [0, { y: 168, pitch: -14, torso: 10, neck: -34, aR: [130, 10, 0, 50], aL: [60, 10, 0, 70], lR: [96, 4, 0, 78, -12], lL: [-6, 2, 0, 20, 40] }],
      [12, { y: 170, pitch: -12, torso: 6, neck: -38, aR: [90, 10, 0, 60], aL: [140, 10, 0, 40], lR: [10, 2, 0, 18, 40], lL: [98, 4, 0, 82, -12] }],
      [24, { y: 178, pitch: -4, torso: 2, neck: -34, aR: [172, 6, 0, 8], aL: [172, 6, 0, 8], lR: [44, 4, 0, 62, 20], lL: [6, 2, 0, 20, 40] }]]),
    ticTac: clipOf(30, [
      [0, { y: 160, torso: 16, neck: -6, aR: [60, 40, 0, 40], aL: [40, 50, 0, 40], lR: [80, 30, 0, 96, -10], lL: [16, 0, 0, 60, 20] }],
      [10, { y: 176, torso: 8, neck: -8, aR: [80, 60, 0, 30], aL: [80, 60, 0, 30], lR: [-10, 16, 0, 12, 40], lL: [76, 6, 0, 92, 10] }],
      [30, { y: 178, torso: 14, neck: -8, aR: [60, 40, 0, 30], aL: [60, 40, 0, 30], lR: [40, 6, 0, 60, 10], lL: [58, 6, 0, 70, 10] }]]),
    backEject: clipOf(30, [                               // the push off the wall, the turn (done by the yaw), the arms out to the next edge
      [0, { y: 150, pitch: -8, torso: 6, neck: -10, aR: [150, 10, 0, 50], aL: [150, 10, 0, 50], lR: [92, 8, 0, 112, 0], lL: [92, 8, 0, 112, 0] }],
      [8, { y: 168, pitch: -26, torso: -6, neck: 10, aR: [96, 30, 0, 40], aL: [96, 30, 0, 40], lR: [36, 6, 0, 24, 40], lL: [30, 6, 0, 24, 40] }],
      [18, { y: 176, pitch: 4, torso: 8, neck: -12, aR: [112, 34, 0, 40], aL: [112, 34, 0, 40], lR: [66, 8, 0, 92, 20], lL: [50, 8, 0, 80, 20] }],
      [30, { y: 172, pitch: -6, torso: 0, neck: -24, aR: [160, 8, 0, 12], aL: [160, 8, 0, 12], lR: [76, 8, 0, 70, -8], lL: [58, 8, 0, 60, -8] }]]),
    fall: clipOf(48, [
      [0, { y: 184, torso: 12, neck: 6, aR: [70, 64, 0, 30], aL: [40, 70, 0, 30], lR: [34, 8, 0, 46, 20], lL: [6, 8, 0, 34, 20] }],
      [24, { y: 184, torso: 12, neck: 6, aR: [40, 74, 0, 30], aL: [76, 62, 0, 30], lR: [10, 8, 0, 36, 20], lL: [36, 8, 0, 50, 20] }],
      [48, { y: 184, torso: 12, neck: 6, aR: [70, 64, 0, 30], aL: [40, 70, 0, 30], lR: [34, 8, 0, 46, 20], lL: [6, 8, 0, 34, 20] }]], true),
    slide: clipOf(1, [[0, { y: 34, pitch: -44, torso: 22, curl: 12, neck: 24, aR: [-44, 24, 0, 24], aL: [58, 26, 0, 40], lR: [112, 4, 0, 6, 6], lL: [98, 22, 20, 104, 10] }]], true),
    land: clipOf(30, [
      [0, { y: 96, torso: 48, neck: -24, aR: [20, 24, 0, 24], aL: [20, 24, 0, 24], lR: [98, 14, 0, 118, -20], lL: [98, 14, 0, 118, -20] }],
      [12, { y: 84, torso: 58, neck: -20, aR: [44, 14, 0, 10], aL: [44, 14, 0, 10], lR: [106, 16, 0, 126, -20], lL: [106, 16, 0, 126, -20] }],
      [30, { y: 187, torso: 2, neck: 0, aR: [0, 7, 0, 14], aL: [0, 7, 0, 14], lR: [0, 0, 0, 0, 0], lL: [0, 0, 0, 0, 0] }]])
  };
  const keyVal = (K, f) => { if (!K) return 0; if (f <= K[0][0]) return K[0][1]; const n = K.length; if (f >= K[n - 1][0]) return K[n - 1][1]; let i = 0; while (K[i + 1][0] <= f) i++; const a = K[i], b = K[i + 1]; const t = (f - a[0]) / (b[0] - a[0]);
    if (a.length < 3) return mix(a[1], b[1], smooth(t));      // (the ones here: a slow start and arrival each, the editor's 'cubic')
    const p = a[2] === 'cubic' ? 0 : 1 / 3, q = b[3] === 'cubic' ? 1 : 2 / 3, u = 1 - t; return mix(a[1], b[1], 3 * u * u * t * p + 3 * u * t * t * q + t * t * t); };
  function clip(id, u) { const c = CLIPS[id], r = {}, f = c.loop ? ((u % 1) + 1) % 1 * c.length : clamp(u, 0, 1) * c.length; for (const k of IDS) r[k] = keyVal(c.tracks[k], f); return r; }
  /* a clip from the animation editor (its JSON), in place of the one here */
  function setClip(id, j) {
    if (typeof j === 'string') j = JSON.parse(j); if (!CLIPS[id] || !j || !j.tracks) return false;
    const T = {}; (Array.isArray(j.tracks) ? j.tracks.map(t => [t.param, t.keys]) : Object.entries(j.tracks)).forEach(([k, K]) => { T[k] = K.map(x => Array.isArray(x) ? [x[0], x[1], x[2] || 'linear', x[3] || 'linear'] : [x.frame, x.value, x.easeOut || 'linear', x.easeIn || 'linear']).sort((a, b) => a[0] - b[0]); });
    IDS.forEach(k => { if (!T[k]) T[k] = [[0, REST[k]]]; });
    CLIPS[id] = { fps: j.fps || 60, length: j.length || 1, loop: !!(CLIPS[id] && CLIPS[id].loop), tracks: T }; share(); return true;
  }
  const NAMES = { speedVault: '🤾 Speed vault', stepVault: '🤾 Step vault', kongVault: '🦍 Kong vault', climbUp: '🧗 Climb up', wallUp: '🧱 Wall run up', ticTac: '🏓 Tic tac', backEject: '↩️ Back eject', fall: '🪂 Falling', slide: '🛝 Slide', land: '🦵 Landing' };
  function share() { const H = global.HousePeople3D; if (H && H.CLIPS) Object.keys(CLIPS).forEach(k => { H.CLIPS[k] = CLIPS[k]; }); }
  share();
  const mixRig = (a, b, f) => { const r = {}; for (const k of IDS) r[k] = mix(a[k], b[k], f); return r; };

  /* ── putting a hand or a foot where it has to be ──
     In the body's own frame (px from the hips: x to its right, y up, z forward). The arms hang from the trunk (pitch, trunk
     flexion, most of the spine's curl), the legs from the hips (pitch). */
  const nz = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unroll = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c + v[2] * s, -v[1] * s + v[2] * c]; };      // (out of a frame tipped forward by a)
  function bones(A, T, l1, l2, bend) {
    const d0 = [T[0] - A[0], T[1] - A[1], T[2] - A[2]], d = Math.hypot(...d0) || 1e-6, dc = clamp(d, Math.abs(l1 - l2) + 3, l1 + l2 - 0.4), u = d0.map(v => v / d);
    const a = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), k = dot(bend, u), b = nz(bend.map((v, i) => v - u[i] * k));
    return [A.map((v, i) => v + u[i] * a + b[i] * h), A.map((v, i) => v + u[i] * dc)];
  }
  function angles(sd, A, M, E, back) {
    const d1 = nz(M.map((v, i) => v - A[i])), d2 = nz(E.map((v, i) => v - M[i])), ab = Math.asin(clamp(sd * d1[0], -1, 1)), fl = Math.atan2(d1[2], -d1[1]);
    const cb = clamp(dot(d1, d2), -1, 1), bend = Math.acos(cb), sb = Math.sin(bend); let rot = 0;
    const k0 = [0, Math.sin(fl), Math.cos(fl)], cx = [d1[1] * k0[2] - d1[2] * k0[1], d1[2] * k0[0] - d1[0] * k0[2], d1[0] * k0[1] - d1[1] * k0[0]];
    let f0 = k0;
    if (sb > 0.03) { const kf = d2.map((q, i) => (q - d1[i] * cb) / sb * (back ? -1 : 1)); rot = -sd * Math.atan2(dot(cx, kf), dot(k0, kf)); f0 = d1.map((q, i) => (back ? q * sb : -q * sb) + kf[i] * cb); }
    return { fl, ab, rot, bend, d2, f0 };
  }
  /* which way a joint bends so as to stay clear of a wall ahead (its face at z, in the body's own frame): the way asked for, turned
     outwards about the line from A to T only as far as it has to be. r: how thick the joint is */
  function bendClear(A, T, l1, l2, way, sd, z, r) {
    const d0 = T.map((v, i) => v - A[i]), d = Math.hypot(...d0) || 1e-6, dc = clamp(d, Math.abs(l1 - l2) + 3, l1 + l2 - 0.4), u = d0.map(v => v / d), a = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const k = dot(way, u), b = nz(way.map((v, i) => v - u[i] * k)), c = [u[1] * b[2] - u[2] * b[1], u[2] * b[0] - u[0] * b[2], u[0] * b[1] - u[1] * b[0]], sg = c[0] * sd >= 0 ? 1 : -1, z0 = A[2] + u[2] * a, room = z - r;
    let q = b; for (let f = 0; f <= 180; f += 3) { const g = f * RAD, C = Math.cos(g), S2 = Math.sin(g) * sg; q = b.map((v, i) => v * C + c[i] * S2); if (z0 + h * q[2] <= room) break; } return q;
  }
  /* ── the legs in a vault ──
     The clip says how a vault looks; what is vaulted is as deep and as high as it is. So each leg goes as the clip has it, but over the thing:
     the foot over its front and its back edge, the line from the hip to the foot over its corners, and the knee turned to where there is room. */
  function legPoints(sd, hx, fl, ab, rot, kn, ank, tip, y, z, W) {      // along a leg: [x, y, z, how thick]
    const f = fl * RAD, a = ab * RAD, b = kn * RAD, ca = Math.cos(a), d1 = [sd * Math.sin(a), -ca * Math.cos(f), ca * Math.sin(f)], k0 = [0, Math.sin(f), Math.cos(f)], cx = [d1[1] * k0[2] - d1[2] * k0[1], d1[2] * k0[0] - d1[0] * k0[2], d1[0] * k0[1] - d1[1] * k0[0]];
    const r = -sd * rot * RAD, cr = Math.cos(r), sr = Math.sin(r), cb = Math.cos(b), sb = Math.sin(b), kf = [0, 1, 2].map(i => k0[i] * cr + cx[i] * sr), d2 = [0, 1, 2].map(i => d1[i] * cb - kf[i] * sb), f0 = [0, 1, 2].map(i => d1[i] * sb + kf[i] * cb), q = ank * RAD, ft = [0, 1, 2].map(i => f0[i] * Math.cos(q) + d2[i] * Math.sin(q));
    const ct = Math.cos(tip), st = Math.sin(tip), out = [], put = (x, yy, zz, R) => out.push(x, y + yy * ct - zz * st, z + yy * st + zz * ct, R * W);
    for (const t of [0.3, 0.55, 0.8, 1]) put(sd * hx + d1[0] * 86 * t, d1[1] * 86 * t, d1[2] * 86 * t, 15 - 2 * t);
    const M = d1.map(v => v * 86); M[0] += sd * hx; for (const t of [0.25, 0.5, 0.75, 1]) put(M[0] + d2[0] * 82 * t, M[1] + d2[1] * 82 * t, M[2] + d2[2] * 82 * t, 13 - 3 * t);
    const E = M.map((v, i) => v + d2[i] * 82); for (const [u, v] of [[-6, 9], [10, 10], [24, 11]]) put(E[0] + ft[0] * u + d2[0] * v, E[1] + ft[1] * u + d2[1] * v, E[2] + ft[2] * u + d2[2] * v, 9);
    return out;
  }
  /* leg k of the rig r taken over a thing whose near side is at zf and far side at zb (px ahead of the body), top px high */
  function legOver(r, L, k, zf, zb, top, pad, on) {      // (pad: how high the ankle over it; on: 0-1, how far that has begun)
    const sd = k === 'R' ? 1 : -1, hx = build(L).hx, W = L.w, tip = r.pitch * RAD, P = legPoints(sd, hx, r['hipFlex' + k], r['hipAbd' + k], r['legRot' + k], r['knee' + k], r['ankle' + k], tip, r.y, r.z, W), M = [P[12], P[13], P[14]], E = [P[28], P[29], P[30]], hy = r.y, hz = r.z;
    const over = top + (pad || 27) * W, w = (on == null ? 1 : on) * smooth((E[2] - (zf - 88)) / 58) * smooth((zb + 78 - E[2]) / 58); let y = Math.max(E[1], mix(E[1], over, w)); const y0 = E[1];
    for (const c of [zf - 3, zb + 3]) if ((E[2] - c) * (hz - c) < 0) { const t = (c - E[2]) / (hz - E[2]), need = Math.min(over, ((top + 19 * W) - t * hy) / Math.max(0.05, 1 - t)); y = Math.max(y, need); }
    const A = [sd * hx, 0, 0], T = [E[0], y - hy, E[2] - hz], z = zf - hz, z2 = zb - hz, up = top - hy, pen = (p, R) => { const dz = p[2] < z ? z - p[2] : p[2] > z2 ? p[2] - z2 : 0, dy = p[1] > up ? p[1] - up : 0, d = Math.hypot(dz, dy); return d > 0 ? R - d : R + Math.min(up - p[1], p[2] - z, z2 - p[2]); };
    // the knee: from where the clip has it, turned round as little as will do; and the foot higher still when that is not enough
    let best = null, bf = 0, bt = 1e9, bl = 0; const kv = [M[0] - A[0], M[1] - hy, M[2] - hz];
    for (let l = 0; l <= 60 && bt > 0.5; l += 4) {
      const Q0 = [T[0], T[1] + l, T[2]], d0 = Q0.map((v, i) => v - A[i]), d = Math.hypot(...d0) || 1e-6, dc = clamp(d, 12, 167.6), u = d0.map(v => v / d), a = (86 * 86 - 82 * 82 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, 86 * 86 - a * a)), E2 = A.map((v, i) => v + u[i] * dc);
      const q = dot(kv, u); let b = kv.map((v, i) => v - u[i] * q); if (Math.hypot(...b) < 6) { const f = dot([0, 0.4, 1], u); b = [0, 0.4, 1].map((v, i) => v - u[i] * f); } b = nz(b); const c = [u[1] * b[2] - u[2] * b[1], u[2] * b[0] - u[0] * b[2], u[0] * b[1] - u[1] * b[0]];
      const bad = B => { const K2 = A.map((v, i) => v + u[i] * a + B[i] * h); let m = 0; for (const f of [0.5, 0.75, 1]) m = Math.max(m, pen(A.map((v, i) => mix(v, K2[i], f)), 16 * W)); for (const f of [0.3, 0.6]) m = Math.max(m, pen(K2.map((v, i) => mix(v, E2[i], f)), 14 * W)); return m; };
      for (let g = 0; g <= 180 && bt > 0.5; g += 8) for (const sg of g ? [1, -1] : [1]) { const C = Math.cos(g * RAD), Q = Math.sin(g * RAD) * sg, B = b.map((v, i) => v * C + c[i] * Q); if (g && B[0] * sd < -0.45 && T[1] < -60) continue; const m = bad(B); if (m < bt - 0.6) { bt = m; best = B; bf = g; bl = l; } if (bt <= 0.5) break; }
    }
    T[1] += bl; y += bl;
    if (y - y0 < 0.5 && !bf) return; const lift = smooth((y - y0) / 14), pt = r['ankle' + k]; footTo(r, L, k, T, [0, mix(-0.25, 0.12, w), 1], best); r['ankle' + k] = mix(pt, r['ankle' + k], Math.max(lift, w));
  }
  const KNEE = 15, ELBOW = 11.5;
  const build = L => ({ sh: (L.fem ? 34 : 40) * L.w, hx: (L.fem ? 17 : 15.5) * L.w });
  function handTo(r, L, k, T, out, w) {      // the wrist of hand k ('R', 'L') at T; out: which way the elbow goes
    const sd = k === 'R' ? 1 : -1, tip = (r.pitch + r.torso + 0.875 * r.curl) * RAD, A = [sd * build(L).sh, 98, 0];
    const t = unroll(T, tip), b = unroll(out || [sd * 0.7, -0.5, -0.4], tip), [M, E] = bones(A, t, 58, 52, b), q = angles(sd, A, M, E, false);
    const v = [q.fl / RAD, q.ab / RAD, q.rot / RAD, q.bend / RAD]; ARM.forEach((a, i) => { const o = r[a + k]; let n = v[i]; if (i !== 3) { while (n - o > 180) n -= 360; while (n - o < -180) n += 360; } r[a + k] = w == null ? n : mix(o, n, w); });
  }
  function footTo(r, L, k, T, F, knee, w) {      // the ankle of foot k at T, the foot pointing along F
    const sd = k === 'R' ? 1 : -1, tip = r.pitch * RAD, A = [sd * build(L).hx, 0, 0], t = unroll(T, tip), [M, E] = bones(A, t, 86, 82, unroll(knee || [sd * 0.25, 0.2, 1], tip)), q = angles(sd, A, M, E, true);
    const f = nz(unroll(F || [0, 0, 1], tip)), lat = [q.d2[1] * q.f0[2] - q.d2[2] * q.f0[1], q.d2[2] * q.f0[0] - q.d2[0] * q.f0[2], q.d2[0] * q.f0[1] - q.d2[1] * q.f0[0]];
    const v = [q.fl / RAD, q.ab / RAD, q.rot / RAD, q.bend / RAD, clamp(Math.asin(clamp(dot(f, q.d2), -1, 1)) / RAD, -50, 70), clamp(-sd * Math.atan2(dot(f, lat), dot(f, q.f0)) / RAD, -40, 60)];
    LEG.forEach((a, i) => { r[a + k] = w == null ? v[i] : mix(r[a + k], v[i], w); });
  }

  /* ═══════════════ THE RUNNER ═══════════════ */
  const WALK = 2.2, RUN = 5.6, CROUCH = [0.9, 1.7], PRONE = [0.6, 1.2];
  const TALL = { stand: 1.68, crouch: 1.02, prone: 0.5, slide: 0.57 }, STEP = 0.34, RAD0 = 0.2;
  const HANG = { braced: 0.62, free: 0.875 };                // the hips under the edge held, m (for size 1)
  const SWIM = 1.3;                                          // swimming: the surface over where the feet would be, standing
  const OUT = 62, FLAT = 0.175;                                            // the hips from the wall when the feet are on it, px
  const REACH = 1.68;                                        // how high the hands reach over the feet
  function runner(W, o) {
    o = o || {};
    const look = o.look, size = look.size || 1, K = PX * size, crowd = o.crowd || null;
    const S = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, mode: 'ground', t: 0, stance: 'stand', low: null, phase: 0, speed: 0, run: false, name: '', falls: 0, height: 0, air: 0, lean: 0, clock: 0 };
    const limbs = {}, listeners = [];
    let IN = {}, dir = [0, 0], push = 0, D = {}, key = '', lastDraw = null, from = null, fk = 1, ft = 0.2, peak = 0, sway = 0, swayV = 0, lowK = 0, lastWall = null, noGrab = 0, emote = null;
    const say = (n, d) => { S.name = n; listeners.forEach(f => f(n, d)); };
    const go = (mode, d) => { S.mode = mode; S.t = 0; D = d || {}; };
    const fwd = () => [Math.cos(S.yaw), Math.sin(S.yaw)];
    const face = (a, dt, k) => { S.yaw = wrap(S.yaw + clamp(wrap(a - S.yaw), -k * dt, k * dt)); };
    const pass = () => S.low || S.stance, tall = () => TALL[S.mode === 'slide' ? 'slide' : pass()] * size;
    const free = (x, z, y, h, r) => !W.block(x, z, r == null ? RAD0 * 0.8 : r, y + 0.06, y + h);

    /* ── where the hands and feet are: each stays where it is put, and steps to a new place when the body has gone on ── */
    const L4 = ['hR', 'hL', 'fR', 'fL'];
    function plant(k, p) { limbs[k] = { p: p.slice(), a: p.slice(), b: p.slice(), t: 1, T: 0.2 }; }
    function moveLimb(k, to, T, arc) { const l = limbs[k]; if (!l) { plant(k, to); return; } l.a = l.p.slice(); l.b = to.slice(); l.t = 0; l.T = T; l.arc = arc || 0; }
    function limbStep(dt, n) { L4.forEach(k => { const l = limbs[k]; if (!l || l.t >= 1) return; l.t = Math.min(1, l.t + dt / l.T); const f = smooth(l.t), q = Math.sin(Math.PI * f) * (l.arc || 0); l.p = l.a.map((v, i) => mix(v, l.b[i], f) + (i === 1 ? q * 0.5 : (n ? n[i === 0 ? 0 : 1] : 0) * q)); }); }
    /* k steps to where it should be, once it is further than far from it and its partner is still */
    function follow(k, want, far, T, lead, arc) {
      const l = limbs[k]; if (!l) { plant(k, want); return; }
      const other = limbs[k[0] + (k[1] === 'R' ? 'L' : 'R')]; if (l.t < 1) { return; }
      const d = Math.hypot(want[0] - l.p[0], want[1] - l.p[1], want[2] - l.p[2]);
      if (d > far && (!other || other.t >= 1 || d > far * 2.2)) moveLimb(k, want.map((v, i) => v + (lead ? lead[i] : 0)), T, arc);
    }
    const drop4 = () => L4.forEach(k => { delete limbs[k]; });
    /* a point of the world in the body's frame, px from the hips (at height y px over S.y) */
    let tipA = 0, tipY = 0;      // (the whole body tipped over sideways while it is drawn, about a point tipY px up)
    function local(p, hipY, hipZ) { const c = Math.cos(S.yaw), s = Math.sin(S.yaw), dx = p[0] - S.x, dz = p[2] - S.z; let x = (-dx * s + dz * c) / K, y = (p[1] - S.y) / K; if (tipA) { const q = Math.cos(tipA), t = Math.sin(tipA), y2 = y - tipY, x2 = x * q + y2 * t; y = -x * t + y2 * q + tipY; x = x2; } return [x, y - hipY, (dx * c + dz * s) / K - (hipZ || 0)]; }

    /* ── going along the ground (and through the air): the boxes in the way stop it, sliding along them ── */
    function walls(nx, nz, y0, y1) { return W.block(nx, nz, RAD0, y0, y1); }
    function shift(dx, dz, h, step) {
      let hit = null; const y0 = S.y + (step == null ? STEP : step), y1 = S.y + h;
      const at = W.block(S.x, S.z, 0.1, y0, y1);             // (let go of something with a wall under it: out of the wall, the short way)
      if (at) { const o2 = [[at.x0 - 0.21 - S.x, 0], [at.x1 + 0.21 - S.x, 0], [0, at.z0 - 0.21 - S.z], [0, at.z1 + 0.21 - S.z]].sort((p, q) => Math.hypot(...p) - Math.hypot(...q)).find(q => !W.block(S.x + q[0], S.z + q[1], 0.12, y0, y1)); if (o2) { const l = Math.hypot(...o2), k = Math.min(1, 0.035 / l); S.x += o2[0] * k; S.z += o2[1] * k; return at; } }
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.08));
      for (let i = 0; i < n; i++) {
        const was = walls(S.x, S.z, y0, y1);                 // (already in it: let it out)
        const bx = walls(S.x + dx / n, S.z, y0, y1); if (!bx || (was && bx === was)) S.x += dx / n; else { hit = bx; }
        const bz = walls(S.x, S.z + dz / n, y0, y1); if (!bz || (was && bz === was)) S.z += dz / n; else { hit = bz; }
      }
      return hit;
    }

    /* ═══ edges: which one can be held from here ═══ */
    function hangAt(e, s) {      // the body hanging from e at s: { x, y (the feet), z, yaw, braced, feet }
      const p = eP(e, s), n = eN(e), t = eT(e), yaw = Math.atan2(-n[1], -n[0]), rx = -Math.sin(yaw), rz = Math.cos(yaw);
      let feet = null, braced = false;
      if (e.side) { feet = {}; braced = true; }      // (a pool's: nothing to look for)
      else if (!e.bar) {
        const hy = e.y - HANG.braced * size, fy = hy - 126 * K; feet = {};
        [['fR', 1], ['fL', -1]].forEach(([k, sd]) => { const ox = p[0] + n[0] * 0.5 + rx * sd * 17 * K, oz = p[2] + n[1] * 0.5 + rz * sd * 17 * K;
          for (const y of [fy, fy + 0.16, fy - 0.12]) { const h = W.ray(ox, y, oz, -n[0], 0, -n[1], 0.95); if (h && h.t > 0.12 && Math.abs(h.nx * n[0] + h.nz * n[1]) > 0.7 && y > 0.05) { feet[k] = [ox - n[0] * (h.t - 31 * K), y, oz - n[1] * (h.t - 31 * K)]; braced = true; break; } } });
      }
      const out = e.bar ? 0 : braced ? OUT * K : 26 * K, c = e.bar ? e.w || 0 : 0;
      return { x: p[0] + n[0] * out - n[0] * c, z: p[2] + n[1] * out - n[1] * c, y: e.y - (braced ? HANG.braced : HANG.free) * size - 187 * K, yaw, braced, feet };
    }
    const hangFree = (h, e) => !W.block(h.x, h.z, 0.1, Math.max(h.y + 0.75, h.y + 0.75), e.y - 0.16);      // (room for the body, legs left out: they bend)
    /* the best edge to catch now: near the hands, on the body's side of it, not behind the back */
    function catchable(maxOut, lo, hi, want) {
      let best = null, bs = 1e9; const f = want || fwd();
      for (const e of W.edges) {
        const dy = e.y - S.y; if (dy < lo * size || dy > hi * size) continue;
        const n = eN(e), s0 = eS(e, S.x, S.z), s = clamp(s0, e.a + 0.12, e.b - 0.12); if (Math.abs(s - s0) > 0.32 || e.b - e.a < 0.24) continue;
        const across = (e.ax === 'x' ? S.z : S.x), d = (across - e.c) * e.n; if (d < (e.bar ? -0.3 : -0.12) || d > maxOut) continue;
        const toward = -(f[0] * n[0] + f[1] * n[1]); if (toward < 0.35) continue;
        const h = hangAt(e, s); if (!hangFree(h, e)) continue;
        if (h.y + 0.5 < W.ground(h.x, h.z, 0.1, e.y - 0.5).y) continue;      // (the ground is right there)
        const sc = Math.abs(d) + Math.abs(s - s0) + Math.abs(dy - 1.6 * size) * 0.7 - toward * 0.3; if (sc < bs) { bs = sc; best = { e, s, h }; }
      }
      return best;
    }
    function grab(q, quiet) {      // take hold of edge q.e at q.s
      const v0 = [S.vx || 0, S.vy || 0, S.vz || 0];
      const { e, s, h } = q; drop4(); S.vx = S.vy = S.vz = 0; S.low = null; S.stance = 'stand'; peak = 0; lastWall = null;
      const t = eT(e), rs = Math.sign(-Math.sin(h.yaw) * t[0] + Math.cos(h.yaw) * t[1]) || 1;      // (the body's right, along the edge)
      go('hang', { e, s, h, rs, from: [S.x, S.y, S.z, S.yaw], in: 0, sp: 0 });
      swayV += e.bar || !h.braced ? 2.2 : 0; if (mo) mo.v = v0.map((v, i) => clamp(v * (i === 1 ? 0.3 : 0.28), -1.4, 1.4)); else kick = v0;      // (caught with the speed there was: the body goes on a little)
      if (e.bar && !quiet) {      // a bar caught with some speed: the body swings on under it. (Nearly still, or with the next of the monkey bars to go on to: just hanging)
        const n = eN(e), v = -(v0[0] * n[0] + v0[2] * n[1]), R = HANG.free * size;
        if (Math.abs(v) > 1.2 && !(push > 0.3 && barAhead(e))) go('barswing', { e, s, h, rs, n, c: 0, free: true, held: !!IN.jumpHeld, wait: push > 0.3, th: Math.asin(clamp(-((S.x - h.x) * n[0] + (S.z - h.z) * n[1]) / R, -0.8, 0.8)), w: clamp(v * 0.92 / size, -5.6, 5.6), from: [S.x, S.y, S.z, S.yaw], in: 0 });
        else D.wait = false;
      }
      const w = handSpots(e, s, rs); plant('hR', w.hR); plant('hL', w.hL); if (h.feet) ['fR', 'fL'].forEach(k => { if (h.feet[k]) plant(k, h.feet[k]); });
      if (!quiet) say(e.bar ? 'Bar hang' : h.braced ? 'Ledge grab' : 'Free hang');
    }
    function handSpots(e, s, rs) {
      const g = e.bar ? 24 * K : 26 * K, lim = v => clamp(v, e.a + 0.03, e.b - 0.03), n = eN(e), q = v => { const p = eP(e, lim(v)); return [p[0] - n[0] * (e.bar ? 0.02 : 0.015), p[1] + 0.01, p[2] - n[1] * (e.bar ? 0.02 : 0.015)]; };
      return { hR: q(s + rs * g), hL: q(s - rs * g) };
    }
    /* somewhere to be on top of the edge: { x, z, y, stance } */
    function onTop(e, s) {
      const p = eP(e, s), n = eN(e), thin = e.bar;
      for (const d of thin ? [0.02] : [0.26, 0.18, 0.1]) {
        const x = p[0] - n[0] * d, z = p[2] - n[1] * d, g = W.ground(x, z, 0.06, e.y + 0.12, true); if (Math.abs(g.y - e.y) > 0.13) continue;
        const h = W.room(x, z, 0.1, g.y + 0.03);
        for (const st of ['stand', 'crouch', 'prone']) if (h > TALL[st] * size + 0.02 && free(x, z, g.y + 0.04, TALL[st] * size, thin || d < 0.2 ? 0.06 : 0.12)) { if (st === 'prone' && d < 0.26) continue; return { x, z, y: g.y, stance: st, thin: d < 0.2 }; }
      }
      return null;
    }
    /* the next edge to go to, from hanging at (e, s): going (side: ±1 along it, up: ±1), as far as far. → { e, s, h, corner } */
    function nextEdge(e, s, side, up, far) {
      const p = eP(e, s), n = eN(e), t = eT(e), gx = t[0] * side, gz = t[1] * side; let best = null, bs = 1e9;
      const end = side ? (side > 0 ? e.b : e.a) : s;
      for (const q of W.edges) {
        if (q === e || q.bar !== e.bar && Math.abs(q.y - e.y) > 1.2) continue;
        const dy = q.y - e.y; if (Math.abs(dy) > (up ? 1.2 : 0.62)) continue;
        if (up && dy * up < 0.25) continue;
        const m = eN(q), nn = m[0] * n[0] + m[1] * n[1]; if (nn < -0.5) continue;      // (facing the other way)
        const inset = Math.min(0.14, (q.b - q.a) / 2 - 0.01);
        let r;
        if (q.ax !== e.ax) {                                 // round a corner: the point of it nearest our edge
          if (up) continue;
          r = clamp(e.c + (e.ax === 'x' ? 0 : 0), q.a + inset, q.b - inset);
          const out = m[0] * gx + m[1] * gz;                 // (+: facing the way we go: an outside corner; −: an inside one)
          if (out > 0) { if (Math.abs(q.c - end) > 0.3) continue; r = clamp(e.c - e.n * 0.2, q.a + inset, q.b - inset); if (Math.abs(r - e.c) > 0.5) continue; }
          else { const ah = (q.c - s) * side; if (ah < 0 || ah > 0.75) continue; r = clamp(e.c + e.n * 0.32, q.a + inset, q.b - inset); if (Math.abs(r - e.c) > 0.6) continue; }
        } else {
          if (Math.abs(q.c - e.c) > (q.bar ? 0.2 : 0.42)) continue;
          if (side) { r = side > 0 ? Math.max(q.a + inset, s + 0.2) : Math.min(q.b - inset, s - 0.2); if (r > q.b - inset + 1e-6 || r < q.a + inset - 1e-6) continue; }
          else { r = clamp(s, q.a + inset, q.b - inset); }
        }
        const P = eP(q, r), dx = P[0] - p[0], dz = P[2] - p[2], along = dx * gx + dz * gz, d = Math.hypot(dx, dy, dz);
        if (d > far) continue; if (!side && Math.hypot(dx, dz) > 0.7) continue;
        const h = hangAt(q, r); if (!hangFree(h, q)) continue;
        const sc = d + Math.abs(dy) * (up ? 0 : 0.8) - (h.braced ? 0.1 : 0) + (q.ax !== e.ax && q.b - q.a < 0.5 ? 1.2 : 0);      // (rather across to the next edge than round the end of a thin wall)
        if (sc < bs) { bs = sc; best = { e: q, s: r, h, corner: q.ax !== e.ax }; }
      }
      return best;
    }
    /* an edge to jump to, that way (unit x, z): opposite (facing us), or the same way on (bars) */
    function leapTo(way, max, facing, sideways, low) {
      let best = null, bs = 1e9; const hy = S.y + 1.6 * size;
      for (const e of W.edges) {
        const n = eN(e), nn = n[0] * way[0] + n[1] * way[1]; if (facing && !(nn < -0.7)) continue;
        const inset = Math.min(0.2, (e.b - e.a) / 2 - 0.01), s = clamp(eS(e, S.x, S.z) + (sideways ? eT(e)[0] * way[0] * 1.2 + eT(e)[1] * way[1] * 1.2 : 0), e.a + inset, e.b - inset), p = eP(e, s), dx = p[0] - S.x, dz = p[2] - S.z, along = dx * way[0] + dz * way[1], off = Math.abs(-dx * way[1] + dz * way[0]), dy = e.y - hy;
        if (along < 0.45 || along > max || off > (sideways ? 0.5 : 0.75) || dy > 0.75 || dy < (low === true ? (e.bar ? -1.35 : -0.9) : low || -2.6)) continue;
        if (D.e && (e === D.e || D.e.bar && e.bar && e.ax === D.e.ax && Math.abs(e.y - D.e.y) < 0.05 && Math.abs(e.c - D.e.c) < 0.15)) continue; if (sideways && D.e && Math.abs(eN(D.e)[0] * n[0] + eN(D.e)[1] * n[1]) < 0.5) continue;
        const h = hangAt(e, s); if (!hangFree(h, e)) continue;
        const sc = along + off * 1.5 + Math.abs(dy) * 0.8; if (sc >= bs) continue;
        const T = clamp(Math.hypot(h.x - S.x, h.z - S.z) / 5.4, 0.34, 0.95), vy = (h.y - S.y + 0.5 * G * T * T) / T; if (vy > 6.6) continue;
        let ok = true; for (let i = 2; i < 9 && ok; i++) { const u = i / 10, x = mix(S.x, h.x, u), z = mix(S.z, h.z, u), y = S.y + vy * u * T - 0.5 * G * u * u * T * T; if (W.block(x, z, 0.12, y + 0.35, y + 1.45)) ok = false; }
        if (ok) { bs = sc; best = { e, s, h, T, vy }; }
      }
      return best;
    }
    function fly(q, clipId, name, turn) {      // a jump that ends holding q
      go('fly', { q, clipId, a: [S.x, S.y, S.z, S.yaw], T: q.T, vy: q.vy, turn: turn || 0 }); drop4(); say(name);
    }

    /* ═══ the start of each move ═══ */
    function jumpUp(v, name) { S.vy = v; go('air', { leap: Math.hypot(S.vx, S.vz) > 1, v0: v, name }); S.air = 0; peak = S.y; noGrab = 0; if (name) say(name); }
    /* something ahead to get over: { d (how far), h (how high), deep, land } */
    function ahead(f, max) {
      const hit = [0.42, 0.75, 0.97, 1.15].map(y => W.ray(S.x, S.y + y, S.z, f[0], 0, f[1], max + RAD0, null, true)).filter(Boolean).sort((a, b) => a.t - b.t)[0];
      if (!hit || -(hit.nx * f[0] + hit.nz * f[1]) < 0.55) return null;
      const at = d => W.ground(S.x + f[0] * d, S.z + f[1] * d, 0.05, S.y + 6, true).y - S.y, d = hit.t, h = Math.max(at(d + 0.03), at(d + 0.08));
      let deep = 0.05; while (deep < 2.2 && at(d + deep) > h - 0.3) deep += 0.05;
      return { d, h, deep, n: [hit.nx, hit.nz], b: hit.b, land: at(d + deep + 0.42) };
    }
    function vault(q, f) { return S.speed > 3 && vaultTo(q, f, 0.8) || vaultTo(q, f, 0.45); }
    function vaultTo(q, f, past) {      // past: how far behind it they come down
      { const sq = -(f[0] * q.n[0] + f[1] * q.n[1]); q = Object.assign({}, q, { d: q.d * sq, deep: q.deep * sq }); }      // (seen at a slant: how far and how deep it is straight on)
      const n = q.n, w = [-n[0], -n[1]], v = Math.max(3.4, Math.min(5.6, S.speed)), long = q.deep > 0.62, id = long ? 'kongVault' : q.h < 0.72 * size ? 'stepVault' : 'speedVault';
      // straight over it, whichever way it is come at (a little of the slant kept)
      const g = nz([w[0] + f[0] * 0.6, 0, w[1] + f[1] * 0.6]), c = Math.max(0.5, -(g[0] * n[0] + g[2] * n[1])), len = (q.d + q.deep + past) / c, x1 = S.x + g[0] * len, z1 = S.z + g[2] * len;
      const top = S.y + q.h, gy = W.ground(x1, z1, 0.12, S.y + STEP).y;
      if (W.block(S.x + g[0] * (q.d + q.deep / 2) / c, S.z + g[2] * (q.d + q.deep / 2) / c, 0.12, top + 0.06, top + 0.85) || W.block(x1, z1, 0.16, Math.max(gy, S.y - 0.6) + STEP, S.y + 1.4)) return false;
      go('vault', { id, a: [S.x, S.y, S.z], b: [x1, S.y, z1], top, d0: q.d / c / len, d1: (q.d + q.deep) / c / len, T: Math.max(len / v, 0.4), v, r0: crowd && lastDraw ? lastDraw.rig || crowd.sample(look, Object.assign({}, lastDraw, { from: null, bank: 0 })) : null, g: [g[0], g[2]], hand: [S.x + g[0] * (q.d + Math.min(q.deep / 2, 0.22)) / c, top, S.z + g[2] * (q.d + Math.min(q.deep / 2, 0.22)) / c] });
D.len = len; D.n = n;
      drop4(); say({ kongVault: 'Kong vault', stepVault: 'Step vault', speedVault: 'Speed vault' }[id]); return true;
    }
    /* the pose in a vault, before the legs are fitted: the hips up in time to be over it, and down again only behind it */
    function vaultRig(D, u) {
      const r = clip(D.id, u), top = (D.top - S.y) / K, len = Math.hypot(D.b[0] - D.a[0], D.b[2] - D.a[2]) || 1, d0 = D.d0 - 0.3 / len, d1 = D.d1 + 0.1 / len, up = smooth(u / Math.max(0.2, d0)), dn = 1 - smooth((u - d1) / Math.max(0.12, 1.12 - d1)), over = top + r.y + 6, base = 176;
      r.y = u < (d0 + d1) / 2 ? mix(base, over, up) : mix(base, over, dn); const k = D.r0 ? smooth(u * D.T / 0.13) : 1; return k < 1 ? mixRig(Object.assign({}, REST, D.r0), r, k) : r;      // (out of the way they were running)
    }
    function mantle(e, s, top, fromHang) {
      const n = eN(e), h = hangAt(e, s), rs = Math.sign(-Math.sin(h.yaw) * eT(e)[0] + Math.cos(h.yaw) * eT(e)[1]) || 1, w = handSpots(e, s, rs);
      const y0 = (S.y - e.y) / K + 187, u0 = fromHang ? 0 : clamp((y0 + 150) / 200, 0, 0.55);      // (from the ground: from where the hips already are)
      go('mantle', { e, s, top, a: [S.x, S.y, S.z, S.yaw], h, u: u0, u0, T: (fromHang ? 0.85 : 0.72), yaw: h.yaw }); S.vx = S.vz = S.vy = 0;
      if (!limbs.hR || !fromHang) { plant('hR', w.hR); plant('hL', w.hL); }
      delete limbs.fR; delete limbs.fL; say(top.thin && e.bar ? 'Climb onto the bar' : 'Climb up');
    }
    function wallUp(q) { go('wallup', { n: q.n, T: 0.46, v: 4.9 + Math.min(1, S.speed / RUN) * 0.8, d: q.d }); S.vx = S.vz = 0; drop4(); say('Wall run up'); }
    function sideWall(max) {      // a wall beside us to run along: { n, d, t (the way along it) }
      const v = Math.hypot(S.vx, S.vz); if (v < 2.6) return null; const f = [S.vx / v, S.vz / v];
      for (const sd of [1, -1]) for (const k of [1, 0.45]) {
        const w = nz([-f[1] * sd * k + f[0] * (1 - k), 0, f[0] * sd * k + f[1] * (1 - k)]), a = W.ray(S.x, S.y + 0.45, S.z, w[0], 0, w[2], max), b = W.ray(S.x, S.y + 1.35, S.z, w[0], 0, w[2], max);
        if (!a || !b || a.ny || b.ny || a.nx !== b.nx || a.nz !== b.nz) continue;
        const n = [a.nx, a.nz], into = -(f[0] * n[0] + f[1] * n[1]); if (into > 0.8 || into < -0.15) continue;
        const t = nz([f[0] + n[0] * into, 0, f[1] + n[1] * into]); return { n, d: a.t * Math.abs(w[0] * n[0] + w[2] * n[1]), t: [t[0], t[2]], sd: Math.sign(-(n[0] * -t[2] + n[1] * t[0])) || 1 };
      }
      return null;
    }
    function wallRun(q) { const v = Math.max(4.4, Math.hypot(S.vx, S.vz)); go('wallrun', { n: q.n, t: q.t, sd: q.sd, v, T: 1.5, y0: S.y }); S.vy = 2.9; drop4(); lastWall = q.n.join(); say('Wall run'); }
    function ticTac() {      // bouncing off a wall near by
      const v = Math.hypot(S.vx, S.vz), f = v > 0.5 ? [S.vx / v, S.vz / v] : fwd(); let hit = null;
      for (let i = 0; i < 8; i++) { const a = Math.atan2(f[1], f[0]) + [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, Math.PI][i], h = W.ray(S.x, S.y + 0.7, S.z, Math.cos(a), 0, Math.sin(a), 0.62); if (h && !h.ny && (!hit || h.t < hit.t - 0.05)) hit = h; }
      if (!hit) return false; const n = [hit.nx, hit.nz], id = n.join(); if (id === lastWall && S.mode !== 'wallrun' && S.mode !== 'wallup') return false; lastWall = id;
      const into = S.vx * n[0] + S.vz * n[1], tx = S.vx - n[0] * into, tz = S.vz - n[1] * into, want = push > 0.2 ? dir : [0, 0], wt = want[0] * -n[1] + want[1] * n[0];
      S.vx = n[0] * 3.7 + tx * 0.75 - n[1] * wt * 1.6; S.vz = n[1] * 3.7 + tz * 0.75 + n[0] * wt * 1.6;
      const side = Math.sign(-Math.sin(S.yaw) * n[0] + Math.cos(S.yaw) * n[1]) || 1;
      jumpUp(5.0, 'Tic tac'); D.tic = side; D.turn = Math.atan2(S.vz, S.vx); return true;
    }
    function roll(name, f0) {      // the way they are moving (g), whichever way they face: turning to it, or, going backwards, over backwards
      const h = Math.hypot(S.vx, S.vz), g = h > 0.5 ? [S.vx / h, S.vz / h] : fwd(), f = fwd(), back = g[0] * f[0] + g[1] * f[1] < -0.42, v = Math.max(back ? 3 : 3.6, Math.min(RUN, S.speed));
      go('roll', { f: f0, f0, v, g, back }); say(back ? 'Backward roll' : name);
    }
    function land(h, g) {
      S.vy = 0; S.falls = h; peak = S.y; lastWall = null;
      const v = Math.hypot(S.vx, S.vz); S.speed = v;
      if (g.soft) { say('Soft landing'); go('land', { T: 0.4 }); S.speed = 0; return; }
      if (h > 1.9 && (v > 2.4 || IN.crouchHeld) && pass() !== 'prone') { roll('Landing roll', 44); return; }
      if (h > 6.5) { say('Hard landing', { hard: true }); go('land', { T: 1.5, hard: true }); S.speed = 0; return; }
      if (h > 2.6) { go('land', { T: 0.65 }); say('Landing'); S.speed = 0; return; }
      go('ground');
    }

    /* ═══ every kind of moving ═══ */
    const M = {
      ground(dt) {
        const f = fwd(), st = pass(), g = W.ground(S.x, S.z, 0.13, S.y + STEP), wet = W.pool(S.x, S.z);
        if (wet && S.y < wet.top - 0.95 * size) { go('swim', { v: Math.min(0, S.vy || 0), Y: S.y }); S.stance = 'stand'; S.low = null; S.speed *= 0.6; say('Swim'); return; }
        if (g.y < S.y - 0.36) {                               // off the edge
          if (st !== 'stand' && push > 0.2 && lower()) return;
          S.vx = f[0] * S.speed; S.vz = f[1] * S.speed; S.vy = 0; peak = S.y; go('air', { fall: true }); return;
        }
        /* stairs: the body goes up and down them on a slope, the feet from tread to tread */
        const s0 = !!S.stair; S.stair = st !== 'prone' && onStairs(g, f); if (S.stair) { let n = 0, sum = 0; for (const d of [-0.2, -0.1, 0, 0.1, 0.2]) { const q = W.ground(S.x + f[0] * d, S.z + f[1] * d, 0.02, S.y + 0.42).y; if (Math.abs(q - g.y) < 0.45) { sum += q; n++; } } g.y = n ? sum / n : g.y; if (!s0) { drop4(); S.hip = 180; } } else if (s0) { delete limbs.fR; delete limbs.fL; }
        S.y = g.y > S.y ? Math.min(g.y, S.y + 3.2 * dt + (g.slope ? 7 * dt : 0)) : Math.max(g.y, S.y - 3.2 * dt - (g.slope ? 7 * dt : 0));
        // lower because of what is overhead, and up again when there is room
        const lift = S.stair ? 0.72 : 0.1, over = W.room(S.x, S.z, RAD0 * 0.8, S.y + lift) + lift,      // (floating treads ahead are not a ceiling)
          need = over > TALL.stand * size ? null : over > TALL.crouch * size ? 'crouch' : 'prone', rank = { stand: 0, crouch: 1, prone: 2 };
        S.low = need && rank[need] > rank[S.stance] ? need : null;
        const cur = pass(), h = TALL[cur] * size;
        // on something narrow: balancing; on a narrow ledge against a wall: the wall shimmy
        let nar = cur !== 'prone' && !S.stair ? narrow() : null; if (nar && cur === 'crouch' && !(nar.kind === 'sidle' && nar.wide > 0.27)) nar = null;
        if (nar && nar.kind === 'balance') { go('balance', { ax: nar.ax, c: nar.c }); say('Balance'); return; }
        if (nar && nar.kind === 'sidle' && S.speed < 3) { if (nar.wide > 0.27) flatTo('ledge', nar.n); else { go('sidle', { n: nar.n }); drop4(); say('Wall shimmy'); } return; }
        if (cur !== 'prone' && !S.stair && IN.eject && !doorNear() && toWall()) return;
        if (cur === 'stand' && !S.stair && push > 0.3 && gapAhead(fwd())) return;
        if (cur === 'crouch' && !S.stair && push > 0.3 && gapAhead(dir, true)) { push = 0; S.speed = 0; if (!(S.clock - S.told < 2.5)) { S.told = S.clock; say('Too narrow: stand up to sidle'); } }
        const v = S.stair && cur !== 'prone' ? (cur === 'stand' ? (S.run ? 1.75 : 0.78) : 0.5) : cur === 'stand' ? (S.run ? RUN : WALK) : cur === 'crouch' ? CROUCH[+S.run] : PRONE[+S.run], want = push * v;
        if (push > 0.1) { face(Math.atan2(dir[1], dir[0]), dt, cur === 'prone' ? 3 : S.speed > 4 ? 8 : 13); emote = null; }
        const turned = push > 0.1 ? Math.max(0, Math.cos(wrap(Math.atan2(dir[1], dir[0]) - S.yaw))) : 1;
        S.speed += clamp(want * turned - S.speed, -(S.speed > want ? 13 : 20) * dt, (S.run ? 9 : 12) * dt);
        const q = fwd();
        if (cur === 'stand' && push > 0.3 && !S.stair && ladderDown(q)) return;
        if (push > 0.3 && cur === 'stand' && (holdFace(0.36) || holdPole(0.34) || holdRope(0.36))) return;
        // a door
        if (cur === 'stand' && doorAhead(q)) return;
        if (cur === 'stand' && !S.stair && S.cool <= 0) { const w = windowAhead(q); if (w && windowThrough(w, S.speed > 3)) return; }
        // what is ahead
        if (push > 0.3 && cur !== 'prone' && !S.stair) {
          const a = ahead(q, S.speed > 3 ? 0.55 + S.speed * 0.07 : IN.jump ? 0.7 : 0.32);
          // at a run, a vault starts early enough to get the legs up
          if (S.run && S.speed > 3 && cur === 'stand' && S.cool <= 0) { const far = ahead(q, 0.72 + S.speed * 0.14); if (far && far.h > STEP && far.h <= 1.32 * size && far.deep < 1.35 && far.land < far.h - 0.3 && !W.block(S.x + q[0] * far.d * 0.5, S.z + q[1] * far.d * 0.5, 0.15, S.y + STEP, S.y + 1.5) && W.ground(S.x + q[0] * far.d * 0.6, S.z + q[1] * far.d * 0.6, 0.1, S.y + STEP).y > S.y - 0.3 && vault(far, q)) return; }
          if (a && a.h > STEP) {
            const under = W.room(S.x + q[0] * (a.d + 0.1), S.z + q[1] * (a.d + 0.1), 0.05, S.y + 0.02);
            if (IN.jump && a.h > 1.35 * size && S.speed > 3.2 && cur === 'stand') { wallUp(a); return; }
            if ((IN.jump || S.run && S.speed > 3) && a.h <= 1.32 * size && cur === 'stand') {
              if (a.deep < 1.35 && (a.deep < 0.65 || S.speed > 3) && a.land < a.h - 0.3 && vault(a, q)) return;
              if (onto(a)) return;
            }
          }
          // a gap under something: down to go through it (at a run: a slide)
          const gl = 0.34 + S.speed * (S.speed > 3.4 ? 0.14 : 0.09), gx = S.x + q[0] * gl, gz = S.z + q[1] * gl, hit = W.block(gx, gz, RAD0 * 0.9, S.y + STEP, S.y + h);
          if (hit && hit.m !== 'pkrung' && hit.m !== 'rail' && hit.y0 > S.y + 0.5 * size && !(cur === 'stand' && (a2 => a2 && a2.h <= 1.32 * size && a2.deep < 0.65)(a || ahead(q, 1)))) {      // (a low rail is for vaulting)
            const gap = hit.y0 - S.y, blk = W.block(gx, gz, RAD0 * 0.9, S.y + STEP, S.y + Math.min(gap - 0.01, h));
            if (!blk) {
              if (S.speed > 3.4 && gap > TALL.slide * size) { slide(); return; }
              const to = gap > TALL.crouch * size ? 'crouch' : gap > TALL.prone * size ? 'prone' : null;
              if (to === 'prone' && cur !== 'prone') { S.low = 'prone'; go('getdown', { auto: true }); S.auto = true; say('Crawl under'); return; }
              if (to === 'crouch' && cur === 'stand') { S.stance = 'crouch'; S.auto = true; say('Crouch under'); }
            }
          }
        }
        if (S.auto && !S.low && S.stance !== 'stand') {      // through it: up again
          const ax = S.x + q[0] * 0.55, az = S.z + q[1] * 0.55;
          if (W.room(S.x, S.z, RAD0, S.y + 0.1) > TALL.stand * size && !W.block(ax, az, RAD0, S.y + STEP, S.y + TALL.stand * size)) { S.auto = false; if (S.stance === 'prone') { go('getup', { to: 'stand' }); return; } S.stance = 'stand'; }
        }
        // the buttons
        if (IN.jump) {
          if (cur === 'prone') { if (!S.low) go('getup', { to: 'crouch' }); return; }
          if (cur === 'crouch') {
            if (S.speed > 0.6 && S.run) { S.speed = Math.max(S.speed, 3.2); go('roll', { f: 0, f0: 0, v: 3.7 }); say('Dive roll'); return; }
            if (S.speed > 0.4) { go('flop', { d: 0 }); say('Dive to the ground'); return; }
            if (!S.low) S.stance = 'stand'; return;
          }
          S.vx = q[0] * S.speed; S.vz = q[1] * S.speed;
          const sw = S.speed > 3.4 && sideWall(0.75); if (sw) { wallRun(sw); return; }
          const pole = holdPole(0.45); if (pole) return;
          const face0 = holdFace(0.5); if (face0) return; if (holdRope(0.55)) return;
          // from the edge of a drop: to a bar, or an edge facing us, within reach across it
          if (push > 0.3 && W.ground(S.x + q[0] * 0.9, S.z + q[1] * 0.9, 0.1, S.y + STEP).y < S.y - 0.8) { D = {}; const t = leapTo(q, 4.3, true, false, true); if (t) { fly(t, 'fall', t.e.bar ? 'Jump to the bar' : 'Jump to the edge'); return; } }
          if (S.speed > 1) { const k = S.speed > 3.6 ? 1.06 : 1.12; S.vx *= k; S.vz *= k; jumpUp(S.speed > 3.6 ? 5.1 : 4.7, S.speed > 3.6 ? 'Running jump' : 'Leap'); }
          else jumpUp(4.75, 'Jump');
          return;
        }
        if (IN.crouch) { if (S.speed > 3.6 && cur === 'stand') { slide(); return; } S.auto = false; if (cur === 'prone' && !S.low) { go('getup', { to: 'crouch' }); return; } S.stance = S.stance === 'crouch' ? 'stand' : 'crouch'; }
        if (IN.prone) { S.auto = false; if (S.stance === 'prone') { if (!S.low) go('getup', { to: 'stand' }); } else { go('getdown'); say('Lie down'); } return; }
        if (IN.drop && (ladderDown(q, true) || lower())) return;
        if (!S.stair && push > 0.3 && cur !== 'prone' && S.speed < 3 && S.y > 0.3 && W.ground(S.x + q[0] * 0.3, S.z + q[1] * 0.3, 0.05, S.y + 0.2).y < S.y - 0.5 && ledgeAhead(q)) return;
        const px = S.x, pz = S.z, hit = shift(q[0] * S.speed * dt, q[1] * S.speed * dt, h, S.stair ? 0.5 : null), moved = Math.hypot(S.x - px, S.z - pz); if (push > 0.3 && W.doors.length) doorway(q, dt); if (S.stair) treads(dt, q);
        if (!S.stair && hit && push > 0.3 && cur !== 'prone' && S.y > 0.3 && ledgeAhead(q)) return;
        if (hit) S.speed = Math.min(S.speed, Math.max(0.5, moved / dt));
        S.phase += gait(moved);
      },
      door(dt) {                                           // a hand to the handle; the door is pulled (a step back out of its way) or pushed
        const d = D.d, A = W.doorAt(d, d.a), hx = A.o[0] + A.u[0] * (d.W - 0.09), hz = A.o[1] + A.u[1] * (d.W - 0.09); let v = 0;
        const go2 = (x, z, k) => { const dx = x - S.x, dz = z - S.z, l = Math.hypot(dx, dz); if (l < 0.02) return; const m = Math.min(l, k * dt); shift(dx / l * m, dz / l * m, TALL.stand * size); v = m / dt; };
        if (S.t < 0.3) { if (D.at) go2(D.at[0], D.at[1], 1.7); } else { if (!D.on) { D.on = true; d.to = D.to; d.rate = 1.7; say(d.win ? D.to ? 'Open the window' : 'Close the window' : D.to ? (d.gate ? 'Open the gate' : 'Open the door') : (d.gate ? 'Close the gate' : 'Close the door')); } if (D.back) go2(D.back[0], D.back[1], 2.3); }
        S.speed += (v - S.speed) * Math.min(1, dt * 12); S.phase += gait(D.back && D.on ? -v * dt : v * dt);
        const s = (S.x - A.o[0]) * A.w[0] + (S.z - A.o[1]) * A.w[1] > 0 ? 1 : -1; D.h = [hx + A.w[0] * s * 0.07, d.y + (d.win && !d.low ? 0.32 : Math.min(1.0, d.h * 0.8)), hz + A.w[1] * s * 0.07]; face(Math.atan2(hz - S.z, hx - S.x), dt, 7);
        if (S.t > (D.back ? 0.72 : 0.62)) { S.cool = 0.15; go('ground'); }
      },
      revolve(dt) {                                        // round with a revolving door: half a turn, between two of its wings
        const d = D.d; D.u = Math.min(1, D.u + dt / (S.run ? 0.95 : 1.35)); const u = D.u, m = smooth(clamp((u - 0.14) / 0.72, 0, 1)), a = D.a + Math.PI * m, r = u < 0.2 ? mix(D.r, 0.24, smooth(u / 0.2)) : u > 0.8 ? mix(0.24, 0.8, smooth((u - 0.8) / 0.2)) : 0.24, x = d.c[0] + Math.cos(a) * r, z = d.c[1] + Math.sin(a) * r, mv = Math.hypot(x - S.x, z - S.z), was = d.a;
        d.held = true; d.shut.off = true; d.a = mix(D.w0, D.w1, smooth(clamp(u / 0.16, 0, 1))) + Math.PI * m; d.v = clamp((d.a - was) / dt, 0, 3); if (mv > 1e-4) face(Math.atan2(z - S.z, x - S.x), dt, 9); S.x = x; S.z = z; S.speed += (Math.min(1.8, mv / dt) - S.speed) * Math.min(1, dt * 10); S.phase += gait(mv);
        if (u >= 1) { d.held = false; d.shut.off = false; S.speed = 1.2; go('ground'); }
      },
      mount(dt) {                                          // from the top of a ladder down onto it: turn round, over the edge, feet to the rungs
        D.u = Math.min(1, D.u + dt / 0.85); const k = smooth(D.u), over = smooth(clamp(D.u / 0.7, 0, 1)), dn = smooth(clamp((D.u - 0.3) / 0.7, 0, 1)); S.x = mix(D.a[0], D.b[0], over); S.z = mix(D.a[2], D.b[2], over); S.y = mix(D.a[1], D.b[1], dn); S.yaw = wrap(D.a[3] + wrap(D.yaw - D.a[3]) * smooth(clamp(D.u / 0.6, 0, 1))); S.speed = 0; peak = S.y;
        if (D.u >= 1) { const c = D.c; drop4(); go('climb', c); D.in = 1; }
      },
      air(dt) {
        S.air += dt; S.vy -= G * dt; S.vy = Math.max(S.vy, -22);
        if (push > 0.1 && !D.tic) { const v = Math.hypot(S.vx, S.vz), a = 5 * dt; S.vx += dir[0] * a * push; S.vz += dir[1] * a * push; const w = Math.hypot(S.vx, S.vz), m = Math.max(v, 2.4); if (w > m) { S.vx *= m / w; S.vz *= m / w; } }
        if (D.turn != null) face(D.turn, dt, 11); else if (push > 0.3) face(Math.atan2(dir[1], dir[0]), dt, 5);
        noGrab -= dt;
        const v = Math.hypot(S.vx, S.vz), hit = shift(S.vx * dt, S.vz * dt, TALL.stand * size, S.vy > 0 ? 0.05 : 0.12);
        S.speed = v;
        // the head against something
        if (S.vy > 0) { const r = W.room(S.x, S.z, 0.14, S.y + 1.2); if (r + 1.2 < TALL.stand * size + S.vy * dt) S.vy = Math.min(0, S.vy); }
        const y1 = S.y + S.vy * dt, g = W.ground(S.x, S.z, 0.14, S.y + 0.12);
        if (S.y > peak) peak = S.y;
        if (S.y < -0.02 && !W.pool(S.x, S.z)) {      // under the ground: by the rim of a pool, into it; anywhere else, back on top
          const p = S.y < -0.55 && W.pools.find(q => S.x > q.x0 - 0.5 && S.x < q.x1 + 0.5 && S.z > q.z0 - 0.5 && S.z < q.z1 + 0.5);
          if (p) { S.x = clamp(S.x, p.x0 + 0.05, p.x1 - 0.05); S.z = clamp(S.z, p.z0 + 0.05, p.z1 - 0.05); } else S.y = 0;
        }
        const w = W.pool(S.x, S.z);
        if (w && y1 < w.top - 0.45 * size && S.vy < 0) { S.y = y1; go('swim', { v: S.vy, Y: y1, in: true }); S.speed = v * 0.6; say('Splash!'); return; }
        if (S.vy <= 0 && y1 <= g.y) { const h = peak - g.y; S.y = g.y; land(h, g); return; }
        S.y = y1;
        if (IN.drop) noGrab = 0.5;
        if (v > 1.5 && !flip) for (const d of W.doors) {      // straight in (or out) through an open one
          if (!d.win || d.low || d.a < 0.8 || S.y < d.y - 0.85 || S.y > d.y + 0.2) continue; const rx = S.x - d.mid[0], rz = S.z - d.mid[1], c = rx * d.dn[0] + rz * d.dn[1], s = rx * d.ds[0] + rz * d.ds[1], to = -(S.vx * d.dn[0] + S.vz * d.dn[1]) * Math.sign(c);
          if (Math.abs(s) < d.W / 2 && to > 1.2 && Math.abs(c) < 0.36 + to * 0.08 && Math.abs(c) > 0.1 && windowThrough(d, true)) return;
        }
        if (noGrab <= 0 && !IN.crouchHeld) {
          const c = catchable(0.62, 1.12, S.vy > 1.5 ? 1.7 : 1.86, v > 0.8 && !D.tic ? [S.vx / v, S.vz / v] : D.tic ? [S.vx / v, S.vz / v] : null);
          if (c && (S.vy < 2.2 || c.e.y - S.y < 1.5)) { grab(c); return; }
          if (holdFace(0.5) || holdPole(0.42) || holdRope(0.55)) return;
        }
        if (IN.jump) { const s = !D.tic && S.air > 0.05 && sideWall(0.7); if (s && s.n.join() !== lastWall && v > 3.4 && S.vy > -4) { wallRun(s); return; } if (ticTac()) return; }
        if (hit && S.vy < 0 && v < 0.4) { S.vx *= 0.9; S.vz *= 0.9; }
      },
      vault(dt) {
        const u = Math.min(1, S.t / D.T); S.x = mix(D.a[0], D.b[0], u); S.z = mix(D.a[2], D.b[2], u); S.yaw = wrap(S.yaw + wrap(Math.atan2(D.g[1], D.g[0]) - S.yaw) * Math.min(1, dt * 12)); S.speed = D.v;
        if (u >= 1) { S.vx = D.g[0] * D.v; S.vz = D.g[1] * D.v; const g = W.ground(S.x, S.z, 0.13, S.y + STEP); if (g.y < S.y - 0.36) { S.vy = -1; peak = S.y + 0.3; go('air', { leap: true }); } else go('ground'); }
      },
      mantle(dt) {
        D.u = Math.min(1, D.u + dt / D.T * (D.u0 != null ? 1 - D.u0 * 0.2 : 1)); const u = D.u, up = smooth(clamp((u - D.u0) / (0.62 - D.u0), 0, 1)), inn = smooth(clamp((u - 0.42) / 0.58, 0, 1));
        S.y = mix(D.a[1], D.top.y, up); const k = smooth(clamp((u - D.u0) / 0.2, 0, 1)), hx = mix(D.a[0], D.h.x, k), hz = mix(D.a[2], D.h.z, k);
        S.x = mix(hx, D.top.x, inn); S.z = mix(hz, D.top.z, inn); S.yaw = wrap(D.a[3] + wrap(D.yaw - D.a[3]) * k);
        if (u >= 1) { S.y = D.top.y; S.stance = D.top.stance; S.auto = D.top.stance !== 'stand'; S.speed = 0; peak = S.y; drop4(); go('ground'); }
      },
      letdown(dt) {                                        // down over an edge to hang from it: turn round, crouch, hands on it, the legs over, down (climbing up, backwards)
        const q = clamp((S.t - D.tt * 0.8) / (D.T - D.tt * 0.8), 0, 1); D.u = 1 - (q * 0.45 + smooth(q) * 0.55); const u = D.u, up = smooth(clamp(u / 0.62, 0, 1)), inn = smooth(clamp((u - 0.42) / 0.58, 0, 1));
        S.y = mix(D.a[1], D.top.y, up); S.x = mix(D.a[0], D.top.x, inn); S.z = mix(D.a[2], D.top.z, inn); S.yaw = wrap(D.yaw0 + D.dy * smooth(S.t / (D.tt + 0.12))); S.speed = 0; peak = S.y; limbStep(dt);
        if (q >= 1) { const o2 = D, h = D.h; if (h.feet) ['fR', 'fL'].forEach(k => { if (h.feet[k]) plant(k, h.feet[k]); }); S.x = h.x; S.y = h.y; S.z = h.z; S.yaw = h.yaw; go('hang', { e: o2.e, s: o2.s, h, rs: o2.rs, from: [h.x, h.y, h.z, h.yaw], in: 1, sp: 0 }); if (!h.braced) swayV += 1.4; }
      },
      hang(dt) {
        const e = D.e, n = eN(e), t = eT(e); D.in = Math.min(1, D.in + dt / 0.16);
        const k = smooth(D.in), h = D.h; S.x = mix(D.from[0], h.x, k); S.y = mix(D.from[1], h.y, k); S.z = mix(D.from[2], h.z, k); S.yaw = wrap(D.from[3] + wrap(h.yaw - D.from[3]) * k);
        swing(dt, D.sp * 1.5);
        if (D.in < 1) return;
        // the stick: along the edge, up (to the wall) or down (away from it), as the camera sees it
        const into = -(dir[0] * n[0] + dir[1] * n[1]) * push, side = (dir[0] * t[0] + dir[1] * t[1]) * push, br = h.braced;
        if (Math.abs(side) > 0.5 && (IN.eject || IN.jump && !e.bar)) { sideEject([t[0] * Math.sign(side), t[1] * Math.sign(side)], n); return; }
        if (IN.eject || IN.jump && into < -0.45) { eject(n); return; }
        if (IN.jump && Math.abs(side) > 0.5) { const w = [t[0] * Math.sign(side), t[1] * Math.sign(side)], q = leapTo(w, 2.7, false, true); if (q && Math.hypot(q.h.x - S.x, q.h.z - S.z) > 0.5) { fly(q, 'fall', 'Side leap'); return; } }
        if (IN.jump && e.bar) { go('barswing', { e, s: D.s, h, rs: D.rs, th: clamp(-sway * RAD, -0.4, 0.4), w: 0, c: 0, n }); return; }
        if (IN.jump && into > -0.45) {
          { const w = !e.bar && sillOf(e, D.s); if (w && w.a > 0.8 && windowThrough(w, false)) return; }
          const top = onTop(e, D.s); if (top && into <= 0.45) { mantle(e, D.s, top, true); return; }
          const q = nextEdge(e, D.s, 0, 1, 1.35); if (q) { reachTo(q, 'Climb: reach up'); return; }
          if (top) { mantle(e, D.s, top, true); return; }
        }
        if (IN.crouch && underRope(e, D.s)) return;
        if (IN.drop || IN.crouch) { S.vx = n[0] * 0.3; S.vz = n[1] * 0.3; S.vy = 0; drop4(); S.y = Math.max(S.y, W.ground(S.x, S.z, 0.1, S.y + 0.52).y); peak = S.y; go('air', { fall: true }); noGrab = 0.45; say('Drop'); D.low = true;      // (from a low edge, the legs drawn up: not down through the ground)
          const lowE = null; return; }
        if (Math.abs(side) > 0.4 && Math.abs(side) >= Math.abs(into)) {
          const sg = Math.sign(side), v = (br ? 0.95 : 0.5) * (S.run ? 1.45 : 1), lim = 0.14; D.sp += clamp(sg * v - D.sp, -(br ? 3.2 : 1.8) * dt, (br ? 3.2 : 1.8) * dt);
          let s = D.s + D.sp * dt; const lo = e.a + lim, hi = e.b - lim;
          if (sg > 0 ? s >= hi : s <= lo) {
            s = clamp(s, Math.min(lo, hi), Math.max(lo, hi)); const q = nextEdge(e, s, sg, 0, br ? 1.05 : 0.9);
            if (q) { reachTo(q, q.corner ? 'Shimmy round the corner' : 'Reach across'); return; } D.sp = 0;
          } else {                                          // a corner inside: another wall ahead of the body
            const nh = hangAt(e, s); if (!hangFree(nh, e)) { const q = nextEdge(e, D.s, sg, 0, 1.0); if (q && q.corner) { reachTo(q, 'Shimmy round the corner'); return; } s = D.s; D.sp = 0; }
          }
          if (s !== D.s) { D.s = s; D.h = hangAt(e, s); if (D.h.braced !== br) { D.from = [S.x, S.y, S.z, S.yaw]; D.in = 0.02; if (!D.h.braced) { swayV += 1; delete limbs.fR; delete limbs.fL; } say(D.h.braced ? 'Feet on the wall' : 'Hands only'); } else if (!D.sh) say(br ? 'Shimmy' : e.bar ? 'Bar shimmy' : 'Hand shimmy'); D.sh = 1; }
        } else {
          D.sp *= 1 - Math.min(1, (br ? 7 : 4.5) * dt); D.sh = 0; if (Math.abs(D.sp) > 0.03) { const s = clamp(D.s + D.sp * dt, Math.min(e.a + 0.14, D.s), Math.max(e.b - 0.14, D.s)), nh = hangAt(e, s); if (nh.braced === br && hangFree(nh, e)) { D.s = s; D.h = nh; } else D.sp = 0; }      // (it does not stop dead)
          if (push < 0.3) D.wait = false; D.hold = Math.abs(into) > 0.5 && !D.wait ? (D.hold || 0) + dt : 0;      // (wait: the key still held from the jump there doesn't count as climbing up)
          if (into > 0.5 && D.hold > 0.12) {
            const ne = e.bar && barAhead(e); if (ne) { reachTo(ne, 'Monkey bars'); return; }
            const sill = !e.bar && sillOf(e, D.s), q = nextEdge(e, D.s, 0, 1, 1.3), top = onTop(e, D.s);
            if (sill && (sill.a > 0.8 || !q)) { if (sill.a > 0.8) { if (windowThrough(sill, false)) return; } else { if (sill.to < 0.5) { sill.to = 1; sill.rate = 1.7; say('Open the window'); } return; } }      // (hanging from a window sill: open it, and in)
            if (top && !(q && top.stance !== 'stand')) { if (D.hold > 0.2) { mantle(e, D.s, top, true); return; } } else if (q) { reachTo(q, 'Climb: reach up'); return; }
          } else if (into < -0.5 && D.hold > 0.12 && !e.bar && ropeByHand(n)) return;
          else if (into < -0.5 && D.hold > 0.12) { if (e.bar) { if (D.hold > 0.35 && turnBar(e)) return; } else { const q = nextEdge(e, D.s, 0, -1, 1.3); if (q) { reachTo(q, 'Climb down'); return; } } }
        }
        holds(dt, e, n);
      },
      /* swinging on a bar while jump is held: the belly and the legs drawn in on the way forward, stretched out on the way back, a little
         higher every time, in the end right over the top and round and round; let go of the key, and off with the speed there is. D.th: how far forward (radians), D.w: how fast, D.c: drawn in (1) or stretched (-1) */
      thru(dt) {                                           // through an open window
        const t = S.t, { n, L, T1, T2, T3, a } = D, top = D.d.y + (0.43 - 187 * K) * size, put = (c, y) => { D.c = c; S.x = L[0] + n[0] * c; S.z = L[1] + n[1] * c; S.y = y; };
        S.yaw = wrap(a[3] + wrap(D.yaw - a[3]) * smooth(t / Math.min(0.25, T1)));
        if (t < T1) { const u = t / T1, k = smooth(D.fast ? u : u * 1.3), e = D.fast ? -0.34 : u < 0.6 ? Math.min(-0.54, D.c0) : mix(Math.min(-0.54, D.c0), -0.34, smooth((u - 0.6) / 0.4)), x = L[0] + n[0] * e, z = L[1] + n[1] * e, w = D.fast ? u : smooth(u * 1.8); D.c = mix(D.c0, e, w); S.x = mix(a[0], x, w); S.z = mix(a[2], z, w); S.y = mix(a[1], top, k); D.k = smooth((u - 0.15) / 0.8); return; }
        if (t < T1 + T2) { const u = (t - T1) / T2; D.k = 1; put(mix(-0.34, 0.36, u), top); return; }
        if (D.floor) { const u = Math.min(1, (t - T1 - T2) / T3), k = smooth(u); put(mix(0.36, 0.56, u), mix(top, D.gy, k)); D.k = 1 - smooth((u - 0.1) / 0.8); if (u < 1) return; drop4(); S.speed = 0.8; S.cool = 0.3; go('ground'); return; }
        drop4(); S.vx = n[0] * D.v; S.vz = n[1] * D.v; S.vy = D.fast ? 0.9 : 0; S.speed = D.v; peak = S.y; go('air', { leap: true }); noGrab = 0.45;
      },
      barswing(dt) {
        // (over the top it goes forwards: on the way back it is not pushed that high)
        const n = D.n, f = [-n[0], -n[1]], h = D.h, R = HANG.free * size, L = 1.0 * size;
        if (IN.eject) { eject(n); return; }
        // free: swinging on after catching it, with jump not held (or still held from the jump there): until it dies down, or jump is pressed
        if (D.free) { if (push < 0.3) D.wait = false; if (IN.jump && S.t > 0.05) { D.free = false; D.t0 = S.t; } else if (D.held && !IN.jumpHeld) { if (S.t < 0.35) D.held = false; else D.free = false; } }
        const lv = D.w * L, off = IN.drop || IN.crouch, idle = D.free && !D.held; if (idle && IN.crouch && underRope(D.e, D.s)) return; if (off || !D.free && !IN.jumpHeld && S.t > (D.t0 || 0) + dt * 1.5) { sway = swayV = 0; launch(f, lv * Math.cos(D.th), lv * Math.sin(D.th), off, D.th, D.w); return; }
        const top = 1 - Math.cos(D.th) + D.w * D.w * L / (2 * G), go2 = !idle && top < (D.w < 0 ? 1.72 : 2.5) ? (Math.abs(D.w) < 0.25 && Math.abs(D.th) < 0.12 ? 1   : Math.sign(D.w)) * 3 : 0, th0 = D.th;
        D.w += (-(G / L) * Math.sin(D.th) - (idle ? push > 0.3 && !D.wait ? 2.4 : 0.7 : 0.1) * D.w + go2) * dt; D.th += D.w * dt; // (drawn in and stretched with each swing; going right round, drawn in through the bottom and up, stretched over the top and down)
        if (idle && top < 0.045) { const o2 = D; sway = -D.th / RAD; swayV = -D.w / RAD; go('hang', { e: o2.e, s: o2.s, h, rs: o2.rs, from: [h.x, h.y, h.z, h.yaw], in: 1, sp: 0, wait: o2.wait }); return; }      // (nearly still: just hanging)
        const hi = smooth((top - 1.3) / 0.6), cw = (idle ? 0.35 : 1) * mix(clamp(D.w / 1.7, -1, 1), D.w > 0 ? 0.25 + 0.75 * Math.cos(D.th - 0.7) : -0.45 - 0.35 * Math.cos(D.th + 0.7), hi); D.c += (cw - D.c) * Math.min(1, dt * 9);
        const turns = Math.floor((D.th + Math.PI) / (2 * Math.PI)); if (D.turns != null && turns !== D.turns) say('Full circle'); D.turns = turns;
        const at = (r, a) => [h.x + f[0] * r * Math.sin(a), D.e.y - r * Math.cos(a), h.z + f[1] * r * Math.sin(a)], hip = at(R, D.th), ft = at(R + 0.62 * size, D.th + D.c * 0.3);
        if (W.block(hip[0], hip[2], 0.12, hip[1] - 0.05, hip[1] + 0.3) || W.block(...(q => [q[0], q[2], 0.1, q[1] - 0.05, q[1] + 0.05])(at(R * 0.45, D.th))) || W.block(ft[0], ft[2], 0.09, ft[1] + 0.12, ft[1] + 0.5)) { D.th = th0; D.w *= -0.35; }      // (something in the way: back off it)
        const gy = W.ground(h.x, h.z, 0.1, D.e.y - 0.5).y; D.tk = clamp((0.92 * size - (D.e.y - R - gy)) / (0.42 * size), 0, 1) * smooth(Math.cos(D.th) * 2);      // (a low bar: the knees up at the bottom)
        S.x = h.x + f[0] * R * Math.sin(D.th); S.z = h.z + f[1] * R * Math.sin(D.th); S.y = h.y + R * (1 - Math.cos(D.th)); S.yaw = h.yaw; S.speed = 0; if (D.from && D.in < 1) { D.in = Math.min(1, D.in + dt / 0.2); const k = smooth(D.in), a = D.from; S.x = mix(a[0], S.x, k); S.y = mix(a[1], S.y, k); S.z = mix(a[2], S.z, k); S.yaw = wrap(a[3] + wrap(h.yaw - a[3]) * k); } peak = S.y; S.vx = f[0] * lv * Math.cos(D.th); S.vz = f[1] * lv * Math.cos(D.th); S.vy = lv * Math.sin(D.th);
        if (!D.said && Math.abs(D.th) > 0.25) { D.said = 1; say('Swing'); }
      },
      reach(dt) {                                           // from one edge to the next, a hand at a time
        const u = Math.min(1, S.t / D.T), k = smooth(clamp((u - 0.12) / 0.76, 0, 1)), q = D.q, h = q.h;
        let x = mix(D.a[0], h.x, k), z = mix(D.a[2], h.z, k); if (D.out) { const b = Math.sin(Math.PI * k) * D.out[2]; x += D.out[0] * b; z += D.out[1] * b; }
        S.x = x; S.z = z; S.y = mix(D.a[1], h.y, k); S.yaw = wrap(D.a[3] + wrap(h.yaw - D.a[3]) * k);
        const w = D.w; if (!D.one && u > 0.04) { D.one = 1; moveLimb(D.lead, w[D.lead], D.T * 0.42, 0.05); } if (!D.two && u > 0.5) { D.two = 1; const o2 = D.lead === 'hR' ? 'hL' : 'hR'; moveLimb(o2, w[o2], D.T * 0.42, 0.05); }
        if (h.feet) ['fR', 'fL'].forEach((f, i) => { if (h.feet[f] && !D[f] && u > 0.25 + i * 0.3) { D[f] = 1; if (limbs[f]) moveLimb(f, h.feet[f], D.T * 0.34, 0.06); else if (u > 0.55) plant(f, h.feet[f]); else D[f] = 0; } });
        limbStep(dt, eN(q.e)); swing(dt, 0);
        if (u >= 1) { const e = q.e, t = eT(e), rs = Math.sign(-Math.sin(h.yaw) * t[0] + Math.cos(h.yaw) * t[1]) || 1; S.mode = 'hang'; S.t = 0; if (!h.braced) { delete limbs.fR; delete limbs.fL; } D = { e, s: q.s, h, rs, from: [S.x, S.y, S.z, S.yaw], in: 1, sp: 0, sh: 0 }; }
      },
      fly(dt) {
        const u = Math.min(1, S.t / D.T), h = D.q.h, t = u * D.T; S.x = mix(D.a[0], h.x, u); S.z = mix(D.a[2], h.z, u); if (D.q.v0) { const b = u * (1 - u) * (1 - u); S.x += (D.q.v0[0] * D.T - h.x + D.a[0]) * b; S.z += (D.q.v0[1] * D.T - h.z + D.a[2]) * b; } S.y = D.a[1] + D.vy * t - 0.5 * G * t * t;
        const w = wrap(h.yaw - D.a[3]), full = D.turn && Math.abs(w) > 2.6 ? Math.abs(w) * D.turn : w; S.yaw = wrap(D.a[3] + full * smooth(clamp((u - 0.12) / 0.62, 0, 1)));
        if (u >= 1) { swayV = D.q.h.braced ? 0 : 3; S.vx = (h.x - D.a[0]) / D.T; S.vz = (h.z - D.a[2]) / D.T; S.vy = 0; S.yaw = h.yaw; grab(D.q); D.in = 1; S.x = h.x; S.y = h.y; S.z = h.z; }
      },
      wallup(dt) {
        const v = D.v * (1 - S.t / D.T * 0.75), f = [-D.n[0], -D.n[1]]; face(Math.atan2(f[1], f[0]), dt, 16);
        const h = W.ray(S.x, S.y + 0.6, S.z, f[0], 0, f[1], 1.4), d = h ? h.t : 0.9, m = clamp((d - 0.3) * 9, -2, 5) * dt; shift(f[0] * m, f[1] * m, 1.5, 0.05); S.y += v * dt; S.vy = v; peak = S.y;
        if (IN.jump && S.t > 0.08) { S.vx = f[0]; S.vz = f[1]; if (ticTac()) return; }
        if (S.t > 0.12) { const c = catchable(0.8, 1.2, 1.8, f); if (c) { grab(c); return; } }
        const r = W.room(S.x, S.z, 0.12, S.y + 1.3) + 1.3;
        if (S.t >= D.T || r < 1.75 * size || !h && S.t > 0.1) { S.vx = f[0] * 1.2; S.vz = f[1] * 1.2; S.vy = Math.min(v, 1.5); go('air', { up: true }); }
      },
      wallrun(dt) {
        const n = D.n, t = D.t; S.vy -= 4.1 * dt; D.v = Math.max(3.6, D.v - 0.8 * dt); face(Math.atan2(t[1], t[0]), dt, 14);
        const px = S.x, pz = S.z, h = W.ray(S.x, S.y + 0.6, S.z, -n[0], 0, -n[1], 0.95), pull = h ? clamp((h.t - 0.23) * 8, -3, 3) : 0;
        shift((t[0] * D.v - n[0] * pull) * dt, (t[1] * D.v - n[1] * pull) * dt, 1.5, 0.1); S.y += S.vy * dt; peak = Math.max(S.y - 0.6, D.y0); S.speed = D.v; S.phase += gait(D.v * dt, { stride: 1.7, run: true });
        const moved = Math.hypot(S.x - px, S.z - pz);
        if (S.t > 0.08 && holdRope(0.55)) return;      // (past a rope hanging there: it is caught, and the run goes on round it)
        if (IN.jump && S.t > 0.12) { S.vx = t[0] * D.v; S.vz = t[1] * D.v; if (ticTac()) return; }
        const g = W.ground(S.x, S.z, 0.13, S.y + 0.1); if (S.vy < 0 && S.y <= g.y + 0.02) { S.y = g.y; S.speed = D.v; go('ground'); return; }
        if (S.vy < 0.6 && push > 0.3 && -(dir[0] * n[0] + dir[1] * n[1]) > 0.5) { const c = catchable(0.8, 1.2, 1.86, [-n[0], -n[1]]); if (c) { grab(c); return; } }
        if (!h || S.t > D.T || moved < D.v * dt * 0.3 || IN.crouch) { S.vx = t[0] * D.v + n[0] * 0.8; S.vz = t[1] * D.v + n[1] * 0.8; go('air', { leap: true }); peak = S.y; }
      },
      climb(dt) {                                          // a climbing wall, a ladder
        const n = D.n, r = D.r, up = clamp(-(dir[0] * n[0] + dir[1] * n[1]) * push * 1.4, -1, 1), side = D.ladder ? 0 : (dir[0] * r[0] + dir[1] * r[1]) * push, v = D.ladder ? 1.35 : 0.95, k = S.run ? 1.4 : 1;
        D.in = Math.min(1, D.in + dt / 0.2); const ey = D.ladder ? S.y : S.y;
        if (IN.eject || IN.jump) { if (IN.jump && Math.abs(side) > 0.5) { const w = [r[0] * Math.sign(side), r[1] * Math.sign(side)], q = leapTo(w, 2.6, false, true); if (q) { fly(q, 'fall', 'Side leap'); return; } } if (Math.abs(side) > 0.5) { sideEject([r[0] * Math.sign(side), r[1] * Math.sign(side)], n); return; } eject(n); return; }
        if (IN.drop || IN.crouch) { S.vx = n[0] * 0.4; S.vz = n[1] * 0.4; S.vy = 0; drop4(); peak = S.y; go('air', { fall: true }); noGrab = 0.5; say(D.ladder ? 'Drop' : 'Drop'); return; }
        const u = D.ax === 'x' ? S.x : S.z, ac = 4.2 * dt; D.cu = (D.cu || 0) + clamp(up * v * k - (D.cu || 0), -ac, ac); D.cs = (D.cs || 0) + clamp(side * v * k - (D.cs || 0), -ac, ac);
        let nu = clamp(u + (D.ax === 'x' ? r[0] : r[1]) * D.cs * dt, D.u0, D.u1); let y = S.y + D.cu * dt;
        const g = W.ground(S.x, S.z, 0.12, S.y + STEP);
        if (up < 0 && y <= g.y) { S.y = g.y; drop4(); S.speed = 0; go('ground'); D.cool = 1; S.cool = 0.4; return; }
        if (y > D.top - REACH * 0.62 * size) {              // at the top: over it
          const e = W.edges.find(q => Math.abs(q.y - D.top) < 0.06 && q.ax === D.ax && Math.abs(q.c - D.c) < 0.35 && (q.ax === 'x' ? n[1] : n[0]) === q.n && nu > q.a - 0.1 && nu < q.b + 0.1);
          if (e && up > 0.3) { const s = clamp(nu, e.a + 0.1, e.b - 0.1), top = onTop(e, s); if (top) { mantle(e, s, top, false); return; } }
          if (D.ladder && !e && up > 0.3) for (const d of [0.55, 0.72, 0.88]) { const x = S.x - n[0] * d, z = S.z - n[1] * d, q = W.ground(x, z, 0.1, D.top + 0.1); if (q.y > D.top - 0.9 && free(x, z, q.y, 1.6)) { const E2 = { ax: D.ax, c: D.c, n: D.ax === 'x' ? n[1] : n[0], y: q.y, a: nu - 0.4, b: nu + 0.4 }; mantle(E2, nu, { x, z, y: q.y, stance: 'stand' }, false); return; } }
          y = Math.max(Math.min(y, D.top - REACH * 0.62 * size), S.y - 3 * dt);
        }
        const nx = D.ax === 'x' ? nu : D.px, nz = D.ax === 'x' ? D.px : nu; if (W.block(nx, nz, 0.1, y + 0.4, y + 1.5, D.skip)) { y = S.y; nu = u; D.cu = D.cs = 0; }
        S.x = mix(S.x, D.ax === 'x' ? nu : D.px, D.in); S.z = mix(S.z, D.ax === 'x' ? D.px : nu, D.in); D.vy = (y - S.y) / dt; D.vs = (nu - u) / dt; S.y = y; face(Math.atan2(-n[1], -n[0]), dt, 12);
        const hy = y + 187 * K * 0.94, wall = D.c, at = (sx, py, o2) => { const q = nu + sx; return D.ax === 'x' ? [q, py, wall + n[1] * o2] : [wall + n[0] * o2, py, q]; }, rr = D.ax === 'x' ? r[0] : r[1], lead = [0, 0, 0]; lead[D.ax === 'x' ? 0 : 2] = D.vs * 0.18; lead[1] = D.vy * 0.2;
        const w = D.ladder ? [16, 10] : [30, 22], snap = p => { if (D.ladder) p[1] = Math.round((p[1]) / 0.3) * 0.3 + 0.02; return p; };
        const far = D.ladder ? 0.16 : 0.17, T = 0.17 / k;
        follow('hR', snap(at(rr * w[0] * K, hy + 128 * K, 0.03)), far, T, D.ladder ? null : lead, 0.05); follow('hL', snap(at(-rr * w[0] * K, hy + 104 * K, 0.03)), far, T, D.ladder ? null : lead, 0.05);
        follow('fL', snap(at(-rr * w[1] * K, hy - (D.ladder ? 84 : 96) * K, D.ladder ? 0.075 : 0.135)), far, T, D.ladder ? null : lead, 0.05); follow('fR', snap(at(rr * w[1] * K, hy - (D.ladder ? 96 : 118) * K, D.ladder ? 0.075 : 0.135)), far, T, D.ladder ? null : lead, 0.05);
        limbStep(dt, n);
      },
      pole(dt) {
        const up = clamp(IN.y || 0, -1, 1), k = S.run ? 1.4 : 1; D.in = Math.min(1, D.in + dt / 0.18);
        if (IN.jump || IN.eject) { const w = push > 0.3 ? dir : [-Math.cos(S.yaw), -Math.sin(S.yaw)], q = leapTo(w, 3.6, true); if (q) { fly(q, 'backEject', 'Pole jump'); return; } S.vx = w[0] * 3.9; S.vz = w[1] * 3.9; drop4(); jumpUp(4.4, 'Pole jump'); D.turn = Math.atan2(w[1], w[0]); noGrab = 0.25; return; }
        if (IN.drop || IN.crouch) { drop4(); S.vx = S.vz = S.vy = 0; peak = S.y; go('air', { fall: true }); noGrab = 0.5; return; }
        D.a += clamp(IN.x || 0, -1, 1) * 1.7 * dt; const v = up > 0 ? 0.95 * k : 2.1 * k; D.cu = (D.cu || 0) + clamp(up * v - (D.cu || 0), -5 * dt, 5 * dt); let y = S.y + D.cu * dt;
        const g = W.ground(S.x, S.z, 0.1, S.y + STEP); if (up < 0 && y <= g.y) { S.y = g.y; drop4(); S.cool = 0.4; go('ground'); return; } y = Math.min(y, D.top - 1.25 * size);
        S.y = y; D.vy = D.cu; const r = 27 * K, x = D.x + Math.cos(D.a) * r, z = D.z + Math.sin(D.a) * r; S.x = mix(S.x, x, D.in); S.z = mix(S.z, z, D.in); face(D.a + Math.PI, dt, 14);
        const hy = y + 187 * K * 0.94, P = q => [D.x, q, D.z], T = 0.2 / k; if (up < 0) { L4.forEach((q, i) => plant(q, P(hy + [120, 86, -92, -92][i] * K))); }
        else { follow('hR', P(hy + 118 * K), 0.2, T, [0, D.vy * 0.2, 0]); follow('hL', P(hy + 92 * K), 0.2, T, [0, D.vy * 0.2, 0]); follow('fR', P(hy - 84 * K), 0.22, T, [0, D.vy * 0.16, 0]); follow('fL', P(hy - 92 * K), 0.22, T, [0, D.vy * 0.16, 0]); limbStep(dt); }
      },
      rope(dt) {                                           // on a hanging rope: W S climb; running (Shift), W swings higher and S calms it; A D turn round it
        if (IN.jump && !IN.eject) D.jp = true;      // (jump held: swinging, as on a bar; let go of the key: off)
        const r = D.r, f = fwd(), sw = S.run || D.jp, up = sw ? 0 : clamp(IN.y || 0, -1, 1), pump = D.jp ? 1 : sw ? clamp(IN.y || 0, -1, 1) : 0; D.in = Math.min(1, D.in + dt / 0.2);
        S.yaw = wrap(S.yaw + clamp(IN.x || 0, -1, 1) * 1.8 * dt);
        const vf = r.vx * f[0] + r.vz * f[1], m = Math.hypot(r.tx, r.tz);
        if (pump > 0) { { const k = (Math.abs(vf) < 0.12 && m < 0.12 ? 1 : Math.sign(vf)) * (D.jp ? 1.75 : 1.25) * smooth((1.1 - W.ropeEnergy(r)) / 0.4) * dt; r.vx += f[0] * k; r.vz += f[1] * k; }      // (each swing adds less, the nearer it is to level)
          if (!D.sw) { D.sw = 1; say('Rope swing'); } } else if (pump < 0) { r.vx *= 1 - 2 * dt; r.vz *= 1 - 2 * dt; }
        D.c = (D.c || 0) + ((pump > 0 ? clamp((r.vx * f[0] + r.vz * f[1]) / 0.8, -1, 1) : 0) - (D.c || 0)) * Math.min(1, dt * 8); D.pb = clamp((D.pb || 0) + (pump > 0 ? dt : -dt) / 0.25, 0, 1);      // (drawn in on the way forward, stretched on the way back; the legs off the rope for it)
        const most = Math.min(r.len - 0.16, r.top - 0.2); let l = clamp(D.l - up * (up > 0 ? 0.85 : 1.7) * dt, 0.32, most); if (up && !D.cl) { D.cl = 1; say('Rope climb'); } if (!up) D.cl = 0;
        if (up > 0 && l <= 0.33) { const c = catchable(0.6, 1.0, 2.5); if (c) { r.held = 0; grab(c); return; } }
        r.held = l; D.vl = (l - D.l) / dt; D.l = l;
        const body = () => { const p = W.ropeAt(r, l + 0.52 * size); const a = r.tx * f[0] + r.tz * f[1], c = 24 * K * Math.cos(a); return [p[0] - f[0] * c, p[1] - 24 * K * Math.sin(a) - 187 * K, p[2] - f[1] * c]; };
        let p = body();
        if (D.in >= 1 && W.block(p[0], p[2], 0.14, p[1] + mix(0.35, 0.75, smooth(m - 0.4)), p[1] + mix(1.5, 1.15, smooth(m - 0.4))) && Math.hypot(r.vx, r.vz) > 0.05) { r.vx *= -0.35; r.vz *= -0.35; W.ropeStep(r, dt); W.ropeStep(r, dt); p = body(); }      // (against a wall: back again)
        const g = W.ground(p[0], p[2], 0.1, p[1] + 0.6); if (up < 0 && p[1] <= g.y + 0.03 || p[1] < g.y - 0.25) { r.held = 0; S.y = g.y; S.x = p[0]; S.z = p[2]; S.speed = 0; S.cool = 0.5; go('ground'); return; }
        const k = smooth(D.in); S.x = mix(D.a[0], p[0], k); S.y = mix(D.a[1], p[1], k); S.z = mix(D.a[2], p[2], k); peak = S.y;
        const v = [Math.cos(m) * (l + 0.5) * r.vx, (m > 1e-6 ? Math.sin(m) * (r.tx * r.vx + r.tz * r.vz) / m : 0) * (l + 0.5), Math.cos(m) * (l + 0.5) * r.vz]; S.vx = v[0]; S.vy = v[1]; S.vz = v[2]; S.speed = 0;
        if (D.jp && !IN.jumpHeld && !IN.jump || IN.eject || IN.drop || IN.crouch) {
          r.held = 0; S.cool = 0.45; const h = Math.hypot(v[0], v[2]), w = h > 0.5 ? [v[0] / h, v[2] / h] : IN.eject ? [-f[0], -f[1]] : f, back = w[0] * f[0] + w[1] * f[1] < -0.3, lift = v[1], drop = IN.drop || IN.crouch; D = {}; launch(w, h, lift, drop, (r.tx * f[0] + r.tz * f[1]) * 0.95, 0); if (S.mode === 'air' && back && !flip) D.turn = Math.atan2(w[1], w[0]); return;
        }
        // the hands, one over the other, and the feet holding the rope between them: each at its place along it
        const Q = D.q, want = { hR: l, hL: l + 0.13, fR: l + 1.0 * size, fL: l + 1.0 * size };
        L4.forEach(n => { const q = Q[n] || (Q[n] = { v: want[n], t: 1 }), o2 = Q[n[0] + (n[1] === 'R' ? 'L' : 'R')]; if (q.t < 1) { q.t = Math.min(1, q.t + dt / 0.2); q.v = mix(q.a, q.b, smooth(q.t)); } else if (D.vl > 1) q.v = want[n];      // (sliding down)
          else if (Math.abs(want[n] - q.v) > (n[0] === 'h' ? 0.16 : 0.2) && (n[0] === 'f' || !o2 || o2.t >= 1)) { q.a = q.v; q.b = want[n] + clamp(D.vl, -1, 1) * 0.16; q.t = 0; }
          if (n[0] === 'f' && Math.min(q.v, q.b == null ? q.v : q.b) > r.len) delete limbs[n]; else { const at = W.ropeAt(r, clamp(q.v, 0.05, r.len)); if (n[0] === 'f') { const sd = n[1] === 'R' ? 1 : -1; at[0] += -f[1] * sd * 0.045; at[2] += f[0] * sd * 0.045; } limbs[n] = { p: at, a: at, b: at, t: 1, T: 0.2 }; } });
      },
      wallrope(dt) {                                       // on a rope down a wall: W S up and down it, both hands; A D: one hand, and running round on the wall
        const { r, n, t } = D, side = clamp(dir[0] * t[0] + dir[1] * t[1], -1, 1) * push, up = clamp(-(dir[0] * n[0] + dir[1] * n[1]) * push * 1.4, -1, 1); D.in = Math.min(1, D.in + dt / 0.22);
        const L = D.l + 0.75, hop = D.hop, E = 1 - Math.cos(D.th) + D.w * D.w * L / (2 * G), go2 = Math.abs(side) > 0.35 && !hop ? Math.sign(side) : 0, vt = D.w * L;
        const hip = (l, th, k) => { const X = D.X || 0, o = mix(0.5, 0.62, k), dn = mix(0.55, 0.56 + 0.17 * Math.abs(D.f || 0), k), c = Math.cos(th), s = Math.sin(th), dip = q => Math.sqrt(Math.max(0, l * l - q * q)), a = l + dn + (X > 0 ? dip(o + X) - dip(o) : 0), hx = mix(0.63, 0.52, k) + X;      // (X: how far a jump has taken the body out from the wall)
          return { x: r.x + t[0] * s * a + n[0] * (hx - 0.07), y: r.top - c * a, z: r.z + t[1] * s * a + n[1] * (hx - 0.07), o }; };
        const put = () => { const p = hip(D.l, D.th, D.k), a = (D.X || 0) > 0 ? Math.asin(clamp((p.o - 0.07 + D.X) / Math.max(0.5, D.l), 0, 0.9)) : (p.o - 0.07) / Math.max(0.5, D.l), i = smooth(D.in); r.held = D.l; r.tx = t[0] * D.th + n[0] * a; r.tz = t[1] * D.th + n[1] * a; const y = p.y - 187 * K; S.x = mix(D.a[0], p.x, i); S.y = mix(D.a[1], y, i); S.z = mix(D.a[2], p.z, i); peak = S.y; return p; };
        const p0 = hip(D.l, D.th, D.k), far = 1.0 + (D.X || 0), wall = W.ray(p0.x, p0.y - 0.35, p0.z, -n[0], 0, -n[1], far) || W.ray(p0.x, p0.y - 0.05, p0.z, -n[0], 0, -n[1], far); D.off = !wall;
        // the run: pushed along by the feet, less and less the higher it already gets (about 65 degrees); without a key it dies down
        const th0 = D.th; D.w += (-G / L * Math.sin(D.th) + (go2 && wall ? go2 * 5.2 / L * smooth((0.62 - E) / 0.25) * (go2 * vt < 7.5 ? 1 : 0) : 0) - D.w * (go2 ? 0.06 : 0.75)) * dt; if (E > 0.66) D.w *= Math.exp(-(E - 0.66) * 8 * dt); D.th += D.w * dt;
        if (go2 || Math.abs(vt) > 1) D.way = Math.abs(vt) > 0.5 ? Math.sign(vt) : go2 || D.way;
        const run = go2 || Math.abs(vt) > 1.1 || Math.abs(D.th) > 0.3; D.k = clamp(D.k + (run ? dt : -dt) / 0.3, 0, 1); if (run && !D.said) { D.said = 1; say('Rope wall run'); } if (!run && D.k <= 0) D.said = 0;
        const q = hip(D.l, D.th, D.k), hit = W.block(q.x, q.z, 0.16, q.y - 0.4, q.y + 0.65); if (hit && D.in >= 1 && Math.abs(D.w) > 0.02 && !W.block(p0.x, p0.z, 0.16, p0.y - 0.4, p0.y + 0.65)) { D.th = th0; D.w *= -0.25; }
        // up and down
        const g = W.ground(q.x, q.z, 0.12, q.y), low = g.y + mix(187 * K, 0.7, D.k), vl = -up * (D.k > 0.5 ? 0.7 : 1); D.vl += clamp(vl - D.vl, -9 * dt, 9 * dt); if (Math.abs(up) > 0.3 && D.cl !== Math.sign(up)) { D.cl = Math.sign(up); if (D.k < 0.5 && !(up < 0 && S.run)) say(up > 0 ? 'Rope climb' : 'Climb down the rope'); } if (Math.abs(up) <= 0.3) D.cl = 0;
        /* rappelling (Shift): the knees bend, a push off the wall, down the rope through the air, and the feet on the wall again further down */
        if (!hop && up < -0.3 && S.run && wall && D.k < 0.05 && D.in >= 1) {
          const room = Math.min(r.len - 0.2 - D.l, p0.y - g.y - 187 * K), dl = Math.min(1.75, room); if (dl > 0.45) { let H = Math.min(0.8, D.l * 0.6) * clamp(dl / 1.2, 0.4, 1); const c = x => W.block(p0.x + n[0] * x, p0.z + n[1] * x, 0.2, p0.y - dl - 0.4, p0.y + 0.6); while (H > 0.25 && c(H)) H -= 0.1; D.hop = { t: 0, l: D.l, dl, H, T: 0.36 + 0.17 * dl }; D.vl = 0; if (!D.rp) say('Rappel'); D.rp = 1; }
        } else if (!hop) D.rp = 0;
        const LOAD = 0.15, LAND = 0.17; let l;
        if (D.hop) {
          const h = D.hop; h.t += dt; const u = clamp((h.t - LOAD) / h.T, 0, 1), e = clamp((h.t - LOAD - h.T) / LAND, 0, 1); l = h.l + h.dl * smooth(u);
          D.X = h.t < LOAD ? -0.15 * smooth(h.t / LOAD) : u < 1 ? -0.15 * (1 - smooth(u / 0.18)) + h.H * Math.sin(Math.PI * u) : -0.13 * Math.sin(Math.PI * e); D.air = h.t > LOAD && u < 1; D.vl = (l - D.l) / dt; if (e >= 1) { D.hop = null; D.X = 0; D.vl = 0; D.air = false; }
        } else { D.X = 0; D.air = false; l = clamp(D.l + D.vl * dt, 0.32, r.len - 0.2); }
        const nh = hip(l, D.th, D.k); if (nh.y < low + 0.01 && l > D.l) { if (D.k < 0.3 && up < 0) { r.held = 0; S.y = g.y; S.speed = 0; S.cool = 0.5; drop4(); go('ground'); return; } l = D.l; D.vl = 0; } else if (nh.y < low - 0.01 && D.k > 0.05) l = Math.max(0.32, l - 1.2 * dt); if (W.block(nh.x, nh.z, 0.14, nh.y - 0.4, nh.y + 0.65) && D.in >= 1) { l = D.l; if (D.hop) { D.hop.l = l; D.hop.dl = 0; } } D.l = l;
        if (up > 0.3 && l < 1.2) { const c = catchable(0.8, 0.9, 2.3, [-n[0], -n[1]]); if (c && (l <= 0.34 || c.e.y - (S.y + 1.5 * size) < 0.35)) { r.held = 0; grab(c); return; } }
        const h = put(); S.speed = Math.abs(vt); S.phase += gait(Math.abs(vt) * dt, { stride: 1.7, run: true });
        // turning: f from -1 (facing back along t) through 0 (facing the wall) to 1: always round by the wall side
        const fw = D.k > 0.02 && run ? D.way : 0; D.f = clamp((D.f || 0) + clamp(fw - (D.f || 0), -4.5 * dt, 4.5 * dt), -1, 1); const y1 = Math.atan2(-n[1], -n[0]) + D.f * Math.PI / 2; if (D.in < 1) face(y1, dt, 14); else S.yaw = wrap(y1);
        const v = D.w * L, tx = Math.cos(D.th) * v, ty = Math.sin(D.th) * v; S.vx = t[0] * tx; S.vy = ty; S.vz = t[1] * tx;
        if (IN.jump || IN.eject || IN.drop || IN.crouch) {
          const sg = Math.abs(tx) > 1.2 ? Math.sign(tx) : go2, w = [t[0] * sg, t[1] * sg]; r.held = 0; S.cool = 0.45;
          if (IN.drop || IN.crouch) { drop4(); S.vx += n[0] * 0.4; S.vz += n[1] * 0.4; S.vy = Math.min(2, ty); go('air', { fall: true }); noGrab = 0.45; S.cool = 1.2; say('Drop'); return; }
          if (!sg || dir[0] * n[0] + dir[1] * n[1] > 0.6 && push > 0.3) { eject(n); return; }
          const u = Math.abs(tx); D = {}; launch(w, Math.max(2.6, u + 0.6), Math.max(0.4, ty) + 0.5, false, 0, 0, 'Side eject'); if (S.mode === 'air') { S.vx += n[0] * 0.5; S.vz += n[1] * 0.5; } S.cool = 0.45; return;
        }
        // the hands on the rope: one over the other, or one; the feet on the wall
        const want = { hR: l, hL: l + (D.hop ? 0.4 : 0.17) }, one = D.k > 0.35 && Math.abs(D.f) > 0.4 ? (D.f > 0 ? 'hL' : 'hR') : null;
        ['hR', 'hL'].forEach(m => { if (one && m !== one) { delete limbs[m]; delete D.q[m]; return; } const o = D.q[m] || (D.q[m] = { v: want[m], t: 1 }), o2 = D.q[m === 'hR' ? 'hL' : 'hR'], to = one ? l : want[m]; if (o.t < 1) { o.t = Math.min(1, o.t + dt / 0.2); o.v = mix(o.a, o.b, smooth(o.t)); } else if (D.hop || one) o.v += clamp(to - o.v, -2 * dt - Math.abs(D.vl) * dt, 2 * dt + Math.abs(D.vl) * dt); else if (Math.abs(to - o.v) > 0.13 && (!o2 || o2.t >= 1)) { o.a = o.v; o.b = to + clamp(D.vl, -1, 1) * 0.34; o.t = 0; } const at = W.ropeAt(r, clamp(o.v, 0.05, r.len)); limbs[m] = { p: at, a: at, b: at, t: 1, T: 0.2 }; });
        const ankle = 0.09, down = [t[0] * Math.sin(D.th), -Math.cos(D.th), t[1] * Math.sin(D.th)], along = [t[0] * Math.cos(D.th), Math.sin(D.th), t[1] * Math.cos(D.th)], pl = r.wall.c + (n[0] + n[1]) * ankle, on = (p, up) => { const q = p.slice(); q[n[0] ? 0 : 2] = pl + (n[0] + n[1]) * (up || 0); return q; };      // (on: that place on the wall)
        if (D.k >= 0.35 && wall) {      // running: each foot stays where it is on the wall until the body has gone past it, then swings through to land ahead
          const sp = Math.abs(vt), u = clamp(sp / 4, 0, 1), A = 0.17 + 0.17 * u, dirn = sp > 0.15 ? Math.sign(vt) : 0, H = [h.x, h.y, h.z];
          ['fR', 'fL'].forEach((m, i) => {
            let o = limbs[m]; if (!o || !o.run) { const p = on(o ? o.p : H.map((v, j) => v + down[j] * 0.38 + along[j] * (i ? 0.12 : -0.12))); o = limbs[m] = { p, a: p, b: p, t: 1, T: 0.2, run: true }; }
            const c = 0.38 + (i ? 0.04 : -0.04), at = (o.p[0] - h.x) * along[0] + (o.p[1] - h.y) * along[1] + (o.p[2] - h.z) * along[2], dn = (o.p[0] - h.x) * down[0] + (o.p[1] - h.y) * down[1] + (o.p[2] - h.z) * down[2], b = limbs[i ? 'fR' : 'fL'];
            if (o.t >= 1) { const past = dirn ? -at * dirn - A : Math.abs(at) - 0.26; const bt = b && b.run && b.t >= 1 ? ((b.p[0] - h.x) * along[0] + (b.p[1] - h.y) * along[1] + (b.p[2] - h.z) * along[2]) * dirn : 9, both = dirn && at * dirn < 0.02 && bt < 0.06 && at * dirn <= bt;      // (both behind: the further one goes now, so that they never both have to at once)
              if ((past > 0 || both || Math.abs(dn - c) > 0.14) && (!b || !b.run || b.t >= 1 || b.t > 0.85 || past > 0.41 - A || Math.hypot(at, dn, 0.43) > 0.69)) { o.t = 0; o.s = [at, dn]; o.T = mix(0.24, 0.15, u); } }
            if (o.t < 1) { o.t = Math.min(1, o.t + dt / o.T); const f = smooth(o.t), x = mix(o.s[0], dirn ? dirn * A : (i ? 0.12 : -0.12), f), y = mix(o.s[1], c, f); o.p = on(H.map((v, j) => v + along[j] * x + down[j] * y), Math.sin(Math.PI * o.t) * mix(0.07, 0.15, u)); }
          });
        } else if (D.air && wall) {      // jumping down: the legs towards the wall, and on it as long as they reach
          const out = Math.max(0, 0.63 + D.X - ankle - 0.58); ['fR', 'fL'].forEach((m, i) => { const w = on([h.x + t[0] * (i ? -0.14 : 0.14), h.y - 0.3, h.z + t[1] * (i ? -0.14 : 0.14)], out), o = limbs[m], p = o ? w.map((v, j) => o.p[j] + (v - o.p[j]) * Math.min(1, dt * 22) + (j === 1 ? -D.vl * dt * (1 - Math.min(1, dt * 22)) : 0)) : w; limbs[m] = { p: on(p, out), a: p, b: p, t: 1, T: 0.2 }; });
        } else if (D.k < 0.35 && wall) { ['fR', 'fL'].forEach(m => { if (limbs[m] && limbs[m].run) plant(m, on(limbs[m].p)); }); const f = (sd, dy) => [h.x - n[0] * (0.63 - 0.09) + t[0] * sd * 0.14, h.y - 0.36 + dy, h.z - n[1] * (0.63 - 0.09) + t[1] * sd * 0.14], ld = [0, -D.vl * 0.16, 0]; follow('fR', f(1, 0.07), 0.17, 0.18, ld, 0.05); follow('fL', f(-1, -0.05), 0.17, 0.18, ld, 0.05); limbStep(dt); } else { delete limbs.fR; delete limbs.fL; }
      },
      under(dt) {                                          // along under a rope, upside down: the hands and the crossed ankles on it, the head ahead
        const e = D.e, w = D.way, i = e.ax === 'x' ? 0 : 2, a = clamp(dir[0] * w[0] + dir[1] * w[1], -1, 1) * push; D.in = Math.min(1, D.in + dt / 0.5);
        const sg = i ? w[1] : w[0], lie = e.y - 0.41 * size - 187 * K;
        if (IN.drop) { drop4(); S.vx = S.vz = S.vy = 0; S.y = Math.max(S.y, W.ground(S.x, S.z, 0.1, e.y - 0.9).y); peak = S.y; go('air', { fall: true }); noGrab = 0.5; say('Drop'); return; }
        if (D.in >= 1 && IN.crouch) { const q = W.edges.find(k => k.bar && k.ax === e.ax && Math.abs(k.y - e.y) < 0.02 && Math.abs(k.c - e.c) < 0.1 && D.s > k.a && D.s < k.b), h = q && hangAt(q, D.s); if (h && hangFree(h, q)) { grab({ e: q, s: D.s, h }); return; } }
        if (D.in >= 1 && IN.jump) { const t = onTop(e, D.s); if (t) { S.yaw = Math.atan2(-eN(e)[1], -eN(e)[0]); mantle(e, D.s, t, true); return; } }
        const v = Math.abs(a) > 0.3 ? Math.sign(a) * (a > 0 ? 0.8 : 0.55) * (S.run ? 1.5 : 1) : 0; D.v += clamp(v - D.v, -4 * dt, 4 * dt);
        const s = clamp(D.s + D.v * sg * dt, e.a + 0.5, e.b - 0.5), nx = i ? S.x : s, nz = i ? s : S.z, hit = W.block(nx + w[0] * 0.55 * Math.sign(D.v || 1), nz + w[1] * 0.55 * Math.sign(D.v || 1), 0.1, e.y - 0.62, e.y - 0.2);
        const stuck = hit || Math.abs(s - D.s) < 1e-7 && Math.abs(v) > 0 && Math.abs(D.v) > 0.02; if (D.in >= 1 && !hit) D.s = s;
        if (stuck) { D.v *= 0.8; if (a > 0.3 && D.in >= 1) {      // at the end: up onto what is there
          const x = i ? e.c - e.n * 0.02 : D.s, z = i ? D.s : e.c - e.n * 0.02, to = W.edges.find(q => { if (q.ax === e.ax || Math.abs(q.y - e.y) > 0.4) return false; const n = eN(q), d = (q.c - D.s) * sg, u = i ? x : z; return n[0] * w[0] + n[1] * w[1] < -0.9 && d > 0 && d < 1.35 && u > q.a - 0.3 && u < q.b + 0.3 && q.b - q.a > 0.3; });      // (the rope's own post may cut the edge in two)
          if (to) { const u = clamp(eS(to, S.x, S.z), to.a + 0.14, to.b - 0.14), t = onTop(to, u); if (t) { S.yaw = Math.atan2(w[1], w[0]); mantle(to, u, t, true); drop4(); const h = handSpots(to, u, 1); plant('hR', h.hR); plant('hL', h.hL); return; } } } }
        const c = e.c - e.n * 0.02, k = smooth(D.in), px = i ? c : D.s, pz = i ? D.s : c; S.x = mix(D.a[0], px, k); S.z = mix(D.a[2], pz, k); S.y = mix(D.a[1], lie, k); S.yaw = wrap(D.a[3] + wrap(D.yaw - D.a[3]) * k); S.speed = 0; peak = S.y;
        const at = (d, side) => { const q = clamp((i ? S.z : S.x) + sg * d, e.a, e.b); return i ? [c + side, e.y + 0.01, q] : [q, e.y + 0.01, c + side]; }, ld = [0, 0, 0]; ld[i] = D.v * sg * 0.14;
        follow('hR', at(0.56 * size, 0), 0.19, 0.24, ld, 0.04); follow('hL', at(0.38 * size, 0), 0.19, 0.24, ld, 0.04); if (D.in > 0.45) { follow('fR', at(-0.22 * size, 0.03), 0.16, 0.22, ld, 0.05); follow('fL', at(-0.34 * size, -0.03), 0.16, 0.22, ld, 0.05); } limbStep(dt);
      },
      balance(dt) {
        const q = narrow(); if (!q || q.kind !== 'balance') { go('ground'); return; } D.ax = q.ax; D.c = q.c; const t = D.ax === 'x' ? [1, 0] : [0, 1], a = dir[0] * t[0] + dir[1] * t[1];
        const g = W.ground(S.x, S.z, 0.06, S.y + 0.2); if (g.y < S.y - 0.3) { go('ground'); return; } S.y = g.y;
        if (IN.jump) { const f = push > 0.3 ? dir : fwd(); S.yaw = Math.atan2(f[1], f[0]); S.vx = f[0] * Math.max(S.speed, 2.6); S.vz = f[1] * Math.max(S.speed, 2.6); jumpUp(4.7, 'Precision jump'); return; }
        if (IN.crouch && g.b && g.b.m === 'pkrope') { const e = W.edges.find(q => q.bar && q.m === 'pkrope' && q.ax === D.ax && Math.abs(q.y - S.y) < 0.1 && Math.abs(q.c - D.c) < 0.15 && eS(q, S.x, S.z) > q.a && eS(q, S.x, S.z) < q.b); if (e && underRope(e, eS(e, S.x, S.z))) return; }
        if ((IN.drop || IN.crouch) && lower()) return;
        const rope = g.b && g.b.m === 'pkrope', v = (rope ? 0.95 : 1.35) * (S.run ? 1.5 : 1), sg = Math.sign(a);
        if (push > 0.3 && Math.abs(a) < 0.3 && !W.block(S.x + dir[0] * 0.35, S.z + dir[1] * 0.35, 0.1, S.y + 0.1, S.y + 1.5)) { if (D.rel || S.t > 1.4) D.off = (D.off || 0) + dt; if (D.off > 0.35) { S.vx = dir[0] * 1.7; S.vz = dir[1] * 1.7; S.vy = 1.9; peak = S.y; go('air', { leap: true }); say('Step off'); noGrab = 0.4; return; } } else { D.off = 0; if (push < 0.2) D.rel = 1; }
        S.speed += clamp((push > 0.3 && Math.abs(a) >= 0.3 ? v : 0) - S.speed, -8 * dt, 6 * dt);
        if (sg && push > 0.3 && Math.abs(a) >= 0.3) { D.way = sg; face(Math.atan2(t[1] * sg, t[0] * sg), dt, 8); } else if (!D.way) { D.way = Math.sign(Math.cos(S.yaw) * t[0] + Math.sin(S.yaw) * t[1]) || 1; } if (!sg) face(Math.atan2(t[1] * D.way, t[0] * D.way), dt, 8);
        const c = clamp((D.c - (D.ax === 'x' ? S.z : S.x)), -1.2 * dt, 1.2 * dt), m = S.speed * dt * (D.way || 1); if (D.ax === 'x') { S.z += c; shift(m, 0, 1.6, 0.1); } else { S.x += c; shift(0, m, 1.6, 0.1); }
        S.phase += gait(S.speed * dt, { stride: 0.75 }); sway = Math.sin(S.clock * 2.3) * 5 + Math.sin(S.clock * 5.1) * (rope ? 4 : 1.5);
      },
      sidle(dt) {                                          // along a narrow ledge, face to the wall
        const n = D.n, r = [n[1], -n[0]], a = (dir[0] * r[0] + dir[1] * r[1]) * push, back = (dir[0] * n[0] + dir[1] * n[1]) * push; face(Math.atan2(-n[1], -n[0]), dt, 10);
        if (D.to) { const u = Math.min(1, S.t / 0.4), k = smooth(u); S.x = mix(D.from[0], D.to[0], k); S.z = mix(D.from[1], D.to[1], k); if (u < 1) return; D.to = null; }
        const h = W.ray(S.x, S.y + 0.9, S.z, -n[0], 0, -n[1], 0.8);
        if (IN.eject && h) { flatTo('ledge', n, [S.x - n[0] * (h.t - FLAT), S.z - n[1] * (h.t - FLAT)], 0.55); return; }
        if (IN.jump) { if (back > 0.4) { eject(n); return; } const c = catchable(0.7, 1.5, 2.5, [-n[0], -n[1]]); jumpUp(4.75, 'Jump'); return; }
        if (IN.drop || IN.crouch || back > 0.6 && (D.b = (D.b || 0) + dt) > 0.3) { if (lower(n)) return; }
        else if (back <= 0.6) D.b = 0;
        const v = Math.abs(a) > 0.3 ? Math.sign(a) * 0.75 * (S.run ? 1.35 : 1) : 0; S.speed += clamp(v - S.speed, -4 * dt, 4 * dt);
        if (h) { const want = 40 * K, m = clamp(h.t - want, -1.5 * dt, 1.5 * dt); S.x -= n[0] * m; S.z -= n[1] * m; }
        const nx = S.x + r[0] * S.speed * dt, nz = S.z + r[1] * S.speed * dt, g = W.ground(nx, nz, 0.05, S.y + 0.2);
        if (Math.abs(g.y - S.y) < 0.2 && !W.block(nx, nz, 0.12, S.y + 0.25, S.y + 1.5)) { S.x = nx; S.z = nz; S.y = g.y; } else S.speed = 0;
        const q = narrow(); if (!h || !q || q.kind !== 'sidle') { S.speed = 0; drop4(); S.cool = 0.3; go('ground'); return; }
        const ld = [r[0] * S.speed * 0.2, 0, r[1] * S.speed * 0.2], wx = S.x - n[0] * (h.t - 0.03), wz = S.z - n[1] * (h.t - 0.03), R = -1, put = (sd, w, y) => [wx + r[0] * sd * R * w * K, y, wz + r[1] * sd * R * w * K], foot = (sd, w) => [S.x + r[0] * sd * R * w * K, S.y + 20 * K, S.z + r[1] * sd * R * w * K];
        follow('hR', put(-1, 56, S.y + 262 * K), 0.16, 0.2, ld, 0.03); follow('hL', put(1, 56, S.y + 262 * K), 0.16, 0.2, ld, 0.03); follow('fR', foot(-1, 26), 0.13, 0.2, ld, 0); follow('fL', foot(1, 26), 0.13, 0.2, ld, 0); limbStep(dt);
      },
      /* sidling: along a wall with the back to it. kind: 'wall' (put there with F), 'gap' (a narrow opening) or 'ledge'; n: out from the wall */
      flat(dt) {
        const n = D.n, r = [-n[1], n[0]], a = (dir[0] * r[0] + dir[1] * r[1]) * push, out = (dir[0] * n[0] + dir[1] * n[1]) * push, gap = D.kind === 'gap', ledge = D.kind === 'ledge';
        if (D.to) {      // getting there, or round a corner
          const u = Math.min(1, S.t / D.T), k = smooth(u), m = D.mid, A = D.from, B = D.to; if (m) { const p = (1 - k) * (1 - k), q = 2 * k * (1 - k), w = k * k; S.x = p * A[0] + q * m[0] + w * B[0]; S.z = p * A[1] + q * m[1] + w * B[1]; } else { S.x = mix(A[0], B[0], k); S.z = mix(A[1], B[1], k); }
          S.yaw = wrap(A[2] + D.dy * smooth(Math.min(1, u * (gap ? 1.7 : 1.15)))); S.y = W.ground(S.x, S.z, 0.05, S.y + 0.2).y > S.y - 0.25 ? W.ground(S.x, S.z, 0.05, S.y + 0.2).y : S.y;
          if (D.corner || u > 0.6) flatLimbs(n, [n[0] * -FLAT, n[1] * -FLAT], 0, dt); if (u < 1) return; D.to = D.mid = D.corner = null; S.speed = 0;
        }
        face(Math.atan2(n[1], n[0]), dt, 8);
        if (IN.crouch) { if (!lowDown()) { const q = ledge && narrow(); if (gap || tight(S.x, S.z, n) || q && q.wide < 0.33) say('Too narrow to crouch'); else { S.stance = 'crouch'; S.auto = false; say('Crouch'); } } else if (flatRoom()) { S.stance = 'stand'; say('Stand up'); } else say('No room to stand up'); }
        const low = lowDown(), h = flatRay(S.x, S.z, n), leave = (yaw, v) => { drop4(); S.speed = v || 0; if (yaw != null) S.yaw = yaw; S.cool = 0.35; go('ground'); };
        if (low && (IN.jump && !gap || ledge && (IN.eject || IN.drop)) && !flatRoom()) { say('No room to stand up'); return; }
        if (IN.eject && ledge && h) { S.stance = 'stand'; go('sidle', { n, to: [S.x - n[0] * (h.t - 0.2), S.z - n[1] * (h.t - 0.2)], from: [S.x, S.z] }); S.speed = 0; drop4(); say('Wall shimmy'); return; }
        if (IN.jump && !gap) { S.stance = 'stand'; drop4(); S.speed = 0; if (ledge && out > 0.4) { const t = leapTo(n, 4.3, true, false, true); if (t) { fly(t, 'fall', t.e.bar ? 'Jump to the bar' : 'Jump to the edge'); return; } } const v = out > 0.4 ? 3 : 0; S.vx = n[0] * v; S.vz = n[1] * v; jumpUp(4.6, v ? 'Leap' : 'Jump'); return; }
        if (ledge) { if (IN.drop || out > 0.6 && (D.b = (D.b || 0) + dt) > 0.3) { if ((!low || flatRoom()) && lower(n)) { S.stance = 'stand'; return; } } else if (out <= 0.6) D.b = 0; }
        else if (!gap && (IN.eject || IN.drop || out > 0.5 && (D.b = (D.b || 0) + dt) > 0.12)) { leave(); return; } else if (out <= 0.5 && !ledge) D.b = 0;
        const way = Math.abs(a) > 0.3 ? Math.sign(a) : 0, v = way * (low ? 0.55 : gap ? 0.75 : 0.85) * (S.run ? 1.5 : 1); S.speed += clamp(v - S.speed, -5 * dt, 4 * dt); if (way) D.way = way;
        if (h) { const m = clamp(h.t - D.d, -1.2 * dt, 1.2 * dt); S.x -= n[0] * m; S.z -= n[1] * m; }
        const mv = S.speed * dt, sg = Math.sign(S.speed), nx = S.x + r[0] * mv, nz = S.z + r[1] * mv, g = W.ground(nx, nz, 0.05, S.y + 0.2), side = [r[0] * sg, r[1] * sg];
        let stop = Math.abs(g.y - S.y) > 0.2 || low && tight(nx, nz, n) && !tight(S.x, S.z, n); D.over = false;
        if (sg && !stop) {
          const b = W.ray(S.x, S.y + 0.9, S.z, side[0], 0, side[1], 0.32) || W.ray(S.x, S.y + 0.42, S.z, side[0], 0, side[1], 0.32);
          if (b) { stop = true; if (way && !gap && !b.ny && (D.p = (D.p || 0) + dt) > 0.12 && corner([-side[0], -side[1]], [S.x + side[0] * (b.t - FLAT) + n[0] * 0.16, S.z + side[1] * (b.t - FLAT) + n[1] * 0.16])) return; }
          else if (!low && [1.25, 1.42, 1.58].some(y => W.ray(S.x, S.y + y * size, S.z, side[0], 0, side[1], 0.27))) { stop = true; D.over = true; }      // (something at the height of the head: only crouching goes under it)
          else if (!gap && h && !flatRay(nx + side[0] * 0.12, nz + side[1] * 0.12, n)) {      // the end of the wall: round the corner, if the key is held on (at once on a ledge)
            stop = true; if (way && (D.p = (D.p || 0) + dt) > (ledge ? 0.05 : 0.35)) {
              let e = 0; while (e < 0.3 && flatRay(S.x + side[0] * e, S.z + side[1] * e, n)) e += 0.01; const cx = S.x + side[0] * e - n[0] * h.t, cz = S.z + side[1] * e - n[1] * h.t;
              if (corner(side, [cx + side[0] * FLAT - n[0] * 0.2, cz + side[1] * FLAT - n[1] * 0.2], [cx + (side[0] + n[0]) * FLAT * 1.15, cz + (side[1] + n[1]) * FLAT * 1.15])) return;
              if (ledge && Math.abs(W.ground(S.x + side[0] * 0.3, S.z + side[1] * 0.3, 0.05, S.y + 0.2).y - S.y) < 0.2) stop = false; else if (!ledge) { leave(Math.atan2(side[1], side[0]), 0.8); return; }
            }
          }
        }
        if (stop) S.speed = 0; else { S.x = nx; S.z = nz; S.y = g.y; } if (!way || !stop) D.p = 0;
        if (gap) { const w = narrowAt(S.x, S.z, r); if (!w && D.in && !narrowAt(S.x - r[0] * (D.way || 1) * 0.02, S.z - r[1] * (D.way || 1) * 0.02, r)) { const s = D.way || 1; leave(Math.atan2(r[1] * s, r[0] * s), 0.9); return; } if (w) D.in = true; }
        else if (ledge) { const q = narrow(); if (!h || !q || q.kind !== 'sidle') { const s = D.way || 1; leave(way ? Math.atan2(r[1] * s, r[0] * s) : null, way ? 0.8 : 0); return; } }
        else if (!h) { leave(); return; }
        flatLimbs(n, [-n[0] * (h ? h.t : D.d), -n[1] * (h ? h.t : D.d)], S.speed, dt);
      },
      slide(dt) {
        D.lo = clamp((D.lo || 0) + (lowAhead() ? 9 : -4) * dt, 0, 1); const f = fwd(); S.speed -= 3.4 * dt; const hit = shift(f[0] * S.speed * dt, f[1] * S.speed * dt, TALL.slide * size, 0.2), g = W.ground(S.x, S.z, 0.13, S.y + 0.2);
        if (g.y < S.y - 0.36) { S.vx = f[0] * S.speed; S.vz = f[1] * S.speed; S.vy = 0; peak = S.y; go('air', { fall: true }); return; } S.y = g.y;
        const over = W.room(S.x, S.z, RAD0 * 0.8, S.y + 0.1) + 0.1, clear = !(D.lo > 0 && lowAhead()) && over > TALL.stand * size && !W.block(S.x + f[0] * 0.35, S.z + f[1] * 0.35, RAD0, S.y + STEP, S.y + TALL.stand * size);
        if (hit) S.speed = Math.min(S.speed, 1);
        if (S.speed < 2.4 && !clear) S.speed = 2.4;         // (never stopping half way under)
        if (hit && !clear) { S.stance = over > TALL.crouch * size ? 'crouch' : 'prone'; S.auto = true; go('ground'); return; }
        if (clear && (S.t > 0.5 && (S.speed < 3.2 || push > 0.3) || S.speed < 1.5)) { S.stance = 'stand'; go('ground'); }
      },
      roll(dt) {                                           // the dive roll (the editor's diveRoll clip): from its start, or landing, from where the hands touch
        const c = rollClip(), f = D.g || fwd(); D.f += dt * 60 * (D.back ? 0.95 : 1.12); if (D.g) face(Math.atan2(D.back ? -f[1] : f[1], D.back ? -f[0] : f[0]), dt, 14);
        if (D.f0) for (let d = 0.2; d < 1.7; d += 0.15) if (W.ground(S.x + f[0] * d, S.z + f[1] * d, 0.05, S.y + STEP).y < S.y - 0.5) { D.v = Math.min(D.v, Math.max(0, (d - 0.3) * 3.2)); break; }      // (coming out of a landing, not over the next edge)
        const v = D.v; shift(f[0] * v * dt, f[1] * v * dt, 0.8 * size, STEP); S.speed = v;
        const g = W.ground(S.x, S.z, 0.13, S.y + STEP); if (g.y < S.y - 0.5) { S.vx = f[0] * v; S.vz = f[1] * v; S.vy = 0; peak = S.y; go('air', { fall: true }); return; } S.y = Math.min(g.y, S.y + 4 * dt);
        if (D.f >= c.length - 4) { if (D.back) S.speed = 0; S.stance = D.f0 ? 'stand' : 'crouch'; S.auto = !!D.f0; go('ground'); }
      },
      flop(dt) { const f = fwd(), Ld = 13 / 7 * 1.75 * 0.9, v = Math.max(2.4, S.speed); D.d += v * dt; shift(f[0] * v * dt, f[1] * v * dt, 0.7 * size); D.u = Math.min(1, D.d / Ld); if (D.u >= 1) { S.stance = 'prone'; S.speed = 0.6; go('ground'); } },
      getdown(dt) { S.speed = 0; if (S.t >= 0.7) { S.stance = 'prone'; S.auto = !!D.auto; go('ground'); } },
      getup(dt) { S.speed = 0; if (S.t >= 0.92) { S.stance = D.to; S.low = null; go('ground'); } },
      land(dt) { S.speed = 0; if (S.t >= D.T) go('ground'); },
      swim(dt) {
        const w = W.pool(S.x, S.z); if (!w) { go('ground'); return; }
        const f = fwd(), inside = (x, z, m) => Math.min((x - w.x0 - m), (w.x1 - m - x), (z - w.z0 - m), (w.z1 - m - z)), gap = q => { let d = 9; if (q[0] > 1e-3) d = Math.min(d, (w.x1 - S.x) / q[0]); if (q[0] < -1e-3) d = Math.min(d, (w.x0 - S.x) / q[0]); if (q[1] > 1e-3) d = Math.min(d, (w.z1 - S.z) / q[1]); if (q[1] < -1e-3) d = Math.min(d, (w.z0 - S.z) / q[1]); return d; };
        /* up and down: in with the speed of the fall, slowed by the water, down (to the bottom, the knees giving, if it comes to that) and
           floated up again. D.Y: where the feet would be; D.sq: how far the knees give, m */
        const rest = w.top - SWIM * size, floor = w.y0 + 0.04; D.v += (-(D.Y - rest) * 15 - D.v * (4.4 + Math.abs(D.v) * 0.7)) * dt; D.Y += D.v * dt; if (D.Y < floor - 0.4 * size) { D.Y = floor - 0.4 * size; D.v = 0; } S.y = Math.max(D.Y, floor); D.sq = S.y - D.Y; if (D.in && (S.t > 0.3 && D.v > -0.1 && D.Y > rest - 0.06 || S.t > 1.5)) D.in = false;
        /* swimming, they lie along the water, a metre ahead of the middle: upright again before the side, and until clear of it */
        const near = gap(f) < (D.up ? 1.95 : 1.12 + S.speed * 0.42) || gap([-f[0], -f[1]]) < (D.up ? 0.9 : 0.8); D.up = near;
        const v = push * (S.run ? RUN * 0.32 : WALK * 0.55) * (near ? S.run ? 0.6 : 0.95 : 1); S.speed += clamp(v - S.speed, -4 * dt, 4 * dt); if (push > 0.1) face(Math.atan2(dir[1], dir[0]), dt, 4);
        const ax2 = Math.abs(f[0]), az2 = Math.abs(f[1]), mx = 0.36 * ax2 + 0.54 * az2, mz = 0.36 * az2 + 0.54 * ax2, nx = S.x + f[0] * S.speed * dt, nz = S.z + f[1] * S.speed * dt;
        const inx = nx > w.x0 + mx && nx < w.x1 - mx, inz = nz > w.z0 + mz && nz < w.z1 - mz, ease = (q, a, b) => q < a ? Math.min(a, q + 1.2 * dt) : q > b ? Math.max(b, q - 1.2 * dt) : q; S.x = inx ? nx : ease(S.x, w.x0 + mx, w.x1 - mx); S.z = inz ? nz : ease(S.z, w.z0 + mz, w.z1 - mz); S.phase += S.speed * dt * 4;
        const atx = !inx && ax2 > 0.5 && (f[0] > 0 ? w.x1 - S.x : S.x - w.x0) < 0.62, atz = !inz && az2 > 0.5 && (f[1] > 0 ? w.z1 - S.z : S.z - w.z0) < 0.62; if (atx || atz) S.speed = Math.min(S.speed, 0.3);
        if (!D.in && (atx || atz) && (push > 0.3 && (S.edge = (S.edge || 0) + dt) > 0.22 || IN.jump)) {      // out over the side, as over any edge: the hands on it, and up
          S.edge = 0; const ax = atx ? 'z' : 'x', out = atx ? Math.sign(f[0]) : Math.sign(f[1]), c = atx ? (out > 0 ? w.x1 : w.x0) : (out > 0 ? w.z1 : w.z0), e = { ax, c, n: -out, y: 0, a: ax === 'x' ? w.x0 : w.z0, b: ax === 'x' ? w.x1 : w.z1, bar: false, side: true }, s = clamp(ax === 'x' ? S.x : S.z, e.a + 0.2, e.b - 0.2), x = ax === 'x' ? s : c + out * 0.3, z = ax === 'x' ? c + out * 0.3 : s;
          if (free(x, z, 0, 1.5, 0.12)) { mantle(e, s, { x, z, y: W.ground(x, z, 0.1, 0.3).y, stance: 'stand' }, false); D.wet = true; D.T = 1.05; say('Climb out'); }
        } else if (!(atx || atz)) S.edge = 0;
      }
    };
    const rollClip = () => (global.HousePeople3D && global.HousePeople3D.CLIPS.diveRoll) || { length: 95 };
    const gait = (d, P) => { const L = crowd ? crowd.gaitLen(look, Object.assign({ phase: S.phase }, P || gaitP())) * 0.25 : 0.3; return L > 0.02 ? d / L : d * 3; };
    function gaitP() { const st = pass(), v = S.speed; if (st === 'crouch') return { pose: 'crouch', stride: clamp(v / CROUCH[+S.run], 0, 1), fast: S.run }; if (st === 'prone') return { pose: 'prone', stride: clamp(v / PRONE[+S.run], 0, 1), fast: S.run };
      return { stride: v <= WALK ? v / WALK : v < 3.8 ? 1 + (v - WALK) / (3.8 - WALK) * 0.4 : Math.min(1.75, 1.4 + (v - 3.8) / 1.4 * 0.35) }; }
    function swing(dt, v) { swayV += (-sway * 26 - swayV * 1.5 - v * 6) * dt; sway += swayV * dt * 1.0; if (!isFinite(sway)) sway = swayV = 0; }
    /* ── the weight of the body ──
       While it hangs or climbs, the body is a weight on a spring: it is drawn towards the middle of what the hands and the feet hold,
       so it surges with every pull, dips when a hand lets go, and goes on a little when it stops. On the hands alone it is a pendulum.
       mo.o: how far it is from where the move has it (m); mo.a: how far it is tipped over, about the hands */
    let mo = null, kick = null; const MOVES = { hang: 1, reach: 1, climb: 1, pole: 1 };
    function momentum(dt) {
      if (!MOVES[S.mode]) { if (mo) { const k = Math.exp(-dt * 9); mo.o = mo.o.map(v => v * k); mo.a *= k; mo.v = [0, 0, 0]; mo.w = 0; mo.off = true; if (Math.hypot(...mo.o) < 0.002 && Math.abs(mo.a) < 0.004) mo = null; } kick = null; return; }
      const free = S.mode === 'hang' && !D.h.braced || S.mode === 'reach' && !D.q.h.braced, e = S.mode === 'hang' ? D.e : S.mode === 'reach' ? D.q.e : null, F = [Math.cos(S.yaw), Math.sin(S.yaw)], R = [-F[1], F[0]];
      // where the hands (and feet) are, against where they are when all is still
      const ks = L4.filter(k => limbs[k] && (free || e ? k[0] === 'h' : true)); let mx = 0, my = 0; ks.forEach(k => { const p = limbs[k].p; mx += (p[0] - S.x) * R[0] + (p[2] - S.z) * R[1]; my += p[1] - S.y; }); if (ks.length) { mx /= ks.length; my /= ks.length; }
      const ny = e ? 0 : (187 * 0.94 + (S.mode === 'pole' ? 4 : 4.5)) * K; my = e || S.mode === 'pole' || ks.length < 4 ? 0 : clamp(my - ny, -0.12, 0.12); mx = S.mode === 'reach' || S.mode === 'pole' ? 0 : clamp(mx, -0.16, 0.16);
      const G2 = [S.x, S.y, S.z]; if (!mo) mo = { o: [0, 0, 0], v: kick ? kick.map((v, i) => clamp(v * (i === 1 ? 0.3 : 0.28), -1.4, 1.4)) : [0, 0, 0], a: 0, w: 0, g: G2, gv: [0, 0, 0], q: '' }; kick = null; if (mo.off) { mo.off = false; mo.g = G2; mo.gv = [0, 0, 0]; }
      const gv = G2.map((v, i) => clamp((v - mo.g[i]) / dt, -2.5, 2.5)), ga = D.in < 1 || S.t < 0.05 ? [0, 0, 0] : gv.map((v, i) => clamp(v - mo.gv[i], -0.5, 0.5)); mo.g = G2; mo.gv = gv;      // (how the move itself speeds up and slows down: the body lags behind it)
      // a hand letting go: the body drops a little, and over towards the other one
      const now = ks.map(k => limbs[k].t < 1 ? k : '').join(''); if (now !== mo.q) { ks.forEach(k => { if (limbs[k].t < 1 && mo.q.indexOf(k) < 0 && k[0] === 'h') { mo.v[1] -= free ? 0.2 : 0.14; mo.w += (k[1] === 'R' ? 1 : -1) * (free ? 0.42 : 0.16); } }); mo.q = now; }
      const want = [R[0] * mx, my * 0.7, R[1] * mx], wn = free ? 5 : 8, z = free ? 0.18 : 0.27;
      for (let i = 0; i < 3; i++) { const w0 = i === 1 ? 11 : wn, z0 = i === 1 ? 0.42 : z; mo.v[i] += ((want[i] - mo.o[i]) * w0 * w0 - 2 * z0 * w0 * mo.v[i]) * dt - ga[i] * (i === 1 ? 0.5 : 0.8); mo.o[i] += mo.v[i] * dt; }
      // the hips behind the hands: a pendulum on the hands alone, a stiffer one with the feet on something
      const al = ga[0] * R[0] + ga[2] * R[1], wa = free ? 3.4 : 7, za = free ? 0.13 : 0.26, to = clamp(mx * (free ? 0.35 : 0.5), -0.1, 0.1); mo.w += ((to - mo.a) * wa * wa - 2 * za * wa * mo.w) * dt - al * (free ? 1.0 : 0.5); mo.a += mo.w * dt;
      const lim = free ? 0.3 : 0.11; if (Math.abs(mo.a) > lim) { mo.a = Math.sign(mo.a) * lim; mo.w *= -0.2; }
      // not into the wall, and no further than the arms reach
      const n = mo.o[0] * F[0] + mo.o[2] * F[1]; if (n > 0.004 || n < -0.1) { const c = n > 0 ? 0.004 - n : -0.1 - n; mo.o[0] += F[0] * c; mo.o[2] += F[1] * c; const vn = mo.v[0] * F[0] + mo.v[2] * F[1]; mo.v[0] -= F[0] * vn * 1.2; mo.v[2] -= F[1] * vn * 1.2; }
      const l = Math.hypot(mo.o[0], mo.o[2]), m2 = free ? 0.14 : 0.12; if (l > m2) { mo.o[0] *= m2 / l; mo.o[2] *= m2 / l; } if (mo.o[1] < -0.08) { mo.o[1] = -0.08; mo.v[1] *= -0.1; } if (mo.o[1] > 0.06) { mo.o[1] = 0.06; mo.v[1] = 0; }
    }
    function holds(dt, e, n) {
      const w = handSpots(e, D.s, D.rs), t = eT(e), ld = [t[0] * D.sp * 0.16, 0, t[1] * D.sp * 0.16], T = D.h.braced ? 0.17 : 0.26, rest = Math.abs(D.sp) < 0.06, far = rest ? 0.045 : D.h.braced ? 0.15 : 0.13;      // (come to rest: the hands even again)
      const first = D.sp * D.rs > 0 ? ['hR', 'hL'] : ['hL', 'hR']; first.forEach(k => follow(k, w[k], far, T, ld, 0.05));
      if (D.h.feet) { const g = D.sp * D.rs > 0 ? ['fR', 'fL'] : ['fL', 'fR']; g.forEach(k => { if (D.h.feet[k]) follow(k, D.h.feet[k], 0.17, 0.18, ld, 0.05); else delete limbs[k]; }); }
      ['hR', 'hL'].forEach(k => { const l = limbs[k]; if (l) { const i = e.ax === 'x' ? 0 : 2; l.b[i] = clamp(l.b[i], e.a, e.b); } });
      limbStep(dt, n);
    }
    function reachTo(q, name) {
      const e = D.e, h = q.h, t = eT(q.e), rs = Math.sign(-Math.sin(h.yaw) * t[0] + Math.cos(h.yaw) * t[1]) || 1, w = handSpots(q.e, q.s, rs), d = Math.hypot(h.x - S.x, h.y - S.y, h.z - S.z);
      // which hand first: the one on that side; up or down: the higher one's turn
      const r = [-Math.sin(S.yaw), Math.cos(S.yaw)], sd = (h.x - S.x) * r[0] + (h.z - S.z) * r[1], lead = Math.abs(sd) > 0.1 ? (sd > 0 ? 'hR' : 'hL') : (S.hand = S.hand === 'hR' ? 'hL' : 'hR');
      const n0 = eN(e), n1 = eN(q.e), out = q.corner && n0[0] * (h.x - S.x) + n0[1] * (h.z - S.z) < 0 ? [(n0[0] + n1[0]) * 0.7, (n0[1] + n1[1]) * 0.7, 0.14] : null;
      go('reach', { q, a: [S.x, S.y, S.z, S.yaw], w, lead, T: (D.h.braced && h.braced ? 0.42 : 0.66) + d * 0.22 - (S.run ? 0.1 : 0), out }); if (S.name !== name) say(name);
    }
    function barAhead(e) { const n = eN(e); let best = null, bd = 1.05; for (const q of W.edges) { if (!q.bar || q.ax !== e.ax || q.n !== e.n || Math.abs(q.y - e.y) > 0.35) continue; const d = (e.c - q.c) * e.n; if (d < 0.2 || d > bd || D.s < q.a || D.s > q.b) continue; const h = hangAt(q, D.s); if (hangFree(h, q)) { bd = d; best = { e: q, s: D.s, h }; } } return best; }
    function turnBar(e) { const q = W.edges.find(k => k.bar && k.ax === e.ax && k.n === -e.n && Math.abs(k.y - e.y) < 0.02 && Math.abs(k.c - e.c) < 0.15 && D.s > k.a && D.s < k.b); if (q) reachTo({ e: q, s: D.s, h: hangAt(q, D.s) }, 'Turn round'); return !!q; }
    function eject(n) {      // the jump back from the wall, to an edge opposite if there is one
      S.auto = false; const q = leapTo(n, 4.4, true); if (q) { fly(q, 'backEject', 'Back eject', 1); return; }
      S.vx = n[0] * 4.1; S.vz = n[1] * 4.1; drop4(); jumpUp(3.9, 'Back eject'); D.ej = 1; D.turn = Math.atan2(n[1], n[0]); noGrab = 0.2;
    }
/* letting go in the middle of a swing: off the way it is going (v along f, up: m/s), as fast as it is going, the legs' snap added.
       An edge or a bar in the way of the flight is caught */
    /* hanging from an edge, a rope down the same wall within reach: onto it */
    function ropeByHand(n) {
      for (const r of W.ropes) { if (!r.wall || r.wall.n[0] !== n[0] || r.wall.n[1] !== n[1] || Math.abs((r.x - S.x) * n[0] + (r.z - S.z) * n[1]) > 0.75) continue; const hy = S.y + 1.35 * size; if (Math.abs((r.x - S.x) * r.wall.t[0] + (r.z - S.z) * r.wall.t[1]) > 0.55 || hy > r.top + 0.75 || hy < r.top - r.len + 0.3) continue; return holdWallRope(r, clamp(r.top - hy, 0.36, r.len - 0.2), 0); }
      return false;
    }
    function launch(f, v, up, drop, th, w0, as) {
      const sg = v < -0.35 ? -1 : 1, w = [f[0] * sg, f[1] * sg], sp = Math.min(6.4, Math.abs(v)), fast = Math.hypot(v, up); noGrab = 0.3;
      if (drop) { S.vx = f[0] * v; S.vz = f[1] * v; S.vy = Math.min(up, 2); drop4(); peak = S.y; go('air', { fall: true }); tumble(th, w0, airTime()); noGrab = 0.45; say('Drop'); return; }
      const vh = Math.max(0.9, Math.min(6.6, sp * 1.2)), vy = clamp(up, -4, 4.4) * 1.1 + 1.3 + Math.min(1.5, fast * 0.34), t = (vy + Math.sqrt(vy * vy + 2 * G * 0.7)) / G, name = as || (fast > 1.1 ? 'Swing and let go' : 'Let go');
      const o2 = barOver(f, v * 1.2, vy); if (o2) { fly(o2, 'fall', 'Up to the next bar', 0); tumble(th, w0, o2.T, true); return; }
      const q = leapTo(w, 0.35 + vh * t * 1.12, sg < 0, false, -1.45); if (q && eN(q.e)[0] * w[0] + eN(q.e)[1] * w[1] < -0.5) { const T = clamp(Math.hypot(q.h.x - S.x, q.h.z - S.z) / Math.max(2.4, vh), 0.32, 0.9), v2 = (q.h.y - S.y + 0.5 * G * T * T) / T; if (v2 < 6.6) { q.T = T; q.vy = v2; } fly(q, 'fall', as ? 'Side eject and catch' : 'Swing and catch', sg < 0 ? 1 : 0); tumble(th, w0, q.T * 0.68); return; }
      S.vx = w[0] * vh; S.vz = w[1] * vh; const k = vh > 1.5 ? clamp(aimLanding(vy), 0.75, 1.25) : 1; S.vx *= k; S.vz *= k; drop4(); jumpUp(vy, name); D.turn = Math.atan2(w[1], w[0]); noGrab = 0.3; if (tumble(th, w0, airTime()) && sg < 0) D.turn = null;
    }
    /* let go of a bar on the way up (v along f, vy up: m/s): another bar right over it, high enough to turn over on the way to and low enough to get to */
    function barOver(f, v, vy) {
      const e = D.e; if (!e || !e.bar) return null; let best = null;
      for (const q of W.edges) {
        const up = q.y - e.y; if (!q.bar || q.ax !== e.ax || q.n !== e.n || up < 1.5 || up > 3 || Math.abs(q.c - e.c) > 0.6 || D.s < q.a + 0.2 || D.s > q.b - 0.2 || best && best.e.y < q.y) continue;
        const h = hangAt(q, D.s), dh = h.y - S.y, u = Math.min(vy, Math.sqrt(2 * G * Math.max(0.1, dh + 0.3))); if (u * u < 2 * G * dh + 0.2 || !hangFree(h, q) || W.block(h.x + f[0] * 0.5, h.z + f[1] * 0.5, 0.15, e.y + 0.3, q.y - 0.3)) continue;
        const T = (u + Math.sqrt(u * u - 2 * G * dh)) / G, need = ((h.x - S.x) * f[0] + (h.z - S.z) * f[1]) / T; if (Math.abs(need - v) > 4.2) continue;
        best = { e: q, s: D.s, h, T, vy: u, v0: [f[0] * v, f[1] * v] };
      }
      return best;
    }
    function airTime() { let x = S.x, y = S.y, z = S.z, v = S.vy; for (let t = 0; t < 1.6; t += 0.03) { v -= G * 0.03; y += v * 0.03; x += S.vx * 0.03; z += S.vz * 0.03; if (y <= W.ground(x, z, 0.1, y + 0.25).y) return t; } return 1.6; }
    /* off a bar the other way up, or turning fast: on round in the air (a somersault), or back the shorter way, and upright in time to land.
       flip.a: how far round they still are (radians, as D.th) */
    let flip = null;
    function tumble(th, w, T, must) {
      flip = null; if (th == null) return false; const a = wrap(th), on = w > 0 ? (a > 0 ? 2 * Math.PI - a : -a) : (a < 0 ? 2 * Math.PI + a : a), t = must ? T * 0.8 : Math.max(0.2, Math.min(T * 0.85, 0.85));      // on: how far it is to upright, going on the same way
      const go2 = Math.abs(w) > 2 && on > 0.9 && (must || on / t < Math.max(9.5, Math.abs(w) * 1.35)), from2 = go2 ? (w > 0 ? -on : on) : a; if (Math.abs(from2) < 0.7) return false;
      flip = { from: from2, a: from2, t: 0, T: go2 ? clamp(on / Math.abs(w), Math.min(0.3, t), t) : Math.min(t, 0.2 + Math.abs(a) * 0.13), on: go2 }; if (go2 && on > 2.6) say('Somersault'); return true;
    }
    /* sliding under something low: lying right back, the front leg along the ground (its highest point under 60 cm) */
    const LOW = { y: 30, pitch: -44, torso: -36, curl: 0, neck: 26, shFlexR: 16, shAbdR: 24, elbowR: 24, shFlexL: 26, shAbdL: 26, elbowL: 40, hipFlexR: 38, kneeR: 2, hipFlexL: 82, kneeL: 104, hipAbdL: 14, legRotL: 10 };
    function lowAhead() { const f = fwd(); for (let d = -0.7; d < 2; d += 0.15) if (W.block(S.x + f[0] * d, S.z + f[1] * d, 0.14, S.y + 0.45, S.y + 1.1 * size)) return true; return false; }
    function slide() { S.speed = Math.max(4.6, S.speed * 1.05); S.stance = 'stand'; go('slide', { lo: lowAhead() ? 1 : 0 }); say('Slide'); }
    /* how much faster or slower to let go so as to come down well on something ahead, with room for the landing: 1 when there is nothing to aim at */
    function aimLanding(vy) {
      const h = Math.hypot(S.vx, S.vz); if (h < 1) return 1; const wx = S.vx / h, wz = S.vz / h; let best = 1, bs = -1e9;
      for (let k = 0.45; k < 1.36; k += 0.05) {
        let x = S.x, y = S.y, z = S.z, v = vy, g = null; for (let t = 0; t < 2.5; t += 0.03) { v -= G * 0.03; y += v * 0.03; x += S.vx * k * 0.03; z += S.vz * k * 0.03; g = W.ground(x, z, 0.1, y + 0.25).y; if (y <= g) break; }
        const same = d => Math.abs(W.ground(x + wx * d, z + wz * d, 0.05, g + 0.3).y - g) < 0.15 ? 1 : 0, q = g + (g > 0.5 ? 0.4 * same(-0.35) + 0.4 * same(0.5) + 0.4 * same(1.5) : 0) - Math.abs(k - 1) * 0.5;
        if (q > bs) { bs = q; best = k; }
      }
      return best;
    }
    /* a hanging rope near by: hold of it, bringing along the speed there is */
    function holdRope(max) {
      if (S.cool > 0) return false; const f = fwd(), hy = S.y + 1.5 * size; let best = null, bd = max;
      for (const r of W.ropes) { if (hy > r.top - 0.4 || hy < r.top - r.len + 0.1) continue; const p = W.ropeAt(r, r.top - hy), dx = p[0] - S.x, dz = p[2] - S.z, d = Math.hypot(dx, dz); if (r.wall && S.mode === 'ground' && !(f[0] * -r.wall.n[0] + f[1] * -r.wall.n[1] > 0.6)) continue; if (d < bd && (d < 0.15 || dx * f[0] + dz * f[1] > d * -0.2)) { bd = d; best = r; } }
      if (!best) return false; const r = best, air = S.mode === 'air', vx = air ? S.vx : f[0] * S.speed, vz = air ? S.vz : f[1] * S.speed, l = clamp(r.top - hy - (air ? 0 : 0.12), 0.35, r.len - 0.18);
      if (r.wall) return holdWallRope(r, l, vx * r.wall.t[0] + vz * r.wall.t[1]);
      drop4(); r.vx = r.vx * 0.3 + vx / (l + 0.5) * 0.85; r.vz = r.vz * 0.3 + vz / (l + 0.5) * 0.85; r.held = l; S.vx = S.vy = S.vz = 0; S.speed = 0; lastWall = null; go('rope', { r, l, a: [S.x, S.y, S.z], in: 0, q: {}, vl: 0 }); say(Math.hypot(vx, vz) > 2.5 ? 'Rope swing' : 'Rope grab'); return true;
    }
    /* ── a rope down a wall ── th: how far round it is from straight down (+: along t), w: how fast (rad/s), l: how far down the hand is */
    function holdWallRope(r, l, v) {
      drop4(); const t = r.wall.t, th = clamp(((S.x - r.x) * t[0] + (S.z - r.z) * t[1]) / (l + 0.6), -0.5, 0.5); r.vx = r.vz = 0; r.held = l; S.vx = S.vy = S.vz = 0; S.speed = 0; S.stance = 'stand'; S.low = null; lastWall = null; emote = null;
      go('wallrope', { r, n: r.wall.n, t, l, th, w: v / (l + 0.6) * 0.85, k: Math.abs(v) > 2 ? 1 : 0, way: Math.sign(v) || 1, a: [S.x, S.y, S.z, S.yaw], in: 0, q: {}, vl: 0 }); say(Math.abs(v) > 2 ? 'Rope wall run' : 'Rope grab'); return true;
    }
    /* sideways off a wall: to an edge along there if there is one, or just away */
    function sideEject(w, n) {
      const q = leapTo(w, 3.4, false, true); if (q && Math.hypot(q.h.x - S.x, q.h.z - S.z) > 0.5) { fly(q, 'fall', 'Side leap'); return; }
      S.vx = w[0] * 4.3 + n[0] * 0.7; S.vz = w[1] * 4.3 + n[1] * 0.7; drop4(); jumpUp(3.8, 'Side eject'); D.turn = Math.atan2(w[1], w[0]); noGrab = 0.28;
    }
    /* from holding a rope (or walking on it) to hanging under it by hands and feet, along it */
    function underRope(e, s) {
      if (!e.bar || e.m !== 'pkrope' || e.b - e.a < 1.5) return false; s = clamp(s, e.a + 0.5, e.b - 0.5); const p = eP(e, s); if (W.ground(p[0], p[2], 0.1, e.y - 0.25).y > e.y - 0.8) return false;
      const t = eT(e), f = push > 0.3 ? dir : fwd(), k = Math.abs(f[0] * t[0] + f[1] * t[1]) > 0.2 ? Math.sign(f[0] * t[0] + f[1] * t[1]) : s < (e.a + e.b) / 2 ? 1 : -1, way = [t[0] * k, t[1] * k];
      delete limbs.fR; delete limbs.fL; go('under', { e, s, way, v: 0, in: 0, a: [S.x, S.y, S.z, S.yaw], yaw: Math.atan2(-way[1], -way[0]) }); S.speed = 0; say('Rope crawl'); return true;
    }
    /* onto something too deep to vault, or too low to need the hands */
    function onto(a) {
      const y = S.y + a.h; let e = null, bd = 0.2;
      for (const q of W.edges) { const n = eN(q); if (Math.abs(q.y - y) > 0.06 || n[0] !== a.n[0] || n[1] !== a.n[1]) continue; const s = eS(q, S.x, S.z), d = Math.abs((q.ax === 'x' ? S.z : S.x) - q.c) - a.d; if (s < q.a || s > q.b || Math.abs(d) > bd) continue; bd = Math.abs(d); e = q; }
      if (!e) { const ax = a.n[0] ? 'z' : 'x', c = ax === 'x' ? S.z - a.n[1] * a.d : S.x - a.n[0] * a.d; e = { ax, c, n: a.n[0] || a.n[1], y, a: eS({ ax }, S.x, S.z) - 0.4, b: eS({ ax }, S.x, S.z) + 0.4, bar: false }; }
      const s = clamp(eS(e, S.x, S.z), e.a + 0.05, e.b - 0.05), top = onTop(e, s); if (!top) return false; mantle(e, s, top, false); return true;
    }
    /* what is stood on is narrow: something to balance on (ax: the way it runs, c: its middle), or a ledge along a wall */
    function narrow() {
      if (S.cool > 0) return null; const y = S.y, on = (dx, dz) => Math.abs(W.ground(S.x + dx, S.z + dz, 0.02, y + 0.12).y - y) < 0.1;
      if (y < 0.3) return null;
      for (const [ax, u] of [['x', [0, 1]], ['z', [1, 0]]]) {      // (u: across it)
        const a = on(u[0] * 0.24, u[1] * 0.24), b = on(-u[0] * 0.24, -u[1] * 0.24); if (a && b) continue;
        const along = ax === 'x' ? on(0.3, 0) || on(-0.3, 0) : on(0, 0.3) || on(0, -0.3); if (!along) continue;
        let p = 0, m = 0; while (p < 0.5 && on(u[0] * (p + 0.02), u[1] * (p + 0.02))) p += 0.02; while (m < 0.5 && on(-u[0] * (m + 0.02), -u[1] * (m + 0.02))) m += 0.02;
        const wide = p + m, wallAt = sg => W.block(S.x + u[0] * sg * ((sg > 0 ? p : m) + 0.08), S.z + u[1] * sg * ((sg > 0 ? p : m) + 0.08), 0.03, y + 0.4, y + 1.4);
        if (wide > 0.46 || wide < 0.03) continue;
        if (!a && wallAt(-1) && !wallAt(1)) return { kind: 'sidle', n: u, wide }; if (!b && wallAt(1) && !wallAt(-1)) return { kind: 'sidle', n: [-u[0], -u[1]], wide };
        if (wide < 0.34 && !wallAt(1) && !wallAt(-1)) return { kind: 'balance', ax, c: (ax === 'x' ? S.z : S.x) + (p - m) / 2 };
      }
      return null;
    }
    /* a narrow ledge along a wall, starting just ahead: onto it, face to the wall */
    function ledgeAhead(q) {
      if (S.cool > 0) return false;
      for (const n of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (Math.abs(q[0] * n[0] + q[1] * n[1]) > 0.5) continue;
        for (const off of [0, 0.25, -0.2]) {
          const x = S.x + q[0] * 0.5 + n[0] * off, z = S.z + q[1] * 0.5 + n[1] * off, w = W.ray(x + n[0] * 0.02, S.y + 0.9, z + n[1] * 0.02, -n[0], 0, -n[1], 0.7); if (!w || w.ny) continue;
          const wx = x + n[0] * (0.02 - w.t), wz = z + n[1] * (0.02 - w.t), at = d => W.ground(wx + n[0] * d, wz + n[1] * d, 0.02, S.y + 0.12).y - S.y;
          if (Math.abs(at(0.12)) > 0.1 || at(0.46) > -0.5 || W.block(wx + n[0] * 0.17, wz + n[1] * 0.17, 0.1, S.y + 0.2, S.y + 1.5)) continue;
          if (Math.abs(at(0.29)) < 0.1) { flatTo('ledge', n, [wx + n[0] * FLAT, wz + n[1] * FLAT], 0.5); return true; }      // (deep enough for the feet: back to the wall)
          if (S.stance === 'crouch') continue;
          go('sidle', { n, to: [wx + n[0] * 0.17, wz + n[1] * 0.17], from: [S.x, S.z] }); S.speed = 0; drop4(); say('Wall shimmy'); return true;
        }
      }
      return false;
    }
    /* ── sidling ── */
    /* the wall right behind, at the height of the hips and of the head: a post or a door is not one */
    /* crouching or standing, back to the wall; and whether there is room above to stand up in */
    const lowDown = () => S.stance === 'crouch';
    /* no room in front for the knees of somebody crouching (n: the way they face) */
    function tight(x, z, n) { const r = [-n[1], n[0]]; return [-0.13, 0.13].some(q => W.ray(x + r[0] * q, S.y + 0.4, z + r[1] * q, n[0], 0, n[1], 0.5)); }
    function flatRoom() { const r = [-Math.sin(S.yaw), Math.cos(S.yaw)]; return [-0.2, 0, 0.2].every(q => !W.block(S.x + r[0] * q, S.z + r[1] * q, 0.07, S.y + 1.12, S.y + 1.62 * size)); }
    function flatRay(x, z, n) { const low = lowDown(), no = b => b.m === 'door' && !(b.door && b.door.win) || b.m === 'pkpole' || b.m === 'pkrung' || b.x1 - b.x0 < 0.14 && b.z1 - b.z0 < 0.14, h = W.ray(x + n[0] * 0.05, S.y + (low ? 0.45 : 0.8), z + n[1] * 0.05, -n[0], 0, -n[1], 0.45, no), q = h && W.ray(x + n[0] * 0.05, S.y + (low ? 0.95 : 1.4), z + n[1] * 0.05, -n[0], 0, -n[1], 0.45, no); if (h && !h.ny && !(q && !q.ny && Math.abs(h.t - q.t) < 0.06) && W.doors.some(d => d.win && !d.low && Math.abs((x - d.mid[0]) * d.ds[0] + (z - d.mid[1]) * d.ds[1]) < d.W / 2 + 0.02 && Math.abs((x - d.mid[0]) * d.dn[0] + (z - d.mid[1]) * d.dn[1]) < 0.7 && S.y < d.y && S.y > d.y - 1.4)) return Object.assign(h, { t: h.t - 0.05 });      // (an open window at the back: the wall under it will do)
      return h && q && !h.ny && !q.ny && Math.abs(h.t - q.t) < 0.06 ? Object.assign(h, { t: h.t - 0.05 }) : null; }
    /* an opening too narrow to walk through at (x, z), going along r: { w (how wide), c (its middle, from x, z), u (across it) } */
    function narrowAt(x, z, r) {
      const u = [-r[1], r[0]], no = b => b.m === 'door' || b.m === 'pkpole' || b.m === 'pkrung' || b.y1 < S.y + 1.3 || b.x1 - b.x0 < 0.14 && b.z1 - b.z0 < 0.14; let w = 9, c = 0;
      for (const y of [0.45, 1.0, 1.45]) { const a = W.ray(x, S.y + y, z, u[0], 0, u[1], 0.55, no), b = W.ray(x, S.y + y, z, -u[0], 0, -u[1], 0.55, no); if (!a || !b) return null; if (a.t + b.t < w) { w = a.t + b.t; c = (a.t - b.t) / 2; } }
      return w >= 0.3 && w <= 0.52 ? { w, c, u } : null;
    }
    function gapAhead(q, only) {      // (only: whether there is one)
      if (S.cool > 0) return false; const m = Math.abs(q[0]) > Math.abs(q[1]) ? [Math.sign(q[0]), 0] : [0, Math.sign(q[1])]; if (q[0] * m[0] + q[1] * m[1] < 0.8) return false;
      const u = [-m[1], m[0]], l = 0.36 + S.speed * 0.05;
      for (const o of [0, 0.12, -0.12, 0.24, -0.24, 0.34, -0.34]) {
        const x = S.x + m[0] * l + u[0] * o, z = S.z + m[1] * l + u[1] * o; if (W.block(x, z, 0.02, S.y + 0.35, S.y + 1.5)) continue;
        const g = narrowAt(x, z, m); if (!g || !narrowAt(x + m[0] * 0.2 + u[0] * g.c, z + m[1] * 0.2 + u[1] * g.c, m) || Math.abs(W.ground(x, z, 0.05, S.y + 0.2).y - S.y) > 0.2) continue;
        if (only) return true; const cx = x + u[0] * g.c, cz = z + u[1] * g.c, s = wrap(Math.atan2(u[1], u[0]) - S.yaw) * wrap(Math.atan2(dir[1], dir[0]) - S.yaw) < 0 ? -1 : 1, n = [u[0] * s, u[1] * s], d = Math.min(FLAT, g.w / 2);      // (the back to one side of it, a little nearer than the middle)
        flatTo('gap', n, [cx + m[0] * 0.04 - n[0] * (g.w / 2 - d), cz + m[1] * 0.04 - n[1] * (g.w / 2 - d)], 0.42, d); D.way = m[0] * -n[1] + m[1] * n[0]; return true;
      }
      return false;
    }
    /* F by a wall: turn round, back to it */
    function toWall() {
      let b = null; for (const n of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const back of [0, 0.35]) { const h = flatRay(S.x - n[0] * back, S.z - n[1] * back, n); if (h && (!b || h.t + back < b.t)) { b = { t: h.t + back, n }; break; } if (h) break; }
      if (!b || !flatRay(S.x - b.n[0] * (b.t - 0.25), S.z - b.n[1] * (b.t - 0.25), b.n)) return false; const n = b.n, x = S.x - n[0] * (b.t - FLAT), z = S.z - n[1] * (b.t - FLAT); if (Math.abs(W.ground(x, z, 0.05, S.y + 0.2).y - S.y) > 0.2) return false;
      if (lowDown() && tight(x, z, n)) { if (W.room(x, z, 0.1, S.y + 1) + 1 < TALL.stand * size) return false; S.stance = 'stand'; } flatTo('wall', n, [x, z], 0.45); return true;
    }
    function flatTo(kind, n, to, T, d) {
      const yaw = Math.atan2(n[1], n[0]), h = to ? null : flatRay(S.x, S.z, n), t = to || (h ? [S.x - n[0] * (h.t - FLAT), S.z - n[1] * (h.t - FLAT)] : [S.x, S.z]); S.vx = S.vz = 0; S.speed = 0; emote = null; drop4(); if (S.mode !== 'flat') lowK = lowDown() ? 1 : 0; const al = dir[0] * -n[1] + dir[1] * n[0], l = Math.hypot(IN.x || 0, IN.y || 0), carry = kind === 'ledge' && S.mode === 'ground' && push > 0.3 && Math.abs(al) > 0.5 ? [IN.x / l, IN.y / l, Math.sign(al)] : null;
      go('flat', { carry, kind, n, d: d || FLAT, from: [S.x, S.z, S.yaw], to: t, T: T || 0.45, dy: wrap(yaw - S.yaw) }); say(lowDown() ? 'Crouched sidle' : 'Sidle');
    }
    /* on to the next side of the wall: m the way out from it, at p (mid: round the outside of the corner) */
    function corner(m, p, mid) {
      const h = flatRay(p[0], p[1], m); if (!h || h.t > FLAT + 0.1 || Math.abs(W.ground(p[0], p[1], 0.05, S.y + 0.2).y - S.y) > 0.2 || lowDown() && tight(p[0], p[1], m) || W.block(p[0], p[1], 0.08, S.y + 0.3, S.y + (lowDown() ? 1.15 : 1.5))) return false;
      const k = D.kind; go('flat', { carry: D.carry, kind: k, n: m, d: FLAT, from: [S.x, S.z, S.yaw], to: p, mid, corner: true, T: mid ? 0.95 : 0.6, dy: wrap(Math.atan2(m[1], m[0]) - S.yaw), way: D.way }); S.speed = 0; say('Round the corner'); return true;
    }
    /* the palms flat on the wall, the feet side by side, one step after the other. b: from the body to the wall */
    function flatLimbs(n, b, v, dt) {
      const c = Math.cos(S.yaw), s = Math.sin(S.yaw), rt = [-s, c], ld = [rt[0] * v * 0.2, 0, rt[1] * v * 0.2], at = (w, y, o) => [S.x + rt[0] * w * K + b[0] * o, y, S.z + rt[1] * w * K + b[1] * o], q = 1 - 9 * K / Math.max(0.06, Math.hypot(b[0], b[1])); lowK += clamp((lowDown() ? 1 : 0) - lowK, -dt * 3.2, dt * 3.2); const e = smooth(lowK), hw = mix(86, 80, e), hy = mix(196, 104, e), fw = mix(19, 20, e), fs = Math.abs(v) < 0.1 && lowK > 0 ? 0.03 : 0.12, ff = 0.2 - e * (0.2 + (D.kind === 'ledge' ? 0.095 : 0.2) / Math.max(0.06, Math.hypot(b[0], b[1])));      // (crouching: the feet out from the wall, in front of the hips)
      follow('hR', at(hw, S.y + hy * K, q), 0.14, 0.2, ld, 0.02); follow('hL', at(-hw, S.y + hy * K, q), 0.14, 0.2, ld, 0.02); follow('fR', at(fw, S.y + 20 * K, ff), fs, 0.2, ld, 0.05); follow('fL', at(-fw, S.y + 20 * K, ff), fs, 0.2, ld, 0.05); limbStep(dt);
    }
    /* down from the edge stood on, to hang from it */
    function lower(want) {
      const f = want || (push > 0.3 ? dir : fwd()); let best = null, bd = 0.62;
      for (const e of W.edges) { if (Math.abs(e.y - S.y) > 0.12) continue; const n = eN(e), s = eS(e, S.x, S.z); if (s < e.a + 0.05 || s > e.b - 0.05) continue; const d = (e.c - (e.ax === 'x' ? S.z : S.x)) * e.n, k = n[0] * f[0] + n[1] * f[1]; if (d < -0.3 || d > bd || k < 0.5) continue; const h = hangAt(e, clamp(s, e.a + 0.14, e.b - 0.14)); if (!hangFree(h, e) || h.y < W.ground(h.x, h.z, 0.1, S.y - 0.6).y - 0.35) continue; bd = d; best = { e, s: clamp(s, e.a + 0.14, e.b - 0.14), h }; }
      if (!best) return false;
      const { e, s, h } = best, dy = wrap(h.yaw - S.yaw), rs = Math.sign(-Math.sin(h.yaw) * eT(e)[0] + Math.cos(h.yaw) * eT(e)[1]) || 1, w = handSpots(e, s, rs), tt = 0.34 * Math.abs(dy) / Math.PI;
      S.vx = S.vy = S.vz = 0; S.speed = 0; S.low = null; S.stance = 'stand'; drop4(); emote = null; plant('hR', w.hR); plant('hL', w.hL);
      go('letdown', { e, s, h, rs, u: 1, u0: 0, tt, T: tt + 1.3, yaw0: S.yaw, dy, yaw: h.yaw, a: [h.x, h.y, h.z], top: { x: S.x, y: S.y, z: S.z, stance: 'stand' } }); say('Lower to hang'); return true;
    }
    /* ── stairs, doors, ladders ── */
    function onStairs(g, f) { if (g.b && g.b.m === 'stair') return true; if (push < 0.1) return false; const q = W.ground(S.x + f[0] * 0.26, S.z + f[1] * 0.26, 0.03, S.y + STEP); return !!(q.b && q.b.m === 'stair' && Math.abs(q.y - S.y) < STEP); }
    /* the feet on the treads: each one stands in the middle of a tread, and goes on past the other one, two by two at a run */
    function treads(dt, f) {
      const v = S.speed, still = v < 0.12, two = v > 1.1, lead = still ? 0.02 : two ? 0.3 : 0.17;
      ['R', 'L'].forEach(k => {
        const sd = k === 'R' ? 1 : -1, px = S.x + f[0] * lead - f[1] * sd * 0.085, pz = S.z + f[1] * lead + f[0] * sd * 0.085, g = W.ground(px, pz, 0.015, S.y + 0.62); let x = px, z = pz;
        if (g.b && g.b.m === 'stair') { const b = g.b; if (b.x1 - b.x0 < 0.35) x = (b.x0 + b.x1) / 2; if (b.z1 - b.z0 < 0.35) z = (b.z0 + b.z1) / 2; } follow('f' + k, [x, Math.max(g.y, S.y - 0.6) + 20 * K, z], still ? 0.16 : two ? 0.72 : 0.36, clamp((two ? 0.3 : 0.17) / Math.max(v, 0.4), 0.14, 0.34), null, 0.17);
      });
      limbStep(dt);
    }
    const doorGap = d => Math.abs(S.y - (d.fy == null ? d.y : d.fy)) < 0.6;
    /* the door near enough to put a hand to, in front of us: { d, n (the side we are on: 1 the side it opens to), s (how far along the opening), c (from its line) } */
    function doorNear() {
      const f = fwd(); let best = null, bd = 1.35; for (const d of W.doors) { if (d.rev || !doorGap(d)) continue; const A = W.doorAt(d, d.a), rx = S.x - d.mid[0], rz = S.z - d.mid[1], lx = A.o[0] + A.u[0] * d.W * 0.7 - S.x, lz = A.o[1] + A.u[1] * d.W * 0.7 - S.z, l = Math.hypot(lx, lz), q = Math.min(l, Math.hypot(rx, rz)); if (q > bd || l > 0.35 && (lx * f[0] + lz * f[1]) / l < 0.1 && (-rx * f[0] - rz * f[1]) < 0.1) continue; bd = q; best = { d, c: rx * d.dn[0] + rz * d.dn[1], s: rx * d.ds[0] + rz * d.ds[1] }; }
      return best;
    }
    function useDoor(q, to) {
      const d = q.d, side = q.c >= 0 ? 1 : -1, P = (s, c) => [d.O0[0] + d.ds[0] * s + d.dn[0] * c, d.O0[1] + d.ds[1] * s + d.dn[1] * c], a = { d, to };
      if (to) { a.at = P(d.W * 0.74, side * 0.44); if (side > 0) a.back = P(d.W + 0.02, 0.86); }
      S.speed = Math.min(S.speed, 1.2); emote = null; go('door', a); return true;
    }
    function doorAhead(f) {
      if (IN.eject || IN.door) { const q = doorNear(); if (q) return useDoor(q, q.d.to > 0.5 ? 0 : 1); }
      if (push < 0.3 || S.cool > 0) return false;
      for (const d of W.doors) {
        if (!doorGap(d) || d.win && !d.low) continue; const rx = S.x - d.mid[0], rz = S.z - d.mid[1];
        if (d.rev) { const l = Math.hypot(rx, rz); if (l < 0.86 && l > 0.3 && -(rx * f[0] + rz * f[1]) / l > 0.7) { const a = Math.atan2(rz, rx), w1 = d.a + wrap4(a + Math.PI / 4 - d.a); go('revolve', { d, a, r: l, u: 0, w0: d.a, w1 }); d.v = 0; say('Revolving door'); return true; } continue; }
        if (d.a > 0.12 || d.to > 0.5) continue; const c = rx * d.dn[0] + rz * d.dn[1], s = rx * d.ds[0] + rz * d.ds[1], into = -(f[0] * d.dn[0] + f[1] * d.dn[1]) * Math.sign(c); if (Math.abs(s) > d.W / 2 - 0.02 || into < 0.6) continue;
        if (!d.win && S.speed > 3 && c < 0 && Math.abs(c) < 0.5 + S.speed * 0.1) { d.to = 1; d.rate = 7; d.v = 5; say('Burst through'); continue; }      // (away from us, at a run)
        if (Math.abs(c) < 0.52 + (S.speed > 3 ? 0.35 : 0)) return useDoor({ d, c, s }, 1);
      }
      return false;
    }
    /* going through a doorway a little to one side: nudged towards its middle, not caught on the frame */
    function doorway(f, dt) {
      for (const d of W.doors) { if (d.rev || d.a < 0.5 || d.win && !d.low || !doorGap(d)) continue; const rx = S.x - d.mid[0], rz = S.z - d.mid[1], c = rx * d.dn[0] + rz * d.dn[1], s = rx * d.ds[0] + rz * d.ds[1], over = Math.abs(s) - (d.W / 2 - 0.23); if (Math.abs(c) > 0.7 || over < 0 || Math.abs(s) > d.W / 2 + 0.2 || Math.abs(c) > 0.1 && -(f[0] * d.dn[0] + f[1] * d.dn[1]) * Math.sign(c) < 0.6) continue; const m = -Math.sign(s) * Math.min(over, 1.5 * dt); shift(d.ds[0] * m, d.ds[1] * m, TALL.stand * size); return; }
    }
    /* ── through a window that stands open ── */
    /* the one ahead, near enough to go through it now: with Space, or at a run */
    function windowAhead(f) {
      if (!IN.jump && !(S.run && S.speed > 3 && push > 0.3)) return null;
      for (const d of W.doors) {
        if (!d.win || d.low || d.a < 0.8 || !doorGap(d)) continue; const rx = S.x - d.mid[0], rz = S.z - d.mid[1], c = rx * d.dn[0] + rz * d.dn[1], s = rx * d.ds[0] + rz * d.ds[1];
        if (-(f[0] * d.dn[0] + f[1] * d.dn[1]) * Math.sign(c) < 0.7 || Math.abs(s) > d.W / 2 || Math.abs(c) > (S.speed > 3 ? 0.5 + S.speed * 0.1 : 0.85)) continue; return d;
      }
      return null;
    }
    /* over the sill: the hips up, the knees drawn in, the head down; at a run on out into the air, otherwise down on the other side if there is a floor */
    function windowThrough(d, fast) {
      const rx = S.x - d.mid[0], rz = S.z - d.mid[1], c = rx * d.dn[0] + rz * d.dn[1], sd = c >= 0 ? 1 : -1, n = [-d.dn[0] * sd, -d.dn[1] * sd], most = Math.max(0, d.W / 2 - 0.34), s = clamp(rx * d.ds[0] + rz * d.ds[1], -most, most), L = [d.mid[0] + d.ds[0] * s, d.mid[1] + d.ds[1] * s], at = q => [L[0] + n[0] * q, L[1] + n[1] * q];
      const b = at(0.5), gy = W.ground(b[0], b[1], 0.14, d.y + 0.1).y; if (d.a < 0.8 || W.block(b[0], b[1], 0.15, d.y + 0.05, d.y + 0.9)) return false;
      const v = fast ? clamp(S.speed, 3.4, 5.4) : 1.5, floor = !fast && d.y - gy < 1.35 && !W.block(b[0], b[1], 0.15, gy + STEP, gy + TALL.stand * size), hang = S.mode === 'hang', c0 = -Math.max(0.36, Math.abs(c)), T1 = fast ? Math.max(0.24, (-c0 - 0.34) / v) : hang ? 0.75 : 0.5;
      drop4(); if (!fast) { const h = q => [L[0] + d.ds[0] * q, d.y + 0.02, L[1] + d.ds[1] * q], r = -Math.sign(n[1] * d.ds[0] - n[0] * d.ds[1]) || 1; plant('hR', h(0.24 * r)); plant('hL', h(-0.24 * r)); }
      const out = d.room ? sd < 0 : null; S.vx = S.vy = S.vz = 0; S.speed = v; S.low = null; S.stance = 'stand'; emote = null;
      go('thru', { d, n, L, c0, a: [S.x, S.y, S.z, S.yaw], v, fast, gy, floor, T1, T2: fast ? 0.7 / v : 0.55, T3: 0.42, c: c0, yaw: Math.atan2(n[1], n[0]) }); say(fast ? out === false ? 'Jump in through the window' : 'Jump out of the window' : out === false ? 'Climb in through the window' : 'Climb out of the window'); return true;
    }
    /* the window whose sill is this edge */
    function sillOf(e, s) { return W.doors.find(d => d.win && !d.low && Math.abs(d.y - e.y) < 0.05 && (e.ax === 'x') === !!d.ds[0] && Math.abs((e.ax === 'x' ? d.O0[1] : d.O0[0]) - e.c) < 0.13 && Math.abs(s - (e.ax === 'x' ? d.mid[0] : d.mid[1])) < d.W / 2 + 0.05); }
    const wrap4 = a => { const q = Math.PI / 2; a = ((a % q) + q) % q; return a > q / 2 ? a - q : a; };
    /* doors on the move: whoever is in the way of the leaf is moved out of it */
    function doorsMove(dt) {
      for (const d of W.doors) {
        const was = d.a; W.doorStep(d, dt); if (d.rev || d.a === was || Math.abs(S.y - d.y) > 1.6) continue;
        const A = W.doorAt(d, d.a), rx = S.x - A.o[0], rz = S.z - A.o[1], t = rx * A.u[0] + rz * A.u[1], n = rx * A.w[0] + rz * A.w[1]; if (t < -0.1 || t > d.W + 0.2 || Math.abs(n) > 0.25) continue;
        const B = W.doorAt(d, clamp(d.a + Math.sign(d.a - was) * 0.02, 0, 1)), sg = Math.sign(A.w[0] * B.u[0] + A.w[1] * B.u[1]) || 1, out = d.W + 0.2 - t, side = n * sg > -0.08 ? sg : -sg, by = 0.25 - n * side, x0 = S.x, z0 = S.z;
        if (out < by && t > d.W * 0.5) shift(A.u[0] * Math.min(out, 4 * dt), A.u[1] * Math.min(out, 4 * dt), TALL.stand * size); else shift(A.w[0] * side * Math.min(by, 5 * dt), A.w[1] * side * Math.min(by, 5 * dt), TALL.stand * size);
        if (Math.hypot(S.x - x0, S.z - z0) < 1e-4 && Math.abs(n) < 0.16) { d.a = was; d.v = 0; }      // (nowhere to go: the door waits)
      }
    }
    /* at the top of a ladder, and going its way: round, and down onto it */
    function ladderDown(f, any) {
      if (S.cool > 0) return false;
      for (const l of W.ladders) {
        const x = l.ax === 'x' ? l.u : l.c, z = l.ax === 'x' ? l.c : l.u, dx = x - S.x, dz = z - S.z, sg = Math.sign(l.ax === 'x' ? dz : dx) || 1, n = l.ax === 'x' ? [0, sg] : [sg, 0], d = dx * n[0] + dz * n[1], side = l.ax === 'x' ? dx : dz;
        if (d > (any ? 0.8 : 0.42) || d < 0.05 || Math.abs(side) > 0.4 || n[0] * f[0] + n[1] * f[1] < (any ? 0.2 : 0.7) || S.y > l.top + 0.5 || S.y < l.top - 1.1 || S.y - l.y0 < 1) continue;
        const pc = l.c + sg * 44 * K, bx = l.ax === 'x' ? l.u : pc, bz = l.ax === 'x' ? pc : l.u, y = Math.min(S.y - 0.95, l.top + 0.15 - REACH * 0.62 * size); if (W.ground(bx, bz, 0.12, S.y - 0.3).y > y || W.block(bx, bz, 0.12, y + 0.3, S.y + 1.2, l.skip)) continue;
        S.vx = S.vy = S.vz = 0; S.speed = 0; drop4(); const at = (o2, py) => l.ax === 'x' ? [l.u + o2, py, l.c] : [l.c, py, l.u + o2], rr = (l.ax === 'x' ? n[1] : -n[0]), hy = Math.min(l.top - 0.02, S.y + 0.5);
        const c = { ladder: true, n, r: [n[1], -n[0]], ax: l.ax, c: l.c, px: pc, u0: l.u, u1: l.u, top: l.top + 0.15, in: 0, skip: l.skip }; go('mount', { u: 0, a: [S.x, S.y, S.z, S.yaw], b: [bx, y, bz], yaw: Math.atan2(-n[1], -n[0]), c, n }); plant('hR', at(rr * 0.2, hy)); plant('hL', at(-rr * 0.2, hy)); say('Down the ladder'); return true;
      }
      return false;
    }
    function holdFace(max) {      // a climbing wall or a ladder ahead
      if (S.cool > 0) return false; const f = fwd();
      for (const y of [0.9, 1.4, 0.5]) {
        const h = W.ray(S.x, S.y + y, S.z, f[0], 0, f[1], max + 0.1, b => b.m !== 'pkpanel' && b.m !== 'pkrung' && b.m !== 'pkdark'); if (!h || h.ny) continue; const b = h.b, n = [h.nx, h.nz]; if (-(n[0] * f[0] + n[1] * f[1]) < 0.6) continue;
        const ax = n[0] ? 'z' : 'x';
        if (b.m === 'pkpanel') {
          if ((ax === 'x' ? b.x1 - b.x0 : b.z1 - b.z0) < 1) continue;
          const c = ax === 'x' ? (n[1] > 0 ? b.z1 : b.z0) : (n[0] > 0 ? b.x1 : b.x0); drop4(); S.vx = S.vy = S.vz = 0;
          go('climb', { n, r: [n[1], -n[0]], ax, c, px: c + (n[0] || n[1]) * 46 * K, u0: (ax === 'x' ? b.x0 : b.z0) + 0.25, u1: (ax === 'x' ? b.x1 : b.z1) - 0.25, top: b.y1, in: 0, skip: new Set([b]) }); say('Climbing wall'); return true;
        }
        // a ladder: its rungs over one another
        const rs = []; W.near(b.x0 - 0.1, b.x1 + 0.1, b.z0 - 0.1, b.z1 + 0.1, q => { if (q.m === 'pkrung') rs.push(q); }); if (rs.length < 3 || S.mode === 'ground' && Math.max(...rs.map(q => q.y1)) < S.y + 1.1) continue; const r0 = rs[0], ax2 = r0.x1 - r0.x0 > r0.z1 - r0.z0 ? 'x' : 'z'; if (ax2 !== ax) continue;
        const u = ax === 'x' ? (r0.x0 + r0.x1) / 2 : (r0.z0 + r0.z1) / 2, c = ax === 'x' ? (r0.z0 + r0.z1) / 2 : (r0.x0 + r0.x1) / 2, sk = new Set(rs); W.near(b.x0 - 0.7, b.x1 + 0.7, b.z0 - 0.3, b.z1 + 0.3, q => { if (q.m === 'pkdark') sk.add(q); }); drop4(); S.vx = S.vy = S.vz = 0;
        go('climb', { ladder: true, n, r: [n[1], -n[0]], ax, c, px: c + (n[0] || n[1]) * 44 * K, u0: u, u1: u, top: Math.max(...rs.map(q => q.y1)) + 0.15, in: 0, skip: sk }); say('Ladder'); return true;
      }
      return false;
    }
    function holdPole(max) {
      if (S.cool > 0) return false; const f = fwd(); let p = null; W.near(S.x - 0.6, S.x + 0.6, S.z - 0.6, S.z + 0.6, b => { if (b.m === 'pkpole' && b.y1 > S.y + 1.3) p = b; }); if (!p) return false;
      const x = (p.x0 + p.x1) / 2, z = (p.z0 + p.z1) / 2, dx = x - S.x, dz = z - S.z, d = Math.hypot(dx, dz); if (d > max || (dx * f[0] + dz * f[1]) < d * 0.5) return false;
      drop4(); S.vx = S.vy = S.vz = 0; go('pole', { x, z, a: Math.atan2(-dz, -dx), top: p.y1, in: 0, vy: 0 }); say('Pole climb'); return true;
    }

    const HOLD = { barswing: 1, hang: 1, reach: 1, climb: 1, sidle: 1, flat: 1, under: 1, wallrope: 1 };
    /* ═══ one step ═══ */
    function step(dt, input) {
      W.foot.y = S.y; IN = input || {}; S.t += dt; S.clock += dt; if (S.cool > 0) S.cool -= dt; S.run = !!IN.run;
      const l = Math.hypot(IN.x || 0, IN.y || 0); push = Math.min(1, l); if (l > 0.05) { const held = HOLD[S.mode] && !(S.mode === 'flat' && D.kind === 'gap'), hy = held ? (S.mode === 'under' ? Math.atan2(D.way[1], D.way[0]) : D.h ? D.h.yaw : D.q && D.q.h ? D.q.h.yaw : D.n ? Math.atan2(-D.n[1], -D.n[0]) : S.yaw) : 0, flip = held && Math.cos((IN.cam || 0) - hy) < -0.35 ? -1 : 1;      // (seen from in front: left and right the other way round)
        const cam = held ? hy : IN.cam || 0, c = Math.cos(cam), s = Math.sin(cam), x = IN.x / l * flip, y = IN.y / l; dir = [c * y - s * x, s * y + c * x];
        // (walked onto a ledge: the key still held from before goes on along it, until another one is pressed)
        if (S.mode === 'flat' && D.carry) { if ((IN.x * D.carry[0] + IN.y * D.carry[1]) / l > 0.92) dir = [-D.n[1] * D.carry[2], D.n[0] * D.carry[2]]; else D.carry = null; }
      } else { dir = [0, 0]; if (S.mode === 'flat') D.carry = null; }
      if (IN.emote) emote = emote === IN.emote ? null : IN.emote;
      if (S.mode !== 'ground') S.stair = false; M[S.mode](dt); if (flip) { flip.t += dt; const u = Math.min(1, flip.t / flip.T); flip.a = flip.from * (1 - (u * 0.75 + smooth(u) * 0.25)); if (u >= 1 || S.mode !== 'air' && S.mode !== 'fly') flip = null; } momentum(dt); doorsMove(dt); for (const r of W.ropes) if (!(r.held && r.wall) && (r.held || r.vx || r.vz || r.tx || r.tz)) W.ropeStep(r, dt);
      fk = Math.min(1, fk + dt / ft);
    }

    /* ═══ how they look now ═══ */
    function figure() {
      /* hands and feet to where they are held; wz: a wall ahead, how far (px): elbows and knees stay out of it */
      const P = { rig: null }, m = S.mode, hold = (r, ks, F, knee, wz) => { ks.forEach(k => {
        const lb = limbs[k]; if (!lb) return; const q = local(lb.p, r.y, r.z), sd = k[1] === 'R' ? 1 : -1;
        if (k[0] === 'h') { let w = F && F.elbow && F.elbow(sd); if (wz != null) w = bendClear(unroll([sd * build(look).sh, 98, 0], -(r.pitch + r.torso + 0.875 * r.curl) * RAD), q, 58, 52, w, sd, wz, ELBOW * look.w); handTo(r, look, k[1], q, w); }
        else { let w = knee ? knee(sd) : [sd * 0.25, 0.2, 1]; if (wz != null) w = bendClear([sd * build(look).hx, 0, 0], q, 86, 82, w, sd, wz, KNEE * look.w); footTo(r, look, k[1], q, F && F.foot || [0, 0, 1], w); }
      }); };
      /* a leg as the clip has it, kept in front of a wall (wz ahead, up to top px over the hips) */
      const legOut = (r, k, wz, top) => {
        const sd = k === 'R' ? 1 : -1, f = r['hipFlex' + k] * RAD, ab = Math.sin(r['hipAbd' + k] * RAD) * sd, g = f - r['knee' + k] * RAD, tip = -r.pitch * RAD, M = unroll([sd * build(look).hx + ab * 86, -86 * Math.cos(f), 86 * Math.sin(f)], tip), E = unroll([sd * build(look).hx + ab * 168, -86 * Math.cos(f) - 82 * Math.cos(g), 86 * Math.sin(f) + 82 * Math.sin(g)], tip);
        const low = smooth((top - Math.min(M[1], E[1])) / 26); if (low <= 0 || Math.max(M[2] + KNEE * look.w, E[2] + 24) <= wz) return; const T = [E[0], E[1], E[1] < top - 4 ? Math.min(E[2], wz - 24) : E[2]];
        footTo(r, look, k, T, [0, 0.7, 0.7], bendClear([sd * build(look).hx, 0, 0], T, 86, 82, [sd * 0.3, 0.2, 1], sd, wz, KNEE * look.w), low);
      };
      /* the legs from one picture to the next: no faster than legs turn (a knee that finds room on the other side goes round to it) */
      const legsEase = (r, most) => {
        const p = D.lg, dt = p ? clamp(S.t - p.t, 0, 0.1) : 0, n = { t: S.t }; for (const k of ['R', 'L']) for (const a of LEG) { const id = a + k; let v = r[id]; if (p) { let d = v - p[id]; if (a === 'legRot') d = wrap(d * RAD) / RAD; v = p[id] + clamp(d, -most * dt, most * dt); } n[id] = v; r[id] = v; } D.lg = n;
      };
      if (flip && (m === 'air' || m === 'fly')) {      // turning over in the air: tucked in the middle of it, opening out to land
        const u = flip.t / flip.T, k = flip.on ? smooth(u / 0.3) * (1 - smooth((u - 0.68) / 0.3)) : 0, r = mixRig(clip('fall', 0.3), pose({ y: 187, torso: 34, curl: 22, neck: -4, aR: [62, 14, 0, 60], aL: [62, 14, 0, 60], lR: [104, 6, 0, 112, 20], lL: [104, 6, 0, 112, 20] }), k); r.y = 187; r.pitch = -flip.a / RAD; return [{ rig: r }, 'flip', 0.12];
      }
      switch (m) {
        case 'ground': if (S.stair && limbs.fR && limbs.fL && crowd) {
          const v = S.speed, r = crowd.sample(look, { stride: clamp(v / 1.6, 0, 1), phase: S.phase }); if (r) {
            const crouch = pass() === 'crouch', F = { R: local(limbs.fR.p, 0, 0), L: local(limbs.fL.p, 0, 0) }; let y = crouch ? 130 : 186;
            const go2 = {}; ['R', 'L'].forEach(k => { const q = F[k], b = limbs['f' + k].t < 1 ? 0.35 : clamp(-q[2] / 45, 0, 1) * (v > 0.12 ? 1 : 0); q[1] += b * 15; go2[k] = b; if (limbs['f' + k].t >= 1) y = Math.min(y, q[1] + Math.sqrt(Math.max(2500, 166 * 166 - q[2] * q[2]))); });
            S.hip = S.hip == null ? y : S.hip + clamp(y - S.hip, -3, 3); r.y = Math.max(crouch ? 100 : 146, S.hip); r.z = 0; r.x = 0; r.pitch = 0; r.torso = 9 + v * 5 + (crouch ? 30 : 0); r.neck = -8 - (crouch ? 14 : 0);
            ['R', 'L'].forEach(k => footTo(r, look, k, [F[k][0], F[k][1] - r.y, F[k][2]], [0, -0.75 * go2[k], 1], [k === 'R' ? 0.12 : -0.12, 0.3, 1])); return [{ rig: r }, 'stairs', 0.2];
          } }
          Object.assign(P, gaitP(), { phase: S.phase }); if (emote && S.speed < 0.2 && pass() === 'stand') { P.pose = emote; P.t = S.clock; } return [P, 'g' + pass() + (emote && P.pose === emote ? emote : ''), 0.26];
        case 'door': {
          const P2 = { stride: clamp(S.speed / WALK, 0, 1), phase: S.phase }, r = crowd && crowd.sample(look, P2); if (!r || !D.h) return [P2, 'door', 0.16];
          const q = local(D.h, r.y, r.z), T = D.back ? 0.72 : 0.62, far = Math.hypot(q[0], q[1] - 98, q[2]), w = smooth(S.t / 0.22) * (1 - smooth((S.t - T + 0.16) / 0.16)) * (1 - smooth((far - 126) / 40)); r.torso += 5 * w; if (w > 0) handTo(r, look, q[0] < -10 ? 'L' : 'R', local(D.h, r.y, r.z), [q[0] < -10 ? -0.7 : 0.7, -0.7, -0.2], w); return [{ rig: r }, 'door', 0.16];
        }
        case 'thru': {
          const k = D.k || 0, r = mixRig(pose({ y: 187, torso: 14, neck: -8, aR: [40, 12, 0, 50], aL: [D.fast ? 20 : 40, 12, 0, 50], lR: D.fast && S.t < D.T1 ? [58, 4, 0, 70, 10] : [6, 2, 0, 12, 0], lL: [D.fast && S.t < D.T1 ? -18 : 4, 2, 0, 14, 10] }), pose({ y: 187, torso: 42, curl: 26, neck: 4, aR: [74, 14, 0, 70], aL: [74, 14, 0, 70], lR: [120, 5, 0, 134, 0], lL: [114, 5, 0, 130, 0] }), k);
          if (!D.fast) { const w = smooth(S.t / 0.16) * (1 - smooth((D.c - 0.02) / 0.2)); if (w > 0) ['R', 'L'].forEach(q => { const l = limbs['h' + q]; if (l) handTo(r, look, q, local(l.p, r.y, r.z), [q === 'R' ? 0.9 : -0.9, 0.3, -0.4], w); }); }
          return [{ rig: r }, 'thru', 0.18];
        }
        case 'revolve': return [{ stride: clamp(S.speed / WALK, 0, 1), phase: S.phase }, 'gstand', 0.2];
        case 'mount': {
          const r = clip('climbUp', 1 - D.u * 0.86); r.y = mix(187 * 0.9, 176, D.u); const w = smooth((D.u - 0.25) / 0.3); if (w > 0) ['hR', 'hL'].forEach(k => { const l = limbs[k]; if (l) handTo(r, look, k[1], local(l.p, r.y, r.z), [k[1] === 'R' ? 1 : -1, 0.1, -0.4], w); }); return [{ rig: r }, 'mount', 0.22];
        }
        case 'air': {
          if (D.tic) { const r = clip('ticTac', S.t / 0.5); return [{ rig: r }, 'tic', 0.08]; }
          if (D.ej) { const r = clip('backEject', S.t / 0.6); return [{ rig: r }, 'eject', 0.1]; }
          if (D.up) return [{ rig: mixRig(clip('wallUp', 1), clip('fall', S.clock / 0.8), smooth(S.t / 0.35)) }, 'wup', 0.12];
          const T = D.v0 ? 2 * D.v0 / G : 0.5; if (D.fall || S.t > T * 1.05) return [{ rig: clip('fall', S.clock / 0.8) }, 'fall', 0.3];
          return [{ pose: 'jump', leap: D.leap, air: clamp(S.t / T, 0, 1), phase: S.phase }, 'jump', 0.14];
        }
        case 'vault': {
          const u = clamp(S.t / D.T, 0, 1), r = vaultRig(D, u); {      // (how far ahead its near and far sides are, for a leg out to one side as well, whichever way the body faces it)
            const F = [Math.cos(S.yaw), Math.sin(S.yaw)], cw = Math.max(0.35, -(F[0] * D.n[0] + F[1] * D.n[1])), sw = -(-F[1] * D.n[0] + F[0] * D.n[1]), gw = -(D.g[0] * D.n[0] + D.g[1] * D.n[1]), z = (q, x) => (q * D.len * gw - sw * x) / cw / K;
            for (const k of ['R', 'L']) { const sd = (k === 'R' ? 1 : -1) * size, a = z(D.d0 - u, 0.06 * sd), b = z(D.d0 - u, 0.36 * sd), c = z(D.d1 - u, 0.06 * sd), d = z(D.d1 - u, 0.36 * sd); legOver(r, look, k, Math.min(a, b), Math.max(c, d), (D.top - S.y) / K); } }
          const w = smooth((u - 0.02) / 0.14) * (1 - smooth((u - (D.d1 * 0.86)) / 0.12)), n = [D.g[0], D.g[1]], put = sd => { const q = [D.hand[0] - n[1] * sd * 0.17 * size, D.hand[1] + 0.02, D.hand[2] + n[0] * sd * 0.17 * size]; return local(q, r.y, r.z); };
          if (w > 0) { handTo(r, look, 'R', put(1), [1, -0.2, -0.3], w); if (D.id === 'kongVault') handTo(r, look, 'L', put(-1), [-1, -0.2, -0.3], w); }
          return [{ rig: r }, 'vault', D.r0 ? 0.03 : 0.12];
        }
        case 'letdown': case 'mantle': {
          const r = clip('climbUp', D.u), e = D.e.y, lv = (e - S.y) / K, want = lv + r.y, fin = D.top.stance === 'stand' ? 187 : D.top.stance === 'crouch' ? 100 : 60;
          r.y = mix(want, fin * 0.9, smooth((D.u - 0.72) / 0.28)); const w = 1 - smooth((D.u - 0.66) / 0.16);
          if (w > 0) ['hR', 'hL'].forEach(k => { const l = limbs[k]; if (l) handTo(r, look, k[1], local(l.p, r.y, r.z), [k[1] === 'R' ? 1 : -1, 0.2 + D.u, -0.5], w); });
          if (!D.e.bar) { const q = eP(D.e, D.s), wz = local(q, r.y, r.z)[2], top = (D.e.y - S.y) / K - r.y; if (wz > 20) { legOut(r, 'R', wz, top); legOut(r, 'L', wz, top); } const T2 = (D.e.y - S.y) / K, on = smooth((r.y - T2 + 10) / 45); if (on > 0) for (const k of ['R', 'L']) legOver(r, look, k, wz + r.z, wz + r.z + 900, T2, 20, on); legsEase(r, 900);  }
          return [{ rig: r }, m, m === 'letdown' ? 0.26 : D.wet ? 0.24 : 0.14];
        }
        case 'hang': case 'reach': {
          const h = m === 'hang' ? D.h : D.q.h, was = m === 'reach' ? D.h0 : null, br = h.braced, k = m === 'reach' ? smooth(S.t / D.T) : 1;
          const e = m === 'hang' ? D.e : D.q.e, r = pose({ y: 187, torso: br ? 4 : 0, neck: br ? -16 : -12, pitch: br ? -5 : sway * 1.0, lR: [6, 4, 0, 12, 34], lL: [-2, 4, 0, 16, 34] });
          if (!br) { const s2 = clamp(sway, -30, 30), kk = e.bar ? 0.34 : 0.12; r.z = s2 * 1.4; r.lean = 0; r.hipFlexR += clamp(-s2, -12, 30) * 0.8 + 6; r.hipFlexL += clamp(-s2, -12, 30) * 0.6; r.kneeR += 8 + Math.abs(s2) * kk; r.kneeL += 14; }
          if (D.sp) r.x = clamp(D.sp * (D.rs || 1) * 5, -5, 5);
          hold(r, ['hR', 'hL'], { elbow: sd => br ? [sd * 0.75, -0.8, -0.35] : [sd * 0.6, -0.2, -0.7] }, null, br ? OUT : null);
          if (br) hold(r, ['fR', 'fL'], { foot: [0, 0.8, 0.6] }, sd => [sd * 0.45, 0.4, 0.9], OUT);
          return [{ rig: r }, 'hang' + (br ? 'b' : 'f'), 0.18];
        }
        case 'fly': { const u = S.t / D.T, r = clip(D.clipId, D.clipId === 'fall' ? S.clock / 0.8 : u), w = smooth((u - 0.68) / 0.3); r.y = mix(r.y, 187, w); if (w > 0) { const q = D.q, t = eT(q.e), rs = Math.sign(-Math.sin(q.h.yaw) * t[0] + Math.cos(q.h.yaw) * t[1]) || 1, hs = handSpots(q.e, q.s, rs); ['hR', 'hL'].forEach(k => handTo(r, look, k[1], local(hs[k], r.y, r.z), [k[1] === 'R' ? 0.7 : -0.7, -0.6, -0.4], w)); if (q.h.feet) ['fR', 'fL'].forEach(k => { if (q.h.feet[k]) footTo(r, look, k[1], local(q.h.feet[k], r.y, r.z), [0, 0.35, 1], null, w); }); } return [{ rig: r }, 'fly', 0.1]; }
        case 'wallup': { const r = clip('wallUp', S.t / D.T); return [{ rig: r }, 'wallup', 0.1]; }
        case 'wallrun': { const P2 = { stride: 1.75, run: true, phase: S.phase, bank: D.sd * 0.42 * smooth(S.t / 0.18), bankY: 40 }; return [P2, 'wallrun', 0.14]; }
        case 'climb': { const r = pose({ y: 176, torso: 5, neck: -20, pitch: -3 }); hold(r, L4, { elbow: sd => [sd * 0.9, -0.7, -0.3], foot: D.ladder ? [0, 0.1, 1] : [0, 0.8, 0.6] }, sd => [sd * 1.0, 0.4, 0.7], D.ladder ? null : Math.abs((D.ax === 'x' ? S.z : S.x) - D.c) / K); return [{ rig: r }, 'climb', 0.18]; }
        case 'pole': { const r = pose({ y: 176, torso: 10, neck: -14, pitch: 4 }); hold(r, L4, { elbow: sd => [sd * 1, -0.5, 0.1], foot: [0, -0.3, 1] }, sd => [sd * 1.5, 0.3, 0.8]); return [{ rig: r }, 'pole', 0.18]; }
        case 'rope': {
          const r0 = D.r, f = fwd(), a = r0.tx * f[0] + r0.tz * f[1], c = D.c || 0, pb = smooth(D.pb || 0), inn = Math.max(0, c), out = Math.max(0, -c), r = pose({ y: 187, pitch: clamp(-a / RAD * 0.95, -100, 100) - 7 * c, torso: 6 + 22 * inn - 12 * out, neck: -10 - 10 * inn + clamp(a / RAD * 0.4, -22, 22), lR: [mix(34, 16 + 58 * inn - 34 * out, pb), 6, 0, mix(52, 14 + 14 * inn + 40 * out, pb), 24], lL: [mix(26, 8 + 58 * inn - 30 * out, pb), 6, 0, mix(46, 18 + 14 * inn + 34 * out, pb), 24] });
          hold(r, ['hR', 'hL'], { elbow: sd => [sd * 0.9, -0.7, 0.1] }); if (pb < 1) ['fR', 'fL'].forEach(k => { if (limbs[k]) footTo(r, look, k[1], local(limbs[k].p, r.y, r.z), [0, -0.5, 0.9], [k[1] === 'R' ? 0.9 : -0.9, 0.3, 0.9], 1 - pb); }); return [{ rig: r }, 'rope', 0.18];
        }
        case 'wallrope': {
          if (D.k < 0.35) { const x = Math.max(0, D.X || 0), r = pose({ y: 187, pitch: -10 - 14 * x + 70 * Math.min(0, D.X || 0), torso: 2 + (D.hop ? 6 : 0), neck: -8, lR: [70, 8, 0, 60, 20], lL: [62, 8, 0, 60, 20] }); hold(r, ['hR', 'hL'], { elbow: sd => [sd * 0.8, -0.8, -0.2] }); if (D.off) { r.hipFlexR = 24; r.kneeR = 40; r.hipFlexL = 12; r.kneeL = 34; } else hold(r, ['fR', 'fL'], { foot: [0, 0.8, 0.6] }, sd => [sd * 0.5, 0.6, 0.7]); return [{ rig: r }, 'wallrope', 0.24]; }
          // running round: the body out from the wall, the feet on it, tipped with the arc; the hand nearest the wall on the rope
          const ph = (D.f || 0) * Math.PI / 2, lean = 0.95 * smooth((D.k - 0.2) / 0.6), B = D.th * Math.cos(ph) - lean * Math.sin(ph), v = clamp(Math.abs(S.speed), 0, 6), r = crowd && crowd.sample(look, { stride: clamp(v / 2.6, 0.25, 1.75), run: v > 2, phase: S.phase }); if (!r) return [{ stride: 1.7, run: true, phase: S.phase }, 'wallroperun', 0.2];
          r.y = 187; r.x = r.z = 0; r.pitch = clamp((-D.th * Math.sin(ph) - lean * Math.cos(ph)) / RAD, -70, 70); r.neck -= 8; const was = tipA, wy = tipY; tipA = B; tipY = 187;
          ['R', 'L'].forEach(m => { const lb = limbs['h' + m]; if (lb) handTo(r, look, m, local(lb.p, r.y, 0), [(m === 'R' ? 1 : -1) * 0.6, -0.6, -0.4]); });
          { const w = D.way, q = [S.x + D.t[0] * Math.cos(D.th) * w, S.y + Math.sin(D.th) * w, S.z + D.t[1] * Math.cos(D.th) * w], a0 = local([S.x, S.y, S.z], 0, 0), a1 = local(q, 0, 0), F = nz([a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]]); ['R', 'L'].forEach(m => { const lb = limbs['f' + m]; if (lb && !D.off) footTo(r, look, m, local(lb.p, r.y, 0), F, [F[0] + (m === 'R' ? 0.15 : -0.15), F[1] + 0.35, F[2]]); }); }
          tipA = was; tipY = wy; return [{ rig: r, bank: B, bankY: 187 }, 'wallroperun', 0.2];
        }
        case 'barswing': {
          const c = D.c, inn = Math.max(0, c), out = Math.max(0, -c), tk = D.tk || 0, r = pose({ y: 187, pitch: -D.th / RAD - 5 * c, torso: 4 + 26 * inn - 16 * out, curl: 12 * inn, neck: -14 - 14 * inn + 8 * out, lR: [6 + 66 * inn - 30 * out + tk * 30, 5, 0, 12 + 8 * inn + 38 * out + tk * 62, 30], lL: [2 + 66 * inn - 26 * out + tk * 30, 5, 0, 16 + 8 * inn + 32 * out + tk * 62, 30] });
          hold(r, ['hR', 'hL'], { elbow: sd => [sd * 0.6, -0.2, -0.7] }); return [{ rig: r }, 'barswing', 0.2];
        }
        case 'under': {
          const k = smooth(D.in), w = smooth((D.in - 0.45) / 0.5), r = pose({ y: 187, pitch: -82 * k, torso: mix(0, 6, k), neck: mix(-12, -16, k), lR: [mix(6, 60, k), 4, 0, mix(12, 60, k), 30], lL: [mix(-2, 60, k), 4, 0, mix(16, 60, k), 30] });
          hold(r, ['hR', 'hL'], { elbow: sd => [sd * 1, -0.6, 0.2] }); if (w > 0) ['fR', 'fL'].forEach(n => { if (limbs[n]) footTo(r, look, n[1], local(limbs[n].p, r.y, r.z), [0, 0.45, 1], [n[1] === 'R' ? 0.8 : -0.8, 1, -0.2], w); });
          return [{ rig: r }, 'under', 0.2];
        }
        case 'balance': {      // the walk, the arms out to the sides
          const st = clamp(S.speed / 1.6, 0, 0.85), P2 = { stride: st, phase: S.phase, run: false }; if (!crowd) return [P2, 'bal', 0.2];
          const r = crowd.sample(look, P2); if (!r) return [P2, 'bal', 0.2]; ['R', 'L'].forEach(k => { const sd = k === 'R' ? 1 : -1; r['shAbd' + k] = 80 + sd * sway * 1.8; r['shFlex' + k] = 8; r['armRot' + k] = 0; r['elbow' + k] = 14; r['hipAbd' + k] = -9; }); r.x = sway * 0.7; r.torso += 3; r.neck += 10; return [{ rig: r, bank: -sway * 0.007, bankY: 0 }, 'bal', 0.24];
        }
        case 'flat': { const e = smooth(lowK), r = pose({ y: mix(183, 86, e), torso: 2, neck: 12, pitch: 0 }); hold(r, L4, { elbow: sd => [sd, -0.3, 0.25], foot: [0, 0, 1] }, sd => [sd * mix(0.7, 0.12, e), 0.3 * e, 1]);      // (crouching: the knees up in front, the feet pointing forwards under them)
          ['R', 'L'].forEach(k => { r['footOut' + k] = mix(58, 6, e); if (e < 0.5) r['ankle' + k] = 0; }); return [{ rig: r }, 'flat', 0.26]; }
        case 'sidle': { const r = pose({ y: 180, torso: 0, neck: 0, pitch: 0 }); hold(r, L4, { elbow: sd => [sd * 1, -0.6, 0.1], foot: [0, 0, 1] }, sd => [sd * 0.5, 0, 1]); r.turn = 0; ['R', 'L'].forEach(k => { r['footOut' + k] = 34; }); return [{ rig: r }, 'sidle', 0.24]; }
        case 'slide': { let r = clip('slide', 0); if (D.lo > 0) r = mixRig(r, Object.assign({}, r, LOW), smooth(D.lo)); return [{ rig: r }, 'slide', 0.12]; }
        case 'roll': { const c = global.HousePeople3D; if (!c || !c.clipPose) return [{}, 'roll', 0.1]; 
          if (D.back) {      // over backwards: down onto the seat and the back, the clip run the other way, then on over the hands to the feet
            const u = clamp((D.f - D.f0) / (rollClip().length - 4 - D.f0), 0, 1), q = c.clipPose('diveRoll', mix(78, 47, clamp(u / 0.52, 0, 1))); q.pitch -= 360; let r = q; if (u > 0.52) { const e = c.clipPose('diveRoll', 0); e.pitch -= 360; r = mixRig(q, e, (u - 0.52) / 0.48); } r.z = 0; if (u > 0.52) { const b = Math.sin(Math.PI * (u - 0.52) / 0.48); r.torso *= 1 - 0.75 * b; r.curl *= 1 - 0.6 * b; } const A = (r.pitch + r.torso + 0.875 * r.curl) * RAD; r.y = Math.max(r.y, 34 - 130 * Math.cos(A));
            if (u > 0.4) { const f = fwd(), d = (98 * Math.sin(A) + 16) * K, w = smooth((u - 0.4) / 0.15) * (1 - smooth((u - 0.8) / 0.2)); ['R', 'L'].forEach(k => { const sd = (k === 'R' ? 24 : -24) * K; handTo(r, look, k, local([S.x + f[0] * d - f[1] * sd, S.y + 7 * K, S.z + f[1] * d + f[0] * sd], r.y, r.z), [k === 'R' ? 0.9 : -0.9, 0.3, 0.2], w); }); }      /* (the head and the shoulders over the ground) */ return [{ rig: r }, 'roll', 0.12];
          }
          const at = Math.min(D.f, 94.9), r = c.clipPose('diveRoll', at); if (D.f0) { const z0 = c.clipPose('diveRoll', D.f0).z; r.z -= z0 * (1 - smooth((at - D.f0) / (95 - D.f0))); } return [{ rig: r }, 'roll', 0.1]; }
        case 'flop': { const u = D.u || 0, rr = 1.5, rl = 0.8 + 0.7 * u, lift = Math.max(0, 227 * Math.cos(rl) + 14 - 88) * (7 / 405) + 0.5 * rr * Math.sin(Math.PI * u) * Math.min(1, u / 0.25) - 0.62 * rr * u * u * (3 - 2 * u); return [{ pose: 'roll', roll: rl, tuck: 0, lift: lift * 0.25 * size }, 'flop', 0.12]; }
        case 'getdown': { const t = S.t; return [t < 0.22 ? { pose: 'crouch', handsDown: true } : t < 0.5 ? { pose: 'throw', u: (t - 0.22) / 0.28 } : t < 0.56 ? { pose: 'plank' } : { pose: 'prone' }, 'gd' + (t < 0.22 ? 0 : t < 0.5 ? 1 : t < 0.56 ? 2 : 3), t < 0.22 ? 0.26 : 0.1]; }
        case 'getup': { const t = S.t; return [t < 0.2 ? { pose: 'plank' } : t < 0.48 ? { pose: 'throw', u: 1 - (t - 0.2) / 0.28 } : t < 0.66 ? { pose: 'crouch', handsDown: true } : { pose: 'crouch' }, 'gu' + (t < 0.2 ? 0 : t < 0.48 ? 1 : t < 0.66 ? 2 : 3), t < 0.2 ? 0.26 : t < 0.48 ? 0.1 : 0.2]; }
        case 'land': return [{ rig: clip('land', D.hard ? Math.min(0.4, S.t) + Math.max(0, S.t - 1) : S.t / D.T) }, 'land', 0.08];
        case 'swim': {
          if (D.in) { const q = clamp((D.sq || 0) / (0.4 * size), 0, 1), a = Math.sin(S.t * 5) * 8, r = mixRig(pose({ y: 184, torso: 8, neck: -6, aR: [34, 66 + a, 0, 30], aL: [34, 66 + a, 0, 30], lR: [26, 7, 0, 38, 22], lL: [10, 7, 0, 30, 22] }), Object.assign(clip('land', 0.4), { shAbdR: 60, shAbdL: 60, torso: 30, neck: -16 }), q); return [{ rig: r }, 'plunge', 0.16]; }
          const still = S.speed < 0.3 || D.up; return [{ pose: still ? 'tread' : S.run ? 'crawl' : 'breast', phase: S.phase, t: S.clock, swim: true }, 'swim' + (still ? 0 : S.run ? 2 : 1), 0.4];
        }
      }
      return [P, 'g', 0.2];
    }
    /* what crowd.draw takes, in the crowd's own units (4 to a metre: a 7-unit person is 1.75 m) */
    function draw() {
      // the weight of the body: drawn where it has swung to, the hands and feet still where they hold
      const at0 = [S.x, S.y, S.z], held = mo && MOVES[S.mode]; if (mo) { S.x += mo.o[0]; S.z += mo.o[2]; if (held) S.y += mo.o[1]; } if (held && mo.a) { tipA = mo.a; tipY = S.mode === 'climb' || S.mode === 'pole' ? 290 : 330; }
      let fig; try { fig = figure(); } finally { [S.x, S.y, S.z] = at0; tipA = 0; } if (held && fig[0].rig) { fig[0].bank = mo.a; fig[0].bankY = S.mode === 'climb' || S.mode === 'pole' ? 290 : 330; }
      const off = mo ? [mo.o[0], held ? mo.o[1] : 0, mo.o[2]] : [0, 0, 0];
      const [P, k, T] = fig, w = W.pool(S.x, S.z), up = q => q.swim ? SWIM * size : 0, y = S.y + up(P) + (P.lift || 0);
      Object.assign(P, { x: (S.x + off[0]) * 4, y: (y + off[1]) * 4, z: (S.z + off[2]) * 4, yaw: S.yaw, ground: W.ground(S.x, S.z, 0.05, S.y + 0.3).y * 4 - 0.08 }); if (P.t == null) P.t = S.clock;
      if (k !== key) { from = lastDraw && lastDraw.from && lastDraw.k < 0.92 ? Object.assign({}, lastDraw, { from: Object.assign({}, lastDraw.from, { from: null }) }) : lastDraw && Object.assign({}, lastDraw, { from: null }); fk = 0; ft = T; key = k; }      // (changed again half way: on from there)
      lastDraw = Object.assign({}, P);
      if (from && fk < 1) { const here = q => Object.assign({}, q, { x: P.x, z: P.z, yaw: P.yaw, y: P.y + (up(q) - up(P)) * 4 + (q.dy || 0), ground: P.ground, from: q.from ? here(q.from) : null }); P.from = here(from); P.k = smooth(fk); lastDraw.from = P.from; lastDraw.k = P.k; }
      return P;
    }
    function place(x, y, z, yaw) { Object.assign(S, { x, y, z, yaw: yaw || 0, vx: 0, vy: 0, vz: 0, speed: 0, stance: 'stand', low: null, auto: false, cool: 0 }); S.stair = false; drop4(); W.ropes.forEach(r => { r.held = 0; }); W.doors.forEach(d => { if (d.rev) { d.held = false; d.shut.off = false; } }); peak = y; go('ground'); from = null; fk = 1; sway = swayV = 0; lastWall = null; mo = kick = flip = null; }
    return { S, step, draw, place, doorNear: () => S.mode === 'ground' && pass() === 'stand' ? doorNear() : null, limbs, get D() { return D; }, on: f => listeners.push(f), hangAt, nextEdge, leapTo, get contacts() { const c = {}; L4.forEach(k => { if (limbs[k] && !(S.mode === 'rope' && k[0] === 'f' && D.pb > 0.05)) c[k] = limbs[k].p; }); return c; }, figure };
  }

  global.HouseParkour = { legPoints, world, fromScene, runner, CLIPS, NAMES, setClip, clip, pose, edge: { point: eP, normal: eN, along: eT }, PX };
})(typeof window !== 'undefined' ? window : globalThis);
