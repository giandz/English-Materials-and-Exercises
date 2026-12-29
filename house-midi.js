/* ══════════════════════════════════════════════════════════════════════════
   house-midi.js — read a MIDI file and have a 3D house character play it:
   for now one pianist at the grand piano (house-character-three.js people,
   house-items-three.js piano), in time with the music, which it plays too.

   Load after house-character.js, house-head-3d.js, house-items-three.js and
   house-character-three.js. three.js is passed in.

     const song = HouseMidi.parse(arrayBuffer)       the notes, tracks, tempo, pedal
     const plan = HouseMidi.analyze(song, { skip })  who plays what: each note given a hand
                  (skip: a Set of track numbers left out; drums are always left out) and an
                  articulation: 'legato', 'staccato' or 'accent' (ARTICULATION, below)
     const piano = HouseMidi.pianist(THREE, crowd, person, plan, { scene })
                  person: a crowd person (crowd.add(character with prop 'piano', { action: null }))
                  The person's action becomes the performance; the piano's keys go down as they
                  are played (set HouseItems3D.liveKeys = true before adding the person, so the
                  piano is built without keys of its own).
     piano.at(seconds)        where the performance is (call every frame, before crowd.update)
     piano.now                what is happening: { L: { art, notes }, R: { … } }
     piano.dispose()
     const synth = HouseMidi.synth(audioContext, { volume })
     synth.play(plan, fromSeconds, rate) → the AudioContext time the song's 0 falls on (scheduled ahead as it goes)
     synth.stop()

   ARTICULATION (per note, from its velocity and its length)
     staccato  short and detached: shorter than 0.2 s and than 0.6 of the time to the hand's next
               note (or any note under 0.11 s): the hand drops from a little height, quickly, and
               springs straight back up, the wrist flicking
     accent    loud: velocity at least max(90, the song's median + 12): the arm lifts high and
               drops its weight into the key, the body leaning into it and the head nodding
     legato    everything else, soft or long: the hand stays close over the keys, presses
               slowly and sinks into the key while it sounds, the wrist low and the body swaying
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  /* ── reading a Standard MIDI File (format 0 or 1; running status; tempo changes; sustain pedal) ── */
  function parse(buf) {
    const b = new Uint8Array(buf); let p = 0;
    const u32 = () => (b[p++] << 24 | b[p++] << 16 | b[p++] << 8 | b[p++]) >>> 0, u16 = () => b[p++] << 8 | b[p++];
    const str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(b[p + i]); p += n; return s; };
    const vlq = () => { let v = 0, c; do { c = b[p++]; v = v * 128 + (c & 127); } while (c & 128 && p < b.length); return v; };
    if (str(4) !== 'MThd') throw new Error('not a MIDI file');
    const hl = u32(), format = u16(), ntr = u16(), div = u16(); p = 8 + hl;
    if (div & 0x8000) throw new Error('SMPTE time is not supported');
    const ppq = div, evs = [], trackInfo = [];
    for (let t = 0; t < ntr && p < b.length; t++) {
      while (p < b.length && str(4) !== 'MTrk') { p += u32(); }
      const len = u32(), end = p + len; let tick = 0, run = 0; const info = { n: t, name: '', programs: new Set(), channels: new Set(), notes: 0 };
      while (p < end) {
        tick += vlq(); let st = b[p];
        if (st & 0x80) p++; else st = run;
        if (st === 0xFF) { const ty = b[p++], l = vlq(), d = b.subarray(p, p + l); p += l;
          if (ty === 0x51 && l === 3) evs.push({ tick, k: 'tempo', us: d[0] << 16 | d[1] << 8 | d[2], tr: t });
          if ((ty === 0x03 || ty === 0x04) && !info.name) info.name = String.fromCharCode(...d).replace(/[^\x20-\x7e]/g, '').trim();
          if (ty === 0x2F) break; continue; }
        if (st === 0xF0 || st === 0xF7) { p += vlq(); continue; }
        run = st; const hi = st & 0xF0, ch = st & 15;
        const a = b[p++], c = (hi === 0xC0 || hi === 0xD0) ? 0 : b[p++];
        if (hi === 0x90 && c > 0) { evs.push({ tick, k: 'on', n: a, v: c, ch, tr: t }); info.notes++; info.channels.add(ch); }
        else if (hi === 0x80 || (hi === 0x90 && c === 0)) evs.push({ tick, k: 'off', n: a, ch, tr: t });
        else if (hi === 0xB0 && a === 64) evs.push({ tick, k: 'ped', on: c >= 64, ch, tr: t });
        else if (hi === 0xC0) { info.programs.add(a); evs.push({ tick, k: 'prog', prog: a, ch, tr: t }); }
      }
      p = end; trackInfo.push(info);
    }
    /* ticks → seconds through the tempo map (a stable sort keeps a track's own order within a tick) */
    evs.sort((x, y) => x.tick - y.tick || (x.k === 'tempo' ? -1 : y.k === 'tempo' ? 1 : 0) || (x.k === 'off' ? -1 : y.k === 'off' ? 1 : 0));
    let us = 500000, lastTick = 0, sec = 0; const tempos = [{ t: 0, bpm: 120 }];
    for (const e of evs) { sec += (e.tick - lastTick) / ppq * us / 1e6; lastTick = e.tick; e.t = sec;
      if (e.k === 'tempo') { us = e.us; tempos.push({ t: sec, bpm: 60e6 / us }); } }
    const notes = [], open = new Map(), pedals = [], prog = new Array(16).fill(0);
    for (const e of evs) {
      if (e.k === 'prog') prog[e.ch] = e.prog;
      else if (e.k === 'on') { const key = e.tr * 2048 + e.ch * 128 + e.n, q = open.get(key);
        if (q && q.length) { const o = q[q.length - 1]; if (o.d == null) o.d = Math.max(0.02, e.t - o.t); }   // (the same key struck again before its release: the first ends here)
        const nt = { t: e.t, d: null, n: e.n, v: e.v, ch: e.ch, tr: e.tr, prog: prog[e.ch] }; notes.push(nt); (q || open.set(key, []).get(key)).push(nt); }
      else if (e.k === 'off') { const q = open.get(e.tr * 2048 + e.ch * 128 + e.n); if (q) { const o = q.find(x => x.d == null); if (o) { o.d = Math.max(0.02, e.t - o.t); q.splice(q.indexOf(o), 1); } } }
      else if (e.k === 'ped') pedals.push({ t: e.t, on: e.on, ch: e.ch, tr: e.tr });
    }
    for (const n of notes) if (n.d == null) n.d = 0.5;
    const duration = notes.reduce((m, n) => Math.max(m, n.t + n.d), 0);
    for (const ti of trackInfo) { ti.drums = ti.channels.size > 0 && [...ti.channels].every(c => c === 9); ti.channels = [...ti.channels]; ti.programs = [...ti.programs]; }
    return { format, ppq, tracks: trackInfo, notes, pedals, tempos, duration };
  }

  /* ── who plays what ── */
  /* the notes a musician plays: of the tracks in o.only (a Set of track numbers) if given, else of all but o.skip; never drums */
  const playable = (song, n) => n.ch !== 9 && !(song.tracks[n.tr] || {}).drums;
  function pick(song, o) { const only = o.only, skip = o.skip || new Set();
    return song.notes.filter(n => playable(song, n) && (only ? only.has(n.tr) : !skip.has(n.tr))).map(n => Object.assign({}, n)).sort((a, b) => a.t - b.t || a.n - b.n); }
  /* the rest of the music (the tracks the musician doesn't play), to be heard with it */
  function others(song, o) { const only = o.only, skip = o.skip || new Set();
    return song.notes.filter(n => playable(song, n) && (only ? !only.has(n.tr) : skip.has(n.tr))).map(n => Object.assign({}, n)).sort((a, b) => a.t - b.t); }
  const artOf = (n, ioi, accentV) => n.d < 0.11 || (n.d < 0.2 && n.d < 0.6 * ioi) ? 'staccato' : n.v >= accentV ? 'accent' : 'legato';
  const accentOf = notes => { const vs = notes.map(n => n.v).sort((a, b) => a - b), med = vs.length ? vs[vs.length >> 1] : 64; return Math.max(90, med + 12); };
  const ARTS = ['legato', 'staccato', 'accent'];
  function analyze(song, o) {
    o = o || {}; const P = global.HouseItems3D.PIANO, notes = pick(song, o);
    /* a note outside the piano's 88 keys is played an octave (or two) in, where it can be */
    for (const n of notes) { n.key = n.n; while (n.key < P.lo) n.key += 12; while (n.key > P.hi) n.key -= 12; }
    const accentV = accentOf(notes);
    /* chords: notes struck within 35 ms of each other */
    const groups = []; for (const n of notes) { const g = groups[groups.length - 1]; if (g && n.t - g.t < 0.035) g.notes.push(n); else groups.push({ t: n.t, notes: [n] }); }
    /* hands: below the split the left, above it the right; a hand spans at most 13 semitones, the split follows the hands */
    let split = 60, cL = 48, cR = 72;
    for (const g of groups) {
      const ks = g.notes.map(n => n.key).sort((a, b) => a - b);
      let L = ks.filter(k => k < split), R = ks.filter(k => k >= split);
      if (!L.length && R.length && R[R.length - 1] - R[0] > 13) { while (R.length > 1 && R[R.length - 1] - R[0] > 13) L.push(R.shift()); }
      if (!R.length && L.length && L[L.length - 1] - L[0] > 13) { while (L.length > 1 && L[L.length - 1] - L[0] > 13) R.unshift(L.pop()); }
      /* a lone note far from where the other hand is: the nearer hand takes it */
      if (ks.length === 1) { const k = ks[0]; if (L.length && Math.abs(k - cR) + 3 < Math.abs(k - cL) && k > cL) { R = L; L = []; } else if (R.length && Math.abs(k - cL) + 3 < Math.abs(k - cR) && k < cR) { L = R; R = []; } }
      const sL = new Set(L);
      for (const n of g.notes) n.hand = sL.has(n.key) ? 'L' : 'R';
      if (L.length) cL = 0.6 * cL + 0.4 * (L[0] + L[L.length - 1]) / 2;
      if (R.length) cR = 0.6 * cR + 0.4 * (R[0] + R[R.length - 1]) / 2;
      if (cR - cL < 10) { const m = (cL + cR) / 2; cL = m - 5; cR = m + 5; }
      split = Math.round((cL + cR) / 2);
    }
    /* each hand's strikes, and each note's articulation */
    const strikes = { L: [], R: [] };
    for (const g of groups) for (const H of ['L', 'R']) { const ns = g.notes.filter(n => n.hand === H); if (ns.length) strikes[H].push({ t: g.t, notes: ns }); }
    const counts = { legato: 0, staccato: 0, accent: 0 };
    for (const H of ['L', 'R']) { const S = strikes[H];
      S.forEach((s, i) => { const next = S[i + 1], ioi = next ? next.t - s.t : 9;
        for (const n of s.notes) { n.art = artOf(n, ioi, accentV); counts[n.art]++; }
        s.d = Math.max(...s.notes.map(n => n.d)); s.v = Math.max(...s.notes.map(n => n.v));
        s.art = s.notes.some(n => n.art === 'accent') ? 'accent' : s.notes.every(n => n.art === 'staccato') ? 'staccato' : s.notes.some(n => n.art === 'legato') ? 'legato' : s.notes[0].art;
        const xs = s.notes.map(n => P.keyX(n.key)); s.x = (Math.min(...xs) + Math.max(...xs)) / 2; s.black = s.notes.every(n => P.black(n.key)) ? 1 : s.notes.some(n => P.black(n.key)) ? 0.5 : 0;
        s.ioi = ioi; }); }
    const pedals = song.pedals.filter(e => e.ch !== 9 && (o.only ? o.only.has(e.tr) : !(o.skip || new Set()).has(e.tr))).sort((a, b) => a.t - b.t);
    const first = notes.length ? notes[0].t : 0, end = notes.reduce((m, n) => Math.max(m, n.t + n.d), 0), rest = others(song, o);
    return { inst: 'piano', notes, rest, start: Math.min(first, rest.length ? rest[0].t : first), end: Math.max(end, rest.reduce((m, n) => Math.max(m, n.t + n.d), 0)), last: end, strikes, pedals, counts, accentV, first, duration: song.duration, tempos: song.tempos };
  }

  /* ── the arms: the rig's own arm chain (house-character-three.js place(), a profile pose: the body turned −90°, the
     drawing's right e1 = −z, toward its viewer v = +x), so the hands can be solved onto the keys cheaply every frame ── */
  const E1 = [0, 0, -1], VV = [1, 0, 0], UP = [0, 1, 0], OUT = [0, 0, 1], DOWN = [0, -1, 0];
  const mv = (R, p) => [R[0][0] * p[0] + R[1][0] * p[1] + R[2][0] * p[2], R[0][1] * p[0] + R[1][1] * p[1] + R[2][1] * p[2], R[0][2] * p[0] + R[1][2] * p[1] + R[2][2] * p[2]];
  const cmp = (R, M) => [mv(R, M[0]), mv(R, M[1]), mv(R, M[2])];
  const rot = A => { const r = A * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    const f = p => { const a = p[0] * E1[0] + p[1] * E1[1] + p[2] * E1[2], b = p[1], w = p[0] * VV[0] + p[1] * VV[1] + p[2] * VV[2];
      const a2 = a * c + b * s, b2 = -a * s + b * c; return [a2 * E1[0] + w * VV[0], b2 + a2 * E1[1] + w * VV[1], a2 * E1[2] + w * VV[2]]; };
    return [f([1, 0, 0]), f([0, 1, 0]), f([0, 0, 1])]; };
  const axis = (u, A) => { const r = A * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), k = 1 - c, [x, y, z] = u;
    return [[c + x * x * k, y * x * k + z * s, z * x * k - y * s], [x * y * k - z * s, c + y * y * k, z * y * k + x * s], [x * z * k + y * s, y * z * k - x * s, c + z * z * k]]; };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]), nrm = a => mul(a, 1 / (len(a) || 1));
  /* the arm (v: shoulder flexion A, swing sw, roll rl, elbow E, wrist W, wrist roll wr) from shoulder point sh in chest frame Rc */
  function armFK(S, Rc, sh, v, sd) {
    let Ru = cmp(Rc, rot(v.A)); if (v.sw) Ru = cmp(Ru, axis(OUT, v.sw)); if (v.rl) Ru = cmp(Ru, axis(UP, v.rl));
    const elbow = add(sh, mv(Ru, [0, -S.UA, 0])), Rf = cmp(Ru, rot(v.E)), wrist = add(elbow, mv(Rf, [0, -S.FA, 0]));
    let Rh = Rf; if (v.wr) Rh = cmp(Rh, axis(UP, v.wr)); Rh = cmp(Rh, rot(v.W));
    return { elbow, wrist, hand: add(wrist, mv(Rh, [0, -20, 0])), palm: cmp(Rh, axis(UP, -sd * 90))[2] };
  }
  function descend(f, v, step, iters) { let c = f(v); step = step.slice();
    for (let it = 0; it < (iters || 60) && Math.max(...step) > 0.03; it++) { let imp = false;
      for (let k = 0; k < v.length; k++) for (const s of [1, -1]) { const u = v.slice(); u[k] += s * step[k]; const cu = f(u); if (cu < c) { v = u; c = cu; imp = true; step[k] *= 1.5; break; } }
      if (!imp) for (let k = 0; k < step.length; k++) step[k] *= 0.5; }
    return v; }
  /* the arm onto a wrist point Wt and a hand point Ht (person-local px), its elbow out and down, the palm down */
  function solveArm(S, Rc, sh, sd, Wt, Ht, pv, palmTo, elbowTo) {
    const UA = S.UA, FA = S.FA;
    let dW = sub(Wt, sh), D = len(dW); const Dc = Math.max(Math.abs(UA - FA) + 2, Math.min(D, UA + FA - 0.5)); if (Dc !== D) { Wt = add(sh, mul(dW, Dc / D)); dW = sub(Wt, sh); D = Dc; }
    const u = nrm(dW), a = (UA * UA - FA * FA + D * D) / (2 * D), r = Math.sqrt(Math.max(0, UA * UA - a * a));
    let pref = nrm(elbowTo ? [sd * elbowTo[0], elbowTo[1], elbowTo[2]] : [sd * 0.45, -1, -0.25]); pref = nrm(sub(pref, mul(u, dot(pref, u))));
    const Ep = add(add(sh, mul(u, a)), mul(pref, r));
    const q = Object.assign({ A: 25, sw: 0, rl: 0, E: 90, W: -55, wr: 0 }, pv);
    const as = descend(v => { const e = armFK(S, Rc, sh, { A: v[0], sw: v[1], rl: 0, E: 0, W: 0 }, sd).elbow, d = sub(e, Ep); return dot(d, d); }, [q.A, q.sw], [4, 4]);
    const re = descend(v => { const w = armFK(S, Rc, sh, { A: as[0], sw: as[1], rl: v[0], E: v[1], W: 0 }, sd).wrist, d = sub(w, Wt); return dot(d, d); }, [q.rl, q.E], [5, 5]);
    const hw = descend(v => { const f = armFK(S, Rc, sh, { A: as[0], sw: as[1], rl: re[0], E: re[1], W: v[0], wr: v[1] }, sd), d = sub(f.hand, Ht); return dot(d, d) + 30 * (1 - dot(f.palm, palmTo || DOWN)) ** 2; }, [q.W, q.wr], [5, 5]);
    return { A: as[0], sw: as[1], rl: re[0], E: re[1], W: hw[0], wr: hw[1] };
  }

  /* ── the performance ── */
  const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const lerp = (a, b, k) => a + (b - a) * k;
  /* how each articulation moves (px over the keys, seconds) */
  const STYLE = {
    legato:   { lift: 3.5, drop: 0.12, sink: 1.2, wrist: 9, rebound: 0, hover: 2.5, nod: 1.5, lean: 1, flick: 0 },
    staccato: { lift: 10,  drop: 0.05, sink: 0,   wrist: 12.5, rebound: 9, hover: 7, nod: 2.5, lean: 0, flick: 14 },
    accent:   { lift: 20,  drop: 0.07, sink: 1.8, wrist: 16, rebound: 3, hover: 6, nod: 7, lean: 6, flick: 6 }
  };
  const BASE = { root: 0, pelvis: 0, torso: -12, neck: -12, hipL: 82, kneeL: -78, ankleL: 86, hipR: 80, kneeR: -62, ankleR: 82 };   // (the right foot forward, on the sustain pedal)
  /* the hands resting on the thighs (person-local px: x the left, y up from the hips, z forward), and the way there from the
     keys: back out from under the piano's key bed first (at the keys' height, to VIA's depth), then down onto the lap */
  const LAP = { H: [14, 6, 50], W: [17, 14, 32] }, VIA = 62;

  function pianist(THREE, crowd, person, plan, o) {
    o = o || {}; const P = global.HouseItems3D.PIANO, S = person.spec, scene = o.scene;
    const hands = { L: { prev: null, x: null }, R: { prev: null, x: null } };
    const st = { t: 0, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } } };
    /* where the strikes are, for looking up quickly */
    const idx = H => { const S2 = plan.strikes[H]; return t => { let lo = 0, hi = S2.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (S2[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; }; };
    const find = { L: idx('L'), R: idx('R') };
    const pedalAt = t => { let on = false; for (const e of plan.pedals) { if (e.t > t) break; on = e.on; } return on; };
    /* the loudness round time t (for the body's lean): the strongest velocity in the last 0.6 s, eased */
    const energyAt = t => { let e = 0; for (const H of ['L', 'R']) { const S2 = plan.strikes[H]; for (let i = find[H](t); i >= 0 && S2[i].t > t - 0.8; i--) e = Math.max(e, S2[i].v / 127 * (1 - (t - S2[i].t) / 0.8)); } return e; };

    /* one hand at time t: [x, height over the keys, depth (0 white … 1 black), wrist height, articulation, pressing] */
    function handAt(H, t) {
      const S2 = plan.strikes[H], i = find[H](t), cur = S2[i], nxt = S2[i + 1];
      const restX = H === 'L' ? P.keyX(48) : P.keyX(72);
      if (!cur && !nxt) return { x: restX, h: 8, z: 0, wr: 12, art: null, press: 0, lap: 1 };
      if (!cur) {   // before its first note: from the lap, up to the keys, over the first note
        const k = smooth((t - (nxt.t - 1.2)) / 0.9), s = STYLE[nxt.art];
        return { x: nxt.x, h: s.lift + 4, z: nxt.black, wr: s.wrist, art: null, press: 0, lap: 1 - k };
      }
      const s = STYLE[cur.art], rel = cur.t + cur.d, since = t - cur.t;
      let x = cur.x, z = cur.black, h, press = 0, wr = s.wrist;
      /* on the key: struck at cur.t (a slight extra dip as it lands), sinking while it sounds; a staccato note springs back at once */
      if (t < rel) { press = 1; h = -s.sink * smooth(since / Math.max(0.05, cur.d)) - 0.8 * Math.exp(-since / 0.04);
        if (cur.art === 'staccato') { const k = smooth(since / Math.max(0.04, cur.d)); h = lerp(-0.6, s.rebound * 0.5, k); }
        wr += cur.art === 'staccato' ? s.flick * smooth(since / 0.08) * 0.5 : 0; }
      else { const k = smooth((t - rel) / 0.12); h = lerp(cur.art === 'staccato' ? s.rebound * 0.5 : -s.sink, s.hover, k);
        if (cur.art === 'staccato') wr += s.flick * (1 - smooth((t - rel) / 0.25)) * 0.7; }
      /* on to the next strike: across (an arc up, the farther the higher) and down into it, as its articulation does */
      if (nxt) { const sn = STYLE[nxt.art], dx = Math.abs(nxt.x - cur.x), travel = Math.min(0.45, 0.07 + dx * 0.0022 + sn.drop), t0 = Math.max(cur.t + Math.min(cur.d, 0.06), nxt.t - travel - sn.drop);
        if (t > t0 && nxt.t - rel < 2.5) { const k = smooth((t - t0) / Math.max(0.02, nxt.t - sn.drop - t0));
          x = lerp(cur.x, nxt.x, k); z = lerp(cur.black, nxt.black, k);
          const top = Math.max(h, sn.lift) + Math.min(14, dx / 7) * Math.sin(Math.PI * Math.min(1, k));   // up over the keys while crossing
          h = lerp(h, top, smooth(k * 2)); wr = lerp(wr, sn.wrist, k);
          if (t > nxt.t - sn.drop) { const kd = (t - (nxt.t - sn.drop)) / sn.drop; h = sn.lift * (1 - (nxt.art === 'accent' ? kd * kd : nxt.art === 'staccato' ? kd : smooth(kd))); press = 0; } }
        else if (nxt.t - rel >= 2.5 && t > rel + 0.6) { const k = smooth((t - rel - 0.6) / 0.8) * (1 - smooth((t - (nxt.t - 1.2)) / 0.9));   // a long rest: the hands go down to the lap
          return { x, h, z, wr, art: null, press: 0, lap: k }; } }
      else if (t > rel + 0.8) { const k = smooth((t - rel - 0.8) / 1.0); return { x, h, z, wr, art: cur.art, press: 0, lap: k }; }
      return { x, h, z, wr, art: t < rel + 0.15 ? cur.art : (nxt && t > nxt.t - 0.15 ? nxt.art : cur.art), press, lap: 0, strike: cur };
    }
    /* the keys, as they go down */
    let keys = null; if (THREE && scene) keys = keyboard(THREE, scene);
    function at(t) {
      st.t = t; const e = energyAt(t), j = Object.assign({}, BASE), x3 = {};
      const hs = { L: handAt('L', t), R: handAt('R', t) };
      /* the hands never cross over: the left stays on its side of the right (+x is the player's left) */
      if (hs.L.x < hs.R.x + 16) { const m = (hs.L.x + hs.R.x) / 2; hs.L.x = m + 8; hs.R.x = m - 8; }
      /* the body: leaning into loud playing and toward the register the hands are in, swaying with legato, the head nodding on accents */
      const cx = (hs.L.x + hs.R.x) / 2, acc = ['L', 'R'].reduce((m, H) => { const s = hs[H].strike; return s && s.art === 'accent' ? Math.max(m, Math.exp(-(t - s.t) / 0.18)) : m; }, 0);
      j.torso = BASE.torso - 6 * e - 5 * acc; x3.torsoTilt = -cx * 0.05; x3.bodyTilt = 1.5 * Math.sin(t * 1.3) * (1 - e);
      j.neck = BASE.neck - 4 * acc - 2 * Math.sin(t * 2.1) * 0.5; x3.headYaw = -cx * 0.06; x3.headTilt = cx * 0.03;
      /* the sustain pedal, under the right foot */
      const ped = pedalAt(t); j.ankleR = BASE.ankleR - (ped ? 6 : 0);   // (the toes go down; the heel stays on the floor)
      /* the chest and shoulders in this lean (the rig's own placing), then each arm solved onto its hand */
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, low = g0.low, top = low + P.top;
      for (const [H, sd] of [['L', 1], ['R', -1]]) {
        const h = hs[H], sh = g0.pts['shoulder' + H], hz = lerp(90, 106, h.z);
        let Ht = [h.x, top + 3 + h.h, hz], Wt = [h.x - sd * 1.5, Ht[1] + h.wr, hz - 16];
        if (h.lap > 0) {   // to the lap and back: out from under the key bed, then down (never through the piano)
          const k1 = smooth(Math.min(1, h.lap * 2)), k2 = smooth(Math.max(0, h.lap * 2 - 1));
          const LH = [sd * LAP.H[0], LAP.H[1], LAP.H[2]], LW = [sd * LAP.W[0], LAP.W[1], LAP.W[2]], up = Math.max(Ht[1], top + 6);
          const MH = [lerp(Ht[0], LH[0], 0.5), up, VIA], MW = [lerp(Wt[0], LW[0], 0.5), up + 10, VIA - 17];
          Ht = [0, 1, 2].map(i => lerp(lerp(Ht[i], MH[i], k1), LH[i], k2)); Wt = [0, 1, 2].map(i => lerp(lerp(Wt[i], MW[i], k1), LW[i], k2));
        }
        const v = solveArm(S, Rc, sh, sd, Wt, Ht, hands[H].prev);
        hands[H].prev = v;
        j['shoulder' + H] = v.A; j['elbow' + H] = v.E; j['wrist' + H] = v.W;
        x3['shoulder' + H + 'Swing'] = v.sw; x3['arm' + H + 'Roll'] = v.rl; x3['wrist' + H + 'Roll'] = v.wr;
        st.now[H] = { art: h.lap > 0.5 ? null : h.art, notes: h.press && h.strike ? h.strike.notes : [] };
      }
      st.pose = { j, turn: -90, x3, head: 'left' };
      if (keys) keys.update(person, plan, t);
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, dispose() { if (keys) keys.dispose(); }, keys };
  }

  /* ── the piano's keys, drawn here so they can go down: one InstancedMesh, placed with the piano (the person's prop) ── */
  function keyboard(THREE, scene) {
    const P = global.HouseItems3D.PIANO, K = global.HouseCharacterThree.METRES_PER_PX, N = P.hi - P.lo + 1;
    const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, -0.5, 0.5);   // (its origin the top of its front edge)
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mesh = new THREE.InstancedMesh(geo, mat, N); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false;
    const edge = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0.5), new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.BackSide }), N); edge.frustumCulled = false;
    scene.add(mesh, edge);
    const white = new THREE.Color('#f7f5ef'), black = new THREE.Color('#1c1c1c'), c = new THREE.Color();
    const TINT = { L: new THREE.Color('#4f9dff'), R: new THREE.Color('#ff9440') }, ART = { legato: 0.7, staccato: 0.8, accent: 0.95 };
    const down = new Float32Array(N), last = new Array(N), off = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), yaxis = new THREE.Vector3(0, 1, 0);
    const toW = global.HouseCharacterThree.toWorld;
    function update(person, plan, t) {
      const pl = person.placed; if (!pl) return;
      /* which keys are down at t, by whom and how */
      const on = new Map();
      for (const H of ['L', 'R']) for (const s of plan.strikes[H]) { if (s.t > t) break; if (s.t + s.d + 0.03 < t) continue; for (const n of s.notes) if (t < n.t + n.d) on.set(n.key, [H, n.art, t - n.t]); }
      const yaw = Math.atan2(pl.sy, pl.cy); q.setFromAxisAngle(yaxis, yaw);
      for (let n = P.lo; n <= P.hi; n++) { const i = n - P.lo, b = P.black(n), hit = on.get(n);
        const target = hit ? (hit[1] === 'staccato' ? 2.4 : hit[1] === 'accent' ? 3.4 : 2.8) : 0;   // (px: a key goes down about 1 cm)
        down[i] += (target - down[i]) * (hit ? 0.6 : 0.35);
        const w = b ? P.blk.w : P.w - 0.45, h = b ? P.blk.h + 6 : P.white.h - 0.6, d = b ? P.blk.z1 - P.blk.z0 : P.white.z1 - P.white.z0;
        const z0 = b ? P.blk.z0 : P.white.z0, ytop = (b ? P.top + P.blk.h : P.top) - down[i];
        const wp = toW(pl, [P.keyX(n), pl.g.low + ytop, z0]);
        ps.set(wp[0], wp[1], wp[2]); sc.set(w * K, h * K, d * K);
        m.compose(ps, q, sc); mesh.setMatrixAt(i, m);
        sc.set(w * K + 0.0012, h * K + 0.0012, d * K + 0.0012); ps.y += 0.0006; ps.add(off.set(0, 0, -0.0006).applyQuaternion(q)); m.compose(ps, q, sc); edge.setMatrixAt(i, m);
        /* a key that is down: tinted with its hand's colour, the stronger the louder the articulation, fading as it comes up */
        c.copy(b ? black : white); if (hit) c.lerp(TINT[hit[0]], ART[hit[1]]); else if (down[i] > 0.05) c.lerp(TINT[last[i] || 'R'], Math.min(1, down[i] / 2.8) * 0.6); if (hit) last[i] = hit[0]; mesh.setColorAt(i, c);
      }
      mesh.instanceMatrix.needsUpdate = true; edge.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return { update, mesh, dispose() { scene.remove(mesh, edge); geo.dispose(); mat.dispose(); edge.geometry.dispose(); edge.material.dispose(); } };
  }

  /* ── the sound: a light piano of the page's own (WebAudio), so the performance and the music keep together ── */
  function synth(ctx, o) {
    o = o || {}; const master = ctx.createGain(); master.gain.value = o.volume != null ? o.volume : 0.7;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; master.connect(comp); comp.connect(ctx.destination);
    /* the tone: a hammered string's partials, falling off and slightly stretched; brighter for a harder blow (a filter) */
    const amps = new Float32Array(17), ph = new Float32Array(17); for (let k = 1; k < 17; k++) amps[k] = 1 / Math.pow(k, 1.35) * (k === 1 ? 1 : k % 7 === 0 ? 0.25 : 1);
    const wave = ctx.createPeriodicWave(ph, amps);
    /* a steel-string guitar: plucked a fifth of the way along, so brighter partials, every fifth one missing */
    const ga = new Float32Array(25); for (let k = 1; k < 25; k++) ga[k] = Math.abs(Math.sin(Math.PI * k / 5.3)) / Math.pow(k, 0.95);
    const gwave = ctx.createPeriodicWave(new Float32Array(25), ga);
    let voices = [], timer = null, plan = null, t0 = 0, rate = 1, idx = 0, pedal = [];
    const hz = n => 440 * Math.pow(2, (n - 69) / 12);
    function voice(n, v, when, dur, inst, gain) {
      const gtr = inst === 'guitar', f = hz(n), vel = v / 127, g = ctx.createGain(), lp = ctx.createBiquadFilter(), os = ctx.createOscillator(), o2 = ctx.createOscillator(), g2 = ctx.createGain();
      os.setPeriodicWave(gtr ? gwave : wave); os.frequency.value = f; o2.setPeriodicWave(gtr ? gwave : wave); o2.frequency.value = f * (gtr ? 1.0009 : 1.0018); g2.gain.value = gtr ? 0.25 : 0.45;   // two strings, a touch apart (the shimmer)
      lp.type = 'lowpass'; const bright = Math.min(14000, f * (gtr ? 5 + 10 * vel : 3 + 9 * vel) + 400); lp.frequency.setValueAtTime(bright, when); lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.5, 300), when + (gtr ? 0.35 + 0.6 * (1 - n / 100) : 1.5 + 2 * (1 - n / 108))); lp.Q.value = gtr ? 1.2 : 0.4;
      const peak = (gain || 1) * 0.16 * Math.pow(vel, 1.6) * (n < 40 ? 1.2 : n > 84 ? 0.8 : 1), decay = gtr ? 0.35 + 2.2 * Math.pow(Math.max(0, 1 - (n - 40) / 50), 1.3) : 0.6 + 4.5 * Math.pow(1 - (n - 21) / 88, 1.6);   // low strings ring longer
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(peak, when + 0.004); g.gain.setTargetAtTime(peak * 0.35, when + 0.004, 0.12); g.gain.setTargetAtTime(0.0001, when + 0.25, decay);
      const off = when + dur;
      g.gain.setTargetAtTime(0.0001, Math.max(off, when + 0.03), 0.07 + 0.05 * (1 - n / 108));   // the damper
      os.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(master);
      os.start(when); o2.start(when); const stopAt = off + 0.8; os.stop(stopAt); o2.stop(stopAt);
      const vo = { os, o2, g, stopAt }; voices.push(vo); os.onended = () => { voices = voices.filter(x => x !== vo); g.disconnect(); };
    }
    /* how long a note really sounds: held on by the sustain pedal until it lifts */
    const heldTo = (nt) => { let end = nt.t + nt.d, on = false; for (const e of pedal) { if (e.t <= end) { on = e.on; continue; } if (on && !e.on) return e.t; if (!on) break; on = e.on; }
      return on ? Math.max(end, nt.t + 4) : end; };
    /* what plays: the musician's notes (their instrument, the sustain pedal, a guitar's strum spread: nt.off) and, if wanted, the
       other tracks (as a piano, a little softer) */
    let parts = [];
    function pump() {
      const now = ctx.currentTime, horizon = now + 0.6;
      for (const q of parts) while (q.i < q.notes.length) { const nt = q.notes[q.i], at = nt.t + (nt.off || 0), when = t0 + at / rate; if (when > horizon) break;
        if (when >= now - 0.02) voice(nt.n, nt.v, Math.max(now, when), ((q.ped ? heldTo(nt) : nt.t + nt.d) - nt.t) / rate, q.inst, q.gain); q.i++; }
    }
    function play(p, from, r, withRest) {
      stop(); plan = p; rate = r || 1; pedal = p.pedals; t0 = ctx.currentTime + 0.12 - (from || 0) / rate;
      parts = [{ notes: plan.notes, inst: plan.inst, ped: true, gain: 1, i: 0 }]; if (withRest !== false && plan.rest && plan.rest.length) parts.push({ notes: plan.rest, inst: 'piano', ped: false, gain: 0.7, i: 0 });
      for (const q of parts) while (q.i < q.notes.length && q.notes[q.i].t + (q.notes[q.i].off || 0) < (from || 0) - 0.001) q.i++;
      pump(); timer = setInterval(pump, 120); return t0;
    }
    function stop() { if (timer) clearInterval(timer); timer = null; const now = ctx.currentTime;
      for (const v of voices) { try { v.g.gain.cancelScheduledValues(now); v.g.gain.setTargetAtTime(0, now, 0.03); v.os.stop(now + 0.15); v.o2.stop(now + 0.15); } catch (e) {} } }
    return { play, stop, master, set volume(v) { master.gain.value = v; }, get volume() { return master.gain.value; } };
  }


  /* ══ the guitarist: seated, an acoustic guitar on the right thigh (house-items-three.js prop 'guitarist', GUITAR) ══
     Every note is given a string and a fret (standard tuning, E2–E4 open; frets up to 19), a chord fingered in one hand
     position (four frets, open strings free) near the last one. The left hand goes to that position on the neck and presses;
     the right hand strums a chord (three notes or more: down, and down and up in turn when they come quickly) or plucks one or two
     notes. Articulation as for the piano (artOf), played the guitar's way:
       legato    the right hand close over the strings, a gentle stroke; the left hand stays pressed till the note ends
       staccato  a quick, short stroke from a little height, then the palm comes down on the strings by the bridge to
                 stop them; the left hand lifts off the strings at once
       accent    a big stroke from high over the strings, the arm swinging through; the left hand shakes the note (vibrato),
                 the body leans in and the head nods */
  const GSTYLE = {
    legato:   { lift: 3,  swing: 7,  dur: 0.07, follow: 3, mute: 0, vib: 0,   nod: 1.5 },
    staccato: { lift: 6,  swing: 8,  dur: 0.035, follow: 2, mute: 1, vib: 0,  nod: 2.5 },
    accent:   { lift: 13, swing: 13, dur: 0.05, follow: 9, mute: 0, vib: 1.3, nod: 7 }
  };
  const GBASE = { root: 0, pelvis: 0, torso: -9, neck: -20, hipL: 86, kneeL: -86, ankleL: 90, hipR: 86, kneeR: -86, ankleR: 90 };
  /* a chord's fingering: each note on its own string; fretted notes within frets p … p+3 (p ≥ 1), open strings anywhere */
  function finger(keys, G, prevP) {
    const T = G.TUNING, F = G.frets; let best = null;
    for (let p = 1; p <= F - 3; p++) {
      const used = new Array(6).fill(false), as = [];
      let miss = 0, cost = Math.abs(p - prevP) * 0.6;
      for (const k of keys.slice().sort((a, b) => b - a)) {   // (the highest first: it gets the highest string it can)
        let pickS = -1, pickF = 0;
        for (let s = 5; s >= 0; s--) { if (used[s]) continue; const f = k - T[s]; if (f === 0 || (f >= p && f <= p + 3)) { pickS = s; pickF = f; break; } }
        if (pickS < 0) { miss++; continue; } used[pickS] = true; as.push({ key: k, s: pickS, f: pickF });
      }
      cost += miss * 20;
      if (!best || cost < best.cost) best = { p, as, cost, miss };
    }
    return best;
  }
  function analyzeGuitar(song, o) {
    o = o || {}; const G = global.HouseItems3D.GUITAR(0), T = G.TUNING, notes = pick(song, o), accentV = accentOf(notes);
    const lo = T[0], hi = T[5] + G.frets;
    for (const n of notes) { n.key = n.n; while (n.key < lo) n.key += 12; while (n.key > hi) n.key -= 12; }
    const groups = []; for (const n of notes) { const g = groups[groups.length - 1]; if (g && n.t - g.t < 0.035) g.notes.push(n); else groups.push({ t: n.t, notes: [n] }); }
    let prevP = 2; const strikes = [], counts = { legato: 0, staccato: 0, accent: 0 };
    groups.forEach((g, i) => {
      /* at most six notes, one a string: the lowest and highest kept, then the loudest */
      let ns = g.notes.slice(); if (ns.length > 6) ns = [ns[0], ...ns.slice(1, -1).sort((a, b) => b.v - a.v).slice(0, 4), ns[ns.length - 1]];
      const fg = finger([...new Set(ns.map(n => n.key))], G, prevP), at = new Map(fg.as.map(a => [a.key, a]));
      for (const n of ns) { const a = at.get(n.key); n.s = a ? a.s : null; n.f = a ? a.f : null; }
      const fretted = fg.as.filter(a => a.f > 0); if (fretted.length) prevP = fg.p;
      const next = groups[i + 1], ioi = next ? next.t - g.t : 9;
      for (const n of ns) { n.art = artOf(n, ioi, accentV); counts[n.art]++; }
      const ss = ns.filter(n => n.s != null).map(n => n.s), sMin = ss.length ? Math.min(...ss) : 2, sMax = ss.length ? Math.max(...ss) : 3;
      const art = ns.some(n => n.art === 'accent') ? 'accent' : ns.every(n => n.art === 'staccato') ? 'staccato' : 'legato';
      strikes.push({ t: g.t, notes: ns, d: Math.max(...ns.map(n => n.d)), v: Math.max(...ns.map(n => n.v)), art, ioi, p: prevP, fretted: fretted.length > 0,
        sMin, sMax, fs: fretted.length ? fretted.reduce((m, a) => m + a.s, 0) / fretted.length : (sMin + sMax) / 2, strum: ss.length >= 3 });
      g.kept = ns;
    });
    /* strums: down, and when they come quickly (within 0.34 s) down and up in turn; the strings sound one after
       another as the hand crosses them (nt.off: low to high going down, high to low going up) */
    let down = true;
    strikes.forEach((s, i) => { const prev = strikes[i - 1];
      s.dir = s.strum ? (prev && prev.strum && s.t - prev.t < 0.34 ? -prev.dir : 1) : 1;
      const sp = GSTYLE[s.art].dur / Math.max(1, s.sMax - s.sMin);
      for (const n of s.notes) n.off = s.strum && n.s != null ? (s.dir > 0 ? n.s - s.sMin : s.sMax - n.s) * sp : 0; });
    const kept = groups.flatMap(g => g.kept), rest = others(song, o);
    const first = kept.length ? kept[0].t : 0, last = kept.reduce((m, n) => Math.max(m, n.t + n.d), 0);
    return { inst: 'guitar', notes: kept, rest, strikes, pedals: [], counts, accentV, first, last, start: Math.min(first, rest.length ? rest[0].t : first),
      end: Math.max(last, rest.reduce((m, n) => Math.max(m, n.t + n.d), 0)), duration: song.duration, tempos: song.tempos };
  }

  function guitarist(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, scene = o.scene, ST = plan.strikes;
    const st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } } }, prev = { L: null, R: null };
    const find = t => { let lo = 0, hi = ST.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ST[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
    let strings = null; if (THREE && scene) strings = stringLines(THREE, scene);
    function at(t) {
      const j = Object.assign({}, GBASE), x3 = {};
      const i = find(t), cur = ST[i], nxt = ST[i + 1];
      /* the body: leaning in on accents, a little sway, the head down to the fretting hand */
      let acc = 0; for (let k = i; k >= 0 && ST[k].t > t - 0.5; k--) if (ST[k].art === 'accent') acc = Math.max(acc, Math.exp(-(t - ST[k].t) / 0.18));
      j.torso = GBASE.torso - 6 * acc; j.neck = GBASE.neck - 5 * acc; x3.bodyTilt = 1.2 * Math.sin(t * 1.4); x3.headYaw = 16; x3.headTilt = -4;   // (looking down to the fretting hand, on the player's left)
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, low = g0.low, hipH = Math.max(0, Math.round(-low / 8) * 8);
      const Gp = global.HouseItems3D.GUITAR(hipH), W = v => { const q = Gp.at(v); return [q[0], q[1] + low, q[2]]; };   // guitar units → person-local
      const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      /* where the hands are going: the rest (lap) amount, before the first strike and after the last */
      let lap = 0;
      if (!cur) lap = nxt ? 1 - smooth((t - (nxt.t - 1.2)) / 0.9) : 1;
      else if (!nxt && t > cur.t + cur.d + 0.8) lap = smooth((t - cur.t - cur.d - 0.8) / 1.0);
      else if (nxt && nxt.t - (cur.t + cur.d) > 2.5) lap = smooth((t - cur.t - cur.d - 0.6) / 0.8) * (1 - smooth((t - (nxt.t - 1.2)) / 0.9));
      /* ── the left hand: on the neck at the strike's position ── */
      const pos = s => s ? s.p + 1.2 : 2.2, sNow = cur || nxt;
      let fp = pos(sNow), fs = sNow ? sNow.fs : 2.5, lift = 0, vib = 0;
      if (cur) { const s = GSTYLE[cur.art], rel = cur.t + cur.d;
        if (!cur.fretted) lift = 4;
        else if (t > rel) lift = cur.art === 'staccato' ? 4 * smooth((t - rel) / 0.05) : 3 * smooth((t - rel) / 0.15);
        if (s.vib && t < rel && t > cur.t + 0.12) vib = s.vib * Math.sin((t - cur.t) * 2 * Math.PI * 6);
        if (nxt) { const shift = Math.min(0.14, Math.max(0.05, (nxt.t - rel) * 0.8)), k = smooth((t - (nxt.t - shift)) / shift);
          if (k > 0) { fp = pos(cur) + (pos(nxt) - pos(cur)) * k; fs = cur.fs + (nxt.fs - cur.fs) * k; lift = Math.max(lift, Math.abs(pos(nxt) - pos(cur)) > 0.5 ? 4 * Math.sin(Math.PI * k) : 0); if (k > 0.85 && nxt.fretted) lift *= (1 - k) / 0.15; } } }
      else lift = 4;
      { const yF = Gp.fret(Math.max(0.4, fp)) + vib, x = Gp.string(fs, yF), z = Gp.stringZ(yF) + 1.6 + lift;
        let Ht = W([x, yF, z]), Wt = W([x + 13, yF - 3, z - 15]);
        const palm = nrm([-Gp.ax[0] * 0.6 + Gp.n[0] * -0.2, -Gp.ax[1] * 0.6 + Gp.n[1] * -0.2, -Gp.ax[2] * 0.6 + Gp.n[2] * -0.2]);
        if (lap > 0) { const L = [26, 4, 46], LW = [24, 12, 28]; Ht = Ht.map((v, k) => lerp(v, L[k], smooth(lap))); Wt = Wt.map((v, k) => lerp(v, LW[k], smooth(lap))); }
        const v = solveArm(S, Rc, g0.pts.shoulderL, 1, Wt, Ht, prev.L, lap > 0.5 ? DOWN : palm, [0.15, -1, 0.15]); prev.L = v;
        j.shoulderL = v.A; j.elbowL = v.E; j.wristL = v.W; x3.shoulderLSwing = v.sw; x3.armLRoll = v.rl; x3.wristLRoll = v.wr; }
      /* ── the right hand: over the strings between the sound hole and the bridge ── */
      { const yR = Gp.soundhole - 16; let across = 2.5, up = 4, along = 0, mute = 0;
        if (cur) { const s = GSTYLE[cur.art], dt = t - cur.t, span = cur.strum ? (cur.sMax - cur.sMin) + 2 : 1;
          const a0 = cur.strum ? (cur.dir > 0 ? cur.sMin - 1 : cur.sMax + 1) : cur.sMin, a1 = cur.strum ? (cur.dir > 0 ? cur.sMax + 1 : cur.sMin - 1) : cur.sMin + 0.8;
          if (dt < s.dur + 0.02) { const k = smooth(dt / (s.dur + 0.02)); across = lerp(a0, a1, k); up = 0.6; }   // the stroke, through the strings
          else { const k = smooth((dt - s.dur) / 0.14); across = lerp(a1, a1 + (cur.dir > 0 ? 1 : -1) * s.follow * 0.25, k); up = lerp(0.6, s.lift * 0.5 + 1, k); along = -s.follow * 0.3 * k; }
          if (s.mute && t > cur.t + cur.d) { mute = smooth((t - cur.t - cur.d) / 0.06) * (1 - smooth((t - cur.t - cur.d - 0.25) / 0.1)); }
          if (nxt) { const sn = GSTYLE[nxt.art], prep = Math.min(0.16, Math.max(0.05, (nxt.t - cur.t) * 0.6)), k = smooth((t - (nxt.t - prep)) / prep);
            if (k > 0) { const b0 = nxt.strum ? (nxt.dir > 0 ? nxt.sMin - 1 : nxt.sMax + 1) : nxt.sMin; across = lerp(across, b0 - (nxt.strum ? nxt.dir * 0.6 : 0), k);
              up = k < 0.7 ? lerp(up, sn.lift, smooth(k / 0.7)) : lerp(sn.lift, 0.6, (nxt.art === 'accent' ? ((k - 0.7) / 0.3) ** 2 : smooth((k - 0.7) / 0.3)));   // up, then down into the strings
              along = lerp(along, 0, k); mute *= 1 - k; } } }
        else if (nxt) { across = nxt.strum ? nxt.sMin - 1 : nxt.sMin; up = GSTYLE[nxt.art].lift; }
        /* the strings' x across at this point along the guitar: 0 the low E … 5 the high e, and beyond them */
        const yH = mute > 0 ? lerp(yR + along, Gp.bridge + 6, mute) : yR + along, x = Gp.string(Math.max(0, Math.min(5, across)), yH) + (across - Math.max(0, Math.min(5, across))) * 4 + (across - 2.5) * 2.6, z = Gp.stringZ(yH) + 1.5 + up * (1 - mute) - 0.8 * mute;
        let Ht = W([x, yH, z]), Wt = W([x - 15, yH + 7, z + 11]);   // (the wrist above the strings, the forearm over the guitar's top)
        if (lap > 0) { const L = W([4, Gp.bridge + 4, 16]), LW = W([-12, Gp.bridge + 14, 24]); Ht = Ht.map((v, k) => lerp(v, L[k], smooth(lap))); Wt = Wt.map((v, k) => lerp(v, LW[k], smooth(lap))); }   // at rest: on the guitar's top by the bridge
        const v = solveArm(S, Rc, g0.pts.shoulderR, -1, Wt, Ht, prev.R, nrm(Gp.n.map(c => -c)), [0.85, -0.3, 0.55]); prev.R = v;   // (the elbow out over the guitar's edge)
        j.shoulderR = v.A; j.elbowR = v.E; j.wristR = v.W; x3.shoulderRSwing = v.sw; x3.armRRoll = v.rl; x3.wristRRoll = v.wr; }
      const sounding = cur ? cur.notes.filter(n => t < n.t + n.d && t >= n.t + (n.off || 0)) : [];
      st.now = { L: { art: lap > 0.5 || !cur ? null : cur.art, notes: cur && cur.fretted && t < cur.t + cur.d ? cur.notes.filter(n => n.f > 0) : [] },
                 R: { art: lap > 0.5 || !cur ? null : cur.art, notes: sounding } };
      st.pose = { j, turn: -90, x3, head: 'left' };
      if (strings) strings.update(person, plan, t, Gp);
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, dispose() { if (strings) strings.dispose(); } };
  }
  /* the six strings drawn over the guitar's own, lit while they sound and shaking a little */
  function stringLines(THREE, scene) {
    const geo = new THREE.BufferGeometry(), pos = new Float32Array(6 * 2 * 3 * 4), col = new Float32Array(pos.length);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }), lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; scene.add(lines);
    const toW = global.HouseCharacterThree.toWorld, base = new THREE.Color('#d8d2c0'), hot = { legato: new THREE.Color('#47c98a'), staccato: new THREE.Color('#ffc233'), accent: new THREE.Color('#ff5a4a') };
    function update(person, plan, t, Gp) {
      const pl = person.placed; if (!pl) return; const low = pl.g.low;
      const on = new Array(6).fill(null);
      for (let k = plan.strikes.length - 1; k >= 0; k--) { const s = plan.strikes[k]; if (s.t > t) continue; if (s.t + s.d + 2 < t) break;
        for (const n of s.notes) if (n.s != null && !on[n.s] && t >= n.t + (n.off || 0) && t < n.t + n.d) on[n.s] = [n, t - n.t - (n.off || 0)]; }
      let o = 0;
      for (let s = 0; s < 6; s++) {
        const hit = on[s], yN = hit && hit[0].f > 0 ? Gp.fret(hit[0].f) + 2 : Gp.nut, amp = hit ? 0.5 * Math.exp(-hit[1] * 3) : 0, NS = 4;
        for (let q = 0; q < NS; q++) for (const e of [q, q + 1]) { const u = e / NS, y = yN + (Gp.bridge - yN) * u, w = amp * Math.sin(Math.PI * u) * Math.sin(t * 90 + s);
          const p = Gp.at([Gp.string(s, y) + w, y, Gp.stringZ(y) + 0.25]), wp = toW(pl, [p[0], p[1] + low, p[2]]);
          pos[o] = wp[0]; pos[o + 1] = wp[1]; pos[o + 2] = wp[2]; const c = hit ? hot[hit[0].art] : base; col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b; o += 3; }
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    }
    return { update, dispose() { scene.remove(lines); geo.dispose(); mat.dispose(); } };
  }

  /* the guitarist's stool and guitar is a 3D-only prop (house-items-three.js): house-character.js must know its name to keep it */
  { const HC = global.HouseCharacter; if (HC && HC.PROPS && !HC.PROPS.guitarist) HC.PROPS.guitarist = { label: 'Stool and guitar (playing, 3D)', col: '#D2A26A', only3d: true }; }
  global.HouseMidi = { parse, analyze, pianist, analyzeGuitar, guitarist, synth, keyboard, GSTYLE, ARTS, STYLE, BASE, _armFK: armFK, _solveArm: solveArm };
})(typeof window !== 'undefined' ? window : globalThis);
