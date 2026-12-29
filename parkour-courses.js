/* parkour-courses.js — ready-made courses for the Parkour Builder, in the House Builder's own file format
   (each one a function that writes it out). Load before the page's script. */
(function (global) {
  'use strict';
  const E = 1, S = 2, W = 3, N = 0;
  const course = (name, cols, rows, fill) => () => {
    const L = [-1, 0, 1, 2].map(level => ({ level, edges: [], stairs: [], furniture: [], appliances: [], lights: [], pools: [], floorStyles: [], roofs: [], columns: [] })), F = l => L[l + 1];
    const put = (type, x, y, dir, l, o) => F(l || 0).furniture.push({ type, x, y, dir: dir || 0, items: [], ...o });
    /* a building: walls round it on each floor (windows now and then, a door), a roof on top */
    const house = (x0, y0, x1, y1, floors, roof, o) => { o = o || {};
      for (let l = 0; l < floors; l++) {
        const e = (oo, r, c, k) => F(l).edges.push(Object.assign({ o: oo, r, c, type: k % 3 === 1 && !o.blind ? 'window' : 'wall' }, o.side ? { sides: { m: o.side, p: o.side } } : {}));
        for (let c = x0; c < x1; c++) { e('h', y0, c, c - x0); e('h', y1, c, c - x0); } for (let r = y0; r < y1; r++) { e('v', r, x0, r - y0); e('v', r, x1, r - y0); }
      }
      if (roof) F(floors - 1).roofs.push(Object.assign({ x0, y0, x1, y1, material: 'clay', dir: 0 }, roof)); };
    fill({ put, house, F, pool: (x0, y0, x1, y1) => F(0).pools.push({ x0, y0, x1, y1 }), tree: (t, x, y) => F(0).appliances.push({ type: t, x, y, dir: 0 }),
      lamps: (...at) => at.forEach(([x, y]) => F(0).appliances.push({ type: 'lamppost', x, y, dir: 0, on: true })) });      // (they come on after dark)
    return { app: 'house-builder', version: 12, cols, rows, floors: L, name };
  };
  const COURSES = [
    { id: 'training', name: 'Training yard', emoji: '🏋️', text: 'One of everything: vaults, slides, wall runs, a rope, bars, a double bar to somersault up, ledges, a back eject, a tic tac, a gap and a high ledge to sidle along, and a rope down a wall to run round on.', make: course('Training yard', 40, 33, ({ put, house, pool, tree, lamps }) => {
      // first lane, going right: over and under
      put('pkstart', 1.5, 2.5, E); put('pklow', 6.5, 2.5, E); put('pkvault', 10.5, 2.5, E); put('pkkong', 14.5, 2.5, E); put('pkcrawl', 19.5, 2.5, E); put('pkduck', 24.5, 2.5, E); put('pktunnel', 29.5, 2.5, E); put('pkcheck', 33.5, 2.5, S);
      // second lane, going left: a wall run over the water, a rope, monkey bars
      put('pkwall5', 32.5, 6.5, N); put('pkwall5', 29.5, 6.5, N); put('pkwall5', 26.5, 6.5, N); pool(27, 7, 32, 10);
      put('pkcheck', 23.5, 8.5, W); put('pkplat2', 20.5, 8.5, N); put('pkrope', 16.5, 8.5, N); put('pkplat2', 12.5, 8.5, N); put('pkmonkey', 8.5, 8.5, E); put('pkcheck', 4.5, 8.5, S);
      // third lane, going right: ledges, a back eject, bars, a narrow ledge, a tic tac, the finish
      put('pkledges', 6.5, 13.5, W); put('pkplat3', 8.5, 13.5, N); put('pkbar3', 12.5, 13.5, E); put('pkplat2', 16.5, 13.5, N); put('pkblock1', 19.5, 12.5, N); put('pkedge', 21.5, 12.5, S); put('pkblock1', 23.5, 12.5, N); put('pkcheck', 26.5, 13.5, E);
      put('pkwall2', 29.5, 13.5, W); put('pkwall2', 31.5, 13.5, W); put('pkwall3', 36, 3, W); put('pkwall3', 38, 3, W); put('pkpole', 34, 14); put('pkplat3', 36.5, 13.5, N); put('pkfinish', 36.5, 9.5, N);
      put('pkclimb', 36.5, 6.5, N); tree('pinetree', 1.5, 6.5); tree('pinetree', 1.5, 11.5); tree('oaktree', 20.5, 5.5); put('pkropeclimb', 15.5, 5.5, E);
      // along the bottom, by itself: the double bar (swing on the low one, somersault up to the high one), and a platform to fly to from up there
      put('pkbars', 9.5, 19.5, E); put('pkplat3', 15.5, 19.5, N);
      // and after them: a gap to sidle through; a ladder to a platform, and from there the ledge of a two-storey block, round its corner to the next platform
      put('pkgap', 20.5, 19.5, E); put('pkladder', 24.5, 18.5, E); put('pkplat3', 26.5, 18.5, N); put('pkstorey', 30, 21, N); put('pkplat3', 32, 24, N);
      // at the very bottom: a three-storey wall with a rope down it: run from side to side and jump off, to the platform on the right or the ledges on the left. Or climb up to the roof
      house(9, 28, 21, 31, 3, { type: 'flat', material: 'concrete' }, { side: 'brick', blind: true }); put('pkwallrope', 15.5, 27.5, N, 0, { len: 3 }); put('pkplat3', 24.5, 27.5, N); put('pkledges', 5.5, 27.5, E);
      lamps([3.5, 0.5], [12.5, 0.5], [22.5, 0.5], [31.5, 0.5], [38.5, 1.5], [6.5, 5.5], [24.5, 5.5], [2.5, 10.5], [15, 11], [25, 11], [34, 11], [10.5, 16.5], [21.5, 16.5], [33.5, 16.5], [5.5, 21.5], [12.5, 21.5], [18.5, 23.5], [25.5, 23.5], [36.5, 20.5], [12.5, 25.5], [18.5, 25.5], [28.5, 28.5]);
    }) },
    { id: 'rooftops', name: 'Rooftops', emoji: '🏘️', text: 'Up onto the houses and across the roofs: gaps to jump, an alley for back ejects, a rope between two buildings.', make: course('Rooftops', 36, 20, ({ put, house, tree, lamps }) => {
      put('pkstart', 1.5, 4.5, E); put('pkvault', 5.5, 4.5, E);
      house(8, 2, 13, 7, 1, { type: 'flat', material: 'concrete' }, { side: 'brick' }); put('pkblock1', 7.5, 3.5, N);
      house(16, 2, 21, 7, 1, { type: 'flat', material: 'concrete' }, { side: 'lap' });
      house(23, 1, 28, 7, 2, { type: 'flat', material: 'concrete' }, { side: 'masonry' }); put('pkledges', 22.5, 5.5, W); put('pkcheck', 25.5, 3.5, S, 2);
      house(23, 10, 28, 15, 1, { type: 'gable', material: 'clay', dir: 0 }, { side: 'vertical' });
      house(16, 10, 21, 15, 1, { type: 'flat', material: 'concrete' }, { side: 'brick' }); put('pkcheck', 18.5, 12.5, W, 1);
      put('pkwall3', 13.5, 11.5, W); put('pkwall3', 11.5, 11.5, W); put('pkbar3', 9.5, 11.5, E); put('pkplat2', 5.5, 11.5, N); put('pkcrawl', 5.5, 15.5, N); put('pkfinish', 5.5, 18.5, N);
      put('pkpole', 30, 5); put('pkmat', 31.5, 12.5); tree('palmtree', 33.5, 3.5); tree('oaktree', 32.5, 16.5); tree('pinetree', 2.5, 8.5);
      lamps([3.5, 2.5], [14.5, 1.5], [14.5, 8.5], [21.5, 8.5], [29.5, 8.5], [14.5, 16.5], [21.5, 16.5], [8.5, 14.5], [2.5, 16.5]);
    }) },
    { id: 'ropes', name: 'Ropes', emoji: '🪢', text: 'Climb a rope to the first platform, crawl under a high rope upside down, then swing across two gaps.', make: course('Ropes', 40, 9, ({ put, tree, lamps }) => {
      put('pkstart', 1.5, 4.5, E); put('pkropeclimb', 5.5, 4.5, E); put('pkplat3', 8.5, 4.5, N); put('pkrope3', 12.5, 4.5, N); put('pkplat3', 16.5, 4.5, N);
      put('pkropeswing', 20.5, 4.5, E); put('pkplat3', 24.5, 4.5, N); put('pkropeswing', 28.5, 4.5, E); put('pkplat2', 32.5, 4.5, N); put('pkfinish', 37.5, 4.5, W); tree('pinetree', 12.5, 1.5); tree('oaktree', 34.5, 1.5); tree('palmtree', 24.5, 7.5);
      lamps([3.5, 2.5], [8.5, 7.5], [16.5, 7.5], [20.5, 7.5], [28.5, 1.5], [32.5, 7.5], [37.5, 2.5]);
    }) },
    { id: 'house', name: 'Through the house', emoji: '🚪', text: 'A gate, the front door, up the stairs, out over the roof, down a ladder, and through a revolving door.', make: course('Through the house', 34, 12, ({ put, house, tree, lamps, F }) => {
      const door = (l, o, r, c, q) => { const L = F(l).edges, i = L.findIndex(e => e.o === o && e.r === r && e.c === c), v = Object.assign({ o, r, c, type: 'door', swing: 0, closed: true }, q); if (i >= 0) L[i] = v; else L.push(v); }, line = (l, o, r, c, n, v) => { for (let i = 0; i < n; i++) F(l).edges.push(Object.assign({ o, r: r + (o === 'v' ? i : 0), c: c + (o === 'h' ? i : 0) }, v)); };
      put('pkstart', 1.5, 6.5, E); line(0, 'v', 1, 5, 10, { type: 'fence' }); F(0).edges.find(e => e.o === 'v' && e.c === 5 && e.r === 6).gate = true;
      house(8, 2, 15, 9, 2, { type: 'flat', material: 'concrete' }, { side: 'brick' }); door(0, 'v', 6, 8, { style: 'halfglass' });
      F(0).stairs.push({ r: 3, c: 10, dir: 1, type: 'straight', hand: 0 }); line(1, 'h', 3, 10, 3, { type: 'fence', style: 'railing' }); line(1, 'h', 4, 10, 3, { type: 'fence', style: 'railing' }); line(1, 'v', 3, 10, 1, { type: 'fence', style: 'railing' });
      line(1, 'h', 5, 8, 7, { type: 'wall' }); door(1, 'h', 5, 13, {}); door(1, 'v', 6, 15, { style: 'fullglass' }); put('pkcheck', 11.5, 7.5, E, 1);
      house(15, 4, 21, 9, 1, { type: 'flat', material: 'concrete' }, { side: 'lap' }); F(0).edges = F(0).edges.filter((e, i, L) => L.findIndex(q => q.o === e.o && q.r === e.r && q.c === e.c) === i); put('pkladder', 21.5, 6.5, E);
      house(24, 4, 28, 9, 1, { type: 'flat', material: 'concrete' }, { side: 'masonry' }); door(0, 'v', 6, 24, { style: 'revolving' }); door(0, 'v', 6, 28, { style: 'halfglass', swing: 2 }); put('pkfinish', 31.5, 6.5, W);
      F(0).lights.push({ r: 5, c: 9 }, { r: 5, c: 25 }); F(1).lights.push({ r: 3, c: 9 }, { r: 7, c: 9 }); tree('oaktree', 2.5, 2.5); tree('pinetree', 30.5, 2.5); lamps([3.5, 8.5], [6.5, 4.5], [22.5, 8.5], [29.5, 8.5]);
    }) },
    { id: 'empty', name: 'Empty yard', emoji: '🟩', text: 'Only a start and a finish: build your own.', make: course('My course', 24, 16, ({ put }) => { put('pkstart', 1.5, 7.5, E); put('pkfinish', 22.5, 7.5, W); }) }
  ];
  global.ParkourCourses = COURSES;
})(typeof window !== 'undefined' ? window : globalThis);
