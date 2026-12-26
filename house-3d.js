/* ══════════════════════════════════════════════════════════════════════════
   house-3d.js — 3D models drawn as SVG, for "parts of a thing" lessons.

     House3D.viewer({ container, models:['microwave', …], start:'microwave' })
         A 3D viewer: drag to turn it round (orbit), right-drag / Shift-drag / two
         fingers to move it (pan), wheel / pinch / ＋ − to zoom, ⟲ to reset.
         Point at a part (mouse) or tap it (touch): a leader line comes out of the part
         to a label with its name and what you can do with it:
             lid
             You can:
              ▶ open    ▶ close
         Pressing an action plays it on the model (the lid opens, the knob turns…).
         A row of model buttons above the view (with a small picture of each), and a
         row of the model's parts below it (tap one to show its label).

     <span class="h3d-mini" data-model="toaster" data-part="lever"></span>
     <span class="h3d-mini" data-model="toaster" data-part="lever" data-act="push down"></span>
         A small picture of a model, zoomed on one part and outlined in the accent
         colour. With data-act it plays that action again and again. Any .h3d-mini
         put on the page — now or later (a matching game re-dealing its cards) — is
         drawn by itself. data-height sets its height in px (default 104).
         data-mark="off" draws the part without the outline.

     House3D.define(id, model)   add a model (see the models at the end of this file)
     House3D.models               the models

   A model is boxes, cylinders (and cones) and cords, each with a colour, flat-shaded
   and sorted back to front. Parts have a name and the actions you can do with them;
   an action plays a motion (a group of shapes turns round a pivot or moves) or a
   finger effect (tap, swipe). Light/dark: the model colours stay, the view's
   background, label, outline and leader line come from the house tokens.
   Load after house.js (it uses HouseSpeak when there is one: tap a label's name).
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  /* ── styles ─────────────────────────────────────────────────────────────── */
  var STYLE_ID = 'house-3d-css';
  var CSS = ''
    + '.h3d-viewer{ border:.5px solid var(--color-border-tertiary,#ebebee); border-radius:var(--border-radius-lg,12px); background:var(--surface-2,#fff); overflow:hidden; margin-bottom:14px; }'
    + '.h3d-picker{ display:flex; flex-wrap:wrap; gap:6px; padding:10px 10px 0; }'
    + '.h3d-pick{ display:inline-flex; align-items:center; gap:6px; font-family:inherit; font-size:.8667rem; font-weight:500; padding:3px 12px 3px 4px; border-radius:999px; border:1px solid var(--border,#ebebee); background:var(--surface-1,#f7f7f8); color:var(--text-primary,#1a1a1a); cursor:pointer; }'
    + '.h3d-pick[aria-pressed="true"]{ border-color:var(--text-accent,#185fa5); background:var(--color-background-info,#e6f1fb); color:var(--color-text-info,#0c447c); font-weight:600; }'
    + '.h3d-pick .h3d-thumb{ width:34px; height:28px; display:block; }'
    + '.h3d-stage{ position:relative; height:clamp(300px, 62vw, 430px); margin:8px 10px 0; border-radius:var(--border-radius-md,8px); background:var(--surface-1,#f7f7f8); overflow:hidden; }'
    + '.h3d-stage > svg{ position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none; cursor:grab; user-select:none; -webkit-user-select:none; }'
    + '.h3d-stage > svg:focus-visible{ outline:2px solid var(--text-accent,#185fa5); outline-offset:-2px; }'
    + '.h3d-stage.h3d-dragging > svg{ cursor:grabbing; }'
    + '.h3d-stage.h3d-on-part > svg{ cursor:pointer; }'
    + '.h3d-label{ position:absolute; z-index:2; min-width:7.5rem; max-width:12rem; background:var(--surface-2,#fff); border:1.5px solid var(--text-accent,#185fa5); border-radius:var(--border-radius-md,8px); padding:7px 11px 8px; box-shadow:0 4px 14px rgba(0,0,0,.14); font-size:.8667rem; line-height:1.45; color:var(--text-primary,#1a1a1a); }'
    + '.h3d-label[hidden]{ display:none; }'
    + '.h3d-name{ font-weight:700; font-size:1rem; color:var(--text-accent,#185fa5); cursor:pointer; }'
    + '.h3d-can{ color:var(--text-secondary,#5b5b60); font-size:.8rem; margin-top:1px; }'
    + '.h3d-label ul{ list-style:none; margin:2px 0 0; padding:0; display:flex; flex-direction:column; gap:3px; }'
    + '.h3d-act{ font-family:inherit; font-size:.8667rem; font-weight:500; padding:2px 10px 2px 7px; border-radius:999px; border:1px solid var(--border,#ebebee); background:var(--surface-1,#f7f7f8); color:var(--text-primary,#1a1a1a); cursor:pointer; text-align:left; }'
    + '.h3d-act:hover{ background:var(--color-background-info,#e6f1fb); border-color:var(--text-accent,#185fa5); }'
    + '.h3d-act.h3d-still{ cursor:default; background:none; border-color:transparent; padding-left:0; }'
    + '.h3d-act.h3d-still:hover{ background:none; border-color:transparent; }'
    + '.h3d-act:disabled{ opacity:.42; cursor:default; }'
    + '.h3d-act:disabled:hover{ background:var(--surface-1,#f7f7f8); border-color:var(--border,#ebebee); }'
    + '.h3d-close{ position:absolute; top:2px; right:4px; font-size:.8rem; padding:0 5px; border:none; background:none; color:var(--text-muted,#8b8b90); cursor:pointer; }'
    /* full screen: the stage fills the screen, the device buttons are a toolbar along the top, the parts a row at the bottom */
    + '.h3d-viewer.h3d-full{ position:fixed; inset:0; z-index:2000; margin:0; border-radius:0; border:none; display:flex; flex-direction:column; width:100vw; height:100vh; height:100dvh; }'
    + '.h3d-viewer.h3d-full:fullscreen{ width:100%; height:100%; }'
    + '.h3d-full .h3d-picker{ flex-wrap:nowrap; overflow-x:auto; overflow-y:hidden; gap:4px; padding:6px 8px; border-bottom:.5px solid var(--color-border-tertiary,#ebebee); scrollbar-width:thin; flex:0 0 auto; }'
    + '.h3d-full .h3d-pick{ flex:0 0 auto; padding:2px 10px 2px 3px; font-size:.8rem; white-space:nowrap; }'
    + '.h3d-full .h3d-pick .h3d-thumb{ width:28px; height:24px; overflow:hidden; }'
    + '.h3d-full .h3d-pick .h3d-thumb > canvas{ width:28px !important; height:24px !important; }'
    + '.h3d-full .h3d-stage{ flex:1 1 auto; height:auto; min-height:0; margin:0; border-radius:0; }'
    + '.h3d-full .h3d-parts{ flex:0 0 auto; flex-wrap:nowrap; overflow-x:auto; padding:6px 8px; border-top:.5px solid var(--color-border-tertiary,#ebebee); }'
    + '.h3d-full .h3d-part{ flex:0 0 auto; white-space:nowrap; }'
    + 'html.h3d-noscroll, html.h3d-noscroll body{ overflow:hidden; }'
    + '.h3d-tools{ position:absolute; right:8px; bottom:8px; z-index:3; display:flex; gap:5px; }'
    + '.h3d-tools button{ width:34px; height:34px; padding:0; border-radius:50%; font-size:1rem; line-height:1; border:1px solid var(--border,#ebebee); background:var(--surface-2,#fff); color:var(--text-primary,#1a1a1a); cursor:pointer; box-shadow:0 1px 4px rgba(0,0,0,.1); }'
    + '.h3d-hint{ position:absolute; left:10px; bottom:10px; z-index:1; right:130px; font-size:.7333rem; color:var(--text-muted,#8b8b90); pointer-events:none; line-height:1.35; }'
    + '.h3d-parts{ display:flex; flex-wrap:wrap; align-items:center; gap:6px; padding:10px; }'
    + '.h3d-parts-label{ font-size:.7333rem; font-weight:500; letter-spacing:.05em; text-transform:uppercase; color:var(--text-muted,#8b8b90); margin-right:2px; }'
    + '.h3d-part{ font-family:inherit; font-size:.8667rem; font-weight:500; padding:4px 12px; border-radius:999px; border:1.5px solid var(--color-border-secondary,#e3e3e6); background:var(--surface-2,#fff); color:var(--text-primary,#1a1a1a); cursor:pointer; }'
    + '.h3d-part[aria-pressed="true"]{ border-color:var(--text-accent,#185fa5); background:var(--color-background-info,#e6f1fb); color:var(--color-text-info,#0c447c); }'
    + '.h3d-mini{ display:block; width:100%; min-width:96px; height:var(--h3d-h,104px); border-radius:var(--border-radius-md,8px); background:var(--surface-1,#f7f7f8); overflow:hidden; }'
    + '.h3d-mini > svg{ display:block; width:100%; height:100%; }'
    /* the canvas renderer: the picture under the SVG that takes the pointer (and draws the leader line) */
    + '.h3d-stage > canvas.h3d-cv{ position:absolute; inset:0; width:100%; height:100%; display:block; pointer-events:none; }'
    + '.h3d-stage > svg{ background:transparent; }'
    + '.h3d-mini{ position:relative; }'
    + '.h3d-mini > canvas.h3d-mini-cv{ display:block; width:100%; height:100%; }'
    + '.h3d-thumb > canvas{ display:block; }'
    + '@keyframes h3dHueBG{ 0%{ background-color:#ff2a2a } 16.7%{ background-color:#ffd000 } 33.3%{ background-color:#22d64a } 50%{ background-color:#00d2ff } 66.7%{ background-color:#2a5bff } 83.3%{ background-color:#d22aff } 100%{ background-color:#ff2a2a } }'
    + '.h3d-markov{ position:absolute; inset:0; pointer-events:none; -webkit-mask-size:100% 100%; mask-size:100% 100%; -webkit-mask-repeat:no-repeat; mask-repeat:no-repeat;'
    +   ' animation:h3dHueBG 2.4s linear infinite; animation-delay:var(--h3d-t,0s); }'
    + '.h3d-markov[hidden]{ display:none; }'
    + '@media (prefers-reduced-motion: reduce){ .h3d-markov{ animation:none; background-color:#ff2a8a; } }'
    /* the part in a small picture (the matching games): a thick outline going round the colours of the rainbow */
    + '@keyframes h3dHue{ 0%{ stroke:#ff2a2a } 16.7%{ stroke:#ffd000 } 33.3%{ stroke:#22d64a } 50%{ stroke:#00d2ff } 66.7%{ stroke:#2a5bff } 83.3%{ stroke:#d22aff } 100%{ stroke:#ff2a2a } }'
    + '@keyframes h3dHueF{ 0%{ fill:#ff2a2a } 16.7%{ fill:#ffd000 } 33.3%{ fill:#22d64a } 50%{ fill:#00d2ff } 66.7%{ fill:#2a5bff } 83.3%{ fill:#d22aff } 100%{ fill:#ff2a2a } }'
    + '.h3d-mark{ animation:h3dHue 2.4s linear infinite; animation-delay:var(--h3d-t,0s); }'
    /* …and its faces tinted in the same colour (a see-through layer over them: the shading still shows) */
    + '.h3d-markfill{ fill-opacity:.5; stroke:none; pointer-events:none; animation:h3dHueF 2.4s linear infinite; animation-delay:var(--h3d-t,0s); }'
    + '@media (prefers-reduced-motion: reduce){ .h3d-mark{ animation:none; stroke:#ff2a8a; } .h3d-markfill{ animation:none; fill:#ff2a8a; } }'
    + '.h3d-leader{ fill:none; stroke:var(--text-accent,#185fa5); stroke-width:1.5; }'
    + '.h3d-dot{ fill:var(--text-accent,#185fa5); stroke:var(--surface-2,#fff); stroke-width:1.5; }'
    + '.h3d-finger{ fill:rgba(255,255,255,.75); stroke:var(--text-accent,#185fa5); stroke-width:2; }'
    + '.h3d-ring{ fill:none; stroke:var(--text-accent,#185fa5); stroke-width:2; }'
    + '.h3d-beep{ fill:none; stroke:#e8453c; stroke-width:2; stroke-linecap:round; pointer-events:none; }'
    /* a problem, under the picture: "The lamp keeps flickering." */
    + '.h3d-caption{ display:flex; align-items:center; gap:.45em; margin:8px 10px 0; padding:7px 12px; border-radius:var(--border-radius-md,8px); background:var(--bg-q,#fdf1da); color:var(--text-q,#8a5a10); font-size:.9333rem; font-weight:600; }'
    + '.h3d-caption[hidden]{ display:none; }'
    + '.h3d-missing{ color:var(--bad,#b0392f); font-size:.8rem; font-weight:600; margin-top:1px; }'
    + '.h3d-trail{ fill:none; stroke:var(--text-accent,#185fa5); stroke-width:3; stroke-linecap:round; opacity:.45; }';

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  /* ── vectors ────────────────────────────────────────────────────────────── */
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function mean(ps) { var c = [0, 0, 0]; ps.forEach(function (p) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }); return mul(c, 1 / ps.length); }
  var AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  /* turn p round an axis through a pivot (Rodrigues) */
  function rotate(p, axis, deg, pivot) {
    if (!deg) return p;
    var k = AX[axis] || norm(axis), t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    var v = sub(p, pivot || [0, 0, 0]);
    var r = add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
    return add(r, pivot || [0, 0, 0]);
  }

  /* ── colours ────────────────────────────────────────────────────────────── */
  function rgb(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) { m = /rgba?\(([^)]+)\)/.exec(String(hex)); if (m) return m[1].split(',').slice(0, 3).map(Number); return [24, 95, 165]; }
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function css(c) { return 'rgb(' + Math.round(Math.max(0, Math.min(255, c[0]))) + ',' + Math.round(Math.max(0, Math.min(255, c[1]))) + ',' + Math.round(Math.max(0, Math.min(255, c[2]))) + ')'; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function accent() {
    try { return rgb(getComputedStyle(document.documentElement).getPropertyValue('--text-accent') || '#185fa5'); } catch (e) { return [24, 95, 165]; }
  }

  /* ── shapes → faces ─────────────────────────────────────────────────────── */
  /* every face is turned to face outward from its shape's middle, so faces that
     look away from the camera can be skipped */
  function orient(pts, ref) {
    var n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
    return dot(n, sub(mean(pts), ref)) < 0 ? pts.slice().reverse() : pts;
  }
  /* skip: faces left out ('front' +z, 'back', 'top', 'bottom', 'right' +x, 'left');
     inside: the faces look in, not out (the walls of a hollow: an oven, a well) */
  var SIDES = ['front', 'back', 'top', 'bottom', 'right', 'left'];
  function boxFaces(e, skip, inside) {
    var x0 = e[0], x1 = e[1], y0 = e[2], y1 = e[3], z0 = e[4], z1 = e[5], c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    return [
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]],
      [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
      [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]
    ].map(function (f) { f = orient(f, c); return inside ? f.slice().reverse() : f; })
      .filter(function (f, i) { return !skip || skip.indexOf(SIDES[i]) < 0; });
  }
  /* open: 'top' (the + end) / 'bottom' / 'both' leaves that end open; inside: the faces look in */
  function cylFaces(c, axis, r, len, r2, seg, open, inside, flat) {
    seg = seg || 20; r2 = r2 == null ? r : r2;
    var map = { x: function (a, b, h) { return [c[0] + h, c[1] + a, c[2] + b]; }, y: function (a, b, h) { return [c[0] + a, c[1] + h, c[2] + b]; }, z: function (a, b, h) { return [c[0] + a, c[1] + b, c[2] + h]; } }[axis];
    var lo = [], hi = [], faces = [];
    for (var i = 0; i < seg; i++) {
      var t = i / seg * Math.PI * 2, ca = Math.cos(t), sa = Math.sin(t);
      lo.push(map(r * ca, r * sa, -len / 2)); hi.push(map(r2 * ca, r2 * sa, len / 2));
    }
    if (!flat) for (i = 0; i < seg; i++) { var j = (i + 1) % seg; faces.push(orient([lo[i], lo[j], hi[j], hi[i]], c)); }
    if (open !== 'bottom' && open !== 'both') faces.push(orient(lo, c));
    if (open !== 'top' && open !== 'both') faces.push(orient(hi, c));
    return inside ? faces.map(function (f) { return f.slice().reverse(); }) : faces;
  }
  function tubeFaces(pts, r) {
    var faces = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1], d = norm(sub(b, a));
      var up = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      var u = mul(norm(cross(d, up)), r), w = mul(norm(cross(d, u)), r), m = mul(add(a, b), 0.5);
      var q = [add(u, w), sub(u, w), mul(add(u, w), -1), sub(w, u)];
      for (var k = 0; k < 4; k++) {
        var k2 = (k + 1) % 4;
        faces.push(orient([add(a, q[k]), add(b, q[k]), add(b, q[k2]), add(a, q[k2])], m));
      }
    }
    return faces;
  }

  /* a model, made ready to draw: its faces, groups and motions */
  /* the outline of a shape: edges with one face, or between faces at an angle (not the seams round a cylinder) */
  function featureEdges(fs) {
    var map = {}, out = [], key = function (p) { return p.map(function (v) { return Math.round(v * 100); }).join(','); };
    fs.forEach(function (f) {
      var n = norm(cross(sub(f[1], f[0]), sub(f[2], f[0])));
      for (var i = 0; i < f.length; i++) {
        var a = f[i], b = f[(i + 1) % f.length], ka = key(a), kb = key(b), k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
        (map[k] = map[k] || { a: a, b: b, n: [] }).n.push(n);
      }
    });
    Object.keys(map).forEach(function (k) {
      var e = map[k];
      if (e.n.length === 1 || e.n.some(function (n) { return dot(n, e.n[0]) < Math.cos(25 * Math.PI / 180); })) out.push([e.a, e.b]);
    });
    return out;
  }
  function compile(model) {
    if (model._faces) return model;
    var faces = [], ghosts = [];
    /* the model's size first: small things on a surface (knobs, buttons, screens…) are sorted a little
       in front of the big faces they sit on, so a big face never hides them */
    var ext = function (s) {
      if (s.t === 'box') return Math.max(s.e[1] - s.e[0], s.e[3] - s.e[2], s.e[5] - s.e[4]);
      if (s.t === 'top') return Math.max(s.e[1] - s.e[0], s.e[4] - s.e[3]);
      if (s.t === 'cyl') return Math.max(2 * s.r, s.len);
      if (s.t === 'faces') { var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; s.faces.forEach(function (f) { f.forEach(function (q) { for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q[i]); hi[i] = Math.max(hi[i], q[i]); } }); }); return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); }
      return 1e9;
    };
    var big = Math.max.apply(null, model.shapes.map(function (s) { return s.t === 'tube' ? 0 : ext(s); }));
    model.shapes.forEach(function (s, si) {
      var fs = s.t === 'box' ? boxFaces(s.e, s.skip, s.inside) : s.t === 'cyl' ? cylFaces(s.c, s.ax, s.r, s.len, s.r2, s.seg, s.open, s.inside, s.flat)
        : s.t === 'top' ? [[[s.e[0], s.e[2], s.e[3]], [s.e[0], s.e[2], s.e[4]], [s.e[1], s.e[2], s.e[4]], [s.e[1], s.e[2], s.e[3]]]].map(function (f) { return orient(f, [0, -1e6, 0]); })
        : s.t === 'faces' ? s.faces : s.t === 'tube' ? null : [];
      if (s.t === 'tube') { faces.push({ tube: s, shape: si }); return; }
      if (s.ghost) {
        var gE = featureEdges(fs);
        /* a round thing has no edges along its side: a few lines down it show its shape (a lampshade, a knob) */
        if (s.t === 'cyl' && !s.flat) {
          var sg = s.seg || 20, r2 = s.r2 == null ? s.r : s.r2, cmap = { x: function (a, b, h) { return [s.c[0] + h, s.c[1] + a, s.c[2] + b]; }, y: function (a, b, h) { return [s.c[0] + a, s.c[1] + h, s.c[2] + b]; }, z: function (a, b, h) { return [s.c[0] + a, s.c[1] + b, s.c[2] + h]; } }[s.ax];
          for (var gi = 0; gi < 8; gi++) { var gt = gi / 8 * Math.PI * 2; gE.push([cmap(s.r * Math.cos(gt), s.r * Math.sin(gt), -s.len / 2), cmap(r2 * Math.cos(gt), r2 * Math.sin(gt), s.len / 2)]); }
        }
        gE.forEach(function (e) { ghosts.push({ a: e[0], b: e[1], group: s.group || s.part || null, part: s.part || null }); });
      }
      fs.forEach(function (f) { faces.push({ ghost: !!s.ghost, pts: f, col: rgb(s.col), part: s.part || null, group: s.group || s.part || null, id: s.id || null, on: s.on || null, layer: s.layer || 1, bias: (s.bias || 0) + (ext(s) < big * 0.3 ? 2.5 : 0), clipY: s.clipY, clipZ: s.clipZ, seamless: s.seamless, alpha: s.alpha, key: s.key, shape: si, colFn: s.colFn, alphaFn: s.alphaFn }); });
    });
    model._faces = faces;
    model._ghosts = ghosts;
    /* bounds: the middle and the size the camera fits */
    var all = [];
    faces.forEach(function (f) { (f.pts || f.tube.pts).forEach(function (p) { all.push(p); }); });
    var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    all.forEach(function (p) { for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } });
    model._center = mul(add(lo, hi), 0.5);
    /* the machine itself, without its power cord, plug and socket: what the camera looks at */
    var POWER = { cord: 1, plug: 1, socket: 1, charger: 1, connector: 1 }, clo = [1e9, 1e9, 1e9], chi = [-1e9, -1e9, -1e9];
    faces.forEach(function (f) { if (f.tube || POWER[f.part]) return; f.pts.forEach(function (p) { for (var i = 0; i < 3; i++) { clo[i] = Math.min(clo[i], p[i]); chi[i] = Math.max(chi[i], p[i]); } }); });
    if (clo[0] < 1e9) model._center = mul(add(clo, chi), 0.5);
    model._radius = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 0.66;
    /* where each part is, for the leader line and the zoomed pictures */
    model._partAt = {};
    Object.keys(model.parts).forEach(function (id) {
      var ps = [];
      faces.forEach(function (f) { if (f.part === id) ps = ps.concat(f.pts); else if (f.tube && f.tube.part === id) ps = ps.concat(f.tube.pts); });
      model._partAt[id] = model.parts[id].at || (ps.length ? mean(ps) : model._center);
    });
    return model;
  }

  /* ── a scene: one model, its motions now, and a camera ───────────────────── */
  function Scene(model) {
    this.m = compile(model);
    this.val = {};          // motion → value now (0 … 1, or more for a knob that keeps turning)
    this.anim = {};         // motion → { from, to, t0, dur, next }
    this.fx = [];           // finger effects playing
    Object.keys(this.m.motions || {}).forEach(function (k) { this.val[k] = this.m.motions[k].start || 0; }, this);
    this.state = { ch: 0, src: 0 };                                                // the TV's channel and source (0 = TV, 1 = video 1…)
    this.now = performance.now();
    this.dtext = (this.m.displays || []).map(function (d) { return d.text; });    // what each 7-segment display says
    this.sp = (this.m.spins || []).map(function () { return { a: 0, r: 0 }; });   // things that keep turning: angle, speed
    this.lv = (this.m.lights || []).map(function () { return 0; });               // how bright each light is now (0 … 1)
    this.dv = (this.m.displays || []).map(function () { return 0; });
    this.tm = (this.m.timers || []).map(function () { return null; });
    this.puffs = [];                                                                // steam puffs in the air: { s, p, t0, seed }
    this.pnext = (this.m.steam || []).map(function () { return 0; });
    this.queue = [];                                                                // steps waiting to be played: { t, act }            // when each timer started (-1: it has fired)
    this.last = null;
    this.settle();
  }
  /* lights and displays straight to what they should be now (no fading) */
  Scene.prototype.settle = function () {
    var self = this;
    (this.m.lights || []).forEach(function (l, i) { self.lv[i] = l.when(self) ? 1 : 0; });
    (this.m.displays || []).forEach(function (d, i) { self.dv[i] = d.when(self) ? 1 : 0; });
  };
  Scene.prototype.on = function (k) { return (this.val[k] || 0) > 0.5; };
  /* plugged in: the plug all the way in (a model with no plug has batteries) */
  Scene.prototype.plugged = function () { return !this.m.dead && (!this.m.motions.plug || this.val.plug > 0.97); };   /* dead: a problem — it won't turn on */
  Scene.prototype.ops = function (g) {
    /* the moves on group g (in motion order), then its parent's */
    var out = [], m = this.m, self = this;
    Object.keys(m.motions || {}).forEach(function (k) {
      var v = self.val[k];
      (m.motions[k].do || []).forEach(function (op) {
        if (op.g !== g || !v) return;
        if (op.rot) out.push({ rot: op.rot, deg: op.rot.deg * v });
        if (op.move) out.push({ move: mul(op.move, Math.min(v, 1)) });
      });
    });
    (m.spins || []).forEach(function (sp, i) {
      if (sp.g !== g) return;
      var st = self.sp[i];
      if (sp.wobble) { if (st.r > 0.001) out.push({ move: mul(sp.wobble, Math.sin(st.a * Math.PI / 180) * st.r) }); }
      else if (sp.swing) { var sw = sp.swing * Math.sin(st.a * Math.PI / 180); if (sw) out.push({ rot: { ax: sp.ax, pivot: sp.pivot }, deg: sw }); }
      else if (st.a) out.push({ rot: { ax: sp.ax, pivot: sp.pivot }, deg: st.a });
    });
    /* a group that works out its own moves (a mixer attachment between the head and the table) */
    if (m.groups && m.groups[g] && m.groups[g].ops) return out.concat(m.groups[g].ops(this));
    var par = m.groups && m.groups[g] && m.groups[g].parent;
    return par ? out.concat(this.ops(par)) : out;
  };
  Scene.prototype.place = function (p, ops) {
    for (var i = 0; i < ops.length; i++) {
      var o = ops[i];
      if (o.scale) { var pv = o.pivot || [0, 0, 0]; p = [pv[0] + (p[0] - pv[0]) * o.scale[0], pv[1] + (p[1] - pv[1]) * o.scale[1], pv[2] + (p[2] - pv[2]) * o.scale[2]]; }
      else p = o.rot ? rotate(p, o.rot.ax, o.deg, o.rot.pivot) : add(p, o.move);
    }
    return p;
  };
  /* → { col, lv } for the brightest light on group g now, or null */
  Scene.prototype.lit = function (g) {
    var self = this, best = null;
    (this.m.lights || []).forEach(function (l, i) {
      if (l.g !== g || self.lv[i] < 0.003 || (best && self.lv[i] <= best.lv)) return;
      best = { lv: self.lv[i], col: typeof l.col === 'function' ? l.col(self) : (l.col || [255, 214, 90]) };
    });
    return best;
  };
  Scene.prototype.world = function (now) {
    /* every face where it is now */
    var self = this, cache = {}, litCache = {}, out = [], pressed = this.pressed(now || performance.now());
    var litOf = function (g) { if (!g) return null; if (!(g in litCache)) litCache[g] = self.lit(g); return litCache[g]; };
    var opsOf = function (g) { if (!g) return []; if (!cache[g]) cache[g] = self.ops(g); return cache[g]; };
    this.m._faces.forEach(function (f) {
      if (f.tube) {
        var t = f.tube, pts = t.pts.slice();
        if (t.endGroup) pts[pts.length - 1] = self.place(pts[pts.length - 1], opsOf(t.endGroup));
        if (t.startGroup) pts[0] = self.place(pts[0], opsOf(t.startGroup));
        if (t.group) { var tops = opsOf(t.group); if (tops.length) pts = pts.map(function (p) { return self.place(p, tops); }); }
        var tl = litOf(t.group), tc = rgb(t.col);   /* a cord or a coil: it can glow (a hot plate on a stove) */
        tubeFaces(pts, t.r).forEach(function (q) { out.push({ pts: q, col: tl ? mix(tc, tl.col, tl.lv) : tc, glow: tl ? tl.lv : 0, part: t.part || null, bias: t.bias || 0 }); });
        return;
      }
      if (f.ghost) return;   /* a missing part: only its dotted outline is drawn */
      var ops = opsOf(f.group), pts = ops.length ? f.pts.map(function (p) { return self.place(p, ops); }) : f.pts;
      if (f.clipY != null) pts = pts.map(function (p) { return p[1] < f.clipY ? [p[0], f.clipY, p[2]] : p; });
      if (f.clipZ != null) pts = pts.map(function (p) { return p[2] < f.clipZ ? [p[0], p[1], f.clipZ] : p; });
      var col = f.colFn ? f.colFn(self) : f.col, lc = litOf(f.group), alpha = f.alphaFn ? f.alphaFn(self) : f.alpha;
      if (alpha != null && alpha < 0.01) return;   /* see-through all the way: not drawn */
      if (f.key != null && pressed[f.key]) { var d = pressed[f.key]; pts = pts.map(function (p) { return [p[0], p[1] - 0.3 * d, p[2]]; }); col = mul(col, 1 - 0.35 * d); }
      out.push({ pts: pts, col: lc ? mix(col, lc.col, lc.lv) : col, glow: lc ? lc.lv : 0, part: f.part, bias: f.bias, id: f.id, on: f.on, layer: f.layer, seamless: f.seamless, alpha: alpha });
    });
    /* 7-segment displays: the lit segments, lying on their screen */
    (this.m.displays || []).forEach(function (d, i) {
      var lv = self.dv[i];
      if (lv < 0.01) return;
      var ops = opsOf(d.g), u = d.u || [1, 0, 0], v = d.v || [0, 1, 0], col = mix(rgb(d.bg || '#000000'), rgb(d.col), lv);
      var text = d.textFn ? d.textFn(self) : self.dtext[i];
      (d.polys ? d.polys : d.font === 'pix' ? pixPolys(text, d.h) : d.font === 'seg16' ? seg16Polys(text, d.h, d.cells) : segPolys(text, d.h)).forEach(function (poly) {
        var pts = poly.map(function (q) { var p = add(add(d.at, mul(u, q[0])), mul(v, q[1])); return ops.length ? self.place(p, ops) : p; });
        out.push({ pts: pts, col: col, glow: lv, part: d.part, bias: 0, id: null, on: d.on, layer: d.layer || 3 });
      });
    });
    return out;
  };
  /* keys going down and up one after another: key number → how far down now (0 … 1) */
  Scene.prototype.pressed = function (now) {
    var out = {};
    this.fx.forEach(function (f) {
      if (f.act.fx !== 'keys') return;
      f.seq.forEach(function (q) {
        var u = (now - f.t0 - q.t) / 170;
        if (u > 0 && u < 1) out[q.k] = Math.max(out[q.k] || 0, Math.sin(Math.PI * u));
      });
    });
    return out;
  };
  Scene.prototype.groupPoint = function (p, g) { return g ? this.place(p, this.ops(g)) : p; };
  Scene.prototype.partPoint = function (id) {
    var part = this.m.parts[id], p = this.m._partAt[id];
    return this.groupPoint(p, part && (part.group || this.groupOfPart(id)));
  };
  Scene.prototype.groupOfPart = function (id) {
    var f = this.m._faces.filter(function (x) { return x.part === id && x.group; })[0];
    return f ? f.group : null;
  };

  /* play an action: a motion, or a finger effect */
  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t); }
  Scene.prototype.play = function (act, now) {
    now = now || performance.now();
    var self = this;
    if (act.wait) { this.queue.push({ t: now + act.wait, act: Object.assign({}, act, { wait: 0 }) }); return; }   /* later */
    if (act.if && !act.if(this)) return;   /* only when… (the bread jumps only if it is down) */
    if (act.seq) { act.seq(this).forEach(function (a) { self.play(a, now); }); return; }   /* a series of steps (with wait: ms) */
    if (act.also) [].concat(act.also).forEach(function (a) { self.play(a, now); });
    if (act.fx === 'read') {   /* a 7-segment display shows something new — if it is on */
      var di = (this.m.displays || []).map(function (d) { return d.id; }).indexOf(act.d), d = this.m.displays[di];
      if (d && this.dv[di] > 0.5) this.dtext[di] = (RAND[d.kind] || RAND.num2)();
      return;
    }
    if (act.fx === 'channel') {   /* back to the TV picture, then the next channel */
      var n = this.m.channels || 4;
      if (this.state.src) this.state.src = 0; else this.state.ch = (this.state.ch + (act.dir || 1) + n) % n;
      return;
    }
    if (act.fx === 'timer') {   /* a countdown: add to it (or set it), between 0 and max seconds */
      var tv = act.set != null ? act.set : (this.state[act.key] || 0) + (act.add || 0);
      this.state[act.key] = Math.max(0, Math.min(act.max || 1e9, tv));
      return;
    }
    if (act.fx === 'next') {   /* the next picture: a photo on the laptop, a page of the phone's home screen */
      var nn = act.n || 2;
      this.state[act.key] = ((this.state[act.key] || 0) + (act.dir || 1) + nn) % nn;
      return;
    }
    if (act.fx === 'do') { act.fn(this, now); return; }   /* the model's own step (the next track on a CD) */
    if (act.fx === 'source') { this.state.src = (this.state.src + 1) % (this.m.sources || 3); return; }
    if (act.fx === 'keys') {   /* random keys, one after another */
      var n = this.m.keyCount || 0, seq = [], gap = act.gap || 140, last = -1;
      for (var q = 0; q < (act.count || 6) && n; q++) {
        var k; do { k = Math.floor(Math.random() * n); } while (k === last && n > 1);
        last = k; seq.push({ k: k, t: q * gap });
      }
      this.fx.push({ act: act, t0: now, seq: seq, dur: (act.count || 6) * gap + 220 });
      return;
    }
    if (act.fx) { this.fx.push({ act: act, t0: now, dur: act.fx === 'swipe' ? 900 : act.fx === 'q' ? 1500 : 750 }); return; }
    var k = act.m, mo = this.m.motions[k];
    if (!mo) return;
    var v = this.value(k, now), dur = act.dur || mo.dur || 650, to = act.to;
    if (to === 'toggle') to = v > 0.5 ? 0 : 1;
    if (to === 'step') to = Math.round(v) + 1;
    if (to === 'cycle') to = (Math.round(v) + 1) % ((act.max || 3) + 1);
    if (to === 'up' || to === 'down') {   /* a volume: one step up or down, 0 … max */
      var st = act.step || mo.step || 0.2, mx = act.max || 1;
      to = Math.max(0, Math.min(mx, Math.round(v / st + (to === 'up' ? 1 : -1)) * st));
    }
    var stuck = this.m.stuck && this.m.stuck[k];   /* a problem: the door won't close — it only goes so far */
    if (stuck && typeof to === 'number') {
      var cl = Math.max(stuck[0], Math.min(stuck[1], to));
      if (Math.abs(cl - to) > 1e-6) {
        /* it goes as far as it can, then tries: 10% of the rest of the way, back, once more, back — and stays */
        if (Math.abs(v - cl) > 0.02) {
          var d0 = dur * Math.max(0.4, Math.abs(cl - v));
          this.anim[k] = { from: v, to: cl, t0: now, dur: d0, next: [] };
          this.queue.push({ t: now + d0 + 120, act: Object.assign({}, act, { to: to, also: null }) });
          return;
        }
        var e = v + 0.1 * (to - v);
        this.anim[k] = { from: v, to: e, t0: now, dur: 230, next: [v, e, v] };
        return;
      }
    }
    if (to === 'bounce') {
      var times = act.times || 1, seq = [];
      for (var i = 0; i < times; i++) seq.push(1, 0);
      this.anim[k] = { from: v, to: seq.shift(), t0: now, dur: dur, next: seq };
      return;
    }
    this.anim[k] = { from: v, to: to, t0: now, dur: act.dur ? act.dur : dur * Math.max(0.4, Math.abs(to - v)), next: [] };
  };
  Scene.prototype.value = function (k) { return this.val[k]; };
  /* → true while something is still moving */
  Scene.prototype.tick = function (now) {
    var busy = false, self = this, dt = this.last == null ? 16 : Math.max(0, Math.min(100, now - this.last));
    this.last = now; this.now = now;
    var fade = function (arr, i, on, inMs, outMs) {
      var t = on ? 1 : 0, v = arr[i];
      if (v === t) return;
      v += (t > v ? 1 : -1) * dt / (t > v ? (inMs || 250) : (outMs || 250));
      arr[i] = t > arr[i] ? Math.min(t, v) : Math.max(t, v);
      busy = true;
    };
    (this.m.lights || []).forEach(function (l, i) { fade(self.lv, i, l.when(self), l.fadeIn, l.fadeOut); });
    (this.m.displays || []).forEach(function (d, i) { fade(self.dv, i, d.when(self), d.fadeIn || 300, d.fadeOut || 400); });
    /* timers: when() has been true for after() ms → play act (once, until when() is false again) */
    if (this.m.alive && this.m.alive(this)) busy = true;   /* a light that keeps going on and off */
    if (this.m.update && this.m.update(this, dt)) busy = true;   /* the model's own state changing over time (a fridge warming up) */
    /* steam: a new puff now and then (at a slightly random interval) while when() is true; old puffs go */
    (this.m.steam || []).forEach(function (st, i) {
      if (!st.when(self)) return;
      busy = true;
      if (now >= self.pnext[i]) { self.pnext[i] = now + (st.every || 300) * (0.6 + 0.8 * Math.random()); self.puffs.push({ s: st, p: self.groupPoint(st.at, st.g), t0: now, seed: Math.random() }); }
    });
    this.puffs = this.puffs.filter(function (q) { return now - q.t0 < (q.s.life || 1600); });
    if (this.puffs.length) busy = true;
    (this.m.timers || []).forEach(function (tm, i) {
      if (!tm.when(self)) { self.tm[i] = null; return; }
      if (self.tm[i] == null) self.tm[i] = now;
      if (self.tm[i] < 0) return;
      busy = true;
      if (now - self.tm[i] >= (typeof tm.after === 'function' ? tm.after(self) : tm.after)) { self.tm[i] = -1; [].concat(tm.act).forEach(function (a) { self.play(a, now); }); }
    });
    (this.m.spins || []).forEach(function (sp, i) {
      var st = self.sp[i], soft = sp.wobble || sp.swing, target = soft ? (sp.when(self) ? (sp.scale ? sp.scale(self) : 1) : 0) : sp.rate(self);
      st.r += (target - st.r) * Math.min(1, dt / (sp.ease || 700));
      if (Math.abs(st.r - target) < (soft ? 0.002 : 0.3)) st.r = target;
      /* a swing keeps where it is when it stops (its phase stops); a wobble shakes in place */
      st.a = sp.wobble ? (st.a + 360 * sp.hz * dt / 1000) % 360 : sp.swing ? (st.a + 360 * sp.hz * st.r * dt / 1000) % 360 : (st.a + st.r * dt / 1000) % 360;
      if (st.r || target) busy = true;
    });
    Object.keys(this.anim).forEach(function (k) {
      var a = self.anim[k], t = (now - a.t0) / a.dur;
      self.val[k] = a.from + (a.to - a.from) * ease(t);
      if (t >= 1) {
        self.val[k] = a.to;
        if (a.next && a.next.length) self.anim[k] = { from: a.to, to: a.next.shift(), t0: now, dur: a.dur, next: a.next };
        else delete self.anim[k];
      }
      busy = true;
    });
    this.fx = this.fx.filter(function (f) { return now - f.t0 < f.dur; });
    var due = this.queue.filter(function (q) { return q.t <= now; });
    this.queue = this.queue.filter(function (q) { return q.t > now; });
    due.forEach(function (q) { self.play(q.act, now); });
    return busy || this.fx.length > 0 || this.queue.length > 0 || due.length > 0;
  };
  Scene.prototype.busy = function () { return Object.keys(this.anim).length > 0 || this.fx.length > 0; };

  /* ── 7-segment digits ─────────────────────────────────────────────────────
     text: digits, '-', '°', ' ', ':' and '.' (a decimal point after the digit before it).
     → polygons in the display's own plane, centred on 0,0; h = the height of a digit */
  var SEG = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', '°': 'abfg', 'E': 'adefg', 'r': 'eg', ' ': '' };
  function segPolys(text, h) {
    var w = h * 0.52, t = h * 0.15, gap = h * 0.22, sk = 0.1, glyphs = [];
    String(text).split('').forEach(function (ch) { if (ch === '.' && glyphs.length) glyphs[glyphs.length - 1].dot = true; else glyphs.push({ ch: ch }); });
    var widthOf = function (g) { return g.ch === ':' ? t * 2.2 : w; };
    var total = glyphs.reduce(function (sum, g) { return sum + widthOf(g); }, 0) + gap * (glyphs.length - 1);
    var x = -total / 2, y0 = -h / 2, out = [];
    var rect = function (a, b, c, d) { return [[a + b * sk, b], [c + b * sk, b], [c + d * sk, d], [a + d * sk, d]]; };
    glyphs.forEach(function (g) {
      if (g.ch === ':') { out.push(rect(x + t * 0.6, y0 + h * 0.22, x + t * 1.6, y0 + h * 0.22 + t)); out.push(rect(x + t * 0.6, y0 + h * 0.66, x + t * 1.6, y0 + h * 0.66 + t)); }
      else {
        var m = t * 0.55, X0 = x, X1 = x + w, Ym = y0 + h / 2;
        var R = { a: [X0 + m, y0 + h - t, X1 - m, y0 + h], d: [X0 + m, y0, X1 - m, y0 + t], g: [X0 + m, Ym - t / 2, X1 - m, Ym + t / 2],
          f: [X0, Ym + t * 0.25, X0 + t, y0 + h - m], b: [X1 - t, Ym + t * 0.25, X1, y0 + h - m], e: [X0, y0 + m, X0 + t, Ym - t * 0.25], c: [X1 - t, y0 + m, X1, Ym - t * 0.25] };
        (SEG[g.ch] || '').split('').forEach(function (k) { var r = R[k]; out.push(rect(r[0], r[1], r[2], r[3])); });
        if (g.dot) out.push(rect(X1 + gap * 0.2, y0, X1 + gap * 0.2 + t, y0 + t));
      }
      x += widthOf(g) + gap;
    });
    return out;
  }
  /* a small dot-matrix font (5 × 7) for on-screen text: CH 2, VIDEO-1 */
  var PIX = {
    'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], 'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'], 'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01111'], '♥': ['01010', '11111', '11111', '11111', '01110', '00100', '00000'],
    'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'], 'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'], 'I': ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
    'D': ['11110', '10001', '10001', '10001', '10001', '10001', '11110'], 'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
    '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'], '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'], '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'], 'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], '|': ['00100', '00100', '00100', '00100', '00100', '00100', '00100'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
  };
  /* 16-segment letters and digits (a radio's display: FM 99.9, 01 2:22). Each segment is a thick line between two of
     the glyph's nine points: corners, middles of the sides, the centre */
  var SEG16 = {
    '0': 'a1 a2 b c d1 d2 e f', '1': 'b c j', '2': 'a1 a2 b g1 g2 e d1 d2', '3': 'a1 a2 b g2 c d1 d2', '4': 'f g1 g2 b c',
    '5': 'a1 a2 f g1 g2 c d1 d2', '6': 'a1 a2 f e d1 d2 c g1 g2', '7': 'a1 a2 b c', '8': 'a1 a2 b c d1 d2 e f g1 g2', '9': 'a1 a2 b c d1 d2 f g1 g2',
    'A': 'a1 a2 b c e f g1 g2', 'C': 'a1 a2 f e d1 d2', 'D': 'a1 a2 b c d1 d2 i l', 'E': 'a1 a2 f e g1 d1 d2', 'F': 'a1 a2 f e g1', 'I': 'a1 a2 i l d1 d2',
    'K': 'f e g1 j m', 'L': 'f e d1 d2', 'M': 'f e b c h j', 'N': 'f e h m b c', 'O': 'a1 a2 b c d1 d2 e f', 'P': 'a1 a2 b f e g1 g2',
    'R': 'a1 a2 b f e g1 g2 m', 'S': 'a1 a2 f g1 g2 c d1 d2', 'T': 'a1 a2 i l', 'U': 'f e d1 d2 b c', '-': 'g1 g2', ' ': ''
  };
  function seg16Polys(text, h, cells) {
    var w = h * 0.58, t = h * 0.13, gap = h * 0.3, sk = 0.08, glyphs = [], out = [];
    String(text).toUpperCase().split('').forEach(function (ch) { if (ch === '.' && glyphs.length) glyphs[glyphs.length - 1].dot = true; else glyphs.push({ ch: ch }); });
    var widthOf = function (g) { return g.ch === ':' ? t * 2.4 : w; };
    var total = glyphs.reduce(function (sum, g) { return sum + widthOf(g); }, 0) + gap * (glyphs.length - 1), y0 = -h / 2;
    var x = cells ? -(cells * w + (cells - 1) * gap) / 2 : -total / 2;   /* cells: a row of that many places, the text from the left (like a real display) */
    var P = { TL: [0, 1], TC: [0.5, 1], TR: [1, 1], ML: [0, 0.5], MC: [0.5, 0.5], MR: [1, 0.5], BL: [0, 0], BC: [0.5, 0], BR: [1, 0] };
    var L = { a1: 'TL TC', a2: 'TC TR', b: 'TR MR', c: 'MR BR', d1: 'BL BC', d2: 'BC BR', e: 'ML BL', f: 'TL ML', g1: 'ML MC', g2: 'MC MR', h: 'TL MC', i: 'TC MC', j: 'TR MC', k: 'BL MC', l: 'MC BC', m: 'BR MC' };
    var sq = function (pts) { return pts.map(function (q) { return [q[0] + q[1] * sk, q[1]]; }); };
    var bar = function (X, a, b2) {
      var A = [X + P[a][0] * w, y0 + P[a][1] * h], B2 = [X + P[b2][0] * w, y0 + P[b2][1] * h], dx = B2[0] - A[0], dy = B2[1] - A[1], len = Math.hypot(dx, dy);
      var ux = dx / len, uy = dy / len, cut = t * (Math.abs(ux) > 0.2 && Math.abs(uy) > 0.2 ? 0.95 : 0.4), nx = -uy * t / 2, ny = ux * t / 2;
      var a0 = [A[0] + ux * cut, A[1] + uy * cut], b0 = [B2[0] - ux * cut, B2[1] - uy * cut];
      return sq([[a0[0] - nx, a0[1] - ny], [b0[0] - nx, b0[1] - ny], [b0[0] + nx, b0[1] + ny], [a0[0] + nx, a0[1] + ny]]);   /* counter-clockwise, like the 7-segment ones */
    };
    glyphs.forEach(function (g) {
      if (g.ch === ':') { [0.27, 0.7].forEach(function (f) { out.push(sq([[x + t * 0.7, y0 + h * f], [x + t * 1.7, y0 + h * f], [x + t * 1.7, y0 + h * f + t], [x + t * 0.7, y0 + h * f + t]])); }); }
      else (SEG16[g.ch] || '').split(' ').forEach(function (k) { if (k) { var e = L[k].split(' '); out.push(bar(x, e[0], e[1])); } });
      if (g.dot) { var dx0 = x + w + gap * 0.5 - t * 0.7, dt = t * 1.4; out.push(sq([[dx0, y0], [dx0 + dt, y0], [dx0 + dt, y0 + dt], [dx0, y0 + dt]])); }
      x += widthOf(g) + gap;
    });
    return out;
  }
  function pixPolys(text, h) {
    var px = h / 7, chars = String(text).toUpperCase().split(''), w = chars.length * 6 * px - px, out = [];
    chars.forEach(function (ch, k) {
      (PIX[ch] || PIX[' ']).forEach(function (row, r) {
        row.split('').forEach(function (b, c) {
          if (b !== '1') return;
          var x = -w / 2 + (k * 6 + c) * px, y = h / 2 - (r + 1) * px, g = px * 0.12;
          out.push([[x + g, y + g], [x + px - g, y + g], [x + px - g, y + px - g], [x + g, y + px - g]]);
        });
      });
    });
    return out;
  }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  /* what "read" shows next: a time, minutes left, a radio station, a freezer temperature */
  var RAND = {
    time: function () { return two(1 + rnd(12)) + ':' + two(rnd(60)); },
    num2: function () { return String(10 + rnd(90)); },
    freq: function () { return ((875 + rnd(206)) / 10).toFixed(1); },
    temp: function () { return '-' + (15 + rnd(9)) + '°'; }
  };

  /* ── the camera and the drawing ─────────────────────────────────────────── */
  function Camera(scene, w, h) {
    this.yaw = scene.m.view ? scene.m.view.yaw : -30;
    this.pitch = scene.m.view ? scene.m.view.pitch : 20;
    this.zoom = (scene.m.view && scene.m.view.zoom) || 1; this.pan = [0, 0];
    this.target = scene.m._center;
    this.radius = scene.m._radius;
    this.w = w; this.h = h;
    /* a problem: the camera starts closer to the part with the problem (from that part's own side, if it has one) */
    var fp = scene.m.focusPart, pv = fp && scene.m.parts[fp] && scene.m.parts[fp].view;
    if (fp && scene.m._partAt[fp]) {
      this.target = mix(scene.m._center, scene.m._partAt[fp], 0.8);
      this.zoom *= 1.6;
      if (pv && pv.yaw != null && !pv.auto) this.yaw = pv.yaw;
      if (pv && pv.pitch != null) this.pitch = pv.pitch;
    }
  }
  Camera.prototype.toCam = function (p) {
    var v = sub(p, this.target), y = this.yaw * Math.PI / 180, x = this.pitch * Math.PI / 180;
    var a = [v[0] * Math.cos(y) + v[2] * Math.sin(y), v[1], -v[0] * Math.sin(y) + v[2] * Math.cos(y)];
    return [a[0], a[1] * Math.cos(x) - a[2] * Math.sin(x), a[1] * Math.sin(x) + a[2] * Math.cos(x)];
  };
  Camera.prototype.D = function () { return this.radius * 5; };
  Camera.prototype.scale = function () { return Math.min(this.w, this.h) * 0.47 / this.radius * this.zoom; };
  Camera.prototype.toScreen = function (c) {
    var D = this.D(), k = D / Math.max(D - c[2], D * 0.15) * this.scale();
    return [this.w / 2 + this.pan[0] + c[0] * k, this.h / 2 + this.pan[1] - c[1] * k];
  };
  Camera.prototype.project = function (p) { return this.toScreen(this.toCam(p)); };

  var LIGHT = norm([-0.35, 0.7, 0.62]);
  function f1(n) { return Math.round(n * 10) / 10; }
  /* the flat (affine) transform that takes the triangle p0 p1 p2 to s0 s1 s2, as an SVG matrix */
  function triM(p0, p1, p2, s0, s1, s2) {
    var x1 = p1[0] - p0[0], y1 = p1[1] - p0[1], x2 = p2[0] - p0[0], y2 = p2[1] - p0[1], det = x1 * y2 - x2 * y1;
    var u1 = s1[0] - s0[0], v1 = s1[1] - s0[1], u2 = s2[0] - s0[0], v2 = s2[1] - s0[1];
    var a = (u1 * y2 - u2 * y1) / det, c = (u2 * x1 - u1 * x2) / det, b = (v1 * y2 - v2 * y1) / det, d = (v2 * x1 - v1 * x2) / det;
    var e = s0[0] - a * p0[0] - c * p0[1], f = s0[1] - b * p0[0] - d * p0[1];
    return [a, b, c, d, e, f];
  }
  function triMatrix(p0, p1, p2, s0, s1, s2) { return triM(p0, p1, p2, s0, s1, s2).map(function (v) { return Math.round(v * 10000) / 10000; }).join(' '); }
  /* the clip of one triangle of a picture (cell gx, gy of an N × N grid; t = 0 upper right, 1 lower left), in the picture's
     own pixels; the triangles overlap a little, so there are no hairline seams */
  function clipPoly(N, gx, gy, t, W, H) {
    var x0 = gx * W / N, y0 = gy * H / N, x1 = x0 + W / N, y1 = y0 + H / N, e = 3;
    var L = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / L * e, ny = (x1 - x0) / L * e;   /* the diagonal, pushed out past the other triangle too */
    return t === 0 ? [[x0 + nx, y0 + ny], [x0 - e, y0 - e], [x1 + e, y0 - e], [x1 + e, y1 + e], [x1 + nx, y1 + ny]]
      : [[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + e, y1 + e], [x0 - e, y1 + e], [x0 - e, y0 - e]];
  }

  /* the faces as SVG paths, back to front; `mark` = the part drawn in the accent colour */
  function drawFaces(scene, cam, mark, now, rainbow) { return svgOf(buildList(scene, cam, mark, now, rainbow)); }
  /* everything to draw, back to front: faces { sp (screen points), fill, stroke, sw, part, alpha, mark },
     pictures on screens { scr }, steam { puff }, the glow of lights { glow } */
  function buildList(scene, cam, mark, now, rainbow) {
    var D = cam.D(), eye = [0, 0, D], list = [];
    scene.world(now).forEach(function (f) {
      var cp = f.pts.map(function (p) { return cam.toCam(p); });
      var n = norm(cross(sub(cp[1], cp[0]), sub(cp[2], cp[0])));
      var mid = mean(cp);
      if (dot(n, sub(eye, mid)) <= 0) return;
      var sh = 0.5 + 0.55 * Math.max(0, dot(n, LIGHT)) + 0.08 * Math.max(0, n[2]), light = sh + (1.08 - sh) * (f.glow || 0);
      var col = mul(f.col, light);
      var on = mark && f.part === mark, edge = mul(col, 0.8);
      if (on) {   /* the part pointed at: a thick outline in the opposite colour (black or white when that is too close) */
        var c2 = [Math.min(255, col[0]), Math.min(255, col[1]), Math.min(255, col[2])], inv = [255 - c2[0], 255 - c2[1], 255 - c2[2]];
        var lum = function (c) { return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; };
        edge = Math.abs(lum(inv) - lum(c2)) > 90 ? inv : lum(c2) > 128 ? [0, 0, 0] : [255, 255, 255];
        col = mix(col, inv, 0.1);
      }
      list.push({ id: f.id, on: f.on, layer: f.layer, n: n, mid: mid, z: mid[2] + f.bias, sp: cp.map(function (c) { return cam.toScreen(c); }), mark: !!on, fill: css(col), stroke: on ? css(edge) : css(f.seamless ? col : edge), sw: on ? (rainbow ? 1.3 : 1.8) : 0.6, part: f.part, alpha: f.alpha, cls: on && rainbow ? 'h3d-mark' : null });
    });
    /* a thing lying on a surface ("on") is drawn just after that surface's face that looks the same way */
    var settle = function (x, depth) {
      if (!x.on || x.done || depth > 6) return;
      var best = null;
      list.forEach(function (y) { if (y.id === x.on && y !== x && dot(y.n, x.n) > 0.9 && (!best || y.z > best.z)) best = y; });
      if (best) {
        /* the back of a thing lying on a surface is inside the machine: not drawn */
        if (dot(sub(x.mid, best.mid), x.n) < -0.001) x.hidden = true;
        settle(best, depth + 1); x.z = best.z + 0.01 * (x.layer || 1);
      } else {
        /* a side of a thing sticking out of the surface (a knob's edge): never behind the surface it stands on */
        var alt = null;
        list.forEach(function (y) { if (y.id === x.on && y !== x && dot(y.n, x.n) > -0.05 && (!alt || y.z > alt.z)) alt = y; });
        if (alt) { settle(alt, depth + 1); x.z = Math.max(x.z, alt.z + 0.01 * (x.layer || 1)); }
      }
      x.done = true;
    };
    list.forEach(function (x) { settle(x, 0); });
    list = list.filter(function (x) { return !x.hidden; });
    /* pictures shown on a screen (a TV programme): an SVG mapped onto the screen's face, just in front of it */
    (scene.m.screens || []).forEach(function (s) {
      if (!s.show(scene)) return;
      var lv = 1;
      if (s.fade) { lv = 0; (scene.m.lights || []).forEach(function (l, i) { if (l.g === s.fade) lv = Math.max(lv, scene.lv[i]); }); }
      if (lv < 0.02) return;
      var w = s.w || 640, h = s.h || 360, N = 2;
      /* the grid's corners, in perspective (an SVG transform is flat, so each triangle gets its own exact one) */
      var C = [];
      for (var gy = 0; gy <= N; gy++) { C.push([]); for (var gx = 0; gx <= N; gx++) C[gy].push(cam.toCam(scene.groupPoint(add(s.tl, add(mul(s.u, gx / N), mul(s.v, gy / N))), s.g))); }
      var n = norm(cross(sub(C[1][0], C[0][0]), sub(C[0][1], C[0][0])));
      if (dot(n, sub(eye, C[0][0])) <= 0) return;
      var base = null;
      list.forEach(function (y) { if (y.id === s.on && dot(y.n, n) > 0.9 && (!base || y.z > base.z)) base = y; });
      if (!base) return;
      var Sp = C.map(function (row) { return row.map(function (p) { return cam.toScreen(p); }); });
      var tris = [];
      for (gy = 0; gy < N; gy++) for (gx = 0; gx < N; gx++) {
        var q = [[gx, gy], [gx + 1, gy], [gx + 1, gy + 1], [gx, gy + 1]];
        [[0, 1, 2], [0, 2, 3]].forEach(function (t, ti) {
          var A = q[t[0]], B2 = q[t[1]], C2 = q[t[2]];
          tris.push({ gx: gx, gy: gy, ti: ti, m: triM([A[0] * w / N, A[1] * h / N], [B2[0] * w / N, B2[1] * h / N], [C2[0] * w / N, C2[1] * h / N],
            Sp[A[1]][A[0]], Sp[B2[1]][B2[0]], Sp[C2[1]][C2[0]]) });
        });
      }
      list.push({ z: base.z + 0.035, scr: { id: s.id(scene), lv: lv, w: w, h: h, N: N, tris: tris } });
    });
    /* a missing part: its outline, dotted (sorted in with the faces, so what is in front of it hides it) */
    (scene.m._ghosts || []).forEach(function (e) {
      var ops = e.group ? scene.ops(e.group) : [], a = cam.toCam(ops.length ? scene.place(e.a, ops) : e.a), b = cam.toCam(ops.length ? scene.place(e.b, ops) : e.b);
      list.push({ z: (a[2] + b[2]) / 2 + 3, seg: [cam.toScreen(a), cam.toScreen(b)], mark: !!(mark && e.part === mark) });
    });
    /* steam puffs: soft round clouds that rise, grow and fade */
    var tnow = now || performance.now();
    (scene.puffs || []).forEach(function (q) {
      var s = q.s, life = s.life || 1600, secs = Math.max(0, tnow - q.t0) / 1000, a = Math.min(1, secs * 1000 / life);
      var sway = Math.sin(secs * 3 + q.seed * 6.28) * 0.7 * a;
      var p = add(q.p, add(mul(s.rise || [0, 6, 0], secs * (1 - 0.35 * a)), [sway, 0, 0]));
      var c = cam.toCam(p), sp = cam.toScreen(c), k = D / Math.max(D - c[2], D * 0.15) * cam.scale();
      var r0 = s.r0 || 0.8, r = (r0 + ((s.r1 || 3.5) - r0) * Math.sqrt(a)) * k, op = (s.op || 0.75) * (1 - a) * Math.min(1, 0.25 + a * 6), cs = [];
      for (var j = 0; j < 3; j++) {
        var an = q.seed * 6.28 + j * 2.09;
        cs.push([sp[0] + Math.cos(an) * r * 0.45, sp[1] + Math.sin(an) * r * 0.3, r * (0.65 + 0.12 * j)]);
      }
      list.push({ z: c[2] + (s.bias == null ? 2 : s.bias), puff: { op: op, cs: cs, drop: s.kind === 'drop' ? (s.tint || 'drop') : null } });
    });
    /* the glow of a light, sorted in with the faces: walls in front of it hide it */
    (scene.m.lights || []).forEach(function (l, i) {
      var lv = scene.lv[i];
      if (!l.glow || lv < 0.01) return;
      var p = scene.groupPoint(l.glow, l.g), c = cam.project(p), r = (l.glowR || 9) * cam.scale() * (0.6 + 0.4 * lv);
      list.push({ z: cam.toCam(p)[2] + (l.glowBias == null ? 1 : l.glowBias), glow: { x: c[0], y: c[1], r: r, lv: lv, white: l.glowCol === 'white' } });
    });
    list.sort(function (a, b) { return a.z - b.z; });
    return list;
  }
  function pathD(sp) { return 'M' + sp.map(function (q) { return f1(q[0]) + ',' + f1(q[1]); }).join('L') + 'Z'; }
  function svgOf(list) {
    return list.map(function (x) {
      if (x.scr) {
        var S = x.scr, out = '';
        S.tris.forEach(function (t) {
          out += '<g transform="matrix(' + t.m.map(function (v) { return Math.round(v * 10000) / 10000; }).join(' ') + ')"><use href="#' + S.id + '" clip-path="url(#' + TV.clipFor(S.N, t.gx, t.gy, t.ti, S.w, S.h) + ')"/></g>';
        });
        return '<g pointer-events="none" opacity="' + f1(S.lv) + '">' + out + '</g>';
      }
      if (x.puff) return '<g pointer-events="none" opacity="' + f1(x.puff.op * 100) / 100 + '">' + x.puff.cs.map(function (c) { return '<circle cx="' + f1(c[0]) + '" cy="' + f1(c[1]) + '" r="' + f1(c[2]) + '" fill="url(#' + (x.puff.drop === 'coffee' ? 'h3dCoffee' : x.puff.drop ? 'h3dDrop' : 'h3dSteam') + ')"/>'; }).join('') + '</g>';
      if (x.seg) return '<path d="M' + f1(x.seg[0][0]) + ',' + f1(x.seg[0][1]) + 'L' + f1(x.seg[1][0]) + ',' + f1(x.seg[1][1]) + '" fill="none" stroke="' + GHOST + '" stroke-width="' + (x.mark ? 2.2 : 1.5) + '" stroke-dasharray="2.5 2.5" stroke-linecap="round" pointer-events="none"' + (x.mark ? ' class="h3d-mark"' : '') + '/>';
      if (x.glow) return '<circle cx="' + f1(x.glow.x) + '" cy="' + f1(x.glow.y) + '" r="' + f1(x.glow.r) + '" fill="url(#h3dGlow' + (x.glow.white ? 'W' : '') + ')" opacity="' + f1(x.glow.lv) + '" pointer-events="none"/>';
      x.d = pathD(x.sp);
      return '<path d="' + x.d + '" fill="' + x.fill + '" stroke="' + x.stroke + '" stroke-width="' + x.sw + '" stroke-linejoin="round"' + (x.cls ? ' class="' + x.cls + '"' : '') + (x.alpha != null ? ' fill-opacity="' + x.alpha + '" stroke-opacity="' + f1(Math.min(1, x.alpha + 0.3)) + '"' : '') + (x.part ? ' data-part="' + x.part + '"' : '') + '/>'
        + (x.cls ? '<path d="' + x.d + '" class="h3d-markfill"/>' : '');
    }).join('');
  }
  /* ── the same list, painted on a canvas: one element, nothing for the browser to lay out ──
     A canvas is sized for the screen's pixel density. rainbow: the colour of the marked part's outline and tint (or null) */
  var DPR = function () { return Math.min(2.5, global.devicePixelRatio || 1); };
  function fitCanvas(cv, w, h) {
    var k = DPR(), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    var ctx = cv.getContext('2d');
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return ctx;
  }
  function tracePath(ctx, sp) { ctx.beginPath(); ctx.moveTo(sp[0][0], sp[0][1]); for (var i = 1; i < sp.length; i++) ctx.lineTo(sp[i][0], sp[i][1]); ctx.closePath(); }
  var GHOST = '#7a808a';   /* the dotted outline of a missing part */
  var GRAD = {
    steam: [[0, 'rgba(201,208,215,.95)'], [0.6, 'rgba(188,196,204,.6)'], [1, 'rgba(180,188,197,0)']],
    drop: [[0, 'rgba(120,190,245,1)'], [0.55, 'rgba(70,150,225,.85)'], [1, 'rgba(70,150,225,0)']],
    coffee: [[0, 'rgba(150,92,48,1)'], [0.55, 'rgba(96,56,26,.9)'], [1, 'rgba(96,56,26,0)']],
    glow: [[0, 'rgba(255,226,122,.85)'], [0.45, 'rgba(255,210,74,.35)'], [1, 'rgba(255,210,74,0)']],
    white: [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(244,248,255,.75)'], [1, 'rgba(232,240,255,0)']]
  };
  function radial(ctx, x, y, r, stops) { var g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(0.01, r)); stops.forEach(function (s) { g.addColorStop(s[0], s[1]); }); return g; }
  function paintList(ctx, list, rainbow) {
    ctx.lineJoin = 'round';
    list.forEach(function (x) {
      if (x.scr) {
        var S = x.scr, img = TV.image(S.id);
        if (!img) return;
        ctx.globalAlpha = S.lv;
        S.tris.forEach(function (t) {
          ctx.save();
          ctx.transform(t.m[0], t.m[1], t.m[2], t.m[3], t.m[4], t.m[5]);
          tracePath(ctx, clipPoly(S.N, t.gx, t.gy, t.ti, S.w, S.h));
          ctx.clip();
          ctx.drawImage(img, 0, 0, S.w, S.h);
          ctx.restore();
        });
        ctx.globalAlpha = 1;
        return;
      }
      if (x.puff) {
        ctx.globalAlpha = Math.max(0, Math.min(1, x.puff.op));
        x.puff.cs.forEach(function (c) { ctx.fillStyle = radial(ctx, c[0], c[1], c[2], x.puff.drop ? GRAD[x.puff.drop] : GRAD.steam); ctx.beginPath(); ctx.arc(c[0], c[1], c[2], 0, 2 * Math.PI); ctx.fill(); });
        ctx.globalAlpha = 1;
        return;
      }
      if (x.seg) {
        ctx.save(); ctx.setLineDash([2.5, 2.5]); ctx.lineCap = 'round'; ctx.strokeStyle = x.mark && rainbow ? rainbow : GHOST; ctx.lineWidth = x.mark && rainbow ? 2.2 : 1.5;
        ctx.beginPath(); ctx.moveTo(x.seg[0][0], x.seg[0][1]); ctx.lineTo(x.seg[1][0], x.seg[1][1]); ctx.stroke(); ctx.restore();
        return;
      }
      if (x.glow) {
        var G = x.glow;
        ctx.globalAlpha = Math.max(0, Math.min(1, G.lv));
        ctx.fillStyle = radial(ctx, G.x, G.y, G.r, G.white ? GRAD.white : GRAD.glow);
        ctx.beginPath(); ctx.arc(G.x, G.y, G.r, 0, 2 * Math.PI); ctx.fill();
        ctx.globalAlpha = 1;
        return;
      }
      tracePath(ctx, x.sp);
      ctx.globalAlpha = x.alpha != null ? x.alpha : 1;
      ctx.fillStyle = x.fill; ctx.fill();
      ctx.globalAlpha = x.alpha != null ? Math.min(1, x.alpha + 0.3) : 1;
      ctx.strokeStyle = x.mark && rainbow ? rainbow : x.stroke; ctx.lineWidth = x.sw; ctx.stroke();
      if (x.mark && rainbow) { ctx.globalAlpha = 0.5; ctx.fillStyle = rainbow; ctx.fill(); }
      ctx.globalAlpha = 1;
    });
  }
  /* where the marked part shows (the faces in front of it cut it away): its faces at half strength, its outline in full.
     A still small picture gets its rainbow from this, as a CSS mask over a colour that CSS animates (no redrawing) */
  function paintMask(ctx, list) {
    ctx.lineJoin = 'round';
    list.forEach(function (x) {
      if (!x.sp) return;
      tracePath(ctx, x.sp);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = x.alpha != null ? x.alpha : 1;
      ctx.fill();
      if (!x.mark) { ctx.lineWidth = x.sw; ctx.stroke(); }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      if (x.mark) { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = x.sw; ctx.stroke(); }
    });
  }
  /* the rainbow's colour now (the same keyframes, and the same clock, as the CSS one) */
  var HUES = [[255, 42, 42], [255, 208, 0], [34, 214, 74], [0, 210, 255], [42, 91, 255], [210, 42, 255], [255, 42, 42]];
  var reduced = function () { return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches); };
  function rainbowAt(t) {
    if (reduced()) return '#ff2a8a';
    var u = (t % 2400) / 2400 * 6, i = Math.floor(u), f = u - i, a = HUES[i], b = HUES[i + 1];
    return css(mix(a, b, f));
  }
  /* the part at a point (x, y in the drawing's own pixels): the front-most face there */
  function inPoly(sp, x, y) {
    var inside = false;
    for (var i = 0, j = sp.length - 1; i < sp.length; j = i++) {
      var a = sp[i], b = sp[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }
  function hitList(list, x, y) {
    for (var i = list.length - 1; i >= 0; i--) { var f = list[i]; if (f.sp && inPoly(f.sp, x, y)) return f.part || null; }
    return null;
  }

  /* ══ the three.js renderer (?h3d=three) ═══════════════════════════════════
     three.module.js and three.core.js, next to this file, loaded only when asked for. One WebGL renderer for the
     whole page (browsers allow only about 16 WebGL canvases): each picture is rendered into a corner of its canvas,
     then copied onto the picture's own 2D canvas. The models become meshes once; each frame only the groups'
     matrices, the lights' colours and a few changing things (cords, displays, steam) are updated.
     Colours are worked out as the SVG and canvas renderers do (no colour management), so all three look alike. */
  function makeThree(T, own) {
    if (T.ColorManagement) T.ColorManagement.enabled = false;
    var gl = new T.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: false });
    gl.outputColorSpace = T.LinearSRGBColorSpace;
    gl.setPixelRatio(1);
    gl.autoClear = false;
    var canvas = gl.domElement, CW = 0, CH = 0;
    var world3 = new T.Scene(), camera = new T.PerspectiveCamera(30, 1, 1, 1000);
    world3.add(camera);
    world3.add(new T.AmbientLight(0xffffff, 0.5 * Math.PI));
    var sun = new T.DirectionalLight(0xffffff, 0.55 * Math.PI), front = new T.DirectionalLight(0xffffff, 0.08 * Math.PI);
    sun.position.set(LIGHT[0], LIGHT[1], LIGHT[2]); front.position.set(0, 0, 1);
    [sun, front].forEach(function (l) { camera.add(l); camera.add(l.target); });   /* lights that turn with the camera */
    var V3 = function (p) { return new T.Vector3(p[0], p[1], p[2]); };
    var c01 = function (c) { return [c[0] / 255, c[1] / 255, c[2] / 255]; };

    /* a soft round picture for glows and steam */
    function gradTex(stops) {
      var c = document.createElement('canvas'); c.width = c.height = 64;
      var x = c.getContext('2d'); x.fillStyle = radial(x, 32, 32, 32, stops); x.fillRect(0, 0, 64, 64);
      var t = new T.CanvasTexture(c); t.colorSpace = T.NoColorSpace; return t;
    }
    var TEX = { steam: gradTex(GRAD.steam), drop: gradTex(GRAD.drop), coffee: gradTex(GRAD.coffee), glow: gradTex(GRAD.glow), white: gradTex(GRAD.white) };

    /* polygons → triangles (a fan) and edges, into arrays */
    function addPoly(B, pts, col, seamless) {
      var c = c01(col), e = [c[0] * 0.62, c[1] * 0.62, c[2] * 0.62];
      for (var i = 1; i < pts.length - 1; i++) [pts[0], pts[i], pts[i + 1]].forEach(function (p) { B.pos.push(p[0], p[1], p[2]); B.col.push(c[0], c[1], c[2]); });
      if (seamless) return;
      for (i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; B.lpos.push(a[0], a[1], a[2], b[0], b[1], b[2]); B.lcol.push(e[0], e[1], e[2], e[0], e[1], e[2]); }
    }
    function geom(pos, col) {
      var g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      return g;
    }
    function faceMat(o) {
      var m = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true,
        polygonOffsetFactor: o.layer ? -o.layer : 1, polygonOffsetUnits: o.layer ? -16 * o.layer : 1 });
      if (o.alpha != null) { m.transparent = true; m.opacity = o.alpha; m.depthWrite = false; }
      return m;
    }
    function lineMat(o) {
      var m = new T.LineBasicMaterial({ vertexColors: true });
      if (o.alpha != null) { m.transparent = true; m.opacity = Math.min(1, o.alpha + 0.3); m.depthWrite = false; }
      return m;
    }
    var HL = new T.LineBasicMaterial({ color: 0x000000 }), MASK0 = new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, blending: T.NoBlending });
    var MASKL0 = new T.LineBasicMaterial({ color: 0, transparent: true, opacity: 0, blending: T.NoBlending });
    var MASK1 = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, blending: T.NoBlending });

    var rigs = new Map();   /* this renderer's own meshes for each model (the viewer's and the small pictures' are separate) */
    /* a model's meshes, made once: one mesh (and its edges) for each group, part, key, see-through-ness and layer */
    function rig(model) {
      if (rigs.has(model)) return rigs.get(model);
      var root = new T.Group(), map = {}, list = [], dyn = [];
      function bucket(o) {
        var k = [o.group, o.part, o.key, o.alpha, o.layer, o.dyn || ''].join('|');
        if (!map[k]) { map[k] = Object.assign({ pos: [], col: [], lpos: [], lcol: [] }, o); list.push(map[k]); }
        return map[k];
      }
      model._faces.forEach(function (f) {
        if (f.tube) {
          var t = f.tube;
          if (t.startGroup || t.endGroup) { dyn.push(f); return; }
          var B = bucket({ group: t.group || null, part: t.part || null, key: null, alpha: null, layer: 0 });
          tubeFaces(t.pts, t.r).forEach(function (q) { addPoly(B, q, rgb(t.col)); });
          return;
        }
        if (f.ghost) return;
        if (f.clipY != null || f.clipZ != null) { dyn.push(f); return; }
        if (f.colFn || f.alphaFn) {
          addPoly(bucket({ group: f.group, part: f.part, key: null, alpha: f.alphaFn ? 0.5 : (f.alpha != null ? f.alpha : null), layer: f.on ? (f.layer || 1) : 0,
            dyn: 's' + f.shape, colFn: f.colFn, alphaFn: f.alphaFn }), f.pts, f.colFn ? [255, 255, 255] : f.col, f.seamless);
          return;
        }
        addPoly(bucket({ group: f.group, part: f.part, key: f.key != null ? f.key : null, alpha: f.alpha != null ? f.alpha : null, layer: f.on ? (f.layer || 1) : 0 }), f.pts, f.col, f.seamless);
      });
      list.forEach(function (B) {
        B.mesh = new T.Mesh(geom(B.pos, B.col), faceMat(B)); B.mesh.matrixAutoUpdate = false; B.mat = B.mesh.material; root.add(B.mesh);
        if (B.lpos.length) {
          var lg = geom(B.lpos, B.lcol);
          /* no outlines on the faces (smooth shapes, as a real appliance looks): only the marked part gets one */
          B.hl = new T.LineSegments(lg, HL); B.hl.matrixAutoUpdate = false; B.hl.layers.set(1); B.hl.visible = false; root.add(B.hl);   /* the marked part's outline */
        }
      });
      /* pictures on screens */
      var screens = (model.screens || []).map(function (s) {
        var g = new T.BufferGeometry(), a = s.tl, b = add(s.tl, s.u), c = add(add(s.tl, s.u), s.v), d = add(s.tl, s.v);
        g.setAttribute('position', new T.Float32BufferAttribute([].concat(a, b, c, a, c, d), 3));
        g.setAttribute('uv', new T.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], 2));
        var m = new T.MeshBasicMaterial({ transparent: true, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3.5, polygonOffsetUnits: -56 });
        var mesh = new T.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.visible = false; root.add(mesh);
        return { s: s, mesh: mesh };
      });
      /* things rebuilt every frame: cords whose ends move, clipped shapes, the 7-segment displays */
      var dynMesh = new T.Mesh(new T.BufferGeometry(), new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      var dynLines = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ vertexColors: true }));
      var dispMesh = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -64 }));
      [dynMesh, dynLines, dispMesh].forEach(function (o) { o.frustumCulled = false; root.add(o); });
      var sprites = [];
      /* missing parts: dotted outlines, one set for each group */
      var gmap = {}, ghostList = [];
      (model._ghosts || []).forEach(function (e) { var k = (e.group || '') + '|' + (e.part || ''); if (!gmap[k]) { gmap[k] = { group: e.group, part: e.part, pos: [] }; ghostList.push(gmap[k]); } gmap[k].pos.push(e.a[0], e.a[1], e.a[2], e.b[0], e.b[1], e.b[2]); });
      ghostList.forEach(function (G) {
        var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(G.pos, 3));
        G.lines = new T.LineSegments(g, new T.LineDashedMaterial({ color: GHOST, dashSize: 0.55, gapSize: 0.45 }));
        G.lines.computeLineDistances(); G.lines.matrixAutoUpdate = false; root.add(G.lines);
      });
      var R = { ghosts: ghostList, root: root, list: list, dyn: dyn, screens: screens, dynMesh: dynMesh, dynLines: dynLines, dispMesh: dispMesh, sprites: sprites };
      rigs.set(model, R);
      return R;
    }

    var tmp = new T.Matrix4(), tmp2 = new T.Matrix4(), tmp3 = new T.Matrix4(), axis = new T.Vector3();
    function opsMatrix(ops) {
      var M = new T.Matrix4();
      ops.forEach(function (op) {
        if (op.rot) {
          var pv = op.rot.pivot || [0, 0, 0], k = AX[op.rot.ax] || norm(op.rot.ax);
          axis.set(k[0], k[1], k[2]);
          tmp.makeTranslation(-pv[0], -pv[1], -pv[2]); tmp2.makeRotationAxis(axis, op.deg * Math.PI / 180); tmp3.makeTranslation(pv[0], pv[1], pv[2]);
          M.premultiply(tmp).premultiply(tmp2).premultiply(tmp3);
        } else if (op.scale) {
          var sp = op.pivot || [0, 0, 0];
          tmp.makeTranslation(-sp[0], -sp[1], -sp[2]); tmp2.makeScale(op.scale[0], op.scale[1], op.scale[2]); tmp3.makeTranslation(sp[0], sp[1], sp[2]);
          M.premultiply(tmp).premultiply(tmp2).premultiply(tmp3);
        } else M.premultiply(tmp.makeTranslation(op.move[0], op.move[1], op.move[2]));
      });
      return M;
    }
    /* the things rebuilt every frame keep their GPU buffers: the numbers are copied into them (a new buffer every frame
       is never freed, and after a while the GPU runs out of memory: the picture flickers). Only when a buffer is too
       small is it replaced by a bigger one, the old one freed */
    function setGeom(g, pos, col) {
      var P = g.getAttribute('position'), n = pos.length;
      if (!P || P.array.length < n) {
        var cap = 3 * 1024; while (cap < n) cap *= 2;
        g.dispose();
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(cap), 3).setUsage(T.DynamicDrawUsage));
        g.setAttribute('color', new T.BufferAttribute(new Float32Array(cap), 3).setUsage(T.DynamicDrawUsage));
        P = g.getAttribute('position');
      }
      var Cc = g.getAttribute('color');
      P.array.set(pos); Cc.array.set(col);
      P.clearUpdateRanges(); Cc.clearUpdateRanges();
      if (n) { P.addUpdateRange(0, n); Cc.addUpdateRange(0, n); }
      P.needsUpdate = true; Cc.needsUpdate = true;
      g.setDrawRange(0, n / 3);
    }
    function sprite(R, i, tex) {
      var s = R.sprites[i];
      if (!s) { s = R.sprites[i] = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false })); R.root.add(s); }
      if (s.material.map !== tex) { s.material.map = tex; s.material.needsUpdate = true; }
      s.visible = true; return s;
    }
    var texOf = new Map();
    function screenTex(img) {
      var t = texOf.get(img);
      if (!t) { t = new T.Texture(img); t.colorSpace = T.NoColorSpace; t.needsUpdate = true; texOf.set(img, t); }
      return t;
    }
    var current = null;
    function lum(c) { return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; }

    /* → { canvas, x, y, w, h }: where the picture is on the shared canvas.
       o.rainbow: the marked part's colour (a playing small picture); o.mask: draw only where the marked part shows */
    function render(scene, cam, mark, now, w, h, o) {
      o = o || {};
      var k = DPR(), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
      if (own ? (W !== CW || H !== CH) : (W > CW || H > CH)) { CW = own ? W : Math.max(CW, W); CH = own ? H : Math.max(CH, H); gl.setSize(CW, CH, false); }   /* own: the viewer's canvas, shown as it is */
      var R = rig(scene.m);
      if (current !== R.root) { if (current) world3.remove(current); world3.add(R.root); current = R.root; }
      now = now || performance.now();
      /* the camera, as Camera.toScreen has it: D from the target, `scale` px per unit there, panned in px */
      var D = cam.D(), sc = cam.scale(), y = cam.yaw * Math.PI / 180, x = cam.pitch * Math.PI / 180;
      var inv = function (c) { var a = [c[0], c[1] * Math.cos(x) + c[2] * Math.sin(x), -c[1] * Math.sin(x) + c[2] * Math.cos(x)]; return [a[0] * Math.cos(y) - a[2] * Math.sin(y), a[1], a[0] * Math.sin(y) + a[2] * Math.cos(y)]; };
      var eye = add(cam.target, inv([0, 0, D])), up = inv([0, 1, 0]);
      camera.fov = 2 * Math.atan(h / (2 * D * sc)) * 180 / Math.PI; camera.aspect = w / h;
      camera.near = Math.max(0.01, D * 0.15); camera.far = D * 4;
      camera.position.set(eye[0], eye[1], eye[2]); camera.up.set(up[0], up[1], up[2]); camera.lookAt(V3(cam.target));
      var pan = function (dx, dy) { camera.setViewOffset(w, h, -cam.pan[0] + dx, -cam.pan[1] + dy, w, h); };
      pan(0, 0);
      camera.updateMatrixWorld();

      var mats = {}, matOf = function (g) { if (!g) return null; if (!mats[g]) mats[g] = opsMatrix(scene.ops(g)); return mats[g]; };
      var lits = {}, litOf = function (g) { if (!g) return null; if (!(g in lits)) lits[g] = scene.lit(g); return lits[g]; };
      var pressed = scene.pressed(now), markLum = null;
      R.list.forEach(function (B) {
        var M = matOf(B.group), d = B.key != null ? pressed[B.key] || 0 : 0;
        var mesh = B.mesh;
        if (M) mesh.matrix.copy(M); else mesh.matrix.identity();
        if (d) mesh.matrix.premultiply(tmp.makeTranslation(0, -0.3 * d, 0));
        mesh.matrixWorldNeedsUpdate = true;
        if (B.hl) { B.hl.matrix.copy(mesh.matrix); B.hl.matrixWorldNeedsUpdate = true; }
        var L = litOf(B.group), on = mark && B.part === mark;
        if (o.mask) mesh.material = on ? MASK1 : MASK0;
        else {
          mesh.material = B.mat;
          var dim = (1 - (L ? L.lv : 0)) * (1 - 0.35 * d);
          B.mat.color.setRGB(dim, dim, dim);
          var e = L ? c01(L.col).map(function (v) { return v * L.lv; }) : [0, 0, 0];
          if (on && o.rainbow) { var rc = c01(rgb(o.rainbow)); e = [e[0] + rc[0] * 0.5, e[1] + rc[1] * 0.5, e[2] + rc[2] * 0.5]; B.mat.color.multiplyScalar(0.5); }
          B.mat.emissive.setRGB(e[0], e[1], e[2]);
          if (B.colFn) { var dc = B.colFn(scene); B.mat.color.setRGB(dc[0] / 255 * dim, dc[1] / 255 * dim, dc[2] / 255 * dim); }
          if (B.alphaFn) { var da = B.alphaFn(scene); B.mat.opacity = Math.max(0, Math.min(1, da)); mesh.visible = da >= 0.01; }
          if (on && markLum == null) { var cs = B.col, n = cs.length / 3, s = [0, 0, 0]; for (var i = 0; i < cs.length; i += 3) { s[0] += cs[i]; s[1] += cs[i + 1]; s[2] += cs[i + 2]; } markLum = lum(s.map(function (v) { return v / n * 255; })); }
        }
        if (B.hl) B.hl.visible = !!on;
      });
      /* the marked part's outline: black on light things, white on dark ones; the rainbow; white in the mask */
      HL.color.set(o.mask ? 0xffffff : o.rainbow ? o.rainbow : markLum != null && markLum < 110 ? 0xffffff : 0x111111);
      HL.transparent = !!o.mask; HL.blending = o.mask ? T.NoBlending : T.NormalBlending;

      R.ghosts.forEach(function (G) {
        var M = matOf(G.group); if (M) G.lines.matrix.copy(M); else G.lines.matrix.identity(); G.lines.matrixWorldNeedsUpdate = true;
        G.lines.visible = !o.mask;
        G.lines.material.color.set(o.rainbow && mark && G.part === mark ? o.rainbow : GHOST);
      });
      /* screens */
      R.screens.forEach(function (S) {
        var s = S.s, show = !o.mask && s.show(scene), lv = 1, img = null;
        if (show && s.fade) { lv = 0; (scene.m.lights || []).forEach(function (l, i) { if (l.g === s.fade) lv = Math.max(lv, scene.lv[i]); }); }
        if (show && lv > 0.02) img = TV.image(s.id(scene));
        S.mesh.visible = !!img;
        if (!img) return;
        /* one texture for each screen: a new frame of the programme goes into it (a texture for every frame was never freed) */
        if (!S.tex) { S.tex = new T.Texture(img); S.tex.colorSpace = T.NoColorSpace; S.tex.needsUpdate = true; S.mesh.material.map = S.tex; S.mesh.material.needsUpdate = true; }
        else if (S.tex.image !== img) { S.tex.image = img; S.tex.needsUpdate = true; }
        S.mesh.material.opacity = lv;
        var M = matOf(s.g); if (M) S.mesh.matrix.copy(M); else S.mesh.matrix.identity(); S.mesh.matrixWorldNeedsUpdate = true;
      });

      /* cords whose ends move, and clipped shapes */
      var pos = [], col = [], lp = [], lc = [], B2 = { pos: pos, col: col, lpos: lp, lcol: lc };
      R.dyn.forEach(function (f) {
        if (f.tube) {
          var t = f.tube, pts = t.pts.slice();
          if (t.endGroup) pts[pts.length - 1] = scene.place(pts[pts.length - 1], scene.ops(t.endGroup));
          if (t.startGroup) pts[0] = scene.place(pts[0], scene.ops(t.startGroup));
          if (t.group) { var to = scene.ops(t.group); if (to.length) pts = pts.map(function (p) { return scene.place(p, to); }); }
          tubeFaces(pts, t.r).forEach(function (q) { addPoly(B2, q, rgb(t.col)); });
          return;
        }
        var ops = f.group ? scene.ops(f.group) : [], ps = ops.length ? f.pts.map(function (p) { return scene.place(p, ops); }) : f.pts;
        if (f.clipY != null) ps = ps.map(function (p) { return p[1] < f.clipY ? [p[0], f.clipY, p[2]] : p; });
        if (f.clipZ != null) ps = ps.map(function (p) { return p[2] < f.clipZ ? [p[0], p[1], f.clipZ] : p; });
        addPoly(B2, ps, f.col, f.seamless);
      });
      setGeom(R.dynMesh.geometry, pos, col); setGeom(R.dynLines.geometry, lp, lc);
      R.dynMesh.material = o.mask ? MASK0 : R.dynMesh.userData.mat || (R.dynMesh.userData.mat = R.dynMesh.material);
      R.dynLines.visible = false;

      /* the 7-segment displays */
      var dp = [], dc = [];
      if (!o.mask) (scene.m.displays || []).forEach(function (d, i) {
        var lv = scene.dv[i];
        if (lv < 0.01) return;
        var ops = d.g ? scene.ops(d.g) : [], u = d.u || [1, 0, 0], v = d.v || [0, 1, 0], c = c01(mix(rgb(d.bg || '#000000'), rgb(d.col), lv));
        var text = d.textFn ? d.textFn(scene) : scene.dtext[i];
        var polys = d.polys ? d.polys : d.font === 'pix' ? pixPolys(text, d.h) : d.font === 'seg16' ? seg16Polys(text, d.h, d.cells) : segPolys(text, d.h);
        polys.forEach(function (poly) {
          var pts = poly.map(function (q) { var p = add(add(d.at, mul(u, q[0])), mul(v, q[1])); return ops.length ? scene.place(p, ops) : p; });
          for (var j = 1; j < pts.length - 1; j++) [pts[0], pts[j], pts[j + 1]].forEach(function (p) { dp.push(p[0], p[1], p[2]); dc.push(c[0], c[1], c[2]); });
        });
      });
      setGeom(R.dispMesh.geometry, dp, dc);
      R.dispMesh.material.side = T.DoubleSide;

      /* glows and steam: soft round sprites */
      R.sprites.forEach(function (s) { s.visible = false; });
      var n = 0, toEye = function (p, by) { var e = sub(eye, p), l = Math.hypot(e[0], e[1], e[2]) || 1; return add(p, mul(e, by / l)); };
      if (!o.mask) {
        (scene.m.lights || []).forEach(function (l, i) {
          var lv = scene.lv[i];
          if (!l.glow || lv < 0.01) return;
          var s = sprite(R, n++, l.glowCol === 'white' ? TEX.white : TEX.glow), r = (l.glowR || 9) * (0.6 + 0.4 * lv);
          var p = toEye(scene.groupPoint(l.glow, l.g), l.glowBias == null ? 1 : l.glowBias);
          s.position.set(p[0], p[1], p[2]); s.scale.set(2 * r, 2 * r, 1); s.material.opacity = Math.min(1, lv);
        });
        var right = inv([1, 0, 0]), upv = inv([0, 1, 0]);
        (scene.puffs || []).forEach(function (q) {
          var st = q.s, life = st.life || 1600, secs = Math.max(0, now - q.t0) / 1000, a = Math.min(1, secs * 1000 / life);
          var sway = Math.sin(secs * 3 + q.seed * 6.28) * 0.7 * a;
          var p = add(q.p, add(mul(st.rise || [0, 6, 0], secs * (1 - 0.35 * a)), [sway, 0, 0]));
          var r0 = st.r0 || 0.8, r = r0 + ((st.r1 || 3.5) - r0) * Math.sqrt(a), op = (st.op || 0.75) * (1 - a) * Math.min(1, 0.25 + a * 6);
          p = toEye(p, st.bias == null ? 2 : st.bias);
          for (var j = 0; j < 3; j++) {
            var an = q.seed * 6.28 + j * 2.09, rr = r * (0.65 + 0.12 * j), c = add(p, add(mul(right, Math.cos(an) * r * 0.45), mul(upv, -Math.sin(an) * r * 0.3)));
            var s = sprite(R, n++, st.kind === 'drop' ? TEX[st.tint || 'drop'] : TEX.steam); s.position.set(c[0], c[1], c[2]); s.scale.set(2 * rr, 2 * rr, 1); s.material.opacity = Math.max(0, Math.min(1, op));
          }
        });
      }

      /* draw: the scene, then the marked part's outline 2 px wide (drawn again, a pixel off each way) */
      gl.setViewport(0, 0, W, H); gl.setScissor(0, 0, W, H); gl.setScissorTest(true);
      gl.setClearColor(0x000000, 0); gl.clear(true, true, true);
      camera.layers.set(0); gl.render(world3, camera);
      if (mark) {
        camera.layers.set(1);
        [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dxy) { pan(dxy[0] * 0.6, dxy[1] * 0.6); gl.render(world3, camera); });
        camera.layers.set(0); pan(0, 0);
      }
      gl.setScissorTest(false);
      return { canvas: canvas, x: 0, y: CH - H, w: W, h: H };
    }
    return { render: render, gl: gl };
  }
  /* the three.js renderer, once loaded (null until then, and when it could not load: the canvas renderer draws) */
  var R3 = null, R3V = null;
  var WANT3 = (function () {
    /* three.js is the default; ?h3d=canvas (or <html data-h3d-render="canvas">) keeps the 2D canvas renderer */
    try { return !(document.documentElement.getAttribute('data-h3d-render') === 'canvas' || /[?&]h3d=canvas\b/.test(location.search)); } catch (e) { return true; }
  })();
  /* copy a three.js picture onto a 2D canvas */
  function blit(ctx, r, w, h) { ctx.drawImage(r.canvas, r.x, r.y, r.w, r.h, 0, 0, w, h); }

  /* light from a lamp, finger taps and swipes */
  /* a problem: the appliance keeps beeping — little sound waves beside a point, pulsing */
  function beepArcs(scene, cam, now) {
    var b = scene.m.problem && scene.m.problem.beep;
    if (!b || !scene.plugged()) return null;
    var P = cam.project(scene.groupPoint(b.at, b.g)), t = (now % 900) / 900, k = Math.max(0.6, Math.min(1.6, cam.zoom)), out = [];
    for (var i = 0; i < 3; i++) {
      var r = (7 + 6 * i) * k, op = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t * 1.6 - i * 0.22))));
      out.push({ x: P[0], y: P[1], r: r, op: op });
    }
    return out;
  }
  /* a ❓ that pops up over a part (it didn't work!): it grows quickly with a little bounce, floats up and fades */
  function qPop(scene, cam, f, now) {
    var t = Math.min(1, (now - f.t0) / f.dur), p = cam.project(scene.partPoint(f.act.part));
    var u = Math.min(1, t / 0.18), k = u < 1 ? Math.sin(u * Math.PI * 0.62) / Math.sin(Math.PI * 0.62) * (1 + 0.18 * Math.sin(u * Math.PI)) : 1;
    return { x: p[0] + 6, y: p[1] - 16 - 10 * t, s: 28 * k, op: t > 0.7 ? (1 - t) / 0.3 : 1 };
  }
  function drawFx(scene, cam, now) {
    var out = '', m = scene.m, arcs = beepArcs(scene, cam, now || performance.now());
    if (arcs) arcs.forEach(function (a) {
      [-1, 1].forEach(function (sd) {
        var a0 = sd > 0 ? -0.6 : Math.PI - 0.6, a1 = a0 + 1.2;
        out += '<path class="h3d-beep" d="M' + f1(a.x + a.r * Math.cos(a0)) + ',' + f1(a.y + a.r * Math.sin(a0)) + 'A' + f1(a.r) + ',' + f1(a.r) + ' 0 0 1 ' + f1(a.x + a.r * Math.cos(a1)) + ',' + f1(a.y + a.r * Math.sin(a1)) + '" opacity="' + f1(a.op) + '"/>';
      });
    });
    scene.fx.forEach(function (f) {
      var t = Math.min(1, (now - f.t0) / f.dur), a = f.act;
      if (a.fx === 'q') { var Q = qPop(scene, cam, f, now); out += '<text x="' + f1(Q.x) + '" y="' + f1(Q.y) + '" font-size="' + f1(Math.max(1, Q.s)) + '" text-anchor="middle" dominant-baseline="central" opacity="' + f1(Q.op) + '" pointer-events="none" style="font-family:Apple Color Emoji,Segoe UI Emoji,Noto Color Emoji,sans-serif">❓</text>'; return; }
      if (a.fx === 'tap') {
        var p = cam.project(scene.groupPoint(a.at, a.g));
        out += '<circle class="h3d-ring" cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + f1(4 + 18 * t) + '" opacity="' + f1(1 - t) + '"/>'
          + '<circle class="h3d-finger" cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + f1(t < 0.35 ? 9 - 6 * t : 7) + '" opacity="' + f1(t > 0.7 ? (1 - t) / 0.3 : 1) + '"/>';
      } else if (a.fx === 'swipe') {
        var u = ease(Math.min(1, t / 0.8)), A = cam.project(scene.groupPoint(a.from, a.g)), B = cam.project(scene.groupPoint(a.to, a.g));
        var P = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u], T = [A[0] + (B[0] - A[0]) * Math.max(0, u - 0.35), A[1] + (B[1] - A[1]) * Math.max(0, u - 0.35)];
        var op = t > 0.8 ? (1 - t) / 0.2 : 1;
        out += '<path class="h3d-trail" d="M' + f1(T[0]) + ',' + f1(T[1]) + 'L' + f1(P[0]) + ',' + f1(P[1]) + '" opacity="' + f1(op * 0.9) + '"/>'
          + '<circle class="h3d-finger" cx="' + f1(P[0]) + '" cy="' + f1(P[1]) + '" r="8" opacity="' + f1(op) + '"/>';
      }
    });
    return out;
  }
  var DEFS = '<defs><radialGradient id="h3dSteam"><stop offset="0" stop-color="#c9d0d7" stop-opacity=".95"/><stop offset=".6" stop-color="#bcc4cc" stop-opacity=".6"/><stop offset="1" stop-color="#b4bcc5" stop-opacity="0"/></radialGradient><radialGradient id="h3dCoffee"><stop offset="0" stop-color="#965c30"/><stop offset=".55" stop-color="#60381a" stop-opacity=".9"/><stop offset="1" stop-color="#60381a" stop-opacity="0"/></radialGradient><radialGradient id="h3dDrop"><stop offset="0" stop-color="#78bef5"/><stop offset=".55" stop-color="#4696e1" stop-opacity=".85"/><stop offset="1" stop-color="#4696e1" stop-opacity="0"/></radialGradient><radialGradient id="h3dGlow"><stop offset="0" stop-color="#ffe27a" stop-opacity=".85"/><stop offset=".45" stop-color="#ffd24a" stop-opacity=".35"/><stop offset="1" stop-color="#ffd24a" stop-opacity="0"/></radialGradient>'
    + '<radialGradient id="h3dGlowW"><stop offset="0" stop-color="#ffffff" stop-opacity="1"/><stop offset=".3" stop-color="#f4f8ff" stop-opacity=".75"/><stop offset="1" stop-color="#e8f0ff" stop-opacity="0"/></radialGradient></defs>';

  /* what a motion's value will be once it stops moving */
  function willBe(sc, k) { var a = sc.anim[k]; if (!a) return sc.val[k]; return a.next && a.next.length ? a.next[a.next.length - 1] : a.to; }
  /* → true when doing this action now would change nothing: it is already open / plugged in / at the top… */
  function noEffect(sc, a) {
    if (a.noop) return a.noop(sc);
    if (a.if && !a.if(sc)) return true;
    if (a.m && sc.m.motions[a.m]) {
      var v = willBe(sc, a.m);
      if (a.to === 0 || a.to === 1) return Math.abs(v - a.to) < 0.02;
      if (a.to === 'up') return v >= (a.max || 1) - 1e-6;
      if (a.to === 'down') return v <= 1e-6;
    }
    if (a.fx === 'timer') {
      var t = sc.state[a.key] || 0;
      if (a.set != null) return Math.abs(t - a.set) < 0.5;
      if (a.add < 0) return t <= 0;
      if (a.add > 0) return t >= (a.max || 1e9);
    }
    return false;
  }
  function actionsOf(model, id) {
    return (model.parts[id].can || []).map(function (a) { return typeof a === 'string' ? { v: a } : a; });
  }

  /* ══ TV programmes ════════════════════════════════════════════════════════
     Each TV channel shows a scene: people talking, a band playing, sports, the news. The scenes are made at
     random when a channel is first shown (who is in them and which programme each channel has), with the
     characters of house-character.js (load it before this file). Without it, the channels show the scenes
     with simple figures. A scene is drawn once into a hidden SVG and the TV screen shows it with <use>, so the
     picture moves on its own without redrawing the 3D view.
       House3D.tv.programme(channel) → { id, label }   House3D.tv.TYPES → the kinds of programme */
  var TV = (function () {
    var W = 640, H = 360, FPS = 8, host = null, chans = {}, timer = 0;
    var rint = function (n) { return Math.floor(Math.random() * n); };
    var pickOne = function (a) { return a[rint(a.length)]; };
    var HC = function () { return global.HouseCharacter || null; };
    var COLS = ['#CC0000', '#0066CC', '#00CC66', '#FFCC00', '#660066', '#FF6600', '#000066', '#666666', '#FFFFFF', '#000000', '#CC6600', '#00CCCC', '#FF66CC', '#666600'];

    /* someone at random: body, face, hair and clothes */
    function person(o) {
      o = o || {};
      var fem = o.bodyType ? o.bodyType === 'female' : Math.random() < 0.5, hc = HC();
      var outfits = hc && hc.OUTFITS ? hc.OUTFITS[fem ? 'female' : 'male'].filter(function (x) { return ['swim', 'bikini', 'formal', 'hooded'].indexOf(x.id) < 0; }) : [{}];
      var out = o.outfit && hc ? hc.OUTFITS[fem ? 'female' : 'male'].filter(function (x) { return x.id === o.outfit; })[0] || pickOne(outfits) : pickOne(outfits);
      var hair = fem ? ['long', 'bob', 'ponytail', 'bun', 'curly', 'braids', 'ringlets', 'afro', 'pigtails'] : ['short', 'sidepart', 'buzz', 'crew', 'curly', 'afro', 'pompadour', 'dreadlocks', 'bald'];
      var d = {
        name: o.name || 'Someone', bodyType: fem ? 'female' : 'male', skin: 1 + rint(6), eyeColor: 1 + rint(16),
        hairColor: pickOne(['1-0', '3-0', '4-0', '5-0', '6-0', '7-0', '8-0', '5-7', '7-77', 'grey']), hairStyle: pickOne(hair),
        facialHair: fem ? 'none' : pickOne(['none', 'none', 'none', 'stubble', 'moustache', 'goatee', 'beard']),
        height: 2 + rint(3), weight: 2 + rint(3), mouth: 'smile',
        upperGarment: out.upperGarment || 'tshirt', lowerGarment: out.lowerGarment === undefined ? 'jeans' : out.lowerGarment, footwear: out.footwear || 'sneakers',
        upperColor: pickOne(COLS), lowerColor: pickOne(['#000066', '#666666', '#000000', '#663300', '#CCCC66', '#0066CC']),
        accessories: out.tie ? ['tie'] : []
      };
      return Object.assign(d, o.data || {});
    }
    /* a pose from house-character.js's list, on a copy */
    function posed(d, pose, extra) {
      var hc = HC(), c = JSON.parse(JSON.stringify(d));
      if (hc) c = pose ? hc.applyPose(hc.normalize(c), pose) : hc.normalize(c);
      if (extra) {
        Object.keys(extra).forEach(function (k) { if (k !== 'joints') c[k] = extra[k]; });
        if (extra.joints) c.joints = Object.assign({}, c.joints || {}, extra.joints);
      }
      return c;
    }
    /* one character drawn on the stage (600 × 590, the floor at y 550, the middle at x 300); placed so its feet are at (x, y) */
    var drawn = {};
    function figure(d, x, y, k, flip) {
      var hc = HC(), key = JSON.stringify(d), svg = drawn[key];
      if (svg == null) {
        if (hc) { try { svg = hc.render(d).replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<title>[\s\S]*?<\/title>/, ''); } catch (e) { svg = ''; } }
        else svg = stick(d);
        drawn[key] = svg;
      }
      return '<g transform="translate(' + f1(flip ? x + 300 * k : x - 300 * k) + ' ' + f1(y - 550 * k) + ') scale(' + (flip ? -k : k) + ' ' + k + ')">' + svg + '</g>';   /* flip: facing the other way */
    }
    /* without house-character.js: a simple figure in the person's colours */
    function stick(d) {
      var top = d.upperColor || '#0066CC', leg = d.lowerColor || '#333', skin = ['#f7e0d2', '#f0cdb0', '#deb08a', '#bf8a5e', '#8e5d3d', '#553625'][(d.skin || 3) - 1];
      return '<rect x="270" y="300" width="60" height="110" rx="20" fill="' + top + '"/><rect x="278" y="400" width="18" height="150" rx="8" fill="' + leg + '"/><rect x="304" y="400" width="18" height="150" rx="8" fill="' + leg + '"/>'
        + '<circle cx="300" cy="262" r="34" fill="' + skin + '"/><rect x="246" y="306" width="16" height="100" rx="8" fill="' + top + '"/><rect x="338" y="306" width="16" height="100" rx="8" fill="' + top + '"/>';
    }
    var MOUTHS = ['ai', 'e', 'o', 'cdg', 'mbp', 'ai', 'u', 'rest'];
    /* a running stride at phase p (radians): hips swing opposite, each knee folds most as its leg swings through,
       the foot follows; the arms swing against the legs */
    function runLegs(p, more) {
      var sL = Math.sin(p), cL = Math.cos(p), sR = -sL, cR = -cL;
      var leg = function (s, c) { return { hip: f1(15 + 45 * s), knee: f1(-12 - 78 * (0.5 + 0.5 * c)), ankle: f1(72 + 14 * s) }; };
      var L = leg(sL, cL), R = leg(sR, cR);
      return Object.assign({ joints: { torso: -12, hipL: L.hip, kneeL: L.knee, ankleL: L.ankle, hipR: R.hip, kneeR: R.knee, ankleR: R.ankle,
        shoulderL: f1(-55 * sL), elbowL: 85, shoulderR: f1(55 * sL), elbowR: 85 } }, more || {});
    }

    /* ── backgrounds ── */
    var BG = {
      cafe: '<rect width="640" height="360" fill="#e8d9c0"/><rect y="250" width="640" height="110" fill="#b98a55"/><rect x="40" y="40" width="150" height="120" fill="#bfe3f5" stroke="#8a6a44" stroke-width="8"/><path d="M115,40V160M40,100H190" stroke="#8a6a44" stroke-width="5"/>'
        + '<rect x="470" y="60" width="120" height="70" fill="#f4f1e8" stroke="#8a6a44" stroke-width="5"/><path d="M485,80h90M485,95h70M485,110h80" stroke="#666" stroke-width="4"/><circle cx="560" cy="230" r="34" fill="#4f9a55"/><rect x="545" y="240" width="30" height="40" fill="#a0522d"/>',
      stage: '<rect width="640" height="360" fill="#16121f"/><path d="M80,0L20,300H200ZM320,0L240,300H400ZM560,0L440,300H620Z" fill="#ffe9a8" opacity=".12"/><rect y="300" width="640" height="60" fill="#3a2b20"/><path d="M0,300H640" stroke="#6b5240" stroke-width="4"/>'
        + '<circle cx="80" cy="8" r="10" fill="#ff5a5a"/><circle cx="320" cy="8" r="10" fill="#5ab0ff"/><circle cx="560" cy="8" r="10" fill="#ffd25a"/>',
      field: '<rect width="640" height="360" fill="#8fd0f5"/><rect y="120" width="640" height="40" fill="#5a6a7a"/><path d="M0,120h640" stroke="#3a4652" stroke-width="3"/><rect y="160" width="640" height="200" fill="#4caf50"/>'
        + '<path d="M0,200H640M0,250H640M0,310H640" stroke="#58bd5c" stroke-width="22"/><path d="M520,170V285M600,165V285M520,170L600,165" stroke="#fff" stroke-width="6" fill="none"/><path d="M520,170L600,165L600,285L520,285Z" fill="#fff" opacity=".18"/>',
      court: '<rect width="640" height="360" fill="#3a4a6a"/><rect y="230" width="640" height="130" fill="#d79c5a"/><path d="M0,250H640M0,290H640M0,330H640" stroke="#c98b4a" stroke-width="2"/><path d="M80,360Q320,250 560,360" stroke="#fff" stroke-width="4" fill="none"/>'
        + '<rect x="555" y="40" width="10" height="200" fill="#555"/><rect x="500" y="50" width="70" height="50" fill="#fff" stroke="#c33" stroke-width="3"/><ellipse cx="520" cy="102" rx="20" ry="5" fill="none" stroke="#ff6a00" stroke-width="4"/><path d="M502,104L510,132H530L538,104" stroke="#fff" fill="none" stroke-width="2"/>',
      track: '<rect width="640" height="360" fill="#9fd4f2"/><rect y="90" width="640" height="80" fill="#6b7a8a"/><path d="M0,110h640M0,130h640M0,150h640" stroke="#8a98a6" stroke-width="6" stroke-dasharray="6 10"/><rect y="170" width="640" height="190" fill="#c8503c"/>'
        + '<path d="M0,210H640M0,260H640M0,315H640" stroke="#f2e6dc" stroke-width="3"/>',
      news: '<rect width="640" height="360" fill="#16325c"/><rect x="390" y="40" width="210" height="130" fill="#0d1f3a" stroke="#6fa8ff" stroke-width="3"/><path d="M400,160V110h20v-30h25v50h20v-70h30v80h25v-40h25v60h20Z" fill="#6fa8ff" opacity=".7"/><circle cx="560" cy="70" r="14" fill="#ffd25a"/>'
        + '<path d="M0,40H330" stroke="#2c5a9c" stroke-width="40" opacity=".35"/>'
    };
    var NEWS_BAR = '<rect y="300" width="640" height="44" fill="#c81e2c"/><rect x="0" y="300" width="120" height="44" fill="#fff"/><text x="60" y="330" font-family="Helvetica, Arial, sans-serif" font-size="24" font-weight="800" text-anchor="middle" fill="#c81e2c">NEWS</text>';

    /* ── programmes: who is in them and how they move (frame i of n) ── */
    var TYPES = {
      talk: { label: 'two people talking', n: 32, make: function () {
        var a = person(), b = person(), A = [], B = [];
        for (var i = 0; i < 32; i++) {
          var aTalk = i < 16, m = MOUTHS[i % MOUTHS.length], g = (i >> 2) % 2;
          A.push(posed(a, null, { torsoOrientation: 30, pelvisOrientation: 30, head: 'right', mouth: aTalk ? m : 'smile', headNod: aTalk ? 0 : (i % 8 < 4 ? 5 : 0),
            joints: aTalk && g ? { shoulderL: -28, elbowL: 100 } : {} }));
          B.push(posed(b, null, { torsoOrientation: -30, pelvisOrientation: -30, head: 'left', mouth: aTalk ? 'smile' : m, headNod: aTalk ? (i % 8 < 4 ? 5 : 0) : 0,
            joints: !aTalk && g ? { shoulderR: 28, elbowR: -100 } : {} }));
        }
        return function (i) { return BG.cafe + figure(A[i], 230, 345, 0.52) + figure(B[i], 410, 345, 0.52); };
      } },
      band: { label: 'a band playing', n: 16, make: function () {
        /* the drummer at the back on a riser, out of the singer's way; the others along the front */
        var G = person({ data: { held: { left: 'electricguitar', right: null }, headwear: 'headband', accessories: [] } });
        var gJ = { root: 0, pelvis: 4, torso: -17, neck: 23, shoulderL: -3, elbowL: -93, wristL: -95, shoulderR: 31, elbowR: -114, wristR: 17, hipL: -15, kneeL: 22, ankleL: -83, hipR: 9, kneeR: -21, ankleR: 78 };
        var vJ = { root: 0, pelvis: 3, torso: 2, neck: -7, shoulderL: 14, elbowL: 96, wristL: 22, shoulderR: 49, elbowR: 105, wristR: 65, hipL: -3, kneeL: -1, ankleL: -76, hipR: -1, kneeR: -4, ankleR: 75 };
        var V = person({ bodyType: 'female', data: { upperGarment: 'gown', lowerGarment: null, footwear: 'heels', held: { left: 'violinbow', right: 'violin' }, heldLeftGrip: -45, heldRightGrip: 45, thumbFlipR: true, accessories: [] } });
        var D = person({ data: { prop: 'drums', held: { left: 'drumstick', right: 'drumstick' }, accessories: [] } });
        var S = person({ data: { held: { left: null, right: 'microphone' }, accessories: [] } }), out = { g: [], v: [], d: [], s: [] };
        for (var i = 0; i < 16; i++) {
          var p = i / 8 * Math.PI * 2, sn = Math.sin(p), hit = Math.sin(p * 2);
          out.g.push(posed(G, null, { torsoOrientation: -30, pelvisOrientation: -5, head: 'front', mouth: 'grin', joints: Object.assign({}, gJ, { wristR: f1(8 + 18 * Math.sin(p * 2)), elbowR: f1(-114 + 6 * Math.sin(p * 2)) }) }));
          /* the bow goes smoothly across the strings and back: the whole arm moves, the wrist leads */
          out.v.push(posed(V, null, { torsoOrientation: -20, head: 'front', mouth: 'rest', eyes: 'closed', headNod: f1(3 * sn),
            joints: Object.assign({}, vJ, { shoulderL: f1(14 + 9 * sn), elbowL: f1(81 + 22 * sn), wristL: f1(22 - 14 * Math.cos(p)) }) }));
          /* sticks up and down, the two hands taking turns */
          out.d.push(posed(D, 'chair', { mouth: 'grin', joints: { shoulderL: f1(15 + 25 * hit), elbowL: f1(55 + 15 * hit), shoulderR: f1(15 - 25 * hit), elbowR: f1(55 - 15 * hit), neck: f1(4 * hit) } }));
          out.s.push(posed(S, null, { mouth: MOUTHS[i % MOUTHS.length], eyes: i % 8 < 4 ? 'closed' : 'open', joints: { shoulderR: 22, elbowR: -128, shoulderL: f1(-50 - 12 * sn), elbowL: -20 } }));
        }
        var riser = '<rect x="430" y="296" width="170" height="22" fill="#2a2030"/><rect x="430" y="296" width="170" height="4" fill="#54405e"/>';
        return function (i) { return BG.stage + riser + figure(out.d[i], 528, 298, 0.38) + figure(out.g[i], 90, 345, 0.46) + figure(out.v[i], 400, 348, 0.44) + figure(out.s[i], 240, 352, 0.48); };
      } },
      soccer: { label: 'a football (soccer) match', n: 24, make: function () {
        var a = person({ data: { upperGarment: 'tshirt', lowerGarment: 'shorts', footwear: 'sneakers', upperColor: '#CC0000', accessories: [] } });
        var k = person({ data: { upperGarment: 'tshirt', lowerGarment: 'shorts', footwear: 'sneakers', upperColor: '#FFCC00', accessories: ['glovesL', 'glovesR'] } });
        var A = [], K = [];
        for (var i = 0; i < 24; i++) {
          A.push(i < 12 ? posed(a, 'running', runLegs(i / 6 * Math.PI * 2)) : posed(a, i < 15 ? 'kick' : 'running', i < 15 ? {} : runLegs(0)));
          K.push(posed(k, i < 14 ? 'standing' : 'reaching', { head: 'left', mouth: i < 14 ? 'rest' : 'o', joints: i < 14 ? { shoulderL: -40, shoulderR: 40, hipL: -15, hipR: 15 } : {} }));
        }
        return function (i) {
          var ax = Math.min(330, 90 + i * 20), bx = i < 13 ? ax + 40 : Math.min(585, ax + 40 + (i - 13) * 28), by = i < 13 ? 330 : 330 - Math.sin(Math.min(1, (i - 13) / 9) * Math.PI) * 60;
          return BG.field + figure(K[i], 565, 285, 0.36) + figure(A[i], ax, 335, 0.42, true)   /* facing the goal, on the right */
            + '<circle cx="' + bx + '" cy="' + f1(by) + '" r="9" fill="#fff" stroke="#222" stroke-width="2"/><path d="M' + (bx - 4) + ',' + f1(by - 3) + 'l4,3l4,-3" stroke="#222" stroke-width="2" fill="none"/>';
        };
      } },
      basketball: { label: 'a basketball game', n: 16, make: function () {
        var a = person({ data: { upperGarment: 'tank', lowerGarment: 'shorts', footwear: 'sneakers', upperColor: '#0066CC', accessories: [] } });
        var b = person({ data: { upperGarment: 'tank', lowerGarment: 'shorts', footwear: 'sneakers', upperColor: '#CC0000', accessories: [] } });
        var A = [], B = [];
        for (var i = 0; i < 16; i++) {
          /* dribbling with the left hand (on the right of the picture), the ball under it */
          var d = Math.cos(i / 4 * Math.PI * 2);
          A.push(posed(a, null, { torsoOrientation: 30, head: 'right', mouth: 'mbp', joints: { shoulderL: f1(-38 + 10 * d), elbowL: f1(35 + 25 * d), hipL: -10, kneeL: 20, hipR: 10, kneeR: -20 } }));
          B.push(posed(b, 'em_ecstasy', { torsoOrientation: -30, head: 'left', mouth: 'o', held: { left: null, right: null } }));
        }
        return function (i) {
          var d = Math.cos(i / 4 * Math.PI * 2), by = f1(300 - 50 * (0.5 + 0.5 * d));
          return BG.court + figure(A[i], 250, 340, 0.5) + figure(B[i], 420, 340, 0.5) + '<circle cx="296" cy="' + by + '" r="14" fill="#ff6a00" stroke="#222" stroke-width="2"/><path d="M282,' + by + 'h28M296,' + f1(by - 14) + 'v28" stroke="#222" stroke-width="1.6"/>';
        };
      } },
      running: { label: 'a running race', n: 24, fps: 12, make: function () {
        var R = [person({ data: { upperGarment: 'tank', lowerGarment: 'shorts', footwear: 'sneakers', accessories: [] } }), person({ bodyType: 'female', data: { upperGarment: 'sportstop', lowerGarment: 'shorts', footwear: 'sneakers', accessories: [] } })];
        /* a smooth stride: 8 frames a step cycle, legs and arms swinging opposite, the knee folding as the leg comes through */
        var F = R.map(function (p, r) { var o = []; for (var i = 0; i < 24; i++) o.push(posed(p, 'running', runLegs((i / 8 + r * 0.37) * Math.PI * 2, { mouth: 'o' }))); return o; });
        return function (i) {
          var shift = (i * 26) % 160, marks = '', b = function (r) { return f1(-5 * Math.abs(Math.cos((i / 8 + r * 0.37) * Math.PI * 2))); };
          for (var x = -shift; x < 640; x += 160) marks += '<rect x="' + (x + 60) + '" y="195" width="6" height="14" fill="#f2e6dc"/><rect x="' + (x + 60) + '" y="300" width="6" height="14" fill="#f2e6dc"/>';
          return BG.track + marks + figure(F[0][i], 260, 250 + +b(0), 0.42, true) + figure(F[1][i], 380, 345 + +b(1), 0.5, true);   /* running to the right */
        };
      } },
      game: { label: 'a video game', n: 64, fps: 12, make: function () {
        /* an old-style platform game: a little knight runs through a castle at night, jumps over slimes, coins spin */
        var px = function (rows, pal, x, y, k, flip) {
          var o = '', w = rows[0].length;
          rows.forEach(function (r, j) { for (var i = 0; i < w; i++) { var c = r[i]; if (c === '.') continue;
            o += '<rect x="' + (x + (flip ? w - 1 - i : i) * k) + '" y="' + (y + j * k) + '" width="' + k + '" height="' + k + '" fill="' + pal[c] + '"/>'; } });
          return o;
        };
        var PAL = { K: '#1a1420', H: '#b8c2cc', h: '#7d8894', V: '#2a2440', S: '#f0c090', R: '#d8343c', B: '#3c64c8', Y: '#f0c838', L: '#6a4a2a', W: '#e8eef4' };
        var BODY = ['....KKKK....', '...KHHHHK...', '..KHHHHHhK..', '..KHVVVVhK..', '..KHSSVShK..', '...KSSSSK...', '.RRKBBBBK...', 'RRKBBBBBBKW.', 'R..KBYYBK.W.', '...KBBBBKW..', '...KBBBBK...'];
        var LEGS = [['....LL.LL...', '...LL...LL..', '..KK.....KK.'], ['....LLLL....', '....LLLL....', '....KK.KK...'], ['...LL..LL...', '..LL....L...', '.KK.....KK..']];
        var SLIME = [['...GGGG...', '..GGGGGG..', '.GgWGGWgG.', '.GgKGGKgG.', 'GGGGGGGGGG', 'GGGGGGGGGG'], ['..........', '...GGGG...', '.GGGGGGGG.', 'GgWGGGGWgG', 'GgKGGGGKgG', 'GGGGGGGGGG']];
        var SPAL = { G: '#58c048', g: '#2f8a2a', W: '#ffffff', K: '#1a1420' };
        var COIN = [['.YYYY.', 'YyYYyY', 'YyYYyY', 'YyYYyY', 'YyYYyY', '.YYYY.'], ['.YY.', 'YyyY', 'YyyY', 'YyyY', 'YyyY', '.YY.'], ['YY', 'yy', 'yy', 'yy', 'yy', 'YY']];
        var CPAL = { Y: '#f8d838', y: '#c89818' };
        var LOOP = 256, GY = 292;
        /* text in the 5 × 7 pixel font (PIX): k = the size of one pixel */
        var pixText = function (t, x, y, k, col) {
          var o = '<g fill="' + col + '">';
          String(t).split('').forEach(function (ch, n) {
            (PIX[ch] || PIX[' ']).forEach(function (row, r) { for (var c = 0; c < 5; c++) if (row[c] === '1') o += '<rect x="' + (x + (n * 6 + c) * k) + '" y="' + (y + r * k) + '" width="' + k + '" height="' + k + '"/>'; });
          });
          return o + '</g>';
        };   /* the level repeats every 256 px; the floor */
        var brick = function (x, y, w, h) {
          var o = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#6a6278"/>';
          for (var r = 0; r * 12 < h; r++) for (var c = -1; c * 24 < w; c++) {
            var bx = x + c * 24 + (r % 2 ? 12 : 0); o += '<rect x="' + Math.max(x, bx + 1) + '" y="' + (y + r * 12 + 1) + '" width="' + Math.max(0, Math.min(22, x + w - bx - 1)) + '" height="10" fill="#8a82a0"/>';
          }
          return o;
        };
        return function (i) {
          var off = (i * 8) % LOOP, far = (i * 4) % 256, o = '<rect width="640" height="360" fill="#141a3c"/><rect y="150" width="640" height="210" fill="#20285a"/>';
          o += '<circle cx="520" cy="70" r="30" fill="#f4eccc"/><circle cx="532" cy="62" r="26" fill="#141a3c"/>';   /* the moon */
          for (var s = 0; s < 18; s++) o += '<rect x="' + ((s * 97) % 640) + '" y="' + ((s * 53) % 140) + '" width="3" height="3" fill="#e8e8ff"/>';
          for (var c = -1; c < 4; c++) {   /* a castle far away, moving slowly (every 256 px: the loop has no jump) */
            var cx = c * 256 - far + 60;
            o += '<path d="M' + cx + ',230V150h20v-12h12v12h16v-40h-6v-14h40v14h-6v40h16v-12h12v12h20v80Z" fill="#2c2452"/><rect x="' + (cx + 76) + '" y="120" width="6" height="10" fill="#f8d060"/>';
          }
          for (var t = -1; t < 4; t++) {   /* the level: floor, a raised step and a floating platform, every 256 px */
            var x = t * LOOP - off;
            o += brick(x, GY, LOOP, 70) + '<rect x="' + x + '" y="' + GY + '" width="' + LOOP + '" height="4" fill="#b0a8c8"/>';
            o += brick(x + 150, 210, 72, 24) + '<rect x="' + (x + 150) + '" y="210" width="72" height="3" fill="#b0a8c8"/>';
            o += '<rect x="' + (x + 40) + '" y="246" width="6" height="46" fill="#5a4a3a"/><rect x="' + (x + 36) + '" y="240" width="14" height="8" fill="#e8c858"/><rect x="' + (x + 41) + '" y="' + (226 + (i % 2) * 2) + '" width="4" height="12" fill="#ff8a2a"/>';   /* a candle */
            var cf = COIN[[0, 1, 2, 1][i % 4]], cw = cf[0].length * 3;
            [170, 192].forEach(function (cx2) { o += px(cf, CPAL, x + cx2 - cw / 2 + 9, 180, 3); });
            o += px(SLIME[(i >> 1) % 2], SPAL, x + 96 - ((i * 2) % 16), GY - 18, 3);
          }
          /* the knight: runs, and jumps when a slime comes near */
          var hx = 180, phase = (i * 8 + 180) % LOOP, jump = phase > 60 && phase < 130, hy = GY - 42;
          if (jump) hy -= Math.sin((phase - 60) / 70 * Math.PI) * 70;
          o += px(BODY, PAL, hx, hy, 3) + px(jump ? LEGS[1] : LEGS[[0, 2][(i >> 1) % 2]], PAL, hx, hy + 33, 3);
          /* the score along the top */
          o += '<rect width="640" height="30" fill="#000" opacity=".6"/>' + pixText('SCORE 004200', 16, 8, 2, '#ffffff') + pixText('STAGE 1-2', 290, 8, 2, '#f8d838') + pixText('♥ ♥ ♥', 540, 8, 2, '#ff4a5a');
          return o;
        };
      } },

      /* photos (the laptop): someone on holiday at a beach, in the mountains, in a city… one picture each */
      photo: { label: 'a photo', n: 1, still: true, make: function (k) {
        var sky = function (a, b) { return '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient></defs><rect width="640" height="360" fill="url(#sky)"/>'; };
        var pine = function (x, y, h, col) { return '<path d="M' + x + ',' + (y - h) + 'L' + (x - h * 0.35) + ',' + y + 'H' + (x + h * 0.35) + 'Z" fill="' + col + '"/><rect x="' + (x - 3) + '" y="' + y + '" width="6" height="' + (h * 0.15) + '" fill="#5a3a22"/>'; };
        var PLACES = [
          function () { return sky('#5fb7ec', '#bfe6f7') + '<circle cx="540" cy="70" r="34" fill="#fff3b0"/><rect y="170" width="640" height="70" fill="#2a8fc9"/><path d="M0,190h640M0,210h640" stroke="#6cc0ea" stroke-width="3" stroke-dasharray="40 30"/>'
            + '<path d="M0,240Q320,220 640,240V360H0Z" fill="#f2d79b"/><path d="M90,330Q100,250 80,170" stroke="#8a5a32" stroke-width="12" fill="none"/>'
            + '<path d="M80,170q-60,0-80,30M80,170q-40-30-90-20M80,170q30-40 80-30M80,170q50,0 70,40M80,170q0-40 20-60" stroke="#2f8a3a" stroke-width="12" fill="none" stroke-linecap="round"/>'
            + '<path d="M520,330V250" stroke="#666" stroke-width="4"/><path d="M460,252Q520,200 580,252Z" fill="#e8543c"/><path d="M490,252Q520,214 550,252" fill="#fff" opacity=".5"/>'; },
          function () { return sky('#7cc2f0', '#dff1fb') + '<path d="M-20,250L120,90L200,190L320,60L470,230L560,120L680,250Z" fill="#7d8fa6"/>'
            + '<path d="M120,90L95,120H145ZM320,60L290,96H352ZM560,120L540,145H582Z" fill="#fff"/><path d="M0,260Q200,200 400,250T640,240V360H0Z" fill="#5aa84a"/>'
            + pine(500, 300, 90, '#2f6b35') + pine(560, 310, 70, '#2f6b35') + pine(80, 310, 80, '#2f6b35'); },
          function () { return sky('#f59a5a', '#f6d38c') + '<circle cx="320" cy="230" r="70" fill="#ffd27a" opacity=".8"/>'
            + [[20, 120, 90], [120, 80, 140], [230, 100, 60], [420, 90, 170], [520, 120, 110]].map(function (b) {
                var o = '<rect x="' + b[0] + '" y="' + (300 - b[2]) + '" width="' + b[1] + '" height="' + (b[2] + 60) + '" fill="#3a3550"/>';
                for (var wy = 310 - b[2]; wy < 290; wy += 22) for (var wx = b[0] + 10; wx < b[0] + b[1] - 14; wx += 22) o += '<rect x="' + wx + '" y="' + wy + '" width="10" height="12" fill="' + ((wx * 7 + wy) % 3 ? '#ffd76a' : '#5a5470') + '"/>';
                return o; }).join('') + '<rect y="300" width="640" height="60" fill="#555"/><path d="M0,330H640" stroke="#eee" stroke-width="4" stroke-dasharray="30 24"/>'; },
          function () { var o = sky('#cfe3f5', '#f4f9fe') + '<path d="M0,240Q320,210 640,245V360H0Z" fill="#fff"/>' + pine(90, 250, 120, '#2e5d3a') + pine(160, 260, 90, '#2e5d3a') + pine(560, 250, 110, '#2e5d3a');
            o += '<path d="M90,130l-42,40h84ZM560,140l-38,36h76Z" fill="#fff"/><circle cx="480" cy="300" r="34" fill="#fff" stroke="#ccd" stroke-width="2"/><circle cx="480" cy="250" r="24" fill="#fff" stroke="#ccd" stroke-width="2"/><path d="M480,250l14,4-14,4Z" fill="#f28c28"/>';
            for (var f = 0; f < 40; f++) o += '<circle cx="' + ((f * 89) % 640) + '" cy="' + ((f * 47) % 230) + '" r="3" fill="#fff"/>';
            return o; },
          function () { return sky('#8fd0f5', '#e2f4fc') + '<path d="M0,170H640V230H0Z" fill="#3e8f4a"/>' + [40, 110, 180, 470, 540, 610].map(function (x, n) { return pine(x, 210, 70 + (n % 3) * 20, '#2a6b32'); }).join('')
            + '<rect y="215" width="640" height="80" fill="#3c8fd0"/><path d="M60,240h80M300,262h120M480,240h90" stroke="#a5d6f7" stroke-width="3"/><path d="M0,295H640V360H0Z" fill="#8a6a44"/><path d="M0,300H640" stroke="#6e5234" stroke-width="3"/>'; },
          function () { return sky('#f7c46a', '#fbe9b8') + '<circle cx="500" cy="80" r="40" fill="#fff6c4"/><path d="M0,250Q160,200 320,240T640,230V360H0Z" fill="#e7b36a"/>'
            + '<path d="M380,240L460,140L540,240Z" fill="#d9a25a"/><path d="M460,140L540,240H500Z" fill="#c08848"/>'; }
        ];
        var order = PHOTO_ORDER || (PHOTO_ORDER = PLACES.map(function (_, i) { return i; }).sort(function () { return Math.random() - 0.5; }));
        var place = PLACES[order[k % PLACES.length]], two = Math.random() < 0.4;
        var A = person({ data: { accessories: [] } }), B = person({ data: { accessories: [] } });
        var pa = posed(A, Math.random() < 0.5 ? 'em_ecstasy' : null, { mouth: 'grin' }), pb = posed(B, null, { mouth: 'grin' });
        var date = '2026/0' + (3 + (k % 6)) + '/' + (10 + k * 3);
        return function () {
          return place() + (two ? figure(pb, 250, 350, 0.5) + figure(pa, 390, 352, 0.5) : figure(pa, 320, 352, 0.52))
            + '<text x="620" y="345" font-family="Courier New, monospace" font-size="16" font-weight="700" fill="#ff9a3c" text-anchor="end">' + date + '</text>';
        };
      } },
      /* the phone's home screen: pages of apps and widgets */
      home: { label: 'a home screen', n: 1, still: true, w: 360, h: 740, make: function (k) {
        var FONT = 'font-family="Helvetica, Arial, sans-serif"', EMOJI = 'font-family="Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif"';
        var WALL = [['#3a3f8f', '#c05a8a'], ['#1f6f8b', '#99d4c8'], ['#5b3a8f', '#f0a35c']][k % 3];
        var app = function (x, y, e, name, col) {
          return '<rect x="' + x + '" y="' + y + '" width="62" height="62" rx="15" fill="' + col + '"/><text x="' + (x + 31) + '" y="' + (y + 33) + '" font-size="34" text-anchor="middle" dominant-baseline="central" ' + EMOJI + '>' + e + '</text>'
            + (name ? '<text x="' + (x + 31) + '" y="' + (y + 80) + '" font-size="12" fill="#fff" text-anchor="middle" ' + FONT + '>' + name + '</text>' : '');
        };
        var grid = function (apps, y0) { return apps.map(function (a, n) { return app(27 + (n % 4) * 80, y0 + Math.floor(n / 4) * 100, a[0], a[1], a[2]); }).join(''); };
        var widget = function (x, y, w, h, inner) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="22" fill="#fff" fill-opacity=".22"/>' + inner; };
        var o = '<defs><linearGradient id="wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + WALL[0] + '"/><stop offset="1" stop-color="' + WALL[1] + '"/></linearGradient></defs>'
          + '<rect width="360" height="740" fill="url(#wall)"/>'
          + '<text x="28" y="34" font-size="16" font-weight="700" fill="#fff" ' + FONT + '>9:41</text>'
          + '<rect x="290" y="22" width="30" height="14" rx="4" fill="none" stroke="#fff" stroke-width="2"/><rect x="293" y="25" width="20" height="8" rx="2" fill="#fff"/><rect x="321" y="26" width="3" height="6" fill="#fff"/>'
          + '<path d="M258,36h4v-4h-4zM265,36h4v-8h-4zM272,36h4v-12h-4z" fill="#fff"/>';
        var P = [
          [['📧', 'Mail', '#4a8cf0'], ['📅', 'Calendar', '#ffffff'], ['🖼️', 'Photos', '#ffffff'], ['🗺️', 'Maps', '#8fd48a'], ['⛅', 'Weather', '#5aa8f0'], ['⏰', 'Clock', '#222222'], ['📝', 'Notes', '#ffd84a'], ['🎵', 'Music', '#f0506e'],
            ['🎬', 'Videos', '#333333'], ['📚', 'Books', '#f08a3a'], ['🧮', 'Calculator', '#555555'], ['⚙️', 'Settings', '#9aa0a8'], ['📁', 'Files', '#3a7ad8'], ['🎙️', 'Podcasts', '#9a4ad8'], ['📰', 'News', '#e84a4a'], ['🛒', 'Shopping', '#2fb07a']],
          null,
          [['🎮', 'Games', '#6a4ad8'], ['🧩', 'Puzzles', '#f0c04a'], ['♟️', 'Chess', '#d8d0c0'], ['🏃', 'Fitness', '#3ac06a'], ['❤️', 'Health', '#ffffff'], ['🍳', 'Recipes', '#f0a04a'], ['📖', 'Dictionary', '#2a5ab0'], ['🌐', 'Translate', '#4a9af0'],
            ['🏦', 'Bank', '#1a4a8a'], ['🚕', 'Taxi', '#f8d030'], ['✈️', 'Travel', '#4ac0e8'], ['🎟️', 'Tickets', '#e85a8a']]
        ][k % 3];
        if (P) o += grid(P, 70);
        else {   /* widgets: a clock, the weather, the calendar, then some apps */
          o += widget(24, 60, 312, 150, '<text x="180" y="135" font-size="72" font-weight="300" fill="#fff" text-anchor="middle" ' + FONT + '>10:08</text><text x="180" y="180" font-size="17" fill="#fff" text-anchor="middle" ' + FONT + '>Wednesday, November 25</text>')
            + widget(24, 228, 148, 148, '<text x="54" y="285" font-size="44" text-anchor="middle" dominant-baseline="central" ' + EMOJI + '>☀️</text><text x="150" y="292" font-size="38" font-weight="600" fill="#fff" text-anchor="end" ' + FONT + '>24°</text><text x="44" y="345" font-size="15" fill="#fff" ' + FONT + '>Sunny · Miami</text>')
            + widget(188, 228, 148, 148, '<text x="206" y="262" font-size="14" font-weight="700" fill="#ffd0d0" ' + FONT + '>WED 25</text><text x="206" y="300" font-size="15" fill="#fff" ' + FONT + '>English class</text><text x="206" y="322" font-size="13" fill="#fff" fill-opacity=".8" ' + FONT + '>6:30 – 8:00 PM</text><text x="206" y="352" font-size="13" fill="#fff" fill-opacity=".8" ' + FONT + '>+ 2 more</text>')
            + grid([['📷', 'Camera', '#555555'], ['💬', 'Messages', '#3ac06a'], ['🖼️', 'Photos', '#ffffff'], ['🗺️', 'Maps', '#8fd48a']], 400);
        }
        o += [0, 1, 2].map(function (d) { return '<circle cx="' + (164 + d * 16) + '" cy="610" r="4.5" fill="#fff" fill-opacity="' + (d === k % 3 ? 1 : 0.4) + '"/>'; }).join('')
          + '<rect x="14" y="630" width="332" height="94" rx="30" fill="#fff" fill-opacity=".25"/>'
          + [['📞', '#3ac06a'], ['💬', '#3ac06a'], ['🌐', '#4a8cf0'], ['📷', '#555555']].map(function (a, n) { return app(37 + n * 76, 646, a[0], '', a[1]); }).join('');
        return function () { return o; };
      } },
      news: { label: 'the news', n: 32, make: function () {
        var a = person({ outfit: 'office', data: { prop: 'desk' } }), A = [];
        for (var i = 0; i < 32; i++) A.push(posed(a, null, { mouth: i % 16 < 12 ? MOUTHS[i % MOUTHS.length] : 'smile', headNod: i % 16 === 13 ? 6 : 0, joints: i % 16 < 8 ? { shoulderR: 26, elbowR: -97 } : {} }));
        return function (i) { return BG.news + figure(A[i], 200, 400, 0.62) + NEWS_BAR; };
      } }
    };
    var ORDER = ['talk', 'band', 'soccer', 'basketball', 'running', 'news'];   /* every programme has its own channel, always in this order */
    var lineup = null, PHOTO_ORDER = null;
    function programme(ch) {
      if (!lineup) lineup = ORDER.slice();
      var id = lineup[ch % lineup.length];
      return { id: id, label: TYPES[id].label };
    }

    /* the hidden SVG that holds a picture for each channel */
    function ensureHost() {
      if (host && host.isConnected) return host;
      host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      host.setAttribute('aria-hidden', 'true');
      host.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;left:-9999px');
      document.body.appendChild(host);
      return host;
    }
    /* → the id of the picture for this channel (made the first time it is asked for).
       Each frame is drawn once as SVG, then turned into a flat picture (a canvas → PNG): the screen shows that
       picture, which costs far less to draw (8 times, in perspective) than the scene's hundreds of shapes. */
    function idFor(ch) {
      var id = 'h3dtv' + ch;
      if (!chans[ch]) {
        /* a channel number, a kind of picture ('game'), or one still picture of a kind ('photo:2', 'home:1') */
        var key = String(ch).split(':'), p = TYPES[key[0]] ? { id: key[0] } : programme(ch), T = TYPES[p.id], w = T.w || W, h = T.h || H;
        var el = document.createElementNS('http://www.w3.org/2000/svg', 'image');
        el.setAttribute('id', id.replace(':', '_')); el.setAttribute('width', w); el.setAttribute('height', h); el.setAttribute('preserveAspectRatio', 'none');
        ensureHost().appendChild(el);
        var draw = null; try { draw = T.make(+key[1] || 0); } catch (e) { draw = function () { return '<rect width="' + w + '" height="' + h + '" fill="#333"/>'; }; }
        chans[ch] = { el: el, n: T.n, fps: T.fps || FPS, w: w, h: h, draw: draw, pics: [], busy: false, at: -1, due: 0 };
        step(performance.now());
      }
      if (!timer) timer = setInterval(function () { if (!document.hidden) step(performance.now()); }, 1000 / 30);
      return id.replace(':', '_');
    }
    /* frame i of a channel as a PNG data URL (made in the background, one at a time); → it, or null while it is being made */
    var canvas = null;
    function picture(c, i) {
      if (c.pics[i]) return c.pics[i];
      if (c.busy) return null;
      var svg; try { svg = c.draw(i); } catch (e) { svg = ''; }
      var W = c.w, H = c.h, doc = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' + svg + '</svg>';
      var url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(doc), img = new Image();
      c.busy = true;
      img.onload = function () {
        try {
          canvas = canvas || document.createElement('canvas');
          canvas.width = W; canvas.height = H;
          var g = canvas.getContext('2d'); g.clearRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H);
          c.pics[i] = canvas.toDataURL('image/png');
        } catch (e) { c.pics[i] = url; }   /* no canvas: the SVG itself, as one picture */
        c.busy = false;
        if (c.at === i) { c.el.setAttribute('href', c.pics[i]); notify(); }
        setTimeout(function () { fill(c); }, 0);   /* the next frame at once: the whole loop is ready quickly */
      };
      img.onerror = function () { c.pics[i] = url; c.busy = false; };
      img.src = url;
      return null;
    }
    /* make the next frame that isn't ready yet (after the one shown) */
    function fill(c) {
      if (c.busy || !c.el.isConnected) return;
      for (var j = 0; j < c.n; j++) { var q = (Math.max(0, c.at) + j) % c.n; if (!c.pics[q]) { picture(c, q); return; } }
    }
    /* every frame in turn, never skipping one: when the next frame is due but not ready yet, the picture waits for it */
    function step(now) {
      Object.keys(chans).forEach(function (k) {
        var c = chans[k], period = 1000 / c.fps;
        if (!c.el.isConnected) return;
        if (c.at < 0) { if (c.pics[0]) { c.at = 0; c.el.setAttribute('href', c.pics[0]); c.due = now + period; notify(); } }
        else if (c.n > 1 && now >= c.due) {
          var nx = (c.at + 1) % c.n;
          if (c.pics[nx]) { c.at = nx; c.el.setAttribute('href', c.pics[nx]); c.due = now - c.due > 2 * period ? now + period : c.due + period; notify(); }
        }
        fill(c);
      });
    }
    /* the clip of one triangle of the picture (cell gx, gy of an N × N grid; t = 0 upper right, 1 lower left), made once */
    var clips = {};
    function clipFor(N, gx, gy, t, W, H) {
      W = W || 640; H = H || 360;
      var id = 'h3dtvc' + N + '_' + gx + '_' + gy + '_' + t + '_' + W + 'x' + H;
      if (!clips[id] || !clips[id].isConnected) {
        var pts = clipPoly(N, gx, gy, t, W, H);
        var cp = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath');
        cp.setAttribute('id', id);
        cp.innerHTML = '<polygon points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '"/>';
        ensureHost().appendChild(cp);
        clips[id] = cp;
      }
      return id;
    }
    /* choose which programme is on which channel (before any is shown): House3D.tv.lineup(['news', 'band', …]) */
    function setLineup(ids) { lineup = ids.filter(function (id) { return TYPES[id]; }); }
    /* the canvas renderer: who wants to know when a picture changes, and each picture as an <img> (decoded once) */
    var listeners = [], imgs = {};
    function notify() { listeners.forEach(function (f) { try { f(); } catch (e) { /* a listener's problem */ } }); }
    function onFrame(f) { listeners.push(f); }
    function image(id) {
      var el = document.getElementById(id), href = el && el.getAttribute('href');
      if (!href) return null;
      var img = imgs[href];
      if (!img) { img = imgs[href] = new Image(); img.onload = notify; img.src = href; }
      return img.complete && img.naturalWidth ? img : null;
    }
    return { idFor: idFor, clipFor: clipFor, programme: programme, lineup: setLineup, TYPES: TYPES, W: W, H: H, onFrame: onFrame, image: image };
  })();

  /* ══ which renderer ═══════════════════════════════════════════════════════
     three (default): three.js (WebGL), loaded from a CDN; until it has loaded, or if it cannot, the canvas renderer draws.
     canvas (?h3d=canvas): every picture is one <canvas>, painted back to front. svg (?h3d=svg): the old way.
     The same with <html data-h3d-render="canvas" | "svg">. House3D.renderer → 'canvas' or 'svg' (the 2D side);
     House3D.three() → true while three.js draws. */
  var CANVAS = (function () {
    try {
      if (document.documentElement.getAttribute('data-h3d-render') === 'svg' || /[?&]h3d=svg\b/.test(location.search)) return false;
      var c = document.createElement('canvas');
      return !!(c.getContext && c.getContext('2d'));
    } catch (e) { return false; }
  })();

  /* ══ the viewer ══════════════════════════════════════════════════════════ */
  var VIEWERS = [];   /* every viewer on the page (House3D.viewers): for tests */
  function viewer(o) {
    injectStyles();
    var host = typeof o.container === 'string' ? document.getElementById(o.container) : o.container;
    var ids = o.models || Object.keys(MODELS).filter(function (k) { return !MODELS[k].problem; });   /* appliances with a problem only when asked for */
    host.classList.add('h3d-viewer');
    /* a new viewer in the same place (the page rebuilds it) retires the old one: it stops drawing (they share one WebGL canvas) */
    var me = {}; host._h3dv = me;
    var live = function () { return host._h3dv === me && host.isConnected; };
    host.innerHTML = '<div class="h3d-picker" role="group" aria-label="Choose a device"></div>'
      + '<div class="h3d-stage">' + (CANVAS ? '<canvas class="h3d-cv" aria-hidden="true"></canvas>' : '') + '<svg tabindex="0" role="img" aria-label="3D model"></svg><div class="h3d-label" hidden></div>'
      + '<div class="h3d-hint">' + (o.hint || 'Drag to turn · right-drag or two fingers to move · wheel or pinch to zoom · point at or tap a part') + '</div>'
      + '<div class="h3d-tools"><button type="button" data-z="in" aria-label="Zoom in">＋</button><button type="button" data-z="out" aria-label="Zoom out">－</button><button type="button" data-z="reset" aria-label="Reset the view">⟲</button><button type="button" data-z="full" aria-label="Full screen" aria-pressed="false">⛶</button></div></div>'
      + '<div class="h3d-caption" hidden></div><div class="h3d-parts"></div>';
    var picker = host.querySelector('.h3d-picker'), stage = host.querySelector('.h3d-stage'), svg = stage.querySelector('svg');
    var label = stage.querySelector('.h3d-label'), partsRow = host.querySelector('.h3d-parts');
    var cv = stage.querySelector('canvas.h3d-cv'), drawn = [];
    function list() { if (!drawn) drawn = buildList(scene, cam, current(), performance.now()); return drawn; }   /* what is drawn where (to point at a part) */
    var scene, cam, hover = null, pinned = null, raf = 0, redraw = 0;
    /* a new frame of a picture on a screen (the TV): draw again, once per frame at most */
    if (CANVAS) TV.onFrame(function () {
      if (!scene || !scene.m.screens || redraw || raf || !host.isConnected) return;
      redraw = requestAnimationFrame(function () { redraw = 0; if (!raf) draw(); });
    });

    ids.forEach(function (id) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'h3d-pick'; b.dataset.model = id;
      b.innerHTML = '<span class="h3d-thumb"></span><span>' + (MODELS[id].label || MODELS[id].name) + '</span>';
      picker.appendChild(b);
      still(b.querySelector('.h3d-thumb'), id, 34, 28);
      b.addEventListener('click', function () { load(id); });
    });

    function size() { var r = stage.getBoundingClientRect(); return [Math.max(1, r.width), Math.max(1, r.height)]; }
    function load(id) {
      var s = size();
      scene = new Scene(MODELS[id]); cam = new Camera(scene, s[0], s[1]);
      hover = pinned = null;
      picker.querySelectorAll('.h3d-pick').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.model === id)); });
      svg.setAttribute('aria-label', 'A 3D ' + MODELS[id].name + '. Its parts are listed below.');
      var capEl = host.querySelector('.h3d-caption'), cap = MODELS[id].caption;
      capEl.hidden = !cap; capEl.innerHTML = cap ? '<span aria-hidden="true">🔧</span><span data-say="' + String(cap).replace(/<[^>]+>/g, '').replace(/"/g, '&quot;') + '">' + cap + '</span>' : '';
      /* parts with the same name (several buttons…) get one chip: the top-left-most one */
      var byName = {}, order = [];
      Object.keys(scene.m.parts).forEach(function (p) {
        var nm = scene.m.parts[p].name, a = scene.m._partAt[p], b = byName[nm] && scene.m._partAt[byName[nm]];
        if (!byName[nm]) { byName[nm] = p; order.push(nm); return; }
        if (a[1] > b[1] + 0.5 || (Math.abs(a[1] - b[1]) <= 0.5 && (a[0] < b[0] - 0.5 || (Math.abs(a[0] - b[0]) <= 0.5 && a[2] < b[2])))) byName[nm] = p;
      });
      partsRow.innerHTML = '<span class="h3d-parts-label">Parts</span>' + order.map(function (nm) { return byName[nm]; }).map(function (p) {
        return '<button type="button" class="h3d-part" data-part="' + p + '" aria-pressed="false">' + scene.m.parts[p].name + '</button>';
      }).join('');
      draw(); kick();   /* things that move by themselves (a blinking light) start at once */
    }
    function current() { return pinned || hover; }
    function draw() {
      if (!live()) return;
      var s = size(); cam.w = s[0]; cam.h = s[1];
      svg.setAttribute('viewBox', '0 0 ' + f1(s[0]) + ' ' + f1(s[1]));
      var now = performance.now(), mark = current();
      if (CANVAS && R3V) {
        drawn = null;   /* worked out when the pointer needs it */
        /* the viewer has its own WebGL canvas, shown as it is (no copying); the small pictures share another one */
        var gc = R3V.gl.domElement;
        if (gc.parentNode !== stage) { gc.className = 'h3d-cv'; gc.setAttribute('aria-hidden', 'true'); stage.insertBefore(gc, svg); cv.style.display = 'none'; }
        R3V.render(scene, cam, mark, now, s[0], s[1]);
        svg.innerHTML = '<g>' + drawFx(scene, cam, now) + '</g>' + leader(mark);
      } else if (CANVAS) {
        drawn = buildList(scene, cam, mark, now);
        paintList(fitCanvas(cv, s[0], s[1]), drawn);
        svg.innerHTML = '<g>' + drawFx(scene, cam, now) + '</g>' + leader(mark);   /* only the finger and the leader line stay SVG */
      } else svg.innerHTML = DEFS + '<g>' + drawFaces(scene, cam, mark, now) + '</g><g>' + drawFx(scene, cam, now) + '</g>' + leader(mark);
      partsRow.querySelectorAll('.h3d-part').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.part === mark)); });
      stage.classList.toggle('h3d-on-part', !!hover);
    }
    function loop() {
      raf = 0;
      if (!live()) return;
      var busy = scene.tick(performance.now());
      draw();
      if (busy) raf = requestAnimationFrame(loop);
    }
    function kick() { if (!raf) raf = requestAnimationFrame(loop); }

    /* the label and its leader line: the label goes to the side the part is on */
    var labelFor = null;
    function leader(id) {
      if (!id) { label.hidden = true; labelFor = null; return ''; }
      if (labelFor !== id) fillLabel(id);
      label.hidden = false;
      refreshActs(id);
      var a = cam.project(scene.partPoint(id)), W = cam.w, H = cam.h;
      var lw = label.offsetWidth, lh = label.offsetHeight, left = a[0] < W / 2 + cam.pan[0];
      var lx = left ? 10 : W - lw - 10, ly = Math.max(10, Math.min(H - lh - 52, a[1] - lh / 2 - 34));
      label.style.left = f1(lx) + 'px'; label.style.top = f1(ly) + 'px';
      var ex = left ? lx + lw : lx, ey = ly + Math.min(lh / 2, 18), bx = left ? ex + 14 : ex - 14;
      return '<path class="h3d-leader" d="M' + f1(a[0]) + ',' + f1(a[1]) + 'L' + f1(bx) + ',' + f1(ey) + 'L' + f1(ex) + ',' + f1(ey) + '"/>'
        + '<circle class="h3d-dot" cx="' + f1(a[0]) + '" cy="' + f1(a[1]) + '" r="4.5"/>';
    }
    function fillLabel(id) {
      labelFor = id;
      var p = scene.m.parts[id], acts = actionsOf(scene.m, id);
      label.innerHTML = (pinned ? '<button type="button" class="h3d-close" aria-label="Close">✕</button>' : '')
        + '<div class="h3d-name" data-say="' + p.name + '">' + p.name + '</div>' + (p.missing ? '<div class="h3d-missing">It is missing!</div>' : '') + (acts.length ? '<div class="h3d-can">You can:</div>' : '') + '<ul>'
        + acts.map(function (a, i) {
          var moves = a.m || a.fx || a.seq;
          return '<li><button type="button" class="h3d-act' + (moves ? '' : ' h3d-still') + '" data-i="' + i + '">' + (moves ? '▶ ' : '– ') + a.v + '</button></li>';
        }).join('') + '</ul>';
    }
    /* the actions that would change nothing right now are greyed out */
    function refreshActs(id) {
      var acts = actionsOf(scene.m, id);
      label.querySelectorAll('.h3d-act[data-i]').forEach(function (b) {
        var a = acts[+b.dataset.i];
        if (!a || !(a.m || a.fx || a.seq)) return;
        var off = noEffect(scene, a);
        if (b.disabled !== off) { b.disabled = off; b.title = off ? 'Nothing to do now' : ''; }
      });
    }
    label.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.classList.contains('h3d-close')) { pinned = null; hover = null; draw(); return; }
      var id = labelFor, a = actionsOf(scene.m, id)[+b.dataset.i];
      if (a && (a.m || a.fx || a.seq)) { scene.play(a); kick(); }
    });
    label.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !pinned && !stage.contains(e.relatedTarget)) { hover = null; draw(); } });

    partsRow.addEventListener('click', function (e) {
      var b = e.target.closest('.h3d-part');
      if (!b) return;
      pinned = pinned === b.dataset.part ? null : b.dataset.part; labelFor = null; draw();
    });

    /* ── pointer: orbit, pan, pinch, hover, tap ── */
    var ptrs = {}, start = null, moved = false;
    function partAt(x, y) {
      if (CANVAS) { var r = svg.getBoundingClientRect(); return hitList(list(), x - r.left, y - r.top); }
      var el = document.elementFromPoint(x, y); return el && el.closest && svg.contains(el) && el.getAttribute('data-part');
    }
    svg.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    svg.addEventListener('pointerdown', function (e) {
      ptrs[e.pointerId] = [e.clientX, e.clientY];
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      var n = Object.keys(ptrs).length;
      start = { x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch, pan: cam.pan.slice(), zoom: cam.zoom,
        mode: n > 1 ? 'two' : (e.button === 2 || e.shiftKey || e.ctrlKey || e.metaKey) ? 'pan' : 'orbit', type: e.pointerType };
      if (n > 1) { var ps = Object.values(ptrs); start.mid = [(ps[0][0] + ps[1][0]) / 2, (ps[0][1] + ps[1][1]) / 2]; start.dist = Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]) || 1; }
      moved = n > 1;
    });
    svg.addEventListener('pointermove', function (e) {
      if (!start) {
        if (e.pointerType === 'mouse') { var p = partAt(e.clientX, e.clientY) || null; if (p !== hover) { hover = p; draw(); } }
        return;
      }
      if (!ptrs[e.pointerId]) return;
      ptrs[e.pointerId] = [e.clientX, e.clientY];
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
      moved = true; stage.classList.add('h3d-dragging');
      var ps = Object.values(ptrs);
      if (start.mode === 'two' && ps.length > 1) {
        var mid = [(ps[0][0] + ps[1][0]) / 2, (ps[0][1] + ps[1][1]) / 2], dist = Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]);
        cam.pan = [start.pan[0] + mid[0] - start.mid[0], start.pan[1] + mid[1] - start.mid[1]];
        cam.zoom = Math.max(0.4, Math.min(4, start.zoom * dist / start.dist));
      } else if (start.mode === 'pan') {
        cam.pan = [start.pan[0] + e.clientX - start.x, start.pan[1] + e.clientY - start.y];
      } else if (start.mode === 'orbit') {
        cam.yaw = start.yaw + (e.clientX - start.x) * 0.5;
        cam.pitch = Math.max(-85, Math.min(85, start.pitch + (e.clientY - start.y) * 0.4));
      }
      draw();
    });
    function up(e) {
      if (!ptrs[e.pointerId]) return;
      delete ptrs[e.pointerId];
      if (Object.keys(ptrs).length) { start.mode = 'none'; return; }   /* one finger of a pinch lifted: wait for the other */
      stage.classList.remove('h3d-dragging');
      if (start && !moved && e.type === 'pointerup') {
        var p = partAt(e.clientX, e.clientY) || null;
        if (start.type === 'mouse') { pinned = p && pinned !== p ? p : null; hover = p; }
        else { pinned = p && pinned !== p ? p : null; hover = null; }
        labelFor = null; draw();
      }
      start = null;
    }
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('lostpointercapture', function (e) { if (ptrs[e.pointerId]) up(e); });
    window.addEventListener('blur', function () { ptrs = {}; start = null; stage.classList.remove('h3d-dragging'); });
    svg.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !start && hover && !label.contains(e.relatedTarget)) { hover = null; draw(); } });
    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      cam.zoom = Math.max(0.4, Math.min(4, cam.zoom * Math.exp(-e.deltaY * 0.0015)));
      draw();
    }, { passive: false });
    svg.addEventListener('keydown', function (e) {
      var k = e.key, used = true;
      if (k === 'ArrowLeft') cam.yaw -= 10; else if (k === 'ArrowRight') cam.yaw += 10;
      else if (k === 'ArrowUp') cam.pitch = Math.max(-85, cam.pitch - 8); else if (k === 'ArrowDown') cam.pitch = Math.min(85, cam.pitch + 8);
      else if (k === '+' || k === '=') cam.zoom = Math.min(4, cam.zoom * 1.15); else if (k === '-') cam.zoom = Math.max(0.4, cam.zoom / 1.15);
      else used = false;
      if (used) { e.preventDefault(); draw(); }
    });
    /* full screen: the viewer fills the screen; the device buttons become a toolbar across the top.
       The browser's own full screen where there is one (Esc leaves it); else (an iPhone) the viewer covers the page */
    var fullBtn = stage.querySelector('[data-z="full"]');
    function isFull() { return host.classList.contains('h3d-full'); }
    function setFull(on) {
      host.classList.toggle('h3d-full', on);
      document.documentElement.classList.toggle('h3d-noscroll', on && !document.fullscreenElement);
      fullBtn.setAttribute('aria-pressed', String(on)); fullBtn.textContent = on ? '✕' : '⛶';
      fullBtn.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); fullBtn.title = fullBtn.getAttribute('aria-label');
      requestAnimationFrame(function () { if (scene) draw(); });
    }
    function full(on) {
      var fs = host.requestFullscreen || host.webkitRequestFullscreen;
      if (on && fs) { try { var r = fs.call(host); if (r && r.catch) r.catch(function () { setFull(true); }); } catch (e) { setFull(true); } }
      else if (!on && (document.fullscreenElement || document.webkitFullscreenElement)) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else setFull(on);
    }
    ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (ev) {
      document.addEventListener(ev, function () { var el = document.fullscreenElement || document.webkitFullscreenElement; if (el === host || isFull()) setFull(el === host); });
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isFull() && !document.fullscreenElement) setFull(false); });
    fullBtn.title = 'Full screen';
    stage.querySelector('.h3d-tools').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.z === 'full') { full(!isFull()); return; }
      if (b.dataset.z === 'in') cam.zoom = Math.min(4, cam.zoom * 1.25);
      else if (b.dataset.z === 'out') cam.zoom = Math.max(0.4, cam.zoom / 1.25);
      else { var c = new Camera(scene, cam.w, cam.h); cam.yaw = c.yaw; cam.pitch = c.pitch; cam.zoom = c.zoom; cam.pan = [0, 0]; }
      draw();
    });
    label.addEventListener('click', function (e) {
      /* the name in the label is tap-to-hear */
      var n = e.target.closest('.h3d-name');
      if (n) say(n.dataset.say, n);
    });
    if (global.ResizeObserver) new ResizeObserver(function () { if (scene) draw(); }).observe(stage);
    themeWatch(function () { if (scene) draw(); });

    load(o.start || ids[0]);
    return VIEWERS[VIEWERS.push({ _draw: function () { if (scene) draw(); }, load: load, select: function (p) { pinned = p; labelFor = null; draw(); }, play: function (part, verb) {
      var a = actionsOf(scene.m, part).filter(function (x) { return x.v === verb; })[0]; if (a) { scene.play(a); kick(); }
    }, view: function (v) { Object.assign(cam, v); draw(); }, scene: function () { return scene; },
      /* for tests: the part at a point on the page, and a point on the page where a part shows */
      partAt: partAt,
      pointOf: function (part) {
        var r = svg.getBoundingClientRect();
        if (!CANVAS) { var el = [].slice.call(svg.querySelectorAll('path[data-part="' + part + '"]')).pop(); if (!el) return null; var b = el.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }
        var dl = list();
        for (var i = dl.length - 1; i >= 0; i--) {
          var f = dl[i];
          if (f.part !== part || !f.sp) continue;
          var c = [0, 0]; f.sp.forEach(function (q) { c[0] += q[0] / f.sp.length; c[1] += q[1] / f.sp.length; });
          if (hitList(dl, c[0], c[1]) === part) return [r.left + c[0], r.top + c[1]];
        }
        return null;
      } }) - 1];
  }

  function say(text, el) {
    try {
      if (global.HouseSpeak && global.HouseSpeak.speak) return global.HouseSpeak.speak(text, el);
      if (global.HouseDict && global.HouseDict.say) return global.HouseDict.say(text);
      if (global.speechSynthesis) { var u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 0.85; speechSynthesis.cancel(); speechSynthesis.speak(u); }
    } catch (e) { /* no speech */ }
  }
  function themeWatch(fn) {
    if (!global.MutationObserver) return;
    new MutationObserver(fn).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  /* ══ small pictures ══════════════════════════════════════════════════════ */
  /* a still picture of a whole model (the model buttons) */
  function still(el, id, w, h) {
    var sc = new Scene(MODELS[id]), cam = new Camera(sc, w, h);
    cam.zoom = 1.02;
    if (CANVAS) {
      var cvs = document.createElement('canvas');
      cvs.style.width = w + 'px'; cvs.style.height = h + 'px'; cvs.setAttribute('aria-hidden', 'true');
      paintList(fitCanvas(cvs, w, h), buildList(sc, cam, null));
      el.innerHTML = ''; el.appendChild(cvs);
      return;
    }
    el.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true">' + drawFaces(sc, cam, null) + '</svg>';
  }

  /* a zoomed picture of one part, still or playing one action again and again */
  var minis = [], miniRaf = 0, io = null, ro = null;
  function mountMini(el) {
    if (el._h3d) return;
    var model = MODELS[el.dataset.model];
    if (!model) return;
    injectStyles();
    var part = el.dataset.part, verb = el.dataset.act;
    var sc = new Scene(model), act = null;
    if (verb && part && model.parts[part]) act = actionsOf(model, part).filter(function (a) { return a.v === verb; })[0] || null;
    if (!act && !verb && model.attempt && el.dataset.try !== 'off') {   /* a problem: it tries what doesn't work */
      act = actionsOf(model, model.attempt.part).filter(function (a) { return a.v === model.attempt.v; })[0] || null;
      if (act) act = Object.assign({}, act, { period: act.period || 4400 });
    }
    if (act && !act.m && !act.fx && !act.seq) act = null;   /* "put the clothes in": nothing to play — a still picture */
    if (el.dataset.height) el.style.setProperty('--h3d-h', el.dataset.height + 'px');
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', act ? 'an animation' : 'a picture');
    el.setAttribute('data-dict', 'off');
    var mini = { amb: !!model.ambient || !!(el.dataset.mark !== 'off' && model.parts[part] && model.parts[part].missing), el: el, sc: sc, part: part, act: act, visible: true, t0: performance.now(), phase: -1, mark: el.dataset.mark !== 'off' && !(model.problem && (model.problem.nomark || /^(screen|bulb)/.test(part || ''))) ? part : null };   /* a screen or a bulb with a problem: not marked (the colours would hide it) */
    var p = model.parts[part] || {};
    mini.whole = el.dataset.view === 'whole';   /* the whole thing, not zoomed on the part (the part still marked) */
    mini.view = mini.whole ? {} : p.view || model.view || {};
    if (p.pose) { Object.keys(p.pose).forEach(function (k) { sc.val[k] = p.pose[k]; }); sc.settle(); }   /* e.g. the door open to show a shelf */
    if (act && act.m && (act.to === 0 || act.to === 1)) { sc.val[act.m] = 1 - act.to; sc.settle(); }   /* start from the other state */
    if (act && act.seq && act.undo && act.undo.m) { sc.val[act.undo.m] = act.undo.to; sc.settle(); }      /* "close": start open; "pull out": start in */
    if (p.pose && model.parts[part]) mini.focusAt = sc.partPoint(part);
    el._h3d = mini;
    minis.push(mini);
    if (ro) ro.observe(el);
    drawMini(mini, performance.now());
    if (io) io.observe(el);
    if (act || mini.amb) runMinis();
  }
  function drawMini(mini, now) {
    var r = mini.el.getBoundingClientRect(), w = Math.max(60, r.width), h = Math.max(50, r.height);
    var sc = mini.sc, cam = new Camera(sc, w, h);
    if (mini.view.yaw != null) cam.yaw = mini.view.yaw;
    if (mini.view.auto && mini.part) {   /* look at the part from its own side, a little turned */
      var d = sub(sc.m._partAt[mini.part], sc.m._center);
      cam.yaw = Math.atan2(-d[0], d[2]) * 180 / Math.PI + 25;
    }
    if (mini.view.pitch != null) cam.pitch = mini.view.pitch;
    if (mini.part && sc.m.parts[mini.part] && !mini.whole) {
      var p = mini.focusAt || sc.m._partAt[mini.part];   /* a posed part (inside a door that is open): where it is then */
      cam.target = mix(sc.m._center, p, mini.view.focus != null ? mini.view.focus : 0.65);
      cam.zoom = mini.view.zoom || sc.m.parts[mini.part].zoom || 1.7;
    }
    if (CANVAS) { paintMini(mini, cam, w, h, now); return; }
    /* the rainbow outline goes on where it was when the picture is drawn again (every frame of an animation) */
    mini.el.innerHTML = '<svg viewBox="0 0 ' + f1(w) + ' ' + f1(h) + '" aria-hidden="true" style="--h3d-t:-' + Math.round(performance.now() % 2400) + 'ms">' + DEFS + drawFaces(sc, cam, mini.mark, now, true) + drawFx(sc, cam, now) + '</svg>';
  }
  /* a small picture on a canvas. Playing: the rainbow is painted in, frame by frame. Still: it is painted once, and the
     rainbow is a layer over it — a colour CSS animates, cut to the part's shape by a mask (no redrawing at all) */
  var maskCv = null;
  function paintMini(mini, cam, w, h, now) {
    var el = mini.el;
    if (!mini.cv || !mini.cv.isConnected) {
      el.innerHTML = '';
      mini.cv = document.createElement('canvas'); mini.cv.className = 'h3d-mini-cv'; mini.cv.setAttribute('aria-hidden', 'true');
      el.appendChild(mini.cv);
      mini.ov = null;
    }
    var still = !mini.act && !mini.amb, list = null;
    if (R3) blit(fitCanvas(mini.cv, w, h), R3.render(mini.sc, cam, mini.mark, now, w, h, { rainbow: mini.mark && !still ? rainbowAt(performance.now()) : null }), w, h);
    else { list = buildList(mini.sc, cam, mini.mark, now, !!mini.mark); paintList(fitCanvas(mini.cv, w, h), list, mini.mark && !still ? rainbowAt(performance.now()) : null); }
    paintFx(mini.cv.getContext('2d'), mini.sc, cam, now);
    if (!mini.mark || !still) { if (mini.ov) mini.ov.hidden = true; return; }
    maskCv = maskCv || document.createElement('canvas');
    if (R3) blit(fitCanvas(maskCv, w, h), R3.render(mini.sc, cam, mini.mark, now, w, h, { mask: true }), w, h);
    else paintMask(fitCanvas(maskCv, w, h), list);
    if (!mini.ov) {
      mini.ov = document.createElement('div'); mini.ov.className = 'h3d-markov'; mini.ov.setAttribute('aria-hidden', 'true');
      mini.ov.style.setProperty('--h3d-t', '-' + Math.round(performance.now() % 2400) + 'ms');
      el.appendChild(mini.ov);
    }
    var url = 'url(' + maskCv.toDataURL() + ')';
    mini.ov.style.webkitMaskImage = url; mini.ov.style.maskImage = url;
    mini.ov.hidden = false;
  }
  /* a finger tapping or swiping, on a canvas */
  function paintFx(ctx, scene, cam, now) {
    var arcs = beepArcs(scene, cam, now || performance.now());
    if (arcs) arcs.forEach(function (a) {
      ctx.globalAlpha = a.op; ctx.strokeStyle = '#e8453c'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      [-1, 1].forEach(function (sd) { var a0 = sd > 0 ? -0.6 : Math.PI - 0.6; ctx.beginPath(); ctx.arc(a.x, a.y, a.r, a0, a0 + 1.2); ctx.stroke(); });
      ctx.globalAlpha = 1;
    });
    if (!scene.fx.length) return;
    var acc = css(accent());
    scene.fx.forEach(function (f) {
      var t = Math.min(1, (now - f.t0) / f.dur), a = f.act, P, op;
      if (a.fx === 'q') {
        var Q = qPop(scene, cam, f, now);
        ctx.save(); ctx.globalAlpha = Math.max(0, Q.op); ctx.font = Math.max(1, Q.s).toFixed(1) + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('❓', Q.x, Q.y); ctx.restore();
        return;
      }
      if (a.fx === 'tap') {
        P = cam.project(scene.groupPoint(a.at, a.g));
        ctx.globalAlpha = 1 - t; ctx.strokeStyle = acc; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(P[0], P[1], 4 + 18 * t, 0, 2 * Math.PI); ctx.stroke();
        op = t > 0.7 ? (1 - t) / 0.3 : 1;
        ctx.globalAlpha = op; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(P[0], P[1], t < 0.35 ? 9 - 6 * t : 7, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
      } else if (a.fx === 'swipe') {
        var u = ease(Math.min(1, t / 0.8)), A = cam.project(scene.groupPoint(a.from, a.g)), B = cam.project(scene.groupPoint(a.to, a.g)), v = Math.max(0, u - 0.35);
        P = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u];
        op = t > 0.8 ? (1 - t) / 0.2 : 1;
        ctx.globalAlpha = op * 0.4; ctx.strokeStyle = acc; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(A[0] + (B[0] - A[0]) * v, A[1] + (B[1] - A[1]) * v); ctx.lineTo(P[0], P[1]); ctx.stroke();
        ctx.globalAlpha = op; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(P[0], P[1], 8, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
  }
  /* a new frame on a screen (the TV): still small pictures that show it are drawn again */
  if (CANVAS) TV.onFrame(function () {
    minis.forEach(function (m) { if (!m.act && m.visible && m.sc.m.screens && m.el.isConnected) drawMini(m, performance.now()); });
  });
  /* one loop for every playing picture: play, rest, play back, rest */
  function cycle(mini, now) {
    var a = mini.act, sc = mini.sc;
    if (!a) return;
    var period = a.period || (a.seq && a.undo ? 3600 : a.fx || a.seq ? 1900 : (a.to === 'bounce' ? 1500 + (a.times || 1) * 400 : 3200));
    var t = (now - mini.t0) % period, phase = (a.fx || a.seq || a.to === 'bounce') && !(a.seq && a.undo) ? (t < 200 ? 0 : 1) : (t < period / 2 ? 0 : 1);
    if (phase !== mini.phase) {
      mini.phase = phase;
      if (a.seq && a.undo) sc.play(phase === 0 ? a : a.undo, now);   /* "pull out" ⇄ "put in" */
      else if (a.fx || a.seq) { if (phase === 1) sc.play(a, now); }
      else if (a.to === 'bounce') { if (phase === 1) sc.play(a, now); }
      else {
        var mo = sc.m.motions[a.m], base = mo.start || 0;
        var other = a.to === 0 ? 1 : a.to === 1 ? 0 : null;
        if (a.to === 'up' || a.to === 'down') sc.play({ m: a.m, to: phase === 0 ? a.to : (a.to === 'up' ? 'down' : 'up'), step: a.step, max: a.max, also: a.also }, now);   /* louder ⇄ quieter */
        else if (other != null) sc.play({ m: a.m, to: phase === 0 ? a.to : other }, now);       /* open ⇄ close, starting with this action */
        else sc.play({ m: a.m, to: phase === 0 ? base + 1 : base }, now);                    /* toggle / step: there and back */
      }
    }
    sc.tick(now);
  }
  function runMinis() {
    if (miniRaf) return;
    var last = 0;
    var step = function (now) {
      miniRaf = 0;
      var any = false;
      minis = minis.filter(function (m) { return m.el.isConnected; });
      if (now - last > 38) {
        last = now;
        minis.forEach(function (m) {
          if (!m.act && !m.amb) return;
          any = true;
          if (!m.visible) return;
          if (m.act) cycle(m, now); else m.sc.tick(now);
          drawMini(m, now);
        });
      } else any = minis.some(function (m) { return m.act || m.amb; });
      if (any) miniRaf = requestAnimationFrame(step);
    };
    miniRaf = requestAnimationFrame(step);
  }
  function scan(root) {
    (root || document).querySelectorAll('.h3d-mini[data-model]').forEach(mountMini);
  }
  function start() {
    if (global.IntersectionObserver) io = new IntersectionObserver(function (es) {
      es.forEach(function (en) { if (en.target._h3d) en.target._h3d.visible = en.isIntersecting; });
    }, { rootMargin: '80px' });
    if (global.ResizeObserver) ro = new ResizeObserver(function (es) { es.forEach(function (en) { var m = en.target._h3d; if (m && !m.act) drawMini(m, performance.now()); }); });
    scan();
    if (global.MutationObserver) new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) if (list[i].addedNodes.length) { scan(); return; }
    }).observe(document.body, { childList: true, subtree: true });
    var redrawAll = function () { minis.forEach(function (m) { if (m.el.isConnected) drawMini(m, performance.now()); }); };
    themeWatch(redrawAll);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  /* ══ the models ══════════════════════════════════════════════════════════
     Units are about 1 cm. y is up, the front faces +z.
       box   { t:'box', e:[x0,x1, y0,y1, z0,z1], col, part, group }
       cyl   { t:'cyl', c:[x,y,z], ax:'x'|'y'|'z', r, len, r2 (the +end's radius: a cone), col, part, group }
       top   { t:'top', e:[x0,x1, y, z0,z1] }      a flat face looking up (keys)
       tube  { t:'tube', pts:[[x,y,z]…], r, col, part, endGroup, startGroup, group, bias }   a cord; its last / first point moves with that group
             (group: all of it moves with that group, and shines with its light — a coil)
       faces { t:'faces', faces:[[p,p,p…]…] }      ready-made faces (a box turned at an angle: rotBox)
       box skip:['top', …] leaves faces out; inside:true turns the faces in (the walls of an oven, a slot, a well)
       cyl open:'top'|'bottom'|'both' leaves an end open; inside:true (the inside of a kettle, a drum); flat:true = no sides (a disc: water)
       key:n on a 'top' face makes it key n of a keyboard (an action { fx:'keys', count, gap } presses random keys)
     bias pushes a face forward when sorting (things lying on a surface); id / on / layer: a thing lying on a surface.
     seamless: no darker outline (a thing that should melt into its screen).
     clipY / clipZ: nothing of that shape is drawn below this height / behind this depth (a tray inside a stereo).
     groups: { lid:{ parent:'kettle' } }   — a group moves with its parent.
     motions: { door:{ do:[{ g:'door', rot:{ ax:'y', pivot:[…], deg:-100 } }, { g:'x', move:[…] }], dur, start } }
       the value 0 → 1 runs the moves (a knob's value can keep growing: it keeps turning)
     screens:  [{ on: the screen face's id, tl, u, v (its top-left corner, across, down), g, fade: a light's group, show: fn(scene), id: fn(scene) → an SVG's id }]
       a picture (an SVG elsewhere on the page) shown on a screen — the TV programmes
     lights:   [{ g, col:[r,g,b] | fn(scene), when: fn(scene), fadeIn, fadeOut (ms), glow:[x,y,z], glowR }]
       the group's faces shine while when() is true. scene.on('motion'), scene.plugged(), scene.val.x, scene.state.ch
     displays: [{ id, g, on, part, at:[x,y,z], u, v (the display's right and up), h, text, col, bg, kind, when }]
       7-segment digits; kind = what "read" shows next: 'time' 12:34 · 'num2' 12 · 'freq' 98.5 · 'temp' -18°
     update: fn(scene, ms) → true while something is still changing (a temperature in scene.state)
     alive: fn(scene) — keep drawing while true (a light that blinks on a clock: scene.now)
     timers:   [{ when: fn(scene), after: ms | fn(scene), act }]   when() true for that long → play act (a toaster pops up)
     an action can have if: fn(scene) (play it only then), dur (its own speed, ms), wait (play it that much later),
       seq: fn(scene) → a list of actions (steps, with waits), period (ms: how often a small picture plays it)
     groups: { g: { ops: fn(scene) → its moves } } — a group that works out its own moves
     spins:    [{ g, ax, pivot, rate: fn(scene) → degrees a second }] · [{ g, wobble:[dx,dy,dz], hz, when, scale: fn(scene) → how far }]
     parts: { lid:{ name:'lid', can:[{ v:'open', m:'lid', to:1 }, { v:'close', m:'lid', to:0 }] } }
       to: 1 · 0 · 'toggle' · 'bounce' (there and back; times:3) · 'step' (one more turn) · 'cycle' (0 → 1 → … → max → 0)
           'up' / 'down' (one step: act.step or the motion's step, default 0.2; max 1)
       also: another action (or a list) played at the same time
       { v:'tap', fx:'tap', at:[x,y,z], g:'lid' } · { v:'swipe', fx:'swipe', from:[…], to:[…], g:'lid' }
       { v:'read', fx:'read', d:'display id' } · { v:'change the channel', fx:'channel', dir:1 }
       { v:'set the timer', fx:'timer', key:'mt', add:30 (or set:0), max } — a countdown in scene.state (the model's update runs it)
       { v:'put the bread in' } — something you can do that the model doesn't play
       view: { yaw, pitch, zoom, focus } for the zoomed pictures of that part
     Parts with the same name (several buttons) each have their own actions; the parts row shows the top-left one. */
  var MODELS = {};
  function define(id, m) { m.id = id; MODELS[id] = m; return m; }

  var B = function (e, col, part, group, more) { return Object.assign({ t: 'box', e: e, col: col, part: part, group: group }, more || {}); };
  var C = function (c, ax, r, len, col, part, group, more) { return Object.assign({ t: 'cyl', c: c, ax: ax, r: r, len: len, col: col, part: part, group: group }, more || {}); };
  /* a box turned about an axis (a fan blade, a tilted lever) */
  var rotBox = function (e, ax, deg, pivot, col, part, group, more) {
    return Object.assign({ t: 'faces', faces: boxFaces(e, more && more.skip).map(function (f) { return f.map(function (p) { return rotate(p, ax, deg, pivot); }); }), col: col, part: part, group: group }, more || {});
  };
  /* a cord's points, cut into short pieces (long straight pieces sort badly against things near them) */
  var finely = function (pts, step) {
    var out = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step));
      for (var k = 1; k <= n; k++) out.push(add(a, mul(sub(b, a), k / n)));
    }
    return out;
  };
  /* a round thing turned like a pot: prof = [[radius, height]…] from the bottom up, round a vertical axis at c = [x, z].
     A closed bottom; inside: the faces look in (the inside of a bowl) */
  var lathe = function (c, prof, seg, inside, col, part, more) {
    var faces = [], pt = function (r, y, j) { var t = j / seg * Math.PI * 2; return [c[0] + r * Math.cos(t), y, c[1] + r * Math.sin(t)]; };
    for (var i = 0; i < prof.length - 1; i++) for (var j = 0; j < seg; j++) {
      var a = prof[i], b = prof[i + 1], f = [pt(a[0], a[1], j), pt(a[0], a[1], j + 1), pt(b[0], b[1], j + 1), pt(b[0], b[1], j)];
      var flat = Math.abs(a[1] - b[1]) < 1e-6;   /* a flat ring (a rim): it looks up */
      f = orient(f, flat ? [c[0], a[1] - 1, c[1]] : [c[0], (a[1] + b[1]) / 2, c[1]]);
      faces.push(inside && !flat ? f.slice().reverse() : f);
    }
    var bot = []; for (j = 0; j < seg; j++) bot.push(pt(prof[0][0], prof[0][1], j));
    faces.push(orient(bot, [c[0], prof[0][1] + (inside ? -1 : 1), c[1]]));   /* outside: it looks down; inside: up */
    return Object.assign({ t: 'faces', faces: faces, col: col, part: part }, more || {});
  };
  var ring = function (c, r, n) { var out = []; for (var i = 0; i <= n; i++) { var t = i / n * Math.PI * 2; out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t), c[2]]); } return out; };
  var PLUG = '#2b2b2b', PIN = '#c9a25a', CORD = '#333333';
  var plugged = function (sc) { return sc.plugged(); };

  /* buttons, each one its own part: 'button' is the top-left one, then 'button2', 'button3'…
     list: [{ e, col, also, more:[actions], move, parent, view }]; o: the defaults (col, move, prefix, on, layer, zoom, view, parent) */
  function buttons(list, o) {
    var out = { shapes: [], motions: {}, parts: {}, groups: {} };
    list.slice().sort(function (a, b) {
      if (Math.abs(a.e[3] - b.e[3]) > 0.5) return b.e[3] - a.e[3];
      if (Math.abs(a.e[0] - b.e[0]) > 0.5) return a.e[0] - b.e[0];
      return a.e[4] - b.e[4];
    }).forEach(function (b, k) {
      var id = k ? 'button' + (k + 1) : 'button', mo = (o.prefix || 'btn') + k, par = b.parent || o.parent;
      out.shapes.push(B(b.e, b.col || o.col || '#f4f6f8', id, mo, { on: b.on || o.on, layer: o.layer || 2 }));
      out.motions[mo] = { do: [{ g: mo, move: b.move || o.move }], dur: 160 };
      if (par) out.groups[mo] = { parent: par };
      /* the other things you can do with a button ("start the machine", "add a minute"…) press it too */
      var press = { m: mo, to: 'bounce' };
      var more = (b.more || []).map(function (a) {
        if (a.seq) { var f = a.seq; return Object.assign({}, a, { seq: function (sc) { return [press].concat(f(sc)); } }); }
        return Object.assign({}, a, { also: [press].concat(a.also ? [].concat(a.also) : []) });
      });
      out.parts[id] = { name: 'button', can: [{ v: 'press', m: mo, to: 'bounce', also: b.also }].concat(more), zoom: b.zoom || o.zoom || 2.4, view: b.view || o.view };
    });
    return out;
  }
  /* a volume bar on a screen: 10 steps that show for a moment when the volume changes (motions 'vol' 0 … 1 and 'vshow').
     a = [x0, x1, y0] (bottom-left, right), hMax, z, on: the screen's id, screen: fn(scene) → the screen is on,
     back: the screen's light colour (array or fn) — a step above the volume looks like the screen */
  function volumeBar(x0, x1, y0, hMax, z, on, layer, screen, back) {
    var out = { shapes: [], lights: [], groups: {} }, w = (x1 - x0) / 10;
    /* the steps that are on sit in the middle of the screen: they slide by half the steps that are off;
       the steps that are off go just behind the screen (out of sight) */
    var slide = function (i) { return function (sc) {
      var n = Math.round(sc.val.vol * 10);
      if (sc.val.vshow < 0.02) return [{ move: [0, 0, -0.3] }];   /* not showing: all of it behind the screen (the home screen picture shows) */
      return i < n ? (n < 10 ? [{ move: [(10 - n) * w / 2, 0, 0] }] : []) : [{ move: [0, 0, -0.3] }];
    }; };
    for (var i = 0; i < 10; i++) {
      var g = 'vbar' + i, lvl = (i + 0.5) / 10;
      out.shapes.push(B([x0 + i * w + w * 0.15, x0 + (i + 1) * w - w * 0.15, y0, y0 + hMax * (0.25 + 0.75 * (i + 1) / 10), z, z + 0.02], '#0b0d10', 'screen', g, { on: on, layer: layer, seamless: true, skip: ['back', 'top', 'bottom', 'left', 'right'] }));   /* no outline: an empty step is just screen */
      out.groups[g] = { ops: slide(i) };
      out.lights.push({ g: g, col: [248, 248, 248], fadeIn: 80, fadeOut: 250, when: (function (lvl) { return function (sc) { return screen(sc) && sc.val.vshow > 0.05 && sc.val.vol >= lvl; }; })(lvl) });
      out.lights.push({ g: g, col: back, when: screen, fadeIn: 350, fadeOut: 300 });
    }
    return out;
  }
  var VOL = { vol: { do: [], dur: 200, start: 0.6, step: 0.1 }, vshow: { do: [], dur: 900 } };   /* volume: 10 steps */
  var louder = [{ m: 'vol', to: 'up' }, { m: 'vshow', to: 'bounce' }], quieter = [{ m: 'vol', to: 'down' }, { m: 'vshow', to: 'bounce' }];
  /* a door with things that slide out behind it (an oven rack, fridge shelves): they slide out only with the
     door open (it opens first), and the door closes only with them pushed back in (they go in first) */
  function drawers(door, list) {
    var anyOut = function (sc) { return list.some(function (k) { return sc.val[k] > 0.05; }); };
    var close = function (sc) {
      return anyOut(sc) ? list.map(function (k) { return { m: k, to: 0 }; }).concat([{ m: door, to: 0, wait: 750 }]) : [{ m: door, to: 0 }];
    };
    return {
      open: { v: 'open', m: door, to: 1 },
      close: { v: 'close', seq: close, undo: { m: door, to: 1 }, noop: function (sc) { return willBe(sc, door) < 0.02 && !anyOut(sc); } },
      pull: function (v) { return { v: v || 'pull', seq: function (sc) { return sc.val[door] > 0.5 ? close(sc) : [{ m: door, to: 1 }]; } }; },
      out: function (k, v) { return { v: v || 'pull out', seq: function (sc) { return sc.val[door] > 0.9 ? [{ m: k, to: 1 }] : [{ m: door, to: 1 }, { m: k, to: 1, wait: 850 }]; }, undo: { m: k, to: 0 },
        noop: function (sc) { return willBe(sc, k) > 0.98; } }; },
      back: function (k, v) { return { v: v || 'put in', m: k, to: 0 }; }
    };
  }
  function merge(m, x) {
    m.shapes = m.shapes.concat(x.shapes || []);
    ['motions', 'parts', 'groups'].forEach(function (k) { if (x[k]) m[k] = Object.assign(m[k] || {}, x[k]); });
    ['lights', 'displays', 'spins'].forEach(function (k) { if (x[k]) m[k] = (m[k] || []).concat(x[k]); });
    return m;
  }

  /* a power cord from `pts` to a plug at (px, pz) on the floor, and a socket beside it. Plugged in to start with.
     dir: the way the plug points, '-x' (default) or '-z'; the cord goes into its other end.
     Plugging in pushes it all the way: the plug's face meets the socket, the pins go in. */
  function powered(pts, px, pz, dir) {
    var last = [px, 1.5, pz], X = dir !== '-z';
    /* a box along the plug's direction: a = from, b = to (how far along, pointing in), w = half width, y0, y1 */
    var along = function (a, b, w, y0, y1, ofs) {
      ofs = ofs || 0;
      return X ? [px - b, px - a, y0, y1, pz - w + ofs, pz + w + ofs] : [px - w + ofs, px + w + ofs, y0, y1, pz - b, pz - a];
    };
    return {
      shapes: [
        { t: 'tube', pts: pts.concat([last]), r: 0.55, col: CORD, part: 'cord', endGroup: 'plug' },
        B(along(0, 6, 1.6, 0, 3), PLUG, 'plug', 'plug'),
        B(along(6, 9, 0.2, 1.1, 1.6, -0.8), PIN, 'plug', 'plug'),
        B(along(6, 9, 0.2, 1.1, 1.6, 0.8), PIN, 'plug', 'plug'),
        B(along(15, 23, 4.5, 0, 5.5), '#f1f1ee', 'socket', null, { id: 'sock' + px + pz }),
        B(along(14.85, 15, 0.3, 1.0, 1.7, -0.8), '#3a3a3a', 'socket', null, { on: 'sock' + px + pz }),
        B(along(14.85, 15, 0.3, 1.0, 1.7, 0.8), '#3a3a3a', 'socket', null, { on: 'sock' + px + pz })
      ],
      motion: { do: [{ g: 'plug', move: X ? [-9, 0, 0] : [0, 0, -9] }], dur: 750, start: 1 },
      parts: {
        cord: { name: 'power cord', can: [{ v: 'plug in', m: 'plug', to: 1 }, { v: 'unplug', m: 'plug', to: 0 }], at: pts[Math.min(2, pts.length - 1)], view: { auto: true, pitch: 28 }, zoom: 1.5 },
        plug: { name: 'plug', can: [{ v: 'plug in', m: 'plug', to: 1 }, { v: 'unplug', m: 'plug', to: 0 }], zoom: 2.4, view: { auto: true, pitch: 28 } },
        socket: { name: 'socket', can: [{ v: 'plug in', m: 'plug', to: 1 }], zoom: 2.2, view: { auto: true, pitch: 28 } }
      }
    };
  }
  function withPower(m, p) {
    m.shapes = m.shapes.concat(p.shapes);
    m.motions.plug = p.motion;
    Object.keys(p.parts).forEach(function (k) { m.parts[k] = p.parts[k]; });
    return m;
  }

  /* ── microwave: a box open at the front, the oven inside, a door over it; a timer.
        The knob sets the time (it turns back as the time counts down, like a real timer knob); it runs with the
        door closed: the light comes on, the plate turns, the screen counts down to 0:00 ── */
  (function () {
    var MAXT = 1800, KP = [17, 6.5, 19.5];
    var running = function (sc) { return sc.plugged() && sc.val.door < 0.05 && (sc.state.mt || 0) > 0; };
    var lit = function (sc) { return sc.plugged() && (sc.val.door > 0.12 || running(sc)); };
    var time = function (k, v) { return { v: v, fx: 'timer', key: 'mt', add: k, max: MAXT }; };
    var m = define('microwave', {
      name: 'microwave', view: { yaw: -28, pitch: 16 },
      groups: {
        mknob: { ops: function (sc) { return [{ rot: { ax: 'z', pivot: KP }, deg: -270 * (sc.state.mt || 0) / MAXT }]; } },
        mmug: { parent: 'mplate' }
      },
      shapes: [
        B([-25, 25, 0, 30, -18, 18], '#dfe3e8', null, null, { skip: ['front'] }),
        B([-25, 9, 27, 30, 17.6, 18], '#dfe3e8'), B([-25, 9, 0, 3, 17.6, 18], '#dfe3e8'),
        B([-25, -23, 3, 27, 17.6, 18], '#dfe3e8'), B([8, 9, 3, 27, 17.6, 18], '#dfe3e8'),
        B([-23, 8, 3, 27, -16, 18], '#b4bbc3', null, 'mcav', { inside: true, skip: ['front'] }),
        C([-7.5, 3.5, 1], 'y', 9, 0.5, '#d7e6ec', null, 'mplate', { seg: 24 }),
        /* a mug on the plate: you see the plate turn */
        C([-3, 6.75, 1], 'y', 2.2, 6, '#c94c3c', null, 'mmug', { seg: 14 }),
        B([-0.9, -0.3, 5.5, 8.5, 0.6, 1.4], '#c94c3c', null, 'mmug'),
        B([-23, -22.75, 19, 25, -9, -1], '#e9e6da', null, 'mlamp', { skip: ['left'], bias: -2.5 }),   /* the lamp in the left wall */
        B([9, 25, 0, 30, 17.6, 18.6], '#c5cbd2', null, null, { id: 'mpanel' }),
        /* the door: a frame round a window you can see through (tinted glass) */
        B([-24, 9, 25, 28, 18, 19.2], '#46505c', 'door', 'door', { id: 'mdoor', bias: 5 }), B([-24, 9, 2, 5, 18, 19.2], '#46505c', 'door', 'door', { id: 'mdoor', bias: 5 }),
        B([-24, -21, 5, 25, 18, 19.2], '#46505c', 'door', 'door', { id: 'mdoor', bias: 5 }), B([4, 9, 5, 25, 18, 19.2], '#46505c', 'door', 'door', { id: 'mdoor', bias: 5 }),
        B([-21, 4, 5, 25, 18.5, 18.7], '#1b2630', 'door', 'door', { alpha: 0.42, bias: 5, skip: ['top', 'bottom', 'left', 'right'] }),
        B([5, 7.4, 8, 22, 19.2, 22.2], '#a2abb5', 'handle', 'door', { on: 'mdoor', layer: 2 }),
        B([11, 23, 21.5, 26, 18.6, 18.9], '#173b2a', 'screen', 'mscr', { id: 'mscr', on: 'mpanel' }),
        C(KP, 'z', 3, 1.8, '#79848f', 'knob', 'mknob', { id: 'mk', on: 'mpanel' }),
        rotBox([16.6, 17.4, 7.2, 9.2, 20.35, 20.6], 'z', 135, KP, '#f2f4f6', 'knob', 'mknob', { on: 'mk', layer: 2 })   /* at 0: down-left */
      ],
      motions: {
        door: { do: [{ g: 'door', rot: { ax: 'y', pivot: [-24, 0, 19.2], deg: -95 } }], dur: 800 }
      },
      /* the timer: counts down in real seconds while it runs */
      update: function (sc, ms) {
        if (!running(sc)) return false;
        sc.state.mt = Math.max(0, sc.state.mt - ms / 1000);
        return true;
      },
      lights: [
        { g: 'mscr', col: [36, 92, 62], when: plugged, fadeIn: 300, fadeOut: 500 },
        /* the light inside: on while the door is open or the microwave is running (if it is plugged in) */
        { g: 'mcav', col: [238, 226, 186], when: lit, fadeIn: 150, fadeOut: 300 },
        { g: 'mplate', col: [246, 244, 230], when: lit, fadeIn: 150, fadeOut: 300 },
        { g: 'mlamp', col: [255, 250, 225], glow: [-21.5, 22, -5], glowR: 10, glowBias: 3, when: lit, fadeIn: 150, fadeOut: 300 }
      ],
      spins: [{ g: 'mplate', ax: 'y', pivot: [-7.5, 0, 1], ease: 500, rate: function (sc) { return running(sc) ? 45 : 0; } }],
      displays: [{ id: 'mdisp', g: 'mscr', on: 'mscr', part: 'screen', at: [17, 23.75, 18.9], h: 2.6, text: '0:00', col: '#63ff8f', bg: '#173b2a', when: plugged,
        textFn: function (sc) { var t = Math.ceil(sc.state.mt || 0); return Math.floor(t / 60) + ':' + two(t % 60); } }],
      parts: {
        door: { name: 'door', can: [{ v: 'open', m: 'door', to: 1 }, { v: 'close', m: 'door', to: 0 }], zoom: 1.3 },
        handle: { name: 'handle', can: [{ v: 'pull', m: 'door', to: 'toggle' }], zoom: 1.6, view: { yaw: -10 } },
        screen: { name: 'screen', can: [{ v: 'read' }], zoom: 2.6, view: { yaw: -10, pitch: 8 } },
        knob: { name: 'knob', can: [time(30, 'turn'), time(30, 'set the timer'), time(-30, 'turn back')], zoom: 2.6, view: { yaw: -10, pitch: 8 } }
      }
    });
    merge(m, buttons([
      { e: [11.5, 16, 17, 19.5, 18.6, 19.4], also: time(30), more: [time(30, 'add 30 seconds')] },
      { e: [18, 22.5, 17, 19.5, 18.6, 19.4], also: { fx: 'timer', key: 'mt', set: 0 }, more: [{ v: 'stop', fx: 'timer', key: 'mt', set: 0 }] },
      { e: [11.5, 16, 13.5, 16, 18.6, 19.4], also: time(60), more: [time(60, 'add a minute')] },
      { e: [18, 22.5, 13.5, 16, 18.6, 19.4], also: time(300), more: [time(300, 'add five minutes')] }
    ], { prefix: 'mbtn', move: [0, 0, -0.6], on: 'mpanel', view: { yaw: -10 } }));
    withPower(m, powered([[20, 4, -18], [20, 1.2, -25], [10, 1.5, -30]], 2, -30));
  })();

  /* ── toaster: two real slots; the heating wires glow while the lever is down (if it is plugged in) ── */
  (function () {
    var down = function (sc) { return sc.val.lever > 0.5; };
    var POP = [{ m: 'lever', to: 0, dur: 180, if: down }, { m: 'pop', to: 'bounce', if: down }];
    var wires = [];
    [[-4.6, 1, 'tw1'], [-2, -1, 'tw1'], [2, 1, 'tw2'], [4.6, -1, 'tw2']].forEach(function (w) {
      /* on each wall of a slot, three hot wires: flat faces looking into the slot */
      [8.5, 11.5, 14.5].forEach(function (y) {
        var z = w[0] + 0.02 * w[1];
        var f = [[-10, y, z], [10, y, z], [10, y + 0.45, z], [-10, y + 0.45, z]];
        wires.push({ t: 'faces', faces: [w[1] > 0 ? f : f.slice().reverse()], col: '#4d3a30', part: 'slot', group: 'twire', on: w[2], layer: 2 });
      });
    });
    var m = define('toaster', {
      name: 'toaster', view: { yaw: -32, pitch: 22, zoom: 1.35 },
      shapes: [
        B([-14, 14, 0, 18, -8, 8], '#c94c3c', null, null, { skip: ['top'], id: 'tbody' }),
        B([-14, 14, 17.7, 18, 4.6, 8], '#c94c3c'), B([-14, 14, 17.7, 18, -2, 2], '#c94c3c'), B([-14, 14, 17.7, 18, -8, -4.6], '#c94c3c'),
        B([-14, -11, 17.7, 18, -4.6, 4.6], '#c94c3c'), B([11, 14, 17.7, 18, -4.6, 4.6], '#c94c3c'),
        B([-11, 11, 6, 18, -4.6, -2], '#3b2a22', 'slot', 'twell', { inside: true, skip: ['top'], id: 'tw1' }),
        B([-11, 11, 6, 18, 2, 4.6], '#3b2a22', 'slot', 'twell', { inside: true, skip: ['top'], id: 'tw2' })
      ].concat(wires).concat([
        B([-9, 9, 10.5, 21.5, -4.0, -2.6], '#e2b06b', null, 'bread'), B([-9, 9, 10.5, 21.5, 2.6, 4.0], '#e2b06b', null, 'bread'),
        B([14, 14.2, 4, 15.5, -0.6, 0.6], '#5a201a', null, null, { on: 'tbody' }),
        B([14, 17.5, 12.5, 14.5, -1.4, 1.4], '#2b2b2b', 'lever', 'lever', { on: 'tbody', layer: 2 }), B([17.5, 19, 12, 15, -2, 2], '#2b2b2b', 'lever', 'lever', { on: 'tbody', layer: 2 }),
        C([7, 6, 8.9], 'z', 2.3, 1.8, '#2b2b2b', 'knob', 'tknob', { id: 'tk', on: 'tbody' }),
        rotBox([6.7, 7.3, 6.6, 8.0, 9.8, 10.0], 'z', 135, [7, 6, 8.9], '#eeeeee', 'knob', 'tknob', { on: 'tk', layer: 2 })
      ]),
      motions: {
        lever: { do: [{ g: 'lever', move: [0, -8, 0] }, { g: 'bread', move: [0, -3.8, 0] }], dur: 700 },
        pop: { do: [{ g: 'bread', move: [0, 4.5, 0] }], dur: 170 },
        heat: { do: [{ g: 'tknob', rot: { ax: 'z', pivot: [7, 6, 8.9], deg: -270 } }], dur: 400, start: 0.5 }
      },
      lights: [
        /* the knob sets the heat: the wires glow brighter, and the toast takes longer */
        { g: 'twire', col: function (sc) { return mix([200, 62, 24], [255, 150, 60], sc.val.heat); }, when: function (sc) { return sc.on('lever') && sc.plugged(); }, fadeIn: 1800, fadeOut: 1200 },
        { g: 'twell', col: function (sc) { return mix([150, 55, 22], [215, 95, 35], sc.val.heat); }, when: function (sc) { return sc.on('lever') && sc.plugged(); }, fadeIn: 2200, fadeOut: 1400 }
      ],
      /* the lever jumps up and the bread pops out: after the toasting time — at once if it is not plugged in (it doesn't stay down) */
      timers: [
        { when: function (sc) { return sc.val.lever > 0.97 && !sc.anim.lever && sc.plugged(); }, after: function (sc) { return 2500 + 5000 * sc.val.heat; }, act: POP },
        { when: function (sc) { return sc.val.lever > 0.97 && !sc.anim.lever && !sc.plugged(); }, after: 350, act: POP }
      ],
      parts: {
        slot: { name: 'slot', can: [{ v: 'put the bread in' }], zoom: 1.8, view: { pitch: 50 } },
        lever: { name: 'lever', can: [{ v: 'push down', m: 'lever', to: 'toggle' }], zoom: 2, view: { yaw: -55 } },
        knob: { name: 'knob', can: [{ v: 'turn', m: 'heat', to: 'up' }, { v: 'turn up the heat', m: 'heat', to: 'up' }, { v: 'turn down the heat', m: 'heat', to: 'down' }], zoom: 2.6, view: { yaw: -15, pitch: 10 } }
      }
    });
    /* the button stops the toaster: up it jumps */
    merge(m, buttons([{ e: [-11, -6, 4.5, 7, 8, 8.8], col: '#f2f2f2', also: POP, more: [{ v: 'stop the toaster', m: 'lever', to: 0, dur: 180, also: POP[1] }] }], { prefix: 'tbtn', move: [0, 0, -0.6], on: 'tbody', zoom: 2.6, view: { yaw: -15, pitch: 10 } }));
    withPower(m, powered([[-10, 3, -8], [-10, 1.2, -13], [-2, 1.5, -15]], 0, -19, '-z'));
  })();

  /* ── electric kettle: open at the top inside the lid, with water in it.
        Switched on (on its base, plugged in) the water heats up; after a while it boils: puffs of steam come out
        of the spout and the light blinks. Switched off, the steam stops soon after ── */
  var KBOIL = 5000;   /* ms on before it boils */
  var kOn = function (sc) { return sc.on('ksw') && sc.plugged() && sc.val.lift < 0.05 && sc.val.pour < 0.05; };
  withPower(define('kettle', {
    name: 'kettle', view: { yaw: -62, pitch: 16, zoom: 1.3 },
    update: function (sc, ms) {
      var st = sc.state, on = kOn(sc);
      st.kheat = Math.max(0, Math.min(KBOIL + 1500, (st.kheat || 0) + (on ? ms : -1.5 * ms)));
      if (on && st.kheat >= KBOIL) st.ksteam = sc.now + 1200;   /* still steaming a little after it is switched off */
      return on || st.kheat > 0 || (st.ksteam || 0) > sc.now;
    },
    steam: [{ at: [0, 19.5, 11.6], g: 'kettle', every: 230, life: 1700, rise: [0, 8, 2.6], r0: 0.7, r1: 4.2, op: 0.8, when: function (sc) { return (sc.state.ksteam || 0) > sc.now; } }],
    groups: { lid: { parent: 'kettle' }, ksw: { parent: 'kettle' } },
    shapes: [
      C([0, 1, 0], 'y', 9.5, 2, '#2b2b2b'),
      C([0, 12.5, 0], 'y', 8, 19, '#cfd6dc', null, 'kettle', { r2: 6.6, open: 'top' }),
      C([0, 12.6, 0], 'y', 7.5, 18.8, '#97a2ac', null, 'kettle', { r2: 6.1, open: 'top', inside: true }),
      C([0, 18, 0], 'y', 6.3, 0.02, '#4f9fe0', null, 'kettle', { seg: 20, flat: true, open: 'bottom' }),
      C([0, 19, 9], 'z', 2.4, 4.5, '#cfd6dc', 'spout', 'kettle', { r2: 1.3, seg: 14 }),
      C([0, 22.5, 0], 'y', 6.5, 1, '#a9b2bb', 'lid', 'lid'),
      C([0, 23.6, 0], 'y', 1.6, 1.2, '#2b2b2b', 'lid', 'lid', { seg: 12 }),
      B([-1.3, 1.3, 6, 20, -12.2, -10.4], '#2b2b2b', 'handle', 'kettle'),
      B([-1.3, 1.3, 18.2, 20, -10.4, -6.2], '#2b2b2b', 'handle', 'kettle'),
      B([-1.3, 1.3, 6, 7.8, -10.4, -7.4], '#2b2b2b', 'handle', 'kettle'),
      B([-1, 1, 3.9, 6, -12, -10.2], '#c8651a', 'switch', 'ksw')
    ],
    motions: {
      lid: { do: [{ g: 'lid', rot: { ax: 'x', pivot: [0, 23, -6.5], deg: -95 } }], dur: 700 },
      ksw: { do: [{ g: 'ksw', rot: { ax: 'x', pivot: [0, 6, -11.1], deg: -22 } }], dur: 260 },
      lift: { do: [{ g: 'kettle', move: [0, 7, 0] }], dur: 700 },
      pour: { do: [{ g: 'kettle', move: [0, 6, 0] }, { g: 'kettle', rot: { ax: 'x', pivot: [0, 3, 8], deg: 38 } }], dur: 800 }
    },
    /* the switch lights up only on the base, plugged in */
    lights: [{ g: 'ksw', col: [255, 170, 60], fadeIn: 120, fadeOut: 220, when: function (sc) {
      return kOn(sc) && ((sc.state.kheat || 0) < KBOIL || (sc.now / 800) % 1 < 0.5);   /* boiling: it blinks */
    } }],
    parts: {
      lid: { name: 'lid', can: [{ v: 'open', m: 'lid', to: 1 }, { v: 'close', m: 'lid', to: 0 }, { v: 'lift', m: 'lid', to: 'toggle' }], zoom: 1.8, view: { pitch: 34 } },
      handle: { name: 'handle', can: [{ v: 'hold', m: 'lift', to: 'toggle' }, { v: 'pick up', m: 'lift', to: 'toggle' }], zoom: 1.5, view: { yaw: -110 } },
      switch: { name: 'switch', can: [{ v: 'switch on', m: 'ksw', to: 1 }, { v: 'switch off', m: 'ksw', to: 0 }], zoom: 2.4, view: { yaw: -140, pitch: 10 } },
      spout: { name: 'spout', can: [{ v: 'pour', m: 'pour', to: 'bounce' }], zoom: 1.4, view: { yaw: -70, pitch: 8 } }
    }
  }), powered([[-6, 1.2, -8], [-8, 1.2, -13], [-2, 1.5, -15]], 0, -19, '-z'));

  var NEXTPHOTO = { fx: 'next', key: 'photo', n: 6, wait: 420 };
  /* ── laptop: keys with a space bar, a hinge, and a charger (power brick) that unplugs at both ends ── */
  (function () {
    var keys = [], n = 0;
    var key = function (x0, x1, z0, z1) { keys.push({ t: 'top', e: [x0, x1, 1.75, z0, z1], col: '#4b525b', part: 'keyboard', group: 'keys', on: 'kbd', key: n++ }); };
    for (var r = 0; r < 4; r++) for (var c = 0; c < 11; c++) { var x = -13 + c * 2.4, z = -9 + r * 2.3; key(x + 0.2, x + 2.1, z + 0.2, z + 2.0); }
    var zs = -9 + 4 * 2.3;                                     /* the bottom row: two keys, the space bar, two keys */
    key(-12.8, -10.9, zs + 0.2, zs + 2.0); key(-10.4, -8.5, zs + 0.2, zs + 2.0);
    key(-8.0, 8.0, zs + 0.2, zs + 2.0);
    key(8.5, 10.4, zs + 0.2, zs + 2.0); key(10.9, 12.8, zs + 0.2, zs + 2.0);
    var m = define('laptop', {
      name: 'laptop', view: { yaw: -22, pitch: 26, zoom: 1.15 }, keyCount: n,
      groups: { lscr: { parent: 'lid' } },
      /* the photo on the screen, in a photo viewer (16:9, with dark bars above and below) */
      screens: [{ on: 'lscrf', g: 'lscr', tl: [-14.5, 21.0, -10.02], u: [29, 0, 0], v: [0, -16.31, 0], fade: 'lscr', w: 640, h: 360,
        show: function (sc) { return sc.val.lid < 0.6; }, id: function (sc) { return TV.idFor('photo:' + (sc.state.photo || 0)); } }],
      shapes: [
        B([-16, 16, 0, 1.4, -11, 11], '#c3c8cf', null, null, { id: 'base' }),
        B([-14, 14, 1.4, 1.6, -9.6, 2.6], '#2d3238', 'keyboard', null, { id: 'kbd', on: 'base' })
      ].concat(keys).concat([
        B([-5.5, 5.5, 1.4, 1.52, 3.4, 9.6], '#a7aeb6', 'touchpad', null, { on: 'base' }),
        C([-11, 2.3, -10.6], 'x', 0.8, 5, '#2d3238', null, null, { seg: 12 }), C([11, 2.3, -10.6], 'x', 0.8, 5, '#2d3238', null, null, { seg: 12 }),
        B([-16, 16, 1.6, 24, -11, -10.2], '#3b4048', 'lid', 'lid', { id: 'bezel', bias: 1.5 }),   /* closed, its top edge meets the front of the base */
        B([-14.5, 14.5, 3.2, 22.5, -10.2, -10.02], '#141a22', 'screen', 'lscr', { on: 'bezel', id: 'lscrf' }),
        /* the charger: a connector in the laptop's side, a cord, the power brick (its light), and the cord to the wall */
        B([-16.05, -16, 0.3, 1.1, -0.9, 0.9], '#151515', null, null, { on: 'base' }),
        B([-19.5, -16, 0.3, 1.1, -0.6, 0.6], '#2b2b2b', 'connector', 'dc'),
        /* the charger (the power brick) lies behind the laptop: the cord to the laptop comes out of one end, the cord to the wall out of the other */
        { t: 'tube', pts: finely([[-19.5, 0.7, 0], [-22, 0.8, 0], [-22.5, 0.9, -8], [-21, 1.1, -17], [-13.2, 1.3, -17]], 2), r: 0.4, col: CORD, part: 'cord', startGroup: 'dc' },
        B([-12, -4, 0, 2.6, -19, -15], '#2b2b2b', 'charger', null, { id: 'brick' }),
        C([-12.6, 1.3, -17], 'x', 0.6, 1.2, '#202020', 'charger', null, { seg: 10 }), C([-3.4, 1.3, -17], 'x', 0.6, 1.2, '#202020', 'charger', null, { seg: 10 }),
        B([-8.5, -7.5, 2.6, 2.65, -17.4, -16.6], '#1f3527', 'charger', 'led', { on: 'brick' })
      ]),
      motions: {
        lid: { do: [{ g: 'lid', rot: { ax: 'x', pivot: [0, 2.4, -10.6], deg: 90 } }], dur: 900 },
        dc: { do: [{ g: 'dc', move: [-4, 0, 0] }], dur: 600 }
      },
      lights: [
        /* the charger's light: on only while it is plugged into the wall; it fades out in under two seconds */
        { g: 'led', col: [61, 220, 132], when: plugged, fadeIn: 300, fadeOut: 1600 },
        /* the screen runs on the battery: on while the lid is open */
        { g: 'lscr', col: [22, 24, 30], when: function (sc) { return sc.val.lid < 0.6; }, fadeIn: 400, fadeOut: 300 }
      ],
      parts: {
        screen: { name: 'screen', can: [{ v: 'tap', fx: 'tap', at: [2, 12, -10], g: 'lid' }, { v: 'swipe', fx: 'swipe', from: [8, 12, -10], to: [-8, 12, -10], g: 'lid', also: NEXTPHOTO }], zoom: 2.5, view: { yaw: -8, pitch: 10 } },
        keyboard: { name: 'keyboard', can: [{ v: 'type', fx: 'keys', count: 9, gap: 120 }, { v: 'press the keys', fx: 'keys', count: 4, gap: 260 }], zoom: 2.6, view: { pitch: 50 } },
        touchpad: { name: 'touchpad', can: [{ v: 'tap', fx: 'tap', at: [0, 1.55, 6.5] }, { v: 'swipe', fx: 'swipe', from: [4, 1.55, 6.5], to: [-4, 1.55, 6.5], also: NEXTPHOTO }], zoom: 3.2, view: { pitch: 55 } },
        lid: { name: 'lid', can: [{ v: 'close', m: 'lid', to: 1 }, { v: 'open', m: 'lid', to: 0 }], zoom: 2 },
        connector: { name: 'connector', can: [{ v: 'unplug', m: 'dc', to: 1 }, { v: 'plug in', m: 'dc', to: 0 }], zoom: 3.2, view: { yaw: -70, pitch: 22 } },
        charger: { name: 'charger', can: [{ v: 'plug in', m: 'plug', to: 1 }, { v: 'unplug', m: 'plug', to: 0 }], zoom: 2.2, view: { auto: true, pitch: 30 } }
      }
    });
    merge(m, buttons([{ e: [11.5, 14, 1.4, 1.8, -10.7, -10], col: '#eceff2' }], { prefix: 'pbtn', move: [0, -0.3, 0], zoom: 3.8, view: { pitch: 45, yaw: -10 } }));
    withPower(m, powered(finely([[-2.8, 1.3, -17], [3, 1.2, -17], [6, 1.2, -20]], 2), 6, -25, '-z'));
  })();

  /* ── washing machine (top loader): the drum inside, under the lid; minutes left on the screen.
        Running (the start button, the lid closed, plugged in): the agitator turns and the machine shakes ── */
  (function () {
    /* the timer: the knob sets the minutes (up to 90, it turns back as they go); the screen counts them down while it runs
       (a minute a second, so you can watch it); at 0 the machine stops */
    var running = function (sc) { return sc.on('run') && sc.plugged() && sc.val.lid < 0.05 && (sc.state.wt || 0) > 0; };
    var mins = function (k, v) { return { v: v, fx: 'timer', key: 'wt', add: k, max: 90 }; };
    var start = { seq: function (sc) { return [{ m: 'run', to: 'toggle' }].concat((sc.state.wt || 0) > 0 ? [] : [{ fx: 'timer', key: 'wt', set: 45 }]); } };
    var fins = [];
    for (var k = 0; k < 3; k++) fins.push(rotBox([1.3, 3.0, 8, 19, 0.75, 1.25], 'y', k * 120, [0, 0, 1], '#e3e8ed', null, 'agit', { bias: -2.5 }));
    var W = 'wb';   /* the whole machine: it shakes */
    var m = define('washer', {
      name: 'washing machine', view: { yaw: -32, pitch: 24, zoom: 0.84 },
      groups: { lid: { parent: W }, wscr: { parent: W }, agit: { parent: W },
        wknob: { ops: function (sc) { return [{ rot: { ax: 'z', pivot: [-9, 40, -11] }, deg: -270 * (sc.state.wt || 0) / 90 }].concat(sc.ops(W)); } } },
      update: function (sc, ms) {
        if (!running(sc)) return false;
        sc.state.wt = Math.max(0, sc.state.wt - ms / 1000);
        if (!sc.state.wt) sc.play({ m: 'run', to: 0 });
        return true;
      },
      shapes: [
        B([-15, 15, 0, 36, -15, 15], '#eef1f4', null, W, { skip: ['top'] }),
        B([-15, 15, 35.6, 36, 10, 15], '#eef1f4', null, W), B([-15, 15, 35.6, 36, -15, -8], '#eef1f4', null, W),
        B([-15, -11, 35.6, 36, -8, 10], '#eef1f4', null, W), B([11, 15, 35.6, 36, -8, 10], '#eef1f4', null, W),
        B([-11, 11, 6, 36, -8, 10], '#c9d0d7', null, W, { inside: true, skip: ['top'] }),
        C([0, 20, 1], 'y', 8.6, 26, '#7d8893', null, W, { open: 'top', inside: true, seg: 24 }),
        C([0, 14, 1], 'y', 1.6, 14, '#f4f6f8', null, 'agit', { seg: 12 })
      ].concat(fins).concat([
        B([-12.5, 12.5, 36.15, 36.9, -9, 11.5], '#cfd6de', 'lid', 'lid'),
        B([-4, 4, 36.9, 37.6, 8.8, 10.4], '#8d97a3', 'handle', 'lid'),
        B([-15, 15, 36, 44, -15, -11.5], '#dde2e8', null, W, { id: 'wpanel' }),
        C([-9, 40, -11.0], 'z', 2.6, 1.2, '#7c8794', 'knob', 'wknob', { on: 'wpanel' }),
        rotBox([-9.35, -8.65, 41, 42.4, -10.4, -10.2], 'z', 135, [-9, 40, -11], '#f2f4f6', 'knob', 'wknob', { on: 'wpanel', layer: 2 }),
        B([-3.5, 4.5, 38.5, 42.5, -11.5, -11.25], '#123828', 'screen', 'wscr', { id: 'wscr', on: 'wpanel' })
      ]),
      motions: {
        lid: { do: [{ g: 'lid', rot: { ax: 'x', pivot: [0, 36.9, -9], deg: -92 } }], dur: 900 },
        run: { do: [], dur: 200 }
      },
      lights: [{ g: 'wscr', col: [24, 84, 92], when: plugged, fadeIn: 300, fadeOut: 500 }],
      displays: [{ id: 'wdisp', g: 'wscr', on: 'wscr', part: 'screen', at: [0.5, 40.5, -11.25], h: 2.6, text: '00', col: '#6ff2ff', bg: '#123828', when: plugged,
        textFn: function (sc) { return two(Math.ceil(sc.state.wt || 0)); } }],
      spins: [
        { g: 'agit', ax: 'y', pivot: [0, 0, 1], ease: 800, rate: function (sc) { return running(sc) ? 220 : 0; } },
        { g: W, wobble: [0.16, 0, 0.11], hz: 9, ease: 500, when: running }
      ],
      parts: {
        lid: { name: 'lid', can: [{ v: 'open', m: 'lid', to: 1 }, { v: 'close', m: 'lid', to: 0 }], zoom: 1.4, view: { pitch: 35 } },
        handle: { name: 'handle', can: [{ v: 'lift', m: 'lid', to: 'toggle' }, { v: 'pull', m: 'lid', to: 'toggle' }], zoom: 1.8, view: { pitch: 35 } },
        knob: { name: 'knob', can: [mins(5, 'turn'), mins(5, 'set the timer'), mins(-5, 'turn back')], zoom: 2.4, view: { yaw: -10, pitch: 12 } },
        screen: { name: 'screen', can: [{ v: 'read' }, { v: 'tap', fx: 'tap', at: [0.5, 40.5, -11.2] }], zoom: 2.4, view: { yaw: -10, pitch: 12 } }
      }
    });
    merge(m, buttons([
      { e: [7, 10, 39, 41.5, -11.5, -10.9], also: start, more: [{ v: 'start the machine', seq: function (sc) { return [{ m: 'run', to: 1 }].concat((sc.state.wt || 0) > 0 ? [] : [{ fx: 'timer', key: 'wt', set: 45 }]); } }, { v: 'stop the machine', m: 'run', to: 0 }] },
      { e: [11, 14, 39, 41.5, -11.5, -10.9], also: { m: 'run', to: 0 }, more: [{ v: 'pause', m: 'run', to: 0 }] }
    ], { prefix: 'wbtn', col: '#fafafa', move: [0, 0, -0.45], on: 'wpanel', parent: W, view: { yaw: -15, pitch: 12 } }));
    withPower(m, powered([[10, 4, -15], [10, 1.2, -22], [2, 1.5, -26]], -4, -26));
  })();

  /* ── clothes dryer (front loader): a round door over a round hole, a drum with paddles that turns, a timer; it shakes while it runs.
        The knob sets the minutes (up to 90, it turns back as they go); the screen counts them down while it runs
        (a minute a second, so you can watch it); at 0 it stops ── */
  (function () {
    var running = function (sc) { return sc.on('drun') && sc.plugged() && sc.val.ddoor < 0.05 && (sc.state.dt || 0) > 0; };
    var mins = function (k, v) { return { v: v, fx: 'timer', key: 'dt', add: k, max: 90 }; };
    var startSeq = function (sc, to) { return [{ m: 'drun', to: to }].concat((sc.state.dt || 0) > 0 ? [] : [{ fx: 'timer', key: 'dt', set: 45 }]); };
    var D = 'db', fins = [], HC = [-2, 16], HR = 9, KP = [-10, 31.5, 15.5];
    for (var k = 0; k < 3; k++) fins.push(rotBox([-2.6, -1.4, 23.4, 24.9, -12, 12], 'z', k * 120, [-2, 16, 0], '#c9d0d7', 'drum', 'drum', { bias: -8 }));
    /* the front: one flat face with a round hole in it, cut into pieces from the hole out to the edges */
    var front = [], N = 36, FZ = 15, X0 = -15, X1 = 15, Y0 = 0, Y1 = 40;
    var edge = function (t) {
      var dx = Math.cos(t), dy = Math.sin(t), best = 1e9;
      [dx > 1e-9 ? (X1 - HC[0]) / dx : 1e9, dx < -1e-9 ? (X0 - HC[0]) / dx : 1e9, dy > 1e-9 ? (Y1 - HC[1]) / dy : 1e9, dy < -1e-9 ? (Y0 - HC[1]) / dy : 1e9].forEach(function (v) { if (v > 0 && v < best) best = v; });
      return [HC[0] + dx * best, HC[1] + dy * best, FZ];
    };
    var corners = [[X1, Y1], [X0, Y1], [X0, Y0], [X1, Y0]].map(function (c) { var t = Math.atan2(c[1] - HC[1], c[0] - HC[0]); return { t: t < 0 ? t + 2 * Math.PI : t, p: [c[0], c[1], FZ] }; });
    var at = function (r, t) { return [HC[0] + r * Math.cos(t), HC[1] + r * Math.sin(t), FZ]; }, RR = 12.6, pad = 0.012;
    for (var i = 0; i < N; i++) {
      /* a ring round the hole (small pieces: they sort well against the door), then out to the edges.
         Each piece overlaps the next a little: no light seams between them */
      var t0 = i / N * 2 * Math.PI - pad, t1 = (i + 1) / N * 2 * Math.PI + pad;
      front.push(orient([at(HR, t0), at(RR, t0), at(RR, t1), at(HR, t1)], [HC[0], HC[1], -100]));
      var poly = [at(RR, t0), edge(t0)];
      corners.forEach(function (c) { if (c.t > t0 && c.t < t1) poly.push(c.p); });
      poly.push(edge(t1), at(RR, t1));
      front.push(orient(poly, [HC[0], HC[1], -100]));
    }
    var m = define('dryer', {
      name: 'clothes dryer', view: { yaw: -30, pitch: 18, zoom: 0.86 },
      groups: { drum: { parent: D }, ddoor: { parent: D }, dscrg: { parent: D },
        dknob: { ops: function (sc) { return [{ rot: { ax: 'z', pivot: KP }, deg: -270 * (sc.state.dt || 0) / 90 }].concat(sc.ops(D)); } } },
      update: function (sc, ms) {
        if (!running(sc)) return false;
        sc.state.dt = Math.max(0, sc.state.dt - ms / 1000);
        if (!sc.state.dt) sc.play({ m: 'drun', to: 0 });
        return true;
      },
      shapes: [
        B([-15, 15, 0, 40, -14, 15], '#eef1f4', null, D, { skip: ['front'], bias: 4 }),   /* the outside walls: in front of everything inside */
        { t: 'faces', faces: front, col: '#eef1f4', group: D, id: 'dtop', bias: 4, seamless: true },
        C([HC[0], HC[1], 14.8], 'z', HR, 0.4, '#dfe3e8', null, D, { open: 'both', inside: true, seg: 36, bias: 3 }),   /* the rim of the hole */
        C([-2, 16, 0.3], 'z', HR, 28.6, '#9aa3ad', 'drum', 'drum', { open: 'top', inside: true, seg: 36 })
      ].concat(fins).concat([
        /* the round door with its glass, and a handle */
        C([-2, 16, 15.6], 'z', 11.2, 1.2, '#e4e8ec', 'door', 'ddoor', { id: 'dd', bias: 12, seg: 32 }),
        C([-2, 16, 16.25], 'z', 8.2, 0.1, '#41535f', 'door', 'ddoor', { on: 'dd', seg: 30 }),
        B([7.4, 8.9, 12.5, 19.5, 16.2, 17.4], '#b9c0c8', 'handle', 'ddoor', { on: 'dd', layer: 2 }),
        /* the controls */
        C(KP, 'z', 2.6, 1.2, '#7c8794', 'knob', 'dknob', { on: 'dtop', id: 'dkn' }),
        rotBox([-10.35, -9.65, 32.5, 33.9, 16.1, 16.3], 'z', 135, KP, '#f2f4f6', 'knob', 'dknob', { on: 'dkn', layer: 2 }),   /* at 0: down-left */
        B([-4, 4, 29.5, 33.5, 15, 15.25], '#123828', 'screen', 'dscrg', { id: 'dscr', on: 'dtop' })
      ]),
      motions: {
        ddoor: { do: [{ g: 'ddoor', rot: { ax: 'y', pivot: [-13.2, 0, 15.6], deg: -100 } }], dur: 850 },
        drun: { do: [], dur: 200 }
      },
      lights: [{ g: 'dscrg', col: [24, 84, 92], when: plugged, fadeIn: 300, fadeOut: 500 }],
      displays: [{ id: 'ddisp', g: 'dscrg', on: 'dscr', part: 'screen', at: [0, 31.5, 15.25], h: 2.4, text: '00', col: '#6ff2ff', bg: '#123828', when: plugged,
        textFn: function (sc) { return two(Math.ceil(sc.state.dt || 0)); } }],
      spins: [
        { g: 'drum', ax: 'z', pivot: [-2, 16, 0], ease: 900, rate: function (sc) { return running(sc) ? 150 : 0; } },
        { g: D, wobble: [0.14, 0.03, 0.08], hz: 11, ease: 500, when: running }
      ],
      parts: {
        door: { name: 'door', can: [{ v: 'open', m: 'ddoor', to: 1 }, { v: 'close', m: 'ddoor', to: 0 }], zoom: 1.4, view: { yaw: -15 } },
        handle: { name: 'handle', can: [{ v: 'pull', m: 'ddoor', to: 'toggle' }], zoom: 2, view: { yaw: -15 } },
        drum: { name: 'drum', can: [{ v: 'put the clothes in' }, { v: 'take the clothes out' }], zoom: 1.6, view: { yaw: 10, pitch: 10 }, pose: { ddoor: 1 } },
        knob: { name: 'knob', can: [mins(5, 'turn'), mins(5, 'set the timer'), mins(-5, 'turn back')], zoom: 2.6, view: { yaw: -10, pitch: 8 } },
        screen: { name: 'screen', can: [{ v: 'read' }], zoom: 2.6, view: { yaw: -10, pitch: 8 } }
      }
    });
    merge(m, buttons([
      { e: [7, 10.5, 30, 33, 15, 15.6], col: '#5fbf7f', also: { seq: function (sc) { return startSeq(sc, 'toggle'); } },
        more: [{ v: 'start the machine', seq: function (sc) { return startSeq(sc, 1); } }, { v: 'stop the machine', m: 'drun', to: 0 }] },
      { e: [11.5, 14, 30, 33, 15, 15.6], also: { m: 'drun', to: 0 }, more: [{ v: 'pause', m: 'drun', to: 0 }] }
    ], { prefix: 'dbtn', col: '#fafafa', move: [0, 0, -0.45], on: 'dtop', parent: D, zoom: 2.8, view: { yaw: -15, pitch: 8 } }));
    withPower(m, powered([[10, 4, -14], [10, 1.2, -21], [2, 1.5, -25]], -4, -25));
  })();

  /* ── sandwich maker: a lid on a hinge, hot plates with ridges, a thermostat knob, a power light and a ready light ── */
  (function () {
    var ridges = function (y0, y1, group, on) {
      /* only the face that looks out of the plate: the rest would show through the lid */
      var keep = group === 'pl1' ? 'top' : 'bottom', o = { on: on, layer: 2, skip: ['front', 'back', 'top', 'bottom', 'right', 'left'].filter(function (x) { return x !== keep; }) }, out = [B([-0.2, 0.2, y0, y1, -9, 9], '#454545', 'plate', group, o)];
      [-5, 5].forEach(function (cx) { out.push(rotBox([cx - 10.2, cx + 10.2, y0, y1, -0.2, 0.2], 'y', 60.9, [cx, 0, 0], '#454545', 'plate', group, o)); });
      return out;
    };
    var hot = function (sc) { return sc.plugged() && sc.val.heat > 0.02; };
    var plateCol = function (sc) { return mix([60, 48, 42], [175, 80, 40], sc.val.heat); };
    var m = define('sandwich', {
      name: 'sandwich maker', view: { yaw: -30, pitch: 26, zoom: 1.25 },
      groups: { pl2: { parent: 'slid' } },
      alive: function (sc) { return sc.plugged() && sc.val.heat > 0.02; },
      shapes: [
        B([-12, 12, 1.5, 5, -11, 11], '#e8ebee', null, null, { id: 'sbase' }),
        /* four rubber feet */
        C([-10, 0.75, -9], 'y', 1.1, 1.5, '#2b2b2b', 'legs', null, { seg: 12 }), C([10, 0.75, -9], 'y', 1.1, 1.5, '#2b2b2b', 'legs', null, { seg: 12 }),
        C([-10, 0.75, 9], 'y', 1.1, 1.5, '#2b2b2b', 'legs', null, { seg: 12 }), C([10, 0.75, 9], 'y', 1.1, 1.5, '#2b2b2b', 'legs', null, { seg: 12 }),
        /* the hinge at the back: a metal pin through two brackets on the base and one on the lid */
        B([-8, -5.5, 4, 11.2, -13.2, -11], '#2f3338', 'hinge', null), B([5.5, 8, 4, 11.2, -13.2, -11], '#2f3338', 'hinge', null),
        C([0, 10, -12.1], 'x', 0.7, 17, '#b9c0c8', 'hinge', null, { seg: 12 }),
        B([-10, 10, 5, 5.05, -9, 9], '#2a2a2a', 'plate', 'pl1', { on: 'sbase', id: 'p1' })
      ].concat(ridges(5.05, 5.3, 'pl1', 'p1')).concat([
        C([-8, 3.25, 11.06], 'z', 0.55, 0.12, '#4a1a1a', 'light', 'sled1', { on: 'sbase', seg: 12 }),
        C([-6, 3.25, 11.06], 'z', 0.55, 0.12, '#1a3a22', null, 'sled2', { on: 'sbase', seg: 12 }),
        /* the thermostat knob */
        C([7, 3.25, 11.6], 'z', 1.55, 1.2, '#2f3338', 'knob', 'smk', { on: 'sbase', seg: 18, id: 'swk' }),
        rotBox([6.78, 7.22, 3.6, 4.55, 12.2, 12.35], 'z', 135, [7, 3.25, 11.6], '#f2f4f6', 'knob', 'smk', { on: 'swk', layer: 2 }),
        /* the lid */
        B([-12, 12, 5, 10, -11, 11], '#3f8f8a', 'lid', 'slid', { id: 'stop' }),
        B([-10, 10, 4.95, 5, -9, 9], '#2a2a2a', 'plate', 'pl2', { on: 'stop', id: 'p2' })
      ]).concat(ridges(4.75, 4.95, 'pl2', 'p2')).concat([
        B([-4, 4, 7, 8.6, 11, 14.5], '#2f3338', 'handle', 'slid'),
        B([-5, 5, 8.9, 11.2, -13, -11], '#2f3338', 'hinge', 'slid')   /* the lid's bracket, round the pin */
      ]),
      motions: {
        slid: { do: [{ g: 'slid', rot: { ax: 'x', pivot: [0, 10, -12.1], deg: -105 } }], dur: 800 },
        heat: { do: [{ g: 'smk', rot: { ax: 'z', pivot: [7, 3.25, 11.6], deg: -270 } }], dur: 400, start: 0.6 }
      },
      lights: [
        /* the plates get hot slowly; the green light comes on when they are hot */
        { g: 'pl1', col: plateCol, when: hot, fadeIn: 3000, fadeOut: 3000 },
        { g: 'pl2', col: plateCol, when: hot, fadeIn: 3000, fadeOut: 3000 },
        { g: 'sled1', col: [255, 50, 40], when: plugged, fadeIn: 100, fadeOut: 300 },
        /* the thermostat: once the plates are hot, the green light goes on and off (every 3 s);
           the higher the heat, the longer it stays on each time */
        { g: 'sled2', col: [70, 235, 110], fadeIn: 120, fadeOut: 250, when: function (sc) {
          return hot(sc) && sc.lv[0] > 0.95 && (sc.now / 3000) % 1 < 0.15 + 0.75 * sc.val.heat;
        } }
      ],
      parts: {
        lid: { name: 'lid', can: [{ v: 'open', m: 'slid', to: 1 }, { v: 'close', m: 'slid', to: 0 }], zoom: 1.5 },
        hinge: { name: 'hinge', can: [{ v: 'open the lid', m: 'slid', to: 1 }], zoom: 2.4, view: { yaw: -150, pitch: 20 } },
        legs: { name: 'legs', can: [], zoom: 2.2, view: { yaw: -30, pitch: 5 } },
        handle: { name: 'handle', can: [{ v: 'lift', m: 'slid', to: 1 }, { v: 'push down', m: 'slid', to: 0 }], zoom: 2.2, view: { yaw: -20, pitch: 15 } },
        knob: { name: 'knob', can: [{ v: 'turn', m: 'heat', to: 'up' }, { v: 'turn up the heat', m: 'heat', to: 'up' }, { v: 'turn down the heat', m: 'heat', to: 'down' }], zoom: 2.8, view: { yaw: -15, pitch: 12 } },
        plate: { name: 'hot plate', can: [{ v: 'put the bread in' }, { v: 'clean' }], zoom: 1.6, view: { pitch: 50 }, pose: { slid: 1 } },
        light: { name: 'power light', can: [{ v: 'plug in', m: 'plug', to: 1 }], zoom: 3, view: { yaw: -10, pitch: 10 } }
      }
    });
    withPower(m, powered([[8, 2, -11], [8, 1.2, -16], [0, 1.5, -19]], -6, -19));
  })();

  /* ── electric stove: five spiral elements, a knob for each (like the toaster's: more or less heat),
        one light for all of them, and an oven with a door, a handle and a rack ── */
  (function () {
    var Y = 36, EL = [[-16, 10, 7], [16, 10, 5.5], [-16, -10, 5.5], [16, -10, 7], [0, 0, 5]];   /* x, z, size: front-left, front-right, back-left, back-right, middle */
    var KX = [-26, -18, -10, -2, 6];   /* the element knobs, left to right: front-left, back-left, middle, back-right, front-right; then their light, then the oven knob */
    var KEL = [0, 2, 4, 3, 1];        /* which element each knob works */
    var shapes = [
      B([-30, 30, 0, Y, -22, 22], '#eef1f4', null, null, { skip: ['front'], id: 'stop', bias: 4 }),
      B([-30, 30, 26, Y, 21.6, 22], '#e4e8ec', null, null, { id: 'spanel' }),
      B([-30, 30, 0, 4, 21.6, 22], '#eef1f4'), B([-30, -23, 4, 26, 21.6, 22], '#eef1f4'), B([23, 30, 4, 26, 21.6, 22], '#eef1f4'),
      B([-23, 23, 4.5, 25.5, -20, 22], '#3a3f46', null, null, { inside: true, skip: ['front', 'bottom'] }),
      B([-23, 23, 4.4, 4.5, -20, 22], '#33383e', null, null, { skip: ['front', 'back', 'left', 'right', 'bottom'], bias: -12 }),   /* the oven floor: under everything in the oven */
      /* the oven door */
      /* the oven door: a frame round a window you can see through */
      B([-24, 24, 21, 26, 22, 23.6], '#e4e8ec', 'oven door', 'odoor', { id: 'od', bias: 5 }), B([-24, 24, 4, 9, 22, 23.6], '#e4e8ec', 'oven door', 'odoor', { id: 'od', bias: 5 }),
      B([-24, -17, 9, 21, 22, 23.6], '#e4e8ec', 'oven door', 'odoor', { id: 'od', bias: 5 }), B([17, 24, 9, 21, 22, 23.6], '#e4e8ec', 'oven door', 'odoor', { id: 'od', bias: 5 }),
      B([-17, 17, 9, 21, 22.7, 22.9], '#2a2f36', 'oven door', 'owin', { alpha: 0.45, bias: 5, skip: ['top', 'bottom', 'left', 'right'] }),
      B([-15, 15, 22.5, 23.7, 23.6, 26], '#b9c0c8', 'handle', 'odoor', { on: 'od', layer: 2 }),
      /* the light for all the elements */
      C([12, 31, 22.1], 'z', 0.7, 0.2, '#4a2a14', 'light', 'slight', { on: 'spanel', seg: 12 }),
      /* the oven knob, and the oven's heating element: a bent tube on the floor of the oven */
      C([21, 31, 22.9], 'z', 2.6, 1.8, '#2c3238', 'oven knob', 'okn', { seg: 20, id: 'ok', on: 'spanel' }),
      rotBox([20.65, 21.35, 31.8, 33.3, 23.8, 23.95], 'z', 135, [21, 31, 22.9], '#ffb347', 'oven knob', 'okn', { on: 'ok', layer: 2 }),
      { t: 'tube', pts: finely([[-19, 6, 17], [-19, 6, -16], [-11, 6, -16], [-11, 6, 14], [-3, 6, 14], [-3, 6, -16], [5, 6, -16], [5, 6, 14], [13, 6, 14], [13, 6, -16], [19, 6, -16], [19, 6, 17]], 1.5),
        r: 0.45, col: '#55575a', part: 'oven element', group: 'ocoil' }
    ];
    /* the rack: wires across, so each one sorts well against the element under it */
    for (var rz = -18; rz <= 18.5; rz += 3) shapes.push(B([-22.5, 22.5, 13, 13.25, rz - 0.15, rz + 0.15], '#b9c0c8', 'rack', 'rack'));
    shapes.push(B([-22.5, -22, 13, 13.3, -19, 19.5], '#b9c0c8', 'rack', 'rack'), B([22, 22.5, 13, 13.3, -19, 19.5], '#b9c0c8', 'rack', 'rack'));
    var OV = drawers('odoor', ['rack']);
    var ovenOn = function (sc) { return sc.plugged() && sc.val.oven > 0.02; };
    var motions = {
      odoor: { do: [{ g: 'odoor', rot: { ax: 'x', pivot: [0, 4, 23.6], deg: 85 } }], dur: 900 },
      rack: { do: [{ g: 'rack', move: [0, 0, 15] }], dur: 700 },
      oven: { do: [{ g: 'okn', rot: { ax: 'z', pivot: [21, 31, 22.9], deg: -270 } }], dur: 400 }
    };
    var lights = [
      /* the oven: its element glows, and the window in the door shows a warm light */
      { g: 'ocoil', col: function (sc) { return mix([160, 45, 25], [255, 120, 45], sc.val.oven); }, when: ovenOn, fadeIn: 3000, fadeOut: 4000 },
      { g: 'owin', col: function (sc) { return mix([70, 40, 30], [130, 75, 40], sc.val.oven); }, when: ovenOn, fadeIn: 3000, fadeOut: 4000 }
    ], parts = {
      'oven knob': { name: 'oven knob', can: [{ v: 'turn', m: 'oven', to: 'up' }, { v: 'turn up the heat', m: 'oven', to: 'up' }, { v: 'turn down the heat', m: 'oven', to: 'down' }, { v: 'turn off', m: 'oven', to: 0 }], zoom: 2.8, view: { yaw: -12, pitch: 14 } },
      'oven element': { name: 'heating element', can: [{ v: 'turn on', m: 'oven', to: 'up' }], zoom: 1.4, view: { yaw: -10, pitch: 35 }, pose: { odoor: 1, oven: 0.6 } },
      'oven door': { name: 'oven door', can: [OV.open, OV.close], zoom: 1.3, view: { yaw: -20, pitch: 15 } },
      handle: { name: 'handle', can: [OV.pull()], zoom: 1.8, view: { yaw: -15, pitch: 10 } },
      rack: { name: 'rack', can: [OV.out('rack'), OV.back('rack'), { v: 'put the food in' }], zoom: 1.4, view: { yaw: -25, pitch: 28 }, pose: { odoor: 1 } },
      light: { name: 'light', can: [{ v: 'turn on an element', m: 'h4', to: 'up' }], zoom: 3, view: { yaw: -15, pitch: 10 } }
    };
    EL.forEach(function (e, i) {
      /* a spiral coil on a shiny drip pan */
      var pts = [], turns = 2.75, n = 40;
      for (var k = 0; k <= n; k++) { var t = k / n, a = t * turns * Math.PI * 2, r = 0.9 + (e[2] - 0.9) * t; pts.push([e[0] + r * Math.cos(a), Y + 0.45, e[1] + r * Math.sin(a)]); }
      shapes.push(C([e[0], Y + 0.02, e[1]], 'y', e[2] + 1.3, 0.04, '#cfd5db', 'element' + (i ? i + 1 : ''), null, { on: 'stop', seg: 26, flat: true, open: 'bottom' }));
      shapes.push({ t: 'tube', pts: pts, r: 0.36, col: '#3b3b3b', part: 'element' + (i ? i + 1 : ''), group: 'coil' + i, bias: 20 });
    });
    KX.forEach(function (x, k) {
      var i = KEL[k], hm = 'h' + i, g = 'sk' + i, id = k ? 'knob' + (k + 1) : 'knob';
      shapes.push(C([x, 31, 22.8], 'z', 2.2, 1.6, '#3a3f46', id, g, { seg: 18, id: 'k' + k, on: 'spanel' }));
      shapes.push(rotBox([x - 0.3, x + 0.3, 31.7, 32.9, 23.6, 23.75], 'z', 135, [x, 31, 22.8], '#f2f4f6', id, g, { on: 'k' + k, layer: 2 }));
      motions[hm] = { do: [{ g: g, rot: { ax: 'z', pivot: [x, 31, 22.8], deg: -270 } }], dur: 400 };
      parts[id] = { name: 'knob', can: [{ v: 'turn', m: hm, to: 'up' }, { v: 'turn up the heat', m: hm, to: 'up' }, { v: 'turn down the heat', m: hm, to: 'down' }, { v: 'turn off', m: hm, to: 0 }], zoom: 2.8, view: { yaw: -12, pitch: 14 } };
      /* the coil: slowly red — brighter at a higher setting */
      lights.push({ g: 'coil' + i, col: function (sc) { return mix([150, 40, 24], [255, 110, 40], sc.val[hm]); }, when: function (sc) { return sc.plugged() && sc.val[hm] > 0.02; }, fadeIn: 2500, fadeOut: 3500 });
    });
    EL.forEach(function (e, i) {
      parts['element' + (i ? i + 1 : '')] = { name: 'element', can: [{ v: 'turn on', m: 'h' + i, to: 'up' }, { v: 'put a pan on' }], zoom: 1.7, view: { pitch: 45, yaw: -15 }, pose: { ['h' + i]: 0.6 } };
    });
    lights.push({ g: 'slight', col: [255, 140, 40], fadeIn: 120, fadeOut: 300, when: function (sc) {
      if (!sc.plugged()) return false;
      for (var i = 0; i < 5; i++) if (sc.val['h' + i] > 0.02) return true;
      return false;
    } });
    var m = define('stove', { name: 'stove', view: { yaw: -26, pitch: 28, zoom: 0.8 }, groups: { owin: { parent: 'odoor' } }, shapes: shapes, motions: motions, lights: lights, parts: parts });
    withPower(m, powered([[20, 5, -22], [20, 1.2, -28], [10, 1.5, -32]], 4, -32));
  })();

  /* ── stand mixer: a bowl, an arm (the head) that lifts, a speed lever 0 · 1 · 2 · 3, and two attachments:
        a flat beater (the paddle), a wire whisk and a dough hook. One is on the mixer, the others lie on the table beside it.
        The attachment turns only with the arm down; lifting the arm turns the mixer off (the lever goes back to 0).
        "Change the attachment": the arm goes up, the attachment comes off and goes to the table, the other one goes on, the arm comes down ── */
  (function () {
    var BODY = '#d64550', ARM = -55, PIVOT = [0, 22, -10], SHAFT = [0, 0, 2];
    var running = function (sc) { return sc.plugged() && sc.val.speed > 0.5 && sc.val.arm < 0.02; };
    /* where an attachment is: d = 0 on the mixer … 0.3 pulled down off the shaft … 1 lying on the table (left of the mixer) */
    var SPOT = { dB: -7, dW: 0, dH: 8 };
    /* planetary action: the shaft goes round the bowl (a circle 2.2 from its middle) while the attachment turns the other
       way on the shaft, so it reaches every part of the bowl. The orbit's angle is the 'mplanet' spin's */
    var ORBIT = 2.2;
    var orbit = function (sc) {
      var i = 0; sc.m.spins.forEach(function (sp, k) { if (sp.g === 'mplanet') i = k; });
      var a = sc.sp[i].a * Math.PI / 180; return [ORBIT * Math.sin(a), 0, -ORBIT * Math.cos(a)];
    };   /* where each one lies on the table (how far forward) */
    var placeOps = function (sc, k) {
      var d = sc.val[k], pull = Math.min(1, d / 0.3), u = d <= 0.3 ? 0 : ease((d - 0.3) / 0.7);
      var out = [{ move: [0, -3 * pull, 0] }];
      if (pull < 1) out.unshift({ move: mul(orbit(sc), 1 - pull) });   /* on the shaft, it goes round with it (back to the middle as it comes off) */
      if (sc.val.arm && u < 1) out.push({ rot: { ax: 'x', pivot: PIVOT }, deg: ARM * sc.val.arm * (1 - u) });   /* it goes with the head, less and less */
      if (u) {
        out.push({ rot: { ax: 'z', pivot: [0, 9.75, 2] }, deg: 90 * u });   /* it lies down… */
        out.push({ move: add(mul([-15, -6.45, 2 + SPOT[k]], u), [0, 7 * Math.sin(Math.PI * u), 0]) });   /* …on the table (up over the bowl on the way) */
      }
      return out;
    };
    var beater = [
      C([0, 19.6, 2], 'y', 0.5, 3.4, '#c9d0d7', 'beater', 'beater', { seg: 10 }),   /* its shaft, that goes up into the head */
      B([-3, -2.4, 7.5, 18, 1.7, 2.3], '#e6e9ec', 'beater', 'beater'),
      B([2.4, 3, 7.5, 18, 1.7, 2.3], '#e6e9ec', 'beater', 'beater'),
      B([-3, 3, 7.5, 8.1, 1.7, 2.3], '#e6e9ec', 'beater', 'beater'),
      B([-3, 3, 17.4, 18, 1.7, 2.3], '#e6e9ec', 'beater', 'beater'),
      B([-0.3, 0.3, 8.1, 17.4, 1.7, 2.3], '#e6e9ec', 'beater', 'beater')
    ];
    /* the wire whisk: four loops of wire (eight wires) from the top down to a round bottom */
    var whisk = [C([0, 17.6, 2], 'y', 0.95, 2, '#c9d0d7', 'whisk', 'whisk', { seg: 14 })];
    for (var L = 0; L < 4; L++) {
      var phi = L * Math.PI / 4, pts = [];
      var at = function (q, side) { var r = 3.3 * Math.sin(Math.PI * Math.pow(q, 1.6)) * side; return [r * Math.cos(phi), 16.8 - 9.3 * q, 2 + r * Math.sin(phi)]; };
      for (var i = 0; i <= 14; i++) pts.push(at(i / 14, 1));
      for (i = 13; i >= 0; i--) pts.push(at(i / 14, -1));
      whisk.push({ t: 'tube', pts: pts, r: 0.13, col: '#dfe4e8', part: 'whisk', group: 'whisk' });
    }
    /* the dough hook: a shaft, then a hook that curls round and down */
    var hookPts = [[0, 17, 2], [0, 15.6, 2], [0, 14.6, 2]];
    for (i = 1; i <= 16; i++) { var q = i / 16, an = q * 1.55 * Math.PI, rr = 0.3 + 2.3 * q; hookPts.push([rr * Math.cos(an), 14.6 - 6.2 * q, 2 + rr * Math.sin(an)]); }
    var lastH = hookPts[hookPts.length - 1]; hookPts.push([lastH[0] * 1.05, lastH[1] + 0.9, lastH[2] * 1.05 - 0.05]);
    var hook = [C([0, 17.6, 2], 'y', 0.95, 2, '#c9d0d7', 'hook', 'hook', { seg: 14 }), { t: 'tube', pts: hookPts, r: 0.4, col: '#e6e9ec', part: 'hook', group: 'hook' }];
    var ORDER = ['dB', 'dW', 'dH'];
    /* "change the attachment" on the paddle, the whisk or the dough hook: that one goes on the mixer (the one on it goes
       to the table). Nothing to do when it is already on */
    var change = function (want) { return {
      v: 'change the attachment', period: 6800,
      noop: function (sc) { return willBe(sc, want) < 0.02; },
      seq: function (sc) {
        var on = ORDER.filter(function (k) { return sc.val[k] < 0.5; })[0] || 'dB', off = want, up = sc.val.arm > 0.9 ? 0 : 850;
        if (on === off) return [];
        return [{ m: 'speed', to: 0 }, { m: 'arm', to: 1 },
          { m: on, to: 1, wait: up, dur: 1500 }, { m: off, to: 0, wait: up + 1700, dur: 1500 }, { m: 'arm', to: 0, wait: up + 3400 }];
      }
    }; };
    var m = define('mixer', {
      name: 'stand mixer', view: { yaw: -40, pitch: 16, zoom: 1.0 },
      groups: { beater: { ops: function (sc) { return placeOps(sc, 'dB'); } }, whisk: { ops: function (sc) { return placeOps(sc, 'dW'); } }, hook: { ops: function (sc) { return placeOps(sc, 'dH'); } },
        mhub: { ops: function (sc) { return [{ move: orbit(sc) }].concat(sc.ops('head')); } } },
      shapes: [
        B([-9, 9, 0, 3, -14, 10], BODY, null, null, { id: 'mbase' }),
        C([0, 3.3, 2], 'y', 6, 0.6, '#b9c0c8', null, null, { seg: 24, on: 'mbase' }),
        /* the bowl: round, wider in the middle than at the bottom, a little narrower at the top (turned like a pot) */
        lathe([0, 2], [[3.9, 3.6], [5.4, 4.1], [6.6, 5.2], [7.4, 6.8], [7.9, 8.8], [8.0, 10.9], [7.9, 12.9], [7.6, 14.6], [7.2, 14.6]], 28, false, '#d5dce2', 'bowl', { seamless: true }),
        lathe([0, 2], [[3.4, 3.9], [5.0, 4.4], [6.2, 5.5], [7.0, 7.0], [7.5, 8.9], [7.6, 10.9], [7.5, 12.9], [7.2, 14.55]], 28, true, '#9aa3ad', 'bowl', { seamless: true }),
        { t: 'tube', pts: [[7.8, 12.6, 2], [9.2, 12.6, 2], [10.2, 11.9, 2], [10.5, 10.4, 2], [10.2, 8.9, 2], [9.2, 7.9, 2], [7.4, 7.5, 2]], r: 0.55, col: '#c3cad1', part: 'bowl' },   /* the handle */
        B([-4, 4, 3, 22, -13, -7], BODY, null, null, { id: 'mcol' }),
        /* the head (the arm), on a hinge at the top of the column, and the shaft the attachments go on */
        B([-4.5, 4.5, 20, 29, -13.5, 8], BODY, 'arm', 'head', { id: 'mhead' }),
        C([0, 24.5, 8.6], 'z', 2.6, 1.2, '#b9c0c8', 'arm', 'head', { seg: 18, on: 'mhead' }),
        C([0, 19.2, 2], 'y', 0.45, 2.6, '#b9c0c8', 'arm', 'mhub', { seg: 10, on: 'mhead' }),   /* the shaft: it goes round (planetary) */
        /* the speed lever on the right side of the stand (the column): it stays put when the arm lifts */
        rotBox([4.0, 4.5, 14, 15.9, -10.3, -9.7], 'x', 37.5, [4.25, 14, -10], '#2f3338', 'knob', 'msw', { on: 'mcol' }),
        rotBox([4.0, 4.8, 15.7, 16.5, -10.45, -9.55], 'x', 37.5, [4.25, 14, -10], '#2f3338', 'knob', 'msw', { on: 'mcol' })
      ].concat(beater).concat(whisk).concat(hook),
      motions: {
        arm: { do: [{ g: 'head', rot: { ax: 'x', pivot: PIVOT, deg: ARM } }], dur: 800 },
        speed: { do: [{ g: 'msw', rot: { ax: 'x', pivot: [4.25, 14, -10], deg: -25 } }], dur: 220 },
        dB: { do: [], dur: 1500, start: 0 },   /* the beater: on the mixer */
        dW: { do: [], dur: 1500, start: 1 },   /* the whisk: on the table */
        dH: { do: [], dur: 1500, start: 1 }    /* the dough hook: on the table */
      },
      /* the numbers by the lever */
      displays: [{ id: 'mmarks', on: 'mcol', part: 'knob', at: [4, 17.8, -10], u: [0, 0, -1], v: [0, 1, 0], h: 1.4, text: '0123', col: '#fbe3e5', bg: BODY, when: function () { return true; } }],
      spins: [
        { g: 'mplanet', ax: 'y', pivot: SHAFT, ease: 600, rate: function (sc) { return running(sc) ? -sc.val.speed * 75 : 0; } },   /* the orbit, the other way */
        { g: 'beater', ax: 'y', pivot: SHAFT, ease: 600, rate: function (sc) { return running(sc) && sc.val.dB < 0.01 ? sc.val.speed * 220 : 0; } },
        { g: 'whisk', ax: 'y', pivot: SHAFT, ease: 600, rate: function (sc) { return running(sc) && sc.val.dW < 0.01 ? sc.val.speed * 300 : 0; } },
        { g: 'hook', ax: 'y', pivot: SHAFT, ease: 600, rate: function (sc) { return running(sc) && sc.val.dH < 0.01 ? sc.val.speed * 160 : 0; } }
      ],
      /* lifting the arm turns the mixer off */
      timers: [{ when: function (sc) { return sc.val.arm > 0.05 && sc.val.speed > 0.02; }, after: 0, act: { m: 'speed', to: 0 } }],
      parts: {
        knob: { name: 'knob', can: [{ v: 'switch on', m: 'speed', to: 1 }, { v: 'change the speed', m: 'speed', to: 'cycle', max: 3 }, { v: 'switch off', m: 'speed', to: 0 }], zoom: 2.6, view: { yaw: -80, pitch: 12 } },
        arm: { name: 'arm', can: [{ v: 'lift', m: 'arm', to: 1 }, { v: 'lower', m: 'arm', to: 0 }], zoom: 1.2, view: { yaw: -70, pitch: 10 } },
        beater: { name: 'paddle', can: [{ v: 'mix', m: 'speed', to: 1, if: function (sc) { return sc.val.dB < 0.5; } }, change('dB')], zoom: 1.2, view: { yaw: -30, pitch: 20 } },
        whisk: { name: 'whisk', can: [{ v: 'whisk', m: 'speed', to: 1, if: function (sc) { return sc.val.dW < 0.5; } }, change('dW')], zoom: 1.2, view: { yaw: -30, pitch: 20 } },
        hook: { name: 'dough hook', can: [{ v: 'knead', m: 'speed', to: 1, if: function (sc) { return sc.val.dH < 0.5; } }, change('dH')], zoom: 1.2, view: { yaw: -30, pitch: 20 } },
        bowl: { name: 'bowl', can: [{ v: 'put the ingredients in' }], zoom: 1.6, view: { yaw: -30, pitch: 35 } }
      }
    });
    withPower(m, powered([[6, 1.5, -14], [6, 1.2, -19], [0, 1.5, -22]], -6, -22));
  })();

  /* ── desk lamp: the bulb shines when it is switched on and plugged in — not while it is being changed ── */
  withPower(define('lamp', {
    name: 'lamp', view: { yaw: -28, pitch: 14 },
    groups: { bulb: { parent: 'shade' } },
    shapes: [
      C([0, 1, 0], 'y', 7, 2, '#2f3338'),
      B([2.5, 5, 2, 2.8, 2.2, 4.4], '#e9ecef', 'switch', 'lsw'),
      { t: 'tube', pts: [[0, 2, -1], [0, 17, -4], [7, 27, -1]], r: 0.65, col: '#2f3338' },
      C([8, 24.5, 0], 'y', 6, 5, '#2c7a7b', 'shade', 'shade', { r2: 2.2 }),
      C([8, 21.8, 0], 'y', 1.8, 2.4, '#ecece2', 'bulb', 'bulb', { seg: 14 })
    ],
    motions: {
      lsw: { do: [{ g: 'lsw', rot: { ax: 'x', pivot: [3.75, 2.4, 3.3], deg: 18 } }], dur: 240 },
      shade: { do: [{ g: 'shade', rot: { ax: 'z', pivot: [7, 27, -1], deg: 22 } }], dur: 700 },
      bulb: { do: [{ g: 'bulb', move: [0, -3, 0] }], dur: 500 }
    },
    lights: [{ g: 'bulb', col: [255, 222, 120], glow: [8, 21.8, 0], glowBias: 5, fadeIn: 150, fadeOut: 250,
      when: function (sc) { return sc.on('lsw') && sc.plugged() && sc.val.bulb < 0.02; } }],
    parts: {
      switch: { name: 'switch', can: [{ v: 'switch on', m: 'lsw', to: 1 }, { v: 'switch off', m: 'lsw', to: 0 }], zoom: 2.8, view: { pitch: 40, yaw: -10 } },
      shade: { name: 'shade', can: [{ v: 'move', m: 'shade', to: 'toggle' }], zoom: 1.6 },
      bulb: { name: 'light bulb', can: [{ v: 'change', m: 'bulb', to: 'bounce' }, { v: 'switch on', m: 'lsw', to: 1 }], zoom: 1.9, view: { pitch: -15 } }
    }
  }), powered([[0, 1, -7], [0, 1, -12], [-5, 1.5, -16]], -9, -16));

  /* ── smartphone on a stand: a touch screen, three buttons, a camera with a flash (it has a battery: no plug) ── */
  (function () {
    var pon = function (sc) { return sc.on('pon'); };
    /* taking a photo: the screen flashes white for a moment */
    var shutter = ['pscr'].concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (i) { return 'vbar' + i; })).map(function (g) {
      return { g: g, col: [255, 255, 255], when: function (sc) { return sc.on('pon') && sc.val.snap > 0.35; }, fadeIn: 40, fadeOut: 260 };
    });
    var m = define('phone', {
      name: 'smartphone', view: { yaw: -24, pitch: 10, zoom: 0.95 },
      shapes: [
        B([-5, 5, 0, 0.8, -3.5, 2.5], '#b9c0c8'),
        B([-5, 5, 0.8, 2.0, 0.55, 1.5], '#b9c0c8'),
        rotBox([-3, 3, 0.8, 8, -1.4, -0.6], 'x', -12, [0, 0.8, -0.6], '#aab2bb'),
        B([-3.8, 3.8, 1, 17, -0.45, 0.45], '#22262b', null, null, { id: 'pbody' }),
        B([-3.4, 3.4, 2.2, 16.2, 0.45, 0.5], '#0d1014', 'screen', 'pscr', { id: 'pscr', on: 'pbody' }),
        B([-0.9, 0.9, 16.45, 16.65, 0.45, 0.5], '#3a3f46', null, null, { on: 'pbody', layer: 2 }),
        B([-1.4, 1.4, 1.45, 1.75, 0.45, 0.5], '#3a3f46', 'speaker', null, { on: 'pbody', layer: 2 })
      ].concat([
        /* the camera on the back: no faces looking forward, so nothing shows through the screen */
        B([1.4, 3.3, 14.4, 16.4, -0.5, -0.45], '#15181b', 'camera', null, { id: 'pcam', on: 'pbody', skip: ['front', 'left', 'right', 'top', 'bottom'] }),
        C([2.35, 15.9, -0.5], 'z', 0.5, 0.02, '#1e3f66', 'camera', null, { on: 'pcam', layer: 2, seg: 14, flat: true, open: 'top' }),
        C([2.35, 14.9, -0.5], 'z', 0.4, 0.02, '#1e3f66', 'camera', null, { on: 'pcam', layer: 2, seg: 14, flat: true, open: 'top' }),
        B([0.2, 1.0, 15.6, 16.2, -0.5, -0.45], '#d8d2b8', 'camera', 'flash', { on: 'pbody', skip: ['front', 'left', 'right', 'top', 'bottom'] })
      ]),
      motions: {
        vol: VOL.vol, vshow: VOL.vshow,
        pon: { do: [], dur: 200, start: 1 },
        snap: { do: [], dur: 420 }
      },
      lights: shutter.concat([
        { g: 'pscr', col: [44, 92, 168], when: pon, fadeIn: 350, fadeOut: 300 },
        /* the flash: very bright, with a big white glow behind the phone */
        { g: 'flash', col: [255, 255, 255], glow: [0.6, 15.9, -0.9], glowR: 18, glowCol: 'white', glowBias: 0.3, when: function (sc) { return sc.val.snap > 0.12; }, fadeIn: 30, fadeOut: 500 }
      ]),
      /* the home screen: three pages (apps, widgets, more apps); hidden while the screen flashes for a photo */
      screens: [{ on: 'pscr', tl: [-3.4, 16.2, 0.5], u: [6.8, 0, 0], v: [0, -14, 0], fade: 'pscr', w: 360, h: 740,
        show: function (sc) { return sc.on('pon') && sc.val.snap < 0.3; }, id: function (sc) { return TV.idFor('home:' + (sc.state.home || 0)); } }],
      parts: {
        screen: { name: 'screen', can: [{ v: 'tap', fx: 'tap', at: [0.8, 9, 0.55] }, { v: 'swipe', fx: 'swipe', from: [2.2, 8, 0.55], to: [-2.2, 8, 0.55], also: { fx: 'next', key: 'home', n: 3, wait: 380 } }], zoom: 1.15, view: { yaw: -8, pitch: 6 } },
        camera: { name: 'camera', can: [{ v: 'take a photo', m: 'snap', to: 'bounce' }], zoom: 2.2, view: { yaw: 160, pitch: 10 } },
        speaker: { name: 'speaker', can: [{ v: 'turn up the volume', m: 'vol', to: 'up', also: louder[1] }, { v: 'turn down the volume', m: 'vol', to: 'down', also: quieter[1] }], zoom: 2.4, view: { yaw: -8, pitch: 6 } }
      }
    });
    merge(m, volumeBar(-2.6, 2.6, 4.2, 1.4, 0.5, 'pscr', 5, pon, [44, 92, 168]));   /* above the home screen picture */
    merge(m, buttons([
      { e: [3.8, 4.1, 12, 14, -0.25, 0.25], move: [-0.18, 0, 0], also: { m: 'pon', to: 'toggle' }, more: [{ v: 'switch on', m: 'pon', to: 1 }, { v: 'switch off', m: 'pon', to: 0 }], view: { yaw: 60, pitch: 8 } },
      { e: [-4.1, -3.8, 13, 14.6, -0.25, 0.25], move: [0.18, 0, 0], also: louder, more: [{ v: 'turn up the volume', m: 'vol', to: 'up', also: louder[1] }], view: { yaw: -70, pitch: 8 } },
      { e: [-4.1, -3.8, 10.8, 12.4, -0.25, 0.25], move: [0.18, 0, 0], also: quieter, more: [{ v: 'turn down the volume', m: 'vol', to: 'down', also: quieter[1] }], view: { yaw: -70, pitch: 8 } }
    ], { prefix: 'phb', col: '#3a3f46', zoom: 1.8 }));
  })();

  /* ── TV and its remote control: the picture changes with the channel; a red light on standby ── */
  (function () {
    var PICS = [   /* the picture on each channel: sky / middle / bottom / a spot */
      [[110, 180, 240], [120, 200, 110], [70, 150, 70], [255, 220, 80]],
      [[250, 150, 90], [200, 90, 110], [60, 40, 80], [255, 205, 90]],
      [[30, 60, 120], [220, 225, 235], [200, 40, 40], [255, 255, 255]],
      [[255, 130, 205], [120, 230, 255], [255, 230, 90], [130, 255, 130]]
    ];
    var VIDS = [   /* the other sources: video 1 (a game), video 2 (nothing connected: a blue screen) */
      [[24, 22, 48], [70, 200, 95], [44, 40, 70], [240, 70, 70]],
      [[30, 70, 210], [30, 70, 210], [30, 70, 210], [30, 70, 210]]
    ];
    var pal = function (sc) { return sc.state.src ? VIDS[sc.state.src - 1] : PICS[sc.state.ch % PICS.length]; };
    var tvOn = function (sc) { return sc.on('tvon') && sc.plugged(); };
    var pic = function (i) { return { g: 'pic' + i, col: function (sc) { return pal(sc)[i]; }, when: function (sc) { return tvOn(sc) && sc.state.src; }, fadeIn: 400, fadeOut: 300 }; };   /* the video sources; the TV channels show a programme */
    var osd = { m: 'osd', to: 'bounce' };
    var m = define('tv', {
      name: 'TV', view: { yaw: -22, pitch: 14, zoom: 0.95 }, channels: 6, sources: 3,
      groups: { remote: {} },
      shapes: [
        B([-12, 12, 0, 1.2, -7, 5], '#2a2e33'),
        B([-3, 3, 1.2, 8, -2.4, -0.8], '#2a2e33'),
        B([-25, 25, 8, 37, -1.5, 1.5], '#1d2024', null, null, { id: 'tvb' }),
        B([-17, 17, 12, 33, -2.2, -1.5], '#24282d', null, null, { skip: ['front', 'left', 'right', 'top', 'bottom'], on: 'tvb' }),
        B([-23.5, 23.5, 9.5, 35.5, 1.5, 1.58], '#0b0d10', 'screen', 'tvs', { id: 'tvs', on: 'tvb' }),
        B([-23.5, 23.5, 27, 35.5, 1.58, 1.62], '#0b0d10', 'screen', 'pic0', { on: 'tvs', layer: 2, seamless: true, skip: ['back', 'top', 'bottom', 'left', 'right'] }),
        B([-23.5, 23.5, 18, 27, 1.58, 1.62], '#0b0d10', 'screen', 'pic1', { on: 'tvs', layer: 2, seamless: true, skip: ['back', 'top', 'bottom', 'left', 'right'] }),
        B([-23.5, 23.5, 9.5, 18, 1.58, 1.62], '#0b0d10', 'screen', 'pic2', { on: 'tvs', layer: 2, seamless: true, skip: ['back', 'top', 'bottom', 'left', 'right'] }),
        B([12, 18, 28.5, 33.5, 1.62, 1.66], '#0b0d10', 'screen', 'pic3', { on: 'tvs', layer: 3, seamless: true, skip: ['back', 'top', 'bottom', 'left', 'right'] }),
        B([20.5, 21.7, 8.5, 9.1, 1.5, 1.6], '#3a1616', null, 'tvled', { on: 'tvb', layer: 2 }),
        B([-12, 10, 8.35, 9.15, 1.5, 1.56], '#2c3036', 'speaker', null, { on: 'tvb', layer: 2 }),
        /* the remote control, lying in front of the TV */
        B([6, 10, 0, 1.4, 14.75, 28.75], '#454b54', 'remote', 'remote', { id: 'rbody' }),
        B([6.6, 9.4, 1.4, 1.43, 23.75, 27.75], '#5a616b', 'remote', 'remote', { on: 'rbody', layer: 2 })
      ],
      motions: {
        tvon: { do: [], dur: 200, start: 1 },
        osd: { do: [], dur: 1100 },
        vol: VOL.vol, vshow: VOL.vshow,
        rlift: { do: [{ g: 'remote', rot: { ax: 'x', pivot: [8, 0.7, 21.75], deg: 30 } }, { g: 'remote', move: [4, 9, 6] }], dur: 800 }
      },
      /* the programme on the channel (TV source only): a scene drawn on the screen */
      screens: [{ on: 'tvs', tl: [-23.5, 35.5, 1.66], u: [47, 0, 0], v: [0, -26, 0], fade: 'tvs', w: 640, h: 360,
        show: function (sc) { return tvOn(sc) && sc.state.src !== 2; }, id: function (sc) { return TV.idFor(sc.state.src === 1 ? 'game' : sc.state.ch); } }],   /* VIDEO-1: a game console */
      /* the on-screen display: the channel or the source, for a moment after it changes */
      displays: [0, 1].map(function (k) {   /* a dark shadow, then the green letters */
        return { id: 'osd' + k, g: 'tvs', on: 'tvs', layer: 4 + k, part: 'screen', at: [-15.5 + (k ? 0 : 0.14), 32.6 - (k ? 0 : 0.14), 1.67], h: 2.3, font: 'pix',
          col: k ? '#7dff9a' : '#000000', bg: k ? '#1c3a1c' : '#000000', fadeIn: 80, fadeOut: 300,
          when: function (sc) { return tvOn(sc) && sc.val.osd > 0.04; }, textFn: function (sc) { return sc.state.src ? 'VIDEO-' + sc.state.src : 'CH ' + (sc.state.ch + 1); } };
      }),
      lights: [0, 1, 2, 3].map(pic).concat([
        { g: 'tvs', col: [20, 24, 30], when: tvOn, fadeIn: 400, fadeOut: 300 },
        { g: 'tvled', col: [255, 40, 40], when: function (sc) { return sc.plugged() && !sc.on('tvon'); }, fadeIn: 200, fadeOut: 800 }
      ]),
      parts: {
        screen: { name: 'screen', can: [{ v: 'watch', m: 'tvon', to: 1 }, { v: 'switch on', m: 'tvon', to: 1 }, { v: 'switch off', m: 'tvon', to: 0 }, { v: 'change the input/source', fx: 'source', also: [{ m: 'tvon', to: 1 }, osd] }], zoom: 1.1 },
        remote: { name: 'remote control', can: [{ v: 'pick up', m: 'rlift', to: 1 }, { v: 'put down', m: 'rlift', to: 0 }, { v: 'change the channel', fx: 'channel', dir: 1, also: [{ m: 'tvon', to: 1 }, osd] },
          { v: 'change the input/source', fx: 'source', also: [{ m: 'tvon', to: 1 }, osd] },
          { v: 'turn up the volume', m: 'vol', to: 'up', also: louder[1] }, { v: 'turn down the volume', m: 'vol', to: 'down', also: quieter[1] }], zoom: 2.2, view: { pitch: 40, yaw: -15 } },
        speaker: { name: 'speaker', can: [{ v: 'turn up the volume', m: 'vol', to: 'up', also: louder[1] }, { v: 'turn down the volume', m: 'vol', to: 'down', also: quieter[1] }], zoom: 2.4, view: { yaw: -10, pitch: 8 } }
      }
    });
    /* the volume on the screen, in the same letters, in the middle: VOLUME ||||||---- (one | for each of 10 steps) */
    m.displays = m.displays.concat([0, 1].map(function (k) {
      return { id: 'vosd' + k, g: 'tvs', on: 'tvs', layer: 4 + k, part: 'screen', at: [0 + (k ? 0 : 0.14), 11.6 - (k ? 0 : 0.14), 1.67], h: 2.3, font: 'pix',
        col: k ? '#7dff9a' : '#000000', bg: k ? '#1c3a1c' : '#000000', fadeIn: 80, fadeOut: 300,
        when: function (sc) { return tvOn(sc) && sc.val.vshow > 0.04; },
        textFn: function (sc) { var n = Math.round(sc.val.vol * 10); return 'VOLUME ' + new Array(n + 1).join('|') + new Array(11 - n).join('-'); } };
    }));
    var R = { parent: 'remote', move: [0, -0.25, 0], view: { pitch: 55, yaw: -10 }, zoom: 3 };
    var rb = function (x, z, col, also, more) { z += 6.75; return Object.assign({ e: [x, x + 1.2, 1.4, 1.75, z, z + 1.2], col: col, also: also, more: more }, R); };
    merge(m, buttons([
      { e: [15, 18, 8.3, 9.2, 1.5, 1.85], col: '#3a3f46', move: [0, 0, -0.3], also: { m: 'tvon', to: 'toggle' }, more: [{ v: 'switch on', m: 'tvon', to: 1 }, { v: 'switch off', m: 'tvon', to: 0 }], view: { yaw: -10, pitch: 6 }, zoom: 3 },
      rb(6.6, 9.2, '#d9483b', { m: 'tvon', to: 'toggle' }, [{ v: 'switch on', m: 'tvon', to: 1 }, { v: 'switch off', m: 'tvon', to: 0 }]),
      rb(8.2, 9.2, '#5fa8d3', [{ fx: 'source' }, osd], [{ v: 'change the input/source', fx: 'source', also: osd }]),
      rb(8.2, 11.5, '#e9ecef', [{ fx: 'channel', dir: 1 }, osd], [{ v: 'change the channel', fx: 'channel', dir: 1, also: osd }]),
      rb(8.2, 13.4, '#e9ecef', [{ fx: 'channel', dir: -1 }, osd], [{ v: 'go back a channel', fx: 'channel', dir: -1, also: osd }]),
      rb(6.6, 11.5, '#9fb0c0', louder, [{ v: 'turn up the volume', m: 'vol', to: 'up', also: louder[1] }]),
      rb(6.6, 13.4, '#9fb0c0', quieter, [{ v: 'turn down the volume', m: 'vol', to: 'down', also: quieter[1] }])
    ], { prefix: 'tvb' }));
    withPower(m, powered([[20, 10, -1.5], [20, 1.2, -6], [12, 1.5, -12]], 6, -12));
  })();

  /* ── fan: three blades that spin; a toggle switch with 0 · 1 · 2 · 3 ── */
  (function () {
    var blades = [];
    for (var i = 0; i < 3; i++) blades.push(rotBox([-1.8, 1.8, 25.5, 33.5, 3.0, 3.35], 'z', i * 120, [0, 24, 0], '#7cc4c8', 'blade', 'blades'));
    var guard = [{ t: 'tube', pts: ring([0, 24, 4.6], 10.6, 28), r: 0.2, col: '#b8c0c8', group: 'head' }, { t: 'tube', pts: ring([0, 24, 1.6], 10.6, 28), r: 0.2, col: '#b8c0c8', group: 'head' }];
    for (i = 0; i < 6; i++) {
      var a = i / 6 * Math.PI * 2;
      guard.push({ t: 'tube', pts: [[1.9 * Math.cos(a), 24 + 1.9 * Math.sin(a), 4.8], [10.6 * Math.cos(a), 24 + 10.6 * Math.sin(a), 4.6]], r: 0.16, col: '#b8c0c8', group: 'head' });
    }
    var m = define('fan', {
      name: 'fan', view: { yaw: -30, pitch: 12, zoom: 0.95 },
      shapes: [
        C([0, 1, 0], 'y', 9, 2, '#e8ebee'),
        B([-3, 3, 2, 4.2, 4, 8], '#d5dade', 'switch', null, { id: 'fhous' }),
        rotBox([-0.35, 0.35, 4.2, 6.2, 5.0, 5.8], 'z', 37.5, [0, 4.2, 5.4], '#2f3338', 'switch', 'fsw'),
        rotBox([-0.6, 0.6, 6.0, 6.8, 4.9, 5.9], 'z', 37.5, [0, 4.2, 5.4], '#2f3338', 'switch', 'fsw'),
        C([0, 12, -2], 'y', 0.9, 20, '#cfd5db'),
        C([0, 24, -1], 'z', 3.2, 7, '#e8ebee', null, 'head'),
        C([0, 27.8, -2], 'y', 0.7, 1.6, '#2f3338', 'knob', 'swk', { seg: 12 }),
        C([0, 24, 3.2], 'z', 1.6, 1.4, '#cfd5db', 'blade', 'blades', { seg: 14 })
      ].concat(blades).concat(guard).concat([
        C([0, 24, 4.85], 'z', 1.9, 0.35, '#2c7a7b', null, 'head', { seg: 16 })
      ]),
      groups: { blades: { parent: 'head' }, swk: { parent: 'head' } },
      motions: {
        swing: { do: [{ g: 'swk', move: [0, -0.7, 0] }], dur: 300 },
        speed: { do: [{ g: 'fsw', rot: { ax: 'z', pivot: [0, 4.2, 5.4], deg: -25 } }], dur: 220 }
      },
      /* the numbers by the switch */
      displays: [{ id: 'fmarks', on: 'fhous', part: 'switch', at: [0, 4.2, 7.0], u: [1, 0, 0], v: [0, 0, -1], h: 1.4, text: '0123', col: '#3a3f45', bg: '#d5dade', when: function () { return true; } }],
      spins: [
        { g: 'blades', ax: 'z', pivot: [0, 24, 0], ease: 900, rate: function (sc) { return sc.plugged() ? Math.max(0, sc.val.speed) * 400 : 0; } },
        /* swing: the head turns from side to side while the knob is down and the fan is on */
        { g: 'head', ax: 'y', pivot: [0, 24, -2], swing: 40, hz: 0.14, ease: 700, when: function (sc) { return sc.on('swing') && sc.plugged() && sc.val.speed > 0.5; } }
      ],
      parts: {
        switch: { name: 'switch', can: [{ v: 'switch on', m: 'speed', to: 1 }, { v: 'change the speed', m: 'speed', to: 'cycle', max: 3 }, { v: 'switch off', m: 'speed', to: 0 }], zoom: 3, view: { pitch: 45, yaw: -10 } },
        blade: { name: 'blade', can: [{ v: 'spin', m: 'speed', to: 1 }], zoom: 1.4, view: { yaw: -15, pitch: 6 } },
        knob: { name: 'knob', can: [{ v: 'push down', m: 'swing', to: 1 }, { v: 'pull up', m: 'swing', to: 0 }], zoom: 1.3, view: { yaw: -20, pitch: 30 }, pose: { speed: 2 } }
      }
    });
    withPower(m, powered([[0, 1, -9], [0, 1, -13], [-5, 1.5, -17]], -9, -17));
  })();

  /* ── stereo: a radio display, a CD tray, a volume knob, buttons, two speakers that move with the music ── */
  (function () {
    var playing = function (sc) { return sc.on('play') && sc.plugged(); };
    var speaker = function (x, k) {
      return [
        B([x - 4.5, x + 4.5, 0, 16, -7, 7], '#3a3f46', null, null, { id: 'spk' + k }),
        C([x, 9.5, 7.2], 'z', 3.3, 0.4, '#1b1e22', 'speaker' + (k ? '2' : ''), 'cone' + k, { on: 'spk' + k, seg: 22 }),
        C([x, 9.5, 7.45], 'z', 1.1, 0.3, '#30353c', 'speaker' + (k ? '2' : ''), 'cone' + k, { on: 'spk' + k, layer: 2, seg: 14 }),
        C([x, 3.6, 7.15], 'z', 1.3, 0.3, '#1b1e22', 'speaker' + (k ? '2' : ''), 'tw' + k, { on: 'spk' + k, seg: 14 })
      ];
    };
    /* the music's beat: the big speaker (the woofer) thumps at about 120 beats a minute, each gap a little different;
       the small one (the tweeter) ticks about four times as often. Each hit: out quickly, back slowly */
    var env = function (t, d) { return t == null || t < 0 ? 0 : t < 18 ? t / 18 : Math.exp(-(t - 18) / d); };
    /* every song (a CD track, a radio station) has its own beat: a tempo for the bass, a rate for the treble, and
       verses and choruses of so many beats (the chorus louder, with more treble) */
    var rnd = function (n) { return Math.floor(Math.random() * n); };
    var song = function () {
      var k = 60000 / (92 + 48 * Math.random());
      return { k: k, h: k / [2, 3, 4][rnd(3)], verse: [16, 24, 32][rnd(3)], chorus: [8, 12, 16][rnd(3)], bass: 0.8 + 0.25 * Math.random(), treble: 0.65 + 0.35 * Math.random() };
    };
    var fresh = function (st) { st.kCount = 0; st.kNext = st.hNext = null; };
    /* the CD: 6 … 10 tracks of about three minutes; after the last one it starts again */
    var cd = function (st) { if (!st.tracks) { st.tracks = 6 + rnd(5); st.track = 1; st.tpos = 0; st.tlen = 160 + rnd(41); st.cprof = song(); } return st; };
    /* pauses of a second, with no sound: changing the input (the screen says TUNER or CD), and before a track starts
       playing (the screen shows only the track number). The track's pause comes after the input's */
    var trackPause = function (st, now) { st.p2 = Math.max(st.p1 || 0, now) + 1000; };
    var nextTrack = function (st, now) { cd(st); st.track = st.track % st.tracks + 1; st.tpos = 0; st.tlen = 160 + rnd(41); st.cprof = song(); fresh(st); if (now != null) trackPause(st, now); };
    var radio = function (st) { if (!st.freq) { st.freq = (87.9 + 0.2 * rnd(101)).toFixed(1); st.rprof = song(); } return st; };
    var nextStation = function (st) { var f; do { f = (87.9 + 0.2 * rnd(101)).toFixed(1); } while (f === st.freq); st.freq = f; st.rprof = song(); fresh(st); };
    var NEXT = { fx: 'do', fn: function (sc, now) { if (sc.state.smode) nextTrack(sc.state, playing(sc) ? now : null); else nextStation(radio(sc.state)); } };
    var SOURCE = { fx: 'do', fn: function (sc, now) {
      var st = sc.state; st.smode = st.smode ? 0 : 1; fresh(st);
      st.p1 = now + 1000; st.p1t = st.smode ? 'CD' : 'TUNER'; st.p2 = 0;
      if (st.smode && playing(sc)) trackPause(st, now);
    } };
    var STOP = { fx: 'do', fn: function (sc) { if (sc.state.smode) cd(sc.state).tpos = 0; } };
    var beat = function (sc, ms) {
      var st = sc.state, now = sc.now, on = playing(sc), P = st.smode ? cd(st).cprof : radio(st).rprof;
      if (on && !st.wasOn && st.smode) trackPause(st, now);   /* play pressed on a CD: the track number first */
      st.wasOn = on;
      var hold = now < Math.max(st.p1 || 0, st.p2 || 0);
      st.paused = hold;
      if (hold) { st.kNext = st.hNext = null; st.kAt = st.hAt = null; }   /* silence: the beat starts again after the pause */
      if (on && !hold) {
        if (st.smode) { st.tpos += ms / 1000; if (st.tpos >= st.tlen) { nextTrack(st, now); P = st.cprof; } }   /* the CD's clock */
        var chorus = (st.kCount || 0) % (P.verse + P.chorus) >= P.verse;
        st.chorus = chorus;
        /* a steady tempo all through the song: each beat is due exactly one beat after the last one (on the clock, not
           when the frame came), and the treble ticks fall on the same grid, starting on the beat */
        if (st.kNext == null || st.kNext < now - 1000) st.kNext = now;
        if (now >= st.kNext) {
          st.kAt = st.kNext; st.hNext = st.kNext; st.kNext += P.k; st.kCount = (st.kCount || 0) + 1;
          st.kA = P.bass * (chorus ? 1 : 0.62) * (0.9 + 0.2 * Math.random());
          st.kAmp = [0, 1, 2, 3, 4, 5, 6].map(function () { return 0.8 + 0.3 * Math.random(); });
        }
        if (st.hNext != null && now >= st.hNext && st.hNext < st.kNext - 1) {   /* the verse: the treble half as often, and softer */
          st.hAt = st.hNext; st.hNext += P.h * (chorus ? 1 : 2);
          st.hAmp = P.treble * (chorus ? 1 : 0.7) * (0.6 + 0.4 * Math.random());
        }
      }
      st.kEnv = env(st.kAt == null ? null : now - st.kAt, 130) * (st.kA || 1);
      st.hEnv = env(st.hAt == null ? null : now - st.hAt, 45) * (st.hAmp || 1);
      return on || hold || st.kEnv > 0.01 || st.hEnv > 0.01;
    };
    /* the graphic equalizer: 7 bands × 8 steps that dance with the music — higher when it is louder */
    var EQ = { shapes: [], lights: [] }, BANDS = 7, STEPS = 8;
    /* the bands follow the speakers: the low bands (left) jump with the big speaker, the high bands (right) with the small one */
    var level = function (sc, b) {
      var st = sc.state, k = st.kEnv || 0, h = st.hEnv || 0, amp = st.kAmp ? st.kAmp[b] : 1;
      if (st.paused) return 0;
      var lo = Math.max(0, 1 - b / 4), hi = Math.max(0, (b - 2) / 4), mid = Math.max(0, 1 - Math.abs(b - 3) / 3);
      var v = 0.08 + lo * k * amp + hi * h + 0.35 * mid * (0.6 * k + 0.4 * h);
      return Math.min(1, v * sc.val.vol * 1.35);
    };
    for (var b = 0; b < BANDS; b++) for (var j = 0; j < STEPS; j++) {
      var x = -7.6 + b * 1.6, y = 13.1 + j * 0.46, g = 'eq' + b + '_' + j;
      EQ.shapes.push(B([x, x + 1.15, y, y + 0.34, 10.15, 10.17], '#0c1318', 'screen2', g, { on: 'eqs', layer: 2, seamless: true }));
      EQ.lights.push({ g: g, col: j < 5 ? [80, 230, 110] : j < 7 ? [255, 210, 60] : [255, 70, 60], fadeIn: 50, fadeOut: 160,
        when: (function (b, j) { return function (sc) { return playing(sc) && level(sc, b) * STEPS > j + 0.5; }; })(b, j) });
    }
    var spk = { name: 'speaker', can: [{ v: 'listen to music', m: 'play', to: 1 }, { v: 'turn up the volume', m: 'vol', to: 'up', also: { m: 'play', to: 1 } }, { v: 'turn down the volume', m: 'vol', to: 'down', also: { m: 'play', to: 1 } }], zoom: 1.8, view: { yaw: -15, pitch: 8 } };
    var woof = function (sc) { return [{ move: [0, 0, 0.8 * (sc.state.kEnv || 0) * sc.val.vol] }]; };
    var tweet = function (sc) { return [{ move: [0, 0, 0.4 * (sc.state.hEnv || 0) * sc.val.vol] }]; };
    var m = define('stereo', {
      name: 'stereo', view: { yaw: -22, pitch: 16, zoom: 1.05 },
      update: beat,
      groups: { cone0: { ops: woof }, cone1: { ops: woof }, tw0: { ops: tweet }, tw1: { ops: tweet } },
      shapes: [
        B([-12, 12, 0, 18, -10, 10], '#2b2f35', null, null, { id: 'sb' }),
        B([-8.2, 4.2, 12.8, 17, 10, 10.15], '#0c1318', 'screen2', null, { id: 'eqs', on: 'sb' }),
        B([-8, 4, 6.5, 9, 10, 10.15], '#0f2a3a', 'screen', 'sscr', { id: 'sscr', on: 'sb' }),
        B([-8.2, 4.2, 10.4, 11.9, 10, 10.05], '#17191d', null, null, { on: 'sb' }),
        /* the CD tray: inside the stereo until it opens (clipZ: nothing behind the front is drawn) */
        B([-8, 4, 10.5, 11.8, 0, 10.08], '#202328', 'tray', 'tray', { id: 'tray', clipZ: 10, bias: 1 }),
        C([-2, 11.82, 5], 'y', 4.4, 0.04, '#cfd8e3', 'tray', 'tray', { on: 'tray', layer: 2, clipZ: 10.1, seg: 24, flat: true, open: 'bottom' }),
        C([-2, 11.86, 5], 'y', 0.8, 0.04, '#8a96a4', 'tray', 'tray', { on: 'tray', layer: 3, clipZ: 10.1, seg: 12, flat: true, open: 'bottom' }),
        C([8, 7.5, 10.6], 'z', 2.4, 1.2, '#9aa3ad', 'knob', 'sknob', { seg: 22, id: 'svk', on: 'sb' }),
        /* the knob's mark: at volume 0 it points down-left, at 1 down-right (it turns 270°) */
        rotBox([7.7, 8.3, 8.6, 9.7, 11.2, 11.35], 'z', 135, [8, 7.5, 10.6], '#f2f4f6', 'knob', 'sknob', { on: 'svk', layer: 2 })
      ].concat(speaker(-19.5, 0)).concat(speaker(19.5, 1)),
      motions: {
        tray: { do: [{ g: 'tray', move: [0, 0, 9] }], dur: 900 },
        vol: { do: [{ g: 'sknob', rot: { ax: 'z', pivot: [8, 7.5, 10.6], deg: -270 } }], dur: 400, start: 0.6, step: 0.1 },
        play: { do: [], dur: 200 }
      },
      lights: [{ g: 'sscr', col: [22, 66, 90], when: plugged, fadeIn: 300, fadeOut: 500 }],
      /* the display (16 segments): the radio station (FM 99.9), or the CD's track and time (01 2:22) */
      displays: [{ id: 'sdisp', g: 'sscr', on: 'sscr', part: 'screen', at: [-2, 7.75, 10.15], h: 1.6, font: 'seg16', cells: 8, text: 'FM 98.5', col: '#7fe0ff', bg: '#0f2a3a', when: plugged,
        textFn: function (sc) {
          var st = sc.state;
          if (sc.now < (st.p1 || 0)) return st.p1t;   /* changing the input: TUNER / CD */
          if (!st.smode) return 'FM ' + radio(st).freq;
          cd(st); if (sc.now < (st.p2 || 0)) return two(st.track);   /* before the track plays: its number only */
          var t = Math.floor(st.tpos); return two(st.track) + ' ' + Math.floor(t / 60) + ':' + two(t % 60);
        } }],
      parts: {
        screen: { name: 'screen', can: [{ v: 'read' }], zoom: 2.6, view: { yaw: -8, pitch: 8 } },
        screen2: { name: 'equalizer', can: [{ v: 'watch', m: 'play', to: 1 }, { v: 'turn up the volume', m: 'vol', to: 'up', also: { m: 'play', to: 1 } }, { v: 'turn down the volume', m: 'vol', to: 'down', also: { m: 'play', to: 1 } }], zoom: 2.6, view: { yaw: -8, pitch: 8 } },
        tray: { name: 'CD tray', can: [{ v: 'open', m: 'tray', to: 1 }, { v: 'close', m: 'tray', to: 0 }, { v: 'put a CD in' }], zoom: 2.2, view: { yaw: -20, pitch: 30 }, at: [-2, 11.2, 10.1], pose: { tray: 1 } },
        knob: { name: 'knob', can: [{ v: 'turn', m: 'vol', to: 'up' }, { v: 'turn up the volume', m: 'vol', to: 'up' }, { v: 'turn down the volume', m: 'vol', to: 'down' }], zoom: 2.8, view: { yaw: -12, pitch: 8 } },
        speaker: spk, speaker2: spk
      }
    });
    merge(m, buttons([
      { e: [-8, -6.1, 3, 4.6, 10, 10.5], col: '#5fbf7f', also: [{ m: 'play', to: 1 }], more: [{ v: 'play music', m: 'play', to: 1 }] },
      { e: [-5.75, -3.85, 3, 4.6, 10, 10.5], col: '#d9483b', also: [{ m: 'play', to: 0 }, STOP], more: [{ v: 'stop the music', m: 'play', to: 0, also: STOP }] },
      { e: [-3.5, -1.6, 3, 4.6, 10, 10.5], col: '#e9ecef', also: [{ m: 'tray', to: 'toggle' }], more: [{ v: 'open the CD tray', m: 'tray', to: 1 }, { v: 'close the CD tray', m: 'tray', to: 0 }] },
      { e: [-1.25, 0.65, 3, 4.6, 10, 10.5], col: '#e9ecef', also: NEXT, more: [{ v: 'change the station', fx: 'do', fn: NEXT.fn, noop: function (sc) { return !!sc.state.smode; } }, { v: 'skip a track', fx: 'do', fn: NEXT.fn, noop: function (sc) { return !sc.state.smode; } }] },
      { e: [1.0, 2.9, 3, 4.6, 10, 10.5], col: '#5fa8d3', also: SOURCE, more: [{ v: 'change the input/source', fx: 'do', fn: SOURCE.fn },
        { v: 'listen to the radio', fx: 'do', fn: function (sc, now) { if (sc.state.smode) SOURCE.fn(sc, now); }, also: { m: 'play', to: 1 }, noop: function (sc) { return !sc.state.smode && sc.val.play > 0.5; } },
        { v: 'play a CD', fx: 'do', fn: function (sc, now) { if (!sc.state.smode) SOURCE.fn(sc, now); }, also: { m: 'play', to: 1 }, noop: function (sc) { return !!sc.state.smode && sc.val.play > 0.5; } }] }
    ], { prefix: 'sbt', move: [0, 0, -0.35], on: 'sb', zoom: 3, view: { yaw: -10, pitch: 10 } }));
    merge(m, EQ);
    withPower(m, powered([[10, 3, -10], [10, 1.2, -15], [2, 1.5, -18]], -4, -18));
  })();

  /* ── refrigerator: a fridge and a freezer, shelves with food, a light that comes on when the door opens ── */
  (function () {
    var food = function (s) { s.bias = (s.bias || 0) - 2.5; return s; };
    var FD = drawers('fdoor', ['sh1', 'sh2']);
    var TSET0 = 6 / 21;   /* the knob starts at -18 (of -24 … -3) */
    /* the freezer's fan, on its back wall behind a grille: it turns while both doors are closed */
    var FAN = [0, 50.5, -12.9], fan = [C([0, 50.5, -12.9], 'z', 0.9, 0.05, '#5a6470', 'fan', 'ffan', { on: 'zin', layer: 2, flat: true, open: 'bottom', seg: 12 })];
    for (var fb = 0; fb < 4; fb++) fan.push({ t: 'faces', faces: [[[-0.7, 0, 0], [0.7, 0, 0], [1.1, 4.2, 0], [-1.1, 4.2, 0]].map(function (p) { return add(rotate(p, 'z', fb * 90 + 20, [0, 0, 0]), FAN); })],
      col: '#7b8794', part: 'fan', group: 'ffan', on: 'zin', layer: 2 });
    var grille = [];
    var bar = function (e) { return B(e, '#eef1f4', 'fan', null, { on: 'zin', layer: 3, skip: ['back', 'top', 'bottom', 'left', 'right'] }); };
    grille.push(bar([-5.6, 5.6, 55.6, 56.2, -12.95, -12.75]), bar([-5.6, 5.6, 44.8, 45.4, -12.95, -12.75]), bar([-5.6, -5, 45.4, 55.6, -12.95, -12.75]), bar([5, 5.6, 45.4, 55.6, -12.95, -12.75]));
    for (var gy2 = 46.6; gy2 < 55; gy2 += 1.3) grille.push(bar([-5, 5, gy2, gy2 + 0.35, -12.95, -12.75]));
    var m = define('fridge', {
      name: 'refrigerator', view: { yaw: -32, pitch: 14, zoom: 0.85 },
      groups: { fscrg: { parent: 'zdoor' } },
      /* the freezer temperature: up while a door is open, back down to the knob's setting when they are closed */
      update: function (sc, ms) {
        var st = sc.state, set = -24 + 21 * sc.val.tset, dt = ms / 1000;
        if (st.temp == null) st.temp = set;
        var t0 = st.temp, open = sc.val.zdoor + sc.val.fdoor / 4;
        if (!sc.plugged()) st.temp = Math.min(20, st.temp + 0.15 * dt);
        else if (open > 0.02) st.temp = Math.min(20, st.temp + 1.6 * open * dt);
        else if (st.temp > set) st.temp = Math.max(set, st.temp - 0.7 * dt);
        else st.temp = Math.min(set, st.temp + 0.3 * dt);
        return st.temp !== t0;
      },
      shapes: [
        B([-15, 15, 0, 60, -14, 14], '#eef1f4', null, null, { skip: ['front'], bias: 4 }),   /* the outside walls: in front of everything inside */
        B([-15, -14, 0, 60, 13.6, 14], '#eef1f4'), B([14, 15, 0, 60, 13.6, 14], '#eef1f4'),
        B([-15, 15, 59, 60, 13.6, 14], '#eef1f4'), B([-15, 15, 0, 2, 13.6, 14], '#eef1f4'), B([-15, 15, 40, 42, 13.6, 14], '#eef1f4'),
        B([-14, 14, 2, 40, -13, 14], '#dfe6ec', null, null, { inside: true, skip: ['front'], id: 'fin' }),
        B([-14, 14, 42, 59, -13, 14], '#d3dde6', null, null, { inside: true, skip: ['front'], id: 'zin' }),
        B([-14, 14, 14, 14.5, -13, 12], '#cfe3ef', 'shelf', 'sh1', { bias: -2.5 }),
        B([-14, 14, 27, 27.5, -13, 12], '#cfe3ef', 'shelf2', 'sh2', { bias: -2.5 }),
        B([-4, 4, 39.6, 40, -2, 5], '#e7e5dc', null, 'flight', { on: 'fin', skip: ['top'] }),
        food(C([-9, 20.5, -5], 'y', 1.6, 12, '#4caf50', null, 'sh1', { seg: 14 })),
        food(B([-3, 2, 14.5, 22, -8, -3], '#f6f6f2', null, 'sh1')),
        food(C([7, 3.8, 0], 'y', 2.1, 3.6, '#d9483b', null, null, { seg: 14 })),
        food(B([3, 10, 27.5, 30, -7, 0], '#f2c94c', null, 'sh2')),
        food(B([-8, 4, 42, 44, -9, 6], '#bde3f5')),
        /* the doors */
        B([-15, 15, 2, 40, 14, 16], '#e4e8ec', 'door', 'fdoor', { id: 'fd', bias: 5 }),
        B([11, 12.5, 24, 36, 16, 18.2], '#b9c0c8', 'handle', 'fdoor', { on: 'fd', layer: 2 }),
        B([-15, 15, 42, 59, 14, 16], '#e4e8ec', 'freezer', 'zdoor', { id: 'zd', bias: 5 }),
        B([11, 12.5, 45, 55, 16, 18.2], '#b9c0c8', 'handle2', 'zdoor', { on: 'zd', layer: 2 }),
        B([-10.5, -2.5, 52, 55.6, 16, 16.12], '#102830', 'screen', 'fscrg', { id: 'fscr', on: 'zd', layer: 2 }),
        /* the thermostat knob, on the back wall of the fridge, upper left */
        C([-10, 36, -12.4], 'z', 1.8, 1.2, '#8d97a3', 'knob', 'tkn', { on: 'fin', seg: 18, id: 'tk2' }),
        rotBox([-10.25, -9.75, 36.4, 37.6, -11.8, -11.7], 'z', 135 - 270 * TSET0, [-10, 36, -12.4], '#f4f6f8', 'knob', 'tkn', { on: 'tk2', layer: 2 })
      ].concat(fan).concat(grille),
      motions: {
        fdoor: { do: [{ g: 'fdoor', rot: { ax: 'y', pivot: [-15, 0, 14], deg: -100 } }], dur: 900 },
        sh1: { do: [{ g: 'sh1', move: [0, 0, 11] }], dur: 700 },
        sh2: { do: [{ g: 'sh2', move: [0, 0, 11] }], dur: 700 },
        zdoor: { do: [{ g: 'zdoor', rot: { ax: 'y', pivot: [-15, 0, 14], deg: -100 } }], dur: 900 },
        tset: { do: [{ g: 'tkn', rot: { ax: 'z', pivot: [-10, 36, -12.4], deg: -270 } }], dur: 300, start: TSET0, step: 1 / 21 }
      },
      lights: [
        { g: 'flight', col: [255, 248, 210], glow: [0, 38.6, 1.5], glowR: 8, glowBias: 6, when: function (sc) { return sc.val.fdoor > 0.15 && sc.plugged(); }, fadeIn: 150, fadeOut: 300 },
        { g: 'fscrg', col: [22, 70, 84], when: plugged, fadeIn: 300, fadeOut: 500 }
      ],
      displays: [{ id: 'fdisp', g: 'fscrg', on: 'fscr', part: 'screen', at: [-6.5, 53.8, 16.12], h: 2.2, text: '-18°', col: '#7fe0ff', bg: '#102830', when: plugged,
        textFn: function (sc) { var t = Math.round(sc.state.temp == null ? -24 + 21 * sc.val.tset : sc.state.temp); return (t < 0 ? '-' : '') + Math.abs(t) + '°'; } }],
      spins: [{ g: 'ffan', ax: 'z', pivot: FAN, ease: 1200, rate: function (sc) { return sc.plugged() && sc.val.fdoor < 0.02 && sc.val.zdoor < 0.02 ? 720 : 0; } }],
      parts: {
        door: { name: 'door', can: [FD.open, FD.close], zoom: 1.1 },
        freezer: { name: 'freezer door', can: [{ v: 'open', m: 'zdoor', to: 1 }, { v: 'close', m: 'zdoor', to: 0 }], zoom: 1.4, view: { pitch: 18 } },
        handle: { name: 'handle', can: [FD.pull()], zoom: 2, view: { yaw: -20 } },
        handle2: { name: 'handle', can: [{ v: 'pull', m: 'zdoor', to: 'toggle' }], zoom: 2, view: { yaw: -20 } },
        screen: { name: 'screen', can: [{ v: 'read' }], zoom: 3, view: { yaw: -10, pitch: 8 } },
        knob: { name: 'knob', can: [{ v: 'raise the temperature', m: 'tset', to: 'up' }, { v: 'lower the temperature', m: 'tset', to: 'down' }, { v: 'turn', m: 'tset', to: 'up' }], zoom: 2.6, view: { yaw: -20, pitch: 15 }, pose: { fdoor: 1 } },
        fan: { name: 'fan', can: [{ v: 'spin' }, { v: 'cool the freezer' }], zoom: 2.2, view: { yaw: -15, pitch: 15 }, pose: { zdoor: 1 } },
        shelf: { name: 'shelf', can: [FD.out('sh1'), FD.back('sh1'), { v: 'put food on' }], zoom: 1.4, view: { yaw: -25, pitch: 20 }, pose: { fdoor: 1 } },
        shelf2: { name: 'shelf', can: [FD.out('sh2'), FD.back('sh2'), { v: 'put food on' }], zoom: 1.4, view: { yaw: -25, pitch: 20 }, pose: { fdoor: 1 } }
      }
    });
    withPower(m, powered([[10, 3, -14], [10, 1.2, -19], [2, 1.5, -23]], -4, -23));
  })();

  /* ── dishwasher: a door that opens down, two racks that slide out onto it (plates below, cups above), spray arms
        that turn while it runs, a detergent dispenser inside the door, and a screen with the minutes left.
        It runs with the door closed (a minute a second); open it soon after it finishes and steam comes out ── */
  (function () {
    var running = function (sc) { return sc.on('dwrun') && sc.plugged() && sc.val.dwdoor < 0.03 && (sc.state.dwt || 0) > 0; };
    var DW = drawers('dwdoor', ['rk1', 'rk2']);
    var STEEL = '#d3d8dd', WIRE = '#e3e7eb', TUB = '#b9c2ca';
    /* a wire rack at height y: rails round the bottom and the top, posts, and wires across */
    var rack = function (y, h, part, g) {
      var o = [], W = function (e) { o.push(B(e, WIRE, part, g)); };
      [[12.6, 13], [-13, -12.6]].forEach(function (z) { W([-13, 13, y, y + 0.4, z[0], z[1]]); W([-13, 13, y + h, y + h + 0.4, z[0], z[1]]); });
      [[-13, -12.6], [12.6, 13]].forEach(function (x) { W([x[0], x[1], y, y + 0.4, -13, 13]); W([x[0], x[1], y + h, y + h + 0.4, -13, 13]); });
      [-13, -6.6, 0, 6.6, 12.7].forEach(function (x) { W([x, x + 0.3, y, y + h, 12.65, 12.95]); W([x, x + 0.3, y, y + h, -12.95, -12.65]); });
      [-6.6, 0, 6.6].forEach(function (z) { W([-12.95, -12.65, y, y + h, z, z + 0.3]); W([12.65, 12.95, y, y + h, z, z + 0.3]); });
      for (var z = -10.4; z < 12; z += 2.6) W([-12.6, 12.6, y + 0.05, y + 0.3, z - 0.13, z + 0.13]);
      return o;
    };
    var shapes = [
      B([-15, 15, 2, 42, -15, 15], STEEL, null, null, { skip: ['front'], bias: 4 }),
      B([-15, -13.5, 2, 42, 14.6, 15], STEEL), B([13.5, 15, 2, 42, 14.6, 15], STEEL), B([-13.5, 13.5, 40, 42, 14.6, 15], STEEL), B([-13.5, 13.5, 2, 4, 14.6, 15], STEEL),
      B([-13.5, 13.5, 4, 40, -14, 15], TUB, null, null, { inside: true, skip: ['front'] }),
      B([-15, 15, 0, 3.5, 12.5, 15.4], '#3a3f46'),   /* the kick plate */
      /* the spray arms: one under each rack */
      C([0, 4.6, 0], 'y', 1.1, 1.2, '#9aa3ad', 'spray arm', 'arm1', { seg: 12 }),
      rotBox([-11, 11, 5.1, 5.7, -0.8, 0.8], 'y', 20, [0, 0, 0], '#8d97a3', 'spray arm', 'arm1'),
      C([0, 21.9, 0], 'y', 0.9, 1.4, '#9aa3ad', 'spray arm', 'arm2', { seg: 12 }),
      rotBox([-9, 9, 21.3, 21.8, -0.7, 0.7], 'y', -35, [0, 0, 0], '#8d97a3', 'spray arm', 'arm2')
    ].concat(rack(7, 5.6, 'rack', 'rk1')).concat(rack(23.4, 4.4, 'rack2', 'rk2'));
    /* plates standing in the bottom rack, cups upside down in the top one */
    for (var k = 0; k < 5; k++) shapes.push(C([-6, 11.4, -8 + k * 3.6], 'z', 4.2, 0.35, '#f6f5f0', null, 'rk1', { seg: 22, bias: -3 }));
    for (k = 0; k < 4; k++) shapes.push(C([7, 10.4, -7 + k * 4.4], 'z', 3.2, 0.35, ['#5fa8d3', '#f2c94c', '#5fa8d3', '#f2c94c'][k], null, 'rk1', { seg: 18, bias: -3 }));
    [[-8, -6], [-2.5, -6], [3, -6], [8.5, -6], [-8, 3], [-2.5, 3], [3, 3], [8.5, 3]].forEach(function (c, i) {
      shapes.push(C([c[0], 26, c[1]], 'y', 1.7, 4.4, ['#d9483b', '#f4f4f0', '#4caf50', '#f4f4f0'][i % 4], null, 'rk2', { seg: 14, bias: -3, tag: 'cups' }));
    });
    shapes = shapes.concat([
      /* the door, its liner and the detergent dispenser on the inside, the handle and the controls along the top */
      B([-15, 15, 3.5, 42, 15, 16.5], STEEL, 'door', 'dwdoor', { id: 'dwd', bias: 5 }),
      B([-13.5, 13.5, 5, 40, 14.8, 15], TUB, 'door', 'dwdoor', { id: 'dwin', bias: 5 }),
      B([-3, 3, 26, 30, 14.35, 14.8], '#dfe3e8', 'dispenser', 'dwdoor', { on: 'dwin', layer: 2 }),
      B([-3, 3, 26, 30, 14.22, 14.35], '#f2f4f6', 'dispenser', 'dlid', { on: 'dwin', layer: 3 }),
      B([-7, 7, 34.6, 35.6, 16.5, 17.9], '#9aa3ad', 'handle', 'dwdoor', { on: 'dwd', layer: 2 }),
      B([-15, 15, 38, 42, 16.5, 16.62], '#30353c', null, 'dwdoor', { id: 'dwpanel', on: 'dwd', layer: 2 }),
      B([-4.5, 1.5, 38.8, 41.3, 16.62, 16.7], '#102830', 'screen', 'dwscr', { id: 'dwscr', on: 'dwpanel', layer: 3 }),
      B([3.2, 4, 39.7, 40.5, 16.62, 16.68], '#1f3527', null, 'dwled', { on: 'dwpanel', layer: 3 })
    ]);
    var startSeq = function (sc, to) { return [{ m: 'dwrun', to: to }].concat((sc.state.dwt || 0) > 0 ? [] : [{ fx: 'timer', key: 'dwt', set: 60 }]); };
    var m = define('dishwasher', {
      name: 'dishwasher', view: { yaw: -30, pitch: 20, zoom: 0.82 },
      groups: { dlid: { parent: 'dwdoor' }, dwscr: { parent: 'dwdoor' }, dwled: { parent: 'dwdoor' }, arm2: { parent: 'rk2' } },
      update: function (sc, ms) {
        var st = sc.state;
        if (!running(sc)) return st.dwend != null && st.dwend > sc.now - 9000;
        st.dwt = Math.max(0, st.dwt - ms / 1000);
        if (!st.dwt) { sc.play({ m: 'dwrun', to: 0 }); st.dwend = sc.now; }
        return true;
      },
      /* the door opened just after it finished: steam comes out */
      steam: [{ at: [0, 41, 16], g: 'dwdoor', every: 200, life: 1800, rise: [0, 7, 3], r0: 1, r1: 5, op: 0.7, when: function (sc) { return sc.state.dwend != null && sc.state.dwend > sc.now - 9000 && sc.val.dwdoor > 0.25; } }],
      shapes: shapes,
      motions: {
        dwdoor: { do: [{ g: 'dwdoor', rot: { ax: 'x', pivot: [0, 3.5, 16.5], deg: 88 } }], dur: 950 },
        rk1: { do: [{ g: 'rk1', move: [0, 0, 18] }], dur: 800 },
        rk2: { do: [{ g: 'rk2', move: [0, 0, 16] }], dur: 800 },
        dlid: { do: [{ g: 'dlid', rot: { ax: 'x', pivot: [0, 30, 14.3], deg: 100 } }], dur: 400 },
        dwrun: { do: [], dur: 200 }
      },
      lights: [
        { g: 'dwscr', col: [22, 70, 84], when: plugged, fadeIn: 300, fadeOut: 500 },
        { g: 'dwled', col: [70, 235, 110], when: running, fadeIn: 150, fadeOut: 300 }
      ],
      displays: [{ id: 'dwdisp', g: 'dwscr', on: 'dwscr', part: 'screen', at: [-1.5, 40.05, 16.7], h: 1.7, text: '00', col: '#7fe0ff', bg: '#102830', when: plugged,
        textFn: function (sc) { return two(Math.ceil(sc.state.dwt || 0)); } }],
      spins: [
        { g: 'arm1', ax: 'y', pivot: [0, 0, 0], ease: 800, rate: function (sc) { return running(sc) ? 260 : 0; } },
        { g: 'arm2', ax: 'y', pivot: [0, 0, 0], ease: 800, rate: function (sc) { return running(sc) ? -300 : 0; } }
      ],
      parts: {
        door: { name: 'door', can: [DW.open, DW.close], zoom: 1.1 },
        handle: { name: 'handle', can: [DW.pull()], zoom: 2, view: { yaw: -15, pitch: 12 } },
        rack: { name: 'bottom rack', can: [DW.out('rk1'), DW.back('rk1', 'push in'), { v: 'put the plates in' }], zoom: 1.4, view: { yaw: -25, pitch: 35 }, pose: { dwdoor: 1 } },
        rack2: { name: 'top rack', can: [DW.out('rk2'), DW.back('rk2', 'push in'), { v: 'put the cups in' }], zoom: 1.4, view: { yaw: -25, pitch: 35 }, pose: { dwdoor: 1 } },
        'spray arm': { name: 'spray arm', can: [{ v: 'spray water' }, { v: 'spin' }], zoom: 1.6, view: { yaw: -20, pitch: 40 }, pose: { dwdoor: 1, rk1: 1 } },
        dispenser: { name: 'detergent dispenser', can: [
          { v: 'open', seq: function (sc) { return sc.val.dwdoor > 0.9 ? [{ m: 'dlid', to: 1 }] : [{ m: 'dwdoor', to: 1 }, { m: 'dlid', to: 1, wait: 1000 }]; }, noop: function (sc) { return willBe(sc, 'dlid') > 0.98; } },
          { v: 'close', m: 'dlid', to: 0 }, { v: 'put the detergent in' }], zoom: 2.4, view: { yaw: -15, pitch: 60 }, pose: { dwdoor: 1 } },
        screen: { name: 'screen', can: [{ v: 'read' }], zoom: 2.8, view: { yaw: -10, pitch: 10 } }
      }
    });
    merge(m, buttons([
      { e: [6, 8.6, 39, 41.1, 16.62, 17], col: '#5fbf7f', also: { seq: function (sc) { return startSeq(sc, 'toggle'); } },
        more: [{ v: 'start the machine', seq: function (sc) { return startSeq(sc, 1); } }, { v: 'stop the machine', m: 'dwrun', to: 0 }] },
      { e: [9.6, 12.2, 39, 41.1, 16.62, 17], also: { fx: 'do', fn: function (sc) { var t = sc.state.dwt || 0; sc.state.dwt = t < 30 ? 30 : t < 60 ? 60 : t < 90 ? 90 : 30; } },
        more: [{ v: 'choose a program', fx: 'do', fn: function (sc) { var t = sc.state.dwt || 0; sc.state.dwt = t < 30 ? 30 : t < 60 ? 60 : t < 90 ? 90 : 30; } }] }
    ], { prefix: 'dwb', move: [0, 0, -0.3], on: 'dwpanel', parent: 'dwdoor', zoom: 2.8, view: { yaw: -12, pitch: 12 } }));
    withPower(m, powered([[10, 3, -15], [10, 1.2, -21], [2, 1.5, -25]], -4, -25));
  })();

  /* ── espresso machine (like the Cuisinart EM-100): a portafilter that turns to unlock and comes off, a control
        knob (espresso · off · steam · hot water), a power button with a power light and a ready light, a steam wand with its
        knob on the side, a drip tray with a cup on it, a water tank at the back and a cup warmer on top.
        Switched on, it heats up (the ready light comes on); turned to espresso with the portafilter locked in,
        coffee runs into the cup; turned to steam with the steam knob open, steam comes out of the wand ── */
  (function () {
    var STEEL = '#c9ced4', BLACK = '#2b2e33', HEAT = 3200;
    var ready = function (sc) { return sc.plugged() && sc.on('pon') && (sc.state.eh || 0) >= HEAT; };
    var locked = function (sc) { return sc.val.pfout < 0.02 && sc.val.pfrot < 0.02 && !(sc.m.parts.portafilter && sc.m.parts.portafilter.missing); };
    var brewing = function (sc) { return ready(sc) && sc.val.mesp > 0.9 && locked(sc) && sc.val.dtray < 0.05 && sc.val.tank < 0.05 && (sc.state.cf || 0) < 1; };
    var steaming = function (sc) { return ready(sc) && sc.val.msteam > 0.9 && sc.val.skn > 0.5 && sc.val.tank < 0.05; };
    /* turned to espresso with no portafilter in: hot water runs straight out of the group head */
    var pfGone = function (sc) { return sc.val.pfout > 0.6 || !!(sc.m.parts.portafilter && sc.m.parts.portafilter.missing); };
    var groupWater = function (sc) { return ready(sc) && sc.val.mesp > 0.9 && pfGone(sc) && sc.val.tank < 0.05; };
    /* turned to hot water: water comes out of the steam wand */
    var wandWater = function (sc) { return ready(sc) && sc.val.mwater > 0.9 && sc.val.tank < 0.05; };
    var PF = [0, 0, 8.5], KN = [7.5, 25, 13], SK = [12, 25.5, 8.5];
    /* the portafilter: turned (unlocked) about the group head, pulled down, then put on the counter beside the machine */
    var pfOps = function (sc) {
      var r = sc.val.pfrot, d = sc.val.pfout, out = [];
      if (r) out.push({ rot: { ax: 'y', pivot: PF }, deg: 40 * r });
      if (d) {
        var down = Math.min(1, d / 0.3), u = d <= 0.3 ? 0 : ease((d - 0.3) / 0.7);
        out.push({ move: [0, -3 * down, 0] });
        if (u) out.push({ move: add(mul([17, -11.6, 3], u), [0, 5 * Math.sin(Math.PI * u), 0]) });
      }
      return out;
    };
    var takeOut = function (sc) {
      if (sc.val.pfout > 0.98) return [];
      return sc.val.pfrot > 0.9 ? [{ m: 'pfout', to: 1 }] : [{ m: 'pfrot', to: 1 }, { m: 'pfout', to: 1, wait: 650 }];
    };
    var putBack = function (sc) { return [{ m: 'pfout', to: 0 }, { m: 'pfrot', to: 0, wait: sc.val.pfout > 0.05 ? 1500 : 0 }]; };
    var PUT = { v: 'put back', seq: putBack, noop: function (sc) { return willBe(sc, 'pfout') < 0.02 && willBe(sc, 'pfrot') < 0.02; } };
    var mode = function (esp, stm, wat) { return function () { return [{ m: 'mesp', to: esp }, { m: 'msteam', to: stm }, { m: 'mwater', to: wat || 0 }]; }; };
    var shapes = [
      B([-12, 12, 0, 2.6, -12, 4], BLACK),
      B([-12, 12, 2.6, 30, -12, 4], STEEL, null, null, { id: 'ebody' }),
      B([-12, 12, 19, 30, 4, 13], STEEL, null, null, { id: 'eov' }),
      B([-11, 11, 30, 30.25, -11, 12], '#aab2ba', 'cup warmer'),
      C([-5, 31.55, -2], 'y', 1.7, 2.6, '#f4f1ea', 'cup warmer', null, { seg: 14 }), C([0, 31.55, -2], 'y', 1.7, 2.6, '#f4f1ea', 'cup warmer', null, { seg: 14 }),
      /* the group head, and the portafilter locked into it: the basket, two spouts, the black handle */
      C([0, 18.4, 8.5], 'y', 3.4, 1.2, '#8d969f', null, null, { seg: 22 }),
      C([0, 16.6, 8.5], 'y', 3.5, 2.4, '#b9c0c8', 'portafilter', 'pf', { seg: 22 }),
      C([-1, 14.9, 8.5], 'y', 0.45, 1, '#9aa3ad', 'portafilter', 'pf', { seg: 10 }), C([1, 14.9, 8.5], 'y', 0.45, 1, '#9aa3ad', 'portafilter', 'pf', { seg: 10 }),
      B([-0.7, 0.7, 16.1, 17.1, 11.8, 13.2], '#9aa3ad', 'portafilter', 'pf'),
      B([-0.95, 0.95, 15.9, 17.4, 13.2, 22.5], '#1f2226', 'portafilter', 'pf'),
      /* the drip tray with its grate, and a cup on it */
      B([-9, 9, 0.6, 3, 4, 15.5], BLACK, 'drip tray', 'dtray', { id: 'dtr' }),
      B([-8.5, 8.5, 3, 3.12, 4.4, 15], STEEL, 'drip tray', 'dtray', { on: 'dtr', layer: 2 }),
      C([0, 6.05, 8.5], 'y', 2.3, 5.8, '#f4f1ea', 'cup', 'cupg', { r2: 2.8, open: 'top', seg: 20 }),
      C([0, 6.1, 8.5], 'y', 2.1, 5.7, '#e8e4da', 'cup', 'cupg', { r2: 2.6, open: 'top', inside: true, seg: 20 }),
      C([0, 3.36, 8.5], 'y', 2.12, 0.02, '#e8e4da', 'cup', 'coffee', { flat: true, open: 'bottom', seg: 20, bias: 1 }),
      { t: 'tube', pts: [[2.4, 7.8, 8.5], [3.8, 7.6, 8.5], [4.2, 6.4, 8.5], [3.8, 5.1, 8.5], [2.5, 4.9, 8.5]], r: 0.35, col: '#f4f1ea', part: 'cup', group: 'cupg' },
      /* the controls on the front: the power button (below), its light and the ready light, the control knob */
      B([-10.6, -9.8, 27.4, 28.2, 13, 13.06], '#3a1616', 'light', 'epl', { on: 'eov', layer: 2 }),
      B([-8.6, -7.8, 27.4, 28.2, 13, 13.06], '#1f3527', 'light2', 'erl', { on: 'eov', layer: 2 }),
      C(KN, 'z', 2.4, 1.4, BLACK, 'knob', 'eknob', { id: 'ek', on: 'eov', seg: 20 }),
      B([KN[0] - 0.3, KN[0] + 0.3, 25.8, 27.1, 13.7, 13.85], '#f2f4f6', 'knob', 'eknob', { on: 'ek', layer: 2 }),
      /* the steam knob on the right side, and the steam wand */
      C(SK, 'x', 2, 1.4, BLACK, 'steam knob', 'eskn', { id: 'esk', on: 'eov', seg: 18 }),
      B([12.7, 12.85, 26.3, 27.6, 8.2, 8.8], '#f2f4f6', 'steam knob', 'eskn', { on: 'esk', layer: 2 }),
      C([9.8, 19.5, 10.5], 'y', 0.8, 1.2, '#9aa3ad', 'steam wand', null, { seg: 10 }),
      { t: 'tube', pts: finely([[9.8, 19, 10.5], [9.8, 17.6, 11], [10.3, 11.2, 12.2], [10.4, 10.4, 12.3]], 1.5), r: 0.42, col: STEEL, part: 'steam wand', group: 'wand' },
      C([10.4, 9.9, 12.3], 'y', 0.5, 1, BLACK, 'steam wand', 'wand', { seg: 10 }),
      /* the water tank at the back (see-through), with its lid */
      B([-9, 9, 3, 28, -15.5, -12], '#cfe9f7', 'water tank', 'tank', { alpha: 0.35 }),
      B([-8.6, 8.6, 3.4, 20, -15.1, -12.4], '#4f9fe0', 'water tank', 'tank', { alpha: 0.45 }),
      B([-9.2, 9.2, 28, 28.8, -15.8, -11.8], BLACK, 'water tank', 'tank')
    ];
    var m = define('espresso', {
      name: 'espresso machine', view: { yaw: -34, pitch: 14, zoom: 1.05 },
      groups: { pf: { ops: pfOps }, cupg: { parent: 'dtray' },
        coffee: { ops: function (sc) { return [{ move: [0, 4.6 * Math.min(1, sc.state.cf || 0), 0] }].concat(sc.ops('cupg')); } } },
      update: function (sc, ms) {
        var st = sc.state, on = sc.plugged() && sc.on('pon'), e0 = st.eh || 0;
        st.eh = on ? Math.min(HEAT, e0 + ms) : Math.max(0, e0 - ms);
        var b = brewing(sc);
        if (b) st.cf = Math.min(1, (st.cf || 0) + ms / 9000);
        return st.eh !== e0 || b || groupWater(sc) || wandWater(sc) || steaming(sc);
      },
      steam: [
        { kind: 'drop', tint: 'coffee', at: [-1, 14.2, 8.5], g: 'pf', every: 95, life: 420, rise: [0, -30, 0], r0: 0.3, r1: 0.32, op: 1, bias: 1.5, when: brewing },
        { kind: 'drop', tint: 'coffee', at: [1, 14.2, 8.5], g: 'pf', every: 95, life: 420, rise: [0, -30, 0], r0: 0.3, r1: 0.32, op: 1, bias: 1.5, when: brewing },
        /* steam: a fast jet out of the wand */
        { at: [10.4, 9.2, 12.3], g: 'wand', every: 55, life: 850, rise: [0, 24, 6], r0: 0.45, r1: 3.2, op: 0.85, when: steaming },
        { kind: 'drop', at: [-1.6, 17.6, 8.5], every: 85, life: 520, rise: [0, -38, 0], r0: 0.32, r1: 0.34, op: 1, bias: 1.5, when: groupWater },
        { kind: 'drop', at: [0, 17.6, 8.5], every: 70, life: 520, rise: [0, -38, 0], r0: 0.32, r1: 0.34, op: 1, bias: 1.5, when: groupWater },
        { kind: 'drop', at: [1.6, 17.6, 8.5], every: 80, life: 520, rise: [0, -38, 0], r0: 0.32, r1: 0.34, op: 1, bias: 1.5, when: groupWater },
        { kind: 'drop', at: [0, 17.6, 7], every: 90, life: 520, rise: [0, -38, 0], r0: 0.32, r1: 0.34, op: 1, bias: 1.5, when: groupWater },
        { kind: 'drop', at: [0, 17.6, 10], every: 75, life: 520, rise: [0, -38, 0], r0: 0.32, r1: 0.34, op: 1, bias: 1.5, when: groupWater },
        { at: [0, 16.5, 8.5], every: 300, life: 1400, rise: [0, 4, 1], r0: 0.6, r1: 2.4, op: 0.4, when: groupWater },
        { kind: 'drop', at: [10.4, 9.2, 12.3], g: 'wand', every: 60, life: 460, rise: [0, -31, 0], r0: 0.32, r1: 0.34, op: 1, bias: 1.5, when: wandWater },
        { at: [0, 9.5, 8.5], g: 'cupg', every: 420, life: 1800, rise: [0, 4, 0], r0: 0.8, r1: 2.6, op: 0.45, when: function (sc) { return (sc.state.cf || 0) > 0.3; } }
      ],
      shapes: shapes,
      motions: {
        pon: { do: [], dur: 200, start: 1 },
        mesp: { do: [{ g: 'eknob', rot: { ax: 'z', pivot: KN, deg: 60 } }], dur: 350 },
        msteam: { do: [{ g: 'eknob', rot: { ax: 'z', pivot: KN, deg: -60 } }], dur: 350 },
        mwater: { do: [{ g: 'eknob', rot: { ax: 'z', pivot: KN, deg: -120 } }], dur: 450 },
        skn: { do: [{ g: 'eskn', rot: { ax: 'x', pivot: SK, deg: -120 } }], dur: 450 },
        wand: { do: [{ g: 'wand', rot: { ax: 'y', pivot: [9.8, 0, 10.5], deg: 40 } }], dur: 600 },
        pfrot: { do: [], dur: 600 },
        pfout: { do: [], dur: 1400 },
        dtray: { do: [{ g: 'dtray', move: [0, 0, 10] }], dur: 700 },
        tank: { do: [{ g: 'tank', move: [0, 16, 0] }], dur: 900 }
      },
      lights: [
        { g: 'epl', col: [255, 50, 40], when: function (sc) { return sc.plugged() && sc.on('pon'); }, fadeIn: 100, fadeOut: 300 },
        { g: 'erl', col: [70, 235, 110], when: ready, fadeIn: 150, fadeOut: 300 },
        { g: 'coffee', col: [92, 52, 26], when: function (sc) { return (sc.state.cf || 0) > 0.01; }, fadeIn: 400, fadeOut: 200 }
      ],
      parts: {
        portafilter: { name: 'portafilter', can: [{ v: 'take out', seq: takeOut, undo: PUT, noop: function (sc) { return willBe(sc, 'pfout') > 0.98; } }, PUT,
          { v: 'turn', m: 'pfrot', to: 'toggle', if: function (sc) { return sc.val.pfout < 0.05; } }, { v: 'put the coffee in' }], zoom: 1.7, view: { yaw: -40, pitch: 18 } },
        knob: { name: 'knob', can: [{ v: 'turn to espresso', seq: mode(1, 0), noop: function (sc) { return willBe(sc, 'mesp') > 0.98; } },
          { v: 'turn to steam', seq: mode(0, 1), noop: function (sc) { return willBe(sc, 'msteam') > 0.98; } },
          { v: 'turn to water', seq: mode(0, 0, 1), noop: function (sc) { return willBe(sc, 'mwater') > 0.98; } },
          { v: 'turn off', seq: mode(0, 0), noop: function (sc) { return willBe(sc, 'mesp') < 0.02 && willBe(sc, 'msteam') < 0.02 && willBe(sc, 'mwater') < 0.02; } }], zoom: 2.6, view: { yaw: -15, pitch: 10 } },
        'steam knob': { name: 'steam knob', can: [{ v: 'turn', m: 'skn', to: 'toggle' }, { v: 'turn on the steam', m: 'skn', to: 1 }, { v: 'turn off the steam', m: 'skn', to: 0 }], zoom: 2.4, view: { yaw: -75, pitch: 12 } },
        'steam wand': { name: 'steam wand', can: [{ v: 'swing out', m: 'wand', to: 1 }, { v: 'swing in', m: 'wand', to: 0 }, { v: 'steam the milk' }], zoom: 1.8, view: { yaw: -45, pitch: 12 } },
        'drip tray': { name: 'drip tray', can: [{ v: 'pull out', m: 'dtray', to: 1 }, { v: 'push in', m: 'dtray', to: 0 }, { v: 'empty' }], zoom: 1.8, view: { yaw: -25, pitch: 25 } },
        cup: { name: 'cup', can: [{ v: 'drink the coffee', fx: 'do', fn: function (sc) { sc.state.cf = 0; }, noop: function (sc) { return !(sc.state.cf > 0.02); } }, { v: 'put the cup under' }], zoom: 2, view: { yaw: -25, pitch: 20 } },
        'cup warmer': { name: 'cup warmer', can: [{ v: 'put the cups on' }], zoom: 1.6, view: { yaw: -30, pitch: 45 } },
        'water tank': { name: 'water tank', can: [{ v: 'lift out', m: 'tank', to: 1 }, { v: 'put back', m: 'tank', to: 0 }, { v: 'fill with water' }], zoom: 1.5, view: { yaw: -140, pitch: 20 } },
        light: { name: 'power light', can: [{ v: 'switch on', m: 'pon', to: 1 }], zoom: 3, view: { yaw: -15, pitch: 10 } },
        light2: { name: 'ready light', can: [{ v: 'wait' }], zoom: 3, view: { yaw: -15, pitch: 10 } }
      }
    });
    merge(m, buttons([{ e: [-10.3, -8.1, 23.6, 25.8, 13, 13.6], col: BLACK, also: { m: 'pon', to: 'toggle' }, more: [{ v: 'switch on', m: 'pon', to: 1 }, { v: 'switch off', m: 'pon', to: 0 }] }],
      { prefix: 'ebt', move: [0, 0, -0.4], on: 'eov', zoom: 2.8, view: { yaw: -15, pitch: 10 } }));
    withPower(m, powered([[8, 3, -12], [8, 1.2, -18], [0, 1.5, -21]], -6, -21));
  })();

  /* ── blender: a motor base with a speed knob (0 · 1 · 2 · 3) and a power light, a jar that comes off (half full of
        water) with a lid and a blade, four bowls of fruit and a glass beside it.
        Running: the blade turns and a white vortex spins in the water (the water goes cloudy); off, it settles and the
        water clears again. "Blend" a fruit: the lid opens, the fruit goes into the jar, the blender runs and the drink
        turns the colour of the fruit in it (over 3 seconds, and then it stays that colour, not see-through).
        "Pour": the jar is lifted and tipped over the glass, and the drink goes into the glass ── */
  (function () {
    var WATER = [150, 205, 235], FOAM = [236, 244, 248], LQ0 = 12.7, LQ1 = 31.5, GL = [19, 2];
    var FRUIT = {
      banana: { name: 'banana slices', col: [243, 230, 162], at: [-15, 12] },
      strawberries: { name: 'strawberries', col: [214, 38, 58], at: [-6, 16] },
      mango: { name: 'mango slices', col: [246, 165, 48], at: [4, 16] },
      pineapple: { name: 'pineapple slices', col: [245, 214, 66], at: [13, 13] }
    };
    var FK = Object.keys(FRUIT);
    var jarOn = function (sc) { return sc.val.jarOff < 0.02 && sc.val.pour < 0.02; };
    var running = function (sc) { return sc.plugged() && sc.val.speed > 0.5 && jarOn(sc); };
    var st0 = function (sc) {   /* the drink's state: how full, its colour, how cloudy */
      var st = sc.state;
      if (st.water == null) { st.water = 0.5; st.poured = 0; st.blended = {}; st.col = WATER.slice(); st.aer = 0; st.vx = 0; st.va = 0; st.gl = 0; st.gcol = WATER.slice(); st.gsolid = false; }
      return st;
    };
    var inJar = function (sc) { return FK.filter(function (k) { return sc.val['f_' + k] > 0.99; }); };
    var level = function (sc) { var st = st0(sc); return Math.max(0, Math.min(1, st.water + 0.06 * inJar(sc).length - st.poured)); };
    var avg = function (ks) { var c = [0, 0, 0]; ks.forEach(function (k) { c = add(c, FRUIT[k].col); }); return mul(c, 1 / ks.length); };
    /* the colour and see-through-ness shown now */
    var liqCol = function (sc) { var st = st0(sc); return st.solid || st.mixing ? st.col : mix(WATER, FOAM, 0.5 * st.aer); };
    var liqOp = function (sc) { var st = st0(sc); return st.solid ? 1 : st.mixing ? 0.45 + 0.55 * st.mixT : 0.3 + 0.22 * st.aer; };
    var pouring = function (sc) { return sc.val.pour > 0.94 && level(sc) > 0.01; };
    var reset = { fx: 'do', fn: function (sc) {
      var st = st0(sc); st.water = 0.5; st.poured = 0; st.blended = {}; st.solid = false; st.mixing = false; st.col = WATER.slice(); st.aer = 0;
      FK.forEach(function (k) { sc.val['f_' + k] = 0; delete sc.anim['f_' + k]; });
    } };
    var blendSeq = function (k) { return function (sc) {
      var pre = sc.val['f_' + k] > 0.5 || level(sc) < 0.2 ? [reset] : [], w = pre.length ? 300 : 0;
      return pre.concat([{ m: 'lid', to: 1, wait: w }, { m: 'f_' + k, to: 1, wait: w + 450 }, { m: 'lid', to: 0, wait: w + 2300 },
        { m: 'speed', to: 3, wait: w + 2900 }, { m: 'speed', to: 0, wait: w + 6400 }]);
    }; };
    var pourSeq = function (sc) {
      var st = st0(sc), pre = [];
      if (level(sc) < 0.05) pre.push(reset);
      if (st.gl > 0.9) pre.push({ fx: 'do', fn: function (s2) { st0(s2).gl = 0; } });
      return pre.concat([{ m: 'speed', to: 0 }, { m: 'pour', to: 1 }, { m: 'pour', to: 0, wait: 6400 }]);
    };
    /* the jar: taken off and put on the table, or lifted and tipped over the glass (about the rim on the right) */
    var RIM = [7.2, 32.2, 0];
    var jarOps = function (sc) {
      var out = [], j = sc.val.jarOff, p = sc.val.pour;
      if (p) {
        /* straight up off the base, across above the glass, then down to the glass while it tips:
           the rim's path (the jar never goes down into the base) */
        var P = [RIM, add(RIM, [0, 16, 0]), [16.5, RIM[1] + 16, 3], [16.5, 15.2, 3]], seg = p < 0.3 ? 0 : p < 0.55 ? 1 : 2;
        var a = [0, 0.3, 0.55, 1], f = ease((p - a[seg]) / (a[seg + 1] - a[seg])), rim = add(P[seg], mul(sub(P[seg + 1], P[seg]), f));
        var t = seg < 2 ? 0 : f;
        if (t) out.push({ rot: { ax: 'z', pivot: RIM }, deg: -105 * t });
        out.push({ move: sub(rim, RIM) });
      } else if (j) {
        var v = ease(j);
        out.push({ move: add(mul([-23, -10.4, -7], v), [0, 8 * Math.sin(Math.PI * v), 0]) });
      }
      return out;
    };
    var liqOps = function (sc) { return [{ scale: [1, Math.max(0.002, level(sc)) / 0.999 * (LQ1 - LQ0) / (LQ1 - LQ0), 1], pivot: [0, LQ0, 0] }].concat(sc.ops('jar')); };
    /* a fruit: from its bowl up and over into the jar; blended: gone (into the base, out of sight) */
    var fruitOps = function (k) { return function (sc) {
      var v = sc.val['f_' + k], F = FRUIT[k], st = st0(sc);
      if (st.blended[k]) return [{ move: [-F.at[0], 2, -F.at[1]] }];
      if (!v) return [];
      var from = [0, 0, 0], top = [-F.at[0], 36, -F.at[1]], inside = [-F.at[0], 15, -F.at[1]], pos;
      if (v < 0.65) { var u = ease(v / 0.65); pos = add(mul(top, u), [0, 6 * Math.sin(Math.PI * u), 0]); }
      else { var w = (v - 0.65) / 0.35; pos = add(top, mul(sub(inside, top), w * w)); }
      var out = [{ move: add(from, pos) }];
      if (v > 0.99) {
        if (st.mixing) out.push({ rot: { ax: 'y', pivot: [0, 0, 0] }, deg: st.va * 1.5 }, { scale: [1, 1, 1].map(function () { return Math.max(0.02, 1 - st.mixT); }), pivot: [0, 16.5, 0] });
        out = out.concat(sc.ops('jar'));
      }
      return out;
    }; };
    var shapes = [
      B([-8, 8, 0, 10, -8, 8], '#2f3338', null, null, { id: 'bbase' }),
      B([-7.5, 7.5, 10, 10.4, -7.5, 7.5], '#b9c0c8'),
      C([0, 5, 8.55], 'z', 2.1, 1.1, '#e9ecef', 'knob', 'bknob', { id: 'bkn', on: 'bbase', seg: 20 }),
      B([-0.25, 0.25, 5.6, 6.9, 9.1, 9.25], '#2f3338', 'knob', 'bknob', { on: 'bkn', layer: 2 }),
      B([-5.4, -4.6, 6.6, 7.4, 8, 8.06], '#3a1616', 'light', 'blight', { on: 'bbase', layer: 2 }),
      /* the jar: collar, glass (see-through, inside and out), handle on the left, lid, blade */
      B([-6, 6, 10.4, 12.6, -6, 6], '#202326', 'jar', 'jar'),
      C([0, 22.4, 0], 'y', 5.6, 19.6, '#e6f3f8', 'jar', 'jar', { r2: 7.2, open: 'top', seg: 26, alpha: 0.2 }),
      C([0, 22.45, 0], 'y', 5.35, 19.5, '#e6f3f8', 'jar', 'jar', { r2: 6.95, open: 'top', inside: true, seg: 26, alpha: 0.14 }),
      B([-10, -8.6, 15, 29.5, -0.9, 0.9], '#202326', 'jar', 'jar'),
      B([-8.8, -5.8, 15, 16.4, -0.8, 0.8], '#202326', 'jar', 'jar'), B([-8.8, -6.4, 28.1, 29.5, -0.8, 0.8], '#202326', 'jar', 'jar'),
      C([0, 32.8, 0], 'y', 7.5, 1.2, '#202326', 'lid', 'lid', { seg: 26 }),
      C([0, 33.9, 0], 'y', 2, 1, '#2f3338', 'lid', 'lid', { seg: 16 }),
      C([0, 13.2, 0], 'y', 0.7, 1.2, '#9aa3ad', 'blade', 'blade', { seg: 10 }),
      rotBox([-3.6, 3.6, 13.5, 13.75, -0.45, 0.45], 'y', 0, [0, 0, 0], '#cfd5db', 'blade', 'blade'),
      rotBox([-3.2, 3.2, 13.3, 13.55, -0.45, 0.45], 'y', 90, [0, 0, 0], '#cfd5db', 'blade', 'blade'),
      /* the teeth at the ends: two bent up, two bent down */
      B([3.25, 3.6, 13.75, 15, -0.45, 0.45], '#cfd5db', 'blade', 'blade'), B([-3.6, -3.25, 13.75, 15, -0.45, 0.45], '#cfd5db', 'blade', 'blade'),
      B([-0.45, 0.45, 12.2, 13.3, 2.85, 3.2], '#cfd5db', 'blade', 'blade'), B([-0.45, 0.45, 12.2, 13.3, -3.2, -2.85], '#cfd5db', 'blade', 'blade'),
      /* the drink: its sides, and its top (that the vortex shows through) */
      C([0, (LQ0 + LQ1) / 2, 0], 'y', 5.15, LQ1 - LQ0, '#ffffff', null, 'liq', { open: 'top', seg: 26, colFn: liqCol, alphaFn: liqOp, bias: -0.5 }),
      C([0, LQ1, 0], 'y', 5.15, 0.02, '#ffffff', null, 'liq', { flat: true, open: 'bottom', seg: 26, colFn: liqCol, bias: -0.4,
        alphaFn: function (sc) { return liqOp(sc) * (1 - 0.9 * st0(sc).vx); } })
    ];
    /* the vortex: a funnel in the drink, in white and light stripes that turn */
    var funnel = function (odd) {
      var fs = [], n = 16;
      for (var i = odd; i < n; i += 2) {
        var a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, tip = [0, LQ1 - 13, 0];
        var p0 = [4.9 * Math.cos(a0), LQ1, 4.9 * Math.sin(a0)], p1 = [4.9 * Math.cos(a1), LQ1, 4.9 * Math.sin(a1)];
        fs.push(orient([tip, p0, p1], [0, LQ1 - 200, 0]));   /* looks up and in: you see into the funnel */
      }
      return { t: 'faces', faces: fs, col: '#ffffff', group: 'vortex', bias: -0.3,
        colFn: function (sc) { var c = liqCol(sc); return odd ? mix(c, [255, 255, 255], 0.85) : mix(c, [40, 70, 95], 0.35); },
        alphaFn: function (sc) { return 0.95 * st0(sc).vx; } };
    };
    shapes.push(funnel(0), funnel(1));
    /* the bowls of fruit */
    FK.forEach(function (k, n) {
      var F = FRUIT[k], x = F.at[0], z = F.at[1], g = 'fr_' + k, rnd = function (i) { return ((i * 9301 + 49297 + n * 233) % 233280) / 233280; };
      shapes.push(lathe([x, z], [[2.2, 0], [3.4, 0.6], [4, 1.8], [4.1, 2.6], [3.8, 2.6]], 20, false, '#f4f2ec', k));
      shapes.push(lathe([x, z], [[2, 0.25], [3.2, 0.8], [3.8, 1.9], [3.85, 2.55]], 20, true, '#e9e6dd', k));
      for (var i = 0; i < 6; i++) {
        var a = rnd(i) * 6.283, r = i ? 1.2 + rnd(i + 7) * 1.4 : 0, px = x + r * Math.cos(a), pz = z + r * Math.sin(a), py = 1.4 + (i % 3) * 0.45;
        if (k === 'banana') shapes.push(C([px, py + 0.2, pz], 'y', 0.95, 0.35, '#f3e6a2', k, g, { seg: 12 }));
        else if (k === 'strawberries') { shapes.push(C([px, py + 0.7, pz], 'y', 0.85, 1.5, '#d6263a', k, g, { r2: 0.25, seg: 10 })); shapes.push(C([px, py - 0.05, pz], 'y', 0.6, 0.2, '#3f9a3a', k, g, { seg: 8 })); }
        else if (k === 'mango') shapes.push(rotBox([px - 0.9, px + 0.9, py, py + 0.7, pz - 0.6, pz + 0.6], 'y', rnd(i + 3) * 180, [px, 0, pz], '#f6a530', k, g));
        else shapes.push(rotBox([px - 1, px + 1, py, py + 0.5, pz - 0.7, pz + 0.7], 'y', rnd(i + 5) * 180, [px, 0, pz], '#f5d642', k, g));
      }
    });
    /* the glass, the drink in it, and the stream when the jar is tipped */
    shapes.push(
      C([GL[0], 5.6, GL[1]], 'y', 3.1, 11, '#e6f3f8', 'glass', null, { r2: 3.6, open: 'top', seg: 22, alpha: 0.22 }),
      C([GL[0], 5.65, GL[1]], 'y', 2.9, 10.9, '#e6f3f8', 'glass', null, { r2: 3.4, open: 'top', inside: true, seg: 22, alpha: 0.14 }),
      C([GL[0], 5.7, GL[1]], 'y', 2.85, 10.2, '#ffffff', null, 'gliq', { r2: 3.2, seg: 22, bias: -0.5,
        colFn: function (sc) { return st0(sc).gcol; }, alphaFn: function (sc) { var st = st0(sc); return st.gl < 0.01 ? 0 : st.gsolid ? 1 : 0.4; } }),
      B([16.15, 16.85, 1, 15.4, GL[1] + 0.65, GL[1] + 1.35], '#ffffff', null, null, { colFn: liqCol, alphaFn: function (sc) { return pouring(sc) ? (st0(sc).solid ? 1 : 0.6) : 0; } })
    );
    var groups = { jar: { ops: jarOps }, lid: { parent: 'jar' }, blade: { parent: 'jar' }, liq: { ops: liqOps },
      vortex: { ops: function (sc) { var st = st0(sc); return [{ rot: { ax: 'y', pivot: [0, 0, 0] }, deg: st.va }, { scale: [1, Math.max(0.04, st.vd || 0), 1], pivot: [0, LQ1, 0] }].concat(sc.ops('liq')); } },
      gliq: { ops: function (sc) { return [{ scale: [1, Math.max(0.002, st0(sc).gl), 1], pivot: [GL[0], 0.6, GL[1]] }]; } } };
    var motions = {
      speed: { do: [{ g: 'bknob', rot: { ax: 'z', pivot: [0, 5, 8.55], deg: -70 } }], dur: 220 },
      lid: { do: [{ g: 'lid', rot: { ax: 'x', pivot: [0, 33, -7.5], deg: -75 } }], dur: 500 },
      jarOff: { do: [], dur: 1300 },
      pour: { do: [], dur: 2600 }
    };
    var parts = {
      knob: { name: 'knob', can: [{ v: 'switch on', m: 'speed', to: 1 }, { v: 'change the speed', m: 'speed', to: 'cycle', max: 3 }, { v: 'switch off', m: 'speed', to: 0 }], zoom: 2.6, view: { yaw: -15, pitch: 12 } },
      jar: { name: 'jar', can: [{ v: 'pour', seq: pourSeq, period: 10000, if: function (sc) { return sc.val.jarOff < 0.05; } },
        { v: 'take off', m: 'jarOff', to: 1, if: function (sc) { return sc.val.pour < 0.02; } }, { v: 'put on', m: 'jarOff', to: 0 },
        { v: 'fill with water', seq: function () { return [reset]; }, noop: function (sc) { var st = st0(sc); return !st.solid && !inJar(sc).length && Math.abs(level(sc) - 0.5) < 0.01; } }], zoom: 1.3, view: { yaw: -30, pitch: 15 } },
      lid: { name: 'lid', can: [{ v: 'take off', m: 'lid', to: 1 }, { v: 'put on', m: 'lid', to: 0 }], zoom: 2, view: { yaw: -30, pitch: 30 } },
      blade: { name: 'blade', can: [{ v: 'spin', m: 'speed', to: 1 }, { v: 'blend' }], zoom: 2.4, view: { yaw: -30, pitch: 40 } },
      glass: { name: 'glass', can: [{ v: 'drink', fx: 'do', fn: function (sc) { st0(sc).gl = 0; }, noop: function (sc) { return !(st0(sc).gl > 0.01); } }], zoom: 2, view: { yaw: -40, pitch: 25 } },
      light: { name: 'power light', can: [{ v: 'switch on', m: 'speed', to: 1 }], zoom: 3, view: { yaw: -15, pitch: 12 } }
    };
    FK.forEach(function (k) {
      groups['fr_' + k] = { ops: fruitOps(k) };
      motions['f_' + k] = { do: [], dur: 1700 };
      parts[k] = { name: FRUIT[k].name, can: [{ v: 'blend', seq: blendSeq(k), period: 10500, noop: function (sc) { return sc.val['f_' + k] > 0.5 || !jarOn(sc); } }, { v: 'eat' }],
        zoom: 2.2, view: { yaw: -25, pitch: 40 } };
    });
    var m = define('blender', {
      name: 'blender', view: { yaw: -26, pitch: 16, zoom: 1.3 },
      groups: groups, motions: motions, shapes: shapes, parts: parts,
      update: function (sc, ms) {
        var st = st0(sc), on = running(sc), k3 = sc.val.speed / 3, busy = false;
        var vx0 = st.vx; st.vx = on ? Math.min(0.55 + 0.45 * k3, st.vx + ms / 500) : Math.max(0, st.vx - ms / 1500);
        if (st.vx) st.va = (st.va + ms * (0.25 + 0.5 * k3)) % 360;
        var vd0 = st.vd || 0, vdT = on ? k3 : 0;   /* the vortex's depth follows the speed, and flattens when it stops */
        st.vd = vd0 + (vdT - vd0) * Math.min(1, ms / (on ? 450 : 1300));
        if (Math.abs(st.vd - vdT) < 0.002) st.vd = vdT;
        var pending = inJar(sc).filter(function (k) { return !st.blended[k]; });
        if (on && pending.length) {
          if (!st.mixing) { st.mixing = true; st.mixT = 0; st.from = (st.solid ? st.col : WATER).slice(); st.to = avg(inJar(sc)); }
          st.mixT = Math.min(1, st.mixT + ms / 3000);
          st.col = mix(st.from, st.to, ease(st.mixT));
          if (st.mixT >= 1) { pending.forEach(function (k) { st.blended[k] = true; }); st.solid = true; st.mixing = false; }
          busy = true;
        }
        var a0 = st.aer; st.aer = on ? Math.min(1, st.aer + ms / 700) : Math.max(0, st.aer - ms / 4000);
        if (pouring(sc)) {   /* into the glass */
          var d = Math.min(level(sc), ms / 1000 * 0.2);
          st.poured += d; st.gl = Math.min(1, st.gl + d * 1.7); st.gcol = liqCol(sc).slice(); st.gsolid = !!st.solid; busy = true;
        }
        return busy || on || st.vx !== vx0 || st.aer !== a0 || st.vd !== vd0;
      },
      spins: [{ g: 'blade', ax: 'y', pivot: [0, 0, 0], ease: 300, rate: function (sc) { return running(sc) ? sc.val.speed * 900 : 0; } },
        { g: 'jar', wobble: [0.06, 0, 0.05], hz: 14, ease: 300, when: running, scale: function (sc) { return sc.val.speed / 3; } }],
      lights: [{ g: 'blight', col: [255, 60, 40], when: running, fadeIn: 100, fadeOut: 300 }]
    });
    withPower(m, powered([[6, 2, -8], [6, 1.2, -13], [0, 1.5, -16]], -6, -16));
  })();

  /* ══ problems ════════════════════════════════════════════════════════════
     An appliance with something wrong with it: a copy of a model, with a caption under the viewer.
       House3D.problem(id, base, spec) → the new model.  House3D.PROBLEMS: the ready-made ones (below).
     spec: text (the caption) ·
       missing:[parts]       the part is drawn as a dotted outline, with no fill; its label says "It is missing!"
       dead:true             it won't turn on: nothing lights up or works, as if it were unplugged
       stuck:{ motion:[lo, hi] }   a door that won't close: the motion can't go past these values
       flicker:{ groups, mode:'flicker'|'cut' }   lights that keep flickering (or keep going off for a moment)
       shake:{ g, wobble, hz } · leak:{ at, g } (drops, a puddle) · beep:{ at, g } (sound waves) · blink:{ id, text } (a display)
       decals:[{ kind:'crack'|'dirt'|'battery', on, g, at, u, v, w, h }]   drawn on a surface
       recolor:{ part: colour } · nolight:[groups] · pose:{ motion: value } (how it starts) · extra:[shapes] */
  function flickOn(now, mode) {
    if (mode === 'cut') return (now % 4200) < 3100;                 /* on for 3 s, off for 1 */
    var k = Math.floor(now / 70), r = Math.abs(Math.sin(k * 12.9898 + 78.233) * 43758.5453) % 1;
    return r > 0.32 || Math.floor(now / 1700) % 3 === 0 && r > 0.1;  /* a bad flicker, sometimes calmer */
  }
  function seeded(n) { var x = n; return function () { x = (x * 9301 + 49297) % 233280; return x / 233280; }; }
  /* polygons for a decal, in its own plane (u right, v up), anticlockwise */
  function decalPolys(o) {
    var out = [], rnd = seeded(o.seed || 7), w = o.w || 6, h = o.h || 6;
    var bar = function (a, b, t) {
      var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * t / 2, ny = dx / l * t / 2;
      out.push([[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]]);
    };
    if (o.kind === 'crack') {   /* lines from where it was hit, each a little zigzag, some with a branch */
      var c = [w * (o.cx || 0.15), h * (o.cy || 0.2)], t = Math.min(w, h) * 0.03, R = Math.max(w, h) * 0.75;
      for (var i = 0; i < 9; i++) {
        var an = i / 9 * Math.PI * 2 + rnd() * 0.5, p = c, len = R * (0.45 + rnd() * 0.6);
        for (var s = 1; s <= 4; s++) {
          var a2 = an + (rnd() - 0.5) * 0.7, q = [c[0] + Math.cos(a2) * len * s / 4, c[1] + Math.sin(a2) * len * s / 4];
          q = [Math.max(-w / 2, Math.min(w / 2, q[0])), Math.max(-h / 2, Math.min(h / 2, q[1]))];
          bar(p, q, t * (1.2 - s * 0.2));
          if (s === 2 && rnd() > 0.5) { var b2 = an + (rnd() > 0.5 ? 0.9 : -0.9); bar(q, [Math.max(-w / 2, Math.min(w / 2, q[0] + Math.cos(b2) * len * 0.3)), Math.max(-h / 2, Math.min(h / 2, q[1] + Math.sin(b2) * len * 0.3))], t * 0.6); }
          p = q;
        }
      }
      for (i = 0; i < 8; i++) { var a0 = i / 8 * Math.PI * 2, a1 = (i + 1) / 8 * Math.PI * 2, rr = Math.min(w, h) * 0.08; bar([c[0] + Math.cos(a0) * rr, c[1] + Math.sin(a0) * rr], [c[0] + Math.cos(a1) * rr, c[1] + Math.sin(a1) * rr], t); }
    } else if (o.kind === 'dirt') {   /* stains and crumbs */
      for (var j = 0; j < (o.n || 9); j++) {
        var cx = (rnd() - 0.5) * w, cy = (rnd() - 0.5) * h, r = Math.min(w, h) * (0.04 + rnd() * 0.1), poly = [];
        for (var k = 0; k < 9; k++) { var a = k / 9 * Math.PI * 2, rr2 = r * (0.65 + rnd() * 0.5); poly.push([cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2 * 0.8]); }
        out.push(poly);
      }
    } else if (o.kind === 'blot') {   /* a broken LCD: patches that spread out from where it was hit (black ink, colours bleeding) */
      var bc = [w * (o.cx || 0), h * (o.cy || 0)];
      for (var bj = 0; bj < (o.n || 6); bj++) {
        var bx = bc[0] + (rnd() - 0.5) * w * (o.spread || 0.5), by = bc[1] + (rnd() - 0.5) * h * (o.spread || 0.5), br = Math.min(w, h) * (o.r || 0.12) * (0.5 + rnd()), bp = [];
        for (var bk = 0; bk < 12; bk++) { var ba = bk / 12 * Math.PI * 2, brr = br * (0.55 + rnd() * 0.7); bp.push([Math.max(-w / 2, Math.min(w / 2, bx + Math.cos(ba) * brr * 1.3)), Math.max(-h / 2, Math.min(h / 2, by + Math.sin(ba) * brr))]); }
        out.push(bp);
      }
    } else if (o.kind === 'lines') {   /* lines of dead pixels across the whole screen: xs (−0.5 … 0.5), up and down (or ys, across) */
      (o.xs || []).forEach(function (x) { var lw = (o.lw || 0.012) * w; out.push([[x * w - lw / 2, -h / 2], [x * w + lw / 2, -h / 2], [x * w + lw / 2, h / 2], [x * w - lw / 2, h / 2]]); });
      (o.ys || []).forEach(function (y) { var lh = (o.lw || 0.012) * h; out.push([[-w / 2, y * h - lh / 2], [w / 2, y * h - lh / 2], [w / 2, y * h + lh / 2], [-w / 2, y * h + lh / 2]]); });
    } else if (o.kind === 'battery') {   /* an empty battery: an outline, its tip, a little red at the bottom */
      var bw = w * 0.5, bh = h * 0.42, tt = Math.min(w, h) * 0.05;
      bar([-bw / 2, -bh / 2], [bw / 2, -bh / 2], tt); bar([bw / 2, -bh / 2], [bw / 2, bh / 2], tt); bar([bw / 2, bh / 2], [-bw / 2, bh / 2], tt); bar([-bw / 2, bh / 2], [-bw / 2, -bh / 2], tt);
      out.push([[bw / 2 + tt, -bh * 0.2], [bw / 2 + tt * 3, -bh * 0.2], [bw / 2 + tt * 3, bh * 0.2], [bw / 2 + tt, bh * 0.2]]);
      out.push([[-bw / 2 + tt * 1.5, -bh / 2 + tt * 1.5], [-bw / 2 + bw * 0.16, -bh / 2 + tt * 1.5], [-bw / 2 + bw * 0.16, bh / 2 - tt * 1.5], [-bw / 2 + tt * 1.5, bh / 2 - tt * 1.5]]);
    }
    return out;
  }
  var DECAL_COL = { crack: '#e9eef3', dirt: '#5e4127', battery: '#e8453c' };
  function problem(id, base, o) {
    var b = MODELS[base], m = {};
    Object.keys(b).forEach(function (k) { if (k.charAt(0) !== '_' && k !== 'id') m[k] = b[k]; });
    m.problem = o; m.caption = o.text; if (o.focus) m.focusPart = o.focus; m.label = o.label || String(o.text || '').replace(/^The /, 'the ').replace(/\.$/, '');
    m.shapes = b.shapes.filter(function (s) { return !(o.hide && s.tag && o.hide.indexOf(s.tag) >= 0); }).map(function (s) {
      var c = Object.assign({}, s);
      if (o.missing && o.missing.indexOf(s.part) >= 0) c.ghost = true;
      if (o.recolor && o.recolor[s.part]) c.col = o.recolor[s.part];
      return c;
    }).concat(o.extra || []);
    m.parts = Object.assign({}, b.parts);
    (o.missing || []).forEach(function (p) { if (m.parts[p]) m.parts[p] = Object.assign({}, m.parts[p], { can: [], missing: true }); });
    m.motions = {};
    Object.keys(b.motions || {}).forEach(function (k) { m.motions[k] = Object.assign({}, b.motions[k]); });
    Object.keys(o.pose || {}).forEach(function (k) { if (m.motions[k]) m.motions[k].start = o.pose[k]; });
    if (o.dead) m.dead = true;
    if (o.stuck) {
      m.stuck = o.stuck;
      Object.keys(o.stuck).forEach(function (k) { var mo = m.motions[k]; if (mo) mo.start = Math.max(o.stuck[k][0], Math.min(o.stuck[k][1], mo.start || 0)); });
    }
    m.lights = (b.lights || []).filter(function (l) { return !(o.nolight && o.nolight.indexOf(l.g) >= 0); }).map(function (l) {
      if (!o.flicker || o.flicker.groups.indexOf(l.g) < 0) return l;
      var c = Object.assign({}, l), w = l.when, mode = o.flicker.mode;
      c.when = function (sc) { return w(sc) && flickOn(sc.now, mode); };
      c.fadeIn = 40; c.fadeOut = mode === 'cut' ? 220 : 60;
      return c;
    });
    m.spins = (b.spins || []).concat(o.shake ? [{ g: o.shake.g, wobble: o.shake.wobble || [0.35, 0, 0.25], hz: o.shake.hz || 9, ease: 300, when: function (sc) { return sc.plugged(); } }] : []);
    m.steam = (b.steam || []).concat(o.leak ? [{ kind: 'drop', tint: o.leak.tint, at: o.leak.at, g: o.leak.g, every: 520, life: 650, rise: [0, -(o.leak.at[1] - (o.leak.floor || 0)) / 0.42, 0], r0: 0.38, r1: 0.42, op: 1, bias: 1.5, when: function () { return true; } }] : []);
    m.displays = (b.displays || []).map(function (d) {
      return o.blink && o.blink.id === d.id ? Object.assign({}, d, { textFn: function (sc) { return (sc.now % 900) < 520 ? o.blink.text : ''; } }) : d;
    }).concat((o.decals || []).map(function (d, i) {
      var col = d.col || DECAL_COL[d.kind];
      return { id: 'decal' + i, g: d.g, on: d.on, layer: 6, part: d.part, at: d.at, u: d.u || [1, 0, 0], v: d.v || [0, 1, 0], polys: decalPolys(d), col: col, bg: col, when: function () { return true; } };
    }));
    if (o.flicker || o.shake || o.leak || o.beep || o.blink) { m.ambient = true; m.alive = function () { return true; }; }
    /* the action that doesn't work (a small picture tries it again and again); q: a ❓ pops up a second later */
    if (o.attempt) {
      m.attempt = o.attempt;
      var ap = m.parts[o.attempt.part];
      if (ap && o.attempt.q !== false) {
        var qv = o.attempt.q || [o.attempt.v];
        var Q = { fx: 'q', part: o.attempt.qpart || o.attempt.part, wait: 1000 };
        m.parts[o.attempt.part] = Object.assign({}, ap, { can: ap.can.map(function (a) {
          if (typeof a === 'string' || qv.indexOf(a.v) < 0) return a;
          return Object.assign({}, a, { seq: function () { return [a, Q]; }, period: 3200 });
        }) });
      }
    }
    return define(id, m);
  }
  /* the ready-made problems: { id, base, part (to look at), form, text } */
  var PROBLEMS = [
    { id: 'tv-dead', base: 'tv', part: 'screen', form: 'wont', text: 'The TV won’t turn on.', spec: { dead: true, pose: { tvon: 0 }, attempt: { part: 'button', v: 'switch on', q: ['press', 'switch on'] } } },
    { id: 'washer-wont', base: 'washer', part: 'button', form: 'wont', text: 'The washing machine won’t start.', spec: { stuck: { run: [0, 0] }, attempt: { part: 'button', v: 'start the machine', q: ['press', 'start the machine'] } } },
    { id: 'fridge-door', base: 'fridge', part: 'door', form: 'wont', text: 'The fridge door won’t close.', spec: { stuck: { fdoor: [0.3, 1] }, attempt: { part: 'door', v: 'close' } } },
    { id: 'stereo-tray', base: 'stereo', part: 'button3', form: 'wont', text: 'The CD tray won’t open.', spec: { stuck: { tray: [0, 0] }, attempt: { part: 'button3', v: 'open the CD tray', q: ['press', 'open the CD tray'] } } },
    { id: 'toaster-lever', base: 'toaster', part: 'lever', form: 'wont', text: 'The toaster lever won’t go down.', spec: { stuck: { lever: [0, 0] }, attempt: { part: 'lever', v: 'push down' } } },
    { id: 'dryer-door', base: 'dryer', part: 'door', form: 'wont', text: 'The dryer door won’t open.', spec: { stuck: { ddoor: [0, 0] }, attempt: { part: 'door', v: 'open' } } },
    { id: 'kettle-switch', base: 'kettle', part: 'switch', form: 'wont', text: 'The kettle won’t switch on.', spec: { stuck: { ksw: [0, 0] }, attempt: { part: 'switch', v: 'switch on' } } },
    { id: 'fan-wont', base: 'fan', part: 'switch', form: 'wont', text: 'The fan won’t turn on.', spec: { stuck: { speed: [0, 0] }, attempt: { part: 'switch', v: 'switch on' } } },
    { id: 'lamp-flicker', base: 'lamp', part: 'bulb', form: 'keeps', text: 'The lamp keeps flickering.', spec: { flicker: { groups: ['bulb'] }, pose: { lsw: 1 } } },
    { id: 'washer-shake', base: 'washer', part: 'lid', form: 'keeps', text: 'The washing machine keeps shaking.', spec: { shake: { g: 'wb', wobble: [0.4, 0, 0.3], hz: 9 } } },
    { id: 'kettle-leak', base: 'kettle', part: 'spout', form: 'keeps', text: 'The kettle keeps leaking.', spec: {
      leak: { at: [7.2, 1.2, 7.2], g: 'kettle' },
      extra: [C([9.5, 0.04, 10], 'y', 4.6, 0.03, '#7cc0ec', null, null, { flat: true, open: 'bottom', seg: 22, alpha: 0.8 }), C([14, 0.05, 8.5], 'y', 2.2, 0.03, '#7cc0ec', null, null, { flat: true, open: 'bottom', seg: 16, alpha: 0.8 })] } },
    { id: 'laptop-off', base: 'laptop', part: 'screen', form: 'keeps', text: 'The laptop keeps turning off.', spec: { flicker: { groups: ['lscr'], mode: 'cut' } } },
    { id: 'fridge-beep', base: 'fridge', part: 'screen', form: 'keeps', text: 'The fridge keeps beeping.', spec: { beep: { at: [-6.5, 53.8, 16.5], g: 'fscrg' }, blink: { id: 'fdisp', text: 'Er' } } },
    { id: 'tv-off', base: 'tv', part: 'screen', form: 'keeps', text: 'The TV keeps turning off.', spec: { flicker: { groups: ['tvs', 'pic0', 'pic1', 'pic2', 'pic3'], mode: 'cut' } } },
    { id: 'dryer-shake', base: 'dryer', part: 'door', form: 'keeps', text: 'The dryer keeps shaking.', spec: { shake: { g: 'db', wobble: [0.4, 0.05, 0.3], hz: 10 } } },
    { id: 'fridge-light', base: 'fridge', part: 'door', form: 'keeps', text: 'The fridge light keeps flickering.', spec: { nomark: true, flicker: { groups: ['flight'] }, pose: { fdoor: 1 } } },
    { id: 'microwave-beep', base: 'microwave', part: 'screen', form: 'keeps', text: 'The microwave keeps beeping.', spec: { beep: { at: [17, 23.75, 19.2], g: 'mscr' }, blink: { id: 'mdisp', text: 'Er' } } },
    { id: 'phone-crack', base: 'phone', part: 'screen', form: 'needs', text: 'The screen needs to be replaced.', spec: {
      decals: [
        { kind: 'lines', col: '#2ee86a', on: 'pscr', at: [0, 9.2, 0.505], w: 6.8, h: 14, xs: [-0.36, -0.07, 0.29], lw: 0.022 },
        { kind: 'lines', col: '#e234d6', on: 'pscr', at: [0, 9.2, 0.506], w: 6.8, h: 14, xs: [-0.21, 0.12, 0.44], lw: 0.03 },
        { kind: 'lines', col: '#2fd2ef', on: 'pscr', at: [0, 9.2, 0.507], w: 6.8, h: 14, xs: [-0.29, 0.03], lw: 0.016 },
        { kind: 'lines', col: '#f6e23a', on: 'pscr', at: [0, 9.2, 0.508], w: 6.8, h: 14, xs: [0.2], lw: 0.04 },
        { kind: 'lines', col: '#ffffff', on: 'pscr', at: [0, 9.2, 0.509], w: 6.8, h: 14, xs: [-0.44, 0.36], lw: 0.012 },
        { kind: 'crack', on: 'pscr', at: [0, 9.2, 0.51], w: 6.8, h: 14, cx: 0.18, cy: 0.12, seed: 11 }] } },
    { id: 'lamp-bulb', base: 'lamp', part: 'bulb', form: 'needs', text: 'The light bulb needs to be changed.', spec: { recolor: { bulb: '#55554e' }, nolight: ['bulb'], pose: { lsw: 1 } } },
    { id: 'toaster-dirty', base: 'toaster', part: 'slot', form: 'needs', text: 'The toaster needs cleaning.', spec: { nomark: true,
      decals: [{ kind: 'dirt', on: 'tbody', at: [-3, 10, 8], w: 18, h: 13, n: 13, seed: 5 }] } },
    { id: 'fan-cord', base: 'fan', part: 'cord', form: 'needs', text: 'The power cord needs to be replaced.', spec: {
      extra: [C([0, 1, -12.9], 'z', 0.78, 1.3, '#8b8f94', 'cord', null, { seg: 10 }),
        B([-0.8, 0.8, 0.5, 1.5, -13.4, -12.4], '#c8752f', 'cord'), B([0.6, 2.4, 1.0, 1.25, -13.1, -12.85], '#d98a3a', 'cord'), B([-2.3, -0.6, 0.7, 0.95, -13.2, -12.95], '#d98a3a', 'cord'),
        B([0.4, 1.9, 1.35, 1.55, -12.7, -12.5], '#d98a3a', 'cord')] } },
    { id: 'laptop-charge', base: 'laptop', part: 'screen', form: 'needs', text: 'The laptop needs charging.', spec: {
      nolight: ['lscr'], pose: { dc: 1 }, decals: [{ kind: 'battery', on: 'lscrf', g: 'lscr', at: [0, 12.85, -10.02], w: 10, h: 10 }] } },
    { id: 'tv-crack', base: 'tv', part: 'screen', form: 'needs', text: 'The TV screen needs to be replaced.', spec: {
      decals: [
        { kind: 'blot', col: '#d42cc8', on: 'tvs', at: [0, 22.5, 1.69], w: 47, h: 26, cx: 0.25, cy: 0.2, spread: 0.55, r: 0.16, n: 4, seed: 21 },
        { kind: 'blot', col: '#22c8e6', on: 'tvs', at: [0, 22.5, 1.692], w: 47, h: 26, cx: 0.2, cy: 0.15, spread: 0.5, r: 0.12, n: 3, seed: 9 },
        { kind: 'blot', col: '#050608', on: 'tvs', at: [0, 22.5, 1.694], w: 47, h: 26, cx: 0.25, cy: 0.2, spread: 0.3, r: 0.13, n: 6, seed: 4 },
        { kind: 'lines', col: '#f2f2f2', on: 'tvs', at: [0, 22.5, 1.696], w: 47, h: 26, xs: [-0.31, 0.06], ys: [-0.18], lw: 0.006 },
        { kind: 'lines', col: '#2ee86a', on: 'tvs', at: [0, 22.5, 1.697], w: 47, h: 26, xs: [-0.12, 0.41], lw: 0.008 },
        { kind: 'crack', on: 'tvs', at: [0, 22.5, 1.7], w: 47, h: 26, cx: 0.25, cy: 0.2, seed: 7 }] } },
    { id: 'fridge-dirty', base: 'fridge', part: 'door', form: 'needs', text: 'The fridge needs cleaning.', spec: { nomark: true,
      decals: [{ kind: 'dirt', on: 'fd', g: 'fdoor', at: [0, 21, 16.02], w: 26, h: 32, n: 15, seed: 3 }] } },
    { id: 'phone-charge', base: 'phone', part: 'screen', form: 'needs', text: 'The phone needs charging.', spec: {
      pose: { pon: 0 }, stuck: { pon: [0, 0] }, decals: [{ kind: 'battery', on: 'pscr', at: [0, 9.2, 0.52], w: 4, h: 4 }] } },
    { id: 'microwave-knob', base: 'microwave', part: 'knob', form: 'missing', text: 'The microwave is missing a knob.', spec: { missing: ['knob'] } },
    { id: 'stove-knobs', base: 'stove', part: 'knob2', form: 'missing', text: 'The stove is missing two knobs.', spec: { missing: ['knob2', 'knob4'] } },
    { id: 'washer-lid', base: 'washer', part: 'lid', form: 'missing', text: 'The washing machine is missing its lid.', spec: { missing: ['lid', 'handle'] } },
    { id: 'fridge-handle', base: 'fridge', part: 'handle', form: 'missing', text: 'The fridge is missing a handle.', spec: { missing: ['handle'] } },
    { id: 'mixer-paddle', base: 'mixer', part: 'beater', form: 'missing', text: 'The mixer is missing its paddle.', spec: { missing: ['beater'] } },
    { id: 'lamp-shade', base: 'lamp', part: 'shade', form: 'missing', text: 'The lamp is missing its shade.', spec: { missing: ['shade'], pose: { lsw: 1 } } },
    { id: 'tv-remote', base: 'tv', part: 'remote', form: 'missing', text: 'The TV is missing its remote control.', spec: { missing: ['remote'] } },
    /* the dishwasher and the espresso machine */
    { id: 'dishwasher-wont', base: 'dishwasher', part: 'button', form: 'wont', text: 'The dishwasher won’t start.', spec: { stuck: { dwrun: [0, 0] }, attempt: { part: 'button', v: 'start the machine', q: ['press', 'start the machine'] } } },
    { id: 'dishwasher-door', base: 'dishwasher', part: 'door', form: 'wont', text: 'The dishwasher door won’t close.', spec: { stuck: { dwdoor: [0.18, 1] }, pose: { dwdoor: 1 }, attempt: { part: 'door', v: 'close' } } },
    { id: 'espresso-wont', base: 'espresso', part: 'button', form: 'wont', text: 'The espresso machine won’t turn on.', spec: { dead: true, pose: { pon: 0 }, attempt: { part: 'button', v: 'switch on', q: ['press', 'switch on'] } } },
    { id: 'dishwasher-leak', base: 'dishwasher', part: 'door', form: 'keeps', text: 'The dishwasher keeps leaking.', spec: {
      leak: { at: [3, 3.3, 16.8], g: 'dwdoor' },
      extra: [C([3, 0.04, 23], 'y', 6.5, 0.03, '#7cc0ec', null, null, { flat: true, open: 'bottom', seg: 24, alpha: 0.8 }), C([-6, 0.05, 20], 'y', 3, 0.03, '#7cc0ec', null, null, { flat: true, open: 'bottom', seg: 16, alpha: 0.8 })] } },
    { id: 'espresso-drip', base: 'espresso', part: 'portafilter', form: 'keeps', text: 'The espresso machine keeps dripping.', spec: { leak: { at: [1, 14.2, 8.5], g: 'pf', tint: 'coffee', floor: 5 } } },
    { id: 'espresso-dirty', base: 'espresso', part: 'drip tray', form: 'needs', text: 'The espresso machine needs cleaning.', spec: { nomark: true,
      decals: [{ kind: 'dirt', on: 'eov', at: [0, 24.5, 13.03], w: 22, h: 9, n: 12, seed: 5 },
        { kind: 'dirt', on: 'dtr', g: 'dtray', at: [0, 3.14, 9.7], u: [1, 0, 0], v: [0, 0, -1], w: 16, h: 9.5, n: 10, seed: 8 }] } },
    { id: 'dishwasher-rack', base: 'dishwasher', part: 'rack2', form: 'missing', text: 'The dishwasher is missing its top rack.', spec: { missing: ['rack2'], hide: ['cups'], pose: { dwdoor: 1 } } },
    { id: 'espresso-pf', base: 'espresso', part: 'portafilter', form: 'missing', text: 'The espresso machine is missing its portafilter.', spec: { missing: ['portafilter'] } },
    /* the blender */
    { id: 'blender-wont', base: 'blender', part: 'knob', form: 'wont', text: 'The blender won’t start.', spec: { stuck: { speed: [0, 0] }, attempt: { part: 'knob', v: 'switch on' } } },
    { id: 'blender-leak', base: 'blender', part: 'jar', form: 'keeps', text: 'The blender keeps leaking.', spec: {
      leak: { at: [2, 9.8, 8.3] },
      extra: [C([1.5, 0.04, 11], 'y', 3.6, 0.03, '#9fd2f0', null, null, { flat: true, open: 'bottom', seg: 20, alpha: 0.8 })] } },
    { id: 'blender-dirty', base: 'blender', part: 'knob', form: 'needs', text: 'The blender needs cleaning.', spec: { nomark: true,
      decals: [{ kind: 'dirt', on: 'bbase', at: [0, 5, 8.03], w: 15, h: 9.4, n: 12, seed: 11 }] } },
    { id: 'blender-blade', base: 'blender', part: 'blade', form: 'needs', text: 'The blade needs to be replaced.', spec: { nomark: true, recolor: { blade: '#8a5a2e' } } },
    { id: 'blender-lid', base: 'blender', part: 'lid', form: 'missing', text: 'The blender is missing its lid.', spec: { missing: ['lid'] } }
  ];
  PROBLEMS.forEach(function (p) { problem(p.id, p.base, Object.assign({ text: p.text, focus: p.part }, p.spec)); });

  /* three.js (the default): load it from the jsDelivr CDN (a fixed version, so an update can never change the page), then
     draw everything again with it. Another copy: <html data-h3d-three="https://…/three.module.min.js">.
     If it cannot load (offline), the canvas renderer goes on drawing. */
  var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.186.0/build/three.module.min.js';
  if (CANVAS && WANT3) {
    import(document.documentElement.getAttribute('data-h3d-three') || THREE_URL).then(function (T) {
      R3 = makeThree(T); R3V = makeThree(T, true);
      VIEWERS.forEach(function (v) { v._draw(); });
      minis.forEach(function (m) { if (m.el.isConnected) drawMini(m, performance.now()); });
    }).catch(function (e) { if (global.console) console.warn('house-3d: three.js could not load; the canvas renderer draws instead.', e); });
  }
  global.House3D = { tv: TV, viewer: viewer, define: define, models: MODELS, mount: mountMini, scan: scan, renderer: CANVAS ? 'canvas' : 'svg', viewers: VIEWERS, three: function () { return !!R3; }, glInfo: function () { return R3V ? { viewer: R3V.gl.info.memory, minis: R3.gl.info.memory } : null; }, problem: problem, PROBLEMS: PROBLEMS.map(function (p) { return { id: p.id, base: p.base, part: p.part, form: p.form, text: p.text }; }) };
})(window);
