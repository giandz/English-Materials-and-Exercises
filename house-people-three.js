/* ══════════════════════════════════════════════════════════════════════════
   house-people-three.js — a light crowd for the 3D city: the people of
   house-character-three.js, simplified. Same build (the same bone lengths, in
   the same proportions), the same walk, toon shading and outline, skin and hair
   colours, but with far fewer parts, a plain face (two eyes and a smile), no
   head textures and nothing else to load. Everyone is drawn with five draw
   calls, however many there are.

     const P = HousePeople3D.crowd(THREE, { scene, max: 300, height: 7 });
     P.begin();
     P.draw(look, { x, y, z, yaw, phase, stride, pose, t, scale });   // once for each person, every frame
     P.end(camera, renderer);

   look   HousePeople3D.look(seed, { shirt, hair })  who they are: worked out once, always the
          same for the same number; shirt and hair colours can be given
          HousePeople3D.person(spec)  one person as described (the walker of house-drive.js, see
          its readCharacter): clothes, hair, hat, glasses and beard of a character file, simplified
   yaw    radians, as the map turns
   run    true or left out: walking up to stride 1, jogging about 1.25–1.45, running from 1.65 (false: walking, whatever the stride): 0 = +x, π/2 = +z
   phase  the walk cycle (radians); stride 0 (standing) … 1 (walking) … 1.35 (jogging) … 1.8 (running)
   bank   radians: the whole body tipped over sideways about its forward axis (+: the head goes over to its left), about bankY px up
   pose   null · 'hail' (one arm up) · 'talk' (hands moving) · 'sit' (on a seat: thighs level, hands in the lap; y the floor)
          🏊 swimming (y: the water's surface): 'tread' (upright, treading water: the legs beating round, the hands sculling),
          'breast' (breaststroke: lying in the water, the frog kick and the arms' sweep, by phase), 'crawl' (front crawl:
          flat out, the flutter kick and the arms going round, by phase)
          🧎 'crouch' (knees bent deep, leaning in; with a stride: crouch-walking) · 'prone' (lying on the front, on the
          elbows; with a stride: the military crawl, a knee and the other elbow drawn up in turn)
          🦘 'jump' (in the air, y: how high: air 0–1 through the jump, leap true: legs split, as from a walk or a run;
          else a hop: the knees drawn up, the arms up; ground: where the shadow falls) · 'roll' (a forward roll, tucked: roll, the turn so far, radians)
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const SKIN = ['#f7e0d2', '#f0cdb0', '#deb08a', '#bf8a5e', '#8e5d3d', '#553625'];
  const HAIR = ['#17120f', '#2e1f18', '#46301f', '#5e4128', '#9a7648', '#d6b77c', '#b5551f', '#9a9a98'];
  const TOP = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00897b', '#f5f5f5', '#37474f', '#ec407a'];
  const LEGS = ['#000066', '#37474f', '#212121', '#6d4c41', '#cccc66', '#455a64', '#1a3c5e'];
  const RIG_LIST = [
    ['y', 'Hips height', 'Body', -260, 300], ['z', 'Hips forward', 'Body', -250, 250], ['x', 'Hips sideways', 'Body', -200, 200],
    ['pitch', 'Body pitch (+ forward)', 'Body', -180, 540], ['turn', 'Body turn', 'Body', -180, 180],
    ['torso', 'Trunk flexion (+ forward)', 'Trunk', -90, 150], ['curl', 'Spine curl (+ forward)', 'Trunk', -60, 110],
    ['neck', 'Neck flexion (+ chin down)', 'Head', -90, 90], ['head', 'Head nod (+ down)', 'Head', -60, 60]];
  [['R', 'Right'], ['L', 'Left']].forEach(([k, n]) => RIG_LIST.push(
    ['shFlex' + k, 'Shoulder flexion (+ forward)', n + ' arm', -180, 200], ['shAbd' + k, 'Shoulder abduction (+ out)', n + ' arm', -90, 180],
    ['armRot' + k, 'Arm rotation (+ elbow out)', n + ' arm', -180, 180], ['elbow' + k, 'Elbow flexion', n + ' arm', -10, 178]));
  [['R', 'Right'], ['L', 'Left']].forEach(([k, n]) => RIG_LIST.push(
    ['hipFlex' + k, 'Hip flexion (+ forward)', n + ' leg', -120, 178], ['hipAbd' + k, 'Thigh abduction (+ out)', n + ' leg', -60, 120],
    ['legRot' + k, 'Leg rotation (+ knee out)', n + ' leg', -120, 120], ['knee' + k, 'Knee flexion', n + ' leg', -10, 178],
    ['ankle' + k, 'Ankle (+ toes down)', n + ' leg', -60, 100], ['footOut' + k, 'Foot turn-out', n + ' leg', -30, 90]));
  const SHOE = ['#212121', '#f5f5f5', '#663300', '#c62828'];
  const FULL = 405;                         // px: an average person in the character files
  const LIN = {};
  const lin = hex => LIN[hex] || (LIN[hex] = (n => [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }))(parseInt(hex.slice(1), 16)));

  function look(seed, o) {
    let s = (seed * 2654435761) >>> 0; o = o || {};
    const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296, pick = a => a[Math.floor(rnd() * a.length)];
    rnd(); rnd();
    const fem = rnd() < 0.5, kid = rnd() < 0.1, skin = pick(SKIN), hair = o.hair || pick(HAIR), w = 0.92 + rnd() * 0.24;
    const L = { fem, kid, w, size: kid ? 0.74 : 0.94 + rnd() * 0.12, skin: lin(skin), hair: lin(hair), shirt: lin(o.shirt || pick(TOP)), legs: lin(pick(LEGS)), shoe: lin(pick(SHOE)) };
    const r = rnd();
    L.bottom = o.bottom || (fem ? (r < 0.22 ? 'dress' : r < 0.45 ? 'skirt' : r < 0.6 ? 'shorts' : 'trousers') : (r < 0.25 ? 'shorts' : 'trousers'));
    L.sleeve = rnd() < 0.4;                                         // long sleeves
    L.style = pick(fem ? ['long', 'bob', 'bun', 'tail', 'long', 'afro'] : ['short', 'short', 'crew', 'afro', 'bald', 'short']);
    if (rnd() < 0.15) { L.cap = lin(pick(TOP)); if (L.style === 'bun' || L.style === 'afro') L.style = 'short'; }
    L.bag = rnd() < 0.18 ? lin(pick(['#cc6600', '#1a3c5e', '#37474f', '#8e24aa'])) : null;
    return L;
  }
  /* the skirt of a dress, a skirt or a coat: how far down from the hips it goes (0: none) */
  const hemOf = L => L.hem != null ? L.hem : L.bottom === 'dress' ? 74 : L.bottom === 'skirt' ? 58 : 0;

  /* spec: { fem, kid, size, w, skin, hair, style, beard, hat: { kind, col }, glasses: { col }, bag, scarf, tie,
     upper: { col, arm (how much of the arm it covers, 0 … 1), bare ('top': a band across the chest, 'belly': a crop top), hem (how far it
     hangs below the hips), hood }, lower: { col, leg: 'long' | 'short' | 'bare', hem }, shoe: { col, boot } }; colours as #rrggbb */
  function person(q) {
    const c = h => (h ? lin(h) : null), u = q.upper || {}, l = q.lower || {}, s = q.shoe || {};
    return { fem: !!q.fem, kid: !!q.kid, w: q.w || 1, size: q.size || 1, skin: c(q.skin || '#deb08a'), hair: c(q.hair || '#2e1f18'), shirt: c(u.col || '#5d6b7a'), legs: c(l.col || '#5d6b7a'), shoe: c(s.col || q.skin || '#deb08a'),
      boot: !!s.boot, bottom: l.leg === 'short' ? 'shorts' : 'trousers', bareLegs: l.leg === 'bare', arm: u.arm == null ? 0.5 : u.arm,
      /* how much of each limb the clothes cover, as house-character-three.js has it: the upper arm (a T-shirt half of it), the
         forearm, the thigh (shorts a little over half of it), the shin */
      armCov: u.arm == null ? 0.5 : Math.min(1, u.arm), foreCov: u.fore != null ? u.fore : (u.arm || 0) >= 1 ? 1 : 0,
      thighCov: l.thigh != null ? l.thigh : l.leg === 'short' ? 0.6 : l.leg === 'bare' ? 0 : 1, shinCov: l.shin != null ? l.shin : l.leg === 'short' || l.leg === 'bare' ? 0 : 1, bare: u.bare || null, hood: !!u.hood,
      hem: Math.max(u.hem || 0, l.hem || 0), hemTop: (u.hem || 0) > (l.hem || 0), hipTop: !!u.onepiece || (u.hem || 0) > 50, style: q.style || 'short', beard: q.beard || null, hat: q.hat ? { kind: q.hat.kind, col: c(q.hat.col) } : null,
      glasses: q.glasses ? c(q.glasses.col) : null, bag: c(q.bag), scarf: c(q.scarf), tie: c(q.tie) };
  }

  /* ── the default clips (made in walker-keyframes-3d.html): keyframes, [frame, value] each track, linear between them ──
     ninja (crouching still), squat (crouching still, hands down), proneLow · proneHigh (lying still on the front, slow
     and fast), run (one step, mirrored for the other: alternate), diveRoll (the dive roll, from the last crouch before
     take-off). The crowd draws them in place of its own poses: crouching or lying still, and running; the walker editor
     opens them as its presets. HousePeople3D.clipPose(name, frame) → the rig at that frame (frames at the clip's fps). */
  const CLIPS = {"ninja":{"fps":60,"length":30,"loop":true,"tracks":{"y":[[0,58]],"z":[[0,0]],"x":[[0,0]],"pitch":[[0,0]],"turn":[[0,0]],"torso":[[0,26]],"curl":[[0,28]],"neck":[[0,-5]],"head":[[0,-26.5]],"shFlexR":[[0,80.5]],"shAbdR":[[0,36.5]],"armRotR":[[0,-90]],"elbowR":[[0,107.5]],"shFlexL":[[0,52.5]],"shAbdL":[[0,-15.5]],"armRotL":[[0,129]],"elbowL":[[0,-5.5]],"hipFlexR":[[0,103.5]],"hipAbdR":[[0,19]],"legRotR":[[0,-36]],"kneeR":[[0,126]],"ankleR":[[0,0]],"footOutR":[[0,24]],"hipFlexL":[[0,74]],"hipAbdL":[[0,23]],"legRotL":[[0,-6.5]],"kneeL":[[0,152.5]],"ankleL":[[0,31]],"footOutL":[[0,-30]]}},"squat":{"fps":60,"length":30,"loop":true,"tracks":{"y":[[0,58]],"z":[[0,0]],"x":[[0,0]],"pitch":[[0,0]],"turn":[[0,0]],"torso":[[0,22.5]],"curl":[[0,36]],"neck":[[0,-21.5]],"head":[[0,-7.5]],"shFlexR":[[0,50]],"shAbdR":[[0,1.34]],"armRotR":[[0,0]],"elbowR":[[0,22.5]],"shFlexL":[[0,50]],"shAbdL":[[0,1.34]],"armRotL":[[0,0]],"elbowL":[[0,22.5]],"hipFlexR":[[0,120]],"hipAbdR":[[0,39.82]],"legRotR":[[0,-32.66]],"kneeR":[[0,142.38]],"ankleR":[[0,0]],"footOutR":[[0,50]],"hipFlexL":[[0,120]],"hipAbdL":[[0,39.82]],"legRotL":[[0,-32.66]],"kneeL":[[0,142.38]],"ankleL":[[0,0]],"footOutL":[[0,50]]}},"proneLow":{"fps":60,"length":30,"loop":true,"tracks":{"y":[[0,24]],"z":[[0,0]],"x":[[0,0]],"pitch":[[0,89.5]],"turn":[[0,0]],"torso":[[0,0]],"curl":[[0,0]],"neck":[[0,-8.5]],"head":[[0,-55.5]],"shFlexR":[[0,164.5]],"shAbdR":[[0,16.63]],"armRotR":[[0,-75]],"elbowR":[[0,56]],"shFlexL":[[0,165]],"shAbdL":[[0,16.5]],"armRotL":[[0,-79]],"elbowL":[[0,54.5]],"hipFlexR":[[0,9]],"hipAbdR":[[0,15]],"legRotR":[[0,78]],"kneeR":[[0,32]],"ankleR":[[0,0]],"footOutR":[[0,90]],"hipFlexL":[[0,12.61]],"hipAbdL":[[0,50]],"legRotL":[[0,77]],"kneeL":[[0,92]],"ankleL":[[0,24]],"footOutL":[[0,90]]}},"proneHigh":{"fps":60,"length":30,"loop":true,"tracks":{"y":[[0,56]],"z":[[0,0]],"x":[[0,0]],"pitch":[[0,88]],"turn":[[0,0]],"torso":[[0,0]],"curl":[[0,0]],"neck":[[0,-19.5]],"head":[[0,-43]],"shFlexR":[[0,114.5]],"shAbdR":[[0,-2]],"armRotR":[[0,-20]],"elbowR":[[0,64]],"shFlexL":[[0,131]],"shAbdL":[[0,-7.5]],"armRotL":[[0,-52]],"elbowL":[[0,43]],"hipFlexR":[[0,31.5]],"hipAbdR":[[0,24.58]],"legRotR":[[0,66]],"kneeR":[[0,69]],"ankleR":[[0,0]],"footOutR":[[0,90]],"hipFlexL":[[0,33.42]],"hipAbdL":[[0,24.58]],"legRotL":[[0,27.86]],"kneeL":[[0,46.5]],"ankleL":[[0,0.5]],"footOutL":[[0,90]]}},"run":{"fps":30,"length":9,"loop":true,"travel":27,"alternate":"mirror","tracks":{"y":[[0,143],[1,139.11],[2,134.12],[3,129.93],[4,126],[5,129.95],[6,134.17],[7,136.64],[8,137.23],[9,143]],"z":[[0,0]],"x":[[0,0]],"pitch":[[0,3.5]],"turn":[[0,0]],"torso":[[0,30],[1,27],[2,27],[3,27],[4,26],[5,27],[6,27],[7,27],[8,27],[9,30]],"curl":[[0,0]],"neck":[[0,-9.5],[1,-6],[2,-6],[4,3],[5,-1.5],[6,-1.5],[7,-1.5],[8,-4],[9,-1.5]],"head":[[0,-21],[1,-21]],"shFlexR":[[0,0.04],[1,22.5],[2,45.5],[3,48.5],[4,70.5],[5,59.5],[6,48],[7,28.96],[8,15.43],[9,0.04]],"shAbdR":[[0,7],[4,13]],"armRotR":[[0,1.58],[4,-22.5],[5,-15.5]],"elbowR":[[0,84.73],[6,94.5]],"shFlexL":[[0,0.04],[1,-15.35],[2,-28.89],[3,-38.93],[4,-44.28],[5,-44.28],[6,-38.93],[7,-28.89],[8,-15.35],[9,0.04]],"shAbdL":[[0,7]],"armRotL":[[0,1.58]],"elbowL":[[0,84.73]],"hipFlexR":[[0,33.5],[1,20.5],[2,4.51],[3,-13.5],[4,-44],[5,-29],[6,-0.5],[7,22.5],[8,50],[9,68]],"hipAbdR":[[0,-0.3],[1,-0.33],[2,-0.37],[3,-0.4],[4,-0.44],[5,-0.47],[6,-0.51],[7,-0.54],[8,-0.58],[9,-0.61]],"legRotR":[[0,0.22],[1,0.11],[2,0],[3,-0.12],[4,-0.23],[5,-0.35],[6,-0.07],[7,0.22],[8,0.5],[9,0.78]],"kneeR":[[0,93.5],[1,89.5],[2,76.59],[3,57.63],[4,37],[5,78],[6,114],[7,111.5],[8,124.3],[9,111.5]],"ankleR":[[0,-29],[2,28.5],[3,31.5],[4,34.5],[5,40.5],[6,37],[7,49.5],[8,46.89],[9,17.5]],"footOutR":[[0,0]],"hipFlexL":[[0,51.79],[1,88],[2,90],[3,91],[4,82.5],[5,72.71],[6,70],[7,62.75],[8,49.79],[9,42]],"hipAbdL":[[0,-0.61],[1,1.5],[2,0.19],[3,0.12],[4,0.05],[5,-0.02],[6,-0.09],[7,-0.16],[8,-0.23],[9,-0.3]],"legRotL":[[0,0.78],[1,0.72],[2,0.66],[3,0.6],[4,0.54],[5,0.48],[6,0.41],[7,0.35],[8,0.28],[9,0.22]],"kneeL":[[0,132],[1,123.68],[2,99.5],[3,91.5],[4,86.5],[5,63.81],[6,86.5],[7,88.45],[8,89.26],[9,94]],"ankleL":[[0,31.51],[1,0.5],[2,-26.5],[3,12.5],[4,15.5],[5,-1.67],[6,0],[7,0],[8,0],[9,5]],"footOutL":[[0,0]]}},"diveRoll":{"fps":60,"length":95,"loop":true,"travel":13.03,"tracks":{"y":[[0,103.0],[1,104.51],[2,108.31],[3,113.74],[5,128.38],[7,145.25],[8,150.78],[10,149.47],[13,143.96],[16,134.77],[19,122.14],[23,117.98],[26,112.39],[30,102.42],[35,88.06],[36,110],[37,139],[38,169.88],[39,169],[40,155],[41,134.43],[42,95.45],[43,75.77],[44,67],[46,43],[47,33],[48,26],[49,23],[50,23],[51,23],[53,22],[54,22],[55,20],[56,19],[57,17],[58,17],[59,16],[60,16],[61,16],[62,26],[63,36],[64,36.24],[65,42],[66,43.87],[67,55],[69,66.1],[70,70],[71,81],[72,83.47],[73,83.34],[74,84.33],[75,90],[76,92],[77,91],[78,95.17],[79,96],[80,99],[81,101.55],[82,105.62],[83,107.15],[84,109.81],[86,106.75],[87,102.98],[88,102.83],[89,103.81],[90,104],[91,105],[92,104],[93,104],[94,109],[95,103.0]],"z":[[0,0.0],[1,5.39],[2,8.57],[3,10.01],[7,10.59],[8,12.89],[12,29.01],[15,39.56],[19,51.5],[23,61.2],[29,71.89],[36,79.3],[38,83.38],[39,86.55],[41,94.77],[47,126.46],[50,140.45],[52,147.2],[53,149.59],[54,151.25],[56,152.22],[58,150.04],[59,147.78],[61,141.09],[63,131.81],[65,120.4],[69,93.65],[70,91.57],[71,87.97],[86,32.25],[95,0.0]],"x":[[0,0]],"pitch":[[0,0.0],[1,1.85],[2,6.97],[3,14.62],[6,43.54],[7,51.55],[8,56.63],[11,60.95],[20,72.03],[25,78.5],[26,80],[27,81.5],[29,84.5],[30,86.5],[32,91],[34,94],[35,95.1],[36,101.5],[37,107.5],[38,115.88],[39,124.65],[40,132.62],[41,140.23],[42,148.73],[43,154.93],[44,163.43],[45,170.87],[46,179.12],[47,186.53],[48,197.16],[52,229.25],[60,290.94],[62,309],[63,320],[64,330],[65,351],[66,353.43],[67,363],[68,372.5],[69,379.07],[70,386.5],[71,394],[72,394.96],[73,393.49],[74,392.5],[75,393.5],[76,391.56],[77,390.49],[78,387.5],[79,372.42],[81,367.6],[84,363.44],[85,360.9],[88,359.91],[95,360.0]],"turn":[[0,0.0]],"torso":[[0,45.0],[1,43.24],[2,38.56],[3,31.88],[5,16.15],[6,8.92],[7,3.33],[8,0.3],[9,0],[35,0],[36,1.2],[37,6.38],[39,22.16],[40,29.07],[41,34.01],[42,36.98],[43,38.2],[45,39.5],[55,39.34],[56,37.99],[60,37.93],[61,36.21],[62,33.3],[66,17.11],[67,13.65],[68,11.08],[69,9.71],[71,10.02],[73,12.32],[75,16.37],[82,35.85],[84,40.55],[86,43.79],[88,45],[95,45.0]],"curl":[[0,0.0],[35,0],[36,1.25],[37,6.72],[38,15.16],[40,35.34],[41,44.42],[42,51.13],[43,54.32],[44,54.43],[47,49],[57,49],[58,54.43],[59,54.43],[60,53.85],[61,50.58],[62,45.05],[63,37.98],[66,14.33],[67,7.77],[68,2.89],[69,0.28],[95,0.0]],"neck":[[0,16.01],[1,15.42],[2,12.65],[3,8.32],[5,-2.33],[6,-7.87],[7,-11.91],[8,-14.11],[9,-14.32],[24,20],[30,33.5],[33,40.5],[34,41.99],[35,32],[36,35.5],[37,40.1],[38,47.21],[40,64.21],[41,67.31],[42,72.97],[43,75.65],[44,64.5],[45,44.5],[46,42.55],[47,40.09],[54,40.03],[55,48.64],[56,31.3],[60,31.27],[61,29.89],[62,27.56],[67,11.87],[68,9.81],[69,13.5],[75,9.55],[79,13.82],[81,14.84],[82,14.43],[85,11.37],[87,11.27],[88,12.35],[91,17.48],[93,19],[95,16.01]],"head":[[0,-12.52],[4,-4.33],[5,-2.91],[7,-0.56],[9,0],[24,17],[34,26],[35,22.5],[36,25],[44,24.99],[45,2.46],[46,2.46],[47,-0.04],[71,-0.07],[75,-1.41],[82,-5.56],[86,-7.24],[95,-12.52]],"shFlexR":[[0,-8.34],[1,-1.42],[2,16.94],[3,43.18],[5,104.95],[6,133.34],[7,155.28],[8,167.21],[9,168.37],[35,168.37],[36,166.19],[37,143.5],[38,143],[39,122.49],[40,98.98],[41,76.28],[42,50.66],[43,47.93],[47,47.92],[48,60.14],[49,44.9],[70,44.83],[71,44.39],[72,43.1],[73,41],[74,38.08],[75,34.33],[76,29.74],[78,18.27],[81,-2.21],[83,-14.73],[84,-19.64],[85,-23.23],[86,-25.3],[87,-25.68],[88,-24.33],[94,-8.96],[95,-8.34]],"shAbdR":[[0,28.0],[1,26.41],[2,22.2],[3,16.18],[6,-4.51],[7,-9.55],[8,-12.28],[9,-12.55],[35,-12.55],[36,-7.28],[37,14.82],[38,26.61],[39,29.54],[40,24.01],[41,12.62],[42,-8.81],[43,-7.81],[71,-7.46],[73,-5.13],[75,-1.03],[83,21.25],[85,25.35],[86,26.77],[88,28],[95,28.0]],"armRotR":[[0,-5.69],[35,-5.69],[36,-81.11],[37,-83.5],[38,-87.95],[39,-104.84],[40,-122.64],[41,-129.12],[47,-129.12],[48,-126.89],[70,-126.89],[71,-125.81],[72,-122.73],[73,-117.91],[74,-111.59],[75,-104.03],[77,-86.16],[80,-56.23],[82,-37.11],[83,-28.55],[84,-20.99],[85,-14.67],[86,-9.85],[87,-6.77],[88,-5.69],[95,-5.69]],"elbowR":[[0,74.81],[1,71.94],[2,64.33],[3,53.45],[5,27.84],[6,16.07],[7,6.98],[8,2.03],[9,1.55],[35,1.55],[36,13.7],[37,60],[38,94.41],[39,82],[40,68.1],[41,31.72],[42,-32.06],[47,-32.06],[48,-26.3],[49,-26.3],[50,1.55],[70,1.55],[71,2.2],[72,4.06],[73,6.98],[75,15.37],[77,26.17],[82,55.82],[84,65.56],[85,69.38],[86,72.3],[87,74.16],[88,74.81],[95,74.81]],"shFlexL":[[0,-25.58],[1,-32.08],[2,-49.34],[3,-73.99],[5,-132.04],[6,-158.71],[7,-179.33],[8,-190.54],[9,-191.63],[35,-191.63],[36,-193.81],[37,-216],[38,-207.5],[39,-228.01],[40,-251.52],[41,-274.22],[42,-299.84],[43,-302.57],[47,-302.58],[48,-290.86],[49,-315.1],[70,-315.17],[71,-315.83],[72,-317.68],[73,-320.49],[74,-324.02],[78,-340.14],[80,-347.1],[86,-364.37],[94,-384.95],[95,-385.58]],"shAbdL":[[0,28.0],[1,26.41],[2,22.2],[3,16.18],[6,-4.51],[7,-9.55],[8,-12.28],[9,-12.55],[35,-12.55],[36,-7.28],[37,14.82],[38,26.61],[39,29.54],[40,24.01],[41,12.62],[42,-8.81],[43,-7.81],[71,-7.46],[73,-5.13],[75,-1.03],[83,21.25],[85,25.35],[86,26.77],[88,28],[95,28.0]],"armRotL":[[0,-5.69],[35,-5.69],[36,-81.11],[37,-85.5],[38,-89.95],[39,-106.84],[40,-124.64],[41,-131.12],[47,-131.12],[48,-126.89],[70,-126.89],[71,-125.81],[72,-122.73],[73,-117.91],[74,-111.59],[75,-104.03],[77,-86.16],[80,-56.23],[82,-37.11],[83,-28.55],[84,-20.99],[85,-14.67],[86,-9.85],[87,-6.77],[88,-5.69],[95,-5.69]],"elbowL":[[0,74.81],[1,71.94],[2,64.33],[3,53.45],[5,27.84],[6,16.07],[7,6.98],[8,2.03],[9,1.55],[35,1.55],[36,13.7],[37,60],[38,94.41],[39,87.5],[40,73.6],[41,37.22],[42,-26.56],[47,-26.56],[48,-20.8],[49,-20.8],[50,1.55],[70,1.55],[71,2.2],[72,4.06],[73,6.98],[75,15.37],[77,26.17],[82,55.82],[84,65.56],[85,69.38],[86,72.3],[87,74.16],[88,74.81],[95,74.81]],"hipFlexR":[[0,47.77],[1,45.33],[2,38.85],[3,29.6],[5,7.8],[6,-2.21],[7,-9.95],[8,-14.16],[35,-14.57],[36,-11.31],[37,2.59],[38,23.79],[39,56.5],[40,81.75],[41,104.44],[42,90.96],[43,98.93],[44,89.46],[47,87.46],[49,87.48],[50,80.04],[52,80.06],[53,110.36],[54,87.5],[55,96.99],[57,97.01],[58,99.05],[64,99.12],[65,122],[70,121.5],[71,120.63],[72,118.3],[74,111.78],[75,109.12],[76,107.65],[77,107.4],[79,108.12],[80,107.47],[81,106.03],[82,102.6],[83,97.94],[84,92.45],[88,80.8],[90,72.94],[91,67.99],[93,56.36],[95,47.77]],"hipAbdR":[[0,26.36],[1,25.42],[2,22.91],[6,7.05],[7,4.05],[8,2.43],[70,2.66],[72,3.71],[75,7.7],[76,8.34],[79,7.26],[80,7.66],[84,12.86],[88,16.29],[90,18.72],[95,26.36]],"legRotR":[[0,-8.85],[1,-7.15],[2,-2.64],[3,3.81],[5,18.99],[6,25.96],[7,31.35],[8,34.28],[9,34.57],[35,34.57],[36,24.44],[37,10.17],[38,4.97],[39,2.67],[40,1.34],[43,-0.86],[72,-0.97],[74,-2.46],[75,-4.31],[77,-9.3],[78,-11.23],[79,-12.26],[81,-11.8],[84,-8.15],[87,-12.24],[90,-13.43],[92,-12.34],[93,-11.13],[95,-8.85]],"kneeR":[[0,113.22],[1,109.02],[2,97.86],[3,81.92],[5,44.39],[6,27.14],[7,13.81],[8,6.57],[9,5.86],[35,5.86],[36,8.99],[37,22.5],[38,43.31],[40,93],[41,115.33],[42,131.86],[43,139.7],[70,139.98],[74,138.06],[77,137.8],[78,136.09],[79,132.6],[80,127.22],[81,120.16],[83,103.47],[84,95.73],[85,97.58],[89,110.21],[91,113.94],[92,114.64],[94,113.65],[95,113.22]],"ankleR":[[0,-66.69],[1,-64.06],[2,-57.06],[3,-47.07],[5,-23.55],[6,-12.74],[7,-4.38],[8,0.16],[9,0.6],[35,0.6],[40,0.06],[65,3.5],[67,-10],[68,-10.57],[69,-17],[70,-18],[71,-23],[72,-24.98],[73,-28.1],[75,-36.25],[76,-23.5],[77,-25.25],[78,-12.42],[79,5.87],[80,14.68],[81,20.07],[82,27.76],[83,30.4],[84,31.63],[85,25.89],[86,6.5],[87,-13.5],[90,-33.76],[92,-46.16],[93,-51.71],[94,-35],[95,-66.69]],"footOutR":[[0,-34.08],[8,-34.61],[35,-34.61],[36,-24.51],[37,-10.4],[38,-5.43],[39,-3.47],[41,-2.25],[70,-2.38],[71,-2.96],[72,-5.03],[74,-11.76],[75,-12.67],[77,-9.71],[79,-9.04],[87,-14.66],[90,-18.2],[92,-23.18],[93,-27.03],[94,-30],[95,-34.08]],"hipFlexL":[[0,98.15],[1,93.74],[2,82.02],[3,65.29],[5,25.88],[6,7.78],[7,-6.22],[8,-13.83],[9,-14.57],[35,-14.57],[36,-11.31],[37,2.59],[38,23.79],[39,56.5],[40,81.75],[41,104.44],[42,86.46],[43,94.43],[44,83.46],[47,81.46],[49,81.48],[50,74.04],[52,74.06],[53,108.86],[54,83],[55,93.99],[57,94.01],[58,96.05],[64,96.12],[65,122],[70,121],[71,112.5],[72,112.08],[73,97],[74,86.62],[77,71],[78,69.5],[79,67.31],[80,63.83],[81,59.72],[82,52.8],[83,44.01],[84,34.22],[85,32.13],[86,34.37],[87,40.36],[88,50.03],[90,74.03],[91,84.63],[92,92.43],[93,96.9],[94,98.26],[95,98.15]],"hipAbdL":[[0,11.22],[1,11.21],[3,8.86],[6,4.11],[8,2.33],[71,2.77],[74,4.33],[77,8.34],[79,12.87],[85,30.45],[86,32.46],[87,32.98],[88,31.3],[89,27.38],[91,16.66],[92,12.95],[93,11.37],[94,11.38],[95,11.22]],"legRotL":[[0,-18.11],[1,-16.05],[2,-10.57],[3,-2.75],[5,15.66],[6,24.13],[7,30.67],[8,34.22],[9,34.57],[35,34.57],[36,24.44],[37,10.17],[38,4.97],[39,2.67],[42,-0.41],[44,-0.88],[71,-0.96],[74,-2.38],[78,-5.83],[80,-6.36],[82,-4.68],[84,-0.26],[85,-1.77],[86,-5.26],[89,-21.37],[90,-25.01],[91,-26.12],[92,-24.94],[93,-22.34],[95,-18.11]],"kneeL":[[0,112.03],[1,107.87],[2,96.84],[3,81.08],[5,43.96],[6,26.91],[7,13.72],[8,6.56],[9,5.86],[35,5.86],[36,8.99],[37,22.5],[38,43.31],[40,93],[41,115.33],[42,131.86],[43,139.7],[70,139.98],[71,139.55],[75,134.13],[79,127.33],[81,121.96],[82,118.33],[84,108.9],[85,111.15],[86,115.83],[88,127.34],[89,131.76],[90,133.71],[91,132.56],[92,128.46],[93,122.14],[95,112.03]],"ankleL":[[0,-16.87],[1,-16.52],[2,-14.67],[6,-2.93],[7,-0.72],[8,0.48],[65,-4],[67,-10.5],[68,-10.77],[69,-17],[70,-18],[71,-22.5],[73,-23.9],[74,-25.76],[75,-28.66],[76,-18.5],[77,-41.5],[78,-44.85],[79,-31.37],[80,-47.62],[81,-51.1],[82,-51.8],[83,-56.3],[84,-46.67],[85,-21.2],[86,-23.58],[87,0],[88,32.82],[89,36.58],[90,45.11],[91,72.87],[92,85.11],[93,96.49],[94,48.5],[95,42.45]],"footOutL":[[0,-14.11],[1,-14.91],[2,-17.04],[3,-20.09],[6,-30.55],[7,-33.09],[8,-34.47],[35,-34.61],[36,-24.51],[37,-10.4],[38,-5.43],[39,-3.47],[40,-2.59],[70,-2.38],[73,-3.28],[75,-4.97],[77,-8.06],[78,-10.46],[79,-13.76],[80,-18.27],[81,-24.39],[82,-32.42],[83,-42.35],[84,-53.45],[85,-40.5],[86,-52.05],[87,-2.04],[88,10.79],[89,32.86],[90,49.83],[91,58.64],[92,62.73],[93,64.58],[94,-25.5],[95,-14.11]]}},"jog":{"fps":30,"length":9,"loop":true,"travel":14.95,"alternate":"mirror","tracks":{"y":[[0,168.31],[1,168.54],[2,168.55],[3,168.1],[4,159.92],[5,163.73],[6,163.51],[7,166.05],[8,168.61],[9,169.53]],"z":[[0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[7,0],[8,0],[9,0]],"x":[[0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[7,0],[8,0],[9,0]],"pitch":[[0,1.75],[1,1.75],[2,1.75],[3,1.75],[4,1.75],[5,1.75],[6,1.75],[7,1.75],[8,1.75],[9,1.75]],"turn":[[0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[7,0],[8,0],[9,0]],"torso":[[0,13.5],[1,12.15],[2,12.15],[3,12.15],[4,11.7],[5,12.15],[6,12.15],[7,12.15],[8,12.15],[9,13.5]],"curl":[[0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[7,0],[8,0],[9,0]],"neck":[[0,-4.28],[1,-2.7],[2,-2.7],[3,-0.67],[4,1.35],[5,-0.67],[6,-0.67],[7,-0.67],[8,-1.8],[9,-0.67]],"head":[[0,-9.45],[1,-9.45],[2,-9.45],[3,-9.45],[4,-9.45],[5,-9.45],[6,-9.45],[7,-9.45],[8,-9.45],[9,-9.45]],"shFlexR":[[0,0.06],[1,15.78],[2,31.88],[3,33.98],[4,49.38],[5,41.68],[6,33.63],[7,20.3],[8,10.83],[9,0.06]],"shAbdR":[[0,7],[1,8.05],[2,9.1],[3,10.15],[4,11.2],[5,11.2],[6,11.2],[7,11.2],[8,11.2],[9,11.2]],"armRotR":[[0,-3.69],[1,-7.91],[2,-12.12],[3,-16.34],[4,-20.55],[5,-15.65],[6,-15.65],[7,-15.65],[8,-15.65],[9,-15.65]],"elbowR":[[0,79.26],[1,80.76],[2,82.26],[3,83.76],[4,85.26],[5,86.75],[6,88.25],[7,88.25],[8,88.25],[9,88.25]],"shFlexL":[[0,0.06],[1,-10.71],[2,-20.19],[3,-27.22],[4,-30.97],[5,-30.97],[6,-27.22],[7,-20.19],[8,-10.71],[9,0.06]],"shAbdL":[[0,7],[1,7],[2,7],[3,7],[4,7],[5,7],[6,7],[7,7],[8,7],[9,7]],"armRotL":[[0,-3.69],[1,-3.69],[2,-3.69],[3,-3.69],[4,-3.69],[5,-3.69],[6,-3.69],[7,-3.69],[8,-3.69],[9,-3.69]],"elbowL":[[0,79.26],[1,79.26],[2,79.26],[3,79.26],[4,79.26],[5,79.26],[6,79.26],[7,79.26],[8,79.26],[9,79.26]],"hipFlexR":[[0,23.26],[1,15.46],[2,5.87],[3,-4.94],[4,-23.24],[5,-14.24],[6,2.86],[7,16.66],[8,33.16],[9,43.96]],"hipAbdR":[[0,-0.3],[1,-0.32],[2,-0.34],[3,-0.36],[4,-0.38],[5,-0.4],[6,-0.43],[7,-0.44],[8,-0.47],[9,-0.49]],"legRotR":[[0,0.13],[1,0.07],[2,0],[3,-0.07],[4,-0.14],[5,-0.21],[6,-0.04],[7,0.13],[8,0.3],[9,0.47]],"kneeR":[[0,62.58],[1,60.18],[2,52.43],[3,41.06],[4,28.68],[5,53.28],[6,74.88],[7,73.38],[8,81.06],[9,73.38]],"ankleR":[[0,-20.72],[1,-3.47],[2,13.78],[3,15.58],[4,17.38],[5,20.98],[6,18.88],[7,26.38],[8,24.81],[9,7.18]],"footOutR":[[0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[7,0],[8,0],[9,0]],"hipFlexL":[[0,34.23],[1,55.96],[2,57.16],[3,57.76],[4,52.66],[5,46.79],[6,45.16],[7,40.81],[8,33.03],[9,28.36]],"hipAbdL":[[0,-0.49],[1,0.78],[2,-0.01],[3,-0.05],[4,-0.09],[5,-0.13],[6,-0.17],[7,-0.22],[8,-0.26],[9,-0.3]],"legRotL":[[0,0.47],[1,0.43],[2,0.4],[3,0.36],[4,0.32],[5,0.29],[6,0.25],[7,0.21],[8,0.17],[9,0.13]],"kneeL":[[0,85.68],[1,80.69],[2,66.18],[3,61.38],[4,58.38],[5,44.77],[6,58.38],[7,59.55],[8,60.04],[9,62.88]],"ankleL":[[0,15.59],[1,-3.02],[2,-19.22],[3,4.18],[4,5.98],[5,-4.32],[6,-3.32],[7,-3.32],[8,-3.32],[9,-0.32]],"footOutL":[[0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[7,0],[8,0],[9,0]]}}};
  const twinK = k => /[RL]$/.test(k) && k.length > 1 && RIG_LIST.some(r => r[0] === k.slice(0, -1) + (k.endsWith('R') ? 'L' : 'R')) ? k.slice(0, -1) + (k.endsWith('R') ? 'L' : 'R') : k;
  const keyVal = (K, f) => { if (!K) return 0; if (f <= K[0][0]) return K[0][1]; if (f >= K[K.length - 1][0]) return K[K.length - 1][1];
    let i = 0; while (K[i + 1][0] <= f) i++; const a = K[i], b = K[i + 1]; return a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0]); };
  const clipLen = c => c.alternate ? 2 * c.length : c.length;
  function clipPose(name, f) {
    const c = CLIPS[name]; if (!c) return null;
    const n = clipLen(c); if (c.loop && n > 0) f = ((f % n) + n) % n; else f = Math.max(0, Math.min(n, f));
    const mir = c.alternate && f > c.length, g = mir ? f - c.length : f, r = {};
    for (const [k] of RIG_LIST) { const src = mir ? twinK(k) : k, v = keyVal(c.tracks[src], g); r[k] = mir && (k === 'x' || k === 'turn') ? -v : v; }
    return r;
  }
  /* which clip the crowd draws instead of its own pose, and how much (blended in as it slows to a stop, or speeds up to a run) */
  const RUN_LAM = c => c.travel * clipLen(c) / (2 * Math.PI);      // (px of ground for each radian of the walk's phase)
  function clipFor(p) {
    if (p.rig || p.capture && p.noClip) return null;
    const st = p.stride || 0;
    if ((p.pose === 'crouch' || p.pose === 'prone') && st < 0.35) {
      const id = p.pose === 'crouch' ? (p.handsDown ? 'squat' : 'ninja') : (p.fast ? 'proneHigh' : 'proneLow');
      return { rig: clipPose(id, 0), w: 1 - st / 0.35 };
    }
    /* between walking and running, a jog: walk (stride up to 1) → jog (1.25–1.45) → run (1.65 and over).
       (run: false keeps a walk at any stride) */
    if (!p.pose && p.run !== false && st > 1.0) {
      const cr = CLIPS.run, cj = CLIPS.jog, f = ((p.phase || 0) / (2 * Math.PI) + 0.47) * clipLen(cr);      // (nearly half a turn on: the same step as the crowd's own gait at the same phase, for the blend)
      const uR = Math.min(1, Math.max(0, (st - 1.45) / 0.2)), w = Math.min(1, (st - 1.0) / 0.25);
      let rig;
      if (uR >= 1) rig = clipPose('run', f);
      else if (uR <= 0) rig = clipPose('jog', f);
      else { const a = clipPose('jog', f), b = clipPose('run', f); rig = {}; for (const k in a) rig[k] = a[k] + (b[k] - a[k]) * uR; }
      return { rig, w, lam: RUN_LAM(cj) + (RUN_LAM(cr) - RUN_LAM(cj)) * uR };
    }
    return null;
  }
  function crowd(THREE, o) {
    o = o || {};
    const MAX = o.max || 300, U = (o.height || 7) / FULL, LINE = o.line == null ? 1.1 : o.line;
    const grad = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 3, 1);
    grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
    const TAPER = 'attribute vec2 aTaper;\n', bend = 'transformed.xz *= mix(vec2(1.0), aTaper, position.y);';
    const uni = { uLine: { value: LINE }, uPx: { value: 0.001 } };
    const solid = taper => {
      const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad });
      if (taper) m.onBeforeCompile = sh => { sh.vertexShader = TAPER + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + bend); };
      m.customProgramCacheKey = () => 'hp3-' + taper;
      return m;
    };
    /* the outline: the back faces, pushed out by a fixed number of screen pixels, in a darker shade */
    const line = taper => new THREE.ShaderMaterial({ uniforms: uni, side: THREE.BackSide,
      vertexShader: (taper ? TAPER : '') + `uniform float uLine, uPx; varying vec3 vCol;
        void main(){ vec3 p = position;${taper ? ' p.xz *= mix(vec2(1.0), aTaper, position.y);' : ''}
          vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vec3 n = normalize(mat3(instanceMatrix) * (normal / (s * s)));
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          wp.xyz += n * min(uLine * uPx * length(cameraPosition - wp.xyz), 0.16);
          vCol = instanceColor; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: 'varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol * 0.35, 1.0);\n#include <colorspace_fragment>\n}' });
    const tubeG = new THREE.CylinderGeometry(1, 1, 1, 9, 1, true).translate(0, 0.5, 0), ballG = new THREE.SphereGeometry(1, 10, 8);
    const group = new THREE.Group(); group.name = 'people';
    function set(geo, n, taper) {
      const g = geo.clone(), T = taper ? new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2) : null;
      if (T) { T.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aTaper', T); }
      const m = new THREE.InstancedMesh(g, solid(taper), n), l = new THREE.InstancedMesh(g, line(taper), n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      l.instanceMatrix = m.instanceMatrix; l.instanceColor = m.instanceColor;
      m.frustumCulled = l.frustumCulled = false; m.count = l.count = 0;
      group.add(m, l);
      return { m, l, T, n: 0, max: n, A: m.instanceMatrix.array, C: m.instanceColor.array };
    }
    const tubes = set(tubeG, MAX * 24, true), balls = set(ballG, MAX * 32, false);
    const shG = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
    const shade = new THREE.InstancedMesh(shG, new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.2, depthWrite: false }), MAX);
    shade.frustumCulled = false; shade.count = 0; shade.renderOrder = 2; group.add(shade);
    if (o.scene) o.scene.add(group);

    /* where the person being drawn is: local px (x to their right, y up, z forward) → the world.
       (right, up, forward is a left-handed frame, so X goes in the other way round: the shapes are the same either way) */
    let cy = 1, sy = 0, ox = 0, oy = 0, oz = 0, K = U, nS = 0, pc = 1, ps = 0, pv = 0;      // (pc, ps, pv: the body tipped forward about its hips, pv high: swimming)
    let hc = 1, hs = 0, hy0 = 0, hz0 = 0, tc = 1, ts = 0, ty0 = 0;
    // (cu: the back curled forward, as much as cu by the shoulders, bending from the hips at cuY up: rolling)
    let cu = 0, cuY = 0, cuSkip = false, h2c = 1, h2s = 0, h2y = 0, h2z = 0;      // (h2: the head alone, about the top of the neck, before the nod)
    // (cuFix: the arms, the neck and the head turn as one with the top of the back, all by the same angle, so they keep their lengths)
    let cuFix = null;
    let bc = 1, bs = 0, bv = 0;                  // (bank: the whole body tipped over sideways about its forward axis, at bv high: a keeper's side dive)
    const cuA = y => cu ? (cuFix != null ? cuFix : cu * Math.max(0, Math.min(1.25, (y - cuY) / 112))) : 0;
    const cuP = v => { const a = cuA(v[1]); if (!a) return v; const c = Math.cos(a), s = Math.sin(a), y = v[1] - cuY, z = v[2]; return [v[0], cuY + y * c - z * s, y * s + z * c]; };      // (tc, ts: the upper body leaning forward about the hips at ty0: running)                // (the head alone, nodded forward (hs > 0) or back about the neck at (hy0, hz0), before the body's tip)
    function put(S, X, Y, Z, at, col) {
      if (S.n >= S.max) return -1;
      const i = S.n++, A = S.A, j = i * 16, C = S.C, ia = cuSkip ? 0 : cuA(at[1]), ic = Math.cos(ia), is = Math.sin(ia);
      const w = (v, k, p) => {
        let x = v[0], y = v[1], z = v[2];
        if (h2s) { if (p) { y -= h2y; z -= h2z; } const y1 = y * h2c - z * h2s; z = y * h2s + z * h2c; y = y1; if (p) { y += h2y; z += h2z; } }
        if (hs) { if (p) { y -= hy0; z -= hz0; } const y1 = y * hc - z * hs; z = y * hs + z * hc; y = y1; if (p) { y += hy0; z += hz0; } }
        if (ia) { if (p) y -= cuY; const y1 = y * ic - z * is; z = y * is + z * ic; y = y1 + (p ? cuY : 0); }
        if (ts) { if (p) y -= ty0; const y1 = y * tc - z * ts; z = y * ts + z * tc; y = y1 + (p ? ty0 : 0); }
        if (ps) { if (p) y -= pv; const y2 = y * pc - z * ps; z = y * ps + z * pc; y = y2 + (p ? pv : 0); }      // (tipped forward: the head ahead, the front down)
        if (bs) { if (p) y -= bv; const x2 = x * bc - y * bs; y = x * bs + y * bc + (p ? bv : 0); x = x2; }      // (banked: + rolls the head over to the left)
        A[j + k] = (z * cy - x * sy) * K; A[j + k + 1] = y * K; A[j + k + 2] = (z * sy + x * cy) * K; A[j + k + 3] = p;
      };
      w([-X[0], -X[1], -X[2]], 0, 0); w(Y, 4, 0); w(Z, 8, 0); w(at, 12, 1);
      A[j + 12] += ox; A[j + 13] += oy; A[j + 14] += oz;
      C[i * 3] = col[0]; C[i * 3 + 1] = col[1]; C[i * 3 + 2] = col[2];
      return i;
    }
    const ball = (x, y, z, rx, ry, rz, col) => put(balls, [rx, 0, 0], [0, ry, 0], [0, 0, rz], [x, y, z], col);
    /* a limb from a to b, thick r0 → r1; d: how deep it is against how wide */
    function tube(a, b, r0, r1, col, d, tz) {      // (tz: its depth's taper, if not as its width's)
      const bend = cu && cuFix == null;
      if (bend) { a = cuP(a); b = cuP(b); }          // (each end as far round the curl as it is; a limb on the top of the back turns whole, in put)
      const Y = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(Y[0], Y[1], Y[2]) || 1, u = [Y[0] / l, Y[1] / l, Y[2] / l];
      let X = [1 - u[0] * u[0], -u[0] * u[1], -u[0] * u[2]]; const q = Math.hypot(X[0], X[1], X[2]) || 1; X = [X[0] / q, X[1] / q, X[2] / q];
      const Z = [X[1] * u[2] - X[2] * u[1], X[2] * u[0] - X[0] * u[2], X[0] * u[1] - X[1] * u[0]], e = r0 * (d || 1);
      cuSkip = bend; const i = put(tubes, [X[0] * r0, X[1] * r0, X[2] * r0], Y, [Z[0] * e, Z[1] * e, Z[2] * e], a, col); cuSkip = false;
      if (i >= 0) { tubes.T.array[i * 2] = r1 / r0; tubes.T.array[i * 2 + 1] = tz != null ? tz : r1 / r0; }
    }
    /* a limb from a to b, ra → rb thick: the first cov of it in the clothes' colour cc (off thicker), the rest skin skc —
       as house-character-three.js's limb() (here clothed(): limb() is the rig's): the line between them on the limb itself, wherever it points */
    function clothed(a, b, ra, rb, cov, off, cc, skc) {
      if (cov <= 0) return tube(a, b, ra, rb, skc);
      if (cov >= 1) return tube(a, b, ra + off, rb + off, cc);
      const m = [a[0] + (b[0] - a[0]) * cov, a[1] + (b[1] - a[1]) * cov, a[2] + (b[2] - a[2]) * cov], rm = ra + (rb - ra) * cov;
      tube(a, m, ra + off, rm + off, cc); tube(m, b, rm, rb, skc);
    }
    const EYE = lin('#1d1512'), LIP = lin('#a03a35');

    const TWO = 2 * Math.PI, wrapP = a => ((a % TWO) + TWO) % TWO, mixN = (a, b, f) => a + (b - a) * f, smooth = f => f * f * (3 - 2 * f);
    // a two-bone limb from A toward T (l1, l2 long), its middle joint bending toward bend: { m: the joint, e: the end }
    function ik(A, T, l1, l2, bend) {
      const dx = T[0] - A[0], dy = T[1] - A[1], dz = T[2] - A[2], d = Math.hypot(dx, dy, dz) || 1e-6, dc = Math.min(d, l1 + l2 - 0.01);
      const u = [dx / d, dy / d, dz / d], a = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
      const bd = bend[0] * u[0] + bend[1] * u[1] + bend[2] * u[2], b = [bend[0] - u[0] * bd, bend[1] - u[1] * bd, bend[2] - u[2] * bd], bl = Math.hypot(b[0], b[1], b[2]) || 1;
      return { m: [A[0] + u[0] * a + b[0] / bl * h, A[1] + u[1] * a + b[1] / bl * h, A[2] + u[2] * a + b[2] / bl * h], e: [A[0] + u[0] * dc, A[1] + u[1] * dc, A[2] + u[2] * dc] };
    }
    /* the legs of a pose, and how it goes over the ground: lam, how far it goes for each radian of phase (local px), and c,
       how far ahead of where it is going evenly it is just now — what a foot (a knee, an elbow, a hand) on the ground
       needs, so that it does not slide: the body goes as the limbs on the ground push it, unevenly if need be */
    function body(L, p) {
      const D = Math.PI / 180, TH = 86, SH = 82, W = L.w, hx = (L.fem ? 17 : 15.5) * W;
      const st = Math.min(1.8, p.stride || 0), ph = p.phase || 0, run = p.run != null ? !!p.run && st > 0.4 : st > 1.2, long = run && p.run != null, m = Math.min(1, st);
      const pose = p.pose, sit = pose === 'sit', sw = pose === 'tread' || pose === 'breast' || pose === 'crawl' ? pose : null, tt = p.t || 0;
      const crouch = pose === 'crouch', prone = pose === 'prone', fast = !!p.fast, jump = pose === 'jump', roll = pose === 'roll', leap = jump && !!p.leap;
      const tuck = jump ? Math.sin(Math.PI * Math.min(1, Math.max(0, p.air || 0))) : 0, rt = roll ? (p.tuck == null ? 1 : p.tuck) : 0;
      const u = (((ph / TWO) % 1) + 1) % 1, kick = u < 0.5 ? 0 : u < 0.8 ? (u - 0.5) / 0.3 : 1 - (u - 0.8) / 0.2;
      const legAt = (sd, hip, knee, out) => { const kn = [sd * (hx + out), -TH * Math.cos(hip), TH * Math.sin(hip)], a = hip - knee; return [kn, [sd * (hx + out * 0.7) * 0.95, kn[1] - SH * Math.cos(a), kn[2] + SH * Math.sin(a)], a]; };
      const side = sd => sd > 0 ? 0 : Math.PI;
      const g = { D, TH, SH, W, hx, st, ph, run, long, m, sit, sw, tt, crouch, prone, fast, jump, roll, leap, tuck, rt, u, kick, H: null, tip: 0, gh: 0, lean: (run ? 0 : 3 * m) * D, torso: 0, headTilt: 0, lam: 0, c: 0, F: 0, A: 0 };
      if (sit) { g.leg = sd => { const kn = [sd * hx, 0, TH]; return [kn, [sd * hx * 0.95, -SH, TH + 4], 0]; }; }
      else if (sw) {
        g.H = TH + SH + 19;
        g.leg = sd => {
          if (sw === 'tread') { const q = tt * 4.2 + side(sd); return legAt(sd, (32 + 12 * Math.sin(q)) * D, (62 + 30 * Math.cos(q)) * D, 8); }      // the eggbeater
          if (sw === 'breast') return legAt(sd, (4 + 34 * kick) * D, (4 + 112 * kick) * D, 26 * kick);                                        // the frog kick
          const q = ph * 2.4 + side(sd); return legAt(sd, 13 * Math.sin(q) * D, (8 + 14 * Math.max(0, Math.cos(q))) * D, 0);                // the flutter kick (six beats to a stroke: three kicks of each leg)
        };
      }
      else if (crouch) {
        /* 🧎 crouching: still, a deep crouch (the head about as high as the shoulders when crouch-walking fast); slow, the
           same height, short steps; fast (p.fast), higher, longer steps, the head bowed. The feet flat, each on the ground
           going back evenly under the body (so the body goes evenly), then lifted and brought forward */
        const F = fast ? m : 0, Hc = mixN(58, 103, F), Z = m * mixN(34, 64, F), fb = mixN(16, 8, F) + Z * mixN(0.45, 0.1, F), lift = m * mixN(14, 28, F);      // (low: the steps mostly ahead, so the knee behind stays off the ground)      // (long, slow strides)
        Object.assign(g, { F, H: Hc, lean: 0, torso: 45 * D * F, crouchLean: 40,      /* (the upper body turned forward from the hips, not slanted, so the chest keeps its length: slow and still as the 40° slant looked, fast 45°) */ headTilt: 22.5 * D, bob: mixN(3, 4, F), lam: Z > 0.3 ? 2 * Z / Math.PI : 0 });
        g.leg = sd => {
          const pr = wrapP(ph + side(sd) - Math.PI / 2); let fz, fy = 0;
          if (pr < Math.PI) fz = fb + Z * (1 - 2 * pr / Math.PI); else { const v = (pr - Math.PI) / Math.PI; fz = fb - Z + 2 * Z * smooth(v); fy = lift * Math.sin(Math.PI * v); }
          const j = ik([sd * hx, 0, 0], [sd * (hx * 0.95 + 35), 19 - Hc + fy, fz], TH, SH, [sd * mixN(1.1, 0.25, F), 0, 1]);      // (low: the knees well apart)      // (the feet a head's width further apart)
          if (!g.nin) return [j.m, j.e, 0];
          /* 🥷 still: the ninja's crouch: the foot that was ahead at the last step (g.lead) flat ahead, its knee up; the other
             knee down on the ground, on the ball of that foot behind (blended away as it sets off) */
          let kn, an, fa = 0;
          if (sd === g.lead) { const q = ik([sd * hx, 0, 0], [sd * (hx * 0.95 + 39), 19 - Hc, 30], TH, SH, [sd * 0.2, 0, 1]); kn = q.m; an = q.e; }
          else { const ky = -(Hc - 13), kz = Math.sqrt(Math.max(0, TH * TH - ky * ky - 1600)); kn = [sd * (hx + 40), ky, kz]; an = [sd * (hx + 38), kn[1] + 14, kn[2] - Math.sqrt(SH * SH - 196)]; fa = -0.9; }
          const w = g.nin, L3 = (a, b) => a.map((v, i) => v + (b[i] - v) * w);
          return [L3(j.m, kn), L3(j.e, an), fa * w];
        };
        g.nin = p.handsDown ? 0 : 1 - smooth(Math.min(1, m * 1.4));
        { const sl = (40 + (p.handsDown ? 14 : 10 * g.nin)) * D; g.torso = mixN(Math.atan(Math.sin(sl)), 45 * D, F); }      // (still: leaning in 10° more; going down to the ground: both hands down)
        { const fzOf = sd => { const pr = wrapP(ph + side(sd) - Math.PI / 2); return pr < Math.PI ? 1 - 2 * pr / Math.PI : -1 + 2 * smooth((pr - Math.PI) / Math.PI); }; g.lead = fzOf(1) >= fzOf(-1) ? 1 : -1; }      // (which foot is ahead: the phase stays where the last step left it)
      }
      else if (prone) {
        /* 🐛 the crawl: on the front, the head up to look ahead; each elbow on the ground pulling evenly half the time, then
           lifted and reaching ahead, each knee with the other elbow (the body goes evenly, the knees and elbows stay where
           they are on the ground). Slow: the body an eighth of a head off the ground, the knees and elbows out wide; fast
           (p.fast): the knees drawn in, the elbows under the shoulders, the body half a head off the ground. The feet turned
           out, on their insides */
        const E = (fast ? 72 : 62) * m, t = 1.5, c2 = Math.cos(t), s2 = Math.sin(t), gh = 22 + (fast ? 35 : 9);
        const zAt = (yRel, hgt) => (yRel * c2 + gh - hgt) / s2;          // (how far down the tipped frame's z: so high off the ground, so far along the body from the hips)
        const f0 = q => { const pr = wrapP(q - Math.PI / 2); return pr < Math.PI ? 1 - pr / Math.PI : smooth((pr - Math.PI) / Math.PI); };
        const up0 = q => { const pr = wrapP(q - Math.PI / 2); return pr < Math.PI ? 0 : Math.sin(pr - Math.PI); };
        Object.assign(g, { H: TH + SH + 19, tip: t, gh, lean: 0, headTilt: -1.15 + 30 * D, bob: fast ? 4 : 3, lam: E / Math.PI, E, zAt, footOut: true });
        g.reach = sd => { const q = ph + (sd > 0 ? Math.PI : 0); return { d: E * f0(q), lift: 8 * m * up0(q) }; };
        g.leg = sd => {
          const q = ph + side(sd), f = f0(q), yk = (fast ? -68 : -82) + E * f, zk = zAt(yk, 12 + 6 * m * up0(q)), out = Math.sqrt(Math.max(0, TH * TH - yk * yk - zk * zk));
          const kn = [sd * (hx + out), yk, zk], ya = yk - SH * 0.96;
          return [kn, [kn[0] - sd * 6 * f * m, ya, zAt(ya, 13)], 0];
        };
      }
      else if (pose === 'throw') {
        /* 🦵 from the squat on the hands to the plank (p.u 0 → 1; back again to get up): the legs thrown back and the body
           tipping down as one, each leg worked out from where its foot is (no leg longer or shorter than it is), the
           hands staying on the ground */
        const u = smooth(Math.min(1, Math.max(0, p.u || 0))), tP = 1.155, t = tP * u, c2 = Math.cos(t), s2 = Math.sin(t), Hp = TH + SH + 19;
        const gh = mixN(58, Hp * Math.cos(tP) + 4, u), loc = (f, h) => [h * c2 + f * s2, -h * s2 + f * c2];
        Object.assign(g, { H: Hp, tip: t, gh, lean: 0, torso: Math.atan(Math.sin(54 * D)) * (1 - u), headTilt: mixN(7.5 * D, -0.5, u), throwU: u, loc });
        g.leg = sd => {
          const f = mixN(16, -(TH + SH) * Math.sin(tP), u), h = mixN(19, gh - (TH + SH) * Math.cos(tP), u) + 34 * Math.sin(Math.PI * u);
          const [y, z] = loc(f, h - gh), j = ik([sd * hx, 0, 0], [sd * mixN(hx * 0.95 + 35, hx * 0.95, u), y, z], TH, SH, [sd * mixN(1.1, 0.1, u), 0, 1]);
          return [j.m, j.e, 0];
        };
      }
      else if (pose === 'plank') {
        /* going down to the ground: on the hands, the arms straight, the legs thrown back, the body straight from the toes
           to the shoulders (then down onto the front) */
        const t = 1.155;
        Object.assign(g, { H: TH + SH + 19, tip: t, lean: 0, headTilt: -0.5, plank: true });
        g.gh = g.H * Math.cos(t) + 4;
        g.leg = sd => legAt(sd, 0, 4 * D, 2);
      }
      else if (roll) {
        Object.assign(g, { H: TH + SH + 19, lean: 0, torso: Math.atan(Math.sin(mixN(0, 52, rt) * D)), headTilt: mixN(-0.25, 0.55, rt) });      // (turned, not slanted: the chest keeps its length)
        g.leg = sd => legAt(sd, mixN(-14, 122, rt) * D, mixN(6, 140, rt) * D, 4);      // (stretched out: the legs a little behind, as they push off)
        // coming round to the end, the back and the head come up out of the tuck (onto the feet, not the face)
        const ar = ((p.roll || 0) % TWO + TWO) % TWO, rise = rt > 0 && (p.roll || 0) > 3 ? smooth(Math.min(1, Math.max(0, (ar - 5.0) / (TWO - 5.0)))) : 0;
        g.rise = rise; g.torso *= 1 - 0.75 * rise; g.headTilt = mixN(g.headTilt, 0.15, rise);
      }
      else if (jump) {
        Object.assign(g, { H: TH + SH + 19, lean: (leap ? 12 : 4) * D });
        g.leg = sd => leap ? (sd > 0 ? legAt(sd, (20 + 34 * tuck) * D, (10 + 14 * tuck) * D, 0) : legAt(sd, -(14 + 24 * tuck) * D, (30 + 50 * tuck) * D, 0)) : legAt(sd, 40 * tuck * D, 84 * tuck * D, 3);
      }
      else {
        /* the walk and the run: each foot on the ground going back evenly under the body (so it goes evenly, the foot
           where it is), then lifted (higher running) and brought forward; the hips as high as the leg on the ground
           lets them (they rise and fall a little), the knees bent to suit (both legs worked out from the feet) */
        const Z = m * (long ? 124 : run ? 112 : 92), lift = m * (long ? 74 : run ? 54 : 22), legL = (TH + SH) * (run ? 0.97 : 0.99);      // (long, slow strides)
        // running, the whole body leans into it (about 30°): the upper body from the hips (g.torso), the feet a little behind them
        const back = run ? 14 * m : 0;
        const foot = sd => { const pr = wrapP(ph + side(sd) - Math.PI / 2); if (pr < Math.PI) return { z: Z * (1 - 2 * pr / Math.PI) - back, y: 0, v: -1 };
          const v = (pr - Math.PI) / Math.PI; return { z: -Z + 2 * Z * smooth(v) - back, y: lift * Math.sin(Math.PI * v), v }; };
        // the hips: walking, rising a little over the foot on the ground; running, hardly at all (the knee takes it: no bouncing)
        const on = Math.cos(ph) < 0 ? foot(1) : foot(-1), lo = Math.sqrt(Math.max(legL * legL - (Z + back) ** 2, (legL * 0.64) ** 2)), hi = Math.sqrt(Math.max(legL * legL - on.z * on.z, (legL * 0.7) ** 2)), Hh = lo + (hi - lo) * (run ? 0.25 : 0.45);
        g.H = Hh + 19; g.lam = Z > 0.3 ? 2 * Z / Math.PI : 0; g.bob = long ? 5 : run ? 4.5 : 2.5; g.torso = run ? 30 * D * m : 0;      // (running only: not the fast crouch or crawl)
        g.leg = sd => {
          const f = foot(sd), j = ik([sd * hx, 0, 0], [sd * hx * 0.95, -Hh + f.y, f.z], TH, SH, [0, 0, 1]);
          return [j.m, j.e, f.v < 0 ? 0 : -0.55 * Math.sin(Math.PI * f.v) * Math.min(1, lift / 30)];
        };
      }
      return g;
    }

    /* ── the rig: the same figure posed by joint angles (degrees) instead of by a gait — the animation editor's
       (character-keyframes-walker.html). RIG lists them: [id, label, group, min, max]. Lengths are px of the
       405 px figure. Arms and legs: flexion (+ forward), abduction (+ out to the side), rotation (+ the knee or
       the elbow turned out), the middle joint's bend; the ankle + toes down; footOut, the foot turned out. ── */
    const RD = Math.PI / 180, sdK = sd => sd > 0 ? 'R' : 'L';
    // a two-bone limb from A: flexion fl, abduction ab, rotation rot (radians, about its own length), the middle bent by
    // bend — forward (an elbow) or, back, backward (a knee)
    function limb(sd, A, fl, ab, rot, bend, l1, l2, back) {
      const ca = Math.cos(ab), d1 = [sd * Math.sin(ab), -ca * Math.cos(fl), ca * Math.sin(fl)], k0 = [0, Math.sin(fl), Math.cos(fl)];
      const cx = [d1[1] * k0[2] - d1[2] * k0[1], d1[2] * k0[0] - d1[0] * k0[2], d1[0] * k0[1] - d1[1] * k0[0]], r = -sd * rot, cr = Math.cos(r), sr = Math.sin(r);
      const kf = k0.map((q, i) => q * cr + cx[i] * sr), cb = Math.cos(bend), sb = Math.sin(bend) * (back ? -1 : 1), d2 = d1.map((q, i) => q * cb + kf[i] * sb);
      const m = [A[0] + l1 * d1[0], A[1] + l1 * d1[1], A[2] + l1 * d1[2]];
      // (and the end's frame: d2 down the lower part, f0 square to it on the side the bend opens toward — a foot's forward at ankle 0)
      return [m, [m[0] + l2 * d2[0], m[1] + l2 * d2[1], m[2] + l2 * d2[2]], { d2, f0: d1.map((q, i) => -q * sb + kf[i] * cb) }];
    }
    // …and back: the angles of a limb from where its joints are (rot0: the rotation to keep when it is straight)
    function unlimb(sd, A, M, E, back, rot0) {
      const nz = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
      const d1 = nz([M[0] - A[0], M[1] - A[1], M[2] - A[2]]), d2 = nz([E[0] - M[0], E[1] - M[1], E[2] - M[2]]);
      const ab = Math.asin(Math.max(-1, Math.min(1, sd * d1[0]))), fl = Math.atan2(d1[2], -d1[1]);
      const cb = Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2])), bend = Math.acos(cb), sb = Math.sin(bend);
      let rot = rot0 || 0;
      if (sb > 0.03) {
        const kf = d2.map((q, i) => (q - d1[i] * cb) / sb * (back ? -1 : 1)), k0 = [0, Math.sin(fl), Math.cos(fl)];
        const cx = [d1[1] * k0[2] - d1[2] * k0[1], d1[2] * k0[0] - d1[0] * k0[2], d1[0] * k0[1] - d1[1] * k0[0]];
        rot = -sd * Math.atan2(cx[0] * kf[0] + cx[1] * kf[1] + cx[2] * kf[2], k0[0] * kf[0] + k0[1] * kf[1] + k0[2] * kf[2]);
      }
      return { fl, ab, rot, bend };
    }
    function rigBody(L, r) {
      const D = RD, TH = 86, SH = 82, W = L.w, hx = (L.fem ? 17 : 15.5) * W, v = k => +r[k] || 0;
      const g = { D, TH, SH, W, hx, st: 0, ph: 0, run: false, long: false, m: 0, sit: false, sw: null, tt: 0, crouch: false, prone: false, fast: false, jump: false, roll: false,
        leap: false, tuck: 0, rt: 0, u: 0, kick: 0, H: TH + SH + 19, tip: 0, gh: 0, lean: 0, torso: v('torso') * D, headTilt: v('neck') * D, headA: v('head') * D, lam: 0, c: 0, F: 0, bob: 0, rig: r };
      g.leg = sd => { const k = sdK(sd), q = limb(sd, [sd * hx, 0, 0], v('hipFlex' + k) * D, v('hipAbd' + k) * D, v('legRot' + k) * D, v('knee' + k) * D, TH, SH, true); return [q[0], q[1], -v('ankle' + k) * D]; };
      g.arm = (sd, S) => { const k = sdK(sd); return limb(sd, S, v('shFlex' + k) * D, v('shAbd' + k) * D, v('armRot' + k) * D, v('elbow' + k) * D, 58, 52, false); };
      g.footT = sd => v('footOut' + sdK(sd)) * D;
      /* the foot, by the ankle: the shin's own way, not levelled — at 0 square to the shin, toes forward; + toes down (plantar
         flexion) toward the shin's line; turned out about the shin. F: along the foot, U: its up */
      g.footFU = sd => {
        const k = sdK(sd), q = limb(sd, [sd * hx, 0, 0], v('hipFlex' + k) * D, v('hipAbd' + k) * D, v('legRot' + k) * D, v('knee' + k) * D, TH, SH, true)[2];
        const a = v('ankle' + k) * D, ca = Math.cos(a), sa = Math.sin(a), d2 = q.d2, f0 = q.f0;
        let F = f0.map((x, i) => x * ca + d2[i] * sa), U = d2.map((x, i) => -x * ca + f0[i] * sa);
        const ph = -sd * v('footOut' + k) * D;
        if (ph) { const c = Math.cos(ph), sn = Math.sin(ph), rot = w => { const cr = [d2[1] * w[2] - d2[2] * w[1], d2[2] * w[0] - d2[0] * w[2], d2[0] * w[1] - d2[1] * w[0]], dd = d2[0] * w[0] + d2[1] * w[1] + d2[2] * w[2]; return w.map((x, i) => x * c + cr[i] * sn + d2[i] * dd * (1 - c)); }; F = rot(F); U = rot(U); }
        return { F, U };
      };
      return g;
    }
    // a captured pose (drawOne with p.capture) as rig angles; prev: the last frame's, to keep rotations of straight limbs
    function toRig(c, prev) {
      const r = {}, deg = a => a / RD, P = prev || {};
      const hy = c.pv + (c.H - c.pv) * c.pc, hz = (c.H - c.pv) * c.ps;      // (the hips, after the body's tip)
      r.y = (c.oy - c.base) / c.K + hy; r.z = c.c + hz; r.x = 0; r.pitch = deg(Math.atan2(c.ps, c.pc)); r.turn = 0;
      r.torso = deg(c.torso + c.lean); r.curl = deg(c.cu); r.neck = deg(c.nod); r.head = deg(c.h2);
      [1, -1].forEach(sd => {
        // (each limb its own length, its end where the gait put it: worked out again from there, bending the same way)
        const fit = (A, M, E, l1, l2) => { const j = ik(A, E, l1, l2, [M[0] - A[0], M[1] - A[1], M[2] - A[2]]); return [j.m, j.e]; };
        const k = sdK(sd), lg = c.legs[sd], hip = [sd * c.hx, 0, 0], lf = fit(hip, lg[0], lg[1], 86, 82), q = unlimb(sd, hip, lf[0], lf[1], true, (P['legRot' + k] || 0) * RD);
        r['hipFlex' + k] = deg(q.fl); r['hipAbd' + k] = deg(q.ab); r['legRot' + k] = deg(q.rot); r['knee' + k] = deg(q.bend);
        { // (the gait holds its foot in the body's frame: as an ankle angle and a turn against this shin)
          const fq = limb(sd, hip, q.fl, q.ab, q.rot, q.bend, 86, 82, true)[2], d2 = fq.d2, f0 = fq.f0;
          const F = c.footOut ? [sd, 0, 0] : [0, Math.sin(lg[2]), Math.cos(lg[2])], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
          const lat = [d2[1] * f0[2] - d2[2] * f0[1], d2[2] * f0[0] - d2[0] * f0[2], d2[0] * f0[1] - d2[1] * f0[0]];
          r['ankle' + k] = deg(Math.asin(Math.max(-1, Math.min(1, dot(F, d2))))); r['footOut' + k] = -sd * deg(Math.atan2(dot(F, lat), dot(F, f0)));
        }
        const a = c.arms[sd], af = fit(a.S, a.el, a.ha, 58, 52), w = unlimb(sd, a.S, af[0], af[1], false, (P['armRot' + k] || 0) * RD);
        r['shFlex' + k] = deg(w.fl); r['shAbd' + k] = deg(w.ab); r['armRot' + k] = deg(w.rot); r['elbow' + k] = deg(w.bend);
      });
      for (const k in r) r[k] = Math.round(r[k] * 100) / 100;
      return r;
    }
    /* a skirt, a dress, coat tails: as house-character-three.js, a tube from the hips that keeps the legs inside it.
       Hanging (standing, walking): one tube flared just enough, front to back and side to side, that no point of either
       leg above the hem pokes out — but no further than a leg 45° from straight down (running in a long skirt, the legs come
       out of it). With the thighs up (sitting, crouching: their mean way more than ~53° from straight down) it follows them
       instead: a round seat over the hips, along over both thighs to the knees, and the rest from the knees down the shins.
       In the hips' frame (the upper body's lean left out). kR, aR, kL, aL: the knees and ankles. */
    function skirtTube(hemL, col, hw, H, hx, W, st, kR, aR, kL, aL) {
      const ts0 = ts; ts = 0;
      const top = hw + (hemL < 45 ? 2 : 0) + 2, D = 0.8, topz = top * D, startY = H + 12, len = hemL + 12;
      const rLeg = 15 * W + 2.5, nz = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
      const hipR = [hx, H, 0], hipL = [-hx, H, 0];
      const dT = nz([nz([kR[0] - hipR[0], kR[1] - H, kR[2]])[0] + nz([kL[0] - hipL[0], kL[1] - H, kL[2]])[0], nz([kR[0] - hipR[0], kR[1] - H, kR[2]])[1] + nz([kL[0] - hipL[0], kL[1] - H, kL[2]])[1], nz([kR[0] - hipR[0], kR[1] - H, kR[2]])[2] + nz([kL[0] - hipL[0], kL[1] - H, kL[2]])[2]]);
      if (-dT[1] < 0.6) {
        const base = [0, H - 4, 0], wT = Math.max(top, hx + rLeg), lT = Math.max(0, Math.min(len - 16, 88));
        tube([0, startY, 0], base, top, top, col, D);                                   // (over the hips, down to the hip joints)
        ball(base[0], base[1], base[2], wT, Math.max(topz, rLeg) * 0.95, Math.max(topz, rLeg), col);      // the round seat of it
        if (lT > 2) {
          tube(base, [dT[0] * lT, base[1] + dT[1] * lT, dT[2] * lT], wT, wT + 2, col, rLeg / wT, (rLeg + 2) / rLeg);   // along over both thighs
          const rest = len - 16 - lT;
          if (rest > 4) {                                                                // the rest from the knees, down the shins (or out along them)
            const kn = [dT[0] * lT, base[1] + dT[1] * lT, dT[2] * lT], dS0 = nz([(aR[0] - kR[0]) + (aL[0] - kL[0]), (aR[1] - kR[1]) + (aL[1] - kL[1]), (aR[2] - kR[2]) + (aL[2] - kL[2])]);
            const dS = dS0[1] < -0.2 ? nz([dS0[0] * 0.5, dS0[1], dS0[2] * 0.5]) : dS0, wK = wT + 2;
            ball(kn[0], kn[1], kn[2], wK, rLeg, rLeg, col);
            tube(kn, [kn[0] + dS[0] * rest, kn[1] + dS[1] * rest, kn[2] + dS[2] * rest], wK, wK + 4, col, rLeg / wK, (rLeg + 3) / rLeg);
          }
        }
      } else {
        // points down both legs (and how thick there), as fractions down the skirt and how far out to either side and front or back
        const smp = [];
        for (const [h, k, a] of [[hipR, kR, aR], [hipL, kL, aL]]) for (const [p0, p1, r0, r1] of [[h, k, 15 * W, 11.5 * W], [k, a, 11.5 * W, 8 * W]]) for (let t = 0; t <= 1.001; t += 0.2) {
          const p = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t], f = (startY - p[1]) / len;
          if (f > 0.02 && f <= 1) smp.push([Math.abs(p[0]), Math.abs(p[2]), f, r0 + (r1 - r0) * t + 2]);
        }
        let rx = top + (hemL < 45 ? 3 : 8 + Math.max(0, hemL - 74) * 0.08), rz = topz + (rx - top) * 0.6;
        for (let it = 0; it < 60; it++) {      // widen the hem a little at a time, which way the worst-poking point pokes out
          let worst = 1, wx = false;
          for (const [x, z, f, r] of smp) {      // (the leg's round section: its farthest point out to the side, and front or back)
            const A = top + (rx - top) * f, B = topz + (rz - topz) * f, p1 = ((x + r) / A) ** 2 + (z / B) ** 2, p2 = (x / A) ** 2 + ((z + r) / B) ** 2;
            if (p1 > worst) { worst = p1; wx = true; } if (p2 > worst) { worst = p2; wx = false; } }
          if (worst <= 1) break;
          if (wx) rx *= 1.04; else rz *= 1.04;
        }
        const reach = len + 11.5 * W + 2;     // (tan 45° × its length: a leg that far out comes out of it)
        rx = Math.min(rx, Math.max(top + 8, reach)); rz = Math.min(rz, Math.max(topz + 5, reach));
        tube([0, startY, 0], [0, startY - len, 0], top, rx, col, D, rz / topz);
      }
      ts = ts0;
    }
    function drawOne(L, p) {
      if (!p._clip) { const cl = clipFor(p);      // (a default clip in place of the pose: all of it, or part way to it)
        if (cl && cl.w >= 0.999) p = Object.assign({}, p, { rig: cl.rig, y: p.y, _clip: 1 });
        else if (cl && cl.w > 0.001) return draw(L, Object.assign({}, p, { _clip: 1, from: Object.assign({}, p, { rig: cl.rig, _clip: 1, from: null, k: null }), k: 1 - cl.w })); }
      const k = L.size * (p.scale == null ? 1 : p.scale);
      if (k < 0.05 || nS >= MAX) return;
      const yaw = (p.yaw || 0) + (p.rig ? (+p.rig.turn || 0) * RD : 0);
      K = U * k; cy = Math.cos(yaw); sy = Math.sin(yaw); ox = p.x; oz = p.z;
      const g = p.rig ? rigBody(L, p.rig) : body(L, p), { D, TH, SH, W, hx, st, ph, run, long, sit, sw, tt, crouch, prone, fast, jump, roll, leap, tuck, rt, u, kick } = g, s = Math.sin(ph), leg = g.leg;
      const R = leg(1), Q = leg(-1), low = Math.min(R[1][1], Q[1][1]) - 19, H = g.H != null ? g.H : -low;      // the hips' height: the lower foot on the floor (or as the pose has it)
      bs = p.bank ? Math.sin(p.bank) : 0; bc = p.bank ? Math.cos(p.bank) : 1; bv = p.bankY != null ? p.bankY : 0;
      oy = p.y; pc = 1; ps = 0; hc = 1; hs = 0; tc = 1; ts = 0; h2c = 1; h2s = 0; cu = roll ? 0.95 * rt * (1 - (g.rise || 0)) : 0; cuY = H;      // (rolling: the back rounded from the neck to the pelvis)
      if (prone || g.plank || g.throwU != null) { pc = Math.cos(g.tip); ps = Math.sin(g.tip); pv = H; oy = p.y - (H - g.gh) * K; }      // 🐛 lying on the front, or on the hands and knees: tipped about the hips, so high up
      if (roll) {                                        // 🤸 turning over about the middle, the ball of it on the ground: as tucked as it is, its lowest point there
        const a = p.roll || 0; pc = Math.cos(a); ps = Math.sin(a); pv = H + 40; oy = p.y + (88 - pv) * K;
        if (rt > 0) {
          const sl = Math.sin(g.lean), at = (y, r0) => [[0, y, sl * (y - H)], r0], u2 = v => [v[0], v[1] + H, v[2]];
          const tr = v => { const b = cuP(v); if (!g.torso) return b; const c = Math.cos(g.torso), sn = Math.sin(g.torso), y = b[1] - H; return [b[0], H + y * c - b[2] * sn, y * sn + b[2] * c]; };
          const pts = [[u2(R[1]), 10], [u2(Q[1]), 10], [u2(R[0]), 12], [u2(Q[0]), 12], at(H, 28)].map(([v, r0]) => [cuP(v), r0]).concat([at(H + 100, 30), at(H + 156, 35)].map(([v, r0]) => [tr(v), r0]));
          let lo = 1e9; pts.forEach(([b, r0]) => { const y = b[1] - pv; lo = Math.min(lo, y * pc - b[2] * ps + pv - r0); });
          oy = mixN(oy, p.y - lo * K, rt);
        }
      }
      ox += cy * g.c * K; oz += sy * g.c * K;      // (the body as far on as the limbs on the ground have taken it)
      if (g.rig) {                                       // the rig: the hips where it says, the body pitched about them, the back curled
        const r = g.rig, a = (+r.pitch || 0) * RD, fz = +r.z || 0, sx = +r.x || 0;
        pc = Math.cos(a); ps = Math.sin(a); pv = H; oy = p.y + ((r.y == null ? H : +r.y) - H) * K; cu = (+r.curl || 0) * RD; cuY = H;
        ox += (cy * fz - sy * sx) * K; oz += (sy * fz + cy * sx) * K;
      }
      if (sw) {                                          // 🏊 in the water: upright to the shoulders, or lying in it (tipped forward about the hips)
        const tip = sw === 'tread' ? 0.12 : sw === 'breast' ? 1.12 + 0.22 * (u > 0.75 || u < 0.05 ? 1 : 0) : 1.5;
        pc = Math.cos(tip); ps = Math.sin(tip); pv = H;
        oy = p.y - (sw === 'tread' ? H + 100 : H + 8) * K;
      }
      const up = v => [v[0], v[1] + H, v[2]], lean = g.lean, hemL = hemOf(L), hemC = L.bottom === 'dress' || L.hemTop ? L.shirt : L.legs, skirt = L.hem != null ? !!L.bareLegs : hemL > 0;
      const g2 = g;
      [[1, R], [-1, Q]].forEach(([sd, g]) => {
        const hip = [sd * hx, H, 0], kn = up(g[0]), an = up(g[1]);
        /* as house-character-three.js: thigh, knee, shin and ankle, the clothes covering as much of each as they do (skirts:
           bare legs under the skirt's own tube), then the foot — a heel ball under the ankle and the foot an egg forward of it */
        const r1 = Math.min(15 * W, hx + 2 + (W > 1 ? 4 : 0)), r2 = 11.5 * W, r3 = 8 * W, lo = 1.5;
        const tc = skirt ? 0 : (L.thighCov != null ? L.thighCov : L.bottom === 'shorts' ? 0.6 : 1), sc = skirt ? 0 : (L.shinCov != null ? L.shinCov : L.bottom === 'shorts' ? 0 : 1);
        clothed(hip, kn, r1, r2, tc, lo, L.legs, L.skin);
        const kc = tc >= 1 && sc > 0; ball(kn[0], kn[1], kn[2], r2 + (kc ? lo : 0), r2 + (kc ? lo : 0), r2 + (kc ? lo : 0), kc ? L.legs : L.skin);
        clothed(kn, an, r2 * 0.96, r3, sc, lo, L.legs, L.skin);
        if (L.boot) tube([kn[0] + (an[0] - kn[0]) * 0.6, kn[1] + (an[1] - kn[1]) * 0.6, kn[2] + (an[2] - kn[2]) * 0.6], an, r3 + 3.5, r3 + 3, L.shoe);
        ball(an[0], an[1], an[2], r3, r3, r3, L.boot ? L.shoe : sc >= 1 ? L.legs : L.shoe);
        // which way the foot points: pitched by the ankle; lying down, turned out on its inside; the rig's, turned out as it says
        let F;
        let rigU = null;
        if (g2.rig) { const fu = g2.footFU(sd); F = fu.F; rigU = fu.U; }      // (the rig: as the ankle has it, against the shin)
        else if (g2.footOut) F = [sd, 0, 0];
        else { const f = Math.max(-0.5, Math.min(0.5, g[2])); F = [0, Math.sin(f), Math.cos(f)]; }
        const sv = [an[0] - kn[0], an[1] - kn[1], an[2] - kn[2]], sl = Math.hypot(sv[0], sv[1], sv[2]) || 1, fa = 7 * Math.min(W, 1.12), FT = 27.5;
        // (the heel straight under the ankle as the foot is held — the shin's way up, square to the foot — so a planted foot stays put however the shin leans)
        let uv = [-sv[0] / sl, -sv[1] / sl, -sv[2] / sl]; if (rigU) uv = rigU; else { const k = uv[0] * F[0] + uv[1] * F[1] + uv[2] * F[2]; uv = [uv[0] - F[0] * k, uv[1] - F[1] * k, uv[2] - F[2] * k]; const l = Math.hypot(uv[0], uv[1], uv[2]); uv = l > 1e-3 ? uv.map(q => q / l) : [0, 1, 0]; }
        const heel = [an[0] - uv[0] * 13, an[1] - uv[1] * 13, an[2] - uv[2] * 13];
        tube(an, heel, r3, fa, L.shoe);
        ball(heel[0], heel[1], heel[2], fa, fa, fa, L.shoe);
        { // the foot itself: an egg as before (20 long, 9 high, 10.5 wide), forward of the ankle, along the foot and square to its up
          const Xw = [F[1] * uv[2] - F[2] * uv[1], F[2] * uv[0] - F[0] * uv[2], F[0] * uv[1] - F[1] * uv[0]], c0 = [an[0] - uv[0] * 11 + F[0] * 10, an[1] - uv[1] * 11 + F[1] * 10, an[2] - uv[2] * 11 + F[2] * 10];
          put(balls, Xw.map(q => q * 10.5), uv.map(q => q * 9), F.map(q => q * 20), c0, L.shoe); }
      });
      const unT = v => { if (!g.torso) return v; const c = Math.cos(-g.torso), sn = Math.sin(-g.torso), y = v[1] - H; return [v[0], H + y * c - v[2] * sn, y * sn + v[2] * c]; };      // (a point on the ground, or on a knee, as the turned upper body sees it)
      if (g.torso) { tc = Math.cos(g.torso); ts = Math.sin(g.torso); ty0 = H; }      // (running: the upper body leaning forward from the hips)
      /* the trunk, leaning a little into the walk */
      const tz = y => Math.sin(lean) * (y - H), WA = H + 30, SHO = H + 112, cw = (L.fem ? 29 : 34) * W, ww = (L.fem ? 23 : 29) * W, hw = (L.fem ? 32 : 30) * W;
      const low2 = L.bottom === 'dress' || L.hipTop ? L.shirt : L.legs, belly = L.bare ? L.skin : L.shirt;
      ball(0, H + 4, 0, hw, 20, hw * 0.68, low2);
      tube([0, H + 4, 0], [0, WA + 8, tz(WA)], hw, ww, low2, 0.66);
      if (hemL) skirtTube(hemL, hemC, hw, H, hx, W, st, up(R[0]), up(R[1]), up(Q[0]), up(Q[1]));
      tube([0, WA - 4, tz(WA)], [0, SHO - 12, tz(SHO)], ww + 1, cw, belly, 0.66);
      if (L.bare) tube([0, WA + (L.bare === 'top' ? 42 : 30), tz(WA + 35)], [0, WA + (L.bare === 'top' ? 60 : 72), tz(SHO)], cw + 0.5, cw + 1.5, L.shirt, 0.67);
      ball(0, SHO - 12, tz(SHO), cw + 2, 14, cw * 0.66, L.bare === 'top' ? L.skin : L.shirt);
      if (L.tie) { const y = SHO - 8, f = cw * 0.66 + 3; tube([0, y, tz(y) + f - 2], [0, y - 62, tz(y - 62) + f], 3.2, 6, L.tie, 0.4); }
      if (L.scarf) ball(0, SHO + 4, tz(SHO) + 1, 19, 9, 18, L.scarf);
      if (L.bag) { const y = WA + 46; put(balls, [24, 0, 0], [0, 34, 0], [0, 0, 14], [0, y, tz(y) - cw * 0.66 - 9], L.bag); }
      /* arms: swinging against the legs; hailing a taxi; talking */
      if (cu) { cuFix = null; cuFix = cuA(H + 98); }      // (curled: from the shoulders up, all turned by the shoulders' angle)
      const sh = (L.fem ? 34 : 40) * W, t = p.t || 0;
      [1, -1].forEach(sd => {
        let a = -(run ? 45 : 24) * Math.min(1, st) * Math.sin(ph + (sd > 0 ? 0 : Math.PI)) * D, e = (run ? 85 : 16) * D, out = 7 * D;
        const S = [sd * sh, SHO - 14, tz(SHO)];
        let el, ha;
        if (g.rig) { const q = g.arm(sd, S); el = q[0]; ha = q[1]; }
        else if (p.pose === 'hail' && sd > 0) { const w = Math.sin(t * 7) * 8; el = [S[0] + 22, S[1] + 50, S[2] + 12]; ha = [el[0] + 4 + w, el[1] + 52, el[2] + 6]; }
        else if (prone) {                                // on the elbows (slow: out wide; fast: under the shoulders), the forearms on the ground ahead; an elbow drawn up in turn, then pulling
          const r2 = g.reach(sd), ey = S[1] + (fast ? 2 : 18) + r2.d, hy2 = ey + 56;
          el = [S[0] + sd * (fast ? 12 : 30), ey, g.zAt(ey - H, 10 + r2.lift)]; ha = [sd * 16, hy2, g.zAt(hy2 - H, 9 + r2.lift)];
        }
        else if (roll) {                                 // tucked: hugging the knees; stretched out (the dive): reaching ahead
          const hug = [[S[0] + sd * 10, S[1] - 30, S[2] + 52], [sd * 22, H + 10, S[2] + 86]], out2 = [[S[0] + sd * 6, S[1] + 54, S[2] + 14], [sd * 14, S[1] + 108, S[2] + 22]];
          el = out2[0].map((v, i) => mixN(v, hug[0][i], rt)); ha = out2[1].map((v, i) => mixN(v, hug[1][i], rt));
        }
        else if (sw) {                                   // 🏊 the arms: sculling, the breaststroke's sweep, the crawl's windmill
          const lerp = (a2, b2, f) => a2.map((v, i) => v + (b2[i] - v) * f), sm2 = f => f * f * (3 - 2 * f);
          if (sw === 'tread') { const w = tt * 4.2 + sd; el = [S[0] + sd * 44, S[1] - 26, S[2] + 18]; ha = [el[0] + sd * 28 * Math.cos(w), el[1] - 8, el[2] + 30 + 12 * Math.sin(w)]; }
          else if (sw === 'breast') {
            const ext = [sd * 12, SHO + 112, tz(SHO) + 26], side = [sd * 82, SHO + 22, tz(SHO) + 40], chest = [sd * 14, SHO - 10, tz(SHO) + 44];
            ha = u < 0.35 ? lerp(ext, side, sm2(u / 0.35)) : u < 0.55 ? lerp(side, chest, sm2((u - 0.35) / 0.2)) : u < 0.75 ? lerp(chest, ext, sm2((u - 0.55) / 0.2)) : ext;
            el = [(S[0] + ha[0]) / 2 + sd * 18, (S[1] + ha[1]) / 2, (S[2] + ha[2]) / 2 + 16];
          } else {
            const a2 = ph * 0.8 + (sd > 0 ? 0 : Math.PI), c2 = Math.cos(a2), s2 = Math.sin(a2);
            ha = [S[0] + sd * 6, S[1] + 108 * c2, S[2] + 100 * s2];
            el = [(S[0] + ha[0]) / 2 + sd * 22, (S[1] + ha[1]) / 2, (S[2] + ha[2]) / 2 + (s2 < -1e-6 ? -26 : 10)];      // (over the water: the elbow high)
          }
        }
        else {
          if (p.pose === 'talk') { a = (10 + 8 * Math.sin(t * 2.1 + sd)) * D; e = (70 + 26 * Math.sin(t * 3.3 + sd * 1.7)) * D; }
          if (sit) { a = 22 * D; e = 58 * D; out = 4 * D; }
          if (crouch) { const F = g.F; a = (mixN(50 - 30 * g.m + 20 * g.m, 10, F) - mixN(8 * g.m, 12, F) * Math.sin(ph + (sd > 0 ? 0 : Math.PI))) * D; e = (mixN(34, 22, F) + 52 * g.m) * D; out = (mixN(12, 8, F) + 20 * g.m) * D; a -= g.torso * mixN(1, 0.6, F); }      /* (crouch-walking: the arms also out 20° from the sides) */      // (crouch-walking: the elbows bent, the forearms forward)      // (the arms hang as before, though the upper body is turned)      // (slow: the hands out by the knees; fast: low, hanging)
          if (jump && !leap) { a = (40 + 110 * tuck) * D; e = 18 * D; out = 14 * D; }                                       // a hop: the arms swing up
          if (leap) { a = (sd > 0 ? -38 : 64) * (0.5 + tuck) * D; e = 26 * D; out = 12 * D; }                                 // a leap: against the legs
          { const dx = sd * Math.sin(out), dy = -Math.cos(a) * Math.cos(out), dz = Math.sin(a) * Math.cos(out); el = [S[0] + 58 * dx, S[1] + 58 * dy, S[2] + 58 * dz]; }      // (out to the side as well as forward: the upper arm keeps its length)
          ha = [el[0] + sd * 2, el[1] - 52 * Math.cos(a + e), el[2] + 52 * Math.sin(a + e)];
          if (g.plank || g.throwU != null || (crouch && p.handsDown)) {   // both hands flat on the ground: under the shoulders (the plank), or ahead of the feet (squatting down), or on the way
            let T;
            if (g.throwU != null) { const u = g.throwU, c2 = Math.cos(g.tip), s2 = Math.sin(g.tip), f = mixN(74, 96, u), h = 11 - g.gh; T = [sd * mixN(hx + 26, sh + 4, u), H + h * c2 + f * s2, -h * s2 + f * c2]; }
            else if (g.plank) { const c2 = Math.cos(g.tip), s2 = Math.sin(g.tip), shH = g.gh + (S[1] - H) * c2 - S[2] * s2, f = 6, h = -(shH - 11); T = [sd * (sh + 4), S[1] + h * c2 + f * s2, S[2] - h * s2 + f * c2]; }
            else T = [sd * (hx + 26), 11, 74];
            const q = ik(S, unT(T), 58, 52, [sd * 0.8, -0.2, -0.4]); el = q.m; ha = q.e;
          }
          if (crouch && g.nin) {                         // 🥷 a forearm across the raised knee, the other hand just off the ground ahead
            let e2, h2;
            if (sd === g.lead) { const k2 = up((sd > 0 ? R : Q)[0]); e2 = unT([k2[0] + sd * 2, k2[1] + 13, k2[2] - 2]); h2 = unT([k2[0] + sd * 2 - sd * 16, k2[1] + 5, k2[2] + 44]); }
            else { const q = ik(S, unT([sd * (hx + 22), 16, 64]), 58, 52, [sd * 0.7, 0.3, -0.4]); e2 = q.m; h2 = q.e; }
            const w = g.nin; el = el.map((v, i) => v + (e2[i] - v) * w); ha = ha.map((v, i) => v + (h2[i] - v) * w);
          }
        }
        if (p.capture) p.capture.arms[sd] = { S: S.slice(), el: el.slice(), ha: ha.slice() };
        /* as house-character-three.js: the sleeve covering as much of the upper arm and the forearm as it does (a T-shirt
           half the upper arm), round joints at the shoulder, elbow and wrist, and the hand */
        const ac = L.armCov != null ? L.armCov : L.arm == null ? (L.sleeve ? 1 : 0.5) : Math.min(1, L.arm), fc = L.foreCov != null ? L.foreCov : (L.arm || 0) >= 1 || L.sleeve ? 1 : 0;
        const r1 = 11 * W, r2 = 9 * W, r3 = 7 * W, ao = 1.5;
        ball(S[0], S[1], S[2], r1 + (ac > 0 ? ao : 0), r1 + (ac > 0 ? ao : 0), r1 + (ac > 0 ? ao : 0), ac > 0 ? L.shirt : L.skin);
        clothed(S, el, r1, r2, ac, ao, L.shirt, L.skin);
        const ec = ac >= 1 && fc > 0; ball(el[0], el[1], el[2], r2 + (ec ? ao : 0), r2 + (ec ? ao : 0), r2 + (ec ? ao : 0), ec ? L.shirt : L.skin);
        clothed(el, ha, r2, r3, fc, ao, L.shirt, L.skin);
        ball(ha[0], ha[1], ha[2], r3, r3, r3, fc >= 1 ? L.shirt : L.skin);
        { const dv = [ha[0] - el[0], ha[1] - el[1], ha[2] - el[2]], dl = Math.hypot(dv[0], dv[1], dv[2]) || 1, hc0 = [ha[0] + dv[0] / dl * 2, ha[1] + dv[1] / dl * 2, ha[2] + dv[2] / dl * 2];
          ball(hc0[0], hc0[1], hc0[2], 8.5, 9.5, 7.5, L.skin); }      // (the hand: a little past the wrist, as the fingers together)
      });
      /* neck, head, hair (a little bigger than life, so faces read from far away) */
      const hz = tz(SHO) + 3, hy = SHO + 44, r = 35;
      const back = crouch ? 7.5 * D : 0;      // (every crouch: the head 15° back, half at the neck, half at the head)
      const nod = g.headTilt - back + (g.bob || 0) * D * g.m * Math.sin(2 * ph + 0.6);      // (bowed, or looking up from lying down; nodding a little with each step)
      if (nod) { hc = Math.cos(nod); hs = Math.sin(nod); hy0 = SHO - 8; hz0 = tz(SHO); }
      tube([0, SHO - 8, tz(SHO)], [0, SHO + 20, hz], 11, 10, L.skin);
      const h2a = g.rig ? g.headA : -back;
      if (h2a) { h2c = Math.cos(h2a); h2s = Math.sin(h2a); h2y = SHO + 20; h2z = hz; }      // (the head a further 7.5° back, at the top of the neck; or as the rig has it)
      ball(0, hy, hz, r * 0.9, r, r * 0.92, L.skin);
      [1, -1].forEach(sd => { ball(sd * 12, hy + 3, hz + r * 0.82, 3.6, 5, 3, EYE); ball(sd * r * 0.9, hy - 1, hz - 2, 4.5, 7.5, 5, L.skin); });
      ball(0, hy - 13, hz + r * 0.78, 7.5, 2.2, 3, LIP); ball(0, hy - 4, hz + r * 0.9, 3.6, 4.5, 4.5, L.skin);
      const h = L.hair, S = L.style;
      if (S !== 'bald') {
        const t2 = S === 'crew' || L.hat && L.hat.kind !== 'band' ? 1.5 : 4.5;
        ball(0, hy + 8, hz - 6, r * 0.92 + t2, r * 0.86 + t2, r * 0.9 + t2, h);
        if (S === 'long') { tube([0, hy + 4, hz - 15], [0, hy - 72, hz - 21], 33, 29, h, 0.52); ball(0, hy - 72, hz - 21, 29, 9, 15, h); }
        if (S === 'bob') { tube([0, hy + 6, hz - 10], [0, hy - 28, hz - 12], 37, 35, h, 0.74); ball(0, hy - 28, hz - 12, 35, 8, 26, h); }
        if (S === 'bun') ball(0, hy + 38, hz - 18, 15, 14, 15, h);
        if (S === 'tail') { ball(0, hy + 10, hz - 40, 9, 9, 9, h); tube([0, hy + 10, hz - 42], [0, hy - 44, hz - 48], 10, 5, h); }
        if (S === 'afro') ball(0, hy + (L.hat ? 4 : 15), hz - 10, r * 1.28, r * (L.hat ? 0.85 : 1.16), r * 1.14, h);
        if (S === 'curly') { ball(0, hy + 12, hz - 8, r * 1.1, r * (L.hat ? 0.8 : 1), r * 1.04, h); }
        if (S === 'quiff' && !L.hat) ball(0, hy + 32, hz + 6, 24, 14, 24, h);
        if (S === 'pigtails') [1, -1].forEach(sd => { ball(sd * 34, hy + 4, hz - 8, 8, 8, 8, h); tube([sd * 35, hy + 4, hz - 9], [sd * 39, hy - 62, hz - 6], 9, 5, h); });
      }
      if (L.beard) {
        if (L.beard !== 'beard') ball(0, hy - 8.5, hz + r * 0.86, 10, 3, 3.5, h);
        if (L.beard === 'goatee') ball(0, hy - 27, hz + r * 0.6, 9, 9, 8, h);
        if (L.beard === 'beard' || L.beard === 'full') { ball(0, hy - 18, hz + 6, r * 0.9, r * (L.beard === 'full' ? 0.72 : 0.52), r * 0.86, h); ball(0, hy - 14, hz + r * 0.93, 8, 2.4, 3, LIP); ball(0, hy - 7, hz + r * 0.86, 12, 3.4, 4, h); }
      }
      if (L.glasses) [1, -1].forEach(sd => { ball(sd * 12.5, hy + 3, hz + r * 0.88, 9.5, 7.5, 3.4, L.glasses); tube([sd * 20, hy + 4, hz + r * 0.78], [sd * r * 0.92, hy + 3, hz - 4], 1.6, 1.6, L.glasses); });
      if (L.hood) { ball(0, hy + 4, hz - 9, r + 8, r + 9, r + 4, L.shirt); ball(0, hy - 34, hz - 10, r, 16, r * 0.8, L.shirt); }
      if (L.hat) {
        const K2 = L.hat.kind, C2 = L.hat.col, brim = (w, d, y) => ball(0, hy + (y || 13), hz - 3, r + w, 2.6, r + d, C2);
        if (K2 === 'cap') { ball(0, hy + 13, hz - 4, r + 5, r * 0.86 + 5, r + 4, C2); ball(0, hy + 14, hz + r + 4, 23, 3, 17, C2); }
        else if (K2 === 'beanie') { ball(0, hy + 13, hz - 4, r + 4, r + 4, r + 4, C2); tube([0, hy + 9, hz - 4], [0, hy + 19, hz - 4], r + 5, r + 5, C2); }
        else if (K2 === 'wide') { brim(26, 26); ball(0, hy + 15, hz - 3, r + 2, r * 0.82, r + 2, C2); }
        else if (K2 === 'hard') { brim(8, 12); ball(0, hy + 14, hz - 3, r + 5, r * 0.95, r + 5, C2); }
        else if (K2 === 'fedora') { brim(17, 18); tube([0, hy + 13, hz - 3], [0, hy + 43, hz - 3], r + 2, r - 6, C2); ball(0, hy + 43, hz - 3, r - 6, 4, r - 6, C2); }
        else if (K2 === 'band') tube([0, hy + 13, hz - 3], [0, hy + 20, hz - 3], r + 5, r + 4, C2);
        else if (K2 === 'phones') { [1, -1].forEach(sd => { ball(sd * (r + 3), hy, hz - 2, 7, 12, 11, C2); tube([sd * (r + 4), hy + 4, hz - 2], [sd * r * 0.72, hy + 34, hz - 2], 3.5, 3.5, C2); }); tube([-r * 0.74, hy + 34, hz - 2], [r * 0.74, hy + 34, hz - 2], 3.5, 3.5, C2); }
        else if (K2 === 'mask') { ball(0, hy + 17, hz - 1, r + 3, r - 8, r + 2, C2); ball(0, hy - 16, hz, r + 1, r - 12, r + 2.5, C2); ball(0, hy, hz - 10, r + 3, r + 3, r - 3, C2); }
      }
      if (L.cap) { ball(0, hy + 13, hz - 4, r + 5, r * 0.86 + 5, r + 4, L.cap); ball(0, hy + 14, hz + r + 4, 23, 3, 17, L.cap); }
      if (p.capture) Object.assign(p.capture, { H, hx, legs: { 1: R, '-1': Q }, footOut: !!g.footOut, torso: g.torso || 0, lean: lean || 0, cu, nod, h2: h2a, pc, ps, pv, oy, c: g.c || 0, K, base: p.base || 0 });
      hc = 1; hs = 0; tc = 1; ts = 0; h2c = 1; h2s = 0; cuFix = null;
      const si = nS++, a2 = shade.instanceMatrix.array, j = si * 16, rr = sw ? 0 : 44 * K;
      a2.fill(0, j, j + 16); a2[j] = rr; a2[j + 5] = 1; a2[j + 10] = rr; a2[j + 12] = ox; a2[j + 13] = (p.ground != null ? p.ground : p.y) + 0.12; a2[j + 14] = oz;      /* (in the air: the shadow on the ground) */ a2[j + 15] = 1;
    }
    /* from one pose to the next without a jump: p.from (the last pose, as drawn then) and p.k (0 → 1): every part of the
       body drawn both ways and put in between */
    function draw(L, p) {
      if (!p.from || !(p.k < 1)) return drawOne(L, p);
      const t0 = tubes.n, b0 = balls.n, s0 = nS;
      draw(L, p.from);          // (which may itself be on the way from another: no jump, whenever the pose changes)
      const nt = tubes.n - t0, nb = balls.n - b0, ns = nS - s0;
      const tA = tubes.A.slice(t0 * 16, (t0 + nt) * 16), tT = tubes.T.array.slice(t0 * 2, (t0 + nt) * 2), bA = balls.A.slice(b0 * 16, (b0 + nb) * 16), hA = shade.instanceMatrix.array.slice(s0 * 16, (s0 + ns) * 16);
      tubes.n = t0; balls.n = b0; nS = s0;
      drawOne(L, p);
      if (tubes.n - t0 !== nt || balls.n - b0 !== nb || nS - s0 !== ns) return;
      const k = p.k, mix = (arr, off, src) => { for (let i = 0; i < src.length; i++) arr[off + i] = src[i] + (arr[off + i] - src[i]) * k; };
      mix(tubes.A, t0 * 16, tA); mix(tubes.T.array, t0 * 2, tT); mix(balls.A, b0 * 16, bA); mix(shade.instanceMatrix.array, s0 * 16, hA);
    }
    // how far a person goes on the ground for each radian of the walk's phase, as they are now (world units)
    function gaitLen(L, p) { const g = body(L, p), cl = clipFor(p), lam = cl && cl.lam ? g.lam + (cl.lam - g.lam) * cl.w : g.lam; return lam * U * L.size * (p.scale == null ? 1 : p.scale); }
    /* the pose a gait would draw, as rig angles (nothing is drawn): p as for draw (y: how high off p.base, the floor) */
    function sample(L, p, prev) {
      const t0 = tubes.n, b0 = balls.n, s0 = nS, cap = { arms: {} };
      drawOne(L, Object.assign({}, p, { capture: cap, from: null, scale: 1, x: 0, z: 0, yaw: 0, y: p.y || 0 }));
      tubes.n = t0; balls.n = b0; nS = s0;
      return cap.legs ? toRig(cap, prev) : null;
    }
    const v2 = new THREE.Vector2();
    return {
      group, draw, gaitLen, sample, unit: U,
      begin() { tubes.n = balls.n = nS = 0; },
      end(camera, renderer) {
        uni.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, renderer.getSize(v2).y);
        [tubes, balls].forEach(S => { S.m.count = S.l.count = S.n; S.m.instanceMatrix.needsUpdate = S.m.instanceColor.needsUpdate = true; if (S.T) S.T.needsUpdate = true; });
        shade.count = nS; shade.instanceMatrix.needsUpdate = true;
      },
      get count() { return nS; }
    };
  }
  global.HousePeople3D = { crowd, look, person, SKIN, HAIR, TOP, RIG: RIG_LIST, CLIPS, clipPose };
})(typeof window !== 'undefined' ? window : globalThis);
