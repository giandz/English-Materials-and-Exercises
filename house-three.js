/* ══════════════════════════════════════════════════════════════════════════
   house-three.js — the House Builder's house as a real three.js scene.

   The engine (house-engine.js) still decides WHAT is in the house: engine.scene3D()
   gives every piece the 3D view would draw — floor slabs, walls, doors, windows,
   furniture, stairs, rugs, roofs — as boxes in metres, with their material names. This
   file only decides HOW it looks, and draws it with WebGL:

     · flat colours, read from the engine's own CSS (.m-wall.fl / .fr / .ft …), so
       themes and finishes come through. Each face takes the tone the SVG gives it:
       the top colour on anything facing up, otherwise the "left" or "right" colour
       by which way it faces the camera — worked out on the GPU, so the house can
       turn to any angle and keep the look;
     · the surface finishes as textures made from the engine's own drawings: wall
       finishes and wallpapers (brick, lap siding, tiles, stripes, flowers…), floor
       boards and tiles, roof tiles — each one repeat of it drawn once, from the same
       code as the SVG (engine.texTile), and tiled in metres, so it lines up from one
       wall to the next exactly as in the SVG;
     · the details on the faces (doors' glass, cabinet doors, screens, a stove's
       burners, a bath's tub, a rug's border…) as decals, drawn from the engine's own
       decoration code (engine.decoArt / topArt) into one texture;
     · round windows as real holes, panelling as panels, stair handrails as rails;
     · night: the engine's clock darkens the scene as the SVG overlay did, and the
       lamps are real lights in 3D — a lamp lights its own room (walls stop it), a
       room with its ceiling light on is lit all over, the lights outside light the
       ground and the outside walls round them, and lit rooms' windows glow;
     · an orthographic camera at the old 2:1 dimetric angle (45° round, 30° down),
       1 m = 45.25 px at zoom 1, exactly the SVG's scale (or locked to an SVG view:
       link());
     · a depth buffer instead of the painter's order: nothing to sort, and a person
       (later: the 3D characters) is hidden by walls by itself.

     const view = HouseThree.create({ container, engine })   → a Promise of the view
     view.build()            read the scene again (after any change to the house)
     view.turn(q)            turn to q quarter turns (animated); view.turnBy(±1)
     view.tilt(deg)          camera height, 10–89° (30 is the old view)
     view.zoom(k)            1 = the SVG's scale
     view.pick(clientX, clientY) → the piece under a point, or null
     view.sky({ night, dusk })   how dark (0–1, as the SVG overlay's opacity) and how much sunset colour
     view.theme()            re-read the colours (after a theme change)
     view.lit(on)            the windows and lanterns that glow after dark: on or off, without building again
     view.pause(on)          stop drawing this picture while it can't be seen (a page showing the same scene in its own); the scene itself goes on
     view.onRender(fn)       fn(camera) just before each frame (house-three-people.js puts the people in this way)
     view.scene, view.THREE, view.renderer, view.skyNow
     view.dispose()

   three.js: jsDelivr, pinned; <html data-house-three="url"> or ?three=url to load it
   from elsewhere.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.186.0/build/three.module.min.js';
  const PPM = 32 * Math.SQRT2;              // px per metre at zoom 1 (one ground axis = 32 px across)
  const SVGNS = 'http://www.w3.org/2000/svg';
  const MAX_LIGHTS = 24;
  let threeP = null;
  function loadThree() {
    if (threeP) return threeP;
    const root = document.documentElement;
    const q = /[?&]three=([^&#]+)/.exec(location.search);
    const url = (q && decodeURIComponent(q[1])) || root.getAttribute('data-house-three') || THREE_URL;
    threeP = import(url);
    return threeP;
  }

  // '#rrggbb' / '#rgb' / 'rgb(…)' → [r, g, b] in 0–1
  function hexOrRgb(c) {
    let m = /^#([0-9a-f]{3})$/i.exec(c);
    if (m) return m[1].split('').map(h => parseInt(h + h, 16) / 255);
    m = /^#([0-9a-f]{6})/i.exec(c);
    if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255);
    m = /rgba?\(([^)]+)\)/.exec(c);
    if (m) return m[1].split(/[ ,/]+/).slice(0, 3).map(v => +v / 255);
    return null;
  }

  /* ── colours, from the engine's CSS ── */
  function colourReader() {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none';
    const poly = document.createElementNS(SVGNS, 'polygon');
    svg.appendChild(poly);
    document.body.appendChild(svg);
    const cache = new Map();
    const parse = s => {
      const m = /rgba?\(([^)]+)\)/.exec(s || '');
      if (!m) return null;
      const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return [v[0] / 255, v[1] / 255, v[2] / 255, v.length > 3 ? v[3] : 1];
    };
    function read(cls) {                       // → { fill:[r,g,b,a]|null, stroke, sw }
      if (cache.has(cls)) return cache.get(cls);
      poly.setAttribute('class', cls);
      const cs = getComputedStyle(poly);
      const fill = cs.fill === 'none' ? null : parse(cs.fill), stroke = cs.stroke === 'none' ? null : parse(cs.stroke);
      const fo = parseFloat(cs.fillOpacity), op = parseFloat(cs.opacity), so = parseFloat(cs.strokeOpacity);
      if (fill) fill[3] *= (isFinite(fo) ? fo : 1) * (isFinite(op) ? op : 1);
      if (stroke) stroke[3] *= (isFinite(so) ? so : 1) * (isFinite(op) ? op : 1);
      const r = { fill, stroke, sw: parseFloat(cs.strokeWidth) || 1, dash: cs.strokeDasharray && cs.strokeDasharray !== 'none' ? cs.strokeDasharray : '' };
      cache.set(cls, r);
      return r;
    }
    // a material's three tones; a face the CSS doesn't colour borrows from the others
    function tones(m) {
      const k = 'm-' + m, l = read(k + ' fl'), r = read(k + ' fr'), t = read(k + ' ft');
      if (m === 'none') { const z = [0, 0, 0, 0]; return { l: z, r: z, t: z, sl: l, sr: r, st: t }; }   // only a carrier for its decorations (a lattice, a shelf's goods)
      const any = (l.fill || r.fill || t.fill || [0.8, 0.8, 0.8, 1]);
      return { l: l.fill || r.fill || any, r: r.fill || l.fill || any, t: t.fill || l.fill || any, sl: l, sr: r, st: t };
    }
    // tones from any classes (a panel's .pnl-fl / .pnl-fr, a rail's stroke)
    function tonesOf(clsL, clsR, clsT, useStroke) {
      const g = c => { const v = read(c); return (useStroke ? v.stroke : v.fill) || v.fill || v.stroke || [0.5, 0.5, 0.5, 1]; };
      return { l: g(clsL), r: g(clsR || clsL), t: g(clsT || clsL) };
    }
    const tcache = new Map();
    return {
      tones: m => { if (!tcache.has(m)) tcache.set(m, tones(m)); return tcache.get(m); },
      tonesOf: (a, b, c, s) => { const k = [a, b, c, s].join('|'); if (!tcache.has(k)) tcache.set(k, tonesOf(a, b, c, s)); return tcache.get(k); },
      read,
      reset() { cache.clear(); tcache.clear(); },
      dispose() { svg.remove(); }
    };
  }

  /* ── drawing SVG art into canvases (textures): the engine's CSS goes in with it ── */
  function artPainter() {
    let css = null;
    function sheet() {
      if (css != null) return css;
      const el = document.getElementById('house-engine-styles');
      // the CSS variables as they are now (the theme), on the art's own root
      const cs = getComputedStyle(document.documentElement);
      let vars = '';
      for (let i = 0; i < cs.length; i++) { const n = cs[i]; if (n.indexOf('--') === 0) vars += n + ':' + cs.getPropertyValue(n) + ';'; }
      css = ':root{' + vars + '}' + (el ? el.textContent : '');
      return css;
    }
    const esc = s => s.replace(/]]>/g, ']]]]><![CDATA[>');
    // → a Promise of an image of `art` in the box vb = [x, y, w, h], drawn w × h pixels
    function image(art, vb, wpx, hpx) {
      const doc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" width="${wpx}" height="${hpx}" preserveAspectRatio="none">` +
        `<style><![CDATA[${esc(sheet())}]]></style>${art}</svg>`;
      const url = URL.createObjectURL(new Blob([doc], { type: 'image/svg+xml' }));
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      return img.decode().then(() => { URL.revokeObjectURL(url); return img; }, e => { URL.revokeObjectURL(url); throw e; });
    }
    return { image, reset() { css = null; } };
  }

  /* ── the shaders ── */
  const VERT = `
    attribute vec4 cL; attribute vec4 cR; attribute vec4 cT; attribute float pid; attribute float pst; attribute vec2 tuv;
    varying vec4 vL; varying vec4 vR; varying vec4 vT; varying vec3 vN; varying float vPid; varying float vSt; varying vec2 vUV; varying vec3 vW;
    void main(){
      vL = cL; vR = cR; vT = cT; vN = normal; vPid = pid; vSt = pst; vUV = tuv; vW = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
  // night, shared by every material: the SVG overlay's darkness, but with the lamps as lights in the
  // world, each one only in its own room (a room id per square and storey, in roomTex)
  const NIGHT = `
    uniform float uNight; uniform float uDusk; uniform vec3 nightCol; uniform vec3 duskCol; uniform vec3 warmCol;
    uniform sampler2D roomTex; uniform vec4 roomGrid;          // cols, rows, storeys, storey height
    uniform vec4 lPos[${MAX_LIGHTS}]; uniform vec4 lCol[${MAX_LIGHTS}]; uniform int lN;
    vec2 roomAt(vec3 p){
      float c = floor(p.x), r = floor(p.z), li = floor(p.y / roomGrid.w + 0.001) + 1.0;
      if (c < 0.0 || r < 0.0 || c >= roomGrid.x || r >= roomGrid.y || li < 0.0 || li >= roomGrid.z) return vec2(0.0);
      vec4 t = texture2D(roomTex, vec2((c + 0.5) / roomGrid.x, (li * roomGrid.y + r + 0.5) / (roomGrid.y * roomGrid.z)));
      return vec2(floor(t.r * 255.0 + 0.5), t.g);
    }
    vec3 night(vec3 c, vec3 n, float glass){
      if (uNight < 0.002 && uDusk < 0.002) return c;
      vec2 ri = roomAt(vW + n * 0.06);
      if (glass > 0.5) { vec2 rb = roomAt(vW - n * 0.06); if (rb.y > ri.y) ri = rb; }   // a window shows the lit room behind it
      float dark = ri.x < 0.5 ? 1.0 : ri.y > 0.9 ? 0.15 : ri.y > 0.3 ? 0.55 : 1.0;
      float glow = 0.0, lit = 0.0;
      for (int i = 0; i < ${MAX_LIGHTS}; i++) {
        if (i >= lN) break;
        if (abs(lCol[i].w - ri.x) > 0.5) continue;              // another room's lamp: the walls stop it
        vec3 d = lPos[i].xyz - vW; float dist = length(vec3(d.x, d.y * 0.6, d.z));   // (a little further down than across: a pool of light)
        if (length(d) < lCol[i].x) { lit = 1.0; break; }         // the lamp's own shade: alight
        float f = clamp(1.0 - dist / lPos[i].w, 0.0, 1.0); f = f * f * (3.0 - 2.0 * f);
        float facing = dot(n, d / max(dist, 1e-3));
        glow += f * (facing > -0.05 ? 0.6 + 0.4 * facing : 0.3);
      }
      float shade = lit;
      glow = lit > 0.5 ? 1.0 : clamp(glow, 0.0, 1.0);
      if (glass > 0.5 && ri.y > 0.3) glow = max(glow, 0.45);
      c = mix(c, nightCol, uNight * dark * (1.0 - glow));
      c = mix(c, warmCol, clamp(uNight * ((ri.y > 0.9 ? 0.22 : 0.0) + glow * 0.55) + uNight * shade * 1.2, 0.0, 1.0));
      return mix(c, duskCol, uDusk);
    }`;
  const FRAG = `
    uniform vec3 aDir; uniform vec3 bDir; uniform float hover; uniform float alphaPass; uniform vec3 gone; uniform vec3 accent;
    uniform sampler2D map; uniform float hasMap;
    varying vec4 vL; varying vec4 vR; varying vec4 vT; varying vec3 vN; varying float vPid; varying float vSt; varying vec2 vUV; varying vec3 vW;
    ${NIGHT}
    void main(){
      vec3 n = normalize(vN);             // (every face carries its own outward normal: both sides take its tone)
      vec4 c;
      if (n.y > 0.97) c = vT;
      else if (n.y < -0.97) c = vec4(vT.rgb * 0.8, vT.a);
      else c = dot(n, bDir) > dot(n, aDir) ? vL : vR;      // as faceTone(): the +b face is the left one
      if (hasMap > 0.5) { vec4 t = texture2D(map, vUV); c.rgb = c.rgb * (1.0 - t.a) + t.rgb; }   // a finish's lines or print, over the tone (premultiplied: no dark fringes when it shrinks)
      // as the SVG's .it classes: ghost (a preview) see-through, gone (being erased) red and see-through, sel / hsel lit
      if (vSt > 0.5 && vSt < 1.5) c.a *= 0.55;
      else if (vSt > 1.5 && vSt < 2.5) c = vec4(gone, c.a * 0.7);
      else if (vSt > 2.5 && vSt < 3.5) c.rgb = mix(c.rgb, accent, 0.4);
      else if (vSt > 3.5) c.rgb = mix(c.rgb, accent, 0.22);
      #ifdef CUT
      if (alphaPass < 0.5 && c.a < 0.99) discard;          // see-through: the second pass. (Only where a face can be either: without a discard the graphics card skips what is hidden)
      #endif
      if (alphaPass > 0.5 && c.a >= 0.99) discard;
      if (abs(vPid - hover) < 0.5) c.rgb = mix(c.rgb, vec3(0.28, 0.6, 1.0), 0.35);
      c.rgb = night(c.rgb, n, c.a < 0.99 ? 1.0 : 0.0);
      gl_FragColor = c;
    }`;
  // decals: their own colours (the art), still under the night
  const DECAL_VERT = `
    attribute float pst; varying vec2 vUV; varying vec3 vN; varying vec3 vW; varying float vSt;
    void main(){ vUV = uv; vN = normal; vW = position; vSt = pst; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const DECAL_FRAG = `
    uniform sampler2D map; varying vec2 vUV; varying vec3 vN; varying float vSt;
    varying vec3 vW;
    ${NIGHT}
    void main(){
      vec4 t = texture2D(map, vUV);
      if (t.a < 0.01) discard;
      t.rgb /= t.a;                          // (premultiplied, so the shrunk copies keep their colours)
      if (vSt > 0.5 && vSt < 2.5) t.a *= 0.55;
      gl_FragColor = vec4(night(t.rgb, normalize(vN), t.a < 0.95 ? 1.0 : 0.0), t.a);
    }`;
  // lines: a colour with its opacity, and dashes as the SVG's stroke-dasharray (metres along the line)
  const LINE_VERT = `
    attribute vec4 lcol; attribute vec3 dsh; varying vec4 vC; varying vec3 vD; varying vec3 vW;
    void main(){ vC = lcol; vD = dsh; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const LINE_FRAG = `
    varying vec4 vC; varying vec3 vD; varying vec3 vW;
    ${NIGHT}
    void main(){
      if (vD.y > 0.0 && mod(vD.x, vD.y + vD.z) > vD.y) discard;
      gl_FragColor = vec4(night(vC.rgb, vec3(0.0, 1.0, 0.0), 0.0), vC.a);
    }`;

  /* ── the finishes that repeat: one repeat of each, [across, up] in metres ── */
  const WALL_TILE = { lap: [0.4, 0.2], vert: [0.15, 0.4], board: [0.12, 0.4], ctile: [0.2, 0.2], brick: [0.3, 0.3],
    wpstripe: [0.24, 0.24], wpcheck: [0.2, 0.2], wptrellis: [0.24, 0.32], wpdots: [0.16, 0.16], wpfloral: [0.36, 0.36],
    cwall: [1.2, 0.6], cmu: [0.4, 0.4], clad: [0.2, 0.4] };   // commercial finishes: poured concrete, concrete block, metal cladding
  const wallTileOf = m => {
    if (!m) return null;
    if (/^pwp/.test(m)) m = m.slice(1);                    // panelled: the wallpaper above the panels
    if (WALL_TILE[m]) return { key: 'w:' + m, mat: m, P: WALL_TILE[m] };
    if (/^ctile./.test(m)) return { key: 'w:' + m, mat: m, P: WALL_TILE.ctile };
    return null;
  };
  const FLOOR_TILE = { fwood: [1.2, 0.48], water: [1, 1] };
  const floorTileOf = m => !m ? null : FLOOR_TILE[m] ? { key: 'f:' + m, mat: m, P: FLOOR_TILE[m] } : /^ftile/.test(m) ? { key: 'f:' + m, mat: m, P: [1, 1] } : null;
  const ROOF_TILE = { clay: { row: 0.22, bl: 0.28 }, concrete: { row: 0.3, bl: 0.4 } };

  async function create(opts) {
    const T = await loadThree();
    const engine = opts.engine, S = engine.state, host = opts.container;
    const colours = colourReader(), painter = artPainter();
    const K = engine.TOP_K || 37;                    // the engine's art: px at zoom 1 per metre

    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.outputColorSpace = T.LinearSRGBColorSpace;    // colour management off: the CSS colours as they are
    if (T.ColorManagement) T.ColorManagement.enabled = false;
    renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1));
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    const maxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;

    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, -500, 500);
    const view = { turn: 0, turnTo: 0, tilt: 30, zoom: 1, target: new T.Vector3(), w: 1, h: 1 };

    // the uniforms every material shares (one object each, so a change shows everywhere)
    const nightU = {
      uNight: { value: 0 }, uDusk: { value: 0 }, nightCol: { value: new T.Vector3(0x08 / 255, 0x15 / 255, 0x36 / 255) },
      duskCol: { value: new T.Vector3(1, 0x7a / 255, 0x2e / 255) }, warmCol: { value: new T.Vector3(1, 0xd2 / 255, 0x7a / 255) },
      roomTex: { value: null }, roomGrid: { value: new T.Vector4(1, 1, 1, 3) },
      lPos: { value: Array.from({ length: MAX_LIGHTS }, () => new T.Vector4()) }, lCol: { value: Array.from({ length: MAX_LIGHTS }, () => new T.Vector4()) }, lN: { value: 0 }
    };
    const faceU = Object.assign({ aDir: { value: new T.Vector3(1, 0, 0) }, bDir: { value: new T.Vector3(0, 0, 1) }, hover: { value: -1 },
      gone: { value: new T.Vector3(0.9, 0.4, 0.35) }, accent: { value: new T.Vector3(0.28, 0.6, 1.0) } }, nightU);
    const blank = new T.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;
    nightU.roomTex.value = blank;
    // a face material: opaque or see-through pass, with or without a finish's texture
    function faceMat(alpha, tex, cut) {
      const u = Object.assign({}, faceU, { alphaPass: { value: alpha ? 1 : 0 }, map: { value: tex || blank }, hasMap: { value: tex ? 1 : 0 } });
      return new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, defines: cut ? { CUT: 1 } : {}, side: T.DoubleSide,
        transparent: !!alpha, depthWrite: !alpha, polygonOffset: !alpha, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    }
    const haloMat = new T.ShaderMaterial({
      vertexShader: `attribute float hsize; uniform float pxm; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z -= 0.0012 * gl_Position.w; gl_PointSize = 2.0 * hsize * pxm; }`,
      fragmentShader: `uniform float uNight; uniform vec3 warmCol; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float a = (1.0 - r); gl_FragColor = vec4(warmCol, a * (0.55 + 0.25 * a) * clamp(uNight / 0.64, 0.0, 1.0)); }`,
      uniforms: { pxm: { value: 45 }, uNight: nightU.uNight, warmCol: nightU.warmCol }, transparent: true, depthWrite: false });
    let halos = null, view3dLights = [];
    const lineMat = new T.ShaderMaterial({ vertexShader: LINE_VERT, fragmentShader: LINE_FRAG, uniforms: Object.assign({}, nightU), transparent: true, depthWrite: false });
    // a line set: segments [ax, ay, az, bx, by, bz] in three's axes, colours [r, g, b, a], dashes [on, off]
    function lineMesh(P, C, D) {
      const g = new T.BufferGeometry(), dsh = [];
      for (let i = 0; i < P.length; i += 6) {
        const L = Math.hypot(P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]), k = i / 3;
        dsh.push(0, D[k * 2], D[k * 2 + 1], L, D[k * 2 + 2], D[k * 2 + 3]);
      }
      g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
      g.setAttribute('lcol', new T.Float32BufferAttribute(C, 4));
      g.setAttribute('dsh', new T.Float32BufferAttribute(dsh, 3));
      const m = new T.LineSegments(g, lineMat); m.renderOrder = 4;
      return m;
    }
    const dashOf = r => { const v = (r.dash || '').split(/[ ,]+/).map(parseFloat).filter(x => x > 0); return v.length ? [v[0] / 36, (v[1] || v[0]) / 36] : [0, 0]; };
    let pieces = [], meshes = [], pickables = [], glows = [];

    /* ── textures ── */
    const tileTex = new Map();                       // key → THREE.Texture (filled in when its picture is ready)
    function tileTexture(def) {
      if (tileTex.has(def.key)) return tileTex.get(def.key);
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const tex = new T.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.anisotropy = maxAniso; tex.colorSpace = T.NoColorSpace || ''; tex.premultiplyAlpha = true;
      tileTex.set(def.key, tex);
      const art = tileArt(def);
      if (art) painter.image(art.svg, art.vb, 256, 256).then(img => {
        const g = cv.getContext('2d'); g.clearRect(0, 0, 256, 256); g.drawImage(img, 0, 0, 256, 256);
        tex.needsUpdate = true; draw();
      }).catch(() => {});
      return tex;
    }
    // one repeat of a finish, as SVG art in metres
    function tileArt(def) {
      const [Pt, Pz] = def.P, sw = cls => { const r = colours.read(cls); return (r.sw / K).toFixed(4); };
      if (def.key[0] === 'w') {
        const art = engine.texTile(def.mat, Pt, Pz);
        if (!art) return null;
        return { vb: [0, 0, Pt, Pz], svg: `<g transform="matrix(1 0 0 -1 0 ${Pz})">${art}</g>` };
      }
      if (def.key[0] === 'f') {
        let d = '';
        const ln = (x0, y0, x1, y1) => { d += `M${x0} ${y0}L${x1} ${y1}`; };
        if (def.mat === 'fwood') {
          for (let j = -1; j <= 3; j++) {
            const y = j * 0.16, off = (((j * 7) % 3) + 3) % 3 * 0.4;
            ln(-0.1, y, 1.3, y);
            for (let x = off - 1.2; x < 1.3; x += 1.2) ln(x, y, x, y + 0.16);
          }
        } else if (def.mat === 'water') { ln(0.18, 0.32, 0.42, 0.32); ln(0.58, 0.72, 0.84, 0.72); }
        else { ln(0.5, -0.1, 0.5, 1.1); ln(-0.1, 0.5, 1.1, 0.5); }
        const cls = 'pat-' + def.mat + (/^ftile./.test(def.mat) ? ' pat-ftile' : '');
        return { vb: [0, 0, Pt, Pz], svg: `<path class="${cls}" style="stroke-width:${sw(cls)}" d="${d}"/>` };
      }
      if (def.key[0] === 'r') {
        const cls = { clay: 'pat-rclay', concrete: 'pat-rconc', metal: 'pat-rmetal' }[def.mat] || 'pat-rclay';
        let d = '';
        if (def.mat === 'metal') d = 'M0 -1V2M0.1 -1V2';
        else { const bl = def.P[0], rh = def.P[1] / 2; d = `M-1 0H2M-1 ${rh}H2M-1 ${2 * rh}H2M0 0V${rh}M${bl} 0V${rh}M${bl / 2} ${rh}V${2 * rh}`; }
        return { vb: [0, 0, Pt, Pz], svg: `<path class="${cls}" style="stroke-width:${sw(cls)};fill:none" d="${d}"/>` };
      }
      return null;
    }
    // decals: every one drawn once into one texture (an atlas), shared by the decal mesh
    const decalImg = new Map();                     // art key → Promise<{img}> / {img}
    let atlas = null, atlasKey = '';
    function decalImage(key, art, vb, wpx, hpx) {
      let e = decalImg.get(key);
      if (!e) {
        e = { img: null, wpx, hpx };
        e.p = painter.image(art, vb, wpx, hpx).then(img => { e.img = img; }, () => { e.img = 'bad'; });
        decalImg.set(key, e);
      }
      return e;
    }

    /* ── night: rooms and lamps, from the engine ── */
    function nightData() {
      const L0 = engine.LEVELS[0], NL = engine.LEVELS.length, C = S.COLS, R = S.ROWS;
      const data = new Uint8Array(C * R * NL * 4), ids = new Map();
      let next = 1;
      const idAt = (L, x, y) => {
        const cells = engine.roomCellsAt(L, x, y);
        if (!cells) return 0;
        const k = L + ':' + cells[0];
        if (!ids.has(k)) ids.set(k, Math.min(255, next++));
        return ids.get(k);
      };
      engine.LEVELS.forEach((L, li) => {
        if (!S.floors[L]) return;
        for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
          const id = idAt(L, c + 0.5, r + 0.5);
          if (!id) continue;
          const o = ((li * R + r) * C + c) * 4;
          data[o] = id;
          data[o + 1] = engine.roomLit(L, c + 0.5, r + 0.5) ? 255 : engine.lampLitRoom(L, c + 0.5, r + 0.5) ? 140 : 0;
          data[o + 3] = 255;
        }
      });
      const tex = new T.DataTexture(data, C, R * NL);
      tex.magFilter = tex.minFilter = T.NearestFilter; tex.needsUpdate = true;
      // the lamps that are on: where they shine from, how far, and the room they are in (0: outside)
      const lights = [], APPL = engine.APPL, LAMPS = engine.LAMPS;
      engine.LEVELS.forEach(L => {
        const F = S.floors[L]; if (!F || L > S.level) return;
        const bz = engine.baseZ(L), add = (cx, cy, z, type, rx, ry) => {
          const room = idAt(L, rx != null ? rx : cx, ry != null ? ry : cy);
          const R0 = room ? 1.8 : ({ lamppost: 3.4, lawnlight: 1.1, walllamp: 2.2 }[type] || 1.6);
          const shade = ({ lamppost: 0.2, lawnlight: 0.1, walllamp: 0.09 }[type] || 0.15);
          const halo = ({ lamppost: 0.62, lawnlight: 0.3, walllamp: 0.42 }[type] || 0.45);
          lights.push({ x: cx, y: cy, z: bz + z, r: room ? R0 : R0 + z * 0.5, room, shade, halo });
        };
        F.furniture.forEach(f => (f.items || []).forEach(it => { if (LAMPS.has(it.type) && it.on) { const fr = engine.itemFrame(f, it); add(fr.cx, fr.cy, fr.z + APPL[it.type].h * 0.8, it.type); } }));
        (F.appliances || []).forEach(a => { if (LAMPS.has(a.type) && a.on) add(a.X / 2, a.Y / 2, APPL[a.type].h * (a.type === 'lamppost' ? 0.93 : 0.8), a.type); });
        F.furniture.forEach(f => { if (f.type === 'walllamp' && f.on) { const [cx, cy] = engine.furnPt(f, 0, 0), [rx, ry] = engine.furnPt(f, 0, 0.3); add(cx + (rx - cx) * 0.4, cy + (ry - cy) * 0.4, 1.85, 'walllamp', rx, ry); } });
      });
      if (nightU.roomTex.value && nightU.roomTex.value !== blank) nightU.roomTex.value.dispose();
      nightU.roomTex.value = tex;
      nightU.roomGrid.value.set(C, R, NL, engine.LEVEL_H);
      nightU.lN.value = Math.min(MAX_LIGHTS, lights.length);
      lights.slice(0, MAX_LIGHTS).forEach((l, i) => { nightU.lPos.value[i].set(l.x, l.z, l.y, l.r); nightU.lCol.value[i].set(l.shade, 0, 0, l.room); });
      view3dLights = lights;
      // the glow in the air round each lamp (as the SVG's soft circles): points, one per lamp, sized in metres
      if (halos) { scene.remove(halos); halos.geometry.dispose(); halos = null; }
      if (lights.length) {
        const HP = [], HS = [];
        lights.forEach(l => { HP.push(l.x, l.z, l.y); HS.push(l.halo); });
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(HP, 3));
        g.setAttribute('hsize', new T.Float32BufferAttribute(HS, 1));
        halos = new T.Points(g, haloMat); halos.renderOrder = 5; halos.frustumCulled = false;
        scene.add(halos);
      }
    }

    /* ── geometry ── */
    function build() {
      meshes.forEach(m => { scene.remove(m); m.geometry.dispose(); if (m.material && m.material._own) m.material.dispose(); });
      meshes = []; pickables = []; glows = [];
      const stBy = {}, rmBy = {};
      engine.LEVELS.forEach(L => { stBy[L] = engine.displayState(L); rmBy[L] = engine.computeAreas(stBy[L].edges); });
      pieces = engine.scene3D(stBy, rmBy);
      const rootCS = getComputedStyle(document.documentElement), cssCol = (name, d) => { const c = rootCS.getPropertyValue(name).trim(); return c ? hexOrRgb(c) || d : d; };
      faceU.gone.value.fromArray(cssCol('--gone', [0.9, 0.4, 0.35])); faceU.accent.value.fromArray(cssCol('--slot-accent', [0.28, 0.6, 1.0]));

      // faces go into buckets, one per finish texture ('' = none)
      const buckets = new Map();
      const bucket = key => {
        let b = buckets.get(key);
        if (!b) { b = { P: [], N: [], CL: [], CR: [], CT: [], ID: [], ST: [], UV: [], NM: [] }; buckets.set(key, b); }
        return b;
      };
      const LP = [], LC = [], LD = [];               // lines
      const decals = [];                             // { key, art, vb, wpx, hpx, corners:[4 pts], n, st }
      let curSt = 0, curId = 0, curNm = null, curT = null;      // (curNm: a box with one material by day and another after dark, [day, night]; curT: the tones it has now)
      // a vertex: world point v=[x,y,z], normal n, tones t, texture coordinates uv
      const vtx = (b, v, n, t, uv) => {
        if (curNm && t === curT) b.NM.push([b.ID.length, curNm]);
        b.P.push(v[0], v[2], v[1]); b.N.push(n[0], n[2], n[1]); b.CL.push(...t.l); b.CR.push(...t.r); b.CT.push(...t.t);
        b.ID.push(curId); b.ST.push(curSt); b.UV.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
      };
      // a polygon (convex, in order) with texture coordinates from uvf(point)
      const poly = (key, pts, n, t, uvf) => { const b = bucket(key); for (let i = 1; i < pts.length - 1; i++) [pts[0], pts[i], pts[i + 1]].forEach(v => vtx(b, v, n, t, uvf && uvf(v))); };
      const tris = (key, pts, idx, n, t, uvf) => { const b = bucket(key); idx.forEach(tr => tr.forEach(i => vtx(b, pts[i], n, t, uvf && uvf(pts[i])))); };
      const line = (a, b, col, dash) => {
        const al = col[3] == null ? 1 : col[3], d = dash || [0, 0];
        LP.push(a[0], a[2], a[1], b[0], b[2], b[1]); LC.push(col[0], col[1], col[2], al, col[0], col[1], col[2], al); LD.push(d[0], d[1], d[0], d[1]);
      };
      // an outline round a face, where its stroke isn't just its fill (a seam, an edge line)
      const outline = (pts, st) => {
        if (!st || !st.stroke || !st.fill) return;
        const f = st.fill, s = st.stroke;
        if (Math.abs(f[0] - s[0]) + Math.abs(f[1] - s[1]) + Math.abs(f[2] - s[2]) < 0.02) return;
        for (let i = 0; i < pts.length; i++) line(pts[i], pts[(i + 1) % pts.length], s);
      };
      // a face's frame: its side → which way it faces, and its (t, z) coordinates
      const SIDE = { xm: [-1, 0, 0], xp: [1, 0, 0], ym: [0, -1, 0], yp: [0, 1, 0] };
      const tAxis = side => side === 'ym' || side === 'yp' ? 0 : 1;   // t runs along x on a y-face, along y on an x-face
      // a decal on a face: art in the face's own frame, laid on a quad just in front of it
      const addDecal = (key, art, vb, corners, n, wM, hM) => {
        if (!art) return;
        const ppm = 120, wpx = Math.max(8, Math.min(512, Math.round(wM * ppm))), hpx = Math.max(8, Math.min(512, Math.round(hM * ppm)));
        const off = 0.003, c2 = corners.map(p => [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off]);
        decals.push({ key: key + '|' + wpx + 'x' + hpx, art, vb, wpx, hpx, corners: c2, n, st: curSt, id: curId });
      };

      pieces.forEach((pc, id) => {
        curId = id;
        const cl = ' ' + pc.cls + ' ';
        curSt = /\sgone\s/.test(cl) ? 2 : /\sghost\s/.test(cl) ? 1 : /\ssel\s/.test(cl) ? 3 : /\shsel\s/.test(cl) ? 4 : 0;
        if (pc.rails) {                               // stair handrails: square rails, 4 cm
          const t = colours.tonesOf('stair-rail', 'stair-rail', 'stair-rail', true), h = 0.02;
          pc.rails.forEach(([x1, y1, z1, x2, y2, z2]) => {
            const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, px = -dy / L * h, py = dx / L * h;
            const ring = [[px, py, h], [-px, -py, h], [-px, -py, -h], [px, py, -h]];
            for (let i = 0; i < 4; i++) {
              const a = ring[i], b = ring[(i + 1) % 4], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], ml = Math.hypot(...mid) || 1;
              poly('', [[x1 + a[0], y1 + a[1], z1 + a[2]], [x2 + a[0], y2 + a[1], z2 + a[2]], [x2 + b[0], y2 + b[1], z2 + b[2]], [x1 + b[0], y1 + b[1], z1 + b[2]]], mid.map(v => v / ml), t);
            }
          });
          return;
        }
        if (pc.roof) { roofGeometry(pc.roof); return; }
        pc.boxes.forEach(bx => { curNm = bx.nm || null; curT = curNm && colours.tones(bx.m); boxGeometry(bx); curNm = null; });
      });

      function roofGeometry(rf) {
        // a convex solid: every face's normal points away from its middle
        const all = rf.faces.flatMap(f => f.p), O = [0, 1, 2].map(k => all.reduce((s, q) => s + q[k], 0) / all.length);
        const def = rf.rmat === 'metal' ? { key: 'r:metal', mat: 'metal', P: [0.1, 0.4] } : { key: 'r:' + (ROOF_TILE[rf.rmat] ? rf.rmat : 'clay'), mat: ROOF_TILE[rf.rmat] ? rf.rmat : 'clay' };
        if (!def.P) { const g = ROOF_TILE[def.mat]; def.P = [g.bl, 2 * g.row]; }
        rf.faces.forEach(f => {
          if (f.kind === 'bottom' || (f.kind === 'end' && /^open/.test(rf.type))) return;
          const p = f.p, u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
          let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
          const len = Math.hypot(...n) || 1; n = n.map(x => x / len);
          const F = [0, 1, 2].map(k => p.reduce((s, q) => s + q[k], 0) / p.length);
          let pts = p;
          if ((F[0] - O[0]) * n[0] + (F[1] - O[1]) * n[1] + (F[2] - O[2]) * n[2] < 0) { n = n.map(x => -x); pts = p.slice().reverse(); }
          if (f.n) { const l2 = Math.hypot(...f.n) || 1; n = f.n.map(x => x / l2); }      // the engine's own (its tones go by it)
          const t = colours.tones(f.kind === 'end' ? 'rend' : rf.mat);
          // the roof tiles: rows along the slope, as the SVG's roofPattern() (its rows fit the slope exactly)
          let uvf = null, key = '';
          if (f.o && f.kind !== 'side' && f.kind !== 'end') {
            const Lu = Math.hypot(...f.u), Lv = Math.hypot(...f.v);
            const uu = f.u.map(x => x / (Lu * Lu)), vv = f.v.map(x => x / (Lv * Lv));
            let su, sv;
            if (def.mat === 'metal') { const nn = Math.max(2, Math.round(Lu / 0.1)); su = nn; sv = Lv / 0.4; }
            else { const g = ROOF_TILE[def.mat], rows = Math.max(1, Math.round(Lv / g.row)); su = Lu / g.bl; sv = rows / 2; }
            uvf = q => { const d = [q[0] - f.o[0], q[1] - f.o[1], q[2] - f.o[2]]; const s = d[0] * uu[0] + d[1] * uu[1] + d[2] * uu[2], tt = d[0] * vv[0] + d[1] * vv[1] + d[2] * vv[2]; return [s * su, tt * sv]; };
            key = def.key; tileDefs.set(key, def);
          }
          poly(key, pts, n, t, uvf);
        });
        // an open roof's walls carried up under it
        (rf.raise || []).forEach(fc => {
          const p = fc.p, u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
          let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
          const len = Math.hypot(...n) || 1; n = n.map(x => x / len);
          if (fc.side && SIDE[fc.side]) n = SIDE[fc.side];
          const t = colours.tones(fc.top ? 'wall' : fc.m || 'wall');
          const td = fc.side && wallTileOf(fc.m);
          if (td) { tileDefs.set(td.key, td); const ta = tAxis(fc.side); poly(td.key, p, n, t, q => [q[ta] / td.P[0], q[2] / td.P[1]]); }
          else poly('', p, n, t);
        });
      }

      function boxGeometry(bx) {
        if (!bx.m && !bx.fm) return;                    // only a footprint (a roof's box)
        const { x0, x1, y0, y1, z0, z1 } = bx;
        if (!(x1 > x0 && y1 > y0 && z1 >= z0)) return;
        if (bx.ball) {                                  // a round clump (a tree's crown, a coconut): the ellipsoid in the box, faceted
          const t = colours.tones(bx.m), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2, rz = (z1 - z0) / 2;
          const NU = 12, NV = 7, P3 = (i, j) => { const th = i / NU * Math.PI * 2, ph = -Math.PI / 2 + j / NV * Math.PI; return [cx + rx * Math.cos(ph) * Math.cos(th), cy + ry * Math.cos(ph) * Math.sin(th), cz + rz * Math.sin(ph)]; };
          for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
            const th = (i + 0.5) / NU * Math.PI * 2, ph = -Math.PI / 2 + (j + 0.5) / NV * Math.PI;
            const n = [Math.cos(ph) * Math.cos(th) / rx, Math.cos(ph) * Math.sin(th) / ry, Math.sin(ph) / rz], l = Math.hypot(...n);
            poly('', [P3(i, j), P3(i + 1, j), P3(i + 1, j + 1), P3(i, j + 1)], n.map(v => v / l), t);
          }
          return;
        }
        if (bx.fronds) {                                // a palm's crown: fronds from the middle of the top out to the edge, arching then drooping
          const t = colours.tones(bx.m), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = (x1 - x0) / 2, n = bx.fronds | 0, S = 6, h = z1 - z0;
          for (let i = 0; i < n; i++) {
            const th = (i + 0.3) / n * Math.PI * 2, ux = Math.cos(th), uy = Math.sin(th), wx = -uy, wy = ux;
            const at = (tt, side) => { const w = R * 0.17 * Math.sin(Math.PI * Math.min(1, tt * 1.15)) * side, z = z1 - h * tt * tt + 0.35 * h * tt * (1 - tt);
              return [cx + ux * R * tt + wx * w, cy + uy * R * tt + wy * w, z - Math.abs(w) * 0.25]; };
            for (let k = 0; k < S; k++) {
              const a = k / S, b = (k + 1) / S, za = z1 - h * a * a + 0.35 * h * a * (1 - a), zb = z1 - h * b * b + 0.35 * h * b * (1 - b);
              const slope = (zb - za) / (R / S), nn = [-ux * slope, -uy * slope, 1], ln = Math.hypot(...nn);
              poly('', [at(a, -1), at(b, -1), at(b, 0), at(a, 0)], nn.map(v => v / ln), t);
              poly('', [at(a, 0), at(b, 0), at(b, 1), at(a, 1)], nn.map(v => v / ln), t);
            }
          }
          return;
        }
        if (bx.cyl || bx.plant) {                       // round: a 16-sided prism (a cone or frustum with bx.k, the top's radius over the bottom's)
          const m = bx.plant ? 'leaf' : bx.cyl === 'mat' ? bx.m : 'col', t = colours.tones(m);
          const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = (x1 - x0) / 2, N = 16, topR = bx.plant ? R * 1.6 : bx.k != null ? R * Math.max(0, bx.k) : R;
          const slope = (R - topR) / Math.max(1e-6, z1 - z0), nl = Math.hypot(1, slope);
          for (let i = 0; i < N; i++) {
            const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2, am = (a0 + a1) / 2;
            const A = [cx + R * Math.cos(a0), cy + R * Math.sin(a0), z0], B = [cx + R * Math.cos(a1), cy + R * Math.sin(a1), z0];
            const C = [cx + topR * Math.cos(a1), cy + topR * Math.sin(a1), z1], D = [cx + topR * Math.cos(a0), cy + topR * Math.sin(a0), z1];
            poly('', [A, B, C, D], bx.k != null ? [Math.cos(am) / nl, Math.sin(am) / nl, slope / nl] : [Math.cos(am), Math.sin(am), 0], t);
            if (topR > 1e-4) poly('', [[cx, cy, z1], D, C], [0, 0, 1], t);
            if (bx.k > 1) poly('', [[cx, cy, z0], B, A], [0, 0, -1], t);   // widening upward: its underside shows
          }
          return;
        }
        const hide = bx.hide || {};
        const sideMat = s => (bx.fm && bx.fm[s]) || bx.m;
        const corners = {                                // each side's four corners, anticlockwise seen from outside
          ym: [[x1, y0, z0], [x0, y0, z0], [x0, y0, z1], [x1, y0, z1]], xp: [[x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1]],
          yp: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], xm: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]
        };
        if (!bx.topOnly) {
          let ringDone = false;
          ['ym', 'xp', 'yp', 'xm'].forEach(sd => {
            const ta = tAxis(sd), lo = ta ? y0 : x0, hi = ta ? y1 : x1, len = hi - lo, n = SIDE[sd], m = sideMat(sd), t = colours.tones(m);
            const q = corners[sd];
            const td = wallTileOf(m), key = td ? td.key : '';
            if (td) tileDefs.set(td.key, td);
            const uvf = td ? (p => [p[ta] / td.P[0], p[2] / td.P[1]]) : null;
            if (!hide[sd]) {
              if (bx.hole && len >= 0.6) {
                // a round window: a real hole through the wall (the face with the circle cut out)
                const r = 0.36, zc = bx.decoZ, tm = (lo + hi) / 2, N = 32;
                const P2 = (tt, z) => ta ? [q[0][0], tt, z] : [tt, q[0][1], z];
                const contour = [[lo, z0], [hi, z0], [hi, z1], [lo, z1]].map(([a, b]) => new T.Vector2(a, b));
                const hole = []; for (let i = 0; i < N; i++) { const th = i / N * Math.PI * 2; hole.push(new T.Vector2(tm + r * Math.cos(th), zc + r * Math.sin(th))); }
                const idx = T.ShapeUtils.triangulateShape(contour, [hole]);
                const pts3 = contour.concat(hole).map(v2 => P2(v2.x, v2.y));
                tris(key, pts3, idx, n, t, uvf);
                if (!ringDone) {
                  ringDone = true;
                  // the inside of the hole, through the wall, and the glass in the middle of it
                  const other = ta ? [x0, x1] : [y0, y1], ring = colours.tones('wall'), glass = colours.read('deco-roundglass').fill || [0.7, 0.85, 0.95, 0.5];
                  const at = (i, w) => { const th = i / N * Math.PI * 2, tt = tm + r * Math.cos(th), z = zc + r * Math.sin(th); return ta ? [w, tt, z] : [tt, w, z]; };
                  for (let i = 0; i < N; i++) {
                    const th = (i + 0.5) / N * Math.PI * 2, nn = ta ? [0, -Math.cos(th), -Math.sin(th)] : [-Math.cos(th), 0, -Math.sin(th)];
                    poly('', [at(i, other[0]), at(i + 1, other[0]), at(i + 1, other[1]), at(i, other[1])], nn, ring);   // (facing the middle)
                  }
                  const mid = (other[0] + other[1]) / 2, gp = []; for (let i = 0; i < N; i++) gp.push(at(i, mid));
                  poly('', gp, n, { l: glass, r: glass, t: glass });
                }
              } else poly(key, q, n, t, uvf);
              // panelling under a wallpaper: the panels, the rail and the skirting, as the SVG's panelSVG()
              if (/^pwp/.test(m)) panels(sd, q, n, ta, lo, hi);
            }
            // the decorations on the faces: on every long face (bx.deco), or only on the front (bx.fdeco)
            const kind = bx.deco && len > 0.3 ? bx.deco : bx.fdeco && bx.front === sd ? bx.fdeco : null;
            if (kind && !hide[sd]) {
              // u runs left to right as seen from outside the face (the scene is (x, z, y), a mirror of the engine's
              // right-handed (x, y, z), so the viewer's right is the other way round from the plain cross product)
              const right = [-n[1], n[0]], flip = (ta ? right[1] : right[0]) > 0;
              const art = engine.decoArt(kind, bx, len);
              if (art) {
                const a = ta ? [q[0][0], flip ? hi : lo] : [flip ? hi : lo, q[0][1]], b = ta ? [q[0][0], flip ? lo : hi] : [flip ? lo : hi, q[0][1]];
                const c4 = [[a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], [a[0], a[1], z0]];   // top left, top right, bottom right, bottom left
                addDecal('d:' + kind + ':' + len.toFixed(3) + ':' + z0.toFixed(3) + ':' + z1.toFixed(3) + (bx.sign ? ':' + JSON.stringify(bx.sign) : ''),
                  `<g transform="translate(0 ${(z1 * K).toFixed(3)}) scale(1 -1)">${art}</g>`, [0, 0, len * K, (z1 - z0) * K], c4, n, len, z1 - z0);
              }
            }
          });
        }
        if (!bx.sidesOnly) {
          const top = colours.tones(bx.mt || bx.m), tq = [[x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1]];
          const fd = floorTileOf(bx.tpm);
          if (fd) { tileDefs.set(fd.key, fd); poly(fd.key, tq, [0, 0, 1], top, p => [p[0] / fd.P[0], p[1] / fd.P[1]]); }
          else poly('', tq, [0, 0, 1], top);
          outline(tq, top.st);
          if (bx.tp) {                               // a top's own pattern: burners, a tub, a toilet seat, a rug's border…
            const art = engine.topArt(bx.tp, bx);
            if (art) addDecal('t:' + bx.tp + ':' + (x1 - x0).toFixed(3) + 'x' + (y1 - y0).toFixed(3) + ':' + (bx.tint || ''), art, [0, 0, (x1 - x0) * K, (y1 - y0) * K],
              [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], x1 - x0, y1 - y0);
          }
        }
        // the panels on one face
        function panels(sd, q, n, ta, lo, hi) {
          const LH = engine.LEVEL_H, base = LH * Math.floor((z0 + 0.5) / LH), zTop = Math.min(z1, base + 0.9);
          if (zTop <= z0 + 0.005) return;
          const at = (tt, z, off) => { const p = ta ? [q[0][0], tt, z] : [tt, q[0][1], z]; return [p[0] + n[0] * off, p[1] + n[1] * off, p[2]]; };
          const band = (za, zb, tones, off) => { za = Math.max(za, z0); zb = Math.min(zb, z1); if (zb > za + 0.003) poly('', [at(lo, za, off), at(hi, za, off), at(hi, zb, off), at(lo, zb, off)], n, tones); };
          band(z0, zTop, colours.tonesOf('pnl-fl', 'pnl-fr', 'pnl-fr'), 0.004);
          band(base, base + 0.1, colours.tonesOf('pnl-base'), 0.006);
          band(base + 0.86, base + 0.94, colours.tonesOf('pnl-rail'), 0.006);
          const lc = colours.read('pnl-line').stroke || [0.4, 0.3, 0.2, 1], fz0 = base + 0.2, fz1 = Math.min(base + 0.76, z1 - 0.01);
          if (fz1 > fz0 + 0.02) for (let k = Math.floor(lo / 0.5); k * 0.5 < hi; k++) {
            const a = Math.max(lo, k * 0.5 + 0.06), b = Math.min(hi, k * 0.5 + 0.44);
            if (b <= a + 0.01) continue;
            line(at(a, fz0, 0.007), at(b, fz0, 0.007), lc); line(at(a, fz1, 0.007), at(b, fz1, 0.007), lc);
            if (a > k * 0.5 + 0.059) line(at(a, fz0, 0.007), at(a, fz1, 0.007), lc);
            if (b < k * 0.5 + 0.441) line(at(b, fz0, 0.007), at(b, fz1, 0.007), lc);
          }
        }
      }

      // the meshes: one opaque and one see-through per bucket, each with only its own faces. The faces are put in
      // order (opaque, either, see-through), and the two meshes share the points, each drawing its part of them
      buckets.forEach((b, key) => {
        const nv = b.ID.length, nt = nv / 3, sort = [[], [], []], night = new Map(b.NM);
        for (let k = 0; k < nt; k++) {
          const i = k * 3, up = Math.abs(b.N[i * 3 + 1]) > 0.97, A = [];
          if (up) A.push(b.CT[i * 4 + 3]); else A.push(b.CL[i * 4 + 3], b.CR[i * 4 + 3]);
          if (night.has(i)) night.get(i).forEach(m => { const t = colours.tones(m); if (up) A.push(t.t[3]); else A.push(t.l[3], t.r[3]); });
          const clear = b.ST[i] === 1 || b.ST[i] === 2 ? A.length : A.filter(a => a < 0.99).length;
          sort[clear === A.length ? 2 : clear ? 1 : 0].push(k);
        }
        const [n0, n1, n2] = sort.map(s => s.length * 3);
        if (n1 || n2) {
          const order = sort[0].concat(sort[1], sort[2]), put = (src, w) => { const out = new Array(src.length); let o = 0; for (const k of order) for (let j = k * 3 * w, e = j + 3 * w; j < e; j++) out[o++] = src[j]; return out; };
          b.P = put(b.P, 3); b.N = put(b.N, 3); b.CL = put(b.CL, 4); b.CR = put(b.CR, 4); b.CT = put(b.CT, 4); b.ID = put(b.ID, 1); b.ST = put(b.ST, 1); b.UV = put(b.UV, 2);
          if (b.NM.length) { const at = new Int32Array(nt); order.forEach((k, i) => { at[k] = i; }); b.NM.forEach(e => { const k = Math.floor(e[0] / 3); e[0] = at[k] * 3 + e[0] % 3; }); }
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(b.P, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(b.N, 3));
        g.setAttribute('cL', new T.Float32BufferAttribute(b.CL, 4));
        g.setAttribute('cR', new T.Float32BufferAttribute(b.CR, 4));
        g.setAttribute('cT', new T.Float32BufferAttribute(b.CT, 4));
        g.setAttribute('pid', new T.Float32BufferAttribute(b.ID, 1));
        g.setAttribute('pst', new T.Float32BufferAttribute(b.ST, 1));
        g.setAttribute('tuv', new T.Float32BufferAttribute(b.UV, 2));
        g.computeBoundingSphere(); g.computeBoundingBox();
        const tex = key ? tileTexture(tileDefs.get(key)) : null;
        if (b.NM.length) glows.push({ g, at: b.NM.sort((p, q) => p[0] - q[0]) });
        const part = (from, count) => { const h = new T.BufferGeometry(); for (const a in g.attributes) h.setAttribute(a, g.attributes[a]); h.boundingSphere = g.boundingSphere; h.boundingBox = g.boundingBox; h.setDrawRange(from, count); return h; };
        if (n0 + n1) { const solid = new T.Mesh(part(0, n0 + n1), matFor(key, false, tex, n1 > 0)); meshes.push(solid); pickables.push(solid); }
        if (n1 + n2) { const glass = new T.Mesh(part(n0, n1 + n2), matFor(key, true, tex)); glass.renderOrder = 3; meshes.push(glass); pickables.push(glass); }
      });
      if (LP.length) meshes.push(lineMesh(LP, LC, LD));
      // the grid, as the SVG draws it: on the ground round the house, and on the storey being
      // built on (as renderIso: on the ground, not in a room, a fenced garden or a hole; upstairs,
      // not over a room of this storey or the one below, nor a garden or balcony)
      const gridAt = (z, L, colour) => {
        const covered = new Set(), rm = rmBy[L], below = rmBy[L - 1];
        for (let r = 0; r < S.ROWS; r++) for (let c = 0; c < S.COLS; c++) {
          const on = rm && (rm.inRoom(r, c) || rm.fenced.inRoom(r, c)) || (L > 0 && S.showSlabs !== false && below && below.inRoom(r, c));
          if (on) covered.add(r * S.COLS + c);
        }
        pieces.forEach(pc => {
          if (pc.kind !== 'slab' || pc.L !== L || L !== 0) return;
          pc.boxes.forEach(bx => {
            if (bx.z1 > z - 0.02) return;                  // (lower than the ground: a pool's water)
            for (let r = Math.max(0, Math.floor(bx.y0)); r < Math.min(S.ROWS, Math.ceil(bx.y1)); r++)
              for (let c = Math.max(0, Math.floor(bx.x0)); c < Math.min(S.COLS, Math.ceil(bx.x1)); c++)
                if (c + 0.5 > bx.x0 && c + 0.5 < bx.x1 && r + 0.5 > bx.y0 && r + 0.5 < bx.y1) covered.add(r * S.COLS + c);
          });
        });
        const open = (r, c) => r >= 0 && c >= 0 && r < S.ROWS && c < S.COLS && !covered.has(r * S.COLS + c);
        const GP = [], GC = [], GD = [], k = z + 0.003, cl = colour.c, ca = cl[3] == null ? 1 : cl[3], dd = colour.dash;
        const seg = (x0, y0, x1, y1) => { GP.push(x0, k, y0, x1, k, y1); GC.push(cl[0], cl[1], cl[2], ca, cl[0], cl[1], cl[2], ca); GD.push(dd[0], dd[1], dd[0], dd[1]); };
        for (let r = 0; r <= S.ROWS; r++) for (let c = 0; c < S.COLS; c++) if (open(r - 1, c) || open(r, c)) seg(c, r, c + 1, r);
        for (let c = 0; c <= S.COLS; c++) for (let r = 0; r < S.ROWS; r++) if (open(r, c - 1) || open(r, c)) seg(c, r, c, r + 1);
        if (L > 0) {                                     // the storey's outline (the SVG's .air-edge)
          const e = colours.read('air-edge'), ec = e.stroke || e.fill || cl, ea = ec[3] == null ? 1 : ec[3];
          [[0, 0, S.COLS, 0], [S.COLS, 0, S.COLS, S.ROWS], [S.COLS, S.ROWS, 0, S.ROWS], [0, S.ROWS, 0, 0]].forEach(([a, b, c, d]) => { GP.push(a, k, b, c, k, d); GC.push(ec[0], ec[1], ec[2], ea, ec[0], ec[1], ec[2], ea); GD.push(0, 0, 0, 0); });
        }
        if (GP.length) meshes.push(lineMesh(GP, GC, GD));
      };
      const lineCol = cls => { const r = colours.read(cls); return { c: r.stroke || r.fill || [0.76, 0.78, 0.75, 1], dash: dashOf(r) }; };
      gridAt(0, 0, lineCol('lot-line'));
      if (S.level > 0) gridAt(engine.baseZ(S.level), S.level, lineCol('air-line'));
      meshes.forEach(m => scene.add(m));
      buildDecals(decals);
      nightData();
      if (!view.fitted) fit();
      draw();
    }
    const tileDefs = new Map();
    const mats = new Map();                          // one material per bucket and pass, kept between builds
    function matFor(key, alpha, tex, cut) {
      const k = key + (alpha ? '|a' : cut ? '|x' : '|o');
      if (!mats.has(k)) mats.set(k, faceMat(alpha, tex, cut));
      return mats.get(k);
    }

    /* the windows and lanterns that change after dark (a box's nm: [day, night]): their colours put in again, nothing else */
    function lit(on) {
      glows.forEach(({ g, at }) => {
        const A = ['cL', 'cR', 'cT'].map(k => g.attributes[k]), lo = at[0][0] * 4, n = (at[at.length - 1][0] + 1) * 4 - lo;
        at.forEach(([i, nm]) => { const t = colours.tones(nm[on ? 1 : 0]); [t.l, t.r, t.t].forEach((c, k) => A[k].array.set(c, i * 4)); });
        A.forEach(a => { if (a.addUpdateRange) a.addUpdateRange(lo, n); a.needsUpdate = true; });
      });
      draw();
    }

    /* ── the decals: their pictures packed into one texture, then one mesh ── */
    let decalMesh = null, decalBuild = 0;
    function buildDecals(list) {
      const my = ++decalBuild;
      const entries = list.map(d => decalImage(d.key, d.art, d.vb, d.wpx, d.hpx));
      const finish = () => {
        if (my !== decalBuild) return;
        if (decalMesh) { scene.remove(decalMesh); decalMesh.geometry.dispose(); decalMesh = null; }
        // pack the pictures (shelves, 4 px apart); a bigger atlas when they don't fit
        const keys = [...new Set(list.map(d => d.key))].filter(k => decalImg.get(k).img && decalImg.get(k).img !== 'bad');
        if (!keys.length) return;
        let size = 1024, place;
        for (; size <= 4096; size *= 2) {
          place = new Map(); let x = 0, y = 0, rowH = 0, ok = true;
          for (const k of keys.slice().sort((a, b) => decalImg.get(b).hpx - decalImg.get(a).hpx)) {
            const e = decalImg.get(k), w = e.wpx + 4, h = e.hpx + 4;
            if (x + w > size) { x = 0; y += rowH; rowH = 0; }
            if (y + h > size) { ok = false; break; }
            place.set(k, [x + 2, y + 2]); x += w; rowH = Math.max(rowH, h);
          }
          if (ok) break;
        }
        const sig = size + ':' + keys.join(',');
        if (sig !== atlasKey || !atlas) {
          const cv = document.createElement('canvas'); cv.width = cv.height = size;
          const g = cv.getContext('2d');
          keys.forEach(k => { const e = decalImg.get(k), [px, py] = place.get(k); g.drawImage(e.img, px, py, e.wpx, e.hpx); });
          if (atlas) atlas.dispose();
          atlas = new T.CanvasTexture(cv); atlas.anisotropy = maxAniso; atlas.colorSpace = T.NoColorSpace || '';
          atlas.flipY = false; atlas.premultiplyAlpha = true; atlasKey = sig; atlas._place = place; atlas._size = size;
        }
        const P = [], N = [], UV = [], ST = [];
        list.forEach(d => {
          const pl = atlas._place.get(d.key); if (!pl) return;
          const e = decalImg.get(d.key), s = atlas._size, u0 = pl[0] / s, v0 = pl[1] / s, u1 = (pl[0] + e.wpx) / s, v1 = (pl[1] + e.hpx) / s;
          const c = d.corners, uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
          [0, 1, 2, 0, 2, 3].forEach(i => { P.push(c[i][0], c[i][2], c[i][1]); N.push(d.n[0], d.n[2], d.n[1]); UV.push(...uv[i]); ST.push(d.st); });
        });
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(UV, 2));
        g.setAttribute('pst', new T.Float32BufferAttribute(ST, 1));
        const mat = new T.ShaderMaterial({ vertexShader: DECAL_VERT, fragmentShader: DECAL_FRAG, side: T.DoubleSide, transparent: true, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: Object.assign({ map: { value: atlas } }, nightU) });
        mat._own = true;
        decalMesh = new T.Mesh(g, mat); decalMesh.renderOrder = 2;
        scene.add(decalMesh);
        draw();
      };
      const waiting = entries.filter(e => !e.img).map(e => e.p);
      finish();                                      // what is ready now
      if (waiting.length) Promise.all(waiting).then(finish);
    }

    // the whole lot and everything on it in the frame (as the SVG's viewBox does)
    function fit() {
      const bb = new T.Box3();
      pickables.forEach(m => { if (m.geometry.boundingBox) bb.union(m.geometry.boundingBox); });
      if (bb.isEmpty()) bb.set(new T.Vector3(0, 0, 0), new T.Vector3(S.COLS, 3, S.ROWS));
      view.fitted = true;
      view.target.set(S.COLS / 2, (bb.min.y + bb.max.y) / 2, S.ROWS / 2);
      placeCamera();
      camera.updateMatrixWorld();
      const inv = camera.matrixWorldInverse, v = new T.Vector3();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const X of [-0.35, S.COLS + 0.35]) for (const Y of [bb.min.y, bb.max.y]) for (const Z of [-0.35, S.ROWS + 0.35]) {
        v.set(X, Y, Z).applyMatrix4(inv); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      }
      const pad = 14;
      view.zoom = Math.min((view.w - 2 * pad) / ((x1 - x0) * PPM), (view.h - 2 * pad) / ((y1 - y0) * PPM));
      view.target.add(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar((x0 + x1) / 2))
                 .add(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar((y0 + y1) / 2));
      draw();
    }

    /* ── camera ──
       Two ways to look:
         'svg'   locked to an SVG view (the builder's #isoSvg): the same projection as the
                 engine's P(), its viewBox and the house's quarter turn (state.rot), so the
                 SVG on top (hover line, handles, people) and all its hit testing line up
                 exactly with the 3D picture underneath;
         'free'  turned, tilted, zoomed and moved freely (look around). */
    const svgCam = new T.Camera();
    svgCam.matrixAutoUpdate = false;
    // a parallel projection, as an orthographic camera is: lit materials (the people) take a constant view
    // direction, and top / bottom / zoom say how many metres a pixel is (for outlines a fixed number of pixels wide)
    svgCam.isOrthographicCamera = true; svgCam.zoom = 1;
    let mode = 'free', linked = null;
    function svgMatrix() {
      const vb = linked && linked.viewBox && linked.viewBox.baseVal;
      if (!vb || !vb.width || !vb.height) return false;
      const W = view.w, H = view.h, s = Math.min(W / vb.width, H / vb.height);
      const cx = vb.x + vb.width / 2, cy = vb.y + vb.height / 2, hw = W / (2 * s), hh = H / (2 * s);
      const C = S.COLS, R = S.ROWS, rot = ((S.rot % 4) + 4) % 4;
      // the engine's rotPt(): a and b as ax·x + az·y + ac
      const [ax, az, ac, bx, bz, bc] = [[1, 0, 0, 0, 1, 0], [0, -1, R, 1, 0, 0], [-1, 0, C, 0, -1, R], [0, 1, 0, -1, 0, C]][rot];
      const HW = engine.HW, HH = engine.HH, ZS = engine.ZS, Kd = Math.cos(Math.PI / 6) / Math.SQRT2, D = 400;
      const m = new T.Matrix4().set(
        HW * (ax - bx) / hw, 0, HW * (az - bz) / hw, (HW * (ac - bc) - cx) / hw,
        -HH * (ax + bx) / hh, ZS / hh, -HH * (az + bz) / hh, -(HH * (ac + bc) - cy) / hh,
        -Kd * (ax + bx) / D, -0.5 / D, -Kd * (az + bz) / D, -Kd * (ac + bc) / D,
        0, 0, 0, 1);
      svgCam.projectionMatrix.copy(m);
      svgCam.projectionMatrixInverse.copy(m).invert();
      faceU.aDir.value.set(ax, 0, az).normalize(); faceU.bDir.value.set(bx, 0, bz).normalize();
      linked._scale = s;
      const mpp = 1 / (s * ZS);                        // metres per screen pixel, up the screen
      svgCam.top = H / 2 * mpp; svgCam.bottom = -svgCam.top; svgCam.right = W / 2 * mpp; svgCam.left = -svgCam.right;
      return true;
    }
    function placeCamera() {
      const az = (45 - view.turn * 90) * Math.PI / 180, el = view.tilt * Math.PI / 180;
      const dir = new T.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
      camera.position.copy(view.target).addScaledVector(dir, 100);
      camera.up.set(0, 1, 0);
      camera.lookAt(view.target);
      const k = PPM * view.zoom, hw = view.w / 2 / k, hh = view.h / 2 / k;
      camera.left = -hw; camera.right = hw; camera.top = hh; camera.bottom = -hh;
      camera.updateProjectionMatrix();
      // the a and b axes of faceTone(), turned with the camera
      const aa = az - Math.PI / 4, bb = az + Math.PI / 4;
      faceU.aDir.value.set(Math.cos(aa), 0, Math.sin(aa)); faceU.bDir.value.set(Math.cos(bb), 0, Math.sin(bb));
    }
    function resize() {
      const r = host.getBoundingClientRect();
      view.w = Math.max(1, r.width); view.h = Math.max(1, r.height);
      renderer.setSize(view.w, view.h, false);
      draw();
    }
    let raf = 0, paused = false;
    const hooks = [];                                // things drawn with the house (the people): told the camera each frame
    function draw() {
      if (raf || paused) return;
      raf = requestAnimationFrame(() => {
        raf = 0; if (paused) return;
        if (Math.abs(view.turnTo - view.turn) > 1e-3) { view.turn += (view.turnTo - view.turn) * 0.18; draw(); }
        else view.turn = view.turnTo;
        const pr = renderer.getPixelRatio();
        if (mode === 'svg' && svgMatrix()) { haloMat.uniforms.pxm.value = linked._scale * PPM * pr; hooks.forEach(h => h(svgCam)); renderer.render(scene, svgCam); return; }
        haloMat.uniforms.pxm.value = view.zoom * PPM * pr;
        placeCamera();
        camera.updateMatrixWorld();
        hooks.forEach(h => h(camera));
        renderer.render(scene, camera);
      });
    }
    const ro = new ResizeObserver(() => { resize(); if (view.fitted && !view.moved && mode === 'free') fit(); }); ro.observe(host);
    resize();

    /* ── picking ── */
    const ray = new T.Raycaster(), ndc = new T.Vector2();
    function setRay() {
      if (mode === 'svg' && svgMatrix()) {
        const a = new T.Vector3(ndc.x, ndc.y, -1).applyMatrix4(svgCam.projectionMatrixInverse), b = new T.Vector3(ndc.x, ndc.y, 1).applyMatrix4(svgCam.projectionMatrixInverse);
        ray.set(a, b.sub(a).normalize());
      } else { placeCamera(); camera.updateMatrixWorld(); ray.setFromCamera(ndc, camera); }
    }
    function pick(x, y) {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      setRay();
      const hit = ray.intersectObjects(pickables, false)[0];
      if (!hit) return null;
      const id = hit.object.geometry.getAttribute('pid').getX(hit.face.a);
      return { piece: pieces[id], id, point: { x: hit.point.x, y: hit.point.z, z: hit.point.y } };
    }

    // the sky: night 0–1 (the SVG overlay's opacity), dusk 0–1; the background takes them too
    function sky(o) {
      const n = Math.max(0, Math.min(1, +o.night || 0)), d = Math.max(0, Math.min(1, +o.dusk || 0));
      nightU.uNight.value = n; nightU.uDusk.value = d;
      const A = 1 - (1 - n) * (1 - d);
      if (A < 0.002) renderer.setClearColor(0x000000, 0);
      else {
        const nc = nightU.nightCol.value, dc = nightU.duskCol.value, w1 = n * (1 - d) / A, w2 = d / A;
        renderer.setClearColor(new T.Color(nc.x * w1 + dc.x * w2, nc.y * w1 + dc.y * w2, nc.z * w1 + dc.z * w2), A);
      }
      draw();
    }

    build();
    return {
      build, pick, draw, camera, renderer, fit, sky, lit, scene, THREE: T,
      pause(on) { paused = !!on; if (!paused) draw(); },
      // fn(camera) is called just before each frame is drawn (and can ask for another with draw()); → a function that stops it
      onRender(fn) { hooks.push(fn); draw(); return () => { const i = hooks.indexOf(fn); if (i >= 0) hooks.splice(i, 1); }; },
      get skyNow() { return { night: nightU.uNight.value, dusk: nightU.uDusk.value }; }, get lights() { return view3dLights; }, get halos() { return halos; },
      get pieces() { return pieces; },
      turn(q) { view.turnTo = q; draw(); },
      turnBy(d) { view.turnTo = Math.round(view.turnTo) + d; draw(); },
      tilt(deg) { view.tilt = Math.max(10, Math.min(89, deg)); draw(); },
      get tiltDeg() { return view.tilt; },
      zoom(k) { view.zoom = Math.max(0.1, Math.min(8, k)); view.moved = true; draw(); },
      get zoomK() { return view.zoom; },
      pan(dx, dy) {                                     // screen pixels
        const k = PPM * view.zoom, right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
        view.target.addScaledVector(right, -dx / k).addScaledVector(up, dy / k); view.moved = true; draw();
      },
      highlight(id) { faceU.hover.value = id == null ? -1 : id; draw(); },
      theme() {
        colours.reset(); painter.reset();
        tileTex.forEach(t => t.dispose()); tileTex.clear(); decalImg.clear(); atlasKey = '';
        mats.forEach(m => m.dispose()); mats.clear();
        build();
      },
      refit() { view.moved = false; if (mode === 'free') fit(); },
      // lock to an SVG view (null: free); the picture follows its viewBox and the house's turn
      link(svg) { linked = svg || null; mode = linked ? 'svg' : 'free'; view.fitted = true; draw(); },
      // look around: leave the SVG view from exactly where it is, then turn / tilt / zoom freely
      lookAround(on) {
        if (on && mode === 'svg' && svgMatrix()) {
          const c = new T.Vector3(0, 0, 0).applyMatrix4(svgCam.projectionMatrixInverse);
          view.target.copy(c); view.turn = view.turnTo = S.rot; view.tilt = 30; view.zoom = linked._scale; view.moved = true;
          mode = 'free';
        } else if (!on && linked) mode = 'svg';
        draw();
      },
      get mode() { return mode; },
      get turnNow() { return view.turnTo; },
      // the point of a floor's plane (height z, metres) under a screen point: { x, y } in the world, or null
      planeAt(clientX, clientY, z) {
        const r = renderer.domElement.getBoundingClientRect();
        ndc.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
        setRay();
        const t = (z - ray.ray.origin.y) / ray.ray.direction.y;
        if (!isFinite(t)) return null;
        const p = ray.ray.at(t, new T.Vector3());
        return { x: p.x, y: p.z };
      },
      dispose() { ro.disconnect(); renderer.dispose(); colours.dispose(); renderer.domElement.remove(); }
    };
  }

  global.HouseThree = { create };
})(window);
