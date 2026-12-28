/* ══════════════════════════════════════════════════════════════════════════
   house-sky-three.js — a sky for any place on Earth, at any moment, for a
   three.js scene: the sky the globe's weather simulation (WeatherSim, in
   time-weather-kit.js) says that place has right then.

     const sky = HouseSky.create(THREE, { scene, renderer });
     sky.set({ lat: 10.48, lon: -66.9, ktc: 'Awbb', name: 'Caracas', ms: Date.now() });
     // every frame, before renderer.render(scene, camera):
     sky.update(camera, dtSeconds);

   What it draws
     · the atmosphere: single scattering (Rayleigh + Mie) worked out for every
       pixel, so the blue of the day, the white haze near the horizon and the
       red and gold of sunrise and sunset (and the Earth's shadow, rising in the
       east after sunset) all come from where the Sun is
     · the Sun and the Moon in their true places (the Moon in its real phase,
       lit from the Sun's side), and at night the stars and the Milky Way on the
       real celestial sphere, turning with the Earth (a made-up star field, like
       the globe's, and the Milky Way along the real galactic plane)
     · volumetric clouds: a layer that is ray-marched, lit by the Sun through the
       atmosphere (orange at sunset), shaded from below, drifting with the wind:
       fair-weather cumulus, grey overcast, dark rain clouds, low fog cloud
     · rain (streaks that slant with the wind), snow, fog and haze, and
       lightning in a thunderstorm
     · the scene's light to go with it: sky.sunLight (a DirectionalLight that
       is the Sun by day and the Moon by night) and sky.hemiLight, and
       scene.fog in the colour of the horizon

   sky.set(o) — any of:
     lat, lon      degrees (north and east positive)
     ms            the moment (UTC milliseconds)
     ktc, name     the place's climate code and name, for WeatherSim.at()
                   ({ cit, lat, lon, ktc }) — see time-weather-kit.js
     weather       a weather object to use instead of WeatherSim's
                   ({ label, cloud, precipMm, windKmh, windFrom, humidity, tempC }),
                   or null to go back to the simulation
   sky.state       { sun: { dir, alt, az }, moon: { dir, alt, az, phase, lit },
                     weather, light: { day, night } }  (dir: three.js Vector3;
                     alt / az in degrees, az from north through east)
   sky.quality(q)  'low' · 'medium' (default) · 'high' — how many steps the clouds are ray-marched in
   sky.texture(t)  'small' 768×192 · 'medium' 1024×288 (default) · 'large' 1536×400 · 'xlarge' 2048×576 — the
                   cloud texture: sharper clouds, more to draw (both can also be given to create())
   sky.flash()     a lightning flash now (thunderstorms make their own)
   sky.dispose()

   Directions: y is up, −z is north and +x is east (a camera that looks down −z
   looks north).
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const RAD = Math.PI / 180;

  /* ── where things are in the sky (the same formulas as the globe's) ── */
  function sunAt(ms) {            // the point on Earth with the Sun overhead
    const d = new Date(ms), y0 = Date.UTC(d.getUTCFullYear(), 0, 1);
    const hours = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
    const doy = Math.floor((ms - y0) / 864e5) + 1, g = 2 * Math.PI / 365 * (doy - 1 + (hours - 12) / 24);
    const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    return { lat: dec / RAD, lon: ((-15 * (hours - 12 + eqt / 60)) + 540) % 360 - 180 };
  }
  const j2000 = ms => ms / 864e5 - 10957.5;
  const gmstDeg = ms => ((280.46061837 + 360.98564736629 * j2000(ms)) % 360 + 360) % 360;
  function moonAt(ms) {           // the point with the Moon overhead
    const d = j2000(ms), L = 218.316 + 13.176396 * d, M = 134.963 + 13.064993 * d, F = 93.272 + 13.229350 * d;
    const lam = (L + 6.289 * Math.sin(M * RAD)) * RAD, bet = 5.128 * Math.sin(F * RAD) * RAD, eps = 23.439 * RAD;
    const x = Math.cos(bet) * Math.cos(lam), y = Math.cos(eps) * Math.cos(bet) * Math.sin(lam) - Math.sin(eps) * Math.sin(bet);
    const z = Math.sin(eps) * Math.cos(bet) * Math.sin(lam) + Math.cos(eps) * Math.sin(bet);
    return { lat: Math.asin(z) / RAD, lon: ((Math.atan2(y, x) / RAD - gmstDeg(ms)) % 360 + 540) % 360 - 180 };
  }
  const vec = (lat, lon) => { const p = lat * RAD, l = lon * RAD; return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /* the observer's frame, as rows of Earth-centred vectors: east (+x), up (+y), south (+z, so north is −z) */
  function frame(lat, lon) {
    const p = lat * RAD, l = lon * RAD;
    return { e: [-Math.sin(l), Math.cos(l), 0], u: vec(lat, lon), s: [Math.sin(p) * Math.cos(l), Math.sin(p) * Math.sin(l), -Math.cos(p)] };
  }
  const toLocal = (F, v) => [dot(F.e, v), dot(F.u, v), dot(F.s, v)];
  /* the direction from the observer to a body whose sub-point is (lat, lon), seen from the Earth's centre
     (no parallax: fine for the Sun, and well under 1° for the Moon) */
  function horizon(F, sub) {
    const d = toLocal(F, vec(sub.lat, sub.lon));
    const alt = Math.asin(Math.max(-1, Math.min(1, d[1]))) / RAD, az = (Math.atan2(d[0], -d[2]) / RAD + 360) % 360;
    return { d, alt, az };
  }

  /* ── the atmosphere, on the CPU too (a few directions: the scene's light and the fog's colour) ── */
  const RE = 6360, RA = 6420, HR = 8, HM = 1.2;                         // km
  const BR = [5.802e-3, 13.558e-3, 33.1e-3], BM = 21e-3;                 // scattering per km at sea level
  function sphere(o, d, r) {            // the far hit of a ray from inside a sphere of radius r at the origin
    const b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c;
    return h < 0 ? -1 : -b + Math.sqrt(h);
  }
  const BO = [0.650e-3, 1.881e-3, 0.085e-3], ozone = h => Math.max(0, 1 - Math.abs(h - 25) / 15);
  function optical(o, d, len, n) {      // [Rayleigh, Mie, ozone] optical depth along a ray
    let r = 0, m = 0, z = 0; const ds = len / n;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) * ds, p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], h = Math.hypot(p[0], p[1], p[2]) - RE;
      r += Math.exp(-h / HR) * ds; m += Math.exp(-h / HM) * ds; z += ozone(h) * ds;
    }
    return [r, m, z];
  }
  function transmittance(L, hKm, haze) {   // the Sun's light reaching a height (its colour at sunset)
    const o = [0, RE + hKm, 0];
    const b = dot(o, L), c = dot(o, o) - RE * RE;
    if (b < 0 && b * b - c > 0) return [0, 0, 0];   // behind the Earth
    const len = sphere(o, L, RA), [r, m, z] = optical(o, L, len, 24);
    return BR.map((br, k) => Math.exp(-(br * r + BM * 1.1 * haze * m + BO[k] * z)));
  }
  function skyRadiance(d, L, haze) {        // single scattering towards direction d (y up), the Sun along L
    const o = [0, RE + 0.002, 0], dd = [d[0], Math.max(d[1], 0.003), d[2]], l = Math.hypot(...dd), D = dd.map(v => v / l);
    const len = sphere(o, D, RA), N = 16, ds = len / N, mu = dot(D, L), g = 0.76;
    const pr = 3 / (16 * Math.PI) * (1 + mu * mu), pm = 3 / (8 * Math.PI) * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
    let odr = 0, odm = 0, odz = 0; const sr = [0, 0, 0], sm = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) * ds, p = [o[0] + D[0] * t, o[1] + D[1] * t, o[2] + D[2] * t], h = Math.hypot(...p) - RE;
      const hr = Math.exp(-h / HR) * ds, hm = Math.exp(-h / HM) * ds * haze; odr += hr; odm += hm; odz += ozone(h) * ds;
      const b = dot(p, L), c = dot(p, p) - RE * RE;
      if (b < 0 && b * b - c > 0) continue;            // in the Earth's shadow
      const [lr, lm, lz] = optical(p, L, sphere(p, L, RA), 6);
      for (let k = 0; k < 3; k++) {
        const a = Math.exp(-(BR[k] * (odr + lr) + BM * 1.1 * (odm + lm * haze) + BO[k] * (odz + lz)));
        sr[k] += a * hr; sm[k] += a * hm;
      }
    }
    return [0, 1, 2].map(k => SUN_I * (sr[k] * BR[k] * pr + sm[k] * BM * pm));
  }
  const SUN_I = 22;
  const aces = x => Math.max(0, Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));

  /* ── the weather, as the sky needs it ── */
  const COMPASS = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
  function look(w) {
    const label = w.label || '', cloud = (w.cloud != null ? w.cloud : 30) / 100, mm = w.precipMm || 0;
    const storm = /thunder/i.test(label), snow = /snow/i.test(label), fog = /fog|mist/i.test(label), rain = mm > 0 && !snow;
    const hum = (w.humidity != null ? w.humidity : 60) / 100;
    let o = { cover: cloud, base: 1.4, top: 3.6, kind: 0, dark: 0, rain: 0, snow: 0, fog: 0, storm: storm ? 1 : 0, haze: 0.7 + 1.8 * hum * hum };
    if (cloud > 0.82 && !rain && !snow) { o.kind = 0.75; o.base = 0.9; o.top = 2.6; }          // a grey overcast: flatter, lower
    if (rain || snow) { o.cover = Math.max(cloud, 0.92); o.kind = 0.55; o.base = 0.7; o.top = storm ? 8 : 4.2; o.dark = Math.min(1, 0.35 + mm / 12 + (storm ? 0.4 : 0)); }
    if (rain) o.rain = Math.min(1, 0.15 + mm / 10);
    if (snow) o.snow = Math.min(1, 0.3 + mm / 3);
    if (fog) { o.fog = 1; o.cover = 1; o.kind = 1; o.base = 0.15; o.top = 0.9; o.haze = 6; }
    else if (rain) o.fog = Math.min(0.6, mm / 25);
    else if (snow) o.fog = Math.min(0.75, 0.25 + mm / 6);
    const from = COMPASS[w.windFrom] != null ? COMPASS[w.windFrom] : 270, kmh = w.windKmh != null ? w.windKmh : 12;
    o.wind = [-Math.sin(from * RAD) * kmh, Math.cos(from * RAD) * kmh];   // km/h along +x (east), +z (south): blowing away from where it comes from
    return o;
  }

  /* ── the shaders ── */
  /* The sky is drawn in three steps, so the dome itself is cheap (a few texture reads a pixel):
       · ATMO  — the atmosphere's light in every direction, into a small texture (256 × 128, all round, more rows near
                 the horizon), drawn again only when the Sun, the Moon or the haze changes
       · CLOUD — the clouds, ray-marched once for each direction of the upper half of the sky, into a texture
                 (1024 × 288 at 'medium'); a quarter of it is drawn again each frame while they drift, so the work is
                 spread over four frames; when nothing changes, nothing is drawn
       · DOME  — the sky round the camera: the two textures, the Sun's and the Moon's discs, the stars, the fog */
  const QUAD_VERT = `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const COMMON = `
    precision highp float;
    uniform vec3 uSun, uMoon, uSunCol, uAmb, uFogCol;   // uFogCol: as the screen shows it
    uniform float uExposure, uHaze, uMoonLit, uNight, uTime, uFlash, uPx, uEvo;
    uniform vec4 uTwi;                       // twilight: the light scattered more than once (the blue of dusk), and the glow on the Sun's side
    uniform float uCover, uBase, uTop, uKind, uDark, uFog, uSteps;
    uniform vec2 uWind;
    uniform mat3 uCel;                       // local → celestial (the stars)
    uniform vec3 uGal;                       // the galactic pole, celestial
    uniform vec3 uMoonT;
    uniform sampler2D uAtmo, uClouds;
    uniform vec2 uRes;                       // the cloud texture's size
    #define RE 6360.0
    #define RA 6420.0
    const vec3 BR = vec3(5.802e-3, 13.558e-3, 33.1e-3);
    const float BM = 21e-3;
    const float PI = 3.14159265;

    float sphereFar(vec3 o, vec3 d, float r){ float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c; return h < 0.0 ? -1.0 : -b + sqrt(h); }
    const vec3 BO = vec3(0.650e-3, 1.881e-3, 0.085e-3);   // ozone absorption: what keeps the twilight sky blue
    float ozone(float h){ return max(0.0, 1.0 - abs(h - 25.0) / 15.0); }
    vec3 optical(vec3 o, vec3 d, float len){
      vec3 od = vec3(0.0); float ds = len / 6.0;
      for (int i = 0; i < 6; i++){ vec3 p = o + d * ((float(i) + 0.5) * ds); float h = length(p) - RE; od += vec3(exp(-vec2(h / 8.0, h / 1.2)), ozone(h)) * ds; }
      return od;
    }
    /* single scattering of light from direction L (intensity I) into direction d */
    vec3 atmosphere(vec3 d, vec3 L, float I, int N){
      vec3 o = vec3(0.0, RE + 0.002, 0.0);
      d.y = max(d.y, 0.003); d = normalize(d);
      float len = sphereFar(o, d, RA), ds = len / float(N), mu = dot(d, L), g = 0.76;
      float pr = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
      float pm = 3.0 / (8.0 * PI) * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
      vec3 od = vec3(0.0); vec3 sr = vec3(0.0), sm = vec3(0.0);
      for (int i = 0; i < 16; i++){
        if (i >= N) break;
        vec3 p = o + d * ((float(i) + 0.5) * ds); float h = length(p) - RE;
        vec2 hh = exp(-vec2(h / 8.0, h / 1.2)) * ds; hh.y *= uHaze; od += vec3(hh, ozone(h) * ds);
        float b = dot(p, L), c = dot(p, p) - RE * RE;
        if (b < 0.0 && b * b - c > 0.0) continue;           // the Earth's shadow
        vec3 ol = optical(p, L, sphereFar(p, L, RA));
        vec3 a = exp(-(BR * (od.x + ol.x) + BM * 1.1 * (od.y + ol.y * uHaze) + BO * (od.z + ol.z)));
        sr += a * hh.x; sm += a * hh.y;
      }
      return I * (sr * BR * pr + sm * BM * pm);
    }

    /* noise for the clouds and the stars */
    float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float noise(vec3 x){
      vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float fbm(vec3 p, int o){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ if (i >= o) break; s += a * noise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }

    /* the cloud layer: how much cloud there is at p (km, Earth-centred, y up), 0–1 */
    float cloudAt(vec3 p, int oct){
      float h = (length(p) - RE - uBase) / (uTop - uBase);
      if (h < 0.0 || h > 1.0) return 0.0;
      vec3 q = vec3(p.x + uWind.x, h * (uTop - uBase), p.z + uWind.y);
      // the shape up the layer: cumulus have flat bases and round tops; overcast and fog are flat sheets
      float cu = smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.45, h), st = smoothstep(0.0, 0.25, h) * smoothstep(1.0, 0.6, h);
      float shape = mix(cu, st, uKind);
      float n = fbm(q * mix(0.42, 0.22, uKind) + vec3(0.0, 0.0, uEvo), oct);
      float big = noise(q * 0.06 + vec3(3.1, 0.0, 1.7));           // patches of more and less cloud
      float c = n * shape + (big - 0.5) * 0.35 * (1.0 - uCover);
      c = (c - (0.64 - 0.42 * uCover)) * 4.5;
      if (oct > 2 && c > 0.0 && c < 0.6) c -= (1.0 - noise(q * 2.7 + 5.0)) * 0.22 * (1.0 - uKind);   // ragged edges
      return clamp(c, 0.0, 1.0);
    }
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    float hg(float mu, float g){ return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5)); }


    /* the textures' directions: azimuth across (0 = north, through east), height up, with more rows near the horizon */
    const float HPI = 1.5707963;
    vec2 atmoUV(vec3 d){ float el = asin(clamp(d.y, -1.0, 1.0)); return vec2(atan(d.x, -d.z) / (2.0 * PI) + 0.5, 0.5 + 0.5 * sign(el) * sqrt(abs(el) / HPI)); }
    vec3 atmoDir(vec2 uv){ float v = uv.y * 2.0 - 1.0, el = sign(v) * v * v * HPI, az = (uv.x - 0.5) * 2.0 * PI; return vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)); }
    vec2 cloudUV(vec3 d){ float el = asin(clamp(d.y, 0.0, 1.0)); return vec2(atan(d.x, -d.z) / (2.0 * PI) + 0.5, sqrt(el / HPI)); }
    vec3 cloudDir(vec2 uv){ float el = uv.y * uv.y * HPI, az = (uv.x - 0.5) * 2.0 * PI; return vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)); }
    vec3 skyAt(vec3 d){ return texture2D(uAtmo, atmoUV(d)).rgb; }
  `;
  /* ATMO: the Sun's light scattered, the Moon's (a little, at night), a faint airglow, and the twilight */
  const ATMO_FRAG = COMMON + `
    varying vec2 vUv;
    void main(){
      vec3 d = atmoDir(vUv), L = uSun;
      vec3 sky = atmosphere(d, L, 22.0, 16);
      if (uNight > 0.0 && uMoon.y > -0.05) sky += atmosphere(d, uMoon, 22.0 * 2.2e-5 * uMoonLit * 60.0, 8) * uNight;
      sky += vec3(0.00004, 0.00006, 0.00012) * (0.6 + 0.4 * d.y);
      if (uTwi.x > 0.0) {
        vec2 hs = normalize(L.xz + 1e-5), hd = normalize(d.xz + 1e-5);
        float side = pow(max(0.0, dot(hs, hd)) , 3.0), lowd = pow(1.0 - max(d.y, 0.0), 4.0);
        sky += vec3(0.32, 0.47, 1.0) * uTwi.x * (0.55 + 0.45 * max(d.y, 0.0)) + vec3(1.0, 0.5, 0.25) * uTwi.y * side * lowd;
      }
      gl_FragColor = vec4(sky, 1.0);
    }`;
  /* CLOUD: ray-march the layer from the ground up. Out: the light the clouds send this way (rgb, already faded into
     the haze far off) and how much of the sky behind still shows (a) */
  const CLOUD_FRAG = COMMON + `
    varying vec2 vUv;
    void main(){
      vec3 d = cloudDir(vUv), L = uSun;
      float T = 1.0; vec3 cl = vec3(0.0);
      if (uCover > 0.01) {
        vec3 o = vec3(0.0, RE + 0.002, 0.0), dd = normalize(vec3(d.x, max(d.y, 0.012), d.z));
        float t0 = sphereFar(o, dd, RE + uBase), t1 = sphereFar(o, dd, RE + uTop);
        t1 = min(t1, t0 + 18.0);
        float n = min(80.0, uSteps * (1.0 + 1.2 * (1.0 - smoothstep(0.02, 0.35, dd.y))));   // more steps for the long rays near the horizon
        int N = int(n);
        float ds = (t1 - t0) / n;
        float jit = ign(vUv * uRes);
        float mu = dot(dd, L), ph = mix(hg(mu, 0.6), hg(mu, -0.25), 0.3) * 4.0 * PI;
        float sig = mix(14.0, 9.0, uKind) * (1.0 + uDark);         // extinction per km, at full density
        const vec3 W = vec3(0.2126, 0.7152, 0.0722);
        vec3 sunC = uSunCol, amb = mix(uAmb, vec3(dot(uAmb, W)), 0.6 * uCover) * mix(1.0, 0.35, uDark);   // light bounced about inside a deck of cloud loses its colour
        for (int i = 0; i < 80; i++) {
          if (i >= N || T < 0.03) break;
          vec3 p = o + dd * (t0 + (float(i) + jit) * ds);
          float den = cloudAt(p, 4);
          if (den <= 0.0) continue;
          // light from the Sun, through the cloud above it
          float od = 0.0;
          for (int j = 1; j <= 4; j++) od += cloudAt(p + L * (0.12 * float(j * j)), 2) * 0.12 * float(2 * j - 1);
          float hgt = clamp((length(p) - RE - uBase) / (uTop - uBase), 0.0, 1.0);
          vec3 sc = mix(sunC, vec3(dot(sunC, W)), 1.0 - exp(-od * sig * 0.15));
          vec3 lsun = sc * (exp(-od * sig) + 0.25 * exp(-od * sig * 0.25)) * (1.0 - 0.6 * exp(-den * 4.0)) * ph * 0.55;
          vec3 lamb = amb * (0.25 + 0.75 * hgt * hgt) * 1.1 * (1.0 - 0.6 * uDark);
          float a = 1.0 - exp(-den * sig * ds);
          cl += T * a * (lsun + lamb);
          T *= 1.0 - a;
        }
        // far clouds fade into the haze
        float far = exp(-t0 / mix(55.0, 18.0, clamp(uHaze / 4.0, 0.0, 1.0)));
        cl = mix(skyAt(dd) * (1.0 - T), cl, far);
      }
      gl_FragColor = vec4(cl, T);
    }`;
  const VERT = `
    varying vec3 vDir;
    void main(){
      vDir = position;
      vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
      gl_Position = p.xyww;                  // on the far plane, whatever the camera's range
    }`;
  const FRAG = COMMON + `
    varying vec3 vDir;
    void main(){
      vec3 d = normalize(vDir), L = uSun;
      vec3 sky = skyAt(d);

      // the Sun's disc (limb-darkened, in the colour the air leaves it)
      float cs = dot(d, L);
      vec3 discs = vec3(0.0);
      float sunR = 0.0068;
      if (cs > cos(sunR)) { float r = acos(min(cs, 1.0)) / sunR; discs += uSunCol * 900.0 * (1.0 - 0.6 * (1.0 - sqrt(max(0.0, 1.0 - r * r)))); }
      // the Moon: a ball lit from the Sun's side (its phase), with darker seas
      float cm = dot(d, uMoon), moonR = 0.0068;
      float moonMask = 0.0;
      if (cm > cos(moonR * 1.05)) {
        vec3 t1 = normalize(cross(uMoon, abs(uMoon.y) < 0.99 ? vec3(0,1,0) : vec3(1,0,0))), t2 = cross(uMoon, t1);
        vec2 ab = vec2(dot(d, t1), dot(d, t2)) / moonR; float rr = dot(ab, ab);
        if (rr < 1.0) {
          vec3 n = ab.x * t1 + ab.y * t2 - sqrt(1.0 - rr) * uMoon;
          float lit = clamp(dot(n, L) * 1.5 + 0.1, 0.0, 1.0), seas = 0.7 + 0.3 * smoothstep(0.35, 0.6, noise(n * 6.0) * 0.7 + noise(n * 15.0) * 0.3);
          vec3 moonC = vec3(1.0, 0.97, 0.9) * seas * lit * 0.9 + vec3(0.02, 0.025, 0.035) * 0.15;   // + earthshine
          float edge = smoothstep(1.0, 0.92, rr);
          discs = mix(discs, moonC * uMoonT, edge); moonMask = edge;
        }
      }

      // the stars and the Milky Way, where the sky is dark
      vec3 c = uCel * d;
      vec3 stars = vec3(0.0);
      if (uNight > 0.01 && d.y > -0.02) {
        vec3 q = c * 180.0, cell = floor(q);
        float h = hash13(cell);
        if (h > 0.9) {   // one star in a tenth of the cells, somewhere in the middle of it
          vec3 sp = cell + vec3(hash13(cell + 7.1), hash13(cell + 3.3), hash13(cell + 1.9)) * 0.6 + 0.2;
          float dist = length(q - sp), b = pow((h - 0.9) / 0.1, 6.0), rq = max(0.12, 180.0 * uPx * 0.9);   // at least about a pixel across
          float tw = 0.75 + 0.25 * sin(uTime * (3.0 + 6.0 * hash13(cell + 5.0)) + h * 40.0);
          vec3 tint = mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.85, 1.0), hash13(cell + 11.0));
          stars += tint * (0.08 + b) * tw * exp(-dist * dist / (rq * rq)) * 0.012 * min(1.0, 0.33 / rq);
        }
        float band = exp(-pow(dot(c, uGal), 2.0) / 0.018);
        if (band > 0.02) stars += vec3(0.75, 0.8, 1.0) * band * (0.4 + 0.6 * (noise(c * 9.0) * 0.6 + noise(c * 19.0) * 0.4)) * 0.00022;
        float air = exp(-0.35 / max(d.y + 0.05, 0.05));              // fainter low down, through more air
        stars *= uNight * air * (1.0 - moonMask);
      }

      vec3 col = sky + discs + stars;

      // the clouds, from their texture (gone below the horizon), and lightning lighting them from inside
      if (uCover > 0.01 && d.y > -0.01) {
        vec2 cu = cloudUV(d), tx = 0.5 / uRes;                         // four taps: smooths the ray-march's dither
        vec4 cl = 0.25 * (texture2D(uClouds, cu + vec2(-tx.x, -tx.y)) + texture2D(uClouds, cu + vec2(tx.x, -tx.y)) + texture2D(uClouds, cu + vec2(-tx.x, tx.y)) + texture2D(uClouds, cu + vec2(tx.x, tx.y)));
        float k = smoothstep(-0.01, 0.0, d.y);
        float T = mix(1.0, cl.a, k);
        col = col * T + cl.rgb * k + vec3(0.7, 0.75, 1.0) * uFlash * 1.6 * (1.0 - T);
      }

      col = aces(col * uExposure);                                   // exposure (an eye that gets used to the dark), then a film curve
      // fog and haze at the horizon; below it, the ground lost in the haze
      float low = 1.0 - smoothstep(0.0, mix(0.035, 0.6, uFog), d.y);
      col = mix(col, uFogCol, clamp(low * (0.15 + 0.85 * uFog) + uFog * uFog * 0.85, 0.0, 1.0));
      if (d.y < 0.0) col = mix(col, uFogCol * 0.85, smoothstep(0.0, -0.06, d.y));
      gl_FragColor = linearToOutputTexel(vec4(col, 1.0));
    }`;

  /* the rain and snow: drops in a box round the camera, wrapped as they fall */
  const PRECIP_VERT = `
    attribute vec4 aSeed; attribute float aEnd;
    uniform vec3 uCam, uVel; uniform float uTime, uBox, uLen, uSnow, uCount;
    varying float vA;
    void main(){
      vec3 o = aSeed.xyz * uBox;
      vec3 v = uVel * (0.8 + 0.4 * aSeed.w);
      vec3 p = o + v * uTime;
      if (uSnow > 0.5) p.xz += vec2(sin(uTime * 1.3 + aSeed.w * 30.0), cos(uTime * 1.1 + aSeed.w * 20.0)) * 0.35;
      p = mod(p - uCam + 0.5 * uBox, uBox) - 0.5 * uBox + uCam;       // keep it near the camera
      p -= normalize(v) * uLen * aEnd;
      vA = (1.0 - aEnd * 0.6) * step(aSeed.w, uCount);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = uSnow > 0.5 ? clamp(60.0 / -mv.z, 1.2, 5.0) : 1.0;
    }`;
  const PRECIP_FRAG = `
    uniform vec3 uCol; uniform float uAlpha, uSnow;
    varying float vA;
    void main(){
      float a = vA * uAlpha;
      if (uSnow > 0.5) { vec2 c = gl_PointCoord - 0.5; a *= smoothstep(0.5, 0.2, length(c)); }
      if (a < 0.01) discard;
      gl_FragColor = linearToOutputTexel(vec4(uCol, a));
    }`;

  function create(THREE, opts) {
    opts = opts || {};
    const scene = opts.scene;
    const STEPS = { low: 24, medium: 40, high: 56 };
    const SIZES = { small: [768, 192], medium: [1024, 288], large: [1536, 400], xlarge: [2048, 576] };
    let steps = STEPS[opts.quality] || STEPS.medium, size = SIZES[opts.texture] || SIZES.medium;
    const renderer = opts.renderer;
    if (!renderer) throw new Error('HouseSky.create needs { renderer }: the sky draws its textures with it.');

    const U = {
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(0, -1, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) },
      uAmb: { value: new THREE.Vector3(0.1, 0.12, 0.15) }, uFogCol: { value: new THREE.Vector3(0.5, 0.55, 0.6) },
      uExposure: { value: 1 }, uPx: { value: 0.001 }, uTwi: { value: new THREE.Vector4() }, uHaze: { value: 1 }, uMoonLit: { value: 1 }, uNight: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 },
      uCover: { value: 0.3 }, uBase: { value: 1.4 }, uTop: { value: 3.6 }, uKind: { value: 0 }, uDark: { value: 0 }, uFog: { value: 0 }, uSteps: { value: steps },
      uWind: { value: new THREE.Vector2() }, uCel: { value: new THREE.Matrix3() }, uGal: { value: new THREE.Vector3(0, 0, 1) },
      uMoonT: { value: new THREE.Vector3(1, 1, 1) }, uEvo: { value: 0 }, uAtmo: { value: null }, uClouds: { value: null }, uRes: { value: new THREE.Vector2() }
    };
    /* the two textures, and the full-screen passes that fill them */
    const rtOpts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping };
    const atmoRT = new THREE.WebGLRenderTarget(256, 128, rtOpts);
    let cloudRT = new THREE.WebGLRenderTarget(size[0], size[1], rtOpts);
    [atmoRT, cloudRT].forEach(rt => { rt.texture.wrapS = THREE.RepeatWrapping; });
    U.uAtmo.value = atmoRT.texture; U.uClouds.value = cloudRT.texture; U.uRes.value.set(size[0], size[1]);
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);
    const pass = frag => { const sc = new THREE.Scene(), m = new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({ uniforms: U, vertexShader: QUAD_VERT, fragmentShader: frag, depthTest: false, depthWrite: false })); m.frustumCulled = false; sc.add(m); return { sc, m }; };
    const atmoPass = pass(ATMO_FRAG), cloudPass = pass(CLOUD_FRAG);
    const BANDS = 4;
    let atmoKey = '', cloudKey = '', bandsLeft = 0, band = 0, cloudsAll = true;
    function draw(p, rt, y0, y1) {
      const prev = renderer.getRenderTarget(), auto = renderer.autoClear, xr = renderer.xr.enabled;
      renderer.xr.enabled = false; renderer.autoClear = false;
      if (y0 != null) { rt.scissor.set(0, y0, rt.width, y1 - y0); rt.scissorTest = true; } else rt.scissorTest = false;
      renderer.setRenderTarget(rt); renderer.render(p.sc, quadCam);
      rt.scissorTest = false;
      renderer.setRenderTarget(prev); renderer.autoClear = auto; renderer.xr.enabled = xr;
    }
    // draw what has changed: the atmosphere when it has; the clouds all at once after a jump, otherwise a band a frame
    function refresh() {
      const r4 = v => Math.round(v * 1e4) / 1e4;
      const ak = [U.uSun.value, U.uMoon.value].map(v => v.toArray().map(r4).join()).concat([U.uHaze.value, U.uMoonLit.value, U.uNight.value, U.uTwi.value.x, U.uTwi.value.y].map(r4)).join('|');
      if (ak !== atmoKey) { atmoKey = ak; draw(atmoPass, atmoRT); }
      const ck = ak + '|' + [U.uSunCol.value, U.uAmb.value, U.uWind.value].map(v => v.toArray().map(r4).join()).join('|') + '|' +
        [U.uCover.value, U.uBase.value, U.uTop.value, U.uKind.value, U.uDark.value, U.uEvo.value, U.uSteps.value].map(r4).join();
      if (ck !== cloudKey) { cloudKey = ck; bandsLeft = BANDS; }
      if (U.uCover.value <= 0.01) { bandsLeft = 0; return; }   // (no clouds: the dome doesn't read the texture)
      if (cloudsAll) { draw(cloudPass, cloudRT); cloudsAll = false; bandsLeft = 0; return; }
      if (bandsLeft > 0) {
        const h = cloudRT.height, y0 = Math.floor(band * h / BANDS), y1 = Math.floor((band + 1) * h / BANDS);
        draw(cloudPass, cloudRT, y0, y1); band = (band + 1) % BANDS; bandsLeft--;
      }
    }
    const domeMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), domeMat);
    dome.frustumCulled = false; dome.renderOrder = -1000; dome.name = 'HouseSky';
    dome.onBeforeRender = (r, s, cam) => { dome.position.copy(cam.position); dome.updateMatrixWorld(); };

    /* rain and snow */
    const MAXP = 9000, seeds = new Float32Array(MAXP * 2 * 4), ends = new Float32Array(MAXP * 2);
    let s0 = 12345; const rnd = () => (s0 = (s0 * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < MAXP; i++) { const a = [rnd(), rnd(), rnd(), (i + 0.5) / MAXP]; for (let k = 0; k < 2; k++) { seeds.set(a, (i * 2 + k) * 4); ends[i * 2 + k] = k; } }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXP * 2 * 3), 3));
    pg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4)); pg.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    const PU = { uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(0, -9, 0) }, uTime: { value: 0 }, uBox: { value: 26 }, uLen: { value: 0.5 },
      uSnow: { value: 0 }, uCount: { value: 0 }, uCol: { value: new THREE.Vector3(0.7, 0.75, 0.8) }, uAlpha: { value: 0.35 } };
    const pmat = new THREE.ShaderMaterial({ uniforms: PU, vertexShader: PRECIP_VERT, fragmentShader: PRECIP_FRAG, transparent: true, depthWrite: false, fog: false });
    const rain = new THREE.LineSegments(pg, pmat), snowPts = new THREE.Points(pg, pmat);
    rain.frustumCulled = snowPts.frustumCulled = false; rain.visible = snowPts.visible = false;

    /* the scene's light */
    const sunLight = new THREE.DirectionalLight(0xffffff, 2), hemiLight = new THREE.HemisphereLight(0xbfd8ff, 0x6b6250, 1.5);
    sunLight.name = 'HouseSky sun'; hemiLight.name = 'HouseSky sky';
    const group = new THREE.Group(); group.name = 'HouseSky';
    group.add(dome, rain, snowPts);
    if (opts.lights !== false) group.add(sunLight, sunLight.target, hemiLight);
    if (scene) scene.add(group);
    const fog = new THREE.FogExp2(0x9fb0c0, 0.00002);
    if (scene && opts.fog !== false) scene.fog = fog;

    const st = { lat: 0, lon: 0, ms: Date.now(), ktc: 'Cfbk', name: '', weather: null };
    const state = { sun: {}, moon: {}, weather: null, light: {} };
    let wx = look({}), windOff = [0, 0], evo = 0, lookKey = '', lastMs = null, flash = 0, nextFlash = 3, simT = 0;
    const galPole = vec(27.13, 192.86);   // the north galactic pole, as celestial (dec, RA)

    function compute() {
      const F = frame(st.lat, st.lon), sun = horizon(F, sunAt(st.ms)), moonSub = moonAt(st.ms), moon = horizon(F, moonSub);
      const sv = vec(sunAt(st.ms).lat, sunAt(st.ms).lon), mv = vec(moonSub.lat, moonSub.lon);
      const elong = Math.acos(Math.max(-1, Math.min(1, dot(sv, mv)))), lit = (1 - Math.cos(elong)) / 2;
      // the weather now
      let w = st.weather;
      if (!w && global.WeatherSim) w = global.WeatherSim.at({ cit: st.name || (st.lat.toFixed(2) + ',' + st.lon.toFixed(2)), lat: st.lat, lon: st.lon, ktc: st.ktc }, st.ms);
      w = w || { label: 'Partly cloudy', cloud: 35, precipMm: 0, windKmh: 12, windFrom: 'W', humidity: 60 };
      wx = look(w);
      // the clouds drift with the wind: add up how far they have gone since last time (a jump in time: start again)
      if (lastMs != null && Math.abs(st.ms - lastMs) < 6 * 3600e3) { const h = (st.ms - lastMs) / 3600e3; windOff[0] = (windOff[0] - wx.wind[0] * h) % 2000; windOff[1] = (windOff[1] - wx.wind[1] * h) % 2000; evo = (evo + h * 0.25) % 500; }
      // a jump in time, a new place or new weather: draw all the clouds again at once (small steps go a band at a time)
      const lk = JSON.stringify(wx) + st.lat + ',' + st.lon;
      if (lastMs == null || Math.abs(st.ms - lastMs) > 20 * 60e3 || lk !== lookKey) cloudsAll = true;
      lookKey = lk; lastMs = st.ms;

      const L = sun.d, haze = wx.haze;
      U.uSun.value.set(L[0], L[1], L[2]); U.uMoon.value.set(moon.d[0], moon.d[1], moon.d[2]);
      const tS = transmittance(L, 1.5, haze), tM = transmittance(moon.d, 1.5, haze);
      U.uSunCol.value.set(tS[0] * SUN_I, tS[1] * SUN_I, tS[2] * SUN_I);
      U.uMoonT.value.set(tM[0] * 0.25, tM[1] * 0.25, tM[2] * 0.25).multiplyScalar(moon.alt > -1 ? 1 : 0);
      // the sky's own light on the clouds and the scene: the zenith, and the horizon all round
      const z = skyRadiance([0, 1, 0], L, haze);
      const hs = [0, 90, 180, 270].map(a => skyRadiance([Math.sin(a * RAD), 0.05, -Math.cos(a * RAD)], L, haze));
      const hz = [0, 1, 2].map(k => (hs[0][k] + hs[1][k] + hs[2][k] + hs[3][k]) / 4);
      const night = 1 - Math.min(1, Math.max(0, (sun.alt + 10) / 8));            // 1 once the Sun is 10° down
      // twilight: single scattering leaves the sky too dark once the Sun is down; this is the rest (the light scattered again)
      const tw = sun.alt > 4 ? 0 : 0.03 * Math.exp(Math.min(sun.alt, 4) / 3.2) * (sun.alt < -18 ? 0 : 1), tg = tw * 1.6;
      U.uTwi.value.set(tw, tg, 0, 0);
      [0, 1, 2].forEach(k => { const c = [0.32, 0.47, 1][k]; z[k] += c * tw; hz[k] += c * tw * 0.55 + [1, 0.5, 0.25][k] * tg * 0.25; });
      const moonUp = Math.max(0, Math.min(1, (moon.alt + 1) / 6)) * lit;
      const nightSky = 22 * 2.2e-5 * 60 * moonUp * 0.06 + 0.00008;
      const amb = z.map((v, k) => v * 0.9 + hz[k] * 0.4 + nightSky * [0.6, 0.75, 1][k]);
      U.uAmb.value.set(amb[0], amb[1], amb[2]);
      // the eye: bright by day, wide open at night (but the night stays dark)
      const Y = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      const lum = Math.max(Y(z), 0.75 * Y(hz)) + nightSky * 0.7;      // (the horizon too, so a sunset isn't burnt out)
      const target = 0.2 + 0.22 * Math.min(1, Math.max(0, (sun.alt + 10) / 16));   // dusk is darker than the day
      const exposure = Math.min(110, target / Math.max(lum, 1e-5)) * (1 - 0.3 * wx.cover * (1 - night));
      U.uExposure.value = exposure;
      U.uHaze.value = haze; U.uMoonLit.value = lit; U.uNight.value = night;
      U.uCover.value = wx.cover; U.uBase.value = wx.base; U.uTop.value = wx.top; U.uKind.value = wx.kind; U.uDark.value = wx.dark; U.uFog.value = wx.fog;
      U.uWind.value.set(windOff[0], windOff[1]); U.uEvo.value = evo;
      // the stars: local → Earth-centred → celestial (undo the Earth's turn)
      const g = gmstDeg(st.ms) * RAD, cg = Math.cos(g), sg = Math.sin(g);
      const rowsE = [F.e, F.u, F.s];   // local = M · earth;  earth = Mᵀ · local;  celestial = Rz(g) · earth
      const m = new THREE.Matrix3();
      const E = [0, 1, 2].map(i => [rowsE[0][i], rowsE[1][i], rowsE[2][i]]);   // Mᵀ rows (earth axes in local)
      const C = [[cg, -sg, 0], [sg, cg, 0], [0, 0, 1]];
      const R = [0, 1, 2].map(i => [0, 1, 2].map(j => C[i][0] * E[0][j] + C[i][1] * E[1][j] + C[i][2] * E[2][j]));
      m.set(R[0][0], R[0][1], R[0][2], R[1][0], R[1][1], R[1][2], R[2][0], R[2][1], R[2][2]);
      U.uCel.value.copy(m); U.uGal.value.set(galPole[0], galPole[1], galPole[2]);

      // the fog: the colour of the horizon, as thick as the weather says
      const fc = hz.map((v, k) => {
        const c2 = wx.cover * wx.cover, clouded = (v * (1 - c2) + amb[k] * 0.55 * c2) * (1 - 0.6 * wx.dark);   // under a full cover, the horizon is the clouds' grey
        return aces(clouded * exposure);
      });
      const fogMix = Math.min(1, wx.fog * 0.9 + wx.cover * 0.25);
      const grey = (fc[0] + fc[1] + fc[2]) / 3;
      const fcol = fc.map(v => v * (1 - fogMix * 0.5) + grey * fogMix * 0.5);
      U.uFogCol.value.set(fcol[0], fcol[1], fcol[2]);   // (as the screen shows it, before sRGB)
      const vis = wx.fog >= 1 ? 0.25 : 25 / (wx.haze * 0.5 + wx.fog * 12 + wx.rain * 6 + wx.snow * 10 + 0.4);   // km
      fog.color.setRGB(fcol[0], fcol[1], fcol[2], THREE.LinearSRGBColorSpace);
      fog.density = 3.0 / (vis * 1000);   // what you can see: about 3 'e-folds' at the visibility distance

      // the light: the Sun (or the Moon) and the sky
      const day = Math.max(0, Math.min(1, (sun.alt + 2) / 10)), cover = wx.cover;
      const direct = day * (1 - 0.85 * Math.pow(cover, 1.5)) * (1 - 0.6 * wx.fog);
      const sunC = new THREE.Color().setRGB(tS[0], tS[1], tS[2]); const mx = Math.max(sunC.r, sunC.g, sunC.b, 1e-4); sunC.multiplyScalar(1 / mx);
      if (sun.alt > -4) {
        sunLight.color.copy(sunC); sunLight.intensity = 2.6 * direct * Math.min(1, mx * 1.6);
        sunLight.position.set(L[0], Math.max(0.02, L[1]), L[2]).multiplyScalar(100);
      } else {   // moonlight: dim, blue-white
        sunLight.color.setRGB(0.75, 0.82, 1); sunLight.intensity = 0.35 * moonUp * (1 - 0.8 * cover);
        sunLight.position.set(moon.d[0], Math.max(0.02, moon.d[1]), moon.d[2]).multiplyScalar(100);
      }
      const skyC = new THREE.Color().setRGB(...amb.map(v => aces(v * exposure * 0.9)), THREE.LinearSRGBColorSpace);
      hemiLight.color.copy(skyC); hemiLight.groundColor.copy(skyC).multiplyScalar(0.45).lerp(new THREE.Color(0x5a5040), 0.3);
      hemiLight.intensity = 0.3 + 1.7 * Math.min(1, Math.max(0, (sun.alt + 6) / 14)) * (1 - 0.25 * cover) + 0.35 * night * moonUp;

      // rain and snow
      const wind = [wx.wind[0] / 3.6, wx.wind[1] / 3.6];    // m/s
      if (wx.rain > 0) { PU.uVel.value.set(wind[0], -9, wind[1]); PU.uLen.value = 0.55; PU.uSnow.value = 0; PU.uCount.value = wx.rain; PU.uAlpha.value = 0.28 + 0.2 * wx.rain; }
      else if (wx.snow > 0) { PU.uVel.value.set(wind[0] * 0.5, -1.1, wind[1] * 0.5); PU.uLen.value = 0; PU.uSnow.value = 1; PU.uCount.value = wx.snow; PU.uAlpha.value = 0.85; }
      rain.visible = wx.rain > 0; snowPts.visible = wx.snow > 0;
      const pc = new THREE.Color().setRGB(...amb.map(v => 0.35 + 0.65 * aces(v * exposure)), THREE.LinearSRGBColorSpace);
      PU.uCol.value.set(pc.r, pc.g, pc.b);

      const toV = d => new THREE.Vector3(d[0], d[1], d[2]);
      Object.assign(state, {
        sun: { dir: toV(sun.d), alt: sun.alt, az: sun.az },
        moon: { dir: toV(moon.d), alt: moon.alt, az: moon.az, lit, phase: phaseName(lit, sv, mv, st.ms) },
        weather: w, look: wx, light: { day, night }, exposure
      });
      baseLight = { sun: sunLight.intensity, hemi: hemiLight.intensity };
    }
    let baseLight = { sun: 0, hemi: 0 };
    // waxing or waning: is the Moon east of the Sun (in ecliptic longitude) — from the motion over an hour
    function phaseName(lit, sv, mv, ms) {
      const a = moonAt(ms + 3600e3), b = sunAt(ms + 3600e3), lit2 = (1 - dot(vec(a.lat, a.lon), vec(b.lat, b.lon))) / 2;
      const waxing = lit2 > lit;
      if (lit < 0.03) return 'new moon';
      if (lit > 0.97) return 'full moon';
      if (Math.abs(lit - 0.5) < 0.06) return waxing ? 'first quarter' : 'last quarter';
      return (lit < 0.5 ? (waxing ? 'waxing crescent' : 'waning crescent') : (waxing ? 'waxing gibbous' : 'waning gibbous'));
    }

    function set(o) {
      o = o || {};
      ['lat', 'lon', 'ms', 'ktc', 'name'].forEach(k => { if (o[k] != null) st[k] = o[k]; });
      if ('weather' in o) st.weather = o.weather;
      compute();
      return state;
    }
    function update(camera, dt) {
      dt = Math.min(0.1, dt || 0.016); simT += dt;
      U.uTime.value = simT; PU.uTime.value = simT;
      if (camera) { PU.uCam.value.copy(camera.position); if (camera.fov) U.uPx.value = camera.fov * RAD / Math.max(1, renderer.domElement.height); }
      refresh();
      // lightning, in a thunderstorm
      if (wx.storm) { nextFlash -= dt; if (nextFlash <= 0) { flash = 1; nextFlash = 2 + Math.random() * 9; } }
      if (flash > 0) {
        const f = flash > 0.8 ? 1 : flash > 0.6 ? 0.2 : flash > 0.45 ? 0.8 : flash * 0.5;   // a double flicker
        U.uFlash.value = f; hemiLight.intensity = baseLight.hemi + f * 2.5;
        flash -= dt * 2.2; if (flash <= 0) { U.uFlash.value = 0; hemiLight.intensity = baseLight.hemi; }
      }
    }
    function quality(name) { steps = STEPS[name] || STEPS.medium; U.uSteps.value = steps; cloudsAll = true; }
    function texture(name) {
      size = SIZES[name] || SIZES.medium;
      if (cloudRT.width !== size[0]) { cloudRT.dispose(); cloudRT = new THREE.WebGLRenderTarget(size[0], size[1], rtOpts); cloudRT.texture.wrapS = THREE.RepeatWrapping; U.uClouds.value = cloudRT.texture; U.uRes.value.set(size[0], size[1]); }
      cloudsAll = true;
    }
    function dispose() {
      if (scene) { scene.remove(group); if (scene.fog === fog) scene.fog = null; }
      dome.geometry.dispose(); domeMat.dispose(); pg.dispose(); pmat.dispose();
      atmoRT.dispose(); cloudRT.dispose(); quadGeo.dispose(); atmoPass.m.material.dispose(); cloudPass.m.material.dispose();
    }
    compute();
    return { set, update, quality, texture, flash: () => { flash = 1; }, dispose, state, group, dome, sunLight, hemiLight, fog, uniforms: U };
  }

  global.HouseSky = { create, sunAt, moonAt, gmstDeg, horizon: (lat, lon, ms) => {
    const F = frame(lat, lon); return { sun: horizon(F, sunAt(ms)), moon: horizon(F, moonAt(ms)) };
  }, look };
})(typeof window !== 'undefined' ? window : globalThis);
