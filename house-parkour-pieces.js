/* ══════════════════════════════════════════════════════════════════════════
   house-parkour-pieces.js — the parkour pieces of the Parkour Builder: vault boxes,
   blocks, high walls, ledge walls, bars, ropes, poles, gaps to crawl under, the start,
   the checkpoints and the finish. Load it before house-engine.js: the engine adds
   window.HousePieces to its own furniture, so these pieces are placed, turned (R), moved,
   erased, undone and saved like any other.

   What a piece does in the game goes by its material (house-parkour-three.js reads it from
   the 3D scene's boxes), so a new piece only has to use the right one:
     pkrope  a rope or a thin beam to balance on, and to hang from     pkrung  a ladder's rung
     pkbar   a round bar: hang, swing, monkey bars                     pkpole  climb up and down it
     pkvrope a rope hanging down: climb it, swing on it (the game draws it itself, moving)
     pkvropew a rope down a wall (rappel, run round on the wall)       pkiron  its hook (only drawn)
     pkpanel a wall with holds on it: climb it anywhere                pkhold  the holds (only drawn)
     pkmat   a soft landing     pkstart · pkcheck · pkfinish   the pads (pkflag: only drawn)
   Anything else is simply solid: its edges can be grabbed, it can be vaulted, climbed and run on.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const m3 = (n, l, r, t, st) => `.m-${n}.fl{ fill:${l}; stroke:${st || l}; stroke-width:.5; } .m-${n}.fr{ fill:${r}; stroke:${st || r}; stroke-width:.5; } .m-${n}.ft{ fill:${t}; stroke:${st || t}; stroke-width:.5; }\n`;
  const css = m3('pkwood', '#c99a63', '#ab7d49', '#e2bb87', '#8a6236') + m3('pkpad', '#c9423a', '#a5332d', '#e2625a', '#7d2520') + m3('pkblue', '#3f7fc4', '#2f659f', '#69a2de', '#234d7b') +
    m3('pkorange', '#ee8a2c', '#c96f1b', '#f9ab5e', '#9a5312') + m3('pkgreen', '#4c9c62', '#3a7d4d', '#74bd87', '#2b5f3a') + m3('pkgrey', '#b9bcc2', '#999da5', '#d3d6da', '#7f838b') + m3('pkdark', '#4a505a', '#383d45', '#666d78', '#2a2e34') +
    m3('pkpanel', '#d8c7a4', '#bda97f', '#e8dcc0', '#9c8a63') + m3('pkhold', '#e0457b', '#b9305f', '#f27aa3') + m3('pkhold2', '#2fa7a0', '#218079', '#62cbc5') + m3('pkhold3', '#f0b429', '#cb931a', '#f8cd68') +
    m3('pkbar', '#d7dbe0', '#a9afb7', '#f1f3f5', '#6b727c') + m3('pkrope', '#e0b05a', '#bb8c3c', '#f1cd85', '#8b652a') + m3('pkrung', '#f0c419', '#c89f0c', '#fadb5f', '#94750a') + m3('pkpole', '#c9ced6', '#9aa1ab', '#e6e9ed', '#6b727c') +
    m3('pkvrope', '#d9a24a', '#b37f30', '#edc277', '#7d5820') +
    m3('pkvropew', '#d9a24a', '#b37f30', '#edc277', '#7d5820') + m3('pkiron', '#3b4047', '#2b2f35', '#565c65', '#1d2024') +
    m3('pkmat', '#3c6fd1', '#2e57a8', '#6c96e6', '#234384') + m3('pkstart', '#3aa655', '#2c8242', '#63cf7e', '#1f5f30') + m3('pkcheck', '#f0b429', '#c99014', '#ffd25e', '#94690b') + m3('pkfinish', '#7a45c9', '#5e33a0', '#a377e6', '#452377') + m3('pkflag', '#ffffff', '#dcdfe4', '#ffffff', '#8b9098');

  const FURN = {}, PIECES = {};
  const TIP = ' Tap it again to turn it, or press R before you tap. Drag it to move it.';
  const add = (id, group, word, emoji, w, d, h, hint, parts, plan) => {
    FURN[id] = { w, d, h, parkour: group, parts, plan }; PIECES[id] = { emoji, word, hint: hint + TIP };
  };
  const box = (P, u0, u1, v0, v1, z0, z1, m, x) => P(u0, u1, v0, v1, z0, z1, m, x);
  const block = (w, d, h, m) => P => [box(P, -w / 2, w / 2, -d / 2, d / 2, 0, h - 0.06, m), box(P, -w / 2, w / 2, -d / 2, d / 2, h - 0.06, h, 'pkgrey')];

  /* ── to vault ── */
  add('pkvault', 'vault', 'Vault box', '🟥', 1.6, 0.4, 0.9, 'A vault box, 0.9 m high: run at it to vault over.', P => [box(P, -0.8, 0.8, -0.2, 0.2, 0, 0.72, 'pkwood'), box(P, -0.8, 0.8, -0.2, 0.2, 0.72, 0.9, 'pkpad')], [[-0.8, 0, 0.8, 0]]);
  add('pklow', 'vault', 'Low box', '🟧', 1.6, 0.5, 0.55, 'A low box, 0.55 m high: a step vault.', P => [box(P, -0.8, 0.8, -0.25, 0.25, 0, 0.42, 'pkwood'), box(P, -0.8, 0.8, -0.25, 0.25, 0.42, 0.55, 'pkorange')]);
  add('pkkong', 'vault', 'Long box', '🟫', 1.4, 1.0, 1.0, 'A long box, 1 m high and 1 m across: run at it for a kong vault (the legs go through between the arms).', P => [box(P, -0.7, 0.7, -0.5, 0.5, 0, 0.84, 'pkwood'), box(P, -0.7, 0.7, -0.5, 0.5, 0.84, 1.0, 'pkblue')]);
  add('pkrail', 'vault', 'Rail', '➖', 2.0, 0.08, 1.0, 'A rail, 1 m high: vault over it, or walk along the top.', P => [box(P, -0.98, -0.92, -0.03, 0.03, 0, 0.95, 'pkdark'), box(P, 0.92, 0.98, -0.03, 0.03, 0, 0.95, 'pkdark'), box(P, -1, 1, -0.04, 0.04, 0.95, 1.0, 'pkrope')]);
  /* ── to stand on ── */
  add('pkblock1', 'block', 'Block 1.2 m', '🪨', 1, 1, 1.2, 'A concrete block, 1.2 m high.', block(1, 1, 1.2, 'cwall'));
  add('pkblock2', 'block', 'Block 2 m', '🪨', 1, 1, 2.0, 'A concrete block, 2 m high: jump, grab the edge and climb up.', block(1, 1, 2.0, 'cwall'));
  add('pkblock3', 'block', 'Block 3 m', '🪨', 1, 1, 3.0, 'A concrete block, 3 m high: run up it.', block(1, 1, 3.0, 'cwall'));
  add('pkplat2', 'block', 'Platform 2 m', '🟦', 3, 3, 2.0, 'A big platform, 3 × 3 m and 2 m high.', block(3, 3, 2.0, 'cwall'));
  add('pkplat3', 'block', 'Platform 3 m', '🟦', 3, 3, 3.0, 'A big platform, 3 × 3 m and 3 m high.', block(3, 3, 3.0, 'cwall'));
  add('pkmat', 'block', 'Crash mat', '🟪', 3, 3, 0.3, 'A soft mat: a long fall onto it doesn’t hurt.', P => [box(P, -1.5, 1.5, -1.5, 1.5, 0, 0.3, 'pkmat')]);
  /* ── walls ── */
  const wall = h => P => [box(P, -1.5, 1.5, -0.15, 0.15, 0, h - 0.08, 'brick'), box(P, -1.5, 1.5, -0.15, 0.15, h - 0.08, h, 'pkgrey')];
  add('pkwall2', 'wall', 'Wall 2.2 m', '🧱', 3, 0.3, 2.2, 'A wall 2.2 m high: jump and grab the top.', wall(2.2));
  add('pkwall3', 'wall', 'Wall 3.2 m', '🧱', 3, 0.3, 3.2, 'A wall 3.2 m high: run up it to reach the top, or run along it.', wall(3.2));
  add('pkwall5', 'wall', 'Wall 5 m', '🧱', 3, 0.3, 5.0, 'A wall 5 m high, too high to climb: run along it, or bounce off it (tic tac).', wall(5.0));
  add('pkledges', 'wall', 'Ledge wall', '🪜', 3, 0.5, 5.0, 'A wall 5 m high with ledges for the fingers: climb from one to the next, up and sideways.', P => [box(P, -1.5, 1.5, -0.15, 0.15, 0, 4.92, 'brick'), box(P, -1.5, 1.5, -0.15, 0.15, 4.92, 5, 'pkgrey'),
    ...[[-1.5, 1.5, 2.1], [-1.5, -0.3, 2.95], [0.3, 1.5, 3.3], [-0.9, 0.5, 4.1]].map(([a, b, z]) => box(P, a, b, 0.15, 0.25, z - 0.1, z, 'pkorange'))], [[-1.5, 0.2, 1.5, 0.2]]);
  add('pkedge', 'wall', 'Narrow ledge', '📏', 3, 0.6, 3.6, 'A wall with a ledge for the feet only 20 cm deep, 1.2 m up: wall shimmy along it, face to the wall.', P => [box(P, -1.5, 1.5, -0.3, 0.05, 0, 3.52, 'cwall'), box(P, -1.5, 1.5, -0.3, 0.05, 3.52, 3.6, 'pkgrey'), box(P, -1.5, 1.5, 0.05, 0.25, 1.08, 1.2, 'pkorange')], [[-1.5, 0.15, 1.5, 0.15]]);
  add('pkgap', 'wall', 'Narrow gap', '🚶', 4.4, 1.6, 2.6, 'Two blocks 2.6 m high with an opening of only 40 cm between them: walk into it to sidle through, back to one side.', P => [-1, 1].flatMap(s => { const a = s < 0 ? -2.2 : 0.2, b = s < 0 ? -0.2 : 2.2; return [box(P, a, b, -0.8, 0.8, 0, 2.54, 'cwall'), box(P, a, b, -0.8, 0.8, 2.54, 2.6, 'pkgrey')]; }), [[0, -0.8, 0, 0.8]]);
  add('pkstorey', 'wall', 'Two-storey block', '🏢', 4, 3, 6.0, 'Two storeys, 6 m high, with a ledge 37 cm deep along the front and one side at 3 m, level with a 3 m platform: sidle along it, back to the wall, crouch to get past the street sign, and go on round the corner.', P => {
    const out = [box(P, -2, 2, -1.5, 1.5, 0, 5.9, 'brick'), box(P, -2, 2, -1.5, 1.5, 5.9, 6, 'pkgrey'), box(P, -2, 2.37, 1.5, 1.87, 2.86, 3, 'pkorange'), box(P, 2, 2.37, -1.5, 1.5, 2.86, 3, 'pkorange')];
    for (const z of [0.9, 3.9]) { for (const u of [-1.2, 0, 1.2]) out.push(box(P, u - 0.32, u + 0.32, 1.5, 1.515, z, z + 1.2, 'pkflag')); for (const v of [-0.75, 0.75]) out.push(box(P, 2, 2.015, v - 0.32, v + 0.32, z, z + 1.2, 'pkflag')); }
    // a street sign sticking out over the ledge, its lower edge 1.42 m up: only crouching goes under it
    out.push(box(P, 0.58, 0.62, 1.5, 2.2, 4.72, 4.75, 'lampost'), box(P, 0.58, 0.62, 1.5, 1.53, 4.4, 4.8, 'lampost'), box(P, 0.575, 0.625, 1.54, 2.16, 4.42, 4.72, 'signgreen', { deco: 'sign', sign: { text: 'DUCK ST', emoji: '', color: 'green' } }));
    return out; }, [[-2, 1.68, 2.18, 1.68], [2.18, 1.68, 2.18, -1.5]]);
  add('pkclimb', 'wall', 'Climbing wall', '🧗', 3, 0.4, 4.0, 'A climbing wall with holds: climb it any way you like.', P => {
    const out = [box(P, -1.5, 1.5, -0.2, 0.12, 0, 4.0, 'pkpanel')], M = ['pkhold', 'pkhold2', 'pkhold3']; let k = 0;
    for (let z = 0.45; z < 3.9; z += 0.42) for (let u = -1.25 + (Math.round(z * 10) % 2 ? 0.2 : 0); u < 1.4; u += 0.45) { const du = ((k * 37) % 11 - 5) * 0.015, dz = ((k * 53) % 9 - 4) * 0.015; out.push(box(P, u + du - 0.05, u + du + 0.05, 0.12, 0.18, z + dz - 0.035, z + dz + 0.035, M[k % 3])); k++; }
    return out; });
  /* ── to hang from, to climb, to balance on ── */
  const post = (P, u, v, h, m) => box(P, u - 0.05, u + 0.05, v - 0.05, v + 0.05, 0, h, m || 'pkdark');
  const barP = h => P => [post(P, -1.05, 0, h + 0.1), post(P, 1.05, 0, h + 0.1), box(P, -1.0, 1.0, -0.025, 0.025, h - 0.05, h, 'pkbar')];
  add('pkbar2', 'hang', 'Bar 2.4 m', '🤸', 2.2, 0.1, 2.4, 'A bar 2.4 m up: hang from it, swing and let go.', barP(2.4), [[-1.05, 0, 1.05, 0]]);
  add('pkbar3', 'hang', 'Bar 3.4 m', '🤸', 2.2, 0.1, 3.4, 'A high bar, 3.4 m up: get to it from a platform or another bar.', barP(3.4), [[-1.05, 0, 1.05, 0]]);
  add('pkbars', 'hang', 'Double bar', '🎪', 2.2, 0.1, 4.8, 'Two bars, one 2.3 m over the other: swing on the low one, let go on the way up, turn over in the air and catch the high one.', P => [post(P, -1.05, 0, 4.8), post(P, 1.05, 0, 4.8), ...[2.4, 4.7].map(h => box(P, -1.0, 1.0, -0.025, 0.025, h - 0.05, h, 'pkbar'))], [[-1.05, 0, 1.05, 0]]);
  add('pkmonkey', 'hang', 'Monkey bars', '🐒', 1.2, 4.0, 2.5, 'Monkey bars, 4 m long: go along them hand over hand.', P => {
    const out = [[-0.55, -1.95], [0.55, -1.95], [-0.55, 1.95], [0.55, 1.95]].map(([u, v]) => post(P, u, v, 2.5));
    out.push(box(P, -0.58, -0.52, -1.9, 1.9, 2.5, 2.56, 'pkdark'), box(P, 0.52, 0.58, -1.9, 1.9, 2.5, 2.56, 'pkdark'));
    for (let v = -1.75; v < 1.8; v += 0.5) out.push(box(P, -0.5, 0.5, v - 0.02, v + 0.02, 2.46, 2.5, 'pkbar'));
    return out; }, [-1.5, -0.75, 0, 0.75, 1.5].map(v => [-0.55, v, 0.55, v, 1]));
  add('pkrope', 'hang', 'Tightrope', '🪢', 5.0, 0.2, 2.4, 'A tightrope, 5 m long and 2 m up: walk along it, or hang from it and shimmy.', P => [post(P, -2.4, 0, 2.05), post(P, 2.4, 0, 2.05), box(P, -2.45, 2.45, -0.02, 0.02, 1.96, 2.0, 'pkrope')], [[-2.4, 0, 2.4, 0]]);
  add('pkrope3', 'hang', 'High rope', '🪢', 5.0, 0.2, 3.4, 'A rope 5 m long and 3 m up, level with a 3 m platform: crawl along under it, upside down, or walk along it.', P => [post(P, -2.4, 0, 3.05), post(P, 2.4, 0, 3.05), box(P, -2.45, 2.45, -0.02, 0.02, 2.96, 3.0, 'pkrope')], [[-2.4, 0, 2.4, 0]]);
  /* a rope hanging from a frame; while the game is on, the builder leaves the rope itself out (HousePieces.playing) */
  const hanging = (w, h, low) => P => [post(P, -w, 0, h), post(P, w, 0, h), box(P, -w - 0.05, w + 0.05, -0.05, 0.05, h, h + 0.1, 'pkdark'), ...(global.HousePieces.playing ? [] : [box(P, -0.025, 0.025, -0.025, 0.025, low, h, 'pkvrope', { cyl: 'mat' })])];
  add('pkropeclimb', 'hang', 'Climbing rope', '🧵', 2.6, 0.1, 5.1, 'A rope hanging from a frame 5 m high: climb it, swing on it and jump off.', hanging(1.25, 5, 0.35), [[-1.25, 0, 1.25, 0]]);
  add('pkropeswing', 'hang', 'Swing rope', '🐵', 4.2, 0.1, 6.6, 'A long rope hanging from a frame 6.5 m high, its end 2 m up: jump to it from a platform, swing, and let go. Stand it about 2.5 m from the edge.', hanging(2.05, 6.5, 2.0), [[-2.05, 0, 2.05, 0]]);
  /* a rope down a wall: put on the square in front of the wall, facing away from it. len: how many storeys it is long (1–4); it hangs from the top of the last one, its end 35 cm up */
  const STOREY = 2.8, ropeLen = f => Math.max(1, Math.min(4, (f && f.len) || (global.HousePieces && global.HousePieces.ropeLen) || 2));
  add('pkwallrope', 'hang', 'Wall rope', '🧗‍♂️', 0.6, 1.0, 5.6, 'A rope hanging down a wall: put it on the square in front of the wall, facing away from it. Rappel up and down it, or run from side to side on the wall and jump off. Its length, in storeys, is set below.', (P, side, f) => {
    const top = ropeLen(f) * STOREY - 0.15; return [box(P, -0.03, 0.03, -0.5, -0.3, top, top + 0.05, 'pkiron'), box(P, -0.07, 0.07, -0.5, -0.47, top - 0.06, top + 0.12, 'pkiron'), ...(global.HousePieces.playing ? [] : [box(P, -0.025, 0.025, -0.4, -0.35, 0.35, top, 'pkvropew', { cyl: 'mat' })])]; });
  FURN.pkwallrope.len = [1, 2, 3, 4];
  add('pkbeam', 'hang', 'Balance beam', '📐', 3.0, 0.16, 0.8, 'A balance beam 0.8 m up.', P => [post(P, -1.35, 0, 0.7), post(P, 1.35, 0, 0.7), box(P, -1.5, 1.5, -0.06, 0.06, 0.68, 0.8, 'pkwood')], [[-1.5, 0, 1.5, 0]]);
  add('pkladder', 'hang', 'Ladder', '🪜', 0.6, 0.16, 3.6, 'A ladder 3.6 m high: walk into it to climb.', P => { const out = [box(P, -0.28, -0.23, -0.04, 0.04, 0, 3.6, 'pkdark'), box(P, 0.23, 0.28, -0.04, 0.04, 0, 3.6, 'pkdark')]; for (let z = 0.3; z < 3.55; z += 0.3) out.push(box(P, -0.23, 0.23, -0.02, 0.02, z - 0.02, z + 0.02, 'pkrung')); return out; }, [[-0.28, 0, 0.28, 0]]);
  add('pkpole', 'hang', 'Pole', '💈', 0.3, 0.3, 4.5, 'A pole 4.5 m high: climb it, slide down it, jump off it.', P => [box(P, -0.14, 0.14, -0.14, 0.14, 0, 0.05, 'pkdark'), box(P, -0.045, 0.045, -0.045, 0.045, 0.05, 4.5, 'pkpole', { cyl: 'mat' })]);
  /* ── to go under ── */
  const gate = (gap, top, m) => P => [box(P, -1.5, -1.4, -0.2, 0.2, 0, top, 'pkdark'), box(P, 1.4, 1.5, -0.2, 0.2, 0, top, 'pkdark'), box(P, -1.4, 1.4, -0.2, 0.2, gap, top, m)];
  add('pkcrawl', 'under', 'Crawl gap', '🐛', 3, 0.4, 2.2, 'A barrier with a gap of 0.65 m under it: crawl under, or slide under at a run.', gate(0.65, 2.2, 'pkgreen'));
  add('pkduck', 'under', 'Duck gap', '🧎', 3, 0.4, 2.4, 'A barrier with a gap of 1.2 m under it: crouch, or slide under at a run.', gate(1.2, 2.4, 'pkorange'));
  add('pktunnel', 'under', 'Crawl tunnel', '🕳️', 1.4, 3.0, 0.95, 'A tunnel 3 m long and 0.8 m high inside: crawl through it, or run over the top.', P => [box(P, -0.7, -0.55, -1.5, 1.5, 0, 0.8, 'pkgreen'), box(P, 0.55, 0.7, -1.5, 1.5, 0, 0.8, 'pkgreen'), box(P, -0.7, 0.7, -1.5, 1.5, 0.8, 0.95, 'pkgreen')]);
  /* ── the course ── */
  const pad = m => P => [box(P, -0.45, 0.45, -0.45, 0.45, 0, 0.05, m), box(P, -0.44, -0.4, -0.44, -0.4, 0.05, 1.7, 'pkflag'), box(P, -0.4, 0.05, -0.43, -0.41, 1.35, 1.7, m)];
  add('pkstart', 'course', 'Start', '🟢', 0.9, 0.9, 1.7, 'Where the run starts. The runner faces the way the pad does.', pad('pkstart'));
  add('pkcheck', 'course', 'Checkpoint', '🟡', 0.9, 0.9, 1.7, 'A checkpoint: after a bad fall you go on from the last one.', pad('pkcheck'));
  add('pkfinish', 'course', 'Finish', '🏁', 0.9, 0.9, 1.7, 'The finish: it stops the clock.', pad('pkfinish'));

  global.HousePieces = { FURN, PIECES, css, playing: false, ropeLen: 2, maxSize: 40, GROUPS: [['course', '🏁 Start, checkpoints and finish'], ['vault', '🤾 To vault over'], ['block', '🪨 To stand on'], ['wall', '🧱 Walls and ledges'], ['hang', '🤸 To hang from, climb and balance on'], ['under', '🐛 To go under']] };
})(typeof window !== 'undefined' ? window : globalThis);
