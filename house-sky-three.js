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
     · clouds: low-poly puffs in the scene at their real heights, lit by the same
       Sun and sky as everything else (orange at sunset, dark underneath), fading
       into the same fog, drifting with the wind: fair-weather cumulus, a grey
       overcast, dark rain clouds and thunderheads, low fog cloud
     · rain (streaks that slant with the wind), snow, fog and haze, and
       lightning in a thunderstorm
     · the scene's light to go with it: sky.sunLight (a DirectionalLight that
       is the Sun by day and the Moon by night) and sky.hemiLight, and
       scene.fog in the colour of the horizon

   sky.set(o) — any of:
     lat, lon      degrees (north and east positive)
     ms            the moment (UTC milliseconds)
     alt           the ground's height above sea level, in metres (default 0): the higher up,
                   the thinner and darker blue the air, the whiter the Sun and the less haze
     climateAlt    the height (m) the climate code belongs to — the city it comes from. When alt is
                   higher or lower, WeatherSim's weather is moved to that height: −6.5 °C a kilometre
                   up (so rain turns to snow), a little more wind and cloud. Default: the same as alt
     ktc, name     the place's climate code and name, for WeatherSim.at()
                   ({ cit, lat, lon, ktc }) — see time-weather-kit.js
     weather       a weather object to use instead of WeatherSim's
                   ({ label, cloud, precipMm, windKmh, windFrom, humidity, tempC }),
                   or null to go back to the simulation
   sky.state       { sun: { dir, alt, az }, moon: { dir, alt, az, phase, lit },
                     weather, light: { day, night }, alt (m), pressure (hPa) }  (dir: three.js Vector3;
                     alt / az in degrees, az from north through east)
   sky.quality(q)  'low' · 'medium' (default) · 'high' — how many clouds there can be, and how round they are
                   (also create({ quality }))
   The camera's far plane needs to reach the clouds: 30 km or more (e.g. near 0.5, far 40000).
   sky.set({ clouds })  'auto' (default: the species the weather would bring) or one species' id
                   to show it alone — the ids are in HouseSky.CLOUDS
   sky.state.clouds [{ id, name, level, amount, height (m above sea level) }] — what is in the sky now
   sky.stars       the catalogue's stars (a THREE.Points), or null without house-sky-stars.js (then a made-up starfield)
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
  let ALT = 0;                             // the ground's height above sea level (km)
  function transmittance(L, hKm, haze) {   // the Sun's light reaching a height above the ground (its colour at sunset)
    const o = [0, RE + ALT + hKm, 0];
    const b = dot(o, L), c = dot(o, o) - RE * RE;
    if (b < 0 && b * b - c > 0) return [0, 0, 0];   // behind the Earth
    const len = sphere(o, L, RA), [r, m, z] = optical(o, L, len, 24);
    return BR.map((br, k) => Math.exp(-(br * r + BM * 1.1 * haze * m + BO[k] * z)));
  }
  function skyRadiance(d, L, haze) {        // single scattering towards direction d (y up), the Sun along L
    const o = [0, RE + ALT + 0.002, 0], dd = [d[0], Math.max(d[1], 0.003), d[2]], l = Math.hypot(...dd), D = dd.map(v => v / l);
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

  /* ── the weather a little higher or lower than the place it was simulated for ── */
  function atAltitude(w, dM) {               // dM: metres above (+) or below (−) the climate's own height
    if (!w || !dM) return w;
    w = Object.assign({}, w);
    const km = dM / 1000, t = (w.tempC != null ? w.tempC : 15) - 6.5 * km;   // the standard lapse rate
    w.tempC = Math.round(t);
    w.windKmh = Math.round((w.windKmh != null ? w.windKmh : 12) * (1 + Math.max(-0.3, Math.min(0.6, 0.15 * km))));
    w.cloud = Math.max(0, Math.min(100, Math.round((w.cloud != null ? w.cloud : 30) + Math.max(-15, Math.min(15, km * 7)))));
    if (w.humidity != null) w.humidity = Math.max(5, Math.min(100, Math.round(w.humidity * Math.pow(1.12, km))));
    const mm = w.precipMm || 0, isSnow = /snow/i.test(w.label || '');
    if (mm > 0 && !isSnow && t <= 1.5) { w.icon = '🌨️'; w.label = 'Snow'; }
    else if (isSnow && t > 2) { w.icon = mm < 2 && w.isDay ? '🌦️' : '🌧️'; w.label = mm < 2 ? 'Light rain' : mm >= 10 ? 'Heavy rain' : 'Rain'; }
    else if (/^(sunny|clear|partly cloudy|cloudy)$/i.test(w.label || '')) {   // the cloud has changed: so may the sky's name
      const c = w.cloud;
      if (c < 25) { w.icon = w.isDay ? '☀️' : '🌙'; w.label = w.isDay ? 'Sunny' : 'Clear'; }
      else if (c < 65) { w.icon = w.isDay ? '⛅' : '☁️'; w.label = 'Partly cloudy'; }
      else { w.icon = '☁️'; w.label = 'Cloudy'; }
    }
    w.altShift = dM;
    return w;
  }
  const pressureAt = m => 1013.25 * Math.pow(1 - 2.25577e-5 * m, 5.25588);   // hPa, the standard atmosphere

  /* ── the weather, as the sky needs it ── */
  const COMPASS = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
  function look(w) {
    const label = w.label || '', cloud = (w.cloud != null ? w.cloud : 30) / 100, mm = w.precipMm || 0;
    const storm = /thunder/i.test(label), snow = /snow/i.test(label), fog = /fog|mist/i.test(label), rain = mm > 0 && !snow;
    const hum = (w.humidity != null ? w.humidity : 60) / 100;
    let o = { cover: cloud, base: 1.4, top: 3.6, kind: 0, dark: 0, rain: 0, snow: 0, fog: 0, storm: storm ? 1 : 0, hum, haze: 0.7 + 1.8 * hum * hum };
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
  /* The sky is drawn in two steps, so the dome itself is cheap:
       · ATMO — the atmosphere's light in every direction, into a small texture (256 × 128, all round, more rows near
                the horizon), drawn again only when the Sun, the Moon or the haze changes
       · DOME — the sky round the camera: that texture, the Sun's and the Moon's discs, the stars, the fog
     The clouds are not part of the dome: they are low-poly puffs in the scene (see cloudField below). */
  const QUAD_VERT = `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const COMMON = `
    precision highp float;
    uniform vec3 uSun, uMoon, uSunCol, uAmb, uFogCol;   // uFogCol: as the screen shows it
    uniform float uExposure, uHaze, uMoonLit, uNight, uTime, uPx;
    uniform vec4 uTwi;                       // twilight: the light scattered more than once (the blue of dusk), and the glow on the Sun's side
    uniform float uFog, uAlt, uHalo, uCatalog;   // uCatalog: the real stars are drawn (as points), not these made-up ones        // uHalo: a cirrostratus veil is up (its 22° halo round the Sun)
    uniform float _unusedHaloPad;               // uAlt: the ground's height above sea level (km)
    uniform mat3 uCel;                       // local → celestial (the stars)
    uniform vec3 uGal;                       // the galactic pole, celestial
    uniform vec3 uMoonT;
    uniform sampler2D uAtmo, uAtmo2; uniform float uAtmoF;   // the atmosphere at the last keyframe and the next, and how far between them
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
      vec3 o = vec3(0.0, RE + uAlt + 0.002, 0.0);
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

    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }


    /* the textures' directions: azimuth across (0 = north, through east), height up, with more rows near the horizon */
    const float HPI = 1.5707963;
    vec2 atmoUV(vec3 d){ float el = asin(clamp(d.y, -1.0, 1.0)); return vec2(atan(d.x, -d.z) / (2.0 * PI) + 0.5, 0.5 + 0.5 * sign(el) * sqrt(abs(el) / HPI)); }
    vec3 atmoDir(vec2 uv){ float v = uv.y * 2.0 - 1.0, el = sign(v) * v * v * HPI, az = (uv.x - 0.5) * 2.0 * PI; return vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)); }
    vec3 skyAt(vec3 d){ vec2 uv = atmoUV(d); return mix(texture2D(uAtmo, uv).rgb, texture2D(uAtmo2, uv).rgb, uAtmoF); }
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
      // the 22° halo of a cirrostratus veil: ice crystals bending the Sun's light, red on its inside edge
      if (uHalo > 0.0) {
        float ha = acos(clamp(cs, -1.0, 1.0)) - 0.3840;
        vec3 ring = vec3(exp(-pow((ha + 0.0025) / 0.006, 2.0)), exp(-pow(ha / 0.007, 2.0)), exp(-pow((ha - 0.003) / 0.009, 2.0)));
        discs += uSunCol * uHalo * (ring * 0.012 + 0.0015 * smoothstep(0.38, 0.30, acos(clamp(cs, -1.0, 1.0))) * smoothstep(0.0, 0.2, acos(clamp(cs, -1.0, 1.0))));
      }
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
        if (h > 0.9 && uCatalog < 0.5) {   // one star in a tenth of the cells, somewhere in the middle of it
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

      col = aces(col * uExposure);                                   // exposure (an eye that gets used to the dark), then a film curve
      // fog and haze at the horizon; below it, the ground lost in the haze
      float low = 1.0 - smoothstep(0.0, mix(0.035, 0.6, uFog), d.y);
      col = mix(col, uFogCol, clamp(low * (0.15 + 0.85 * uFog) + uFog * uFog * 0.85, 0.0, 1.0));
      if (d.y < 0.0) col = mix(col, uFogCol * 0.85, smoothstep(0.0, -0.06, d.y));
      gl_FragColor = linearToOutputTexel(vec4(col, 1.0));
    }`;

  /* the stars of the catalogue (house-sky-stars.js): points on the far plane, each as bright as its magnitude
     and the colour of its spectral type, fading out as the sky brightens (a limiting magnitude worked out from
     the sky's own brightness behind it: about 6.3 on a dark night (6.6 high up), 2–3 under a full moon, none by day), dimmer
     low down through more air, twinkling a little there, hidden behind the Moon, the clouds and the ground */
  const STAR_VERT = `
    attribute vec3 aCel; attribute float aMag; attribute vec3 aCol;
    uniform mat3 uCel; uniform sampler2D uAtmo, uAtmo2; uniform float uAtmoF; uniform vec3 uMoon;
    uniform float uFog, uHaze, uTime, uDpr, uZoom, uAlt;
    varying vec3 vCol; varying float vA, vSize, vCore;
    const float PI = 3.14159265, HPI = 1.5707963;
    vec2 atmoUV(vec3 d){ float el = asin(clamp(d.y, -1.0, 1.0)); return vec2(atan(d.x, -d.z) / (2.0 * PI) + 0.5, 0.5 + 0.5 * sign(el) * sqrt(abs(el) / HPI)); }
    void main(){
      vec3 d = aCel * uCel;                                   // celestial → local (uCel is local → celestial, a rotation)
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vA = 0.0; vCol = vec3(0.0);
      if (d.y < -0.01) return;
      float h = degrees(asin(clamp(d.y, 0.0, 1.0)));
      float X = 1.0 / (sin(radians(h)) + 0.50572 * pow(h + 6.07995, -1.6364));   // air mass (Kasten & Young)
      float m = aMag + (0.12 * exp(-uAlt / 8.0) + 0.05 * uHaze * exp(-uAlt / 1.5)) * (X - 1.0);   // extinction: fainter low down (less of it up a mountain: thinner air, less haze)
      vec2 uv = atmoUV(d); vec3 sky = mix(texture2D(uAtmo, uv).rgb, texture2D(uAtmo2, uv).rgb, uAtmoF);
      float S = dot(sky, vec3(0.2126, 0.7152, 0.0722));
      float lim = 6.3 + 0.3 * clamp(uAlt / 3.0, 0.0, 1.0) - 2.5 * log(max(S, 6e-5) / 6e-5) / log(10.0) - uFog * 6.0;   // the faintest star that shows: 6.3 on a dark night at sea level, 6.6 at 3 km up, less as the sky brightens
      float v = lim - m;
      if (v <= 0.0) return;
      if (dot(d, uMoon) > 0.99997) return;                                    // behind the Moon's disc
      float f = pow(10.0, -0.4 * (m - 1.0));                                  // its light, 1 for a first-magnitude star
      float tw = 1.0 + 0.3 * smoothstep(0.35, 0.0, d.y) * sin(uTime * (7.0 + 9.0 * fract(aCel.x * 913.7)) + aCel.y * 4000.0);
      vA = clamp(v / 1.3, 0.0, 1.0) * clamp(0.3 + 0.7 * sqrt(f), 0.0, 1.0) * tw;
      vCol = aCol;                                                            // the black body's colour, as baked
      // a sharp core of the same size on screen at any zoom (a star is a point: magnifying it shouldn't blur it),
      // and a soft bloom round the bright ones that does grow as you zoom in
      vCore = (0.9 + 0.35 * log2(1.0 + f)) * uDpr;
      vSize = max(vCore * 5.0, (3.2 + 2.6 * log2(1.0 + f)) * uDpr * uZoom);
      gl_PointSize = vSize;
      gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(d, 1.0)).xyww;
    }`;
  const STAR_FRAG = `
    varying vec3 vCol; varying float vA, vSize, vCore;
    void main(){
      vec2 p = gl_PointCoord - 0.5;
      float rpx = length(p) * vSize, r2 = dot(p, p) * 4.0;              // distance from the centre: in pixels, and 0–1 to the sprite's edge
      float core = exp(-rpx * rpx / (vCore * vCore));
      float bloom = 0.32 * exp(-r2 * 3.5) * smoothstep(0.25, 0.75, vA);
      float a = min(1.0, vA * 1.15) * min(1.0, core + bloom);
      if (a < 0.003) discard;
      gl_FragColor = linearToOutputTexel(vec4(vCol, a));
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
    const DETAIL = { low: { n: 320, ico: 0 }, medium: { n: 640, ico: 1 }, high: { n: 1100, ico: 1 } };
    let detail = DETAIL[opts.quality] || DETAIL.medium;
    const renderer = opts.renderer;
    if (!renderer) throw new Error('HouseSky.create needs { renderer }: the sky draws its textures with it.');

    const U = {
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(0, -1, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) },
      uAmb: { value: new THREE.Vector3(0.1, 0.12, 0.15) }, uFogCol: { value: new THREE.Vector3(0.5, 0.55, 0.6) },
      uExposure: { value: 1 }, uPx: { value: 0.001 }, uTwi: { value: new THREE.Vector4() }, uHaze: { value: 1 }, uMoonLit: { value: 1 }, uNight: { value: 0 }, uTime: { value: 0 },
      uFog: { value: 0 }, uAlt: { value: 0 }, uHalo: { value: 0 }, uCatalog: { value: 0 }, uCel: { value: new THREE.Matrix3() }, uGal: { value: new THREE.Vector3(0, 0, 1) },
      uMoonT: { value: new THREE.Vector3(1, 1, 1) }, uAtmo: { value: null }, uAtmo2: { value: null }, uAtmoF: { value: 0 }
    };
    /* the atmosphere's texture, and the full-screen pass that fills it */
    const atmoRT = new THREE.WebGLRenderTarget(256, 128, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    atmoRT.texture.wrapS = THREE.RepeatWrapping;
    const atmoRT2 = atmoRT.clone(); atmoRT2.texture.wrapS = THREE.RepeatWrapping;   // (the next keyframe's, while the time runs)
    U.uAtmo.value = U.uAtmo2.value = atmoRT.texture;
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);
    const atmoMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: QUAD_VERT, fragmentShader: ATMO_FRAG, depthTest: false, depthWrite: false });
    const atmoScene = new THREE.Scene(), atmoQuad = new THREE.Mesh(quadGeo, atmoMat); atmoQuad.frustumCulled = false; atmoScene.add(atmoQuad);
    let atmoKey = '';
    function refresh(rt) {   // the atmosphere, when the Sun, the Moon or the haze has changed (into rt: a keyframe's, drawn whatever the key)
      if (rt) { drawAtmo(rt); atmoKey = ''; return; }
      const r4 = v => Math.round(v * 1e4) / 1e4;
      const ak = [U.uSun.value, U.uMoon.value].map(v => v.toArray().map(r4).join()).concat([U.uAlt.value, U.uHaze.value, U.uMoonLit.value, U.uNight.value, U.uTwi.value.x, U.uTwi.value.y].map(r4)).join('|');
      if (ak === atmoKey) return;
      atmoKey = ak; drawAtmo(atmoRT);
    }
    function drawAtmo(rt) {
      const prev = renderer.getRenderTarget(), xr = renderer.xr.enabled;
      renderer.xr.enabled = false; renderer.setRenderTarget(rt); renderer.render(atmoScene, quadCam);
      renderer.setRenderTarget(prev); renderer.xr.enabled = xr;
    }

    /* ── the clouds: the main species of the WMO International Cloud Atlas, as low-poly shapes in the scene at
       their real heights, lit by the scene's Sun and sky (the high ones by the light up there, so they stay
       pink after sunset), fading into the haze far off, drifting with the wind. Which species are out comes
       from the weather (cover, rain, storms, fog), the heat of the day, the humidity, the wind and the
       climate, the way a meteorologist would expect them; sky.set({ clouds: id }) shows one species instead.
       Low: cumulus (humilis, mediocris, congestus), cumulonimbus, stratocumulus, stratus, stratus fractus,
            nimbostratus. Middle: altocumulus (stratiformis, lenticularis), altostratus.
       High: cirrus (fibratus, uncinus), cirrocumulus, cirrostratus (with its 22° halo). ── */
    const CR = 22000, CRH = 40000;                            // m: the low clouds fill a square this far round the camera; the high ones, this
    const clouds = new THREE.Group(); clouds.name = 'HouseSky clouds';
    const fogK = (mat, k) => {   // a cloud higher up is seen through less haze: scale the scene fog for it
      mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('fogDensity * fogDensity * vFogDepth * vFogDepth', 'fogDensity * fogDensity * vFogDepth * vFogDepth * ' + k.toFixed(3)); };
      mat.customProgramCacheKey = () => 'houseSkyFog' + k; return mat;
    };
    const cloudMat = fogK(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x000000 }), 0.45);    // low: lit like the scene (seen through the haze under them: less than the ground)
    const darkMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x000000 });                  // ragged scud under rain
    const midMat = fogK(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x000000 }), 0.35);       // middle: lit by the light 3–5 km up
    const highMat = fogK(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x000000 }), 0.12);      // high: the light 7–10 km up
    const ciMat = fogK(new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 0.12);
    const cbMat = fogK(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x000000 }), 0.5);         // a thunderhead's top is up in the clear air

    const SPECIES = {
      cu_hum: { name: 'Cumulus humilis',   level: 'low',  geo: 'cuS',   mat: cloudMat, pool: 0.6,  w: [500, 1200],  tall: 0.36, base: 'lcl', pat: 'scatter' },
      cu_med: { name: 'Cumulus mediocris', level: 'low',  geo: 'cu',    mat: cloudMat, pool: 0.5,  w: [1000, 2200], tall: 0.8, base: 'lcl', pat: 'scatter' },
      cu_con: { name: 'Cumulus congestus', level: 'low',  geo: 'tower', mat: cloudMat, pool: 0.07, w: [1600, 3000], tall: 1.5,  base: 'lcl', pat: 'scatter' },
      cb:     { name: 'Cumulonimbus capillatus incus', level: 'low', geo: 'cb', mat: cbMat, fixed: 4, w: [4000, 6500], base: 'lcl', pat: 'few' },
      sc:     { name: 'Stratocumulus stratiformis', level: 'low', geo: 'flat', mat: cloudMat, pool: 0.45, w: [1500, 2800], tall: 0.3, base: [600, 1500], pat: 'rows', deck: 'scdeck' },
      st_fra: { name: 'Stratus fractus',   level: 'low',  geo: 'ragged', mat: darkMat, pool: 0.22, w: [500, 1300],  tall: 0.35, base: [250, 600], pat: 'scatter' },
      st:     { name: 'Stratus nebulosus', level: 'low',  layer: 'st', base: [150, 450] },
      ns:     { name: 'Nimbostratus',      level: 'low',  layer: 'ns', base: [600, 1100], with: 'st_fra' },
      ac:     { name: 'Altocumulus stratiformis', level: 'mid', geo: 'acpatch', mat: midMat, fixed: 110, w: [2500, 5500], tall: 1, base: [3000, 5000], msl: true, pat: 'scatter', cr: CRH },
      ac_len: { name: 'Altocumulus lenticularis', level: 'mid', geo: 'lens', mat: midMat, fixed: 6, w: [3000, 6500], tall: 1, base: [3500, 5500], msl: true, pat: 'few', cr: CRH },
      as:     { name: 'Altostratus',       level: 'mid',  layer: 'as', base: [3000, 5000], msl: true },
      cc:     { name: 'Cirrocumulus stratiformis', level: 'high', geo: 'ccpatch', mat: highMat, fixed: 110, w: [1500, 4000], tall: 1, base: [6500, 8000], msl: true, pat: 'scatter', cr: CRH },
      ci:     { name: 'Cirrus fibratus',   level: 'high', geo: 'ribbon', mat: ciMat, pool: 0.08, w: [4000, 9000], base: [8000, 10500], msl: true, pat: 'streaks', cr: CRH },
      ci_unc: { name: 'Cirrus uncinus',    level: 'high', geo: 'hook',   mat: ciMat, pool: 0.08, w: [2500, 5500], base: [8000, 10500], msl: true, pat: 'streaks', cr: CRH },
      cs:     { name: 'Cirrostratus nebulosus', level: 'high', layer: 'cs', base: [8000, 9500], msl: true, halo: true }
    };

    /* the shapes, each about 1 across with its base flat at y = 0 */
    const rng = seed => {   // mulberry32: well spread, so the clouds don't line up
      let t = (seed * 2654435761 + 1) >>> 0;
      return () => { t = (t + 0x6D2B79F5) >>> 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    };
    function merge(parts) {   // [ [geometry, x, y, z, sx, sy, sz] ] → one non-indexed geometry
      const pos = [];
      for (const [g0, x, y, z, sx, sy, sz] of parts) { const g = g0.toNonIndexed(); g.scale(sx, sy == null ? sx : sy, sz == null ? sx : sz); g.translate(x, y, z); pos.push(...g.attributes.position.array); g.dispose(); g0.dispose(); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
    }
    const ball = ico => new THREE.IcosahedronGeometry(1, ico);
    function flatBase(g, y0) { const p = g.attributes.position.array; for (let i = 1; i < p.length; i += 3) if (p[i] < (y0 || 0)) p[i] = y0 || 0; g.computeVertexNormals(); return g; }
    function puffs(seed, ico, lobes, tops) {   // a cumulus: a row of lobes and a few on top
      const r = rng(seed), parts = [], k = lobes || 5 + Math.floor(r() * 4);
      for (let i = 0; i < k; i++) { const x = (i / (k - 1) - 0.5) * 0.8 + (r() - 0.5) * 0.1, rad = 0.16 + r() * 0.14 * (1 - Math.abs(x) * 1.2); parts.push([ball(ico), x, rad * 0.35, (r() - 0.5) * 0.3, rad]); }
      for (let i = 0; i < (tops == null ? 3 : tops); i++) { const x = (r() - 0.5) * 0.45, rad = 0.14 + r() * 0.12; parts.push([ball(ico), x, 0.18 + rad * 0.6, (r() - 0.5) * 0.18, rad]); }
      return flatBase(merge(parts));
    }
    function tower(seed, ico) {   // cumulus congestus: a cauliflower, taller than wide
      const r = rng(seed), parts = [];
      for (let i = 0; i < 6; i++) { const x = (i / 5 - 0.5) * 0.75, rad = 0.17 + r() * 0.1; parts.push([ball(ico), x, rad * 0.3, (r() - 0.5) * 0.3, rad]); }
      for (let lv = 1; lv <= 4; lv++) {
        const y = lv * 0.2, n = 4 - Math.floor(lv / 2), spread = 0.5 - lv * 0.08;
        for (let i = 0; i < n; i++) { const rad = 0.2 - lv * 0.015 + r() * 0.06; parts.push([ball(ico), (r() - 0.5) * spread, y + rad * 0.4, (r() - 0.5) * spread * 0.6, rad]); }
      }
      return flatBase(merge(parts));
    }
    function cbGeo(seed, ico) {   // cumulonimbus: a towering column under a flat anvil spread downwind (+x); 1 wide, 2 tall
      const r = rng(seed), parts = [];
      for (let i = 0; i < 7; i++) { const x = (i / 6 - 0.5) * 0.9, rad = 0.2 + r() * 0.08; parts.push([ball(ico), x, rad * 0.3, (r() - 0.5) * 0.4, rad]); }
      for (let lv = 1; lv <= 7; lv++) {
        const y = lv * 0.2, n = 3;
        for (let i = 0; i < n; i++) { const rad = 0.2 + r() * 0.06; parts.push([ball(ico), (r() - 0.5) * 0.45 + lv * 0.02, y + rad * 0.3, (r() - 0.5) * 0.3, rad]); }
      }
      parts.push([ball(Math.max(1, ico)), 0.5, 1.78, 0, 1.15, 0.12, 0.8]);   // the anvil (incus)
      parts.push([ball(ico), 0.1, 1.68, 0, 0.55, 0.16, 0.5]);
      for (let i = 0; i < 4; i++) parts.push([ball(ico), 0.3 + r() * 0.8, 1.74, (r() - 0.5) * 0.8, 0.3, 0.08, 0.26]);   // its fibrous edge (capillatus)
      return flatBase(merge(parts));
    }
    function patchGeo(seed, n, el, flatY, oct) {   // a patch of cloudlets in rows (altocumulus, cirrocumulus): 1 across
      const r = rng(seed), parts = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = (i + 0.5) / n - 0.5 + (r() - 0.5) * 0.4 / n, z = (j + 0.5) / n - 0.5 + (r() - 0.5) * 0.25 / n;
        const edge = Math.max(Math.abs(x), Math.abs(z)) * 2;                 // ragged at the edges, with holes inside
        if (r() < 0.18 + 0.8 * Math.pow(edge, 3)) continue;
        const sz = el * (0.6 + 0.6 * r()) * (1 - 0.35 * edge);
        parts.push([oct ? new THREE.OctahedronGeometry(1, 0) : ball(0), x, sz * flatY * 0.4, z, sz, sz * flatY, sz * 0.75]);
      }
      return flatBase(merge(parts));
    }
    function lensGeo() {   // altocumulus lenticularis: smooth stacked lenses
      const parts = [[new THREE.SphereGeometry(1, 18, 8), 0, 0.06, 0, 0.5, 0.06, 0.22], [new THREE.SphereGeometry(1, 16, 7), 0.02, 0.15, 0, 0.42, 0.05, 0.18], [new THREE.SphereGeometry(1, 14, 6), 0.03, 0.23, 0, 0.32, 0.04, 0.14]];
      const g = merge(parts); g.computeVertexNormals(); return g;
    }
    function ragged(seed) {   // stratus fractus: torn grey shreds
      const r = rng(seed), parts = [];
      for (let i = 0; i < 6; i++) parts.push([ball(0), (r() - 0.5) * 0.9, 0.05 + r() * 0.1, (r() - 0.5) * 0.4, 0.08 + r() * 0.12, 0.05 + r() * 0.07, 0.08 + r() * 0.1]);
      const g = merge(parts); g.computeVertexNormals(); return g;
    }
    function ribbon(hook) {   // cirrus: a thin streak, fading at its ends and edges; uncinus ends in a hook
      const N = 20, pos = [], col = [];
      const pt = t => { const x = t - 0.5; let z = 0.06 * Math.sin(t * Math.PI * 1.3), y = 0; if (hook && t > 0.7) { const u = (t - 0.7) / 0.3; z += 0.12 * u * u; y -= 0.05 * u * u; } return [x, y, z]; };
      const wd = t => (hook ? 0.05 + 0.05 * t : 0.06) * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)), 0.5);
      const al = t => Math.pow(Math.sin(Math.PI * t), 0.7) * (hook && t > 0.75 ? 1.15 : 0.85);
      for (let i = 0; i < N; i++) {
        const t0 = i / N, t1 = (i + 1) / N, a = pt(t0), b = pt(t1), w0 = wd(t0), w1 = wd(t1), A0 = al(t0), A1 = al(t1);
        const row = (p, w) => [[p[0], p[1], p[2] - w], [p[0], p[1], p[2]], [p[0], p[1], p[2] + w]];
        const ra = row(a, w0), rb = row(b, w1), aa = [0, A0, 0], ab = [0, A1, 0];
        for (let s = 0; s < 2; s++) {
          const q = [[ra[s], aa[s]], [rb[s], ab[s]], [rb[s + 1], ab[s + 1]], [ra[s], aa[s]], [rb[s + 1], ab[s + 1]], [ra[s + 1], aa[s + 1]]];
          q.forEach(([p, A]) => { pos.push(...p); col.push(1, 1, 1, Math.min(1, A)); });
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      return g;
    }
    function layerGeo(seed, kind) {   // a cloud layer seen from below: a big disc, its underside mottled or streaked, fading at the rim
      const n = 64, g = new THREE.PlaneGeometry(2, 2, n, n); g.rotateX(Math.PI / 2);
      const p = g.attributes.position.array, col = [], r = rng(seed);
      const o1 = r() * 100, o2 = r() * 100;
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i], z = p[i + 2], d = Math.hypot(x, z);
        const nz = kind === 'ns' ? 0.5 + 0.5 * Math.sin(x * 9 + o1 + Math.sin(z * 5 + o2) * 1.5) * Math.sin(z * 3.1 + o2)
                 : kind === 'as' ? 0.5 + 0.5 * Math.sin(x * 26 + Math.sin(z * 4 + o1) * 2) * 0.6 + 0.2 * Math.sin(z * 11 + o2)
                 : kind === 'cs' ? 0.5 + 0.5 * Math.sin(x * 14 + o1) * Math.sin(z * 9 + o2)
                 : 0.5 + 0.5 * Math.sin(x * 12 + o1) * Math.sin(z * 10 + o2);
        const shade = kind === 'st' ? 0.94 + 0.06 * nz : kind === 'scdeck' ? 0.8 + 0.2 * nz : kind === 'cs' ? 1 : 0.82 + 0.18 * nz;
        const rim = 1 - Math.max(0, Math.min(1, (d - 0.72) / 0.28));
        const a = kind === 'cs' ? (0.55 + 0.45 * nz) * rim : rim;
        col.push(shade, shade, shade, a);
        p[i + 1] = kind === 'ns' || kind === 'scdeck' ? -(nz - 0.5) * 0.004 : 0;   // a gently lumpy underside
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      return g.toNonIndexed();
    }
    const LAYER = {   // opacity, height of the mesh's fog scaling, colour (set when painted)
      st: { op: 1, fog: 1 }, ns: { op: 1, fog: 1 }, scdeck: { op: 1, fog: 1 }, cbbase: { op: 1, fog: 1 },
      as: { op: 0.78, fog: 0.35 }, cs: { op: 0.3, fog: 0.12 }
    };
    const layers = {};
    Object.keys(LAYER).forEach((k, i) => {
      const mat = fogK(new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }), LAYER[k].fog);
      const m = new THREE.Mesh(layerGeo(31 + i, k === 'cbbase' ? 'ns' : k), mat);
      m.visible = false; m.frustumCulled = false; m.renderOrder = -10 + i; clouds.add(m); layers[k] = m; m.userData.op = LAYER[k].op;
    });

    let pools = {};   // species id → { meshes: [InstancedMesh], seeds: [] }
    function buildClouds() {
      Object.values(pools).forEach(p => p.meshes.forEach(m => { clouds.remove(m); m.geometry.dispose(); }));
      pools = {};
      const ico = detail.ico;
      Object.entries(SPECIES).forEach(([id, sp], si) => {
        if (sp.layer) return;
        const n = sp.fixed || Math.max(8, Math.round(detail.n * sp.pool)), variants = sp.geo === 'acpatch' || sp.geo === 'ccpatch' ? 3 : sp.fixed || sp.geo === 'ribbon' || sp.geo === 'hook' || sp.geo === 'lens' ? 1 : (sp.geo === 'tiny' || sp.geo === 'small' ? 2 : 3);
        const geos = [];
        for (let v = 0; v < variants; v++) {
          const sd = si * 17 + v + 1;
          geos.push(sp.geo === 'cu' ? puffs(sd, ico) : sp.geo === 'cuS' ? puffs(sd, 0) : sp.geo === 'tower' ? tower(sd, ico) : sp.geo === 'cb' ? cbGeo(sd, ico)
            : sp.geo === 'flat' ? puffs(sd, ico, 7, 2) : sp.geo === 'small' ? puffs(sd, 0, 4, 1) : sp.geo === 'tiny' ? puffs(sd, 0, 3, 0)
            : sp.geo === 'acpatch' ? patchGeo(sd, 9, 0.06, 0.5) : sp.geo === 'ccpatch' ? patchGeo(sd, 13, 0.04, 0.45, true)
            : sp.geo === 'lens' ? lensGeo() : sp.geo === 'ragged' ? ragged(sd) : ribbon(sp.geo === 'hook'));
        }
        const per = Math.ceil(n / variants), meshes = geos.map(g => { const m = new THREE.InstancedMesh(g, sp.mat, per); m.frustumCulled = false; m.count = 0; clouds.add(m); return m; });
        const r = rng(1000 + si * 77), seeds = [], gridN = Math.ceil(Math.sqrt(per * variants));
        for (let i = 0; i < per * variants; i++) {
          let x = r() * 2 - 1, z = r() * 2 - 1;
          if (sp.pat === 'rows') { const gx = i % gridN, gz = Math.floor(i / gridN); x = ((gx + 0.5 + (r() - 0.5) * 0.35) / gridN) * 2 - 1; z = ((gz + 0.5 + (r() - 0.5) * 0.2) / gridN) * 2 - 1; }
          if (sp.pat === 'few') { const ang = (i / (per * variants)) * Math.PI * 2 + r() * 0.8, d = sp.geo === 'cb' ? 0.5 + r() * 0.4 : 0.15 + r() * 0.4; x = Math.cos(ang) * d; z = Math.sin(ang) * d; }
          seeds.push({ v: i % variants, x, z, s: 0.6 + r() * 0.8, a: r() * Math.PI * 2, on: r(), h: r() });
        }
        if (sp.fixed) seeds.forEach((s, i) => { s.on = (i + 0.5) / seeds.length; });   // they come out one by one
        pools[id] = { meshes, seeds };
      });
      layoutKey = '';
    }

    /* which clouds go with the weather: [{ id, amt (0–1) }] */
    let cloudSky = [], skyKey = '', pick = 'auto', heightsOf = {};
    function chooseClouds(w, sunAlt) {
      const cover = wx.cover, mm = w.precipMm || 0, label = w.label || '', T = w.tempC != null ? w.tempC : 15, hum = (w.humidity != null ? w.humidity : 60) / 100;
      const wind = w.windKmh != null ? w.windKmh : 12, g = (st.ktc || 'C')[0], dry = (st.ktc || '')[1] === 'W' || (g === 'B' && hum < 0.45);
      const solar = (((st.ms / 3600e3 + st.lon / 15) % 24) + 24) % 24;          // local solar time
      const r = rng(Math.floor(st.ms / (3 * 3600e3)) * 131 + Math.round(st.lat * 10) * 7 + Math.round(st.lon * 10) * 3), R = () => r();
      const convective = sunAlt > 12 && solar > 9.5 && solar < 19.5 && T > 6 && !dry;   // the ground warmed by the Sun: rising thermals
      const heat = Math.max(0, Math.min(1, (T - 12) / 18)) * Math.max(0.3, hum);
      const out = [], add = (id, amt) => { if (amt > 0.02) out.push({ id, amt: Math.min(1, amt) }); };
      const high = () => {   // the high clouds of a fair sky, ahead of a front, or the leftovers of storms
        const q = R();
        if (q < 0.3) add(R() < 0.6 ? 'ci' : 'ci_unc', 0.4 + R() * 0.6);
        else if (q < 0.42) add('cc', 0.4 + R() * 0.4);
        else if (q < 0.55) { add('cs', 1); if (R() < 0.5) add('ci', 0.4); }
      };
      if (/fog|mist/i.test(label)) { add('st', 1); return out; }
      if (/thunder/i.test(label)) { add('cb', 0.5 + R() * 0.5); add('cu_con', 0.5); add('st_fra', 0.5); add('cbbase', 1); return out; }
      if (mm > 0 || /snow/i.test(label)) {
        if (convective && heat > 0.35 && mm < 6 && R() < 0.65) { add('cu_con', 0.9); add('cb', 0.25); add('sc', 0.6); add('st_fra', 0.3); }   // showers
        else if (mm < 0.8 && hum > 0.9 && T > 0) { add('st', 1); }                                                                     // drizzle
        else { add('ns', 1); add('st_fra', 0.3 + Math.min(0.6, mm / 8)); }
        return out;
      }
      if (cover > 0.82) {
        if (hum > 0.88 && (sunAlt < 5 || solar < 11)) add('st', 1);
        else if (hum > 0.68 || R() < 0.55) add('sc', 1);
        else { add('as', 1); if (R() < 0.5) add('sc', 0.35); }
        return out;
      }
      const windy = wind > 28 && ((+st.alt || 0) > 700 || g === 'H' || R() < 0.15);
      if (cover >= 0.25) {
        if (convective) { add('cu_med', cover * 1.25); if (heat > 0.5 && hum > 0.55) add('cu_con', 0.35 * heat); }
        else if (hum > 0.62) add('sc', cover * 1.1);
        else add('ac', cover * 1.2);
        if (windy) add('ac_len', 0.6 + R() * 0.4);
        if (R() < 0.5) high();
        return out;
      }
      if (convective && cover > 0.04) add('cu_hum', cover * 3.2);
      else if (cover > 0.1 && !dry && R() < 0.4) add('ac', cover * 2);
      if (windy && R() < 0.5) add('ac_len', 0.5 + R() * 0.5);
      if (cover > 0.03 || R() < 0.5) high();
      return out;
    }
    function heightOf(id, sp, r) {   // m above the ground
      const lcl = Math.max(350, Math.min(3200, 25 * (100 - wx.hum * 100)));   // where rising air reaches its dew point
      if (sp.base === 'lcl') return lcl;
      const trop = (16 - 6.5 * Math.min(1, Math.abs(st.lat) / 70)) / 12;     // the high clouds are lower towards the poles
      let h = sp.base[0] + (sp.base[1] - sp.base[0]) * r;
      if (sp.level === 'high') h *= Math.min(1.25, trop);
      if (sp.msl) h = Math.max(sp.level === 'high' ? 2500 : 800, h - (+st.alt || 0));
      return h;
    }

    let layoutKey = '', offX = 0, offZ = 0;
    /* the clouds come and go gradually: each species' amount eases towards what the weather says (over a second or
       two as you watch, or over about half an hour of the sky's own time when the clock runs fast) */
    /* Each change of a species' amount is a transition that takes 10–30 minutes (a random length each time) of the
       sky's own time: so it goes as fast as the clock runs, and stands still when the clock is paused. A change made
       by hand (the weather or the cloud type picked) fades in a second and a half of real time instead; a new place
       or a jump in time shows its clouds at once. */
    const shown = {}, trans = {}, layerFade = {}; let shownKey = '', snapClouds = true, byHand = false, realT = 0;
    let trRnd = rng(97);
    function easeClouds(dt) {
      realT += dt;
      const target = {}; cloudSky.forEach(c => { target[c.id] = c.amt; });
      new Set([...Object.keys(target), ...Object.keys(shown), ...Object.keys(trans)]).forEach(id => {
        const to = target[id] || 0, now = shown[id] || 0;
        if (snapClouds) { delete trans[id]; if (to) shown[id] = to; else delete shown[id]; return; }
        let tr = trans[id];
        if ((!tr && Math.abs(to - now) > 0.002) || (tr && Math.abs(tr.to - to) > 0.002)) {   // a new target: start a transition from where it is now
          tr = trans[id] = byHand ? { from: now, to, real: true, t0: realT, dur: 1.5 } : { from: now, to, real: false, t0: st.ms, dur: (10 + 20 * trRnd()) * 60e3 };
        }
        if (!tr) return;
        const p = Math.max(0, Math.min(1, ((tr.real ? realT : st.ms) - tr.t0) / tr.dur)), e = p * p * (3 - 2 * p);
        const v = tr.from + (tr.to - tr.from) * e;
        if (p >= 1) { delete trans[id]; if (tr.to) shown[id] = tr.to; else delete shown[id]; } else if (v > 0) shown[id] = v; else delete shown[id];
      });
      snapClouds = false; byHand = false;
      shownKey = Object.keys(shown).sort().map(id => id + ':' + Math.round(shown[id] * 400)).join();
    }
    const tmpO = new THREE.Object3D();
    function layoutClouds(camPos, force) {
      const ox = Math.round(offX), oz = Math.round(offZ), cx = camPos ? Math.round(camPos.x / 50) : 0, cz = camPos ? Math.round(camPos.z / 50) : 0;
      const key = shownKey + '|' + Object.keys(heightsOf).map(k => Math.round(heightsOf[k] / 10)).join() + '|' + ox + ',' + oz + '|' + cx + ',' + cz;
      if (!force && key === layoutKey) return;
      layoutKey = key;
      const P0 = camPos ? camPos.x : 0, Q0 = camPos ? camPos.z : 0;
      const amt = shown;   // (the amounts as they are shown: easing towards the weather's)
      const wl = Math.hypot(wx.wind[0], wx.wind[1]) || 1, wAng = Math.atan2(-wx.wind[1] / wl, wx.wind[0] / wl);   // the wind's way, as a turn about y
      Object.entries(pools).forEach(([id, pool]) => {
        const sp = SPECIES[id], a = amt[id] || 0, counts = pool.meshes.map(() => 0);
        if (a > 0) {
          const H = heightsOf[id], cr = sp.cr || CR, fx = sp.pat === 'rows' || sp.pat === 'streaks';
          const ca = Math.cos(wAng), sa = Math.sin(wAng);
          for (const sd of pool.seeds) {
            let gate = a;
            if (sp.pat === 'rows' && id !== 'sc') gate *= 0.6 + 0.9 * (0.5 + 0.5 * Math.sin(sd.x * 3.3 + 1.1) * Math.sin(sd.z * 2.7 + 0.4));   // in patches
            if (sd.on >= gate) continue;
            const grow = Math.min(1, (gate - sd.on) / 0.12), gs = grow * grow * (3 - 2 * grow);   // a cloud near the edge of the amount is still forming (or dissolving): smaller
            let x = sd.x, z = sd.z;
            if (fx) { const x2 = x * ca - z * sa, z2 = x * sa + z * ca; x = x2; z = z2; }   // the rows and streaks lie along the wind
            x = x * cr + offX * (sp.level === 'high' ? 1.6 : 1); z = z * cr + offZ * (sp.level === 'high' ? 1.6 : 1);   // (the wind is stronger up high)
            x = ((x % (2 * cr)) + 3 * cr) % (2 * cr) - cr; z = ((z % (2 * cr)) + 3 * cr) % (2 * cr) - cr;
            const W = (sp.w[0] + (sp.w[1] - sp.w[0]) * (sd.s - 0.6) / 0.8);
            let sy = W * (sp.tall || 1) * (0.8 + sd.h * 0.4), sz = W * (0.55 + 0.3 * sd.h), rotY = sd.a;
            if (id === 'cb') { const top = (16 - 6 * Math.min(1, Math.abs(st.lat) / 70)) * 1000 - (+st.alt || 0); sy = Math.max(4000, top - H) / 1.9; sz = W; rotY = wAng; }   // up to the tropopause, the anvil downwind
            if (sp.geo === 'ribbon' || sp.geo === 'hook') { sy = W; sz = W; rotY = wAng + (sd.a - Math.PI) * 0.12; }
            if (sp.geo === 'lens') { sy = W * 2.2; sz = W; rotY = wAng + Math.PI / 2; }
            if (fx && sp.geo !== 'ribbon' && sp.geo !== 'hook') rotY = wAng + (sd.a - Math.PI) * 0.25;
            if (sp.geo === 'tower') sz = W * (0.8 + 0.2 * sd.h);
            if (sp.geo === 'acpatch' || sp.geo === 'ccpatch') { sy = W; sz = W * (0.7 + 0.5 * sd.h); rotY = wAng + Math.PI / 2 + (sd.a - Math.PI) * 0.15; }   // rows across the wind
            tmpO.position.set(P0 + x, H + (sd.h - 0.5) * (sp.level === 'low' ? 120 : 300), Q0 + z);
            tmpO.rotation.set(0, rotY, 0); tmpO.scale.set(W * gs, sy * gs, sz * gs); tmpO.updateMatrix();
            const m = pool.meshes[sd.v]; if (counts[sd.v] < m.instanceMatrix.count) m.setMatrixAt(counts[sd.v]++, tmpO.matrix);
          }
        }
        pool.meshes.forEach((m, v) => { m.count = counts[v]; m.instanceMatrix.needsUpdate = true; });
      });
      // the layers: one big disc each, round the camera (a stratocumulus that covers the sky gets one too, to close its gaps)
      Object.entries(layers).forEach(([k, m]) => {
        const fade = k === 'scdeck' ? Math.max(0, Math.min(1, ((amt.sc || 0) - 0.82) / 0.12)) : Math.min(1, (amt[k] || 0) / 0.35);   // a deck thickens and thins out
        layerFade[k] = fade; m.visible = fade > 0.004; if (!m.visible) return;
        const H = k === 'scdeck' ? heightsOf.sc + 250 : k === 'cbbase' ? heightsOf.cb + 150 : heightsOf[k];
        const R = (LAYER[k].fog < 1 ? CRH : CR) * 1.25;
        m.position.set(P0, H, Q0); m.scale.set(R, 1, R);
      });
    }
    /* the light on a cloud h km up: the Sun's, through the air above it (none once the Sun has set for it) */
    function lightUp(hKm, L, haze, exposure, amb) {
      const t = transmittance(L, hKm, haze * Math.exp(-hKm / 1.2));
      const k = 0.06 * exposure * Math.max(0, Math.min(1, (L[1] + 0.08) / 0.1));
      const c = t.map((v, i) => v * SUN_I * k + amb[i] * exposure * 0.45), y = (c[0] + c[1] + c[2]) / 3;
      return c.map(v => aces((v * 0.8 + y * 0.2) * 0.8));   // (a little less saturated than the light itself: the cloud scatters some sky into it too)
    }
    let litCache = null;
    function paintClouds() {   // their colour: white, grey, or the dark grey of rain and storms; high clouds by the light up there
      const w = wx, c = new THREE.Color(1, 1, 1);
      if (w.cover > 0.82 && !w.rain && !w.snow) c.setRGB(0.9, 0.91, 0.93);
      c.multiplyScalar(1 - 0.55 * w.dark);
      cloudMat.color.copy(c);
      // light that goes through them and bounces about inside: the shaded sides aren't black
      const e = hemiLight.color.clone().multiplyScalar(0.4 * hemiLight.intensity * (1 - 0.5 * w.dark));
      cloudMat.emissive.copy(e);
      darkMat.color.copy(c).multiplyScalar(0.62); darkMat.emissive.copy(e).multiplyScalar(0.5);
      // the underside of a layer: grey, as bright as the light that gets through (the sky's light, dimmed)
      const sk = hemiLight.color, gy = (sk.r + sk.g + sk.b) / 3;
      const under = new THREE.Color(gy, gy, gy).lerp(sk, 0.25).multiplyScalar(Math.min(1, 0.25 + 0.42 * hemiLight.intensity) * (1 - 0.5 * w.dark));
      layers.st.material.color.copy(under).multiplyScalar(1.05); layers.st.userData.op = 1;
      layers.scdeck.material.color.copy(under);
      layers.ns.material.color.copy(under).multiplyScalar(0.62);
      layers.cbbase.material.color.copy(under).multiplyScalar(0.45);
      if (!litCache) return;
      const { mid, high, cbTop, skyZ, dayK } = litCache;
      const veil = high.map((v, i) => Math.max(v, skyZ[i] * 1.18));   // a thin veil is never darker than the sky behind it (at night it shines faintly with the sky's own light)
      const set = (mat, l, diffuse) => { mat.color.setRGB(diffuse, diffuse, diffuse); mat.emissive.setRGB(l[0] * (1 - diffuse * 0.5), l[1] * (1 - diffuse * 0.5), l[2] * (1 - diffuse * 0.5)); };
      set(midMat, mid, 0.35); set(highMat, high, 0.25); set(cbMat, cbTop, 0.45);
      cbMat.color.multiplyScalar(1 - 0.3 * w.dark);
      ciMat.color.setRGB(veil[0], veil[1], veil[2]); ciMat.opacity = 0.85 * (0.35 + 0.65 * dayK);
      layers.as.material.color.setRGB(...mid.map((v, i) => v * 0.4 + under.toArray()[i] * 0.6)); layers.as.userData.op = LAYER.as.op;
      layers.cs.material.color.setRGB(veil[0], veil[1], veil[2]); layers.cs.userData.op = LAYER.cs.op * (0.4 + 0.6 * dayK);
    }
    const domeMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), domeMat);
    dome.frustumCulled = false; dome.renderOrder = -1000; dome.name = 'HouseSky';
    dome.onBeforeRender = (r, s, cam) => { dome.position.copy(cam.position); dome.updateMatrixWorld(); };

    /* the real stars, if house-sky-stars.js is loaded */
    let stars = null;
    const SU = { uCel: U.uCel, uAtmo: U.uAtmo, uAtmo2: U.uAtmo2, uAtmoF: U.uAtmoF, uMoon: U.uMoon, uFog: U.uFog, uHaze: U.uHaze, uTime: U.uTime, uAlt: U.uAlt, uDpr: { value: 1 }, uZoom: { value: 1 } };
    if (global.HouseSkyStars) {
      const cat = global.HouseSkyStars.decode(), sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(cat.cel, 3));   // (unused by the shader; three wants one)
      sg.setAttribute('aCel', new THREE.Float32BufferAttribute(cat.cel, 3));
      sg.setAttribute('aMag', new THREE.Float32BufferAttribute(cat.mag, 1));
      sg.setAttribute('aCol', new THREE.Float32BufferAttribute(cat.col, 3));
      stars = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: SU, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false }));
      stars.frustumCulled = false; stars.renderOrder = -500; stars.name = 'HouseSky stars';
      U.uCatalog.value = 1;
    }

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
    group.add(dome, clouds, rain, snowPts); if (stars) group.add(stars);
    if (opts.lights !== false) group.add(sunLight, sunLight.target, hemiLight);
    if (scene) scene.add(group);
    const fog = new THREE.FogExp2(0x9fb0c0, 0.00002);
    if (scene && opts.fog !== false) scene.fog = fog;

    const st = { lat: 0, lon: 0, alt: 0, climateAlt: null, ms: Date.now(), ktc: 'Cfbk', name: '', weather: null };
    const state = { sun: {}, moon: {}, weather: null, light: {} };
    let wx = look({}), windOff = [0, 0], evo = 0, lookKey = '', lastMs = null, flash = 0, nextFlash = 3, simT = 0;
    const galPole = vec(27.13, 192.86);   // the north galactic pole, as celestial (dec, RA)

    function celAt(F, ms) {   // the stars: local → Earth-centred → celestial (undo the Earth's turn)
      const g = gmstDeg(ms) * RAD, cg = Math.cos(g), sg = Math.sin(g);
      const rowsE = [F.e, F.u, F.s];   // local = M · earth;  earth = Mᵀ · local;  celestial = Rz(g) · earth
      const E = [0, 1, 2].map(i => [rowsE[0][i], rowsE[1][i], rowsE[2][i]]);   // Mᵀ rows (earth axes in local)
      const C = [[cg, -sg, 0], [sg, cg, 0], [0, 0, 1]];
      const R = [0, 1, 2].map(i => [0, 1, 2].map(j => C[i][0] * E[0][j] + C[i][1] * E[1][j] + C[i][2] * E[2][j]));
      U.uCel.value.set(R[0][0], R[0][1], R[0][2], R[1][0], R[1][1], R[1][2], R[2][0], R[2][1], R[2][2]);
    }
    function compute() {
      const F = frame(st.lat, st.lon), sun = horizon(F, sunAt(st.ms)), moonSub = moonAt(st.ms), moon = horizon(F, moonSub);
      const sv = vec(sunAt(st.ms).lat, sunAt(st.ms).lon), mv = vec(moonSub.lat, moonSub.lon);
      const elong = Math.acos(Math.max(-1, Math.min(1, dot(sv, mv)))), lit = (1 - Math.cos(elong)) / 2;
      // the weather now
      let w = st.weather;
      if (!w && global.WeatherSim) {
        w = global.WeatherSim.at({ cit: st.name || (st.lat.toFixed(2) + ',' + st.lon.toFixed(2)), lat: st.lat, lon: st.lon, ktc: st.ktc }, st.ms);
        w = atAltitude(w, (+st.alt || 0) - (st.climateAlt != null ? +st.climateAlt : (+st.alt || 0)));
      }
      w = w || { label: 'Partly cloudy', cloud: 35, precipMm: 0, windKmh: 12, windFrom: 'W', humidity: 60 };
      wx = look(w);
      // the cloud species for this weather (or the one asked for), and their heights
      const PICK_AMT = { cb: 0.6, cu_hum: 0.6, cu_med: 0.6, cu_con: 0.6, st_fra: 0.6, ac: 0.7, cc: 0.7, ci: 0.8, ci_unc: 0.8 };
      cloudSky = pick !== 'auto' && SPECIES[pick] ? [{ id: pick, amt: PICK_AMT[pick] || 1 }] : chooseClouds(w, sun.alt);
      heightsOf = {};
      { // a new draw of heights every 3 hours, blended from one to the next (so the clouds never jump up or down)
        const blk = st.ms / (3 * 3600e3), b0 = Math.floor(blk), f = blk - b0, fs = f * f * (3 - 2 * f), h0 = rng(b0 + 5), h1 = rng(b0 + 6);
        Object.keys(SPECIES).forEach(id => { const a = heightOf(id, SPECIES[id], h0()), b = heightOf(id, SPECIES[id], h1()); heightsOf[id] = a + (b - a) * fs; });
        heightsOf.cbbase = heightsOf.cb; }
      skyKey = cloudSky.map(c => c.id + ':' + Math.round(c.amt * 100) + ':' + Math.round(heightsOf[c.id])).join();
      // the clouds drift with the wind: add up how far they have gone since last time (a jump in time: start again)
      if (lastMs != null && Math.abs(st.ms - lastMs) < 6 * 3600e3) { const h = (st.ms - lastMs) / 3600e3; windOff[0] = (windOff[0] - wx.wind[0] * h) % 2000; windOff[1] = (windOff[1] - wx.wind[1] * h) % 2000; evo = (evo + h * 0.25) % 500; }
      // a jump in time, a new place or new weather: draw all the clouds again at once (small steps go a band at a time)
      const lk = JSON.stringify(wx) + skyKey + st.lat + ',' + st.lon + ',' + st.alt;
      if (lastMs == null || Math.abs(st.ms - lastMs) > 20 * 60e3 || lk !== lookKey) layoutKey = '';
      lookKey = lk; lastMs = st.ms;

      ALT = Math.max(0, Math.min(9, (+st.alt || 0) / 1000)); U.uAlt.value = ALT;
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
      // at night the horizon (and so the haze) glows faintly with the Moon's scattered light and the airglow, as the dome shows it
      if (night > 0) {
        const hm = moon.alt > -3 ? [0, 120, 240].map(a => skyRadiance([Math.sin(a * RAD), 0.05, -Math.cos(a * RAD)], moon.d, haze)) : null;
        [0, 1, 2].forEach(k => { hz[k] += night * ((hm ? (hm[0][k] + hm[1][k] + hm[2][k]) / 3 * 2.2e-5 * lit * 60 : 0) + [0.00004, 0.00006, 0.00012][k] * 0.65); });
      }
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
      U.uFog.value = wx.fog;
      offX = -windOff[0] * 1000; offZ = -windOff[1] * 1000;   // (km → m: the clouds go the way the wind blows)
      celAt(F, st.ms); U.uGal.value.set(galPole[0], galPole[1], galPole[2]);

      // the fog: the colour of the horizon, as thick as the weather says
      const fc = hz.map((v, k) => {
        const c2 = wx.cover * wx.cover, clouded = (v * (1 - c2) + amb[k] * 0.55 * c2) * (1 - 0.6 * wx.dark);   // under a full cover, the horizon is the clouds' grey
        return aces(clouded * exposure);
      });
      const fogMix = Math.min(1, wx.fog * 0.6 + wx.cover * wx.cover * 0.8);   // under cloud or in fog, the haze is grey
      const grey = (fc[0] + fc[1] + fc[2]) / 3;
      const fcol = fc.map(v => v * (1 - fogMix) + grey * fogMix);
      U.uFogCol.value.set(fcol[0], fcol[1], fcol[2]);   // (as the screen shows it, before sRGB)
      const vis = wx.fog >= 1 ? 0.25 : 25 / (wx.haze * 0.5 * Math.exp(-ALT / 2) + wx.fog * 12 + wx.rain * 6 + wx.snow * 10 + 0.4);   // km
      fog.color.setRGB(fcol[0], fcol[1], fcol[2], THREE.LinearSRGBColorSpace);
      fog.density = 3.0 / (vis * 1000);   // what you can see: about 3 'e-folds' at the visibility distance

      // the light: the Sun (or the Moon) and the sky
      const day = Math.max(0, Math.min(1, (sun.alt + 2) / 10)), cover = wx.cover;
      const direct = day * (1 - 0.85 * Math.pow(cover, 1.5)) * (1 - 0.6 * wx.fog);
      const sunC = new THREE.Color().setRGB(tS[0], tS[1], tS[2]); const mx = Math.max(sunC.r, sunC.g, sunC.b, 1e-4); sunC.multiplyScalar(1 / mx);
      sunC.lerp(new THREE.Color(1, 1, 1), 0.85 * Math.min(1, Math.max(0, (sun.alt - 1) / 14)));   // (the eye sees daylight as white: only a low Sun looks gold)
      if (sun.alt > -4) {
        sunLight.color.copy(sunC); sunLight.intensity = 2.6 * direct * Math.min(1, mx * 1.6);
        sunLight.position.set(L[0], Math.max(0.02, L[1]), L[2]).multiplyScalar(100);
      } else {   // moonlight: dim, blue-white
        sunLight.color.setRGB(0.75, 0.82, 1); sunLight.intensity = 0.35 * moonUp * (1 - 0.8 * cover);
        sunLight.position.set(moon.d[0], Math.max(0.02, moon.d[1]), moon.d[2]).multiplyScalar(100);
      }
      const skyC = new THREE.Color().setRGB(...amb.map(v => aces(v * exposure * 0.9)), THREE.LinearSRGBColorSpace);
      hemiLight.color.copy(skyC); hemiLight.groundColor.copy(skyC).multiplyScalar(0.45).lerp(new THREE.Color(0x5a5448), 0.15);
      hemiLight.intensity = 0.3 + 1.7 * Math.min(1, Math.max(0, (sun.alt + 6) / 14)) * (1 - 0.25 * cover) + 0.35 * night * moonUp;

      // rain and snow
      const wind = [wx.wind[0] / 3.6, wx.wind[1] / 3.6];    // m/s
      if (wx.rain > 0) { PU.uVel.value.set(wind[0], -9, wind[1]); PU.uLen.value = 0.55; PU.uSnow.value = 0; PU.uCount.value = wx.rain; PU.uAlpha.value = 0.28 + 0.2 * wx.rain; }
      else if (wx.snow > 0) { PU.uVel.value.set(wind[0] * 0.5, -1.1, wind[1] * 0.5); PU.uLen.value = 0; PU.uSnow.value = 1; PU.uCount.value = wx.snow; PU.uAlpha.value = 0.85; }
      else PU.uCount.value = 0;   // (dry: none — the blend between keyframes goes by this, so it must come back to 0)
      rain.visible = wx.rain > 0; snowPts.visible = wx.snow > 0;
      const pc = new THREE.Color().setRGB(...amb.map(v => 0.35 + 0.65 * aces(v * exposure)), THREE.LinearSRGBColorSpace);
      PU.uCol.value.set(pc.r, pc.g, pc.b);

      // the light on the middle and high clouds (and a thunderhead's top), and the halo of a cirrostratus veil
      litCache = { mid: lightUp((heightsOf.ac + (+st.alt || 0)) / 1000, L, haze, exposure, amb), high: lightUp((heightsOf.ci + (+st.alt || 0)) / 1000, L, haze, exposure, amb), cbTop: lightUp(8, L, haze, exposure, amb),
        skyZ: (() => {   // the zenith as the dome draws it: the Sun's light, the twilight, the Moon's light (at night) and the airglow
          const zm = night > 0 && moon.alt > -3 ? skyRadiance([0, 1, 0], moon.d, haze).map(v => v * 2.2e-5 * lit * 60 * night) : [0, 0, 0];
          return z.map((v, i) => aces((v + zm[i] + [0.00004, 0.00006, 0.00012][i]) * exposure));
        })(), dayK: Math.max(0, Math.min(1, (sun.alt + 8) / 10)) };   // (the sky overhead as it looks, and how light it is)
      U.uHalo.value = cloudSky.some(c => SPECIES[c.id] && SPECIES[c.id].halo) && sun.alt > -1 ? 1 : 0;

      const toV = d => new THREE.Vector3(d[0], d[1], d[2]);
      Object.assign(state, {
        sun: { dir: toV(sun.d), alt: sun.alt, az: sun.az },
        moon: { dir: toV(moon.d), alt: moon.alt, az: moon.az, lit, phase: phaseName(lit, sv, mv, st.ms) },
        weather: w, look: wx, light: { day, night }, exposure,
        alt: +st.alt || 0, pressure: pressureAt(+st.alt || 0),
        clouds: cloudSky.filter(c => SPECIES[c.id]).map(c => ({ id: c.id, name: SPECIES[c.id].name, level: SPECIES[c.id].level, amount: c.amt, height: Math.round(heightsOf[c.id] + (+st.alt || 0)) }))
      });
      baseLight.sun = sunLight.intensity; baseLight.hemi = hemiLight.intensity;
      paintClouds();
    }
    const baseLight = { sun: 0, hemi: 0 };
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
      if ((o.lat != null && o.lat !== st.lat) || (o.lon != null && o.lon !== st.lon) || (o.ms != null && Math.abs(o.ms - st.ms) > 60e3)) snapClouds = true;   // (a new place or a jump in time: its clouds are just there)
      else if (('weather' in o && JSON.stringify(o.weather) !== JSON.stringify(st.weather)) || (o.clouds != null && o.clouds !== pick) || (o.alt != null && o.alt !== st.alt)) byHand = true;   // (picked by hand: a quick fade)
      ['lat', 'lon', 'alt', 'climateAlt', 'ms', 'ktc', 'name'].forEach(k => { if (o[k] != null) st[k] = o[k]; });
      if ('weather' in o) st.weather = o.weather;
      if (o.clouds != null) pick = o.clouds;
      compute(); keyA = keyB = null; U.uAtmo.value = U.uAtmo2.value = atmoRT.texture; U.uAtmoF.value = 0; atmoKey = '';
      return state;
    }

    /* ── the clock running: keyframes a step apart, everything in between interpolated every frame ──
       sky.advance(ms, stepMs) each frame (before update) moves the sky to ms. The whole sky (the weather, the light,
       the atmosphere's texture) is worked out only at keyframes stepMs apart, a little ahead of time; in between,
       the light, the colours, the fog, the rain and the clouds' drift are blended between the two keyframes, the
       atmosphere's two textures crossfaded, and the Sun, the Moon and the stars put exactly where they are. So the
       frame rate holds however fast the time goes, and nothing jumps. */
    const off = { get x() { return offX; }, set x(v) { offX = v; }, get z() { return offZ; }, set z(v) { offZ = v; } };
    let CH = null; const channels = () => CH || (CH = [   // [object, key, how]: 'log' blends a ratio (exposure, fog density); 'wrap' doesn't blend across a wrap; 'step' takes the next keyframe's
      [U.uSunCol, 'value'], [U.uAmb, 'value'], [U.uFogCol, 'value'], [U.uMoonT, 'value'], [U.uTwi, 'value'],
      [U.uExposure, 'value', 'log'], [U.uHaze, 'value'], [U.uMoonLit, 'value'], [U.uNight, 'value'], [U.uFog, 'value'], [U.uHalo, 'value'],
      [fog, 'color'], [fog, 'density', 'log'], [sunLight, 'color'], [sunLight, 'intensity'],
      [hemiLight, 'color'], [hemiLight, 'groundColor'], [hemiLight, 'intensity'],
      [PU.uVel, 'value'], [PU.uLen, 'value'], [PU.uSnow, 'value', 'step'], [PU.uCount, 'value'], [PU.uAlpha, 'value'], [PU.uCol, 'value'],
      ...[cloudMat, darkMat, midMat, highMat, cbMat].flatMap(m => [[m, 'color'], [m, 'emissive']]), [ciMat, 'color'], [ciMat, 'opacity'],
      ...Object.values(layers).flatMap(m => [[m.material, 'color'], [m.userData, 'op']]),
      [baseLight, 'sun'], [baseLight, 'hemi'], [off, 'x', 'wrap'], [off, 'z', 'wrap']
    ]);   // (made on first use: the cloud layers exist by then)
    const snap = () => channels().map(([o, k]) => typeof o[k] === 'number' ? o[k] : o[k].toArray());
    let keyA = null, keyB = null, keyF = 0, tmpArr = [];
    function blend(A, B, f) {
      channels().forEach(([o, k, how], i) => {
        const a = A[i], b = B[i];
        const mix = (x, y) => how === 'step' ? y : how === 'log' && x > 0 && y > 0 ? x * Math.pow(y / x, f) : how === 'wrap' && Math.abs(y - x) > 1e5 ? y : x + (y - x) * f;
        if (typeof a === 'number') o[k] = mix(a, b);
        else { tmpArr.length = a.length; for (let j = 0; j < a.length; j++) tmpArr[j] = mix(a[j], b[j]); o[k].fromArray(tmpArr); }
      });
      rain.visible = PU.uCount.value > 0.002 && PU.uSnow.value < 0.5; snowPts.visible = PU.uCount.value > 0.002 && PU.uSnow.value >= 0.5;
    }
    function key(ms, rt) { st.ms = ms; compute(); refresh(rt); return { ms, snap: snap(), rt }; }
    function advance(ms, stepMs) {
      stepMs = Math.max(1000, stepMs || 600e3);
      if (!keyA || ms < keyA.ms || ms > keyB.ms + 2 * stepMs) {   // starting, or a jump: start from here
        keyA = key(ms, atmoRT); keyB = key(ms + stepMs, atmoRT2);
      } else if (ms >= keyB.ms) {   // on to the next pair: the old next is the new last, the next is worked out ahead
        keyA = keyB; keyB = key(Math.max(keyA.ms + stepMs, ms + stepMs * 0.5), keyA.rt === atmoRT ? atmoRT2 : atmoRT);
      }
      keyF = Math.max(0, Math.min(1, (ms - keyA.ms) / (keyB.ms - keyA.ms)));
      U.uAtmo.value = keyA.rt.texture; U.uAtmo2.value = keyB.rt.texture; U.uAtmoF.value = keyF;
      blend(keyA.snap, keyB.snap, keyF);
      // the Sun, the Moon and the stars: exactly where they are now (cheap)
      const F = frame(st.lat, st.lon), sun = horizon(F, sunAt(ms)), moon = horizon(F, moonAt(ms));
      U.uSun.value.set(sun.d[0], sun.d[1], sun.d[2]); U.uMoon.value.set(moon.d[0], moon.d[1], moon.d[2]); celAt(F, ms);
      const Ld = sun.alt > -4 ? sun.d : moon.d; sunLight.position.set(Ld[0], Math.max(0.02, Ld[1]), Ld[2]).multiplyScalar(100);
      state.sun.dir.set(sun.d[0], sun.d[1], sun.d[2]); state.sun.alt = sun.alt; state.sun.az = sun.az;
      state.moon.dir.set(moon.d[0], moon.d[1], moon.d[2]); state.moon.alt = moon.alt; state.moon.az = moon.az;
      state.ms = ms; st.ms = ms;   // (the next keyframe is worked out from its own time: this is the time shown)
      return state;
    }
    function update(camera, dt) {
      dt = Math.min(0.1, dt || 0.016); simT += dt;
      U.uTime.value = simT; PU.uTime.value = simT;
      if (camera) { PU.uCam.value.copy(camera.position); if (camera.fov) { U.uPx.value = camera.fov * RAD / Math.max(1, renderer.domElement.height); SU.uZoom.value = Math.min(2, Math.sqrt(Math.max(1, 60 / camera.fov))); } }
      SU.uDpr.value = renderer.getPixelRatio();
      if (!keyA) refresh(); easeClouds(dt); layoutClouds(camera && camera.position);
      Object.entries(layers).forEach(([k, m]) => { m.material.opacity = m.userData.op * (layerFade[k] || 0); });
      // lightning, in a thunderstorm
      if (wx.storm) { nextFlash -= dt; if (nextFlash <= 0) { flash = 1; nextFlash = 2 + Math.random() * 9; } }
      if (flash > 0) {
        const f = flash > 0.8 ? 1 : flash > 0.6 ? 0.2 : flash > 0.45 ? 0.8 : flash * 0.5;   // a double flicker
        hemiLight.intensity = baseLight.hemi + f * 2.5; cloudMat.emissive.setRGB(0.55, 0.58, 0.75).multiplyScalar(f * 0.8);
        flash -= dt * 2.2; if (flash <= 0) { hemiLight.intensity = baseLight.hemi; paintClouds(); }
      }
    }
    function quality(name) { const d = DETAIL[name] || DETAIL.medium; if (d !== detail) { detail = d; buildClouds(); CH = null; keyA = keyB = null; layoutClouds(null, true); } }
    function dispose() {
      if (scene) { scene.remove(group); if (scene.fog === fog) scene.fog = null; }
      dome.geometry.dispose(); domeMat.dispose(); pg.dispose(); pmat.dispose();
      atmoRT.dispose(); atmoRT2.dispose(); quadGeo.dispose(); atmoMat.dispose();
      Object.values(pools).forEach(p => p.meshes.forEach(m => m.geometry.dispose()));
      Object.values(layers).forEach(m => { m.geometry.dispose(); m.material.dispose(); });
      [cloudMat, darkMat, midMat, highMat, ciMat, cbMat].forEach(m => m.dispose());
      if (stars) { stars.geometry.dispose(); stars.material.dispose(); }
    }
    buildClouds();
    compute();
    easeClouds(0); layoutClouds(null, true);
    return { set, advance, update, quality, cloudAmounts: () => Object.assign({}, shown), flash: () => { flash = 1; }, dispose, stars, state, group, dome, sunLight, hemiLight, fog, uniforms: U };
  }

  const CLOUDS = [
    { id: 'cu_hum', name: 'Cumulus humilis', level: 'low' },
    { id: 'cu_med', name: 'Cumulus mediocris', level: 'low' },
    { id: 'cu_con', name: 'Cumulus congestus', level: 'low' },
    { id: 'cb', name: 'Cumulonimbus capillatus incus', level: 'low' },
    { id: 'sc', name: 'Stratocumulus stratiformis', level: 'low' },
    { id: 'st_fra', name: 'Stratus fractus', level: 'low' },
    { id: 'st', name: 'Stratus nebulosus', level: 'low' },
    { id: 'ns', name: 'Nimbostratus', level: 'low' },
    { id: 'ac', name: 'Altocumulus stratiformis', level: 'mid' },
    { id: 'ac_len', name: 'Altocumulus lenticularis', level: 'mid' },
    { id: 'as', name: 'Altostratus', level: 'mid' },
    { id: 'cc', name: 'Cirrocumulus stratiformis', level: 'high' },
    { id: 'ci', name: 'Cirrus fibratus', level: 'high' },
    { id: 'ci_unc', name: 'Cirrus uncinus', level: 'high' },
    { id: 'cs', name: 'Cirrostratus nebulosus', level: 'high' }
  ];
  global.HouseSky = { CLOUDS, create, sunAt, moonAt, gmstDeg, horizon: (lat, lon, ms) => {
    const F = frame(lat, lon); return { sun: horizon(F, sunAt(ms)), moon: horizon(F, moonAt(ms)) };
  }, look, atAltitude, pressureAt };
})(typeof window !== 'undefined' ? window : globalThis);
