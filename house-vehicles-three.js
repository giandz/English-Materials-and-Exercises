/* ══════════════════════════════════════════════════════════════════════════
   house-vehicles-three.js — 3D models of every vehicle of the City Playground
   (house-city.js), for any three.js scene. No textures, no files to load: each
   model is built from shapes into one mesh with colours in its vertices.

     const V = HouseVehicles3D.kit(THREE, { material });      // material: optional, your own
     const car = V.make({ kind: 'car', color: '#e53935' });   // → a THREE.Group
     scene.add(car);
     V.setTail(car, 'brake');                                 // 'off' · 'brake' · 'rev'
     V.spin(car, seconds);                                    // a small plane's propeller
     V.lights(car, seconds);                                  // a plane's strobes (its nav lights, and a ship's, stay on)
     V.roll(car, dt);                                         // its wheels: they turn as it goes, and the front ones (a
                                                              // motorbike's fork and handlebar) steer the way it is turning —
                                                              // both worked out from how the model has moved since the last call

   Units are the map's (a square is 60; a car 13 long). A model points along +x,
   stands on y = 0 and is centred on its own length; z is its right-hand side.
   The same kind and colours share one geometry, so a street full is cheap.

   kinds
     car · pickup · van · moto · tractor    { color }          (moto: { rider: false } for an empty one, { two: true } for two people)
     taxi
     bus                                    { body, trim }
     trailer                                { box, stripe }
     loco · coach                           { body, roof, stripe }
     boat                                   { color }
     ferry
     tug                                    { color }
     barge                                  { color, front, len, wid, boxes: [[x, z, length, width, colour], …] }
     cargo                                  { color, len, wid, boxes }
     plane · jet                            { color, fin }
     heli                                   { color, trim }      (its rotors: kit.spin(g, t, rate))
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const GLASS = '#9cc6de', TYRE = '#24272b', HUB = '#b9c0c7', DARK = '#34383e', STEEL = '#8f989f', LAMP = '#fff3a8';
  const TAIL = { off: 0x7a2a26, brake: 0xff2d1a, rev: 0xffffff };

  function kit(THREE, o) {
    o = o || {};
    const mat = o.material || new THREE.MeshLambertMaterial({ vertexColors: true });
    const tailMats = {};
    Object.keys(TAIL).forEach(k => { tailMats[k] = new THREE.MeshBasicMaterial({ color: TAIL[k] }); });
    const cache = {}, C = new THREE.Color(), M = new THREE.Matrix4();

    /* ── a mesh under construction: shapes go in, one geometry comes out ── */
    function Build() { this.p = []; this.n = []; this.c = []; this.tail = []; this.wl = []; this.front = null; this.parts = []; }
    Build.prototype = {
      geo(g, col, m) {
        if (m) g.applyMatrix4(m);
        const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position.array, N = q.attributes.normal.array;
        C.set(col);
        for (let i = 0; i < P.length; i++) { this.p.push(P[i]); this.n.push(N[i]); }
        for (let i = 0; i < P.length; i += 3) this.c.push(C.r, C.g, C.b);
        g.dispose(); if (q !== g) q.dispose();
        return this;
      },
      box(x0, x1, y0, y1, z0, z1, col) { return this.geo(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), col); },
      pair(x0, x1, y0, y1, z0, z1, col) { return this.box(x0, x1, y0, y1, z0, z1, col).box(x0, x1, y0, y1, -z1, -z0, col); },   // the same on both sides
      /* a block whose top can be smaller than its bottom: [x0, x1, half width] at y0 and at y1 */
      taper(a, y0, b, y1, col) {
        const v = [[a[0], y0, -a[2]], [a[1], y0, -a[2]], [a[1], y0, a[2]], [a[0], y0, a[2]], [b[0], y1, -b[2]], [b[1], y1, -b[2]], [b[1], y1, b[2]], [b[0], y1, b[2]]];
        return this.quads(v, [[4, 7, 6, 5], [0, 1, 2, 3], [3, 2, 6, 7], [1, 0, 4, 5], [2, 1, 5, 6], [0, 3, 7, 4]], col);
      },
      quads(v, f, col) {
        C.set(col);
        f.forEach(q => {
          const [a, b, c, d] = q.map(i => v[i]), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
          let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
          const l = Math.hypot(...n) || 1; n = n.map(k => k / l);
          [a, b, c, a, c, d].forEach(p => { this.p.push(...p); this.n.push(...n); this.c.push(C.r, C.g, C.b); });
        });
        return this;
      },
      /* a side view [[x, y], …] given a width, with rounded edges */
      side(pts, half, col, bevel) {
        const b = bevel == null ? 0.35 : bevel;
        const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))),
          { depth: Math.max(0.01, 2 * half - 2 * b), bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 4 });
        return this.geo(g.translate(0, 0, -(half - b)), col);
      },
      /* a flat shape seen from above [[x, z], …], from y0 to y1 */
      plate(pts, y0, y1, col) {
        const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1]))), { depth: y1 - y0, bevelEnabled: false });
        return this.geo(g.rotateX(-Math.PI / 2).translate(0, y0, 0), col);
      },
      cyl(r0, r1, h, x, y, z, col, axis, n) {   // along y (up), x or z; r0 at the start, r1 at the end; centred
        const g = new THREE.CylinderGeometry(r1, r0, h, n || 14);
        if (axis === 'x') g.rotateZ(-Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
        return this.geo(g.translate(x, y, z), col);
      },
      ball(rx, ry, rz, x, y, z, col, half) { return this.geo(new THREE.SphereGeometry(1, 14, half ? 6 : 10, 0, Math.PI * 2, 0, half ? Math.PI / 2 : Math.PI).scale(rx, ry, rz).translate(x, y, z), col); },
      rod(a, b, r, col) {
        const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), g = new THREE.CylinderGeometry(r, r, l, 6);
        M.compose(A.clone().lerp(B, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1));
        return this.geo(g, col, M);
      },
      /* the wheels (fixed: no steering, e.g. a trailer's) — each a mesh of its own (make), so that it can roll and steer */
      wheels(xs, r, z, w, fixed) {
        const fx = Math.max(...xs);
        xs.forEach(x => [-1, 1].forEach(s => {
          this.cyl(r * 1.22, r * 1.22, w * 0.9, x, r * 1.02, s * (z - w * 0.62), '#17191c', 'z', 16);     // the arch's shade
          this.wl.push({ x, r, w, s, z: s * (z - w / 2 + 0.12), front: !fixed && xs.length > 1 && x === fx });
        }));
        return this;
      },
      /* a round body along x: [[x, centre height, radius up, radius across], …] */
      tubeX(st, col, seg) {
        const n = seg || 14, v = [], f = [];
        st.forEach(([x, cy, ry, rz]) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; v.push(x, cy + Math.sin(a) * ry, Math.cos(a) * rz); } });
        for (let j = 0; j < st.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; f.push(a, a + n, b, b, a + n, b + n); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(f); g.computeVertexNormals();
        return this.geo(g, col);
      },
      lamps(L, half, y, dz, noTail) {
        this.pair(L / 2 - 0.35, L / 2 + 0.08, y - 0.34, y + 0.3, half - dz - 0.8, half - dz + 0.6, LAMP);
        if (!noTail) this.tails(-L / 2, half, y, dz);
        return this;
      },
      /* a part that moves (make, kit.door): a door on its hinge (swung `ang` about the upright through [x, y, z]), or
         (mode 'hide') something that is there or not: a bus's folding doors, a motorbike's rider */
      part(name, hinge, ang, mode, mid) { const b = new Build(); this.parts.push({ name, b, hinge, ang: ang || 0, mode: mode || 'swing', mid: mid || null }); return b; },
      tails(x, half, y, dz) { [-1, 1].forEach(s => this.tail.push([x, y, s * (half - dz)])); return this; },
      done() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.computeBoundingSphere();
        const front = this.front ? (() => { const q = this.front.done(); return { body: q.body, x: this.front.at }; })() : null;
        let t = null;
        if (this.tail.length) {
          const b = new Build(); this.tail.forEach(([x, y, z]) => b.box(x - 0.1, x + 0.3, y - 0.45, y + 0.45, z - 0.75, z + 0.75, '#fff'));
          t = b.done().body;
        }
        return { body: g, tail: t, wheels: this.wl, front, parts: this.parts.map(p => ({ name: p.name, body: p.b.done().body, hinge: p.hinge, ang: p.ang, mode: p.mode, mid: p.mid })) };
      }
    };
    /* one wheel, centred on its axle (along z): the tyre, the hub on its outer side (s), and a cross on the hub, to see it turn */
    const wheelGeos = {};
    function wheelGeo(r, w, s, thin) {
      const k = [r, w, s, thin ? 1 : 0].join(':'); if (wheelGeos[k]) return wheelGeos[k];
      const b = new Build(), o = s * (w / 2 + 0.04), hr = thin ? r * 0.52 : r * 0.55;
      b.cyl(r, r, w, 0, 0, 0, TYRE, 'z', 16);
      b.cyl(hr, hr, 0.14, 0, 0, o, HUB, 'z', 10);
      b.box(-hr * 0.95, hr * 0.95, -hr * 0.16, hr * 0.16, o - 0.1, o + 0.1, DARK).box(-hr * 0.16, hr * 0.16, -hr * 0.95, hr * 0.95, o - 0.1, o + 0.1, DARK);
      if (thin) b.box(-hr * 0.95, hr * 0.95, -hr * 0.16, hr * 0.16, -o - 0.1, -o + 0.1, DARK).box(-hr * 0.16, hr * 0.16, -hr * 0.95, hr * 0.95, -o - 0.1, -o + 0.1, DARK).cyl(hr, hr, 0.14, 0, 0, -o, HUB, 'z', 10);
      return (wheelGeos[k] = b.done().body);
    }
    const shade = (hex, f) => { const c = new THREE.Color(hex); f < 0 ? c.lerp(new THREE.Color(0), -f) : c.lerp(new THREE.Color(0xffffff), f); return '#' + c.getHexString(); };

    /* ── on the road ── */
    /* windows all round: a glass block with a roof on top and pillars over it */
    function cabin(b, a, y0, t, y1, col, posts) {
      b.taper(a, y0, t, y1, GLASS);
      b.taper([t[0] - 0.12, t[1] + 0.12, t[2] + 0.12], y1 - 0.12, [t[0] + 0.2, t[1] - 0.2, t[2] - 0.25], y1 + 0.32, col);
      (posts || []).forEach(u => {      // u: 0 at the back, 1 at the front
        const x0 = a[0] + (a[1] - a[0]) * u, x1 = t[0] + (t[1] - t[0]) * u, w = 0.28;
        [-1, 1].forEach(s => {                 // on the two sides only: the windscreen and the back window stay clear
          const zb = s * (a[2] + 0.05), zt = s * (t[2] + 0.05), i = s * 0.3;
          b.quads([[x0 - w, y0, zb], [x0 + w, y0, zb], [x1 + w, y1, zt], [x1 - w, y1, zt], [x0 - w, y0, zb - i], [x0 + w, y0, zb - i], [x1 + w, y1, zt - i], [x1 - w, y1, zt - i]],
            s > 0 ? [[0, 1, 2, 3], [4, 0, 3, 7], [1, 5, 6, 2]] : [[3, 2, 1, 0], [7, 3, 0, 4], [2, 6, 5, 1]], col);
        });
      });
    }
    /* a car's door: on side sd (−1 left, +1 right), from x0 to x1, its hinge at the front (x1); below the window the
       body's colour (top y1), the window (w: four corners on the right side, mirrored to the left) above; behind it
       on the body, the dark of the doorway, seen when it is open. hx: where its handle is. */
    function carDoor(b, name, sd, x0, x1, y1, w, color, dk, hx, half) {
      const Wd = half || 3.7, P = b.part(name, [x1, 0, sd * Wd], sd * 1.1, 'swing', [(x0 + x1) / 2, 0, sd * (Wd + 1.6)]);
      P.box(x0, x1, 1.35, y1, sd > 0 ? Wd + 0.02 : -Wd - 0.12, sd > 0 ? Wd + 0.12 : -Wd - 0.02, color).box(hx, hx + 0.75, 2.95, 3.15, sd > 0 ? Wd + 0.1 : -Wd - 0.2, sd > 0 ? Wd + 0.2 : -Wd - 0.1, dk);
      P.quads(w.map(p => [p[0], p[1], sd * (p[2] - 0.04)]), [sd > 0 ? [0, 1, 2, 3] : [3, 2, 1, 0]], GLASS);
      b.box(x0 + 0.1, x1 - 0.1, 1.45, y1 - 0.1, sd > 0 ? Wd - 0.02 : -Wd - 0.01, sd > 0 ? Wd + 0.01 : -Wd + 0.02, '#26292d');
    }
    const kinds = {
      car({ color }) {
        const b = new Build(), W = 3.7, dk = shade(color, -0.25);
        b.side([[-6.45, 1.1], [-6.45, 3.1], [-5.9, 3.75], [2.6, 3.7], [5.7, 3.1], [6.45, 2.5], [6.45, 1.1]], W, color, 0.45);
        b.box(-6.2, 6.2, 0.75, 1.3, -3.4, 3.4, DARK);
        cabin(b, [-5.3, 3.0, 3.2], 3.6, [-3.9, 0.9, 2.65], 5.5, color, [0.03, 0.46, 0.97]);
        b.box(6.3, 6.55, 1.5, 2.1, -1.6, 1.6, DARK).pair(6.2, 6.6, 1.0, 1.45, 0, 3.2, dk).pair(-6.6, -6.2, 1.0, 1.45, 0, 3.2, dk);
        b.box(-6.58, -6.4, 1.7, 2.3, -0.9, 0.9, '#f5f5f5');
        b.pair(1.7, 2.3, 3.7, 4.3, 3.2, 4.05, color);                                                   // mirrors
        b.box(-1.9, -1.1, 2.95, 3.15, -3.8, -3.68, dk).box(1.0, 1.75, 2.95, 3.15, 3.68, 3.8, dk);         // the handles of the doors that stay shut
        // the driver's door (front left) and the back door on the kerb's side (right): they open (kit.door 'driver', 'back')
        carDoor(b, 'driver', -1, -0.3, 3.1, 3.55, [[-0.2, 3.6, 3.12], [2.9, 3.6, 3.12], [0.85, 5.45, 2.6], [-0.2, 5.45, 2.6]], color, dk, 1.0);
        carDoor(b, 'back', 1, -4.1, -0.35, 3.55, [[-4.3, 3.6, 3.12], [-0.5, 3.6, 3.12], [-0.5, 5.45, 2.6], [-3.75, 5.45, 2.6]], color, dk, -1.9);
        return b.wheels([-4.1, 4.1], 1.35, W, 1.15).lamps(12.9, W, 2.2, 0.95);
      },
      taxi() {
        const b = kinds.car({ color: '#fbc02d' });
        for (let i = 0; i < 12; i++) [0, 1].forEach(k => b.pair(-4.2 + i * 0.7, -3.5 + i * 0.7, 2.05 + k * 0.4, 2.45 + k * 0.4, 3.66, 3.76, (i + k) % 2 ? '#212121' : '#ffffff'));
        b.box(-2.5, -0.5, 5.8, 6.1, -1.3, 1.3, DARK).box(-2.3, -0.7, 6.1, 7.0, -1.5, 1.5, '#fff8c4').box(-2.38, -0.62, 6.35, 6.75, -0.9, 0.9, '#212121');
        return b;
      },
      pickup({ color }) {
        const b = new Build(), W = 3.9;
        b.side([[-7.7, 1.5], [-7.7, 2.7], [1.4, 2.7], [1.4, 4.1], [4.4, 4.0], [7.2, 3.6], [7.7, 3.0], [7.7, 1.5]], W, color, 0.4);
        b.box(-7.5, 7.4, 0.95, 1.6, -3.4, 3.4, DARK);
        b.pair(-7.65, -1.4, 2.5, 4.3, W - 0.6, W - 0.05, color).box(-7.7, -7.2, 2.5, 4.3, -W + 0.1, W - 0.1, color).box(-7.2, -1.5, 2.6, 2.85, -3.4, 3.4, '#4a4e53');   // the open bed
        b.box(-1.7, 2.0, 2.6, 4.2, -W + 0.05, W - 0.05, color);
        cabin(b, [-1.6, 4.3, 3.35], 4.05, [-1.1, 2.6, 2.85], 6.3, color, [0.04, 0.5, 0.97]);
        b.box(7.55, 7.85, 1.7, 3.0, -1.9, 1.9, DARK).box(7.5, 7.95, 1.05, 1.6, -3.6, 3.6, STEEL).box(-7.95, -7.5, 1.05, 1.6, -3.6, 3.6, STEEL);
        b.pair(3.1, 3.8, 4.2, 5.0, 3.4, 4.4, DARK);
        carDoor(b, 'driver', -1, -1.5, 1.95, 4.1, [[-1.4, 4.05, 3.3], [1.85, 4.05, 3.3], [1.85, 6.25, 2.8], [-0.95, 6.25, 2.8]], color, DARK, -1.2, W);
        return b.wheels([-4.9, 4.9], 1.65, W, 1.3).lamps(15.4, W, 2.8, 0.9);
      },
      van({ color }) {
        const b = new Build(), W = 3.95;
        b.side([[-7.7, 1.2], [-7.7, 7.2], [-7.2, 7.7], [2.6, 7.7], [3.4, 7.3], [5.6, 4.5], [7.4, 3.7], [7.7, 3.0], [7.7, 1.2]], W, color, 0.45);
        b.box(-7.4, 7.4, 0.85, 1.35, -3.5, 3.5, DARK);
        b.quads([[3.72, 7.05, 3.05], [5.62, 4.65, 3.3], [5.62, 4.65, -3.3], [3.72, 7.05, -3.05]].map(p => [p[0] + 0.14, p[1] + 0.12, p[2]]), [[0, 1, 2, 3]], GLASS);
        b.quads([[1.1, 4.6, 4.0], [4.9, 4.6, 4.0], [3.3, 6.8, 4.0], [1.1, 6.8, 4.0]], [[0, 1, 2, 3]], GLASS);
        { const P = b.part('driver', [4.95, 0, -W], -1.1, 'swing', [3, 0, -W - 1.6]);                                     // the driver's door, its window in it
          P.box(1.05, 4.95, 1.4, 4.6, -W - 0.12, -W - 0.02, color).box(1.4, 2.1, 3.9, 4.1, -W - 0.2, -W - 0.1, DARK);
          P.quads([[1.1, 4.6, -4.06], [4.9, 4.6, -4.06], [3.3, 6.8, -4.06], [1.1, 6.8, -4.06]], [[3, 2, 1, 0]], GLASS);
          b.box(1.15, 4.85, 1.5, 6.7, -W - 0.01, -W + 0.02, '#26292d'); }
        b.pair(-5.9, -0.2, 4.15, 4.35, 3.9, 4.02, shade(color, -0.22)).pair(0.3, 0.45, 1.8, 7.1, 3.9, 4.0, shade(color, -0.22));   // the sliding door
        b.box(-7.82, -7.6, 1.9, 7.0, -0.1, 0.1, shade(color, -0.3)).pair(-7.8, -7.62, 4.7, 6.6, 0.5, 3.0, GLASS);
        b.box(7.6, 7.85, 1.7, 2.6, -2.1, 2.1, DARK).pair(4.5, 5.1, 4.6, 5.8, 3.9, 4.7, DARK);
        return b.wheels([-4.9, 4.9], 1.45, W, 1.2).lamps(15.5, W, 3.0, 0.8);
      },
      bus({ body, trim }) {
        const b = new Build(), W = 4.3, n = 8;
        b.side([[-17, 1.2], [-17, 8.9], [-16.4, 9.5], [16, 9.5], [16.8, 8.8], [17, 4], [17, 1.2]], W, body, 0.5);
        b.box(-16.5, 16.5, 0.85, 1.4, -4, 4, DARK);
        b.pair(-16.6, 16.4, 2.6, 3.1, W - 0.04, W + 0.06, trim);
        for (let i = 0; i < n; i++) b.pair(-15.7 + i * 3.55, -12.6 + i * 3.55, 4.7, 7.9, W - 0.04, W + 0.05, GLASS);
        // the doors, on the kerb's side: open, they are folded away (kit.door 'front', 'back'), and the doorway shows
        b.part('front', [14.35, 0, W], 0, 'hide').box(12.8, 15.9, 1.6, 8.0, W - 0.02, W + 0.09, '#7fa9c2').box(14.3, 14.45, 1.6, 8.0, W, W + 0.13, trim);
        b.part('back', [-3, 0, W], 0, 'hide').box(-4.5, -1.5, 1.6, 8.0, W - 0.02, W + 0.09, '#7fa9c2').box(-3.07, -2.93, 1.6, 8.0, W, W + 0.13, trim);
        b.box(12.9, 15.8, 1.6, 7.9, W, W + 0.05, '#1f2326').box(-4.4, -1.6, 1.6, 7.9, W, W + 0.05, '#1f2326');
        b.box(16.85, 17.1, 3.9, 7.9, -3.7, 3.7, GLASS).box(16.8, 17.15, 8.15, 9.1, -2.9, 2.9, '#1d1f22').box(17.1, 17.2, 8.4, 8.85, -2.1, 2.1, '#ffb300');   // windscreen and sign
        b.box(-17.1, -16.9, 5.2, 8, -3.2, 3.2, GLASS).box(-5, 4, 9.4, 10.4, -2.3, 2.3, '#cfd8dc').box(-12.5, -9.5, 9.4, 9.8, -1.5, 1.5, '#b0bec5').box(9, 12, 9.4, 9.8, -1.5, 1.5, '#b0bec5');
        b.pair(16.6, 17.6, 6.2, 7.8, 4.2, 4.9, DARK);
        return b.wheels([-10, 10.5], 1.75, W, 1.3).lamps(34.1, W, 2.2, 1.0);
      },
      moto({ color, helmet, rider, two }) {
        const b = new Build(), r = 1.15, hel = helmet || '#fafafa';
        [-2.15, 2.15].forEach(x => b.wl.push({ x, r, w: 0.62, s: 1, z: 0, thin: true, front: x > 0, fork: x > 0 }));
        const F = b.front = new Build(); F.at = 1.75;                                                                 // (steers about a line up through here)
        F.rod([2.15, r, 0.36], [1.35, 3.3, 0.36], 0.12, STEEL).rod([2.15, r, -0.36], [1.35, 3.3, -0.36], 0.12, STEEL);
        b.side([[-1.2, 1.1], [-0.9, 2.1], [1.0, 2.2], [1.1, 1.1]], 0.55, '#5b636a', 0.15);                       // engine
        b.side([[-0.4, 2.1], [0.0, 3.0], [1.1, 3.1], [1.5, 2.5], [1.0, 2.1]], 0.62, color, 0.25);              // tank
        b.side([[-2.7, 2.6], [-2.6, 2.95], [-0.3, 2.75], [-0.3, 2.3], [-1.8, 2.2]], 0.5, '#212121', 0.15);   // seat
        b.side([[-3.0, 2.2], [-2.9, 2.6], [-1.6, 2.3], [-1.6, 1.9]], 0.4, color, 0.1);
        F.rod([1.35, 3.35, -1.35], [1.35, 3.35, 1.35], 0.13, DARK).pair(1.2, 1.5, 3.2, 3.5, 1.0, 1.6, '#17191c');      // the handlebar and its grips
        F.ball(0.5, 0.5, 0.5, 1.85, 2.8, 0, LAMP); b.rod([-1.0, 1.0, 0.75], [-3.0, 1.3, 0.75], 0.22, STEEL);
        b.tail.push([-3.05, 2.45, 0]);
        const R = b.part('rider', [0, 0, 0], 0, 'hide');                                          // (kit.door(g, 'rider', true): off the bike)
        const person = (x, jacket, hc, arms) => {
          const b = R;
          b.rod([x - 0.1, 3.1, 0], [x + 0.35, 5.1, 0], 0.72, jacket).ball(0.75, 0.55, 1.05, x + 0.3, 5.0, 0, jacket);
          [-1, 1].forEach(s => {
            b.rod([x, 3.1, s * 0.5], [x + 1.25, 2.6, s * 0.85], 0.36, '#37474f').rod([x + 1.25, 2.6, s * 0.85], [x + 0.6, 1.1, s * 0.8], 0.3, '#37474f').ball(0.5, 0.25, 0.3, x + 0.8, 1.0, s * 0.8, '#17191c');
            b.rod([x + 0.3, 5.0, s * 0.95], [arms[0], arms[1] + 0.55, s * 1.2], 0.26, jacket).rod([arms[0], arms[1] + 0.55, s * 1.2], [arms[2], arms[3], s * 1.15], 0.22, jacket);
          });
          b.ball(0.92, 0.95, 0.88, x + 0.5, 6.35, 0, hc).ball(0.5, 0.36, 0.72, x + 1.02, 6.35, 0, '#1b2a36');
        };
        if (rider !== false) person(-0.5, '#455a64', hel, [0.55, 3.6, 1.3, 3.45]);
        if (two) person(-1.95, '#5d4037', '#fafafa', [-1.2, 3.5, -0.4, 3.9]);
        return b;
      },
      tractor({ color }) {   // the semi's cab
        const b = new Build(), W = 4.2;
        b.box(-5.75, 5.4, 1.3, 2.3, -2.2, 2.2, '#3b3f44').cyl(1.6, 1.6, 0.5, -3.1, 2.6, 0, '#25282b');
        b.side([[-0.6, 1.5], [-0.6, 10.2], [0.4, 10.9], [3.2, 9.6], [4.9, 8.6], [5.6, 4.6], [5.75, 1.5]], W, color, 0.5);
        b.quads([[4.95, 8.35, 3.5], [5.62, 5.0, 3.7], [5.62, 5.0, -3.7], [4.95, 8.35, -3.5]].map(p => [p[0] + 0.12, p[1], p[2]]), [[0, 1, 2, 3]], GLASS);
        [-1, 1].forEach(s => b.quads([[1.7, 5.2, s * 4.24], [5.1, 5.2, s * 4.24], [4.5, 8.1, s * 4.24], [1.7, 8.1, s * 4.24]], [s > 0 ? [0, 1, 2, 3] : [3, 2, 1, 0]], GLASS));
        b.box(5.65, 5.9, 2.2, 4.3, -2.4, 2.4, DARK); for (let i = 0; i < 4; i++) b.box(5.88, 5.96, 2.4 + i * 0.5, 2.6 + i * 0.5, -2.2, 2.2, HUB);
        b.box(5.5, 6.0, 1.0, 1.9, -4.1, 4.1, STEEL).pair(4.4, 5.0, 5.4, 7.6, 4.3, 5.2, DARK);
        [-1, 1].forEach(s => b.cyl(0.42, 0.42, 9, -1.25, 6.6, s * 3.2, HUB));                                  // exhaust stacks
        b.pair(-0.4, 1.8, 1.4, 2.7, 3.2, 4.25, STEEL);                                                          // fuel tanks
        return b.wheels([-3.4, 3.7], 1.75, W, 1.5).lamps(11.6, W, 2.9, 1.1, true);
      },
      trailer({ box, stripe }) {
        const b = new Build(), W = 4.2, L = 15;
        b.box(-L, L, 2.9, 11, -W, W, box).box(-L, L - 2, 2.2, 2.9, -2.4, 2.4, '#3b3f44');
        for (let x = -L + 2; x < L; x += 2) b.pair(x - 0.08, x + 0.08, 3.2, 10.7, W, W + 0.07, shade(box, -0.12));
        b.pair(-L + 3, L - 3, 6.1, 7.7, W + 0.02, W + 0.12, stripe).box(-L + 4, L - 4, 11, 11.06, -1, 1, stripe);
        b.box(-L - 0.08, -L, 3.1, 10.8, -0.1, 0.1, shade(box, -0.3)).pair(-L - 0.2, -L, 3.3, 10.6, 1.3, 1.5, HUB);
        b.pair(6.5, 7, 0.6, 2.9, 2, 2.5, STEEL).box(-L - 0.1, -L + 0.4, 1.3, 1.8, -W, W, '#c62828');
        b.tails(-L - 0.12, W, 2.5, 1.1);
        return b.wheels([-11.6, -8.0], 1.7, W, 1.5, true);
      },
      /* ── on the rails ── */
      loco({ body, roof, stripe }) {
        const b = new Build(), W = 4.5;
        b.side([[-10, 1.9], [-10, 9.4], [-9.4, 10.2], [4.2, 10.2], [6.6, 9.2], [9.2, 5.6], [10, 4.2], [10, 1.9]], W, body, 0.6);
        b.quads([[6.75, 9.0, 3.3], [8.9, 6.0, 3.6], [8.9, 6.0, -3.6], [6.75, 9.0, -3.3]].map(p => [p[0] + 0.2, p[1] + 0.15, p[2]]), [[0, 1, 2, 3]], '#25323c');
        [-1, 1].forEach(s => b.quads([[3.3, 6.2, s * 4.54], [7.6, 6.2, s * 4.54], [5.7, 8.6, s * 4.54], [3.3, 8.6, s * 4.54]], [s > 0 ? [0, 1, 2, 3] : [3, 2, 1, 0]], '#25323c'));
        b.pair(-9.4, 8.6, 4.3, 5.3, W - 0.03, W + 0.08, stripe);
        for (let x = -8.6; x < 1.5; x += 2.2) b.pair(x, x + 1.5, 6.3, 8.7, W - 0.03, W + 0.07, shade(body, -0.35));      // grilles
        b.box(-8.8, 3, 10.1, 10.5, -2.9, 2.9, roof); [-6.5, -2.7, 1].forEach(x => b.cyl(1.3, 1.3, 0.35, x, 10.6, 0, DARK));
        b.pair(9.85, 10.1, 3.1, 4.1, 2.0, 3.6, LAMP).box(9.6, 10.6, 1.2, 2.2, -3.6, 3.6, DARK);
        return bogies(b, [-5.8, 5.8]);
      },
      coach({ body, roof, stripe }) {
        const b = new Build(), W = 4.5, L = 13;
        b.side([[-L, 1.9], [-L, 9.2], [-L + 0.7, 10], [L - 0.7, 10], [L, 9.2], [L, 1.9]], W, body, 0.6);
        b.taper([-L + 0.5, L - 0.5, 3.9], 9.95, [-L + 1, L - 1, 2.6], 10.7, roof);
        b.pair(-L + 0.7, L - 0.7, 3.9, 4.6, W - 0.03, W + 0.08, stripe);
        for (let i = 0; i < 6; i++) b.pair(-8.9 + i * 3.05, -6.6 + i * 3.05, 5.8, 8.4, W - 0.03, W + 0.07, '#25323c');
        b.pair(-12.1, -9.8, 2.4, 8.7, W - 0.02, W + 0.1, shade(body, -0.2)).pair(9.8, 12.1, 2.4, 8.7, W - 0.02, W + 0.1, shade(body, -0.2));
        b.pair(-11.6, -10.3, 5.8, 8.2, W, W + 0.14, GLASS).pair(10.3, 11.6, 5.8, 8.2, W, W + 0.14, GLASS);
        b.box(-L - 1.1, L + 1.1, 2.4, 8.4, -1.7, 1.7, '#2b2f34');                                                     // the way through to the next coach
        for (let x = -9; x < 10; x += 6) b.box(x - 1, x + 1, 10.6, 11.1, -0.9, 0.9, STEEL);
        return bogies(b, [-8.4, 8.4]);
      },
      /* ── on the water ── */
      boat({ color }) {
        const b = new Build();
        hull(b, 20, 7, 6.3, 2.5, color, '#f4ead6');
        b.side([[-4.6, 2.2], [-4.6, 5.6], [-0.6, 5.6], [1.0, 2.2]], 2.35, '#fafafa', 0.3);
        b.quads([[-0.45, 5.2, 1.9], [0.85, 2.7, 2.1], [0.85, 2.7, -2.1], [-0.45, 5.2, -1.9]].map(p => [p[0] + 0.1, p[1] + 0.06, p[2]]), [[0, 1, 2, 3]], '#5b93b5');
        b.pair(-4, -1.4, 3.6, 4.9, 2.31, 2.43, '#5b93b5').box(-10.9, -9.7, 0.6, 3.6, -0.9, 0.9, '#37474f').rod([-3.5, 5.6, 0], [-3.5, 8, 0], 0.12, STEEL);
        return b;
      },
      ferry({ len, wid }) {
        const b = new Build(), L = len || 36, W = wid || 13;
        hull(b, L, W, W * 0.75, 2.8, '#fafafa', '#90a4ae', '#1565c0');
        const x0 = -L / 2 + 3, x1 = L / 2 - 9, hw = W / 2 - 2;
        b.box(x0, x1, 2.6, 5.4, -hw, hw, '#ffffff').box(x0 - 0.4, x1 + 0.4, 5.3, 5.6, -hw - 0.4, hw + 0.4, '#1565c0');
        for (let x = x0 + 1; x < x1 - 1.6; x += 2.6) b.pair(x, x + 1.6, 3.5, 4.7, hw - 0.02, hw + 0.08, '#1f4e79');
        b.pair(x0, x1 - 5, 6.4, 6.6, hw - 0.1, hw + 0.1, '#1565c0'); for (let x = x0; x < x1 - 5; x += 3) b.pair(x, x + 0.2, 5.6, 6.6, hw - 0.1, hw + 0.1, '#1565c0');
        b.box(L / 2 - 14.5, L / 2 - 9.8, 5.6, 7.9, -hw + 1.2, hw - 1.2, '#ffffff').box(L / 2 - 9.85, L / 2 - 9.7, 6.4, 7.5, -hw + 1.5, hw - 1.5, '#1f4e79').box(L / 2 - 14.9, L / 2 - 9.4, 7.9, 8.1, -hw + 0.9, hw - 0.9, '#1565c0');
        [-1, 1].forEach(s => b.cyl(1.2, 1.1, 2.6, -L / 2 + 8, 6.9, s * 2.4, '#e53935').cyl(1.14, 1.14, 0.5, -L / 2 + 8, 8.2, s * 2.4, '#212121'));
        for (let x = x0 + 8; x < L / 2 - 17; x += 3.4) b.box(x, x + 1.2, 5.6, 6.2, -2.6, 2.6, '#ef9a3c');   // benches on the open deck
        return b;
      },
      tug({ color, len, wid }) {
        const b = new Build(), L = len || 16, W = wid || 12;
        hull(b, L, W, 6, 2.6, color, '#8d7b68');
        for (let i = -2; i <= 2; i++) b.cyl(0.75, 0.75, 0.6, L / 2 - 1.1 - Math.abs(i) * 1.1, 1.9, i * W * 0.15, '#17191c', 'x', 10);   // tyres round the bow
        b.box(-2, 5, 2.4, 4.9, -W / 2 + 1.7, W / 2 - 1.7, '#fafafa').box(0, 4.6, 4.9, 7.3, -W / 2 + 2.2, W / 2 - 2.2, '#fafafa');
        b.box(4.55, 4.72, 5.6, 6.8, -W / 2 + 2.5, W / 2 - 2.5, '#1f4e79').pair(0.6, 4, 5.6, 6.8, W / 2 - 2.25, W / 2 - 2.1, '#1f4e79').box(-0.4, 5, 7.3, 7.6, -W / 2 + 1.8, W / 2 - 1.8, '#e53935');
        b.cyl(0.9, 0.8, 3.2, -1.3, 6.4, 0, '#e53935').cyl(0.84, 0.84, 0.5, -1.3, 8, 0, '#212121').box(-L / 2 + 2.2, -L / 2 + 3.6, 2.4, 4, -1.4, 1.4, '#ffb300');
        return b;
      },
      barge({ color, len, wid, front, boxes }) {
        const b = new Build(), L = len, W = wid;
        if (front) hull(b, L, W, 6, 2.4, color, '#55595e'); else b.taper([-L / 2, L / 2, W / 2 - 0.5], -0.2, [-L / 2, L / 2, W / 2], 2.4, color).box(-L / 2 + 0.8, L / 2 - 0.8, 2.35, 2.45, -W / 2 + 0.8, W / 2 - 0.8, '#55595e');
        containers(b, boxes, 2.45);
        return b;
      },
      cargo({ color, len, wid, boxes }) {
        const b = new Build(), L = len, W = wid;
        hull(b, L, W, W * 1.1, 2.9, color, '#55595e', '#b23b3b');
        containers(b, boxes, 2.9);
        const x = -L / 2 + 3, h = W / 2 - 2.5;
        b.box(x, x + 10, 2.8, 6.2, -h, h, '#fafafa').box(x + 4.5, x + 9.4, 6.2, 8.4, -h - 0.8, h + 0.8, '#fafafa').box(x + 9.35, x + 9.55, 6.9, 8, -h - 0.4, h + 0.4, '#1f4e79');
        for (let z = -h + 1; z < h - 1; z += 2.2) b.box(x + 9.95, x + 10.1, 3.8, 5.2, z, z + 1.2, '#1f4e79');
        b.box(x + 1, x + 4, 6.2, 8.6, -1.6, 1.6, '#e53935').box(x + 0.95, x + 4.05, 8.1, 8.7, -1.65, 1.65, '#212121').rod([x + 7, 8.4, 0], [x + 7, 9.6, 0], 0.16, STEEL);
        b.cyl(0.7, 0.7, 1.2, L / 2 - 9, 3.4, 0, '#37474f');
        return b;
      },
      /* ── in the air ── */
      plane({ color }) {   // a small high-wing plane, 20 long, 28 across
        const b = new Build(), W = '#fafafa';
        b.tubeX([[-10.2, 4.6, 0.1, 0.1], [-9.6, 4.5, 0.5, 0.4], [-4, 4.1, 1.2, 1.1], [0, 3.8, 1.9, 1.8], [5, 3.6, 1.8, 1.8], [8.4, 3.3, 1.3, 1.4], [9.8, 3.2, 0.7, 0.8], [10, 3.2, 0.01, 0.01]], W);
        b.taper([0.2, 6.2, 1.75], 4.2, [0.6, 4.7, 1.45], 6.0, GLASS).taper([-2.4, 0.6, 1.5], 4.4, [-1.2, 0.8, 1.4], 6.0, W);
        b.box(0.5, 5.1, 5.9, 6.4, -11, 11, W).pair(0.5, 5.1, 5.9, 6.4, 11, 14, color);
        [-1, 1].forEach(s => b.rod([2.6, 2.6, s * 1.5], [2.8, 5.9, s * 6.5], 0.14, STEEL).rod([2.4, 2.2, s * 1.2], [2.2, 1.0, s * 2.8], 0.18, STEEL).cyl(0.75, 0.75, 0.6, 2.2, 0.75, s * 2.9, TYRE, 'z', 12));
        b.rod([7.4, 2.4, 0], [7.5, 0.8, 0], 0.16, STEEL).cyl(0.65, 0.65, 0.5, 7.5, 0.65, 0, TYRE, 'z', 12);
        b.plate([[-7.4, -0.3], [-7.6, -5], [-10, -5], [-10.2, 0], [-10, 5], [-7.6, 5], [-7.4, 0.3]], 4.5, 4.75, W);
        b.side([[-7, 4.6], [-9.6, 8], [-11, 8], [-10.2, 4.4]], 0.2, color, 0);
        b.pair(-8, 7.5, 3.5, 4.0, 1.2, 1.3, color).box(-1, 6, 3.5, 4.0, -1.93, 1.93, color).ball(0.7, 0.6, 0.6, 10.2, 3.2, 0, color);
        return b;
      },
      heli({ color, trim }) {   // a light helicopter, 22 long with its tail, its rotor 22 across (make adds the rotors)
        const b = new Build(), T = trim || '#fafafa';
        b.tubeX([[-5.6, 4.6, 0.05, 0.05], [-5.2, 4.5, 1.7, 1.6], [-3, 4.3, 2.7, 2.5], [0, 4.2, 3.0, 2.8], [3.5, 4.0, 2.8, 2.65], [5.8, 3.7, 2.0, 2.0], [7.0, 3.4, 0.9, 1.0], [7.3, 3.3, 0.05, 0.05]], color);
        b.taper([2.6, 6.7, 2.62], 3.0, [3.2, 5.0, 2.0], 6.6, GLASS);                                  // the bubble of the windscreen
        b.pair(-2.6, 1.8, 3.4, 5.8, 2.62, 2.72, GLASS).pair(-3.4, 2.4, 2.3, 2.9, 2.68, 2.82, T);      // side windows, a stripe
        b.tubeX([[-13.6, 5.7, 0.05, 0.05], [-13.4, 5.7, 0.45, 0.4], [-8, 5.4, 0.8, 0.75], [-4.4, 5.0, 1.3, 1.2], [-4.2, 5.0, 0.05, 0.05]], color);   // the tail boom
        b.side([[-11.6, 5.5], [-13.2, 9.0], [-14.3, 9.0], [-13.7, 5.0]], 0.22, color, 0).box(-11.2, -9.8, 5.3, 5.55, -2.3, 2.3, color).box(-11.2, -10.6, 5.25, 5.6, -2.4, -2.1, T).box(-11.2, -10.6, 5.25, 5.6, 2.1, 2.4, T);
        b.box(-3.2, 1.8, 6.6, 7.7, -1.3, 1.3, shade(color, -0.12)).cyl(0.45, 0.45, 1.2, 0.5, 8.2, 0, '#37474f');   // the engine, the mast
        [-1, 1].forEach(s => {
          b.rod([-4.6, 0.3, s * 3.4], [5.4, 0.3, s * 3.4], 0.22, STEEL).rod([5.4, 0.3, s * 3.4], [6.4, 1.0, s * 3.4], 0.22, STEEL);      // the skids
          b.rod([-2.4, 0.3, s * 3.4], [-2.2, 2.0, s * 2.1], 0.2, STEEL).rod([2.8, 0.3, s * 3.4], [2.6, 2.0, s * 2.1], 0.2, STEEL);
        });
        return b;
      },
      jet({ color, fin }) {   // a four-engine airliner, 50 long, 46 across
        const b = new Build(), W = '#fafafa', cy = 5.6;
        b.tubeX([[-25, cy + 1.4, 0.2, 0.2], [-23, cy + 1.2, 0.9, 0.8], [-15, cy + 0.5, 2.2, 2.2], [-8, cy, 2.9, 2.9], [17, cy, 2.9, 2.9], [21, cy - 0.2, 2.4, 2.4], [23.8, cy - 0.6, 1.4, 1.4], [25, cy - 0.8, 0.1, 0.1]], W, 18);
        b.box(-18, 20, cy + 0.05, cy + 0.6, -2.96, 2.96, color);
        for (let x = -14; x < 17; x += 1.5) b.pair(x, x + 0.7, cy + 0.9, cy + 1.5, 2.6, 2.83, '#263238');
        b.taper([20, 23, 2.2], cy + 0.45, [19.6, 21.5, 1.6], cy + 2.2, '#263238');
        [-1, 1].forEach(s => {
          b.quads([[8, 4.2, s * 2], [-9, 4.2, s * 2], [-13.5, 6, s * 23], [-9.4, 6, s * 23], [8, 4.8, s * 2], [-9, 4.8, s * 2], [-13.5, 6.3, s * 23], [-9.4, 6.3, s * 23]],
            s > 0 ? [[4, 7, 6, 5], [0, 1, 2, 3], [0, 3, 7, 4], [1, 5, 6, 2], [3, 2, 6, 7]] : [[4, 5, 6, 7], [0, 3, 2, 1], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2]], '#eceff1');
          b.quads([[-17, 7, s * 0.8], [-21.5, 7, s * 0.8], [-25, 7.6, s * 10], [-22.6, 7.6, s * 10], [-17, 7.35, s * 0.8], [-21.5, 7.35, s * 0.8], [-25, 7.8, s * 10], [-22.6, 7.8, s * 10]],
            s > 0 ? [[4, 7, 6, 5], [0, 1, 2, 3], [0, 3, 7, 4], [1, 5, 6, 2], [3, 2, 6, 7]] : [[4, 5, 6, 7], [0, 3, 2, 1], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2]], '#eceff1');
          [[-0.6, 8.5, 3.1], [-5, 16, 3.9]].forEach(([x, z, y]) => { b.cyl(0.9, 1.3, 5.6, x, y, s * z, '#9aa3ab', 'x'); b.cyl(1.02, 1.02, 0.12, x + 2.85, y, s * z, '#1d2226', 'x'); b.box(x - 2.2, x + 1.4, y + 1, y + 1.9, s * z - 0.2, s * z + 0.2, '#cfd8dc'); });
        });                                                                    // (its landing gear: make() adds it, to fold away)
        b.side([[-14.5, 7.4], [-21, 14.5], [-24.5, 14.5], [-23.8, 7]], 0.35, fin || color, 0);
        return b;
      }
    };
    function bogies(b, xs) {
      xs.forEach(x => { b.box(x - 3, x + 3, 0.9, 2.1, -3.2, 3.2, '#2b2f34'); [-1.7, 1.7].forEach(d => [-1, 1].forEach(s => b.cyl(1.15, 1.15, 0.5, x + d, 1.15, s * 3.2, '#4b5157', 'z', 14))); });
      return b;
    }
    /* a hull: pointed at the bow (+x), narrower at the waterline, with a deck and a rail round it */
    function outline(L, W, nose, k, n) {
      const h = W / 2 * k, x0 = -L / 2, xn = L / 2 - nose, pts = [[x0, -h * 0.86], [x0 + 1, -h]];
      for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([u * u * xn + 2 * u * t * (xn + nose * 0.62) + t * t * (L / 2 - (1 - k) * nose * 0.8), -(u * u * h + 2 * u * t * h)]); }
      const back = pts.slice(0, -1).reverse().map(p => [p[0], -p[1]]);
      return pts.concat(back);
    }
    function hull(b, L, W, nose, H, col, deck, low) {
      const lv = [[-0.2, 0.8], [H * 0.35, 0.92], [H, 1]], R = lv.map(([y, k]) => outline(L, W, nose, k, 7).map(p => [p[0], y, p[1]])), n = R[0].length;
      for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const i2 = (i + 1) % n; b.quads([R[j][i], R[j][i2], R[j + 1][i2], R[j + 1][i]], [[3, 2, 1, 0]], j === 0 && low ? low : col); }
      b.plate(outline(L, W, nose, 1, 7), H - 0.5, H - 0.02, col);
      b.plate(outline(L - 1.8, W - 1.8, nose * 0.9, 1, 7), H - 0.1, H + 0.06, deck);
      const rim = outline(L - 0.3, W - 0.3, nose, 1, 7);
      rim.forEach((p, i) => { const q = rim[(i + 1) % rim.length]; b.rod([p[0], H + 0.2, p[1]], [q[0], H + 0.2, q[1]], 0.28, col); });
    }
    function containers(b, boxes, y) {
      (boxes || []).forEach(([x, z, l, w, col]) => {
        b.box(x - l / 2 + 0.1, x + l / 2 - 0.1, y, y + 3.1, z - w / 2 + 0.08, z + w / 2 - 0.08, col);
        const dk = shade(col, -0.18);
        for (let q = x - l / 2 + 1; q < x + l / 2 - 0.5; q += 1.2) b.box(q, q + 0.25, y + 0.3, y + 2.8, z - w / 2 + 0.02, z + w / 2 - 0.02, dk).box(q, q + 0.25, y + 3.08, y + 3.14, z - w / 2 + 0.3, z + w / 2 - 0.3, dk);
      });
    }

    function make(spec) {
      const key = JSON.stringify(spec), k = kinds[spec.kind] ? spec.kind : 'car';
      const G = cache[key] || (cache[key] = kinds[k](Object.assign({ color: '#e53935' }, spec)).done());
      const g = new THREE.Group(), body = new THREE.Mesh(G.body, mat);
      body.castShadow = true; body.receiveShadow = false; g.add(body); g.userData.body = body; g.userData.kind = k;
      if (G.tail) { const t = new THREE.Mesh(G.tail, tailMats.off); g.add(t); g.userData.tail = t; }
      // the wheels: each on a pivot (the front ones steer) with the wheel itself inside it (it rolls)
      let fork = null;
      if (G.front) { const m = new THREE.Mesh(G.front.body, mat); fork = new THREE.Group(); fork.position.set(G.front.x, 0, 0); m.position.x = -G.front.x; m.castShadow = true; fork.add(m); g.add(fork); }
      const W = g.userData.wheels = [];
      (G.wheels || []).forEach(w => {
        const spin = new THREE.Mesh(wheelGeo(w.r, w.w, w.s, w.thin), mat), piv = new THREE.Group(); spin.castShadow = true;
        piv.add(spin);
        if (w.fork && fork) { piv.position.set(w.x - G.front.x, w.r, w.z); fork.add(piv); } else { piv.position.set(w.x, w.r, w.z); g.add(piv); }
        W.push({ piv: w.fork ? null : piv, spin, front: w.front, r: w.r });
      });
      const PT = g.userData.parts = {};
      (G.parts || []).forEach(p => {
        const piv = new THREE.Group(), mesh = new THREE.Mesh(p.body, mat); piv.position.set(...p.hinge); mesh.position.set(-p.hinge[0], -p.hinge[1], -p.hinge[2]); mesh.castShadow = true;
        piv.add(mesh); g.add(piv); PT[p.name] = { piv, mesh, ang: p.ang, mode: p.mode, open: false, mid: p.mid ? new THREE.Vector3(...p.mid) : null };          // (mid: where someone stands to get in)
      });
      g.userData.fork = fork; g.userData.base = Math.max(1, ...(G.wheels || []).map(w => w.x)) - Math.min(-1, ...(G.wheels || []).map(w => w.x));
      if (k === 'heli') {                                                                    // 🚁 the rotors (kit.spin turns them)
        const rm = propMat || (propMat = new THREE.MeshLambertMaterial({ color: 0x4a4f55 })), R = new THREE.Group(); R.position.set(0.5, 8.85, 0);
        [0, Math.PI / 2].forEach(a => { const bl = new THREE.Mesh(new THREE.BoxGeometry(22, 0.12, 0.85), rm); bl.rotation.y = a; bl.castShadow = true; R.add(bl); });
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.4, 10), rm); R.add(hub); g.add(R); g.userData.rotor = R;
        const TR = new THREE.Group(); TR.position.set(-13.9, 7.2, 0.45);
        [0, Math.PI / 2].forEach(a => { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.2, 0.08), rm); bl.rotation.z = a; TR.add(bl); });
        g.add(TR); g.userData.trotor = TR;
      }
      if (k === 'plane') {
        const p = new THREE.Mesh(propGeo || (propGeo = new THREE.BoxGeometry(0.2, 7.4, 0.6)), propMat || (propMat = new THREE.MeshLambertMaterial({ color: 0x4a4f55 })));
        p.position.set(10.5, 3.2, 0); g.add(p); g.userData.prop = p;
        /* ✈️ the control surfaces, each on its hinge (kit.surfaces turns them): the ailerons on the wings' trailing edge,
           the elevator behind the tailplane, the rudder behind the fin */
        const sm = surfMat || (surfMat = new THREE.MeshLambertMaterial({ color: 0xd5d9dd })), hinge = (x, y, z, w, h, d, ox, oy, oz) => {
          const H = new THREE.Group(); H.position.set(x, y, z); const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), sm); m.position.set(ox, oy, oz); m.castShadow = true; H.add(m); g.add(H); return H; };
        g.userData.surf = {
          ailL: hinge(0.5, 6.15, -9.5, 1.2, 0.22, 5.6, -0.6, 0, 0), ailR: hinge(0.5, 6.15, 9.5, 1.2, 0.22, 5.6, -0.6, 0, 0),
          elev: hinge(-10.1, 4.62, 0, 1.4, 0.18, 9.4, -0.7, 0, 0),
          rud: hinge(-10.75, 6.3, 0, 1.2, 3.4, 0.18, -0.6, 0, 0)
        };
      }
      if (k === 'jet') {                                                                     // ✈️ the airliner's landing gear, on hinges (kit.gear folds it)
        const st = gearMat.steel || (gearMat.steel = new THREE.MeshLambertMaterial({ color: STEEL })), ty = gearMat.tyre || (gearMat.tyre = new THREE.MeshLambertMaterial({ color: TYRE }));
        const leg = (x, z, len, r, wx) => {
          const H = new THREE.Group(); H.position.set(x, 3.4, z);
          const sm = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, len, 8), st); sm.position.y = -len / 2; H.add(sm);
          wx.forEach(dx => { const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, r > 1 ? 1.2 : 1.1, 12), ty); w.rotation.x = Math.PI / 2; w.position.set(dx, -len + 0.1, z > 0 ? 0.6 : z < 0 ? -0.6 : 0); w.castShadow = true; H.add(w); });
          g.add(H); return H;
        };
        g.userData.gear = { L: leg(-3, -2.2, 2.4, 1.1, [-1.1, 1.3]), R: leg(-3, 2.2, 2.4, 1.1, [-1.1, 1.3]), N: leg(18, 0, 2.6, 0.9, [0]), k: 0 };
      }
      if (k === 'jet') {                                                                     // ✈️ the airliner's: on swept hinges
        const sm = surfMat || (surfMat = new THREE.MeshLambertMaterial({ color: 0xd5d9dd }));
        const hinge = (x, y, z, sweep, w, h, d, axis) => {
          const O = new THREE.Group(); O.position.set(x, y, z); O.rotation.y = sweep; const H = new THREE.Group(); O.add(H);
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), sm); m.position.set(-w / 2, axis === 'y' ? h / 2 : 0, 0); m.castShadow = true; H.add(m); g.add(O); return H; };
        g.userData.surf = {
          ailL: hinge(-12.3, 5.7, -17.5, 0.211, 1.6, 0.22, 7, 'z'), ailR: hinge(-12.3, 5.7, 17.5, -0.211, 1.6, 0.22, 7, 'z'),
          elev: (() => { const L = hinge(-23.3, 7.5, -5.5, 0.363, 1.2, 0.18, 6.6, 'z'), R = hinge(-23.3, 7.5, 5.5, -0.363, 1.2, 0.18, 6.6, 'z'); return { rotation: { set z(v) { L.rotation.z = v; R.rotation.z = v; } } }; })(),
          rud: hinge(-24.05, 7.3, 0, 0, 1.5, 7, 0.32, 'y')
        };
      }
      // 🔴🟢⚪ the navigation lights (red to port, -z; green to starboard, +z; white astern and on the mast), and a plane's
      // anti-collision strobes (a red beacon, white flashes at the wingtips); kit.lights() flashes them
      const N = navOf(k, spec);
      if (N.length) {
        const ph = Math.random() * 10; g.userData.nav = N.map(n => {
          const bead = new THREE.Mesh(beadGeo, beadMat[n.c]); bead.position.set(n.p[0], n.p[1], n.p[2]); bead.scale.setScalar(n.r); bead.userData.nav = true; g.add(bead);
          return Object.assign(n, { bead, on: !n.strobe, ph });
        });
      }
      return g;
    }
    const beadGeo = new THREE.SphereGeometry(1, 8, 6), beadMat = { r: new THREE.MeshBasicMaterial({ color: 0xff2020 }), g: new THREE.MeshBasicMaterial({ color: 0x20ff58 }), w: new THREE.MeshBasicMaterial({ color: 0xffffff }) };
    function navOf(k, spec) {
      const L = spec.len, W = spec.wid, o = [], add = (c, x, y, z, r, strobe) => o.push({ c, p: [x, y, z], r: r || 0.4, strobe: strobe || null });
      const sides = (x, y, z, r) => { add('r', x, y, -z, r); add('g', x, y, z, r); };
      if (k === 'plane') { sides(2.8, 6.15, 14.15, 0.32); add('w', -10.4, 4.6, 0, 0.3); add('r', -10.6, 8.2, 0, 0.32, 'beacon'); add('w', 2.2, 6.15, -14.15, 0.3, 'strobe'); add('w', 2.2, 6.15, 14.15, 0.3, 'strobe'); }
      else if (k === 'jet') { sides(-11.4, 6.25, 23.15, 0.45); add('w', -25.2, 6.95, 0, 0.42); add('r', 0, 8.65, 0, 0.5, 'beacon'); add('r', 0, 2.55, 0, 0.5, 'beacon'); add('w', -12.4, 6.25, -23.15, 0.42, 'strobe'); add('w', -12.4, 6.25, 23.15, 0.42, 'strobe'); add('w', -25.35, 7.1, 0, 0.42, 'strobe'); }
      else if (k === 'heli') { sides(-10.5, 5.43, 2.45, 0.3); add('w', -14.4, 6.2, 0, 0.3); add('r', -1.2, 7.8, 0, 0.36, 'beacon'); add('r', 0, 1.15, 0, 0.36, 'beacon'); }
      else if (k === 'boat') { sides(-0.6, 3.0, 3.25, 0.3); add('w', -3.5, 8.25, 0, 0.32); add('w', -10.25, 3.0, 0, 0.3); }
      else if (k === 'tug') { const w = (W || 12) / 2 - 1.6, l = (L || 16) / 2; sides(2.2, 5.2, w, 0.34); add('w', 2.3, 7.95, 0, 0.36); add('w', 3.6, 7.95, 0, 0.36); add('w', -l - 0.1, 3.0, 0, 0.34); }
      else if (k === 'ferry') { const l = (L || 36) / 2, w = (W || 13) / 2 - 3.3; sides(l - 12, 7.0, w, 0.42); add('w', l - 12, 8.55, 0, 0.42); add('w', -l - 0.1, 3.4, 0, 0.42); }
      else if (k === 'cargo') { const x = -L / 2 + 3, h = W / 2 - 2.5; sides(x + 7, 7.3, h + 0.95, 0.55); add('w', x + 7, 9.95, 0, 0.55); add('w', L / 2 - 9, 4.3, 0, 0.55); add('w', -L / 2 - 0.1, 3.5, 0, 0.55); }
      return o;
    }
    let propGeo = null, propMat = null, surfMat = null; const gearMat = {};
    return {
      THREE, make, kinds: Object.keys(kinds), material: mat, tailMats,
      setTail(g, st) { const t = g.userData.tail; if (t && g.userData.tailSt !== st) { g.userData.tailSt = st; t.material = tailMats[st] || tailMats.off; } },
      /* open or shut one of its doors ('driver', 'back', a bus's 'front' and 'back'), or for a motorbike's 'rider', off
         it (true) or on it; a model without it: nothing */
      door(g, name, open) {
        const p = g.userData.parts && g.userData.parts[name]; if (!p || p.open === !!open) return; p.open = !!open;
        if (p.mode === 'hide') p.mesh.visible = !open; else p.piv.rotation.y = open ? p.ang : 0;
      },
      /* the strobes, at time t (seconds): the red beacon flashes once a second, the white strobes twice in quick succession */
      lights(g, t) {
        const N = g.userData.nav; if (!N) return;
        for (const n of N) {
          if (!n.strobe) continue;
          const u = t + n.ph, on = n.strobe === 'beacon' ? (u % 1.1) < 0.09 : ((u + 0.4) % 1.3) < 0.05 || ((u + 0.25) % 1.3) < 0.05;
          if (on !== n.on) { n.on = on; n.bead.visible = on; n.bead.scale.setScalar(n.r * (on ? 1.6 : 1)); }
        }
      },
      // the propeller / the rotors turning: rate 1 as usual (0: stopped); tail: the tail rotor's own rate (as `rate` if not given)
      spin(g, t, rate, tail) {
        const u = g.userData, p = u.prop, r = rate == null ? 1 : rate, dt = Math.min(0.1, Math.max(0, t - (u.rt == null ? t : u.rt))); u.rt = t;
        if (p) { u.pph = (u.pph || 0) + dt * 38 * r; p.rotation.x = u.pph; }
        if (u.rotor) { u.rph = (u.rph || 0) + dt * 30 * r; u.tph = (u.tph || 0) + dt * 78 * (tail == null ? r : tail); u.rotor.rotation.y = -u.rph; u.trotor.rotation.z = u.tph; }
      },
      /* ✈️ the landing gear: k 0 down, 1 folded away (the main legs sideways into the belly, the nose leg forward) */
      gear(g, k) {
        const G = g.userData.gear; if (!G || G.k === k) return; G.k = k;
        const a = Math.PI / 2 * k; G.L.rotation.x = -a; G.R.rotation.x = a; G.N.rotation.z = a;
        [G.L, G.R, G.N].forEach(H => { H.visible = k < 0.98; });
      },
      /* ✈️ the control surfaces: ail (stick right: +1, the right aileron up), elev (stick back, nose up: +1), rud (right: +1) */
      surfaces(g, ail, elev, rud) {
        const S = g.userData.surf; if (!S) return;
        S.ailL.rotation.z = 0.4 * ail; S.ailR.rotation.z = -0.4 * ail; S.elev.rotation.z = -0.4 * elev; S.rud.rotation.y = 0.5 * rud;
      },
      /* the wheels, from how the model moved: rolled by the way it went, steered by how sharply it turned (the bicycle
         model: the angle whose tangent is the wheelbase over the radius of the turn) */
      roll(g, dt) {
        const W = g.userData.wheels; if (!W || !W.length) return;
        const u = g.userData, x = g.position.x, z = g.position.z, yaw = g.rotation.y;
        if (u.rx == null) { u.rx = x; u.rz = z; u.ry = yaw; u.st = 0; u.ang = 0; return; }
        const dx = x - u.rx, dz = z - u.rz, hx = Math.cos(yaw), hz = -Math.sin(yaw), ds = dx * hx + dz * hz; let dy = yaw - u.ry; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        u.rx = x; u.rz = z; u.ry = yaw;
        if (Math.hypot(dx, dz) > 40) return;                                             // (it jumped: a new trip)
        if (Math.abs(ds) > 0.002) { const want = Math.max(-0.6, Math.min(0.6, Math.atan(u.base * dy / ds))); u.st += (want - u.st) * Math.min(1, (dt || 0.016) * 10); }
        else u.st *= Math.max(0, 1 - (dt || 0.016) * 0.5);
        u.ang -= ds;
        for (const w of W) { w.spin.rotation.z = u.ang / w.r; if (w.front && w.piv) w.piv.rotation.y = u.st; }
        if (u.fork) u.fork.rotation.y = u.st;
      },
      dispose() { Object.values(cache).forEach(G => { G.body.dispose(); if (G.tail) G.tail.dispose(); }); }
    };
  }
  global.HouseVehicles3D = { kit };
})(typeof window !== 'undefined' ? window : globalThis);
