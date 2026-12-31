/* ══════════════════════════════════════════════════════════════════════════
   house-acts-three.js — little moving 3D pictures of people doing things
   (painting, playing the guitar, waiting for a bus …), with an emoji for how they
   feel about it, to put inside speech bubbles, cards and exercises.

   Load after house.js, in this order:
     house-character.js · house-head-3d.js · house-character-three.js · house-acts-three.js

     HouseActs3D.html({ who:'priya', act:'paint', feel:'love' })     → HTML for one picture
     HouseActs3D.pics([ {…}, {…} ])                                  → a row of them
     HouseActs3D.say('a line', [ {…} ])                              → a speech bubble with pictures in it

       who     priya · sam · uncle · ana · leo · may · kid (add more with HouseActs3D.cast({ … }))
       act     one of HouseActs3D.ACTS; some take a variant after a colon: 'paint:beach'
       feel    one of HouseActs3D.FEEL (love, enjoy, like, mind, dislike, hate, stand, want, hope …):
               the emoji in the corner, the person's face, and how lively they are
       label   what a screen reader says (made from who, feel and act if left out)
       aspect  width / height (4/3)

   Wishes and plans (want, hope, decide …) get a dashed, dream-like frame: they are not happening
   yet. Things people really do or feel (love, hate, keep …) get a plain one.

   HOW IT WORKS
   · One hidden WebGL canvas draws every picture in turn and copies it into the picture's own
     2D canvas. Only pictures on the screen move. With "reduce motion" they stand still.
   · The people are house-character-three.js's. A pose says where the hands are (in metres);
     the arm angles are worked out from that, so a hand stays on the guitar's neck, the
     steering wheel or the canvas whoever is playing, driving or painting.
   · No WebGL, or a file or three.js missing: a big emoji of the activity instead.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  if (typeof document === 'undefined') return;
  const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.186.0/build/three.module.min.js';
  const M = 1.72 / 405.33;                       // metres per house-character.js stage px
  const BOX = 340;                               // the hidden canvas, CSS px
  const { sin, cos, PI, abs, min, max, hypot } = Math;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp = (v, a, b) => max(a, min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  // 0 → 1 → 0 over the part a…b of a cycle, with soft ends
  const during = (c, a, b, s) => ease((c - a) / (s || 0.08)) * (1 - ease((c - b) / (s || 0.08)));

  /* ── the people ── */
  const CAST = {
    priya: { name: 'Priya', bodyType: 'female', skin: 4, hairStyle: 'long', hairColor: '1-0', height: 3, upperGarment: 'tshirt', upperColor: '#CC3366', lowerGarment: 'jeans', lowerColor: '#336699', footwear: 'sneakers', footwearColor: '#FFFFFF' },
    sam:   { name: 'Sam', bodyType: 'male', skin: 2, hairStyle: 'short', hairColor: '5-0', height: 4, upperGarment: 'tshirt', upperColor: '#3399CC', lowerGarment: 'chinos', lowerColor: '#CCCC99', footwear: 'sneakers', footwearColor: '#CC0000' },
    uncle: { name: 'Uncle', bodyType: 'male', skin: 2, hairStyle: 'short', hairColor: 'grey', height: 3, weight: 4, facialHair: 'beard', upperGarment: 'polo', upperColor: '#669966', lowerGarment: 'trousers', lowerColor: '#666666', footwear: 'shoes', footwearColor: '#663300' },
    ana:   { name: 'Ana', bodyType: 'female', skin: 3, hairStyle: 'ponytail', hairColor: '3-0', height: 2, upperGarment: 'tshirt', upperColor: '#FF9900', lowerGarment: 'leggings', lowerColor: '#333366', footwear: 'sneakers', footwearColor: '#FFFFFF' },
    leo:   { name: 'Leo', bodyType: 'male', skin: 6, hairStyle: 'crew', hairColor: '1-0', height: 4, upperGarment: 'polo', upperColor: '#9966CC', lowerGarment: 'jeans', lowerColor: '#333333', footwear: 'sneakers', footwearColor: '#FFFFFF' },
    may:   { name: 'May', bodyType: 'female', skin: 2, hairStyle: 'bob', hairColor: '1-0', height: 2, upperGarment: 'tshirt', upperColor: '#33AA99', lowerGarment: 'jeans', lowerColor: '#444466', footwear: 'sneakers', footwearColor: '#FFCC00' },
    kid:   { name: 'the child', bodyType: 'male', skin: 3, hairStyle: 'curly', hairColor: '4-0', height: 0, upperGarment: 'tshirt', upperColor: '#FFCC00', lowerGarment: 'shorts', lowerColor: '#3366CC', footwear: 'sneakers', footwearColor: '#CC0000' }
  };

  /* ── feelings: the emoji, the face [eyebrows, eyes, mouth], the energy, and whether it is only a wish or a plan ── */
  const F = (emoji, say, face, go, dream) => ({ emoji, say, face, go: go == null ? 1 : go, dream: !!dream });
  const FEEL = {
    love: F('😍', 'loves', ['raised', 'happy', 'grin'], 1.15), enjoy: F('😄', 'enjoys', ['raised', 'open', 'grin'], 1.05), like: F('🙂', 'likes', ['neutral', 'open', 'smile']),
    mind: F('😐', 'doesn’t mind', ['flat', 'open', 'rest'], 0.8), dislike: F('🙁', 'doesn’t like', ['sad', 'open', 'frown'], 0.65),
    hate: F('😠', 'hates', ['angry', 'angry', 'frown'], 0.55), stand: F('😖', 'can’t stand', ['angry', 'closed', 'gritted'], 0.55),
    want: F('🎯', 'wants to be', ['raised', 'open', 'smile'], 1, 1), wish: F('💭', 'would like to be', ['raised', 'open', 'smile'], 1, 1), dreamlove: F('🤩', 'would love to be', ['raised', 'wide', 'grin'], 1, 1),
    hope: F('🤞', 'hopes to be', ['raised', 'open', 'smile'], 1, 1), decide: F('💡', 'decided to be', ['raised', 'open', 'smile'], 1, 1), need: F('❗', 'needs to be', ['sad', 'open', 'rest'], 1, 1),
    promise: F('🤝', 'promised to be', ['neutral', 'open', 'smile'], 1, 1), learn: F('📚', 'is learning', ['neutral', 'open', 'smile'], 0.85),
    keep: F('🔁', 'keeps', ['neutral', 'open', 'smile']), finish: F('🏁', 'finishes', ['neutral', 'open', 'smile']), stop: F('🛑', 'stops', ['neutral', 'open', 'ai']),
    avoid: F('🙅', 'avoids', ['sad', 'open', 'frown'], 0.7), miss: F('🥺', 'misses', ['sad', 'sad', 'frown'], 0.7), start: F('🌱', 'started', ['raised', 'open', 'smile'], 0.9), none: F('', '', ['neutral', 'open', 'smile'])
  };

  /* ══ THE ACTIVITIES ═══════════════════════════════════════════════════════
     Metres. The person stands at 0, 0, 0 and faces +z; +x is on their LEFT, y is up.
       say, emoji  the words and the emoji for it
       cam         [az, el, height of the picture in metres, middle x, y, z]; az: where the camera
                   stands, degrees from straight in front (+: on the person's left)
       bg          room · out · sea · road · night: the colours behind
       wear        what they wear for it
       with        other people in it: [{ who, x, z, face, pose }]
       set(k)      builds the things (once), k: the kit below, k.v: the variant
       pose(b, t, s)  every frame: b moves the body, t is the time in seconds, s what set() gave back */
  const ACTS = {
    paint: { say: 'painting', emoji: '🎨', cam: [-72, 13, 1.75, 0, 0.98, 0.42],
      set(k) {
        const n = -128 * PI / 180, N = [sin(n), 0, cos(n)], U = [-N[2], 0, N[0]], c = [-0.02, 1.28, 0.62];   // the canvas: which way it looks, its width, its middle
        const e = k.group(); e.position.set(c[0], 0, c[2]); e.rotation.y = n;
        [[-0.24, 0.02], [0.24, 0.02]].forEach(([x, z]) => k.rod([x, 0, z], [x * 0.35, 1.75, -0.03], 0.014, '#b98a55', e));
        k.rod([0, 0, -0.42], [0, 1.6, -0.03], 0.014, '#a87a45', e); k.box(0.62, 0.03, 0.07, '#a87a45', [0, 1.0, 0.03], 0, e);
        k.box(0.74, 0.54, 0.025, '#ffffff', [0, 1.285, 0.015], 0, e); k.picture(0.72, 0.52, [0, 1.285, 0.0295], g => scenery(g, k.v), e);
        const br = k.held('R'); k.tube(0.006, 0.19, '#b98a55', [0, -0.055, 0.0], 0, br); k.tube(0.009, 0.03, '#c9ced4', [0, -0.16, 0], 0, br); k.ball(0.012, 0.028, 0.012, '#2f7fd0', [0, -0.19, 0], br);
        const pa = k.held('L'); k.disc(0.13, 0.012, '#d9b27a', [-0.06, -0.05, 0.03], [PI / 2, 0, 0], pa);
        ['#e5484d', '#2f7fd0', '#f5c518', '#3aa655', '#ffffff'].forEach((col, i) => k.ball(0.022, 0.022, 0.01, col, [-0.06 + 0.08 * cos(i * 1.1), -0.05 + 0.08 * sin(i * 1.1), 0.04], pa));
        return { c, N, U };
      },
      pose(b, t, s) {
        const u = 0.2 * sin(t * 1.1) + 0.05 * sin(t * 5), v = 0.12 * sin(t * 0.73 + 1) + 0.03 * cos(t * 5);
        const p = [s.c[0] + s.U[0] * u + s.N[0] * 0.2, s.c[1] + v, s.c[2] + s.U[2] * u + s.N[2] * 0.2];
        b.hand('R', p, { fingers: [-s.N[0], 0.12, -s.N[2]], pole: [-0.7, -1, -0.2] });
        b.hand('L', [0.2, 1.08, 0.27], { fingers: [-0.5, 0, 0.85], palm: [0, 1, 0] });
        b.yaw = -14 + u * 25; b.nod = 6 - v * 40; b.torsoTilt = 4; b.stance(0.09);
      } },

    guitar: { say: 'playing the guitar', emoji: '🎸', cam: [16, 8, 1.62, 0.04, 0.9, 0], wear: k => k === 'wedding' ? { upperGarment: 'jacket', upperColor: '#333355', lowerGarment: 'trousers', lowerColor: '#333355', accessories: ['tie'], footwear: 'shoes', footwearColor: '#000000' } : null,
      set(k) {
        const sit = k.v !== 'wedding' && k.v !== 'stand', gy = sit ? k.seat + 0.21 : 1.03;
        if (sit) { k.tube(0.19, 0.05, '#b5633a', [0, k.seat - 0.03, -0.03]); [0, 1, 2, 3].forEach(i => { const a = PI / 4 + i * PI / 2; k.rod([0.12 * cos(a), k.seat - 0.05, 0.12 * sin(a) - 0.03], [0.19 * cos(a), 0, 0.19 * sin(a) - 0.03], 0.015, '#7a4526'); }); }
        if (k.v === 'wedding') {                   // an arch of flowers behind
          k.arc(0.86, 0.022, '#ffffff', [0, 1.05, -0.6], PI); [-0.86, 0.86].forEach(x => k.rod([x, 0, -0.6], [x, 1.05, -0.6], 0.022, '#ffffff'));
          for (let i = 0; i <= 14; i++) { const a = PI * i / 14; k.ball(0.075, 0.075, 0.06, ['#ff8fb1', '#ffffff', '#ffd166', '#7cc47f'][i % 4], [0.86 * cos(a), 1.05 + 0.86 * sin(a), -0.57]); }
        }
        const g = guitar(k), o = [-0.1, gy, sit ? 0.2 : 0.19]; g.position.set(...o); g.rotation.set(0, -0.12, 0.33, 'YXZ');
        g.updateMatrix(); return { sit, on: (x, y, z) => k.at(g, x, y, z), notes: k.notes(3, [-0.35, 1.55, 0.2]) };
      },
      pose(b, t, s) {
        if (s.sit) b.sit(0.12); else b.stance(0.1);
        const fr = [0.44, 0.56, 0.5, 0.62][Math.floor(t / 1.6) % 4], fr0 = [0.62, 0.44, 0.56, 0.5][Math.floor(t / 1.6) % 4], q = mix(fr0, fr, ease((t % 1.6) / 0.25)), st = sin(t * 7.8);
        b.hand('L', s.on(q, -0.028, 0.03), { fingers: [-0.25, 0.75, 0.35], palm: [-0.3, 0.25, -0.9], pole: [0.5, -1, 0.1] });
        b.hand('R', s.on(0.02, 0.055 * st, 0.085), { fingers: [0.75, -0.55 - 0.2 * st, -0.05], palm: [0, 0, -1], pole: [-1, -0.3, -0.5] });
        b.yaw = 16 + 5 * sin(t * 1.3); b.nod = 9 + 4 * abs(sin(t * 3.9)); b.tilt = 4 * sin(t * 1.95); b.lean = 1.5 * sin(t * 1.95);
        if (!s.sit) b.sway(2.5 * sin(t * 1.95)); else b.tap('R', max(0, sin(t * 7.8)) * 12);
        s.notes(t);
      } },

    giveguitar: { say: 'giving someone a guitar', emoji: '🎸', cam: [-60, 9, 1.9, 0, 0.98, 0.45],
      with: [{ who: 'sam', x: 0, z: 1.02, face: 180, pose(b, t) { const c = (t / 4) % 1, k = during(c, 0.3, 0.95, 0.15); b.hand('L', [0.17, 0.95 + 0.1 * k, 0.16 + 0.17 * k]); b.hand('R', [-0.17, 0.95 + 0.1 * k, 0.16 + 0.17 * k]); b.nod = 8; b.stance(0.08); } }],
      set(k) { const g = guitar(k); return { g }; },
      pose(b, t, s) { const c = (t / 4) % 1, z = 0.3 + 0.16 * during(c, 0.2, 0.95, 0.2); s.g.position.set(-0.28, 1.08, z + 0.04); s.g.rotation.set(0, 0, 0.12);
        b.hand('L', [0.24, 1.09, z], { fingers: [0, 0.2, 1] }); b.hand('R', [-0.22, 0.98, z], { fingers: [0, 0.2, 1] }); b.nod = 6; b.torsoTilt = 6 * during(c, 0.2, 0.95, 0.2); b.stance(0.09); } },

    brushes: { say: 'cleaning the brushes', emoji: '🖌️', cam: [-28, 14, 1.35, 0, 1.12, 0.2],
      set(k) {
        k.box(1.1, 0.05, 0.5, '#c79a66', [0, 0.88, 0.48]); [-0.5, 0.5].forEach(x => k.box(0.05, 0.86, 0.4, '#a87a45', [x, 0.43, 0.48]));
        k.tube(0.075, 0.17, '#cfe8f5', [0.02, 0.99, 0.42], 0, null, { op: 0.55 }); k.tube(0.069, 0.11, '#7a6a9a', [0.02, 0.962, 0.42]);
        [['#e5484d', 0.3, 0.5], ['#3aa655', 0.36, 0.4], ['#f5c518', -0.34, 0.5]].forEach(([c, x, z]) => { k.rod([x - 0.09, 0.915, z], [x + 0.08, 0.915, z + 0.03], 0.007, '#b98a55'); k.ball(0.022, 0.011, 0.013, c, [x + 0.1, 0.915, z + 0.033]); });
        [[-0.25, 0.4], [-0.18, 0.55]].forEach(([x, z], i) => k.disc(0.035, 0.004, ['#2f7fd0', '#e5484d'][i], [x, 0.908, z]));
        const br = k.held('R'); k.tube(0.007, 0.22, '#b98a55', [0, -0.07, 0], 0, br); k.ball(0.014, 0.032, 0.014, '#2f7fd0', [0, -0.2, 0], br);
        return { drops: k.drops(5, '#7ab8e0') };
      },
      pose(b, t, s) { const r = 0.022; b.hand('R', [0.0 + r * sin(t * 9), 1.17 + 0.025 * sin(t * 4.5), 0.4 + r * cos(t * 9)], { fingers: [0.12, -1, 0.1], palm: [0.9, 0, 0.3], pole: [-1, -0.6, -0.2] });
        b.hand('L', [0.115, 0.98, 0.4], { fingers: [-0.2, 0.1, 1], palm: [-1, 0, 0] }); b.nod = 24; b.torsoTilt = 8; b.yaw = 6 * sin(t * 0.8); b.stance(0.09); s.drops(t, [0.02, 1.06, 0.42]); } },

    clean: { say: 'cleaning the house', emoji: '🧹', cam: [-34, 11, 1.95, 0, 0.92, 0.2],
      set(k) { const g = k.group(); k.tube(0.013, 1.3, '#c79a66', [0, 0.83, 0], 0, g); k.box(0.26, 0.05, 0.05, '#cc4433', [0, 0.18, 0], 0, g); k.box(0.3, 0.16, 0.06, '#f0c64a', [0, 0.08, 0], 0, g);
        k.box(0.55, 0.9, 0.3, '#b5895a', [0.75, 0.45, -0.55]); k.box(0.18, 0.24, 0.2, '#6699cc', [0.7, 1.02, -0.55]); return { g, dust: k.puffs(4) }; },
      pose(b, t, s) { const q = sin(t * 2.6), x = 0.24 * q; s.g.position.set(x - 0.1, 0, 0.52); s.g.rotation.set(-0.3, 0.35, -0.24 * q, 'YXZ'); s.g.updateMatrix(); const at = h => [0, h, 0];
        const p = h => { const v = b.k.at(s.g, 0, h, 0); return v; };
        b.hand('R', p(1.32), { pole: [-1, -0.7, 0] }); b.hand('L', p(0.94), { pole: [1, -0.6, 0] }); b.twist = -10 * q; b.torsoTilt = 10; b.nod = 14; b.yaw = 8 * q; b.stance(0.13); s.dust(t * 1.3, [x + 0.1, 0.05, 0.62], q); } },

    dishes: { say: 'washing the dishes', emoji: '🍽️', cam: [-30, 17, 1.5, 0, 1.08, 0.25],
      set(k) { k.box(1.3, 0.88, 0.5, '#e8e4da', [0, 0.44, 0.52]); k.box(1.36, 0.04, 0.56, '#8d949c', [0, 0.9, 0.52]); k.box(0.52, 0.012, 0.36, '#cfe6f3', [0, 0.921, 0.5]);
        k.rod([0, 0.92, 0.74], [0, 1.16, 0.74], 0.015, '#b4bcc4'); k.rod([0, 1.16, 0.74], [0, 1.14, 0.6], 0.015, '#b4bcc4');
        for (let i = 0; i < 9; i++) k.ball(0.045, 0.032, 0.04, '#ffffff', [-0.2 + 0.05 * i, 0.93, 0.42 + 0.14 * ((i * 0.62) % 1)]);
        for (let i = 0; i < 4; i++) k.disc(0.11, 0.014, '#ffffff', [0.47, 0.93 + i * 0.022, 0.5]);
        const pl = k.held('L'); k.disc(0.115, 0.014, '#ffffff', [-0.0, -0.1, 0.02], [PI / 2, 0, 0], pl); k.disc(0.075, 0.016, '#dfeaf2', [0, -0.1, 0.021], [PI / 2, 0, 0], pl);
        const sp = k.held('R'); k.box(0.085, 0.06, 0.035, '#f5c518', [0, -0.05, 0.03], 0, sp); return { drops: k.drops(6, '#ffffff') }; },
      pose(b, t, s) { b.hand('L', [0.12, 1.1, 0.4], { fingers: [-0.75, 0.4, 0.15], palm: [-0.35, 0.1, -0.9], pole: [1, -0.8, 0] });
        b.hand('R', [-0.02 + 0.045 * sin(t * 6), 1.15 + 0.045 * cos(t * 6), 0.31], { fingers: [0.75, 0.25, 0.35], palm: [0.2, 0, 1], pole: [-1, -0.6, -0.1] }); b.nod = 22; b.torsoTilt = 7; b.stance(0.09); s.drops(t, [0.05, 1.08, 0.38]); } },

    wait: { say: 'waiting', emoji: '⏳', cam: [28, 9, 2.0, 0.12, 0.98, 0],
      with: [{ who: 'may', x: 0.05, z: 0.72, v: 'line', face: 0, pose(b, t) { b.stance(0.08); b.sway(1.5 * sin(t * 0.7)); b.yaw = 10 * sin(t * 0.5); } }, { who: 'leo', x: 0, z: 1.42, v: 'line', face: 0, pose(b, t) { b.stance(0.08); b.hand('R', [-0.1, 1.2, 0.26]); b.nod = 18; b.sway(1.5 * sin(t * 0.6 + 2)); } }],
      camOf: v => v === 'line' ? [62, 10, 2.15, 0, 0.95, 0.6] : null,
      set(k) { if (k.v !== 'line') { k.rod([0.62, 0, -0.1], [0.62, 2.0, -0.1], 0.022, '#8d949c'); k.box(0.36, 0.3, 0.03, '#2f6fbd', [0.62, 1.78, -0.075]); k.picture(0.3, 0.24, [0.62, 1.78, -0.057], g => words(g, '🚌', 0.8)); k.disc(0.16, 0.03, '#6b7279', [0.62, 0.015, -0.1]); }
        const w = k.held('L'); k.disc(0.028, 0.012, '#ffffff', [0, 0.065, -0.036], [PI / 2, 0, 0], w); k.arc(0.036, 0.006, '#333333', [0, 0.065, 0], 2 * PI, [PI / 2, 0, 0], w); return {}; },
      pose(b, t) { const c = (t / 5.2) % 1, k = during(c, 0.08, 0.5, 0.07);
        b.hand('L', [mix(0.3, 0.05, k), mix(0.86, 1.16, k), mix(0.05, 0.27, k)], { fingers: k > 0.4 ? [-1, 0.05, 0.05] : null, palm: [0, -0.75, -0.6], pole: [1, -0.8, -0.2] });
        b.hand('R', [-0.19, 1.0, 0.02], { fingers: [0.4, -0.9, 0.3], pole: [-1, 0.1, -0.7] });
        b.nod = 24 * k; b.yaw = 10 * k + (1 - k) * 32 * sin((c - 0.58) * 15); b.tilt = -4; b.stance(0.1); b.tap('R', max(0, sin(t * 11)) * 16); b.sway(1.5 * sin(t * 1.2)); } },

    dance: { say: 'dancing', emoji: '💃', cam: [14, 7, 2.1, 0, 0.98, 0], bg: 'night',
      with: [{ who: 'leo', x: 0.72, z: -0.35, v: 'class', face: 0, same: 1 }, { who: 'may', x: -0.72, z: -0.35, v: 'class', face: 0, same: 1 }],
      set(k) { if (k.v === 'party') [['#e5484d', -0.72, 1.75], ['#f5c518', -0.55, 1.95], ['#2f7fd0', 0.68, 1.85], ['#3aa655', 0.84, 1.62]].forEach(([c, x, y]) => { k.ball(0.1, 0.125, 0.1, c, [x, y, -0.5]); k.rod([x, y - 0.12, -0.5], [x * 0.9, y - 0.7, -0.5], 0.003, '#999999'); }); return { notes: k.notes(3, [0.3, 1.6, 0.1]) }; },
      pose(b, t, s) { const w = t * 4.6, q = sin(w), h = abs(sin(w)); b.stance(0.12, 0.1 * h); b.dip('L', 14 * max(0, q)); b.dip('R', 14 * max(0, -q)); b.sway(5 * q); b.lean = -7 * q; b.twist = 14 * sin(w / 2); b.tilt = 6 * q; b.nod = -3 + 5 * h;
        const up = 0.5 + 0.5 * sin(w / 4); b.hand('L', [0.4 + 0.05 * q, mix(1.15, 1.72, up) + 0.05 * q, 0.2], { pole: [1, -0.6, -0.2] }); b.hand('R', [-0.4 + 0.05 * q, mix(1.72, 1.15, up) - 0.05 * q, 0.2], { pole: [-1, -0.6, -0.2] }); if (s) s.notes(t); } },

    swim: { say: 'swimming', emoji: '🏊', cam: [58, 22, 1.75, 0, 0.16, 0.25], bg: 'sea', wear: () => ({ swim: 1 }),
      set(k) { k.floor(false); k.disc(1.5, 0.02, '#4fb0dd', [0, -0.01, 0.2]); const r = [0, 1, 2, 3].map(i => k.ring(0.32 + i * 0.2, 0.012, '#ffffff', [0, 0.012, 0.35], { op: 0.5 })); return { r, sp: k.drops(6, '#ffffff') }; },
      pose(b, t, s) { b.bodyTilt = 84; b.rootY = 0.03; const w = t * 3; b.neck = -62; b.yaw = 0;
        [['L', 1, 0], ['R', -1, PI]].forEach(([sd, x, ph]) => { const a = w + ph; b.hand(sd, [x * 0.2, 0.05 + 0.3 * sin(a), 0.52 + 0.46 * cos(a)], { pole: [x, 0.9, -0.3] }); b.leg(sd, 9 * sin(t * 9 + ph), 8, 3); b.toes(sd, 65); });
        b.roll = 14 * sin(w); s.r.forEach((m, i) => { const q = (t * 0.35 + i / 4) % 1; m.scale.setScalar(0.5 + 1.6 * q); m.material.opacity = 0.6 * (1 - q); }); s.sp(t * 1.4, [0, 0.08, 0.95]); } },

    drive: { say: 'driving', emoji: '🚗', cam: [48, 13, 2.35, 0, 0.72, 0.15], bg: 'road',
      set(k) { const y = 0.42, c = k.v === 'red' ? '#d64545' : '#d64545', g = k.group(); k.floor(false); k.disc(1.75, 0.02, '#7b838b', [0, -0.01, 0.1]);
        k.box(1.15, 0.3, 2.3, c, [0, 0.4, 0.1], 0, g); k.box(1.15, 0.2, 0.85, c, [0, 0.62, 0.92], 0, g); k.box(1.15, 0.26, 0.5, c, [0, 0.65, -0.82], 0, g); k.box(0.07, 0.17, 0.85, c, [0.54, 0.62, 0.05], 0, g); k.box(0.07, 0.17, 0.85, c, [-0.54, 0.62, 0.05], 0, g);
        k.box(0.95, 0.5, 0.12, '#5a4032', [0, 0.82, -0.45], [-0.12, 0, 0], g); k.box(1.02, 0.3, 0.02, '#bfe6f5', [0, 0.87, 0.52], [-0.45, 0, 0], g, { op: 0.45 }); k.box(0.9, 0.05, 0.42, '#5a4032', [0, 0.57, -0.1], 0, g);
        [-0.4, 0.4].forEach(x => { k.ball(0.09, 0.09, 0.04, '#fff6c8', [x, 0.52, 1.25], g); });
        const w = [[-0.58, 0.85], [0.58, 0.85], [-0.58, -0.72], [0.58, -0.72]].map(([x, z]) => { const h = k.group(); h.position.set(x, 0.25, z); k.disc(0.25, 0.15, '#2b2b2b', [0, 0, 0], [0, 0, PI / 2], h); k.disc(0.13, 0.16, '#c9ced4', [0, 0, 0], [0, 0, PI / 2], h); k.box(0.17, 0.2, 0.04, '#8d949c', [0, 0, 0], 0, h); return h; });
        const sw = k.group(); sw.position.set(0, 0.93, 0.4); sw.rotation.set(-0.45, 0, 0); const sp = k.group(sw); k.arc(0.16, 0.016, '#222222', [0, 0, 0], 2 * PI, 0, sp); k.box(0.3, 0.03, 0.02, '#222222', [0, 0, 0], 0, sp);
        const dash = [0, 1, 2].map(i => k.box(0.1, 0.004, 0.5, '#ffffff', [0.98, 0.006, i])); return { w, sw, sp, dash, g }; },
      pose(b, t, s) { b.sit(0.1, 0.6); b.legs(70, 52, 5); const a = 0.35 * sin(t * 1.1); s.sp.rotation.z = a; s.sw.updateMatrix(); s.sp.updateMatrix();
        [['L', 1], ['R', -1]].forEach(([sd, x]) => { const q = a + (x > 0 ? 0.25 : PI - 0.25), v = b.k.at(s.sw, 0.16 * cos(q), 0.16 * sin(q), -0.01); b.hand(sd, v, { fingers: [-x * 0.25, 0.5, 0.8], pole: [x, -1, -0.2] }); });
        b.yaw = 10 * sin(t * 1.1 + 0.4); b.lean = -2 * sin(t * 1.1); s.w.forEach(h => { h.rotation.x = t * 7; }); s.dash.forEach((m, i) => { m.position.z = 1.4 - ((t * 1.7 + i * 0.9) % 2.7); }); s.g.position.y = 0.006 * sin(t * 13); } },

    call: { say: 'talking on the phone', emoji: '📱', cam: [-34, 7, 1.5, 0.03, 1.12, 0],
      set(k) { const p = k.held('R'); k.box(0.078, 0.17, 0.014, '#2b3a55', [0, -0.085, 0.032], 0, p); k.box(0.068, 0.15, 0.002, '#7fc4ee', [0, -0.085, 0.041], 0, p, { bare: 1 }); const r = k.v === 'loud' ? [0, 1, 2].map(i => k.wave(0.1 + i * 0.08, '#e5484d', [0.0, 1.5, 0.2 + i * 0.07])) : []; return { r }; },
      pose(b, t, s) { const h = b.k.head; b.hand('R', [-0.17, h - 0.1, 0.075], { fingers: [0.1, 1, -0.12], palm: [0.8, 0, -0.55], pole: [-0.8, -1, 0.1] }); const l = s.r.length ? 1.6 : 1;
        b.hand('L', [0.3 + 0.05 * sin(t * 2.7), 1.08 + 0.12 * l * sin(t * 3.4), 0.28 + 0.07 * sin(t * 2.1)], { fingers: [0.35, 0.35, 0.9], palm: [-0.3, 0.9, 0.1], open: 1 });
        b.nod = 5 * l * sin(t * 3.4); b.yaw = 9 * sin(t * 0.9); b.tilt = 5; b.sway(2 * sin(t * 1.1)); b.stance(0.1); s.r.forEach((m, i) => { m.material.opacity = 0.9 * max(0, sin(t * 9 - i * 1.1)); }); } },

    talk: { say: 'talking to a friend', emoji: '🗣️', cam: [58, 8, 1.95, 0, 1.0, 0.45],
      with: [{ who: 'ana', x: 0, z: 0.95, face: 180, pose(b, t) { b.nod = 5 * sin(t * 2.2); b.stance(0.09); b.sway(1.5 * sin(t)); b.hand('L', [0.16, 1.05 + 0.06 * sin(t * 2.6 + 2), 0.24]); } }],
      set() { return {}; }, pose(b, t) { b.stance(0.09); b.hand('L', [0.28, 1.12 + 0.1 * sin(t * 3.1), 0.28], { open: 1, fingers: [0.2, 0.4, 0.9], palm: [-0.4, 0.9, 0] }); b.hand('R', [-0.28, 1.08 + 0.1 * sin(t * 2.3 + 1), 0.28], { open: 1, fingers: [-0.2, 0.4, 0.9], palm: [0.4, 0.9, 0] }); b.nod = 5 * sin(t * 3.1); b.sway(2 * sin(t * 1.2)); } },

    read: { say: 'reading a book', emoji: '📖', cam: [30, 9, 1.5, 0, 1.08, 0.05],
      set(k) { const g = k.group(); [1, -1].forEach(s => { const h = k.group(g); h.rotation.y = s * 0.22; k.box(0.15, 0.21, 0.008, k.v === 'english' ? '#2f6fbd' : '#cc4433', [s * 0.075, 0, 0.012], 0, h); k.box(0.14, 0.195, 0.012, '#fbf7ea', [s * 0.071, 0, 0], 0, h); });
        if (k.v === 'english') { const h = k.group(g); h.rotation.y = 0.22; k.picture(0.13, 0.13, [0.075, 0, 0.0175], g2 => words(g2, 'ABC', 0.42, '#ffffff', '#2f6fbd'), h); }
        const pg = k.group(g); k.box(0.135, 0.19, 0.002, '#ffffff', [0.0675, 0, -0.008], 0, pg); return { g, pg }; },
      pose(b, t, s) { const y = 1.2 + 0.006 * sin(t * 1.4), z = 0.36; s.g.position.set(0, y, z); s.g.rotation.set(0.32, 0, 0); const c = (t / 4.5) % 1; s.pg.rotation.y = mix(0.2, PI - 0.2, ease((c - 0.75) / 0.2)); 
        b.hand('L', [0.135, y - 0.05, z - 0.0], { fingers: [-0.35, 0.3, 0.85], palm: [-0.5, 0.3, -0.7], pole: [1, -1, -0.2] }); b.hand('R', [-0.135, y - 0.05, z - 0.0], { fingers: [0.35, 0.3, 0.85], palm: [0.5, 0.3, -0.7], pole: [-1, -1, -0.2] });
        b.nod = 20; b.yaw = 7 * sin(t * 1.4); b.stance(0.09); b.sway(1.2 * sin(t * 0.8)); } },

    eat: { say: 'eating', emoji: '🍽️', cam: [30, 13, 1.45, 0, 0.92, 0.25],
      set(k) { table(k, k.seat + 0.27); const y = k.seat + 0.295; chair(k); k.disc(0.14, 0.014, '#ffffff', [0, y, 0.44]); k.ball(0.07, 0.03, 0.05, '#d98a3d', [-0.02, y + 0.022, 0.44]); k.ball(0.035, 0.03, 0.035, '#3aa655', [0.06, y + 0.02, 0.46]); k.ball(0.03, 0.026, 0.03, '#e5484d', [0.04, y + 0.02, 0.4]); k.tube(0.035, 0.11, '#bfe3f5', [0.25, y + 0.055, 0.5], 0, null, { op: 0.6 });
        const f = k.held('R'); k.tube(0.005, 0.15, '#aab2ba', [0, -0.04, 0], 0, f); k.box(0.024, 0.045, 0.005, '#aab2ba', [0, -0.135, 0], 0, f); const bite = k.ball(0.017, 0.017, 0.017, '#d98a3d', [0, -0.16, 0], f); return { y, bite }; },
      pose(b, t, s) { b.sit(0.1); const c = (t / 2.8) % 1, u = during(c, 0.2, 0.62, 0.17), h = b.k.sitHead; b.hand('R', [mix(-0.1, -0.09, u), mix(s.y + 0.12, h - 0.085, u), mix(0.36, 0.24, u)], { fingers: [mix(0.35, 0.75, u), mix(-0.75, 0.05, u), mix(0.45, -0.55, u)], palm: [mix(0.9, 0.2, u), 0.3, mix(0, 0.9, u)], pole: [-1, -0.5, -0.1] });
        s.bite.visible = c > 0.12 && c < 0.55; b.hand('L', [0.22, s.y + 0.03, 0.3], { fingers: [-0.6, 0, 0.8], palm: [0, -1, 0] }); b.nod = 12 - 8 * u; b.torsoTilt = 6 - 2 * u; } },

    type: { say: 'working on a computer', emoji: '💻', cam: [34, 13, 1.45, 0, 0.92, 0.25],
      set(k) { desk(k); const y = k.seat + 0.295; k.box(0.34, 0.016, 0.23, '#aab2ba', [0, y, 0.42]); k.box(0.3, 0.004, 0.12, '#444b52', [0, y + 0.01, 0.39]); k.box(0.34, 0.22, 0.012, '#aab2ba', [0, y + 0.11, 0.56], [0.25, 0, 0]); if (k.v === 'cv') { k.box(0.17, 0.004, 0.23, '#ffffff', [-0.33, y - 0.004, 0.42], [0, 0.2, 0]); [0, 1, 2, 3].forEach(i => k.box(0.11, 0.003, 0.012, '#8d949c', [-0.33, y, 0.36 + i * 0.035], [0, 0.2, 0])); } return { y }; },
      pose(b, t, s) { b.sit(0.1); [['L', 1], ['R', -1]].forEach(([sd, x], i) => { const q = max(0, sin(t * 11 + i * PI)); b.hand(sd, [x * (0.075 + 0.02 * sin(t * 3 + i)), s.y + 0.06 + 0.02 * q, 0.35], { fingers: [-x * 0.2, -0.3, 1], palm: [0, -1, -0.3], pole: [x, -1, -0.4] }); }); b.nod = 12; b.yaw = 5 * sin(t * 1.3); b.torsoTilt = 5; } },

    write: { say: 'writing a test', emoji: '📝', cam: [28, 16, 1.45, 0, 0.92, 0.25],
      set(k) { desk(k); const y = k.seat + 0.292; k.box(0.24, 0.005, 0.32, '#ffffff', [0, y, 0.42]); [0, 1, 2, 3, 4].forEach(i => k.box(0.17, 0.003, 0.012, '#8d949c', [0.005, y + 0.004, 0.54 - i * 0.045])); const p = k.held('R'); k.tube(0.006, 0.15, '#2f6fbd', [0.0, -0.045, 0.02], [0.5, 0, 0], p); return { y }; },
      pose(b, t, s) { b.sit(0.1); const c = (t / 6) % 1, th = during(c, 0.62, 0.93, 0.07); b.hand('R', [mix(-0.05 + 0.06 * sin(t * 1.4) + 0.012 * sin(t * 13), -0.1, th), mix(s.y + 0.055 + 0.005 * sin(t * 17), b.k.sitHead - 0.13, th), mix(0.36, 0.17, th)], { fingers: [0.35, mix(-0.55, 0.9, th), mix(0.75, -0.1, th)], palm: [0.85, -0.3, 0], pole: [-1, -0.8, -0.2] }); b.hand('L', [0.15, s.y + 0.03, 0.36], { fingers: [-0.7, 0, 0.7], palm: [0, -1, 0] }); b.nod = mix(22, -8, th); b.yaw = 14 * th; b.torsoTilt = mix(9, 2, th); } },

    travel: { say: 'traveling', emoji: '✈️', cam: [52, 9, 2.1, 0, 0.95, -0.1],
      set(k) { const g = k.group(); k.box(0.34, 0.5, 0.2, '#e07a3f', [0, 0.36, 0], 0, g); [-0.09, 0.09].forEach(x => k.box(0.02, 0.51, 0.21, '#b85a28', [x, 0.36, 0], 0, g)); [-0.12, 0.12].forEach(x => { k.rod([x * 0.7, 0.6, 0], [x * 0.7, 0.98, 0], 0.008, '#8d949c', g); k.ball(0.035, 0.035, 0.035, '#222222', [x, 0.05, 0], g); }); k.rod([-0.085, 0.98, 0], [0.085, 0.98, 0], 0.013, '#333333', g); return { g }; },
      pose(b, t, s) { b.walk(t * 5.6, 26); s.g.position.set(-0.3, 0, -0.62); s.g.rotation.set(0.42, 0, 0); s.g.updateMatrix(); b.hand('R', b.k.at(s.g, 0, 0.98, 0), { pole: [-0.6, -0.6, -1] }); b.hand('L', [0.27, 0.95, 0.05 + 0.22 * sin(t * 5.6 + PI)], { pole: [0.6, -0.3, -1] }); b.nod = -4; } },

    hike: { say: 'walking in nature', emoji: '🌳', cam: [48, 9, 2.15, 0, 0.98, 0], bg: 'out', wear: () => ({ headwear: 'cap', headwearColor: '#3a7a4a', footwear: 'hikingboots' }),
      set(k) { const tr = [[-1.0, -0.7, 1.05], [-1.35, 0.2, 0.9], [-0.8, 0.9, 0.55]].map(([x, z, s]) => { const g = k.group(); g.position.set(x, 0, z); g.scale.setScalar(s); k.tube(0.06, 0.5, '#8a5a33', [0, 0.25, 0], 0, g); k.ball(0.36, 0.42, 0.36, '#4f9f55', [0, 0.85, 0], g); k.ball(0.26, 0.28, 0.26, '#63b56a', [0.08, 1.2, 0.05], g); return g; });
        const p = k.on('chest'); k.box(0.3, 0.4, 0.16, '#e07a3f', [0, 0.17, -0.2], 0, p); k.box(0.2, 0.15, 0.05, '#f2a15f', [0, 0.1, -0.3], 0, p); const st = k.held('L'); k.tube(0.012, 1.15, '#8a5a33', [0.1, 0, 0], [0, 0, PI / 2], st); return { tr }; },
      pose(b, t, s) { b.walk(t * 4.8, 24); b.hand('L', [0.3, 1.02, 0.28 + 0.12 * sin(t * 4.8 + PI)], { fingers: [0, -0.1, 1], palm: [-1, 0, 0] }); b.hand('R', [-0.27, 0.95, 0.03 + 0.2 * sin(t * 4.8)], { pole: [-0.6, -0.3, -1] }); b.yaw = 18 * sin(t * 0.7); s.tr.forEach((g, i) => { g.position.z = 1.3 - ((t * 0.45 + i * 1.1) % 2.7); }); } },

    kick: { say: 'playing soccer', emoji: '⚽', cam: [40, 8, 1.95, 0, 0.9, 0.2], bg: 'out',
      set(k) { const g = k.group(); k.ball(0.11, 0.11, 0.11, '#ffffff', [0, 0, 0], g); [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0.6, 0.6, 0.5], [-0.6, -0.6, 0.5], [0.6, -0.6, -0.5], [-0.6, 0.6, -0.5]].forEach(v => { const l = hypot(...v); k.ball(0.035, 0.035, 0.035, '#222222', v.map(q => q / l * 0.082), g); }); return { g }; },
      pose(b, t, s) { const T = 1.0, n = Math.floor(t / T), c = (t % T) / T, sd = n % 2 ? 'L' : 'R', o = sd === 'R' ? 'L' : 'R', x = sd === 'R' ? -0.1 : 0.1; b.stance(0.09);
        const up = during(c, 0.0, 0.12, 0.16) + during(c, 0.86, 1.2, 0.14); b.leg(sd, 52 * up, 34 * up, 3); b.leg(o, 5, 10, 5);   // keeping the ball up
        s.g.position.set(mix(x, -x, c), 0.62 + 2.4 * c * (1 - c), 0.43); s.g.rotation.x = -t * 5; b.hand('L', [0.46, 1.05 + 0.1 * up, 0.12], { open: 1 }); b.hand('R', [-0.46, 1.05 + 0.1 * up, 0.12], { open: 1 }); b.nod = 22 - 30 * c * (1 - c) * 3; b.torsoTilt = 6; } },

    getup: { say: 'getting up', emoji: '⏰', cam: [36, 14, 1.75, 0.1, 0.78, -0.1], wear: () => ({ upperGarment: 'tshirt', upperColor: '#9fb7dd', lowerGarment: 'shorts', lowerColor: '#6f86b5', footwear: 'socks', headwear: null }),
      set(k) { const y = k.seat; k.box(1.7, 0.16, 0.95, '#f6f3ea', [-0.3, y - 0.08, -0.4]); k.box(1.76, y - 0.14, 1.0, '#a87a45', [-0.3, (y - 0.14) / 2, -0.4]); k.box(0.7, 0.05, 0.97, '#7fa6d9', [-0.82, y + 0.02, -0.4]); k.box(0.07, 0.95, 1.0, '#8a5a33', [0.58, 0.475, -0.4]); k.ball(0.17, 0.07, 0.3, '#ffffff', [0.38, y + 0.06, -0.42]);
        k.box(0.34, 0.5, 0.36, '#a87a45', [0.84, 0.25, 0]); const c = k.group(); c.position.set(0.84, 0.6, 0.02); k.disc(0.085, 0.05, '#e5484d', [0, 0, 0], [PI / 2, 0, 0], c); k.disc(0.068, 0.054, '#ffffff', [0, 0, 0], [PI / 2, 0, 0], c); [-0.05, 0.05].forEach(x => k.ball(0.032, 0.025, 0.03, '#c9ced4', [x, 0.09, 0], c)); k.box(0.006, 0.045, 0.004, '#222222', [0, 0.02, 0.03], 0, c); k.box(0.032, 0.006, 0.004, '#222222', [0.014, 0, 0.03], 0, c); return { c }; },
      pose(b, t, s) { b.sit(0.09); const c = (t / 5) % 1, k = during(c, 0.25, 0.75, 0.14), h = b.k.sitHead; [['L', 1], ['R', -1]].forEach(([sd, x]) => b.hand(sd, [x * mix(0.17, 0.27, k), mix(b.k.seat + 0.12, h + 0.27, k), mix(0.24, -0.02, k)], { pole: [x, mix(-0.4, 0.2, k), mix(-0.6, 0.1, k)] })); b.torsoTilt = mix(12, -9, k); b.nod = mix(16, -14, k); b.lean = 4 * sin(t * 2) * k; const r = during(c, -0.1, 0.2, 0.05); s.c.rotation.z = 0.2 * r * sin(t * 45); } },

    shoes: { say: 'wearing uncomfortable shoes', emoji: '👠', cam: [36, 9, 1.95, 0, 0.92, 0], wear: (v, d) => d.bodyType === 'female' ? { footwear: 'heels', footwearColor: '#CC0000' } : { footwear: 'shoes', footwearColor: '#000000' },
      set(k) { return { s: [0, 1, 2, 3].map(i => k.star(0.045, '#e5484d')) }; },
      pose(b, t, s) { const q = sin(t * 1.7); b.stance(0.06); b.leg('R', 18, 72, 3); b.leg('L', 3, 6, 4); b.sway(3 * q); b.lean = -4 * q; b.torsoTilt = 13; b.nod = 24; b.yaw = -14; b.hand('L', [0.48, 1.08 + 0.1 * q, 0.1], { open: 1, pole: [1, -0.6, -0.3] }); b.hand('R', [-0.2, 0.78, 0.26], { fingers: [0.1, -0.9, 0.3] });
        s.s.forEach((m, i) => { const c = (t * 0.8 + i / 4) % 1, a = i * 1.7; m.position.set(-0.1 + (0.1 + 0.13 * c) * cos(a), 0.36 + 0.16 * c, -0.32 + (0.1 + 0.13 * c) * sin(a)); m.rotation.z = c * 3; m.scale.setScalar(1.2 * sin(PI * c) + 0.01); }); } },

    beach: { say: 'relaxing at the beach', emoji: '🏖️', cam: [42, 15, 2.15, -0.08, 0.92, 0], bg: 'sea', wear: () => ({ swim: 1, eyewear: 'sunglasses' }),
      set(k) { k.floor('#f0dca8'); const y = k.seat; k.disc(2.6, 0.02, '#4fb0dd', [-0.4, -0.004, 3.45]); [1, -1].forEach(x => { k.rod([x * 0.25, 0, -0.42], [x * 0.25, y - 0.02, 0.28], 0.016, '#a87a45'); k.rod([x * 0.25, 0, 0.2], [x * 0.25, y + 0.62, -0.42], 0.016, '#a87a45'); }); k.box(0.48, 0.02, 0.44, '#e07a3f', [0, y - 0.025, 0.02], [-0.08, 0, 0]); [0, 1, 2, 3].forEach(i => k.box(0.48, 0.15, 0.02, i % 2 ? '#ffffff' : '#e07a3f', [0, y + 0.07 + i * 0.145, -0.215 - i * 0.062], [-0.4, 0, 0]));
        k.rod([-0.62, 0, -0.5], [-0.62, 1.86, -0.5], 0.02, '#ffffff'); const p = k.group(); p.position.set(-0.5, 1.72, -0.42); p.rotation.set(0.12, 0, -0.16); k.umbrella(0.85, 0.32, ['#e5484d', '#ffffff'], p); const d = k.held('L'); k.tube(0.03, 0.1, '#f5a623', [0, -0.02, 0.045], [PI / 2, 0, 0], d); k.tube(0.004, 0.09, '#e5484d', [0.01, -0.09, 0.045], [PI / 2 + 0.2, 0, 0], d); return {}; },
      pose(b, t) { b.sit(0.1); b.legs(80, 40, 6); b.torsoTilt = -20; const c = (t / 5) % 1, k = during(c, 0.4, 0.75, 0.13), h = b.k.sitHead; b.hand('L', [mix(0.33, 0.09, k), mix(b.k.seat + 0.2, h - 0.16, k), mix(0.16, 0.14, k)], { fingers: [-0.5, 0.1, 0.8], palm: [-1, 0, -0.4], pole: [1, -0.6, -0.2] }); b.hand('R', [-0.3, b.k.seat + 0.1, 0.12], { fingers: [0, -0.3, 1] }); b.nod = 10; b.yaw = 12 * sin(t * 0.6) * (1 - k); b.tap('R', 8 * max(0, sin(t * 4))); } },

    family: { say: 'playing with the family', emoji: '👨‍👩‍👧', cam: [60, 9, 1.95, 0, 0.88, 0.35], bg: 'out',
      with: [{ who: 'kid', x: 0, z: 0.86, face: 180, pose(b, t) { const j = abs(sin(t * 3.2)); b.rise = 0.09 * j; b.leg('L', 14 * (1 - j), 26 * (1 - j), 6); b.leg('R', 14 * (1 - j), 26 * (1 - j), 6); b.hand('L', [0.17, 1.02 + 0.09 * j, 0.26], { open: 1, fingers: [0, 1, 0.1], palm: [0, 0, 1] }); b.hand('R', [-0.17, 1.02 + 0.09 * j, 0.26], { open: 1, fingers: [0, 1, 0.1], palm: [0, 0, 1] }); b.nod = -14; } }],
      set() { return {}; }, pose(b, t) { const j = abs(sin(t * 3.2)); b.torsoTilt = 26; b.nod = 6; b.legs(30, 40, 7); [['L', 1], ['R', -1]].forEach(([sd, x]) => b.hand(sd, [x * 0.17, 1.02 + 0.09 * j, 0.53], { open: 1, fingers: [0, 1, 0.1], palm: [0, 0, 1], pole: [x, -1, 0] })); } }
  };
  ACTS.party = Object.assign({}, ACTS.dance, { say: 'dancing at a party', emoji: '🎉' });

  /* shared furniture */
  function chair(k) { const y = k.seat; k.box(0.42, 0.035, 0.42, '#b5895a', [0, y - 0.018, -0.04]); [[-0.18, -0.22], [0.18, -0.22], [-0.18, 0.14], [0.18, 0.14]].forEach(([x, z]) => k.box(0.035, y - 0.03, 0.035, '#8a5a33', [x, (y - 0.03) / 2, z])); k.box(0.42, 0.42, 0.03, '#b5895a', [0, y + 0.27, -0.27]); }
  function table(k, y) { k.box(1.0, 0.035, 0.55, '#c79a66', [0, y, 0.5]); [[-0.45, 0.28], [0.45, 0.28], [-0.45, 0.72], [0.45, 0.72]].forEach(([x, z]) => k.box(0.045, y, 0.045, '#a87a45', [x, y / 2, z])); }
  function desk(k) { chair(k); table(k, k.seat + 0.27); }
  /* a guitar: its body's middle at 0,0,0, the neck along +x, its face toward +z */
  function guitar(k) {
    const g = k.group();
    const out = [[0.17, 0], [0.165, 0.075], [0.12, 0.118], [0.065, 0.105], [0.02, 0.09], [-0.05, 0.125], [-0.13, 0.155], [-0.21, 0.12], [-0.245, 0]];
    const pts = out.concat(out.slice(1, -1).reverse().map(p => [p[0], -p[1]]));
    k.plate(pts, 0.085, '#c9742f', [0, 0, -0.085], g, true); k.plate(pts.map(p => [p[0] * 0.95 - 0.002, p[1] * 0.94]), 0.004, '#e39a4e', [0, 0, 0.004], g, true, { bare: 1 });
    k.disc(0.042, 0.004, '#3a2416', [0.045, 0, 0.0105], [PI / 2, 0, 0], g, { bare: 1 }); k.box(0.02, 0.085, 0.008, '#3a2416', [-0.12, 0, 0.012], 0, g);
    k.box(0.56, 0.044, 0.022, '#6b4225', [0.41, 0, 0.006], 0, g); k.box(0.13, 0.066, 0.02, '#4a2d18', [0.745, 0, 0], [0, 0.12, 0], g); for (let i = 0; i < 7; i++) k.box(0.003, 0.044, 0.002, '#d8d0b8', [0.24 + i * 0.062, 0, 0.018], 0, g, { bare: 1 });
    [-0.012, 0, 0.012].forEach(y => k.box(0.8, 0.0018, 0.0018, '#f4efe0', [0.29, y, 0.02], 0, g, { bare: 1 })); [-1, 1].forEach(s => [0.7, 0.745, 0.79].forEach(x => k.ball(0.009, 0.012, 0.009, '#d8d8d8', [x, s * 0.043, 0], g)));
    return g;
  }
  /* the pictures on the painter's canvas */
  function scenery(g, v) {
    const W = g.canvas.width, H = g.canvas.height, R = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x * W, y * H, w * W, h * H); }, C = (c, x, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(x * W, y * H, r * H, 0, 7); g.fill(); };
    const P = (c, p) => { g.fillStyle = c; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0] * W, q[1] * H) : g.moveTo(q[0] * W, q[1] * H)); g.fill(); };
    R('#fdfbf4', 0, 0, 1, 1); R('#8fd0f0', 0.03, 0.04, 0.94, 0.55);
    C('#ffd94a', 0.78, 0.22, 0.1);
    if (v === 'beach') { R('#2f8fd0', 0.03, 0.46, 0.94, 0.24); [0.52, 0.6].forEach(y => R('#bfe6f7', 0.12, y, 0.3, 0.014)); P('#f2dca0', [[0.03, 0.7], [0.5, 0.64], [0.97, 0.72], [0.97, 0.96], [0.03, 0.96]]); g.strokeStyle = '#8a5a33'; g.lineWidth = W * 0.02; g.beginPath(); g.moveTo(0.27 * W, 0.86 * H); g.lineTo(0.3 * W, 0.45 * H); g.stroke(); P('#e5484d', [[0.12, 0.48], [0.3, 0.3], [0.48, 0.48]]); P('#ffffff', [[0.6, 0.5], [0.66, 0.3], [0.72, 0.5]]); }
    else { P('#8a94b8', [[0.03, 0.6], [0.24, 0.2], [0.42, 0.52], [0.55, 0.3], [0.78, 0.6]]); P('#ffffff', [[0.19, 0.3], [0.24, 0.2], [0.29, 0.3]]); P('#5fae5f', [[0.03, 0.58], [0.4, 0.5], [0.97, 0.6], [0.97, 0.96], [0.03, 0.96]]); P('#3f8f4a', [[0.03, 0.76], [0.5, 0.66], [0.97, 0.8], [0.97, 0.96], [0.03, 0.96]]); P('#58b5e8', [[0.5, 0.62], [0.55, 0.62], [0.72, 0.96], [0.5, 0.96]]); R('#7a4a26', 0.185, 0.66, 0.03, 0.16); C('#2f7a3a', 0.2, 0.58, 0.12); }
  }
  function words(g, text, size, ink, paper) { const { width: W, height: H } = g.canvas; if (paper) { g.fillStyle = paper; g.fillRect(0, 0, W, H); } g.fillStyle = ink || '#000'; g.font = `700 ${H * size}px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H * 0.54); }

  /* ══ THE PAGE'S SIDE ══════════════════════════════════════════════════════ */
  const CSS = `
.act3d{ display:inline-block; position:relative; width:100%; max-width:240px; min-width:0; vertical-align:top; border-radius:12px; overflow:hidden; line-height:0;
  background:linear-gradient(#f8f1e4, #efe3cd); border:1.5px solid rgba(0,0,0,.09); }
.act3d.bg-out{ background:linear-gradient(#bfe2f6, #e9f6ea); } .act3d.bg-sea{ background:linear-gradient(#aedcf5, #e6f6fd); } .act3d.bg-road{ background:linear-gradient(#c6e4f5, #eef4ee); } .act3d.bg-night{ background:linear-gradient(#e9dcf7, #fbe6ef); }
.act3d.dream{ border:2px dashed #8f7bd1; border-radius:22px; } .act3d.dream canvas{ opacity:.88; }
.act3d canvas{ display:block; width:100%; height:100%; }
.act3d[data-emoji]::after{ content:attr(data-emoji); position:absolute; top:4px; right:4px; width:1.65em; height:1.65em; border-radius:50%; display:flex; align-items:center; justify-content:center;
  font-size:var(--act-emoji, 1.35rem); line-height:1; background:rgba(255,255,255,.93); box-shadow:0 1px 4px rgba(0,0,0,.28); animation:act-beat 1.6s ease-in-out infinite; }
.act3d.flat::before{ content:attr(data-flat); position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:3rem; line-height:1; }
.act-row{ display:flex; gap:8px; justify-content:center; align-items:flex-start; margin:2px 0 7px; } .act-row .act3d{ flex:1 1 0; }
.bubble .act-row{ width:fit-content; max-width:100%; } .bubble .act-row .act3d{ flex:0 1 auto; width:min(200px, 32vw); } .bubble .act-row .act3d:only-child{ width:min(200px, 56vw); }
.act-say{ position:relative; display:inline-flex; flex-direction:column; align-items:center; max-width:100%; padding:8px; border-radius:18px; background:var(--surface-2); border:1.5px solid var(--color-border-primary); }
.act-say::after{ content:''; position:absolute; left:28px; bottom:-8px; width:13px; height:13px; background:inherit; border:inherit; border-width:0 1.5px 1.5px 0; transform:rotate(45deg); }
.act-say .act-row{ margin:0; width:100%; } .act-say .act-words{ font-weight:700; margin-top:5px; text-align:center; line-height:1.35; }
.act-stage{ position:fixed; left:-9999px; top:0; pointer-events:none; }
html[data-theme="dark"] .act3d{ filter:brightness(.9); }
@keyframes act-beat{ 50%{ transform:scale(1.14); } }
@media (prefers-reduced-motion:reduce){ .act3d[data-emoji]::after{ animation:none; } }`;
  function styles() { if (document.getElementById('house-acts-styles')) return; const s = document.createElement('style'); s.id = 'house-acts-styles'; s.textContent = CSS; document.head.insertBefore(s, document.head.querySelector('style')); }
  function html(o) {
    styles();
    const [act, v] = String(o.act).split(':'), a = ACTS[act]; if (!a) { console.warn('HouseActs3D: no activity called ' + act); return ''; }
    const f = FEEL[o.feel || 'none'] || FEEL.none, who = o.who || 'priya', name = (CAST[who] || {}).name || who;
    const variant = v || (act === 'party' ? 'party' : ''), label = o.label || (o.hide ? a.say : name + ' ' + (f.say ? f.say + ' ' : 'is ') + a.say);
    return `<span class="act3d bg-${a.bg || 'room'}${f.dream && !o.hide ? ' dream' : ''}" data-act3d="${esc([who, act, variant, o.feel || 'none'].join('|'))}"${f.emoji && !o.hide ? ` data-emoji="${f.emoji}"` : ''} data-flat="${a.emoji}"`
      + ` role="img" aria-label="${esc(label)}" style="aspect-ratio:${(o.aspect || 4 / 3).toFixed(4)}"></span>`;
  }
  const pics = list => '<span class="act-row">' + [].concat(list).map(html).join('') + '</span>';
  const say = (text, list) => '<span class="act-say">' + pics(list) + (text ? '<span class="act-words">' + text + '</span>' : '') + '</span>';

  const still = global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const seen = new Map();                         // element → { cv, g, on, phase, spec, done }
  let eye = null, S = null, opening = null, flat = !hasGL();
  function hasGL() { try { const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return false; const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return !!(global.HouseCharacter && global.HouseHead3D && global.HouseCharacterThree); } catch (e) { return false; } }
  function find() {
    document.querySelectorAll('.act3d[data-act3d]').forEach(el => {
      if (seen.has(el)) return;
      if (flat) { el.classList.add('flat'); return; }
      const cv = el.querySelector('canvas') || el.appendChild(document.createElement('canvas'));
      cv.setAttribute('aria-hidden', 'true');
      const [who, act, v, feel] = el.dataset.act3d.split('|');
      const e = { el, cv, g: cv.getContext('2d'), on: false, spec: { who, act, v, feel }, t0: (seen.size * 0.73) % 3, drawn: 0 };
      seen.set(el, e); if (eye) eye.observe(el); else e.on = true;
    });
    seen.forEach((e, el) => { if (!el.isConnected) { if (eye) eye.unobserve(el); seen.delete(el); } });
    if (!flat && seen.size) open();
  }
  function goFlat(e) { console.warn('house-acts-three.js: 3D could not start, showing emoji instead.', e || ''); flat = true; seen.forEach((x, el) => { x.cv.remove(); el.classList.add('flat'); }); seen.clear(); }
  function start() {
    if (global.IntersectionObserver) eye = new IntersectionObserver(list => list.forEach(x => { const e = seen.get(x.target); if (e) e.on = x.isIntersecting; }), { rootMargin: '80px' });
    let q = false; new MutationObserver(() => { if (q) return; q = true; setTimeout(() => { q = false; find(); }, 0); }).observe(document.body, { childList: true, subtree: true });
    find();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  /* ══ THE 3D SIDE ══════════════════════════════════════════════════════════ */
  function open() {
    if (opening) return;
    opening = (async () => {
      const q = /[?&]three=([^&#]+)/.exec(location.search), url = (q && decodeURIComponent(q[1])) || document.documentElement.getAttribute('data-house-three') || THREE_URL;
      const T = await import(new URL(url, document.baseURI).href);
      const renderer = new T.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(min(2, max(1.5, global.devicePixelRatio || 1))); renderer.setSize(BOX, BOX, false); renderer.setClearColor(0x000000, 0);
      const host = document.createElement('div'); host.className = 'act-stage'; host.setAttribute('aria-hidden', 'true'); renderer.domElement.style.cssText = `width:${BOX}px;height:${BOX}px`; host.appendChild(renderer.domElement); document.body.appendChild(host);
      const scene = new T.Scene(), hemi = new T.HemisphereLight(0xffffff, 0x8a8f99, 2.2), sun = new T.DirectionalLight(0xffffff, 1.6); scene.add(hemi, sun, sun.target);
      const grad = new T.DataTexture(new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 3, 1); grad.minFilter = grad.magFilter = T.NearestFilter; grad.needsUpdate = true;
      const crowd = global.HouseCharacterThree.crowd(T, { scene, renderer, max: 32, heads: 32, items: 1, atlas: 2048, line: 1.1 });
      S = { T, renderer, scene, sun, grad, crowd, cam: new T.PerspectiveCamera(20, 1, 0.1, 60), people: new Map(), sets: new Map(), use: 0 };
      renderer.domElement.addEventListener('webglcontextlost', () => { S = null; goFlat('the graphics card was reset'); });
      requestAnimationFrame(loop);
    })().catch(goFlat);
  }
  let turn = 0;
  function loop(now) {
    if (!S) return;
    requestAnimationFrame(loop);
    if (document.hidden) return;
    const list = [...seen.values()].filter(e => e.on && e.el.isConnected && e.cv.clientWidth);
    if (!list.length) return;
    const t1 = performance.now(), n = list.length;
    // as many as fit in a frame, taking turns; each about 30 times a second at most
    for (let i = 0; i < n && performance.now() - t1 < 11; i++) {
      const e = list[(turn + i) % n]; if (now - e.drawn < 30) continue;
      if (still && e.drawn && !e.wait) continue;
      try { draw(e, now); } catch (err) { console.warn('house-acts-three.js: ' + e.spec.act, err); seen.delete(e.el); e.cv.remove(); e.el.classList.add('flat'); }
      if (i === n - 1 || performance.now() - t1 >= 11) { turn = (turn + i + 1) % n; }
    }
  }

  /* a person: one for each look (who, face, clothes), used again by every picture that needs them */
  function person(who, feel, wear) {
    const HC = global.HouseCharacter, d = Object.assign({}, CAST[who] || CAST.priya), f = FEEL[feel] || FEEL.none;
    if (wear) { const w = Object.assign({}, wear); if (w.swim) { delete w.swim; Object.assign(d, d.bodyType === 'female' ? { upperGarment: 'swimsuit', upperColor: d.upperColor, lowerGarment: null, footwear: null } : { upperGarment: null, lowerGarment: 'swimshorts', lowerColor: d.upperColor, footwear: null }); } Object.assign(d, w); }
    const key = who + JSON.stringify([f.face, wear]); let p = S.people.get(key);
    if (!p) {
      if (S.people.size >= 26) { let old = null; S.people.forEach((q, k) => { if (!old || q.used < old[1].used) old = [k, q]; }); S.crowd.remove(old[1].cp); S.people.delete(old[0]); }
      const c = HC.normalize(Object.assign(HC.defaults(), d, { eyebrows: f.face[0], eyes: f.face[1], mouth: f.face[2] }));
      p = { cp: S.crowd.add(c, { visible: false }), d: c }; p.cp.action = () => p.pose || { j: {}, turn: 0 };
      S.people.set(key, p);
      // their own measurements: how high the shoulders, the head and a comfortable seat are
      const G = S.crowd.probe(p.cp, { j: {}, turn: 0, head: 'front', x3: {} }), Y = v => (v[1] - G.g.low) * M;
      const sit = S.crowd.probe(p.cp, { j: { kneeL: 90, kneeR: -90 }, turn: 0, head: 'front', x3: { hipLSwing: 90, hipRSwing: 90, ankleLFlex: 90, ankleRFlex: 90 } }), Z = v => (v[1] - sit.g.low) * M;
      p.k = { head: Y(G.g.head), sh: Y(G.g.pts.shoulderL), seat: Z(sit.g.pts.root) - 16 * M - 0.02, sitHead: Z(sit.g.head) };
    }
    p.used = ++S.use; return p;
  }

  /* ── posing: what an activity's pose() moves ── */
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, DEG = 180 / PI;
  const into = (R, v) => [dot(v, R[0]), dot(v, R[1]), dot(v, R[2])], outOf = (R, v) => [0, 1, 2].map(i => R[0][i] * v[0] + R[1][i] * v[1] + R[2][i] * v[2]);
  function body(p, k) {
    const j = {}, x3 = {}, hands = {}, held = { left: 'hand_closed', right: 'hand_closed' };
    const b = { k: Object.assign(Object.create(k || {}), p.k), nod: 0, yaw: 0, tilt: 0, neck: 0, lean: 0, twist: 0, torsoTilt: 0, bodyTilt: 0, roll: 0, rootY: null, rise: 0,
      hand(sd, at, o) { hands[sd] = [at, o || {}]; held[sd === 'L' ? 'left' : 'right'] = o && o.open ? 'hand_open' : 'hand_closed'; },
      // a leg: thigh forward, knee bent, foot out to the side (degrees); the foot stays level
      leg(sd, fwd, knee, side) { const s = sd === 'L' ? 1 : -1; x3['hip' + sd + 'Swing'] = fwd; j['knee' + sd] = s * knee; j['hip' + sd] = -s * (side || 0); x3['ankle' + sd + 'Flex'] = knee; },
      legs(f, kn, s) { b.leg('L', f, kn, s); b.leg('R', f, kn, s); },
      toes(sd, a) { x3['ankle' + sd + 'Flex'] = (x3['ankle' + sd + 'Flex'] || 0) + a; }, tap(sd, a) { b.toes(sd, -a); },
      dip(sd, a) { b.leg(sd, a, a * 2, 6); },
      stance(w) { const a = w / 0.85 * DEG * 0.5; b.leg('L', 1, 3, a); b.leg('R', 1, 3, a); },
      sway(a) { j.root = a; j.torso = -a * 0.6; }, sit(w) { b.legs(90, 90, (w || 0.1) * 60); },
      walk(ph, A) { const q = sin(ph), kn = s => 5 + 34 * max(0, cos(ph + s)); b.leg('L', A * q, kn(0), 1); b.leg('R', -A * q, kn(PI), 1); b.torsoTilt = 3; b.twist = 5 * q; } };
    b.solve = () => {
      Object.assign(x3, { torsoTilt: b.torsoTilt, torsoTwist: b.twist, bodyTilt: b.bodyTilt, turn: b.roll, headYaw: b.yaw, headTilt: b.tilt, neckFlex: b.neck });
      j.torso = (j.torso || 0) + b.lean;
      const pose = { j, x3, turn: 0, head: 'front', nod: b.nod, held }, cp = p.cp;
      const G = S.crowd.probe(cp, pose), low = G.g.low, y0 = b.rootY != null ? b.rootY / M : b.rise / M - low;   // the hips' height, stage px
      cp.y = b.rootY != null ? b.rootY + low * M : b.rise;
      const Rc = G.g.frames.chest, len = (a, c) => hypot(...sub(a, c));
      for (const sd in hands) {
        const [at, o] = hands[sd], s = sd === 'L' ? 1 : -1, P = G.g.pts, sh = P['shoulder' + sd], a = len(sh, P['elbow' + sd]), c = len(P['elbow' + sd], P['wrist' + sd]);
        const fd = o.fingers ? unit(o.fingers) : null, to = [at[0] / M, at[1] / M - y0, at[2] / M];
        const w = fd ? add(to, fd, -12) : to, d = into(Rc, sub(w, sh)), D = clamp(hypot(...d), abs(a - c) + 3, a + c + (fd ? 0 : 12) - 0.6), C = fd ? c : c + 12, n = unit(d);
        let q = into(Rc, o.pole || [s * 0.55, -1, -0.35]); q = unit(add(q, n, -dot(q, n)));
        const ca = clamp((a * a + D * D - C * C) / (2 * a * D), -1, 1), e = add(n.map(v => v * a * ca), q, a * Math.sqrt(1 - ca * ca)), u = unit(e), f = unit(sub(n.map(v => v * D), e));
        // the upper arm's frame: −y along it, −x the way the elbow bends; then the joint angles that give it
        const bend = add(f, u, -dot(f, u)), X = unit(hypot(...bend) > 1e-3 ? bend.map(v => -v) : q), Y = u.map(v => -v), Z = cross(X, Y);
        j['shoulder' + sd] = -Math.atan2(-Y[0], Y[1]) * DEG; x3['shoulder' + sd + 'Swing'] = -Math.asin(clamp(Y[2], -1, 1)) * DEG; x3['arm' + sd + 'Roll'] = Math.atan2(-X[2], Z[2]) * DEG;
        const el = Math.acos(clamp(dot(u, f), -1, 1)); j['elbow' + sd] = el * DEG;
        if (fd) {                                  // the hand's own way: the fingers and the palm
          const Fy = f.map(v => -v), Fz = Z, Fx = cross(Fy, Fz), Rf = [Fx, Fy, Fz].map(v => outOf(Rc, v));
          const hy = fd.map(v => -v); let hz = o.palm ? unit(o.palm) : Rf[2]; hz = unit(add(hz, hy, -dot(hz, hy))); const hx = cross(hy, hz), A = into(Rf, hx), B = into(Rf, hy), H = into(Rf, hz);
          x3['wrist' + sd + 'Roll'] = Math.atan2(-A[2], A[0]) * DEG; j['wrist' + sd] = -Math.asin(clamp(A[1], -1, 1)) * DEG; x3['wrist' + sd + 'Swing'] = -Math.atan2(-H[1], B[1]) * DEG;
        }
      }
      p.pose = pose;
    };
    return b;
  }

  /* ── the things round them: built once for each activity, variant and size of person ── */
  function setOf(spec, p) {
    const key = [spec.act, spec.v, p.k.seat.toFixed(3), p.k.head.toFixed(2)].join('|'); let s = S.sets.get(key);
    if (!s) { const a = ACTS[spec.act], k = kit(spec.v, p.k); if (a.bg !== 'sea' || spec.act === 'beach') k.floor({ out: '#a9d59a', road: '#8f979e', night: '#d9b8e0' }[a.bg] || '#d8bd94'); s = { k, r: a.set ? a.set(k) : null }; S.sets.set(key, s); S.scene.add(k.root); }
    return s;
  }
  function kit(v, dims) {
    const { T, grad } = S, root = new T.Group(), hold = []; let floor = null; root.visible = false;
    const mesh = (geo, col, at, rot, to, o) => {
      o = o || {}; const mat = o.op || o.plain ? new T.MeshBasicMaterial({ color: col }) : new T.MeshToonMaterial({ color: col, gradientMap: grad });
      if (o.op) { mat.transparent = true; mat.opacity = o.op; mat.depthWrite = false; } if (o.two) mat.side = T.DoubleSide;
      const m = new T.Mesh(geo, mat); if (at) m.position.set(...at); if (rot) m.rotation.set(...rot);
      if (!o.op && !o.bare && !o.plain) {          // the line round it, like the people's
        const h = geo.clone(), P = h.attributes.position, N = h.attributes.normal, w = 0.0055;
        for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + N.getX(i) * w, P.getY(i) + N.getY(i) * w, P.getZ(i) + N.getZ(i) * w);
        m.add(new T.Mesh(h, new T.MeshBasicMaterial({ color: new T.Color(col).multiplyScalar(0.22), side: T.BackSide })));
      }
      (to || root).add(m); return m;
    };
    const k = Object.assign({
      v, root, hold, mesh,
      group(to) { const g = new T.Group(); (to || root).add(g); return g; },
      at(g, x, y, z) { g.updateMatrix(); const q = new T.Vector3(x, y, z).applyMatrix4(g.matrix); return [q.x, q.y, q.z]; },
      floor(c) { if (floor) { floor.removeFromParent(); floor = null; } if (c) floor = mesh(new T.CylinderGeometry(1.45, 1.45, 0.02, 56), c, [0, -0.012, 0.12], 0, null, { bare: 1 }); },
      box: (a, b, c, col, at, rot, to, o) => mesh(new T.BoxGeometry(a, b, c), col, at, rot, to, o),
      ball: (a, b, c, col, at, to, o) => mesh(new T.SphereGeometry(1, 18, 12).scale(a, b, c), col, at, 0, to, o),
      tube: (r, h, col, at, rot, to, o) => mesh(new T.CylinderGeometry(r, r, h, r > 0.05 ? 28 : 12), col, at, rot, to, o),
      disc: (r, h, col, at, rot, to, o) => mesh(new T.CylinderGeometry(r, r, h, 40), col, at, rot, to, o),
      rod(a, b, r, col, to) { const A = new T.Vector3(...a), B = new T.Vector3(...b), m = mesh(new T.CylinderGeometry(r, r, A.distanceTo(B), 10), col, A.clone().add(B).multiplyScalar(0.5).toArray(), 0, to); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.sub(A).normalize()); return m; },
      arc: (R, r, col, at, a, rot, to) => mesh(new T.TorusGeometry(R, r, 8, 36, a), col, at, rot, to),
      ring: (R, w, col, at, o) => mesh(new T.RingGeometry(R - w, R, 44).rotateX(-PI / 2), col, at, 0, null, o),
      wave: (R, col, at) => mesh(new T.TorusGeometry(R, 0.009, 6, 18, 1.5).rotateZ(-0.75 + PI / 2).rotateX(0), col, at, [PI / 2 - 0.2, 0, 0], null, { op: 0.9 }),
      plate(pts, h, col, at, to, round, o) { const s = new T.Shape(round ? new T.SplineCurve(pts.concat([pts[0]]).map(q => new T.Vector2(...q))).getPoints(64) : pts.map(q => new T.Vector2(...q))); return mesh(new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: h > 0.02, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }), col, at, 0, to, o); },
      picture(w, h, at, paint, to) { const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w); paint(c.getContext('2d')); const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tx, transparent: true })); m.position.set(...at); (to || root).add(m); return m; },
      // something in a hand (y up the arm, the fingers toward −y, z out of the palm), or on the back
      held(sd) { const g = new T.Group(); g.matrixAutoUpdate = false; root.add(g); hold.push([sd, g]); return g; }, on(part) { return k.held(part); },
      star(r, col) { const p = []; for (let i = 0; i < 10; i++) { const a = i * PI / 5 + PI / 2, q = i % 2 ? r * 0.45 : r; p.push([q * cos(a), q * sin(a)]); } const m = k.plate(p, 0.012, col, [0, 0, 0], null, false, { bare: 1 }); m.userData.face = 1; return m; },
      umbrella(R, h, cols, to) { for (let i = 0; i < 8; i++) mesh(new T.ConeGeometry(R, h, 3, 1, true, i * PI / 4, PI / 4), cols[i % 2], [0, 0, 0], 0, to, { two: 1, bare: 1 }); },
      // little moving things: music notes, drops, dust. Each gives back a function of the time
      notes(n, at) { const cs = ['#e5484d', '#2f6fbd', '#3aa655'], a = Array.from({ length: n }, (_, i) => { const m = k.picture(0.17, 0.17, at, g => words(g, i % 2 ? '♫' : '♪', 0.95, cs[i % 3])); m.userData.face = 1; return m; }); return t => a.forEach((m, i) => { const c = (t * 0.33 + i / n) % 1; m.position.set(at[0] + 0.1 * sin(c * 7 + i * 2) - 0.14 * i, at[1] - 0.25 + 0.55 * c, at[2]); m.material.opacity = sin(PI * c); }); },
      drops(n, col) { const a = Array.from({ length: n }, () => mesh(new T.SphereGeometry(0.012, 8, 6), col, [0, 0, 0], 0, null, { op: 0.9 })); return (t, at) => a.forEach((m, i) => { const c = (t * 0.9 + i / n) % 1, q = i * 2.4; m.position.set(at[0] + 0.13 * c * cos(q), at[1] + 0.35 * c - 0.55 * c * c, at[2] + 0.13 * c * sin(q)); m.material.opacity = 0.9 * (1 - c); }); },
      puffs(n) { const a = Array.from({ length: n }, () => mesh(new T.SphereGeometry(0.05, 10, 8), '#cbbd9f', [0, 0, 0], 0, null, { op: 0.6 })); return (t, at, dir) => a.forEach((m, i) => { const c = (t * 0.6 + i / n) % 1; m.position.set(at[0] + 0.25 * c * (i % 2 ? 1 : -1), at[1] + 0.12 * c, at[2] + 0.05 * i - 0.08); m.scale.setScalar(0.4 + c); m.material.opacity = 0.5 * (1 - c); }); }
    }, dims);
    return k;
  }

  /* ── one picture ── */
  function draw(e, now) {
    const { T, renderer, crowd, cam, sun } = S, spec = e.spec, a = ACTS[spec.act], f = FEEL[spec.feel] || FEEL.none;
    const wear = w => a.wear ? a.wear(spec.v, CAST[w] || CAST.priya) : null;
    const t = still ? 1.1 : now / 1000 * f.go + e.t0, me = person(spec.who, spec.feel, wear(spec.who)), set = setOf(spec, me), cast = [me];
    S.people.forEach(p => { p.cp.visible = false; }); S.sets.forEach(s => { s.k.root.visible = s === set; });
    const put = (p, x, z, face, fn, r) => { Object.assign(p.cp, { x, z, facing: face, visible: true }); const b = body(p, set.k); fn(b, t, r); b.solve(); };
    // unhappy people let their shoulders and heads drop a little
    const low = f === FEEL.hate || f === FEEL.dislike || f === FEEL.stand, main = (b, tt, r) => { a.pose(b, tt, r); if (low) { b.nod += 9; b.yaw += 9 * sin(now / 260) * (f === FEEL.stand || f === FEEL.hate ? 1 : 0.4); } };
    put(me, 0, 0, 0, main, set.r);
    (a.with || []).forEach((w, i) => { if (w.v && w.v !== spec.v) return; let who = CAST[spec.v] ? spec.v : w.who; if (who === spec.who) who = who === 'sam' ? 'priya' : 'sam';
      const p = person(who, w.same ? 'enjoy' : 'like', w.same ? wear(who) : null); if (cast.includes(p)) return; cast.push(p); put(p, w.x, w.z, w.face, w.pose || ((b, tt) => a.pose(b, tt, null)), null); });
    // the camera
    const [az, el, h, cx, cy0, cz] = (a.camOf && a.camOf(spec.v)) || (spec.v === 'class' ? [14, 7, 2.35, 0, 0.98, -0.1] : spec.v === 'wedding' ? [12, 7, 2.15, 0, 1.02, 0] : a.cam), cy = cy0 + (spec.act === 'swim' ? 0 : clamp((me.k.head - 1.55) * 0.6, -0.1, 0.1)), A = az * PI / 180, E = el * PI / 180, W = e.cv.clientWidth, H = e.cv.clientHeight, asp = W / H;
    const wide = a.with && cast.length > 1 ? 1.75 : 1.35, hh = max(h, wide / asp), dist = hh / 2 / Math.tan(cam.fov * PI / 360);
    cam.aspect = asp; cam.position.set(cx + dist * cos(E) * sin(A), cy + dist * sin(E), cz + dist * cos(E) * cos(A)); cam.lookAt(cx, cy, cz); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    sun.position.set(cx + 4 * sin(A - 0.6), 6, cz + 4 * cos(A - 0.6)); sun.target.position.set(cx, cy, cz);
    crowd.update(cam, now / 1000);
    // what is in the hands goes where the hands are
    const P = me.cp.placed; if (P) set.k.hold.forEach(([sd, g]) => {
      const q = sd === 'chest' ? { R: P.g.torsoR, grip: P.g.torsoAt } : P.g.hands[sd]; if (!q) return;
      const o = global.HouseCharacterThree.toWorld(P, q.grip), R = q.R; g.matrix.set(R[0][0], R[1][0], R[2][0], o[0], R[0][1], R[1][1], R[2][1], o[1], R[0][2], R[1][2], R[2][2], o[2], 0, 0, 0, 1); g.matrixWorldNeedsUpdate = true; });
    set.k.root.traverse(m => { if (m.userData.face) { const z = m.rotation.z; m.quaternion.copy(cam.quaternion); if (z && m.geometry.type !== 'PlaneGeometry') m.rotateZ(z); } });
    const vw = asp >= 1 ? BOX : BOX * asp, vh = asp >= 1 ? BOX / asp : BOX, pr = renderer.getPixelRatio();
    renderer.setViewport(0, 0, vw, vh); renderer.setScissor(0, 0, vw, vh); renderer.setScissorTest(true); renderer.clear(); renderer.render(S.scene, cam);
    const dpr = min(2, global.devicePixelRatio || 1), pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (e.cv.width !== pw || e.cv.height !== ph) { e.cv.width = pw; e.cv.height = ph; }
    e.g.clearRect(0, 0, pw, ph); e.g.imageSmoothingQuality = 'high';
    const dom = renderer.domElement; e.g.drawImage(dom, 0, dom.height - vh * pr, vw * pr, vh * pr, 0, 0, pw, ph);
    e.drawn = now; e.wait = crowd.stats().pending > 0;
  }

  global.HouseActs3D = { html, pics, say, ACTS, FEEL, cast(o) { if (o) Object.keys(o).forEach(k => { CAST[k] = Object.assign({}, CAST[k], o[k]); }); return CAST; }, get state() { return { flat, pictures: seen.size, people: S ? S.people.size : 0, drawn: [...seen.values()].filter(e => e.drawn).length }; } };
})(window);
