/* ══════════════════════════════════════════════════════════════════════════
   house-parkour-game.js — playing a course from the Parkour Builder: the third-person view,
   the controls (keyboard, mouse, touch), the clock and the checkpoints.
   Load after house-people-three.js and house-parkour-three.js.

     const game = HouseParkourGame.create({ engine, getView, courseName, onOpen, onClose });
     game.play()      builds the world from the course as it is now, and starts      game.close()

   The place is drawn from the builder's own three.js scene (house-three.js), so it looks just as built, by a
   renderer and a perspective camera of its own. The person is the playground's pedestrian: the same one, kept in the
   same place (localStorage 'backseat-options').
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const PK = () => global.HouseParkour, HP = () => global.HousePeople3D;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };

  /* ── the pedestrian of the playground ── */
  const STORE = 'backseat-options';
  const COLORS = { red: '#e53935', blue: '#1e88e5', yellow: '#fdd835', white: '#f5f5f5', black: '#263238', green: '#43a047', orange: '#fb8c00', grey: '#9e9e9e', purple: '#8e24aa', pink: '#ec407a', brown: '#795548' };
  const HAIR = { black: '#212121', brown: '#6d4c41', blond: '#f2c94c', red: '#c0392b', grey: '#9e9e9e', white: '#f0f0f0', pink: '#ec407a', blue: '#1e88e5', green: '#43a047', purple: '#8e24aa' };
  const PERSON0 = { fem: false, size: 1, w: 1, skin: '#deb08a', style: 'short', upper: { arm: 0.5 }, lower: { col: '#000066', leg: 'long' }, shoe: { col: '#f5f5f5' } };
  const read = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { return {}; } };
  function person() {
    const o = read(); let p = o.person; if (!p || !p.upper || !p.lower || !p.shoe || !p.skin) p = PERSON0;
    return HP().person(Object.assign({}, p, { hair: (!o.hair && p.hair) || HAIR[o.hair] || HAIR.brown, upper: Object.assign({}, p.upper, { col: (!o.clothes && p.upper.col) || COLORS[o.clothes] || COLORS.blue }) }));
  }
  function newPerson() {
    const any = a => a[Math.floor(Math.random() * a.length)], p = x => Math.random() < x, fem = p(0.5), o = read();
    const q = { fem, size: 0.93 + Math.random() * 0.14, w: 0.88 + Math.random() * 0.26, skin: any(['#f7e0d2', '#f0cdb0', '#deb08a', '#bf8a5e', '#8e5d3d', '#553625']), style: any(fem ? ['bob', 'bun', 'tail', 'pigtails', 'curly', 'long'] : ['short', 'crew', 'quiff', 'curly', 'afro', 'bald']),
      upper: { arm: any([0, 0.5, 0.5, 1]) }, lower: { col: any(['#000066', '#37474f', '#212121', '#6d4c41', '#1a3c5e']), leg: p(0.3) ? 'short' : 'long' }, shoe: { col: any(['#212121', '#f5f5f5', '#663300', '#c62828']) } };
    if (p(0.25)) q.hat = { kind: any(['cap', 'beanie']), col: any(Object.values(COLORS)) }; if (!fem && p(0.3)) q.beard = any(['moustache', 'goatee', 'beard']); if (p(0.15)) q.glasses = { col: '#2b2b2b' };
    Object.assign(o, { person: q, hair: any(Object.keys(HAIR).slice(0, 5)), clothes: any(Object.keys(COLORS)) }); try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) { /* private mode */ }
  }

  const CSS = `
  .pkg{ position:fixed; inset:0; z-index:2000; background:linear-gradient(#8fc3ea,#d9ecf7 62%); color:#fff; font-family:var(--font-sans, sans-serif); user-select:none; -webkit-user-select:none; touch-action:none; overflow:hidden; }
  .pkg[hidden]{ display:none; }
  .pkg .night-clock{ top:60px; right:12px; bottom:auto; z-index:1; }      /* the page's own clock, in the game while it is on */
  .pkg-sky{ position:absolute; left:12px; top:84px; width:min(330px, calc(100vw - 24px)); max-height:calc(100vh - 150px); box-sizing:border-box; overflow:auto; touch-action:pan-y; padding:12px 14px; border-radius:14px; z-index:2; background:var(--color-background-primary, #fff); color:var(--color-text-primary, #111); box-shadow:0 6px 24px rgba(0,0,0,.35); user-select:text; } .pkg-sky[hidden]{ display:none; }
  .pkg canvas{ position:absolute; inset:0; width:100%; height:100%; display:block; outline:none; }
  .pkg-top{ position:absolute; left:12px; right:12px; top:10px; display:flex; gap:8px; align-items:flex-start; pointer-events:none; }
  .pkg-box{ background:rgba(20,26,36,.72); border-radius:12px; padding:7px 13px; font-size:1rem; font-weight:700; line-height:1.3; }
  .pkg-time{ font-variant-numeric:tabular-nums; font-size:1.3rem; }
  .pkg-sub{ font-size:.8rem; font-weight:600; opacity:.88; }
  .pkg-btns{ margin-left:auto; display:flex; gap:6px; pointer-events:auto; }
  .pkg-btns button{ width:42px; height:42px; padding:0; border-radius:50%; border:0; background:rgba(20,26,36,.72); color:#fff; font-size:18px; line-height:1; cursor:pointer; }
  .pkg-btns button:hover{ background:rgba(20,26,36,.92); }
  .pkg button:focus-visible{ outline:3px solid #ffd43b; outline-offset:2px; }
  .pkg-move{ position:absolute; left:50%; top:15%; transform:translateX(-50%); font-size:1.75rem; font-weight:800; text-align:center; text-shadow:0 2px 0 rgba(0,0,0,.45), 0 0 16px rgba(0,0,0,.4); opacity:0; transition:opacity .35s; pointer-events:none; white-space:nowrap; }
  .pkg-move.on{ opacity:1; transition:none; }
  .pkg-keys{ position:absolute; left:50%; bottom:12px; transform:translateX(-50%); max-width:calc(100vw - 24px); text-align:center; font-size:.88rem; font-weight:600; pointer-events:none; }
  .pkg-keys b{ background:rgba(255,255,255,.2); border-radius:5px; padding:0 6px; white-space:nowrap; }
  .pkg-help{ position:absolute; inset:0; display:flex; align-items:center; justify-content:center; background:rgba(10,14,22,.55); padding:14px; }
  .pkg-help[hidden]{ display:none; }
  .pkg-card{ background:var(--color-background-primary, #fff); color:var(--color-text-primary, #111); border-radius:16px; padding:18px 20px; max-width:620px; max-height:calc(100vh - 28px); overflow:auto; touch-action:pan-y; }
  .pkg-card h2{ margin:0 0 8px; font-size:1.25rem; } .pkg-input{ display:flex; flex-wrap:wrap; gap:6px; margin:0 0 10px; } .pkg-input button{ font:inherit; font-size:.93rem; padding:6px 12px; border-radius:999px; border:2px solid currentColor; background:none; color:inherit; opacity:.75; cursor:pointer; } .pkg-input button[aria-pressed="true"]{ background:#1f5fa8; border-color:#1f5fa8; color:#fff; opacity:1; } .pkg-card p{ margin:0 0 10px; }
  .pkg-card table{ border-collapse:collapse; width:100%; font-size:.95rem; } .pkg-card td{ padding:4px 6px; border-bottom:1px solid var(--color-border-tertiary, #eee); vertical-align:top; } .pkg-card td:first-child{ white-space:nowrap; font-weight:700; }
  .pkg-card .go{ margin-top:14px; font-size:1.05rem; font-weight:700; padding:9px 22px; border-radius:999px; background:#2b8a3e; color:#fff; border:0; cursor:pointer; }
  .pkg-touch{ display:none; } .pkg.touch .pkg-touch{ display:block; } .pkg.touch .pkg-keys{ display:none; } .pkg.touch.pad .pkg-keys{ display:block; } .pkg.pad .pkg-touch{ display:none; }
  .pkg-stick{ position:absolute; left:22px; bottom:26px; width:132px; height:132px; border-radius:50%; background:rgba(20,26,36,.4); border:2px solid rgba(255,255,255,.4); }
  .pkg-knob{ position:absolute; left:50%; top:50%; width:56px; height:56px; margin:-28px; border-radius:50%; background:rgba(255,255,255,.8); }
  .pkg-tb{ position:absolute; border-radius:50%; border:2px solid rgba(255,255,255,.5); background:rgba(20,26,36,.55); color:#fff; font-size:.78rem; font-weight:700; line-height:1.1; padding:0; display:flex; flex-direction:column; align-items:center; justify-content:center; }
  .pkg-tb span{ font-size:1.4rem; line-height:1.1; } .pkg-tb.on{ background:#1971c2; }
  @media (max-width:560px){ .pkg-move{ font-size:1.3rem; } .pkg-time{ font-size:1.1rem; } .pkg-btns{ gap:4px; } .pkg-btns button{ width:36px; height:36px; font-size:16px; flex:none; } .pkg-sub{ white-space:nowrap; } }`;

  const HELP = `<h2>🏃 Parkour controls</h2><table>
    <tr><td>W A S D · arrows</td><td>Move. Hold <b>Shift</b> to run. At a run, vaults and slides happen by themselves.</td></tr>
    <tr><td>Mouse</td><td>Click the picture, then move the mouse to look round (Esc frees it), or drag. <b>Q E</b> turn the view.</td></tr>
    <tr><td>Space</td><td>Jump. Near an edge you grab it. Running straight at a wall: run up it. Running beside a wall: run along it. In the air by a wall: bounce off it (tic tac).</td></tr>
    <tr><td>On an edge</td><td><b>A D</b> shimmy, round corners and across to the next edge · <b>W</b> climb up · <b>S</b> climb down to an edge below · <b>S + Space</b> or <b>F</b> back eject: jump to the edge behind you · <b>A</b> or <b>D + Space</b> (or <b>F</b>) side eject, along the wall · <b>X</b> let go</td></tr>
    <tr><td>Bars and ropes</td><td>Jump to a bar with some speed and you swing on under it; <b>W</b> pulls you up once you are nearly still, or takes the next of the monkey bars · hold <b>Space</b> to swing higher and higher (on a bar, in the end right round), release it to fly off with the speed you have · with another bar right above, let go as you come up in front: a somersault up to it · on top, walk along to balance</td></tr>
    <tr><td>Hanging ropes</td><td>Walk or jump to one to grab it. <b>W S</b> climb · hold <b>Space</b> to swing higher, up to level with the top, release it to fly off with the speed you have: halfway up, on the way forward, takes you furthest · <b>A D</b> turn · <b>Shift + S</b> slows the swing</td></tr>
    <tr><td>Gamepad</td><td>Connect one and press any button: these controls then show its buttons</td></tr>
    <tr><td>Under a rope</td><td>Hanging from a tightrope, or standing on it: <b>C</b> to crawl along under it, upside down · <b>Space</b> back on top · <b>C</b> hang by the hands</td></tr>
    <tr><td>Doors and gates</td><td>Walk into one to open it, or press <b>F</b> near it to open or close it. Run at one that opens away from you to burst through.</td></tr>
    <tr><td>Windows</td><td><b>F</b> opens and closes one. Through an open one: <b>Space</b> to climb out (or in), or run at it to jump. Hanging from its sill outside: <b>W</b> opens it, then climbs in. Round, high and shop windows stay shut.</td></tr>
    <tr><td>Stairs, ladders</td><td>Walk up and down stairs; <b>Shift</b> takes them two at a time. Walk into a ladder to climb it, or off the edge at its top to go down.</td></tr>
    <tr><td>Wall ropes</td><td>Walk into one to take hold. <b>W S</b> climb up and down; <b>Shift + S</b> rappels, jumping down off the wall. <b>A D</b>: one hand on the rope, running on the wall. Run one way, then back the other, to swing higher, and <b>Space</b> throws you off the way you are going. Hanging from a ledge, <b>S</b> takes a rope beside you.</td></tr>
    <tr><td>Sidling</td><td>A narrow opening, or a ledge along a wall: just walk into it. <b>F</b> by any wall: back to it. Then <b>A D</b> along, and on round the corners; <b>C</b> crouches (to get under something; not in a tight space: the knees need room in front) and stands up again; <b>F</b> again to step away (on a ledge: to turn round).</td></tr>
    <tr><td>C</td><td>Crouch. While running: slide. Hold it when you land from high up: a roll.</td></tr>
    <tr><td>Z</td><td>Lie down and crawl, or get up. Crouching, <b>Space</b> on the move is a dive roll (with Shift) or a dive to the ground.</td></tr>
    <tr><td>X</td><td>At the edge of a drop: lower yourself to hang from it.</td></tr>
    <tr><td>N</td><td>The time of day: show or hide the clock. Drag its hands, or press ▶ to let the day go by.</td></tr>
    <tr><td>L</td><td>The place whose sky and land are all round: a city, or a latitude, a longitude and an altitude, with the date and the weather. The clock sets the time there.</td></tr>
    <tr><td>V</td><td>Full screen, and back (or <b>Esc</b>).</td></tr>
    <tr><td>R · H · T</td><td><b>R</b> back to the last checkpoint · <b>H</b> wave to a taxi · <b>T</b> talk</td></tr></table><button type="button" class="go">Let’s go!</button>`;

  const HELP_TOUCH = `<h2>🏃 Parkour controls</h2><table>
    <tr><td>🕹️ Left</td><td>Move. Drag on the picture to look round.</td></tr>
    <tr><td>🏃 Run</td><td>On or off. At a run, vaults and slides happen by themselves.</td></tr>
    <tr><td>🦘 Jump</td><td>Near an edge you grab it. Running at a wall: run up it. Beside a wall: run along it. In the air by a wall: bounce off it.</td></tr>
    <tr><td>On an edge</td><td>Move sideways to shimmy, up to climb up, down to climb down. <b>↩️ Back</b> jumps to the edge behind you. Jump while moving sideways: leap to the next edge.</td></tr>
    <tr><td>Ropes</td><td>Hanging rope: up and down to climb; hold 🦘 Jump to swing higher, let go of it to fly off (bars too). On or under a tightrope: 🧎 Crouch to crawl along it upside down.</td></tr>
    <tr><td>🚪 Door</td><td>Walk into a door to open it. Near one, the Back button becomes <b>Door</b>: open or close it.</td></tr>
    <tr><td>🧎 Crouch</td><td>Crouch, or slide while running.</td></tr>
    <tr><td>🌗 Time</td><td>Show or hide the clock. Drag its hands, or press ▶ to let the day go by.</td></tr>
    <tr><td>🌍 Place</td><td>Whose sky it is: a city, or a latitude, a longitude and an altitude, with the date and the weather.</td></tr>
    <tr><td>✋ Let go</td><td>Let go, or lower yourself from the edge of a drop.</td></tr></table><button type="button" class="go">Let’s go!</button>`;

  function create(o) {
    if (!document.getElementById('pkg-css')) { const s = document.createElement('style'); s.id = 'pkg-css'; s.textContent = CSS; document.head.appendChild(s); }
    const el = document.createElement('div'); el.className = 'pkg'; el.hidden = true; el.setAttribute('data-dict', 'off');
    el.innerHTML = `<canvas tabindex="0" aria-label="The course"></canvas>
      <div class="pkg-top"><div class="pkg-box"><div class="pkg-time">0.00</div><div class="pkg-sub"></div></div>
        <div class="pkg-btns"><button type="button" data-a="time" title="Time of day (N)" aria-label="Time of day" hidden>🌗</button><button type="button" data-a="sky" title="The place and its sky (L)" aria-label="The place and its sky" aria-expanded="false" hidden>🌍</button><button type="button" data-a="person" title="Someone new" aria-label="Someone new">🎲</button><button type="button" data-a="again" title="From the start" aria-label="From the start">🔄</button><button type="button" data-a="full" title="Full screen (V)" aria-label="Full screen" aria-pressed="false" hidden></button><button type="button" data-a="help" title="Controls" aria-label="Controls">❓</button><button type="button" data-a="close" title="Back to building" aria-label="Back to building">✕</button></div></div>
      <div class="pkg-move" role="status" aria-live="polite"></div><div class="pkg-keys pkg-box"></div>
      <div class="pkg-touch"><div class="pkg-stick"><div class="pkg-knob"></div></div>
        <button type="button" class="pkg-tb" data-k="jump" style="right:22px;bottom:34px;width:84px;height:84px"><span>🦘</span>Jump</button>
        <button type="button" class="pkg-tb" data-k="run" style="right:118px;bottom:26px;width:62px;height:62px"><span>🏃</span>Run</button>
        <button type="button" class="pkg-tb" data-k="crouch" style="right:108px;bottom:100px;width:58px;height:58px"><span>🧎</span>Crouch</button>
        <button type="button" class="pkg-tb" data-k="drop" style="right:20px;bottom:130px;width:58px;height:58px"><span>✋</span>Let go</button>
        <button type="button" class="pkg-tb" data-k="eject" style="right:92px;bottom:168px;width:58px;height:58px"><span>↩️</span>Back</button></div>
      <div class="pkg-sky" role="dialog" aria-label="The place and its sky" hidden></div>
      <div class="pkg-help" hidden><div class="pkg-card" role="dialog" aria-label="Controls"></div></div>`;
    document.body.appendChild(el);
    const $ = q => el.querySelector(q), canvas = $('canvas'), timeEl = $('.pkg-time'), subEl = $('.pkg-sub'), moveEl = $('.pkg-move'), keysEl = $('.pkg-keys'), helpEl = $('.pkg-help');
    let G = null, open = false, seenHelp = false; try { seenHelp = localStorage.getItem('parkour-help') === '1'; } catch (e) { /* private mode */ }

    /* ── the controls ── */
    const held = { up: 0, down: 0, left: 0, right: 0, run: 0, crouch: 0, jump: 0, q: 0, e: 0 }, hit = {}, stick = { x: 0, y: 0 }; let touchRun = false, lookAt = 0;
    const KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'run', ShiftRight: 'run', KeyC: 'crouch', Space: 'jump', KeyQ: 'q', KeyE: 'e' };
    const PRESS = { Space: 'jump', KeyC: 'crouch', KeyZ: 'prone', KeyX: 'drop', KeyF: 'eject' };
    addEventListener('keydown', e => { if (open && !e.metaKey && !e.ctrlKey) padOff();
      if (!open || e.ctrlKey || e.metaKey || e.altKey) return; if (o.time && o.time.el.contains(e.target) && e.code !== 'KeyN' && e.code !== 'Escape') return;      // (the clock's own keys)
      if (skyEl.contains(e.target)) { e.stopImmediatePropagation(); if (e.code === 'Escape') skyPanel(false); return; }      // (typing a place)
      e.stopImmediatePropagation();
      if (e.code === 'Escape') { if (document.pointerLockElement || fsNow() || performance.now() - fsAt < 400) return;      // (Esc leaves the full screen first, not the game)
        if (!helpEl.hidden) showHelp(false); else if (!skyEl.hidden) skyPanel(false); else close(); return; }
      if (!helpEl.hidden) { if (e.target.closest && e.target.closest('[data-in]')) return; if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); showHelp(false); } return; }
      if (KEYS[e.code]) { held[KEYS[e.code]] = 1; e.preventDefault(); }
      if (PRESS[e.code]) { if (!e.repeat) hit[PRESS[e.code]] = true; e.preventDefault(); }
      if (e.repeat) return;
      if (e.code === 'KeyR') back(); else if (e.code === 'KeyN') time(); else if (e.code === 'KeyL') skyPanel(skyEl.hidden); else if (e.code === 'KeyV') full(); else if (e.code === 'KeyH') hit.emote = 'hail'; else if (e.code === 'KeyT') hit.emote = 'talk';
    }, true);
    addEventListener('keyup', e => { if (KEYS[e.code]) held[KEYS[e.code]] = 0; if (open) e.stopImmediatePropagation(); }, true);
    /* ── a gamepad (the standard layout: Xbox, PlayStation, Switch Pro and most others) ──
       Read once a frame. Buttons by number: 0 A ✕ · 1 B ○ · 2 X □ · 3 Y △ · 4 5 the shoulders · 6 7 the triggers · 8 9 view, menu · 10 11 the sticks pressed · 12-15 the cross */
    const pad = { x: 0, y: 0, lx: 0, ly: 0, run: 0, crouch: 0, jump: 0, on: false, id: '' }; let padWas = [], padRun = false, names = null;
    /* which one to play with: auto (whichever was used last), keys (a gamepad is not listened to) or pad (its buttons are the ones shown; the keys go on working) */
    const INPUTS = [['auto', '✨ Automatic'], ['keys', '⌨️ Keyboard'], ['pad', '🎮 Gamepad']]; let input = 'auto'; try { const v = localStorage.getItem('parkour-input'); if (INPUTS.some(q => q[0] === v)) input = v; } catch (e) { /* private mode */ }
    const usePad = () => input === 'pad' || input === 'auto' && pad.on && !!names;
    const padFound = () => { try { return [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(q => q && q.connected !== false && q.buttons.length > 9 && q.axes.length > 1).sort((a, b) => (b.mapping === 'standard') - (a.mapping === 'standard') || b.timestamp - a.timestamp)[0] || null; } catch (e) { return null; /* not allowed here */ } };
    function setInput(v) { if (!INPUTS.some(q => q[0] === v)) return; input = v; if (v === 'keys') padOff(); hint = ''; letGo(); try { localStorage.setItem('parkour-input', v); } catch (e) { /* private mode */ } }
    const PADS = { xbox: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RT: 'RT', LT: 'LT', Menu: 'Menu ☰', View: 'View ⧉' }, ps: { A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RT: 'R2', LT: 'L2', Menu: 'Options', View: 'Create' }, sw: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RT: 'ZR', LT: 'ZL', Menu: '+', View: '−' } };
    const kind = id => /playstation|dualshock|dualsense|054c|sony|^wireless controller/i.test(id) ? 'ps' : /nintendo|pro controller|joy-con|057e/i.test(id) ? 'sw' : 'xbox';
    const padOff = () => { if (pad.on) { pad.on = false; hint = ''; el.classList.remove('pad'); } };
    function padRead(dt) {
      pad.x = pad.y = pad.lx = pad.ly = 0; pad.run = pad.crouch = pad.jump = 0;
      const g = input === 'keys' ? null : padFound();
      if (!g) { padWas = []; padOff(); return; }
      const down = i => { const b = g.buttons[i]; return !!b && (b.pressed || b.value > 0.4); }, now = Array.from({ length: 17 }, (_, i) => down(i)), press = i => now[i] && !padWas[i] && padWas.length > 0;
      const st = (x, y, dead) => { const l = Math.hypot(x || 0, y || 0); if (l < dead) return [0, 0]; const k = Math.min(1, (l - dead) / (0.95 - dead)) / l; return [x * k, y * k]; }, [x, y] = st(g.axes[0], g.axes[1], 0.18), [lx, ly] = st(g.axes[2], g.axes[3], 0.14);
      if (!pad.on && (x || y || lx || ly || now.some((v, i) => v && !padWas[i] && padWas.length))) { pad.on = true; pad.id = g.id || ''; names = PADS[kind(pad.id)]; hint = ''; el.classList.add('pad'); }
      if (!helpEl.hidden) { if (press(0) || press(1) || press(9)) showHelp(false); else if (press(8)) { padWas = now; close(); return; } else { $('.pkg-card').scrollTop += (g.axes[1] || 0) * (Math.abs(g.axes[1]) > 0.2 ? 700 : 0) * dt + (now[13] - now[12]) * 700 * dt; } padWas = now; return; }
      pad.x = x; pad.y = -y; if (press(10)) padRun = !padRun; if (!x && !y) padRun = false; pad.run = now[7] || padRun; pad.crouch = now[1]; pad.jump = now[0];
      if (lx || ly) { G.cam.yaw = wrap(G.cam.yaw + lx * Math.abs(lx) * 3.4 * dt); G.cam.pitch = clamp(G.cam.pitch + ly * Math.abs(ly) * 2.2 * dt, -0.55, 1.25); lookAt = performance.now(); }
      [[0, 'jump'], [1, 'crouch'], [2, 'eject'], [3, 'drop'], [4, 'prone']].forEach(([i, k]) => { if (press(i)) hit[k] = true; });
      if (press(6)) { G.cam.yaw = G.R.S.yaw; G.cam.pitch = 0.28; lookAt = 0; } if (press(14)) hit.emote = 'hail'; if (press(15)) hit.emote = 'talk'; if (press(12)) time(); if (press(5)) G.cam.dist = G.cam.dist < 3.6 ? 4.4 : G.cam.dist < 5.5 ? 6.8 : 2.8;
      if (press(8)) back(); if (press(9)) showHelp(true); padWas = now;
    }
    const padNames = () => { const g = input === 'pad' && padFound(); return g ? PADS[kind(g.id || '')] : names || PADS.xbox; };
    /* the keys' names in a hint, for the pad in hand */
    const padHint = (t, names2 = padNames()) => t.replace(/<b>([^<]*)<\/b>/g, (_, k) => '<b>' + k.replace('W A S D', '🕹️').replace('A D', '🕹️ ↔').replace('W S', '🕹️ ↕').replace(/\bShift \+ W\b/, names2.RT + ' + 🕹️ ↑').replace('S + Space', '🕹️ ↓ + ' + names2.A).replace(/^W$/, '🕹️ ↑').replace(/^S$/, '🕹️ ↓').replace(/^Space$/, names2.A).replace(/^Shift$/, names2.RT).replace(/^C$/, names2.B).replace(/^X$/, names2.Y).replace(/^F$/, names2.X) + '</b>');
    const HELP_PAD = () => { const n = padNames(); return `<h2>🎮 Parkour controls</h2><table>
      <tr><td>Left stick</td><td>Move. Hold <b>${n.RT}</b> (or press the stick) to run. At a run, vaults and slides happen by themselves.</td></tr>
      <tr><td>Right stick</td><td>Look round. <b>${n.LT}</b> puts the view behind you, the right shoulder button changes how far away it is.</td></tr>
      <tr><td>${n.A}</td><td>Jump. Near an edge you grab it. Running at a wall: run up it. Beside a wall: run along it. In the air by a wall: bounce off it.</td></tr>
      <tr><td>Bars, hanging ropes</td><td>Hold <b>${n.A}</b> to swing higher and higher (on a bar, in the end right round). Let go of the button to fly off with the speed you have.</td></tr>
      <tr><td>On an edge</td><td>Left stick: shimmy, climb up, climb down. <b>${n.X}</b>: jump to the edge behind you. Sideways and <b>${n.A}</b>: leap to the next edge.</td></tr>
      <tr><td>${n.B}</td><td>Crouch, or slide while running. Hold it when you land from high up: a roll. On a tightrope: crawl under it.</td></tr>
      <tr><td>${n.X}</td><td>Open or close a door or a window (through an open window: <b>${n.A}</b>, or run at it). By a wall: back to it, to sidle along; again to step away. On an edge: back eject.</td></tr>
      <tr><td>${n.Y}</td><td>Let go, or lower yourself from the edge of a drop.</td></tr>
      <tr><td>${n.LB}</td><td>Lie down and crawl, or get up.</td></tr>
      <tr><td>Cross</td><td>↑ the clock · ← wave to a taxi · → talk</td></tr>
      <tr><td>${n.View} · ${n.Menu}</td><td>Back to the last checkpoint · this help. In this help, <b>${n.View}</b> leaves the game.</td></tr></table><button type="button" class="go">Let’s go! (${n.A})</button>`; };
    const letGo = () => { for (const k in held) held[k] = 0; stick.x = stick.y = 0; }; addEventListener('blur', letGo);
    const turnView = (dx, dy) => { if (!G) return; G.cam.yaw = wrap(G.cam.yaw + dx * 0.0042); G.cam.pitch = clamp(G.cam.pitch + dy * 0.0032, -0.55, 1.25); lookAt = performance.now(); };
    let drag = null;
    canvas.addEventListener('pointerdown', e => { canvas.focus({ preventScroll: true }); if (e.pointerType === 'touch') el.classList.add('touch'); drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* fine */ } });
    canvas.addEventListener('pointermove', e => { if (document.pointerLockElement === canvas) { turnView(e.movementX, e.movementY); return; } if (!drag || e.pointerId !== drag.id) return; const k = e.pointerType === 'touch' ? 1.6 : 1.2; turnView((e.clientX - drag.x) * k, (e.clientY - drag.y) * k); drag.x = e.clientX; drag.y = e.clientY; drag.moved = true; });
    canvas.addEventListener('pointerup', e => { if (drag && !drag.moved && e.pointerType === 'mouse' && canvas.requestPointerLock) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_) { /* not here */ } } drag = null; });
    canvas.addEventListener('pointercancel', () => { drag = null; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); if (G) G.cam.dist = clamp(G.cam.dist * Math.exp(e.deltaY * 0.001), 2, 9); }, { passive: false });
    { const st = $('.pkg-stick'), knob = $('.pkg-knob'); let id = null; const mv = e => { const r = st.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, l = Math.max(1, Math.hypot(x, y)); stick.x = x / l; stick.y = -y / l; knob.style.transform = `translate(${stick.x * 44}px,${-stick.y * 44}px)`; };
      st.addEventListener('pointerdown', e => { id = e.pointerId; st.setPointerCapture(id); mv(e); }); st.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
      const up = e => { if (e.pointerId !== id) return; id = null; stick.x = stick.y = 0; knob.style.transform = ''; }; st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up); }
    el.querySelectorAll('.pkg-tb').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); const k = b.dataset.k; if (k === 'run') { touchRun = !touchRun; b.classList.toggle('on', touchRun); } else { hit[k] = true; if (k in held) { held[k] = 1; try { b.setPointerCapture(e.pointerId); } catch (_) { /* fine */ } } } }));
    el.querySelectorAll('.pkg-tb').forEach(b => ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => b.addEventListener(t, () => { if (b.dataset.k in held && b.dataset.k !== 'run') held[b.dataset.k] = 0; })));
    $('.pkg-btns').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; b.blur(); const a = b.dataset.a; if (a === 'close') close(); else if (a === 'help') showHelp(true); else if (a === 'time') time(); else if (a === 'sky') skyPanel(skyEl.hidden); else if (a === 'full') full(); else if (a === 'again') restart(); else if (a === 'person') { newPerson(); if (G) { const s = Object.assign({}, G.R.S); makeRunner(); G.R.place(s.x, s.y + 0.02, s.z, s.yaw); } } });
    helpEl.addEventListener('click', e => { const i = e.target.closest('[data-in]'); if (i) { setInput(i.dataset.in); showHelp(true); $(`[data-in="${input}"]`).focus({ preventScroll: true }); return; } if (e.target === helpEl || e.target.closest('.go')) showHelp(false); });
    function showHelp(on) { helpEl.hidden = !on; letGo(); $('.pkg-card').innerHTML = usePad() ? HELP_PAD() : el.classList.contains('touch') ? HELP_TOUCH : HELP; $('.pkg-card h2').insertAdjacentHTML('afterend', `<div class="pkg-input" role="group" aria-label="Play with">${INPUTS.map(([v, t]) => `<button type="button" data-in="${v}" aria-pressed="${v === input}">${t}</button>`).join('')}</div>`); $('.pkg-card').scrollTop = 0; if (on) { if (document.pointerLockElement) document.exitPointerLock(); $('.go').focus({ preventScroll: true }); } else { canvas.focus({ preventScroll: true }); try { localStorage.setItem('parkour-help', '1'); } catch (e) { /* private mode */ } } }

    /* ── full screen: the game alone. Not offered where the browser has none for pages (Safari on iPhone) ── */
    let fsAt = -1e9; const fsBtn = $('[data-a="full"]'), fsNow = () => (document.fullscreenElement || document.webkitFullscreenElement) === el, fsIcon = on => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;margin:auto"><path d="${on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'}"/></svg>`;
    function full() {
      try { const f = fsNow() ? document.exitFullscreen || document.webkitExitFullscreen : el.requestFullscreen || el.webkitRequestFullscreen; if (!f) return; const p = f.call(fsNow() ? document : el, fsNow() ? undefined : { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not allowed here */ }
      canvas.focus({ preventScroll: true });
    }
    const fsShow = () => { const on = fsNow(); fsAt = performance.now(); fsBtn.innerHTML = fsIcon(on); fsBtn.setAttribute('aria-pressed', String(on)); fsBtn.title = (on ? 'Leave full screen' : 'Full screen') + ' (V)'; fsBtn.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); };
    fsShow(); fsAt = -1e9; fsBtn.hidden = !((document.fullscreenEnabled || document.webkitFullscreenEnabled) && (el.requestFullscreen || el.webkitRequestFullscreen)); ['fullscreenchange', 'webkitfullscreenchange'].forEach(t => document.addEventListener(t, fsShow));

    /* ── the time of day: the page's own clock (o.time), shown in the game while it is on ── */
    let clockHome = null;
    function time() { if (!o.time) return; if (document.pointerLockElement) document.exitPointerLock(); o.time.toggle(); canvas.focus({ preventScroll: true }); }
    if (o.time) { $('[data-a="time"]').hidden = false; o.time.el.addEventListener('pointerup', () => { if (open) setTimeout(() => canvas.focus({ preventScroll: true }), 0); }); }
    /* ── the place whose sky it is (o.sky: house-parkour-sky.js), with its selectors ── */
    const skyEl = $('.pkg-sky'), SK = o.sky && o.sky.ready() ? o.sky : null; let place3d = null, lot = null; if (SK) { $('[data-a="sky"]').hidden = false; SK.panel(skyEl); }
    function skyPanel(on) { if (!SK) return; skyEl.hidden = !on; $('[data-a="sky"]').setAttribute('aria-expanded', String(on)); letGo(); if (on) { if (document.pointerLockElement) document.exitPointerLock(); skyEl.querySelector('input').focus({ preventScroll: true }); } else canvas.focus({ preventScroll: true }); }
    const clockIn = () => { if (o.time) { clockHome = document.createComment('clock'); o.time.el.replaceWith(clockHome); el.insertBefore(o.time.el, helpEl); } };
    const clockOut = () => { if (clockHome) { clockHome.replaceWith(o.time.el); clockHome = null; } };

    /* the sky for the time it is: { h (0-24), night, dusk (as the house's own: view.skyNow) } → where the sun and the moon are, and the colours.
       The sun comes up in the east at about six, is highest to the south, and goes down in the west before seven */
    const RISE = 6.1, SET = 18.7, mix3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), arc = u => { const a = u * Math.PI, v = [Math.cos(a), Math.sin(a) * 0.85, Math.sin(a) * 0.53], l = Math.hypot(...v); return v.map(q => q / l); };
    function skyOf(h, night, dusk) {
      const dark = clamp(night / 0.64, 0, 1), red = clamp(dusk / 0.24, 0, 1), sun = arc((h - RISE) / (SET - RISE)), moon = arc((((h - SET) % 24) + 24) % 24 / (24 - SET + RISE));
      return { dark, red, sun, moon, top: mix3(mix3([0.5, 0.74, 0.92], [0.42, 0.5, 0.74], red * 0.8), [0.03, 0.055, 0.15], dark), hor: mix3(mix3([0.85, 0.925, 0.965], [0.93, 0.8, 0.74], red), [0.1, 0.15, 0.3], dark), glow: red * (1 - dark * 0.55) };
    }
    const SKY = `uniform vec3 uTop, uHor, uSun; uniform float uGlow;
      vec3 skyAt(vec3 d){ float up = max(d.y, 0.0); vec3 c = mix(uHor, uTop, 1.0 - exp(-up * 3.2)); float s = max(dot(normalize(vec3(d.x, 1e-4, d.z)), normalize(vec3(uSun.x, 1e-4, uSun.z))), 0.0); return mix(c, vec3(1.0, 0.52, 0.24), uGlow * exp(-up * 4.5) * (0.12 + 0.68 * s * s)); }`;

    /* ── the picture ── */
    let renderer = null;
    function build(view) {
      /* the hanging ropes: the scene drawn while playing leaves them out (HousePieces.playing), since the game draws them itself, moving. So they are asked for here */
      const withRopes = list => {
        const X = global.HousePieces, E = o.engine; if (!X) return list; const was = X.playing, st = {}, rm = {}, only = f => pc => ({ ...pc, boxes: (pc.boxes || []).filter(b => (/^pkvrope/.test(b.m)) === f) }); X.playing = false;
        try { E.LEVELS.forEach(L => { st[L] = E.displayState(L); rm[L] = E.computeAreas(st[L].edges); }); return list.map(only(false)).concat(E.scene3D(st, rm).map(only(true)).filter(pc => pc.boxes.length).map(pc => ({ ...pc, roof: null }))); } finally { X.playing = was; }
      };
      const T = view.THREE, scene = view.scene, world = PK().fromScene(o.engine, withRopes(view.pieces)),  S = o.engine.state;
      if (!renderer) { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }); renderer.outputColorSpace = T.SRGBColorSpace; renderer.setClearColor(0, 0); }
      const extra = new T.Group(); extra.name = 'parkour';
      // the ground all round the lot. Not under it: the house's own floor is drawn a little further back than it is (its polygonOffset, more the lower it is looked at), so from some metres off a sheet just under it would show through, with a line across the floor where that begins
      const sh = new T.Shape([[-200, -200], [240, -200], [240, 240], [-200, 240]].map(p => new T.Vector2(p[0], p[1])));
      sh.holes.push(new T.Path([[0, 0], [0, S.ROWS], [S.COLS, S.ROWS], [S.COLS, 0]].map(q => new T.Vector2(q[0], q[1]))));
      const V3 = (...v) => ({ value: new T.Vector3(...v) }), ML = 24;
      // the house's own night (house-three.js), so that the ground goes dark with it, and its lamps shine on it
      const U = { uTop: V3(), uHor: V3(), uSun: V3(0, 1, 0), uMoon: V3(0, 1, 0), uGlow: { value: 0 }, uDark: { value: 0 }, uNight: { value: 0 }, uDusk: { value: 0 }, lP: { value: Array.from({ length: ML }, () => new T.Vector4(0, 0, 0, 1)) }, lN: { value: 0 }, px: { value: 500 } };
      const dome = new T.Mesh(new T.SphereGeometry(100, 32, 20), new T.ShaderMaterial({ side: T.BackSide, depthTest: false, depthWrite: false, uniforms: U,
        vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }',
        fragmentShader: `${SKY} uniform vec3 uMoon; uniform float uDark; varying vec3 d;
          float hash(vec3 p){ p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          void main(){ vec3 v = normalize(d), c = skyAt(v); float up = smoothstep(-0.01, 0.12, v.y);
            vec3 g = v * 70.0, q = floor(g); float s = hash(q); c += vec3(0.9, 0.94, 1.0) * uDark * up * step(0.982, s) * (0.35 + 0.65 * fract(s * 913.0)) * smoothstep(0.3, 0.05, length(fract(g) - 0.5));
            float a = dot(v, uSun), sh = smoothstep(-0.03, 0.02, v.y); c = mix(c, mix(vec3(1.0, 0.97, 0.82), vec3(1.0, 0.66, 0.36), uGlow), sh * (smoothstep(0.9988, 0.9992, a) + 0.3 * pow(max(a, 0.0), 220.0)) * (1.0 - uDark * 0.4));
            float m = dot(v, uMoon); c = mix(c, vec3(0.93, 0.95, 1.0) * (0.86 + 0.14 * step(0.45, hash(floor(v * 95.0)))), sh * smoothstep(0.2, 0.7, uDark) * smoothstep(0.99925, 0.9995, m)); c += vec3(0.3, 0.38, 0.6) * uDark * sh * 0.35 * pow(max(m, 0.0), 160.0);
            gl_FragColor = vec4(c, 1.0); }` }));
      dome.frustumCulled = false; dome.renderOrder = -1000; extra.add(dome);
      const gm = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...U, a: V3(0.66, 0.78, 0.55), b: V3(0.62, 0.74, 0.51), lot: { value: new T.Vector2(S.COLS, S.ROWS) } },
        vertexShader: 'varying vec3 p; void main(){ p = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
        fragmentShader: `${SKY} uniform vec3 a, b; uniform vec2 lot; uniform float uNight, uDusk; uniform vec4 lP[${ML}]; uniform int lN; varying vec3 p; float h2(vec2 q){ return fract(sin(dot(q, vec2(12.99, 78.23))) * 43758.5); } float vn(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
          float patches(vec2 q){ return clamp((vn(mat2(0.8, 0.6, -0.6, 0.8) * q * 0.7) * 0.65 + vn(mat2(0.6, -0.8, 0.8, 0.6) * q * 2.3) * 0.35 - 0.5) * 2.6, -1.0, 1.0); }
          void main(){ vec3 c = mix(a, b, 0.5 + 0.5 * patches(p.xz)); // (no squares: soft patches, so that the speed shows)
           if (p.x < 0.0 || p.z < 0.0 || p.x > lot.x || p.z > lot.y) c = mix(a, b, 0.5) * 0.95; float g = 0.0; for (int i = 0; i < ${ML}; i++) { if (i >= lN) break; vec3 d = lP[i].xyz - p; float r = length(vec3(d.x, d.y * 0.6, d.z)), f = clamp(1.0 - r / lP[i].w, 0.0, 1.0); g += f * f * (3.0 - 2.0 * f) * (0.6 + 0.4 * max(d.y, 0.0) / max(r, 1e-3)); }
          g = min(g, 1.0); c = mix(c, vec3(0.031, 0.082, 0.212), uNight * (1.0 - g)); c = mix(c, vec3(1.0, 0.824, 0.478), uNight * g * 0.55); c = mix(c, vec3(1.0, 0.478, 0.18), uDusk);
          vec3 v = p - cameraPosition; gl_FragColor = vec4(mix(c, skyAt(normalize(vec3(v.x, 0.0, v.z))), smoothstep(25.0, 95.0, length(v))), 1.0); }` });
      const gr = new T.Mesh(new T.ShapeGeometry(sh).rotateX(Math.PI / 2), gm); gr.position.y = -0.012; extra.add(gr);
      const hemi = new T.HemisphereLight(0xffffff, 0x667755, 1.7), sun = new T.DirectionalLight(0xffffff, 1.6); sun.position.set(20, 40, 15); extra.add(hemi, sun);
      const small = new T.Group(); small.scale.setScalar(0.25); extra.add(small);      // (the crowd's units: 4 to a metre)
      // the hanging ropes, drawn here because they move: short pieces end to end, and a knot
      const RN = 18, rc = new T.Color(); rc.setRGB(0.68, 0.36, 0.07); const ropeMesh = new T.InstancedMesh(new T.CylinderGeometry(0.024, 0.024, 1, 7), new T.MeshLambertMaterial({ color: rc }), Math.max(1, world.ropes.length * RN)), knots = new T.InstancedMesh(new T.SphereGeometry(0.06, 10, 8), ropeMesh.material, Math.max(1, world.ropes.length));
      ropeMesh.frustumCulled = knots.frustumCulled = false; ropeMesh.count = world.ropes.length * RN; knots.count = world.ropes.length; extra.add(ropeMesh, knots);
      const mt = new T.Matrix4(), va = new T.Vector3(), vb = new T.Vector3(), vd = new T.Vector3(), vq = new T.Quaternion(), vs = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
      const drawRopes = () => { if (!world.ropes.length) return; world.ropes.forEach((r, i) => { va.fromArray(world.ropeAt(r, 0)); for (let k = 0; k < RN; k++) { vb.fromArray(world.ropeAt(r, r.len * (k + 1) / RN)); vd.subVectors(vb, va); const l = vd.length() || 1e-4; vq.setFromUnitVectors(UP, vd.multiplyScalar(1 / l)); mt.compose(vs.addVectors(va, vb).multiplyScalar(0.5), vq, new T.Vector3(1, l + 0.01, 1)); ropeMesh.setMatrixAt(i * RN + k, mt); va.copy(vb); } knots.setMatrixAt(i, mt.makeTranslation(va.x, va.y, va.z)); }); ropeMesh.instanceMatrix.needsUpdate = knots.instanceMatrix.needsUpdate = true; };
      // the glow round each lamp: the house's own is sized for the builder's flat view, so the game has its own, smaller further off
      let halo = null, lampsOf = null; const haloM = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: 'attribute float s; uniform float px; void main(){ gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); gl_PointSize = 2.0 * s * px / max(gl_Position.w, 0.1); gl_Position.z -= 0.0012 * gl_Position.w; }',
        fragmentShader: 'uniform float uNight; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float a = 1.0 - r; gl_FragColor = vec4(1.0, 0.824, 0.478, a * (0.55 + 0.25 * a) * clamp(uNight / 0.64, 0.0, 1.0)); }' });
      const E = o.engine, roomKey = (L, x, z) => { const c = E.roomCellsAt && E.roomCellsAt(L, x, z); return c ? L + ':' + c[0] : ''; }; let lamps = [], near = null, nearAt = 0;
      const drawSky = (camera, s, dt, H) => {
        const n = view.skyNow || { night: 0, dusk: 0 }, k = skyOf(o.time ? o.time.hour : 12, n.night, n.dusk), list = view.lights || [];
        U.uTop.value.set(...k.top); U.uHor.value.set(...k.hor); U.uSun.value.set(...k.sun); U.uMoon.value.set(...k.moon); U.uGlow.value = k.glow; U.uDark.value = k.dark; U.uNight.value = n.night; U.uDusk.value = n.dusk; U.px.value = H / 2 / Math.tan(camera.fov * Math.PI / 360);
        if (list !== lampsOf) {
          lampsOf = list; if (halo) { extra.remove(halo); halo.geometry.dispose(); halo = null; } const out = list.filter(l => !l.room).slice(0, ML); out.forEach((l, i) => U.lP.value[i].set(l.x, l.z, l.y, l.r)); U.lN.value = out.length;
          lamps = list.map(l => ({ ...l, key: l.room ? roomKey(Math.floor(l.z / E.LEVEL_H + 0.001), l.x, l.y) : '' }));
          if (list.length) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(list.flatMap(l => [l.x, l.z, l.y]), 3)); g.setAttribute('s', new T.Float32BufferAttribute(list.map(l => l.halo), 1)); halo = new T.Points(g, haloM); halo.renderOrder = 5; halo.frustumCulled = false; extra.add(halo); }
        }
        // the light on the runner: the sun, or the moon and whatever lamps are near, by the same rules as the walls round about
        const t = performance.now(); if (!near || t > nearAt) {
          nearAt = t + 120; const y = s.y + 1, L = Math.floor(y / E.LEVEL_H + 0.001), key = roomKey(L, s.x, s.z), lit = key && E.roomLit(L, s.x, s.z), half = key && !lit && E.lampLitRoom(L, s.x, s.z);
          let g = 0; lamps.forEach(l => { if (l.key !== key) return; const f = clamp(1 - Math.hypot(l.x - s.x, (l.z - y) * 0.6, l.y - s.z) / l.r, 0, 1); g += f * f * (3 - 2 * f); }); const to = { dark: lit ? 0.15 : half ? 0.55 : 1, g: Math.min(1, g) }; near = near ? { ...near, to } : { ...to, to };
        }
        const e = 1 - Math.exp(-(dt || 0) * 7); near.dark += (near.to.dark - near.dark) * e; near.g += (near.to.g - near.g) * e;
        const d = n.night * near.dark * (1 - near.g), w = clamp(n.night * (near.g * 0.7 + (near.dark < 0.3 ? 0.3 : 0)), 0, 1), r = n.dusk, c = mix3(mix3(mix3([1, 1, 1], [0.5, 0.62, 1], clamp(d * 1.4, 0, 1)), [1, 0.85, 0.6], w), [1, 0.72, 0.5], r);
        hemi.intensity = 1.7 * (1 - d * 0.95); sun.intensity = 1.6 * (1 - d * 1.15); hemi.color.setRGB(...c); sun.color.setRGB(...c); const real = sunNow(); if (real) { sun.intensity *= 0.2 + 0.8 * (d > 0.5 ? 1 : real.k); sun.position.copy(real.p); sun.position.y = Math.max(8, sun.position.y); return; } const p = k.dark > 0.5 ? k.moon : k.sun; sun.position.set(p[0] * 40, Math.max(0.35, p[1]) * 40, p[2] * 40 + 8);
      };
      /* the doors: their leaves are part of the house's own picture. The points of each leaf are found in it, and turned about the hinge as it opens */
      let leaves = [], sig = ''; const own = m => m !== extra && m.geometry && m.geometry.attributes && m.geometry.attributes.position && !m.isPoints;
      const findLeaves = () => {
        const L = world.doors, seen = new Set(); leaves = []; if (!L.length) return;
        scene.children.filter(own).forEach(m => { const g = m.geometry, p = g.attributes.position, A = p.array; if (seen.has(p)) return; seen.add(p); const n = g.attributes.normal;
          const at = L.map(() => []); for (let i = 0; i < p.count; i++) { const x = A[i * 3], y = A[i * 3 + 1], z = A[i * 3 + 2]; for (let k = 0; k < L.length; k++) { const d = L[k]; if (d.rev) { const u = x - d.c[0], v = z - d.c[1]; if (y > d.y + 0.03 && y < d.y + 2.05 && u * u + v * v < 0.185) at[k].push(i); } else { const b = d.drawn; if (b && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y > b.y0 && y < b.y1) at[k].push(i); } } }
          at.forEach((I, k) => { if (!I.length) return; const d = L[k], P0 = world.doorAt(d, d.a0), q = []; I.forEach(i => { const x = A[i * 3] - P0.o[0], z = A[i * 3 + 2] - P0.o[1], nx = n ? n.array[i * 3] : 0, nz = n ? n.array[i * 3 + 2] : 0; q.push(x * P0.u[0] + z * P0.u[1], x * P0.w[0] + z * P0.w[1], nx * P0.u[0] + nz * P0.u[1], nx * P0.w[0] + nz * P0.w[1]); }); leaves.push({ d, p, n, I, q, a: d.a0, lo: I[0], hi: I[I.length - 1] }); }); });
      };
      const setLeaf = (l, a) => { const P = world.doorAt(l.d, a), A = l.p.array, N = l.n && l.n.array, q = l.q; l.I.forEach((i, j) => { const u = q[j * 4], w = q[j * 4 + 1], nu = q[j * 4 + 2], nw = q[j * 4 + 3]; A[i * 3] = P.o[0] + P.u[0] * u + P.w[0] * w; A[i * 3 + 2] = P.o[1] + P.u[1] * u + P.w[1] * w; if (N) { N[i * 3] = P.u[0] * nu + P.w[0] * nw; N[i * 3 + 2] = P.u[1] * nu + P.w[1] * nw; } }); [l.p, l.n].forEach(b => { if (!b) return; if (b.addUpdateRange) b.addUpdateRange(l.lo * 3, (l.hi - l.lo + 1) * 3); b.needsUpdate = true; }); l.a = a; };
      /* the builder's grid (house-three.js draws it as flat lines from square to square): not while playing. Found again whenever the picture is made anew */
      let grids = [], gsig = ''; const gridOf = () => {
        const L = scene.children.filter(m => m !== extra && m.isLineSegments && m.geometry && m.geometry.attributes.position), k = L.map(m => m.geometry.id).join(); if (k === gsig) return grids; gsig = k;
        return grids = L.filter(m => { const A = m.geometry.attributes.position.array; for (let i = 0; i < A.length; i += 3) if (Math.abs(A[i + 1] - A[1]) > 1e-4 || Math.abs(A[i] - Math.round(A[i])) > 1e-4 || Math.abs(A[i + 2] - Math.round(A[i + 2])) > 1e-4) return false; return A.length > 5; });
      };
      /* curtains part and blinds roll up as their window opens: their points, moved to the side or to the top. (Three points at a time: which curtain a face belongs to is told by its middle) */
      let cloth = []; const findCloth = () => {
        const L = world.doors.flatMap(d => (d.cloth || []).map(b => ({ d, b }))), seen = new Set(); cloth = []; if (!L.length) return;
        scene.children.filter(own).forEach(m => { const g = m.geometry, p = g.attributes.position, A = p.array, N = g.attributes.normal && g.attributes.normal.array; if (seen.has(p) || g.index) return; seen.add(p);
          L.forEach(({ d, b }) => { const I = [], q = [], ax = b.h ? 0 : 2; for (let i = 0; i + 2 < p.count; i += 3) { let ok = true, mid = 0, top = 0; for (let j = i; j < i + 3 && ok; j++) { const x = A[j * 3], y = A[j * 3 + 1], z = A[j * 3 + 2]; ok = x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y > b.y0 && y < b.y1; mid += A[j * 3 + ax] - b.mid; } if (!ok) continue;
              const sd = Math.abs(mid) > 0.02 ? Math.sign(mid) : N ? -Math.sign(N[i * 3 + ax]) : 0; for (let j = i; j < i + 3; j++) { I.push(j); q.push(A[j * 3 + ax], A[j * 3 + 1], sd); } }
            if (!I.length) return; let hi = -9; for (let k = 1; k < q.length; k += 3) hi = Math.max(hi, q[k]); for (let k = 0; k < q.length; k += 9) if (Math.min(q[k + 1], q[k + 4], q[k + 7]) > hi - 0.03) q[k + 2] = q[k + 5] = q[k + 8] = 0; cloth.push({ d, b, p, I, q, hi, ax, a: 0 }); }); });
      };
      const setCloth = (l, a) => { const A = l.p.array, k = a * a * (3 - 2 * a); l.I.forEach((i, j) => { const u = l.q[j * 3], y = l.q[j * 3 + 1], sd = l.q[j * 3 + 2]; if (l.b.kind === 'curtains') { const e = l.b.mid + sd * 0.49; A[i * 3 + l.ax] = sd ? e + (u - e) * (1 - 0.73 * k) : u; } else A[i * 3 + 1] = y > l.hi - 0.08 ? y : l.hi - 0.07 - (l.hi - 0.07 - y) * (1 - 0.96 * k); }); if (l.p.addUpdateRange) l.p.addUpdateRange(l.I[0] * 3, (l.I[l.I.length - 1] - l.I[0] + 1) * 3); l.p.needsUpdate = true; l.a = a; };
      const doorsBack = () => { cloth.forEach(l => { if (l.a) setCloth(l, 0); }); leaves.forEach(l => { if (l.a !== l.d.a0) setLeaf(l, l.d.a0); }); };
      const drawDoors = () => { if (!world.doors.length) return; const s = scene.children.filter(own).map(m => m.geometry.id).join(); if (s !== sig) { sig = s; doorsBack(); findLeaves(); findCloth(); } leaves.forEach(l => { if (l.a !== l.d.a) setLeaf(l, l.d.a); }); cloth.forEach(l => { if (l.a !== l.d.a) setCloth(l, l.d.a); }); };
      const crowd = HP().crowd(T, { scene: small, max: 2, height: 7 });
      scene.add(extra);
      G = { T, view, scene, world, extra, crowd, drawRopes, drawSky, drawDoors, doorsBack, gridOf, camera: new T.PerspectiveCamera(62, 1, 0.05, 260), cam: { yaw: 0, pitch: 0.3, dist: 4.4, x: 0, y: 0, z: 0, d: 4.4 }, clock: 0, run: 0, state: 'ready', got: new Set(), save: null, last: 0, acc: 0 };
      G.dome = dome; G.field = gr; lot = { cols: S.COLS, rows: S.ROWS };
      G.start = world.pads.find(p => p.kind === 'start') || null; G.checks = world.pads.filter(p => p.kind === 'check'); G.finish = world.pads.some(p => p.kind === 'finish');
      makeRunner(); restart();
    }
    function makeRunner() { G.R = PK().runner(G.world, { look: G.look = person(), crowd: G.crowd }); G.R.on((n, d) => { if (!QUIET.has(n) && n !== G.lastMove) show(n); G.lastMove = n; }); }
    const QUIET = new Set(['Shimmy', 'Hand shimmy', 'Bar shimmy', 'Landing', 'Feet on the wall', 'Drop', 'Jump']);
    let moveT = 0; const show = (t, ms) => { moveT = performance.now() + (ms || 1100); moveEl.textContent = t; moveEl.classList.add('on'); };
    const best = () => 'parkour-best:' + (o.courseName ? o.courseName() : '');
    function restart() {
      if (G.world) G.world.doors.forEach(d => { d.a = d.to = d.a0; d.v = 0; if (!d.rev) { d.shut.off = d.a > 0.12; d.wide.off = d.a < 0.92; } });      // (every door as it was)
      let x = 1.5, z = G.world ? 1.5 : 0, y = 0, yaw = 0.6; if (G.start) { x = G.start.x; z = G.start.z; y = G.start.y; yaw = G.start.dir; } else { for (let i = 0; i < 40 && G.world.block(x, z, 0.3, 0.1, 1.8); i++) { x += 0.7; if (x > o.engine.state.COLS) { x = 1.5; z += 1; } } }
      y = G.world.ground(x, z, 0.1, y + 0.4).y; G.save = { x, y, z, yaw }; G.got.clear(); G.clock = 0; G.state = 'ready'; G.lastMove = ''; put(G.save); hud();
    }
    function put(s) { G.R.place(s.x, s.y, s.z, s.yaw); G.cam.yaw = s.yaw; G.cam.pitch = 0.28; G.cam.x = s.x; G.cam.y = s.y + 1.3; G.cam.z = s.z; }
    function back() { put(G.save); show('📍 Back to the checkpoint'); }
    const fmt = t => (t >= 60 ? Math.floor(t / 60) + ':' + String((t % 60).toFixed(2)).padStart(5, '0') : t.toFixed(2));
    function hud() {
      let b = 0; try { b = +localStorage.getItem(best()) || 0; } catch (e) { /* private mode */ }
      timeEl.textContent = fmt(G.clock); subEl.textContent = [G.checks.length ? `🟡 ${G.got.size}/${G.checks.length}` : '', b && G.finish ? `🏆 ${fmt(b)}` : '', !G.start && !G.finish ? 'Free run' : ''].filter(Boolean).join('  ');
    }
    function pads() {
      const s = G.R.S; for (const p of G.world.pads) {
        const on = s.x > p.x0 - 0.15 && s.x < p.x1 + 0.15 && s.z > p.z0 - 0.15 && s.z < p.z1 + 0.15 && Math.abs(s.y - p.y) < 0.5;
        if (p.kind === 'start') { if (G.state === 'ready' && !on) { G.state = 'run'; } }
        else if (on && p.kind === 'check' && !G.got.has(p)) { G.got.add(p); G.save = { x: p.x, y: p.y, z: p.z, yaw: p.dir }; show('🟡 Checkpoint!'); hud(); }
        else if (on && p.kind === 'finish' && G.state === 'run') {
          if (G.got.size < G.checks.length) { if (!G.told) show('🟡 ' + (G.checks.length - G.got.size) + ' to go', 1600); G.told = true; } else { G.state = 'done'; let b = 0; try { b = +localStorage.getItem(best()) || 0; if (!b || G.clock < b) localStorage.setItem(best(), String(G.clock)); } catch (e) { /* private mode */ } show(!b || G.clock < b ? `🏁 ${fmt(G.clock)} · New best!` : `🏁 ${fmt(G.clock)}`, 5000); hud(); }
        } else if (!on && p.kind === 'finish') G.told = false;
      }
    }
    const HINT = { wallrope: '<b>W S</b> climb up, down · <b>Shift + S</b> rappel · <b>A D</b> run on the wall, one way and then the other, to swing higher · <b>Space</b> side eject · <b>S + Space</b> back eject · <b>X</b> drop', hang: '<b>A D</b> shimmy · <b>W</b> climb up · <b>S</b> climb down · <b>S + Space</b> or <b>F</b> back eject · <b>A D + Space</b> side eject · <b>X</b> let go', bar: '<b>A D</b> shimmy · <b>W</b> pull up / next bar · hold <b>Space</b> to swing, release to fly off · <b>X</b> let go', ropebar: '<b>A D</b> shimmy · <b>C</b> crawl under it · <b>W</b> pull up · hold <b>Space</b> to swing, release to fly off · <b>X</b> let go', rope: '<b>W S</b> climb · hold <b>Space</b> to swing, release to fly off · <b>A D</b> turn · <b>X</b> drop', barswing: 'hold <b>Space</b> to swing higher · release to fly off · <b>X</b> drop', under: '<b>W S</b> crawl along · <b>Space</b> up on top · <b>C</b> hang by the hands · <b>X</b> let go', climb: '<b>W A S D</b> climb · <b>Space</b> jump back · <b>X</b> let go', pole: '<b>W S</b> up, down · <b>A D</b> round it · <b>Space</b> jump off', balance: '<b>W S</b> walk along · <b>Space</b> jump · <b>X</b> hang from it · <b>C</b> crawl under it (ropes)', gap: '<b>W S</b> sidle on, back', flatover: '<b>C</b> crouch, to sidle on under it', flat: '<b>A D</b> sidle along, on round a corner · <b>C</b> crouch or stand · <b>F</b> turn round, or step away · <b>X</b> lower from a ledge · <b>S + Space</b> jump off', sidle: '<b>A D</b> along the ledge · <b>F</b> back to the wall · <b>S + Space</b> jump back · <b>X</b> hang from it', wallrun: '<b>Space</b> jump off the wall', air: '<b>Space</b> by a wall: bounce off · hold <b>C</b>: land in a roll', swim: '<b>W A S D</b> swim · <b>Shift</b> front crawl · swim at the side to climb out', winopen: '<b>F</b> open the window', winshut: '<b>Space</b> climb through the window, or run at it to jump through · <b>F</b> close it', open: '<b>F</b> open it, or just walk into it', shut: '<b>F</b> close it', stairs: '<b>W A S D</b> up and down the stairs · <b>Shift</b> two at a time', ground: '<b>W A S D</b> move · <b>Shift</b> run · <b>Space</b> jump · <b>C</b> crouch / slide · <b>X</b> lower from an edge · <b>F</b> by a wall: back to it' };
    let hint = ''; const quality = makeQuality();
    function frame(now) {
      if (!open || !G) return; G.raf = requestAnimationFrame(frame);
      if (G.last) quality.tick(now - G.last); const dt = Math.min(0.05, (now - (G.last || now)) / 1000); G.last = now; padRead(dt); if (!open || !G) return; if (helpEl.hidden) advance(dt); render(dt);
      if (moveT && now > moveT) { moveEl.classList.remove('on'); moveT = 0; }
    }
    function advance(dt) {
      const x = clamp(held.right - held.left + stick.x + pad.x, -1, 1), y = clamp(held.up - held.down + stick.y + pad.y, -1, 1), inp = { x, y, cam: G.cam.yaw, run: !!held.run || touchRun || !!pad.run, crouchHeld: !!held.crouch || !!pad.crouch, jumpHeld: !!held.jump || !!pad.jump, jump: !!hit.jump, crouch: !!hit.crouch, prone: !!hit.prone, drop: !!hit.drop, eject: !!hit.eject, emote: hit.emote };
      for (const k in hit) delete hit[k]; G.acc += dt; const h = 1 / 120; let n = 0;
      while (G.acc >= h && n++ < 8) { G.R.step(h, inp); G.acc -= h; inp.jump = inp.crouch = inp.prone = inp.drop = inp.eject = false; inp.emote = null; if (G.state === 'run') G.clock += h; }
      if (!n) Object.assign(hit, Object.fromEntries(['jump', 'crouch', 'prone', 'drop', 'eject'].filter(k => inp[k]).map(k => [k, true])));      // (no step this frame: kept for the next)
      if (G.acc > 0.1) G.acc = 0; pads(); if (G.state === 'run') timeEl.textContent = fmt(G.clock);
      const s = G.R.S; if (s.y < -8 || Math.hypot(s.x - lot.cols / 2, s.z - lot.rows / 2) > (skyOn() ? 45 : 95) + Math.hypot(lot.cols, lot.rows) / 2) back();
      const m = s.mode, k = m === 'hang' || m === 'reach' ? (e => e.bar ? e.m === 'pkrope' ? 'ropebar' : 'bar' : 'hang')(G.R.D.e || G.R.D.q.e) : m === 'ground' ? (q => q ? (q.d.win && !q.d.low ? 'win' : '') + (q.d.to > 0.5 ? 'shut' : 'open') : G.R.S.stair ? 'stairs' : 'ground')(G.R.doorNear()) : m === 'flat' && G.R.D.over ? 'flatover' : m === 'flat' && G.R.D.kind === 'gap' ? 'gap' : HINT[m] ? m : hint || 'ground'; if (k !== hint) { hint = k; keysEl.innerHTML = usePad() ? padHint(HINT[k]) : HINT[k]; const dr = /^(win)?(open|shut)$/.test(k) ? k.slice(0, 3) === 'win' ? 'win' : 'door' : '', b = $('[data-k="eject"]'); if (b.dataset.d !== String(dr)) { b.dataset.d = String(dr); b.innerHTML = dr === 'win' ? '<span>🪟</span>Window' : dr ? '<span>🚪</span>Door' : '<span>↩️</span>Back'; } }
    }
    /* with a real sky: the sky and the land first, then the course over them, then the rain. The game's own sky and field are for when it is off */
    const skyOn = () => !!SK && SK.place.on, sunNow = () => skyOn() && place3d ? place3d.sun : null;
    function skyFrame(dt) {
      const on = skyOn(); if (G.dome.visible === on) { G.dome.visible = G.field.visible = !on; G.camera.near = on ? 0.08 : 0.05; G.camera.far = on ? 60000 : 260; G.camera.updateProjectionMatrix(); } if (!on) return null;
      if (!place3d) place3d = SK.create(G.T, renderer); place3d.frame(G.camera, dt, o.time ? o.time.hour : 12, lot, (x, y, z) => G.world.room(x, z, 0.03, y) < 30); return place3d;
    }
    function render(dt) {
      const c = G.cam, s = G.R.S, T = G.T, tall = s.mode === 'swim' ? 1.75 : s.mode === 'under' ? 1.0 : s.mode === 'ground' && s.stance === 'prone' ? 0.6 : s.mode === 'flat' && s.stance === 'crouch' ? 1.05 : 1.35, idle = performance.now() - lookAt > 900;
      c.yaw = wrap(c.yaw + (held.e - held.q) * 2.2 * dt);
      // the view swings round behind: to the wall when holding on to something, slowly after the runner otherwise
      if (idle && !held.q && !held.e) { const fix = /hang|reach|climb|sidle|under|rope|barswing|flat/.test(s.mode), wr = s.mode === 'wallrope' && G.R.D.n, fl = s.mode === 'flat' && G.R.D, d = fl && fl.kind === 'gap' ? wrap(Math.atan2(fl.n[0] * (fl.way || 1), -fl.n[1] * (fl.way || 1)) - c.yaw) : wr ? wrap(Math.atan2(-wr[1], -wr[0]) - c.yaw) : wrap(s.yaw + (s.mode === 'under' || fl ? Math.PI : 0) - c.yaw), v = fix ? 3.2 : s.speed > 1 && Math.abs(d) < 2.4 && s.mode !== 'vault' ? Math.min(1.5, s.speed * 0.32) : 0; c.yaw = wrap(c.yaw + d * Math.min(1, v * dt)); }
      const e = 1 - Math.exp(-dt * 12), ey = 1 - Math.exp(-dt * 8); c.x += (s.x - c.x) * e; c.z += (s.z - c.z) * e; c.y += (s.y + tall - c.y) * ey;
      const cp = Math.cos(c.pitch), dx = -Math.cos(c.yaw) * cp, dy = Math.sin(c.pitch), dz = -Math.sin(c.yaw) * cp;
      const thin = b => b.x1 - b.x0 < 0.14 && b.z1 - b.z0 < 0.14 || b.y1 - b.y0 < 0.14 && (b.x1 - b.x0 < 0.14 || b.z1 - b.z0 < 0.14), hitB = G.world.ray(c.x, c.y, c.z, dx, dy, dz, c.dist + 0.3, thin);
      let d = hitB ? Math.max(0.7, hitB.t - 0.25) : c.dist; if (dy < 0) d = Math.min(d, Math.max(0.6, (c.y - 0.2) / -dy)); c.d += (d - c.d) * (d < c.d ? 1 - Math.exp(-dt * 25) : 1 - Math.exp(-dt * 4));
      const W = el.clientWidth, H = el.clientHeight, pr = Math.max(0.6, Math.min(2, devicePixelRatio || 1) * quality.scale); if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr); const q = renderer.getSize(new T.Vector2()); if (q.x !== W || q.y !== H) renderer.setSize(W, H, false);
      const asp = W / Math.max(1, H); if (W && H && G.camera.aspect !== asp) { G.camera.aspect = asp; G.camera.updateProjectionMatrix(); }      // (each time it is played there is a new camera, the window the same)
      G.camera.position.set(c.x + dx * c.d, Math.max(0.15, c.y + dy * c.d), c.z + dz * c.d); G.camera.lookAt(c.x, c.y, c.z); G.camera.updateMatrixWorld(); const sky = skyFrame(dt);
      G.crowd.begin(); G.crowd.draw(G.look, G.R.draw()); G.crowd.end(G.camera, renderer); G.drawRopes(); G.drawDoors(); G.drawSky(G.camera, s, dt, H * pr);
      const off = G.gridOf().concat(G.view.halos || []).filter(m => m.visible); off.forEach(m => { m.visible = false; }); if (sky) sky.before(G.camera); renderer.render(G.scene, G.camera); if (sky) sky.after(G.camera); off.forEach(m => { m.visible = true; });      // (the builder's own picture keeps them)
    }
    async function play() {
      const view = o.getView(); if (!view) return false; if (open) return true;
      if (o.onOpen) await o.onOpen(); el.hidden = false; open = true; document.documentElement.style.overflow = 'hidden'; if (matchMedia('(pointer:coarse)').matches) el.classList.add('touch'); letGo(); hint = ''; clockIn();
      build(view); if (!seenHelp) { showHelp(true); seenHelp = true; } else canvas.focus({ preventScroll: true }); G.last = 0; quality.start(); G.raf = requestAnimationFrame(frame); return true;
    }
    function close() {
      if (!open) return; if (fsNow()) full(); open = false; el.hidden = true; clockOut(); skyEl.hidden = true; $('[data-a="sky"]').setAttribute('aria-expanded', 'false'); document.documentElement.style.overflow = ''; if (document.pointerLockElement) document.exitPointerLock(); cancelAnimationFrame(G.raf); helpEl.hidden = true;
      G.doorsBack(); G.scene.remove(G.extra); G.extra.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); G = null; letGo(); if (o.onClose) o.onClose();
    }
    return { play, close, el, inputs: INPUTS, get input() { return input; }, set input(v) { setInput(v); }, get padName() { const g = padFound(); return g ? g.id || 'Gamepad' : ''; }, get open() { return open; }, get game() { return G; }, get quality() { return quality; }, get sky() { return place3d; }, _: { advance, render, held, hit, showHelp, padRead } };
  }
  /* How finely the picture is drawn: as finely as the screen shows, or less when the frames come too slowly (under about 46 a second), and finer again
     when they have been quick for a while. If it doesn't help (the slowness is somewhere else, or the screen itself is slow) it goes back and leaves it for half a minute, then for longer.
     tick(ms since the last frame), about once a second it decides; scale: 1 to 0.5 */
  function makeQuality() {
    const STEPS = [1, 0.85, 0.7, 0.6, 0.5]; let i, W, sum, warm, good, wait, was, from, dull, hold, rest, trial;
    const start = () => { i = 0; W = []; sum = 0; warm = 1200; good = 0; wait = 4000; was = 0; from = 0; dull = 0; hold = 0; rest = 30000; trial = false; }; start();
    function tick(ms) {
      if (ms > 250) { W = []; sum = 0; return; }      // (the page was away)
      if (warm > 0) { warm -= ms; return; } if (hold > 0) { hold -= ms; return; }
      W.push(ms); sum += ms; if (sum < 1000) return; W.sort((a, b) => a - b); W.length = Math.max(1, Math.ceil(W.length * 0.9)); const m = W.reduce((a, b) => a + b, 0) / W.length, T = sum; W = []; sum = 0;      // (without the odd long one)
      if (m > 21.5) {
        good = 0; if (trial) { trial = false; i++; wait = Math.min(60000, wait * 3); was = 0; return; }
        if (was && m > was * 0.93) { if (++dull > 1) { i = from; hold = rest; rest = Math.min(240000, rest * 2); dull = was = 0; return; } } else { dull = 0; from = i; }
        if (i < STEPS.length - 1) { was = m; i = Math.min(STEPS.length - 1, i + (m > 35 ? 2 : 1)); } else was = 0;
      } else { trial = false; was = 0; dull = 0; if (m < 18.2 && i > 0) { good += T; if (good >= wait) { good = 0; i--; trial = true; } } else good = 0; }
    }
    return { tick, start, get scale() { return STEPS[i]; } };
  }
  global.HouseParkourGame = { create, person, makeQuality };
})(window);
