/* ══════════════════════════════════════════════════════════════════════════
   house-parkour-sky.js — the sky of any place on Earth over the parkour course.

   Puts house-sky-three.js (the sky, the weather, the Sun, the Moon and the stars) and
   house-sky-stages.js (the land of each climate) round the course while it is played.
   Load it after both of them (and house-sky-stars.js, for the real stars, and
   time-weather-kit.js, for each place's own weather: without it the weather is
   partly cloudy unless one is picked).

     HouseParkourSky.place          where and when: { on, lat, lon, alt, city, custom, date, weather, scenery, detail }, kept in this browser
       .ms(h)                       the moment (UTC) when the clock there says h (0–24) on that date
       .light(h)                    { dark, dusk } 0–1: how dark that makes the house, from where the Sun really is
       .nextDay()                   the clock has gone past midnight
       .set({ … })                  change any of them;  .on2(fn): fn() after each change
     HouseParkourSky.panel(el)      the selectors (city, latitude, longitude, altitude, date, weather, scenery) in el
     HouseParkourSky.create(THREE, renderer)  → what the game draws with: { frame, before, after, sun, dispose }

   The picture is drawn in turns, so that things 20 km off and things 3 mm apart can be in it together:
   the sky, by itself; the land, with the course's own camera; the course; and last the rain and the snow.
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const STORE = 'parkour-sky', clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const ready = () => !!(global.HouseSky && global.HouseSkyStages);
  /* a few cities, until world-cities.json has come (or when it can't) */
  let CITIES = [['Caracas', 'Venezuela', 10.48, -66.9, 900, 'Awbb', -4], ['London', 'United Kingdom', 51.51, -0.13, 11, 'Dobk', 0], ['New York City', 'United States', 40.71, -74.01, 10, 'Doak', -5], ['Tokyo', 'Japan', 35.68, 139.69, 40, 'Cfak', 9],
    ['Cairo', 'Egypt', 30.04, 31.24, 23, 'BWhl', 2], ['Moscow', 'Russia', 55.76, 37.62, 156, 'Dcbo', 3], ['Sydney', 'Australia', -33.87, 151.21, 39, 'Cfal', 10], ['Singapore', 'Singapore', 1.35, 103.82, 15, 'Arha', 8], ['Reykjavík', 'Iceland', 64.15, -21.94, 15, 'Eolk', 0],
    ['Seattle', 'United States', 47.61, -122.33, 53, 'Dobk', -8], ['Mumbai', 'India', 19.08, 72.88, 14, 'Awha', 5.5], ['Lima', 'Peru', -12.05, -77.04, 154, 'BWal', -5], ['Nuuk', 'Greenland', 64.18, -51.72, 20, 'ETfo', -2], ['Miami', 'United States', 25.76, -80.19, 2, 'Amhb', -5]]
    .map(([cit, cou, lat, lon, alt, ktc, tz]) => ({ cit, cou, lat, lon, alt, ktc, tz }));
  const FIXED = {
    clear: { icon: '☀️', label: 'Sunny', cloud: 5, precipMm: 0, windKmh: 8, windFrom: 'NE', humidity: 45 }, partly: { icon: '⛅', label: 'Partly cloudy', cloud: 45, precipMm: 0, windKmh: 14, windFrom: 'W', humidity: 55 },
    cloudy: { icon: '☁️', label: 'Cloudy', cloud: 95, precipMm: 0, windKmh: 16, windFrom: 'W', humidity: 75 }, light: { icon: '🌦️', label: 'Light rain', cloud: 90, precipMm: 1.2, windKmh: 14, windFrom: 'SW', humidity: 90 },
    rain: { icon: '🌧️', label: 'Heavy rain', cloud: 100, precipMm: 12, windKmh: 26, windFrom: 'SW', humidity: 97 }, storm: { icon: '⛈️', label: 'Thunderstorm', cloud: 100, precipMm: 18, windKmh: 34, windFrom: 'W', humidity: 98 },
    fog: { icon: '🌫️', label: 'Fog', cloud: 100, precipMm: 0, windKmh: 3, windFrom: 'N', humidity: 99 }, snow: { icon: '🌨️', label: 'Snow', cloud: 100, precipMm: 2, windKmh: 12, windFrom: 'N', humidity: 92, tempC: -2 } };

  /* ── where and when ── */
  const pad = n => String(n).padStart(2, '0'), today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const heard = [], tell = () => heard.forEach(f => f()), cityAlt = c => (c && c.alt != null ? c.alt : 0);
  const S = { on: true, lat: CITIES[0].lat, lon: CITIES[0].lon, alt: CITIES[0].alt, city: CITIES[0], custom: false, date: today(), weather: 'auto', scenery: 'auto', detail: 'auto' };
  try { const v = JSON.parse(localStorage.getItem(STORE) || 'null'); if (v && isFinite(v.lat) && isFinite(v.lon)) { ['on', 'lat', 'lon', 'alt', 'custom', 'weather', 'scenery', 'detail'].forEach(k => { if (v[k] != null) S[k] = v[k]; }); if (v.city && v.city.ktc) S.city = v.city; } } catch (e) { /* private mode */ }
  if (S.weather !== 'auto' && !FIXED[S.weather]) S.weather = 'auto';
  const keep = () => { try { const { on, lat, lon, alt, custom, weather, scenery, detail, city } = S; localStorage.setItem(STORE, JSON.stringify({ on, lat, lon, alt, custom, weather, scenery, detail, city })); } catch (e) { /* private mode */ } };
  function nearest(lat, lon) { const R = Math.PI / 180; let best = CITIES[0], bd = 9; CITIES.forEach(c => { const d = Math.acos(clamp(Math.sin(lat * R) * Math.sin(c.lat * R) + Math.cos(lat * R) * Math.cos(c.lat * R) * Math.cos((lon - c.lon) * R), -1, 1)); if (d < bd) { bd = d; best = c; } }); return { city: best, km: bd * 6371 }; }
  const noon = () => { const [y, m, d] = S.date.split('-').map(Number); return Date.UTC(y, m - 1, d, 12); };
  /* hours ahead of UTC there: the city's own (with summer time, if time-weather-kit.js is here), or by the longitude */
  let offKey = '', offWas = 0;
  function offset() {
    const k = [S.custom, S.lon, S.city.cit, S.date].join(); if (k === offKey) return offWas; let v = null;
    if (!S.custom) { try { if (global.TimeZone && TimeZone.offsetOf && S.city.tz != null) v = TimeZone.offsetOf(S.city, noon()); } catch (e) { v = null; } if (v == null || !isFinite(v)) v = typeof S.city.tz === 'number' ? S.city.tz : null; }
    offKey = k; return offWas = v == null ? Math.round(S.lon / 15) : v;
  }
  const place = {
    gloom: 0,      // how much darker than its hour the weather makes it (0–0.3): for the course, by day
    get on() { return S.on && ready(); }, get lat() { return S.lat; }, get lon() { return S.lon; }, get alt() { return S.alt; }, get city() { return S.city; }, get custom() { return S.custom; }, get date() { return S.date; }, get weather() { return S.weather; }, get scenery() { return S.scenery; }, get detail() { return S.detail; },
    ms: h => noon() + (h - 12 - offset()) * 3600e3,
    light(h) { const alt = global.HouseSky.horizon(S.lat, S.lon, place.ms(h)).sun.alt; return { dark: 1 - smooth(-10, 3, alt), dusk: clamp(1 - Math.abs(alt - 0.5) / 7, 0, 1) }; },
    shift(days) { const d = new Date(noon() + days * 864e5); S.date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; heard.forEach(f => f('date')); },
    nextDay() { place.shift(1); },
    set(q) {
      if (q.city) { S.city = q.city; S.lat = q.city.lat; S.lon = q.city.lon; S.alt = cityAlt(q.city); S.custom = false; }
      if (q.lat != null || q.lon != null) {
        if (q.lat != null) S.lat = clamp(+q.lat, -90, 90); if (q.lon != null) S.lon = Math.round((((+q.lon + 540) % 360 + 360) % 360 - 180) * 1e4) / 1e4;
        const n = nearest(S.lat, S.lon), moved = n.city !== S.city; S.custom = n.km >= 1; S.city = n.city; if (moved && q.alt == null) S.alt = cityAlt(n.city);      // (the climate, and the height until one is typed, of the nearest city that is known)
      }
      if (q.alt != null) S.alt = Math.round(clamp(+q.alt, -430, 8848));
      ['on', 'date', 'weather', 'scenery', 'detail'].forEach(k => { if (q[k] != null) S[k] = q[k]; }); keep(); tell();
    },
    on2: f => { heard.push(f); }
  };
  const cityName = c => c.cit + ', ' + c.cou, whereName = () => S.custom ? `${Math.abs(S.lat).toFixed(2)}°${S.lat >= 0 ? 'N' : 'S'}, ${Math.abs(S.lon).toFixed(2)}°${S.lon >= 0 ? 'E' : 'W'}` : cityName(S.city);
  if (typeof fetch === 'function') fetch('world-cities.json').then(r => r.ok ? r.json() : null).then(L => {
    if (!Array.isArray(L) || !L.length) return; CITIES = L.filter(c => c && c.cit && isFinite(c.lat) && isFinite(c.lon)); const c = CITIES.find(x => x.cit === S.city.cit && x.cou === S.city.cou);
    if (S.custom) S.city = nearest(S.lat, S.lon).city; else if (c) S.city = c; tell();
  }).catch(() => { /* the few above */ });

  /* above the trees (lower towards the poles) the land gives way to tundra, and higher still to ice */
  function stageId() {
    if (S.scenery !== 'auto') return S.scenery; const tl = Math.max(300, 4000 - Math.max(0, Math.abs(S.lat) - 25) * 85), up = S.alt - cityAlt(S.city);
    return up > 300 && S.alt > tl + 1500 ? 'icecap' : up > 300 && S.alt > tl ? 'tundra' : global.HouseSkyStages.forClimate(S.city.ktc, S.alt);
  }

  /* ── the selectors ── */
  const CSS = `
  .psk{ display:grid; grid-template-columns:repeat(6, minmax(0, 1fr)); gap:8px; align-items:end; }
  .psk label{ display:flex; flex-direction:column; gap:3px; font-size:.8rem; font-weight:600; grid-column:span 3; min-width:0; }
  .psk label.w2{ grid-column:span 2; } .psk label.w6{ grid-column:span 6; } .psk label.w4{ grid-column:span 4; }
  .psk input:not([type=checkbox]), .psk select{ width:100%; box-sizing:border-box; font:inherit; font-size:.93rem; font-weight:400; padding:6px 7px; border-radius:8px; border:1px solid var(--color-border-secondary, #b8bec8); background:var(--color-background-primary, #fff); color:var(--color-text-primary, #111); }
  .psk .on{ flex-direction:row; align-items:center; gap:7px; font-size:.93rem; grid-column:span 6; } .psk .on input{ width:18px; height:18px; margin:0; }
  .psk button{ font:inherit; font-size:.88rem; padding:6px 8px; border-radius:8px; border:1px solid var(--color-border-secondary, #b8bec8); background:var(--color-background-primary, #fff); color:var(--color-text-primary, #111); cursor:pointer; grid-column:span 2; white-space:nowrap; }
  .psk-say{ grid-column:span 6; font-size:.85rem; line-height:1.45; margin:0; }
  .psk.off > :not(.on){ opacity:.45; pointer-events:none; }`;
  let says = '';
  function panel(el) {
    if (!document.getElementById('psk-css')) { const s = document.createElement('style'); s.id = 'psk-css'; s.textContent = CSS; document.head.appendChild(s); }
    if (!ready()) { el.innerHTML = '<p class="opt-note">The sky needs house-sky-three.js and house-sky-stages.js next to this page.</p>'; return; }
    const ST = global.HouseSkyStages.STAGES;
    el.innerHTML = `<div class="psk">
      <label class="on"><input type="checkbox" data-p="on"> The sky and the land of a real place</label>
      <label class="w4">📍 City<input type="text" data-p="city" list="pskCities" autocomplete="off" spellcheck="false"></label><button type="button" data-b="dice" title="A random city">🎲 Any city</button>
      <label class="w2">Latitude °<input type="number" data-p="lat" min="-90" max="90" step="0.5" inputmode="decimal"></label><label class="w2">Longitude °<input type="number" data-p="lon" min="-180" max="180" step="0.5" inputmode="decimal"></label><label class="w2">⛰️ Altitude, m<input type="number" data-p="alt" min="-430" max="8848" step="50" inputmode="numeric"></label>
      <label class="w4">📅 Date<input type="date" data-p="date"></label><button type="button" data-b="now" title="The date and the time there now">Now there</button>
      <label>⛅ Weather<select data-p="weather"><option value="auto">The place’s own</option>${Object.entries(FIXED).map(([k, w]) => `<option value="${k}">${w.icon} ${k === 'clear' ? 'Clear' : w.label}</option>`).join('')}</select></label>
      <label>🏞️ Land<select data-p="scenery"><option value="auto">From the climate</option>${Object.entries(ST).map(([k, v]) => `<option value="${k}">${v.emoji} ${v.name}</option>`).join('')}</select></label>
      <label class="w6">☁️ Clouds<select data-p="detail"><option value="auto">Automatic detail</option><option value="low">Fewer, simpler</option><option value="medium">Normal</option><option value="high">More, rounder</option></select></label>
      <p class="psk-say" role="status"></p><datalist id="pskCities"></datalist></div>`;
    const box = el.querySelector('.psk'), $ = k => el.querySelector(`[data-p="${k}"]`), say = el.querySelector('.psk-say'), list = el.querySelector('datalist'); let n = 0;
    const show = () => {
      const put = (k, v) => { const i = $(k); if (document.activeElement !== i && i.value !== String(v)) i.value = v; };
      $('on').checked = S.on; box.classList.toggle('off', !S.on); put('city', S.custom ? '' : cityName(S.city)); $('city').placeholder = S.custom ? 'Near ' + S.city.cit : 'Type a city'; put('lat', +S.lat.toFixed(2)); put('lon', +S.lon.toFixed(2)); put('alt', S.alt); put('date', S.date); put('weather', S.weather); put('scenery', S.scenery); put('detail', S.detail);
      if (n !== CITIES.length) { n = CITIES.length; const f = document.createDocumentFragment(); CITIES.forEach(c => { const q = document.createElement('option'); q.value = cityName(c); f.appendChild(q); }); list.replaceChildren(f); }
      say.textContent = S.on ? says || whereName() : 'Off: a plain sky and a green field.';
    };
    const fold = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(), number = i => i.value !== '' && isFinite(+i.value);
    const find = t => { const q = fold(t); return q ? CITIES.find(c => fold(cityName(c)) === q) || CITIES.find(c => fold(c.cit) === q) : null; };
    let wait = 0; const soon = f => { clearTimeout(wait); wait = setTimeout(f, 250); };      // (not at every key)
    el.addEventListener('input', e => { const k = e.target.dataset.p, i = e.target; if (k === 'city') { const c = find(i.value); if (c && i.value.includes(',')) place.set({ city: c }); } else if (/^(lat|lon|alt)$/.test(k) && number(i)) soon(() => { if (number(i)) place.set({ [k]: +i.value }); }); });
    el.addEventListener('change', e => {
      const k = e.target.dataset.p, i = e.target; clearTimeout(wait);
      if (k === 'on') place.set({ on: i.checked }); else if (k === 'city') { const q = fold(i.value), c = find(i.value) || q && (CITIES.find(x => fold(x.cit).startsWith(q)) || CITIES.find(x => fold(x.cou) === q)); if (c) place.set({ city: c }); else tell(); i.value = S.custom ? '' : cityName(S.city); }
      else if (/^(lat|lon|alt)$/.test(k)) { if (number(i)) place.set({ [k]: +i.value }); i.value = k === 'alt' ? S.alt : +S[k].toFixed(2); } else if (k === 'date') { if (/^\d{4}-\d\d-\d\d$/.test(i.value)) place.set({ date: i.value }); } else if (k) place.set({ [k]: i.value });
    });
    el.addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (!b) return; if (b.dataset.b === 'dice') { let c, k = 0; do { c = CITIES[Math.floor(Math.random() * CITIES.length)]; } while (c === S.city && ++k < 20); place.set({ city: c }); } else { const d = new Date(Date.now() + offset() * 3600e3); place.set({ date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` }); const d2 = new Date(Date.now() + offset() * 3600e3); if (place.setClock) place.setClock(d2.getUTCHours() + d2.getUTCMinutes() / 60); } });
    heard.push(show); show(); return show;
  }

  /* ── the picture ── */
  function create(T, renderer) {
    /* house-three.js turns three.js's colour management off for the house's own colours; the sky's and the land's need it on, while they are made and while they are drawn (the haze).
       (And their shapes are put together from ones that three.js would warn about, one by one, for having no index already) */
    const cm = f => { const C = T.ColorManagement, was = C && C.enabled; if (C) C.enabled = true; try { return f(); } finally { if (C) C.enabled = was; } };
    const quiet = f => { const B = T.BufferGeometry.prototype, was = B.toNonIndexed; B.toNonIndexed = function () { return this.index ? was.call(this) : this.clone(); }; try { return cm(f); } finally { B.toNonIndexed = was; } };
    const auto = () => S.detail !== 'auto' ? S.detail : global.matchMedia && matchMedia('(pointer:coarse)').matches ? 'low' : 'medium'; let detail = auto();
    const far = new T.Scene(), near = new T.Scene(), falling = new T.Scene(), eye = new T.PerspectiveCamera(60, 1, 1, 90000);
    const sky = quiet(() => global.HouseSky.create(T, { scene: far, renderer, quality: detail }));
    const hemi = new T.HemisphereLight(), sun = new T.DirectionalLight(); near.add(hemi, sun); near.fog = sky.fog;
    const drops = new T.Group(); falling.add(drops); sky.group.children.filter(m => m.isLineSegments || m.isPoints && m !== sky.stars).forEach(m => drops.add(m));
    const tint = new T.Color(), mix = (a, b, k) => a + (b - a) * k; let land = null, landKey = '', key = '', now = null, sayAt = 0, coverAt = 0, dry = false;
    function where() { const w = S.weather === 'auto' ? null : Object.assign({ tempC: null }, FIXED[S.weather]); return { lat: S.lat, lon: S.lon, alt: S.alt, climateAlt: cityAlt(S.city), ktc: S.city.ktc, name: S.custom ? S.lat.toFixed(2) + ',' + S.lon.toFixed(2) : S.city.cit, weather: w }; }
    /* the land round the lot: { cols, rows } metres, its corner at 0, 0 */
    function ground(lot) {
      const id = stageId(), k = [id, lot.cols, lot.rows].join(), cx = lot.cols / 2, cz = lot.rows / 2; if (k === landKey) return; landKey = k; if (land) land.dispose();
      const out = (x, z) => Math.max(Math.abs(x) - cx, Math.abs(z) - cz);      // (metres outside the lot)
      land = quiet(() => global.HouseSkyStages.build(T, near, id, { made: false, level: Math.hypot(cx, cz) + 100, keep: (x, z, big) => out(x, z) > (big ? 9 : 2.5) }));
      land.group.position.set(cx, 0, cz); const g = land.group.children[0].material; g.polygonOffset = true; g.polygonOffsetFactor = 3; g.polygonOffsetUnits = 12;      // (behind the lot's own floor, which lies on it)
    }
    /* each frame, before drawing: at (0-24): the clock; camera: the course's; lot; roof(x, y, z): is there something overhead? */
    function frame(camera, dt, at, lot, roof) {
      const q = auto(); if (q !== detail) { detail = q; quiet(() => sky.quality(q)); }
      const w = where(), k = JSON.stringify(w), to = place.ms(at); ground(lot);
      cm(() => {
        if (k !== key || now == null || Math.abs(to - now) > 25 * 60e3) { key = k; now = to; sky.set(Object.assign(w, { ms: now })); sayAt = 0; }
        else if (to !== now) { now = Math.abs(to - now) < 400 ? to : now + (to - now) * Math.min(1, dt * 7); sky.advance(now, 5 * 60e3); }      // (the clock goes in steps, ten a second: the sky glides after it)
        eye.position.copy(camera.position); eye.quaternion.copy(camera.quaternion); eye.fov = camera.fov; eye.aspect = camera.aspect; eye.updateProjectionMatrix(); eye.updateMatrixWorld();
        sky.update(eye, dt); const a = sky.state.weather || {}; land.snow(a.tempC != null && a.tempC <= 0.5 || /snow/i.test(a.label || ''));
      });
      hemi.color.copy(sky.hemiLight.color); hemi.groundColor.copy(sky.hemiLight.groundColor); hemi.intensity = sky.hemiLight.intensity; sun.color.copy(sky.sunLight.color); sun.intensity = sky.sunLight.intensity; sun.position.copy(sky.sunLight.position);
      // the course is never quite dark (it has to be played): nor is the land round it. At dusk and at night its light is made up to that
      const lum = c => 0.3 * c.r + 0.6 * c.g + 0.1 * c.b, alt = sky.state.sun.alt, day = smooth(-10, 8, alt), has = lum(hemi.color) * hemi.intensity + 0.5 * lum(sun.color) * sun.intensity, floor = mix(0.13, 0.95, day) * (1 - 0.35 * sky.state.look.dark);
      if (has < floor) { const add = floor - has; tint.setRGB(mix(0.5, 1, day), mix(0.68, 0.93, day), mix(1.3, 0.9, day)).multiplyScalar(add / 0.8); hemi.color.multiplyScalar(hemi.intensity).add(tint); hemi.groundColor.multiplyScalar(hemi.intensity).add(tint.multiplyScalar(0.6)); hemi.intensity = 1; }
      // and in heavy weather by day the course goes a little darker too
      const g = Math.round(20 * smooth(0, 1, sky.state.look.dark) * 0.26 + 20 * 0.05 * sky.state.look.cover * sky.state.look.cover) / 20; if (Math.abs(g - place.gloom) > 0.01) { place.gloom = g; heard.forEach(f => f('gloom')); }
      const t = performance.now(); if (t > coverAt) { coverAt = t + 150; dry = !!roof(camera.position.x, camera.position.y, camera.position.z); } drops.visible = !dry;      // (no rain indoors)
      if (t > sayAt) { sayAt = t + 700; const s = says; says = tellSky(); if (s !== says) heard.forEach(f => f('say')); }
    }
    const COMP = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], comp = a => COMP[Math.round(a / 45) % 8];
    function tellSky() {
      const s = sky.state, w = s.weather || {}, night = s.sun.alt < -0.83 && /^(sunny|clear)$/i.test(w.label || '');
      return `${whereName()} · ${night ? '🌕 Clear' : (w.icon || '⛅') + ' ' + (w.label || '')}${w.tempC != null ? ` · ${Math.round(w.tempC)} °C` : ''} · ☀️ ${s.sun.alt > 0 ? Math.round(s.sun.alt) + '° up, ' + comp(s.sun.az) : 'down'} · 🌙 ${s.moon.alt > 0 ? Math.round(s.moon.alt) + '° up, ' + comp(s.moon.az) : 'down'}, ${s.moon.phase} · ${land ? land.info.emoji + ' ' + land.info.name : ''}`;
    }
    return {
      frame,
      before(camera) { renderer.autoClear = true; cm(() => { renderer.render(far, eye); renderer.autoClear = false; renderer.clearDepth(); renderer.render(near, camera); }); },
      after(camera) { if (drops.visible && drops.children.some(m => m.visible)) cm(() => renderer.render(falling, camera)); renderer.autoClear = true; },
      /* for lighting the runner: where the light comes from, and how strong it is (1: full sun) */
      get sun() { return { p: sky.sunLight.position, k: clamp(sky.sunLight.intensity / 2.2, 0, 1), alt: sky.state.sun.alt }; },
      get wet() { return drops.visible; }, sky, get land() { return land; }, get ms() { return now; },
      dispose() { if (land) land.dispose(); sky.dispose(); }
    };
  }
  global.HouseParkourSky = { place, panel, create, ready, get cities() { return CITIES; } };
})(typeof window !== 'undefined' ? window : globalThis);
