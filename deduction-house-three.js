/* ══════════════════════════════════════════════════════════════════════════
   deduction-house-three.js — the García family's house (deduction-house.js) in
   real 3D: the House Builder's three.js house (house-three.js) with the 3D
   people in it (house-character-three.js, placed by house-three-people.js).

   Load after deduction-house.js, in this order:

     house.js · house-engine.js · house-character.js · house-character-3d.js ·
     house-three.js · house-head-3d.js · house-character-three.js ·
     house-three-people.js · deduction-house.js · deduction-house-three.js

   Nothing else changes for a page: DeductionHouse.scene / house / bubble /
   pastBubble / meter are called as before and still give HTML at once. Where the
   SVG was there is now a box of the right shape, filled in when its picture is ready.

   HOW IT WORKS
   · One WebGL canvas, off the page, draws every picture, one after another (nearest
     to the screen first), and each is kept as an image. A lesson can have thirty
     pictures; a browser allows only about sixteen WebGL canvases.
   · The camera is locked to the engine's own projection (HouseThree's link()), so a
     picture is framed exactly as the flat one was.
   · How sure the speaker is: the room is drawn once without the person and once with
     them, and the second is laid over the first as solid as the certainty (30 % sure
     = 30 % solid). Below 50 % a dashed outline goes round the figure too.
   · Things left lying about (the evidence) are small 3D models made here, with an
     amber line round them. So are the pan, spoon, book, plate and phone in people's hands.
   · A change of theme draws the pictures again.
   · No WebGL, or a file or three.js missing: the flat SVG pictures, as before.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const D = global.DeductionHouse, HC = global.HouseCharacter;
  if (!D || typeof document === 'undefined') return;
  const missing = ['HouseEngine', 'HouseCharacter', 'HouseCharacter3D', 'HouseThree', 'HouseHead3D', 'HouseCharacterThree', 'HouseThreePeople'].filter(k => !global[k]);
  if (missing.length) { console.warn('deduction-house-three.js: not loaded: ' + missing.join(', ') + '. The pictures stay flat.'); return; }
  if (!hasWebGL()) return;

  const VW = 560, VH = 420, PR = 2;          // the hidden canvas, CSS px and pixels per px
  const PX_PER_M = 405.33 / 1.72;            // house-character.js stage px per metre
  const WATER_Z = -0.15;                     // a pool's water, below the ground
  const QUIET = 110, QUIET_FIRST = 350, LONGEST = 6000, LOAD_WAIT = 20000;   // ms
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const DIRS = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

  function hasWebGL() {
    try {
      const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return false;
      const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
      return true;
    } catch (e) { return false; }
  }

  /* ── people: what changes about an action in 3D ──────────────────────────
     The flat poses were drawn for the page: an arm reaching for the stove reaches across the
     picture. Here it has to reach forward, so those actions are side-view poses (turn −90),
     whose joints bend front to back. */
  const ACT3 = {
    cooking:  { turn: -90, nod: 14, joints: { shoulderR: 12, elbowR: 72, shoulderL: 28, elbowL: 62, ankleL: 90, ankleR: 90 } },
    dishes:   { turn: -90, nod: 16, joints: { shoulderR: 22, elbowR: 52, shoulderL: 26, elbowL: 48, ankleL: 90, ankleR: 90 } },
    snack:    { turn: -90, joints: { shoulderR: 14, elbowR: 74, shoulderL: 34, elbowL: 118, ankleL: 90, ankleR: 90 } },
    reading:  { nod: 14, joints: { shoulderR: 24, elbowR: 74, shoulderL: 24, elbowL: 74 } },
    homework: { nod: 14, joints: { shoulderR: 24, elbowR: 70, shoulderL: 22, elbowL: 64 } },
    working:  { nod: 5, joints: { shoulderR: 26, elbowR: 60, shoulderL: 26, elbowL: 60 } },
    gaming:   { nod: 3, joints: { shoulderR: 30, elbowR: 62, shoulderL: 30, elbowL: 62 } },
    sunbathing: { rot: 2 },                        // the garden chair looks the other way: seen from the front
    // the warrior: a lunge front to back, one arm forward and one behind
    yoga:     { turn: -90, joints: { shoulderL: 90, elbowL: 0, shoulderR: -90, elbowR: 0, hipL: 62, kneeL: -62, ankleL: 90, hipR: -36, kneeR: 0, ankleR: 118 } }
  };
  const SWIM = { upperGarment: null, lowerGarment: 'swimshorts', footwear: null }, SWIM_F = { upperGarment: 'swimsuit', lowerGarment: null, footwear: null };
  function person(spec, local) {
    const who = D.CAST[spec.who], a = D.ACTS[spec.act]; if (!who || !a) return null;
    let d = JSON.parse(JSON.stringify(who.c));
    if (a.swim || a.swimwear) Object.assign(d, d.bodyType === 'female' ? SWIM_F : SWIM);
    d = HC.applyPose(d, a.pose || 'standing');
    const t = ACT3[spec.act] || {};
    if (t.turn != null) { d.torsoOrientation = d.pelvisOrientation = t.turn; d.head = t.turn < 0 ? 'left' : 'right'; }
    Object.assign(d.joints, t.joints || a.joints || {});
    if (t.nod) d.headNod = t.nod;
    if (a.held) d.held = Object.assign({ left: null, right: null }, a.held);
    if (a.eyes) d.eyes = a.eyes;
    const off = local ? 0 : D.seatOffset(a.room), [ox, oy] = local ? [0, 0] : D.ROOMS[a.room].at;
    const p = { character: d, key: spec.who + ':' + spec.act, pct: spec.pct != null ? spec.pct : 100 };
    if (a.seat != null) { p.seat = a.seat + off; p.place = a.place; }
    else if (a.bed != null) p.bed = a.bed + off;
    else { p.x = a.x + ox; p.y = a.y + oy; p.facing = a.facing; }
    if (a.swim) p.swim = true;
    return p;
  }

  /* ── what the page gets: a box, filled in later ─────────────────────────── */
  const jobs = new Map();                    // key → job
  let nextId = 0, failed = false;
  function box(job) {
    const known = jobs.get(job.key);
    if (known) job = known;
    if (job.bad) return job.flat();
    if (!known) { job.id = ++nextId; job.url = {}; jobs.set(job.key, job); }
    styles();
    if (!job.aspect) { try { const v = frame(measure(job), job); job.aspect = v[2] / v[3]; } catch (e) { job.aspect = 4 / 3; } }
    const url = job.url[theme()];
    start();
    return `<span class="house-pic dh-3d${url ? ' dh-ready' : ''}" data-dh3d="${job.id}" role="img" aria-label="${esc(job.alt)}" style="aspect-ratio:${job.aspect.toFixed(4)}">`
      + (url ? `<img alt="" src="${url}">` : '') + '</span>';
  }
  function scene(room, people, opts) {
    opts = Object.assign({}, opts); people = people || [];
    const turned = people.length === 1 && opts.rot == null && (ACT3[people[0].act] || {}).rot; if (turned) opts.rot = turned;
    if (failed) return D.sceneFlat(room, people, opts);
    return box({ key: JSON.stringify(['r', room, people, opts]), local: true, room, people, opts, aspect: opts.aspect,
      alt: opts.alt || altOf(room, people, opts), flat: () => D.sceneFlat(room, people, opts) });
  }
  function house(people, opts) {
    opts = Object.assign({}, opts); people = people || [];
    if (failed) return D.houseFlat(people, opts);
    return box({ key: JSON.stringify(['h', people, opts]), local: false, people, opts, aspect: opts.aspect, big: true,
      alt: opts.alt || D.altOf(people, 'the house and backyard'), flat: () => D.houseFlat(people, opts) });
  }
  const altOf = (room, people) => D.altOf(people, D.ROOMS[room].word);
  const houseOf = job => job.local ? D.roomData(job.room, job.opts) : D.houseData();

  /* ── the engine, set up for one picture (as house-character-3d.js does) ──── */
  function setUp(eng, job) {
    const st = eng.state, o = job.opts;
    const h = job.house || (job.house = eng.validateHouse(houseOf(job)));
    st.COLS = h.cols; st.ROWS = h.rows; st.floors = h.floors; st.lights = h.lights || st.lights;
    st.level = 0; st.rot = ((o.rot || 0) % 4 + 4) % 4;
    st.showRoofs = false; st.showCeiling = false; st.showSlabs = true;
    const walls = o.walls || 'cutout';
    st.wallsDown = walls === 'down'; st.cutout = walls === 'cutout'; st.keepAmount = o.keep != null ? o.keep : 0.12;
    st.currentTool = 'picture'; st.viewMode = 'iso';
    return eng;
  }
  let ruler = null;
  const measure = job => setUp(ruler || (ruler = global.HouseEngine.create({ setViewBox() {} })), job);

  /* Where everyone and everything is, in metres: for the framing. */
  // in 3D the microwave and the laptop really stand in front of what is behind them: those clues go on the near side
  const NEAR = { kitchen: { 0: [-0.36, 0.13] }, study: { 1: [0.36, -0.2] } };
  function itemSpot(eng, it, job) {
    const f = it.on != null ? eng.state.floors[0].furniture[it.on + (job.local ? 0 : D.seatOffset(it.room))] : null;
    if (!f) return { x: it.x || 0, y: it.y || 0, z: 0, facing: it.facing != null ? it.facing : 'N' };
    const lv = eng.FURN[f.type].levels || [], z = (lv.find(l => l.top) || lv[0] || { z: eng.FURN[f.type].h }).z;
    const near = (NEAR[job.room] || {})[it.on], at = near || it.at || [0, /bed/.test(f.type) ? 0.25 : 0], [x, y] = eng.furnPt(f, at[0], at[1]);
    const a = eng.furnPt(f, 0, 0), b = eng.furnPt(f, 0, -1);   // its top points to the back of the piece
    return { x, y, z, facing: it.facing != null ? it.facing : Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI, sofa: eng.isSofa(f.type), counter: f.type === 'countertop', chair: f.type === 'chair' };
  }
  function spots(eng, job) {
    const F = eng.state.floors[0], out = [];
    job.people.forEach(s => {
      const p = person(s, job.local); if (!p) return;
      if (p.bed != null) { const f = F.furniture[p.bed], [x, y] = eng.furnPt(f, 0, 0), R = eng.furnRect(f); out.push({ x, y, z: 0, box: [R.x0, R.y0, R.x1, R.y1, 0, 0.75] }); return; }
      let x = p.x, y = p.y, z0 = 0, z1 = 1.85, w = 0.28;
      if (p.seat != null) { [x, y] = eng.furnPt(F.furniture[p.seat], 0, 0);
        const sp = global.HouseCharacter3D.seatSpot(eng, F.furniture[p.seat], p.place, p.character); x = sp.x; y = sp.y; z1 = 1.45; }
      if (p.swim) { z0 = WATER_Z; z1 = 0.4; w = 0.5; }
      if (s.act === 'shower') z1 = 2.1;
      if (s.act === 'yoga') w = 0.6;
      out.push({ x, y, z: p.swim ? WATER_Z : 0, box: [x - w, y - w, x + w, y + w, z0, z1] });
    });
    (job.opts.items || []).forEach(it => { const q = itemSpot(eng, it, job), w = 0.16 * (it.scale || 1) + 0.04; out.push({ x: q.x, y: q.y, z: q.z, box: [q.x - w, q.y - w, q.x + w, q.y + w, q.z, q.z + 0.12] }); });
    return out;
  }
  /* The picture's frame [x, y, w, h] in the engine's own screen units: the same rules as the flat pictures. */
  function frame(eng, job) {
    const o = job.opts, st = eng.state, who = spots(eng, job), b = [Infinity, Infinity, -Infinity, -Infinity];
    const add = ([x0, y0, x1, y1, z0, z1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y]) => [z0, z1].forEach(z => {
      const [sx, sy] = eng.scr(x, y, z); b[0] = Math.min(b[0], sx); b[1] = Math.min(b[1], sy); b[2] = Math.max(b[2], sx); b[3] = Math.max(b[3], sy); }));
    const near = who.concat((o.aroundAt || []).map(([x, y, z]) => ({ x, y, z: z || 0 })));
    if (o.around != null && near.length) {
      const m = +o.around || 0;
      near.forEach(w => add([Math.max(0, w.x - m), Math.max(0, w.y - m), Math.min(st.COLS, w.x + m), Math.min(st.ROWS, w.y + m), w.z, w.z]));
    } else add([0, 0, st.COLS, st.ROWS, -0.3, eng.WALL_H + 0.05]);
    who.forEach(w => add(w.box));
    const pad = o.around != null ? 8 : 12;
    let v = [b[0] - pad, b[1] - pad, b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad];
    if (o.aspect) { const [x, y, w, h] = v; v = w / h < o.aspect ? [x + w / 2 - h * o.aspect / 2, y, h * o.aspect, h] : [x, y + h / 2 - w / o.aspect / 2, w, w / o.aspect]; }
    return v;
  }

  /* ── the page's side: styles, theme, finding the boxes ──────────────────── */
  function styles() {
    if (document.getElementById('deduction-house-three-styles')) return;
    const s = document.createElement('style'); s.id = 'deduction-house-three-styles';
    s.textContent = `
.dh-3d{ display:block; position:relative; width:100%; overflow:hidden; background:var(--iso-bg, var(--surface-1)); border-radius:var(--border-radius-lg, 12px); }
.dh-3d img{ display:block; width:100%; height:100%; object-fit:contain; animation:dh-in .25s ease-out; }
.dh-3d:not(.dh-ready)::after{ content:''; position:absolute; inset:0; background:var(--color-background-tertiary); opacity:.5; animation:dh-wait 1.2s ease-in-out infinite alternate; }
.dh-stage{ position:fixed; left:-10000px; top:0; width:${VW}px; height:${VH}px; pointer-events:none; }
.lot-line, .air-line, .air-edge{ stroke:transparent !important; }   /* the builder's grid: not in a lesson's pictures */
@keyframes dh-in{ from{ opacity:0; } } @keyframes dh-wait{ from{ opacity:.15; } }
@media (prefers-reduced-motion:reduce){ .dh-3d img, .dh-3d::after{ animation:none !important; } }`;
    document.head.insertBefore(s, document.head.querySelector('style'));   // before the page's own styles, which may change it
  }
  const theme = () => document.documentElement.getAttribute('data-theme') || (global.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const byId = id => { for (const j of jobs.values()) if (j.id === +id) return j; return null; };
  const waiting = () => [...document.querySelectorAll('.dh-3d[data-dh3d]')].filter(el => el.dataset.dhTheme !== theme());
  function fill(el, job) {
    const t = theme(), url = job.url[t]; if (!url) return false;
    let img = el.querySelector('img');
    if (!img) { img = document.createElement('img'); img.alt = ''; el.appendChild(img); }
    if (img.getAttribute('src') !== url) img.src = url;
    el.classList.add('dh-ready'); el.dataset.dhTheme = t;
    return true;
  }
  // the box to draw next: the nearest to what is on the screen; ones that can't be seen last
  function nextBox() {
    let best = null, bd = Infinity;
    waiting().forEach(el => {
      const job = byId(el.dataset.dh3d); if (!job || job.bad || fill(el, job)) return;
      const r = el.getBoundingClientRect(), d = !r.width ? 1e7 : r.bottom < 0 ? -r.bottom : Math.max(0, r.top - innerHeight);
      if (d < bd) { bd = d; best = job; }
    });
    return best;
  }

  /* ── the hidden 3D view ─────────────────────────────────────────────────── */
  let started = null, busy = false, S = null;     // S: { T, view, eng, crowd, svg, … }
  function start() {
    if (started) { kick(); return; }
    started = true;
    const look = new MutationObserver(kick);
    const go = () => { look.observe(document.body, { childList: true, subtree: true }); kick(); };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
    new MutationObserver(themeChanged).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    if (global.matchMedia) { const m = matchMedia('(prefers-color-scheme: dark)'); if (m.addEventListener) m.addEventListener('change', themeChanged); }
  }
  let kicked = false;
  function kick() { if (kicked || failed) return; kicked = true; setTimeout(() => { kicked = false; run(); }, 0); }
  function themeChanged() { if (S) S.stale = true; kick(); }

  async function run() {
    if (busy || failed) return;
    if (!nextBox()) return;
    busy = true;
    try {
      let job, wrong = 0;
      while ((job = nextBox())) {
        if (!S) {
          let slow; const late = new Promise((r, no) => { slow = setTimeout(() => no(new Error('three.js took too long to load')), LOAD_WAIT); });
          try { S = await Promise.race([open(job), late]); } finally { clearTimeout(slow); }
        }
        const t = theme();
        try { const url = await picture(job); if (job.url[t]) URL.revokeObjectURL(job.url[t]); job.url[t] = url; }
        catch (e) { console.warn('deduction-house-three.js: a picture could not be drawn in 3D.', e); job.bad = true; flatten(job); if (++wrong > 2) throw e; }
        document.querySelectorAll('.dh-3d[data-dh3d="' + job.id + '"]').forEach(el => fill(el, job));
        await wait(0);                            // let the page breathe
      }
    } catch (e) { giveUp(e); }
    busy = false;
  }
  // this picture as the flat one
  function flatten(job) { document.querySelectorAll('.dh-3d[data-dh3d="' + job.id + '"]').forEach(el => { el.outerHTML = job.flat(); }); }
  function giveUp(e) {
    console.warn('deduction-house-three.js: 3D could not start, the pictures are flat.', e);
    failed = true; D.renderer = null;
    jobs.forEach(j => { if (!j.url[theme()]) flatten(j); });
  }

  async function open(job) {
    items3D();
    const host = document.createElement('div'); host.className = 'dh-stage'; host.setAttribute('aria-hidden', 'true'); document.body.appendChild(host);
    const eng = setUp(global.HouseEngine.create({ setViewBox() {} }), job);
    const view = await global.HouseThree.create({ container: host, engine: eng }), T = view.THREE;
    view.renderer.setPixelRatio(PR);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const s = { T, view, eng, host, svg, crowd: global.HouseThreePeople.create(view, eng), room: roomKey(job), theme: theme(), stale: false, first: true, drawn: 0, things: new T.Group() };
    view.scene.add(s.things);
    s.grad = new T.DataTexture(new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 3, 1);
    s.grad.minFilter = s.grad.magFilter = T.NearestFilter; s.grad.needsUpdate = true;
    view.onRender(() => { s.drawn = performance.now(); });
    aim(s, frame(eng, job));
    view.link(svg);
    return s;
  }
  const roomKey = job => [job.local ? job.room : '*', job.opts.doors ? 1 : 0, job.opts.closed ? 1 : 0, job.opts.rot || 0, job.opts.keep, job.opts.walls].join('|');
  function aim(s, v) { s.svg.setAttribute('viewBox', v.map(n => n.toFixed(3)).join(' ')); s.vb = v; }
  const pending = () => S.crowd.crowds().some(c => c.stats().pending);
  // wait until nothing asks for another frame: textures drawn, faces painted
  async function settle() {
    const t0 = performance.now(), quiet = S.first ? QUIET_FIRST : QUIET;
    S.drawn = t0; S.view.draw();
    for (;;) {
      await wait(25);
      const t = performance.now();
      if (document.hidden) { S.drawn = t; continue; }    // (no frames are drawn in a hidden tab: wait for it to come back)
      if ((t - S.drawn > quiet && !pending()) || t - t0 > LONGEST) break;
    }
    S.first = false;
  }
  // draw one frame and copy it, w pixels wide
  function grab(w) {
    return new Promise(res => {
      S.view.draw();
      requestAnimationFrame(() => {               // (after the view's own, in the same frame, while the canvas still holds it)
        const cv = S.view.renderer.domElement, [, , vw, vh] = S.vb, k = Math.min(cv.width / vw, cv.height / vh), sw = vw * k, sh = vh * k;
        const c = canvas(w, Math.round(w * vh / vw)), g = c.getContext('2d', { willReadFrequently: true });
        g.imageSmoothingQuality = 'high';
        g.drawImage(cv, (cv.width - sw) / 2, (cv.height - sh) / 2, sw, sh, 0, 0, c.width, c.height);
        res(c);
      });
    });
  }
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = Math.max(1, h); return c; };

  async function picture(job) {
    const o = job.opts, { view, eng, crowd } = S;
    setUp(eng, job);
    if (S.stale || S.theme !== theme()) { S.stale = false; S.theme = theme(); S.first = true; S.room = roomKey(job); view.theme(); }
    else if (S.room !== roomKey(job)) { S.room = roomKey(job); view.build(); }
    aim(S, frame(eng, job));
    clearThings();
    const W = job.big ? VW * PR : 640;
    const people = job.people.map(p => person(p, job.local)).filter(Boolean), things = o.items || [];
    const solid = people.filter(p => p.pct >= 100), ghosts = people.filter(p => p.pct < 100);
    const show = (list, soft) => {                  // soft: a faint guess, with no shadow or ripples
      crowd.sync(list);
      clearThings(); list.filter(p => p.swim && p.pct >= 50).forEach(p => ripples(p.x, p.y));
      crowd.crowds().forEach(c => c.group.traverse(m => { if (m.isInstancedMesh && m.material && m.material.isMeshBasicMaterial) m.visible = !soft; }));
    };
    show(solid, false);
    await settle();
    const out = await grab(W), g = out.getContext('2d');
    if (things.length) {
      const before = copy(out);
      things.forEach(it => place(it, itemSpot(eng, it, job)));
      await settle();
      const now = await grab(W);
      g.clearRect(0, 0, W, out.height); g.drawImage(now, 0, 0);
      if (things.some(it => it.highlight)) outline(g, before, now, { grow: Math.max(3, W / 110), colour: css('--hc3d-highlight', '#f59e0b') });
    }
    for (const p of ghosts) {
      show(solid.concat(p), p.pct < 50);
      await settle();
      const now = await grab(W), a = D.opacityOf(p.pct), before = solid.length || ghosts.length > 1 || a < 0.5 ? copy(out) : null;
      g.globalAlpha = a; g.drawImage(now, 0, 0); g.globalAlpha = 1;
      if (a < 0.5) outline(g, before, now, { ring: W / 210, dash: W / 80, colour: css('--hc3d-ghost-line', css('--color-text-primary', '#1a1a1a')), alpha: 1 - a });
    }
    crowd.sync([]); clearThings();
    (o.marks || []).forEach(m => mark(g, m, W));
    const labels = job.local ? o.labels : o.labels === true ? D.ORDER.map(k => ({ x: D.LABEL_AT[k][0], y: D.LABEL_AT[k][1], text: D.ROOMS[k].word.replace(/^the /, '') })) : o.labels;
    (labels || []).forEach(l => label(g, l, W));
    const blob = await new Promise(r => out.toBlob(r, 'image/png'));
    if (!blob) throw new Error('the picture could not be kept');
    return URL.createObjectURL(blob);
  }
  const copy = c => { const d = canvas(c.width, c.height); d.getContext('2d', { willReadFrequently: true }).drawImage(c, 0, 0); return d; };
  const css = (name, other) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || other;

  /* A line round what is in `now` and not in `before`: outside it (grow: px, the evidence) or just
     inside its edge, in dashes (ring: px, a faint guess). Only the outer edge, not holes in it. */
  function outline(g, before, now, o) {
    const w = now.width, h = now.height, n = w * h, A = before.getContext('2d').getImageData(0, 0, w, h).data, B = now.getContext('2d').getImageData(0, 0, w, h).data;
    const m = new Uint8Array(n);                   // 1: the thing · 2: outside it
    for (let i = 0, k = 0; i < n; i++, k += 4) if (Math.abs(A[k] - B[k]) + Math.abs(A[k + 1] - B[k + 1]) + Math.abs(A[k + 2] - B[k + 2]) + Math.abs(A[k + 3] - B[k + 3]) > 36) m[i] = 1;
    const stack = [];
    const out = i => { if (!m[i]) { m[i] = 2; stack.push(i); } };
    for (let x = 0; x < w; x++) { out(x); out(n - 1 - x); }
    for (let y = 0; y < h; y++) { out(y * w); out(y * w + w - 1); }
    while (stack.length) { const i = stack.pop(), x = i % w; if (x > 0) out(i - 1); if (x < w - 1) out(i + 1); if (i >= w) out(i - w); if (i < n - w) out(i + w); }
    const edge = [];                               // the thing's own pixels that touch the outside
    for (let i = 0; i < n; i++) if (m[i] !== 2) { const x = i % w; if ((x > 0 && m[i - 1] === 2) || (x < w - 1 && m[i + 1] === 2) || (i >= w && m[i - w] === 2) || (i < n - w && m[i + w] === 2)) edge.push(i); }
    const L = canvas(w, h), q = L.getContext('2d'), r = o.grow || o.ring;
    q.fillStyle = o.colour; q.beginPath();
    for (const i of edge) {
      const x = i % w, y = (i - x) / w;
      if (o.dash && ((Math.floor(x / o.dash) + Math.floor(y / o.dash)) & 1)) continue;
      q.moveTo(x + 0.5 + r, y + 0.5); q.arc(x + 0.5, y + 0.5, r, 0, 7);
    }
    q.fill();
    if (o.grow) {                                  // keep the thing itself clear of its line
      const M = canvas(w, h), mg = M.getContext('2d'), I = mg.createImageData(w, h);
      for (let i = 0; i < n; i++) if (m[i] !== 2) I.data[i * 4 + 3] = 255;
      mg.putImageData(I, 0, 0);
      q.globalCompositeOperation = 'destination-out'; q.drawImage(M, 0, 0);
    }
    g.globalAlpha = o.alpha != null ? o.alpha : 1; g.drawImage(L, 0, 0); g.globalAlpha = 1;
  }

  /* ── over the picture: a door pointed out, the rooms' names ── */
  const at = (W, x, y, z) => { const [sx, sy] = S.eng.scr(x, y, z), k = W / S.vb[2]; return [(sx - S.vb[0]) * k, (sy - S.vb[1]) * k]; };
  function mark(g, m, W) {
    if (!m.edge && !m.box) return;
    let b = m.box;
    if (m.edge) { const { o, r, c } = m.edge, t = 0.09, [z0, z1] = m.kind === 'window' ? [0.9, 2.1] : [0, 2.1];
      b = o === 'v' ? [c - t, r + 0.04, c + t, r + 0.96, z0, z1] : [c + 0.04, r - t, c + 0.96, r + t, z0, z1]; }
    const pts = []; [b[0], b[2]].forEach(x => [b[1], b[3]].forEach(y => [b[4], b[5]].forEach(z => pts.push(at(W, x, y, z)))));
    const c = css('--hc3d-highlight', '#f59e0b');
    g.beginPath(); hull(pts).forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
    g.globalAlpha = 0.12; g.fillStyle = c; g.fill(); g.globalAlpha = 1;
    g.lineWidth = Math.max(3, W / 100); g.lineJoin = 'round'; g.strokeStyle = c; g.stroke();
  }
  function hull(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.slice().reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  function label(g, l, W) {
    const [x, y] = at(W, l.x, l.y, 0.02), k = W / S.vb[2];
    g.font = `700 ${13 * k}px ${css('--font-sans', 'sans-serif')}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const probe = getComputedStyle(document.documentElement);
    g.lineWidth = 4 * k; g.strokeStyle = probe.getPropertyValue('--iso-bg').trim() || (theme() === 'dark' ? '#1c1e21' : '#f3f4f1'); g.strokeText(l.text, x, y);
    g.fillStyle = css('--color-text-primary', '#1a1a1a'); g.fillText(l.text, x, y);
  }

  /* ══ 3D MODELS ════════════════════════════════════════════════════════════
     Drawn like the people: flat toon colours, lit by the same light, a darker line round them. */
  const LIN = {};
  const lin = hex => LIN[hex] || (LIN[hex] = [16, 8, 0].map(s => { const v = ((parseInt(hex.slice(1), 16) >> s) & 255) / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }));
  const shade = (hex, f) => '#' + [16, 8, 0].map(s => { const v = (parseInt(hex.slice(1), 16) >> s) & 255; return Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f).toString(16).padStart(2, '0'); }).join('');

  /* what people hold: added to the crowd's own instruments and props (house-items-three.js), in its
     format: stage px, x to the person's left, y up the hand (the fingers point to −y), z out of the
     palm; "upright" things stand straight, z away from the person. */
  function items3D() {
    const I = global.HouseItems3D || (global.HouseItems3D = { META: {}, has: () => false, hasProp: () => false, item: () => null, prop: () => null });
    if (I.deductionItems) return;
    I.deductionItems = true;
    const META = { spoon: {}, phone: {}, pan: { upright: true }, plate: { upright: true }, book: { upright: true } };
    I.META = Object.assign(I.META || {}, META);
    const has = I.has, item = I.item;
    I.has = id => id in META || has.call(I, id);
    I.item = (T, id, o) => id in META ? held(T, id, o) : item.call(I, T, id, o);
  }
  function held(T, id, o) {
    const P = [], s = o.side || 1;                 // toward the middle of the body: −s along x
    const add = (geo, col, pos, rot) => {
      if (rot) geo.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rot[0], rot[1], rot[2])));
      geo.translate(pos[0], pos[1], pos[2]);
      const n = geo.attributes.position.count, c = lin(col), C = [];
      for (let i = 0; i < n; i++) C.push(c[0], c[1], c[2]);
      P.push({ pos: Array.from(geo.attributes.position.array), col: C, idx: geo.index ? Array.from(geo.index.array) : Array.from({ length: n }, (_, i) => i), decal: 0 });
      geo.dispose();
    };
    const cyl = (r0, r1, h, n) => new T.CylinderGeometry(r0, r1, h, n || 18), ball = (a, b, c) => new T.SphereGeometry(1, 14, 10).scale(a, b, c), bx = (a, b, c) => new T.BoxGeometry(a, b, c);
    const col = o.col || '#888888';
    if (id === 'spoon') { add(cyl(1.8, 1.8, 46, 8), col, [0, -14, 0]); add(ball(6, 8.5, 2.4), col, [0, -44, 0]); }
    if (id === 'phone') { add(bx(16, 33, 3.4), col, [0, -4, 3]); add(bx(13.4, 27, 1), '#7fb6e6', [0, -4, 5]); }
    if (id === 'pan') {                            // held level, out in front
      add(cyl(2.6, 2.6, 34, 10), shade(col, 0.12), [0, 0, 10], [Math.PI / 2, 0, 0]);
      add(cyl(21, 17, 8, 26), col, [0, 1, 46]); add(cyl(18, 18, 1.2, 26), shade(col, 0.3), [0, 5, 46]);
      add(ball(9, 2.2, 8), '#ffffff', [-3, 6, 46]); add(ball(3.6, 3, 3.6), '#ffc83d', [-3, 7.4, 46]);   // a fried egg
    }
    if (id === 'plate') {
      add(cyl(23, 15, 4, 26), col, [-s * 8, 3, 14]);
      add(ball(8, 5, 8), '#c9702a', [-s * 4, 6.5, 12]); add(ball(6.5, 4.5, 6.5), '#c9702a', [-s * 14, 6.5, 18]); add(ball(5, 4, 5), '#7a4a20', [-s * 13, 6.5, 7]);
    }
    if (id === 'book') {                           // open, leaning back, its pages toward the reader
      const x = -s * 17, lean = 0.45, half = k => {
        const g = (w, h, d, z) => bx(w * 1.25, h * 1.25, d).translate(k * w * 0.625, 0, z).applyMatrix4(new T.Matrix4().makeRotationY(k * 0.2)).applyMatrix4(new T.Matrix4().makeRotationX(lean));
        add(g(27, 38, 1.8, 2.4), col, [x, 14, 4]); add(g(25, 35, 3, 0), '#fbf7ea', [x, 14, 4]);
      };
      half(1); half(-1);
    }
    return P;
  }

  /* things lying about: metres; the front (a shoe's toe, a garment's collar) toward −z, y up */
  function clearThings() {
    S.things.children.slice().forEach(o => { S.things.remove(o); o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); });
  }
  function ripples(x, y) {
    const { T } = S;
    [[0.3, 0.325, 0.8], [0.47, 0.485, 0.45]].forEach(([a, b, op]) => {
      const m = new T.Mesh(new T.RingGeometry(a, b, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: op, depthWrite: false }));
      m.position.set(x, WATER_Z + 0.012, y); m.renderOrder = 6; S.things.add(m);
    });
  }
  function place(it, q) {
    const who = D.CAST[it.who], w = Object.assign({}, who.c, it.wear || {});
    const kind = it.garment === 'accessory' ? it.item : it.garment, m = model(kind, w); if (!m) return;
    const f = it.facing == null && kind === 'backpack' ? 155 : it.facing == null && kind === 'headwear' ? 200 : typeof q.facing === 'number' ? q.facing : DIRS[q.facing] || 0;
    const top = new S.T.Group(); top.add(m);
    m.scale.setScalar(it.garment === 'watch' ? (it.scale || 1) * 1.25 : q.counter ? Math.min(1.2, it.scale || 1) : it.scale || 1);
    if (q.sofa && it.garment === 'upper') { m.rotation.x = 0.5; m.position.y = 0.13; }          // thrown over the seat, up against the back
    if (q.chair && it.garment === 'upper') { m.rotation.set(Math.PI / 2, Math.PI, 0, 'YXZ'); m.position.set(0, 0.24, -0.23); }   // hung over the chair's back, outside
    top.rotation.y = -(f + (it.angle || 0)) * Math.PI / 180;
    top.position.set(q.x, q.z + 0.006, q.y);
    S.things.add(top);
  }
  function model(kind, w) {
    const { T, grad } = S, G = new T.Group(), PI = Math.PI;
    const add = (geo, col, o) => {
      o = o || {}; const c = lin(col);
      const mat = o.plain ? new T.MeshBasicMaterial() : new T.MeshToonMaterial({ gradientMap: grad });
      mat.color.setRGB(c[0], c[1], c[2]); mat.side = T.DoubleSide;
      if (o.op) { mat.transparent = true; mat.opacity = o.op; mat.depthWrite = false; }
      const m = new T.Mesh(geo, mat); G.add(m);
      if (!o.op && !o.bare) {                      // the line round it: the back faces, a little bigger
        const h = geo.clone(), P = h.attributes.position, N = h.attributes.normal, k = o.line || 0.006;
        for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + N.getX(i) * k, P.getY(i) + N.getY(i) * k, P.getZ(i) + N.getZ(i) * k);
        const lm = new T.MeshBasicMaterial({ side: T.BackSide }); lm.color.setRGB(c[0] * 0.2, c[1] * 0.2, c[2] * 0.2);
        G.add(new T.Mesh(h, lm));
      }
      return m;
    };
    const move = (g, x, y, z, rx, ry, rz) => { if (rx || ry || rz) g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0))); return g.translate(x || 0, y || 0, z || 0); };
    const shape = pts => new T.Shape(pts.map(p => new T.Vector2(p[0], p[1])));
    const both = pts => pts.concat(pts.slice().reverse().filter(p => p[0] > 1e-6).map(p => [-p[0], p[1]]));   // the right half → the whole outline
    // a flat thing lying down: an outline (x, up the garment), h thick, y above the ground
    const lay = (pts, h, y, bev) => { const b = bev == null ? 0.008 : bev; return move(new T.ExtrudeGeometry(shape(pts), { depth: h, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 10 }), 0, 0, 0, -PI / 2).translate(0, (y || 0) + b, 0); };
    // a side view (z forward, up) given a width: shoes
    const side = (pts, wd, x) => { const g = new T.ExtrudeGeometry(shape(pts), { depth: wd - 0.024, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 }); g.translate(0, 0, -(wd - 0.024) / 2); return move(g, x || 0, 0.012, 0, 0, PI / 2); };
    const cyl = (a, b, h, n) => new T.CylinderGeometry(a, b, h, n || 24), ball = (a, b, c, n) => new T.SphereGeometry(1, n || 20, 14).scale(a, b, c), bx = (a, b, c) => new T.BoxGeometry(a, b, c);
    const pair = fn => [-0.075, 0.075].forEach(fn);
    const upCol = w.upperColor || '#888888', dk = c => shade(c, -0.35);
    switch (kind) {
      case 'watch': {
        add(lay([[-0.013, 0.02], [0.013, 0.02], [0.011, 0.115], [0, 0.12], [-0.011, 0.115]], 0.004, 0.003, 0.002), '#5a3a22', { line: 0.0025 });
        add(lay([[-0.013, -0.02], [0.013, -0.02], [0.011, -0.095], [-0.011, -0.095]], 0.004, 0.003, 0.002), '#5a3a22', { line: 0.0025 });
        add(move(cyl(0.028, 0.029, 0.014, 30), 0, 0.011, 0), '#c9ced4', { line: 0.0025 });
        add(move(cyl(0.0235, 0.0235, 0.002, 30), 0, 0.019, 0), '#ffffff', { bare: 1 });
        add(move(bx(0.0026, 0.001, 0.017), 0, 0.0208, -0.007), '#222222', { bare: 1 }); add(move(bx(0.012, 0.001, 0.0026), 0.005, 0.0208, 0), '#222222', { bare: 1 });
        add(move(cyl(0.0035, 0.0035, 0.007, 10), 0.031, 0.011, 0, 0, 0, PI / 2), '#c9ced4', { bare: 1 });
        break; }
      case 'eyewear': case 'glasses': {
        const c = '#2b2b2b';
        for (const k of [-1, 1]) {
          add(move(new T.TorusGeometry(0.027, 0.0032, 8, 28), k * 0.034, 0.03, 0), c, { line: 0.0015 });
          add(move(new T.CircleGeometry(0.026, 26), k * 0.034, 0.03, 0), '#bfe6f5', { op: 0.55 });
          add(move(cyl(0.0026, 0.0026, 0.12, 8), k * 0.06, 0.02, 0.055, PI / 2 + 0.17, 0, 0), c, { bare: 1 });
        }
        add(move(cyl(0.003, 0.003, 0.018, 8), 0, 0.036, 0, 0, 0, PI / 2), c, { bare: 1 });
        break; }
      case 'headwear': {                           // a cap
        const c = w.headwearColor || '#0066CC';
        add(new T.SphereGeometry(0.1, 28, 14, 0, PI * 2, 0, PI / 2).scale(1, 0.95, 1.12), c, { line: 0.004 });
        add(lay([[-0.08, 0.06], [-0.07, 0.13], [-0.035, 0.175], [0.035, 0.175], [0.07, 0.13], [0.08, 0.06], [0, 0.09]], 0.002, 0.004, 0.004), dk(c), { line: 0.003 });
        add(move(ball(0.01, 0.006, 0.01), 0, 0.096, 0), dk(c), { bare: 1 });
        add(move(cyl(0.028, 0.028, 0.004, 20), 0, 0.055, -0.094, PI / 2 - 0.45), '#ffffff', { bare: 1 });
        break; }
      case 'footwear': {
        const f = w.footwear, c = w.footwearColor || '#663300';
        if (f === 'boots') pair(x => {
          add(side([[-0.135, 0.02], [0.115, 0.02], [0.13, 0.05], [0.115, 0.085], [0.05, 0.11], [0.01, 0.15], [0.015, 0.31], [-0.125, 0.31], [-0.12, 0.12], [-0.135, 0.06]], 0.098, x), c);
          add(side([[-0.135, 0], [0.13, 0], [0.135, 0.014], [-0.135, 0.014]], 0.108, x), '#3a2f28');
          add(move(cyl(0.05, 0.05, 0.004, 24).scale(0.82, 1, 1.3), x, 0.3365, 0.055), '#171310', { bare: 1 });
        });
        else if (f === 'heels') pair(x => {
          add(side([[-0.12, 0.085], [-0.05, 0.075], [0.03, 0.022], [0.115, 0.006], [0.14, 0.012], [0.12, 0.042], [0.06, 0.05], [0, 0.082], [-0.06, 0.112], [-0.115, 0.13]], 0.066, x), c);
          add(move(cyl(0.013, 0.005, 0.09, 10), x, 0.045, 0.105), c);
          add(move(ball(0.021, 0.012, 0.05), x, 0.117, 0.06, 0.45), '#3b0d0d', { bare: 1 });
        });
        else if (f === 'sandals') pair(x => {
          add(lay([[-0.032, 0.13], [0.02, 0.135], [0.042, 0.09], [0.032, 0], [0.033, -0.1], [0.018, -0.13], [-0.018, -0.13], [-0.033, -0.1], [-0.034, 0], [-0.044, 0.08]].map(p => [p[0] + x, p[1]]), 0.012, 0, 0.006), shade(c, 0.25));
          [[-0.065, 0.044], [0.075, 0.04]].forEach(([z, r]) => add(move(new T.TorusGeometry(r, 0.009, 8, 20, PI).scale(1, 0.95, 1.6), x, 0.02, z), dk(c), { line: 0.003 }));
        });
        else pair(x => {                           // sneakers
          add(side([[-0.12, 0.03], [0.12, 0.03], [0.14, 0.05], [0.125, 0.078], [0.055, 0.092], [0, 0.125], [-0.045, 0.13], [-0.075, 0.115], [-0.12, 0.125], [-0.13, 0.07]], 0.088, x), c);
          add(side([[-0.13, 0], [0.13, 0.002], [0.148, 0.02], [0.14, 0.03], [-0.13, 0.026]], 0.1, x), '#ffffff');
          add(move(ball(0.026, 0.01, 0.045), x, 0.137, 0.065), '#241a1a', { bare: 1 });
          [0, 1, 2].forEach(k => add(move(cyl(0.004, 0.004, 0.05, 6), x, 0.133 - k * 0.013, -0.012 - k * 0.024, 0, 0, PI / 2), '#ffffff', { bare: 1 }));
        });
        break; }
      case 'lower': {                              // swim shorts, wet: a puddle round them
        const c = w.lowerColor || '#FF6600';
        add(move(cyl(0.3, 0.3, 0.002, 36).scale(1.05, 1, 0.8), 0.02, 0.001, 0.02), '#5fb6e6', { op: 0.5 });
        [[0.33, 0.12, 0.03], [-0.31, -0.16, 0.022], [0.25, -0.24, 0.018]].forEach(([x, z, r]) => add(move(cyl(r, r, 0.002, 18), x, 0.001, z), '#5fb6e6', { op: 0.55 }));
        add(lay(both([[0, 0.17], [0.165, 0.17], [0.215, -0.15], [0.03, -0.165], [0, -0.02]]), 0.022, 0.004), c);
        add(lay(both([[0, 0.17], [0.166, 0.17], [0.17, 0.135], [0, 0.135]]), 0.024, 0.0075, 0.007), dk(c), { bare: 1 });
        for (const k of [-1, 1]) { add(move(cyl(0.004, 0.004, 0.08, 8), k * 0.016, 0.05, -0.1, PI / 2, 0, 0).rotateY(k * 0.2), '#ffffff', { bare: 1 });
          add(lay([[k * 0.17, 0.12], [k * 0.186, 0.12], [k * 0.21, -0.14], [k * 0.186, -0.142]], 0.022, 0.0075, 0.005), '#ffffff', { bare: 1 }); }
        break; }
      case 'upper': {
        const c = upCol, g = w.upperGarment;
        if (g === 'swimsuit') {
          add(lay(both([[0, 0.07], [0.05, 0.1], [0.085, 0.25], [0.11, 0.25], [0.12, 0.06], [0.1, -0.03], [0.14, -0.15], [0.05, -0.24], [0, -0.25]]), 0.014, 0.002), c);
          add(lay(both([[0, 0], [0.108, 0.01], [0.105, -0.02], [0, -0.03]]), 0.016, 0.006, 0.004), '#ffffff', { bare: 1 });
        } else if (g === 'dress') {
          add(lay(both([[0, 0.23], [0.05, 0.25], [0.085, 0.36], [0.11, 0.36], [0.135, 0.22], [0.105, 0.07], [0.17, -0.12], [0.27, -0.42], [0.14, -0.445], [0, -0.45]]), 0.02, 0.002), c);
          add(lay(both([[0, 0.09], [0.108, 0.09], [0.108, 0.05], [0, 0.05]]), 0.024, 0.006, 0.005), shade(c, 0.45), { bare: 1 });
          [-0.75, -0.38, 0, 0.38, 0.75].forEach(k => add(lay([[k * 0.1 - 0.003, 0.03], [k * 0.1 + 0.003, 0.03], [k * 0.26 + 0.004, -0.43], [k * 0.26 - 0.004, -0.43]], 0.03, 0.006, 0), dk(c), { bare: 1 }));   // folds
        } else {                                   // a jacket or a hoodie: the body and two sleeves
          const jk = g === 'jacket' || g === 'jacketopen';
          for (const k of [-1, 1]) add(lay([[k * 0.14, 0.27], [k * 0.215, 0.235], [k * 0.36, -0.16], [k * 0.275, -0.19], [k * 0.17, 0.08]], 0.03, 0.002, 0.012), c);
          add(lay(both([[0, 0.255], [0.075, 0.29], [0.205, 0.245], [0.2, 0.05], [0.21, -0.29], [0, -0.3]]), 0.035, 0.004, 0.012), c);
          if (jk) {
            add(lay(both([[0, -0.01], [0.075, 0.27], [0, 0.25]]), 0.037, 0.0115, 0.006), '#f4f4f2', { bare: 1 });
            for (const k of [-1, 1]) add(lay([[k * 0.075, 0.285], [k * 0.125, 0.16], [k * 0.095, 0.145], [0, -0.03]], 0.042, 0.014, 0.004), shade(c, 0.22), { line: 0.003 });
            add(move(bx(0.004, 0.004, 0.24), 0, 0.062, 0.165), dk(c), { bare: 1 });
            [0.07, 0.15].forEach(z => add(move(cyl(0.009, 0.009, 0.006, 12), 0.022, 0.063, z), '#d8d8d8', { bare: 1 }));
          } else {
            add(move(ball(0.115, 0.045, 0.1), 0, 0.045, -0.31), c); add(move(ball(0.075, 0.03, 0.06), 0, 0.075, -0.285), dk(c), { bare: 1 });
            add(lay(both([[0, -0.08], [0.075, -0.08], [0.115, -0.22], [0, -0.225]]), 0.04, 0.0135, 0.004), shade(c, -0.14), { line: 0.003 });
            for (const k of [-1, 1]) add(move(cyl(0.005, 0.005, 0.14, 8), k * 0.028, 0.066, -0.15, PI / 2), '#ffffff', { bare: 1 });
          }
        }
        break; }
      case 'tie': {
        const c = w.tieColor || '#CC0000';
        add(lay([[-0.02, 0.22], [0.02, 0.22], [0.014, 0.18], [0.042, -0.16], [0, -0.215], [-0.042, -0.16], [-0.014, 0.18]], 0.008, 0.002, 0.004), c, { line: 0.004 });
        for (let k = 0; k < 6; k++) { const y = 0.12 - k * 0.05, hw = 0.014 + (0.18 - y) * 0.078; add(lay([[-hw, y], [hw, y + 0.02], [hw, y + 0.006], [-hw, y - 0.014]], 0.01, 0.0045, 0.002), '#ffffff', { bare: 1 }); }
        break; }
      case 'scarf': {                              // striped, thrown down in a curve
        const cs = HC.scarfColours ? HC.scarfColours(w.scarfColor || '#CC0000') : [w.scarfColor || '#CC0000', '#ffffff', '#224488'], n = 24;
        const p = t => [0.62 * (t - 0.5), 0.1 * Math.sin(t * 5.4)], at = (t, o) => { const a = p(t - 0.01), b = p(t + 0.01), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), q = p(t); return [q[0] - dy / l * o, q[1] + dx / l * o]; };
        for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; add(lay([at(a, 0.055), at(b, 0.055), at(b, -0.055), at(a, -0.055)], 0.018, 0.002, 0.004), cs[(i >> 1) % cs.length], { line: 0.003 }); }
        [0, 1].forEach(e => [-0.045, -0.022, 0, 0.022, 0.045].forEach(o => { const a = at(e, o), b = at(e ? 1.07 : -0.07, o); const g = cyl(0.004, 0.004, Math.hypot(b[0] - a[0], b[1] - a[1]), 6); add(move(g, 0, 0, 0, 0, 0, PI / 2).rotateY(Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, 0.012, -(a[1] + b[1]) / 2), cs[0], { bare: 1 }); }));
        break; }
      case 'backpack': {                           // standing up
        const c = w.packColor || '#006600';
        const slab = (pts, d) => new T.ExtrudeGeometry(shape(pts), { depth: d, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3 });
        const body = both([[0, 0.4], [0.07, 0.395], [0.12, 0.35], [0.14, 0.25], [0.14, 0.02], [0, 0.02]]);
        add(slab(body, 0.12).translate(0, 0, -0.06), c);
        add(slab(both([[0, 0.18], [0.09, 0.18], [0.1, 0.16], [0.1, 0.05], [0, 0.05]]), 0.03).translate(0, 0, -0.11), shade(c, 0.18));
        add(move(bx(0.17, 0.008, 0.006), 0, 0.165, -0.133), '#e8c23a', { bare: 1 }); add(move(bx(0.2, 0.008, 0.006), 0, 0.27, -0.083), '#e8c23a', { bare: 1 });
        add(move(new T.TorusGeometry(0.035, 0.008, 8, 18, PI), 0, 0.415, 0), dk(c), { line: 0.003 });
        for (const k of [-1, 1]) add(move(new T.TorusGeometry(0.13, 0.013, 8, 20, PI).scale(1, 0.5, 1), k * 0.08, 0.21, 0.08, 0, PI / 2, 0), dk(c), { line: 0.003 });
        break; }
      case 'glovesR': case 'glovesL': case 'gloves': {
        const c = w.gloveColor || '#669933';
        add(lay(both([[0, 0.02], [0.044, 0.018], [0.048, -0.03], [0.04, -0.06], [0, -0.062]]), 0.016, 0.002, 0.01), c, { line: 0.0035 });
        [[-0.036, 0.055, 0.14], [-0.012, 0.075, 0.04], [0.013, 0.07, -0.05], [0.037, 0.05, -0.16]].forEach(([x, l, a]) => add(move(new T.CapsuleGeometry(0.0135, l, 5, 12), 0, 0, 0, -PI / 2).translate(0, 0, -l / 2).rotateY(a).translate(x, 0.018, -0.022), c, { line: 0.0035 }));
        add(move(new T.CapsuleGeometry(0.0145, 0.04, 5, 12), 0, 0, 0, -PI / 2).translate(0, 0, -0.02).rotateY(0.95).translate(-0.042, 0.018, 0.012), c, { line: 0.0035 });
        add(lay(both([[0, -0.06], [0.043, -0.058], [0.052, -0.105], [0, -0.108]]), 0.02, 0.002, 0.008), dk(c), { line: 0.0035 });
        [[-0.012, 0.005, 0.017], [0.02, 0.025, 0.013], [0.012, -0.075, 0.012], [-0.03, 0.04, 0.01]].forEach(([x, z, r]) => add(move(ball(r, 0.004, r * 0.8), x, 0.037, z), '#5b3a1e', { bare: 1 }));   // mud
        break; }
      default: return null;
    }
    return G;
  }

  D.renderer = { scene, house, get ready() { return !busy && !nextBox(); } };
})(typeof window !== 'undefined' ? window : globalThis);
