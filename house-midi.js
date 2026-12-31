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

  /* ── reading a Standard MIDI File (format 0 or 1; running status; tempo changes; the pedals: sustain CC64, sostenuto
     CC66, soft CC67, and expression CC11 (an organ's swell pedal); key and time signatures) ──
     → { format, ppq, tracks, notes, pedals (CC64 as { t, on }), cc: { 64, 66, 67, 11: [{ t, v (0…1), ch, tr }] },
         keySigs: [{ t, sf (sharps +, flats −), minor }], timeSigs: [{ t, num, den }], tempos, duration } */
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
          if (ty === 0x59 && l === 2) evs.push({ tick, k: 'key', sf: d[0] > 127 ? d[0] - 256 : d[0], minor: d[1] === 1, tr: t });
          if (ty === 0x58 && l >= 2) evs.push({ tick, k: 'time', num: d[0], den: 1 << d[1], tr: t });
          if ((ty === 0x03 || ty === 0x04) && !info.name) info.name = String.fromCharCode(...d).replace(/[^\x20-\x7e]/g, '').trim();
          if (ty === 0x05 || ty === 0x01) { let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(d); } catch (e) { s = String.fromCharCode(...d); }   // (lyrics, and karaoke text: a syllable at its note)
            if (!(ty === 0x01 && /^@/.test(s))) evs.push({ tick, k: 'lyr', text: s, ty, tr: t }); }
          if (ty === 0x2F) break; continue; }
        if (st === 0xF0 || st === 0xF7) { p += vlq(); continue; }
        run = st; const hi = st & 0xF0, ch = st & 15;
        const a = b[p++], c = (hi === 0xC0 || hi === 0xD0) ? 0 : b[p++];
        if (hi === 0x90 && c > 0) { evs.push({ tick, k: 'on', n: a, v: c, ch, tr: t }); info.notes++; info.channels.add(ch); }
        else if (hi === 0x80 || (hi === 0x90 && c === 0)) evs.push({ tick, k: 'off', n: a, ch, tr: t });
        else if (hi === 0xB0 && a === 64) evs.push({ tick, k: 'ped', on: c >= 64, v: c / 127, ch, tr: t });
        else if (hi === 0xB0 && (a === 66 || a === 67 || a === 11)) evs.push({ tick, k: 'cc', num: a, v: c / 127, ch, tr: t });
        else if (hi === 0xC0) { info.programs.add(a); evs.push({ tick, k: 'prog', prog: a, ch, tr: t }); }
        else if (hi === 0xE0) evs.push({ tick, k: 'bend', v: ((c << 7 | a) - 8192) / 8192, ch, tr: t });   // (the pitch wheel: −1 … +1, two semitones each way)
      }
      p = end; trackInfo.push(info);
    }
    /* ticks → seconds through the tempo map (a stable sort keeps a track's own order within a tick) */
    evs.sort((x, y) => x.tick - y.tick || (x.k === 'tempo' ? -1 : y.k === 'tempo' ? 1 : 0) || (x.k === 'off' ? -1 : y.k === 'off' ? 1 : 0));
    let us = 500000, lastTick = 0, sec = 0; const tempos = [{ t: 0, bpm: 120 }];
    for (const e of evs) { sec += (e.tick - lastTick) / ppq * us / 1e6; lastTick = e.tick; e.t = sec;
      if (e.k === 'tempo') { us = e.us; tempos.push({ t: sec, bpm: 60e6 / us }); } }
    const notes = [], open = new Map(), pedals = [], prog = new Array(16).fill(0), cc = { 64: [], 66: [], 67: [], 11: [] }, keySigs = [], timeSigs = [], lyr = [], bends = [];
    for (const e of evs) {
      if (e.k === 'prog') prog[e.ch] = e.prog;
      else if (e.k === 'on') { const key = e.tr * 2048 + e.ch * 128 + e.n, q = open.get(key);
        if (q && q.length) { const o = q[q.length - 1]; if (o.d == null) o.d = Math.max(0.02, e.t - o.t); }   // (the same key struck again before its release: the first ends here)
        const nt = { t: e.t, d: null, n: e.n, v: e.v, ch: e.ch, tr: e.tr, prog: prog[e.ch] }; notes.push(nt); (q || open.set(key, []).get(key)).push(nt); }
      else if (e.k === 'off') { const q = open.get(e.tr * 2048 + e.ch * 128 + e.n); if (q) { const o = q.find(x => x.d == null); if (o) { o.d = Math.max(0.02, e.t - o.t); q.splice(q.indexOf(o), 1); } } }
      else if (e.k === 'ped') { pedals.push({ t: e.t, on: e.on, ch: e.ch, tr: e.tr }); cc[64].push({ t: e.t, v: e.on ? 1 : 0, ch: e.ch, tr: e.tr }); }
      else if (e.k === 'cc') cc[e.num].push({ t: e.t, v: e.num === 11 ? e.v : e.v >= 0.5 ? 1 : 0, ch: e.ch, tr: e.tr });
      else if (e.k === 'key') keySigs.push({ t: e.t, sf: e.sf, minor: e.minor });
      else if (e.k === 'time') timeSigs.push({ t: e.t, num: e.num, den: e.den });
      else if (e.k === 'lyr') lyr.push({ t: e.t, text: e.text, ty: e.ty, tr: e.tr });
      else if (e.k === 'bend') bends.push({ t: e.t, v: e.v, ch: e.ch, tr: e.tr });
    }
    /* the lyrics: the lyric events (type 5) if there are any, else the text events (as karaoke files have them) */
    const lyrics = lyr.some(l => l.ty === 5) ? lyr.filter(l => l.ty === 5) : lyr.filter(l => l.text.replace(/[\\/\s]/g, '').length && l.text.length < 24);
    for (const n of notes) if (n.d == null) n.d = 0.5;
    const duration = notes.reduce((m, n) => Math.max(m, n.t + n.d), 0);
    for (const ti of trackInfo) { ti.drums = ti.channels.size > 0 && [...ti.channels].every(c => c === 9); ti.channels = [...ti.channels]; ti.programs = [...ti.programs]; }
    /* a track holding several instruments, each on its own channel (a type-0 file, or a track carrying a whole section):
       a part for each channel, numbered after the tracks and named for the track, the channel and its instrument, its
       notes, pedals, controllers and pitch bends moved to it (each note keeps its track as tr0); the track keeps the list of
       its parts (choosing it chooses them all) and lists no notes of its own */
    for (const ti of trackInfo.slice()) { if (ti.channels.length < 2) continue; ti.parts = [];
      for (const ch of ti.channels.slice().sort((a, b) => a - b)) { const mine = notes.filter(n => n.tr === ti.n && n.ch === ch); if (!mine.length) continue;
        const k = trackInfo.length, cnt = {}; for (const n of mine) cnt[n.prog] = (cnt[n.prog] || 0) + 1; const main = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
        trackInfo.push({ n: k, name: (ti.name ? ti.name + ' · ' : '') + 'channel ' + (ch + 1) + ' (' + (ch === 9 ? 'drums' : GM_NAMES[main]) + ')', programs: Object.keys(cnt).map(Number), channels: [ch], notes: mine.length, drums: ch === 9, of: ti.n });
        ti.parts.push(k); for (const n of mine) { n.tr0 = ti.n; n.tr = k; }
        for (const L of [pedals, bends, cc[64], cc[66], cc[67], cc[11]]) for (const e of L) if (e.tr === ti.n && e.ch === ch) e.tr = k; }
      if (ti.parts.length) ti.notes = 0; }
    return { format, ppq, tracks: trackInfo, notes, pedals, cc, keySigs, timeSigs, tempos, duration, lyrics, bends };
  }

  /* the General MIDI instruments, by program (0–127) */
  const GM_NAMES = ["Acoustic Grand Piano", "Bright Piano", "Electric Grand", "Honky-tonk Piano", "Electric Piano 1", "Electric Piano 2", "Harpsichord", "Clavinet", "Celesta", "Glockenspiel", "Music Box", "Vibraphone", "Marimba", "Xylophone", "Tubular Bells", "Dulcimer", "Drawbar Organ", "Percussive Organ", "Rock Organ", "Church Organ", "Reed Organ", "Accordion", "Harmonica", "Bandoneon", "Nylon Guitar", "Steel Guitar", "Jazz Guitar", "Clean Guitar", "Muted Guitar", "Overdrive Guitar", "Distortion Guitar", "Guitar Harmonics", "Acoustic Bass", "Fingered Bass", "Picked Bass", "Fretless Bass", "Slap Bass 1", "Slap Bass 2", "Synth Bass 1", "Synth Bass 2", "Violin", "Viola", "Cello", "Contrabass", "Tremolo Strings", "Pizzicato Strings", "Harp", "Timpani", "String Ensemble 1", "String Ensemble 2", "Synth Strings 1", "Synth Strings 2", "Choir Aahs", "Voice Oohs", "Synth Voice", "Orchestra Hit", "Trumpet", "Trombone", "Tuba", "Muted Trumpet", "French Horn", "Brass Section", "Synth Brass 1", "Synth Brass 2", "Soprano Sax", "Alto Sax", "Tenor Sax", "Baritone Sax", "Oboe", "English Horn", "Bassoon", "Clarinet", "Piccolo", "Flute", "Recorder", "Pan Flute", "Blown Bottle", "Shakuhachi", "Whistle", "Ocarina", "Square Lead", "Sawtooth Lead", "Calliope Lead", "Chiff Lead", "Charang Lead", "Voice Lead", "Fifths Lead", "Bass + Lead", "New Age Pad", "Warm Pad", "Polysynth Pad", "Choir Pad", "Bowed Pad", "Metallic Pad", "Halo Pad", "Sweep Pad", "Rain", "Soundtrack", "Crystal", "Atmosphere", "Brightness", "Goblins", "Echoes", "Sci-fi", "Sitar", "Banjo", "Shamisen", "Koto", "Kalimba", "Bagpipe", "Fiddle", "Shanai", "Tinkle Bell", "Agogo", "Steel Drums", "Woodblock", "Taiko Drum", "Melodic Tom", "Synth Drum", "Reverse Cymbal", "Guitar Fret Noise", "Breath Noise", "Seashore", "Bird Tweet", "Telephone Ring", "Helicopter", "Applause", "Gunshot"];
  /* transpose(song, shifts): the song with each channel's notes moved by shifts[channel] octaves (−3 … +3; drums stay) */
  function transpose(song, shifts) {
    if (!shifts || !Object.keys(shifts).some(c => shifts[c])) return song;
    const notes = song.notes.map(n => { const k = n.ch === 9 ? 0 : shifts[n.ch] || 0; if (!k) return n; let m = n.n + 12 * k; while (m > 127) m -= 12; while (m < 0) m += 12; return Object.assign({}, n, { n: m }); });
    return Object.assign({}, song, { notes, shifts });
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
  /* the keyboard instrument id's keys (HouseItems3D.KEYS) for a player whose hips are hipH up; each hand's manual */
  function keysOf(id, hipH) { const KS = global.HouseItems3D.KEYS, K = (KS[id] || KS.piano)(hipH || 0), hands = K.hands || { L: 0, R: 0 };
    return Object.assign({ id: KS[id] ? id : 'piano', hand: H => K.manuals[Math.min(K.manuals.length - 1, hands[H])] }, K); }
  function analyze(song, o) {
    o = o || {}; const KB = keysOf(o.id), P = KB.manuals[0].L, notes = pick(song, o);
    /* a note outside the instrument's keys is played an octave (or two) in, where it can be */
    for (const n of notes) { n.key = n.n; while (n.key < P.lo) n.key += 12; while (n.key > P.hi) n.key -= 12; }
    const accentV = accentOf(notes);
    /* chords: notes struck within 35 ms of each other */
    let groups = []; for (const n of notes) { const g = groups[groups.length - 1]; if (g && n.t - g.t < 0.035) g.notes.push(n); else groups.push({ t: n.t, notes: [n] }); }
    /* an organ's pedal board: the bass of a chord (D3 or lower), when the feet have time for it (0.14 s after their last
       note), goes to the feet: on a Hammond the left foot (the right is on the swell pedal), on a church organ the foot on
       its side of the board, or the other one if that is still holding a note; the feet never cross: the left foot always
       on a lower key than the right (if neither can take a note without crossing, the hands keep it) */
    const feet = [], F = (global.HouseItems3D.FEET[KB.id] || (() => null))(0), B = F && F.board;
    if (B) { let lastT = -9; const busy = { L: -9, R: -9 }, both = !F.pedals.some(pd => pd.foot === 'R'), mid = (B.L.lo + B.L.hi) / 2, at = { L: mid - 6, R: mid + 6 }, last = { L: -9, R: -9 };
      for (const g of groups) { const lo = g.notes.reduce((m, n) => n.key < m.key ? n : m, g.notes[0]); if (lo.key > 50 || g.t - lastT < 0.14) continue;
        let k = lo.n; while (k < B.L.lo) k += 12; while (k > B.L.hi) k -= 12;
        let foot = 'L';
        if (both) { for (const L of ['L', 'R']) if (g.t - last[L] > 1.8) at[L] = mid + (L === 'L' ? -6 : 6);   // (a foot off the board a while goes back to its side)
          const okL = k <= at.R - 2 && busy.L <= g.t - 0.06, okR = k >= at.L + 2 && busy.R <= g.t - 0.06;
          if (okL && okR) foot = Math.abs(k - at.L) <= Math.abs(k - at.R) ? 'L' : 'R'; else if (okL) foot = 'L'; else if (okR) foot = 'R'; else continue; }
        lo.hand = 'F'; lo.foot = foot; lo.fkey = k; busy[foot] = g.t + lo.d; at[foot] = k; last[foot] = g.t + lo.d; lastT = g.t; feet.push(lo); g.notes = g.notes.filter(n => n !== lo); }
      groups = groups.filter(g => g.notes.length);
      feet.forEach((n, i) => { const nx = feet.slice(i + 1).find(m => m.foot === n.foot), ioi = nx ? nx.t - n.t : 9; n.art = artOf(n, ioi, accentV); }); }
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
    const mine = e => e.ch !== 9 && (o.only ? o.only.has(e.tr) : !(o.skip || new Set()).has(e.tr));
    const pedals = song.pedals.filter(mine).sort((a, b) => a.t - b.t);
    /* the other pedals, as the file has them; where it has none: the soft pedal down through very quiet passages, and an
       organ's swell pedal following how loud the playing is (both marked inferred) */
    const cc = {}; for (const k of [64, 66, 67, 11]) cc[k] = ((song.cc || {})[k] || []).filter(mine).sort((a, b) => a.t - b.t);
    const inferred = {}, loud = (t, a, b) => { let s = 0, c = 0; for (const n of notes) { if (n.t > t + b) break; if (n.t >= t - a) { s += n.v; c++; } } return c ? s / c : null; };
    if (!cc[67].length && notes.length) { let on = false; const ev = [];
      for (let t = notes[0].t; t < (notes[notes.length - 1].t + 1); t += 0.25) { const v = loud(t, 1.5, 0.5); if (v == null) continue; const want = on ? v < 60 : v < 50; if (want !== on) { on = want; ev.push({ t, v: on ? 1 : 0 }); } }
      cc[67] = ev.filter((e, i) => e.v === 0 || !ev[i + 1] || ev[i + 1].t - e.t >= 1.5); inferred[67] = true; }
    if (!cc[11].length && notes.length) { const ev = [];
      for (let t = Math.max(0, notes[0].t - 0.5); t < notes[notes.length - 1].t + 2; t += 0.25) { const v = loud(t, 1, 0.3); ev.push({ t, v: v == null ? 0.45 : Math.max(0.25, Math.min(1, (v - 20) / 90)) }); }
      cc[11] = ev; inferred[11] = true; }
    const first = notes.length ? notes[0].t : 0, end = notes.reduce((m, n) => Math.max(m, n.t + n.d), 0), rest = others(song, o);
    return { inst: KB.id, family: 'keys', notes, rest, start: Math.min(first, rest.length ? rest[0].t : first), end: Math.max(end, rest.reduce((m, n) => Math.max(m, n.t + n.d), 0)), last: end, strikes, pedals, cc, inferred, feet, counts, accentV, first, duration: song.duration, tempos: song.tempos };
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
  /* the leg (v: hip flexion h, swing sw, knee k, ankle a) from hip point hip in pelvis frame Rp, as the rig builds it in
     profile: the heel HEEL down the shin from the ankle, the foot forward from it (FY), the ball 70% of the way; sole: how far
     the sole's underside is below the heel and ball points (sN: the way to the sole) */
  function legFK(S, Rp, hip, v, sole) {
    let Rt = cmp(Rp, rot(v.h)); if (v.sw) Rt = cmp(Rt, axis(OUT, v.sw)); if (v.rl) Rt = cmp(Rt, axis(UP, v.rl));
    const knee = add(hip, mv(Rt, [0, -S.TH, 0])), Rs = cmp(Rt, rot(v.k)), ankle = add(knee, mv(Rs, [0, -S.SH, 0])), Ra = cmp(Rs, rot(v.a));
    const FY = mul(Ra[1], -1), HEEL = 13 * (S.FT / 27.5), heel = add(ankle, mv(Rs, [0, -HEEL, 0])), up = Rs[1];
    const sN = mul(nrm(sub(up, mul(FY, dot(up, FY)))), -1), ball = add(heel, mul(FY, S.FT * 0.7)), D = sole || 0;
    return { knee, ankle, heel, ball, toe: add(heel, mul(FY, S.FT)), FY, sN, heelSole: add(heel, mul(sN, D)), ballSole: add(ball, mul(sN, D * 1.1)) };
  }
  function descend(f, v, step, iters) { let c = f(v); step = step.slice();
    for (let it = 0; it < (iters || 60) && Math.max(...step) > 0.03; it++) { let imp = false;
      for (let k = 0; k < v.length; k++) for (const s of [1, -1]) { const u = v.slice(); u[k] += s * step[k]; const cu = f(u); if (cu < c) { v = u; c = cu; imp = true; step[k] *= 1.5; break; } }
      if (!imp) for (let k = 0; k < step.length; k++) step[k] *= 0.5; }
    return v; }
  /* the arm onto a wrist point Wt and a hand point Ht (person-local px), its elbow out and down, the palm down */
  /* ══ precomputed arms: every arm solution a musician needs, kept per frame (60 a second) of the song, so a frame already
     worked out — ahead of time, in the background (bakeable), or the last time it played — costs no solving. A stored
     solution is used when its call (the same solver, side and order within the frame) has its targets within 4 px of now;
     else it is solved again and kept. BAKING: true while frames are worked out ahead (what changes as time passes — the
     face, the walked distance — is left alone) ══ */
  let SOLVE = null, BAKING = false; const BAKE_FPS = 60, SLOT = 15, MAXC = 16;
  function memoArm(kind, sd, A3, B3, fn) {
    const M = SOLVE; if (!M) return fn(); const f = M.f, i = M.i++; if (f < 0 || f >= M.n || i >= MAXC) return fn();
    const o = (f * MAXC + i) * SLOT, b = M.buf, near = (q, P) => Math.abs(b[q] - P[0]) < 4 && Math.abs(b[q + 1] - P[1]) < 4 && Math.abs(b[q + 2] - P[2]) < 4;
    if (i < M.cnt[f] && b[o] === kind && b[o + 1] === sd && near(o + 2, A3) && near(o + 5, B3)) { M.hit++; return { A: b[o + 8], sw: b[o + 9], rl: b[o + 10], E: b[o + 11], W: b[o + 12], wr: b[o + 13], ws: b[o + 14] }; }
    M.miss++; const v = fn(); b[o] = kind; b[o + 1] = sd; b[o + 2] = A3[0]; b[o + 3] = A3[1]; b[o + 4] = A3[2]; b[o + 5] = B3[0]; b[o + 6] = B3[1]; b[o + 7] = B3[2];
    b[o + 8] = v.A; b[o + 9] = v.sw; b[o + 10] = v.rl; b[o + 11] = v.E; b[o + 12] = v.W; b[o + 13] = v.wr; b[o + 14] = v.ws || 0; if (M.cnt[f] <= i) M.cnt[f] = i + 1; return v; }
  /* bakeable(perf, person, duration): perf.at goes through the store; perf.bake(ms, from) works frames out ahead (from the
     time given on, then round to the start) for at most ms; perf.baked: the share worked out */
  function bakeable(perf, person, duration) {
    if (!perf || perf.bake) return perf; const n = Math.min(BAKE_FPS * 60 * 30, Math.ceil(Math.max(1, duration || 1) * BAKE_FPS) + 1);
    const M = { n, f: 0, i: 0, buf: new Float32Array(n * MAXC * SLOT), cnt: new Uint8Array(n), done: new Uint8Array(n), hit: 0, miss: 0, left: n, cur: 0 }, at0 = perf.at.bind(perf);
    const run = (t, f) => { const was = SOLVE; SOLVE = M; M.f = f; M.i = 0; try { return at0(t); } finally { SOLVE = was; } };
    perf.at = t => { const f = Math.round(t * BAKE_FPS); const r = run(t, f); if (f >= 0 && f < n && !M.done[f]) { M.done[f] = 1; M.left--; } return r; };
    perf.bake = (ms, from) => { if (!M.left) return 0; const t0 = performance.now(), d = person && person.data, keep = d ? { mouth: d.mouth, eyebrows: d.eyebrows, eyes: d.eyes, x: person.x, z: person.z, facing: person.facing } : null;
      if (from != null) { const ff = Math.max(0, Math.min(n - 1, Math.round(from * BAKE_FPS))); if (ff > M.cur || M.cur - ff > BAKE_FPS * 60) M.cur = ff; }   // (the playhead passed it, or it is far ahead after a jump back: on from the playhead)
      BAKING = true;
      try { let guard = n; while (M.left && performance.now() - t0 < ms && guard-- > 0) { if (M.cur >= n) M.cur = 0; const f = M.cur++; if (M.done[f]) continue; run(f / BAKE_FPS, f); M.done[f] = 1; M.left--; } }
      finally { BAKING = false; if (keep) { d.mouth = keep.mouth; d.eyebrows = keep.eyebrows; d.eyes = keep.eyes; person.x = keep.x; person.z = keep.z; person.facing = keep.facing; } }
      return M.left; };
    Object.defineProperty(perf, 'baked', { get: () => 1 - M.left / n });
    Object.defineProperty(perf, 'bakeStats', { get: () => ({ frames: n, left: M.left, hit: M.hit, miss: M.miss }) });
    return perf; }
  const solveArm = (S, Rc, sh, sd, Wt, Ht, pv, palmTo, elbowTo) => memoArm(1, sd, Wt, Ht, () => solveArm0(S, Rc, sh, sd, Wt, Ht, pv, palmTo, elbowTo));
  function solveArm0(S, Rc, sh, sd, Wt, Ht, pv, palmTo, elbowTo) {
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
  /* standing at a stage piano or keyboard: the right foot a little forward, on its pedal */
  const SBASE = { root: 0, pelvis: 0, torso: -8, neck: -16, hipL: 0, kneeL: 0, ankleL: 90, hipR: 14, kneeR: -14, ankleR: 90 };
  /* the hands resting on the thighs (person-local px: x the left, y up from the hips, z forward), and the way there from the
     keys: back out from under the piano's key bed first (at the keys' height, to VIA's depth), then down onto the lap */
  const LAP = { H: [17, 15, 62], W: [21, 23, 44] }, VIA = 62;   // (the palms resting on top of the thighs, not in them)
  /* standing at a stage keyboard: the hands down by the sides at rest */
  const SIDE = { H: [25, -14, 6], W: [24, 4, 2] };

  /* ══ the feet: the pedals (house-items-three.js FEET) pressed as the file has them ══
     sustain (CC64) under the right foot, the heel on the floor; the soft (CC67, or inferred: down through very quiet
     passages) and the sostenuto (CC66) under the left, which goes over to them when they are about to be used and back to
     the floor after; a stage piano's footswitch under the right foot; a harmonium's treadles pumped in turn while it plays;
     a Hammond's swell pedal under the right foot, following the expression (CC11, or how loud the playing is); an organ's
     pedal board played by the feet (analyze(): the bass notes given to the feet), the ball of the foot on the naturals in
     front of the sharps, the sharps further in. Each leg is solved (legFK) so the sole's ball and heel are where they go. */
  function curveAt(ev, t, down, up) {   // a pedal's position (0 up … 1 down) from its on/off events, moving in down / up seconds
    let lo = 0, hi = ev.length - 1, i = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ev[m].t <= t) { i = m; lo = m + 1; } else hi = m - 1; }
    if (i < 0) return 0; const v1 = ev[i].v, v0 = i > 0 ? ev[i - 1].v : 0; return v0 + (v1 - v0) * smooth((t - ev[i].t) / (v1 > v0 ? down : up)); }
  function lineAt(ev, t) {   // a continuous controller (the expression), between its points
    if (!ev.length) return 0.6; let lo = 0, hi = ev.length - 1, i = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ev[m].t <= t) { i = m; lo = m + 1; } else hi = m - 1; }
    if (i < 0) return ev[0].v; const a = ev[i], b = ev[i + 1]; return b ? a.v + (b.v - a.v) * smooth((t - a.t) / Math.max(0.05, b.t - a.t)) : a.v; }
  function feetOf(S, id, plan, B0, hipH) {
    const I3 = global.HouseItems3D, F = I3.FEET[id] ? I3.FEET[id](hipH || 0) : null; if (!F) return null;
    const KS = (I3.KEYS[id] || I3.KEYS.piano)(0), B = F.board, HL = S.FT * 0.7;
    const src = pd => pd.id === 'kick' ? plan.kickEv : pd.id === 'hhpedal' ? plan.hhEv : pd.id === 'sustain' ? plan.cc[64] : pd.id === 'soft' ? plan.cc[67] : pd.id === 'sostenuto' ? plan.cc[66] : null;
    const kOf = (pd, t) => pd.id === 'whammy' ? plan.fxK(t) : pd.id === 'tune' ? Math.max(0, Math.min(1, plan.tuneK(pd.foot, t))) : pd.id === 'swell' ? 1 - lineAt(plan.cc[11], t + 0.05) : pd.id === 'kick' ? curveAt(plan.kickEv, t + 0.012, 0.045, 0.09) : pd.id === 'hhpedal' ? curveAt(plan.hhEv, t, 0.06, 0.07) : curveAt(src(pd) || [], t + 0.05, 0.07, 0.1);   // (the swell: toe down = louder; at rest it is up)
    const fnotes = { L: (plan.feet || []).filter(n => n.foot === 'L'), R: (plan.feet || []).filter(n => n.foot === 'R') };
    const find = (A, t) => { let lo = 0, hi = A.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (A[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
    const playing = t => { for (const H of ['L', 'R']) { const S2 = plan.strikes[H], i = find(S2, t); if (i >= 0 && t < S2[i].t + S2[i].d + 0.6) return 1; if (S2[i + 1] && S2[i + 1].t - t < 0.4) return 1; } return 0; };
    let sole = null, rest = null; const prev = { L: null, R: null };
    function solve(L, g0, low, Tb, Th) {
      const sd = L === 'L' ? 1 : -1, hip = g0.pts['hip' + L], Rp = g0.frames.pelvis;
      const q = prev[L] || { h: B0['hip' + L], sw: 0, rl: 0, k: B0['knee' + L], a: B0['ankle' + L] };
      const cost = v => { const f = legFK(S, Rp, hip, { h: v[0], sw: v[1], rl: v[2], k: v[3], a: v[4] }, sole), b = sub(f.ballSole, Tb), hh = sub(f.heelSole, Th);
        return dot(b, b) + 0.6 * dot(hh, hh) + 0.01 * v[2] * v[2] + 0.004 * v[1] * v[1] + (v[3] > -2 ? (v[3] + 2) ** 2 : 0) + (v[4] < 35 ? (35 - v[4]) ** 2 : v[4] > 150 ? (v[4] - 150) ** 2 : 0); };
      const v = descend(cost, [q.h, q.sw, q.rl, q.k, q.a], prev[L] ? [1.5, 1.5, 1.5, 1.5, 1.5] : [4, 4, 4, 4, 4], 50);
      return (prev[L] = { h: v[0], sw: v[1], rl: v[2], k: v[3], a: v[4], err: Math.sqrt(cost(v)) }); }
    /* where the ball and heel of a foot go on a pedal pressed by k (prop px, y up from the floor) */
    const onPedal = (pd, k) => { const q = I3.pedalAt(pd, k, HL), b = q.ball;
      const h = q.heel || [b[0], 0, b[2] - pd.dir * -1 * 0 - Math.sqrt(Math.max(1, HL * HL - b[1] * b[1]))]; return [b, h]; };
    function at(t, g0, low, j, x3) {
      if (!sole) { const fk = legFK(S, g0.frames.pelvis, g0.pts.hipL, { h: B0.hipL, k: B0.kneeL, a: B0.ankleL }); sole = fk.heel[1] - low;   // (in the flat-footed pose the heel's sole is on the floor)
        rest = {}; for (const L of ['L', 'R']) { const f = legFK(S, g0.frames.pelvis, g0.pts['hip' + L], { h: B0['hip' + L], k: B0['knee' + L], a: B0['ankle' + L] }, sole);
          rest[L] = [[f.ballSole[0], f.ballSole[1] - low, f.ballSole[2]], [f.heelSole[0], f.heelSole[1] - low, f.heelSole[2]]]; }
        if (F.rest) for (const L in F.rest) { const r = F.rest[L]; rest[L] = [r, [r[0], Math.max(0, r[1] - 2), r[2] - HL]]; } }
      const out = { pedals: F.pedals.map(pd => pd.id === 'treadle' ? 0 : kOf(pd, t)), board: new Map() };
      if (F.pedals.some(pd => pd.id === 'treadle')) {   // pumping, in turn, while playing (and slowing to a stop after)
        let a = 0; for (let tau = 0; tau <= 1.2; tau += 0.2) a = Math.max(a, playing(t - tau) * (1 - tau / 1.4)); const ph = Math.sin(t * 2 * Math.PI * 1.05);
        F.pedals.forEach((pd, i) => { out.pedals[i] = 0.5 + 0.45 * smooth(a) * (pd.foot === 'L' ? ph : -ph); }); }
      const TT = {}, hold = {};
      for (const L of ['L', 'R']) {
        let T = rest[L], w; hold[L] = 0;
        /* a pedal for this foot: the right foot stays on its own; the left goes to the soft or sostenuto pedal round when it is used */
        let best = null, bw = 0;
        F.pedals.forEach((pd, i) => { if (pd.foot !== L) return; if (L === 'R' || pd.id === 'treadle' || pd.id === 'swell' || pd.id === 'hhpedal' || pd.id === 'tune') w = 1;
          else { w = 0; for (let tau = -0.8; tau <= 0.5; tau += 0.1) w = Math.max(w, (curveAt(src(pd) || [], t + tau, 0.07, 0.1) > 0.02 ? 1 : 0) * (1 - Math.abs(tau) / 0.95)); w = smooth(Math.min(1, w * 1.6)); }
          if (w > bw) { bw = w; best = i; } });
        if (best != null) { const P = onPedal(F.pedals[best], out.pedals[best]); T = [0, 1].map(e => [0, 1, 2].map(c => lerp(T[e][c], P[e][c], bw))); }
        /* the pedal board */
        const A = fnotes[L];
        if (B && A.length) { const i = find(A, t), cur = A[i], nxt = A[i + 1];
          const keyP = (n, k) => { const q = I3.boardKey(B, n.fkey, k); return [q.ball, [q.ball[0], q.ball[1] + (q.sharp ? 1 : 4), q.ball[2] - HL]]; };   // (on a sharp the heel lower, the foot reaching in)
          let P = null, wb = 0;
          if (cur && t < cur.t + cur.d) { const k = smooth((t - cur.t + 0.03) / 0.05); out.board.set(cur.fkey, [k, L, cur.art]); P = keyP(cur, k); wb = 1; hold[L] = 2; }
          else if (cur) { P = keyP(cur, 0); P[0] = add(P[0], [0, 3 * smooth((t - cur.t - cur.d) / 0.08), 0]); wb = 1 - smooth((t - cur.t - cur.d - 0.6) / 0.6); }
          if (nxt) { const dx = cur ? Math.abs(I3.boardKey(B, nxt.fkey, 0).ball[0] - I3.boardKey(B, cur.fkey, 0).ball[0]) : 40, tr = Math.min(0.5, 0.1 + dx * 0.003), t0 = nxt.t - tr;
            if (t > t0) { const k = smooth((t - t0) / tr), Q = keyP(nxt, 0), arc = Math.sin(Math.PI * k) * Math.min(8, 3 + dx * 0.05);
              const F0 = P || T; P = [0, 1].map(e => add([0, 1, 2].map(c => lerp(F0[e][c], Q[e][c], k)), [0, arc, 0])); wb = Math.max(wb, smooth((t - (nxt.t - 1.2)) / 0.6)); hold[L] = Math.max(hold[L], 1); } }
          if (P) T = [0, 1].map(e => [0, 1, 2].map(c => lerp(T[e][c], P[e][c], wb))); }
        TT[L] = T; }
      /* the feet never cross: the left foot stays at least a foot's width to the left of the right one (x is the player's
         left); the foot that is not pressing a key gives way */
      const GAP = 13, xs = L => (TT[L][0][0] + TT[L][1][0]) / 2, over = GAP - (xs('L') - xs('R'));
      if (over > 0) { const give = hold.L > hold.R ? { L: 0, R: 1 } : hold.R > hold.L ? { L: 1, R: 0 } : { L: 0.5, R: 0.5 };
        for (const L of ['L', 'R']) { const dx = (L === 'L' ? 1 : -1) * over * give[L]; TT[L] = TT[L].map(p => [p[0] + dx, p[1], p[2]]); } }
      for (const L of ['L', 'R']) { const T = TT[L];
        const v = solve(L, g0, low, [T[0][0], T[0][1] + low, T[0][2]], [T[1][0], T[1][1] + low, T[1][2]]);
        (out.err || (out.err = {}))[L] = v.err;
        j['hip' + L] = v.h; j['knee' + L] = v.k; j['ankle' + L] = v.a; x3['hip' + L + 'Swing'] = v.sw; x3['leg' + L + 'Roll'] = v.rl;
      }
      return out;
    }
    return { at, F };
  }
  /* the pedals and the pedal board, drawn here so they can go down (with the keys: keyboard()) */
  function pedalGear(THREE, scene, id, hipH) {
    const I3 = global.HouseItems3D, F = I3.FEET[id] ? I3.FEET[id](hipH || 0) : null; if (!F) return null;
    const K = global.HouseCharacterThree.METRES_PER_PX, toW = global.HouseCharacterThree.toWorld, B = F.board, NB = B ? B.L.hi - B.L.lo + 1 : 0, N = F.pedals.length + NB;
    const geo = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x6a6656, shininess: 70 }), mesh = new THREE.InstancedMesh(geo, mat, N);   // (the pedals' polished metal catches the light)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; scene.add(mesh);
    const c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), ps = new THREE.Vector3(), sc = new THREE.Vector3(), basis = new THREE.Matrix4(), yaxis = new THREE.Vector3(0, 1, 0);
    const TINT = { L: new THREE.Color('#4f9dff'), R: new THREE.Color('#ff9440') }, nat = new THREE.Color('#d9c9a3'), shp = new THREE.Color('#1c1c1c');
    const down = new Float32Array(NB);
    function update(person, st) {
      const pl = person.placed; if (!pl || !st) return; const low = pl.g.low; qy.setFromAxisAngle(yaxis, Math.atan2(pl.sy, pl.cy));
      F.pedals.forEach((pd, i) => { const p = I3.pedalAt(pd, st.pedals[i] || 0), R = p.R, w = toW(pl, [p.c[0], p.c[1] + low, p.c[2]]);
        basis.makeBasis(new THREE.Vector3(...R[0]), new THREE.Vector3(...R[1]), new THREE.Vector3(...R[2])); q.setFromRotationMatrix(basis).premultiply(qy);
        ps.set(w[0], w[1], w[2]); sc.set(p.s[0] * K, p.s[1] * K, p.s[2] * K); m.compose(ps, q, sc); mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.set(pd.col)); });
      for (let n = 0; n < NB; n++) { const key = B.L.lo + n, hit = st.board.get(key); down[n] += ((hit ? hit[0] : 0) - down[n]) * (hit ? 0.7 : 0.35);
        const p = I3.boardKey(B, key, down[n]), w = toW(pl, [p.c[0], p.c[1] + low, p.c[2]]); ps.set(w[0], w[1], w[2]); sc.set(p.s[0] * K, p.s[1] * K, p.s[2] * K); m.compose(ps, qy, sc);
        const i = F.pedals.length + n; mesh.setMatrixAt(i, m); c.copy(p.sharp ? shp : nat); if (hit) c.lerp(TINT[hit[1]], 0.75); mesh.setColorAt(i, c); }
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return { update, dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); } };
  }

  function pianist(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, scene = o.scene, id = plan.inst, KB0 = keysOf(id, 0), P = KB0.manuals[0].L, stand = KB0.either && o.stand != null ? !!o.stand : !!KB0.stand, B0 = stand ? SBASE : BASE;   // (o.stand: a stage keyboard played sitting (false) or standing)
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
    /* the floor stays where it is under the bench while the feet go up onto pedals (person.lowPin) */
    person.lowPin = null; person.lowPin = crowd.probe(person, { j: Object.assign({}, B0), turn: -90 }).g.low;
    const hipH0 = Math.max(0, Math.round(-person.lowPin / 8) * 8);
    let keys = null, gear = null; if (THREE && scene) { keys = keyboard(THREE, scene, id); gear = pedalGear(THREE, scene, id, hipH0); }
    const feet = feetOf(S, id, plan, B0, hipH0);
    function at(t) {
      st.t = t; const e = energyAt(t), j = Object.assign({}, B0), x3 = {};
      const hs = { L: handAt('L', t), R: handAt('R', t) };
      /* the hands never cross over: the left stays on its side of the right (+x is the player's left) */
      if (hs.L.x < hs.R.x + 16) { const m = (hs.L.x + hs.R.x) / 2; hs.L.x = m + 8; hs.R.x = m - 8; }
      /* the body: leaning into loud playing and toward the register the hands are in, swaying with legato, the head nodding on accents */
      const cx = (hs.L.x + hs.R.x) / 2, acc = ['L', 'R'].reduce((m, H) => { const s = hs[H].strike; return s && s.art === 'accent' ? Math.max(m, Math.exp(-(t - s.t) / 0.18)) : m; }, 0);
      j.torso = B0.torso - (stand ? 3 : 6) * e - 5 * acc; x3.torsoTilt = -cx * 0.05 + 1.2 * Math.sin(t * 1.3) * (1 - e);   // (swaying from the waist: the hips and feet stay put)
      j.neck = B0.neck - 4 * acc - 2 * Math.sin(t * 2.1) * 0.5; x3.headYaw = -cx * 0.06; x3.headTilt = cx * 0.03;
      /* the face and the head with the music's mood (expressor(): o.express) */
      { const ex = o.express ? o.express.at(t) : null; if (ex) { j.neck += ex.neck; j.torso += ex.torso; x3.headTilt = (x3.headTilt || 0) + ex.headTilt; } }
      /* the sustain pedal, under the right foot */
      /* the chest and shoulders in this lean (the rig's own placing), then each arm solved onto its hand */
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, low = g0.low, KB = keysOf(id, Math.max(0, Math.round(-low / 8) * 8));
      for (const [H, sd] of [['L', 1], ['R', -1]]) {
        const M = KB.hand(H), top = low + M.top, h = hs[H], sh = g0.pts['shoulder' + H], hz = lerp(M.z0 + 0.25 * (M.z1 - M.z0), M.bz0 + 0.35 * (M.z1 - M.bz0), h.z);
        let Ht = [h.x, top + 3 + h.h, hz], Wt = [h.x - sd * 1.5, Ht[1] + h.wr, hz - 16];
        if (h.lap > 0) {   // to the lap and back: out from under the key bed, then down (never through the piano)
          const k1 = smooth(Math.min(1, h.lap * 2)), k2 = smooth(Math.max(0, h.lap * 2 - 1));
          const R0 = stand ? SIDE : LAP, LH = [sd * R0.H[0], R0.H[1], R0.H[2]], LW = [sd * R0.W[0], R0.W[1], R0.W[2]], up = Math.max(Ht[1], top + 6), via = stand ? M.z0 - 10 : VIA + (M.z0 - 80);
          const MH = [lerp(Ht[0], LH[0], 0.5), up, via], MW = [lerp(Wt[0], LW[0], 0.5), up + 10, via - 17];
          Ht = [0, 1, 2].map(i => lerp(lerp(Ht[i], MH[i], k1), LH[i], k2)); Wt = [0, 1, 2].map(i => lerp(lerp(Wt[i], MW[i], k1), LW[i], k2));
        }
        const v = solveArm(S, Rc, sh, sd, Wt, Ht, hands[H].prev, h.lap > 0.5 && stand ? [-sd, 0, 0] : DOWN, h.lap > 0 && !stand ? nrm([0.45 + 0.35 * h.lap, -1 + 0.35 * h.lap, -0.25 + 0.6 * h.lap]) : undefined);   // (to the lap: the elbows out and a little forward, clear of the hips)
        hands[H].prev = v;
        j['shoulder' + H] = v.A; j['elbow' + H] = v.E; j['wrist' + H] = v.W;
        x3['shoulder' + H + 'Swing'] = v.sw; x3['arm' + H + 'Roll'] = v.rl; x3['wrist' + H + 'Roll'] = v.wr;
        st.now[H] = { art: h.lap > 0.5 ? null : h.art, notes: h.press && h.strike ? h.strike.notes : [] };
      }
      st.feet = feet ? feet.at(t, g0, low, j, x3) : null;
      st.pose = { j, turn: -90, x3, head: 'left' };
      if (keys) keys.update(person, plan, t); if (gear) gear.update(person, st.feet);
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, get feet() { return st.feet; }, dispose() { if (keys) keys.dispose(); if (gear) gear.dispose(); person.lowPin = null; }, keys };
  }

  /* ── the piano's keys, drawn here so they can go down: one InstancedMesh, placed with the piano (the person's prop) ── */
  function keyboard(THREE, scene, id) {
    const K = global.HouseCharacterThree.METRES_PER_PX, KB0 = keysOf(id, 0), MS = KB0.manuals.length, P = KB0.manuals[0].L, NK = P.hi - P.lo + 1, N = NK * MS;
    const handM = H => (KB0.hands || { L: 0, R: 0 })[H] || 0;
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
      const pl = person.placed; if (!pl) return; const KB = keysOf(id, Math.max(0, Math.round(-pl.g.low / 8) * 8));
      /* which keys are down at t (on which manual), by whom and how */
      const on = new Map();
      for (const H of ['L', 'R']) for (const s of plan.strikes[H]) { if (s.t > t) break; if (s.t + s.d + 0.03 < t) continue; for (const n of s.notes) if (t < n.t + n.d) on.set(handM(H) * NK + n.key - P.lo, [H, n.art, t - n.t]); }
      const yaw = Math.atan2(pl.sy, pl.cy); q.setFromAxisAngle(yaxis, yaw);
      for (let mi = 0; mi < MS; mi++) { const M = KB.manuals[mi];
      for (let n = P.lo; n <= P.hi; n++) { const i = mi * NK + n - P.lo, b = P.black(n), hit = on.get(i);
        const target = hit ? (hit[1] === 'staccato' ? 2.4 : hit[1] === 'accent' ? 3.4 : 2.8) : 0;   // (px: a key goes down about 1 cm)
        down[i] += (target - down[i]) * (hit ? 0.6 : 0.35);
        const w = b ? P.bw : P.w - 0.45, h = b ? M.bh + 6 : M.h - 0.6, d = b ? M.z1 - M.bz0 : M.z1 - M.z0;
        const z0 = b ? M.bz0 : M.z0, ytop = (b ? M.top + M.bh : M.top) - down[i];
        const wp = toW(pl, [P.keyX(n), pl.g.low + ytop, z0]);
        ps.set(wp[0], wp[1], wp[2]); sc.set(w * K, h * K, d * K);
        m.compose(ps, q, sc); mesh.setMatrixAt(i, m);
        sc.set(w * K + 0.0012, h * K + 0.0012, d * K + 0.0012); ps.y += 0.0006; ps.add(off.set(0, 0, -0.0006).applyQuaternion(q)); m.compose(ps, q, sc); edge.setMatrixAt(i, m);
        /* a key that is down: tinted with its hand's colour, the stronger the louder the articulation, fading as it comes up */
        c.copy(b ? black : white); if (hit) c.lerp(TINT[hit[0]], ART[hit[1]]); else if (down[i] > 0.05) c.lerp(TINT[last[i] || 'R'], Math.min(1, down[i] / 2.8) * 0.6); if (hit) last[i] = hit[0]; mesh.setColorAt(i, c);
      } }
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
    /* each instrument's tone: its partials (a PeriodicWave), a second voice a touch apart (det: its pitch ratio, g2: its level),
       the filter (bright: how far over the note it opens, more for a harder blow; lpT: how fast it closes; Q), the decay
       (dec(n): seconds, by the note), and for the organs and the harmonium a held tone (hold) with its own attack and release */
    const W = f => { const a = new Float32Array(33); for (let k = 1; k < 33; k++) a[k] = f(k); return ctx.createPeriodicWave(new Float32Array(33), a); };
    const nylon = W(k => Math.abs(Math.sin(Math.PI * k / 5.3)) / Math.pow(k, 1.5)), steel = W(k => Math.abs(Math.sin(Math.PI * k / 8)) / Math.pow(k, 0.85));
    const twang = W(k => Math.abs(Math.sin(Math.PI * k / 11)) / Math.pow(k, 0.65)), quill = W(k => Math.abs(Math.sin(Math.PI * k / 13)) / Math.pow(k, 0.7));
    const tangent = W(k => 1 / Math.pow(k, 1.7)), bell = W(k => ({ 1: 1, 2: 0.08, 4: 0.32, 6: 0.06 })[k] || 0), tine = W(k => ({ 1: 1, 2: 0.22, 3: 0.05, 7: 0.1 })[k] || 0);
    const bowedW = W(k => (1 / Math.pow(k, 1.05)) * (1 + 0.6 * Math.exp(-Math.pow((k - 4.5) / 2.2, 2)))), drawbar = W(k => ({ 1: 1, 2: 0.85, 3: 0.6, 4: 0.5, 6: 0.32, 8: 0.25 })[k] || 0), flue = W(k => ({ 1: 1, 2: 0.55, 3: 0.3, 4: 0.25, 5: 0.12, 6: 0.12, 8: 0.1 })[k] || 0), reed = W(k => k > 18 ? 0 : 1 / Math.pow(k, 0.9));
    const lowDec = (a, b, top) => n => a + b * Math.pow(Math.max(0, 1 - (n - 21) / (top || 88)), 1.4);
    const TONE = {
      piano: { wave, det: 1.0018, g2: 0.45, bright: v => 3 + 9 * v, lpT: n => 1.5 + 2 * (1 - n / 108), Q: 0.4, dec: n => 0.6 + 4.5 * Math.pow(1 - (n - 21) / 88, 1.6) },
      guitar: { wave: gwave, det: 1.0009, g2: 0.25, bright: v => 5 + 10 * v, lpT: n => 0.35 + 0.6 * (1 - n / 100), Q: 1.2, dec: n => 0.35 + 2.2 * Math.pow(Math.max(0, 1 - (n - 40) / 50), 1.3) },
      nylon: { wave: nylon, det: 1.0006, g2: 0.2, bright: v => 3 + 6 * v, lpT: () => 0.5, Q: 0.7, dec: n => 0.4 + 1.8 * Math.pow(Math.max(0, 1 - (n - 33) / 55), 1.3) },
      bass: { wave: gwave, det: 1.0005, g2: 0.15, bright: v => 4 + 6 * v, lpT: () => 0.4, Q: 1, dec: () => 1.6 },
      steel: { wave: steel, det: 1.003, g2: 0.7, bright: v => 6 + 12 * v, lpT: () => 0.25, Q: 1.4, dec: n => 0.3 + 0.8 * Math.max(0, 1 - (n - 55) / 40) },   // (the doubled courses of a mandolin, a bouzouki, a charango)
      banjo: { wave: twang, det: 1.0012, g2: 0.2, bright: v => 8 + 12 * v, lpT: () => 0.12, Q: 2, dec: () => 0.28 },
      sitar: { wave: twang, det: 1.0035, g2: 0.6, bright: v => 10 + 10 * v, lpT: () => 1.2, Q: 5, dec: () => 2.4 },
      shamisen: { wave: twang, det: 1.001, g2: 0.15, bright: v => 9 + 10 * v, lpT: () => 0.08, Q: 2.5, dec: () => 0.35 },
      harpsichord: { wave: quill, det: 1.0015, g2: 0.6, bright: () => 14, lpT: () => 1.2, Q: 0.6, dec: n => 0.6 + 2 * Math.max(0, 1 - (n - 29) / 60), rel: 0.05 },
      clavinet: { wave: quill, det: 1.0008, g2: 0.2, bright: v => 6 + 10 * v, lpT: () => 0.18, Q: 4, dec: () => 0.5, rel: 0.02 },
      clavichord: { wave: tangent, det: 1.0025, g2: 0.4, bright: v => 2 + 5 * v, lpT: () => 0.8, Q: 0.5, dec: () => 1.1, level: 0.6, rel: 0.04 },
      celesta: { wave: bell, det: 1.001, g2: 0.2, bright: () => 9, lpT: () => 0.6, Q: 0.3, dec: n => 0.5 + 1.2 * Math.max(0, 1 - (n - 48) / 60) },
      rhodes: { wave: tine, det: 1.0012, g2: 0.3, bright: v => 3 + 8 * v, lpT: () => 0.5, Q: 0.6, dec: lowDec(0.8, 3) },
      hammond: { wave: drawbar, det: 1.0012, g2: 0.3, hold: 1, atk: 0.006, rel: 0.03, level: 0.55 },
      churchorgan: { wave: flue, det: 2.0, g2: 0.35, hold: 1, atk: 0.06, rel: 0.18, level: 0.5 },
      harmonium: { wave: reed, det: 1.002, g2: 0.4, hold: 1, atk: 0.07, rel: 0.09, level: 0.42, lp: 5 },
      /* the bowed strings: a bowed string's bright partials, held while the bow draws, a slow start, vibrato after a moment */
      pizz: { wave: nylon, det: 1.001, g2: 0.15, bright: v => 4 + 8 * v, lpT: () => 0.12, Q: 1.4, dec: n => 0.15 + 0.6 * Math.max(0, 1 - (n - 36) / 60), level: 1.15, rel: 0.25 },   // (a string plucked with a finger)
      violin: { wave: bowedW, det: 1.003, g2: 0.35, hold: 1, atk: 0.06, rel: 0.14, level: 0.42, lp: 7, vib: 0.0045, vel: 1 },
      viola: { wave: bowedW, det: 1.003, g2: 0.35, hold: 1, atk: 0.07, rel: 0.15, level: 0.45, lp: 6, vib: 0.0045, vel: 1 },
      cello: { wave: bowedW, det: 1.002, g2: 0.3, hold: 1, atk: 0.08, rel: 0.18, level: 0.5, lp: 6, vib: 0.004, vel: 1 },
      doublebass: { wave: bowedW, det: 1.0015, g2: 0.25, hold: 1, atk: 0.1, rel: 0.2, level: 0.6, lp: 5, vib: 0.003, vel: 1 },
      /* the winds: held tones, as loud as they are blown */
      flute: { wave: W(k => [0, 1, 0.3, 0.12, 0.05][k] || 0.01 / k), det: 1.001, g2: 0.2, hold: 1, atk: 0.06, rel: 0.09, level: 0.5, lp: 6, vib: 0.0045, vel: 1 },
      piccolo: { wave: W(k => [0, 1, 0.22, 0.08][k] || 0), det: 1.001, g2: 0.15, hold: 1, atk: 0.04, rel: 0.07, level: 0.4, lp: 5, vib: 0.004, vel: 1 },
      recorder: { wave: W(k => [0, 1, 0.14, 0.09, 0.03][k] || 0), det: 1.0005, g2: 0.1, hold: 1, atk: 0.03, rel: 0.06, level: 0.45, lp: 5, vel: 1 },
      panflute: { wave: W(k => [0, 1, 0.18, 0.05][k] || 0), det: 1.002, g2: 0.25, hold: 1, atk: 0.07, rel: 0.12, level: 0.48, lp: 5, vib: 0.003, vel: 1 },
      clarinet: { wave: W(k => k % 2 ? 1 / k : 0.1 / k), det: 1.001, g2: 0.2, hold: 1, atk: 0.04, rel: 0.08, level: 0.45, lp: 5, vib: 0.0015, vel: 1 },
      oboe: { wave: W(k => k > 14 ? 0 : (k >= 3 && k <= 6 ? 1.2 : 0.7) / Math.pow(k, 0.55)), det: 1.001, g2: 0.15, hold: 1, atk: 0.04, rel: 0.07, level: 0.3, lp: 9, vib: 0.004, vel: 1 },
      bassoon: { wave: W(k => k > 16 ? 0 : (k >= 4 && k <= 7 ? 1.3 : 0.7) / Math.pow(k, 0.7)), det: 1.001, g2: 0.2, hold: 1, atk: 0.05, rel: 0.1, level: 0.42, lp: 7, vib: 0.002, vel: 1 },
      sax: { wave: W(k => 1 / Math.pow(k, 0.85)), det: 1.002, g2: 0.3, hold: 1, atk: 0.04, rel: 0.09, level: 0.3, lp: 6, vib: 0.005, vel: 1 },
      barisax: { wave: W(k => 1 / Math.pow(k, 0.8)), det: 1.002, g2: 0.3, hold: 1, atk: 0.05, rel: 0.1, level: 0.36, lp: 5, vib: 0.003, vel: 1 },
      trumpet: { wave: W(k => 1 / Math.pow(k, 0.7)), det: 1.001, g2: 0.2, hold: 1, atk: 0.035, rel: 0.08, level: 0.28, lp: 7, vib: 0.003, vel: 1 },
      trombone: { wave: W(k => 1 / Math.pow(k, 0.85)), det: 1.001, g2: 0.2, hold: 1, atk: 0.05, rel: 0.1, level: 0.36, lp: 5, vib: 0.002, vel: 1 },
      horn: { wave: W(k => 1 / Math.pow(k, 1.4)), det: 1.001, g2: 0.2, hold: 1, atk: 0.07, rel: 0.14, level: 0.5, lp: 4, vib: 0.002, vel: 1 },
      tuba: { wave: W(k => 1 / Math.pow(k, 1.15)), det: 1.001, g2: 0.2, hold: 1, atk: 0.06, rel: 0.12, level: 0.6, lp: 4, vel: 1 },
      voice: { wave: W(k => k > 24 ? 0 : (1 / Math.pow(k, 0.9)) * (1 + 1.6 * Math.exp(-Math.pow((k - 3) / 1.1, 2)) + 0.9 * Math.exp(-Math.pow((k - 6.5) / 1.6, 2)))), det: 1.002, g2: 0.3, hold: 1, atk: 0.08, rel: 0.18, level: 0.36, lp: 6, vib: 0.007, vel: 1 },
      choir: { wave: W(k => k > 20 ? 0 : (1 / Math.pow(k, 1.1)) * (1 + 1.2 * Math.exp(-Math.pow((k - 3) / 1.2, 2)))), det: 1.007, g2: 0.8, hold: 1, atk: 0.14, rel: 0.3, level: 0.42, lp: 5, vib: 0.004, vel: 1 },
      /* the harp: a plucked gut string, warm, ringing on */
      harp: { wave: W(k => Math.abs(Math.sin(Math.PI * k / 7)) / Math.pow(k, 1.35)), det: 1.0008, g2: 0.25, bright: v => 3 + 6 * v, lpT: () => 0.6, Q: 0.5, dec: n => 0.8 + 2.6 * Math.max(0, 1 - (n - 36) / 60), level: 1.05, rel: 0.5 },
      /* the accordions: reeds, held; a piano accordion's musette (a reed tuned a little sharp beside it), a bandoneon's darker, a concertina's lighter */
      accordion: { wave: reed, det: 1.006, g2: 0.75, hold: 1, atk: 0.03, rel: 0.06, level: 0.36, lp: 7, vel: 1 },
      bandoneon: { wave: W(k => k > 14 ? 0 : 1 / Math.pow(k, 1.1)), det: 1.0025, g2: 0.55, hold: 1, atk: 0.05, rel: 0.08, level: 0.42, lp: 5, vel: 1 },
      concertina: { wave: W(k => k > 12 ? 0 : (k % 2 ? 1 : 0.5) / Math.pow(k, 0.9)), det: 1.003, g2: 0.45, hold: 1, atk: 0.03, rel: 0.06, level: 0.36, lp: 6, vel: 1 },
      /* a trumpet through a straight mute: thin and nasal, quieter */
      mutedtrumpet: { wave: W(k => k > 22 ? 0 : (k >= 5 && k <= 10 ? 1.5 : 0.35) / Math.pow(k, 0.45)), det: 1.001, g2: 0.15, hold: 1, atk: 0.03, rel: 0.06, level: 0.15, lp: 11, vib: 0.002, vel: 1 },
      /* a slapped (the thumb) or popped bass string: bright and percussive */
      slap: { wave: steel, det: 1.0006, g2: 0.15, bright: v => 10 + 10 * v, lpT: () => 0.09, Q: 2.2, dec: () => 0.9, level: 1.25, rel: 0.05 },
      /* the voice through General MIDI's own sounds: voice oohs (54, a rounder vowel, softer) and synth voice (55, bright and airy, two voices apart) */
      oohs: { wave: W(k => k > 14 ? 0 : (1 / Math.pow(k, 1.6)) * (1 + 0.9 * Math.exp(-Math.pow((k - 2) / 0.9, 2)))), det: 1.004, g2: 0.5, hold: 1, atk: 0.12, rel: 0.25, level: 0.5, lp: 4, vib: 0.005, vel: 1 },
      synthvoice: { wave: W(k => k > 28 ? 0 : (1 / Math.pow(k, 0.8)) * (1 + 1.4 * Math.exp(-Math.pow((k - 4) / 1.5, 2)) + 0.8 * Math.exp(-Math.pow((k - 9) / 2, 2)))), det: 1.009, g2: 0.75, hold: 1, atk: 0.2, rel: 0.35, level: 0.3, lp: 9, vib: 0.003, vel: 1 },
      /* a guitar's harmonic: the string touched at a node, a pure, bell-like tone that rings on */
      harm: { wave: W(k => ({ 1: 1, 2: 0.12, 3: 0.04 })[k] || 0), det: 1.0007, g2: 0.2, bright: () => 4, lpT: () => 1.5, Q: 0.3, dec: () => 2.2, level: 1.1 },
      /* the melodic percussion played by the drummer (General MIDI 113–119) */
      tinkle: { wave: bell, det: 1.0012, g2: 0.3, bright: () => 10, lpT: () => 0.5, Q: 0.4, dec: () => 0.9, level: 0.8 },
      steeldrum: { wave: W(k => ({ 1: 1, 2: 0.55, 3: 0.12, 4: 0.3, 5: 0.06 })[k] || 0), det: 1.002, g2: 0.3, bright: v => 4 + 6 * v, lpT: () => 0.3, Q: 1, dec: () => 0.7, level: 1 },
      harmonica: { wave: W(k => k > 16 ? 0 : (k % 2 ? 1 : 0.55) / Math.pow(k, 0.7)), det: 1.004, g2: 0.5, hold: 1, atk: 0.03, rel: 0.06, level: 0.3, lp: 7, vib: 0.006, vel: 1 }
    };
    const ALIAS = { sopranosax: 'sax', altosax: 'sax', tenorsax: 'sax', frenchhorn: 'horn', upright: 'piano', egrand: 'piano', keyboard: 'piano', classicalguitar: 'nylon', guitarron: 'nylon', jazzguitar: 'guitar', electricguitar: 'guitar', cuatro: 'nylon',
      mandolin: 'steel', bouzouki: 'steel', charango: 'steel', buttonaccordion: 'accordion' };
    const toneOf = inst => TONE[inst] || TONE[ALIAS[inst]] || TONE.piano;
    /* the effect pedal's overdrive: notes that go through it share a waveshaper (soft clipping), a tone filter after it */
    let drive = null;
    const driveIn = () => { if (drive) return drive; const pre = ctx.createGain(), sh = ctx.createWaveShaper(), lpD = ctx.createBiquadFilter(), post = ctx.createGain(), curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 7) * 0.9; }
      sh.curve = curve; sh.oversample = '2x'; pre.gain.value = 3.2; lpD.type = 'lowpass'; lpD.frequency.value = 4200; lpD.Q.value = 0.7; post.gain.value = 0.32;
      pre.connect(sh); sh.connect(lpD); lpD.connect(post); post.connect(master); return (drive = pre); };
    /* the pitch wheel during a note (bends: its events, −1 … +1, two semitones each way): the oscillators follow it */
    const bendTo = (osc, f, bends, from, to, at) => { if (!bends || !bends.length) return; let lo = 0, hi = bends.length - 1, i = -1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (bends[m].t <= from) { i = m; lo = m + 1; } else hi = m - 1; }
      const r = v => f * Math.pow(2, v * 2 / 12);
      if (i >= 0 && bends[i].v) osc.frequency.setValueAtTime(r(bends[i].v), at(from));
      for (let k = i + 1; k < bends.length && bends[k].t < to; k++) osc.frequency.linearRampToValueAtTime(r(bends[k].v), at(bends[k].t)); };
    let voices = [], timer = null, plan = null, t0 = 0, rate = 1;
    const hz = n => 440 * Math.pow(2, (n - 69) / 12);
    function voice(n, v, when, dur, inst, gain, dim, fx) {   // (dim: the soft pedal's darker, quieter tone, 0 … 1; fx: { drive (through the overdrive), bends, t (the note's time in the song), rate })
      const T = toneOf(inst), f = hz(n), vel = v / 127, g = ctx.createGain(), lp = ctx.createBiquadFilter(), os = ctx.createOscillator(), o2 = ctx.createOscillator(), g2 = ctx.createGain();
      os.setPeriodicWave(T.wave); os.frequency.value = f; o2.setPeriodicWave(T.wave); o2.frequency.value = f * T.det; g2.gain.value = T.g2;   // (two strings, or two ranks, a touch apart: the shimmer)
      lp.type = 'lowpass'; const off = when + dur;
      if (T.hold) {   // an organ or a harmonium: the tone holds while the key is down, as loud however it was struck
        lp.frequency.value = Math.min(14000, f * (T.lp || 10) + 600); lp.Q.value = 0.3;
        const peak = (gain || 1) * 0.16 * T.level * (n < 40 ? 1.15 : 1) * (T.vel ? 0.45 + 0.75 * vel : 1);   // (a bowed note: as loud as it was played)
        g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(peak, when + T.atk); g.gain.setValueAtTime(peak, Math.max(when + T.atk, off)); g.gain.setTargetAtTime(0.0001, Math.max(when + T.atk, off), T.rel);
      } else {
        const bright = Math.min(14000, f * T.bright(vel) * (1 - 0.3 * (dim || 0)) + 400); lp.frequency.setValueAtTime(bright, when); lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.5, 300), when + T.lpT(n)); lp.Q.value = T.Q;
        const peak = (gain || 1) * (1 - 0.3 * (dim || 0)) * 0.16 * (T.level || 1) * Math.pow(vel, 1.6) * (n < 40 ? 1.2 : n > 84 ? 0.8 : 1), decay = T.dec(n);   // (low strings ring longer)
        g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(peak, when + 0.004); g.gain.setTargetAtTime(peak * 0.35, when + 0.004, 0.12); g.gain.setTargetAtTime(0.0001, when + 0.25, decay);
        g.gain.setTargetAtTime(0.0001, Math.max(off, when + 0.03), T.rel || 0.07 + 0.05 * (1 - n / 108));   // the damper
      }
      if (T.vib) { const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.4; lg.gain.setValueAtTime(0, when); lg.gain.linearRampToValueAtTime(f * T.vib, when + 0.35);
        lfo.connect(lg); lg.connect(os.frequency); lg.connect(o2.frequency); lfo.start(when); lfo.stop(when + dur + T.rel * 6 + 0.1); }   // (vibrato, coming in after the start)
      os.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(fx && fx.drive ? driveIn() : master);
      if (fx && fx.bends) { const at = tt => when + (tt - fx.t) / (fx.rate || 1); bendTo(os, f, fx.bends, fx.t, fx.t + dur * (fx.rate || 1), at); bendTo(o2, f * T.det, fx.bends, fx.t, fx.t + dur * (fx.rate || 1), at); }
      os.start(when); o2.start(when); const stopAt = off + (T.hold ? T.rel * 6 + 0.05 : 0.8); os.stop(stopAt); o2.stop(stopAt);
      const vo = { os, o2, g, stopAt }; voices.push(vo); os.onended = () => { voices = voices.filter(x => x !== vo); g.disconnect(); };
    }
    /* ── the drums and percussion (General MIDI channel 10): each note its own little sound, made of a pitched tone (a sine
       swept down for drums, square partials for bells) and filtered noise (heads, cymbals, shakers), each with its decay ── */
    let noiseBuf = null;
    const noise = () => { if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return noiseBuf; };
    const DRUMSND = n => {   // [tone: { f, f0 (start of a sweep), type, dec, lvl, f2 (a second partial) }, noise: { type, f, Q, dec, lvl, am (a rattle, Hz) }]
      const tom = f => [{ f, f0: f * 1.6, dec: 0.32, lvl: 1 }, { type: 'lowpass', f: 900, dec: 0.05, lvl: 0.25 }];
      switch (n) {
        case 35: case 36: return [{ f: 48, f0: 150, dec: 0.38, lvl: 1.6, sw: 0.09 }, { type: 'lowpass', f: 1500, dec: 0.012, lvl: 0.5 }];
        case 37: case 31: return [{ f: 820, dec: 0.025, lvl: 0.5, type: 'triangle' }, { type: 'highpass', f: 2500, dec: 0.02, lvl: 0.7 }];
        case 38: case 40: return [{ f: 190, f0: 260, dec: 0.08, lvl: 0.7, type: 'triangle' }, { type: 'bandpass', f: 2600, Q: 0.6, dec: 0.17, lvl: 1.2 }];
        case 39: return [null, { type: 'bandpass', f: 1300, Q: 1.2, dec: 0.12, lvl: 1.3, claps: 1 }];
        case 41: return tom(78); case 43: return tom(92); case 45: return tom(110); case 47: return tom(128); case 48: return tom(148); case 50: return tom(172);
        case 42: return [null, { type: 'highpass', f: 7500, dec: 0.045, lvl: 0.65 }];
        case 44: return [null, { type: 'highpass', f: 7000, dec: 0.035, lvl: 0.45 }];
        case 46: return [null, { type: 'highpass', f: 6500, dec: 0.38, lvl: 0.6 }];
        case 49: case 57: return [null, { type: 'highpass', f: 3800, dec: 1.5, lvl: 0.75 }];
        case 52: return [null, { type: 'bandpass', f: 3000, Q: 0.7, dec: 1.0, lvl: 0.9 }];
        case 55: return [null, { type: 'highpass', f: 6000, dec: 0.6, lvl: 0.6 }];
        case 51: case 59: return [{ f: 523, f2: 1490, type: 'square', dec: 0.5, lvl: 0.06 }, { type: 'highpass', f: 6000, dec: 0.55, lvl: 0.35 }];
        case 53: return [{ f: 790, f2: 1180, type: 'square', dec: 0.7, lvl: 0.12 }, { type: 'highpass', f: 6000, dec: 0.3, lvl: 0.25 }];
        case 54: return [null, { type: 'highpass', f: 6500, dec: 0.2, lvl: 0.7, am: 38 }];
        case 56: return [{ f: 562, f2: 845, type: 'square', dec: 0.22, lvl: 0.18, bp: 800 }, null];
        case 58: return [null, { type: 'bandpass', f: 2800, Q: 2, dec: 0.7, lvl: 0.8, am: 28 }];
        case 60: return [{ f: 410, f0: 470, dec: 0.13, lvl: 0.9 }, null]; case 61: return [{ f: 300, f0: 350, dec: 0.16, lvl: 0.9 }, null];
        case 62: return [{ f: 230, dec: 0.05, lvl: 0.9 }, { type: 'bandpass', f: 1200, dec: 0.02, lvl: 0.3 }]; case 63: return [{ f: 225, f0: 250, dec: 0.24, lvl: 1 }, null]; case 64: return [{ f: 165, f0: 185, dec: 0.3, lvl: 1 }, null];
        case 65: return [{ f: 430, dec: 0.3, lvl: 0.6, type: 'triangle' }, { type: 'bandpass', f: 3000, dec: 0.1, lvl: 0.4 }]; case 66: return [{ f: 310, dec: 0.32, lvl: 0.6, type: 'triangle' }, { type: 'bandpass', f: 2500, dec: 0.1, lvl: 0.4 }];
        case 67: return [{ f: 880, f2: 2310, dec: 0.3, lvl: 0.5 }, null]; case 68: return [{ f: 660, f2: 1730, dec: 0.3, lvl: 0.5 }, null];
        case 69: return [null, { type: 'highpass', f: 5000, dec: 0.08, lvl: 0.6 }]; case 70: return [null, { type: 'highpass', f: 6000, dec: 0.05, lvl: 0.6 }];
        case 71: return [{ f: 2250, dec: 0.12, lvl: 0.35, vib: 32, hold: 0.1 }, null]; case 72: return [{ f: 2250, dec: 0.15, lvl: 0.35, vib: 32, hold: 0.42 }, null];
        case 73: return [null, { type: 'bandpass', f: 2400, Q: 1.5, dec: 0.05, lvl: 1, am: 24, hold: 0.12 }]; case 74: return [null, { type: 'bandpass', f: 2400, Q: 1.5, dec: 0.06, lvl: 1, am: 24, hold: 0.36 }];
        case 75: return [{ f: 2500, dec: 0.05, lvl: 0.7 }, null];
        case 76: return [{ f: 1250, dec: 0.06, lvl: 0.8 }, { type: 'bandpass', f: 2500, dec: 0.01, lvl: 0.3 }]; case 77: return [{ f: 830, dec: 0.07, lvl: 0.8 }, { type: 'bandpass', f: 2000, dec: 0.01, lvl: 0.3 }];
        case 78: return [{ f: 600, f0: 380, dec: 0.12, lvl: 0.6, up: 1 }, null]; case 79: return [{ f: 320, f0: 650, dec: 0.22, lvl: 0.6 }, null];
        case 80: return [{ f: 4500, f2: 6750, dec: 0.12, lvl: 0.25 }, null]; case 81: return [{ f: 4500, f2: 6750, dec: 1.2, lvl: 0.25 }, null];
        case 82: return [null, { type: 'highpass', f: 5000, dec: 0.07, lvl: 0.6 }]; case 83: return [{ f: 5200, f2: 7600, dec: 0.25, lvl: 0.12 }, { type: 'highpass', f: 6000, dec: 0.2, lvl: 0.5, am: 40 }];
        case 84: return [{ f: 3000, dec: 0.5, lvl: 0.2, tree: 1 }, null]; case 85: return [null, { type: 'bandpass', f: 2200, Q: 1.5, dec: 0.03, lvl: 0.9, claps: 1 }];
        case 86: return [{ f: 62, f0: 80, dec: 0.15, lvl: 1.3 }, null]; case 87: return [{ f: 60, f0: 78, dec: 0.6, lvl: 1.3 }, null];
        case 33: return [{ f: 1600, dec: 0.03, lvl: 0.4 }, null]; case 34: return [{ f: 2400, dec: 0.05, lvl: 0.4 }, null];
        default: return [{ f: 900, dec: 0.05, lvl: 0.3, type: 'square' }, { type: 'bandpass', f: 1800, dec: 0.05, lvl: 0.4 }];
      } };
    /* the drummer's melodic percussion (General MIDI 113–119 on a melodic channel), pitched: a wood block, a taiko, a melodic tom, a synth drum, agogô bells */
    const PITCHED = (kind, n, nt) => { const f = hz(n);
      switch (kind) {
        case 'woodblock': { const fw = Math.max(500, Math.min(2600, f * 2)); return [{ f: fw, dec: 0.06, lvl: 0.8 }, { type: 'bandpass', f: fw * 2, dec: 0.012, lvl: 0.3 }]; }
        case 'taiko': { const ft = Math.max(45, Math.min(140, f * 0.5)); return [{ f: ft, f0: ft * 1.5, dec: 0.6, lvl: 1.5, sw: 0.08 }, { type: 'lowpass', f: 700, dec: 0.09, lvl: 0.5 }]; }
        case 'mtom': { const fm = Math.max(60, Math.min(400, f)); return [{ f: fm, f0: fm * 1.6, dec: 0.32, lvl: 1 }, { type: 'lowpass', f: 900, dec: 0.05, lvl: 0.25 }]; }
        case 'synthdrum': { const fs = Math.max(50, Math.min(500, f)); return [{ f: fs, f0: fs * 3, dec: 0.38, lvl: 1, sw: 0.16 }, null]; }
        case 'agogo': return [{ f, f2: f * 1.52, type: 'square', dec: 0.28, lvl: 0.16, bp: f * 1.2 }, null];
        case 'timp': return [{ f, f2: f * 1.5, f3: f * 1.99, dec: 1.6, lvl: 1.1 }, { type: 'lowpass', f: 600, dec: 0.08, lvl: 0.35 }];   // (a kettledrum: its pitch, with its fifth and octave)
        case 'fret': return [null, { type: 'bandpass', f: Math.max(1200, Math.min(4500, f * 8)), Q: 4, dec: 0.12, lvl: 0.55, hold: 0.06, sweep: 1 }];   // (fingers sliding along wound strings)
        /* the Venezuelan folk percussion, each always its own sound, whatever the note (d: how long the stroke lasts) */
        case 'charrasca': { const d = Math.max(0.05, nt ? nt.d : 0.2); return [{ f: 5400, f2: 7900, type: 'square', dec: 0.05, lvl: 0.025, hold: d * 0.85, bp: 6500 }, { type: 'bandpass', f: 3700, Q: 1.3, dec: 0.05, lvl: 1.1, am: Math.max(24, Math.min(110, 15 / d)), hold: d }]; }   // (steel teeth under the scraper's wires)
        case 'furruco': { const d = Math.max(0.06, nt ? nt.d : 0.3); return [{ f: 49, type: 'sawtooth', dec: 0.14, lvl: 1.05, hold: d, vib: 12, bp: 135 }, { type: 'lowpass', f: 360, dec: 0.1, lvl: 0.55, am: 22, hold: d }]; }   // (the head's low growl as the hands slide)
        case 'tambora': return [{ f: 96, f0: 150, dec: 0.34, lvl: 1.3, sw: 0.05 }, { type: 'lowpass', f: 1100, dec: 0.035, lvl: 0.4 }];   // (the head)
        case 'tamboraplate': return [{ f: 1250, dec: 0.025, lvl: 0.35, type: 'triangle' }, { type: 'bandpass', f: 1600, Q: 1.1, dec: 0.09, lvl: 1.25, claps: 1 }];   // (the plate on top: a clap)
      } return null; };
    function buildDrum(c, out, when, S2, off) {
      const srcs = []; let end = when + 0.05;
      const env = (g, lvl, dec, hold) => { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(lvl, when + 0.002); g.gain.setValueAtTime(lvl, when + 0.002 + (hold || 0)); g.gain.setTargetAtTime(0.0001, when + 0.002 + (hold || 0), dec / 3); end = Math.max(end, when + (hold || 0) + dec * 2.2); };
      const T = S2[0], N = S2[1];
      if (T) { const parts = T.tree ? [0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ f: T.f * Math.pow(0.93, k), at: k * 0.045 })) : [{ f: T.f, at: 0 }].concat(T.f2 ? [{ f: T.f2, at: 0, lv: 0.6 }] : [], T.f3 ? [{ f: T.f3, at: 0, lv: 0.35 }] : []);
        for (const p of parts) { const o = c.createOscillator(), g = c.createGain(); o.type = T.type || 'sine'; const w0 = when + p.at;
          if (T.f0) { o.frequency.setValueAtTime(T.f0, w0); o.frequency.exponentialRampToValueAtTime(T.f, w0 + (T.sw || 0.06)); } else o.frequency.setValueAtTime(p.f, w0);
          if (T.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = T.vib; lg.gain.value = T.f * 0.04; l.connect(lg); lg.connect(o.frequency); l.start(w0); l.stop(w0 + (T.hold || 0) + T.dec * 3); srcs.push(l); }
          let node = o; if (T.bp) { const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = T.bp; f.Q.value = 1.2; o.connect(f); node = f; }
          node.connect(g); g.connect(out); g.gain.setValueAtTime(0, w0); g.gain.linearRampToValueAtTime(T.lvl * (p.lv || 1), w0 + 0.002); g.gain.setValueAtTime(T.lvl * (p.lv || 1), w0 + 0.002 + (T.hold || 0)); g.gain.setTargetAtTime(0.0001, w0 + 0.002 + (T.hold || 0), T.dec / 3);
          end = Math.max(end, w0 + (T.hold || 0) + T.dec * 2.2); o.start(w0); srcs.push(o); } }
      if (N) { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise(); s.loop = true; f.type = N.type; f.frequency.value = N.f; f.Q.value = N.Q || 0.8;
        s.connect(f); f.connect(g); g.connect(out);
        if (N.claps) { g.gain.setValueAtTime(0, when); for (let k = 0; k < 3; k++) { g.gain.linearRampToValueAtTime(N.lvl, when + k * 0.011 + 0.001); g.gain.linearRampToValueAtTime(N.lvl * 0.2, when + k * 0.011 + 0.009); } g.gain.setTargetAtTime(0.0001, when + 0.035, N.dec / 3); end = Math.max(end, when + N.dec * 2.5); }
        else env(g, N.lvl, N.dec, N.hold);
        if (N.sweep) { f.frequency.setValueAtTime(N.f * 0.6, when); f.frequency.exponentialRampToValueAtTime(N.f * 1.4, when + (N.hold || 0) + N.dec); }
        if (N.am) { const l = c.createOscillator(), lg = c.createGain(), am = c.createGain(); l.type = 'square'; l.frequency.value = N.am; lg.gain.value = 0.5; am.gain.value = 0.5; l.connect(lg); lg.connect(am.gain); g.disconnect(); g.connect(am); am.connect(out); l.start(when); l.stop(end + 0.1); srcs.push(l); }
        s.start(when, off); srcs.push(s); }
      for (const s of srcs) s.stop(end + 0.05);
      return { srcs, end };
    }
    /* each kind of hit (its sound's recipe) rendered once, offline, and played back as a recording at its loudness: three takes
       of those with noise in them, played in turn. The first hits of a kind, while it renders, are made as before */
    const DRUMBUF = new Map();
    const drumLen = S2 => { const T = S2[0], N = S2[1]; let e = 0.05; if (T) e = Math.max(e, (T.tree ? 7 * 0.045 : 0) + (T.hold || 0) + T.dec * 2.2); if (N) e = Math.max(e, N.claps ? N.dec * 2.5 : (N.hold || 0) + N.dec * 2.2); return e + 0.12; };
    function renderDrum(key, S2) { const E = { bufs: [], k: 0 }; DRUMBUF.set(key, E); if (typeof OfflineAudioContext === 'undefined') return E;
      const sr = ctx.sampleRate, len = Math.max(64, Math.ceil(drumLen(S2) * sr)); let p = Promise.resolve();
      for (let k = 0; k < (S2[1] ? 3 : 1); k++) p = p.then(() => { const oc = new OfflineAudioContext(1, len, sr), g = oc.createGain(); g.connect(oc.destination); buildDrum(oc, g, 0, S2, Math.random() * 0.8); return oc.startRendering(); }).then(buf => { E.bufs.push(buf); });
      p.catch(() => {}); return E; }
    const drumKey = S2 => JSON.stringify(S2);
    function drumVoice(n, v, when, gain, spec) {
      const S2 = spec || DRUMSND(n), vel = Math.pow(v / 127, 1.4), out = ctx.createGain(); out.gain.value = (gain || 1) * 0.3 * vel; out.connect(master);
      const key = drumKey(S2), E = DRUMBUF.get(key) || renderDrum(key, S2); let srcs, end;
      if (E.bufs.length) { const s = ctx.createBufferSource(); s.buffer = E.bufs[E.k = (E.k + 1) % E.bufs.length]; s.connect(out); s.start(when); end = when + s.buffer.duration; s.stop(end + 0.02); srcs = [s]; }
      else ({ srcs, end } = buildDrum(ctx, out, when, S2, Math.random() * 0.8));
      const vo = { os: srcs[0], o2: srcs[srcs.length - 1], g: out, stopAt: end }; voices.push(vo); srcs[0].onended = () => { voices = voices.filter(x => x !== vo); out.disconnect(); };
    }
    /* a percussion note's sound recipe (a folk stroke's length to the hundredth of a second, so its recipes stay few) */
    const drumSpec = nt => nt.fret ? PITCHED('fret', nt.n) : nt.tone ? PITCHED(nt.tone, nt.n, nt.folk ? { d: Math.round(nt.d / rate * 100) / 100 } : null) : null;
    /* how long a note really sounds: held on by the sustain pedal until it lifts */
    const heldBy = (ev, end) => { let on = false; for (const e of ev) { if (e.t <= end) { on = e.on; continue; } if (on && !e.on) return e.t; if (!on) break; on = e.on; } return on ? end + 4 : end; };
    /* the sostenuto: holds only the notes already down when it was pressed, until it lifts */
    const sostTo = (sost, nt, end) => { let r = end; for (let i = 0; i < sost.length; i++) { const e = sost[i]; if (!e.on || e.t < nt.t || e.t > nt.t + nt.d) continue; const off = sost.slice(i + 1).find(x => !x.on); r = Math.max(r, off ? off.t : end + 4); } return r; };
    const heldTo = (q, nt) => { const end = nt.t + nt.d; return Math.max(heldBy(q.pedal, end), q.sost.length ? sostTo(q.sost, nt, end) : end); };
    /* a musician's part: their notes on their instrument, with their pedals (the sustain, the sostenuto and the soft pedal,
       a Hammond's swell), as far as the instrument has them */
    function partOf(p, gain) {
      if (p.family === 'drums' || p.family === 'timpani') return { notes: p.notes, inst: 'drums', drums: true, gain: (gain || 1) * (p.family === 'timpani' ? 1.2 : 1), i: 0 };
      if (p.family === 'voice') return { notes: p.notes, inst: p.tone || p.inst, ped: false, gain: gain || 1, i: 0 };
      const F = (global.HouseItems3D.FEET[p.inst] || (() => null))(0), has = id => F && F.pedals.some(pd => pd.id === id);
      return { notes: p.notes, inst: p.tone || p.inst, ped: true, gain: gain || 1, i: 0, bends: p.bendsBy || null, pedal: p.family === 'keys' && !has('sustain') ? [] : (p.pedals || []),
        sost: has('sostenuto') && p.cc ? p.cc[66].map(e => ({ t: e.t, on: e.v > 0.5 })) : [], soft: has('soft') && p.cc ? p.cc[67] : [], swell: has('swell') && p.cc ? p.cc[11] : null };
    }
    /* what plays: the musicians' parts and, if wanted, the music nobody plays (as a piano, a little softer) */
    let parts = [];
    function pump() {
      const now = ctx.currentTime, horizon = now + 0.6;
      for (const q of parts) while (q.i < q.notes.length) { const nt = q.notes[q.i], at = nt.t + (nt.off || 0), when = t0 + at / rate; if (when > horizon) break;
        if (when >= now - 0.02 && (q.drums || nt.fret)) { if (nt.tone && TONE[nt.tone]) voice(nt.n, nt.v, Math.max(now, when), Math.min(nt.d, 1.2) / rate, nt.tone, q.gain);   // (a tinkle bell, a steel drum: pitched notes on their own tone)
          else drumVoice(nt.n, nt.v, Math.max(now, when), q.gain, drumSpec(nt)); }
        else if (when >= now - 0.02) { const g = q.swell ? q.gain * (0.3 + 0.7 * lineAt(q.swell, nt.t)) : q.gain, dim = q.soft && q.soft.length ? curveAt(q.soft, nt.t, 0.05, 0.05) : 0;
          const bends = q.bends && q.bends[nt.tr + ':' + nt.ch], fx = nt.dist || bends ? { drive: !!nt.dist, bends, t: at, rate } : null;
          voice(nt.n, nt.v, Math.max(now, when), nt.pizz ? Math.min(nt.d, 0.6) / rate : ((q.ped ? heldTo(q, nt) : nt.t + nt.d) - nt.t) / rate, nt.pizz ? 'pizz' : nt.harm ? 'harm' : nt.slap ? 'slap' : nt.muted ? 'mutedtrumpet' : q.inst, nt.dist ? g * 0.8 : g, dim, fx); } q.i++; }
    }
    /* play(plan, from, rate, withRest): one musician and (withRest) the rest of the music;
       playMany(plans, rest, from, rate): several musicians at once, and the notes in rest (nobody's) as a piano */
    function start(list, from, r) {
      stop(); rate = r || 1; t0 = ctx.currentTime + 0.12 - (from || 0) / rate; parts = list;
      for (const q of parts) while (q.i < q.notes.length && q.notes[q.i].t + (q.notes[q.i].off || 0) < (from || 0) - 0.001) q.i++;
      /* the percussion's kinds of hit rendered ahead, as the music starts (each once) */
      for (const q of parts) if (q.drums) for (const nt of q.notes) { if (nt.tone && TONE[nt.tone]) continue; const S2 = drumSpec(nt) || DRUMSND(nt.n), key = drumKey(S2); if (!DRUMBUF.has(key)) renderDrum(key, S2); }
      pump(); timer = setInterval(pump, 120); return t0;
    }
    function play(p, from, r, withRest) { plan = p;
      return start([partOf(p)].concat(withRest !== false && p.rest && p.rest.length ? [{ notes: p.rest, inst: 'piano', ped: false, gain: 0.7, i: 0 }] : []), from, r); }
    function playMany(plans, rest, from, r) { const g = 1 / Math.sqrt(Math.max(1, plans.length * 0.7));
      return start(plans.map(p => partOf(p, g)).concat(rest && rest.length ? [{ notes: rest, inst: 'piano', ped: false, gain: 0.6 * g, i: 0 }] : []), from, r); }
    function stop() { if (timer) clearInterval(timer); timer = null; const now = ctx.currentTime;
      for (const v of voices) { try { v.g.gain.cancelScheduledValues(now); v.g.gain.setTargetAtTime(0, now, 0.03); v.os.stop(now + 0.15); v.o2.stop(now + 0.15); } catch (e) {} } }
    return { play, playMany, stop, master, set volume(v) { master.gain.value = v; }, get volume() { return master.gain.value; }, get drumKinds() { let n = 0; for (const E of DRUMBUF.values()) if (E.bufs.length) n++; return { kinds: DRUMBUF.size, recorded: n }; } };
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
  /* a pose's mirror image (a left-handed player): the left and right joints swapped, and every turn out of the body's
     own plane (swings, rolls, twists, the head's turn and tilt) the other way; the bends in the body's plane are their own mirror */
  const NEG3 = /Swing$|Roll$|^headYaw$|^headTilt$|^bodyTilt$|^torsoTilt$|^torsoTwist$|^pelvisTwist$|^turn$/;
  const swapLR = k => k.replace(/([a-z])L(?=[A-Z]|$)/, '$1\u0000').replace(/([a-z])R(?=[A-Z]|$)/, '$1L').replace('\u0000', 'R');
  function mirrorPose(p) { const j = {}, x3 = {};
    for (const k in p.j) j[swapLR(k)] = p.j[k];
    for (const k in p.x3 || {}) { const v = p.x3[k]; x3[swapLR(k)] = NEG3.test(k) ? -v : v; }
    return Object.assign({}, p, { j, x3 }, p.shift ? { shift: [-p.shift[0], p.shift[1], p.shift[2]] } : {}); }
  /* swaying without the feet sliding: standing, the hips move sideways over feet that stay put, both legs leaning as
     the two side links of a four-bar linkage (the floor and the pelvis the other two), the hips dropping as the legs lean,
     the chest leaning back a little the other way; sitting, the body sways from the waist, the hips and legs still.
     amt: the sideways sway (px, + to the player's left); legLen: hip to ankle; returns the pose's shift */
  function sway(x3, amt, stand, legLen) {
    if (!stand) { x3.torsoTilt = (x3.torsoTilt || 0) + amt * 0.45; return null; }
    const phi = Math.asin(Math.max(-0.3, Math.min(0.3, amt / legLen))), deg = phi * 180 / Math.PI;
    x3.hipLSwing = (x3.hipLSwing || 0) - deg; x3.hipRSwing = (x3.hipRSwing || 0) - deg; x3.torsoTilt = (x3.torsoTilt || 0) - deg * 0.5;
    return [amt, -legLen * (1 - Math.cos(phi)), 0]; }
  /* how the chest moved from pose a to pose b (probe results): p(q) moves a point with it, v(d) turns a direction */
  function chestDelta(a, b) { const Ra = a.frames.chest, Rb = b.frames.chest, P0 = a.pts.sternum, P1 = b.pts.sternum;
    const A = [0, 1, 2].map(r => [0, 1, 2].map(c => Rb[0][r] * Ra[0][c] + Rb[1][r] * Ra[1][c] + Rb[2][r] * Ra[2][c]));
    const v = d => [0, 1, 2].map(r => A[r][0] * d[0] + A[r][1] * d[1] + A[r][2] * d[2]);
    return { A, P0, P1, v, p: q => { const w = v([q[0] - P0[0], q[1] - P0[1], q[2] - P0[2]]); return [w[0] + P1[0], w[1] + P1[1], w[2] + P1[2]]; } }; }
  function heldMesh(THREE, scene, id, hipH) {
    const I3 = global.HouseItems3D, B = I3.BOWED[id], G = I3.bowed(THREE, id, hipH), pieces = I3.item(THREE, id, { col: (I3.META[id] || {}).col || '#CC6600', side: 1 });
    const pos = [], col = [], idx = [];
    for (const P of pieces) { const o = pos.length / 3; for (let i = 0; i < P.pos.length; i += 3) { const v = G.at([P.pos[i] * B.sc, P.pos[i + 1] * B.sc, P.pos[i + 2] * B.sc]); pos.push(v[0], v[1], v[2]); }
      for (let i = 0; i < P.col.length; i++) col.push(P.col[i]); for (let i = 0; i < P.idx.length; i++) idx.push(P.idx[i] + o); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x553322, side: THREE.DoubleSide }), mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; scene.add(mesh);
    const K = global.HouseCharacterThree.METRES_PER_PX, Mw = new THREE.Matrix4(), Md = new THREE.Matrix4(), Ml = new THREE.Matrix4();
    function update(person, dl, low) { const pl = person.placed; if (!pl) return;
      Mw.set(pl.cy * K, 0, pl.sy * K, pl.ox, 0, K, 0, pl.oy, -pl.sy * K, 0, pl.cy * K, pl.oz, 0, 0, 0, 1);   // (the person's frame to the world, as toWorld)
      const A = dl.A, t = [0, 1, 2].map(r => dl.P1[r] - (A[r][0] * dl.P0[0] + A[r][1] * dl.P0[1] + A[r][2] * dl.P0[2]));
      Md.set(A[0][0], A[0][1], A[0][2], t[0], A[1][0], A[1][1], A[1][2], t[1], A[2][0], A[2][1], A[2][2], t[2], 0, 0, 0, 1); Ml.makeTranslation(0, low, 0);
      mesh.matrix.copy(Mw).multiply(Md).multiply(Ml); mesh.matrixWorldNeedsUpdate = true; }
    return { update, dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); } };
  }
  const legLenOf = (crowd, person, j, x3) => { const g = crowd.probe(person, { j, turn: -90, x3: x3 || {} }).g, a = g.pts.hipL, b = g.pts.ankleL; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
  /* the fretting arm's elbow: out to the side, down and back (tucked behind the neck, never swinging forward into the body) */
  const FRET_ELBOW = [0.6, -0.7, -0.55];
  /* standing with the instrument on a strap: the feet a little apart, the knees soft */
  const GSTAND = { root: 0, pelvis: 0, torso: -4, neck: -18, hipL: 0, kneeL: -3, ankleL: 93, hipR: 4, kneeR: -4, ankleR: 90 };
  const GBASE = { root: 0, pelvis: 0, torso: -9, neck: -20, hipL: 86, kneeL: -86, ankleL: 90, hipR: 86, kneeR: -86, ankleR: 90 };
  /* a chord's fingering: each note on its own string; fretted notes within frets p … p+3 (p ≥ 1), open strings anywhere */
  function finger(keys, G, prevP) {
    const T = G.TUNING, F = G.frets, NS = T.length; let best = null;
    for (let p = 1; p <= F - 3; p++) {
      const used = new Array(NS).fill(false), as = [];
      let miss = 0, cost = Math.abs(p - prevP) * 0.6 + p * 0.15;   // (nearer the last position, and lower down the neck)
      for (const k of keys.slice().sort((a, b) => b - a)) {   // (the highest first: it gets the highest string it can)
        let pickS = -1, pickF = 0;
        for (let s = NS - 1; s >= 0; s--) { if (used[s]) continue; const f = k - T[s]; if (f === 0 || (f >= p && f <= p + 3)) { pickS = s; pickF = f; break; } }
        if (pickS < 0) { miss++; continue; } used[pickS] = true; as.push({ key: k, s: pickS, f: pickF });
      }
      cost += miss * 20;
      if (!best || cost < best.cost) best = { p, as, cost, miss };
    }
    return best;
  }
  /* o.id: which instrument (HouseItems3D.LUTES: 'guitar', 'mandolin', 'banjo', 'cuatro' …); its strings, tuning and frets */
  function analyzeGuitar(song, o) {
    o = o || {}; const LU = global.HouseItems3D.LUTES, id = LU[o.id] ? o.id : 'guitar', G = { TUNING: LU[id].tune, frets: LU[id].frets }, T = G.TUNING, NS = T.length;
    /* the extra channels (an electric guitar's or bass's): o.dist the tracks played through the pedal's overdrive (and any
       overdriven or distortion guitar, General MIDI 30 and 31), o.harm the tracks played as harmonics (and GM 32, guitar
       harmonics), o.fret the guitar fret noise (GM 121): the hand sliding along the strings, no note */
    const xtra = [o.dist, o.harm, o.fret, o.slap].filter(Boolean), only = o.only && xtra.length ? new Set([...o.only, ...xtra.flatMap(x => [...x])]) : o.only;
    const all = pick(song, Object.assign({}, o, { only })), isFret = n => (o.fret && o.fret.has(n.tr)) || n.prog === 120;
    const slides = all.filter(isFret).map(n => ({ t: n.t, d: Math.min(0.5, Math.max(0.12, n.d)), n: n.n, v: n.v, tr: n.tr, ch: n.ch, fret: true }));
    const notes = all.filter(n => !isFret(n)), accentV = accentOf(notes);
    for (const n of notes) { if ((o.dist && o.dist.has(n.tr)) || n.prog === 29 || n.prog === 30) n.dist = true; if ((o.harm && o.harm.has(n.tr)) || n.prog === 31) n.harm = true; if ((o.slap && o.slap.has(n.tr)) || n.prog === 36 || n.prog === 37) n.slap = true; }
    const lo = Math.min(...T), hi = Math.max(...T) + G.frets;
    for (const n of notes) { n.key = n.n; while (n.key < lo) n.key += 12; while (n.key > hi) n.key -= 12; }
    /* notes struck together make a chord; harmonics are played on their own (a harmonic and a fretted note at once: the harmonic waits a moment) */
    const groups = []; for (const n of notes) { const g = groups[groups.length - 1]; if (g && n.t - g.t < 0.035 && !!g.harm === !!n.harm) g.notes.push(n); else groups.push({ t: n.t, notes: [n], harm: !!n.harm }); }
    for (let i = 1; i < groups.length; i++) if (groups[i].t - groups[i - 1].t < 0.035) { groups[i].t = groups[i - 1].t + 0.04; for (const n of groups[i].notes) n.t = groups[i].t; }
    let prevP = 2; const strikes = [], counts = { legato: 0, staccato: 0, accent: 0 };
    groups.forEach((g, i) => {
      /* at most a note a string: the lowest and highest kept, then the loudest */
      let ns = g.notes.slice(); if (ns.length > NS) ns = [ns[0], ...ns.slice(1, -1).sort((a, b) => b.v - a.v).slice(0, NS - 2), ns[ns.length - 1]];
      let fg = finger([...new Set(ns.map(n => n.key))], G, prevP), harm = false;
      /* harmonics: the string touched over the 12th fret (an octave up), the 7th (an octave and a fifth) or the 5th (two octaves) */
      if (ns.every(n => n.harm)) { const used = new Set(), as = [];
        for (const k of [...new Set(ns.map(n => n.n))].sort((a, b) => b - a)) { let pk = null; for (let s2 = NS - 1; s2 >= 0 && !pk; s2--) { if (used.has(s2)) continue; for (const [iv, f] of [[12, 12], [19, 7], [24, 5], [28, 4]]) if (k - T[s2] === iv) { pk = { key: k, s: s2, f }; break; } }
          if (pk) { used.add(pk.s); as.push(pk); for (const n of ns) if (n.n === k) n.key = k; } }
        if (as.length) { const fr = as.reduce((m, a) => m + a.f, 0) / as.length; fg = { p: fr - 1.2, as, miss: 0 }; harm = true; } }
      const at = new Map(fg.as.map(a => [a.key, a]));
      for (const n of ns) { const a = at.get(n.key); n.s = a ? a.s : null; n.f = a ? a.f : null; }
      const fretted = fg.as.filter(a => a.f > 0); if (fretted.length) prevP = fg.p;
      const next = groups[i + 1], ioi = next ? next.t - g.t : 9;
      for (const n of ns) { n.art = artOf(n, ioi, accentV); counts[n.art]++; }
      const ss = ns.filter(n => n.s != null).map(n => n.s), sMin = ss.length ? Math.min(...ss) : Math.floor((NS - 1) / 2), sMax = ss.length ? Math.max(...ss) : Math.ceil((NS - 1) / 2);
      const art = ns.some(n => n.art === 'accent') ? 'accent' : ns.every(n => n.art === 'staccato') ? 'staccato' : 'legato';
      if (harm) prevP = fg.p;
      /* slapped: the thumb bouncing off a low string at the end of the neck; popped: a finger under a high one, snapping it */
      const slap = ns.some(n => n.slap), pop = slap && ns.every(n => n.s == null || n.s >= 2);
      strikes.push({ slap, pop, t: g.t, notes: ns, d: Math.max(...ns.map(n => n.d)), v: Math.max(...ns.map(n => n.v)), art, ioi, p: prevP, fretted: fretted.length > 0, harm, dist: ns.some(n => n.dist),
        sMin, sMax, fs: fretted.length ? fretted.reduce((m, a) => m + a.s, 0) / fretted.length : (sMin + sMax) / 2, strum: ss.length >= Math.min(3, NS) });
      g.kept = ns;
    });
    /* strums: down, and when they come quickly (within 0.34 s) down and up in turn; the strings sound one after
       another as the hand crosses them (nt.off: low to high going down, high to low going up) */
    let down = true;
    strikes.forEach((s, i) => { const prev = strikes[i - 1];
      s.dir = s.strum ? (prev && prev.strum && s.t - prev.t < 0.34 ? -prev.dir : 1) : 1;
      const sp = GSTYLE[s.art].dur / Math.max(1, s.sMax - s.sMin);
      for (const n of s.notes) n.off = s.strum && n.s != null ? (s.dir > 0 ? n.s - s.sMin : s.sMax - n.s) * sp : 0; });
    const kept = groups.flatMap(g => g.kept), rest = others(song, Object.assign({}, o, { only }));
    const first = kept.length ? kept[0].t : 0, last = kept.reduce((m, n) => Math.max(m, n.t + n.d), 0);
    /* the pitch wheel on the tracks played (per track and channel, for the sound), and all of it together (for the pedal) */
    const mine = new Set(all.map(n => n.tr)), bends = (song.bends || []).filter(b2 => mine.has(b2.tr)), bendsBy = {};
    for (const b2 of bends) (bendsBy[b2.tr + ':' + b2.ch] = bendsBy[b2.tr + ':' + b2.ch] || []).push(b2);
    /* the overdrive switched on and off: just before the first note that has it after one that hasn't, and back */
    const distEv = []; let on = false; for (const sk of strikes) if (sk.dist !== on) { on = sk.dist; distEv.push({ t: sk.t - 0.18, on }); }
    const sounds = kept.concat(slides).sort((a, b) => a.t - b.t);
    return { inst: id, family: 'lute', strings: NS, notes: sounds, rest, strikes, slides, bends, bendsBy: bends.length ? bendsBy : null, distEv, pedals: [], counts, accentV, first, last, start: Math.min(first, rest.length ? rest[0].t : first),
      end: Math.max(last, rest.reduce((m, n) => Math.max(m, n.t + n.d), 0)), duration: song.duration, tempos: song.tempos };
  }

  /* ══ the effect pedal of an electric guitar or bass: a rocker (a treadle on a housing, as a wah or whammy pedal) under the
     right foot. The foot rocks it with the pitch wheel (toe down for a bend up; with bends both ways, level in the middle),
     and a firm press of the toe right down clicks its switch, the overdrive on (its light red) or off ══ */
  function fxPedalK(plan, t) { const B = plan.bends || [], neg = plan._neg != null ? plan._neg : (plan._neg = B.some(b => b.v < -0.05));
    let v = 0; if (B.length) { let lo = 0, hi = B.length - 1, i = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (B[m].t <= t) { i = m; lo = m + 1; } else hi = m - 1; }
      if (i >= 0) { const a = B[i], b = B[i + 1]; v = b && b.t - a.t < 0.08 ? a.v + (b.v - a.v) * (t - a.t) / (b.t - a.t) : a.v; } }
    let k = neg ? 0.42 + 0.4 * v : 0.82 * Math.max(0, v);
    for (const e of plan.distEv || []) { const dt = t - e.t; if (dt > -0.09 && dt < 0.12) k = Math.max(k, dt < 0 ? lerp(k, 1, smooth((dt + 0.09) / 0.07)) : lerp(1, k, smooth(dt / 0.12))); }   // (the click)
    return Math.max(0, Math.min(1, k)); }
  const distAt = (plan, t) => { let on = false; for (const e of plan.distEv || []) { if (e.t + 0.02 > t) break; on = e.on; } return on; };
  function fxPedalMesh(THREE, scene, pd) {
    const K = global.HouseCharacterThree.METRES_PER_PX, toW = global.HouseCharacterThree.toWorld, I3 = global.HouseItems3D, g = new THREE.Group(); scene.add(g);
    const dark = new THREE.MeshPhongMaterial({ color: 0x23252b, shininess: 50 }), tread = new THREE.MeshPhongMaterial({ color: 0x3a3d44, shininess: 30 }), rub = new THREE.MeshLambertMaterial({ color: 0x111111 }), chrome = new THREE.MeshPhongMaterial({ color: 0xc9ced6, shininess: 90, specular: 0xffffff });
    const led = new THREE.MeshBasicMaterial({ color: 0x441111 }), geos = [], box = (s, m) => { const gg = new THREE.BoxGeometry(...s); geos.push(gg); const x = new THREE.Mesh(gg, m); g.add(x); return x; };
    const L = pd.len, W = pd.w, hz = pd.hinge[0], housing = box([W + 4, pd.hinge[1], L + 4], dark), top = box([W, 1, L], tread), sw = box([5, 2, 5], chrome), lamp = box([2.4, 2.4, 2.4], led), jack = box([W + 8, 2, 3], rub);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), yax = new THREE.Vector3(0, 1, 0), basis = new THREE.Matrix4();
    function update(person, k, on, left) { const pl = person.placed; if (!pl) return; const low = person.lowPin != null ? person.lowPin : pl.g.low, X = v => left ? -v : v;
      g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.setScalar(1);
      const place = (obj, c, R) => { const w = toW(pl, [X(c[0]), c[1] + low, c[2]]); obj.position.set(w[0], w[1], w[2]); qy.setFromAxisAngle(yax, Math.atan2(pl.sy, pl.cy));
        if (R) { basis.makeBasis(new THREE.Vector3(...R[0]), new THREE.Vector3(...R[1]), new THREE.Vector3(left ? R[2][0] : R[2][0], R[2][1], R[2][2])); q.setFromRotationMatrix(basis).premultiply(qy); obj.quaternion.copy(q); } else obj.quaternion.copy(qy); obj.scale.setScalar(K); };
      place(housing, [pd.x, pd.hinge[1] / 2, hz + L / 2]); place(jack, [pd.x, pd.hinge[1] * 0.6, hz + L + 1]);
      const P = I3.pedalAt(Object.assign({}, pd, { t: 1 }), k); place(top, [P.c[0], P.c[1] + 0.5, P.c[2]], P.R);
      place(sw, [pd.x, pd.hinge[1] + 0.2, hz + L - 3]); place(lamp, [pd.x + W / 2 - 3, pd.hinge[1] + 0.6, hz + L + 0.5]); led.color.set(on ? 0xff3322 : 0x3a1111); }
    return { update, dispose() { scene.remove(g); for (const x of geos) x.dispose(); for (const m of [dark, tread, rub, chrome, led]) m.dispose(); } };
  }
  /* a pick: a rounded triangle, its tip toward the strings (k: how big; a shamisen's bachi is a broad fan) */
  function pickMesh(THREE, scene, k) {
    const sh = new THREE.Shape(), w = 6.2 * k, h = 7.4 * k; sh.moveTo(0, h); sh.quadraticCurveTo(w * 0.62, h * 0.18, w * 0.5, -h * 0.2); sh.quadraticCurveTo(0, -h * 0.42, -w * 0.5, -h * 0.2); sh.quadraticCurveTo(-w * 0.62, h * 0.18, 0, h);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: k > 2 ? 0.9 : 0.5, bevelEnabled: false }); geo.translate(0, -h * 0.55, 0);
    const mat = new THREE.MeshPhongMaterial({ color: k > 2 ? 0xe8dcc0 : 0xff6a2a, shininess: 80 }), m = new THREE.Mesh(geo, mat); scene.add(m); m.visible = false;
    const K = global.HouseCharacterThree.METRES_PER_PX, B = new THREE.Matrix4();
    function update(person, P, tip, face, left) { const pl = person.placed; if (!pl) { m.visible = false; return; } m.visible = true;
      const X = left ? q => [-q[0], q[1], q[2]] : q => q, W2 = v => [v[0] * pl.cy + v[2] * pl.sy, v[1], -v[0] * pl.sy + v[2] * pl.cy];
      const Yv = nrm(X(tip)), z0 = X(face), Zv = nrm(sub(z0, mul(Yv, dot(z0, Yv)))), Xv = [Yv[1] * Zv[2] - Yv[2] * Zv[1], Yv[2] * Zv[0] - Yv[0] * Zv[2], Yv[0] * Zv[1] - Yv[1] * Zv[0]];
      B.makeBasis(new THREE.Vector3(...W2(Xv)), new THREE.Vector3(...W2(Yv)), new THREE.Vector3(...W2(Zv))); m.quaternion.setFromRotationMatrix(B); m.position.set(...global.HouseCharacterThree.toWorld(pl, X(P))); m.scale.setScalar(K); }
    return { update, dispose() { scene.remove(m); geo.dispose(); mat.dispose(); } };
  }
  function guitarist(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, scene = o.scene, ST = plan.strikes, id = plan.inst, NS = plan.strings || 6, MID = (NS - 1) / 2, LS = global.HouseItems3D.LUTES[id] || {};
    const st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } } }, prev = { L: null, R: null };
    const find = t => { let lo = 0, hi = ST.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ST[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
    let strings = null; if (THREE && scene) strings = stringLines(THREE, scene, NS);
    /* a pick (a plectrum) in the strumming hand, between the thumb and the first finger: the steel-string and electric guitars,
       the mandolin, the bouzouki; a shamisen's bachi, a big fan-shaped one */
    const PICK = { guitar: 1, electricguitar: 1, jazzguitar: 1, mandolin: 1, bouzouki: 1, shamisen: 3.2 }, pick3 = PICK[id] && THREE && scene ? pickMesh(THREE, scene, PICK[id]) : null;
    /* o.stand: standing, the instrument on a strap (not a sitar or a shamisen); o.left: left-handed (the mirror image) */
    const stand = !!o.stand && !LS.sitOnly, left = !!o.left;
    const GB = Object.assign({}, stand ? GSTAND : GBASE, stand ? {} : LS.pose || {});
    person.lowPin = null; person.lowPin = crowd.probe(person, { j: Object.assign({}, GB), turn: -90 }).g.low;   // (the floor stays put while a foot taps)
    const LEG = legLenOf(crowd, person, GB, {});
    /* the effect pedal (o.pedal: an electric guitar or bass), under the right foot (house-items-three.js FEET.fxsit / fxstand) */
    const hipH0 = Math.max(0, Math.round(-person.lowPin / 8) * 8), fxId = stand ? 'fxstand' : 'fxsit';
    const feet = o.pedal ? feetOf(S, fxId, Object.assign(Object.create(plan), { cc: { 11: [], 64: [], 66: [], 67: [] }, fxK: t => fxPedalK(plan, t) }), GB, hipH0) : null;
    const pmesh = feet && THREE && scene ? fxPedalMesh(THREE, scene, feet.F.pedals[0]) : null;
    const slideAt = t => { for (const sl of plan.slides || []) { if (sl.t > t) break; if (t < sl.t + sl.d) return Math.sin(Math.PI * (t - sl.t) / sl.d) * (sl.n % 2 ? 1 : -1); } return 0; };
    function at(t) {
      const j = Object.assign({}, GB), x3 = {};
      const i = find(t), cur = ST[i], nxt = ST[i + 1];
      /* the body: leaning in on accents, a little sway, the head down to the fretting hand */
      let acc = 0; for (let k = i; k >= 0 && ST[k].t > t - 0.5; k--) if (ST[k].art === 'accent') acc = Math.max(acc, Math.exp(-(t - ST[k].t) / 0.18));
      j.torso = GB.torso - 6 * acc; j.neck = GB.neck - 5 * acc; const shift = sway(x3, 2.6 * Math.sin(t * 1.4), stand, LEG); x3.headYaw = LS.yaw != null ? LS.yaw : 16; x3.headTilt = -4;   // (looking down to the fretting hand, on the player's left)
      /* the face and the head with the music's mood (expressor(): o.express) */
      { const ex = o.express ? o.express.at(t) : null; if (ex) { j.neck += ex.neck; j.torso += ex.torso; x3.headTilt = (x3.headTilt || 0) + ex.headTilt; if (ex.tap) j.ankleL = GB.ankleL + 14 * ex.tap; } }   // (the left foot taps the beat)
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, low = g0.low, hipH = Math.max(0, Math.round(-low / 8) * 8);
      const Gp = global.HouseItems3D.lute(THREE, id, hipH), W = v => { const q = Gp.at(v); return [q[0], q[1] + low, q[2]]; };   // guitar units → person-local
      const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      /* where the hands are going: the rest (lap) amount, before the first strike and after the last */
      let lap = 0;
      if (!cur) lap = nxt ? 1 - smooth((t - (nxt.t - 1.2)) / 0.9) : 1;
      else if (!nxt && t > cur.t + cur.d + 0.8) lap = smooth((t - cur.t - cur.d - 0.8) / 1.0);
      else if (nxt && nxt.t - (cur.t + cur.d) > 2.5) lap = smooth((t - cur.t - cur.d - 0.6) / 0.8) * (1 - smooth((t - (nxt.t - 1.2)) / 0.9));
      /* ── the left hand: on the neck at the strike's position ── */
      const pos = s => s ? s.p + 1.2 : 2.2, sNow = cur || nxt;
      let fp = pos(sNow), fs = sNow ? sNow.fs : MID, lift = 0, vib = 0;
      const harmTouch = cur && cur.harm && t < cur.t + cur.d;   // (a harmonic: a finger only touches the string over the fret, not pressing it)
      if (cur) { const s = GSTYLE[cur.art], rel = cur.t + cur.d;
        if (!cur.fretted) lift = 4;
        else if (t > rel) lift = cur.art === 'staccato' ? 4 * smooth((t - rel) / 0.05) : 3 * smooth((t - rel) / 0.15);
        if (s.vib && t < rel && t > cur.t + 0.12) vib = s.vib * Math.sin((t - cur.t) * 2 * Math.PI * 6);
        if (nxt) { const shift = Math.min(0.14, Math.max(0.05, (nxt.t - rel) * 0.8)), k = smooth((t - (nxt.t - shift)) / shift);
          if (k > 0) { fp = pos(cur) + (pos(nxt) - pos(cur)) * k; fs = cur.fs + (nxt.fs - cur.fs) * k; lift = Math.max(lift, Math.abs(pos(nxt) - pos(cur)) > 0.5 ? 4 * Math.sin(Math.PI * k) : 0); if (k > 0.85 && nxt.fretted) lift *= (1 - k) / 0.15; } } }
      else lift = 4;
      if (stand && lap > 0) { lift = Math.max(lift, 5 * smooth(lap)); if (!cur && !nxt) fp = 2.2; }
      if (harmTouch) lift = Math.max(lift, 1.4);
      { const sl = slideAt(t); if (sl) { fp = Math.max(1, fp + 2.6 * sl); lift = Math.min(lift, 0.6); lap = Math.min(lap, 0.3); } }   // (fret noise: the hand slides along the strings)
      { const yF = (harmTouch ? Gp.fret(fp) - 2 * Gp.scale / 176 : Gp.fret(Math.max(0.4, fp))) + vib, x = Gp.string(fs, yF), z = Gp.stringZ(fs, yF) + 1.6 + lift;
        let Ht = W([x, yF, z]), Wt = W([x + 13, yF - 3, z - 15]);
        const palm = nrm([-Gp.ax[0] * 0.6 + Gp.n[0] * -0.2, -Gp.ax[1] * 0.6 + Gp.n[1] * -0.2, -Gp.ax[2] * 0.6 + Gp.n[2] * -0.2]);
        if (lap > 0 && !stand) { const L = [26, 4, 46], LW = [24, 12, 28]; Ht = Ht.map((v, k) => lerp(v, L[k], smooth(lap))); Wt = Wt.map((v, k) => lerp(v, LW[k], smooth(lap))); }   // (standing, the hand stays on the neck, off the strings)
        const v = solveArm(S, Rc, g0.pts.shoulderL, 1, Wt, Ht, prev.L, lap > 0.5 && !stand ? DOWN : palm, (o.fretElbow || FRET_ELBOW)); prev.L = v;
        j.shoulderL = v.A; j.elbowL = v.E; j.wristL = v.W; x3.shoulderLSwing = v.sw; x3.armLRoll = v.rl; x3.wristLRoll = v.wr; }
      /* ── the right hand: over the strings between the sound hole and the bridge ── */
      { const ySlap = Gp.fret(Math.max(12, (LS.frets || 20) - 2)), slapW = cur && cur.slap ? 1 : 0;
        const yR = lerp(Gp.soundhole - 16 * Gp.scale / 176, ySlap, cur && cur.slap && !(nxt && !nxt.slap && t > nxt.t - 0.15) ? 1 : nxt && nxt.slap && t > nxt.t - 0.15 ? smooth((t - nxt.t + 0.15) / 0.12) : 0); let across = MID, up = 4, along = 0, mute = 0;
        if (cur && cur.slap) { const dt = t - cur.t; across = cur.pop ? cur.sMax : cur.sMin;   // (the slap: down from high onto the string, bouncing straight off; the pop: from right under the string, snapped away)
          up = cur.pop ? 0.3 + 15 * smooth(dt / 0.05) : 0.4 + 13 * smooth(dt / 0.08);
          if (nxt) { const prep = Math.min(0.2, Math.max(0.05, (nxt.t - cur.t) * 0.6)), k = smooth((t - (nxt.t - prep)) / prep);
            if (k > 0) { const b0 = nxt.pop ? nxt.sMax : nxt.slap ? nxt.sMin : nxt.strum ? (nxt.dir > 0 ? nxt.sMin - 1 : nxt.sMax + 1) : nxt.sMin; across = lerp(across, b0, k); up = nxt.pop ? lerp(up, 0.3, k) : nxt.slap ? (k < 0.6 ? lerp(up, 15, k / 0.6) : lerp(15, 0.4, ((k - 0.6) / 0.4) ** 2)) : lerp(up, GSTYLE[nxt.art].lift, k); } } }
        else if (cur) { const s = GSTYLE[cur.art], dt = t - cur.t, span = cur.strum ? (cur.sMax - cur.sMin) + 2 : 1;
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
        const cl = Math.max(0, Math.min(NS - 1, across)), yH = mute > 0 ? lerp(yR + along, Gp.bridge + 6, mute) : yR + along, x = Gp.string(cl, yH) + (across - cl) * 4 + (across - MID) * 2.6 * 5 / Math.max(2, NS - 1), z = Gp.stringZ(cl, yH) + 1.5 + up * (1 - mute) - 0.8 * mute;
        const chestStrum = stand && (global.HouseItems3D.LUTES[id] || {}).chest;   // (a cuatro high on the chest: the elbow low, the whole forearm strumming)
        let Ht = W([x, yH, z]), Wt = chestStrum ? W([x - 9, yH - 11, z + 8]) : W([x - 15, yH + 7, z + 11]);   // (the wrist above the strings, the forearm over the guitar's top)
        if (lap > 0) { const zb = Gp.stringZ(MID, Gp.bridge + 4), L = W([4, Gp.bridge + 4, zb]), LW = W([-12, Gp.bridge + 14, zb + 8]); Ht = Ht.map((v, k) => lerp(v, L[k], smooth(lap))); Wt = Wt.map((v, k) => lerp(v, LW[k], smooth(lap))); }   // at rest: on the guitar's top by the bridge
        const elR = chestStrum ? [0.45, -0.88, 0.15] : [0.85, -0.3, 0.55], palmR = nrm(Gp.n.map(c => -c));
        let v = solveArm(S, Rc, g0.pts.shoulderR, -1, Wt, Ht, prev.R, palmR, elR);   // (the elbow out over the guitar's edge; down by the side for the cuatro)
        /* the cuatro: the hand in line with the forearm, bent 20° at most (the arm moves instead, the wrist point following the miss) */
        if (id === 'cuatro') for (let it = 0; it < 4 && Math.abs(v.W) > 20.5; it++) { const vc = Object.assign({}, v, { W: Math.max(-20, Math.min(20, v.W)) }), F = armFK(S, Rc, g0.pts.shoulderR, vc, -1);
          Wt = add(Wt, sub(Ht, F.hand)); v = solveArm(S, Rc, g0.pts.shoulderR, -1, Wt, Ht, vc, palmR, elR); }
        if (id === 'cuatro') v.W = Math.max(-20, Math.min(20, v.W));
        /* the cuatro: the shoulder flexed 3° further forward, the strumming hand just off the instrument rather than into it */
        if (id === 'cuatro') { const f0 = armFK(S, Rc, g0.pts.shoulderR, v, -1).hand, f1 = armFK(S, Rc, g0.pts.shoulderR, Object.assign({}, v, { A: v.A + 3 }), -1).hand; v = Object.assign({}, v, { A: v.A + (f1[2] >= f0[2] ? 3 : -3) }); }   // (whichever way is forward)
        prev.R = v;
        j.shoulderR = v.A; j.elbowR = v.E; j.wristR = v.W; x3.shoulderRSwing = v.sw; x3.armRRoll = v.rl; x3.wristRRoll = v.wr;
        if (pick3) { const F = armFK(S, Rc, g0.pts.shoulderR, v, -1), hd = nrm(sub(F.hand, F.wrist)), ts = nrm(Gp.n.map(c => -c)), P = add(add(add(F.hand, mul(hd, 5)), mul(ts, 2.6)), mul(nrm(Gp.ax), 3));   // (pinched between the thumb and the first finger, the tip on the strings)   // (between the thumb and the first finger, its tip out toward the strings)
          pick3.update(person, P, nrm(add(mul(ts, 0.85), mul(hd, 0.35))), nrm(Gp.ax), left); st.pick = { P, hand: F.hand, strings: W([Gp.string(MID, yR), yR, Gp.stringZ(MID, yR)]) }; } }
      const sounding = cur ? cur.notes.filter(n => t < n.t + n.d && t >= n.t + (n.off || 0)) : [];
      st.now = { L: { art: lap > 0.5 || !cur ? null : cur.art, notes: cur && cur.fretted && t < cur.t + cur.d ? cur.notes.filter(n => n.f > 0) : [] },
                 R: { art: lap > 0.5 || !cur ? null : cur.art, notes: cur && cur.slap && t < cur.t + cur.d ? [{ key: 0, label: cur.pop ? '👆 pop' : '👍 slap' }].concat(sounding) : sounding } };
      if (feet) { const keep = { hipL: j.hipL, kneeL: j.kneeL, ankleL: j.ankleL, sw: x3.hipLSwing, rl: x3.legLRoll };   // (the right foot on the pedal; the left one as it was, tapping)
        st.feet = feet.at(t, g0, low, j, x3); j.hipL = keep.hipL; j.kneeL = keep.kneeL; j.ankleL = keep.ankleL; x3.hipLSwing = keep.sw; x3.legLRoll = keep.rl;
        st.now.F = { k: st.feet.pedals[0], on: distAt(plan, t) }; if (pmesh) pmesh.update(person, st.feet.pedals[0], st.now.F.on, left); }
      st.pose = left ? mirrorPose({ j, turn: -90, x3, head: 'left', shift }) : { j, turn: -90, x3, head: 'left', shift };
      if (strings) strings.update(person, plan, t, Gp, left);
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, get fx() { return st.now.F || null; }, get _pick() { return st.pick; }, dispose() { if (strings) strings.dispose(); if (pmesh) pmesh.dispose(); if (pick3) pick3.dispose(); person.lowPin = null; } };
  }
  /* ══ the bowed strings: a violin or a viola (under the chin, sitting or standing), a cello (sitting, between the knees), a
     double bass (standing) — house-items-three.js BOWED, bowed() ══
     analyzeBowed(song, o): o.id the instrument. A line of single notes (a chord: its top note on a violin or a viola, its bottom
     one on a cello or a bass; two notes on neighbouring strings: a double stop). Each note gets a string and a position
     (semitones up the fingerboard, open strings free), near the last. The bow: each note a stroke, down and up in turn, except
     legato notes that follow one another closely (up to four, none long): slurred, in one bow; how much bow a stroke takes
     goes with its length and articulation (legato about half the bow a second, staccato a short stroke in the middle of the
     bow, an accent fast and long from the frog), and where on the bow it starts follows on from the last.
     bowist(THREE, crowd, person, plan, o): the fingering hand on the fingerboard (vibrato on long notes), the bow hand drawing
     the bow (a bow of its own: bowMesh) across the string being played, tilted for it (the strings lie on an arch), the
     elbow higher for the lower strings; staccato strokes stop with the bow on the string, accents bite. */
  /* o.only: the tracks played with the bow (arco); o.pizz: the tracks played pizzicato (plucked with a finger of the bow hand) */
  const BOW_LO = 0.06, BOW_HI = 0.76;   // (the part of the bow used: not the very tip, out of an arm's reach)
  function analyzeBowed(song, o) {
    o = o || {}; const BW = global.HouseItems3D.BOWED, id = BW[o.id] ? o.id : 'violin', B = BW[id], T = B.tune, NS = T.length;
    const arco = pick(song, o).filter(n => !(o.pizz && o.pizz.has(n.tr))), pz = o.pizz && o.pizz.size ? pick(song, { only: o.pizz }) : [];
    for (const n of pz) n.pizz = true;
    const notes = arco.concat(pz).sort((a, b) => a.t - b.t || a.n - b.n), accentV = accentOf(notes);
    const lo = Math.min(...T), hi = Math.max(...T) + B.frets, up = B.hand > 0;   // (violin and viola: the top note of a chord; cello and bass: the bottom one)
    for (const n of notes) { n.key = n.n; while (n.key < lo) n.key += 12; while (n.key > hi) n.key -= 12; }
    const groups = []; for (const n of notes) { const g = groups[groups.length - 1]; if (g && n.t - g.t < 0.035 && !!g.pizz === !!n.pizz) g.notes.push(n); else groups.push({ t: n.t, notes: [n], pizz: !!n.pizz }); }
    let pos = 1, cur = 0.3, dir = -1, slur = 0, prev = null; const strikes = [], counts = { legato: 0, staccato: 0, accent: 0, pizz: 0 }, kept = [];
    const place = (k, p0) => { let best = null; for (let s = 0; s < NS; s++) { const f = k - T[s]; if (f < 0 || f > B.frets) continue; const c = (f === 0 ? 0.6 : Math.abs(Math.max(1, f - 1) - p0) * 0.8) + f * 0.12; if (!best || c < best.c) best = { s, f, c }; } return best; };
    groups.forEach((g, gi) => {
      const ns = g.notes.slice().sort((a, b) => a.key - b.key), main = up ? ns[ns.length - 1] : ns[0], pm = place(main.key, pos); if (!pm) return;
      let two = [Object.assign(main, { s: pm.s, f: pm.f })];
      if (ns.length > 1) { const other = up ? ns[ns.length - 2] : ns[1]; for (const s2 of [pm.s - 1, pm.s + 1]) { if (s2 < 0 || s2 >= NS) continue; const f2 = other.key - T[s2]; if (f2 >= 0 && f2 <= B.frets && Math.abs(f2 - pm.f) <= 7) { two.push(Object.assign(other, { s: s2, f: f2 })); break; } } }
      const fretted = two.filter(n => n.f > 0); if (fretted.length) pos = Math.max(1, Math.min(...fretted.map(n => n.f)) - 1);
      const next = groups[gi + 1], ioi = next ? next.t - g.t : 9, d = Math.max(...two.map(n => n.d)), v = Math.max(...two.map(n => n.v));
      const base = { t: g.t, d, v, ioi, notes: two, s: two.reduce((m, n) => m + n.s, 0) / two.length, f: pm.f, p: pos, fretted: fretted.length > 0 };
      for (const n of two) { n.off = 0; kept.push(n); }
      if (g.pizz) {   /* plucked: no bow stroke (the bow rests in the hand) */
        for (const n of two) { n.art = 'staccato'; counts.pizz++; }
        strikes.push(Object.assign(base, { art: 'staccato', pizz: true, dir, s0: cur, s1: cur, segs: [] })); return; }
      for (const n of two) { n.art = artOf(n, ioi, accentV); counts[n.art]++; }
      const art = two.some(n => n.art === 'accent') ? 'accent' : two.every(n => n.art === 'staccato') ? 'staccato' : 'legato';
      /* the bow: a slur goes on the same way (unless the bow runs out); otherwise the other way. A long note doesn't take the
         whole bow: past what one stroke may take, the bow changes direction in the middle of the note, as often as it needs */
      const rate = art === 'accent' ? 1.2 : 0.38, want = art === 'staccato' ? 0.1 : Math.max(art === 'accent' ? 0.3 : 0.12, d * rate), cap = art === 'accent' ? 0.62 : 0.62;
      const room = dd => dd > 0 ? BOW_HI - cur : cur - BOW_LO;
      let slurred = prev && !prev.pizz && art === 'legato' && prev.art === 'legato' && g.t - (prev.t + prev.d) < 0.06 && prev.d < 0.8 && slur < 3 && room(dir) >= Math.min(want, cap);
      if (slurred) slur++; else { slur = 0; dir = -dir; }
      const k = Math.max(1, Math.ceil(want / cap - 1e-6)), segs = [];
      for (let q = 0; q < k; q++) {
        if (q > 0) dir = -dir;
        const a = Math.min(cap, want / k), t0 = g.t + d * q / k, t1 = g.t + d * (q + 1) / k;
        let s0 = q === 0 && art === 'accent' && dir > 0 && !slurred ? BOW_LO + 0.02 : cur;
        if (dir > 0 && s0 + a > BOW_HI) s0 = Math.max(BOW_LO, BOW_HI - a); if (dir < 0 && s0 - a < BOW_LO) s0 = Math.min(BOW_HI, BOW_LO + a);
        if (art === 'staccato' && !slurred) s0 = Math.max(0.3, Math.min(0.6, s0));
        const s1 = s0 + dir * a; cur = s1; segs.push({ t0, t1, s0, s1, dir });
      }
      const st = Object.assign(base, { art, dir, s0: segs[0].s0, s1: segs[segs.length - 1].s1, segs, slurred });
      strikes.push(st); prev = st;
    });
    const rest = others(song, { only: o.only || o.pizz ? new Set([...(o.only || []), ...(o.pizz || [])]) : null, skip: o.skip }), first = kept.length ? kept[0].t : 0, last = kept.reduce((m, n) => Math.max(m, n.t + n.d), 0);
    return { inst: id, family: 'bowed', strings: NS, notes: kept, rest, strikes, pedals: [], counts, accentV, first, last, start: Math.min(first, rest.length ? rest[0].t : first),
      end: Math.max(last, rest.reduce((m, n) => Math.max(m, n.t + n.d), 0)), duration: song.duration, tempos: song.tempos };
  }
  /* the bow: a stick of pernambuco, its hair (pale) a little under it, a frog at the hand */
  /* ══ the drummer: a kit made for the song (house-items-three.js PERC, DRUMS, drumLayout) ══
     analyzeDrums: the song's percussion (channel 10, or tracks of drums only) mapped onto the kit's pieces (more toms when
     the song has more tom notes, a second floor tom or crash when it has both; whatever else it uses added on the kit, on
     the percussion table to the right or on the trap table to the left), and each hit given to a limb: the bass drum to
     the right foot, the hi-hat's pedal to the left (it holds the hi-hat closed, lifts for an open hi-hat and treads for a
     pedalled one), a whistle to the mouth, the rest to the hands: the right hand on the hi-hat and ride, the left on the
     snare, either hand on what is nearest it and free, never more than two at once; the trap instruments to the left
     hand. Articulation: loud hits (velocity 100 or more) accents, quiet ones (under 55) ghost notes (staccato), the rest
     full strokes (legato). */
  function analyzeDrums(song, o) {
    o = o || {}; const I3 = global.HouseItems3D, PERC = I3.PERC;
    /* o.perc: tracks on melodic channels whose percussive instruments (General MIDI 113–119: tinkle bell, agogô, steel
       drums, wood block, taiko, melodic tom, synth drum) the drummer plays too, on the kit's pieces (melodic: these notes
       are played at their pitch, and keep it; .pk: the piece, .ptone: their sound) */
    const PK = { 112: 'tinkle', 113: 'agogo', 114: 'steeldrum', 115: 'woodblock', 116: 'taiko', 117: 'mtom', 118: 'synthdrum' };
    const mel = o.perc ? song.notes.filter(n => n.ch !== 9 && !(song.tracks[n.tr] || {}).drums && o.perc.has(n.tr) && PK[n.prog]).map(n => Object.assign({}, n, { tone: PK[n.prog], melodic: true })) : [];
    const notes = song.notes.filter(n => (n.ch === 9 || (song.tracks[n.tr] || {}).drums) && (!o.only || o.only.has(n.tr)) && PERC[n.n] && !(o.skip && o.skip.has(n.n))).concat(mel).sort((a, b) => a.t - b.t || a.n - b.n);   // (o.skip: drum notes a folk percussionist plays instead)
    const melPiece = (() => { const by = {}; for (const n of mel) (by[n.tone] = by[n.tone] || []).push(n.n); const med = {}; for (const k in by) { const v = by[k].slice().sort((a, b) => a - b); med[k] = { lo: v[0], hi: v[v.length - 1], mid: v[v.length >> 1] }; }
      const TOMS = ['floor', 'tom3', 'tom2', 'tom1'];
      return n => { const m = med[n.tone];
        switch (n.tone) {
          case 'tinkle': return ['triangle', 'stick', n.d > 0.3 ? 'open' : null];
          case 'agogo': return ['agogo', 'stick', n.n >= m.mid ? 'hi' : 'lo'];
          case 'woodblock': return ['woodblocks', 'stick', n.n >= m.mid ? 'hi' : 'lo'];
          case 'steeldrum': return ['steelpan', 'stick', null];
          case 'taiko': return ['surdo', 'stick', null];
          case 'synthdrum': return ['pad', 'stick', null];
          case 'mtom': { const k = m.hi > m.lo ? Math.round((n.n - m.lo) / (m.hi - m.lo) * 3) : 2; return [TOMS[Math.max(0, Math.min(3, k))], 'stick', null]; }
        } return ['pad', 'stick', null]; }; })();
    const used = new Set(notes.filter(n => !n.melodic).map(n => n.n)), racks = [50, 48, 47, 45].filter(k => used.has(k)), tomOf = {};
    if (racks.length === 1) tomOf[racks[0]] = racks[0] >= 48 ? 'tom1' : 'tom2'; else racks.forEach((k, i) => { tomOf[k] = ['tom1', 'tom2', 'tom3', 'tom3'][i]; });
    const pieceOf = n => tomOf[n] || (n === 41 || n === 43 ? (used.has(41) && used.has(43) && n === 41 ? 'floor2' : 'floor') : n === 57 && !used.has(49) ? 'crash' : PERC[n][0]);
    const hits = notes.map(n => { if (n.melodic) { const [id, how, spot] = melPiece(n); return { t: n.t, d: 0.08, v: n.v, n: n.n, id, how, spot, art: n.v >= 100 ? 'accent' : n.v < 55 ? 'staccato' : 'legato', hand: null, melodic: n.tone }; }
      const e = PERC[n.n], how = e[1], spot = e[2] || null;
      const d = how === 'scrape' ? (spot === 'long' ? 0.36 : 0.13) : how === 'shake' ? 0.14 : how === 'mouth' ? (n.n === 72 ? 0.44 : 0.12) : n.n === 46 ? 0.3 : 0.08;
      return { t: n.t, d, v: n.v, n: n.n, id: pieceOf(n.n), how, spot, art: n.v >= 100 ? 'accent' : n.v < 55 ? 'staccato' : 'legato', hand: null }; });
    const pieces = new Set(hits.map(h => h.id)), layout = I3.drumLayout(pieces), P = layout.pieces;
    const nrm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    for (const h of hits) { const q = P[h.id]; if (!q || !(q.hit || q.at)) continue; let pt = q.hit || q.at, n = q.n || [0, 1, 0];
      if (h.spot && q.hits && q.hits[h.spot]) pt = q.hits[h.spot]; else if (h.spot === 'bell' && q.bell) pt = q.bell;
      else if (h.spot === 'rim' && q.r) { const u = nrm([q.hit[0] - q.at[0], 0, q.hit[2] - q.at[2]]); pt = [q.at[0] + u[0] * q.r * 0.93, q.at[1] + 2, q.at[2] + u[2] * q.r * 0.93]; }
      if (q.pan) { const a = ((h.n * 7) % 12) / 12 * Math.PI * 2, rr = q.r * (h.n >= 72 ? 0.25 : h.n >= 60 ? 0.5 : 0.72);   // (a steel pan's notes round its bowl, in fifths, the high ones near the middle)
        pt = [q.at[0] + Math.cos(a) * rr, q.at[1] + 1 - (rr / q.r) * 2, q.at[2] + Math.sin(a) * rr]; }
      h.pt = pt.slice(); h.nrm = q.kind === 'triangle' || q.kind === 'belltree' ? nrm([-q.at[0], 0, -q.at[2]]) : n.slice(); }
    /* the hands */
    const H = { L: { busy: -9, p: [38, 176, 80], last: -9, item: null }, R: { busy: -9, p: [10, 180, 86], last: -9, item: null } }, STAND = new Set(I3.PERC_STANDS), TRAP = new Set(I3.TRAPS);
    const cost = (k, h) => { const s = H[k], p = h.pt; let c = Math.hypot(p[0] - s.p[0], p[1] - s.p[1], p[2] - s.p[2]) / 110, free = h.t - s.busy;
      if (h.how !== 'stick' && s.item === h.id && free > -0.3) return -2;   // (still holding that instrument: it goes on shaking it)
      if (s.item && h.t - s.busy < 0.3 && s.item !== h.id) c += 3;   // (the hand is full)
      if (free < 0.045) c += 8; else if (free < 0.09) c += 1.2;
      if (h.how === 'stick' && !/hihat|ride/.test(h.id) && h.t - s.last < 0.2) c += 0.9;   // (quick runs: hand to hand)
      { const over = k === 'L' ? Math.max(0, -p[0] - 10) : Math.max(0, p[0] - 45); c += over / 70 + 1.6 * (over / 60) ** 2; }   // (reaching across the body: the further, the much worse)
      if (h.id === 'hihat') c += k === 'L' ? 0.9 : 0; if (h.id === 'snare') c += k === 'R' ? 0.3 : 0;
      if (TRAP.has(h.id)) c += k === 'R' ? 3 : 0; if (STAND.has(h.id)) c += k === 'L' ? 0.8 : 0; return c; };
    const PRI = h => (h.how !== 'stick' ? 3 : 0) + (/crash|china|splash|snare/.test(h.id) ? 2 : /ride|hihat|tom|floor/.test(h.id) ? 1 : 0) + h.v / 127;
    const crossed = (l, r) => l.pt[0] < r.pt[0] - 8 && !(r.id === 'hihat' && l.id !== 'hihat');
    const hh = hits.filter(h => h.pt && (h.how === 'stick' || h.how === 'shake' || h.how === 'scrape'));
    for (let i = 0; i < hh.length;) { let j = i; while (j < hh.length && hh[j].t - hh[i].t < 0.03) j++;
      let g = hh.slice(i, j); if (g.length > 2) g = g.slice().sort((a, b) => PRI(b) - PRI(a)).slice(0, 2);
      if (g.length === 1) g[0].hand = cost('L', g[0]) < cost('R', g[0]) ? 'L' : 'R';
      else { const [a, b] = g; let c1 = cost('L', a) + cost('R', b), c2 = cost('R', a) + cost('L', b); if (crossed(a, b)) c1 += 1.2; if (crossed(b, a)) c2 += 1.2;
        if (c1 <= c2) { a.hand = 'L'; b.hand = 'R'; } else { a.hand = 'R'; b.hand = 'L'; } }
      for (const h of g) { const s = H[h.hand]; s.p = h.pt; s.busy = h.t + (h.how === 'stick' ? 0.035 : h.d + 0.12); s.last = h.t; s.item = h.how === 'shake' ? h.id : null; }
      i = j; }
    /* the pedals: the bass drum's down and up round each hit; the hi-hat's held down (closed), up for an open hi-hat (until
       the next hi-hat), a tread for a pedalled one */
    const kickEv = [], hhEv = [{ t: -10, v: 1 }], hhs = hits.filter(h => h.id === 'hihat');
    for (const h of hits) if (h.id === 'kick') kickEv.push({ t: h.t - 0.045, v: 1 }, { t: h.t + 0.025, v: 0 });
    hhs.forEach((h, i) => { const nx = hhs[i + 1];
      if (h.how === 'foot') hhEv.push({ t: h.t - 0.15, v: 0.25 }, { t: h.t - 0.055, v: 1 });
      else if (h.spot === 'open') { hhEv.push({ t: h.t - 0.09, v: 0 }); hhEv.push({ t: Math.min(h.t + 0.28, nx ? nx.t - 0.03 : 9e9), v: 1 }); } });
    kickEv.sort((a, b) => a.t - b.t); hhEv.sort((a, b) => a.t - b.t);
    const counts = { legato: 0, staccato: 0, accent: 0 }; for (const h of hits) counts[h.art]++;
    const first = hits.length ? hits[0].t : 0, end = hits.reduce((m, h) => Math.max(m, h.t + h.d), 0);
    return { inst: 'drumkit', family: 'drums', notes, hits, layout, pieces: [...pieces], byHand: { L: hits.filter(h => h.hand === 'L'), R: hits.filter(h => h.hand === 'R') },
      mouth: hits.filter(h => h.how === 'mouth'), kickEv, hhEv, strikes: hits.map(h => ({ t: h.t, d: h.d, art: h.art, v: h.v })), feet: [], pedals: [], cc: { 11: [], 64: [], 66: [], 67: [] },
      counts, first, start: first, end, last: end, rest: [], duration: song.duration, tempos: song.tempos };
  }

  /* the kit, drawn (THREE, in the kit's own px frame: the group placed and turned with the drummer each frame): each piece
     as DRUMS has it, its stand, the throne; the hit drum's head lights up in the hand's colour, a cymbal sways after a hit,
     the hi-hat opens with its pedal, the bass drum's beater swings with its pedal, a trap instrument goes with the hand that
     plays it, the whistle on its lanyard to the mouth; the sticks in the hands */
  function drumKit(THREE, scene, layout, o) {
    const K = global.HouseCharacterThree.METRES_PER_PX, root = new THREE.Group(), P = layout.pieces; root.visible = false; scene.add(root);
    const Lm = c => new THREE.MeshLambertMaterial({ color: c }), Ph = (c, sh, sp) => new THREE.MeshPhongMaterial({ color: c, shininess: sh || 60, specular: sp || 0x777777 });
    const M = { shell: Ph(o.col || '#8e1f2a', 70, 0x886666), chrome: Ph(0xc9ced6, 90, 0xffffff), gold: Object.assign(Ph(0xc9a13b, 80, 0xfff0b0), { side: THREE.DoubleSide }), black: Lm(0x1d1d1d),
      wood: Ph(0x8a5a2b, 30, 0x332211), cloth: Lm(0x2a2f3a), white: Lm(0xeeeeee), stick: Lm(0xd9b98a), metal: Ph(0x9aa2ab, 80, 0xffffff), front: Lm(0x18181c) };
    const Y = new THREE.Vector3(0, 1, 0), geos = [];
    const add = (par, geo, mat) => { geos.push(geo); const m = new THREE.Mesh(geo, mat); par.add(m); return m; };
    const cyl = (par, a, b, r0, r1, mat, seg) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B) || 0.01, m = add(par, new THREE.CylinderGeometry(r1, r0, L, seg || 10), mat);
      m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(Y, B.clone().sub(A).normalize()); return m; };
    const tripod = (x, z, h, sp) => { cyl(root, [x, 12, z], [x, h, z], 1.5, 1.4, M.chrome, 8); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; cyl(root, [x, 14, z], [x + Math.cos(a) * (sp || 18), 1, z + Math.sin(a) * (sp || 18)], 1.1, 1.1, M.chrome, 6); } };
    const orient = (g, n) => g.quaternion.setFromUnitVectors(Y, new THREE.Vector3(...n).normalize());
    const parts = {};
    /* a drum: head at the group's origin, the shell under it along −y */
    const drum = (par, r, depth, shellMat, headCol) => { const g = new THREE.Group(); par.add(g); const head = new THREE.MeshLambertMaterial({ color: headCol || 0xf1eee4 });
      add(g, new THREE.CylinderGeometry(r, r, 1.2, 32), head).position.y = -0.6;
      add(g, new THREE.CylinderGeometry(r - 0.4, r - 0.4, depth, 32, 1, true), shellMat).position.y = -depth / 2 - 0.4;
      for (const y of [0, -depth]) { const t = add(g, new THREE.TorusGeometry(r, 1.4, 6, 32), M.chrome); t.rotation.x = Math.PI / 2; t.position.y = y; }
      add(g, new THREE.CylinderGeometry(r, r, 1, 32), M.white).position.y = -depth - 0.2;
      g.userData.head = head; g.userData.base = head.color.clone(); return g; };
    const cymbal = (par, r, china) => { const g = new THREE.Group(), sw = new THREE.Group(); par.add(g); g.add(sw);
      const pts = [new THREE.Vector2(0.01, 3.2), new THREE.Vector2(r * 0.16, 3), new THREE.Vector2(r * 0.22, 1.2), new THREE.Vector2(r * 0.6, 0.4), new THREE.Vector2(r, china ? 1.8 : -0.8)];
      add(sw, new THREE.LatheGeometry(pts, 40), M.gold); if (china) sw.rotation.x = Math.PI; g.userData.sw = sw; return g; };
    for (const id in P) { const q = P[id], at = q.at;
      if (q.kind === 'kick') { const g = new THREE.Group(); root.add(g); g.position.set(at[0], at[1], at[2] + q.depth); orient(g, [0, 0, 1]);
        const d = drum(g, q.r, q.depth, M.shell, 0x18181c); d.rotation.x = 0; parts[id] = d;
        /* the back head (the drummer's side) is the one struck: white */
        const bh = new THREE.MeshLambertMaterial({ color: 0xf1eee4 }); add(g, new THREE.CylinderGeometry(q.r - 0.5, q.r - 0.5, 1.2, 32), bh).position.y = -q.depth - 0.9; d.userData.head = bh; d.userData.base = bh.color.clone();
        for (const s of [1, -1]) cyl(root, [at[0] + s * (q.r - 6), at[1] - q.r * 0.3, at[2] + q.depth - 8], [at[0] + s * (q.r + 16), 1, at[2] + q.depth + 6], 1.4, 1.2, M.chrome, 6);   // (the spurs)
        /* the beater, on its pivot above the pedal's front */
        const bt = new THREE.Group(); root.add(bt); bt.position.set(-20, 30, 112); cyl(bt, [0, 0, 0], [0, 36, 0], 0.9, 0.9, M.chrome, 6); add(bt, new THREE.SphereGeometry(5, 12, 8), M.cloth).position.y = 38;
        cyl(root, [-30, 2, 110], [-30, 34, 112], 1.4, 1.4, M.chrome, 6); cyl(root, [-10, 2, 110], [-10, 34, 112], 1.4, 1.4, M.chrome, 6); cyl(root, [-31, 30, 112], [-9, 30, 112], 1.2, 1.2, M.chrome, 6);
        parts.beater = bt; continue; }
      if (q.kind === 'drum' || q.kind === 'pad') { const g = new THREE.Group(); root.add(g); g.position.set(...at); orient(g, q.n);
        const d = q.kind === 'pad' ? drum(g, q.r, 6, M.black, 0x333338) : q.pan ? drum(g, q.r, q.depth, M.chrome, 0xc4c9d0) : drum(g, q.r, q.depth, q.id === 'surdo' ? M.metal : M.shell); parts[id] = d;
        if (q.pan) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, ring = add(g, new THREE.TorusGeometry(5.5, 0.5, 4, 14), M.metal); ring.rotation.x = Math.PI / 2; ring.position.set(Math.cos(a) * q.r * 0.68, 0.2, Math.sin(a) * q.r * 0.68); }   // (the note areas round the rim)
        const bot = [at[0] - q.n[0] * q.depth, at[1] - q.n[1] * q.depth, at[2] - q.n[2] * q.depth];
        if (q.legs || q.floorDrum) for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, x = at[0] + Math.cos(a) * (q.r + 2.5), z = at[2] + Math.sin(a) * (q.r + 2.5); cyl(root, [x, at[1] - 10, z], [x + Math.cos(a) * 10, 0, z + Math.sin(a) * 10], 1.2, 1.2, M.chrome, 6); }
        else if (/^tom[12]$/.test(id)) cyl(root, [0, 134, 172], bot, 2, 2, M.chrome, 8);   // (on the bass drum)
        else if (id === 'snare') { const px = bot[0] - 24, pz = bot[2] + 6; tripod(px, pz, bot[1] - 8, 16); cyl(root, [px, bot[1] - 8, pz], [bot[0], bot[1] - 2, bot[2]], 1.4, 1.4, M.chrome, 6); }   // (the post between the knees)
        else { tripod(bot[0], bot[2], bot[1] - 2); }
        continue; }
      if (q.kind === 'cymbal') { const g = cymbal(root, q.r, q.china); g.position.set(...at); orient(g, q.n); parts[id] = g;
        const base = [at[0] * 1.06, 0, at[2] * 1.06 - 6]; tripod(base[0], base[2], at[1] - 34, 20); cyl(root, [base[0], at[1] - 34, base[2]], [at[0], at[1] - 3, at[2]], 1.3, 1.2, M.chrome, 6); continue; }
      if (q.kind === 'hihat') { tripod(at[0], at[2], at[1] + 14, 18); const lo = cymbal(root, q.r), hi = cymbal(root, q.r); lo.position.set(at[0], at[1] - 3, at[2]); lo.rotation.x = Math.PI; hi.position.set(at[0], at[1], at[2]);
        parts[id] = hi; parts.hihatLo = lo; cyl(root, [64, 6, 102], [at[0], 12, at[2]], 0.8, 0.8, M.chrome, 4); continue; }
      if (q.kind === 'block') { const g = new THREE.Group(); root.add(g); g.position.set(...at); const mat = new THREE.MeshPhongMaterial({ color: q.metal ? 0x7a7f86 : 0x8a5a2b, shininess: 80 });
        add(g, new THREE.BoxGeometry(q.w, q.h, q.d), mat); g.userData.head = mat; g.userData.base = mat.color.clone(); parts[id] = g; cyl(root, [0, 132, 172], [at[0], at[1] - q.h / 2, at[2] + 4], 1.5, 1.5, M.chrome, 6); continue; }
      if (q.kind === 'pair') { const g = new THREE.Group(); root.add(g); const shell = q.metal ? M.metal : M.wood, side = q.side;
        const two = [['hi', -1, q.r[0]], ['lo', 1, q.r[1]]].map(([k, s, r]) => { const c = [at[0] + side[0] * s * q.gap / 2, at[1], at[2] + side[2] * s * q.gap / 2], gg = new THREE.Group(); g.add(gg); gg.position.set(...c); orient(gg, q.n);
          const d = q.floor ? drum(gg, r, at[1] - 6, shell) : drum(gg, r, q.depth, shell); if (q.floor) cyl(root, [c[0], 0, c[2]], [c[0], 20, c[2]], r * 0.6, r * 0.65, M.black, 16); return d; });
        parts[id] = two[0]; parts[id + ':lo'] = two[1];
        if (!q.floor) { tripod(at[0], at[2], at[1] - q.depth - 2, 22); cyl(root, [at[0] - side[0] * q.gap / 2, at[1] - q.depth - 2, at[2] - side[2] * q.gap / 2], [at[0] + side[0] * q.gap / 2, at[1] - q.depth - 2, at[2] + side[2] * q.gap / 2], 1.5, 1.5, M.chrome, 6); }
        continue; }
      if (q.kind === 'blocks' || q.kind === 'agogo') { const g = new THREE.Group(); root.add(g); tripod(at[0], at[2], at[1] - 10, 18);
        const keys = ['hi', 'lo']; keys.forEach(k => { const c = q.hits[k], mat = new THREE.MeshPhongMaterial({ color: q.kind === 'agogo' ? 0xb8bcc2 : 0x9b6a35, shininess: 70 }), m = q.kind === 'agogo' ? add(g, new THREE.ConeGeometry(k === 'hi' ? 5 : 7, 22, 14), mat) : add(g, new THREE.BoxGeometry(q.w * (k === 'hi' ? 0.85 : 1), q.d, q.d * 1.4), mat);
          m.position.set(c[0], c[1] - (q.kind === 'agogo' ? 2 : q.d / 2), c[2]); if (q.kind === 'agogo') m.rotation.z = Math.PI / 2; parts[id + (k === 'lo' ? ':lo' : '')] = { userData: { head: mat, base: mat.color.clone() } }; });
        cyl(root, [at[0], at[1] - 10, at[2]], [at[0], at[1] - 2, at[2]], 1.2, 1.2, M.chrome, 6); continue; }
      if (q.kind === 'triangle' || q.kind === 'belltree') { tripod(at[0], at[2], at[1] + 12, 18); const g = new THREE.Group(); root.add(g); g.position.set(at[0], at[1], at[2]);
        cyl(root, [at[0], at[1] + 12, at[2]], [at[0], at[1] + 12, at[2]], 1, 1, M.chrome, 4);
        if (q.kind === 'triangle') { const s = q.s, sw = new THREE.Group(); g.add(sw); const pts = [[0, -4, 0], [-s / 2, -4 - s * 0.87, 0], [s / 2, -4 - s * 0.87, 0]]; for (let i = 0; i < 3; i++) cyl(sw, pts[i], pts[(i + 1) % 3], 0.9, 0.9, M.metal, 6);
          sw.rotation.y = Math.atan2(-at[0], -at[2]); g.userData.sw = sw; }
        else { const sw = new THREE.Group(); g.add(sw); cyl(sw, [0, 10, 0], [0, -40, 0], 0.6, 0.6, M.chrome, 4); for (let i = 0; i < 9; i++) { const b = add(sw, new THREE.SphereGeometry(7 - i * 0.45, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.gold); b.position.y = 8 - i * 5.5; } g.userData.sw = sw; }
        parts[id] = g; continue; }
      if (q.kind === 'trap') { const g = new THREE.Group(); root.add(g); g.position.set(...at); trapItem(g, q); parts[id] = g; g.userData.home = at.slice(); continue; }
      if (q.kind === 'whistle') { const g = new THREE.Group(); root.add(g); add(g, new THREE.BoxGeometry(5, 4, 10), M.metal).position.z = 4; add(g, new THREE.CylinderGeometry(3.2, 3.2, 5, 12), M.metal).rotation.z = Math.PI / 2; parts.whistle = g; }
    }
    function trapItem(g, q) { const s = q.s;
      switch (q.shape) {
        case 'tambourine': { const r = add(g, new THREE.CylinderGeometry(s, s, 6, 28, 1, true), Object.assign(Lm(0x9b6a35), { side: THREE.DoubleSide })); r.position.y = 3; add(g, new THREE.CylinderGeometry(s, s, 0.6, 28), Lm(0xf1eee4)).position.y = 5.8;
          for (let i = 0; i < 5; i++) { const a = i * 1.2566, j = add(g, new THREE.CylinderGeometry(3, 3, 1.4, 10), M.metal); j.position.set(Math.cos(a) * s, 3, Math.sin(a) * s); j.rotation.z = Math.PI / 2; j.rotation.y = -a; } break; }
        case 'cabasa': { const c = add(g, new THREE.CylinderGeometry(s * 0.7, s * 0.7, s * 1.1, 16), M.metal); c.rotation.z = Math.PI / 2; c.position.y = s * 0.7; const h = add(g, new THREE.CylinderGeometry(2, 2.4, 22, 8), M.wood); h.rotation.z = Math.PI / 2; h.position.set(-s * 0.55 - 11, s * 0.7, 0); break; }
        case 'maracas': for (const dz of [-7, 7]) { const b = add(g, new THREE.SphereGeometry(s * 0.6, 14, 10), Lm(0xc0392b)); b.position.set(4, s * 0.6, dz); const h = add(g, new THREE.CylinderGeometry(1.6, 2, 18, 8), M.wood); h.rotation.z = Math.PI / 2; h.position.set(-10, s * 0.6, dz); } break;
        case 'shaker': { const c = add(g, new THREE.CylinderGeometry(s * 0.35, s * 0.35, s * 2.2, 12), Lm(0x2f6fb0)); c.rotation.z = Math.PI / 2; c.position.y = s * 0.35; break; }
        case 'claves': for (const dz of [-4, 4]) { const c = add(g, new THREE.CylinderGeometry(1.8, 1.8, 30, 8), M.wood); c.rotation.z = Math.PI / 2; c.position.set(0, 2, dz); } break;
        case 'guiro': { const c = add(g, new THREE.SphereGeometry(1, 16, 10), Ph(0xb5853f, 30)); c.scale.set(8, 7, 24); c.position.y = 7; for (let i = -9; i <= 9; i++) { const r = add(g, new THREE.TorusGeometry(7.2 * Math.sqrt(1 - (i / 10.5) ** 2), 0.5, 4, 20, Math.PI), M.black); r.position.set(0, 7, i * 2.2); r.rotation.y = 0; } break; }
        case 'castanets': for (const dy of [0, 3]) { const c = add(g, new THREE.CylinderGeometry(s * 0.7, s * 0.7, 2.5, 16), Ph(0x3b2414, 40)); c.position.y = 1.5 + dy; } break;
        case 'jingle': { const h = add(g, new THREE.CylinderGeometry(1.8, 2, 26, 8), M.wood); h.rotation.z = Math.PI / 2; h.position.y = 4; for (let i = 0; i < 7; i++) add(g, new THREE.SphereGeometry(2.6, 8, 6), M.gold).position.set(-4 + i * 2.8, 7, (i % 2 ? 3 : -3)); break; }
        case 'cuica': { const c = add(g, new THREE.CylinderGeometry(s * 0.7, s * 0.7, s * 1.3, 18), M.metal); c.rotation.x = Math.PI / 2; c.position.y = s * 0.7; break; }
        case 'vibraslap': { cyl(g, [-12, 3, 0], [8, 10, 0], 1, 1, M.metal, 6); add(g, new THREE.SphereGeometry(4, 10, 8), M.wood).position.set(-14, 3, 0); add(g, new THREE.BoxGeometry(8, 6, 10), M.wood).position.set(12, 8, 0); break; }
      } }
    /* the trap table: padded, on four legs */
    if (layout.table) { const T = layout.table, c = T.at; add(root, new THREE.BoxGeometry(T.w, 4, T.len), M.cloth).position.set(c[0], T.h, c[2]);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(root, [c[0] + sx * (T.w / 2 - 4), 0, c[2] + sz * (T.len / 2 - 4)], [c[0] + sx * (T.w / 2 - 4), T.h - 2, c[2] + sz * (T.len / 2 - 4)], 1.4, 1.4, M.chrome, 6); }
    /* the throne */
    { const h = o.seat || 104; add(root, new THREE.CylinderGeometry(24, 24, 9, 24), M.black).position.set(0, h - 4.5, -6); tripod(0, -6, h - 9, 22); }
    /* the sticks */
    const sticks = { L: new THREE.Group(), R: new THREE.Group() };
    for (const k in sticks) { const g = sticks[k]; root.add(g); add(g, new THREE.CylinderGeometry(1.3, 1.9, 88, 8), M.stick).position.y = 44; add(g, new THREE.SphereGeometry(1.6, 8, 6), M.stick).position.y = 88; }
    const TINT = { L: new THREE.Color('#4f9dff'), R: new THREE.Color('#ff9440'), F: new THREE.Color('#ffd23f'), x: new THREE.Color('#ffffff') };
    const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
    /* who struck what last, for the lights and the swaying */
    const last = {}; const lastOf = (hits, t) => { for (const k in last) delete last[k]; return last; };
    function update(person, s) {
      const pl = person.placed; if (!pl) { root.visible = false; return; } root.visible = true;
      const w = global.HouseCharacterThree.toWorld(pl, [0, person.lowPin != null ? person.lowPin : pl.g.low, 0]); root.position.set(w[0], w[1], w[2]); root.rotation.set(0, Math.atan2(pl.sy, pl.cy), 0); root.scale.setScalar(K);
      for (const id in parts) { const p = parts[id]; if (s.recent[id] || !p.userData) continue; if (p.userData.head) p.userData.head.color.copy(p.userData.base); if (p.userData.sw && P[id]) p.userData.sw.rotation.x = P[id].china ? Math.PI : 0; }   // (nothing struck lately: as it was)
      for (const id in s.recent) { const r = s.recent[id], p = parts[id]; if (!p) continue; const dt = s.t - r.t;
        if (p.userData && p.userData.head) { const k = dt >= 0 && dt < 0.4 ? Math.exp(-dt / 0.1) * (r.art === 'accent' ? 0.9 : r.art === 'staccato' ? 0.45 : 0.7) : 0; p.userData.head.color.copy(p.userData.base).lerp(TINT[r.hand || 'x'], k); }
        if (p.userData && p.userData.sw) { const a = dt >= 0 && dt < 4 ? (r.v / 127) * (P[id] && P[id].kind === 'cymbal' ? 0.16 : 0.3) * Math.exp(-dt / 0.8) * Math.sin(dt * Math.PI * 2 * 2.1) : 0; p.userData.sw.rotation.x = (P[id] && P[id].china ? Math.PI : 0) + a; } }
      if (parts.hihat) parts.hihat.position.y = P.hihat.at[1] + 1 + (1 - (s.hh != null ? s.hh : 1)) * 10;
      if (parts.beater) parts.beater.rotation.x = (-16 + 38 * (s.kick || 0)) * Math.PI / 180;   // (at rest leaning a little back, on the hit against the head)
      for (const k of ['L', 'R']) { const S2 = s.sticks[k], g = sticks[k]; if (!S2) { g.visible = false; continue; } g.visible = true; g.position.set(...S2[0]); g.quaternion.setFromUnitVectors(Y, v3(S2[1]).sub(v3(S2[0])).normalize()); }
      for (const id in P) if (P[id].kind === 'trap' && parts[id]) { const c = s.carry[id], home = parts[id].userData.home; if (c) { parts[id].position.set(...c.p); parts[id].rotation.set(c.rx || 0, 0, c.rz || 0); } else { parts[id].position.set(...home); parts[id].rotation.set(0, 0, 0); } }
      if (parts.whistle && s.whistle) parts.whistle.position.set(...s.whistle);
    }
    return { update, parts, root, dispose() { scene.remove(root); for (const g of geos) g.dispose(); for (const k in M) M[k].dispose(); } };
  }

  const DRUMPOSE = { root: 0, pelvis: 0, torso: -6, neck: -8, hipL: 84, kneeL: -86, ankleL: 88, hipR: 84, kneeR: -86, ankleR: 88 }, DRUMX3 = { hipLSwing: 14, hipRSwing: -6 };
  /* where each hand holds its stick (its tip ready over the snare) and from where it aims: the hand sits on the line from
     HOME to the stick's tip, a stick's length (to the grip) back from it */
  const STICK = { len: 66, back: 22, rest: { L: [40, 178, 82], R: [8, 182, 88] }, home: { L: [48, 168, 4], R: [-48, 168, 4] } };
  function drummer(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, scene = o.scene, P = plan.layout.pieces, LIFT = { accent: 44, legato: 26, staccato: 7 };
    person.lowPin = null; person.lowPin = crowd.probe(person, { j: Object.assign({}, DRUMPOSE), turn: -90, x3: DRUMX3 }).g.low;
    const hipH0 = Math.max(0, Math.round(-person.lowPin / 8) * 8);
    const kit = THREE && scene ? drumKit(THREE, scene, plan.layout, { seat: -person.lowPin - 12, col: o.col }) : null, gear = THREE && scene ? pedalGear(THREE, scene, 'drumkit', hipH0) : null;
    const feet = feetOf(S, 'drumkit', plan, DRUMPOSE, hipH0);
    const add3 = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], L3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    /* ── each hand's path: keyframes of where the stick's tip is (g 0), or where the hand holds a trap instrument (g 1),
       from strike to strike: down into the hit from over it (faster at the end), back up off it, and between hits up and
       over, never along, the drums: back to the ready position over the snare whenever there is time ── */
    const paths = { L: [], R: [] }, carries = [];
    for (const k of ['L', 'R']) { const A = plan.byHand[k], kf = paths[k], R0 = STICK.rest[k]; let prevEnd = -9;
      const hover = (h, f) => add3(h.pt, h.nrm, (LIFT[h.art] || 26) * (f || 1));
      kf.push({ t: -99, p: R0, g: 0 });
      A.forEach((h, i) => { const nx = A[i + 1], pv = A[i - 1], gapB = h.t - (pv ? pv.t + (pv.how === 'stick' ? 0 : pv.d) : -9), gapA = nx ? nx.t - (h.t + (h.how === 'stick' ? 0 : h.d)) : 9;
        if (h.how === 'stick') {
          const td = Math.min(0.06 + 0.0022 * (LIFT[h.art] || 26), gapB * 0.45), tr = Math.min(0.2, gapA * 0.42);   // (down into it and back up: unhurried when there is time)
          /* between the last hit and this one: up and over (or back to the ready position, with time) */
          const lastKf = kf[kf.length - 1], gap = h.t - td - lastKf.t, H1 = hover(h);
          if (gap > 0.34) { kf.push({ t: lastKf.t + Math.min(0.36, gap * 0.42), p: R0, g: 0, e: 'io' }); kf.push({ t: h.t - td - Math.min(0.32, gap * 0.4), p: R0, g: 0, e: 'io' }); }
          else if (gap > 0.04 && Math.hypot(H1[0] - lastKf.p[0], H1[1] - lastKf.p[1], H1[2] - lastKf.p[2]) > 12) { const mid = L3(L3(lastKf.p, H1, 0.5), R0, Math.max(0, Math.min(0.6, (gap - 0.06) / 0.4))), d = Math.hypot(H1[0] - lastKf.p[0], H1[2] - lastKf.p[2]);
            mid[1] = Math.max(mid[1], lastKf.p[1], H1[1]) + 6 + d * 0.12; kf.push({ t: lastKf.t + gap * 0.5, p: mid, g: 0, e: 'io', via: 1 }); }
          kf.push({ t: h.t - td, p: H1, g: 0, e: 'io' }); kf.push({ t: h.t, p: h.pt, g: 0, e: 'in', hit: h }); kf.push({ t: h.t + tr, p: hover(h, h.art === 'staccato' ? 1 : 0.8), g: 0, e: 'out' });
        } else if (h.how === 'scrape') { const q = P[h.id], a0 = add3(q.at, [0, 7, -16], 1), a1 = add3(q.at, [0, 7, 16], 1);
          kf.push({ t: h.t - Math.min(0.12, gapB * 0.5), p: add3(a0, [0, 1, 0], 10), g: 0, e: 'io' }); kf.push({ t: h.t, p: a0, g: 0, e: 'in', hit: h }); kf.push({ t: h.t + h.d, p: a1, g: 0, e: 'lin' }); kf.push({ t: h.t + h.d + Math.min(0.1, gapA * 0.4), p: add3(a1, [0, 1, 0], 10), g: 0, e: 'out' });
        } else if (h.how === 'shake') { const q = P[h.id], home = q.at, grip = add3(home, q.grip || [-4, 6, 0], 1), up = add3(home, [-34, 42, 4], 1), same = pv && pv.id === h.id && pv.how === 'shake' && gapB < 0.4, keep = nx && nx.id === h.id && nx.how === 'shake' && gapA < 0.4;
          const t0 = same ? null : h.t - Math.min(0.2, Math.max(0.1, gapB * 0.5));
          if (!same) { kf.push({ t: t0 - 0.06, p: add3(grip, [0, 1, 0], 12), g: 1, e: 'io' }); kf.push({ t: t0, p: grip, g: 1, e: 'io' }); kf.push({ t: h.t - 0.03, p: up, g: 1, e: 'io' }); carries.push({ id: h.id, t0, t1: null, hand: k }); }
          for (let s2 = 0; s2 * 0.045 < h.d + 0.02; s2++) kf.push({ t: h.t + s2 * 0.045, p: add3(up, s2 % 2 ? [3, 7, 0] : [-2, -6, 0], 1), g: 1, e: 'io', hit: s2 === 0 ? h : null });
          if (!keep) { const t1 = h.t + h.d + Math.min(0.16, Math.max(0.08, gapA * 0.4)); kf.push({ t: t1, p: grip, g: 1, e: 'io' }); kf.push({ t: t1 + 0.06, p: add3(grip, [0, 1, 0], 12), g: 1, e: 'io' }); carries[carries.length - 1].t1 = t1; }
        }
      });
      const lk = kf[kf.length - 1]; kf.push({ t: lk.t + 0.3, p: R0, g: 0, e: 'io' });
      for (let i = 1; i < kf.length; i++) if (kf[i].t <= kf[i - 1].t) kf[i].t = kf[i - 1].t + 0.002;   // (in order, however crowded)
    }
    /* how deep (px) an arm as solved goes into the chest (an elliptic column from the waist to the neck, in the chest's frame) */
    function chestPen(g0, v, k) { const sd = k === 'L' ? 1 : -1, sh = g0.pts['shoulder' + k], f = armFK(S, g0.frames.chest, sh, v, sd), R = g0.frames.chest, w = g0.pts.waist; let pen = 0;
      const seg = (a, b, i0) => { for (let i = i0; i <= 8; i++) { const q = [0, 1, 2].map(c => a[c] + (b[c] - a[c]) * i / 8), d = [q[0] - w[0], q[1] - w[1], q[2] - w[2]];
        const lx = d[0] * R[0][0] + d[1] * R[0][1] + d[2] * R[0][2], ly = d[0] * R[1][0] + d[1] * R[1][1] + d[2] * R[1][2], lz = d[0] * R[2][0] + d[1] * R[2][1] + d[2] * R[2][2] - 3;
        if (ly < 0 || ly > 88) continue; const e2 = (lx / 34) ** 2 + (lz / 21) ** 2; if (e2 < 1) pen = Math.max(pen, (1 - Math.sqrt(e2)) * 21); } };
      seg(sh, f.elbow, 3); seg(f.elbow, f.wrist, 0); seg(f.wrist, f.hand, 0); return pen; }
    const kfFind = (A, t) => { let lo = 0, hi = A.length - 1, r = 0; while (lo <= hi) { const m = (lo + hi) >> 1; if (A[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
    const EASE = { io: smooth, in: x => Math.pow(x, 1.7), out: x => 1 - Math.pow(1 - x, 1.7), lin: x => x };
    /* a keyframe the path passes through (via) keeps moving there: its velocity from its neighbours (a cubic, so the arm
       glides on instead of stopping); the tops of strokes and the ready position are where it rests a moment */
    for (const k of ['L', 'R']) { const A = paths[k]; A.forEach((q, i) => { q.m = [0, 0, 0]; if (!q.via || !A[i - 1] || !A[i + 1]) return; const a = A[i - 1], b = A[i + 1], dt = b.t - a.t; q.m = [0, 1, 2].map(c => (b.p[c] - a.p[c]) / dt * 0.9); }); }
    function pathAt(k, t) { const A = paths[k], i = kfFind(A, t), a = A[i], b = A[i + 1]; if (!b) return { p: a.p, g: a.g, a, b: null };
      const h = b.t - a.t, x = Math.max(0, Math.min(1, (t - a.t) / h));
      if (b.e === 'io' && (a.via || b.via)) { const x2 = x * x, x3 = x2 * x, h00 = 2 * x3 - 3 * x2 + 1, h10 = x3 - 2 * x2 + x, h01 = -2 * x3 + 3 * x2, h11 = x3 - x2;
        return { p: [0, 1, 2].map(c => h00 * a.p[c] + h10 * h * a.m[c] + h01 * b.p[c] + h11 * h * b.m[c]), g: a.g + (b.g - a.g) * smooth(x), a, b }; }
      const e = (EASE[b.e] || smooth)(x); return { p: L3(a.p, b.p, e), g: a.g + (b.g - a.g) * e, a, b }; }
    /* the hits round now, per piece (for the lights and swaying) */
    const byPiece = {}; for (const h of plan.hits) (byPiece[h.id + (h.spot === 'lo' ? ':lo' : '')] = byPiece[h.id + (h.spot === 'lo' ? ':lo' : '')] || []).push(h);
    const lastHit = (A, t) => { let lo = 0, hi = A.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (A[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r >= 0 ? A[r] : null; };
    const st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } }, feet: null, prev: { L: null, R: null } };
    const label = id => (global.HouseItems3D.DRUMS[id] || { label: id }).label;
    function at(t) {
      const j = Object.assign({}, DRUMPOSE), x3 = Object.assign({}, DRUMX3);
      const hp = { L: pathAt('L', t), R: pathAt('R', t) };
      /* the body: turned toward where the hands are (the far stands and the trap table), leaning into loud hits; the head with the beat */
      const mx = (hp.L.p[0] + hp.R.p[0]) / 2, far = Math.max(-1, Math.min(1, mx / 140));
      let acc = 0; for (const k of ['L', 'R']) { const h = hp[k].a && hp[k].a.hit; if (h && h.art === 'accent') acc = Math.max(acc, Math.exp(-(t - h.t) / 0.2)); }
      /* turning to reach: toward the far side of a hand's target (its bearing from the throne: 0 ahead, + to the left) */
      const twistAt = tt => { const a = pathAt('L', tt).p, b = pathAt('R', tt).p, bL = Math.atan2(a[0], a[2]) * 180 / Math.PI, bR = Math.atan2(b[0], b[2]) * 180 / Math.PI;
        return Math.max(-48, Math.min(48, Math.max(0, bL - 50) * 0.55 - Math.max(0, -bR - 50) * 0.55 + (a[0] + b[0]) * 0.015)); };
      { let s = 0, w = 0; for (let i = -3; i <= 3; i++) { const k = 1 - Math.abs(i) / 4; s += twistAt(t + i * 0.07) * k; w += k; } x3.torsoTwist = s / w; }   // (the body turns smoothly, ahead of the hands) j.torso = DRUMPOSE.torso - 5 * acc - 3 * Math.min(1, Math.max(0, (Math.max(hp.L.p[2], hp.R.p[2]) - 110) / 60));
      { const ex = o.express ? o.express.at(t) : null; if (ex) { j.neck += ex.neck; j.torso += ex.torso * 0.5; x3.headTilt = (x3.headTilt || 0) + ex.headTilt; } }
      x3.headYaw = -mx * 0.08;
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, low = g0.low;
      const sticks = {}, carry = {};
      for (const [k, sd] of [['L', 1], ['R', -1]]) {
        const q = hp[k], tip = q.p, home = STICK.home[k], u0 = (() => { const d = [tip[0] - home[0], tip[1] - home[1], tip[2] - home[2]], l = Math.hypot(...d) || 1; return d.map(x => x / l); })();
        const Hs = add3(tip, u0, -STICK.len), Hg = tip, H = L3(Hs, Hg, q.g), u = q.g > 0 ? nrm(L3(u0, [-0.2, 0.75, 0.6], q.g)) : u0;   // (holding an instrument: the stick held up out of the way)
        let Ht = [H[0], H[1] + low, H[2]], Wd = nrm([-u[0] * 0.8, -u[1] * 0.8 + 0.45, -u[2] * 0.8]), Wt = add3(Ht, Wd, 20);
        /* the elbow: down and tucked back; reaching across the body (the right hand over to the hi-hat), out to the side and
           forward, the forearm passing in front of the chest */
        const cross = smooth((sd > 0 ? -H[0] : H[0]) / 45 + 0.35), eTo = nrm([0.25 + 0.7 * cross, -0.55 + 0.25 * cross, -0.9 + 1.35 * cross]);
        let v = solveArm(S, Rc, g0.pts['shoulder' + k], sd, Wt, Ht, st.prev[k], nrm([-sd * 0.35, -0.9, 0.1]), eTo);
        for (let it = 0; it < 3; it++) { const pen = chestPen(g0, v, k); if (pen < 0.6) break;   // (still through the chest: the hand further out in front, the elbow further out)
          Ht = add3(Ht, Rc[2], pen + 3); Wt = add3(Wt, Rc[2], pen + 3); v = solveArm(S, Rc, g0.pts['shoulder' + k], sd, Wt, Ht, v, nrm([-sd * 0.35, -0.9, 0.1]), nrm([eTo[0] + 0.4, eTo[1], eTo[2] + 0.5])); }
        st.prev[k] = v;   // (the elbows down and tucked back: the solver puts the sideways part on the arm's own side)
        j['shoulder' + k] = v.A; j['elbow' + k] = v.E; j['wrist' + k] = v.W; x3['shoulder' + k + 'Swing'] = v.sw; x3['arm' + k + 'Roll'] = v.rl; x3['wrist' + k + 'Roll'] = v.wr;
        const F = armFK(S, Rc, g0.pts['shoulder' + k], v, sd).hand, Ff = [F[0], F[1] - low, F[2]];
        const tipAim = q.g > 0 ? add3(Ff, u, STICK.len) : tip, ud = nrm([tipAim[0] - Ff[0], tipAim[1] - Ff[1], tipAim[2] - Ff[2]]);
        sticks[k] = [add3(Ff, ud, -STICK.back), add3(Ff, ud, STICK.len)]; st.H = st.H || {}; st.H[k] = [H, Ff];
        /* the hit now (for the hand's box) */
        const h = q.a && q.a.hit && t - q.a.hit.t < 0.25 ? q.a.hit : null;
        st.now[k] = { art: h ? h.art : q.b && q.b.hit && q.b.hit.t - t < 0.15 ? q.b.hit.art : null, notes: h ? [{ key: h.n, label: label(h.id) }] : [] };
        /* a trap instrument in the hand: held where it is held (its grip: a cabasa or maracas by the handle), tipped up as it is lifted */
        for (const c of carries) if (c.hand === k && t >= c.t0 && (c.t1 == null || t <= c.t1)) { const gp = P[c.id].grip || [-4, 6, 0], rz = q.g * 0.6, cz = Math.cos(rz), sz = Math.sin(rz);
          carry[c.id] = { p: [Ff[0] - (gp[0] * cz - gp[1] * sz), Ff[1] - (gp[0] * sz + gp[1] * cz), Ff[2] - gp[2]], rz }; }
      }
      st.feet = feet ? feet.at(t, g0, low, j, x3) : null;
      /* the whistle: on its lanyard round the neck, to the mouth for a whistled passage */
      let whistle = null;
      if (plan.mouth.length) { let w = 0, blow = false; for (const h of plan.mouth) { if (h.t - t > 0.8) break; if (t > h.t + h.d + 0.8) continue; w = Math.max(w, smooth(Math.min((t - (h.t - 0.7)) / 0.35, (h.t + h.d + 0.7 - t) / 0.35))); if (t > h.t - 0.03 && t < h.t + h.d + 0.03) blow = true; }
        const hd = g0.pts.head, chest = g0.pts.sternum || [0, 60, 20], mouth = [hd[0] + (x3.headYaw || 0) * -0.3, hd[1] - 20 - low, hd[2] + 24], ch = [chest[0], chest[1] - 14 - low, chest[2] + 14];
        whistle = L3(ch, mouth, w); if (blow) person.data.mouth = 'o'; else if (st.blew) person.data.mouth = 'rest'; st.blew = blow; st.now.M = blow; }
      st.pose = { j, turn: -90, x3, head: 'left' }; st.sticks = sticks;
      if (kit) { const recent = {}; for (const id in byPiece) { const h = lastHit(byPiece[id], t); if (h && t - h.t < 4) recent[id] = h; }
        kit.update(person, { t, recent, sticks, carry, whistle, kick: st.feet ? st.feet.pedals[0] : 0, hh: st.feet ? st.feet.pedals[1] : 1 }); }
      if (gear) gear.update(person, st.feet);
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, get feet() { return st.feet; }, dispose() { if (kit) kit.dispose(); if (gear) gear.dispose(); person.lowPin = null; }, kit, paths, _st: st };
  }

  /* ══ the wind players (house-items-three.js WINDS) ══
     analyzeWinds: one line of notes (of notes struck together the highest; a note ends where the next one starts), moved
     by octaves into the instrument's range, each with its fingering: the six holes and the octave key closed (woodwinds:
     the scale from the lowest note uncovers the holes from the bottom up, a chromatic note forked), the valves pressed
     or the trombone's slide position (the nearest harmonic of F0 above the note, 0 … 6 semitones down), or where a
     harmonica or pan flute is along the lips; and the breaths: before the first note, in every gap of a quarter of a
     second or more, and in the longest gap of any stretch played for more than six seconds on end. */
  const VALVES = [[0, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 0], [0, 1, 1], [1, 0, 1], [1, 1, 1]], SCALE = [0, 2, 4, 5, 7, 9, 11];
  const NNAME = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], nname = n => NNAME[n % 12] + (Math.floor(n / 12) - 1);
  function analyzeWinds(song, o) {
    o = o || {}; const WD = global.HouseItems3D.WINDS, id = WD[o.id] ? o.id : 'flute', W = WD[id], lo = W.range[0], hi = W.range[1];
    /* o.mute: the tracks a trumpet plays with its straight mute in (and any muted trumpet, General MIDI 60) */
    const only = o.only && o.mute ? new Set([...o.only, ...o.mute]) : o.only;
    const all = pick(song, Object.assign({}, o, { only })).slice().sort((a, b) => a.t - b.t || b.n - a.n), line = [];
    for (const n of all) { const p = line[line.length - 1]; if (p && n.t - p.t < 0.03) continue; line.push(Object.assign({}, n)); }
    for (let i = 0; i < line.length - 1; i++) line[i].d = Math.max(0.04, Math.min(line[i].d, line[i + 1].t - line[i].t - 0.012));
    const accentV = accentOf(line), counts = { legato: 0, staccato: 0, accent: 0 };
    line.forEach((n, i) => { let k = n.n; while (k < lo) k += 12; while (k > hi) k -= 12; n.key = k; n.n = k;
      const nx = line[i + 1]; n.art = artOf(n, nx ? nx.t - n.t : 9, accentV); counts[n.art]++;
      if (W.finger === 'holes') { const rel = Math.max(0, k - W.base), oct = rel >= 12, w = rel % 12; let deg = 0; for (let j = 0; j < 7; j++) if (SCALE[j] <= w) deg = j;
        const closed = 6 - deg, m = [0, 1, 2, 3, 4, 5].map(j => j < closed); if (SCALE[deg] !== w && closed - 2 >= 0) { m[closed - 1] = false; if (closed < 6) m[closed] = true; }   // (between two notes of the scale: forked)
        m.push(oct); n.mask = m; n.fing = m.slice(0, 3).map(b => b ? '●' : '○').join('') + ' ' + m.slice(3, 6).map(b => b ? '●' : '○').join('') + (oct ? ' +8va' : ''); }
      else if (W.finger === 'valves' || W.finger === 'slide') { let best = 6; for (let kk = 2; kk <= (W.maxK || 8); kk++) { const P = W.F0 + Math.round(12 * Math.log2(kk)), d = P - k; if (d >= 0 && d <= 6 && d < best) best = d; }
        n.pos = best; n.valves = VALVES[best]; n.fing = W.finger === 'slide' ? 'position ' + (best + 1) : (n.valves.some(Boolean) ? 'valves ' + [1, 2, 3].filter((_, j) => n.valves[j]).join('+') : 'open'); }
      else { const f = (k - lo) / Math.max(1, hi - lo); n.shift = W.shift[0] + (W.shift[1] - W.shift[0]) * f; n.fing = id === 'harmonica' ? 'hole ' + (1 + Math.round(f * 9)) : 'pipe ' + (1 + Math.round(f * 12)); } });
    /* the breaths */
    const breaths = []; if (line.length) breaths.push({ t0: line[0].t - 0.7, t1: line[0].t - 0.02 });
    let runStart = line.length ? line[0].t : 0, bestGap = null;
    for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], gap = b.t - (a.t + a.d);
      if (gap >= 0.25) { breaths.push({ t0: a.t + a.d, t1: b.t - 0.02 }); runStart = b.t; bestGap = null; continue; }
      if (!bestGap || gap > bestGap.gap) bestGap = { gap, i };
      if (b.t - runStart > 6 && bestGap) { const p = line[bestGap.i - 1], q = line[bestGap.i]; p.d = Math.max(0.05, Math.min(p.d, q.t - p.t - 0.16)); breaths.push({ t0: p.t + p.d, t1: q.t - 0.02, quick: 1 }); runStart = q.t; bestGap = null; } }
    breaths.sort((a, b) => a.t0 - b.t0);
    const first = line.length ? line[0].t : 0, end = line.reduce((m, n) => Math.max(m, n.t + n.d), 0);
    /* the mute: in for each run of muted notes, put in in the gap before (from the end of the last open note) and taken out after */
    const mutes = []; if (W.mute) { for (const n of line) if ((o.mute && o.mute.has(n.tr)) || n.prog === 59) n.muted = true;
      line.forEach((n, i) => { if (!n.muted) return; const r = mutes[mutes.length - 1]; if (r && r.last === i - 1) { r.last = i; r.t1 = n.t + n.d; return; }
        mutes.push({ first: i, last: i, t0: n.t, t1: n.t + n.d, from: i ? line[i - 1].t + line[i - 1].d : n.t - 3 }); });
      for (const r of mutes) { const nx = line[r.last + 1]; r.to = nx ? nx.t : r.t1 + 3; } }
    return { inst: id, family: 'winds', notes: line, strikes: line, breaths, mutes, counts, accentV, first, start: first, end, last: end, rest: [], duration: song.duration, tempos: song.tempos };
  }

  /* the instrument, drawn in its player's head frame (the group placed at the lips each frame): its tubes, bells, keys
     (lit in the hand's colour while a finger closes them), valve buttons (going down), the trombone's slide (out to its
     position), and a harmonica's or pan flute's shift along the lips */
  function windMesh(THREE, scene, W) {
    const root = new THREE.Group(), inner = new THREE.Group(); root.add(inner); scene.add(root); root.visible = false; const geos = [], Y = new THREE.Vector3(0, 1, 0);
    const Ph = (c, sh, sp) => new THREE.MeshPhongMaterial({ color: c, shininess: sh, specular: sp });
    const M = { brass: Ph(0xd4a537, 90, 0xfff1c0), silver: Ph(0xd8dde2, 100, 0xffffff), black: Ph(0x1b1b1f, 60, 0x555555), wood: Ph(0x7a4a26, 40, 0x332211), cream: Ph(0xf1e6cc, 40, 0x444444),
      cane: Ph(0xd9bd7a, 30, 0x333333), cork: Ph(0xa57c52, 10, 0x111111), pearl: Ph(0xf4f0e6, 80, 0xffffff), key: Ph(0xc9ced6, 100, 0xffffff) };
    const add = (par, geo, mat) => { geos.push(geo); const m = new THREE.Mesh(geo, mat); par.add(m); return m; };
    const cyl = (par, a, b, r0, r1, mat, seg, open) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B) || 0.01, m = add(par, new THREE.CylinderGeometry(r1, r0, L, seg || 14, 1, !!open), mat);
      m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(Y, B.clone().sub(A).normalize()); return m; };
    /* a tube swept smoothly along its path (a curve through the points), its radius from point to point (rs; or r: from
       its start to its end); a bell (flare) widening ever faster to its rim and open, its inside showing, with a rolled rim */
    const tube = (par, pts, r, mat, flare, rs) => { const V = pts.map(p => new THREE.Vector3(...p)), n = V.length;
      const curve = n > 2 ? new THREE.CatmullRomCurve3(V, false, 'centripetal') : new THREE.LineCurve3(V[0], V[1]);
      const RR = rs || (() => { const out = [r[0]]; let tot = 0; const L = [0]; for (let i = 1; i < n; i++) { tot += V[i].distanceTo(V[i - 1]); L.push(tot); } for (let i = 1; i < n; i++) out.push(r[0] + (r[1] - r[0]) * L[i] / (tot || 1)); return out; })();
      const radAt = t => { const x = t * (n - 1), k = Math.min(n - 2, Math.floor(x)), f = x - k; return flare && k === n - 2 ? RR[k] + (RR[k + 1] - RR[k]) * Math.pow(f, 2.4) : RR[k] + (RR[k + 1] - RR[k]) * f; };
      const ts = []; for (let k = 0; k < n - 1; k++) { const segL = V[k].distanceTo(V[k + 1]), c = flare && k === n - 2 ? 28 : Math.max(3, Math.round(segL / 3)); for (let i = 0; i < c; i++) ts.push((k + i / c) / (n - 1)); } ts.push(1);
      const RAD = 20, pos = [], idx = []; let Nv = null;
      ts.forEach((t, i) => { const p = curve.getPoint(t), T = curve.getTangent(t).normalize();
        if (!Nv) { Nv = Math.abs(T.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0); }
        Nv = Nv.clone().addScaledVector(T, -Nv.dot(T)).normalize(); const B = new THREE.Vector3().crossVectors(T, Nv), rr = radAt(t);
        for (let a = 0; a < RAD; a++) { const ang = a / RAD * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang); pos.push(p.x + (Nv.x * c + B.x * s) * rr, p.y + (Nv.y * c + B.y * s) * rr, p.z + (Nv.z * c + B.z * s) * rr); }
        if (i) for (let a = 0; a < RAD; a++) { const a1 = (a + 1) % RAD, q0 = (i - 1) * RAD, q1 = i * RAD; idx.push(q0 + a, q1 + a, q1 + a1, q0 + a, q1 + a1, q0 + a1); } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); add(par, g, mat);
      if (flare) { const t1 = curve.getTangent(1).normalize(), rim = add(par, new THREE.TorusGeometry(radAt(1), Math.max(0.5, radAt(1) * 0.045), 8, 40), mat); rim.position.copy(curve.getPoint(1)); rim.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), t1); } };
    for (const k of ['brass', 'silver', 'black', 'wood', 'cane']) M[k].side = THREE.DoubleSide;   // (inside a bell is the same metal: seen from within, it is lit as a hollow)
    for (const p of W.parts) { const mat = M[p.mat] || M.brass;
      if (p.tube) tube(inner, p.tube, p.r, mat, p.flare, p.rs);
      else if (p.box) add(inner, new THREE.BoxGeometry(...p.s), mat).position.set(...p.box);
      else if (p.torus) { const t = add(inner, new THREE.TorusGeometry(p.R, p.r, 8, 40), mat); t.position.set(...p.torus); t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...p.n).normalize()); } }
    const keys = (W.keys || []).map(k => { const mat = (W.fam === 'wood' && W.parts[0].mat === 'brass' ? M.pearl : M.key).clone(), g = new THREE.Group(); inner.add(g); g.position.set(...k.at); g.quaternion.setFromUnitVectors(Y, new THREE.Vector3(...k.n).normalize());
      add(g, new THREE.CylinderGeometry(k.r, k.r, 0.9, 14), mat); return { g, mat, base: mat.color.clone(), k }; });
    const valves = (W.valves || []).map(v => { const mat = M.pearl.clone(), g = new THREE.Group(); inner.add(g); g.position.set(...v.at); g.quaternion.setFromUnitVectors(Y, new THREE.Vector3(...v.n).normalize());
      add(g, new THREE.CylinderGeometry(v.r, v.r, 1.4, 14), mat).position.y = 0.7; cyl(g, [0, -3, 0], [0, 0, 0], 0.8, 0.8, M.silver, 6); return { g, mat, base: mat.color.clone(), v }; });
    let slide = null;
    if (W.slide) { slide = new THREE.Group(); inner.add(slide); const ax = W.axis, S = W.slide, P = s => [0, 0.5 - 0.12 * s / 1.007, 0.5 + s / 1.007].map((v, i) => i === 0 ? 0 : v);
      const at = (s, x) => [x, 0.5 * (1 - 0) + ax[1] * s, 0.5 + ax[2] * s];
      cyl(slide, at(S.from, 0), at(S.to, 0), S.r, S.r, M.silver); cyl(slide, at(S.from, -S.w), at(S.to, -S.w), S.r, S.r, M.silver);
      const bow = []; for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8; bow.push([-S.w / 2 + Math.cos(a) * S.w / 2, at(S.to, 0)[1], at(S.to, 0)[2] + Math.sin(a) * 5]); } tube(slide, bow, [S.r, S.r], M.silver);
      cyl(slide, at(S.from + 22, 0), at(S.from + 22, -S.w), 1, 1, M.silver); }
    const TINT = { L: new THREE.Color('#4f9dff'), R: new THREE.Color('#ff9440') };
    const K = global.HouseCharacterThree.METRES_PER_PX, m4 = new THREE.Matrix4();
    function update(person, s) {
      const pl = person.placed; if (!pl || !s) { root.visible = false; return; } root.visible = true;
      const W2 = v => [v[0] * pl.cy + v[2] * pl.sy, v[1], -v[0] * pl.sy + v[2] * pl.cy], o = global.HouseCharacterThree.toWorld(pl, s.O), X = W2(s.R[0]), Yv = W2(s.R[1]), Z = W2(s.R[2]);
      m4.makeBasis(new THREE.Vector3(...X), new THREE.Vector3(...Yv), new THREE.Vector3(...Z)); root.quaternion.setFromRotationMatrix(m4); root.position.set(...o); root.scale.setScalar(K);
      inner.position.set(s.shift || 0, 0, 0);
      keys.forEach(q => { const c = s.mask && (q.k.i === 'oct' ? s.mask[6] : s.mask[q.k.i]); q.mat.color.copy(q.base); if (c) q.mat.color.lerp(TINT[q.k.hand], 0.75); q.g.scale.y = c ? 0.5 : 1; });
      valves.forEach((q, i) => { const c = s.valves && s.valves[i]; q.mat.color.copy(q.base); if (c) q.mat.color.lerp(TINT.R, 0.75); q.g.children[0].position.y = c ? -1.4 : 0.7; });
      if (slide) slide.position.set(0, W.axis[1] * (s.slide || 0), W.axis[2] * (s.slide || 0));
    }
    return { update, root, dispose() { scene.remove(root); for (const g of geos) g.dispose(); for (const k in M) M[k].dispose(); keys.forEach(q => q.mat.dispose()); valves.forEach(q => q.mat.dispose()); } };
  }

  /* windist: the player stands (or sits) with the instrument at the lips, the head and the instrument as one; the hands
     on it where WINDS has them (on a trombone, the right hand on the slide), the fingers' keys closing a moment before
     each note; breathing in the gaps (the chest and head rising, the mouthpiece off the lips, the mouth open), tonguing
     the notes (a staccato note with a small nod, an accent with a push forward, the bell lifting), a long rest with the
     instrument down in front of the chest */
  const WIND_STAND = { root: 0, pelvis: 0, torso: -2, neck: -6, hipL: 0, kneeL: -2, ankleL: 92, hipR: 4, kneeR: -4, ankleR: 90 };
  const WIND_SIT = { root: 0, pelvis: 0, torso: -3, neck: -6, hipL: 84, kneeL: -84, ankleL: 90, hipR: 84, kneeR: -82, ankleR: 88 };
  const LIPS = [0, -19, 21];   // (the lips from the head's point, in its frame: down and forward)
  function windist(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, scene = o.scene, W = global.HouseItems3D.WINDS[plan.inst], N = plan.notes, B0 = o.stand ? WIND_STAND : WIND_SIT;
    person.lowPin = null; person.lowPin = crowd.probe(person, { j: Object.assign({}, B0), turn: -90 }).g.low; const LEG = legLenOf(crowd, person, B0, {});
    const mesh = THREE && scene ? windMesh(THREE, scene, W) : null, st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } }, prev: { L: null, R: null } };
    const find = t => { let lo = 0, hi = N.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (N[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
    const add3 = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
    /* the straight mute (a trumpet's): where its bell is (the last flared tube's end and way), the mute drawn as a cone in it */
    const bellP = (() => { const P = (W.parts || []).filter(q => q.tube && q.flare).pop(); if (!P) return null; const a = P.tube[P.tube.length - 1], b = P.tube[P.tube.length - 2], rr = P.rs ? P.rs[P.rs.length - 1] : P.r[1]; return { at: a, dir: nrm(sub(a, b)), r: rr }; })();
    const MU = plan.mutes && plan.mutes.length && bellP ? plan.mutes : null, mute = MU && THREE && scene ? muteMesh(THREE, scene, bellP.r) : null;
    /* the mute at t: 'in' (in the bell), or in the left hand on its way (u: how far along, 0 at the pocket … 1 in the bell), or away */
    const muteAt = t => { if (!MU) return null; for (const r of MU) { if (t < r.from) break;
        const w0 = Math.min(1.2, Math.max(0.3, r.t0 - r.from - 0.1)), a0 = r.t0 - 0.06 - w0, w1 = Math.min(1.2, Math.max(0.3, r.to - r.t1 - 0.1)), a1 = r.t1 + 0.06;
        if (t >= a0 && t < r.t0 - 0.06) return { phase: 'putting', u: (t - a0) / w0 };
        if (t >= r.t0 - 0.06 && t <= a1) return { phase: 'in' };
        if (t > a1 && t < a1 + w1) return { phase: 'taking', u: (t - a1) / w1 }; } return null; };
    function at(t) {
      const j = Object.assign({}, B0), x3 = {}, i = find(t), cur = N[i], nxt = N[i + 1];
      /* breathing: the chest and head rise, the lips leave the mouthpiece */
      let br = 0; for (const b of plan.breaths) { if (b.t0 > t + 0.1) break; if (t < b.t0 - 0.05 || t > b.t1 + 0.05) continue; const len = Math.max(0.12, b.t1 - b.t0), k = Math.sin(Math.PI * Math.max(0, Math.min(1, (t - b.t0) / len))); br = Math.max(br, k * Math.min(1, len / 0.35)); }
      /* a long rest: the instrument down in front of the chest */
      let lap = 0; { const endC = cur ? cur.t + cur.d : -9, nt = nxt ? nxt.t : 1e9;
        if (!cur) lap = nxt ? 1 - smooth((t - (nt - 1.6)) / 1.0) : 1; else if (nt - endC > 3) lap = smooth((t - endC - 0.6) / 0.8) * (1 - smooth((t - (nt - 1.6)) / 1.0)); else if (!nxt) lap = smooth((t - endC - 0.8) / 1.0); }
      if (o.vocal) for (const P of o.vocal.phrases) { if (P.t0 - 1 > t) break; if (t > P.t1 + 1) continue; lap = Math.max(lap, smooth(Math.min((t - (P.t0 - 0.9)) / 0.6, (P.t1 + 0.8 - t) / 0.6))); }   // (singing: the instrument down)
      const sound = cur && t < cur.t + cur.d, acc = cur && cur.art === 'accent' ? Math.exp(-(t - cur.t) / 0.25) : 0, sta = cur && cur.art === 'staccato' ? Math.exp(-(t - cur.t) / 0.08) : 0;
      j.torso = B0.torso - 3 * acc + 1.5 * br; j.neck = B0.neck - 3 * sta + 2 * br; const bodyShift = sway(x3, 3.4 * Math.sin(t * 1.1) * (sound && cur.art === 'legato' ? 1 : 0.35), !!o.stand, LEG);
      { const ex = o.express ? o.express.at(t) : null; if (ex) { j.neck += ex.neck * 0.3; j.torso += ex.torso * 0.5; x3.headTilt = ex.headTilt * 0.25; } }
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, Rh = g0.frames.head, hd = g0.pts.head;
      /* the instrument's frame: at the lips (off them a little for a breath; lifted on an accent; down in front for a rest) */
      let R = Rh.map(r => r.slice()); const pitch = -6 * acc * Math.PI / 180;
      if (pitch) { const c = Math.cos(pitch), s = Math.sin(pitch), Yr = R[1], Zr = R[2]; R = [R[0], [0, 1, 2].map(k => Yr[k] * c + Zr[k] * s), [0, 1, 2].map(k => Zr[k] * c - Yr[k] * s)]; }
      if (!o.stand && W.sitRoll) { const a = W.sitRoll * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), Xr = R[0], Yr = R[1]; R = [[0, 1, 2].map(k => Xr[k] * c + Yr[k] * s), [0, 1, 2].map(k => Yr[k] * c - Xr[k] * s), R[2]]; }   // (sitting: a saxophone swung out past the right thigh)
      let O = [0, 1, 2].map(k => hd[k] + Rh[1][k] * LIPS[1] + Rh[2][k] * (LIPS[2] + 2.5 * br));
      if (lap > 0) {   /* resting: off the lips, down and out in front of the body (WINDS rest: forward, down, and the tip of it turned down) */
        const RS = W.rest || {}, fw = (RS.fwd != null ? RS.fwd : 18) * lap, dn = (RS.down != null ? RS.down : 26) * lap, rp = (RS.pitch || 0) * lap * Math.PI / 180;
        O = add3(add3(O, Rc[2], fw), [0, 1, 0], -dn);
        if (rp) { const c = Math.cos(rp), s = Math.sin(rp), Xr = R[0], Yr = R[1], Zr = R[2], ax = W.axis, side = Math.hypot(ax[0], ax[2]) > 0.2 ? nrm([-ax[2], 0, ax[0]]) : [1, 0, 0];   // (about the instrument's own crosswise axis)
          const sideP = nrm([0, 1, 2].map(k => Xr[k] * side[0] + Yr[k] * side[1] + Zr[k] * side[2])), rot = v => { const d = dot(v, sideP), cr = [sideP[1] * v[2] - sideP[2] * v[1], sideP[2] * v[0] - sideP[0] * v[2], sideP[0] * v[1] - sideP[1] * v[0]]; return [0, 1, 2].map(k => v[k] * c + cr[k] * s + sideP[k] * d * (1 - c)); };
          R = [rot(Xr), rot(Yr), rot(Zr)]; } }
      const toP = v => [0, 1, 2].map(k => O[k] + R[0][k] * v[0] + R[1][k] * v[1] + R[2][k] * v[2]), dirP = v => [0, 1, 2].map(k => R[0][k] * v[0] + R[1][k] * v[1] + R[2][k] * v[2]);
      /* the fingering now: the next note's, from a moment before it (the fingers move just ahead of the tongue) */
      const fN = nxt && t > nxt.t - 0.035 ? nxt : cur || nxt;
      let shift = 0, slide = 0;
      if (W.finger === 'shift' && fN) { const a = cur || fN, b = nxt; shift = -(a.shift || 0); if (b) { const k = smooth((t - (b.t - Math.min(0.12, Math.max(0.04, b.t - (a.t + a.d))))) / Math.min(0.12, Math.max(0.04, b.t - (a.t + a.d)))); shift = -((a.shift || 0) + ((b.shift || 0) - (a.shift || 0)) * k); } }
      if (W.finger === 'slide' && fN) { const a = cur || fN, b = nxt, ext = n => (n.pos || 0) * W.slideStep; slide = ext(a); if (b) { const w = Math.min(0.14, Math.max(0.05, b.t - (a.t + a.d) + 0.04)), k = smooth((t - (b.t - w)) / w); slide = ext(a) + (ext(b) - ext(a)) * k; } }
      const mu = muteAt(t); let muteIn = null;
      for (const [k, sd] of [['L', 1], ['R', -1]]) {
        const h = W.hands[k], loc = h.at.slice(); if (h.shift) loc[0] += shift; if (h.slide) { loc[1] += W.axis[1] * slide; loc[2] += W.axis[2] * slide; }
        let Ht = toP(loc), Wt = add3(Ht, dirP(h.w), 20), palm = dirP(h.palm);
        if (k === 'L' && mu && mu.phase !== 'in') {   // (the left hand fetches the mute from the pocket and puts it in the bell, or the other way)
          const u = mu.phase === 'putting' ? mu.u : 1 - mu.u, pocket = [26, g0.pts.waist[1] - 14, 10], mouth = toP(add3(bellP.at, bellP.dir, 16)), into = toP(add3(bellP.at, bellP.dir, 4));
          const leg = u < 0.3 ? [Ht, pocket, smooth(u / 0.3)] : u < 0.75 ? [pocket, mouth, smooth((u - 0.3) / 0.45)] : u < 0.88 ? [mouth, into, smooth((u - 0.75) / 0.13)] : [into, Ht, smooth((u - 0.88) / 0.12)];
          const hold = mu.phase === 'putting' ? u > 0.22 && u < 0.86 : u > 0.12 && u < 0.78;
          Ht = add3(leg[0], sub(leg[1], leg[0]), leg[2]); Wt = add3(Ht, nrm(sub(Ht, toP(bellP.at))), 18); Wt[1] -= 6; palm = dirP(bellP.dir).map(c => -c);
          if (hold) muteIn = { hand: Ht }; else if ((mu.phase === 'putting' && u >= 0.86) || (mu.phase === 'taking' && u <= 0.12)) muteIn = { bell: true }; }
        if (k === 'L' && mu && mu.phase === 'in') muteIn = { bell: true };
        const v = solveArm(S, Rc, g0.pts['shoulder' + k], sd, Wt, Ht, st.prev[k], palm, [0.55, -0.8, -0.15]); st.prev[k] = v;
        j['shoulder' + k] = v.A; j['elbow' + k] = v.E; j['wrist' + k] = v.W; x3['shoulder' + k + 'Swing'] = v.sw; x3['arm' + k + 'Roll'] = v.rl; x3['wrist' + k + 'Roll'] = v.wr; }
      const play = lap < 0.5 && (sound || (nxt && cur && nxt.t - (cur.t + cur.d) < 0.6));
      if (br > 0.3) person.data.mouth = 'ai'; else if (play || (lap < 0.3 && nxt && nxt.t - t < 0.3)) person.data.mouth = W.mouth || 'mbp'; else if (st.blew) person.data.mouth = 'rest';
      st.blew = play || br > 0.3;
      const nowN = sound ? cur : null;
      st.now = { L: { art: nowN ? nowN.art : null, notes: nowN ? [{ key: nowN.key, label: nname(nowN.key) + '  ' + nowN.fing }] : [] }, R: { art: br > 0.3 ? null : nowN ? nowN.art : null, notes: br > 0.3 ? [{ key: 0, label: 'breathing in' }] : nowN ? [{ key: 0, label: nowN.art === 'staccato' ? 'tongued short' : nowN.art === 'accent' ? 'a strong push of air' : 'a steady stream' }] : [] } };
      st.pose = { j, turn: -90, x3, head: 'left', shift: bodyShift }; st.O = O; st.R = R;
      if (mesh) mesh.update(person, { O, R, shift, slide, mask: fN && fN.mask, valves: fN && fN.valves });
      if (mute) { if (muteIn && muteIn.bell) mute.update(person, toP(add3(bellP.at, bellP.dir, mute.out)), dirP(bellP.dir).map(c => -c)); else if (muteIn && muteIn.hand) mute.update(person, muteIn.hand, dirP(bellP.dir).map(c => -c)); else mute.update(person, null); }
      if (mu && st.now.R) st.now.R.notes.push({ key: 0, label: mu.phase === 'in' ? '🔇 muted' : mu.phase === 'putting' ? 'putting the mute in' : 'taking the mute out' });
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, dispose() { if (mesh) mesh.dispose(); if (mute) mute.dispose(); person.lowPin = null; }, _st: st };
  }
  /* a trumpet's straight mute: a cone, its wide end in the bell's mouth (P, person px), pointing in (dir) */
  function muteMesh(THREE, scene, rb) {
    const g = new THREE.Group(); scene.add(g); g.visible = false; const geos = [], al = new THREE.MeshPhongMaterial({ color: 0xd8dde2, shininess: 100, specular: 0xffffff }), cork = new THREE.MeshLambertMaterial({ color: 0xa57c52 });
    const R0 = Math.max(4, rb * 0.82), L = Math.max(22, rb * 2.4), add = (geo, m) => { geos.push(geo); const x = new THREE.Mesh(geo, m); g.add(x); return x; };
    add(new THREE.CylinderGeometry(2.6, R0, L, 20), al).position.y = L / 2; add(new THREE.CylinderGeometry(R0, R0, 1.2, 20), al).position.y = 0.6;
    for (let i = 0; i < 3; i++) { const a = i * 2.094, c = add(new THREE.BoxGeometry(1.4, L * 0.26, 2.4), cork); const rr = R0 - (R0 - 2.6) * 0.62 + 0.5; c.position.set(Math.cos(a) * rr, L * 0.62, Math.sin(a) * rr); }   // (the corks, where it wedges in the bell)
    const K = global.HouseCharacterThree.METRES_PER_PX, Y = new THREE.Vector3(0, 1, 0);
    function update(person, P, dir) { const pl = person.placed; if (!pl || !P) { g.visible = false; return; } g.visible = true;
      const w = global.HouseCharacterThree.toWorld(pl, P), d = [dir[0] * pl.cy + dir[2] * pl.sy, dir[1], -dir[0] * pl.sy + dir[2] * pl.cy];
      g.position.set(...w); g.quaternion.setFromUnitVectors(Y, new THREE.Vector3(...d).normalize()); g.scale.setScalar(K); }
    /* how far its wide end stands out of the bell: half of it, the corks just inside the bell's mouth */
    const out = L * 0.5;
    return { update, out, L, dispose() { scene.remove(g); for (const x of geos) x.dispose(); al.dispose(); cork.dispose(); } };
  }

  /* ══ the voice: vocalists, choirs, and any musician's vocal track ══
     analyzeVoice: one line of notes (of notes sung together the highest), each with its vowel (open ones for long and high
     notes) and the consonant before it, chosen at random with the song itself as the seed (the same song, the same
     choices); how high it is in the singer's own range (h: 0 the bottom … 1 the top), vibrato on long notes, and its
     money notes (long, high, loud notes: the big moments); the phrases (a silence over 1.2 s ends a verse: the lips close)
     and, for a soloist, when the microphone comes off its stand (intense phrases and money notes) and goes back (a long
     calm rest). */
  /* the mouth set, but a new shape only after the last has held ~70 ms (each change repaints the face) */
  function setMouth(person, mouth, t) { const d = person.data; if (d.mouth === mouth) return; if (person._mT != null && Math.abs(t - person._mT) < 0.07) return; d.mouth = mouth; person._mT = t; }
  const rngOf = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  function analyzeVoice(song, o) {
    o = o || {}; const all = pick(song, o).slice().sort((a, b) => a.t - b.t || b.n - a.n), line = [];
    for (const n of all) { const p = line[line.length - 1]; if (p && n.t - p.t < 0.03) continue; line.push(Object.assign({}, n)); }
    for (let i = 0; i < line.length - 1; i++) line[i].d = Math.max(0.05, Math.min(line[i].d, line[i + 1].t - line[i].t - 0.01));
    let seed = 7; for (const n of song.notes.slice(0, 400)) seed = (seed * 31 + n.n * 7 + Math.round(n.t * 100)) | 0; const R = rngOf(seed ^ (o.seed || 0));
    const ps = line.map(n => n.n).sort((a, b) => a - b), q = k => ps.length ? ps[Math.floor((ps.length - 1) * k)] : 60, lo = q(0.08), hi = Math.max(lo + 5, q(0.92));
    const ds = line.map(n => n.d).sort((a, b) => a - b), dLong = ds.length ? Math.max(0.9, ds[Math.floor((ds.length - 1) * 0.85)]) : 1, vs = line.map(n => n.v).sort((a, b) => a - b), vHi = vs.length ? vs[Math.floor((vs.length - 1) * 0.55)] : 80;
    const accentV = accentOf(line), counts = { legato: 0, staccato: 0, accent: 0 }, CONS = ['cdg', 'cdg', 'l', 'mbp', 'fv', 'wq', 'cdg'];
    line.forEach((n, i) => { const nx = line[i + 1], pv = line[i - 1]; n.key = n.n; n.h = Math.max(-0.2, Math.min(1.2, (n.n - lo) / (hi - lo)));
      n.art = artOf(n, nx ? nx.t - n.t : 9, accentV); counts[n.art]++;
      const r = R(); n.vowel = n.d > 0.5 || n.h > 0.75 ? (r < 0.55 ? 'ai' : r < 0.85 ? 'o' : 'e') : (r < 0.3 ? 'ai' : r < 0.55 ? 'e' : r < 0.8 ? 'o' : 'u');
      const gap = pv ? n.t - (pv.t + pv.d) : 9; n.cons = gap < 0.05 && R() < 0.6 ? null : CONS[Math.floor(R() * CONS.length)];
      n.vib = n.d >= 0.9; n.money = n.d >= dLong && n.h >= 0.72 && n.v >= vHi; });
    /* the lyrics (the song's lyric or karaoke text events, on the singer's own tracks if they have any): each syllable to
       the note it starts on, through the lip-sync engine (HouseCharacter.speech.visemes) to its mouth shapes: the
       consonants before its vowel at the note's start, the vowel held, the consonants after it at its end; a note with
       no syllable of its own (a melisma) goes on with the last vowel. Without lyrics, the made-up vowels and consonants. */
    const SP = global.HouseCharacter && global.HouseCharacter.speech, LY = (song.lyrics || []);
    const mineL = o.only ? LY.filter(l => o.only.has(l.tr)) : LY, lyr = (mineL.length ? mineL : LY).filter(l => l.text.replace(/[\\/\s\-_.,!?"']/g, '').length);
    let lyrics = false;
    if (SP && SP.visemes && lyr.length && line.length) { const lang = lyr.some(l => /[ñáéíóú¿¡]/i.test(l.text)) ? 'es' : 'en', V = new Set(['ai', 'e', 'o', 'u']);
      let k = 0, last = null;
      for (const n of line) { while (k < lyr.length && lyr[k].t < n.t - 0.12) k++; const L = lyr[k] && Math.abs(lyr[k].t - n.t) < 0.12 ? lyr[k] : null;
        if (L) { k++; const word = L.text.replace(/[\\/\-_.,!?;:"()\[\]]/g, '').trim(); let ids = []; try { ids = SP.visemes(word.toLowerCase(), lang) || []; } catch (e) { ids = []; }
          ids = ids.filter(x => x && x !== 'rest'); const vi = ids.findIndex(x => V.has(x)), vj = ids.length - 1 - [...ids].reverse().findIndex(x => V.has(x));
          if (vi >= 0) { n.onset = ids.slice(0, vi); n.vowel = ids[vi]; n.vowels = ids.slice(vi, vj + 1).filter(x => V.has(x)); n.coda = ids.slice(vj + 1); } else { n.onset = ids; n.coda = []; }
          n.cons = n.onset.length ? n.onset[0] : null; n.lyric = L.text.replace(/[\\/]/g, '').trim(); last = n; lyrics = true; }
        else if (last && n.t - (last.t + last.d) < 0.5) { n.vowel = last.vowels && last.vowels.length ? last.vowels[last.vowels.length - 1] : last.vowel; n.cons = null; n.onset = []; n.coda = []; n.lyric = '~'; last.coda = []; last = n; } } }
    /* the phrases: split at silences over 0.6 s (over 1.2 s, a verse's end: the lips close); at most one money note in each (its longest) */
    const phrases = []; let cur = null;
    line.forEach((n, i) => { const pv = line[i - 1]; if (!cur || n.t - (pv.t + pv.d) > 0.6) { cur = { t0: n.t, t1: n.t + n.d, notes: [] }; phrases.push(cur); } cur.notes.push(n); cur.t1 = n.t + n.d; });
    for (const P of phrases) { const ms = P.notes.filter(n => n.money); ms.sort((a, b) => b.d - a.d); ms.slice(1).forEach(n => { n.money = false; }); P.money = ms[0] || null;
      P.loud = P.notes.reduce((m, n) => m + n.v, 0) / P.notes.length; P.high = P.notes.reduce((m, n) => m + n.h, 0) / P.notes.length; }
    /* the microphone: off its stand for intense phrases (loud and high, or with a money note), back on it in a long rest before a calm one */
    const mic = []; let off = false, md = o.mood;
    phrases.forEach((P, i) => { const A = md && md.at ? md.at(P.t0 + 0.1).A : 0, hot = P.money || (P.loud >= vHi + 6 && P.high > 0.55) || A > 0.45;
      const gapB = i ? P.t0 - phrases[i - 1].t1 : 9;
      if (hot && !off && gapB > 0.6) { mic.push({ t: P.t0 - Math.min(0.9, gapB * 0.6), on: true }); off = true; }
      else if (!hot && off && gapB > 1.1) { mic.push({ t: phrases[i - 1].t1 + Math.min(1.2, gapB * 0.45), on: false }); off = false; } });
    const first = line.length ? line[0].t : 0, end = line.reduce((m, n) => Math.max(m, n.t + n.d), 0);
    return { inst: o.choir ? 'choir' : 'voice', family: 'voice', notes: line, strikes: line, phrases, mic, counts, lyrics, accentV, first, start: first, end, last: end, rest: [], duration: song.duration, tempos: song.tempos, song };
  }
  /* what the mouth and head do at t: the vowel of a note being sung (its consonant just as it starts), the lips closing
     after a verse, a breath before the next phrase; h: how high the note is (eased from note to note); vib: vibrato;
     money: a money note's swell */
  function voiceAt(plan, t) {
    const N = plan.notes; let lo = 0, hi = N.length - 1, i = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (N[m].t <= t) { i = m; lo = m + 1; } else hi = m - 1; }
    const cur = N[i], nxt = N[i + 1], out = { mouth: 'rest', sing: false, note: null, h: 0.4, vib: 0, money: 0, breath: 0, idle: 1 };
    if (!N.length) return out;
    if (cur) { const k = smooth((t - cur.t) / 0.15), pv = N[i - 1]; out.h = pv && cur.t - (pv.t + pv.d) < 1 ? lerp(pv.h, cur.h, k) : cur.h; } else out.h = nxt.h;
    const endC = cur ? cur.t + cur.d : -9, g = nxt ? nxt.t - endC : 99;
    if (cur && t < endC) { out.sing = true; out.note = cur; out.idle = 0; const since = t - cur.t;
      if (cur.onset) {   // (from the lyrics: each consonant before the vowel a moment at the start, the vowels across the note, the closing consonants at its end)
        const on = cur.onset, co = cur.coda || [], cs = Math.min(0.06, cur.d * 0.2), coT = co.length ? Math.min(0.09, cur.d * 0.25) : 0, vs = cur.vowels && cur.vowels.length ? cur.vowels : [cur.vowel];
        if (since < on.length * cs) out.mouth = on[Math.floor(since / cs)];
        else if (t > endC - coT) out.mouth = co[Math.min(co.length - 1, Math.floor((t - (endC - coT)) / coT * co.length))];
        else { const a = on.length * cs, b = cur.d - coT, f = (since - a) / Math.max(0.01, b - a); out.mouth = vs[Math.min(vs.length - 1, Math.floor(f * vs.length))] || cur.vowel || 'ai'; } }
      else out.mouth = cur.cons && since < 0.055 ? cur.cons : cur.vowel;
      if (cur.vib) out.vib = smooth((t - cur.t - 0.3) / 0.35); if (cur.money) out.money = smooth((t - cur.t) / 0.4); return out; }
    if (cur && cur.money && t < endC + 0.6) out.money = 1 - smooth((t - endC) / 0.6);
    const toN = nxt ? nxt.t - t : 99;
    out.idle = g > 1.2 ? 1 : 0;
    if (nxt && toN < 0.09 && nxt.cons) { out.mouth = nxt.cons; return out; }
    if (g > 1.2 || !cur) {   // (a verse's end: the lips close; a breath before the next)
      if (cur && t < endC + 0.12) out.mouth = 'rest'; else if (toN < 0.42) { out.mouth = 'ai'; out.breath = Math.sin(Math.PI * Math.max(0, Math.min(1, (0.42 - toN) / 0.34))); } else out.mouth = 'mbp';
      return out; }
    if (g > 0.35) { if (toN < 0.3) { out.mouth = 'ai'; out.breath = 0.6; } else out.mouth = 'rest'; return out; }
    out.mouth = nxt && nxt.cons ? nxt.cons : 'rest'; return out;
  }
  /* the singers' ways of moving with the music's mood: the sway (px, how many a second), a bob of the knees and a nod on
     the beat, the head's lift for high notes, the lean, and the free hand's gestures (chosen in turn, phrase by phrase) */
  const VPROF = {
    joyful:      { sway: 4, hz: 0.5, bob: 2, nod: 2.5, lift: 9, lean: 0, tilt: 4, gest: ['open', 'open', 'reach', 'raise'] },
    energetic:   { sway: 3, hz: 1, bob: 5, nod: 5, lift: 8, lean: -2, tilt: 2, gest: ['pump', 'point', 'pump', 'raise'] },
    triumphant:  { sway: 2.5, hz: 0.4, bob: 1, nod: 3, lift: 12, lean: 3, tilt: 1, gest: ['raise', 'open', 'wide'] },
    tender:      { sway: 3.5, hz: 0.35, bob: 0, nod: 1, lift: 7, lean: 0, tilt: 7, gest: ['heart', 'open', 'reach'] },
    wistful:     { sway: 2.5, hz: 0.3, bob: 0, nod: 1, lift: 6, lean: -1, tilt: 5, gest: ['reach', 'heart', 'open'] },
    melancholic: { sway: 2, hz: 0.25, bob: 0, nod: 1, lift: 5, lean: -4, tilt: 4, gest: ['heart', 'heart', 'reach'] },
    tense:       { sway: 1.2, hz: 0.6, bob: 1, nod: 2, lift: 6, lean: -3, tilt: 1, gest: ['grip', 'grip', 'point'] },
    aggressive:  { sway: 2, hz: 0.9, bob: 4, nod: 6, lift: 6, lean: -5, tilt: 0, gest: ['point', 'pump', 'grip'] } };
  /* a free hand's gesture: where the hand goes (from the shoulder sh, or the chest's front st), toward the wrist, the palm, its shape */
  const GEST = {
    rest:  sd => ({ from: 'sh', at: [sd * 5, -98, 8], w: [0, 1, 0], palm: [-sd, 0, 0], hand: 'hand_rest' }),
    open:  sd => ({ from: 'sh', at: [sd * 32, -46, 40], w: [sd * 0.2, -0.55, -0.8], palm: [sd * 0.25, 0.45, 0.85], hand: 'hand_open' }),
    raise: sd => ({ from: 'sh', at: [sd * 30, 52, 28], w: [-sd * 0.1, -0.95, -0.25], palm: [0, 0.2, 1], hand: 'hand_open' }),
    heart: sd => ({ from: 'st', at: [sd * 3, 4, 13], w: [sd * 0.85, -0.45, 0.2], palm: [0, 0, -1], hand: 'hand_open' }),
    reach: sd => ({ from: 'sh', at: [sd * 16, -28, 62], w: [0, -0.2, -1], palm: [0, 1, 0.1], hand: 'hand_open' }),
    grip:  sd => ({ from: 'st', at: [sd * 14, -6, 26], w: [sd * 0.4, -0.85, -0.25], palm: [-sd, 0, 0], hand: 'hand_closed' }),
    pump:  sd => ({ from: 'sh', at: [sd * 16, 14, 30], w: [0, -1, -0.1], palm: [-sd, 0, 0], hand: 'hand_closed' }),
    point: sd => ({ from: 'sh', at: [sd * 8, -6, 66], w: [0, 0, -1], palm: [0, -1, 0], hand: 'hand_point' }),
    wide:  sd => ({ from: 'sh', at: [sd * 58, 24, 14], w: [-sd * 0.9, -0.25, 0], palm: [0, 0.35, 1], hand: 'hand_open' }) };
  /* the microphone and its stand (THREE): a round base, the pole, the clip, the microphone (shown on the clip while it is on
     the stand; in the hand it is the character's own held microphone); and a headset for a musician who also sings */
  function micMesh(THREE, scene) {
    const root = new THREE.Group(), mic = new THREE.Group(); root.add(mic); scene.add(root); root.visible = false; root.matrixAutoUpdate = false;
    const black = new THREE.MeshPhongMaterial({ color: 0x1d1d20, shininess: 60 }), steel = new THREE.MeshPhongMaterial({ color: 0xb8bec6, shininess: 90, specular: 0xffffff }), Y = new THREE.Vector3(0, 1, 0), geos = [];
    const add = (par, g, m) => { geos.push(g); const x = new THREE.Mesh(g, m); par.add(x); return x; };
    const cyl = (par, a, b, r0, r1, m) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), x = add(par, new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), 12), m); x.position.copy(A).add(B).multiplyScalar(0.5); x.quaternion.setFromUnitVectors(Y, B.clone().sub(A).normalize()); return x; };
    let built = false;
    /* F: the base on the floor, C: the clip, u: the microphone's way from the clip (px, the singer's own frame, y up from the floor) */
    function build(F, C, u) { if (built) return; built = true; add(root, new THREE.CylinderGeometry(18, 19, 2.4, 28), black).position.set(F[0], 1.2, F[2]); cyl(root, [F[0], 2, F[2]], C, 1.6, 1.4, steel);
      add(root, new THREE.BoxGeometry(5, 5, 7), black).position.set(...C);
      cyl(mic, [0, 0, 0], [0, 18, 0], 2.4, 3.3, black); add(mic, new THREE.SphereGeometry(5.4, 16, 12), steel).position.y = 22; mic.position.set(...C); mic.quaternion.setFromUnitVectors(Y, new THREE.Vector3(...u)); }
    const K = global.HouseCharacterThree.METRES_PER_PX, Mw = new THREE.Matrix4();
    /* where it stands: the singer's place on the stage (x, z, facing, the floor's y), not where the singer is: it never moves with them */
    function update(at, onStand) { if (!built || !at) return; root.visible = true; const f = (at.facing || 0) * Math.PI / 180, cy = Math.cos(f), sy = Math.sin(f);
      Mw.set(cy * K, 0, sy * K, at.x, 0, K, 0, at.y || 0, -sy * K, 0, cy * K, at.z, 0, 0, 0, 1); root.matrix.copy(Mw); root.matrixWorldNeedsUpdate = true; mic.visible = onStand !== false; }
    /* in the hand: through the fist (F: the hand's point, person px) toward the mouth (dir) */
    const hm = new THREE.Group(); scene.add(hm); hm.visible = false; cyl(hm, [0, -6, 0], [0, 18, 0], 2.2, 3.3, black); add(hm, new THREE.SphereGeometry(5.4, 16, 12), steel).position.y = 22;
    function inHand(person, q, shift) { const pl = person.placed; if (!q || !pl) { hm.visible = false; return; } hm.visible = true;
      const s = shift || [0, 0, 0], P = [q.F[0], q.F[1], q.F[2]], w = global.HouseCharacterThree.toWorld(pl, P), d = q.dir, W2 = [d[0] * pl.cy + d[2] * pl.sy, d[1], -d[0] * pl.sy + d[2] * pl.cy];
      hm.position.set(...w); hm.quaternion.setFromUnitVectors(Y, new THREE.Vector3(...W2).normalize()); hm.scale.setScalar(K); }
    return { build, update, inHand, dispose() { scene.remove(root); scene.remove(hm); for (const g of geos) g.dispose(); black.dispose(); steel.dispose(); } };
  }
  /* a stand microphone in front of a person's mouth in pose g (probe result; low: the floor) */
  function standFor(THREE, scene, g, low) { const m = micMesh(THREE, scene), mouth = [0, 1, 2].map(k => g.pts.head[k] + g.frames.head[1][k] * LIPS[1] + g.frames.head[2][k] * LIPS[2]);
    const C = [mouth[0], mouth[1] - 22, mouth[2] + 30], u = nrm([mouth[0] - C[0], mouth[1] - C[1] + 6, mouth[2] - C[2]]);
    m.build([C[0], 0, C[2] + 8], [C[0], C[1] - low, C[2]], u); m.C = C; m.mouth = mouth; return m; }
  /* a telescopic boom stand, for a musician who sings sitting down: a tripod off to one side and a little behind them, out
     of the way of the instrument and the arms, its pole in two tubes (the thinner drawn out of the thicker, a clutch ring
     where they meet), and the boom from the top of the pole over the shoulder to the microphone in front of the mouth (the
     boom's back end with its counterweight). g: the pose (probe result), low: the floor; o.side: +1 to the player's left
     (−1 the right), o.kind: 'winds' (the microphone off to the side of the mouth, clear of the instrument) or 'chin' (a violin
     or a viola: from the right, a little higher). Chosen to keep clear of the head, the shoulders and the arms: of a few
     places for the base and heights for the pole, the one farthest from them. */
  function boomFor(THREE, scene, g, low, o) {
    o = o || {}; const G = Array.isArray(g) ? g : [g]; g = G[0]; const sd = o.side || 1, toF = q => [q[0], q[1] - low, q[2]];
    const mouth = toF([0, 1, 2].map(k => g.pts.head[k] + g.frames.head[1][k] * LIPS[1] + g.frames.head[2][k] * LIPS[2]));
    const off = o.kind === 'winds' ? [sd * 40, -6, 36] : o.kind === 'chin' ? [sd * 22, 4, 48] : [sd * 6, -12, 50], C = add(mouth, off);   // (the capsule some 10 cm off the lips)
    const NAMES = ['head', 'sternum', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'handL', 'handR', 'kneeL', 'kneeR'];
    const body = G.flatMap(q => NAMES.filter(k => q.pts[k]).map(k => toF(q.pts[k])));   // (g: one pose, or several from the performance: the arms where they go while playing)
    const segD = (a, b, q) => { const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(q, a), ab) / (dot(ab, ab) || 1))); return len(sub(q, add(a, mul(ab, t)))); };
    let best = null;
    for (const bx of [70, 84, 98]) for (const bz of [-58, -40, -22]) for (const up of [42, 56, 70]) {
      const B = [sd * bx, 0, bz], T = [B[0], mouth[1] + up, B[2]];
      let c = 1e9; body.forEach((q, i) => { const r = i % NAMES.length === 0 ? 24 : 10; c = Math.min(c, segD(add(T, mul(nrm(sub(C, T)), 12)), add(C, mul(nrm(sub(C, T)), -14)), q) - r, segD(add(B, [0, 20, 0]), T, q) - 10); });   // (the head is bigger than a joint; the microphone's own end is meant to be near the mouth)
      const score = c - 0.05 * up - 0.04 * (bx - 70);   // (no taller or wider than it needs to be)
      if (!best || score > best.score) best = { B, T, score, clear: c }; }
    const { B, T } = best, H = T[1];
    const root = new THREE.Group(); scene.add(root); root.matrixAutoUpdate = false;
    const black = new THREE.MeshPhongMaterial({ color: 0x1d1d20, shininess: 60 }), steel = new THREE.MeshPhongMaterial({ color: 0xb8bec6, shininess: 90, specular: 0xffffff }), Y = new THREE.Vector3(0, 1, 0), geos = [];
    const put = (gg, m, p) => { geos.push(gg); const x = new THREE.Mesh(gg, m); x.position.set(...p); root.add(x); return x; };
    const cyl = (a, b, r0, r1, m, seg) => { const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), x = put(new THREE.CylinderGeometry(r1, r0, A.distanceTo(Bv) || 0.01, seg || 12), m, [0, 0, 0]); x.position.copy(A).add(Bv).multiplyScalar(0.5); x.quaternion.setFromUnitVectors(Y, Bv.clone().sub(A).normalize()); return x; };
    /* the tripod: one leg pointing away from the player, the other two either side */
    const hub = [B[0], 22, B[2]], away = Math.atan2(B[0], B[2]);
    for (let i = 0; i < 3; i++) { const a = away + i * 2.094, foot = [B[0] + Math.sin(a) * 30, 1.2, B[2] + Math.cos(a) * 30]; cyl(hub, foot, 1.3, 1.3, black, 8); put(new THREE.SphereGeometry(1.8, 8, 6), black, foot); }
    put(new THREE.CylinderGeometry(3.4, 3.4, 7, 12), black, hub);
    /* the pole: the outer tube to the clutch, the inner one drawn out of it to the top */
    const clutch = [B[0], Math.max(60, H * 0.56), B[2]];
    cyl(hub, clutch, 2.3, 2.3, black); put(new THREE.CylinderGeometry(3.6, 3.6, 6, 14), black, clutch); cyl(clutch, T, 1.6, 1.6, steel);
    put(new THREE.BoxGeometry(2, 2, 6), black, [clutch[0], clutch[1], clutch[2] + 4]);   // (the clutch's wing screw)
    /* the boom: from behind the top (its counterweight) through the swivel to the microphone's clip */
    const u = nrm(sub(C, T)), back = add(T, mul(u, -26));
    cyl(back, C, 1.25, 1.25, black, 10); put(new THREE.SphereGeometry(4.2, 14, 10), black, T); cyl(add(T, [-4, 0, 0]), add(T, [4, 0, 0]), 1.4, 1.4, steel, 8);   // (the swivel and its handle)
    cyl(add(back, mul(u, -4)), add(back, mul(u, 6)), 4, 4, steel, 14);   // (the counterweight)
    /* the microphone in its clip, pointing at the mouth */
    const d = nrm(sub(mouth, C)); put(new THREE.BoxGeometry(4.4, 4.4, 6), black, C);
    const mic = new THREE.Group(); root.add(mic); mic.position.set(...add(C, mul(d, 2))); mic.quaternion.setFromUnitVectors(Y, new THREE.Vector3(...d));
    for (const [gg, m, y] of [[new THREE.CylinderGeometry(3.3, 2.4, 18, 12), black, 9], [new THREE.SphereGeometry(5.4, 16, 12), steel, 22]]) { geos.push(gg); const x = new THREE.Mesh(gg, m); x.position.y = y; mic.add(x); }
    const K = global.HouseCharacterThree.METRES_PER_PX, Mw = new THREE.Matrix4();
    function update(at) { if (!at) return; const f = (at.facing || 0) * Math.PI / 180, cy = Math.cos(f), sy = Math.sin(f);
      Mw.set(cy * K, 0, sy * K, at.x, 0, K, 0, at.y || 0, -sy * K, 0, cy * K, at.z, 0, 0, 0, 1); root.matrix.copy(Mw); root.matrixWorldNeedsUpdate = true; }
    return { update, boom: true, B, T, C, mouth, clear: best.clear, dispose() { scene.remove(root); for (const x of geos) x.dispose(); black.dispose(); steel.dispose(); } };
  }
  function headset(THREE, scene) {
    const g = new THREE.Group(), m = new THREE.MeshPhongMaterial({ color: 0x1d1d20, shininess: 40 }), Y = new THREE.Vector3(0, 1, 0), geos = []; scene.add(g);
    const add = (geo, p) => { geos.push(geo); const x = new THREE.Mesh(geo, m); x.position.set(...p); g.add(x); return x; };
    add(new THREE.SphereGeometry(4.6, 12, 8), [-24, -4, 2]);   // (the earpiece, the boom round the cheek, the capsule just off the lips)
    const pts = [[-24, -5, 4], [-23, -16, 22], [-8, -21, 30]].map(p => new THREE.Vector3(...p));
    for (let i = 1; i < pts.length; i++) { const A = pts[i - 1], B = pts[i], b = add(new THREE.CylinderGeometry(1.1, 1.1, A.distanceTo(B), 8), [(A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2]); b.quaternion.setFromUnitVectors(Y, B.clone().sub(A).normalize()); }
    add(new THREE.SphereGeometry(3, 12, 8), [-8, -21, 30]);
    const K = global.HouseCharacterThree.METRES_PER_PX, m4 = new THREE.Matrix4();
    function update(person, g0) { const pl = person.placed; if (!pl) return; const Rh = g0.frames.head, hd = g0.pts.head, W2 = v => [v[0] * pl.cy + v[2] * pl.sy, v[1], -v[0] * pl.sy + v[2] * pl.cy], o = global.HouseCharacterThree.toWorld(pl, hd);
      m4.makeBasis(new THREE.Vector3(...W2(Rh[0])), new THREE.Vector3(...W2(Rh[1])), new THREE.Vector3(...W2(Rh[2]))); g.quaternion.setFromRotationMatrix(m4); g.position.set(...o); g.scale.setScalar(K); }
    return { update, group: g, dispose() { scene.remove(g); for (const x of geos) x.dispose(); m.dispose(); } };
  }
  /* walking about the stage while singing, the microphone in hand (or a headset on): how far and how fast, by mood */
  const VWALK = { energetic: [0.9, 1.7], aggressive: [0.8, 1.5], joyful: [0.6, 1.3], triumphant: [0.5, 1.1], tense: [0.45, 0.9], tender: [0.28, 0.7], wistful: [0.3, 0.8], melancholic: [0.22, 0.55] };
  /* singer: a soloist at a microphone stand (or in a headset), the full prosody: the mouth by voiceAt (from the lyrics if
     the song has them), the head lifting for high notes and trembling with vibrato, the body swaying over planted feet
     and bobbing and nodding on the beat as the mood has it (VPROF), the free hand gesturing phrase by phrase, the money
     notes with big gestures (both arms out wide, the head back, the eyes closed); for intense passages the microphone off
     the stand and in the hand, and walking about the stage (as far and as fast as the mood has it, VWALK), back to the
     stand before it goes back on. o.anchor(): where the singer's place is ({ x, z, facing }, the stage's frame) */
  function singer(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, scene = o.scene, stand = o.stand !== false, B0 = stand ? WIND_STAND : WIND_SIT, md = o.md, song = plan.song, hs = !!o.headset;
    const anchor = () => (o.anchor ? o.anchor() : null) || { x: person.x || 0, z: person.z || 0, facing: person.facing || 0 };
    person.lowPin = null; const gB = crowd.probe(person, { j: Object.assign({}, B0), turn: -90 }).g; person.lowPin = gB.low; const LEG = legLenOf(crowd, person, B0, {});
    const R = rngOf(plan.notes.length * 977 + 13), st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } }, prev: { L: null, R: null } };
    const mic = THREE && scene && !hs ? standFor(THREE, scene, gB, gB.low) : null, C = mic ? mic.C : [0, 0, 40], hset = THREE && scene && hs ? headset(THREE, scene) : null;
    /* the free hand's gestures: one at the start of each phrase (from the mood's list), pumps on loud beats for the lively moods; a money note: both arms out */
    const ges = []; plan.phrases.forEach(P => { const mood = md && md.at ? md.at(P.t0 + 0.1).mood : 'joyful', pf = VPROF[mood] || VPROF.joyful, kind = pf.gest[Math.floor(R() * pf.gest.length)];
      if (kind === 'pump') { for (const n of P.notes) if (n.art === 'accent' || n.v >= plan.accentV - 6) ges.push({ t0: n.t - 0.12, t1: n.t + 0.28, kind: 'pump', both: false }); }
      else ges.push({ t0: P.t0 - 0.2, t1: Math.min(P.t1, P.t0 + 1.6 + R() * 1.4), kind, both: false });
      if (P.money) ges.push({ t0: P.money.t - 0.15, t1: P.money.t + P.money.d + 0.35, kind: 'wide', both: true, money: 1 }); });
    ges.sort((a, b) => a.t0 - b.t0);
    /* the microphone off the stand (or, in a headset, the intense passages) */
    const offs = []; { let on = null; for (const e of plan.mic) { if (e.on) on = e.t; else if (on != null) { offs.push([on, e.t]); on = null; } } if (on != null) offs.push([on, plan.end + 2]); }
    const micOff = t => { for (const w of offs) if (t >= w[0] && t < w[1]) return { off: true, since: t - w[0] }; return { off: false, since: 9 }; };
    /* the walk: in each stretch off the stand, to a new spot at each phrase (metres, the singer's own frame: + forward, + to the left), and back */
    const legs = []; for (const [a, b] of offs) { let pos = [0, 0], tt = a + 0.7; const end = b - 0.35;
      for (const P of plan.phrases) { if (P.t0 < tt || P.t0 > end - 1.5) continue; const mood = md && md.at ? md.at(P.t0).mood : 'joyful', W = VWALK[mood] || VWALK.joyful, sp = W[0], rg = W[1];
        const to = [(R() * 2 - 1) * rg, 0.15 + R() * rg * 0.55], d = Math.hypot(to[0] - pos[0], to[1] - pos[1]); if (d < 0.25) continue;
        const t1 = Math.min(P.t0 + d / sp, end - 1.2); if (t1 <= P.t0 + 0.3) continue; legs.push({ t0: P.t0, t1, a: pos, b: to }); pos = to; tt = t1 + 0.6; }
      if (pos[0] || pos[1]) { const d = Math.hypot(pos[0], pos[1]), t1 = end, t0 = Math.max(tt, t1 - Math.max(0.8, d / 0.7)); legs.push({ t0, t1, a: pos, b: [0, 0] }); } }
    const walkAt = t => { let p = [0, 0], v = 0, dir = 0; for (const L of legs) { if (t < L.t0) break; if (t >= L.t1) { p = L.b; continue; }
        const k = (t - L.t0) / (L.t1 - L.t0), e = smooth(k); p = [lerp(L.a[0], L.b[0], e), lerp(L.a[1], L.b[1], e)]; const dl = Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]);
        v = dl / (L.t1 - L.t0) * 6 * k * (1 - k) * 1.0; dir = Math.atan2(L.b[0] - L.a[0], L.b[1] - L.a[1]); break; } return { p, v, dir }; };
    let dist = 0, lastT = null;
    const K = global.HouseCharacterThree.METRES_PER_PX;
    function at(t) {
      const v = voiceAt(plan, t), mood = md && md.at ? md.at(t).mood : 'joyful', pf = VPROF[mood] || VPROF.joyful, j = Object.assign({}, B0), x3 = {};
      const bt = song ? beatAt(song, t) : { beat: t * 2 }, ph = bt.beat % 1, pulse = Math.exp(-ph / 0.18) * (v.idle ? 0.3 : 1);
      /* walking: where along the way, the legs' stride, the body turned partly toward where it goes, the head to the audience */
      const A = anchor(), wk = stand ? walkAt(t) : { p: [0, 0], v: 0, dir: 0 }, ww = Math.min(1, wk.v / 0.35);
      if (!BAKING) { if (lastT != null && Math.abs(t - lastT) < 0.2) dist += wk.v * (t - lastT); lastT = t; }
      const yaw = ww > 0.02 ? Math.max(-55, Math.min(55, wk.dir * 180 / Math.PI)) * Math.min(1, ww * 1.5) : 0, f = A.facing * Math.PI / 180, cy = Math.cos(f), sy = Math.sin(f);
      person.x = A.x + wk.p[1] * sy + wk.p[0] * cy; person.z = A.z + wk.p[1] * cy - wk.p[0] * sy; person.facing = A.facing + yaw;
      /* the body: the sway, the bob of the knees, the lean (back for a money note) */
      const mon = v.money, swAmt = pf.sway * Math.sin(t * Math.PI * 2 * pf.hz) * (1 - 0.6 * mon) * (1 - ww), shift = sway(x3, swAmt, stand, LEG) || [0, 0, 0];
      if (stand && pf.bob && ww < 0.5) { const d = pf.bob * pulse * (1 - ww * 2), a = Math.acos(Math.max(0.8, 1 - d / LEG)) * 180 / Math.PI; j.hipL += a; j.hipR += a; j.kneeL -= 2 * a; j.kneeR -= 2 * a; j.ankleL += a; j.ankleR += a; }
      if (ww > 0) { const phs = dist / 0.95 * Math.PI * 2, s = Math.sin(phs);   // (the stride: a step each half cycle)
        j.hipL += 24 * s * ww; j.hipR -= 24 * s * ww; j.kneeL -= 38 * Math.max(0, Math.sin(phs - 0.7)) * ww; j.kneeR -= 38 * Math.max(0, -Math.sin(phs - 0.7)) * ww; j.ankleL += 10 * Math.cos(phs) * ww; j.ankleR -= 10 * Math.cos(phs) * ww; }
      j.torso = B0.torso + pf.lean * (1 - mon) + 6 * mon - 2.5 * v.breath - 3 * ww; x3.bodyTilt = 0;
      /* the head: up with the pitch, a nod on the beat, a tremble with vibrato, tilted to the side for the gentle moods; back toward the audience while walking */
      j.neck = B0.neck + pf.lift * (v.h - 0.45) - pf.nod * pulse + 9 * mon; x3.headTilt = pf.tilt * Math.sin(t * 0.7) + 1.2 * v.vib * Math.sin(t * Math.PI * 2 * 5.5); x3.headYaw = -yaw * 0.6;
      { const ex = o.express ? o.express.at(t) : null; if (ex) { j.neck += ex.neck * 0.4; j.torso += ex.torso * 0.5; } }
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, Rh = g0.frames.head, hd = g0.pts.head;
      if (stand) shift[1] = gB.pts.ankleL[1] - Math.min(g0.pts.ankleL[1], g0.pts.ankleR[1]) - (ww ? 0 : 0);   // (the hips down as the knees bend: the lower foot on the floor)
      const mouth = [0, 1, 2].map(k => hd[k] + Rh[1][k] * LIPS[1] + Rh[2][k] * LIPS[2]);
      /* the microphone: off the stand (in the right hand) or on it; reaching for it as it comes off or goes back */
      const mc = hs ? { off: false, since: 9 } : micOff(t), nextE = hs ? null : plan.mic.find(e => e.t > t), toE = nextE ? nextE.t - t : 9, holding = mc.off;
      const reach = hs || ww > 0.1 ? 0 : toE < 0.5 ? 1 - toE / 0.5 : mc.since < 0.4 ? 1 - mc.since / 0.4 : 0;   // (the hand at the stand's clip, taking or leaving it)
      /* the stand's clip, where it is now in the singer's frame (the singer has moved, the stand has not) */
      const Cl = (() => { const fa = A.facing * Math.PI / 180, ca = Math.cos(fa), sa = Math.sin(fa), X = A.x + (C[0] * ca + C[2] * sa) * K, Z = A.z + (-C[0] * sa + C[2] * ca) * K;
        const fp = person.facing * Math.PI / 180, cp = Math.cos(fp), sp = Math.sin(fp), dx = X - person.x, dz = Z - person.z;
        return [(dx * cp - dz * sp) / K - shift[0], C[1] - shift[1], (dx * sp + dz * cp) / K - shift[2]]; })();
      const g = ges.filter(e => t > e.t0 - 0.4 && t < e.t1 + 0.4), gw = e => smooth(Math.min((t - (e.t0 - 0.35)) / 0.35, ((e.t1 + 0.35) - t) / 0.35));
      const held = { left: 'hand_rest', right: holding ? 'hand_closed' : 'hand_rest' }; let micR = null;
      for (const [k, sd] of [['L', 1], ['R', -1]]) {
        const sh = g0.pts['shoulder' + k], ster = g0.pts.sternum, rel = (G) => { const b = G.from === 'st' ? ster : sh; return [b[0] + G.at[0], b[1] + G.at[1], b[2] + G.at[2]]; };
        let G0 = GEST.rest(sd), H = rel(G0), Wd = G0.w, palm = G0.palm, shape = G0.hand;
        if (ww > 0 && !(k === 'R' && holding)) { const sw = Math.sin(dist / 0.95 * Math.PI * 2) * (k === 'L' ? -1 : 1); H = [H[0], H[1] + 6 * ww, H[2] + 16 * sw * ww]; }   // (the arms swinging with the stride)
        if (k === 'R' && holding) {   // (the microphone up to the mouth in a fist, the forearm across from the side, the wrist behind it)
          H = [mouth[0] - 3, mouth[1] - 24, mouth[2] + 13]; Wd = [-0.55, -0.45, -0.7]; palm = [0.85, 0, 0.5]; shape = 'hand_closed'; micR = true; }
        else if (k === 'R' && !hs && v.idle < 1 && !g.some(e => e.both) && ww < 0.1) { H = [Cl[0] - 3, Cl[1] - 6, Cl[2] - 2]; Wd = [-0.4, -0.85, -0.3]; palm = [1, 0, 0]; }   // (singing at the stand: the right hand on the microphone in its clip)
        for (const e of g) { if (k === 'R' && !e.both && !hs) continue; if (k === 'R' && holding) continue; const w = gw(e) * (1 - ww * 0.6); if (w <= 0) continue;
          let G1 = GEST[e.kind](sd); if (e.kind === 'pump') { const up = Math.exp(-Math.abs(t - (e.t0 + 0.12)) / 0.12); G1 = Object.assign({}, G1, { at: [G1.at[0], lerp(-30, 16, up), G1.at[2]] }); }
          const T1 = rel(G1); H = [0, 1, 2].map(c => lerp(H[c], T1[c], w)); Wd = nrm([0, 1, 2].map(c => lerp(Wd[c], G1.w[c], w))); palm = nrm([0, 1, 2].map(c => lerp(palm[c], G1.palm[c], w))); if (w > 0.5) shape = G1.hand; }
        if (k === 'R' && reach > 0) H = [0, 1, 2].map(c => lerp(H[c], Cl[c] - (c === 1 ? 4 : 0), smooth(reach)));
        if (v.vib && k === 'L') H[1] += 1.6 * v.vib * Math.sin(t * Math.PI * 2 * 5.5);   // (the free hand shaking with the vibrato)
        const Wt = [0, 1, 2].map(c => H[c] + nrm(Wd)[c] * 20);
        const sv = solveArm(S, Rc, sh, sd, Wt, H, st.prev[k], nrm(palm), [0.5, -0.8, -0.2]); st.prev[k] = sv;
        j['shoulder' + k] = sv.A; j['elbow' + k] = sv.E; j['wrist' + k] = sv.W; x3['shoulder' + k + 'Swing'] = sv.sw; x3['arm' + k + 'Roll'] = sv.rl; x3['wrist' + k + 'Roll'] = sv.wr;
        j['wrist' + k] = Math.max(-75, Math.min(75, j['wrist' + k]));   // (a wrist bends so far and no further)
        if (k === 'L' && mon > 0) { const w0 = j.wristL; j.wristL = lerp(w0, Math.max(-50, Math.min(50, w0 + 60)), mon); }   // (a money note: the free wrist turned in, the hand flourishing, kept within 50° either way)
        if (k === 'R' && micR) { const F = armFK(S, Rc, sh, sv, sd).hand, aim = [mouth[0] - F[0], mouth[1] + 2 - F[1], mouth[2] + 9 - F[2]]; micR = { F, dir: nrm(aim) }; }   // (the microphone through the fist, its head just off the lips)
        held[k === 'L' ? 'left' : 'right'] = shape; }
      /* the face: the mouth sings; the eyes close for a money note; the brows lift for the high ones */
      const d = person.data;
      setMouth(person, v.mouth, t); if (mon > 0.5) d.eyes = 'closed'; else if (st.closed) d.eyes = 'open'; st.closed = mon > 0.5; if (v.sing && v.h > 0.85) d.eyebrows = 'raised';
      st.now = { L: { art: v.note ? v.note.art : null, notes: v.note ? [{ key: v.note.n, label: nname(v.note.n) + ' ' + (v.note.lyric && v.note.lyric !== '~' ? '“' + v.note.lyric + '”' : v.note.lyric === '~' ? '(held on)' : '“' + ({ ai: 'ah', e: 'eh', o: 'oh', u: 'oo' })[v.note.vowel] + '”') + (v.note.money ? ' ★ money note' : v.vib ? ' (vibrato)' : '') }] : [] },
        R: { art: null, notes: [{ key: 0, label: (hs ? 'headset' : holding ? 'microphone in hand' : 'at the stand') + (ww > 0.1 ? ' · walking' : '') + ' · ' + mood + (v.breath > 0.3 ? ' · breathing in' : '') }] } };
      st.pose = { j, turn: -90, x3, head: 'left', shift, held };
      if (mic) { mic.update({ x: A.x, z: A.z, facing: A.facing, y: 0 }, !holding); mic.inHand(person, micR && micR.F ? micR : null, shift); }
      if (hset && person.placed) hset.update(person, g0);
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, dispose() { if (mic) mic.dispose(); if (hset) hset.dispose(); person.lowPin = null; const A = anchor(); person.x = A.x; person.z = A.z; person.facing = A.facing; }, _st: st };
  }
  /* a choir member: the same notes, more simply: the mouth on the vowels (or the lyrics' shapes), closed after a verse;
     some of the body's and arms' prosody (a sway in the mood's way, nods on the beat, the head up for high notes, the
     hands together, opening out or to the chest as the phrase begins, the same for the whole choir); each at a stand
     microphone of their own */
  function chorister(THREE, crowd, person, plan, o) {
    o = o || {}; const B0 = WIND_STAND, S = person.spec, ph = (o.index || 0) * 1.7, md = o.md, song = plan.song; person.lowPin = null; const gB = crowd.probe(person, { j: Object.assign({}, B0), turn: -90 }).g; person.lowPin = gB.low; const LEG = legLenOf(crowd, person, B0, {});
    const st = { pose: null, prev: { L: null, R: null } }, R = rngOf(plan.notes.length * 31 + 7), dl = (o.index || 0) % 3 * 0.06;
    const mic = THREE && scene0(o) && !o.headset ? standFor(THREE, o.scene, gB, gB.low) : null, hset = THREE && o.scene && o.headset ? headset(THREE, o.scene) : null;
    const KIND = { open: 'open', raise: 'open', reach: 'open', wide: 'open', heart: 'chest', grip: 'chest', pump: 'together', point: 'together' };
    const ges = plan.phrases.map(P => { const mood = md && md.at ? md.at(P.t0 + 0.1).mood : 'joyful', pf = VPROF[mood] || VPROF.joyful; return { t0: P.t0 - 0.2 + dl, t1: Math.min(P.t1, P.t0 + 2.2) + dl, kind: KIND[pf.gest[Math.floor(R() * pf.gest.length)]] || 'together', big: !!P.money }; });
    function at(t) { const v = voiceAt(plan, t), mood = md && md.at ? md.at(t).mood : 'joyful', pf = VPROF[mood] || VPROF.joyful, j = Object.assign({}, B0), x3 = {};
      const bt = song ? beatAt(song, t) : { beat: t * 2 }, pulse = Math.exp(-(bt.beat % 1) / 0.18) * (v.idle ? 0.2 : 1);
      const shift = sway(x3, pf.sway * 0.5 * Math.sin(t * Math.PI * 2 * pf.hz + ph), true, LEG);
      j.neck = B0.neck + pf.lift * 0.6 * (v.h - 0.4) - pf.nod * 0.5 * pulse + 5 * v.money; j.torso = B0.torso + pf.lean * 0.5 + 3 * v.money; x3.headTilt = pf.tilt * 0.4 * Math.sin(t * 0.7 + ph);
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, ster = g0.pts.sternum;
      const e = ges.find(q => t > q.t0 - 0.4 && t < q.t1 + 0.4), w = e ? smooth(Math.min((t - (e.t0 - 0.35)) / 0.35, ((e.t1 + 0.35) - t) / 0.35)) * (e.big ? 1 : 0.7) : 0;
      for (const [k, sd] of [['L', 1], ['R', -1]]) { let H = [ster[0] + sd * 3, ster[1] - 34, ster[2] + 18], Wt0 = [sd * 16, -6, -10], palm = [-sd, 0.2, 0];
        if (e && w > 0) { const T = e.kind === 'open' ? [ster[0] + sd * (e.big ? 34 : 22), ster[1] - (e.big ? 6 : 24), ster[2] + 26] : e.kind === 'chest' ? [ster[0] + sd * 5, ster[1] + 2, ster[2] + 12] : [ster[0] + sd * 3, ster[1] - 22, ster[2] + 22];
          H = [0, 1, 2].map(c => lerp(H[c], T[c], w)); if (e.kind === 'open') palm = [-sd * 0.3, 0.8, 0.4]; if (e.kind === 'chest') palm = [0, 0, -1]; }
        const Wt = [H[0] + Wt0[0], H[1] + Wt0[1], H[2] + Wt0[2]];
        const sv = solveArm(S, Rc, g0.pts['shoulder' + k], sd, Wt, H, st.prev[k], nrm(palm), [0.4, -1, -0.2]); st.prev[k] = sv;
        j['shoulder' + k] = sv.A; j['elbow' + k] = sv.E; j['wrist' + k] = sv.W; x3['shoulder' + k + 'Swing'] = sv.sw; x3['arm' + k + 'Roll'] = sv.rl; x3['wrist' + k + 'Roll'] = sv.wr; }
      setMouth(person, v.sing || v.breath > 0.2 ? v.mouth : v.idle ? 'mbp' : 'rest', t);
      st.pose = { j, turn: -90, x3, head: 'left', shift };
      if (mic) mic.update({ x: person.x || 0, z: person.z || 0, facing: person.facing || 0, y: 0 });
      if (hset && person.placed) hset.update(person, g0);
      return st.pose; }
    person.action = () => st.pose || at(0); at(0);
    return { at, get now() { return { L: { art: null, notes: [] }, R: { art: null, notes: [] } }; }, dispose() { if (mic) mic.dispose(); if (hset) hset.dispose(); person.lowPin = null; } };
  }
  const scene0 = o => !!o.scene;
  function bowMesh(THREE, scene) {
    const g = new THREE.Group(), stick = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0045, 1, 6), new THREE.MeshLambertMaterial({ color: 0x4a2412 }));
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.009, 1, 0.0012), new THREE.MeshLambertMaterial({ color: 0xf1ede0 })), frog = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.045, 0.018), new THREE.MeshLambertMaterial({ color: 0x111111 }));
    stick.position.y = 0.5; hair.position.set(0, 0.5, -0.008); frog.position.set(0, 0.03, -0.006); g.add(stick, hair, frog); scene.add(g);
    const q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), m = new THREE.Matrix4();
    /* frog → tip (world points), and which way is "away from the hair" (the stick's side) */
    function set(F, Tp, side) { const a = new THREE.Vector3(...F), b = new THREE.Vector3(...Tp), dv = b.clone().sub(a), L = dv.length(); dv.normalize();
      let sd = new THREE.Vector3(...side); sd.addScaledVector(dv, -sd.dot(dv)).normalize(); const xv = new THREE.Vector3().crossVectors(dv, sd);
      m.makeBasis(xv, dv, sd); g.quaternion.setFromRotationMatrix(m); g.position.copy(a); g.scale.set(1, L, 1); stick.scale.y = 1; }
    return { set, group: g, dispose() { scene.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } };
  }
  /* each bowed instrument's way of holding: the pose (sitting or standing), the head (turned and tilted), the elbows' ways
     (the solver's preference: out, down, forward), the fingering wrist's place from the finger tip and its palm's way,
     and the bow hand at rest */
  const BOWHOLD = {
    chin: { sit: { torso: -4, neck: -16, hipL: 84, kneeL: -84, ankleL: 90, hipR: 84, kneeR: -80, ankleR: 86 }, stand: { torso: -3, neck: -16, hipL: 0, kneeL: -2, ankleL: 92, hipR: 4, kneeR: -4, ankleR: 90 },
      yaw: 30, tilt: 14, elbowL: [-0.25, -1, 0.35], elbowR: [0.85, -0.45, -0.3] },
    cello: { sit: { torso: -7, neck: -10, hipL: 84, kneeL: -80, ankleL: 86, hipR: 84, kneeR: -80, ankleR: 86 }, x3: { hipLSwing: 17, hipRSwing: -17 },
      yaw: 12, tilt: 4, elbowL: [0.9, -0.3, -0.05], elbowR: [0.6, -0.75, 0.15] },
    doublebass: { stand: { torso: -7, neck: -12, hipL: 0, kneeL: -4, ankleL: 94, hipR: 6, kneeR: -5, ankleR: 89 }, x3: {},
      yaw: 16, tilt: 4, elbowL: [0.85, -0.4, 0.05], elbowR: [0.55, -0.8, 0.15] } };
  function bowist(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, scene = o.scene, ST = plan.strikes, id = plan.inst, BW = global.HouseItems3D.BOWED[id], NS = plan.strings || 4, MID = (NS - 1) / 2;
    const chin = !!BW.chin, H0 = chin ? BOWHOLD.chin : BOWHOLD[id], stand = chin ? !!o.stand : !!BW.standOnly;
    const GB = Object.assign({}, stand ? H0.stand : H0.sit), X0 = Object.assign({}, H0.x3 || {});
    const st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } } }, prev = { L: null, R: null };
    const find = t => { let lo = 0, hi = ST.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ST[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
    let strings = null, bow = null; if (THREE && scene) { strings = stringLines(THREE, scene, NS); bow = bowMesh(THREE, scene); }
    person.lowPin = null; const gB = crowd.probe(person, { j: Object.assign({}, GB), turn: -90, x3: X0 }).g; person.lowPin = gB.low;
    const K = global.HouseCharacterThree.METRES_PER_PX, toW = global.HouseCharacterThree.toWorld, LEG = legLenOf(crowd, person, GB, X0);
    /* a violin or viola goes with the player: drawn here (not as a prop), moved with the chest as it sways and leans
       from where it is in the playing pose; its strings, the fingering hand and the bow go with it */
    const hipB = Math.max(0, Math.round(-gB.low / 8) * 8), inst = chin && THREE && scene ? heldMesh(THREE, scene, id, hipB) : null;
    function at(t) {
      const j = Object.assign({}, GB), x3 = Object.assign({}, X0), i = find(t), cur = ST[i], nxt = ST[i + 1];
      let acc = 0; for (let k = i; k >= 0 && ST[k].t > t - 0.5; k--) if (ST[k].art === 'accent') acc = Math.max(acc, Math.exp(-(t - ST[k].t) / 0.2));
      j.torso = GB.torso - 4 * acc; const shift = sway(x3, 3.2 * Math.sin(t * 1.1), stand && chin, LEG); x3.headYaw = H0.yaw; x3.headTilt = H0.tilt;   // (a double bass stands on its endpin: its player sways from the waist)
      { const ex = o.express ? o.express.at(t) : null; if (ex) { j.neck += ex.neck * (chin ? 0.4 : 1); j.torso += ex.torso; x3.headTilt += ex.headTilt * 0.5; } }
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, low = g0.low, hipH = Math.max(0, Math.round(-low / 8) * 8);
      const Gp0 = global.HouseItems3D.bowed(THREE, id, hipH), dl = chin ? chestDelta(gB, g0) : null;
      const Gp = dl ? Object.assign({}, Gp0, { at: v => { const q = Gp0.at(v), r = dl.p([q[0], q[1] + low, q[2]]); return [r[0], r[1] - low, r[2]]; }, n: dl.v(Gp0.n), ax: dl.v(Gp0.ax), d: dl.v(Gp0.d) }) : Gp0;
      const W = v => { const q = Gp.at(v); return [q[0], q[1] + low, q[2]]; };
      Gp.short = Gp.short || new Array(NS).fill(0);
      let lap = 0;
      if (!cur) lap = nxt ? 1 - smooth((t - (nxt.t - 1.4)) / 1.0) : 1;
      else if (!nxt && t > cur.t + cur.d + 0.8) lap = smooth((t - cur.t - cur.d - 0.8) / 1.0);
      else if (nxt && nxt.t - (cur.t + cur.d) > 3) lap = smooth((t - cur.t - cur.d - 0.8) / 0.8) * (1 - smooth((t - (nxt.t - 1.4)) / 1.0));
      /* ── the fingering hand ── */
      const posOf = s => s ? s.p : 1, sNow = cur || nxt;
      /* crossing to another string takes time: up to a quarter of a second, finishing as the next note starts (the bow
         rolling over in the last moments of the note before) */
      const crossOf = (a, b) => Math.max(0.07, Math.min(0.24, (b.t - a.t) * 0.4) * (0.75 + 0.15 * Math.min(2, Math.abs(b.s - a.s))));
      let fp = posOf(sNow), fs = sNow ? sNow.s : MID, lift = 0, vib = 0;
      if (cur) { const rel = cur.t + cur.d;
        if (!cur.fretted) lift = 2.5; else if (t > rel) lift = 1.5 * smooth((t - rel) / 0.1);
        if (cur.art !== 'staccato' && cur.d > 0.3 && t > cur.t + 0.15 && t < rel) vib = 0.9 * Math.sin((t - cur.t) * 2 * Math.PI * 5.5) * smooth((t - cur.t - 0.15) / 0.2);
        if (nxt) { const sh = Math.min(0.12, Math.max(0.04, (nxt.t - rel) * 0.8)), k = smooth((t - (nxt.t - sh)) / sh); if (k > 0) fp = posOf(cur) + (posOf(nxt) - posOf(cur)) * k;
          const sx = crossOf(cur, nxt), ks = smooth((t - (nxt.t - sx)) / sx); if (ks > 0) fs = cur.s + (nxt.s - cur.s) * ks; } }
      { const fNote = cur && cur.fretted && t < cur.t + cur.d ? cur.f : fp + 1, yF = Gp.fret(Math.max(0.5, fNote)) + vib, x = Gp.string(fs, yF), z = Gp.stringZ(fs, yF) + 1 + lift;
        const n = Gp.n, ax = Gp.ax, Ht = W([x, yF, z]);
        const Wt = chin ? W([x - 10, yF - 6, z - 15]) : W([x + 17, yF - 4, z + 9]);   // (a violin: the wrist under the neck, on the G side; a cello or a bass: in front, to the left of the neck)
        const palm = chin ? nrm([ax[0] * 0.7 + n[0] * 0.5, ax[1] * 0.7 + n[1] * 0.5, ax[2] * 0.7 + n[2] * 0.5]) : nrm([-n[0], -n[1], -n[2]]);
        const v = solveArm(S, Rc, g0.pts.shoulderL, 1, Wt, Ht, prev.L, palm, H0.elbowL); prev.L = v;
        j.shoulderL = v.A; j.elbowL = v.E; j.wristL = v.W; x3.shoulderLSwing = v.sw; x3.armLRoll = v.rl; x3.wristLRoll = v.wr; }
      /* ── the bow: where on it the string is (0 the frog … 1 the tip; a long note's strokes, segs, may change direction in
         the middle of it), which string, and how far off the string ── */
      let sb = cur ? cur.s0 : nxt ? nxt.s0 : 0.4, si = sNow ? sNow.s : MID, off = 2.5;
      if (cur && !cur.pizz) { const segs = cur.segs, sg = segs.find(q => t < q.t1) || segs[segs.length - 1], dt = t - sg.t0, dur = cur.art === 'staccato' ? Math.min(sg.t1 - sg.t0, 0.12) : sg.t1 - sg.t0;
        if (t < cur.t + cur.d && dt < dur) { const k = Math.max(0, dt / dur), e = cur.art === 'accent' && sg === segs[0] ? 1 - Math.pow(1 - k, 2.2) : cur.art === 'staccato' ? smooth(k) : k; sb = lerp(sg.s0, sg.s1, e); off = cur.art === 'accent' && sg === segs[0] ? -0.4 * (1 - k) : 0; }
        else if (t < cur.t + cur.d) { sb = sg.s1; off = 0; }
        else { sb = cur.s1; off = cur.art === 'staccato' ? 0 : 1.2 * smooth((t - cur.t - cur.d) / 0.1); } }
      if (cur && nxt && !nxt.pizz) { const prep = Math.min(0.12, Math.max(0.04, (nxt.t - (cur.t + cur.d)) * 0.7 + 0.04)), k = smooth((t - (nxt.t - prep)) / prep);
        const sx = crossOf(cur, nxt), ks = smooth((t - (nxt.t - sx)) / sx); if (ks > 0) si = cur.s + (nxt.s - cur.s) * ks;
        if (k > 0) { if (cur.pizz || Math.abs(nxt.s0 - sb) > 0.04) { sb = lerp(sb, nxt.s0, k); off = Math.max(off, 4 * Math.sin(Math.PI * k)); } else off *= 1 - k; } }
      else if (cur && nxt) { const sx = crossOf(cur, nxt), k = smooth((t - (nxt.t - sx)) / sx); if (k > 0) si = cur.s + (nxt.s - cur.s) * k; }
      /* pizzicato: how far over to plucking (0 bowing … 1 plucking, the bow held up out of the way), moving over between them */
      const pzOf = s => s && s.pizz ? 1 : 0; let mode = pzOf(cur || nxt);
      if (cur && nxt && pzOf(cur) !== pzOf(nxt)) { const endC = cur.t + (cur.pizz ? 0.12 : cur.d), T0 = Math.max(endC, nxt.t - 0.35), k = smooth((t - T0) / Math.max(0.05, nxt.t - 0.04 - T0)); mode = lerp(pzOf(cur), pzOf(nxt), k); }
      const yc = Gp.contact, th = (si - MID) * (chin ? 0.06 : 0.08), n = Gp.n, ax = Gp.ax, hs = Gp.hand, sic = Math.max(0, Math.min(NS - 1, si));
      const hd = [0, 1, 2].map(c => hs * (ax[c] * Math.cos(th) - n[c] * Math.sin(th))), nth = [0, 1, 2].map(c => n[c] * Math.cos(th) + ax[c] * Math.sin(th));   // (the bow's way from tip to frog, along the hand's side; out from the arch)
      const C = W([Gp.string(sic, yc), yc, Gp.stringZ(sic, yc)]), L = Gp.bowL, sp = Math.max(0, Math.min(1, sb)) * L;   // (how far the frog is from the string)
      const Fa = [0, 1, 2].map(c => C[c] + nth[c] * (1.2 + off) + hd[c] * sp);   // where the frog (the hand) goes, bowing
      let Ht = Fa.slice(), Wt = [0, 1, 2].map(c => Fa[c] + hd[c] * 13 + nth[c] * 15), palmR = nrm(nth.map(c => -c));   // (the wrist 20 px from the hand point, as the rig's hand is long)
      if (mode > 0) {   /* plucking: a finger over the string at the end of the fingerboard; on the note it pulls across the string and off */
        const yp = Gp.bridge + Gp.scale * 0.25, P0 = W([Gp.string(sic, yp), yp, Gp.stringZ(sic, yp) + 0.6]); let side = -1.2, lift = 3;
        const pc = cur && cur.pizz ? cur : null, pn = nxt && nxt.pizz ? nxt : null;
        if (pn && t > pn.t - 0.12) { side = -1.2; lift = lerp(3, 0, smooth((t - (pn.t - 0.12)) / 0.1)); }
        else if (pc && t < pc.t + 0.25) { const k = smooth((t - pc.t) / 0.06); side = lerp(-1.2, 2.6, k); lift = lerp(0, 4, smooth((t - pc.t - 0.02) / 0.1)); }
        const Hp = [0, 1, 2].map(c => P0[c] + ax[c] * hs * side + nth[c] * lift), Wp = [0, 1, 2].map(c => Hp[c] + nth[c] * 12 + hd[c] * 15);
        Ht = Ht.map((v, c) => lerp(v, Hp[c], mode)); Wt = Wt.map((v, c) => lerp(v, Wp[c], mode)); palmR = nrm(palmR.map((v, c) => lerp(v, -nth[c] * 0.4 - hd[c] * 0.6, mode))); }
      if (lap > 0) { const R = chin ? [-22, 6, 34] : [-26, 6, 52], RW = chin ? [-24, 18, 22] : [-28, 18, 38]; Ht = Ht.map((v, k) => lerp(v, R[k], smooth(lap))); Wt = Wt.map((v, k) => lerp(v, RW[k], smooth(lap))); }
      const v = solveArm(S, Rc, g0.pts.shoulderR, -1, Wt, Ht, prev.R, palmR, H0.elbowR); prev.R = v;
      j.shoulderR = v.A; j.elbowR = v.E; j.wristR = v.W; x3.shoulderRSwing = v.sw; x3.armRRoll = v.rl; x3.wristRRoll = v.wr;
      /* the bow stays in the hand: its frog where the hand really is (the arm as solved), pointing across the strings, held
         up out of the way while plucking, down by the knee at rest */
      const F = armFK(S, Rc, g0.pts.shoulderR, v, -1).hand, tuck = chin ? nrm([0.5, 0.82, 0.1]) : nrm([-0.55, 0.75, -0.25]), rest = nrm([0.25, -0.35, 1]);
      /* bowing, the hair goes through the point on the string it plays (from the hand as it really is), so the far end
         never dips into the instrument */
      const Ca = [0, 1, 2].map(c => C[c] + nth[c] * (1.2 + Math.max(0, off))), toC = Ca.map((x, c) => x - F[c]), dC = Math.hypot(...toC), wC = smooth((dC - 12) / 25);
      const bw0 = wC > 0 ? nrm([0, 1, 2].map(c => lerp(-hd[c], toC[c] / dC, wC))) : hd.map(x => -x);
      let bd = nrm([0, 1, 2].map(c => lerp(bw0[c], tuck[c], mode))); if (lap > 0.02) bd = nrm(bd.map((x, c) => lerp(x, rest[c], smooth(lap))));
      const Tip = [0, 1, 2].map(c => F[c] + bd[c] * L);
      st.now = { L: { art: lap > 0.5 || !cur ? null : cur.pizz ? 'pizz' : cur.art, notes: cur && cur.fretted && t < cur.t + cur.d ? cur.notes.filter(n => n.f > 0) : [] },
                 R: { art: lap > 0.5 || !cur ? null : cur.pizz ? 'pizz' : cur.art, notes: cur && t < cur.t + (cur.pizz ? 0.3 : cur.d) ? cur.notes : [] } };
      st.pose = { j, turn: -90, x3, head: 'left', shift };
      if (strings) strings.update(person, plan, t, Gp);
      if (inst) inst.update(person, dl, low);
      if (bow && person.placed) { const pl = person.placed, wF = toW(pl, F), wT = toW(pl, Tip), wS = toW(pl, [F[0] + nth[0] * 10, F[1] + nth[1] * 10, F[2] + nth[2] * 10]); bow.set(wF, wT, [wS[0] - wF[0], wS[1] - wF[1], wS[2] - wF[2]]); }
      st.F = F; st.Fa = Fa; st.Ht = Ht; st.Tip = Tip; st.mode = mode; st.Ca = Ca; st.Gp = Gp; st.low = low; st.si = si; st.lap = lap; st.cur = cur; st.nxt = nxt;
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, dispose() { if (strings) strings.dispose(); if (bow) bow.dispose(); if (inst) inst.dispose(); person.lowPin = null; }, _st: st };
  }

  /* the six strings drawn over the guitar's own, lit while they sound and shaking a little */
  function stringLines(THREE, scene, NSTR) {   // (update(…, left): mirrored, for a left-handed player)
    NSTR = NSTR || 6; const geo = new THREE.BufferGeometry(), pos = new Float32Array(NSTR * 2 * 3 * 4), col = new Float32Array(pos.length);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }), lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; scene.add(lines);
    const toW = global.HouseCharacterThree.toWorld, base = new THREE.Color('#d8d2c0'), hot = { legato: new THREE.Color('#47c98a'), staccato: new THREE.Color('#ffc233'), accent: new THREE.Color('#ff5a4a') };
    function update(person, plan, t, Gp, left) {
      const pl = person.placed; if (!pl) return; const low = pl.g.low;
      const on = new Array(NSTR).fill(null);
      for (let k = plan.strikes.length - 1; k >= 0; k--) { const s = plan.strikes[k]; if (s.t > t) continue; if (s.t + s.d + 2 < t) break;
        for (const n of s.notes) if (n.s != null && !on[n.s] && t >= n.t + (n.off || 0) && t < n.t + n.d) on[n.s] = [n, t - n.t - (n.off || 0)]; }
      let o = 0;
      for (let s = 0; s < NSTR; s++) {
        const hit = on[s], yN = hit && hit[0].f > 0 ? Gp.fret(hit[0].f) + 2 : Gp.fret(Gp.short[s] || 0), amp = hit ? 0.5 * Math.exp(-hit[1] * 3) : 0, NS = 4;
        for (let q = 0; q < NS; q++) for (const e of [q, q + 1]) { const u = e / NS, y = yN + (Gp.bridge - yN) * u, w = amp * Math.sin(Math.PI * u) * Math.sin(t * 90 + s);
          const p = Gp.at([Gp.string(s, y) + w, y, Gp.stringZ(s, y) + 0.25]), wp = toW(pl, [left ? -p[0] : p[0], p[1] + low, p[2]]);
          pos[o] = wp[0]; pos[o + 1] = wp[1]; pos[o + 2] = wp[2]; const c = hit ? hot[hit[0].art] : base; col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b; o += 3; }
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    }
    return { update, dispose() { scene.remove(lines); geo.dispose(); mat.dispose(); } };
  }

  /* ══ the music's mood, and the musician's face ══
     mood(song, plan) works out how the music feels, over the whole piece and section by section, from
       the key and its mode (Krumhansl–Kessler key profiles over every note's pitch class, weighted by length and loudness;
         a key signature in the file wins when it fits about as well), how clearly it is in that key, and how many notes
         fall outside it;
       the tempo (the file's tempo map) and how busy it is (notes struck a second, all the tracks);
       the loudness (the velocities), the register, the clashes (chords with a minor second, a major seventh or a tritone);
       the instruments (General MIDI programs: drums, distorted guitars and saw leads; strings, pads and choirs; brass;
         organs; woodwinds) and the musician's own articulation (staccato and accent shares).
     These give a valence (sad −1 … happy +1), an arousal (calm −1 … excited +1) and a tension (0 … 1); each mood
     (MOODS) has its place in that space, and the nearest ones win. Sections: 6-second windows a second apart, blended
     with the whole piece's character and smoothed, the mood switching only when another is clearly ahead.
     → { key: { tonic (0 = C), minor, name, clarity }, bpm, density, loud, instruments: [names], drums, V, A, T,
         mood (the whole piece's id), weights: { id: share }, sections: [{ t0, t1, mood, V, A, T, weights }], at(t) } */
  const MOODS = {
    joyful:     { label: 'joyful',     emoji: '😊', words: 'happy, bright, cheerful', V: 0.65, A: 0.3,  T: 0.1 },
    energetic:  { label: 'energetic',  emoji: '⚡', words: 'lively, excited, driving', V: 0.35, A: 0.85, T: 0.3 },
    triumphant: { label: 'triumphant', emoji: '🏆', words: 'proud, grand, majestic', V: 0.55, A: 0.5,  T: 0.35 },
    tender:     { label: 'tender',     emoji: '🌸', words: 'calm, gentle, loving', V: 0.45, A: -0.55, T: 0.05 },
    wistful:    { label: 'wistful',    emoji: '🌙', words: 'dreamy, nostalgic, thoughtful', V: 0.0, A: -0.35, T: 0.25 },
    melancholic:{ label: 'sad',        emoji: '😢', words: 'sad, melancholic, sorrowful', V: -0.6, A: -0.45, T: 0.25 },
    tense:      { label: 'tense',      emoji: '😰', words: 'anxious, nervous, uneasy', V: -0.4, A: 0.35, T: 0.65 },
    aggressive: { label: 'aggressive', emoji: '😠', words: 'angry, fierce, violent', V: -0.35, A: 0.85, T: 0.9 }
  };
  const PCN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const KK = { major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17] };
  const GMFAM = ['piano', 'chromatic percussion', 'organ', 'guitar', 'bass', 'strings', 'ensemble', 'brass', 'reed', 'pipe', 'synth lead', 'synth pad', 'synth effects', 'ethnic', 'percussive', 'sound effects'];
  function corr(a, b) { const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n; let sab = 0, sa = 0, sb = 0;
    for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; sa += x * x; sb += y * y; } return sa && sb ? sab / Math.sqrt(sa * sb) : 0; }
  function keyOf(hist, sig) {
    let best = null; const all = [];
    for (const minor of [false, true]) for (let k = 0; k < 12; k++) { const prof = KK[minor ? 'minor' : 'major'], r = corr(hist, prof.map((_, i) => prof[(i - k + 12) % 12])); all.push({ tonic: k, minor, r }); if (!best || r > best.r) best = Object.assign({}, all[all.length - 1]); }
    if (sig) { const tonic = sig.minor ? ((sig.sf * 7) % 12 + 12 + 9) % 12 : ((sig.sf * 7) % 12 + 12) % 12, s = all.find(x => x.tonic === tonic && x.minor === sig.minor); if (s && s.r > best.r - 0.12) best = Object.assign({}, s, { fromSig: true }); }
    const second = all.filter(x => !(x.tonic === best.tonic && x.minor === best.minor)).sort((a, b) => b.r - a.r)[0];
    best.clarity = Math.max(0, Math.min(1, (best.r - 0.3) / 0.5)) * Math.min(1, 0.4 + (best.r - second.r) * 6);
    best.name = PCN[best.tonic] + (best.minor ? ' minor' : ' major'); return best; }
  const tanh = Math.tanh, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function mood(song, plan) {
    const tonal = song.notes.filter(n => n.ch !== 9 && !(song.tracks[n.tr] || {}).drums), drums = song.notes.filter(n => n.ch === 9 || (song.tracks[n.tr] || {}).drums);
    const dur = Math.max(1, song.duration);
    /* the instruments: each track's program family, by how many notes it has */
    const fam = new Map(); let distort = 0, soft = 0, brass = 0, organ = 0; const progs = new Map();
    for (const n of tonal) { const p = n.prog || 0; progs.set(p, (progs.get(p) || 0) + 1); }
    for (const [p, c] of progs) { const f = GMFAM[p >> 3], w = c / tonal.length; fam.set(f, (fam.get(f) || 0) + w);
      if (p === 29 || p === 30 || p === 81 || p === 82 || p === 84 || p === 87) distort += w;
      if ((p >= 40 && p <= 54) || (p >= 88 && p <= 95) || (p >= 8 && p <= 11) || (p >= 68 && p <= 79)) soft += w;
      if (p >= 56 && p <= 63) brass += w; if (p >= 16 && p <= 20) organ += w; }
    const instruments = [...fam].sort((a, b) => b[1] - a[1]).filter(e => e[1] > 0.04).map(e => e[0]); if (drums.length) instruments.push('drums');
    const sigAt = t => { let s = null; for (const k of song.keySigs || []) if (k.t <= t + 0.01) s = k; return s; };
    const bpmAt = t => { let b = song.tempos[0].bpm; for (const e of song.tempos) if (e.t <= t) b = e.bpm; return b; };
    const mine = plan ? plan.notes : tonal, counts = plan ? plan.counts : null;
    /* the features of the notes between t0 and t1 */
    function feats(t0, t1) {
      const hist = new Array(12).fill(0); let nv = 0, sv = 0, sp = 0, on = 0, last = -1, clash = 0, chords = 0, g = [];
      const flush = () => { if (g.length >= 2) { chords++; const pc = [...new Set(g.map(n => n % 12))]; let c = 0; for (const a of pc) for (const b of pc) { const d = (b - a + 12) % 12; if (d === 1 || d === 6) c = 1; } clash += c; } g = []; };
      for (const n of tonal) { if (n.t < t0) continue; if (n.t >= t1) break; const w = Math.min(2, n.d) * (0.3 + n.v / 127); hist[n.n % 12] += w; nv++; sv += n.v; sp += n.n;
        if (n.t - last > 0.035) { on++; flush(); } g.push(n.n); last = n.t; }
      flush(); let dn = 0; for (const n of drums) { if (n.t >= t0 && n.t < t1) dn++; }
      const span = Math.max(0.5, t1 - t0), any = nv > 0;
      return { hist, any, loud: any ? sv / nv : 64, pitch: any ? sp / nv : 60, density: on / span, drums: dn / span, clash: chords ? clash / chords : 0, bpm: bpmAt((t0 + t1) / 2) };
    }
    const glob = feats(0, dur + 1), key = keyOf(glob.hist, sigAt(0));
    const inKey = hist => { const prof = KK[key.minor ? 'minor' : 'major'], tot = hist.reduce((s, x) => s + x, 0) || 1; let out = 0; for (let i = 0; i < 12; i++) if (prof[(i - key.tonic + 12) % 12] < 3) out += hist[i]; return out / tot; };
    let bpm = 0; { let s = 0; for (let i = 0; i < song.tempos.length; i++) { const a = song.tempos[i], b = song.tempos[i + 1], d = Math.max(0, Math.min(dur, b ? b.t : dur) - a.t); bpm += a.bpm * d; s += d; } bpm = s ? bpm / s : song.tempos[0].bpm; }
    const staccato = counts ? counts.staccato / Math.max(1, counts.legato + counts.staccato + counts.accent) : 0, accent = counts ? counts.accent / Math.max(1, counts.legato + counts.staccato + counts.accent) : 0;
    /* valence, arousal, tension from the features (mode: +1 major … −1 minor, weighed by how clear the key is) */
    function vat(f, k) {
      const mode = (k.minor ? -1 : 1) * (0.35 + 0.65 * k.clarity), chrom = f.any ? inKey(f.hist) : 0;
      const A = clamp(0.5 * tanh((f.bpm - 100) / 35) + 0.4 * tanh((f.density - 3) / 2.5) + 0.35 * (f.loud - 72) / 35 + 0.3 * tanh(f.drums / 3) + 0.35 * staccato + 0.4 * accent + 0.3 * distort + 0.3 * brass - 0.25 * soft, -1, 1);
      const V = clamp(0.6 * mode + 0.15 * tanh((f.bpm - 95) / 40) + 0.12 * (f.pitch - 62) / 18 - 0.45 * f.clash - 0.5 * chrom - 0.3 * distort + 0.15 * brass, -1, 1);
      const T = clamp(0.8 * f.clash + 0.8 * chrom + 0.6 * distort + 0.3 * accent + 0.25 * Math.max(0, -V) * Math.max(0, A) + 0.15 * tanh(f.drums / 4) + 0.3 * brass + 0.15 * organ, 0, 1);
      return { V, A, T };
    }
    function weigh(p) { const w = {}; let s = 0;
      for (const id in MOODS) { const m = MOODS[id], d2 = (p.V - m.V) ** 2 + (p.A - m.A) ** 2 + 1.4 * (p.T - m.T) ** 2; let x = Math.exp(-d2 / 0.12);
        if (id === 'triumphant') x *= 1 + 3 * (brass + organ * 0.6); if (id === 'tender' || id === 'wistful') x *= 1 + soft; if (id === 'aggressive') x *= 1 + 2 * distort;
        w[id] = x; s += x; }
      for (const id in w) w[id] /= s || 1; return w; }
    const top = w => Object.keys(w).reduce((a, b) => w[a] >= w[b] ? a : b);
    const G = vat(glob, key), gw = weigh(G);
    /* the sections */
    const raw = []; for (let t = 0; t < dur; t += 1) { const f = feats(Math.max(0, t - 3), t + 3); if (!f.any) { raw.push(null); continue; }
      const lk = keyOf(f.hist, sigAt(t)), k2 = lk.clarity > 0.35 ? lk : key, p = vat(f, k2); raw.push({ V: 0.6 * p.V + 0.4 * G.V, A: 0.65 * p.A + 0.35 * G.A, T: 0.6 * p.T + 0.4 * G.T }); }
    const sm = raw.map((_, i) => { let V = 0, A = 0, T = 0, c = 0; for (let d = -2; d <= 2; d++) { const r = raw[i + d]; if (!r) continue; const w = 3 - Math.abs(d); V += r.V * w; A += r.A * w; T += r.T * w; c += w; } return c ? { V: V / c, A: A / c, T: T / c } : Object.assign({}, G); });
    const sections = []; let cur = null;
    sm.forEach((p, i) => { const w = weigh(p); let m = top(w); if (cur && m !== cur.mood && w[m] < w[cur.mood] + 0.1) m = cur.mood;
      if (!cur || m !== cur.mood) { cur = { t0: i, t1: i + 1, mood: m, V: p.V, A: p.A, T: p.T, weights: w, n: 1 }; sections.push(cur); }
      else { cur.t1 = i + 1; cur.n++; cur.V += (p.V - cur.V) / cur.n; cur.A += (p.A - cur.A) / cur.n; cur.T += (p.T - cur.T) / cur.n; } });
    /* sections under 4 s join the one before */
    for (let i = 1; i < sections.length; i++) if (sections[i].t1 - sections[i].t0 < 4) { sections[i - 1].t1 = sections[i].t1; sections.splice(i, 1); i--; }
    for (let i = 1; i < sections.length; i++) if (sections[i].mood === sections[i - 1].mood) { sections[i - 1].t1 = sections[i].t1; sections.splice(i, 1); i--; }
    if (!sections.length) sections.push({ t0: 0, t1: dur, mood: top(gw), V: G.V, A: G.A, T: G.T, weights: gw });
    sections[sections.length - 1].t1 = Math.max(sections[sections.length - 1].t1, dur + 2);
    const at = t => sections.find(s => t < s.t1) || sections[sections.length - 1];
    return { key, bpm, density: glob.density, loud: glob.loud, instruments, drums: drums.length > 0, distort, V: G.V, A: G.A, T: G.T, mood: top(gw), weights: gw, sections, at, MOODS };
  }

  /* ── the face: the mood's expression, played as the music is ──
     FACES[mood]: brows, eyes (the eyes' shape: with the mood, or closed (calm moods) through a long legato phrase; the
     3D head blinks by itself: house-character-three.js), and a mouth for each articulation; accents push
     the face further for a moment (accentBrows, accentMouth); a breath (mouth 'o') just before a phrase after a rest; 3 s after
     the playing stops (and before it starts) the face goes back to neutral (neutral brows, open eyes, the mouth at rest).
     Head (degrees): drop (down +), beat (a nod on each beat, × arousal), bang (heavy downbeat nods), sway (slow side to side). */
  const FACES = {
    joyful:     { brows: 'raised', eyes: 'open', calmEyes: 'happy', legato: 'smile', staccato: 'e', accent: 'grin', accentBrows: 'raised', drop: -2, beat: 2.5, sway: 1.5 },
    energetic:  { brows: 'raised', eyes: 'wide', legato: 'smile', staccato: 'e', accent: 'ai', accentBrows: 'raised', drop: 0, beat: 4, sway: 0.5 },
    triumphant: { brows: 'raised', eyes: 'open', legato: 'smile', staccato: 'mbp', accent: 'grin', accentBrows: 'raised', drop: -5, beat: 2, downbeat: 4, sway: 0.5 },
    tender:     { brows: 'neutral', eyes: 'open', calmEyes: 'closed', legato: 'rest', staccato: 'u', accent: 'o', accentBrows: 'raised', drop: 3, beat: 0.6, sway: 3 },
    wistful:    { brows: 'sad', eyes: 'narrow', calmEyes: 'closed', legato: 'rest', staccato: 'u', accent: 'o', accentBrows: 'raised', drop: 4, beat: 0.5, sway: 2.5 },
    melancholic:{ brows: 'sad', eyes: 'sad', calmEyes: 'closed', legato: 'frown', staccato: 'mbp', accent: 'wavy', accentBrows: 'sad', drop: 8, beat: 0.4, sway: 2 },
    tense:      { brows: 'flat', eyes: 'narrow', legato: 'mbp', staccato: 'wavy', accent: 'cdg', accentBrows: 'sad', drop: 2, beat: 1.5, sway: 0 },   // (uneasy: lips pressed, a wavering mouth, teeth together on an accent)
    aggressive: { brows: 'angry', eyes: 'angry', legato: 'sneer', staccato: 'gritted', accent: 'ai', accentBrows: 'angry', drop: 3, beat: 3, bang: 7, sway: 0 }
  };
  /* the beat at time t, from the tempo map (and the time signature): { beat (counting from 0, fractional), bar beat (0 the downbeat) } */
  function beatAt(song, t) { let b = 0; const T = song.tempos;
    for (let i = 0; i < T.length; i++) { const a = T[i], e = T[i + 1], to = e ? Math.min(e.t, t) : t; if (a.t >= t) break; if (to > a.t) b += (to - a.t) * a.bpm / 60; }   // (a tempo change at the same moment as the one before: that one lasts no time)
    const num = (song.timeSigs && song.timeSigs[0] && song.timeSigs[0].num) || 4; return { beat: b, inBar: b % num, num }; }
  /* expressor(person, plan, md, song, o): call at(t) each frame (after the musician's own at(t)): it sets the face
     (person.data eyebrows, eyes, mouth) and returns what to add to the head and body { neck, headTilt, headYaw, torso };
     o.mood: one of MOODS to use instead of the music's; o.off: leave the face as it is */
  function expressor(person, plan, md, song, o) {
    o = o || {}; const d = person.data, own = { eyebrows: d.eyebrows, eyes: d.eyes, mouth: d.mouth };
    const strikes = (Array.isArray(plan.strikes) ? plan.strikes.slice() : [...plan.strikes.L, ...plan.strikes.R]).concat((plan.feet || []).map(n => ({ t: n.t, d: n.d, art: n.art, v: n.v }))).sort((a, b) => a.t - b.t);
    const find = t => { let lo = 0, hi = strikes.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (strikes[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
    const st = { face: null, faceT: -9, eyes: d.eyes, eyesT: -9, mood: null, art: null, lastT: -99, lastMood: null };
    function want(t) {
      const sec = md.at(t), id = o.mood && FACES[o.mood] ? o.mood : sec.mood, F = FACES[id], i = find(t), cur = strikes[i], nxt = strikes[i + 1];
      let brows = F.brows, mouth = F.legato, art = 'legato', eyes = F.eyes;
      /* the articulation round now: an accent pushes the face for 0.35 s; staccato while the notes are short and detached */
      let acc = 0; for (let k = i; k >= 0 && strikes[k].t > t - 0.45; k--) if (strikes[k].art === 'accent') acc = 1;
      let sta = 0; for (let k = i; k >= 0 && strikes[k].t > t - 0.5; k--) if (strikes[k].art === 'staccato') sta++;
      if (acc) { brows = F.accentBrows; mouth = F.accent; art = 'accent'; }
      else if (sta >= 1 && cur && t < cur.t + 0.4) { mouth = F.staccato; art = 'staccato'; }
      /* resting: the mouth at rest; a breath before the next phrase */
      const idle = !cur || (t > cur.t + cur.d + 0.6 && (!nxt || nxt.t - t > 0.5));
      if (idle) { mouth = id === 'aggressive' ? 'mbp' : 'rest'; art = null; }
      if (nxt && (!cur || nxt.t - (cur.t + cur.d) > 1.2) && nxt.t - t < 0.35 && nxt.t > t) { mouth = 'o'; brows = F.accentBrows === 'angry' ? brows : 'raised'; }
      /* a long legato phrase in a calm mood: the eyes close (from 1.5 s in) */
      /* not playing for a while (3 s after the last note ends, and not about to play): back to a neutral face, as before
         the music starts */
      let lastEnd = -1e9; for (let k = i; k >= 0 && k > i - 12; k--) lastEnd = Math.max(lastEnd, strikes[k].t + strikes[k].d);
      const idle2 = t - lastEnd, soon = nxt ? nxt.t - t : 1e9, rest = Math.min(smooth((idle2 - 3) / 1.5), smooth((soon - 0.6) / 0.6));
      if (rest > 0.5 || (!cur && soon > 0.6)) return { id, brows: 'neutral', eyes: 'open', mouth: 'rest', art: null, rest: 1 };
      if (F.calmEyes && art === 'legato') { let k = i, from = cur ? cur.t : t; while (k > 0 && strikes[k - 1].art !== 'staccato' && strikes[k - 1].art !== 'accent' && strikes[k].t - (strikes[k - 1].t + strikes[k - 1].d) < 0.5) { k--; from = strikes[k].t; }
        let to = t; for (let q = i + 1; q < strikes.length && strikes[q].art === 'legato' && strikes[q].t - to < 0.5; q++) to = strikes[q].t + strikes[q].d;
        if (t - from > 1.5 && to - t > 1.2) eyes = F.calmEyes; }
      return { id, brows, eyes, mouth, art, rest: Math.max(0, rest) };
    }
    function at(t) {
      const w = want(t); st.mood = w.id; st.art = w.art; st.rest = !!(w.rest >= 1);
      if (!o.off && !BAKING) {   // (at most a new face every 0.14 s and new eyes every 2.5 s, of real time; at once when the mood changes or on a jump)
        const real = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000, jump = Math.abs(t - st.lastT) > 0.5 || w.id !== st.lastMood;
        st.lastT = t; st.lastMood = w.id;
        if (w.eyes !== st.eyes && (jump || real - st.eyesT > 0.3)) { st.eyes = w.eyes; st.eyesT = real; }   // (the eyes are only markings now: house-head-3d.js)
        const face = w.brows + '|' + w.mouth;
        if (face !== st.face && (jump || real - st.faceT > 0.14)) { st.face = face; st.faceT = real; d.eyebrows = w.brows; d.mouth = w.mouth; }
        d.eyes = st.eyes;
      }
      /* the head with the music: lowered or raised with the mood, nodding on the beats as much as it is lively, a heavy
         nod on the downbeat when aggressive or triumphant, a slow sway when calm */
      const F = FACES[w.id], sec = md.at(t), B = beatAt(song, t), ph = B.beat % 1, A = Math.max(0, (sec.A + 1) / 2);
      const playing = w.art != null, nod = playing ? F.beat * A * Math.exp(-ph * 5) + (F.bang && B.inBar < 1 ? F.bang * A * Math.exp(-ph * 4) : 0) + (F.downbeat && B.inBar < 1 ? F.downbeat * Math.exp(-ph * 4) : 0) : 0;
      /* a foot tapping the beat when the music is lively (tap: 0 … 1, the toes up between the beats, down on them) */
      const tap = playing && A > 0.6 ? Math.sin(Math.PI * ph) ** 2 * Math.min(1, (A - 0.6) * 4) : 0;
      const k = 1 - (w.rest || 0);   // (resting: the head comes back up and still)
      return { neck: -(F.drop + nod) * k, headTilt: F.sway * Math.sin(B.beat * Math.PI / Math.max(2, B.num)) * k, torso: -(F.drop * 0.3) * k, tap: tap * k };
    }
    return { at, get now() { return { mood: st.mood, art: st.art, rest: st.rest, face: { eyebrows: d.eyebrows, eyes: d.eyes, mouth: d.mouth } }; },
      restore() { Object.assign(d, own); }, set off(v) { o.off = v; if (v) Object.assign(d, own); }, set mood(v) { o.mood = v; } };
  }

  /* the guitarist's stool and guitar is a 3D-only prop (house-items-three.js): house-character.js must know its name to keep it */
  { const HC = global.HouseCharacter, I3 = global.HouseItems3D;
    if (HC && HC.PROPS) { if (!HC.PROPS.guitarist) HC.PROPS.guitarist = { label: 'Stool and guitar (playing, 3D)', col: '#D2A26A', only3d: true };
      if (!HC.PROPS.clavichord) HC.PROPS.clavichord = { label: 'Clavichord and bench (3D)', col: '#8b5a2b', only3d: true };
      /* the Venezuelan folk percussion: the furruco's drum without its rod (drawn by the player, pivoting on the head), seated
         with its stool; the charrasca (a steel güiro) and its scraper, drawn in 2D as the güiro */
      if (!HC.PROPS.podium) HC.PROPS.podium = { label: 'Conductor’s podium (3D)', col: '#3b2a1a', only3d: true };
      if (HC.ITEMS && HC.ITEMS.guirostick && !HC.ITEMS.baton) HC.ITEMS.baton = Object.assign({}, HC.ITEMS.guirostick, { label: 'Baton', noun: 'baton', col: '#F4F1EA', only3d: true });
      if (!HC.PROPS['furruco-drum']) HC.PROPS['furruco-drum'] = { label: 'Furruco drum (3D)', col: '#8B4513', only3d: true };
      if (!HC.PROPS['furruco-sit']) HC.PROPS['furruco-sit'] = { label: 'Stool and furruco drum (3D)', col: '#8B4513', only3d: true };
      if (HC.ITEMS && HC.ITEMS.guiro && !HC.ITEMS.charrasca) HC.ITEMS.charrasca = Object.assign({}, HC.ITEMS.guiro, { label: 'Charrasca (Venezuelan steel güiro)', noun: 'charrasca', col: '#B8BEC6', only3d: true });
      if (HC.ITEMS && HC.ITEMS.guirostick && !HC.ITEMS.fistgrip) HC.ITEMS.fistgrip = Object.assign({}, HC.ITEMS.guirostick, { label: 'A closed hand (holding something drawn by itself)', noun: 'fist', only3d: true });
      if (HC.ITEMS && HC.ITEMS.guirostick && !HC.ITEMS.charrascastick) HC.ITEMS.charrascastick = Object.assign({}, HC.ITEMS.guirostick, { label: 'Charrasca scraper', noun: 'charrasca scraper', col: '#B8BEC6', only3d: true });
      if (I3 && I3.BOWED) for (const id in I3.BOWED) if (!HC.PROPS['play-' + id]) HC.PROPS['play-' + id] = { label: (id === 'doublebass' ? 'Double bass' : id[0].toUpperCase() + id.slice(1)) + ' (playing, 3D)', col: '#CC6600', only3d: true };
      if (!HC.PROPS['guitarist-lh']) HC.PROPS['guitarist-lh'] = { label: 'Stool and guitar (playing left-handed, 3D)', col: '#D2A26A', only3d: true };
      if (I3 && I3.LUTES) for (const id in I3.LUTES) if (!HC.PROPS['play-' + id + '-lh']) HC.PROPS['play-' + id + '-lh'] = { label: 'Stool and ' + id + ' (playing left-handed, 3D)', col: (I3.META && I3.META[id] && I3.META[id].col) || '#D2A26A', only3d: true };
      if (I3 && I3.LUTES) for (const id in I3.LUTES) if (!HC.PROPS['play-' + id]) HC.PROPS['play-' + id] = { label: 'Stool and ' + id + ' (playing, 3D)', col: (I3.META && I3.META[id] && I3.META[id].col) || '#D2A26A', only3d: true }; } }
  /* ══ a little helper for the instruments a performer draws itself: a group in the player's own frame (px: x the player's
     left, y up from the floor, z forward), placed and turned with them each frame ══ */
  function propKit(THREE, scene) {
    const root = new THREE.Group(), geos = [], mats = [], Y = new THREE.Vector3(0, 1, 0); scene.add(root); root.visible = false;
    const mat = (c, o) => { const m = new THREE.MeshPhongMaterial(Object.assign({ color: c, shininess: 60, specular: 0x777777 }, o || {})); mats.push(m); return m; };
    const add = (par, geo, m) => { geos.push(geo); const x = new THREE.Mesh(geo, m); (par || root).add(x); return x; };
    const cyl = (par, a, b, r0, r1, m, seg) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B) || 0.01, x = add(par, new THREE.CylinderGeometry(r1, r0, L, seg || 10), m);
      x.position.copy(A).add(B).multiplyScalar(0.5); x.quaternion.setFromUnitVectors(Y, B.clone().sub(A).normalize()); return x; };
    const box = (par, c, s, m) => { const x = add(par, new THREE.BoxGeometry(...s), m); x.position.set(...c); return x; };
    const aim = (obj, a, b) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b); obj.position.copy(A); obj.quaternion.setFromUnitVectors(Y, B.clone().sub(A).normalize()); };
    const K = global.HouseCharacterThree.METRES_PER_PX;
    function place(person) { const pl = person.placed; if (!pl) { root.visible = false; return false; } root.visible = true;
      const low = person.lowPin != null ? person.lowPin : pl.g.low, w = global.HouseCharacterThree.toWorld(pl, [0, low, 0]);
      root.position.set(w[0], w[1], w[2]); root.rotation.set(0, Math.atan2(pl.sy, pl.cy), 0); root.scale.setScalar(K); return true; }
    return { root, mat, add, cyl, box, aim, place, Y, dispose() { scene.remove(root); for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); } };
  }
  /* how deep (px) an arm as solved goes into the chest (an elliptic column from the waist to the neck, in the chest's frame) */
  function chestPenOf(S, g0, v, k) { const sd = k === 'L' ? 1 : -1, sh = g0.pts['shoulder' + k], f = armFK(S, g0.frames.chest, sh, v, sd), R = g0.frames.chest, w = g0.pts.waist; let pen = 0;
    const seg = (a, b, i0) => { for (let i = i0; i <= 8; i++) { const q = [0, 1, 2].map(c => a[c] + (b[c] - a[c]) * i / 8), d = [q[0] - w[0], q[1] - w[1], q[2] - w[2]];
      const lx = d[0] * R[0][0] + d[1] * R[0][1] + d[2] * R[0][2], ly = d[0] * R[1][0] + d[1] * R[1][1] + d[2] * R[1][2], lz = d[0] * R[2][0] + d[1] * R[2][1] + d[2] * R[2][2] - 3;
      if (ly < 0 || ly > 88) continue; const e2 = (lx / 34) ** 2 + (lz / 21) ** 2; if (e2 < 1) pen = Math.max(pen, (1 - Math.sqrt(e2)) * 21); } };
    seg(sh, f.elbow, 3); seg(f.elbow, f.wrist, 0); seg(f.wrist, f.hand, 0); return pen; }
  /* ══ the Venezuelan folk percussion's own movements: keyframed in the character keyframe editor (character-keyframes-3d.html:
     the charrasca player, the furruco player, the tambora player; 40 frames a second, played forth and back between the loop
     marks), kept here as their timelines of joints and 3D extras (frame, value[, easing out]). folkPose(id, f): the pose at
     frame f (a front-view pose: turn 0); f a number, or { L, R, B } — the left arm, the right arm and the rest of the body
     each at a frame of their own, so the two hands can play their own strokes ══ */
  const FOLK_ANIMS = {"charrasca":{"fps":40,"loop":[0,14],"base":{"root":0,"pelvis":0,"torso":0,"neck":0,"shoulderL":-8,"elbowL":-5,"wristL":0,"shoulderR":8,"elbowR":5,"wristR":0,"hipL":0,"kneeL":0,"ankleL":-35,"hipR":0,"kneeR":0,"ankleR":35},"tracks":{"x3.shoulderRSwing":[[4,41]],"elbowR":[[0,-107],[3,-96],[4,-106],[9,-109],[13,-91]],"shoulderL":[[4,-11]],"elbowL":[[4,100]],"x3.shoulderLSwing":[[4,14]],"x3.armRRoll":[[0,-49],[4,-39],[10,-45]],"shoulderR":[[4,36]],"x3.wristLSwing":[[4,4]],"x3.armLRoll":[[4,68]],"wristL":[[4,-97]],"x3.itemLRot":[[4,135]],"x3.wristRRoll":[[0,180],[4,180],[9,162,"sine"],[12,180]],"x3.neckFlex":[[0,6],[6,-2]],"torso":[[0,0],[7,-2],[14,1]]}},"furruco":{"fps":40,"loop":[0,20],"base":{"root":0,"pelvis":0,"torso":0,"neck":0,"shoulderL":-8,"elbowL":-5,"wristL":0,"shoulderR":8,"elbowR":5,"wristR":0,"hipL":0,"kneeL":0,"ankleL":-35,"hipR":0,"kneeR":0,"ankleR":35},"tracks":{"x3.shoulderRSwing":[[0,143],[3,90],[13,61],[18,31]],"elbowR":[[0,-39],[13,-96],[18,-66]],"x3.wristRRoll":[[0,-51],[13,19],[18,71]],"shoulderL":[[0,-143],[13,-34],[18,-6]],"elbowL":[[0,80],[12,96],[13,107],[18,40]],"x3.shoulderLSwing":[[0,70],[13,48],[18,25]],"x3.armRRoll":[[0,5],[3,-19],[7,-77],[13,-73],[18,-28]],"shoulderR":[[0,-7],[3,-36],[7,35],[13,44],[18,20]],"x3.wristLSwing":[[0,-11],[18,34]],"x3.wristRSwing":[[0,-32],[11,14]],"x3.wristLRoll":[[0,-5],[11,-28],[18,-77]],"wristR":[[0,-49],[11,-22]],"x3.torsoTilt":[[0,0],[11,-4],[12,-2],[18,10]],"x3.armLRoll":[[0,171],[11,60],[18,35]],"wristL":[[0,21],[8,-6],[12,31],[18,32]],"x3.neckFlex":[[0,0],[18,-17]]}},"tambora":{"fps":40,"loop":[0,20],"base":{"root":0,"pelvis":0,"torso":0,"neck":0,"shoulderL":-8,"elbowL":-5,"wristL":0,"shoulderR":8,"elbowR":5,"wristR":0,"hipL":0,"kneeL":0,"ankleL":-35,"hipR":0,"kneeR":0,"ankleR":35},"tracks":{"x3.wristLSwing":[[0,84],[10,28]],"x3.bodyTilt":[[0,-4]],"x3.torsoTilt":[[0,42]],"hipL":[[0,-87]],"x3.itemLRot":[[0,0]],"x3.hipRSwing":[[0,54]],"hipR":[[0,77]],"x3.hipLSwing":[[0,57]],"kneeL":[[0,121]],"kneeR":[[0,-105]],"x3.legRRoll":[[0,-50]],"x3.legLRoll":[[0,73]],"x3.ankleLFlex":[[0,73]],"x3.ankleRFlex":[[0,43]],"shoulderL":[[0,140],[6,157],[17,137]],"x3.shoulderLSwing":[[0,132],[6,152],[10,121],[11,113],[12,102],[18,106],[19,104],[20,109],[23,108]],"x3.armLRoll":[[0,62]],"elbowL":[[0,-54],[6,-67],[10,-65],[11,-14]],"x3.shoulderRSwing":[[0,67],[10,40],[13,46]],"x3.armRRoll":[[0,100],[13,138]],"elbowR":[[0,15],[3,51],[10,78],[13,79]],"x3.wristRRoll":[[0,82],[7,17],[13,1]],"wristL":[[0,0],[6,44],[11,-11],[17,24],[18,15],[20,28]],"shoulderR":[[0,8],[10,41],[13,64]],"x3.wristLRoll":[[0,0],[11,-31],[23,-44]],"wristR":[[0,-37],[7,1],[13,0],[18,-28]],"x3.turn":[[0,0]]}}};
  const FOLK_SIDE = k => { const m = /^(?:x3\.)?(?:shoulder|elbow|wrist|arm|item)([LR])/.exec(k); return m ? m[1] : 'B'; };
  const FOLK_J = new Set(['root', 'pelvis', 'torso', 'neck', 'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR', 'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR']);
  function folkPose(id, f) {
    const A = FOLK_ANIMS[id], HCg = global.HouseCharacter, j = Object.assign({}, A.base), x3 = {}, wrapA = v => ((v + 180) % 360 + 360) % 360 - 180;
    for (const k in A.tracks) { const K = A.tracks[k], ff = typeof f === 'number' ? f : f[FOLK_SIDE(k)]; let v;
      if (ff <= K[0][0]) v = K[0][1]; else if (ff >= K[K.length - 1][0]) v = K[K.length - 1][1];
      else { let i = 0; while (K[i + 1][0] <= ff) i++; const a = K[i], b = K[i + 1], e = HCg.ease((ff - a[0]) / (b[0] - a[0]), a[2] || 'linear', b[3] || 'linear');
        v = FOLK_J.has(k) ? wrapA(a[1]) + HCg.jointDelta(k, a[1], b[1]) * e : a[1] + (b[1] - a[1]) * e; }
      if (k.startsWith('x3.')) x3[k.slice(3)] = v; else j[k] = v; }
    return { j, turn: 0, x3, head: 'front' }; }
  /* keyframe paths (each { t, p, e }) for a hand or a mallet: eased between, in order */
  const pathAt3 = (A, t) => { let lo = 0, hi = A.length - 1, i = 0; while (lo <= hi) { const m = (lo + hi) >> 1; if (A[m].t <= t) { i = m; lo = m + 1; } else hi = m - 1; }
    const a = A[i], b = A[i + 1]; if (!b || t <= a.t) return { p: a.p, a, b };
    const x = Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-4, b.t - a.t))), e = b.e === 'lin' ? x : b.e === 'in' ? Math.pow(x, 1.7) : b.e === 'out' ? 1 - Math.pow(1 - x, 1.7) : smooth(x);
    return { p: [0, 1, 2].map(c => a.p[c] + (b.p[c] - a.p[c]) * e), a, b }; };
  const order3 = A => { A.sort((a, b) => a.t - b.t); for (let i = 1; i < A.length; i++) if (A[i].t <= A[i - 1].t) A[i].t = A[i - 1].t + 0.002; return A; };

  /* ══ the timpani: two kettledrums (house-items-three.js FEET.timp: their tuning pedals) ══
     analyzeTimpani(song, o): each note on the drum that is tuned to it, or one that can be retuned to it in time with its
     pedal (the low drum D2–A2, the high one F2–C3; a note outside them an octave in); a long note a roll (single strokes,
     hand to hand, about eleven a second); the hands each on their own side's drum, the other one when it is still busy.
     timpanist(): the mallets come down into the playing spot (a hand's width in from the rim) from as high as the note is
     loud and spring back up, between notes back to the ready position over the drums; the foot on a drum's pedal moves it to
     its new pitch between its notes, the head turned to the drum being played. */
  const TIMP = { low: { lo: 38, hi: 45, r: 84, at: [96, 182, 118], side: 'L' }, high: { lo: 41, hi: 48, r: 74, at: [-90, 182, 112], side: 'R' } };
  function analyzeTimpani(song, o) {
    o = o || {}; const notes = pick(song, o), accentV = accentOf(notes);
    for (const n of notes) { n.key = n.n; while (n.key < 38) n.key += 12; while (n.key > 48) n.key -= 12; }
    const D = { low: { id: 'low', tune: null, end: -9, ev: [] }, high: { id: 'high', tune: null, end: -9, ev: [] } };
    const fits = (d, k) => k >= TIMP[d].lo && k <= TIMP[d].hi, strokes = [], hits = [], counts = { legato: 0, staccato: 0, accent: 0 };
    const H = { L: -9, R: -9 };
    for (let i = 0; i < notes.length;) { let j = i; while (j < notes.length && notes[j].t - notes[i].t < 0.03) j++;
      const grp = notes.slice(i, j).slice(0, 2).sort((a, b) => a.key - b.key), used = new Set();
      grp.forEach((n, gi) => {
        /* which drum: tuned to it already; else one it fits that has time to be retuned; the low notes to the low drum */
        let best = null, bc = 1e9;
        for (const id of ['low', 'high']) { if (used.has(id) || !fits(id, n.key)) continue; const d = D[id];
          const same = d.tune === n.key, room = n.t - 0.08 - (d.end + 0.1), need = d.tune == null ? 0 : 0.2 + Math.abs(n.key - d.tune) * 0.025;
          let c = same || d.tune == null ? 0 : room >= need ? 1 + Math.abs(n.key - d.tune) * 0.05 : 12 + (need - room) * 20;
          if (grp.length === 2) c += (gi === 0) === (id === 'low') ? 0 : 6; else c += id === 'low' ? (n.key - 38) * 0.02 : (48 - n.key) * 0.02;
          if (c < bc) { bc = c; best = id; } }
        if (!best) best = used.has('low') ? 'high' : n.key <= 44 ? 'low' : 'high';
        const d = D[best]; used.add(best);
        if (d.tune == null) d.ev.push({ t0: -9, t1: -9, from: n.key, to: n.key });
        else if (d.tune !== n.key) { const t1 = n.t - 0.08, t0 = Math.max(d.end + 0.08, t1 - Math.max(0.2, Math.abs(n.key - d.tune) * 0.06)); d.ev.push({ t0: Math.min(t0, t1 - 0.05), t1, from: d.tune, to: n.key }); }
        d.tune = n.key;
        const art = artOf(n, (notes[j] ? notes[j].t : n.t + 9) - n.t, accentV), roll = n.d >= 0.45 && art !== 'staccato'; counts[art]++;
        const h = { t: n.t, d: n.d, v: n.v, n: n.n, key: n.key, drum: best, art, roll }; hits.push(h);
        if (roll) { const step = 1 / 11; let k = 0, hand = TIMP[best].side;
          for (let t = n.t; t < n.t + n.d - 0.04; t += step, k++) { strokes.push({ t, v: Math.round(n.v * (k ? 0.7 : 1)), key: n.key, drum: best, hand, art: k ? 'legato' : art, roll: true }); hand = hand === 'L' ? 'R' : 'L'; } }
        else { let hand = TIMP[best].side; if (n.t - H[hand] < 0.11 && n.t - H[hand === 'L' ? 'R' : 'L'] >= 0.11) hand = hand === 'L' ? 'R' : 'L'; strokes.push({ t: n.t, v: n.v, key: n.key, drum: best, hand, art }); }
        d.end = n.t + (roll ? n.d : 0.15); });
      for (const s of strokes.slice(-6)) H[s.hand] = Math.max(H[s.hand], s.t);
      i = j; }
    strokes.sort((a, b) => a.t - b.t);
    const sound = strokes.map(s => ({ t: s.t, d: 1.4, n: s.key, v: s.v, tone: 'timp', tr: -1, ch: -1 }));
    const first = hits.length ? hits[0].t : 0, last = hits.reduce((m, h) => Math.max(m, h.t + Math.max(0.6, h.d)), 0);
    return { inst: 'timpani', family: 'timpani', notes: sound, hits, strokes, strikes: hits.map(h => ({ t: h.t, d: Math.max(0.3, h.d), art: h.art, v: h.v })), tuning: { low: D.low.ev, high: D.high.ev }, counts, accentV, first, start: first, last, end: last, rest: [], pedals: [], cc: { 11: [], 64: [], 66: [], 67: [] }, duration: song.duration, tempos: song.tempos };
  }
  /* a drum's pitch at t (its pedal moving between its notes), and the pedal's position for it (0 the lowest, 1 the highest) */
  function timpTune(plan, id, t) { const E = plan.tuning[id]; let v = E.length ? E[0].to : (TIMP[id].lo + TIMP[id].hi) / 2;
    for (const e of E) { if (t < e.t0) break; v = t >= e.t1 ? e.to : e.from + (e.to - e.from) * smooth((t - e.t0) / Math.max(0.01, e.t1 - e.t0)); } return v; }
  const TIMP_SIT = { root: 0, pelvis: 0, torso: -6, neck: -16, hipL: 72, kneeL: -50, ankleL: 70, hipR: 72, kneeR: -50, ankleR: 70 };
  const TIMP_STAND = { root: 0, pelvis: 0, torso: -10, neck: -18, hipL: 6, kneeL: -6, ankleL: 90, hipR: 6, kneeR: -6, ankleR: 90 };
  function timpanist(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, scene = o.scene, stand = !!o.stand, B0 = Object.assign({}, stand ? TIMP_STAND : TIMP_SIT);
    person.lowPin = null; person.lowPin = crowd.probe(person, { j: Object.assign({}, B0), turn: -90 }).g.low; const hipH = Math.max(0, Math.round(-person.lowPin / 8) * 8);
    const LEN = 80, toward = id => { const c = TIMP[id].at, l = Math.hypot(c[0], c[2]); return [-c[0] / l, 0, -c[2] / l]; };
    const spot = id => { const c = TIMP[id].at, u = toward(id), r = TIMP[id].r - 24; return [c[0] + u[0] * r, c[1] + 1, c[2] + u[2] * r]; };
    const feet = feetOf(S, 'timp', Object.assign(Object.create(plan), { tuneK: (L, t) => { const id = L === 'L' ? 'low' : 'high'; return (timpTune(plan, id, t) - TIMP[id].lo) / (TIMP[id].hi - TIMP[id].lo); } }), B0, hipH);
    const gear = THREE && scene ? pedalGear(THREE, scene, 'timp', hipH) : null;
    /* the mallet heads' paths (floor coords) */
    const READY = { L: [40, 236, 66], R: [-36, 236, 62] }, LIFT = { accent: 58, legato: 34, staccato: 20 }, paths = { L: [{ t: -99, p: READY.L }], R: [{ t: -99, p: READY.R }] };
    for (const s of plan.strokes) { const A = paths[s.hand], p = spot(s.drum), lf = s.roll ? 7 : (LIFT[s.art] || 34) * (0.6 + 0.5 * s.v / 127), last = A[A.length - 1];
      if (s.t - last.t > 0.9) { A.push({ t: last.t + 0.3, p: READY[s.hand], e: 'io' }); }
      const td = s.roll ? 0.035 : Math.min(0.12, Math.max(0.05, (s.t - last.t) * 0.45));
      A.push({ t: s.t - td, p: add(p, [0, lf, -4]), e: 'io' }, { t: s.t, p, e: 'in', hit: s }, { t: s.t + Math.min(0.13, td * 1.1), p: add(p, [0, lf * 0.8, -6]), e: 'out' }); }
    for (const k of ['L', 'R']) { const A = paths[k]; A.push({ t: A[A.length - 1].t + 0.35, p: READY[k], e: 'io' }); order3(A); }
    /* the drums, the mallets */
    let kit = null, heads = {}, mallets = {};
    if (THREE && scene) { kit = propKit(THREE, scene); const copper = kit.mat(0xb8733a, { shininess: 90, specular: 0xffd0a0 }), chrome = kit.mat(0xc9ced6, { shininess: 90, specular: 0xffffff }), dark = kit.mat(0x2a2a2e);
      for (const id of ['low', 'high']) { const T = TIMP[id], c = T.at, bowl = [];
        for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI / 2; bowl.push(new THREE.Vector2(Math.max(0.01, T.r * Math.cos(a) * (0.92 + 0.08 * Math.cos(a))), -Math.sin(a) * T.r * 0.85)); }
        bowl.reverse(); const b = kit.add(null, new THREE.LatheGeometry(bowl, 40), copper); b.position.set(c[0], c[1] - 3, c[2]); copper.side = THREE.DoubleSide;
        const hm = kit.mat(0xf1eee4, { shininess: 10 }), h = kit.add(null, new THREE.CylinderGeometry(T.r + 1, T.r + 1, 1.2, 40), hm); h.position.set(c[0], c[1], c[2]); heads[id] = { m: hm, base: hm.color.clone() };
        const rim = kit.add(null, new THREE.TorusGeometry(T.r + 1.5, 2, 6, 40), chrome); rim.rotation.x = Math.PI / 2; rim.position.set(c[0], c[1], c[2]);
        for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, x = c[0] + Math.cos(a) * T.r * 0.62, z = c[2] + Math.sin(a) * T.r * 0.62; kit.cyl(null, [x, c[1] - T.r * 0.6, z], [c[0] + Math.cos(a) * T.r * 0.9, 4, c[2] + Math.sin(a) * T.r * 0.9], 2, 2, chrome, 8); }
        kit.cyl(null, [c[0], c[1] - T.r * 0.86, c[2]], [c[0], 30, c[2]], 3, 3, chrome, 8); kit.cyl(null, [c[0], 30, c[2]], [c[0] * 0.55, 8, c[2] * 0.55], 1.6, 1.6, chrome, 6); }   // (the struts, the rod down to the pedal)
      for (const k of ['L', 'R']) { const g = new THREE.Group(); kit.root.add(g); kit.cyl(g, [0, 0, 0], [0, LEN, 0], 1.1, 1.3, kit.mat(0xd9b98a), 8); kit.add(g, new THREE.SphereGeometry(6.5, 14, 10), kit.mat(0xf1eee4, { shininess: 5 })).position.y = LEN; mallets[k] = g; } }
    const st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } }, prev: { L: null, R: null }, feet: null };
    const NN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], nm = k => NN[Math.round(k) % 12] + (Math.floor(Math.round(k) / 12) - 1);
    function at(t) {
      const j = Object.assign({}, B0), x3 = {}, hp = { L: pathAt3(paths.L, t), R: pathAt3(paths.R, t) };
      let acc = 0; for (const k of ['L', 'R']) { const h = hp[k].a && hp[k].a.hit; if (h && h.art === 'accent') acc = Math.max(acc, Math.exp(-(t - h.t) / 0.2)); }
      j.torso = B0.torso - 5 * acc; const mx = (hp.L.p[0] + hp.R.p[0]) / 2; x3.headYaw = mx * 0.18; x3.torsoTwist = mx * 0.08;
      { const ex = o.express ? o.express.at(t) : null; if (ex) { j.neck += ex.neck * 0.6; j.torso += ex.torso * 0.5; x3.headTilt = ex.headTilt; } }
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, low = g0.low, tips = {};
      for (const [k, sd] of [['L', 1], ['R', -1]]) { const T = hp[k].p;   // (the mallet runs from the hand forward and down to its head)
        const u = nrm(sub(T, [sd * 16, 150, -10])), Hf = sub(T, mul(u, LEN)), Ht = [Hf[0], Hf[1] + low, Hf[2]], Wt = add(Ht, add(mul(u, -16), [sd * 3, 5, 0]));
        /* the elbows down and tucked back, as the drummer's; reaching across the body, out to the side and forward; never through the chest */
        const cross = smooth((sd > 0 ? -Ht[0] : Ht[0]) / 45 + 0.35), eTo = nrm([0.25 + 0.7 * cross, -0.55 + 0.25 * cross, -0.9 + 1.35 * cross]);
        let v = solveArm(S, Rc, g0.pts['shoulder' + k], sd, Wt, Ht, st.prev[k], nrm([-sd * 0.3, -0.9, 0.2]), eTo);
        for (let it = 0; it < 3; it++) { const pen = chestPenOf(S, g0, v, k); if (pen < 0.6) break; v = solveArm(S, Rc, g0.pts['shoulder' + k], sd, add(Wt, mul(Rc[2], pen + 3)), add(Ht, mul(Rc[2], pen + 3)), v, nrm([-sd * 0.3, -0.9, 0.2]), nrm([eTo[0] + 0.4, eTo[1], eTo[2] + 0.5])); }
        st.prev[k] = v;
        j['shoulder' + k] = v.A; j['elbow' + k] = v.E; j['wrist' + k] = v.W; x3['shoulder' + k + 'Swing'] = v.sw; x3['arm' + k + 'Roll'] = v.rl; x3['wrist' + k + 'Roll'] = v.wr;
        const F = armFK(S, Rc, g0.pts['shoulder' + k], v, sd).hand, Ff = [F[0], F[1] - low, F[2]], ud = nrm(sub(T, Ff)); tips[k] = [Ff, add(Ff, mul(ud, LEN))];
        const h = hp[k].a && hp[k].a.hit && t - hp[k].a.hit.t < 0.25 ? hp[k].a.hit : null;
        st.now[k] = { art: h ? h.art : null, notes: h ? [{ key: h.key, label: (h.drum === 'low' ? 'low drum ' : 'high drum ') + nm(h.key) + (h.roll ? ' (roll)' : '') }] : [] }; }
      st.feet = feet ? feet.at(t, g0, low, j, x3) : null;
      st.tune = { low: timpTune(plan, 'low', t), high: timpTune(plan, 'high', t) };
      st.pose = { j, turn: -90, x3, head: 'left' };
      if (kit && kit.place(person)) { for (const k of ['L', 'R']) kit.aim(mallets[k], tips[k][0], tips[k][1]);
        for (const id of ['low', 'high']) { let kk = 0; for (const s of plan.strokes) { if (s.t > t) break; if (s.drum === id && t - s.t < 0.4) kk = Math.max(kk, Math.exp(-(t - s.t) / 0.1) * (s.v / 127)); } heads[id].m.color.copy(heads[id].base).lerp(new THREE.Color(id === 'low' ? '#4f9dff' : '#ff9440'), kk * 0.8); } }
      if (gear) gear.update(person, st.feet);
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, get feet() { return st.feet; }, get tune() { return st.tune; }, dispose() { if (kit) kit.dispose(); if (gear) gear.dispose(); person.lowPin = null; } };
  }

  /* ══ the Venezuelan folk percussion: the charrasca (a steel güiro, scraped), the furruco (a friction drum: wet hands
     rubbed down the rod standing on its head) and the tambora (a drum the player sits astride, struck on its head or on the
     plate on its top). Percussion: each always its own sound, whatever the note's pitch.
     Which notes: from a drum track, those of its kind (General MIDI: the charrasca the güiro 73–74, else the shakers and
     the cabasa; the furruco the cuíca 78–79, the GM friction drum, else the bass drum; the tambora the toms, bongos and congas
     on its head and the side stick, claps, claves, wood blocks and castanets on its plate, else the bass and snare drums on its
     head) — the drummer leaves its own kind out (the stand-ins both play); from a melodic track, every note (the tambora: the lower half on the head, the
     upper on the plate).
     analyzeFolk(song, { only, id }) → the plan: its strokes and its sound. folkTaken(): the drum notes it takes.
     folkPlayer(THREE, crowd, person, plan, o): the movements as keyframed (FOLK_ANIMS), timed to the strokes.
     And a pair of maracas (General MIDI 70, else the cabasa, the shaker or the tambourine): a shake each note, the hands in turn ══ */
  const FOLK_GM = { maracas: { main: [70], alt: [69, 82, 54] }, charrasca: { main: [73, 74], alt: [69, 70, 82, 54] }, furruco: { main: [78, 79], alt: [35, 36] },
    tambora: { head: [41, 43, 45, 47, 48, 50, 60, 61, 62, 63, 64, 86, 87], plate: [31, 37, 39, 75, 76, 77, 85], alt: [35, 36, 38, 40] } };
  const isDrumNote = (song, n) => n.ch === 9 || !!(song.tracks[n.tr] || {}).drums;
  function folkNotes(song, o) {
    const G = FOLK_GM[o.id], src = song.notes.filter(n => !o.only || o.only.has(n.tr)), dr = src.filter(n => isDrumNote(song, n)), mel = o.only ? src.filter(n => !isDrumNote(song, n)) : [];
    const has = L => dr.filter(n => L.includes(n.n)); let out = [], alt = false;
    if (dr.length) { if (o.id === 'tambora') { let h = has(G.head); const p = has(G.plate); if (!h.length && !p.length) { h = has(G.alt); alt = true; }
        out = h.map(n => Object.assign({}, n, { where: 'head' })).concat(p.map(n => Object.assign({}, n, { where: 'plate' }))); }
      else { let m = has(G.main); if (!m.length) { m = has(G.alt); alt = true; } out = m.map(n => Object.assign({}, n)); } }
    const taken = alt ? new Set() : new Set(out.map(n => n.n));   // (its own kind of notes the drummer leaves out; the stand-ins, the bass drum and the like, both play)
    if (mel.length) { const ps = mel.map(n => n.n).sort((a, b) => a - b), mid = ps[ps.length >> 1];
      out = out.concat(mel.map(n => Object.assign({}, n, o.id === 'tambora' ? { where: n.n < mid ? 'head' : 'plate' } : {}))); }
    out.sort((a, b) => a.t - b.t || a.n - b.n); return { notes: out, taken }; }
  const folkTaken = (song, o) => folkNotes(song, o).taken;
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function analyzeFolk(song, o) {
    o = o || {}; const id = o.id, F = folkNotes(song, o), notes = [];
    for (const n of F.notes) { const l = notes[notes.length - 1]; if (l && n.t - l.t < 0.035 && (id !== 'tambora' || l.where === n.where)) { l.v = Math.max(l.v, n.v); l.d = Math.max(l.d, n.d); continue; } notes.push(Object.assign({}, n)); }
    const accentV = accentOf(notes), counts = { legato: 0, staccato: 0, accent: 0 }, strokes = [], sound = [], FT = { top: 'R' };   // (the tambora: which hand is over the top)
    notes.forEach((n, i) => { const nx = notes[i + 1], gap = nx ? nx.t - n.t : 9, art = artOf(n, gap, accentV); counts[art]++;
      if (id === 'charrasca') {   // a scrape down or up the ridges, in turn: a long one (the long güiro, or a long note) or a short one
        const long = n.n === 74 || (n.n !== 73 && n.d >= 0.22), d = Math.max(0.05, Math.min(long ? clampN(n.d, 0.22, 0.45) : clampN(n.d, 0.07, 0.16), gap * 0.9));
        strokes.push({ t: n.t, d, dir: strokes.length % 2 ? -1 : 1, v: n.v, art, long }); sound.push({ t: n.t, d, n: long ? 74 : 73, v: n.v, tone: 'charrasca', folk: 1, tr: n.tr, ch: n.ch }); }
      else if (id === 'maracas') {   // a shake each: the hands in turn (back to the right after a rest), both on notes together
        const prev = strokes[strokes.length - 1];
        if (prev && n.t - prev.t < 0.035) { if (prev.hands.length < 2) prev.hands.push(prev.hands[0] === 'R' ? 'L' : 'R'); }
        else strokes.push({ t: n.t, hands: [!prev || n.t - prev.t > 0.8 ? 'R' : prev.hands[prev.hands.length - 1] === 'R' ? 'L' : 'R'], v: n.v, art });
        sound.push({ t: n.t, d: 0.1, n: 70, v: n.v, tr: n.tr, ch: n.ch }); }
      else if (id === 'furruco') {   // a rub down the rod as long as the note (the hands back up between), shorter strokes when they come fast
        let d = clampN(n.d / 1.5, 0.08, 0.4); if (gap < d + 0.08) d = Math.max(0.04, gap * 0.62);   // (a quick rub: 50% faster than the note's length, at most 0.4 s)
        strokes.push({ t: n.t, d, gap, v: n.v, art, amp: clampN(gap / 0.33, 0.35, 1) }); sound.push({ t: n.t, d, n: 78, v: n.v, tone: 'furruco', folk: 1, tr: n.tr, ch: n.ch }); }
      else {   /* the tambora: one stick over the top by the plate (the wood), the other in front of the head (the leather); the
           hands strike in turn, and when the next stroke would be for the hand that just struck, the arms switch places. So
           the golpe nuevo — right wood, left leather, right wood, (switch) left wood, right leather, left wood, (switch) —
           comes out of its notes as it is played, and the repiques (wood or leather twice or more running) switch the arms
           between. After a rest, or two strokes together (one on each), the hands stay where they are */
        const wood = n.where === 'plate', prev = strokes[strokes.length - 1], other = k => k === 'L' ? 'R' : 'L';
        const stay = !prev || n.t - prev.t > 0.8 || (n.t - prev.t < 0.035 && prev.where !== n.where);
        const hand = stay ? (wood ? FT.top : other(FT.top)) : other(prev.hand), top = wood ? hand : other(hand), role = wood ? 'top' : 'front', sw = FT[hand] != null && FT[hand] !== role; FT.top = top; FT[hand] = role;   // (sw: this arm moved over since its last stroke)
        strokes.push({ t: n.t, where: n.where, hand, role: wood ? 'top' : 'front', sw, v: n.v, art }); sound.push({ t: n.t, d: 0.4, n: n.where === 'plate' ? 76 : 45, v: n.v, tone: n.where === 'plate' ? 'tamboraplate' : 'tambora', tr: n.tr, ch: n.ch }); } });
    sound.sort((a, b) => a.t - b.t);
    const first = notes.length ? notes[0].t : 0, last = notes.reduce((m, n) => Math.max(m, n.t + Math.max(0.5, n.d)), 0);
    return { inst: id, family: 'drums', folk: id, notes: sound, strokes, taken: F.taken, strikes: notes.map(n => ({ t: n.t, d: Math.max(0.25, n.d), art: artOf(n, 9, accentV), v: n.v })), counts, accentV,
      first, start: first, last, end: last, rest: [], pedals: [], cc: { 11: [], 64: [], 66: [], 67: [] }, duration: song.duration, tempos: song.tempos };
  }
  /* ── the arm in a front-view pose (turn 0: the 2D angles in the body's left–right plane, e1 = +x, toward the viewer +z),
     as the rig builds it, and solved onto a wrist and hand point as solveArm does in profile ── */
  const E1F = [1, 0, 0], VVF = [0, 0, 1], OUTF = [-1, 0, 0];
  const rotF = A => { const r = A * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    const f = p => { const a = dot(p, E1F), b = p[1], w = dot(p, VVF), a2 = a * c + b * s, b2 = -a * s + b * c; return [a2 * E1F[0] + w * VVF[0], b2 + a2 * E1F[1] + w * VVF[1], a2 * E1F[2] + w * VVF[2]]; };
    return [f([1, 0, 0]), f([0, 1, 0]), f([0, 0, 1])]; };
  function armFKf(S, Rc, sh, v, sd) {
    let Ru = cmp(Rc, rotF(v.A)); if (v.sw) Ru = cmp(Ru, axis(OUTF, v.sw)); if (v.rl) Ru = cmp(Ru, axis(UP, v.rl));
    const elbow = add(sh, mv(Ru, [0, -S.UA, 0])), Rf = cmp(Ru, rotF(v.E)), wrist = add(elbow, mv(Rf, [0, -S.FA, 0]));
    let Rh = Rf; if (v.wr) Rh = cmp(Rh, axis(UP, v.wr)); Rh = cmp(Rh, rotF(v.W)); if (v.ws) Rh = cmp(Rh, axis(OUTF, v.ws));
    return { elbow, wrist, hand: add(wrist, mv(Rh, [0, -20, 0])), palm: mul(Rh[0], -sd), grip: add(wrist, mv(Rh, [0, -10, 0])), R0: Rh[0] }; }
  /* a fist round a bar: its grip point (house-character-three.js: 10 px down the hand) at G, the bar through the fist (the
     hand's x axis) along ax (sign: which way round, ±1; 0 either), the arm from v0 (front-view params) */
  const solveGrip = (S, Rc, sh, sd, G, ax, sign, v0, ws, elbowCost, maxW) => memoArm(3, sd, G, mul(ax, 20), () => solveGrip0(S, Rc, sh, sd, G, ax, sign, v0, ws, elbowCost, maxW));
  function solveGrip0(S, Rc, sh, sd, G, ax, sign, v0, ws, elbowCost, maxW) {   // (elbowCost(unit vector shoulder → elbow): a cost for where the elbow goes; maxW: how far the hand may bend from the forearm)
    const f = v => { const F = armFKf(S, Rc, sh, { A: v[0], sw: v[1], rl: v[2], E: v[3], W: v[4], wr: v[5], ws: ws || 0 }, sd), d = sub(F.grip, G), c = dot(F.R0, ax);
      return dot(d, d) + 400 * (1 - (sign ? sign * c : Math.abs(c))) ** 2 + 0.002 * ((v[3] - v0.E) ** 2 + (v[2] - v0.rl) ** 2) + (elbowCost ? elbowCost(nrm(sub(F.elbow, sh))) : 0) + (maxW ? 60 * Math.max(0, Math.abs(((v[4] + 180) % 360 + 360) % 360 - 180) - maxW) ** 2 : 0); };
    const r = descend(f, [v0.A, v0.sw, v0.rl, v0.E, v0.W, v0.wr], [4, 4, 6, 4, 6, 6], 80);
    return { A: r[0], sw: r[1], rl: r[2], E: r[3], W: r[4], wr: r[5], ws: ws || 0 }; }
  const setArm = (Q, k, v) => { Q.j['shoulder' + k] = v.A; Q.j['elbow' + k] = v.E; Q.j['wrist' + k] = v.W; Q.x3['shoulder' + k + 'Swing'] = v.sw; Q.x3['arm' + k + 'Roll'] = v.rl; Q.x3['wrist' + k + 'Roll'] = v.wr; Q.x3['wrist' + k + 'Swing'] = v.ws || 0; };
  const armIn = (Q, k) => ({ A: Q.j['shoulder' + k] || 0, E: Q.j['elbow' + k] || 0, W: Q.j['wrist' + k] || 0, sw: Q.x3['shoulder' + k + 'Swing'] || 0, rl: Q.x3['arm' + k + 'Roll'] || 0, wr: Q.x3['wrist' + k + 'Roll'] || 0, ws: Q.x3['wrist' + k + 'Swing'] || 0 });
  const solveArmF = (S, Rc, sh, sd, Wt, Ht, pv, palmTo, elbowTo) => memoArm(2, sd, Wt, Ht, () => solveArmF0(S, Rc, sh, sd, Wt, Ht, pv, palmTo, elbowTo));
  function solveArmF0(S, Rc, sh, sd, Wt, Ht, pv, palmTo, elbowTo) {
    const UA = S.UA, FA = S.FA; let dW = sub(Wt, sh), D = len(dW); const Dc = Math.max(Math.abs(UA - FA) + 2, Math.min(D, UA + FA - 0.5)); if (Dc !== D) { Wt = add(sh, mul(dW, Dc / D)); dW = sub(Wt, sh); D = Dc; }
    const u = nrm(dW), a = (UA * UA - FA * FA + D * D) / (2 * D), r = Math.sqrt(Math.max(0, UA * UA - a * a));
    let pref = nrm([sd * elbowTo[0], elbowTo[1], elbowTo[2]]); pref = nrm(sub(pref, mul(u, dot(pref, u)))); const Ep = add(add(sh, mul(u, a)), mul(pref, r));
    const q = Object.assign({ A: sd * -20, sw: 20, rl: 0, E: sd * 60, W: 0, wr: 0 }, pv);
    const as = descend(v => { const e = armFKf(S, Rc, sh, { A: v[0], sw: v[1], rl: 0, E: 0, W: 0 }, sd).elbow, d = sub(e, Ep); return dot(d, d); }, [q.A, q.sw], [4, 4]);
    const re = descend(v => { const w = armFKf(S, Rc, sh, { A: as[0], sw: as[1], rl: v[0], E: v[1], W: 0 }, sd).wrist, d = sub(w, Wt); return dot(d, d); }, [q.rl, q.E], [5, 5]);
    const hw = descend(v => { const f = armFKf(S, Rc, sh, { A: as[0], sw: as[1], rl: re[0], E: re[1], W: v[0], wr: v[1], ws: q.ws || 0 }, sd), d = sub(f.hand, Ht); return dot(d, d) + 30 * (1 - dot(f.palm, palmTo)) ** 2; }, [q.W, q.wr], [5, 5]);
    return { A: as[0], sw: as[1], rl: re[0], E: re[1], W: hw[0], wr: hw[1] }; }
  /* sitting: the legs as the tambora player sits astride (thighs apart, the feet on the floor), the drum or the stool between */
  const FOLK_SEAT = (() => { const T = FOLK_ANIMS.tambora.tracks, v = k => T[k] ? T[k][0][1] : 0;
    return { j: { hipL: v('hipL'), hipR: v('hipR'), kneeL: v('kneeL'), kneeR: v('kneeR') }, x3: { hipLSwing: v('x3.hipLSwing'), hipRSwing: v('x3.hipRSwing'), legLRoll: v('x3.legLRoll'), legRRoll: v('x3.legRRoll'), ankleLFlex: v('x3.ankleLFlex'), ankleRFlex: v('x3.ankleRFlex') } }; })();
  const FURRUCO = { H: 138, rod: 322, z: 60, zSit: 90 }, FURRUCO_TILT = 5;
  /* the elbows of a standing player whose hands are up in front (the furruco, the maracas): tucked down, out to the side only
     as the hands come up near the head, never in across the body or up (shY: the shoulders' height; sd: the side; hy: the
     hand's height) → a cost for solveGrip */
  const elbowTuck = shY => (sd, hy) => e => { const k = smooth((hy - shY) / 40), out = sd * e[0], want = 0.1 + 0.6 * k;
    return 3000 * ((Math.max(0, 0.02 - out)) ** 2 + (Math.max(0, e[1] + 0.1)) ** 2) + 600 * (out - want) ** 2 + 400 * Math.max(0, e[2] - (0.75 - 0.45 * k)) ** 2; };
  function folkPlayer(THREE, crowd, person, plan, o) {
    o = o || {}; const id = plan.folk, S = person.spec, scene = o.scene, stand = id !== 'tambora' && !!o.stand, A = FOLK_ANIMS[id];
    const seat = P => { if (!stand && id !== 'tambora') { Object.assign(P.j, FOLK_SEAT.j); Object.assign(P.x3, FOLK_SEAT.x3); } return P; };
    const ex3 = (P, t) => { const ex = o.express ? o.express.at(t) : null; if (ex) { P.x3.neckFlex = (P.x3.neckFlex || 0) - ex.neck * 0.6; P.x3.torsoTilt = (P.x3.torsoTilt || 0) - ex.torso * 0.5; P.x3.headTilt = ex.headTilt; } return P; };
    person.lowPin = null; person.lowPin = crowd.probe(person, seat(folkPose(FOLK_ANIMS[id] ? id : 'charrasca', 0))).g.low;
    const st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } } }, near = (k, t, w) => { let h = null; for (const s of plan.strokes) { if (s.t > t) break; if ((!k || s.hand === k || (s.hands && s.hands.includes(k))) && t - s.t < (w || 0.25)) h = s; } return h; };
    let kit = null, rod = null;
    if (id === 'charrasca') {
      /* the right hand: each stroke a scrape from one end of the movement to the other (frames 0 → 14, then back), as long as the
         stroke; the body sways with it. The charrasca is where the keyframed left hand put it (held at its top end), drawn here;
         the left hand holds it by its handle instead (the loop along its back), the arm solved onto the handle */
      const R = [{ t: -99, p: [0, 0, 0] }]; for (const s of plan.strokes) { const a = s.dir > 0 ? 0 : 14; R.push({ t: s.t - 0.002, p: [a, 0, 0], e: 'io' }, { t: s.t + s.d, p: [14 - a, 0, 0], e: 'lin', hit: s }); } order3(R);
      let mesh = null, kit = null, vL = null; const GRIP = 135, HANDLE = [0, -26, -13];   // (the hand through the handle's loop, flat against the tube)
      if (THREE && scene) { kit = propKit(THREE, scene); const I3 = global.HouseItems3D, ps = I3.item(THREE, 'charrasca', { col: '#B8BEC6', side: 1 }) || [];
        const pos = [], col = [], idx = []; for (const P of ps) { const b = pos.length / 3; pos.push(...P.pos); col.push(...P.col); for (const i of P.idx) idx.push(i + b); }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        mesh = kit.add(null, geo, kit.mat(0xffffff, { vertexColors: true, shininess: 110, specular: 0xdddddd })); mesh.matrixAutoUpdate = false; }
      function at(t) { const f = pathAt3(R, t).p[0], P = ex3(seat(folkPose('charrasca', { L: 7, R: f, B: f })), t), h = near(null, t, 0.3);
        /* the instrument's frame, as the keyframed left hand holds it (grip 135°, turned about its length by the item rotation) */
        const g = crowd.probe(person, P).g, hf = g.hands.L, r = GRIP * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r), Rh = hf.R;
        let X = [0, 1, 2].map(i => Rh[0][i] * c + Rh[1][i] * sn), Y = [0, 1, 2].map(i => -Rh[0][i] * sn + Rh[1][i] * c), Z = Rh[2]; const q = (P.x3.itemLRot || 0) * Math.PI / 180, cq = Math.cos(q), sq = Math.sin(q);
        [X, Z] = [[0, 1, 2].map(i => X[i] * cq - Z[i] * sq), [0, 1, 2].map(i => X[i] * sq + Z[i] * cq)];
        const o0 = hf.grip, G = [0, 1, 2].map(i => o0[i] + X[i] * HANDLE[0] + Y[i] * HANDLE[1] + Z[i] * HANDLE[2]);
        /* the left hand through the loop, closed, along the handle, pointing down toward the floor, its fingers to the tube */
        const dn = Y[1] > 0 ? mul(Y, -1) : Y, Ht = add(G, mul(dn, 6)), Wt = add(Ht, mul(dn, -20));
        const pz = [dn[1] * Z[2] - dn[2] * Z[1], dn[2] * Z[0] - dn[0] * Z[2], dn[0] * Z[1] - dn[1] * Z[0]];   // (closed: the fist's front, its fingers, toward the tube)
        vL = solveArmF(S, g.frames.chest, g.pts.shoulderL, 1, Wt, Ht, vL, pz, [0.6, -0.7, -0.2]); vL.ws = 0; setArm(P, 'L', vL); P.x3.noArmFix = 1;
        if (kit && kit.place(person)) { const lo = g.low; mesh.matrix.set(X[0], Y[0], Z[0], o0[0], X[1], Y[1], Z[1], o0[1] - lo, X[2], Y[2], Z[2], o0[2], 0, 0, 0, 1); mesh.matrixWorldNeedsUpdate = true; }
        st.now = { L: { art: null, notes: [{ key: 0, label: 'the hand through the handle' }] }, R: { art: h ? h.art : null, notes: h ? [{ key: 0, label: (h.long ? 'long' : 'short') + ' scrape ' + (h.dir > 0 ? '↓' : '↑') }] : [] } };
        st.pose = P; return P; }
      person.action = () => st.pose || at(0); at(0);
      return { at, get now() { return st.now; }, get feet() { return null; }, dispose() { if (kit) kit.dispose(); person.lowPin = null; } };
    }
    if (id === 'maracas') {
      /* a maraca in each hand, held up in front of the chest; each note a shake (the hand snapping down and forward, the head
         tipping, and back up), the hands in turn (both together on two notes at once) */
      const READY = { L: [24, 0, 46], R: [-24, 0, 46] }, K = { L: [], R: [] };
      for (const s of plan.strokes) for (const k of s.hands) K[k].push(s);
      const base = seat({ j: Object.assign({}, FOLK_ANIMS.charrasca.base), turn: 0, x3: { neckFlex: 4 }, head: 'front' }), vv = { L: null, R: null };
      const g00 = crowd.probe(person, base).g, shY = g00.pts.shoulderL[1], tuck = elbowTuck(shY);   // (person-local heights: the rule only compares them)
      function at(t) { const Q = ex3(JSON.parse(JSON.stringify(base)), t); Q.x3.noArmFix = 1; const g = crowd.probe(person, Q).g;
        for (const [k, sd] of [['L', 1], ['R', -1]]) { let dn = 0, h = null;
          for (const s of K[k]) { if (s.t - 0.07 > t) break; h = s; }
          if (h) { const x = t - h.t, a = 0.6 + 0.4 * h.v / 127; dn = x < 0 ? a * smooth((x + 0.07) / 0.07) * -0.35 : x < 0.05 ? a * (-0.35 + 1.35 * smooth(x / 0.05)) : a * (1 - smooth((x - 0.05) / 0.14)); }
          const R0 = READY[k], G = [R0[0], shY - 72 - 12 * dn, R0[2] + 6 * dn], tip = 16 + 24 * dn, up = nrm([sd * 0.2, Math.cos(tip * Math.PI / 180), Math.sin(tip * Math.PI / 180)]);
          if (!vv[k]) { const v0 = solveArmF(S, g.frames.chest, g.pts['shoulder' + k], sd, add(G, [sd * 4, -2, -20]), add(G, [0, 0, 4]), null, [-sd, 0, 0], [0.5, -0.8, -0.2]); vv[k] = Object.assign(v0, { W: 0, wr: 0, ws: 0 }); }   // (the first time: from an ordinary reach, the wrist straight, the elbow down)
          vv[k] = solveGrip(S, g.frames.chest, g.pts['shoulder' + k], sd, G, mul(up, sd), 1, vv[k], 0, tuck(sd, G[1]), 25); setArm(Q, k, vv[k]);   // (the hand in line with the forearm, 25° at most: the forearm turns to stand the maraca up)
          const hh = near(k, t); st.now[k] = { art: hh ? hh.art : null, notes: hh ? [{ key: 0, label: 'shake' }] : [] }; }
        st.pose = Q; return Q; }
      person.action = () => st.pose || at(0); at(0);
      return { at, get now() { return st.now; }, get feet() { return null; }, dispose() { person.lowPin = null; } };
    }
    if (id === 'tambora') {
      /* the two places a stick can be, as keyframed: in front of the head (the right arm's movement, struck at frame 0) and over
         the top by the plate (the left arm's, struck at frame 6); the other arm in either place is the movement mirrored. Each
         hand its own timeline: down onto the head or the plate from as high as the stroke is loud, back up, and when its next
         stroke is in the other place, across to it in between (the arms switching) */
      const ROLE = { front: { src: 'R', hit: 0, ready: 6, up: v => 3 + 5 * v, back: 2.5 }, top: { src: 'L', hit: 6, ready: 2, up: v => 3 - 3 * v, back: 4 } };
      const armOf = (k, role, f) => { const r = ROLE[role], P = folkPose('tambora', f), q = r.src, m = q === k ? 1 : -1;   // (mirrored: the 2D angles and the rolls change sign, the swings don't)
        return [m * (P.j['shoulder' + q] || 0), m * (P.j['elbow' + q] || 0), m * (P.j['wrist' + q] || 0), P.x3['shoulder' + q + 'Swing'] || 0, m * (P.x3['arm' + q + 'Roll'] || 0), m * (P.x3['wrist' + q + 'Roll'] || 0), P.x3['wrist' + q + 'Swing'] || 0, P.x3['item' + q + 'Rot'] || 0]; };
      const K = { R: [{ t: -99, role: 'top', f: ROLE.top.ready }], L: [{ t: -99, role: 'front', f: ROLE.front.ready }] };
      for (const s of plan.strokes) { const A = K[s.hand], l = A[A.length - 1], R0 = ROLE[s.role], vel = s.v / 127, gapP = s.t - l.t;
        if (gapP > 0.9) A.push({ t: l.t + 0.3, role: l.role, f: ROLE[l.role].ready, e: 'io' });
        const td = Math.min(0.12, Math.max(0.045, gapP * 0.4)), rb = Math.min(0.12, td * 1.1);
        A.push({ t: s.t - td, role: s.role, f: R0.up(vel), e: 'io' }, { t: s.t, role: s.role, f: R0.hit, e: 'in', hit: s }, { t: s.t + rb, role: s.role, f: R0.back, e: 'out' }); }
      for (const k of ['L', 'R']) { const A = K[k], l = A[A.length - 1]; A.push({ t: l.t + 0.35, role: l.role, f: ROLE[l.role].ready, e: 'io' }); A.sort((a, b) => a.t - b.t); for (let i = 1; i < A.length; i++) if (A[i].t <= A[i - 1].t) A[i].t = A[i - 1].t + 0.002; }
      /* the drum (house-items-three.js PROPS.tambora): its shell along z from z0 to z1, radius rr, centred rr up; the plate on its top */
      const hipT = Math.max(0, Math.round(-person.lowPin / 8) * 8), rrT = Math.min(44, Math.max(26, Math.max(40, hipT - 13) / 2)), TZ0 = -30, TZ1 = 120, SR = 1.6;
      const tamPen = (p, low) => { const x = p[0], y = p[1] - low, z = p[2]; let d = 0, n = null;
        const r = Math.hypot(x, y - rrT); if (z > TZ0 && z < TZ1 + SR && r < rrT + SR) { const dr = rrT + SR - r, df = TZ1 + SR - z; if (dr < df) { d = dr; n = r > 1e-3 ? [x / r, (y - rrT) / r, 0] : [0, 1, 0]; } else { d = df; n = [0, 0, 1]; } }
        if (Math.abs(x) < 21 + SR && Math.abs(z - (TZ1 - 31)) < 21 + SR && y < 2 * rrT + 5 + SR && y > 2 * rrT - 4) { const dp = 2 * rrT + 5 + SR - y; if (dp > d) { d = dp; n = [0, 1, 0]; } }
        return n ? { d, n } : null; };
      const seg = (A, t) => { let lo = 0, hi = A.length - 1, i = 0; while (lo <= hi) { const m = (lo + hi) >> 1; if (A[m].t <= t) { i = m; lo = m + 1; } else hi = m - 1; }
        const a = A[i], b = A[i + 1]; if (!b || t <= a.t) return { a, b: a, x: 0 }; const x = Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-4, b.t - a.t)));
        return { a, b, x: b.e === 'in' ? Math.pow(x, 1.7) : b.e === 'out' ? 1 - Math.pow(1 - x, 1.7) : smooth(x) }; };
      /* switching places: the hand carried across on an arc (over the drum to the top, low round the side to the front), the
         arm solved onto it, matching the keyframed arm exactly at both ends */
      const pv = { L: null, R: null }, asV = v => ({ A: v[0], E: v[1], W: v[2], sw: v[3], rl: v[4], wr: v[5], ws: v[6] });
      function across(k, a, b, x, g0) { const sd = k === 'L' ? 1 : -1, sh = g0.pts['shoulder' + k], Rc = g0.frames.chest, va = armOf(k, a.role, a.f), vb = armOf(k, b.role, b.f);
        const lin = va.map((p, i) => p + (vb[i] - p) * x); if (x <= 0.001 || x >= 0.999) return lin;
        const fa = armFKf(S, Rc, sh, asV(va), sd), fb = armFKf(S, Rc, sh, asV(vb), sd), arc = Math.sin(Math.PI * x), up = b.role === 'top' ? 34 : 10, out = b.role === 'top' ? 0 : 14;
        const bump = [sd * out * arc, up * arc, 0], Ht = add(lerp3v(fa.hand, fb.hand, x), bump), Wt = add(lerp3v(fa.wrist, fb.wrist, x), bump);
        const ea = sub(fa.elbow, sh), eb = sub(fb.elbow, sh), e = lerp3v(ea, eb, x), palm = nrm(lerp3v(fa.palm, fb.palm, x));
        const v = solveArmF(S, Rc, sh, sd, Wt, Ht, Object.assign(asV(pv[k] || lin), { ws: lin[6] }), palm, nrm([sd * e[0], e[1], e[2]])); pv[k] = [v.A, v.E, v.W, v.sw, v.rl, v.wr, lin[6], lin[7]];
        const w = Math.pow(1 - arc, 3), ik = [v.A, v.E, v.W, v.sw, v.rl, v.wr, lin[6], lin[7]]; return ik.map((p, i) => p + (lin[i] - p) * w); }
      function at(t) { const Q = ex3(folkPose('tambora', 0), t); let g0 = null;
        for (const k of ['L', 'R']) { const { a, b, x } = seg(K[k], t); let v;
          if (a.role === b.role) { v = armOf(k, a.role, a.f + (b.f - a.f) * x); pv[k] = null; } else { if (!g0) { Q.x3.noArmFix = 1; g0 = crowd.probe(person, Q).g; } v = across(k, a, b, x, g0); }
          Q.j['shoulder' + k] = v[0]; Q.j['elbow' + k] = v[1]; Q.j['wrist' + k] = v[2]; Q.x3['shoulder' + k + 'Swing'] = v[3]; Q.x3['arm' + k + 'Roll'] = v[4]; Q.x3['wrist' + k + 'Roll'] = v[5]; Q.x3['wrist' + k + 'Swing'] = v[6]; Q.x3['item' + k + 'Rot'] = v[7]; }
        Q.x3.noArmFix = 1;
        let acc = 0; for (const s of plan.strokes) { if (s.t > t) break; if (s.art === 'accent') acc = Math.max(acc, Math.exp(-(t - s.t) / 0.2)); } Q.x3.torsoTilt += 4 * acc;
        /* the sticks kept out of the drum: where one would go into the shell, through the head or into the plate, the hand is
           moved back out (along the surface's normal, the stick at the same angle) until it only touches */
        { const g = crowd.probe(person, Q).g;
          for (const [k, sd] of [['L', 1], ['R', -1]]) { const hf = g.hands[k], Yi = mul(hf.R[0], -sd); let best = 0, push = null;
            for (let q = -56; q <= 10; q += 2) { const P0 = add(hf.grip, mul(Yi, q)), n = tamPen(P0, g.low); if (n && n.d > best) { best = n.d; push = n.n; } }
            if (best > 0.6) { let v = armIn(Q, k), G = hf.grip, ax = hf.R[0];
              for (let it = 0; it < 3 && best > 0.6; it++) { G = add(G, mul(push, best + 0.4)); v = solveGrip(S, g.frames.chest, g.pts['shoulder' + k], sd, G, ax, 1, v, v.ws);
                const F = armFKf(S, g.frames.chest, g.pts['shoulder' + k], v, sd), Y2 = mul(F.R0, -sd); best = 0; for (let q = -56; q <= 10; q += 2) { const n = tamPen(add(F.grip, mul(Y2, q)), g.low); if (n && n.d > best) { best = n.d; push = n.n; } } }
              setArm(Q, k, v); } } }
        for (const k of ['L', 'R']) { const h = near(k, t); st.now[k] = { art: h ? h.art : null, notes: h ? [{ key: 0, label: (h.where === 'plate' ? 'wood (the plate)' : 'leather (the head)') + (h.sw ? ' · ⇄ arms switched' : '') }] : [] }; }
        st.pose = Q; return Q; }
      person.action = () => st.pose || at(0); at(0);
      return { at, get now() { return st.now; }, get feet() { return null; }, dispose() { person.lowPin = null; } };
    }
    /* the furruco: both hands slide down the rod together (the right a little above the left) as long as the note lasts, and
       back up between; standing from head height down to the sternum, sitting lower down (from a little over the shoulders),
       never down into the head. The rod pivots on the head after the hands, at most 5° any way (the keyframed hands' drift) */
    const Z = stand ? FURRUCO.z : FURRUCO.zSit, Pv = [0, FURRUCO.H, Z], K = [{ t: -99, p: [0, 0, 0] }];
    plan.strokes.forEach((s, i) => { const nx = plan.strokes[i + 1], top = 1 - s.amp, ret = Math.min(0.17, Math.max(0.04, (s.gap - s.d) * 0.8)), nextTop = nx && nx.t - s.t < 1.2 ? 1 - nx.amp : 0;
      K.push({ t: s.t - 0.002, p: [top, 0, 0], e: 'io' }, { t: s.t + s.d, p: [1, 0, 0], e: 'lin', hit: s }, { t: s.t + s.d + ret, p: [nextTop, 0, 0], e: 'io' }); });
    order3(K);
    /* the keyframed hands' drift from the rod's line, as angles (degrees) about the pivot, at each frame */
    const drift = []; { const pin = person.lowPin; person.lowPin = null; for (let f = 0; f <= 18; f++) { const g = crowd.probe(person, folkPose('furruco', f)).g, m = mul(add(g.pts.handL, g.pts.handR), 0.5), y = m[1] - g.low - FURRUCO.H;
      drift.push([Math.atan2(m[0], y) * 180 / Math.PI, Math.atan2(m[2] - FURRUCO.z, y) * 180 / Math.PI]); } person.lowPin = pin; }
    const g00 = crowd.probe(person, seat(folkPose('furruco', 0))).g, shY = g00.pts.shoulderL[1] - g00.low, hipY = -g00.low;
    const stY = g00.pts.sternum[1] - g00.low, BOT = stand ? stY - 22 : Math.max(FURRUCO.H + 30, hipY + 44), TOP = BOT + ((stand ? shY + 16 : shY + 30) - BOT) * 0.6;   // (standing: the stroke ends at about the sternum, the right fist 22 px over the left; a short stroke: 60% of the way up to head height)
    /* standing, the elbows: tucked down, out to the side only as the hands come up near the head, never in across the body
       or up (sd: the side; hy: the hand's height) */
    const elbowRule = elbowTuck(shY);
    if (THREE && scene) { kit = propKit(THREE, scene); rod = new THREE.Group(); kit.root.add(rod); kit.cyl(rod, [0, 0, 0], [0, FURRUCO.rod, 0], 2.4, 2.2, kit.mat(0x8b5a2b, { shininess: 20 }), 10); }
    const prev = { L: null, R: null }, FIST_UP = -1;
    function at(t) {
      const s = Math.max(0, Math.min(1, pathAt3(K, t).p[0])), f = 18 * s, dr = drift[Math.max(0, Math.min(18, Math.round(f)))];
      const Q = ex3(seat(folkPose('furruco', f)), t); if (!stand) Q.x3.torsoTilt += 6;   // (sitting: leaning in a little more)
      /* the rod's lean: the hands' drift, eased so it never passes 5° */
      let ax = dr[0], az = dr[1]; const mag = Math.hypot(ax, az); if (mag > 1e-3) { const k = FURRUCO_TILT * Math.tanh(mag / FURRUCO_TILT) / mag; ax *= k; az *= k; }
      const u = nrm([Math.tan(ax * Math.PI / 180), 1, Math.tan(az * Math.PI / 180)]), onRod = h => add(Pv, mul(u, (h - FURRUCO.H) / u[1]));
      Q.x3.noArmFix = 1; const g0 = crowd.probe(person, Q).g, low = g0.low, Rc = g0.frames.chest, hL = TOP - (TOP - BOT) * s;
      for (const [k, sd, h] of [['L', 1, hL], ['R', -1, hL + 22]]) {
        /* closed round the rod, the thumbs up: the first time from the hand's place beside the rod, then from where it was */
        const c = onRod(h), G = [c[0], c[1] + low, c[2]];
        if (!prev[k]) { const Ht = [c[0] + sd * 7, c[1] + low, c[2] - 2]; const v0 = solveArmF(S, Rc, g0.pts['shoulder' + k], sd, add(Ht, [sd * 2, -5, -19]), Ht, null, [-sd, 0, 0], [0.7, -0.6, -0.3]); prev[k] = Object.assign(v0, { ws: 0 }); }
        const v = solveGrip(S, Rc, g0.pts['shoulder' + k], sd, G, u, FIST_UP, prev[k], 0, stand ? elbowRule(sd, c[1]) : null); prev[k] = v; setArm(Q, k, v); }
      const h = near(null, t, 0.4), lab = h ? [{ key: 0, label: 'rubbing down the rod' }] : []; st.now = { L: { art: h ? h.art : null, notes: lab }, R: { art: h ? h.art : null, notes: lab } };
      if (kit && kit.place(person)) { rod.position.set(...Pv); rod.quaternion.setFromUnitVectors(kit.Y, new THREE.Vector3(...u)); }
      st.tilt = Math.acos(Math.max(-1, Math.min(1, u[1]))) * 180 / Math.PI; st.pose = Q; return Q; }
    person.action = () => st.pose || at(0); at(0);
    return { at, get now() { return st.now; }, get feet() { return null; }, get tilt() { return st.tilt; }, dispose() { if (kit) kit.dispose(); person.lowPin = null; } };
  }

  /* ══ the conductor: beats the time with a baton in the right hand, the left hand giving the cues, the swells and the hushes;
     the body and the face with the music's mood.
     analyzeConductor(song, o) → the plan: the beats (from the tempo map and the time signatures: how many a bar and of what
     length — in one when a bar of three goes by fast, in two or three or four for a fast 6/8, 9/8 or 12/8, 5/8 as 2 + 3 and
     7/8 as 2 + 2 + 3, an eighth-note bar in its eighths when slow — and a small bounce between beats when they are slow),
     how loud the music is round each moment (the beat's size), how detached it is (the ictus's sharpness), the entries to
     cue (a part coming in after a rest of 3 s or more) and the end (the cut-off).
     conductor(THREE, crowd, person, plan, o): o.stand (always), o.podium (on its podium), o.cueAt(track) → where the
     musician playing that track is ({ x, z } on the stage) or null, o.express ══ */
  /* the beat patterns: each beat's ictus (where the baton lands), x inward (toward the left hand), y up, in pattern sizes */
  const PATTERNS = {
    1: [[0, 0]],
    2: [[0, 0], [0.22, 0.12]],
    3: [[0, 0], [-0.75, 0.04], [-0.22, 0.24]],
    4: [[0, 0], [0.62, 0.04], [-0.82, 0.04], [-0.2, 0.26]],
    5: [[0, 0], [0.45, 0.04], [0.85, 0.08], [-0.8, 0.04], [-0.2, 0.26]],
    6: [[0, 0], [0.38, 0.04], [0.78, 0.08], [-0.5, 0.04], [-0.9, 0.08], [-0.22, 0.26]] };
  /* the beats of a bar of num/den at bpm (quarter notes a minute): their lengths in quarters */
  function barBeats(num, den, bpm) {
    const q = 4 / den, beatSec = q * 60 / bpm, barQ = num * q, barSec = barQ * 60 / bpm, eq = n => Array(n).fill(barQ / n);
    if (den >= 8) {
      if (num % 3 === 0 && num > 3) return beatSec < 0.3 ? eq(num / 3) : num === 6 ? eq(6) : eq(num / 3);   // (compound: in its dotted beats unless slow 6/8, in six)
      if (num === 5) return [2 * q, 3 * q]; if (num === 7) return [2 * q, 2 * q, 3 * q];
      if (num === 3) return barSec < 0.9 ? eq(1) : eq(3); if (num === 2 || num === 4) return beatSec < 0.3 ? eq(num / 2) : eq(num);
    }
    if (num === 3) return barSec < 1.05 ? eq(1) : eq(3);
    if (num === 6) return beatSec < 0.42 ? eq(2) : eq(6);
    if (num === 4 && beatSec < 0.3) return eq(2);
    if (num === 7) return [2 * q, 2 * q, 3 * q];
    if (num <= 6) return eq(Math.max(1, num));
    const g = []; let left = num; while (left > 0) { const k = left === 4 ? 2 : left % 3 === 0 || left > 4 ? 3 : 2; g.push(k * q); left -= k; } return g;
  }
  function analyzeConductor(song, o) {
    o = o || {}; const T = song.tempos.length ? song.tempos : [{ t: 0, bpm: 120 }], TS = (song.timeSigs && song.timeSigs.length ? song.timeSigs : [{ t: 0, num: 4, den: 4 }]).slice().sort((a, b) => a.t - b.t);
    const notes = song.notes, first = notes.length ? notes.reduce((m, n) => Math.min(m, n.t), 1e9) : 0, last = notes.reduce((m, n) => Math.max(m, n.t + n.d), 0);
    /* seconds ↔ quarter notes, through the tempo map */
    const qAt = t => { let b = 0; for (let i = 0; i < T.length; i++) { const a = T[i], e = T[i + 1], to = e ? Math.min(e.t, t) : t; if (a.t >= t) break; if (to > a.t) b += (to - a.t) * a.bpm / 60; } return b; };
    const tAt = q => { let b = 0; for (let i = 0; i < T.length; i++) { const a = T[i], e = T[i + 1], span = e ? (e.t - a.t) * a.bpm / 60 : Infinity; if (q <= b + span) return a.t + (q - b) * 60 / a.bpm; b += span; } return 0; };
    const bpmAt = t => { let b = T[0].bpm; for (const a of T) if (a.t <= t + 1e-6) b = a.bpm; return b; };
    /* the beats, bar by bar, to a little after the end */
    const beats = [], bars = [], endQ = qAt(last + 2.5);
    for (let s = 0; s < TS.length; s++) { const ts = TS[s], q0 = qAt(ts.t), q1 = s + 1 < TS.length ? qAt(TS[s + 1].t) : endQ + 8, barQ = ts.num * 4 / ts.den;
      for (let qb = q0; qb < q1 - 1e-6 && qb < endQ + barQ; qb += barQ) { const t0 = tAt(qb), L = barBeats(ts.num, ts.den, bpmAt(t0)), n = L.length; let qq = qb;
        bars.push({ t: t0, num: ts.num, den: ts.den, n });
        L.forEach((lq, k) => { const tb = tAt(qq), te = tAt(qq + lq); beats.push({ t: tb, d: te - tb, k, n, bar: bars.length - 1, sub: te - tb > 1.25 ? 2 : 1 }); qq += lq; }); } }
    /* how loud, round each moment (10 a second): the notes starting in the last 0.4 s and those still sounding, scaled so the
       loud passages come near 1; and how detached (the short notes' share) */
    const N = Math.ceil((last + 3) * 10) + 1, raw = new Float32Array(N), det = new Float32Array(N), cnt = new Float32Array(N);
    for (const n of notes) { const v = n.v / 127, i0 = Math.max(0, Math.floor(n.t * 10)), i1 = Math.min(N - 1, Math.ceil((n.t + n.d) * 10));
      for (let i = i0; i < Math.min(N, i0 + 4); i++) raw[i] += v; for (let i = i0; i <= i1; i++) raw[i] += 0.25 * v; const k = Math.min(N - 1, i0); det[k] += n.d < 0.16 ? 1 : 0; cnt[k] += 1; }
    const sorted = Array.from(raw).filter(x => x > 0).sort((a, b) => a - b), ref = sorted.length ? sorted[Math.floor(sorted.length * 0.9)] : 1;
    const loud = new Float32Array(N), sharp = new Float32Array(N);
    { let a = 0; for (let i = 0; i < N; i++) { a += (Math.min(1.2, raw[i] / ref) - a) * 0.25; loud[i] = a; } for (let i = N - 2; i >= 0; i--) loud[i] = Math.max(loud[i], loud[i + 1] * 0.93); }   // (smoothed; rising a little ahead of a loud passage)
    { for (let i = 0; i < N; i++) { let d = 0, c = 0; for (let k = Math.max(0, i - 15); k <= Math.min(N - 1, i + 15); k++) { d += det[k]; c += cnt[k]; } sharp[i] = c ? d / c : 0; } }
    /* the entries to cue: a track (or channel part) coming in after 3 s or more of rest */
    const entries = [], lastBy = new Map();
    for (const n of notes.slice().sort((a, b) => a.t - b.t)) { const p = lastBy.get(n.tr); if ((p == null && n.t > first + 1) || (p != null && n.t - p > 3)) { if (!entries.length || n.t - entries[entries.length - 1].t > 1.2) entries.push({ t: n.t, tr: n.tr }); }
      lastBy.set(n.tr, Math.max(p == null ? -9 : p, n.t + n.d)); }
    const at10 = (A, t) => { const x = Math.max(0, Math.min(N - 1.001, t * 10)), i = Math.floor(x), f = x - i; return A[i] * (1 - f) + A[i + 1] * f; };
    const accentV = 96, strikes = beats.filter(b => b.t >= first - 0.1 && b.t <= last + 0.2).map(b => { const L = at10(loud, b.t); return { t: b.t, d: b.d, art: b.k === 0 && L > 0.75 ? 'accent' : at10(sharp, b.t) > 0.5 ? 'staccato' : 'legato', v: Math.round(50 + 70 * Math.min(1, L)) }; });
    const counts = { legato: 0, staccato: 0, accent: 0 }; for (const s of strikes) counts[s.art]++;
    return { inst: 'conductor', family: 'conductor', notes: [], beats, bars, entries, loud, sharp, loudAt: t => at10(loud, t), sharpAt: t => at10(sharp, t),
      strikes, counts, accentV, first, start: first, last, end: last + 1.5, rest: [], pedals: [], cc: { 11: [], 64: [], 66: [], 67: [] }, duration: song.duration, tempos: song.tempos };
  }
  function conductor(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, B = plan.beats, PODIUM = o.podium ? 44 : 0;
    const MOODSIZE = { joyful: 1, energetic: 1.12, triumphant: 1.2, tender: 0.72, wistful: 0.7, melancholic: 0.75, tense: 0.85, aggressive: 1.22 };
    const base = () => ({ j: Object.assign({}, FOLK_ANIMS.charrasca.base, { hipL: -3, hipR: 3 }), turn: 0, x3: { noArmFix: 1 }, head: 'front' });
    person.lowPin = null; { const g = crowd.probe(person, base()).g; person.lowPin = g.low - PODIUM; }   // (standing on the podium: lifted onto it)
    const g00 = crowd.probe(person, base()).g, shY = g00.pts.shoulderR[1], st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } } }, prev = { L: null, R: null };
    const beatIx = t => { let lo = 0, hi = B.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (B[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
    const ictus = (b, S0) => { const P = PATTERNS[b.n] || PATTERNS[4], q = P[b.k % P.length]; return [q[0] * S0, q[1] * S0]; };
    const bez = (a, b, c, d, u) => { const v = 1 - u; return a.map((_, i) => v * v * v * a[i] + 3 * v * v * u * b[i] + 3 * v * u * u * c[i] + u * u * u * d[i]); };
    const t0 = plan.first, tEnd = plan.last, mdAt = t => (o.md && o.md.at ? o.md.at(t) : { mood: 'joyful', A: 0 });
    /* where the baton hand is in its pattern at t (x inward, y up, px about the pattern's middle), and the size used */
    function batonAt(t) {
      const i = beatIx(t); if (i < 0) return { p: [0, 0.3], S0: 20, b: null };
      const b = B[i], nb = B[i + 1] || b, u = Math.max(0, Math.min(1, (t - b.t) / Math.max(0.05, b.d))), L = plan.loudAt(t), md = mdAt(t), sh = plan.sharpAt(t);
      const S0 = (16 + 44 * Math.min(1, L)) * (MOODSIZE[md.mood] || 1), S1 = (16 + 44 * Math.min(1, plan.loudAt(nb.t))) * (MOODSIZE[mdAt(nb.t).mood] || 1);
      const a = ictus(b, S0), d = ictus(nb, S1), R = S0 * (0.5 + 0.3 * (1 - sh)) * (b.k === b.n - 1 ? 1.5 : 1), lat = (d[0] - a[0]) * 0.25;
      let p = bez(a, [a[0] + lat, a[1] + R], [d[0] - lat * 0.5, d[1] + R * (0.55 - 0.25 * sh)], d, u);
      if (b.sub > 1) p = [p[0], p[1] - S0 * 0.1 * Math.max(0, Math.sin(Math.PI * 2 * u)) * (u > 0.4 && u < 0.6 ? 1 : 0.3)];   // (slow: a small bounce at the half-beat)
      return { p, S0, b, u, L, sh };
    }
    function at(t) {
      const Q = base(), ex = o.express ? o.express.at(t) : null, md = mdAt(t), L = plan.loudAt(t);
      /* how far into the music: resting before (the hands lowered), raised to ready a beat and a half before the first note,
         beating, the cut-off at the end (a small loop closing into a stop), lowered after */
      const bi = beatIx(t0), beat0 = bi >= 0 ? B[bi].d : 0.5, ready = smooth((t - (t0 - beat0 * 2.2)) / (beat0 * 0.9)), done = smooth((t - (tEnd + 0.9)) / 0.8), on = Math.min(ready, 1 - done);
      const g = crowd.probe(person, Q).g, Rc = g.frames.chest, low = g.low;
      const BC = [-20, shY - 20 + 10 * Math.min(1, L), 62];   // (the pattern's middle: well out in front of the right side of the chest)
      let bt = batonAt(t); if (t < t0 - beat0 * 1.05) bt = { p: [0, (bt.S0 || 20) * 0.55], S0: bt.S0 || 20, b: null };   // (ready: the baton up, still)
      const cut = smooth((t - tEnd) / 0.35), loop = Math.max(0, Math.min(1, (t - tEnd) / 0.6));
      let bp = bt.p; if (cut > 0) bp = [bp[0] * (1 - cut) + Math.sin(loop * Math.PI * 2) * 10 * cut, bp[1] * (1 - cut) + (Math.cos(loop * Math.PI * 2) - 1) * 8 * cut];
      const restR = [-20, shY - 118, 22], HR = [BC[0] + bp[0], BC[1] + bp[1], BC[2] + 4 * Math.min(1, L)].map((v, k) => restR[k] + (v - restR[k]) * on);
      /* the baton hand: the baton pointing forward and a little in and up, the hand in line with it */
      const dirR = nrm([0.25, 0.22 + 0.1 * (bp[1] / Math.max(10, bt.S0 || 20)), 1]), HtR = HR, WtR = add(HtR, mul(dirR, -19));   // (person-local, as the shoulders)
      const vR = solveArmF(S, Rc, g.pts.shoulderR, -1, WtR, HtR, prev.R, [-0.6, 0.6, 0.4], [0.75, -0.6, -0.15]); vR.ws = 0; prev.R = vR; setArm(Q, 'R', vR);
      /* the left hand: a cue (pointing to the musician coming in), else mirroring the beat when loud, else palm up for a
         swell or palm down for a hush, else resting by the waist */
      let cue = null, cw = 0; for (const e of plan.entries) { if (e.t - 0.75 > t) break; const w = smooth((t - (e.t - 0.75)) / 0.35) * (1 - smooth((t - (e.t + 0.2)) / 0.4)); if (w > cw) { const at = o.cueAt ? o.cueAt(e.tr) : null; if (at) { cw = w; cue = at; } } }
      const dL = plan.loudAt(t + 0.8) - plan.loudAt(t - 0.4), mir = smooth((L - 0.62) / 0.25) * on, swell = smooth((dL - 0.18) / 0.15) * on, hush = smooth((-dL - 0.2) / 0.15) * on * (1 - mir);
      const restL = [20, shY - 118, 22], mirP = [-BC[0] - bp[0] * 0.9, BC[1] + bp[1] * 0.9, BC[2]], swellP = [24, shY - 36 + 44 * smooth((t * 0.7) % 1), 58], hushP = [22, shY - 22 - 32 * smooth((t * 0.8) % 1), 60];
      let cueP = null; if (cue) { const f = person.facing * Math.PI / 180, dx = cue.x - person.x, dz = cue.z - person.z, lx = dx * Math.cos(f) - dz * Math.sin(f), lz = dx * Math.sin(f) + dz * Math.cos(f), dd = nrm([lx, 0.15, Math.max(0.2, lz)]);
        cueP = add(g.pts.shoulderL, mul(dd, 58)); }
      const W = [['rest', Math.max(0.05, 1 - mir - swell - hush - cw), restL], ['mirror', mir * (1 - cw), mirP], ['swell', swell * (1 - cw), swellP], ['hush', hush * (1 - cw), hushP], ['cue', cw, cueP]].filter(w => w[2] && w[1] > 0);
      const sw = W.reduce((s, w) => s + w[1], 0), HL = [0, 1, 2].map(k => W.reduce((s, w) => s + w[2][k] * w[1], 0) / sw), top = W.reduce((m, w) => w[1] > m[1] ? w : m, W[0]);
      const palmL = top[0] === 'swell' ? [0, 1, 0.2] : top[0] === 'hush' ? [0, -1, 0.3] : top[0] === 'cue' ? [0, -0.6, 0.6] : top[0] === 'mirror' ? [-0.5, -0.5, 0.5] : [-1, 0, 0.2];
      const HtL = HL, fwd = top[0] === 'rest' ? [0, -1, 0.25] : top[0] === 'cue' && cueP ? nrm(sub(cueP, g.pts.shoulderL)) : [0.05, 0.25, 1], WtL = add(HtL, mul(nrm(fwd), -19));
      const vL = solveArmF(S, Rc, g.pts.shoulderL, 1, WtL, HtL, prev.L, nrm(palmL), [0.6, -0.75, -0.2]); vL.ws = 0; prev.L = vL; setArm(Q, 'L', vL);
      Q.held = { left: top[0] === 'cue' ? 'hand_point' : top[0] === 'rest' ? 'hand_rest' : 'hand_open', right: 'baton' };
      /* the body: leaning in as it gets louder (more when the mood is fierce or triumphant, less when tender), turned a
         little toward the beat's side and toward a cue, the head with the face's prosody and toward the cue */
      const fierce = md.mood === 'aggressive' || md.mood === 'triumphant' ? 1.4 : md.mood === 'tender' || md.mood === 'wistful' ? 0.6 : 1;
      Q.x3.torsoTilt = (2 + 7 * Math.min(1, L) * fierce) * on - (ex ? ex.torso * 0.5 : 0); Q.x3.bodyTilt = 0;
      const cueYaw = cue ? Math.max(-35, Math.min(35, Math.atan2(cueP[0], cueP[2]) * 180 / Math.PI)) : 0;
      Q.x3.torsoTwist = (-bp[0] * 0.08 * on + cueYaw * 0.35 * cw); Q.x3.headYaw = cueYaw * 0.55 * cw + (ex && ex.headYaw ? ex.headYaw : 0);
      Q.x3.neckFlex = (ex ? -ex.neck * 0.7 : 0) - 3; Q.x3.headTilt = ex ? ex.headTilt : 0;
      const b = bt.b; st.now = { R: { art: b && on > 0.5 ? (plan.sharpAt(t) > 0.5 ? 'staccato' : 'legato') : null, notes: b && on > 0.5 ? [{ key: 0, label: 'beat ' + (b.k + 1) + ' of ' + b.n + ' (' + (plan.bars[b.bar] ? plan.bars[b.bar].num + '/' + plan.bars[b.bar].den : '') + ')' }] : [] },
        L: { art: null, notes: on > 0.5 ? [{ key: 0, label: top[0] === 'cue' ? 'a cue' : top[0] === 'mirror' ? 'with the beat (loud)' : top[0] === 'swell' ? 'palm up: louder' : top[0] === 'hush' ? 'palm down: softer' : 'resting' }] : [] } };
      st.pose = Q; return Q; }
    person.action = () => st.pose || at(0); at(0);
    return { at, get now() { return st.now; }, get feet() { return null; }, dispose() { person.lowPin = null; } };
  }

  /* ══ the harp: a pedal harp, 47 strings, C1 to G7 (the C strings red, the F strings blue), standing on three little legs
     (two splayed out at the back, under the soundbox, one straight at the front, under the column). Between pieces it stands
     upright in front of the harpist; as the music starts she tilts it back onto her right shoulder (it rocks on its back
     legs, the front one lifting), the shoulder block (where the neck meets the soundbox) resting at her shoulder.
     harpModel(Sy, Sz, standH): its parts in its own frame (x across, y up, z forward, the origin between the back feet),
     sized so that tilted back by TILT the shoulder block is at shoulder height Sy (and Sz forward); where it stands (T), and
     at(k) its strings' ends and pluck points tilted by k × TILT (player px, y up from the floor). Standing, on a stand standH high. */
  /* proportions after a concert harp in playing position, seen from the side (a photograph measured, its floor and the
     player's shoulder as the two references): photo points (x toward the player, y down, 3× pixels), scaled so the player's
     shoulder matches. Strings almost upright, leaning a little toward the player at the top; the column nearly upright in
     play; the soundbox's foot set into the base; the shoulder block (where the neck meets the soundbox) a little above the
     player's shoulder, along the soundbox's line. */
  const HPH = { floor: 1100, shoulder: [615, 545], colFoot: [165, 940], colTop: [235, 100], crown: 70,
    board: [[220, 965], [545, 495]], back: [[300, 1045], [600, 520]], block: [585, 440],
    neckLow: [[250, 240], [300, 230], [360, 260], [420, 330], [470, 410], [520, 450], [555, 470], [585, 452]],
    neckTop: [[262, 108], [330, 122], [390, 168], [440, 238], [480, 318], [530, 383], [575, 412], [600, 425]],
    base: { x0: 60, x1: 300, top: 935 } };
  const HARP_X = -6, HARP_TILT = 10 * Math.PI / 180, HARP_ROLL = 5.4 * Math.PI / 180;
  const lerp3v = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  function harpModel(Sy, Sz, standH, dz) {
    const s = (Sy - standH) / (HPH.floor - HPH.shoulder[1]), Z = x => (HPH.shoulder[0] - x) * s + Sz + (dz || 0), Y = y => (HPH.floor - y) * s;
    const ph = q => [0, Y(q[1]), Z(q[0])], lerp3 = (a, b, u) => [0, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    /* the photo is the harp in play; at rest it stands with its column upright: the photo's points turned forward on the back
       feet by the column's lean (the base drawn level in either case) */
    const baseTop = Y(HPH.base.top), Bz1 = Z(HPH.base.x0), bkPh = HPH.back.map(ph), bdPh = HPH.board.map(ph);
    const cutAt = (L, y) => { const u = (y - L[0][1]) / (L[1][1] - L[0][1]); return lerp3(L[0], L[1], Math.max(0, u)); };
    const Bz0 = Math.min(cutAt(bkPh, baseTop - 2)[2] - 4, Z(HPH.base.x1)), P = [0, 0, Bz0 + 8];   // (the back feet: the pivot it tilts on)
    const cf = ph(HPH.colFoot), ct = ph(HPH.colTop), lean = Math.atan2(-(ct[2] - cf[2]), ct[1] - cf[1]);
    const up = q => { const r = sub(q, P), c = Math.cos(lean), sn = Math.sin(lean); return add(P, [0, r[1] * c - r[2] * sn, r[1] * sn + r[2] * c]); }, pt = q => up(ph(q));
    const board = HPH.board.map(pt), back = HPH.back.map(pt);
    const fb0 = cutAt(board, baseTop - 2), bb0 = cutAt(back, baseTop - 2);
    /* the shoulder block: on the soundbox's top end, carrying it on along its line */
    const axis = nrm(sub(board[1], board[0])), fw = nrm([0, -axis[2], axis[1]]).map((v, k) => v * (axis[1] > 0 ? 1 : -1)), topMid = mul(add(board[1], back[1]), 0.5), depthTop = len(sub(board[1], back[1]));
    const block = add(topMid, mul(axis, 13)), blockD = depthTop + 4;
    /* the neck: its upper and lower edges from the photo, from inside the column to the block's upper front */
    const colZ = pt(HPH.colTop)[2], colTop = Y(HPH.colTop[1]) * 0 + up(ph(HPH.colTop))[1], crownY = colTop + (Y(HPH.crown) - Y(HPH.colTop[1]));
    const neckTop = [[0, colTop - 4, colZ + 4]].concat(HPH.neckTop.slice(0, 6).map(pt), [add(block, add(mul(axis, 12), mul(fw, 2)))]);
    const neckLow = [[0, colTop - 46, colZ + 4]].concat(HPH.neckLow.slice(0, 6).map(pt), [add(block, add(mul(axis, -2), mul(fw, blockD / 2 - 1)))]);
    const smooth3 = (A, n) => { const out = []; for (let i = 0; i < n; i++) { const t = i / (n - 1) * (A.length - 1), k = Math.min(A.length - 2, Math.floor(t)), f = t - k, p0 = A[Math.max(0, k - 1)], p1 = A[k], p2 = A[k + 1], p3 = A[Math.min(A.length - 1, k + 2)];
      out.push([0, 1, 2].map(c => 0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * f + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * f * f + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * f * f * f))); } return out; };
    const nTop = smooth3(neckTop, 40), nLow = smooth3(neckLow, 40);
    const along = (A, z) => { for (let i = 1; i < A.length; i++) { const a = A[i - 1], b = A[i]; if ((z - a[2]) * (z - b[2]) <= 0) { const u = (z - a[2]) / ((b[2] - a[2]) || 1); return a[1] + (b[1] - a[1]) * u; } } return z > A[0][2] ? A[0][1] : A[A.length - 1][1]; };
    /* the strings: upright at rest, from the soundboard up to the neck's lower edge */
    const N = 47, bot = [], top = [], pk = [];
    for (let i = 0; i < N; i++) { const u = i / (N - 1), b = lerp3(board[0], board[1], 0.03 + u * 0.93), tp = [0, along(nLow, b[2]) - 1, b[2]], L = tp[1] - b[1];
      bot.push(b); top.push(tp); pk.push(lerp3(b, tp, Math.max(0.3, Math.min(0.5, 84 / Math.max(1, L))))); }   // (the long strings plucked a third of the way up, the short ones near their middle)
    const col = [[0, baseTop - 2, colZ], [0, colTop, colZ]];
    /* rest → play: tilted back on its back feet (the front foot lifting), and leaning onto the right shoulder */
    const rot = (p, k) => { const q = sub(p, P), a = -HARP_TILT * k, r = HARP_ROLL * k;
      const y1 = q[1] * Math.cos(a) - q[2] * Math.sin(a), z1 = q[1] * Math.sin(a) + q[2] * Math.cos(a), x1 = q[0];
      return add([HARP_X, standH, 0], add(P, [x1 * Math.cos(r) - y1 * Math.sin(r), x1 * Math.sin(r) + y1 * Math.cos(r), z1])); };
    return { N, bot, top, pk, board, back, fb0, bb0, baseTop, Bz0, Bz1, nTop, nLow, col, crownY, block, blockD, axis, fw, P, s, standH, place: rot,
      at: k => ({ pk: pk.map(p => rot(p, k)), bot: bot.map(p => rot(p, k)), top: top.map(p => rot(p, k)) }) };
  }
  const harpString = k => { const L = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][k % 12]; return Math.max(0, Math.min(46, (Math.floor(k / 12) - 2) * 7 + L)); };
  function analyzeHarp(song, o) {
    o = o || {}; const notes = pick(song, o), accentV = accentOf(notes);
    for (const n of notes) { n.key = n.n; while (n.key < 24) n.key += 12; while (n.key > 103) n.key -= 12; n.s = harpString(n.key); }
    const groups = []; for (const n of notes) { const g = groups[groups.length - 1]; if (g && n.t - g.t < 0.035) g.notes.push(n); else groups.push({ t: n.t, notes: [n] }); }
    const pos = { L: 14, R: 30 }, busy = { L: -9, R: -9 }, strikes = { L: [], R: [] }, counts = { legato: 0, staccato: 0, accent: 0 };
    groups.forEach((g, gi) => { const ns = g.notes.slice().sort((a, b) => a.s - b.s), ss = ns.map(n => n.s), next = groups[gi + 1], ioi = next ? next.t - g.t : 9;
      for (const n of ns) { n.art = artOf(n, ioi, accentV); counts[n.art]++; }
      let parts;
      if (ss[ss.length - 1] - ss[0] <= 9 && ns.length <= 4) {   // one hand can take it: the nearer, the lower notes to the left hand
        const c = (ss[0] + ss[ss.length - 1]) / 2, cost = H => Math.abs(c - pos[H]) + (H === 'L' ? Math.max(0, c - pos.R) * 2 : Math.max(0, pos.L - c) * 2) + (g.t - busy[H] < 0.09 ? 20 : 0);
        parts = cost('L') <= cost('R') ? { L: ns, R: [] } : { L: [], R: ns }; }
      else { let cut = 1, gap = -1; for (let i = 1; i < ns.length; i++) if (ss[i] - ss[i - 1] > gap) { gap = ss[i] - ss[i - 1]; cut = i; }   // two hands: split at the widest gap
        parts = { L: ns.slice(0, cut).slice(0, 4), R: ns.slice(cut).slice(-4) }; }
      for (const H of ['L', 'R']) { const P = parts[H]; if (!P.length) continue; const sMean = P.reduce((m, n) => m + n.s, 0) / P.length;
        strikes[H].push({ t: g.t, d: Math.max(...P.map(n => n.d)), notes: P, s: sMean, art: P.some(n => n.art === 'accent') ? 'accent' : P.every(n => n.art === 'staccato') ? 'staccato' : 'legato', v: Math.max(...P.map(n => n.v)) });
        pos[H] = sMean; busy[H] = g.t; }
      if (pos.L > pos.R - 3) { const m = (pos.L + pos.R) / 2; pos.L = m - 1.5; pos.R = m + 1.5; } });
    const first = notes.length ? notes[0].t : 0, last = notes.reduce((m, n) => Math.max(m, n.t + n.d), 0), rest = others(song, o);
    return { inst: 'harp', family: 'harp', notes, strikes, counts, accentV, first, start: Math.min(first, rest.length ? rest[0].t : first), last, end: Math.max(last, rest.reduce((m, n) => Math.max(m, n.t + n.d), 0)), rest, pedals: [], duration: song.duration, tempos: song.tempos };
  }
  const HARP_SIT = { root: 0, pelvis: 0, torso: -2, neck: -8, hipL: 84, kneeL: -80, ankleL: 88, hipR: 84, kneeR: -80, ankleR: 88 }, HARP_SITX = { hipLSwing: 19, hipRSwing: -19 };   // (the knees either side of the soundbox)
  const HARP_STAND = { root: 0, pelvis: 0, torso: -3, neck: -10, hipL: 0, kneeL: -2, ankleL: 92, hipR: 4, kneeR: -4, ankleR: 90 };
  function harpist(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, scene = o.scene, stand = !!o.stand, B0 = Object.assign({}, stand ? HARP_STAND : HARP_SIT), X0 = stand ? {} : HARP_SITX;
    person.lowPin = null; const gB = crowd.probe(person, { j: Object.assign({}, B0), turn: -90, x3: Object.assign({}, X0) }).g; person.lowPin = gB.low;
    const hipY = -gB.low, Sy = gB.pts.shoulderR[1] - gB.low, Sz = gB.pts.shoulderR[2], standH = stand ? Math.max(0, Sy - 196) : 0;
    /* the soundbox's back resting against the front of the right shoulder */
    const HM1 = harpModel(Sy, Sz, standH, 0), bk = HM1.back.map(q => HM1.place(q, 1)), ub = (Sy - bk[0][1]) / (bk[1][1] - bk[0][1]), zb = bk[0][2] + (bk[1][2] - bk[0][2]) * ub;
    const HM2 = harpModel(Sy, Sz, standH, Sz + 21 - zb), G = HM2.at(1), LEG = legLenOf(crowd, person, B0, X0);
    /* the tilt: back onto the shoulder as the music starts, upright again after it ends (and in a long rest) */
    const tiltAt = t => { const a = plan.first, b = plan.last; if (!plan.notes.length) return 0; return smooth((t - (a - 1.35)) / 0.95) * (1 - smooth((t - (b + 1.2)) / 1.2)); };   // (within the moment before the first note the page leaves for the hands)
    /* each hand's path: onto the strings a moment before (the fingers placed), the pluck (the fingers close into the palm, the
       hand drawing out from the strings), then off and over to the next; at rest by the sides of the strings, or on the lap */
    const REST = stand ? { L: [28, hipY - 26, 12], R: [-44, hipY - 26, 10] } : { L: [22, hipY + 14, 44], R: [-44, hipY + 16, 38] };   // (the right hand outside the soundbox, on the thigh's far side)
    const at3 = (H, sMean, out) => { const i = Math.max(0, Math.min(46, sMean)), a = Math.floor(i), f = i - a, A = G.pk[a], B = G.pk[Math.min(46, a + 1)], sd = H === 'L' ? 1 : -1;
      return [A[0] + (B[0] - A[0]) * f + sd * (8 + (out || 0)), A[1] + (B[1] - A[1]) * f - 3, A[2] + (B[2] - A[2]) * f]; };
    const paths = {};
    for (const H of ['L', 'R']) { const A = [{ t: -99, p: REST[H] }], St = plan.strikes[H];
      St.forEach((s, i) => { const prev = St[i - 1], gap = s.t - (prev ? prev.t + Math.min(prev.d, 0.4) : -9), place = Math.min(0.14, Math.max(0.05, gap * 0.4));
        if (gap > 2.2) { A.push({ t: (prev ? prev.t + 0.5 : -1), p: REST[H] }, { t: s.t - 0.9, p: REST[H] }); }
        else if (prev && Math.abs(prev.s - s.s) > 2 && gap > 0.12) { const m = at3(H, (prev.s + s.s) / 2, 10); m[1] += 4; A.push({ t: s.t - place - Math.min(0.12, gap * 0.3), p: m }); }   // (over, clear of the strings)
        A.push({ t: s.t - place, p: at3(H, s.s, 1.5), e: 'io' }, { t: s.t, p: at3(H, s.s, 0), e: 'in', hit: s }, { t: s.t + 0.07, p: add(at3(H, s.s, s.art === 'accent' ? 11 : 7), [0, 3, 0]), e: 'out' }); });
      const lk = A[A.length - 1]; A.push({ t: lk.t + 0.6, p: lk.p }, { t: lk.t + 1.6, p: REST[H] }); paths[H] = order3(A); }
    /* the harp, drawn in its own frame: rollG (its lean onto the shoulder) holding tiltG (forward, at rest), holding the
       parts (play frame, from its back feet); the base in a group of its own, its front lifted in play */
    let kit = null, rollG = null, tiltG = null, baseG = null, lines = null, lcol = null; const base = [];
    if (THREE && scene) { kit = propKit(THREE, scene); rollG = new THREE.Group(); tiltG = new THREE.Group(); baseG = new THREE.Group(); kit.root.add(rollG); rollG.add(tiltG); tiltG.add(baseG);
      const H = HM2, R = p => sub(p, H.P);   // (relative to the back feet)
      const wood = kit.mat(0xd9b07a, { shininess: 45, specular: 0x664422 }), gold = kit.mat(0xd4a537, { shininess: 90, specular: 0xfff1c0 }), board = kit.mat(0xe8c890, { shininess: 30 }), dark = kit.mat(0x3a2418);
      const slab = (par, a, b, w, d, m) => { const L = len(sub(b, a)) + 0.5, x = kit.add(par, new THREE.BoxGeometry(w, L, d), m); kit.aim(x, a, b); x.position.set(...mul(add(a, b), 0.5)); return x; };
      /* the base, its pedals, its three legs (the back two splayed out behind, the front one straight) */
      const bz0 = H.Bz0 - H.P[2], bz1 = H.Bz1 - H.P[2], bt = H.baseTop, LG = 14;
      kit.box(baseG, [0, (LG + bt) / 2, (bz0 + bz1) / 2], [44, bt - LG, bz1 - bz0], wood); kit.box(baseG, [0, bt - 2, (bz0 + bz1) / 2], [48, 4, bz1 - bz0 + 4], gold);
      for (let i = 0; i < 7; i++) { const sx = i < 3 ? -1 : 1, k2 = i < 3 ? i : i - 3; kit.box(baseG, [sx * (25 + 1), LG + 6, bz1 - 18 - k2 * 9], [6, 2.4, 3], gold); }
      for (const sx of [-1, 1]) { const a = [sx * 15, LG + 1, 6], f = [sx * 24, 0.6, -6]; kit.cyl(baseG, a, f, 1.7, 1.6, dark, 8); kit.add(baseG, new THREE.SphereGeometry(2.4, 8, 6), dark).position.set(...f); }
      { const a = [0, LG + 1, bz1 - 16], f = [0, 0.6, bz1 - 16]; kit.cyl(baseG, a, f, 1.7, 1.6, dark, 8); kit.add(baseG, new THREE.SphereGeometry(2.4, 8, 6), dark).position.set(...f); }
      baseG.userData.front = bz1;
      /* the column (upright at rest) and its crown */
      kit.cyl(tiltG, R(H.col[0]), R(H.col[1]), 10, 8, wood, 16); for (const u of [0.04, 0.1, 0.88, 0.95]) { const c = kit.add(tiltG, new THREE.CylinderGeometry(12, 12, 5, 16), wood); c.position.set(...R(lerp3v(H.col[0], H.col[1], u))); }
      const cr = kit.add(tiltG, new THREE.CylinderGeometry(13, 8, (H.crownY - H.col[1][1]) + 8, 16), wood); cr.position.set(...R([0, (H.crownY + H.col[1][1]) / 2, H.col[1][2]]));
      /* the soundbox, one piece: from the base's top up to the shoulder block, the soundboard its front face, widening to the bass */
      { const SEG = 20, vs = [], idx = [], ring = [];
        for (let i = 0; i <= SEG; i++) { const u = i / SEG, F = R(lerp3v(H.fb0, H.board[1], u)), Kp = R(lerp3v(H.bb0, H.back[1], u)), w = (40 - 22 * u) / 2, o = vs.length / 3;
          vs.push(-w, F[1], F[2], w, F[1], F[2], w, Kp[1], Kp[2], -w, Kp[1], Kp[2]); ring.push(o); }
        const front = [], body = [];
        for (let i = 0; i < SEG; i++) { const a = ring[i], b = ring[i + 1];
          const q = (p0, p1, p2, p3, L) => L.push(p0, p1, p2, p0, p2, p3);
          q(a, a + 1, b + 1, b, front); q(a + 1, a + 2, b + 2, b + 1, body); q(a + 2, a + 3, b + 3, b + 2, body); q(a + 3, a, b, b + 3, body); }
        const a = ring[0]; body.push(a, a + 3, a + 2, a, a + 2, a + 1);   // (its foot, in the base)
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3)); geo.setIndex(front.concat(body)); geo.addGroup(0, front.length, 1); geo.addGroup(front.length, body.length, 0); geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, [wood, board]); wood.side = board.side = THREE.DoubleSide; tiltG.add(m); kit.add(tiltG, new THREE.BufferGeometry(), wood).visible = false; }
      /* the shoulder block, on the soundbox's top end */
      { const blk = kit.add(tiltG, new THREE.BoxGeometry(24, 28, H.blockD), gold), c = R(H.block); kit.aim(blk, sub(c, H.axis), add(c, H.axis)); blk.position.set(...c); }
      /* the neck: one smooth S, its outline the photo's upper and lower edges, from inside the column to the block */
      { const sh = new THREE.Shape(), T2 = H.nTop.map(R), L2 = H.nLow.map(R); sh.moveTo(T2[0][2], T2[0][1]); for (const q of T2.slice(1)) sh.lineTo(q[2], q[1]); for (const q of L2.slice().reverse()) sh.lineTo(q[2], q[1]); sh.closePath();
        const geo = new THREE.ExtrudeGeometry(sh, { depth: 11, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 1.2, bevelSegments: 2, curveSegments: 4 }); geo.rotateY(-Math.PI / 2); geo.translate(5.5, 0, 0);
        kit.add(tiltG, geo, wood); }
      const pos = new Float32Array(H.N * 6); lcol = new Float32Array(H.N * 6);
      for (let i = 0; i < H.N; i++) { pos.set([...R(H.bot[i]), ...R(H.top[i])], i * 6); base.push(new THREE.Color(i % 7 === 0 ? '#c0392b' : i % 7 === 3 ? '#2f4f9f' : '#e8dcc0')); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(lcol, 3));
      lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true })); tiltG.add(lines);
      if (standH > 1) { const zc = (H.Bz0 + H.Bz1) / 2, zl = H.Bz1 - H.Bz0 + 16; for (const [dx, dz] of [[-20, -zl / 2 + 6], [20, -zl / 2 + 6], [-20, zl / 2 - 6], [20, zl / 2 - 6]]) kit.cyl(null, [HARP_X + dx, 0, zc + dz], [HARP_X + dx, standH, zc + dz], 2.4, 2.4, dark, 8); kit.box(null, [HARP_X, standH - 2, zc], [52, 4, zl], dark); } }
    const TINT = THREE ? { L: new THREE.Color('#4f9dff'), R: new THREE.Color('#ff9440') } : null;
    const st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } }, prev: { L: null, R: null } };
    const NN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], nm = k => NN[k % 12] + (Math.floor(k / 12) - 1);
    function at(t) {
      const j = Object.assign({}, B0), x3 = Object.assign({}, X0), k = tiltAt(t), hp = { L: pathAt3(paths.L, t), R: pathAt3(paths.R, t) };
      /* tilting it back: the right hand on the column side of the soundbox pulling it in (while it moves) */
      if (k > 0.02 && k < 0.98) { const pull = HM2.place(lerp3v(HM2.back[0], HM2.back[1], 0.62), k); hp.R = { p: [pull[0] - 10, pull[1], pull[2] - 4], a: null }; }   // (the right hand on the soundbox, drawing it in)
      let acc = 0; for (const H of ['L', 'R']) { const h = hp[H].a && hp[H].a.hit; if (h && h.art === 'accent') acc = Math.max(acc, Math.exp(-(t - h.t) / 0.25)); }
      const reach = Math.max(hp.L.p[2], hp.R.p[2]); j.torso = B0.torso - 3 * acc - 4 * smooth((reach - 70) / 50); x3.headYaw = 14; x3.headTilt = -3;   // (leaning in to reach the bass strings; looking past the neck, at the strings)
      const shift = sway(x3, 2 * Math.sin(t * 0.9) * k, stand, LEG);
      { const ex = o.express ? o.express.at(t) : null; if (ex) { j.neck += ex.neck * 0.5; j.torso += ex.torso * 0.4; x3.headTilt += ex.headTilt * 0.5; } }
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, low = g0.low;
      for (const [H, sd] of [['L', 1], ['R', -1]]) { const T = hp[H].p, Ht = [T[0], T[1] + low, T[2]], Wt = add(Ht, [sd * 9, -13, -9]);
        const v = solveArm(S, Rc, g0.pts['shoulder' + H], sd, Wt, Ht, st.prev[H], [-sd, 0.15, 0], [0.7, -0.7, -0.2]); st.prev[H] = v;
        j['shoulder' + H] = v.A; j['elbow' + H] = v.E; j['wrist' + H] = v.W; x3['shoulder' + H + 'Swing'] = v.sw; x3['arm' + H + 'Roll'] = v.rl; x3['wrist' + H + 'Roll'] = v.wr;
        const h = hp[H].a && hp[H].a.hit && t < hp[H].a.hit.t + hp[H].a.hit.d ? hp[H].a.hit : null;
        st.now[H] = { art: h ? h.art : null, notes: h ? h.notes.map(n => ({ key: n.key, label: nm(n.key) })) : [] }; }
      if (k > 0.02 && k < 0.98) st.now.R.notes = [{ key: 0, label: k < 0.5 && t < plan.first ? 'tilting the harp back' : 'standing the harp up' }];
      st.pose = { j, turn: -90, x3, head: 'left', shift }; st.tilt = k;
      if (kit && kit.place(person)) { rollG.position.set(...add(HM2.P, [HARP_X, HM2.standH, 0])); rollG.rotation.set(0, 0, HARP_ROLL * k); tiltG.rotation.set(-HARP_TILT * k, 0, 0); baseG.rotation.set(0, 0, 0);
        const lit = new Array(HM2.N).fill(null);
        for (const H of ['L', 'R']) for (let q = plan.strikes[H].length - 1; q >= 0; q--) { const s = plan.strikes[H][q]; if (s.t > t) continue; if (s.t + s.d + 2 < t) break; for (const n of s.notes) if (t < n.t + n.d && !lit[n.s]) lit[n.s] = [H, t - n.t]; }
        for (let i = 0; i < HM2.N; i++) { const c = base[i].clone(); if (lit[i]) c.lerp(TINT[lit[i][0]], 0.8 * Math.exp(-lit[i][1] * 1.5) + 0.2); lcol.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6); }
        lines.geometry.attributes.color.needsUpdate = true; }
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, get tilt() { return st.tilt; }, dispose() { if (kit) kit.dispose(); person.lowPin = null; }, model: HM2 };
  }

  /* ══ the accordions: a piano accordion and a button accordion (strapped to the chest: the treble end with its keys or
     buttons still, the bass end with the left hand under its strap drawing the bellows), a bandoneon and a concertina (held
     by both ends, under a strap each, both moving: on the knees sitting, in front of the chest standing). Sizes in px:
     H high, D deep, wT and wB the ends' widths, the bellows e0 (closed) … e1 (open); split: the notes below it are the
     left hand's (the bass buttons; on a bandoneon or a concertina, its left side) ══ */
  const ACCORDIONS = {
    accordion: { label: 'Piano accordion', kind: 'piano', H: 104, D: 44, wT: 24, wB: 24, e0: 20, e1: 78, split: 53, lo: 53, hi: 93, col: '#b03a2e', tone: 'accordion' },
    buttonaccordion: { label: 'Button accordion', kind: 'button', H: 100, D: 42, wT: 24, wB: 24, e0: 20, e1: 76, split: 53, lo: 53, hi: 93, col: '#1f3b70', tone: 'accordion' },
    bandoneon: { label: 'Bandoneon', kind: 'both', H: 62, D: 62, wT: 28, wB: 28, e0: 14, e1: 72, split: 57, lo: 36, hi: 93, col: '#1b1b1d', tone: 'bandoneon' },
    concertina: { label: 'Concertina', kind: 'both', hex: 1, H: 46, D: 46, wT: 22, wB: 22, e0: 10, e1: 50, split: 62, lo: 48, hi: 98, col: '#7a4a26', tone: 'concertina' } };
  function analyzeAccordion(song, o) {
    o = o || {}; const A = ACCORDIONS[o.id] ? o.id : 'accordion', C = ACCORDIONS[A], notes = pick(song, o), accentV = accentOf(notes);
    for (const n of notes) { n.key = n.n; while (n.key > C.hi) n.key -= 12; while (n.key < Math.min(C.lo, 24)) n.key += 12; n.side = n.key >= C.split ? 'R' : 'L'; }
    const counts = { legato: 0, staccato: 0, accent: 0 }; notes.forEach((n, i) => { const nx = notes.find((m, k) => k > i && m.t > n.t + 0.03); n.art = artOf(n, nx ? nx.t - n.t : 9, accentV); counts[n.art]++; });
    /* the bellows: drawn out while it plays, faster when it is loud, turned at either end of its travel or in a rest */
    const first = notes.length ? notes[0].t : 0, last = notes.reduce((m, n) => Math.max(m, n.t + n.d), 0), dt = 0.05, t0 = first - 1, E = [], turns = [];
    let ext = 0.25, dir = 1, quiet = 0, i0 = 0;
    for (let t = t0; t <= last + 1.5; t += dt) {
      while (i0 < notes.length && notes[i0].t + notes[i0].d < t - 2) i0++;
      let loud = 0; for (let k = i0; k < notes.length && notes[k].t <= t; k++) if (t < notes[k].t + notes[k].d) loud = Math.max(loud, notes[k].v / 127);
      quiet = loud ? 0 : quiet + dt;
      if (quiet >= 0.25 && ((dir > 0 && ext > 0.6) || (dir < 0 && ext < 0.4))) { dir = -dir; turns.push(t); quiet = -9; }
      ext += dir * (loud ? 0.1 + 0.32 * loud : 0) * dt;
      if (ext > 0.97) { ext = 0.97; dir = -1; turns.push(t); } else if (ext < 0.03) { ext = 0.03; dir = 1; turns.push(t); }
      E.push([ext, dir]); }
    const rest = others(song, o);
    return { inst: A, family: 'accordion', notes, counts, accentV, first, last, start: Math.min(first, rest.length ? rest[0].t : first), end: Math.max(last, rest.reduce((m, n) => Math.max(m, n.t + n.d), 0)), rest,
      bellows: { t0, dt, E, turns }, pedals: [], tone: C.tone, strikes: notes, duration: song.duration, tempos: song.tempos };
  }
  const ACC_STAND = { root: 0, pelvis: 0, torso: -2, neck: -10, hipL: 0, kneeL: -2, ankleL: 92, hipR: 4, kneeR: -4, ankleR: 90 };
  const ACC_SIT = { root: 0, pelvis: 0, torso: -4, neck: -12, hipL: 86, kneeL: -86, ankleL: 90, hipR: 86, kneeR: -84, ankleR: 88 };
  function accordionist(THREE, crowd, person, plan, o) {
    o = o || {}; const S = person.spec, scene = o.scene, stand = !!o.stand, C = ACCORDIONS[plan.inst], B0 = stand ? ACC_STAND : ACC_SIT, both = C.kind === 'both';
    person.lowPin = null; person.lowPin = crowd.probe(person, { j: Object.assign({}, B0), turn: -90 }).g.low; const LEG = legLenOf(crowd, person, B0, {});
    const N = plan.notes, BL = plan.bellows;
    const extAt = t => { const x = (t - BL.t0) / BL.dt, i = Math.max(0, Math.min(BL.E.length - 1, Math.floor(x))), j2 = Math.min(BL.E.length - 1, i + 1), f = Math.max(0, Math.min(1, x - i)); return BL.E.length ? BL.E[i][0] + (BL.E[j2][0] - BL.E[i][0]) * f : 0.3; };
    const dirAt = t => { const i = Math.max(0, Math.min(BL.E.length - 1, Math.floor((t - BL.t0) / BL.dt))); return BL.E.length ? BL.E[i][1] : 1; };
    /* where a note is played (the instrument's own frame: x to the player's left, y up, z forward, from its middle) */
    const W0 = C.wT, NW = (() => { let c = 0; for (let k = C.lo; k <= C.hi; k++) if (![1, 3, 6, 8, 10].includes(k % 12)) c++; return c; })();
    const whiteIdx = k => { let c = 0; for (let q = C.lo; q < k; q++) if (![1, 3, 6, 8, 10].includes(q % 12)) c++; return c; };
    const keyY = k => C.kind === 'piano' ? C.H / 2 - 7 - (whiteIdx(Math.max(C.lo, Math.min(C.hi, k))) + ([1, 3, 6, 8, 10].includes(k % 12) ? -0.5 : 0) + 0.5) * (C.H - 14) / NW
      : C.H / 2 - 6 - (Math.max(0, Math.min(1, (k - C.split) / Math.max(1, C.hi - C.split)))) * (C.H - 12);
    const bassY = k => both ? C.H / 2 - 6 - Math.max(0, Math.min(1, (k - C.lo) / Math.max(1, C.split - C.lo))) * (C.H - 12) : C.H / 2 - 9 - ((k % 12) * 7 % 12) * (C.H - 18) / 11;   // (the bass buttons by the circle of fifths)
    const ends = e => { const Lb = C.e0 + (C.e1 - C.e0) * e; return both ? { R: [-Lb / 2 - C.wT, -Lb / 2], L: [Lb / 2, Lb / 2 + C.wB], b: [-Lb / 2, Lb / 2] } : { R: [-34, -10], L: [-10 + Lb, -10 + Lb + C.wB], b: [-10, -10 + Lb] }; };
    const find = (A, t) => { let lo = 0, hi = A.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (A[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
    const side = { L: N.filter(n => n.side === 'L'), R: N.filter(n => n.side === 'R') };
    /* the mesh */
    let mesh = null;
    if (THREE && scene) { const root = new THREE.Group(); scene.add(root); const geos = [], mats = [], M = (c, x) => { const m = new THREE.MeshPhongMaterial(Object.assign({ color: c, shininess: 70 }, x || {})); mats.push(m); return m; };
      const add = (par, g, m) => { geos.push(g); const x = new THREE.Mesh(g, m); par.add(x); return x; };
      const body = M(C.col, { specular: 0x555555 }), trim = M(0xd8dde2, { shininess: 100, specular: 0xffffff }), fold = [M(0xf1eee4), M(0x1d1d20)], white = M(0xffffff), black = M(0x161616), pearl = M(0xf4f0e6);
      const endG = { R: new THREE.Group(), L: new THREE.Group() }, bel = new THREE.Group(); root.add(endG.R, endG.L, bel);
      const endBox = (g, w) => { if (C.hex) { const c = add(g, new THREE.CylinderGeometry(C.H / 2, C.H / 2, w, 6), body); c.rotation.z = Math.PI / 2; } else { add(g, new THREE.BoxGeometry(w, C.H, C.D), body); add(g, new THREE.BoxGeometry(w + 0.6, 2, C.D + 0.6), trim).position.y = C.H / 2 - 1; } };
      endBox(endG.R, C.wT); endBox(endG.L, C.wB);
      const keys = {}, bass = {};
      if (C.kind === 'piano') for (let k = C.lo; k <= C.hi; k++) { const blk = [1, 3, 6, 8, 10].includes(k % 12), m = (blk ? black : white).clone(); mats.push(m); const y = keyY(k), kx = add(endG.R, new THREE.BoxGeometry(blk ? 5 : 3, blk ? 3.2 : (C.H - 14) / NW - 0.5, blk ? 9 : 15), m);
        kx.position.set(-C.wT / 2 - (blk ? 2.6 : 1.5), y, -C.D / 2 + (blk ? 6 : 9)); keys[k] = { m, base: m.color.clone() }; }
      else { const ks = both ? [] : null; for (let k = C.split; k <= C.hi; k += 1) { const m = pearl.clone(); mats.push(m); const b = add(endG.R, new THREE.CylinderGeometry(2.2, 2.2, 2, 10), m); b.rotation.z = Math.PI / 2; const row = k % 3; b.position.set(-C.wT / 2 - 1, keyY(k), -C.D / 2 + 8 + row * 8 + (both ? 6 : 0)); keys[k] = { m, base: m.color.clone() }; } }
      for (let k = both ? C.lo : 0; k < (both ? C.split : 12); k++) { const m = pearl.clone(); mats.push(m); const b = add(endG.L, new THREE.CylinderGeometry(2.2, 2.2, 2, 10), m); b.rotation.z = Math.PI / 2; b.position.set(C.wB / 2 + 1, bassY(k), both ? -C.D / 2 + 10 + (k % 3) * 9 : -C.D / 2 + 12 + (k % 2) * 9); bass[k] = { m, base: m.color.clone() }; }
      const NF = 12, folds = []; for (let i = 0; i < NF; i++) { const g = C.hex ? new THREE.CylinderGeometry(C.H / 2 * (i % 2 ? 0.9 : 0.97), C.H / 2 * (i % 2 ? 0.9 : 0.97), 1, 6) : new THREE.BoxGeometry(1, C.H * (i % 2 ? 0.92 : 0.98), C.D * (i % 2 ? 0.92 : 0.98)); const f = add(bel, g, fold[i % 2]); if (C.hex) f.rotation.z = Math.PI / 2; folds.push(f); }
      for (const g of [endG.L, endG.R]) { const s = add(g, new THREE.BoxGeometry(2, C.H * 0.5, 8), M(0x6b4a2a)); s.position.set(g === endG.L ? C.wB / 2 + 2.5 : -C.wT / 2 - (both ? 2.5 : 0), 0, both ? 0 : 6); if (!both && g === endG.R) s.visible = false; }   // (the straps the hands go under)
      const K = global.HouseCharacterThree.METRES_PER_PX, m4 = new THREE.Matrix4(), TINT = { L: new THREE.Color('#4f9dff'), R: new THREE.Color('#ff9440') };
      mesh = { update(person, O, R, e, on) { const pl = person.placed; if (!pl) { root.visible = false; return; } root.visible = true;
          const W2 = v => [v[0] * pl.cy + v[2] * pl.sy, v[1], -v[0] * pl.sy + v[2] * pl.cy], w = global.HouseCharacterThree.toWorld(pl, O);
          m4.makeBasis(new THREE.Vector3(...W2(R[0])), new THREE.Vector3(...W2(R[1])), new THREE.Vector3(...W2(R[2]))); root.quaternion.setFromRotationMatrix(m4); root.position.set(...w); root.scale.setScalar(K);
          const E2 = ends(e); endG.R.position.x = (E2.R[0] + E2.R[1]) / 2; endG.L.position.x = (E2.L[0] + E2.L[1]) / 2; const b0 = E2.b[0], bw = (E2.b[1] - E2.b[0]) / NF;
          folds.forEach((f, i) => { f.position.x = b0 + bw * (i + 0.5); if (C.hex) f.scale.y = bw; else f.scale.x = bw; });
          for (const k in keys) keys[k].m.color.copy(keys[k].base); for (const k in bass) bass[k].m.color.copy(bass[k].base);
          for (const n of on) { const q = n.side === 'R' ? keys[n.key] : bass[both ? n.key : n.key % 12]; if (q) q.m.color.lerp(TINT[n.side], 0.8); } },
        dispose() { scene.remove(root); for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); } }; }
    const st = { pose: null, now: { L: { art: null, notes: [] }, R: { art: null, notes: [] } }, prev: { L: null, R: null } };
    const NN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], nm = k => NN[k % 12] + (Math.floor(k / 12) - 1);
    function at(t) {
      const j = Object.assign({}, B0), x3 = {}, e = extAt(t), shift = sway(x3, 2.4 * Math.sin(t * 1.2), stand, LEG);
      { const ex = o.express ? o.express.at(t) : null; if (ex) { j.neck += ex.neck * 0.6; j.torso += ex.torso * 0.5; x3.headTilt = ex.headTilt; } }
      x3.headYaw = both ? 0 : -8; x3.torsoTilt = (x3.torsoTilt || 0) + (both ? 0 : (e - 0.4) * 4);   // (the body leaning a little with the bellows)
      const g0 = crowd.probe(person, { j, turn: -90, x3 }).g, Rc = g0.frames.chest, P = g0.pts, low = g0.low;
      let O, R;
      if (!both || stand) { R = Rc.map(r => r.slice()); O = add(add(P.sternum, mul(Rc[2], C.D / 2 + 10)), mul(Rc[1], -(C.H / 2) + (both ? -18 : 26))); }   // (strapped high: its top at the collarbone)
      else { R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; O = [0, P.hipL[1] + 14 + C.H / 2, 46]; }   // (on the knees)
      const toP = v => [0, 1, 2].map(k => O[k] + R[0][k] * v[0] + R[1][k] * v[1] + R[2][k] * v[2]), E2 = ends(e), on = [];
      for (const [H, sd] of [['L', 1], ['R', -1]]) { const A = side[H], i = find(A, t), cur = A[i], nxt = A[i + 1], sounding = cur && t < cur.t + cur.d;
        let tgt = cur || nxt, k = 0; if (cur && nxt) { const w = Math.min(0.12, Math.max(0.04, nxt.t - cur.t - Math.min(cur.d, nxt.t - cur.t))); k = smooth((t - (nxt.t - w)) / w); }
        const y0 = tgt ? (H === 'R' ? keyY(tgt.key) : bassY(tgt.key)) : 0, y1 = nxt ? (H === 'R' ? keyY(nxt.key) : bassY(nxt.key)) : y0, y = lerp(y0, y1, k);
        const press = sounding && k < 0.5 ? 1.6 : 0, face = H === 'R' ? E2.R[0] : E2.L[1];
        let hand, wr; if (H === 'R') { hand = [face - 7 + press, y, -C.D / 2 + (both ? 18 : 6)]; wr = [face - 16, y - 8, -C.D / 2 - 6]; } else { hand = [face + 7 - press, y, both ? 0 : -C.D / 2 + 14]; wr = [face + 15, y - 9, both ? -8 : -C.D / 2 + 2]; }
        const Ht = toP(hand), Wt = toP(wr), palm = nrm(R[0].map(c => -sd * c));
        const v = solveArm(S, Rc, P['shoulder' + H], sd, Wt, Ht, st.prev[H], palm, [0.6, -0.8, -0.1]); st.prev[H] = v;
        j['shoulder' + H] = v.A; j['elbow' + H] = v.E; j['wrist' + H] = v.W; x3['shoulder' + H + 'Swing'] = v.sw; x3['arm' + H + 'Roll'] = v.rl; x3['wrist' + H + 'Roll'] = v.wr;
        const now = A.filter(n => n.t <= t && t < n.t + n.d && n.t > t - 8); on.push(...now);
        st.now[H] = { art: sounding ? cur.art : null, notes: now.map(n => ({ key: n.key, label: nm(n.key) })) }; }
      st.now.L.notes.push({ key: 0, label: dirAt(t) > 0 ? '↔ bellows out' : '→← bellows in' });
      st.pose = { j, turn: -90, x3, head: 'left', shift };
      st.dbg = { O, R }; if (mesh) mesh.update(person, [O[0], O[1], O[2]], R, e, on);
      return st.pose;
    }
    person.action = () => st.pose || at(0);
    at(0);
    return { at, get now() { return st.now; }, dispose() { if (mesh) mesh.dispose(); person.lowPin = null; } };
  }

  global.HouseMidi = { setMouth, analyzeVoice, voiceAt, singer, chorister, headset, standFor, boomFor, VPROF, VWALK, analyzeWinds, windist, windMesh, analyzeDrums, drummer, drumKit, analyzeBowed, bowist, transpose, mirrorPose, mood, expressor, MOODS, FACES, beatAt, keysOf, parse, analyze, pianist, analyzeGuitar, guitarist, synth, keyboard, GSTYLE, ARTS, STYLE, BASE, _armFK: armFK, _legFK: legFK, _solveArm: solveArm, propKit, bakeable, GM_NAMES, analyzeConductor, conductor, PATTERNS, barBeats, folkPose, FOLK_ANIMS, FOLK_GM, analyzeFolk, folkTaken, folkPlayer, FURRUCO, analyzeTimpani, timpanist, TIMP, analyzeHarp, harpist, harpModel, ACCORDIONS, analyzeAccordion, accordionist, muteMesh, pickMesh };
})(typeof window !== 'undefined' ? window : globalThis);
