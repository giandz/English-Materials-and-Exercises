/* ══════════════════════════════════════════════════════════════════════════
   house-soccer-three.js — an 11-a-side soccer match in 3D, one player against
   the computer, played like Konami's Winning Eleven: a broadcast camera along
   the side of the pitch, a radar, a power gauge for passes and shots, and the
   same buttons (pass ✕, shoot ○, lob/cross □, through ball △, sprint R1,
   change player L1).

   The players are the light people of house-person-three.js (house-people-three.js),
   in their country's kit, with names and skin tones from soccer-nations.js.
   The audience is heads, arms and bodies on stepped stands, bobbing up and down
   more as the ball gets nearer a goal (and arms up when it gets close).

     HouseSoccer.init(THREE, { root })   root: the element the game fills (its menu, HUD and touch controls included)
     HouseSoccer.game                    the running game (for tests: .state, .ball, .teams, .step(dt), .start(opts))

   Keys:   ← ↑ → ↓ move · S pass (✕) · D shoot (○) · A lob / cross (□) · W through ball (△)
           Shift or E sprint (R1) · Q change player (L1) · P or Esc pause
   Defending: S pressure (hold) · D slide tackle · A a teammate presses too · W the keeper comes out
   A gamepad works too (the standard layout: ✕ ○ □ △, L1, R1, the left stick or the d-pad).
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  const SCRIPT_SRC = (document.currentScript && document.currentScript.src) || '';
  const PL = 52.5, PW = 34, GW = 3.66, GH = 2.44, BR = 0.11, GRAV = 9.81, RD = Math.PI / 180;
  const HEIGHT = 1.82;                       // m: a player
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const hyp = Math.hypot;
  const angWrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const LIN = {};
  const lin = hex => LIN[hex] || (LIN[hex] = (n => [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }))(parseInt(hex.slice(1), 16)));
  const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const colDist = (a, b) => { const x = rgb(a), y = rgb(b); return hyp(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  let seedN = 1;
  const rand = () => { seedN = (seedN * 1664525 + 1013904223) >>> 0; return seedN / 4294967296; };
  const pick = a => a[Math.floor(rand() * a.length)];

  /* ═══ the poses (rig angles, as house-people-three.js's walker editor: px of a 405 px person, degrees) ═══ */
  const FALLRIG = {"keys":["y","z","x","pitch","turn","torso","curl","neck","head","shFlexR","shAbdR","armRotR","elbowR","shFlexL","shAbdL","armRotL","elbowL","hipFlexR","hipAbdR","legRotR","kneeR","ankleR","footOutR","hipFlexL","hipAbdL","legRotL","kneeL","ankleL","footOutL"],"fall":[[141.8,972,0,9.6,0,22.5,0,-10,-17.5,3.9,10.8,-1.3,75.6,27.8,15.8,-15.6,83.8,36.5,-0.2,0.3,84.4,3.3,0,46.7,-0.5,0.4,111.9,37.7,0],[129.5,999,0,15.7,0,18,0,-16,-14,23.1,14.7,-4.3,66.5,40.3,18.7,-15.7,73,23.2,-0.2,0.2,79.5,6.7,0,43.3,-0.5,0.3,99.5,28.5,0],[128.5,1024.1,0,21.8,0,13.5,0,-22,-10.5,42.3,18.5,-7.2,57.4,52.7,21.5,-15.7,62.3,9.9,-0.2,0.2,74.7,10,0,40,-0.4,0.3,87.2,19.3,0],[137.8,1047.2,0,27.8,0,9,0,-28,-7,61.6,22.3,-10.1,48.2,65.1,24.3,-15.8,51.5,-3.4,-0.3,0.1,69.8,13.3,0,36.7,-0.4,0.2,74.8,10.1,0],[144.1,1068.4,0,33.9,0,4.5,0,-34,-3.5,80.8,26.2,-13.1,39.1,77.6,27.2,-15.9,40.8,-16.7,-0.3,0,64.9,16.7,0,33.3,-0.3,0.1,62.4,0.9,0],[147.3,1087.7,0,40,0,0,0,-40,0,100,30,-16,30,90,30,-16,30,-30,-0.3,0,60,20,0,30,-0.3,0,50,-8.3,0],[146.5,1105.1,0,40.7,0,0,0,-39.7,0,99.3,29.5,-17.4,29.7,89.6,29.5,-17.4,29.7,-29.2,-0.3,0.8,58.4,19.5,-0.8,29.2,-0.3,0.8,48.7,-8.1,-0.8],[143.7,1120.5,0,42.9,0,0,0,-38.7,0,97.3,27.9,-21.7,28.9,88.4,27.9,-21.7,28.9,-26.7,-0.1,3.4,53.8,17.8,-3.4,26.6,-0.1,3.4,44.9,-7.3,-3.4],[137.8,1134,0,46.6,0,0,0,-37.1,0,94,25.2,-28.9,27.5,86.5,25.2,-28.9,27.5,-22.6,0.1,7.6,46,15.1,-7.6,22.4,0.1,7.6,38.5,-6.1,-7.6],[127.3,1145.6,0,51.6,0,0,0,-34.9,0,89.2,21.5,-38.9,25.5,83.7,21.5,-38.9,25.5,-16.8,0.4,13.5,35.1,11.2,-13.5,16.5,0.4,13.5,29.6,-4.5,-13.5],[109.9,1155.2,0,58.2,0,0,0,-32.1,0,83.2,16.7,-51.8,23,80.1,16.7,-51.8,23,-9.4,0.7,21,21.1,6.3,-21,9,0.7,21,18.1,-2.3,-21],[82.5,1162.9,0,66.2,0,0,0,-28.6,0,75.8,10.8,-67.6,19.9,75.8,10.8,-67.6,19.9,-0.3,1.2,30.3,4,0.3,-30.3,-0.3,1.2,30.3,4,0.3,-30.3],[81.1,1168.7,0,66.7,0,0,0,-28.4,-1.1,77.5,10.9,-67.7,20.6,77.6,10.9,-67.8,20.6,-0.1,1.5,31.2,4.6,0.3,-27.9,0,2.2,31.2,5.7,0.8,-27.9],[76.9,1172.6,0,67.9,0,0,0,-28,-4.1,82.4,11.2,-68.1,22.6,82.4,11.2,-68.4,22.5,0.4,2.2,33.8,6.1,0.3,-21.4,0.7,4.8,33.8,10.5,2.1,-21.4],[73.4,1174.5,0,69.8,0,0,0,-27.3,-8.7,89.7,11.7,-68.8,25.5,89.7,11.7,-69.4,25.3,1.2,3.4,37.8,8.4,0.3,-11.5,1.7,8.8,37.6,17.8,4,-11.5],[70.3,1174.5,0,72.2,0,0,0,-26.4,-14.4,98.8,12.3,-69.5,29.3,98.9,12.3,-70.6,28.9,2.1,4.8,42.7,11.3,0.2,0.9,3,13.9,42.4,26.8,6.4,0.9],[65.2,1174.5,0,75,0,0,0,-25.4,-20.9,109.2,13,-70.4,33.5,109.4,12.9,-71.9,32.9,3.2,6.4,48.2,14.5,0.2,15,4.6,19.6,47.9,37.1,9.2,15],[58.3,1174.5,0,77.9,0,0,0,-24.3,-27.7,120.2,13.7,-71.3,38,120.4,13.7,-73.3,37.2,4.4,8.1,54.2,18,0.2,29.9,6.2,25.6,53.7,48,12.2,29.9],[50.2,1174.5,0,80.7,0,0,0,-23.2,-34.6,131.1,14.4,-72.2,42.4,131.4,14.4,-74.7,41.5,5.5,9.8,60.1,21.5,0.1,44.7,7.7,31.6,59.4,58.9,15.1,44.7],[42,1174.5,0,83.5,0,0,0,-22.2,-41.1,141.5,15.1,-73.1,46.6,141.9,15,-76,45.5,6.6,11.4,65.6,24.7,0.1,58.8,9.3,37.3,64.9,69.2,17.9,58.8],[34.4,1174.5,0,85.9,0,0,0,-21.3,-46.8,150.6,15.7,-73.8,50.4,151.1,15.6,-77.2,49.1,7.5,12.8,70.5,27.6,0,71.2,10.6,42.4,69.7,78.3,20.3,71.2],[28.4,1174.5,0,87.8,0,0,0,-20.6,-51.4,157.9,16.2,-74.5,53.3,158.4,16.1,-78.2,51.9,8.3,14,74.5,29.9,0,81.1,11.6,46.4,73.5,85.5,22.2,81.1],[27.9,1174.5,0,89,0,0,0,-20.2,-54.4,162.8,16.5,-74.9,55.3,163.2,16.4,-78.8,53.8,8.8,14.7,77.1,31.4,0,87.6,12.3,49,76.1,90.3,23.5,87.6],[27.9,1174.5,0,89.5,0,0,0,-20,-55.5,164.5,16.6,-75,56,165,16.5,-79,54.5,9,15,78,32,0,90,12.6,50,77,92,24,90],[27.9,1174.5,0,89.5,0,0,0,-20,-55.5,164.5,16.6,-75,56,165,16.5,-79,54.5,9,15,78,32,0,90,12.6,50,77,92,24,90]],"getUp":[[24,0,0,89.5,0,0,0,-8.5,-55.5,164.5,16.6,-75,56,165,16.5,-79,54.5,9,15,78,32,2.3,-77.2,12.6,50,77,92,14.5,-66.1],[24,0,0,89.5,0,0,0,-8.5,-55.5,164.5,16.6,-75,56,165,16.5,-79,54.5,9,15,78,32,2.3,-77.2,12.6,50,77,92,14.5,-66.1],[24,0,0,89.5,0,0,0,-8.5,-55.5,164.5,16.6,-75,56,165,16.5,-79,54.5,9,15,78,32,2.3,-77.2,12.6,50,77,92,14.5,-66.1],[24,0,0,89.5,0,0,0,-8.5,-55.5,164.5,16.6,-75,56,165,16.5,-79,54.5,9,15,78,32,2.3,-77.2,12.6,50,77,92,14.5,-66.1],[24,0,0,89.5,0,0,0,-8.5,-55.5,164.5,16.6,-75,56,165,16.5,-79,54.5,9,15,78,32,2.3,-77.2,12.6,50,77,92,14.5,-66.1],[24,0,0,89.5,0,0,0,-8.5,-55.5,164.5,16.6,-75,56,165,16.5,-79,54.5,9,15,78,32,2.3,-77.2,12.6,50,77,92,14.5,-66.1],[24,0,0,89.5,0,0,0,-8.5,-55.5,164.5,16.6,-75,56,165,16.5,-79,54.5,9,15,78,32,2.3,-77.2,12.6,50,77,92,14.5,-66.1],[24,0,0,89.5,0,0,0,-8.5,-55.5,164.5,16.6,-75,56,165,16.5,-79,54.5,9,15,78,32,2.3,-77.2,12.6,50,77,92,14.5,-66.1],[24.7,0,0,89.2,0,0,0,-8.7,-54.8,163.3,16.6,-74.9,55.6,163.8,16.4,-78.9,54.1,8.9,14.8,77.4,31.7,2.3,-76.7,12.5,49.4,76.4,91,14.4,-65.7],[29.4,0,0,87.2,0,0,0,-10.4,-50.1,155,16.1,-74.3,52.5,155.4,15.9,-77.9,51.1,8.1,13.7,73.4,29.3,2.1,-72.7,11.4,45.3,72.5,83.5,13.2,-62.6],[37.5,0,0,83.8,0,0,0,-13.4,-42.1,140.6,15.2,-73.2,47.2,141,15.1,-76.2,46.1,6.8,11.6,66.5,25.2,1.8,-65.9,9.5,38.2,65.7,70.7,11.1,-57.4],[47.5,0,0,79.6,0,0,0,-17,-32,122.7,14.2,-71.9,40.7,123,14.1,-74.2,39.8,5.1,9.1,57.8,20.1,1.5,-57.4,7.2,29.3,57.2,54.7,8.5,-51],[58.1,0,0,75.2,0,0,0,-20.9,-21.4,103.8,13,-70.4,33.8,104,13,-72,33.2,3.3,6.5,48.7,14.8,1.1,-48.4,4.7,20,48.3,37.9,5.8,-44.1],[67.9,0,0,71.1,0,0,0,-24.4,-11.6,86.5,12,-69.1,27.4,86.6,12,-70,27.1,1.7,4.1,40.3,9.9,0.7,-40.2,2.4,11.4,40.1,22.4,3.3,-37.8],[68.7,0,0,70.7,0,0,0,-24.7,-10.8,84.9,11.9,-69,26.8,85,11.9,-69.8,26.5,2.1,3.8,37.8,10.5,-0.1,-37.7,2.8,10.6,37.6,22.1,2.3,-35.5],[72.8,0,0,65.8,0,1.6,0,-25,-5.8,76.6,7.3,-68.3,14.5,76.7,7.3,-68.7,14.3,9.9,4.7,24.8,30.9,-16.1,-26.3,10.3,8.3,24.7,37.2,-14.8,-25.1],[74.4,0,0,53.5,0,7.7,0,-21.2,-0.9,64.9,3.1,-67.5,3.5,64.9,3.1,-67.6,3.4,20.4,13.7,14.8,77.7,-52.3,-33,20.5,14.3,14.7,78.6,-52.1,-32.8],[71.4,0,0,41.3,0,14.7,0,-15,0,58.9,2.2,-67.4,1.6,58.9,2.2,-67.4,1.6,21.8,29.7,13.9,110.6,-66.3,-89.8,21.8,29.7,13.9,110.6,-66.3,-89.8],[67.6,0,0,29.6,0,21.6,0,-8.6,0,54.5,1.9,-67.4,1.6,54.5,1.9,-67.4,1.6,29.2,47.8,5.1,133.1,-56.6,-127.3,29.2,47.8,5.1,133.1,-56.6,-127.3],[63.9,0,0,18.2,0,28.3,0,-2.4,0,50.4,1.7,-67.4,1.6,50.4,1.7,-67.4,1.6,64.3,52.1,-25.2,147.8,-57,-122.6,64.3,52.1,-25.2,147.8,-57,-122.6],[60.8,0,0,8.6,0,33.9,0,2.8,0,47.2,1.5,-67.4,1.6,47.2,1.5,-67.4,1.6,97.1,40.1,-39.4,149.9,-54.2,-78.8,97.1,40.1,-39.4,149.9,-54.2,-78.8],[58.7,0,0,2.1,0,37.7,0,6.3,0,45,1.4,-67.4,1.6,45,1.4,-67.4,1.6,111.1,38.5,-35.2,144.8,-38.3,-60.4,111.1,38.5,-35.2,144.8,-38.3,-60.4],[58.1,0,0,0.4,0,38.7,0,7.3,0,44.5,1.4,-67.4,1.6,44.5,1.4,-67.4,1.6,113.4,39.5,-33.2,142.9,-33.9,-58.3,113.4,39.5,-33.2,142.9,-33.9,-58.3],[58.1,0,0,0.3,0,34.5,9.3,-0.2,-1.9,45.9,1.3,-49.9,7,45.9,1.3,-49.9,7,115.1,39.6,-33.1,142.8,-32.1,-57.6,115.1,39.6,-33.1,142.8,-32.1,-57.6],[58,0,0,0.1,0,26.7,26.7,-14,-5.6,48.6,1.3,-17.5,17.1,48.6,1.3,-17.5,17.1,118.3,39.7,-32.8,142.5,-28.7,-56.4,118.3,39.7,-32.8,142.5,-28.7,-56.4],[58,0,0,0,0,22.5,36,-21.5,-7.5,50,1.3,0,22.5,50,1.3,0,22.5,120,39.8,-32.7,142.4,-26.9,-55.7,120,39.8,-32.7,142.4,-26.9,-55.7],[58,0,0,0,0,22.5,36,-21.5,-7.5,50,1.3,0,22.5,50,1.3,0,22.5,120,39.8,-32.7,142.4,-26.9,-55.7,120,39.8,-32.7,142.4,-26.9,-55.7],[58,0,0,0,0,22.5,36,-21.5,-7.5,50,1.3,0,22.5,50,1.3,0,22.5,120,39.8,-32.7,142.4,-26.9,-55.7,120,39.8,-32.7,142.4,-26.9,-55.7],[58,0,0,0,0,22.5,35.9,-21.3,-7.7,50.4,1.8,-1.1,23.5,50,1.1,-0.6,22.3,119.8,39.6,-32.7,142.2,-27,-55.4,119.5,39.6,-32.4,142.5,-27.1,-55.5],[58,0,0,0,0,22.8,35.2,-19.9,-9.3,53,4.7,-8.7,30.7,50.2,-0.3,-4.9,20.9,118.4,37.8,-33,140.8,-27.5,-53,115.6,38.2,-30.1,143.4,-28.5,-53.6],[58,0,0,0,0,23.3,34.1,-17.5,-12.1,57.4,9.9,-21.8,43.1,50.6,-2.7,-12.4,18.4,116,34.8,-33.5,138.4,-28.3,-49,108.9,35.7,-26.3,144.8,-31,-50.4],[58,0,0,0,0,24,32.6,-14.5,-15.5,62.9,16.2,-38.1,58.5,51.1,-5.8,-21.6,15.3,113,31,-34.1,135.4,-29.3,-43.9,100.5,32.7,-21.6,146.7,-34,-46.5],[58,0,0,0,0,24.7,31.1,-11.4,-19.2,68.7,22.9,-55.3,74.7,51.5,-9,-31.3,12.1,109.9,27,-34.7,132.3,-30.4,-38.6,91.7,29.5,-16.6,148.6,-37.2,-42.3],[58,0,0,0,0,25.3,29.7,-8.5,-22.5,74.1,29.1,-71.1,89.7,52,-12,-40.3,9.1,107,23.4,-35.3,129.4,-31.4,-33.7,83.6,26.5,-12,150.4,-40.1,-38.5],[58,0,0,0,0,25.7,28.6,-6.2,-25.1,78.2,33.9,-83.3,101.2,52.3,-14.3,-47.2,6.8,104.7,20.5,-35.8,127.2,-32.1,-29.9,77.4,24.2,-8.4,151.8,-42.4,-35.6],[58,0,0,0,0,26,28,-5.1,-26.4,80.4,36.3,-89.6,107.1,52.5,-15.4,-50.8,5.6,103.6,19.1,-36,126.1,-32.5,-27.9,74.2,23.1,-6.6,152.5,-43.5,-34],[59.5,0,0,0,0,25.7,27.7,-5,-26.1,79.4,36,-88.7,106.1,51.9,-15.2,-50.4,5.7,102.4,18.9,-35.6,124.8,-32.2,-27.6,73.4,22.8,-6.5,150.8,-43.1,-33.6],[70.3,0,0,0,0,23.5,25.3,-4.6,-23.9,72.6,33.5,-82.5,98.4,47.4,-13.3,-47.4,6.6,94.3,17.2,-32.5,115.4,-30.2,-25.2,67.8,20.8,-6,139.3,-40.1,-30.7],[88.9,0,0,0,0,19.7,21.2,-3.8,-20,60.9,29.2,-71.8,85.1,39.8,-10,-42.4,8.2,80.4,14.4,-27.3,99.5,-26.7,-21.2,58.1,17.4,-5,119.4,-35,-25.8],[111.9,0,0,0,0,15,16.2,-2.9,-15.2,46.4,23.9,-58.4,68.7,30.3,-5.9,-36.1,10.1,63.1,10.9,-20.7,79.6,-22.3,-16.1,46.1,13.2,-3.8,94.8,-28.6,-19.6],[136.2,0,0,0,0,10,10.8,-2,-10.2,31.1,18.3,-44.4,51.4,20.3,-1.7,-29.4,12.2,44.8,7.2,-13.8,58.6,-17.6,-10.8,33.5,8.7,-2.5,68.7,-21.9,-13.1],[158.6,0,0,0,0,5.4,5.9,-1.1,-5.5,16.9,13.1,-31.4,35.4,11.1,2.3,-23.3,14.1,28,3.8,-7.5,39.2,-13.4,-5.9,21.8,4.6,-1.4,44.8,-15.7,-7.1],[175.9,0,0,0,0,1.9,2.1,-0.4,-2,6.1,9.1,-21.5,23.1,4,5.3,-18.6,15.6,15,1.2,-2.6,24.4,-10.1,-2.1,12.8,1.5,-0.5,26.3,-10.9,-2.5],[184.8,0,0,0,0,0.1,0.1,0,-0.1,0.5,7.1,-16.3,16.8,0.4,6.9,-16.2,16.3,8.3,-0.2,-0.1,16.7,-8.4,-0.1,8.2,-0.2,0,16.8,-8.5,-0.1],[185.3,0,0,0,0,0,0,0,0,0.1,7,-16,16.4,0.1,7,-16,16.4,7.9,-0.3,0,16.2,-8.3,0,7.9,-0.3,0,16.2,-8.3,0],[185.3,0,0,0,0,0,0,0,0,0.1,7,-16,16.4,0.1,7,-16,16.4,7.9,-0.3,0,16.2,-8.3,0,7.9,-0.3,0,16.2,-8.3,0],[185.3,0,0,0,0,0,0,0,0,0.1,7,-16,16.4,0.1,7,-16,16.4,7.9,-0.3,0,16.2,-8.3,0,7.9,-0.3,0,16.2,-8.3,0],[185.3,0,0,0,0,0,0,0,0,0.1,7,-16,16.4,0.1,7,-16,16.4,7.9,-0.3,0,16.2,-8.3,0,7.9,-0.3,0,16.2,-8.3,0],[185.3,0,0,0,0,0,0,0,0,0.1,7,-16,16.4,0.1,7,-16,16.4,7.9,-0.3,0,16.2,-8.3,0,7.9,-0.3,0,16.2,-8.3,0],[185.3,0,0,0,0,0,0,0,0,0.1,7,-16,16.4,0.1,7,-16,16.4,7.9,-0.3,0,16.2,-8.3,0,7.9,-0.3,0,16.2,-8.3,0],[185.3,0,0,0,0,0,0,0,0,0.1,7,-16,16.4,0.1,7,-16,16.4,7.9,-0.3,0,16.2,-8.3,0,7.9,-0.3,0,16.2,-8.3,0]]};
  const STAND = { y: 185.3, shFlexR: 0.1, shAbdR: 7, armRotR: -16, elbowR: 16.4, shFlexL: 0.1, shAbdL: 7, armRotL: -16, elbowL: 16.4,
    hipFlexR: 7.9, hipAbdR: -0.3, kneeR: 16.2, ankleR: -8.3, hipFlexL: 7.9, hipAbdL: -0.3, kneeL: 16.2, ankleL: -8.3 };
  const R = o => Object.assign({}, STAND, o);
  const POSE = {
    stand: R({}),
    windup: R({ y: 182.7, torso: -3.9, shFlexR: -24.3, shAbdR: 29.4, elbowR: 29.6, shFlexL: 34, shAbdL: 37.1, elbowL: 29.6, hipFlexR: -30.9, kneeR: 95.7, ankleR: 32.8, hipFlexL: 11.9, kneeL: 25.7, ankleL: -8 }),
    strike: R({ y: 185.9, torso: -15.1, shFlexR: 37.8, shAbdR: 30.6, elbowR: 38.9, shFlexL: -16.7, shAbdL: 50.6, elbowL: 28.9, hipFlexR: 86.2, kneeR: 9.6, ankleR: 34.7, hipFlexL: 4.7, kneeL: 15.1, ankleL: -0.7 }),
    follow: R({ y: 185.4, torso: -8.8, shFlexR: 22, shAbdR: 19.6, elbowR: 29.4, shFlexL: -11, shAbdL: 30.6, elbowL: 23.9, hipFlexR: 54.1, kneeR: 11.7, ankleR: 15, hipFlexL: 5.8, kneeL: 15, ankleL: -3.7 }),
    pwind: R({ y: 184, torso: -2, shFlexR: -15, shAbdR: 22, elbowR: 25, shFlexL: 20, shAbdL: 28, elbowL: 25, hipFlexR: -18, legRotR: 25, kneeR: 55, ankleR: 15, footOutR: 30, hipFlexL: 10, kneeL: 20 }),
    pstrike: R({ y: 185, torso: -6, shFlexR: 18, shAbdR: 25, elbowR: 30, shFlexL: -10, shAbdL: 35, elbowL: 25, hipFlexR: 42, hipAbdR: 8, legRotR: 45, kneeR: 12, ankleR: 5, footOutR: 50, hipFlexL: 6, kneeL: 16 }),
    gkReady: R({ y: 158, torso: 20, neck: -14, hipFlexR: 36, hipFlexL: 36, hipAbdR: 12, hipAbdL: 12, kneeR: 48, kneeL: 48, ankleR: -14, ankleL: -14,
      shFlexR: 38, shFlexL: 38, shAbdR: 30, shAbdL: 30, elbowR: 55, elbowL: 55 }),
    gkHold: R({ torso: 8, shFlexR: 55, shFlexL: 55, shAbdR: 12, shAbdL: 12, elbowR: 100, elbowL: 100 }),
    stretch: R({ y: 185, neck: -6, shFlexR: 172, shFlexL: 172, shAbdR: 10, shAbdL: 10, elbowR: 4, elbowL: 4, hipFlexR: -4, hipFlexL: 16, kneeR: 6, kneeL: 30, ankleR: 25, ankleL: 25 }),
    crouchSave: R({ y: 150, torso: 35, neck: -20, hipFlexR: 55, hipFlexL: 55, kneeR: 70, kneeL: 70, ankleR: -20, ankleL: -20, shFlexR: 70, shFlexL: 70, shAbdR: 12, shAbdL: 12, elbowR: 30, elbowL: 30 }),
    slide: R({ y: 40, pitch: -62, torso: 26, neck: 18, shFlexR: -40, shAbdR: 50, elbowR: 25, shFlexL: -55, shAbdL: 60, elbowL: 20,
      hipFlexR: 34, kneeR: 4, ankleR: 18, hipFlexL: 2, hipAbdL: 10, kneeL: 112, ankleL: 15 }),
    throwUp: R({ torso: -14, neck: 10, shFlexR: 176, shFlexL: 176, shAbdR: 10, shAbdL: 10, elbowR: 100, elbowL: 100, hipFlexR: -10, kneeR: 18, hipFlexL: 26, kneeL: 22 }),
    throwRel: R({ torso: 22, shFlexR: 105, shFlexL: 105, shAbdR: 8, shAbdL: 8, elbowR: 10, elbowL: 10, hipFlexR: -16, kneeR: 24, hipFlexL: 32, kneeL: 22 }),
    cheer: R({ neck: -16, shFlexR: 166, shFlexL: 166, shAbdR: 28, shAbdL: 28, elbowR: 15, elbowL: 15 }),
    header: R({ torso: -16, neck: -26, shFlexR: 42, shFlexL: 42, shAbdR: 44, shAbdL: 44, elbowR: 70, elbowL: 70, hipFlexR: 22, hipFlexL: -8, kneeR: 62, kneeL: 74, ankleR: 20, ankleL: 20 }),
    sad: R({ torso: 28, neck: 30, head: 20, shFlexR: 5, shFlexL: 5, shAbdR: 4, shAbdL: 4, elbowR: 10, elbowL: 10 })
  };
  let KEYS = null;
  function mixRig(a, b, t) { const o = {}; for (const k of KEYS) { const x = +a[k] || 0, y = +b[k] || 0; o[k] = x + (y - x) * t; } return o; }
  /* a pose at time t (s) of keyframes [[t, pose], …] */
  function keyed(keys, t) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [t0, a] = keys[i - 1], [t1, b] = keys[i]; return mixRig(a, b, smooth((t - t0) / (t1 - t0))); }
    return keys[keys.length - 1][1];
  }
  let FALL = null, GETUP = null;
  function framesRig(arr, t, fps) {           // the fall and get-up of the lesson moves, at fps
    const f = clamp(t * fps, 0, arr.length - 1), i = Math.floor(f), j = Math.min(arr.length - 1, i + 1), u = f - i;
    return mixRig(arr[i], arr[j], u);
  }

  /* ═══ the game ═══ */
  function init(THREE, opts) {
    const HP = global.HousePeople3D, NAT = global.SoccerNations;
    KEYS = HP.RIG.map(r => r[0]);
    if (FALLRIG) {
      const toObj = f => { const o = {}; FALLRIG.keys.forEach((k, i) => o[k] = f[i]); return o; };
      FALL = FALLRIG.fall.map(toObj); GETUP = FALLRIG.getUp.map(toObj);
      const z0 = FALL[0].z; FALL.forEach(o => o.z -= z0); const g0 = GETUP[0].z; GETUP.forEach(o => o.z -= g0);
    }
    const root = opts.root;
    const $ = s => root.querySelector(s);
    const stage = $('.sg-stage');
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: !!opts.test });
    renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    stage.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#9cc6ec');
    const camera = new THREE.PerspectiveCamera(30, 16 / 9, 1, 900);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6a8a5a, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(-30, 80, 40); scene.add(sun);

    /* ── the pitch: stripes and lines drawn on a canvas ── */
    {
      const S = 20, M = 6, W = Math.round((2 * PL + 2 * M) * S), H = Math.round((2 * PW + 2 * M) * S);
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
      c.fillStyle = '#3f8f3a'; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 18; i++) { c.fillStyle = i % 2 ? '#3a8636' : '#459a40'; c.fillRect((M + i * (2 * PL / 18)) * S, 0, (2 * PL / 18) * S + 1, H); }
      const X = x => (x + PL + M) * S, Z = z => (z + PW + M) * S;
      c.strokeStyle = 'rgba(255,255,255,0.92)'; c.lineWidth = 0.13 * S; c.fillStyle = 'rgba(255,255,255,0.92)';
      c.strokeRect(X(-PL), Z(-PW), 2 * PL * S, 2 * PW * S);
      c.beginPath(); c.moveTo(X(0), Z(-PW)); c.lineTo(X(0), Z(PW)); c.stroke();
      c.beginPath(); c.arc(X(0), Z(0), 9.15 * S, 0, 7); c.stroke();
      c.beginPath(); c.arc(X(0), Z(0), 0.25 * S, 0, 7); c.fill();
      for (const s of [-1, 1]) {
        const gx = s * PL;
        c.strokeRect(Math.min(X(gx), X(gx - s * 16.5)), Z(-20.16), 16.5 * S, 40.32 * S);
        c.strokeRect(Math.min(X(gx), X(gx - s * 5.5)), Z(-9.16), 5.5 * S, 18.32 * S);
        c.beginPath(); c.arc(X(gx - s * 11), Z(0), 0.22 * S, 0, 7); c.fill();
        const a = Math.acos(5.5 / 9.15);
        c.beginPath(); c.arc(X(gx - s * 11), Z(0), 9.15 * S, s > 0 ? Math.PI - a : -a, s > 0 ? Math.PI + a : a); c.stroke();
        for (const t of [-1, 1]) { c.beginPath(); c.arc(X(gx), Z(t * PW), 1 * S, 0, 7); c.stroke(); }
      }
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const pitch = new THREE.Mesh(new THREE.PlaneGeometry(2 * PL + 2 * M, 2 * PW + 2 * M).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex }));
      scene.add(pitch);
      const apron = new THREE.Mesh(new THREE.PlaneGeometry(260, 200).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#3a7a35' }));
      apron.position.y = -0.02; scene.add(apron);
    }
    /* ── the goals: posts, bar, net ── */
    const ND = 2;                                  // m: how deep the goal is
    const nets = { list: [] };
    {
      const white = new THREE.MeshLambertMaterial({ color: '#ffffff' });
      const ncv = document.createElement('canvas'); ncv.width = ncv.height = 64; const nc = ncv.getContext('2d');
      nc.strokeStyle = 'rgba(255,255,255,0.85)'; nc.lineWidth = 3; nc.strokeRect(0, 0, 64, 64);
      const ntex = new THREE.CanvasTexture(ncv); ntex.wrapS = ntex.wrapT = THREE.RepeatWrapping;
      const netM = (w, h) => { const t = ntex.clone(); t.needsUpdate = true; t.repeat.set(w / 0.25, h / 0.25); return new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.2 }); };
      for (const s of [-1, 1]) {
        const g = new THREE.Group();
        const post = new THREE.CylinderGeometry(0.06, 0.06, GH, 10);
        for (const t of [-1, 1]) { const m = new THREE.Mesh(post, white); m.position.set(0, GH / 2, t * GW); g.add(m); }
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2 * GW + 0.12, 10), white); bar.rotation.x = Math.PI / 2; bar.position.y = GH; g.add(bar);
        const D = ND;
        /* the net: four panels of a fine grid that the ball can push out (see nets.update) */
        const panel = (w, h, cols, rows, mtx, n, kind) => {
          const geo = new THREE.PlaneGeometry(w, h, cols, rows).applyMatrix4(mtx);
          const pos = geo.attributes.position; pos.setUsage(THREE.DynamicDrawUsage);
          const m = new THREE.Mesh(geo, netM(w, h)); m.frustumCulled = false; scene.add(m);
          nets.list.push({ s, kind, n, geo, rest: Float32Array.from(pos.array), off: new Float32Array(pos.count), vel: new Float32Array(pos.count), cols: cols + 1, rows: rows + 1, live: 0 });
        };
        const M4 = () => new THREE.Matrix4();
        panel(2 * GW, GH, 30, 10, M4().makeTranslation(s * (PL + D), GH / 2, 0).multiply(M4().makeRotationY(Math.PI / 2)), [s, 0, 0], 'back');
        panel(D, 2 * GW, 8, 30, M4().makeTranslation(s * (PL + D / 2), GH, 0).multiply(M4().makeRotationX(-Math.PI / 2)), [0, 1, 0], 'top');
        for (const t of [-1, 1]) panel(D, GH, 8, 10, M4().makeTranslation(s * (PL + D / 2), GH / 2, t * GW), [0, 0, t], 'side');
        g.position.x = s * PL; scene.add(g);
      }
      /* corner flags */
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6), white); p.position.set(sx * PL, 0.75, sz * PW); scene.add(p);
        const f = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshBasicMaterial({ color: '#ffd400', side: THREE.DoubleSide })); f.position.set(sx * PL + 0.2 * -sx, 1.35, sz * PW); scene.add(f);
      }
    }
    /* ── the stands (stepped concrete), the boards, and the audience ── */
    const ROWS = 11, STEP_H = 0.5, STEP_D = 0.85, GAP = 0.66;
    const stands = [                               // (where the first row starts, which way it faces, how long)
      { cx: 0, cz: PW + 6, nx: 0, nz: -1, len: 2 * PL + 10 }, { cx: 0, cz: -(PW + 6), nx: 0, nz: 1, len: 2 * PL + 10 },
      { cx: PL + 7, cz: 0, nx: -1, nz: 0, len: 2 * PW + 6 }, { cx: -(PL + 7), cz: 0, nx: 1, nz: 0, len: 2 * PW + 6 }];
    {
      const conc = new THREE.MeshLambertMaterial({ color: '#8e98a3' }), conc2 = new THREE.MeshLambertMaterial({ color: '#76808b' });
      for (const s of stands) {
        for (let r = 0; r < ROWS; r++) {
          const w = s.nx ? STEP_D : s.len, d = s.nx ? s.len : STEP_D, h = STEP_H * (r + 1) + 0.6;
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), r % 2 ? conc : conc2);
          m.position.set(s.cx - s.nx * (r * STEP_D + STEP_D / 2), h / 2 - 0.02, s.cz - s.nz * (r * STEP_D + STEP_D / 2)); scene.add(m);
        }
        const back = new THREE.Mesh(new THREE.BoxGeometry(s.nx ? 0.6 : s.len, STEP_H * ROWS + 4, s.nx ? s.len : 0.6), conc2);
        back.position.set(s.cx - s.nx * (ROWS * STEP_D + 0.3), (STEP_H * ROWS + 4) / 2, s.cz - s.nz * (ROWS * STEP_D + 0.3)); scene.add(back);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(s.nx ? ROWS * STEP_D + 2 : s.len, 0.3, s.nx ? s.len : ROWS * STEP_D + 2), new THREE.MeshLambertMaterial({ color: '#c9d1d9' }));
        roof.position.set(s.cx - s.nx * (ROWS * STEP_D / 2), STEP_H * ROWS + 4, s.cz - s.nz * (ROWS * STEP_D / 2)); if (s.nz > 0) scene.add(roof);
      }
      /* advertising boards (plain colours, no brands) */
      /* 30 m of boards on a 2048 × 64 canvas (as wide for its height as the board is, so the letters keep their shape):
         six panels, each word made to fit its panel */
      const BW = 2048, BH = 64, bcv = document.createElement('canvas'); bcv.width = BW; bcv.height = BH; const bc = bcv.getContext('2d');
      const words = ['⚽ ENGLISH MATERIALS', '🤝 PLAY FAIR', '🥅 GOAL!', '👥 TEAMWORK', '🎯 PRACTICE MAKES PERFECT', '👏 WELL PLAYED'];
      const cols = ['#1565c0', '#c62828', '#2e7d32', '#ef8f00', '#6a1b9a', '#00838f'], pw = BW / 6;
      bc.textAlign = 'center'; bc.textBaseline = 'middle';
      for (let i = 0; i < 6; i++) {
        const x0 = Math.round(i * pw);
        bc.fillStyle = cols[i]; bc.fillRect(x0, 0, Math.ceil(pw) + 1, BH);
        bc.fillStyle = 'rgba(255,255,255,0.18)'; bc.fillRect(x0, 0, Math.ceil(pw) + 1, 5); bc.fillRect(x0, BH - 5, Math.ceil(pw) + 1, 5);
        const font = n => `900 ${n}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        let fs = 34; bc.font = font(fs);
        while (bc.measureText(words[i]).width > pw - 26 && fs > 12) bc.font = font(--fs);
        bc.fillStyle = '#fff'; bc.fillText(words[i], x0 + pw / 2, BH / 2 + 2);
      }
      const btex = new THREE.CanvasTexture(bcv); btex.colorSpace = THREE.SRGBColorSpace; btex.wrapS = THREE.RepeatWrapping;
      for (const s of stands) {
        const L = s.len - 6, t = btex.clone(); t.needsUpdate = true; t.repeat.set(L / 30, 1);
        const b = new THREE.Mesh(new THREE.BoxGeometry(s.nx ? 0.15 : L, 0.9, s.nx ? L : 0.15), new THREE.MeshLambertMaterial({ map: t }));
        b.position.set(s.cx * (s.nx ? (Math.abs(s.cx) - 3) / Math.abs(s.cx) : 1), 0.45, s.cz * (s.nz ? (Math.abs(s.cz) - 2.5) / Math.abs(s.cz) : 1)); scene.add(b);
      }
    }
    const fans = { meshes: [], uni: { uT: { value: 0 }, uEx: { value: 0 }, uGoalX: { value: PL }, uBoost: { value: 0 }, uBeat0: { value: new THREE.Vector4(9, 9, 0, 0) }, uBeat1: { value: new THREE.Vector4(9, 9, 0, 0) }, uSAmt: { value: 0.3 }, uMos: { value: 0 }, uGrp: { value: [0, 0, 0, 0, 0, 0, 0, 0] } } };
    function buildFans(cols, skins) {
      fans.meshes.forEach(m => { scene.remove(m); m.geometry.dispose(); });
      fans.meshes = [];
      const seats = [];
      for (const s of stands) for (let r = 0; r < ROWS; r++) {
        const n = Math.floor((s.len - 4) / GAP);
        for (let i = 0; i < n; i++) {
          if (rand() < 0.08) continue;                // (an empty seat here and there)
          const u = -s.len / 2 + 2 + (i + 0.5) * GAP + (rand() - 0.5) * 0.12;
          const d = r * STEP_D + STEP_D * 0.55;
          seats.push({ x: s.cx - s.nx * d + (s.nx ? 0 : u), y: STEP_H * (r + 1) + 0.6, z: s.cz - s.nz * d + (s.nx ? u : 0), yaw: Math.atan2(s.nx, s.nz), s: stands.indexOf(s), r, u });
        }
      }
      const N = seats.length;
      const mk = (geo, parts) => {
        const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
        mat.onBeforeCompile = sh => {
          Object.assign(sh.uniforms, fans.uni);
          sh.vertexShader = 'uniform float uT, uEx, uGoalX, uBoost;\nuniform vec4 uBeat0, uBeat1;\nuniform float uSAmt, uMos;\nuniform float uGrp[8];\nattribute vec4 aFan;\nattribute float aTeam;\nattribute vec4 aSg;\nattribute float aGrp;\n' + sh.vertexShader
            .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
              float seatX = instanceMatrix[3][0];
              float nearG = 1.0 - clamp(abs(seatX - uGoalX) / 115.0, 0.0, 1.0);
              float ex = clamp(uEx * (0.45 + 0.55 * nearG) + uBoost, 0.0, 1.0);
              float th = 0.0;
              /* on the chant's beat: arms up, a little hop · each fan late by his own amount, some harder, some not at all */
              vec4 bt = aTeam < 0.25 ? uBeat0 : uBeat1;
              float r1 = fract(aFan.x * 7.31 + aFan.y * 3.7), r2 = fract(aFan.x * 13.7 + aFan.w * 5.3), r3 = fract(aFan.y * 11.3 + aFan.x * 2.9);
              float lag = 0.02 + r1 * r1 * 0.26 + 0.05 * sin(uT * (1.3 + r2) + aFan.x * 4.0);
              float db = bt.x - lag, kb = bt.z; if (db < 0.0) { db = bt.y - lag; kb = bt.w; }
              float cp = (aTeam > 0.25 && aTeam < 0.75) || r3 < 0.28 ? 0.0 : kb * exp(-max(db, 0.0) / (0.1 + r2 * 0.14)) * step(0.0, db) * (0.45 + 0.75 * r2);
              if (aFan.z != 0.0) { th = mix(0.2, 2.85, smoothstep(0.0, 1.0, ex * 1.6 - aFan.w)) * (0.85 + 0.3 * abs(sin(uT * 7.0 * aFan.y + aFan.x))); th = max(th, cp * (2.2 + 0.7 * r1));
                float gg = aGrp >= 0.0 ? uGrp[int(aGrp)] : 0.0, gu = smoothstep(aSg.w * 0.4, aSg.w * 0.4 + 0.3, gg) * (1.0 - smoothstep(0.0, 0.2, uMos));
                float sw = 0.5 + 0.5 * sin(uT * aSg.z + aSg.y), sup = aSg.x > 0.5 ? smoothstep(aSg.w, aSg.w + 0.1, sw * uSAmt) * (1.0 - smoothstep(0.0, 0.2, uMos)) * (1.0 - step(0.001, gg)) : 0.0;
                th = max(th, max(max(sup, gu), smoothstep(aSg.w * 0.5, aSg.w * 0.5 + 0.35, uMos)) * 2.75); }       // (holding a sign or a card up)
              float cth = cos(-th), sth = sin(-th);
              objectNormal = vec3(objectNormal.x, objectNormal.y * cth - objectNormal.z * sth, objectNormal.y * sth + objectNormal.z * cth);`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
              transformed = vec3(transformed.x, transformed.y * cth - transformed.z * sth, transformed.y * sth + transformed.z * cth);
              float amp = 0.015 + 0.5 * ex * ex;
              transformed.y += amp * abs(sin(uT * (2.6 + 5.0 * ex) * aFan.y + aFan.x)) + cp * (0.04 + 0.1 * r3);`);
        };
        const m = new THREE.InstancedMesh(geo, mat, N * parts.length);
        const fan = new Float32Array(N * parts.length * 4), tm = new Float32Array(N * parts.length), sg = new Float32Array(N * parts.length * 4), gr = new Float32Array(N * parts.length);
        const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), C = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
        let k = 0;
        seats.forEach((st, i) => {
          Q.setFromAxisAngle(Y, st.yaw);
          for (const p of parts) {
            V.set(p.x, p.y, 0).applyQuaternion(Q).add(new THREE.Vector3(st.x, st.y, st.z));
            S.set(p.s || 1, p.s || 1, p.s || 1);
            M.compose(V, Q, S); m.setMatrixAt(k, M);
            C.set(p.col(st, i)); m.setColorAt(k, C);
            tm[k] = st.team; gr[k] = st.grp; sg.set(st.sg, k * 4); fan[k * 4] = st.ph; fan[k * 4 + 1] = st.fq; fan[k * 4 + 2] = p.arm || 0; fan[k * 4 + 3] = st.th;
            k++;
          }
        });
        geo.setAttribute('aFan', new THREE.InstancedBufferAttribute(fan, 4)); geo.setAttribute('aTeam', new THREE.InstancedBufferAttribute(tm, 1)); geo.setAttribute('aSg', new THREE.InstancedBufferAttribute(sg, 4)); geo.setAttribute('aGrp', new THREE.InstancedBufferAttribute(gr, 1));
        m.frustumCulled = false; scene.add(m); fans.meshes.push(m);
      };
      seats.forEach(st => { st.ph = rand() * 6.28; st.fq = 0.8 + rand() * 0.45; st.th = rand() * 0.8; st.team = 0.5; st.shirt = rand() < 0.8 ? (k => (st.team = k < 3 || k === 5 ? 0 : 1, cols[k]))(Math.floor(rand() * cols.length)) : pick(['#ffffff', '#222222', '#888888', '#d32f2f', '#1976d2', '#fbc02d']); st.skin = pick(skins); st.hair = pick(['#1b1410', '#2e1f18', '#4a3220', '#6b4a2b', '#b08a50']); });
      seats.forEach(st => {                     // a sign: 1 in 10 a flag, 1 in 10 the endonym, 1 in 10 a player's name
        const tk = st.team === 0.5 ? (Math.random() < 0.6 ? 0 : 1) : st.team, q = Math.random();
        const kind = q < 0.1 ? 0 : q < 0.2 ? 1 : q < 0.3 ? 2 + Math.floor(Math.random() * 14) : -1;
        st.cell = tk * 16 + Math.max(0, kind);
        st.sg = [kind >= 0 ? 1 : 0, Math.random() * 6.28, 0.25 + Math.random() * 0.5, 0.35 + Math.random() * 0.6];
      });
      signs.groups = assignGroups(seats);
      const torso = new THREE.CylinderGeometry(0.19, 0.23, 0.62, 8).translate(0, 0.31, 0);
      const head = new THREE.SphereGeometry(0.13, 10, 8).translate(0, 0.8, 0);
      const arm = new THREE.CylinderGeometry(0.055, 0.05, 0.56, 6).translate(0, -0.28, 0);
      mk(torso, [{ x: 0, y: 0, col: st => st.shirt }]);
      mk(head, [{ x: 0, y: 0, col: st => st.skin }]);
      mk(arm, [{ x: -0.25, y: 0.58, arm: 1, col: st => st.skin }, { x: 0.25, y: 0.58, arm: -1, col: st => st.skin }]);
      buildSigns(seats);
    }
    /* ═══ the signs: about one fan in ten holds up a flag, one in ten the country's own name, one in ten a player's
       name ("😀 SILVA GO!", "#1", "CHAMPION"); now and then — and after a goal — the whole stadium holds up cards that
       make a picture across each stand: the flag, simplified, or a word in a 3×5 pixel font ═══ */
    const FONT35 = {        // 3 wide × 5 tall, row by row (1 = card up)
      A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
      G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
      M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101',
      S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
      Y: '101101010010010', Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
      4: '101101111001001', 5: '111100110001110', 6: '011100110101010', 7: '111001010010010', 8: '010101010101010', 9: '010101011001110',
      '!': '010010010000010', '-': '000000111000000', '#': '101111101111101', ' ': '000000000000000'
    };
    const signs = { mesh: null, atlas: null, seats: null, mos: null, show: null, next: 50 + Math.random() * 40 };
    const FACES = ['😀', '😃', '😁', '😍', '🤩', '😎', '🥳', '😆'], CHEERS = ['GO!', '#1', 'CHAMPION'];
    const ink2 = hex => { const [r, g, b] = rgb(hex); return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111111' : '#ffffff'; };
    /* the rows of single characters: up to 8 runs of neighbours in a row, each spelling its team's own name (one character a sign) */
    const charsOf = nat => Array.from(String((nat.endo || nat.name).split(' · ')[0]).toUpperCase()).slice(0, 14);
    function assignGroups(seats) {
      seats.forEach(st => { st.grp = -1; st.cell2 = 0; });
      const groups = Array.from({ length: 8 }, () => ({ team: 0, n: 0, t0: -99, t1: -99 }));
      if (G.teams.length !== 2) return groups;
      G.charIdx = G.teams.map(tm => { const m = {}; let j = 0; for (const ch of charsOf(tm.nat)) if (ch.trim() && m[ch] == null && j < 16) m[ch] = j++; return m; });
      const rows = {};
      seats.forEach(st => { (rows[st.s + '/' + st.r] = rows[st.s + '/' + st.r] || []).push(st); });
      for (const key in rows) { const s = stands[+key.split('/')[0]], k = s.nx ? -s.nx : s.nz; rows[key].sort((a, b) => a.u * k - b.u * k); }
      const used = new Set();
      groups.forEach((g, gi) => {
        g.team = gi < 5 ? 0 : 1;
        const ch = charsOf(G.teams[g.team].nat); if (!ch.length) return;
        for (let tries = 0; tries < 30; tries++) {
          const s = [1, 1, 1, 1, 2, 3][Math.floor(Math.random() * 6)], r = 1 + Math.floor(Math.random() * (ROWS - 2)), row = rows[s + '/' + r];
          if (!row || row.length < ch.length + 6) continue;
          const i0 = 3 + Math.floor(Math.random() * (row.length - ch.length - 6)), seg = row.slice(i0, i0 + ch.length);
          if (seg.some(x => used.has(x)) || Math.abs(seg[seg.length - 1].u - seg[0].u) > (ch.length - 1) * GAP + 0.3) continue;      // (no gap in the run)
          seg.forEach((st, j) => { used.add(st); const id = G.charIdx[g.team][ch[j]]; if (id == null) return; st.grp = gi; st.cell2 = 32 + g.team * 16 + id; });
          g.n = seg.length; break;
        }
      });
      return groups;
    }
    function signAtlas() {                    // 4 × 8 cards a team: [0] the flag, [1] the endonym, [2…15] player signs
      const cv = signs.atlas ? signs.atlas.image : document.createElement('canvas'); cv.width = 1024; cv.height = 2048;
      const c = cv.getContext('2d'); c.clearRect(0, 0, 1024, 2048);
      const fit = (txt, w, px, weight) => { let f = px; c.font = `${weight || 800} ${f}px system-ui, "Segoe UI", "Noto Sans", sans-serif`; while (c.measureText(txt).width > w && f > 10) { f -= 2; c.font = `${weight || 800} ${f}px system-ui, "Segoe UI", "Noto Sans", sans-serif`; } return f; };
      G.teams.forEach((tm, k) => {
        const nat = tm.nat, sh = tm.shirt, inkc = ink2(sh), names = (tm.squad || tm.players).map(p => p.name.toUpperCase());
        for (let j = 0; j < 16; j++) {
          const cell = k * 16 + j, x = (cell % 4) * 256, y = Math.floor(cell / 4) * 128;
          c.save(); c.beginPath(); c.rect(x + 3, y + 3, 250, 122); c.clip();
          c.textAlign = 'center'; c.textBaseline = 'middle';
          if (j === 0) { c.fillStyle = '#ffffff'; c.fillRect(x, y, 256, 128); c.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; c.fillText(nat.flag, x + 128, y + 68); }
          else if (j === 1) { c.fillStyle = sh; c.fillRect(x, y, 256, 128); c.fillStyle = inkc; fit(nat.endo || nat.name, 232, 64); c.fillText(nat.endo || nat.name, x + 128, y + 66); }
          else {
            const bg = j % 3 ? '#ffffff' : sh, fg = j % 3 ? sh === '#ffffff' || colDist(sh, '#ffffff') < 90 ? '#222222' : sh : inkc;
            c.fillStyle = bg; c.fillRect(x, y, 256, 128); c.strokeStyle = sh; c.lineWidth = 8; c.strokeRect(x + 6, y + 6, 244, 116);
            const nm = names[(j * 7 + k * 3) % names.length], line1 = `${FACES[(j + k) % FACES.length]} ${nm}`, line2 = CHEERS[j % 3];
            c.fillStyle = fg; fit(line1, 226, 44); c.fillText(line1, x + 128, y + 44); fit(line2, 226, 46, 900); c.fillText(line2, x + 128, y + 92);
          }
          c.restore();
        }
      });
      G.teams.forEach((tm, k) => {               // cards 32…63: one character each, of the country's own name
        const sh = tm.shirt, inkc = ink2(sh);
        for (const [ch, j] of Object.entries(G.charIdx ? G.charIdx[k] : {})) {
          const cell = 32 + k * 16 + j, x = (cell % 4) * 256, y = Math.floor(cell / 4) * 128;
          c.save(); c.beginPath(); c.rect(x + 3, y + 3, 250, 122); c.clip();
          c.fillStyle = j % 2 ? '#ffffff' : sh; c.fillRect(x, y, 256, 128);
          c.fillStyle = j % 2 ? (colDist(sh, '#ffffff') < 90 ? '#222222' : sh) : inkc; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.font = '900 112px system-ui, "Segoe UI", "Noto Sans", "Noto Sans CJK JP", sans-serif'; c.fillText(ch, x + 128, y + 70);
          c.restore();
        }
      });
      if (!signs.atlas) { signs.atlas = new THREE.CanvasTexture(cv); signs.atlas.colorSpace = THREE.SRGBColorSpace; signs.atlas.anisotropy = 4; }
      signs.atlas.needsUpdate = true;
    }
    function buildSigns(seats) {
      if (signs.mesh) { scene.remove(signs.mesh); signs.mesh.geometry.dispose(); signs.mesh = null; }
      if (G.teams.length !== 2) return;
      signAtlas();
      const N = seats.length, geo = new THREE.PlaneGeometry(0.8, 0.5);
      const cellA = new Float32Array(N * 2), mos = new Float32Array(N * 3);
      const uvOf = (cell, A, i) => { A[i * 2] = (cell % 4) * 0.25; A[i * 2 + 1] = 1 - (Math.floor(cell / 4) + 1) * 0.0625; };
      const cell2 = new Float32Array(N * 2), fanA = new Float32Array(N * 4), tmA = new Float32Array(N), grA = new Float32Array(N);
      seats.forEach((st, i) => { uvOf(st.cell, cellA, i); uvOf(st.cell2 || 0, cell2, i); fanA.set([st.ph, st.fq, 0, st.th], i * 4); tmA[i] = st.team; grA[i] = st.grp; });
      geo.setAttribute('aCell2', new THREE.InstancedBufferAttribute(cell2, 2)); geo.setAttribute('aFan', new THREE.InstancedBufferAttribute(fanA, 4));
      geo.setAttribute('aTeam', new THREE.InstancedBufferAttribute(tmA, 1)); geo.setAttribute('aGrp', new THREE.InstancedBufferAttribute(grA, 1));
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cellA, 2));
      geo.setAttribute('aMos', signs.mos = new THREE.InstancedBufferAttribute(mos, 3));
      geo.setAttribute('aSg', new THREE.InstancedBufferAttribute(Float32Array.from(seats.flatMap(st => st.sg)), 4));
      const mat = new THREE.ShaderMaterial({
        uniforms: Object.assign({ map: { value: signs.atlas } }, fans.uni),
        vertexShader: `uniform float uT, uSAmt, uMos, uEx, uGoalX, uBoost; uniform vec4 uBeat0, uBeat1; uniform float uGrp[8];
          attribute vec2 aCell, aCell2; attribute vec3 aMos; attribute vec4 aSg, aFan; attribute float aTeam, aGrp;
          varying vec2 vUv; varying float vM; varying vec3 vCol;
          void main() {
            /* the fan holding it: the same bob and hop as his body (the fans' own shader), so the sign moves with him */
            float seatX = instanceMatrix[3][0], nearG = 1.0 - clamp(abs(seatX - uGoalX) / 115.0, 0.0, 1.0), ex = clamp(uEx * (0.45 + 0.55 * nearG) + uBoost, 0.0, 1.0);
            vec4 bt = aTeam < 0.25 ? uBeat0 : uBeat1;
            float r1 = fract(aFan.x * 7.31 + aFan.y * 3.7), r2 = fract(aFan.x * 13.7 + aFan.w * 5.3), r3 = fract(aFan.y * 11.3 + aFan.x * 2.9);
            float lag = 0.02 + r1 * r1 * 0.26 + 0.05 * sin(uT * (1.3 + r2) + aFan.x * 4.0);
            float db = bt.x - lag, kb = bt.z; if (db < 0.0) { db = bt.y - lag; kb = bt.w; }
            float cp = (aTeam > 0.25 && aTeam < 0.75) || r3 < 0.28 ? 0.0 : kb * exp(-max(db, 0.0) / (0.1 + r2 * 0.14)) * step(0.0, db) * (0.45 + 0.75 * r2);
            float bob = (0.015 + 0.5 * ex * ex) * abs(sin(uT * (2.6 + 5.0 * ex) * aFan.y + aFan.x)) + cp * (0.04 + 0.1 * r3);
            float gg = aGrp >= 0.0 ? uGrp[int(aGrp)] : 0.0, gu = smoothstep(aSg.w * 0.4, aSg.w * 0.4 + 0.3, gg) * (1.0 - smoothstep(0.0, 0.2, uMos));
            float wave = 0.5 + 0.5 * sin(uT * aSg.z + aSg.y);
            float up = aSg.x > 0.5 ? smoothstep(aSg.w, aSg.w + 0.1, wave * uSAmt) * (1.0 - step(0.001, gg)) : 0.0;
            float m = smoothstep(aSg.w * 0.5, aSg.w * 0.5 + 0.35, uMos);
            float h = max(max(up * (1.0 - smoothstep(0.0, 0.2, uMos)), m), gu);
            vM = m; vCol = aMos; vUv = (gu > 0.001 ? aCell2 : aCell) + uv * vec2(0.25, 0.0625);
            vec3 p = vec3(position.x * h, position.y * h, position.z + 0.12);
            p.y += (position.y * 0.35) * m; p.x *= 1.0 - 0.08 * m;     // (the cards of a picture: a little taller, so they close up)
            /* held up in two hands: it tilts and sways as he moves (a picture's cards, held steadier) */
            float tilt = (1.0 - 0.7 * m) * (0.1 * sin(uT * (1.1 + r2) + aSg.y * 3.0) + 0.06 * sin(uT * (2.6 + 3.0 * ex) + aFan.x) + 0.12 * cp * (r1 - 0.5));
            float cs = cos(tilt), sn = sin(tilt); p.xy = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
            p.x += (1.0 - 0.7 * m) * (0.05 * sin(uT * 1.4 + aSg.y * 2.0) + 0.03 * sin(uT * (2.6 + 5.0 * ex) * aFan.y + aFan.x)) * h;
            p.y += 0.78 + 0.52 * h + bob * h * (1.0 - 0.5 * m) + 0.05 * sin(uT * 3.0 + aSg.y) * up;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vM; varying vec3 vCol;
          void main() { vec4 c = texture2D(map, vUv); gl_FragColor = vec4(mix(c.rgb, vCol, vM) * 0.9, 1.0);
          #include <colorspace_fragment>
          }`,
        side: THREE.DoubleSide
      });
      const m = new THREE.InstancedMesh(geo, mat, N), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
      seats.forEach((st, i) => { Q.setFromAxisAngle(Y, st.yaw); V.set(st.x, st.y, st.z); M.compose(V, Q, S); m.setMatrixAt(i, M); });
      m.frustumCulled = false; scene.add(m); signs.mesh = m; signs.seats = seats;
      if (signs.show) paintMosaic(signs.show.kind, signs.show.team);
    }
    /* a picture for the cards: per stand, its columns (as seen from the pitch, left to right) and rows (top to bottom) */
    const flagCache = {};
    function flagPixels(nat, W, H) {          // the flag emoji drawn small and read back; where there is no flag emoji, the kit's colours
      const key = nat.name + W + 'x' + H; if (flagCache[key]) return flagCache[key];
      let px = null;
      try {
        const cv = document.createElement('canvas'); cv.width = 160; cv.height = 130; const c = cv.getContext('2d', { willReadFrequently: true });
        c.font = '110px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(nat.flag, 80, 68);
        const d = c.getImageData(0, 0, 160, 130).data; let x0 = 160, x1 = 0, y0 = 130, y1 = 0, sat = 0;
        for (let y = 0; y < 130; y++) for (let x = 0; x < 160; x++) { const k = (y * 160 + x) * 4; if (d[k + 3] > 200) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sat = Math.max(sat, Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2])); } }
        if (x1 - x0 > 40 && y1 - y0 > 25 && sat > 60) {
          px = [];
          for (let j = 0; j < H; j++) { const row = []; for (let i = 0; i < W; i++) {
            const sx = Math.floor(x0 + (i + 0.5) / W * (x1 - x0)), sy = Math.floor(y0 + (j + 0.5) / H * (y1 - y0)), k = (sy * 160 + sx) * 4;
            row.push(d[k + 3] > 100 ? '#' + [d[k], d[k + 1], d[k + 2]].map(v => v.toString(16).padStart(2, '0')).join('') : '#ffffff'); } px.push(row); }
        }
      } catch (e) { px = null; }
      if (!px) { const cs = [nat.shirt, nat.shorts, nat.alt]; px = []; for (let j = 0; j < H; j++) { const row = []; for (let i = 0; i < W; i++) row.push(cs[Math.min(2, Math.floor(j / H * 3))]); px.push(row); } }
      return (flagCache[key] = px);
    }
    function paintMosaic(kind, team) {
      if (!signs.mesh || !G.teams[team]) return;
      const tm = G.teams[team], nat = tm.nat, A = signs.mos.array, C = new THREE.Color();
      const fg = tm.shirt, bg = colDist(nat.shorts, fg) > 140 ? nat.shorts : colDist('#ffffff', fg) > 140 ? '#ffffff' : '#111111';
      const FW = 14, FH = ROWS, flag = kind === 'flag' ? flagPixels(nat, FW, FH) : null;
      const word = kind === 'flag' ? null : String(kind).toUpperCase(), sc = 2, cw = 4 * sc, top = Math.floor((ROWS - 5 * sc) / 2);
      signs.seats.forEach((st, k) => {
        const s = stands[st.s], n = Math.floor((s.len - 4) / GAP), rx = s.nz, rz = -s.nx;
        const ur = st.u * (s.nx ? rz : rx), col = clamp(Math.round((ur + s.len / 2 - 2) / GAP - 0.5), 0, n - 1), row = ROWS - 1 - st.r;
        let hex = bg;
        if (flag) { const span = FW + 1, off = Math.floor((n % span) / 2), cx = (col - off + span * 9) % span; hex = cx < FW ? flag[row][cx] : '#ffffff'; }
        else {
          const len = word.length * cw + 2 * sc, reps = Math.max(1, Math.floor(n / len)), off = Math.floor((n - reps * len) / 2), x = col - off;
          if (x >= 0 && x < reps * len) { const xx = x % len - sc, ch = Math.floor(xx / cw), gx = Math.floor((xx % cw) / sc), gy = Math.floor((row - top) / sc);
            const g = FONT35[word[ch]]; if (xx >= 0 && g && gx < 3 && gy >= 0 && gy < 5 && g[gy * 3 + gx] === '1') hex = fg; }
        }
        C.set(hex); A[k * 3] = C.r; A[k * 3 + 1] = C.g; A[k * 3 + 2] = C.b;
      });
      signs.mos.needsUpdate = true;
    }
    /* what the stadium does with its cards: after a goal the scorers' flag and "GOAL!"; now and then a flag or a name */
    function mosaicSeq(list) {                 // (each picture is lowered before the next comes up: a short gap between them)
      let t = null; signs.seq = list.map(x => { const y = Object.assign({}, x); if (t != null) y.at = Math.max(y.at, t + 0.4); t = y.at + y.dur; return y; });
      signs.seqT = 0; signs.show = null;
    }
    function groupsGo(team, delay) {           // the rows of single characters of a side: up, a few at a time
      const gs = signs.groups || [], c = signs.clk || 0;
      gs.forEach(g => { if (g.n && (team == null || g.team === team)) { g.t0 = c + (delay || 0) + Math.random() * 1.6; g.t1 = g.t0 + 5.5 + Math.random() * 2.5; } });
    }
    function signsTick(dt) {
      const u = fans.uni;
      signs.clk = (signs.clk || 0) + dt;
      const gs = signs.groups || [], c = signs.clk;
      gs.forEach((g, i) => {
        if (g.n && !signs.seq && c > g.t1 + 6 && Math.random() < dt / (ST.mode === 'play' ? 40 : 15)) { g.t0 = c; g.t1 = c + 5 + Math.random() * 3; }
        u.uGrp.value[i] = g.n ? clamp(Math.min((c - g.t0) / 0.9, (g.t1 - c) / 0.8), 0, 1) : 0;
      });
      u.uSAmt.value = clamp(0.32 + G.excite * 0.35 + G.boost * 0.7, 0, 1.1);
      if (signs.seq) {
        signs.seqT += dt; let t = signs.seqT, cur = null;
        for (const x of signs.seq) { if (t < x.at) break; cur = x; }
        const last = signs.seq[signs.seq.length - 1], end = last.at + last.dur;
        if (cur && t < end && signs.show !== cur) { signs.show = cur; paintMosaic(cur.kind, cur.team); }      // (repainted while the cards are down)
        u.uMos.value = cur ? clamp(Math.min((t - cur.at) / 1.1, (cur.at + cur.dur - t) / 0.9), 0, 1) : 0;
        if (t >= end) { signs.seq = null; signs.show = null; u.uMos.value = 0; }
      } else if (ST.mode === 'play' && !G.replay) {
        signs.next -= dt;
        if (signs.next <= 0) {
          signs.next = 70 + Math.random() * 80;
          const [a, b] = G.teams, side = Math.random() < 0.65 ? 0 : 1, tm = G.teams[side];
          mosaicSeq(Math.random() < 0.6 ? [{ at: 0, dur: 6, kind: 'flag', team: side }] : [{ at: 0, dur: 4.2, kind: 'flag', team: side }, { at: 0, dur: 4, kind: code(tm.nat), team: side }]);
        }
      }
    }


    /* ── the ball ── */
    const ballTex = (() => {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const c = cv.getContext('2d');
      c.fillStyle = '#fafafa'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#1a1a1a';
      const phi = (1 + Math.sqrt(5)) / 2, V = [];
      for (const a of [-1, 1]) for (const b of [-phi, phi]) V.push([0, a, b], [a, b, 0], [b, 0, a]);
      for (const v of V) { const l = hyp(...v), lat = Math.asin(v[1] / l), lon = Math.atan2(v[2], v[0]);
        for (const o of [-256, 0, 256]) { c.beginPath(); c.ellipse((lon / Math.PI + 1) * 128 + o, (0.5 - lat / Math.PI) * 128, 15 / Math.max(0.35, Math.cos(lat)), 15, 0, 0, 7); c.fill(); } }
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BR, 20, 14), new THREE.MeshLambertMaterial({ map: ballTex }));
    const ballShadow = new THREE.Mesh(new THREE.CircleGeometry(BR * 1.1, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false }));
    scene.add(ballMesh, ballShadow);
    /* the marker over the player you control */
    const cursor = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#ffeb3b' }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffeb3b', transparent: true, opacity: 0.8, depthWrite: false }));
    scene.add(cursor, ring);
    /* the friend's player (two players): the same marker in light blue */
    const cursor2 = new THREE.Mesh(cursor.geometry, new THREE.MeshBasicMaterial({ color: '#4fc3f7' })), ring2 = new THREE.Mesh(ring.geometry, new THREE.MeshBasicMaterial({ color: '#4fc3f7', transparent: true, opacity: 0.8, depthWrite: false }));
    scene.add(cursor2, ring2);
    const crowd = HP.crowd(THREE, { scene, max: 40, height: HEIGHT, line: 1.0 });

    /* ═══ state ═══ */
    const G = {
      THREE, scene, camera, renderer, crowd, teams: [], ball: { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, owner: null, last: null, lastP: null, rot: new THREE.Quaternion(), held: false },
      state: { mode: 'menu', t: 0, half: 1, clock: 0, msg: '', restart: null, wait: 0 },
      opts: { half: 10, diff: 1 }, replays: [], replay: null, clip: null, cam: { x: 0, z: 0 }, paused: false, stats: { shots: [0, 0], poss: [0, 0], fouls: [0, 0], passes: [0, 0], goals: [], offsides: [0, 0], yellow: [0, 0], red: [0, 0] }, excite: 0, boost: 0
    };
    const ball = G.ball, ST = G.state;

    function makeTeam(nat, idx, human, shirt) {
      const used = new Set(), team = { nat, idx, human, shirt, side: idx === 0 ? 1 : -1, players: [], score: 0, ctrl: null, src: null, pad: { prev: {}, charging: null, power: 0 } };
      const shorts = nat.shorts === shirt ? (shirt === '#ffffff' ? '#1133aa' : '#ffffff') : nat.shorts;
      const FORM = [['GK', -0.96, 0], ['DF', -0.62, -0.66], ['DF', -0.7, -0.22], ['DF', -0.7, 0.22], ['DF', -0.62, 0.66],
        ['MF', -0.22, -0.66], ['MF', -0.3, -0.2], ['MF', -0.3, 0.2], ['MF', -0.22, 0.66], ['FW', 0.12, -0.2], ['FW', 0.08, 0.24]];
      const nums = [1, 2, 5, 4, 3, 7, 6, 8, 11, 9, 10];
      FORM.forEach(([role, hx, hz], i) => {
        let nm; do nm = pick(nat.names); while (used.has(nm) && used.size < nat.names.length); used.add(nm);
        const L = HP.look(Math.floor(rand() * 1e6), { shirt });
        const tone = pick(nat.tones), ti = NAT.TONES.indexOf(tone);
        const gk = role === 'GK';
        L.fem = false; L.kid = false; L.size = 0.95 + rand() * 0.09; L.w = 0.96 + rand() * 0.14;
        L.skin = lin(tone);
        const hairs = ti <= 1 ? ['#2e1f18', '#5e4128', '#9a7648', '#d6b77c', '#b5551f', '#46301f'] : ti <= 3 ? ['#17120f', '#2e1f18', '#46301f', '#5e4128'] : ['#17120f', '#17120f', '#2e1f18'];
        L.hair = lin(pick(hairs)); L.style = ti >= 6 ? pick(['short', 'crew', 'afro', 'bald', 'crew']) : pick(['short', 'short', 'crew', 'bald', 'short']);
        L.shirt = lin(gk ? team.gkShirt || '#2e7d32' : shirt); L.legs = lin(gk ? '#212121' : shorts); L.shoe = lin('#111111');
        L.bottom = 'shorts'; L.sleeve = gk; L.cap = null; L.bag = null;
        team.players.push({ team, i, role, hx, hz, name: nm, num: nums[i], L, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, phase: rand() * 6, act: null, kickCd: 0, run: false, target: null, aiT: rand() });
      });
      team.gk = team.players[0]; team.squad = team.players.slice();     // (players: those on the pitch · squad: all eleven, a man sent off too)
      return team;
    }
    const opp = t => G.teams[1 - t.idx];
    const goalX = t => t.side * PL;             // the goal the team attacks
    const ownGoalX = t => -t.side * PL;

    /* ═══ starting a match ═══ */
    function start(o) {
      Object.assign(G.opts, o);
      seedN = (Date.now() & 0xffffff) | 1;
      const home = o.home, away = o.away;
      let aShirt = away.shirt;
      if (colDist(home.shirt, aShirt) < 140) aShirt = colDist(home.shirt, away.alt) >= 140 ? away.alt : (colDist(home.shirt, '#ffffff') > 140 ? '#ffffff' : '#222222');
      G.teams = [makeTeam(home, 0, !o.auto, home.shirt), makeTeam(away, 1, !!o.friend, aShirt)];
      if (o.coach && !o.auto) { const t = G.teams[0]; t.human = false; t.coach = true; }
      root.classList.toggle('sg-coach', !!o.coach && !o.auto); root.classList.toggle('sg-watch', !!o.auto); coach.sel = null; coach.drag = null;
      G.teams[0].src = o.auto || o.coach ? null : localSrc; G.teams[1].src = o.friend ? remoteSrc : null; G.local = o.auto ? null : G.teams[0];
      const gkc = ['#2e7d32', '#ff9800', '#9c27b0', '#00bcd4', '#212121', '#fdd835'].filter(c => colDist(c, home.shirt) > 120 && colDist(c, aShirt) > 120);
      G.teams.forEach((t, k) => { t.gkShirt = gkc[k % gkc.length] || '#9c27b0'; t.gk.L.shirt = lin(t.gkShirt); });
      G.fanCols = [home.shirt, home.shirt, home.shirt, aShirt, aShirt, home.shorts];
      buildFans(G.fanCols, home.tones.concat(home.tones, away.tones));
      G.stats = { shots: [0, 0], poss: [0, 0], fouls: [0, 0], passes: [0, 0], goals: [], offsides: [0, 0], yellow: [0, 0], red: [0, 0] };
      ST.half = 1; ST.clock = 0; ST.t = 0; REC.buf = []; G.replays = []; G.clip = null; G.replay = null;
      G.suspended = null; hud.resumeBtn();
      G.firstKick = rand() < 0.5 ? 0 : 1; kickoff(G.teams[G.firstKick]);
      if (warm.on) warm.stop();
      if (o.lineup) { ST.restart = null; ST.mode = 'lineup'; sound.prepare(); warm.start(); return; }       // (they warm up behind the line-up)      // (the line-up screen first: begin() when it is confirmed)
      begin();
    }
    function begin() {
      if (warm.on) warm.stop();
      kickoff(G.teams[G.firstKick || 0]);
      ST.mode = 'play'; sound.prepare();
      hud.show(true);
      hud.flash('KICK OFF', 1.6);
      sound.whistle(1);
      const o = G.opts;
      if (o.coach && !o.auto) setTimeout(() => hud.flash('Drag from a player to where he runs · from the ball to where it goes', 4), 1700);
      const tall = stage.clientHeight > stage.clientWidth * 1.1;
      if (tall) setTimeout(() => hud.flash('↻ Turn your phone sideways to see more', 2.6), 1800);
    }
    function placeForKickoff(kt) {
      for (const t of G.teams) for (const p of t.players) {
        const hx = Math.min(p.hx, -0.06);
        p.x = -t.side * Math.abs(hx) * PL * 0.9; p.z = p.hz * PW * 0.85; p.vx = p.vz = 0; p.act = null; p.yaw = t.side > 0 ? 0 : Math.PI;
        if (p.role === 'GK') p.x = ownGoalX(t) + t.side * 1.5;
      }
      const fw = kt.players.filter(q => q.role !== 'GK'), f = fw[fw.length - 2] || fw[fw.length - 1], f2 = fw[fw.length - 1];
      f.x = -kt.side * 0.4; f.z = 0.3; f2.x = -kt.side * 0.6; f2.z = -2.5;
      ball.x = 0; ball.z = 0; ball.y = BR; ball.vx = ball.vy = ball.vz = 0;
    }
    function kickoff(kt) {
      placeForKickoff(kt);
      const fw = kt.players.filter(q => q.role !== 'GK');
      setRestart('kickoff', kt, 0, 0, fw[fw.length - 2] || fw[fw.length - 1]);
    }

    /* ═══ restarts (kick-off, throw-in, corner, goal kick, free kick) ═══ */
    function setRestart(type, team, x, z, taker) {
      for (const q of team.players.concat(opp(team).players)) { q.order = null; }
      ST.restart = { type, team, x, z, taker: taker || null, t: 0 }; G.offs = null;
      ball.owner = null; ball.held = false; ball.x = x; ball.z = z; ball.y = type === 'throw' ? 2.1 : BR; ball.vx = ball.vy = ball.vz = 0;
      if (team.human) team.ctrl = null;
    }
    function restartTaker(r) {
      if (r.taker) return r.taker;
      if (r.type === 'goalkick') return r.team.gk;
      let best = null, bd = 1e9;
      for (const p of r.team.players) { if (p.role === 'GK') continue; const d = hyp(p.x - r.x, p.z - r.z); if (d < bd) { bd = d; best = p; } }
      return best;
    }
    function updateRestart(dt) {
      const r = ST.restart; r.t += dt;
      const tk = r.taker = restartTaker(r);
      const t = r.team;
      if (t.human) t.ctrl = tk;
      if (tk.act && tk.act.type === 'kick') return;
      if (!r.aimSet) { tk.aimYaw = defaultAim(r); r.aimSet = true; }
      /* the taker walks up to the ball; everyone else takes their places */
      let aim = t.human && t.src && tk === t.ctrl ? t.src.dir() : null;
      if (aim && (aim[0] || aim[1])) tk.aimYaw = aim && (aim[0] || aim[1]) ? Math.atan2(aim[1], aim[0]) : defaultAim(r);
      const bx = r.x - Math.cos(tk.aimYaw) * (r.type === 'throw' ? 0.05 : 0.45), bz = r.z - Math.sin(tk.aimYaw) * (r.type === 'throw' ? 0.05 : 0.45);
      const far = hyp(tk.x - bx, tk.z - bz);
      if (far > 0.25) moveTo(tk, bx, bz, 7, dt); else { tk.x = bx; tk.z = bz; tk.vx = tk.vz = 0; tk.yaw = turnTo(tk.yaw, tk.aimYaw, dt * 10); }
      if (r.type === 'throw') { ball.x = tk.x + Math.cos(tk.yaw) * 0.1; ball.z = tk.z + Math.sin(tk.yaw) * 0.1; ball.y = far > 0.4 ? 1.1 : 2.15; ball.vy = 0; tk.act = far > 0.4 ? null : { type: 'hold', rig: POSE.throwUp, t: 0, dur: 99 }; }
      const ready = far < 0.3 && r.t > 1.1;
      if (ready) {
        ball.owner = tk; ball.last = t; ball.lastP = tk;
        if (t.human && !G.opts.auto) { /* waits for a button */ }
        else if (r.t > (t.coach ? 6 : r.type === 'penalty' ? 2.6 + rand() * 0.8 : 1.8 + rand() * 0.6)) cpuRestartKick(r, tk);       // (the coach gets time to plan it)
      }
    }
    function defaultAim(r) {
      if (r.type === 'kickoff') return r.team.side > 0 ? Math.PI : 0;
      if (r.type === 'throw') return Math.atan2(-Math.sign(r.z) * 1, r.team.side * 0.6);
      if (r.type === 'corner') return Math.atan2(-Math.sign(r.z), 0);
      if (r.type === 'goalkick' || r.type === 'penalty') return r.team.side > 0 ? 0 : Math.PI;
      return Math.atan2(-r.z * 0.3, goalX(r.team) - r.x);
    }
    function endRestart() { if (ST.restart) { const tk = ST.restart.taker; if (tk && tk.act && tk.act.type === 'hold') tk.act = null; } ST.restart = null; }
    function cpuRestartKick(r, tk) {
      if (r.type === 'penalty') return doShoot(tk, 0.5 + rand() * 0.35, rand() < 0.18 ? null : [r.team.side, rand() < 0.5 ? -1 : 1]);
      if (r.type === 'corner' || (r.type === 'freekick' && Math.abs(goalX(r.team) - r.x) < 28 && rand() < 0.5)) {
        if (r.type === 'freekick' && Math.abs(goalX(r.team) - r.x) < 26 && rand() < 0.6) return doShoot(tk, 0.55 + rand() * 0.2, [0, (rand() - 0.5) * 2]);
        const tx = goalX(r.team) - r.team.side * (7 + rand() * 6), tz = (rand() - 0.5) * 10;
        return doLob(tk, 0.6, null, { x: tx, z: tz });
      }
      if (r.type === 'goalkick') return rand() < 0.5 ? doLob(tk, 0.85, [r.team.side, (rand() - 0.5) * 1.2]) : doPass(tk, 0.3, null);
      if (r.type === 'throw') return doThrow(tk, null);
      return doPass(tk, 0.25, null);
    }

    /* ═══ moving ═══ */
    function turnTo(y, to, k) { const d = angWrap(to - y); return y + clamp(d, -k, k); }
    function moveTo(p, tx, tz, vmax, dt, face) {
      const dx = tx - p.x, dz = tz - p.z, d = hyp(dx, dz);
      const v = d < 0.05 ? 0 : Math.min(vmax, d * 2.2 + 0.4);
      steer(p, d > 0.05 ? dx / d * v : 0, d > 0.05 ? dz / d * v : 0, dt, face);
    }
    function steer(p, wx, wz, dt, face) {
      const acc = (p.team.human && p === p.team.ctrl ? 22 : 14) * dt;
      const ex = wx - p.vx, ez = wz - p.vz, e = hyp(ex, ez);
      if (e > acc) { p.vx += ex / e * acc; p.vz += ez / e * acc; } else { p.vx = wx; p.vz = wz; }
      const sp = hyp(p.vx, p.vz);
      const want = face != null ? face : sp > 0.4 ? Math.atan2(p.vz, p.vx) : Math.atan2(ball.z - p.z, ball.x - p.x);
      p.yaw = turnTo(p.yaw, want, dt * (sp > 5 ? 7 : 11));
    }
    const speedOf = p => hyp(p.vx, p.vz);
    function intercept(p) {                  // where to meet a loose ball
      let best = [ball.x, ball.z];
      const sp = 7.2;
      for (let t = 0; t <= 2.4; t += 0.1) {
        const bp = predict(t);
        if (hyp(bp[0] - p.x, bp[1] - p.z) <= sp * t + 0.6) { best = bp; break; }
        best = bp;
      }
      return best;
    }
    function predict(t) {                     // where the ball will be on the ground in t s (roughly)
      const v = hyp(ball.vx, ball.vz); if (v < 0.05) return [ball.x, ball.z];
      const a = 3.2, tt = Math.min(t, v / a), d = v * tt - a * tt * tt / 2;
      return [ball.x + ball.vx / v * d, ball.z + ball.vz / v * d];
    }

    /* ═══ kicking ═══ */
    function release(p) {
      const rt = ST.restart && ST.restart.type;
      if (rt === 'penalty') sound.penaltyDone();
      if (rt === 'penalty') G.pen = { at: ST.t, team: p.team, guess: rand() < 0.5 ? -1 : 1, stay: rand() < 0.14, done: false };
      G.offs = rt === 'throw' || rt === 'corner' || rt === 'goalkick' || rt === 'penalty' ? null : offsideSet(p);
      if (p.role === 'GK' && ball.held) { G.gkFree = ST.t + 0.7; G.gkBy = p; } ball.owner = null; ball.held = false; ball.last = p.team; ball.lastP = p; p.kickCd = 0.35; if (ST.restart) endRestart(); }
    function kickAct(p, power, fn, pass) {
      p.act = { type: 'kick', t: 0, dur: 0.5, keys: pass ? [[0, POSE.stand], [0.1, POSE.pwind], [0.2, POSE.pstrike], [0.36, POSE.stand]] : [[0, POSE.stand], [0.12, POSE.windup], [0.22, POSE.strike], [0.34, POSE.follow], [0.5, POSE.stand]],
        at: pass ? 0.17 : 0.2, fn, fired: false };
      if (p.role === 'GK' && ball.held) { p.act.keys = [[0, POSE.gkHold], [0.16, POSE.windup], [0.3, POSE.strike], [0.48, POSE.stand]]; p.act.at = 0.27; p.act.dur = 0.55; }
    }
    function bestMate(p, dir, through) {
      const t = p.team, ox = opp(t).players;
      let best = null, bs = -1e9;
      for (const m of t.players) {
        if (m === p) continue;
        const dx = m.x - p.x, dz = m.z - p.z, d = hyp(dx, dz); if (d < 3 || d > 48) continue;
        let a = 0;
        if (dir) { const dd = hyp(dir[0], dir[1]); a = Math.acos(clamp((dx * dir[0] + dz * dir[1]) / (d * dd), -1, 1)); if (a > 0.8) continue; }
        let block = 0, open = 9;
        for (const o of ox) {
          open = Math.min(open, hyp(o.x - m.x, o.z - m.z));
          const u = clamp(((o.x - p.x) * dx + (o.z - p.z) * dz) / (d * d), 0, 1), cx = p.x + dx * u - o.x, cz = p.z + dz * u - o.z;
          if (hyp(cx, cz) < 1.4 && u > 0.1) block++;
        }
        const fwd = (m.x - p.x) * t.side;
        const s = (dir ? -a * 6 : 0) + fwd * 0.12 + open * 0.35 - block * 2.6 - d * 0.04 + (m.role === 'GK' ? -6 : 0) + (through ? fwd * 0.1 : 0);
        if (s > bs) { bs = s; best = m; }
      }
      return best;
    }
    function doPass(p, power, dir) {
      const m = bestMate(p, dir, false);
      kickAct(p, power, () => {
        let tx, tz;
        if (m) { tx = m.x + m.vx * 0.5; tz = m.z + m.vz * 0.5; m.recv = 1.6; }
        else { const a = dir ? Math.atan2(dir[1], dir[0]) : p.yaw; tx = p.x + Math.cos(a) * (8 + power * 20); tz = p.z + Math.sin(a) * (8 + power * 20); }
        groundKick(p, tx, tz, power);
        if (m && p.team.human && !G.opts.auto) p.team.ctrl = m;
      }, true);
    }
    function doThrough(p, power, dir) {
      const m = bestMate(p, dir, true);
      kickAct(p, power, () => {
        let tx, tz;
        if (m) { const lead = 6 + power * 8; tx = m.x + p.team.side * lead; tz = m.z + (dir ? dir[1] * 2 : 0) * 1 + m.vz * 0.5; m.runTo = [tx, tz]; m.runT = 2.5; m.recv = 2.4; }
        else { const a = dir ? Math.atan2(dir[1], dir[0]) : p.yaw; tx = p.x + Math.cos(a) * 18; tz = p.z + Math.sin(a) * 18; }
        tx = clamp(tx, -PL + 1, PL - 1); tz = clamp(tz, -PW + 1, PW - 1);
        groundKick(p, tx, tz, 0.15 + power * 0.5, true);
        if (m && p.team.human && !G.opts.auto) p.team.ctrl = m;
      }, true);
    }
    function groundKick(p, tx, tz, power, through) {
      G.stats.passes[p.team.idx]++;
      const dx = tx - ball.x, dz = tz - ball.z, d = Math.max(1, hyp(dx, dz));
      const a = 3.2, v = clamp(Math.sqrt(2 * a * d) * (through ? 0.92 : 1.0) + 1.5 + power * 5, 6, 27);
      const err = (1 - (p.team.human ? 0.95 : skill(p))) * 0.5 * (rand() - 0.5);
      const ang = Math.atan2(dz, dx) + err;
      ball.vx = Math.cos(ang) * v; ball.vz = Math.sin(ang) * v; ball.vy = 0.4 + power * 1.2; ball.y = BR;
      release(p); sound.kick(0.4 + power * 0.4);
    }
    function doLob(p, power, dir, at) {
      let m = at ? null : bestMate(p, dir, false);
      const cross = !at && Math.abs(goalX(p.team) - p.x) < 30 && Math.abs(p.z) > 14;
      kickAct(p, power, () => {
        let tx, tz;
        if (at) { tx = at.x; tz = at.z; }
        else if (cross) { tx = goalX(p.team) - p.team.side * (6 + rand() * 6); tz = -Math.sign(p.z) * (rand() * 6); }
        else if (m) { tx = m.x + m.vx * 0.9; tz = m.z + m.vz * 0.9; m.recv = 2.5; }
        else { const a = dir ? Math.atan2(dir[1], dir[0]) : p.yaw; const d = 15 + power * 35; tx = p.x + Math.cos(a) * d; tz = p.z + Math.sin(a) * d; }
        const dx = tx - ball.x, dz = tz - ball.z, d = Math.max(4, hyp(dx, dz));
        const T = clamp(0.9 + d * 0.035 + power * 0.4, 1.0, 3.2), err = (1 - (p.team.human ? 0.93 : skill(p))) * 0.1 * (rand() - 0.5);
        const ang = Math.atan2(dz, dx) + err, vh = d / T * 1.04;
        ball.vx = Math.cos(ang) * vh; ball.vz = Math.sin(ang) * vh; ball.vy = GRAV * T / 2; ball.y = BR;
        release(p); sound.kick(0.6 + power * 0.3);
        if (m && p.team.human && !G.opts.auto) p.team.ctrl = m;
      }, false);
    }
    function doThrow(p, dir) {
      const m = bestMate(p, dir, false);
      p.act = { type: 'kick', t: 0, dur: 0.6, keys: [[0, POSE.throwUp], [0.22, POSE.throwUp], [0.36, POSE.throwRel], [0.6, POSE.stand]], at: 0.33, fired: false,
        fn: () => {
          let tx, tz; if (m && hyp(m.x - p.x, m.z - p.z) < 25) { tx = m.x; tz = m.z; m.recv = 2; } else { tx = p.x + p.team.side * 10; tz = p.z - Math.sign(p.z) * 8; }
          const dx = tx - ball.x, dz = tz - ball.z, d = Math.max(3, hyp(dx, dz)), T = clamp(0.5 + d * 0.04, 0.6, 1.4);
          ball.vx = dx / T * 0.85; ball.vz = dz / T * 0.85; ball.vy = (GRAV * T / 2) - (ball.y - BR) / T;
          release(p); if (m && p.team.human && !G.opts.auto) p.team.ctrl = m;
        } };
    }
    function doShoot(p, power, dir, atZ) {
      G.stats.shots[p.team.idx]++;
      kickAct(p, power, () => {
        const gx = goalX(p.team), side = p.team.side;
        let aimZ = atZ != null ? clamp(atZ, -GW + 0.35, GW - 0.35) : dir && Math.abs(dir[1]) > 0.3 ? Math.sign(dir[1]) * (GW - 0.6) : (p.z > 0 ? -1 : 1) * (GW - 1.2) * (p.team.human ? 0.5 : 0.8 + rand() * 0.2);
        const dist = hyp(gx - p.x, aimZ - p.z);
        const pres = pressureOn(p);
        const sk = p.team.human || p.team.coach ? 0.93 : skill(p);
        aimZ += (rand() - 0.5) * (0.6 + dist * 0.08 + pres * 2.2) * (1.6 - sk);
        let h = 0.25 + power * power * 2.6 + (rand() - 0.5) * 0.4 + dist * 0.01;
        if (power > 0.9) h += (power - 0.9) * 12;               // (too much power: over the bar)
        const v = clamp(17 + power * 13 - dist * 0.05, 14, 32), dx = gx - ball.x, dz = aimZ - ball.z, dh = hyp(dx, dz), T = dh / v;
        ball.vx = dx / dh * v; ball.vz = dz / dh * v; ball.vy = (h - BR + 0.5 * GRAV * T * T) / T; ball.y = BR;
        release(p); sound.kick(1);
        G.shotAt = ST.t; G.shotBy = p.team;
      }, false);
    }
    function pressureOn(p) { let d = 9; for (const o of opp(p.team).players) d = Math.min(d, hyp(o.x - p.x, o.z - p.z)); return clamp(1 - d / 3, 0, 1); }
    const skill = p => [0.8, 0.88, 0.94][G.opts.diff] + (p.role === 'FW' ? 0.03 : 0);

    /* ═══ the ball ═══ */
    function updateBall(dt) {
      const b = ball;
      if (b.owner) {
        const p = b.owner;
        if (p.role === 'GK' && b.held) {
          const a = p.act, dv = a && a.type === 'dive' ? a : null;
          let ahead = 0.34, y = 1.08 + (p.stride > 0.1 ? Math.abs(Math.sin(p.phase)) * 0.025 : 0);
          if (a && a.type === 'kick' && a.throw) {          // a throw: up over his head, then forward
            const u = a.t; if (u < 0.2) { const k = smooth(u / 0.2); y = lerp(1.08, 2.2, k); ahead = lerp(0.34, -0.08, k); } else { const k = smooth((u - 0.2) / 0.12); y = lerp(2.2, 1.95, k); ahead = lerp(-0.08, 0.55, k); }
          } else if (a && a.type === 'kick') {              // a kick from his hands: he drops it onto his foot
            const k = smooth((a.t - 0.08) / 0.19); y = lerp(1.08, 0.35, k); ahead = lerp(0.34, 0.5, k);
          }
          b.x = p.x + Math.cos(p.yaw) * ahead; b.z = p.z + Math.sin(p.yaw) * ahead + (dv ? dv.dir * 0.9 * smooth(dv.t / 0.42) : 0); b.y = dv ? 0.3 + (1 - smooth(dv.t / 0.42)) * 0.8 : y; b.vx = p.vx; b.vz = p.vz; b.vy = 0;
        } else if (ST.restart && ST.restart.type === 'throw') { /* placed in updateRestart */ }
        else if (ST.restart) { b.vx = b.vy = b.vz = 0; }
        else {
          const sp = speedOf(p), off = 0.5 + Math.min(0.5, sp * 0.06) + Math.sin(p.phase) * 0.08 * Math.min(1, sp / 3);
          const tx = p.x + Math.cos(p.yaw) * off, tz = p.z + Math.sin(p.yaw) * off;
          const k = 1 - Math.exp(-dt * 14);
          const nx = b.x + (tx - b.x) * k, nz = b.z + (tz - b.z) * k;
          b.vx = (nx - b.x) / dt; b.vz = (nz - b.z) / dt; b.x = nx; b.z = nz; b.y = BR; b.vy = 0;
        }
      } else {
        b.vy -= GRAV * dt;
        const drag = Math.exp(-dt * 0.12); b.vx *= drag; b.vz *= drag;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        if (b.y < BR) {
          b.y = BR;
          if (b.vy < -1.2) { b.vy = -b.vy * 0.5; b.vx *= 0.86; b.vz *= 0.86; if (b.vy > 2) sound.bounce(); }
          else b.vy = 0;
        }
        if (b.y <= BR + 0.01 && Math.abs(b.vy) < 0.5) {     // rolling
          const v = hyp(b.vx, b.vz), nv = Math.max(0, v - (3.2 + 0.02 * v) * dt);
          if (v > 0) { b.vx *= nv / v; b.vz *= nv / v; }
        }
        posts(dt);
      }
      /* the roll (the texture turning as it goes) */
      const v = hyp(b.vx, b.vz);
      if (v > 0.01 && !(b.owner && b.held)) { const ax = new THREE.Vector3(b.vz / v, 0, -b.vx / v), q = new THREE.Quaternion().setFromAxisAngle(ax, v * dt / BR); b.rot.premultiply(q); }
    }
    function posts(dt) {
      const b = ball;
      for (const s of [-1, 1]) {
        const gx = s * PL;
        if (Math.abs(b.x - gx) > 3.6) continue;
        for (const t of [-1, 1]) {           // the posts
          const dx = b.x - gx, dz = b.z - t * GW, d = hyp(dx, dz);
          if (d < BR + 0.06 && b.y < GH) { const nx = dx / d, nz = dz / d, vn = b.vx * nx + b.vz * nz; if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vz -= 1.6 * vn * nz; b.x = gx + nx * (BR + 0.07); b.z = t * GW + nz * (BR + 0.07); sound.post(); } }
        }
        { const dx = b.x - gx, dy = b.y - GH, d = hyp(dx, dy);       // the bar
          if (d < BR + 0.06 && Math.abs(b.z) < GW) { const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny; if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; b.x = gx + nx * (BR + 0.07); b.y = GH + ny * (BR + 0.07); sound.post(); } } }
        /* in the net: it gives, then pushes the ball back (a stiff, well-damped spring), so it bulges and holds it */
        if (Math.sign(b.x) === s && Math.abs(b.x) > PL && Math.abs(b.z) < GW && b.y < GH && Math.abs(b.x) < PL + ND) b.inNet = s;
        if (Math.abs(b.x) < PL - 0.5) b.inNet = 0;
        if (b.inNet === s) {
          const kN = 240, cN = 26, pen = [Math.abs(b.x) - (PL + ND - BR), Math.abs(b.z) - (GW - BR), b.y - (GH - BR)], damp = Math.exp(-cN * dt);
          if (pen[0] > 0) { b.vx -= s * kN * pen[0] * dt; b.vx *= damp; b.vy *= 1 - 3 * dt; b.vz *= 1 - 3 * dt; if (pen[0] > 0.9) { b.x = s * (PL + ND - BR + 0.9); b.vx = Math.min(0, b.vx * s) * s; } }
          if (pen[1] > 0) { const t = Math.sign(b.z); b.vz -= t * kN * pen[1] * dt; b.vz *= damp; if (pen[1] > 0.7) b.z = t * (GW - BR + 0.7); }
          if (pen[2] > 0) { b.vy -= kN * pen[2] * dt; b.vy *= damp; if (pen[2] > 0.7) b.y = GH - BR + 0.7; }
        }
        /* the side netting and the roof from outside: bounces off */
        if (b.inNet !== s && Math.abs(b.x) > PL + BR && Math.sign(b.x) === s && Math.abs(b.x) < PL + ND) {
          if (b.y < GH && Math.abs(b.z) > GW && Math.abs(b.z) < GW + BR + 0.05 && b.vz * Math.sign(b.z) < 0) { b.vz *= -0.25; b.vx *= 0.6; nets.poke(s, b); }
          if (Math.abs(b.z) < GW && b.y > GH && b.y < GH + BR + 0.05 && b.vy < 0) { b.vy *= -0.3; b.vx *= 0.7; nets.poke(s, b); }
        }
      }
    }

    /* ═══ the nets: each point of the grid pushed out where the ball presses into it, on springs that wobble back ═══ */
    nets.update = function (dt) {
      const b = ball;
      for (const N of nets.list) {
        const near = Math.abs(b.x - N.s * (PL + ND / 2)) < ND + 1.5 && Math.abs(b.z) < GW + 1.5 && b.y < GH + 1.5;
        if (!near && N.live <= 0) continue;
        const P = N.geo.attributes.position.array, R0 = N.rest, O = N.off, V = N.vel, C = N.cols, Rn = N.rows, n = N.n;
        const steps = 2, h = dt / steps;
        let moving = 0;
        for (let st = 0; st < steps; st++) for (let j = 0; j < Rn; j++) for (let i = 0; i < C; i++) {
          const k = j * C + i, x = R0[k * 3], y = R0[k * 3 + 1], z = R0[k * 3 + 2];
          let goal = 0;
          if (near) {
            const dx = b.x - x, dy = b.y - y, dz = b.z - z, dn = dx * n[0] + dy * n[1] + dz * n[2];
            const tx = dx - dn * n[0], ty = dy - dn * n[1], tz = dz - dn * n[2], dt2 = tx * tx + ty * ty + tz * tz;
            const pen = dn + BR * 1.3;
            if (pen > 0 && dt2 < 2.5) goal = pen * Math.exp(-dt2 / 0.45);
          }
          const edge = i === 0 || j === 0 || i === C - 1 || j === Rn - 1;         // (the edges are tied to the frame)
          if (edge) { O[k] = 0; V[k] = 0; continue; }
          const nb = (O[k - 1] + O[k + 1] + O[k - C] + O[k + C]) * 0.25;
          const a = 90 * (Math.max(goal, 0) - O[k]) * (goal > O[k] ? 4 : 1) + 160 * (nb - O[k]) - 5 * V[k];
          V[k] += a * h; O[k] += V[k] * h;
          if (O[k] < -0.12) { O[k] = -0.12; V[k] *= -0.3; }
          moving = Math.max(moving, Math.abs(V[k]) + Math.abs(O[k]) * 4);
        }
        for (let k = 0; k < O.length; k++) { P[k * 3] = R0[k * 3] + n[0] * O[k]; P[k * 3 + 1] = R0[k * 3 + 1] + n[1] * O[k]; P[k * 3 + 2] = R0[k * 3 + 2] + n[2] * O[k]; }
        N.geo.attributes.position.needsUpdate = true;
        N.live = moving > 0.002 ? 1 : N.live - dt;
      }
    };
    nets.poke = function (s, b) { for (const N of nets.list) if (N.s === s) N.live = 1; };

    /* ═══ who has the ball ═══ */
    function canPlay(p) { return !(p.act && (p.act.type === 'fall' || p.act.type === 'getup' || p.act.type === 'slide' && p.act.t > 0.55 || p.act.type === 'dive' && p.act.t > 0.75)) && p.kickCd <= 0; }
    function control(dt) {
      const b = ball;
      if (b.owner || ST.restart || ST.pending) return;
      if (ST.mode !== 'play') return;
      let best = null, bd = 1e9;
      for (const t of G.teams) for (const p of t.players) {
        if (!canPlay(p)) continue;
        if (G.gkBy && ST.t < G.gkFree && p.team !== G.gkBy.team && hyp(p.x - G.gkBy.x, p.z - G.gkBy.z) < 9) continue;
        const dx = b.x - p.x, dz = b.z - p.z, d = hyp(dx, dz);
        const isGk = p.role === 'GK' && inBox(p.team, b.x, b.z);
        const reach = isGk ? 1.0 : p.recv > 0 ? 0.95 : 0.75;
        const hmax = isGk ? 2.4 : 1.0;
        if (d < reach && b.y < hmax && d < bd) { best = p; bd = d; }
      }
      if (best) {
        const rv = hyp(b.vx - best.vx, b.vz - best.vz);
        if (rv > 22 && best.role !== 'GK' && rand() < 0.6) { b.vx *= -0.3; b.vz *= -0.3; b.vy = 2; best.kickCd = 0.3; return; }   // (too hard to control: it bounces off)
        gain(best, best.role === 'GK' && inBox(best.team, b.x, b.z));
      } else headers();
    }
    function gain(p, hands) {
      if (touch(p)) return;
      const prev = ball.last;
      ball.owner = p; ball.held = !!hands; ball.last = p.team; ball.lastP = p; p.recv = 0;
      if (hands) { p.holdT = 0; sound.catch(); }
      if (p.team.human && !G.opts.auto) {
        if (p.role !== 'GK' || hands) p.team.ctrl = p;
        if (p.team.queued && ST.t - p.team.queued.t < 0.6) { const q = p.team.queued; p.team.queued = null; doAction(p, q.btn, 0.35, q.dir); }
      }
      if (prev !== p.team && G.teams[1 - p.team.idx].human && !G.opts.auto) autoSwitch(G.teams[1 - p.team.idx]);
    }
    function headers() {
      const b = ball;
      if (b.y < 1.25 || b.y > 2.6) return;
      for (const t of G.teams) for (const p of t.players) {
        if (!canPlay(p) || p.act) continue;
        const d = hyp(b.x - p.x, b.z - p.z);
        if (d < 0.55) {
          if (touch(p)) return;
          const att = Math.abs(goalX(t) - p.x) < 22;
          p.act = { type: 'head', t: 0, dur: 0.6, keys: [[0, POSE.stand], [0.15, POSE.header], [0.45, POSE.header], [0.6, POSE.stand]], jump: Math.max(0, b.y - 1.75) };
          let tx, tz, v;
          if (att) { tx = goalX(t); tz = (rand() - 0.5) * 2 * GW; v = 13 + rand() * 4; G.stats.shots[t.idx]++; G.shotAt = ST.t; G.shotBy = t; }
          else { tx = p.x + t.side * (12 + rand() * 10); tz = p.z + (rand() - 0.5) * 12; v = 11 + rand() * 4; }
          const dx = tx - b.x, dz = tz - b.z, dd = hyp(dx, dz);
          b.vx = dx / dd * v; b.vz = dz / dd * v; b.vy = att ? -1 - rand() * 2 : 3 + rand() * 2;
          ball.last = t; ball.lastP = p; p.kickCd = 0.4; sound.kick(0.5);
          return;
        }
      }
    }
    const inBox = (t, x, z) => Math.abs(x - ownGoalX(t)) < 16.5 && Math.abs(z) < 20.16 && Math.sign(x) === Math.sign(ownGoalX(t));

    /* ═══ tackles ═══ */
    function tackles(dt) {
      const o = ball.owner; if (!o || ball.held || ST.restart || ST.pending) return;
      for (const p of opp(o.team).players) {
        if (!canPlay(p) || p.role === 'GK') continue;
        const d = hyp(p.x - o.x, p.z - o.z), db = hyp(p.x - ball.x, p.z - ball.z);
        if (p.act && p.act.type === 'slide' && p.act.t < 0.6) {
          if (db < 0.9) { ball.owner = null; ball.vx = Math.cos(p.yaw) * 6 + (rand() - 0.5) * 3; ball.vz = Math.sin(p.yaw) * 6 + (rand() - 0.5) * 3; ball.vy = 1; ball.last = p.team; ball.lastP = p; o.kickCd = 0.6; sound.kick(0.4);
            if (d < 0.9 && rand() < 0.5) fall(o); return; }
          if (d < 0.85) {                     // the man, not the ball: a foul when it comes from behind, else he just goes down
            const behind = Math.cos(angWrap(Math.atan2(p.z - o.z, p.x - o.x) - o.yaw)) < -0.3;
            fall(o); if (behind || rand() < 0.3) { G.stats.fouls[p.team.idx]++; foul(o.team, o.x, o.z, p, behind); } else { ball.owner = null; ball.vx = o.vx * 0.6; ball.vz = o.vz * 0.6; ball.last = o.team; } return;
          }
          continue;
        }
        const pressing = p.pressing || (!p.team.human || p !== p.team.ctrl) && d < 1.1;
        if (pressing && db < 0.8) {
          const front = Math.cos(angWrap(Math.atan2(p.z - o.z, p.x - o.x) - o.yaw)) > 0;
          const rate = (p.team.human && p === p.team.ctrl ? 2.2 : [0.9, 1.4, 1.9][G.opts.diff]) * (front ? 1 : 0.5);
          if (rand() < rate * dt) { gain(p, false); o.kickCd = 0.5; sound.kick(0.25); return; }
        }
      }
    }
    /* ═══ offside: when the ball is played, who is past the second-last defender (and the ball) in the other half; the first
       of them to touch it gives a free kick away ═══ */
    function offsideLine(t, bx) {
      const s = t.side, a = opp(t).players.map(q => q.x * s).sort((u, v) => v - u);
      return Math.max(a.length > 1 ? a[1] : 0, bx * s, 0);
    }
    function offsideSet(p) {
      const t = p.team, s = t.side, L = offsideLine(t, ball.x), set = new Set();
      for (const q of t.players) if (q !== p && q.x * s > L + 0.35) set.add(q);
      return set.size ? { team: t, set } : null;
    }
    function touch(p) {
      const O = G.offs; if (!O) return false;
      G.offs = null;
      if (O.team !== p.team || !O.set.has(p) || ST.mode !== 'play' || ST.restart || ST.pending) return false;
      sound.whistle(1); hud.flash('🚩 OFFSIDE', 1.5); G.stats.offsides[p.team.idx]++;
      sound.react('ooh', opp(p.team).idx, 0.5);
      ST.wait = 1.0; setRestart('freekick', opp(p.team), clamp(p.x, -PL + 1, PL - 1), clamp(p.z, -PW + 1, PW - 1));
      return true;
    }
    /* ═══ cards: a yellow for a reckless foul, a red for the second yellow or for bringing down the last man ═══ */
    function booking(by, behind, x, team) {
      if (!by || by.off) return;
      const s = team.side, last = !opp(team).players.some(q => q.role !== 'GK' && q !== by && (q.x - x) * s > 0.5);
      const danger = Math.abs(goalX(team) - x) < 34;
      let card = null;
      if (behind && last && danger && rand() < 0.55) card = 'r';
      else if (rand() < (behind ? 0.5 : 0.18)) card = 'y';
      if (!card) return;
      const who = `${by.num} ${by.name.toUpperCase()} (${code(by.team.nat)})`, k = by.team.idx;
      if (card === 'y') {
        by.cards = (by.cards || 0) + 1; G.stats.yellow[k]++;
        if (by.cards >= 2) { later(`🟨🟥 SECOND YELLOW · ${who} IS OFF`, 2.6); sendOff(by); }
        else later(`🟨 YELLOW CARD · ${who}`, 2.2);
      } else { later(`🟥 RED CARD · ${who}`, 2.6); sendOff(by); }
      sound.react('jeer', team.idx, card === 'r' ? 1 : 0.6);
    }
    function sendOff(p) {
      const t = p.team; G.stats.red[t.idx]++;
      p.off = true; p.act = null; p.order = null; p.recv = 0; p.runTo = null; p.pressing = false;
      t.players = t.players.filter(q => q !== p);
      if (t.ctrl === p) t.ctrl = null; if (ball.owner === p) ball.owner = null;
      if (coach.sel === p) coach.sel = null;
      setTimeout(() => hud.score(), 1300);
    }
    function walkOff(dt) {        // the man sent off walks to the tunnel (by the near touchline), and is gone
      for (const t of G.teams) for (const p of t.squad || []) {
        if (!p.off || p.gone) continue;
        moveTo(p, 0, PW + 2.6, 2.2, dt);
        if (hyp(p.x, p.z - PW - 2.6) < 0.9 || ST.mode === 'half' || ST.mode === 'over') { p.gone = true; p.x = 0; p.z = PW + 60; p.vx = p.vz = 0; }
      }
    }
    /* a message a moment later (the card after the whistle) */
    function later(text, secs, delay) { (G.later = G.later || []).push({ at: ST.t + (delay || 1.3), text, secs }); }
    function laterTick() {
      const L = G.later; if (!L || !L.length) return;
      for (let i = L.length - 1; i >= 0; i--) if (ST.t >= L[i].at) { hud.flash(L[i].text, L[i].secs); L.splice(i, 1); }
    }
    function fall(p) { p.act = { type: 'fall', t: 0, dur: FALL ? 0.8 + 0.6 + GETUP.length / 45 : 2, z0: null }; if (ball.owner === p) ball.owner = null; }
    function foul(team, x, z, by, behind) {
      sound.whistle(1);
      x = clamp(x, -PL + 1, PL - 1); z = clamp(z, -PW + 1, PW - 1);
      const pen = inBox(opp(team), x, z);
      booking(by, behind, x, team);
      if (pen) {                       // in the box: a penalty, from the spot 11 m out
        hud.flash('PENALTY!', 2.2, true); sound.react('penalty', team.idx);
        const sx = goalX(team) - team.side * 11, tk = team.players.filter(q => q.role !== 'GK' && !(q.act && q.act.type === 'fall'))
          .sort((u, v) => hyp(u.x - sx, u.z) - (u.role === 'FW' ? 10 : 0) - hyp(v.x - sx, v.z) + (v.role === 'FW' ? 10 : 0))[0] || team.players[1];
        ST.wait = 1.6; setRestart('penalty', team, goalX(team) - team.side * 11, 0, tk);
        return;
      }
      hud.flash('FOUL · FREE KICK', 1.5);
      if (rand() < 0.5) sound.react('jeer', team.idx, 0.45);
      if (Math.abs(goalX(team) - x) < 30) sound.react('build', team.idx);
      ST.wait = 1.0; setRestart('freekick', team, x, z);
    }

    /* ═══ out of play and goals ═══ */
    function checkBall() {
      const b = ball; if (ST.restart || ST.pending || ST.mode !== 'play') return;
      if (Math.abs(b.x) > PL + BR) {
        const s = Math.sign(b.x);
        if (Math.abs(b.z) < GW && b.y < GH) return goal(G.teams.find(t => t.side === s));
        if (Math.abs(b.x) < PL + 3 && Math.abs(b.z) < GW + 0.5 && b.y < GH + 1) { /* still near the goal: the side netting */ }
        const def = G.teams.find(t => t.side === -s);      // the team defending that end
        sound.whistle(0.5);
        if (b.last === def) { if (ST.t - (G.shotAt || -9) < 3) sound.react('ooh', 0, 0.8); else sound.react('build', opp(def).idx); hud.flash('CORNER', 1.3); out('corner', opp(def), s * (PL - 0.4), Math.sign(b.z || 1) * (PW - 0.4)); }
        else { if (ST.t - (G.shotAt || -9) < 3) sound.react('ooh', 0, 0.8); hud.flash('GOAL KICK', 1.3); out('goalkick', def, s * (PL - 5.5), Math.sign(b.z || 1) * 5); }
        return;
      }
      if (Math.abs(b.z) > PW + BR) {
        const t = b.last ? opp(b.last) : G.teams[0];
        sound.whistle(0.4); hud.flash('THROW-IN', 1.2); out('throw', t, clamp(b.x, -PL + 1, PL - 1), Math.sign(b.z) * (PW + 0.3));
      }
    }
    function out(type, team, x, z) { ST.wait = 0.9; ST.pending = [type, team, x, z]; ball.owner = null; }
    function goal(t) {
      t.score++; G.stats.goals.push([t.idx, ST.half, Math.round(ST.clock)]); ST.mode = 'goal'; ST.goalT = 0; ST.scorer = ball.lastP && ball.lastP.team === t ? ball.lastP : null; ST.goalTeam = t;
      hud.flash('GOAL!', 3.2, true); hud.score(); sound.whistle(0.6); sound.react('goal', t.idx);
      if (Math.random() < 0.35) groupsGo(t.idx, 1.0); else if (Math.random() < 0.85) mosaicSeq([{ at: 1.2, dur: 3.4, kind: 'flag', team: t.idx }, { at: 0, dur: 3.2, kind: 'goal!', team: t.idx }, { at: 0, dur: 3.0, kind: code(t.nat), team: t.idx }]);
      G.boost = 1;
      for (const p of t.players) if (p.role !== 'GK') p.act = null;
      if (ST.scorer && rand() < 0.8) ST.scorer.act = celebAct(ST.scorer, pick([1, 1, 2, 3]));         // (the scorer's own way of celebrating)
      const sc = ST.scorer, mins = Math.min(45, Math.floor(ST.clock / (G.opts.half * 60) * 45)) + (ST.half === 2 ? 45 : 0) + 1;
      G.clip = { frames: REC.buf.slice(), at: REC.buf.length, after: 0, team: t.idx, side: t.side, label: `${mins}' ${sc ? sc.name : 'Own goal'} · ${code(t.nat)} ${G.teams[0].score}–${G.teams[1].score}` };
      G.replays.push(G.clip);
      hud.offer(true);
    }

    /* ═══ the keepers ═══ */
    function keeper(p, dt) {
      const t = p.team, gx = ownGoalX(t), b = ball, s = t.side;
      if (ball.owner === p && ball.held) {            // holding it: throw or kick it out
        p.holdT = (p.holdT || 0) + dt;
        if (!p.act || p.act.type !== 'kick' && p.act.rig !== POSE.gkHold) p.act = { type: 'hold', rig: POSE.gkHold, t: 0.15, dur: 99 };
        moveTo(p, gx + s * 6, clamp(p.z, -8, 8), 2, dt, s > 0 ? 0 : Math.PI);
        const clear = opp(t).players.every(q => q.role === 'GK' || hyp(q.x - p.x, q.z - p.z) > 9);
        if ((!t.human || G.opts.auto) && (p.holdT > 1.6 && clear || p.holdT > 4) && p.act.type !== 'kick') { if (rand() < 0.55) doLob(p, 0.8, [s, (rand() - 0.5)]); else doThrowGk(p); }
        if (t.human && !G.opts.auto && p.holdT > 6 && p.act.type !== 'kick') doLob(p, 0.8, [s, 0]);
        return;
      }
      if (p.act && (p.act.type === 'dive' || p.act.type === 'kick' || p.act.type === 'fall')) return;
      if (ST.restart && ST.restart.type === 'penalty' && ST.restart.team !== t) { moveTo(p, gx + s * 0.25, 0, 3, dt, s > 0 ? 0 : Math.PI); p.act = { type: 'set', rig: POSE.gkReady, t: 0, dur: 99 }; return; }
      const PG = G.pen;
      if (PG && !PG.done && PG.team !== t && ST.t - PG.at < 1 && ST.t - PG.at > 0.05) {     // a penalty: he picks a side as it is struck
        PG.done = true;
        if (!PG.stay) { p.act = { type: 'dive', t: 0, dur: 1.9, dir: PG.guess, z0: p.z, x0: p.x, reach: 0.6 + rand() * 1.8 + [0, 0.15, 0.3][G.opts.diff], high: rand() * 0.6 }; p.yaw = s > 0 ? 0 : Math.PI; return; }
      }
      /* a shot coming? */
      const toward = (b.vx * -s) > 4 && !b.owner;
      if (toward) {
        const T = (gx + s * 0.3 - b.x) / b.vx;
        if (T > 0 && T < 1.3) {
          const zc = b.z + b.vz * T, yc = b.y + b.vy * T - 0.5 * GRAV * T * T;
          if (Math.abs(zc) < GW + 0.6 && yc < GH + 0.5) {
            const react = [0.26, 0.2, 0.14][G.opts.diff] * (0.8 + rand() * 0.5);
            p.shotSeen = p.shotSeen || ST.t;
            if (ST.t - p.shotSeen > react) {
              const dz = zc - p.z;
              if (Math.abs(dz) > 0.75 || yc < 0.5 && Math.abs(dz) > 0.45) {
                const reach = 2.9 + [0, 0.25, 0.5][G.opts.diff];
                p.act = { type: 'dive', t: 0, dur: 1.9, dir: Math.sign(dz), z0: p.z, x0: p.x, reach: Math.min(Math.abs(dz) + 0.2, reach), high: clamp((yc - 0.3) / 1.8, 0, 1) };
                p.yaw = s > 0 ? 0 : Math.PI;
                return;
              }
              moveTo(p, p.x, zc, 5, dt, s > 0 ? 0 : Math.PI);
              p.act = { type: 'set', rig: yc < 0.7 ? POSE.crouchSave : POSE.gkReady, t: 0, dur: 0.3 };
              return;
            }
          }
        }
      } else p.shotSeen = 0;
      /* coming out for a loose ball in the box (or when told: △ / W while defending) */
      const loose = !b.owner && inBox(t, b.x, b.z) && hyp(b.x - p.x, b.z - p.z) < 14 && hyp(b.vx, b.vz) < 12;
      const rush = p.rush > 0 || loose && nearestTo(opp(t), b.x, b.z).d > hyp(b.x - p.x, b.z - p.z) - 2;
      if (rush) { p.rush = Math.max(0, (p.rush || 0) - dt); const it = intercept(p); moveTo(p, it[0], it[1], 6.5, dt); p.act = null; return; }
      /* on the line between the ball and the middle of the goal */
      const dxb = b.x - gx, dzb = b.z, d = Math.max(1, hyp(dxb, dzb)), adv = clamp(1 + (40 - Math.abs(dxb)) * 0.0 + Math.min(4, 90 / (d + 8)) * 0.3, 1, 4);
      const tx = gx + dxb / d * adv, tz = clamp(dzb / d * adv * 1.4 + dzb * 0.06, -GW + 0.6, GW - 0.6);
      moveTo(p, tx, tz, 5, dt, Math.atan2(b.z - p.z, b.x - p.x));
      p.act = Math.abs(b.x - gx) < 35 ? { type: 'set', rig: POSE.gkReady, t: 0, dur: 99 } : null;
    }
    function doThrowGk(p) {
      const m = bestMate(p, null, false);
      p.act = { type: 'kick', throw: true, t: 0, dur: 0.6, keys: [[0, POSE.gkHold], [0.2, POSE.throwUp], [0.34, POSE.throwRel], [0.6, POSE.stand]], at: 0.32, fired: false,
        fn: () => { const tx = m ? m.x : p.x + p.team.side * 15, tz = m ? m.z : p.z; const dx = tx - ball.x, dz = tz - ball.z, d = Math.max(3, hyp(dx, dz)), T = clamp(0.5 + d * 0.03, 0.6, 1.5); ball.vx = dx / T * 0.8; ball.vz = dz / T * 0.8; ball.vy = GRAV * T / 2 - (ball.y - BR) / T; release(p); if (m) { m.recv = 2; if (p.team.human && !G.opts.auto) p.team.ctrl = m; } } };
    }
    /* the dive: up and over sideways, the hands reaching; it saves what it reaches */
    function diveUpdate(p, dt) {
      const a = p.act, t = a.t, s = p.team.side;
      const go = smooth(t / 0.42);
      p.z = a.z0 + a.dir * a.reach * go; p.x = a.x0 + s * 0.3 * go; p.vx = p.vz = 0;
      if (t < 0.6 && !ball.owner && ST.mode === 'play') {
        const K = HEIGHT / 405 * p.L.size;
        const up = a.high * 0.9 * Math.sin(Math.PI * clamp(t / 0.6, 0, 1));
        const lift = 0.45 + up + (1 - go) * 0.6;          // the hands' height (they reach over the head, as the body tips over)
        const hz = p.z + a.dir * 0.95 * go, hx = p.x;
        const d = hyp(ball.x - hx, ball.z - hz, (ball.y - lift) * 0.8);
        const r = [0.62, 0.72, 0.8][G.opts.diff] * (0.85 + rand() * 0.2);
        if (d < r || hyp(ball.x - p.x, ball.z - p.z, ball.y - 0.5) < 0.6) {
          const sp = hyp(ball.vx, ball.vz, ball.vy);
          if (sp < 19 && rand() < 0.55) { gain(p, true); }
          else { ball.vx = -ball.vx * 0.3 + s * 3; ball.vz = a.dir * (3 + rand() * 4); ball.vy = 2 + rand() * 3; ball.last = p.team; ball.lastP = p; p.kickCd = 0.4; sound.kick(0.6); hud.flash('SAVE!', 1.0); sound.react('ooh', 0, 0.9); }
        }
      }
    }

    /* ═══ the computer's players (and your teammates) ═══ */
    function nearestTo(t, x, z, except) { let best = null, bd = 1e9; for (const p of t.players) { if (p === except || p.role === 'GK' || !canPlay(p) && !(p.act && p.act.type === 'slide')) continue; const d = hyp(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return { p: best, d: bd }; }
    function homeSpot(p) {
      const t = p.team, s = t.side, b = ball, att = ball.last === t && (ball.owner ? ball.owner.team === t : true);
      const bxr = b.x * s;                         // the ball, as the team attacks (+)
      let x = p.hx * PL * 0.82 + bxr * 0.52 + (att ? 9 : -2);
      if (p.role === 'DF') x = Math.min(x, bxr + (att ? 5 : -3));
      if (p.role === 'FW') x = Math.max(x, bxr - (att ? 2 : 14));
      x = clamp(x, -PL + 4, PL - 6);
      if (!att && p.role !== 'FW') x = Math.min(x, bxr - 1.5);
      const z = clamp(p.hz * PW * (att ? 0.86 : 0.62) + b.z * 0.32, -PW + 2, PW - 2);
      return [x * s, z];
    }
    function attackSpot(p) {                          // where to be when we have it: onside (now and then a forward mistimes it and strays)
      const t = p.team, s = t.side; let [x, z] = homeSpot(p);
      if (!(ST.t < p.offT)) { p.offT = ST.t + 2 + rand() * 3; p.offErr = p.role !== 'DF' && rand() < [0.45, 0.36, 0.28][G.opts.diff] ? 0.8 + rand() * 1.8 : -rand() * 0.4; }
      const L0 = offsideLine(t, ball.x), L = L0 - 0.7 + p.offErr;
      if (p.role === 'FW' && L0 < PL - 6) x = s * Math.max(x * s, L0 - 1.6 + Math.max(0, p.offErr) * 1.3);      // (a forward plays on the last man's shoulder)
      if (x * s > L && p.x * s < L + 3) x = L * s;
      return [x, z];
    }
    function ai(p, dt) {
      const t = p.team, b = ball, s = t.side, o = opp(t);
      const slow = t.human ? 1 : [0.9, 0.97, 1.04][G.opts.diff];
      if (p.role === 'GK') return keeper(p, dt);
      if (b.owner && b.held && b.owner.team !== t) {      // their keeper has it: back out of the box, no pressing
        p.pressing = false;
        const k = b.owner.team, gg = ownGoalX(k);
        let [x, z] = homeSpot(p);
        if ((x - gg) * k.side < 19) x = gg + k.side * (19 + (p.i % 3) * 2);
        moveTo(p, x, z, 6.8, dt); return;
      }
      if (ST.restart) {                              // places for the restart
        const r = ST.restart;
        let [x, z] = homeSpot(p);
        if (r.type === 'kickoff') { x = -s * Math.max(1, Math.abs(p.hx) * PL * 0.9); z = p.hz * PW * 0.85; }
        if (r.type === 'penalty') { x = goalX(r.team) - r.team.side * (19.5 + (p.i % 3) * 1.7); z = (p.i - 5.5) * 2.4 + (t === r.team ? 1.2 : 0); moveTo(p, x, z, 5.5 * slow, dt); return; }
        if (r.team !== t) { const d = hyp(x - r.x, z - r.z); if (d < 9.2) { x = r.x + (x - r.x) / d * 9.3; z = r.z + (z - r.z) / d * 9.3; } }
        if (r.type === 'corner' && r.team === t && (p.role === 'FW' || p.role === 'MF' && p.i % 2) ) { x = goalX(t) - s * (5 + p.i % 4 * 2.5); z = (p.i % 3 - 1) * 4; }
        if (r.type === 'corner' && r.team !== t && p.role === 'DF') { x = ownGoalX(t) + s * (3 + p.i % 3); z = (p.i % 4 - 1.5) * 3; }
        moveTo(p, x, z, 5.5 * slow, dt); return;
      }
      /* with the ball */
      if (b.owner === p) return aiCarry(p, dt, slow);
      /* the coach's orders: run there, or go after that player */
      if (p.order && t.coach) {
        const o = p.order;
        if (ST.t > o.until || o.type === 'press' && (b.owner ? b.owner.team === t : false)) p.order = null;
        else if (o.type === 'run' && !(p.recv > 0)) {
          const d = hyp(o.x - p.x, o.z - p.z);
          if (d < 0.8) { o.at = o.at || ST.t; steer(p, 0, 0, dt); if (ST.t - o.at > 2.5) p.order = null; }
          else moveTo(p, o.x, o.z, 7.6, dt);
          return;
        } else if (o.type === 'press') {
          const q = o.q; p.pressing = true;
          moveTo(p, q.x + q.vx * 0.25, q.z + q.vz * 0.25, 7.6, dt, Math.atan2(q.z - p.z, q.x - p.x));
          if (b.owner === q && hyp(q.x - p.x, q.z - p.z) < 1.9 && !p.act && rand() < 0.6 * dt) slide(p);
          return;
        }
      }
      /* the ball is ours */
      if (b.owner && b.owner.team === t) {
        if (p.runTo && p.runT > 0) { p.runT -= dt; const L = offsideLine(t, b.x) - 0.6; moveTo(p, s * Math.min(p.runTo[0] * s, Math.max(L, p.x * s)), p.runTo[1], 7.6 * slow, dt); return; }
        let [x, z] = attackSpot(p);
        if (p.role === 'FW' && (p.aiT += dt) > 2.5) { p.aiT = 0; if (rand() < 0.35) { p.runTo = [clamp(b.owner.x + s * (10 + rand() * 10), -PL + 3, PL - 3), clamp(p.z + (rand() - 0.5) * 10, -PW + 3, PW - 3)]; p.runT = 1.8; } }
        moveTo(p, x, z, (hyp(x - p.x, z - p.z) > 6 ? 6.8 : 4.6) * slow, dt); return;
      }
      /* the ball is loose: the nearest of each team goes for it; the one it was passed to goes to meet it */
      if (!b.owner) {
        const n = nearestTo(t, b.x, b.z);
        if (p.recv > 0 || n.p === p) {
          if (t.human && p === t.ctrl && !G.opts.auto) return;
          const it = intercept(p); moveTo(p, it[0], it[1], 7.4 * slow, dt); return;
        }
        if (p.runTo && p.runT > 0) { p.runT -= dt; moveTo(p, p.runTo[0], p.runTo[1], 7.4 * slow, dt); return; }
        const [x, z] = b.last === t ? attackSpot(p) : homeSpot(p); moveTo(p, x, z, (b.last === t ? 6 : 5) * slow, dt); return;
      }
      /* they have it: one presses, one covers, the rest keep their shape */
      const c = b.owner, n = nearestTo(t, c.x, c.z, t.human && !G.opts.auto ? t.ctrl : null);
      if (!t.human || G.opts.auto) {
        if (n.p === p) {
          p.pressing = true;
          const lead = 0.6, tx = c.x + c.vx * 0.25 - s * lead, tz = c.z + c.vz * 0.25;
          moveTo(p, tx, tz, 7.2 * slow, dt, Math.atan2(c.z - p.z, c.x - p.x));
          const fr = Math.cos(angWrap(Math.atan2(p.z - c.z, p.x - c.x) - c.yaw)) > 0.2;
          if (fr && hyp(c.x - p.x, c.z - p.z) < 2.0 && rand() < [0.12, 0.2, 0.3][G.opts.diff] * dt && !p.act) { p.yaw = Math.atan2(ball.z - p.z, ball.x - p.x); slide(p); }
          else if (!fr && hyp(c.x - p.x, c.z - p.z) < 1.6 && rand() < 0.07 * dt && !p.act) { p.yaw = Math.atan2(ball.z - p.z, ball.x - p.x); slide(p); }     // (a reckless one, from behind)
          return;
        }
      }
      p.pressing = false;
      /* covering: the second nearest gets goal side of the ball */
      const n2 = nearestTo(t, c.x, c.z, n.p);
      if (n2.p === p || p.helpT > 0) {
        p.helpT = Math.max(0, (p.helpT || 0) - dt);
        const gx = ownGoalX(t), tx = c.x + (gx - c.x) * 0.25, tz = c.z * 0.8;
        if (p.helpT > 0) { p.pressing = true; moveTo(p, c.x, c.z, 7 * slow, dt); return; }
        moveTo(p, tx, tz, 6.2 * slow, dt); return;
      }
      const [x, z] = homeSpot(p);
      /* markers: the defenders keep near the attacker nearest their spot */
      let mx = x, mz = z;
      if (p.role === 'DF') { let best = null, bd = 12; for (const q of o.players) { const d = hyp(q.x - x, q.z - z); if (d < bd) { bd = d; best = q; } } if (best) { mx = lerp(x, best.x + (ownGoalX(t) - best.x) * 0.08, 0.55); mz = lerp(z, best.z, 0.55); } }
      moveTo(p, mx, mz, (hyp(mx - p.x, mz - p.z) > 5 ? 6.6 : 4.4) * slow, dt);
    }
    function aiCarry(p, dt, slow) {
      const t = p.team, s = t.side, gx = goalX(t);
      if (p.act && p.act.type === 'kick') return;
      p.aiT += dt;
      if (p.order && p.order.type === 'run' && t.coach) {         // the coach said: dribble there
        const o = p.order, dx = o.x - p.x, dz = o.z - p.z, d = hyp(dx, dz);
        if (d < 1 || ST.t > o.until) p.order = null;
        else { const v = 6.3 * (pressureOn(p) > 0.4 ? 1.05 : 1); steer(p, dx / d * v, dz / d * v, dt); p.aiT = 0; return; }
      }
      const dg = hyp(gx - p.x, p.z), pres = pressureOn(p);
      /* shoot? */
      if (dg < 24 && Math.abs(p.z) < 18 && (pres > 0.2 || dg < 17 || rand() < 0.02) && p.aiT > 0.3) { doShoot(p, clamp(0.45 + dg * 0.012 + rand() * 0.2, 0.4, 0.86), [0, (rand() - 0.5) * 2]); return; }
      /* pass? */
      if (p.aiT > 0.5 && (pres > 0.45 && rand() < 3 * dt || rand() < 0.45 * dt)) {
        p.aiT = 0;
        const wide = Math.abs(p.z) > 18 && Math.abs(gx - p.x) < 26;
        if (wide && rand() < 0.6) { doLob(p, 0.6, null); return; }
        const m = bestMate(p, null, false);
        if (m) {
          const fwd = (m.x - p.x) * s;
          if (fwd > 10 && rand() < 0.35) doThrough(p, 0.4, [m.x - p.x, m.z - p.z]);
          else if (hyp(m.x - p.x, m.z - p.z) > 28) doLob(p, 0.55, [m.x - p.x, m.z - p.z]);
          else doPass(p, 0.3, [m.x - p.x, m.z - p.z]);
          return;
        }
      }
      /* dribble: at goal, away from whoever is in the way */
      let dx = gx - p.x, dz = (-p.z) * 0.35 + (p.drift || 0);
      if ((p.aiT * 7 | 0) % 9 === 0) p.drift = (rand() - 0.5) * 14;
      for (const o of opp(t).players) { const ox = o.x - p.x, oz = o.z - p.z, d = hyp(ox, oz); if (d < 5 && ox * s > -1) { dz -= oz / d * (5 - d) * 2.2; dx -= ox / d * (5 - d) * 0.6; } }
      if (Math.abs(p.z) > PW - 3) dz -= Math.sign(p.z) * 6;
      const d = hyp(dx, dz), v = (pres > 0.3 ? 6.6 : 6.0) * slow * (dg < 30 ? 1.05 : 1);
      steer(p, dx / d * v, dz / d * v, dt);
    }
    function slide(p) { p.act = { type: 'slide', t: 0, dur: 1.25, yaw: p.yaw, v: 7.5 }; sound.kick(0.2); }

    /* ═══ you ═══ */
    const input = { keys: {}, btn: {}, prev: {}, held: {}, power: 0, charging: null, touch: { x: 0, y: 0, btn: {} } };
    const BTN = { pass: ['KeyS'], shoot: ['KeyD'], lob: ['KeyA'], through: ['KeyW'], sprint: ['ShiftLeft', 'ShiftRight', 'KeyE'], switch: ['KeyQ'], pause: ['KeyP', 'Escape'] };
    const PAD = { pass: 0, shoot: 1, lob: 2, through: 3, switch: 4, sprint: 5, pause: 9 };
    addEventListener('keydown', e => {
      const typing = e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !(e.target.type === 'range' || e.target.type === 'radio');
      if (e.code === 'KeyF' && !e.repeat && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { fullscreen(); e.preventDefault(); return; }
      if (ST.mode === 'menu' || ST.mode === 'lineup' || typing) return;
      if (/^(Arrow|Space)/.test(e.code) || Object.values(BTN).some(a => a.includes(e.code))) e.preventDefault();
      if (G.replay) {
        const Rp = G.replay, c = Rp.fc;
        if (e.code === 'Escape' || e.code === 'KeyR') stopReplay();
        else if (e.code === 'Space') { Rp.playing = !Rp.playing; if (Rp.playing && Rp.t >= Rp.clip.frames.length - 1) Rp.t = 0; hud.replayPlaying(Rp.playing); }
        else if (/^Arrow/.test(e.code)) { G._toFree(); if (e.code === 'ArrowLeft') c.th -= 0.08; if (e.code === 'ArrowRight') c.th += 0.08; if (e.code === 'ArrowUp') c.ph = clamp(c.ph + 0.06, 0.03, 1.45); if (e.code === 'ArrowDown') c.ph = clamp(c.ph - 0.06, 0.03, 1.45); }
        else if (e.code === 'Equal' || e.code === 'NumpadAdd') { G._toFree(); c.r = clamp(c.r * 0.88, 2.5, 70); }
        else if (e.code === 'Minus' || e.code === 'NumpadSubtract') { G._toFree(); c.r = clamp(c.r * 1.14, 2.5, 70); }
        else if (e.code === 'Comma') { Rp.playing = false; Rp.t = Math.max(0, Math.floor(Rp.t) - 1); hud.replayPlaying(false); }
        else if (e.code === 'Period') { Rp.playing = false; Rp.t = Math.min(Rp.clip.frames.length - 1, Math.floor(Rp.t) + 1); hud.replayPlaying(false); }
        e.preventDefault(); return;
      }
      if (e.code === 'KeyR' && !e.repeat && ST.mode === 'goal' && G.clip) { startReplay(G.clip); e.preventDefault(); return; }
      if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat && /play|goal|half/.test(ST.mode)) { if (G.net && G.net.role === 'guest') net.send('soccer-pause', {}); else pause(!G.paused); }
      input.keys[e.code] = true;
    });
    addEventListener('keyup', e => { input.keys[e.code] = false; });
    addEventListener('blur', () => { input.keys = {}; });
    function readButtons() {
      const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [], gp = pads[0];
      const out = {};
      for (const k in BTN) out[k] = BTN[k].some(c => input.keys[c]) || !!(gp && gp.buttons[PAD[k]] && gp.buttons[PAD[k]].pressed) || !!input.touch.btn[k];
      input.gp = gp; return out;
    }
    function inputDir() {
      let x = 0, z = 0; const k = input.keys;
      if (k.ArrowLeft) x -= 1; if (k.ArrowRight) x += 1; if (k.ArrowUp) z -= 1; if (k.ArrowDown) z += 1;
      const gp = input.gp;
      if (gp) { const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0; if (hyp(ax, ay) > 0.25) { x = ax; z = ay; }
        if (gp.buttons[14] && gp.buttons[14].pressed) x = -1; if (gp.buttons[15] && gp.buttons[15].pressed) x = 1; if (gp.buttons[12] && gp.buttons[12].pressed) z = -1; if (gp.buttons[13] && gp.buttons[13].pressed) z = 1; }
      if (input.touch.x || input.touch.y) { x = input.touch.x; z = input.touch.y; }
      const d = hyp(x, z); return d > 1 ? [x / d, z / d] : [x, z];
    }
    function autoSwitch(t) {
      const n = nearestTo(t, ball.x, ball.z); if (n.p) t.ctrl = n.p;
    }
    function doAction(p, btn, power, dir) {
      if (ST.restart && ST.restart.type === 'penalty' && btn !== 'switch' && btn !== 'sprint') { doShoot(p, Math.max(power, 0.35), dir); return; }
      if (btn === 'pass') { if (ST.restart && ST.restart.type === 'throw') doThrow(p, dir); else doPass(p, power, dir); }
      else if (btn === 'through') { if (ST.restart && ST.restart.type === 'throw') doThrow(p, dir); else doThrough(p, power, dir); }
      else if (btn === 'lob') { if (ST.restart && ST.restart.type === 'throw') doThrow(p, dir); else doLob(p, power, dir); }
      else if (btn === 'shoot') { if (ST.restart && ST.restart.type === 'throw') doThrow(p, dir); else doShoot(p, power, dir); }
    }
    const localSrc = { buttons: () => readButtons(), dir: () => inputDir() };
    const remoteSrc = { buttons: () => (G.net && G.net.inB) || {}, dir: () => (G.net && G.net.inDir) || [0, 0] };
    function human(dt) { if (G.opts.auto) return; for (const t of G.teams) if (t.human && t.src) humanTeam(dt, t); }
    function humanTeam(dt, t) {
      const pad = t.pad, B = t.src.buttons(), prev = pad.prev; pad.prev = B;
      const press = k => B[k] && !prev[k], rel = k => !B[k] && prev[k];
      if (G.paused || ST.mode !== 'play' || ST.pending) return;
      if (!t.ctrl || !t.players.includes(t.ctrl)) autoSwitch(t);
      const p = t.ctrl, dir = t.src.dir(), has = ball.owner === p, attacking = ball.owner ? ball.owner.team === t : ball.last === t;
      /* L1: the next nearest to the ball */
      if (press('switch') && !has) {
        const list = t.players.filter(q => q.role !== 'GK' && q !== p).sort((a, b) => hyp(a.x - ball.x, a.z - ball.z) - hyp(b.x - ball.x, b.z - ball.z));
        if (list[0]) t.ctrl = list[0];
      }
      if (!ball.owner && !ST.restart) {                      // a loose ball much nearer someone else: the cursor goes to them
        const n = nearestTo(t, ball.x, ball.z);
        if (n.p && n.p !== p && hyp(p.x - ball.x, p.z - ball.z) > n.d + 7 && !(p.recv > 0)) t.ctrl = n.p;
      }
      /* the power gauge: held, then let go */
      const acts = ['pass', 'shoot', 'lob', 'through'];
      for (const k of acts) if (press(k)) { pad.charging = k; pad.power = 0; }
      if (pad.charging && B[pad.charging]) pad.power = Math.min(1.05, pad.power + dt / 0.95);
      for (const k of acts) if (rel(k) && pad.charging === k) {
        pad.charging = null;
        const pw = clamp(pad.power, 0, 1.05);
        if (has && !(p.act && p.act.type === 'kick')) {
          if (p.role === 'GK' && ball.held) { if (k === 'lob' || k === 'shoot') doLob(p, Math.max(0.6, pw), dir[0] || dir[1] ? dir : [t.side, 0]); else doThrowGk(p); }
          else doAction(p, k, pw, dir[0] || dir[1] ? dir : null);
        } else if (attacking && !has) t.queued = { btn: k, dir: dir[0] || dir[1] ? dir : null, t: ST.t };     // (one touch: done as soon as it arrives)
        pad.power = 0;
      }
      if (ST.restart) return;
      if (p.act && (p.act.type === 'kick' || p.act.type === 'fall' || p.act.type === 'slide' || p.act.type === 'dive')) return;
      /* defending */
      p.pressing = false;
      if (!attacking) {
        if (B.pass && ball.owner) { p.pressing = true; const c = ball.owner; moveTo(p, c.x + c.vx * 0.2, c.z + c.vz * 0.2, B.sprint ? 7.8 : 7, dt); return; }
        if (press('shoot') && !p.act) { slide(p); pad.charging = null; return; }
        if (B.lob) { const n2 = nearestTo(t, ball.x, ball.z, p); if (n2.p) n2.p.helpT = 0.3; }
        if (press('through')) t.gk.rush = 1.5;
      }
      const sp = B.sprint ? (has ? 7.3 : 8.0) : (has ? 5.9 : 6.3);
      if (dir[0] || dir[1]) steer(p, dir[0] * sp, dir[1] * sp, dt);
      else if (!ball.owner && (p.recv > 0 || nearestTo(t, ball.x, ball.z).p === p)) { const it = intercept(p); moveTo(p, it[0], it[1], B.sprint ? 7.8 : 6.6, dt); }     // (the ball coming to you: you go to meet it)
      else steer(p, 0, 0, dt);
    }

    /* ═══ the actions (poses over time) and the drawing of everyone ═══ */
    function updateActs(dt) {
      for (const t of G.teams) for (const p of t.squad || t.players) {
        p.kickCd = Math.max(0, p.kickCd - dt); if (p.recv > 0) p.recv -= dt;
        const a = p.act; if (!a) continue;
        a.t += dt;
        if (a.type === 'kick') { p.vx *= Math.exp(-dt * 6); p.vz *= Math.exp(-dt * 6); if (!a.fired && a.t >= a.at) { a.fired = true; if (ball.owner === p) a.fn(); } }
        if (a.type === 'slide') { const v = a.v * Math.max(0, 1 - a.t / 0.6); p.vx = Math.cos(a.yaw) * v; p.vz = Math.sin(a.yaw) * v; p.yaw = a.yaw; }
        if (a.type === 'fall') { p.vx *= Math.exp(-dt * 3); p.vz *= Math.exp(-dt * 3); }
        if (a.type === 'dive') diveUpdate(p, dt);
        if (a.t >= a.dur) p.act = null;
      }
    }
    function integrate(dt) {
      const all = allPlayers();
      for (const p of all) {
        if (p.gone) continue;
        if (!(p.act && p.act.type === 'dive')) { p.x += p.vx * dt; p.z += p.vz * dt; }
        if (!p.off) { p.x = clamp(p.x, -PL - 4, PL + 4); p.z = clamp(p.z, -PW - 3, PW + 3); }
        const sp = speedOf(p), stride = gaitStride(sp);
        p.stride = stride;
        const lam = crowd.gaitLen(p.L, { stride, phase: p.phase });
        if (lam > 0) p.phase += sp * dt / lam;
      }
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j], dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz);
        if (d < 0.62 && d > 0.001) { const push = (0.62 - d) / 2; a.x -= dx / d * push; a.z -= dz / d * push; b.x += dx / d * push; b.z += dz / d * push; }
      }
    }
    const gaitStride = sp => sp < 0.15 ? 0 : sp < 2.2 ? sp / 2.2 : Math.min(1.8, 1.16 + (sp - 2.2) / 5.6 * 0.64);
    function drawPlayers() {
      crowd.begin();
      for (const t of G.teams) for (const p of t.squad || t.players) {
        if (p.gone || Math.abs(p.z) > PW + 20) continue;
        const sp = speedOf(p), base = { x: p.x, y: 0, z: p.z, yaw: p.yaw, phase: p.phase, stride: p.stride || 0 };
        let a = p.act;
        if (!a && ball.owner === p && ball.held) a = { type: 'hold', rig: POSE.gkHold, t: 1, dur: 99 };
        if (!a) { crowd.draw(p.L, base); continue; }
        const K = HEIGHT / 405 * p.L.size;
        let rig = null, y = 0, k = 1, bank = 0, bankY = 0, x = p.x, z = p.z;
        const ramp = (tin, tout) => Math.min(1, a.t / tin, a.dur < 50 ? (a.dur - a.t) / tout : 1);
        if (a.type === 'kick') { rig = keyed(a.keys, a.t); k = smooth(ramp(0.06, 0.12)); }
        else if (a.type === 'head') { rig = keyed(a.keys, a.t); y = (a.jump + 0.25) * Math.sin(Math.PI * clamp(a.t / a.dur, 0, 1)); k = 1; }
        else if (a.type === 'hold' || a.type === 'set') {
          rig = a.rig; k = smooth(Math.min(1, a.t / 0.15)); if (sp > 1.2 && a.type === 'set') k *= 0.4;
          if (a.type === 'hold' && a.rig === POSE.gkHold && sp > 0.25) {
            const g = crowd.sample(p.L, { stride: p.stride || 0, run: false, phase: p.phase }, p._gait);
            if (g) { p._gait = g; rig = Object.assign({}, g); for (const q of ['shFlex', 'shAbd', 'armRot', 'elbow']) for (const sd of ['R', 'L']) rig[q + sd] = a.rig[q + sd]; rig.torso = (g.torso || 0) * 0.5 + 6; }
          }
        }
        else if (a.type === 'cheer') { rig = POSE.cheer; y = 0.25 * Math.abs(Math.sin(a.t * 7)); k = smooth(ramp(0.2, 0.3)); if (sp > 2) { y = 0; k *= 0.7; } }
        else if (a.type === 'sad') { rig = POSE.sad; k = smooth(ramp(0.4, 0.4)); }
        else if (a.type === 'celeb') { const c = celebRig(p, a, K); rig = c.rig; y = c.y; k = c.k; bank = c.bank; bankY = c.bankY; }
        else if (a.type === 'warm') { rig = warmRig(a); k = smooth(Math.min(1, a.t / 0.4)); }
        else if (a.type === 'slide') {
          const u = a.t;
          rig = u < 0.7 ? POSE.slide : mixRig(POSE.slide, POSE.stand, smooth((u - 0.7) / 0.5)); k = smooth(Math.min(1, u / 0.12));
        } else if (a.type === 'fall' && FALL) {
          const tf = 0.8, tl = 0.6;
          if (a.t < tf) rig = framesRig(FALL, a.t / tf * (FALL.length - 1) / 30, 30);
          else if (a.t < tf + tl) rig = FALL[FALL.length - 1];
          else rig = framesRig(GETUP, (a.t - tf - tl), 45);
          rig = Object.assign({}, rig); rig.z = (rig.z || 0) * 0.35 + (a.t >= tf + tl ? FALL[FALL.length - 1].z * 0.35 : 0); k = smooth(Math.min(1, a.t / 0.1));
        } else if (a.type === 'dive') {
          const u = a.t, s = p.team.side;
          const fall = smooth(clamp(u / 0.38, 0, 1)), getUp = smooth(clamp((u - 1.3) / 0.5, 0, 1));
          const lean = fall * (1 - getUp);
          rig = mixRig(mixRig(POSE.gkReady, POSE.stretch, smooth(u / 0.12)), POSE.stand, getUp);
          const right = a.dir * Math.cos(p.yaw) > 0;      // (diving to his own right: +z when facing +x)
          bank = (right ? -1 : 1) * 1.45 * lean; bankY = 185;
          const air = a.high * 0.9 * Math.sin(Math.PI * clamp(u / 0.6, 0, 1));
          y = air * (1 - getUp) - (185 - 26) * K * Math.sin(Math.abs(bank)) ;
          k = 1;
        }
        if (!rig) { crowd.draw(p.L, base); continue; }
        const spec = { x, y, z, yaw: p.yaw, rig, bank, bankY };
        if (k < 0.999) { spec.from = base; spec.k = k; }
        crowd.draw(p.L, spec);
      }
      crowd.end(camera, renderer);
    }

    /* ═══ the match: time, halves, goals ═══ */
    function tick(dt) {
      if (G.paused || ST.mode === 'menu' || ST.mode === 'lineup' || ST.mode === 'over') return;
      ST.t += dt;
      walkOff(dt); laterTick();
      const halfLen = G.opts.half * 60;
      if (ST.mode === 'play') {
        if (ST.wait > 0) { ST.wait -= dt; if (ST.wait <= 0 && ST.pending) { const [ty, tm, x, z] = ST.pending; ST.pending = null; setRestart(ty, tm, x, z); } }
        ST.clock += dt;
        if (ST.clock >= halfLen && !ST.restart && (!ball.owner || Math.abs(ball.x) < 30)) { endHalf(); return; }
        if (ST.restart && ST.wait <= 0) updateRestart(dt);
        human(dt);
        for (const t of G.teams) for (const p of t.players) {
          if (t.human && p === t.ctrl && !G.opts.auto && !ST.restart) continue;
          if (ST.restart && p === ST.restart.taker) continue;
          if (p.act && (p.act.type === 'fall' || p.act.type === 'dive' || p.act.type === 'slide')) continue;
          ai(p, dt);
        }
        control(dt); tackles(dt);
        if (ball.owner) G.stats.poss[ball.owner.team.idx] += dt;
      } else if (ST.mode === 'goal') {
        ST.goalT += dt;
        const t = ST.goalTeam;
        for (const q of G.teams) for (const p of q.players) {
          if (p.act && p.act.type === 'celeb') { celebMove(p, dt); continue; }
          if (q === t && p === ST.scorer) { if (!p.act || p.act.type !== 'cheer') p.act = { type: 'cheer', t: 0, dur: 99 }; moveTo(p, p.x + (Math.abs(p.x) > 40 ? -q.side : q.side) * 2, clamp(p.z * 1.02, -PW + 2, PW - 2), ST.goalT < 2 ? 6.5 : 2, dt); }
          else if (q === t && p.role !== 'GK') { const sc = ST.scorer || t.players[t.players.length - 1]; moveTo(p, sc.x - q.side * 1.5, sc.z + (p.i - 5) * 0.7, 6, dt); if (ST.goalT > 1.5 && !p.act) p.act = rand() < 0.1 && ST.goalT < 3 ? celebAct(p, rand() < 0.7 ? 1 : 3, Math.atan2(sc.z - p.z, sc.x - p.x)) : { type: 'cheer', t: 0, dur: 1.2 + rand() }; }
          else { steer(p, 0, 0, dt); if (!p.act && p.role !== 'GK' && rand() < dt * 0.5) p.act = { type: 'sad', t: 0, dur: 2.5 }; }
        }
        if (ST.goalT > (G.watched ? 2.5 : 5.5)) { G.watched = false; hud.offer(false); for (const q of G.teams) for (const p of q.players) p.act = null; ST.mode = 'play'; kickoff(opp(t)); hud.flash('KICK OFF', 1.2); sound.whistle(1); }
      } else if (ST.mode === 'half') {
        ST.halfT += dt; for (const q of G.teams) for (const p of q.players) steer(p, 0, 0, dt);
        if (ST.halfT > 3.5) {
          ST.half = 2; ST.clock = 0; for (const t of G.teams) t.side *= -1;
          ST.mode = 'play'; kickoff(G.teams[ST.firstKick === 0 ? 1 : 0]); hud.flash('SECOND HALF', 1.6); sound.whistle(1); hud.overlay(null);
        }
      }
      updateActs(dt);
      integrate(dt);
      updateBall(dt);
      checkBall();
      nets.update(dt);
      record(dt);
      /* the crowd */
      const gxN = ball.x >= 0 ? PL : -PL, dG = hyp(ball.x - gxN, ball.z * 0.8);
      const ex = clamp(1 - dG / 40, 0, 1);
      G.excite += (ex - G.excite) * (1 - Math.exp(-dt * 3));
      G.boost = Math.max(0, G.boost - dt * 0.16);
      fans.uni.uT.value = ST.t; fans.uni.uEx.value = G.excite; fans.uni.uGoalX.value = gxN; fans.uni.uBoost.value = G.boost;
      sound.crowd(0.15 + G.excite * 0.55 + G.boost * 0.5);
      sound.chants(dt); fans.uni.uBeat0.value.fromArray(sound.beatInfo(0)); fans.uni.uBeat1.value.fromArray(sound.beatInfo(1)); signsTick(dt);
    }
    function endHalf() {
      sound.whistle(2);
      if (ST.half === 1) { ST.mode = 'half'; ST.halfT = 0; hud.overlay('HALF TIME', true); ball.owner = null; endRestart(); }
      else { ST.mode = 'over'; hud.overlay('FULL TIME', true); ball.owner = null; endRestart(); }
    }
    const _kick0 = kickoff;
    kickoff = function (kt) { if (ST.half === 1 && ST.clock === 0) ST.firstKick = kt.idx; _kick0(kt); };

    /* ═══ replays: the last 8 s always kept (30 frames a second); a goal keeps them, and 3 s more ═══ */
    const REC = { buf: [], n: 0, MAX: 240 };
    const allPlayers = () => (G.teams[0].squad || G.teams[0].players).concat(G.teams[1].squad || G.teams[1].players);
    function snap() {
      const b = ball, q = b.rot;
      return { b: [b.x, b.y, b.z, q.x, q.y, q.z, q.w], own: b.owner ? allPlayers().indexOf(b.owner) : -1, held: b.held,
        P: allPlayers().map(p => [p.x, p.z, p.yaw, p.phase, p.stride || 0, Math.hypot(p.vx, p.vz), p.act ? Object.assign({}, p.act, { fn: null }) : null]),
        score: [G.teams[0].score, G.teams[1].score], side: G.teams[0].side };
    }
    function record(dt) {
      if (++REC.n % 2) return;
      const f = snap();
      REC.buf.push(f); if (REC.buf.length > REC.MAX) REC.buf.shift();
      if (G.clip && G.clip.after < 90) { G.clip.frames.push(f); G.clip.after++; }
    }
    function recordFrame(f) {          // two players, the friend's side: what arrives is kept the same way (20 a second)
      REC.buf.push(f); if (REC.buf.length > REC.MAX) REC.buf.shift();
      if (G.clip && G.clip.after < 60) { G.clip.frames.push(f); G.clip.after++; }
    }
    function apply(f, g, u) {          // a frame (between f and g, u of the way)
      const L = (a, b) => a + (b - a) * u;
      const b = ball;
      b.x = L(f.b[0], g.b[0]); b.y = L(f.b[1], g.b[1]); b.z = L(f.b[2], g.b[2]);
      b.rot.set(f.b[3], f.b[4], f.b[5], f.b[6]).slerp(new THREE.Quaternion(g.b[3], g.b[4], g.b[5], g.b[6]), u);
      const all = allPlayers();
      b.owner = f.own >= 0 ? all[f.own] : null; b.held = f.held;
      all.forEach((p, i) => {
        const a = f.P[i], c = g.P[i];
        p.x = L(a[0], c[0]); p.z = L(a[1], c[1]); p.yaw = a[2] + angWrap(c[2] - a[2]) * u;
        p.phase = Math.abs(c[3] - a[3]) < 3 ? L(a[3], c[3]) : a[3]; p.stride = L(a[4], c[4]);
        const sp = L(a[5], c[5]); p.vx = Math.cos(p.yaw) * sp; p.vz = Math.sin(p.yaw) * sp;
        p.act = a[6] ? Object.assign({}, a[6], { t: a[6].t + u / (G.net && G.net.role === 'guest' ? 20 : 30) }) : null;
      });
      for (const t of G.teams) t.side = f.side * (t.idx === 0 ? 1 : -1);
    }
    const RP = { el: null };
    function startReplay(clip) {
      if (!clip || G.replay) return;
      if (G.paused) pause(false);
      G.watched = true;
      const live = snap(), liveCtrl = G.teams.map(t => t.ctrl), liveB = { vx: ball.vx, vy: ball.vy, vz: ball.vz };
      const liveV = allPlayers().map(p => [p.vx, p.vz, p.act]);
      G.replay = { clip, t: 0, speed: 1, playing: true, live, liveCtrl, liveB, liveV, cam: 'free', follow: true,
        fc: { th: 0, ph: 0.32, r: 16, tx: 0, ty: 0.8, tz: 0 } };
      const f = clip.frames[Math.min(clip.at, clip.frames.length - 1)];
      const s = clip.side, R = G.replay.fc;
      R.th = Math.atan2(9, -s * 9); R.tx = f.b[0]; R.tz = f.b[2];
      G.replay.t = Math.max(0, clip.at - (clip.fps || 30) * 6);
      hud.replayUI(true, clip.label); hud.offer(false);
      root.classList.add('sg-replaying');
    }
    function stopReplay() {
      const R = G.replay; if (!R) return;
      apply(R.live, R.live, 0);
      allPlayers().forEach((p, i) => { p.vx = R.liveV[i][0]; p.vz = R.liveV[i][1]; p.act = R.liveV[i][2]; });
      Object.assign(ball, R.liveB);
      G.teams.forEach((t, i) => t.ctrl = R.liveCtrl[i]);
      G.replay = null; hud.replayUI(false); root.classList.remove('sg-replaying');
      if (ST.mode === 'goal') hud.offer(true);
      updateCam(0, true);
    }
    function replayFrame(dt) {
      const R = G.replay, fr = R.clip.frames, n = fr.length - 1;
      if (R.playing) { R.t += dt * (R.clip.fps || 30) * R.speed; if (R.t >= n) { R.t = n; R.playing = false; hud.replayPlaying(false); } }
      const i = Math.floor(R.t), u = R.t - i, f = fr[i], g = fr[Math.min(n, i + 1)];
      apply(f, g, u);
      nets.update(R.playing ? dt * R.speed : 0);
      fans.uni.uT.value += dt * R.speed; fans.uni.uBoost.value = i >= R.clip.at ? 1 : Math.max(0, fans.uni.uBoost.value - dt * 0.2);
      const gxN = ball.x >= 0 ? PL : -PL; fans.uni.uEx.value = clamp(1 - hyp(ball.x - gxN, ball.z * 0.8) / 40, 0, 1); fans.uni.uGoalX.value = gxN;
      hud.replayPos(R.t / n);
      /* the camera */
      const c = R.fc;
      if (R.cam === 'tv') updateCam(dt);
      else if (R.cam === 'goal') {
        const s = R.clip.side, gx = s * PL;
        camera.fov = 40; camera.aspect = (stage.clientWidth || 800) / (stage.clientHeight || 450); camera.updateProjectionMatrix();
        camera.position.set(gx + s * 5.2, 3.4, clamp(ball.z * 0.3, -6, 6)); camera.lookAt(lerp(ball.x, gx, 0.15), 0.8, ball.z * 0.8);
      } else {
        if (R.follow) { const k = 1 - Math.exp(-dt * 4); c.tx += (ball.x - c.tx) * k; c.ty += (Math.max(0.6, ball.y) - c.ty) * k; c.tz += (ball.z - c.tz) * k; }
        camera.fov = 45; camera.aspect = (stage.clientWidth || 800) / (stage.clientHeight || 450); camera.updateProjectionMatrix();
        const cp = Math.cos(c.ph);
        camera.position.set(c.tx + c.r * cp * Math.cos(c.th), Math.max(0.3, c.ty + c.r * Math.sin(c.ph)), c.tz + c.r * cp * Math.sin(c.th));
        camera.lookAt(c.tx, c.ty, c.tz);
      }
    }
    /* the free camera: drag to turn, wheel / pinch to zoom, Shift+drag / two fingers to move */
    {
      const ptrs = new Map(); let pinch = 0;
      const toFree = () => { const R = G.replay; if (R.cam !== 'free') { R.cam = 'free'; const c = R.fc, dx = camera.position.x - ball.x, dz = camera.position.z - ball.z, dy = camera.position.y - ball.y; c.tx = ball.x; c.ty = Math.max(0.6, ball.y); c.tz = ball.z; c.r = clamp(hyp(dx, dy, dz), 3, 60); c.th = Math.atan2(dz, dx); c.ph = clamp(Math.asin(clamp(dy / c.r, -1, 1)), 0.03, 1.45); hud.replayCam('free'); } };
      const pan = (dx, dy) => { const c = G.replay.fc, k = c.r * 0.0016; G.replay.follow = false; hud.replayFollow(false);
        c.tx += (-Math.sin(c.th) * dx - Math.cos(c.th) * dy * 1) * k * -1; c.tz += (Math.cos(c.th) * dx - Math.sin(c.th) * dy) * k * -1; };
      stage.addEventListener('pointerdown', e => { if (!G.replay) return; stage.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; toFree(); e.preventDefault(); });
      stage.addEventListener('pointermove', e => {
        if (!G.replay || !ptrs.has(e.pointerId)) return;
        const [x0, y0] = ptrs.get(e.pointerId), dx = e.clientX - x0, dy = e.clientY - y0; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
        const c = G.replay.fc;
        if (ptrs.size >= 2) {
          const [a, b] = [...ptrs.values()], d = hyp(a[0] - b[0], a[1] - b[1]);
          if (pinch) c.r = clamp(c.r * pinch / d, 2.5, 70); pinch = d; pan(dx / 2, dy / 2); return;
        }
        if (e.shiftKey || e.buttons === 2 || e.buttons === 4) { pan(dx, dy); return; }
        c.th += dx * 0.008; c.ph = clamp(c.ph + dy * 0.006, 0.03, 1.45);
      });
      const up = e => { ptrs.delete(e.pointerId); pinch = 0; };
      stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
      stage.addEventListener('contextmenu', e => { if (G.replay) e.preventDefault(); });
      stage.addEventListener('wheel', e => { if (!G.replay) return; toFree(); G.replay.fc.r = clamp(G.replay.fc.r * Math.exp(e.deltaY * 0.0012), 2.5, 70); e.preventDefault(); }, { passive: false });
      stage.style.touchAction = 'none';
      G._toFree = toFree;
    }

    /* ═══ two players, through ICwhatUC (icwhatuc.js: the lesson library's way of working together on a page) ═══
       The one who kicks off runs the match (the host) and sends what everyone is doing 20 times a second; the friend's
       device draws that (a tenth of a second behind, smoothly in between) and sends back its buttons and stick.
       Messages: soccer-start (the teams, once) · soccer-state · soccer-in (the friend's buttons) · soccer-pause ·
       soccer-again · soccer-quit · soccer-menu */
    const net = {
      lib: null, friend: null,
      load() {
        if (global.ICwhatUC) { net.hook(global.ICwhatUC); return Promise.resolve(global.ICwhatUC); }
        if (net.lib) return net.lib;
        return (net.lib = new Promise((ok, bad) => {
          const sc = document.createElement('script');
          sc.src = (SCRIPT_SRC ? SCRIPT_SRC.replace(/[?#].*$/, '').replace(/[^/]*$/, '') : '') + 'icwhatuc.js';
          sc.onload = () => global.ICwhatUC ? ok(global.ICwhatUC) : bad(new Error('no ICwhatUC'));
          sc.onerror = () => { net.lib = null; bad(new Error('icwhatuc.js did not load')); };
          document.head.appendChild(sc);
        })).then(I => { net.hook(I); return I; });
      },
      hooked: false,
      hook(I) {
        if (net.hooked) return; net.hooked = true;
        const on = (t, fn) => I.on(t, (d, from) => { try { fn(d || {}, from || {}); } catch (e) { console.warn('soccer: a message was not understood', e); } });
        on('soccer-start', (d, from) => guestStart(d, from));
        on('soccer-state', (d, from) => guestState(d, from));
        on('soccer-in', (d, from) => { if (G.net && G.net.role === 'host' && from.id === G.net.peer) { const b = +d.b || 0; G.net.inB = {}; NETBTN.forEach((k, i) => G.net.inB[k] = !!(b & (1 << i))); G.net.inDir = [clamp(+d.x || 0, -1, 1), clamp(+d.z || 0, -1, 1)]; G.net.heard = performance.now(); } });
        on('soccer-pause', (d, from) => { if (G.net && G.net.role === 'host' && from.id === G.net.peer && /play|goal|half/.test(ST.mode)) pause(!G.paused); });
        on('soccer-again', (d, from) => { if (G.net && G.net.role === 'host' && from.id === G.net.peer && ST.mode === 'over') { hud.overlay(null); startMatch(Object.assign({}, G.opts)); } });
        on('soccer-quit', (d, from) => { if (G.net && from.id === G.net.peer) friendGone(); });
        on('soccer-menu', (d, from) => { if (G.net && G.net.role === 'guest' && from.id === G.net.peer) { toMenu(); hud.flash(`${from.name || 'Your friend'} went back to the menu`, 2.5); } });
        I.on('leave', pr => { if (G.net && pr && pr.id === G.net.peer) friendGone(); netMenu(); });
        I.on('join', () => netMenu());
        setInterval(netMenu, 1000); netMenu();
      },
      peers() { try { return global.ICwhatUC ? global.ICwhatUC.peers().filter(p => p.here) : []; } catch (e) { return []; } },
      send(t, d) { try { if (global.ICwhatUC) global.ICwhatUC.send(t, d); } catch (e) { /* the link is going */ } }
    };
    const NETBTN = ['pass', 'shoot', 'lob', 'through', 'sprint', 'switch'];
    const POSE_NAME = new Map(Object.entries(POSE).map(([k, v]) => [v, k]));
    const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
    const ACTF = ['dir', 'high', 'jump', 'yaw', 'reach', 'z0', 'x0', 'kind', 'ph'];
    function encAct(a) {
      if (!a) return 0;
      const o = { y: a.type, t: r3(a.t), d: a.dur };
      if (a.keys) o.k = a.keys.map(([t, P]) => [t, POSE_NAME.get(P) || 'stand']);
      if (a.rig) o.r = POSE_NAME.get(a.rig) || 'stand';
      for (const f of ACTF) if (a[f] != null) o[f] = r3(a[f]);
      if (a.throw) o.th = 1;
      return o;
    }
    function decAct(o) {
      if (!o || typeof o !== 'object') return null;
      const a = { type: String(o.y), t: +o.t || 0, dur: +o.d || 1 };
      if (Array.isArray(o.k)) a.keys = o.k.map(([t, n]) => [+t, POSE[n] || POSE.stand]);
      if (o.r) a.rig = POSE[o.r] || POSE.stand;
      for (const f of ACTF) if (o[f] != null) a[f] = +o[f];
      if (o.th) a.throw = true;
      return a;
    }
    const encSnap = f => ({ b: f.b.map(r3), o: f.own, h: f.held ? 1 : 0, P: f.P.map(q => [r2(q[0]), r2(q[1]), r3(q[2]), r3(q[3]), r2(q[4]), r2(q[5]), encAct(q[6])]), s: f.score, sd: f.side });
    function decSnap(e) {
      const n = Math.hypot(e.b[3], e.b[4], e.b[5], e.b[6]) || 1;
      return { b: [e.b[0], e.b[1], e.b[2], e.b[3] / n, e.b[4] / n, e.b[5] / n, e.b[6] / n], own: +e.o, held: !!e.h,
        P: e.P.map(q => [+q[0], +q[1], +q[2], +q[3], +q[4], +q[5], decAct(q[6])]), score: e.s, side: e.sd };
    }
    /* the host: things the friend should see or hear happen too */
    const netEv = ev => { if (G.net && G.net.role === 'host') (G.net.ev = G.net.ev || []).push(ev); };
    function roster() {
      return G.teams.map(t => ({ nat: t.nat.name, shirt: t.shirt, gkShirt: t.gkShirt, players: t.players.map(p => ({ name: p.name, num: p.num, role: p.role, hx: p.hx, hz: p.hz, L: p.L })) }));
    }
    function startMatch(o, ready) {
      if (ready) begin(); else start(o);
      if (o.friend && G.net) {
        G.net.role = 'host'; G.net.ev = []; G.net.inB = {}; G.net.inDir = [0, 0];
        net.send('soccer-start', { teams: roster(), opts: { half: G.opts.half, diff: G.opts.diff }, fans: G.fanCols, side: G.teams[0].side });
        hud.score();
      }
    }
    function netSend(dt) {
      const N = G.net; if (!N) return;
      N.acc = (N.acc || 0) + dt;
      if (N.role === 'host') {
        if (N.acc < 0.05) return; N.acc = 0;
        const all = allPlayers();
        net.send('soccer-state', { f: encSnap(snap()), t: r3(ST.t), m: ST.mode, c: r2(ST.clock), hf: ST.half, pz: G.paused ? 1 : 0,
          cs: G.teams.map(t => t.ctrl ? all.indexOf(t.ctrl) : -1), pw: [G.teams[1].pad.charging ? 1 : 0, r2(G.teams[1].pad.power)],
          st: [G.stats.shots[0], G.stats.shots[1], Math.round(G.stats.poss[0]), Math.round(G.stats.poss[1])].concat(G.stats.fouls, G.stats.offsides, G.stats.yellow, G.stats.red), ev: N.ev || [] });
        N.ev = [];
        if (N.heard && performance.now() - N.heard > 8000 && !N.warned) { N.warned = true; hud.flash('No signal from your friend…', 2.5); }
      } else {
        if (N.acc < 0.04) return; N.acc = 0;
        const B = readButtons(), d = inputDir(); let b = 0;
        NETBTN.forEach((k, i) => { if (B[k]) b |= 1 << i; });
        net.send('soccer-in', { b, x: r2(d[0]), z: r2(d[1]) });
        G.local.pad.charging = N.pw && N.pw[0] ? 'x' : null; G.local.pad.power = N.pw ? N.pw[1] : 0;
      }
    }
    /* the friend's device: the teams arrive once, then the match as it goes */
    function guestStart(d, from) {
      if (!Array.isArray(d.teams) || d.teams.length !== 2) return;
      if (G.replay) stopReplay();
      if (G.paused) pause(false);
      menu.hidden = true; hud.overlay(null);
      G.opts.half = clamp(+d.opts.half || 10, 5, 45); G.opts.diff = +d.opts.diff || 1; G.opts.auto = false; G.opts.friend = true;
      G.teams = d.teams.map((td, k) => {
        const nat = NAT.byName(td.nat) || NAT.list[0], t = makeTeam(nat, k, true, td.shirt);
        t.gkShirt = td.gkShirt;
        t.players.forEach((p, i) => { const q = td.players[i] || {}; p.name = String(q.name || p.name).slice(0, 30); p.num = +q.num || p.num; if (q.L && typeof q.L === 'object') p.L = q.L; });
        return t;
      });
      G.local = G.teams[1];
      G.net = { role: 'guest', peer: from.id, name: from.name || 'Your friend', buf: [], off: null, heard: performance.now() };
      if (Array.isArray(d.fans)) { G.fanCols = d.fans; buildFans(d.fans, G.teams[0].nat.tones.concat(G.teams[0].nat.tones, G.teams[1].nat.tones)); }
      G.stats = { shots: [0, 0], poss: [0, 0], fouls: [0, 0], passes: [0, 0], goals: [], offsides: [0, 0], yellow: [0, 0], red: [0, 0] };
      REC.buf = []; G.replays = []; G.clip = null;
      ST.mode = 'play'; ST.half = 1; ST.clock = 0; sound.prepare();
      hud.show(true); hud.score(); netMenu();
      hud.flash(`${G.net.name} kicked off · you are ${G.teams[1].nat.name} ${G.teams[1].nat.flag}`, 3);
      updateCam(0, true);
    }
    function guestState(d, from) {
      const N = G.net; if (!N || N.role !== 'guest' || from.id !== N.peer || !d.f) return;
      let f; try { f = decSnap(d.f); } catch (e) { return; }
      if (f.P.length !== 22) return;
      N.heard = performance.now();
      const now = performance.now() / 1000, off = d.t - now;
      N.off = N.off == null || Math.abs(off - N.off) > 1 ? off : N.off + (off - N.off) * 0.05;
      N.buf.push({ t: +d.t, f }); if (N.buf.length > 30) N.buf.shift();
      recordFrame(f);
      const was = ST.mode, sc0 = G.teams.map(t => t.score);
      ST.mode = d.m; ST.clock = +d.c || 0; ST.half = +d.hf || 1; N.cs = d.cs; N.pw = d.pw;
      if (Array.isArray(d.st)) { const S = G.stats, r0 = S.red.join(); S.shots = [d.st[0], d.st[1]]; S.poss = [d.st[2], d.st[3]];
        if (d.st.length >= 12) { S.fouls = [+d.st[4], +d.st[5]]; S.offsides = [+d.st[6], +d.st[7]]; S.yellow = [+d.st[8], +d.st[9]]; S.red = [+d.st[10], +d.st[11]]; }
        if (S.red.join() !== r0) hud.score(); }
      G.teams.forEach((t, i) => t.score = f.score[i]);
      if (f.score[0] !== sc0[0] || f.score[1] !== sc0[1]) {
        hud.score();
        if (ST.mode === 'goal') {          // a goal: the replay is kept here too
          const k = f.score[0] !== sc0[0] ? 0 : 1, t = G.teams[k], own = f.own >= 0 ? allPlayers()[f.own] : null;
          const mins = Math.min(45, Math.floor(ST.clock / (G.opts.half * 60) * 45)) + (ST.half === 2 ? 45 : 0) + 1;
          G.clip = { frames: REC.buf.slice(), at: REC.buf.length, after: 0, team: k, side: k === 0 ? f.side : -f.side, fps: 20, label: `${mins}' ${code(t.nat)} ${f.score[0]}–${f.score[1]}` };
          G.replays.push(G.clip); hud.offer(true); G.boost = 1;
          if (Math.random() < 0.35) groupsGo(k, 1.0); else if (Math.random() < 0.85) mosaicSeq([{ at: 1.2, dur: 3.4, kind: 'flag', team: k }, { at: 0, dur: 3.2, kind: 'goal!', team: k }, { at: 0, dur: 3.0, kind: code(t.nat), team: k }]);
        }
      }
      if (was === 'goal' && ST.mode !== 'goal') hud.offer(false);
      if (!!d.pz !== G.paused) { G.paused = !!d.pz; root.classList.toggle('sg-paused', G.paused); hud.pauseMenu(G.paused); }
      for (const ev of d.ev || []) {
        if (ev[0] === 'f') hud.flash(String(ev[1]).slice(0, 80), +ev[2] || 1.5, !!ev[3]);
        else if (ev[0] === 'o') { if (ev[1]) hud.overlay(String(ev[1]).slice(0, 30), !!ev[2]); else hud.overlay(null); }
        else if (ev[0] === 's' && sound[ev[1]] && NETSOUND.includes(ev[1])) { if (ev[1] === 'react') { if (['goal', 'penalty', 'build', 'ooh', 'groan', 'clapping', 'jeer'].includes(ev[2])) sound.react(ev[2], +ev[3] ? 1 : 0, clamp(+ev[4] || 1, 0, 1.5)); } else sound[ev[1]](ev[2]); }
      }
    }
    const NETSOUND = ['whistle', 'kick', 'bounce', 'post', 'catch', 'react'];
    function netFrame(dt) {
      const N = G.net, B = N.buf;
      if (B.length && N.off != null) {
        const tt = performance.now() / 1000 + N.off - 0.11;
        let i = B.length - 1; while (i > 0 && B[i - 1].t > tt) i--;
        const a = B[Math.max(0, i - 1)], b = B[i], u = b.t > a.t ? clamp((tt - a.t) / (b.t - a.t), 0, 1) : 1;
        apply(a.f, b.f, u); N.t = tt;
        const all = allPlayers();
        if (N.cs) G.teams.forEach((t, k) => t.ctrl = N.cs[k] >= 0 ? all[N.cs[k]] : null);
      }
      if (performance.now() - N.heard > 6000 && !N.lost) { N.lost = true; hud.flash('Connection lost… waiting for your friend', 3); }
      else if (performance.now() - N.heard < 1000) N.lost = false;
      nets.update(dt);
      updateCam(dt);
      const gxN = ball.x >= 0 ? PL : -PL, ex = clamp(1 - hyp(ball.x - gxN, ball.z * 0.8) / 40, 0, 1);
      G.excite += (ex - G.excite) * (1 - Math.exp(-dt * 3)); G.boost = Math.max(0, G.boost - dt * 0.16);
      fans.uni.uT.value += dt; fans.uni.uEx.value = G.excite; fans.uni.uGoalX.value = gxN; fans.uni.uBoost.value = G.boost;
      sound.crowd(0.15 + G.excite * 0.55 + G.boost * 0.5);
      sound.chants(dt); fans.uni.uBeat0.value.fromArray(sound.beatInfo(0)); fans.uni.uBeat1.value.fromArray(sound.beatInfo(1)); signsTick(dt);
    }
    function friendGone() {
      const N = G.net; if (!N) return;
      G.net = null;
      if (N.role === 'host') {
        const t = G.teams[1]; t.human = false; t.src = null; G.opts.friend = false;
        if (/play|goal|half/.test(ST.mode)) hud.flash('Your friend left · the computer plays for them now', 3);
      } else {
        if (G.replay) stopReplay();
        toMenu(); hud.flash('Your friend left the match', 3);
      }
      netMenu();
    }
    function toMenu() {
      if (G.replay) stopReplay();
      hud.overlay(null); pause(false); ST.mode = 'menu'; hud.show(false); hud.offer(false); menu.hidden = false; netMenu(); hud.resumeBtn();
      if (!G.suspended && G.teams.length === 2 && !G.net) warm.start();
    }
    /* back to the match left for the menu: as it was, paused, so the player can get ready */
    function resumeMatch() {
      const S = G.suspended; if (!S) return;
      G.suspended = null; hud.resumeBtn();
      menu.hidden = true; ST.mode = S.mode; hud.show(true); hud.score(); updateCam(0, true);
      if (S.mode === 'goal' && G.clip) hud.offer(true);
      pause(true);
    }
    /* ═══ celebrating a goal (a knee slide, a dive roll, cartwheels) and the warm-up before the kick-off ═══ */
    const POSE2 = {
      kneeDrop: R({ y: 140, torso: -4, hipFlexR: 32, hipFlexL: 32, kneeR: 72, kneeL: 72, ankleR: 10, ankleL: 10, shFlexR: 70, shFlexL: 70, shAbdR: 50, shAbdL: 50, elbowR: 30, elbowL: 30 }),
      knee: R({ y: 102, torso: -24, neck: -24, head: -8, shFlexR: 128, shFlexL: 128, shAbdR: 62, shAbdL: 62, elbowR: 12, elbowL: 12, hipFlexR: -6, hipFlexL: -6, hipAbdR: 8, hipAbdL: 8, kneeR: 98, kneeL: 98, ankleR: 48, ankleL: 48 }),
      cart: R({ y: 160, shFlexR: 0, shFlexL: 0, shAbdR: 160, shAbdL: 160, armRotR: 0, armRotL: 0, elbowR: 4, elbowL: 4, hipAbdR: 34, hipAbdL: 34, hipFlexR: 0, hipFlexL: 0, kneeR: 4, kneeL: 4, ankleR: 0, ankleL: 0 }),
      armX: R({ shFlexR: 92, shAbdR: -42, armRotR: 0, elbowR: 4, shFlexL: 88, shAbdL: -6, elbowL: 118 }),        // the right arm across the chest, held by the left
      quad: R({ hipFlexR: -14, kneeR: 150, ankleR: 45, shFlexR: -38, shAbdR: 14, elbowR: 22, shAbdL: 72, elbowL: 10 }),       // the right foot held behind
      tricep: R({ neck: 10, shFlexR: 176, shAbdR: 12, elbowR: 150, shFlexL: 168, shAbdL: 22, elbowL: 118 }),                 // the right hand behind the head
      ham: R({ torso: 72, neck: -26, shFlexR: 78, shFlexL: 78, shAbdR: 6, shAbdL: 6, elbowR: 5, elbowL: 5, kneeR: 2, kneeL: 2, hipFlexR: 4, hipFlexL: 4 })   // down to the toes
    };
    const mirror = r => { const o = {}; for (const k in r) { const m = /^(.*)([RL])$/.exec(k); o[m ? m[1] + (m[2] === 'R' ? 'L' : 'R') : k] = r[k]; } return o; };
    /* the cartwheel: how high the hips must be so the lowest of feet, hands and head (px, in the body's own plane) stays on the ground */
    const CART_PTS = [[106, -157], [-106, -157], [89, 286], [-89, 286], [0, 222]];
    const cartHip = th => { let lo = 1e9; for (const [u, v] of CART_PTS) lo = Math.min(lo, v * Math.cos(th) - u * Math.sin(th)); return -lo + 6; };
    function celebAct(p, kind, yaw) {
      const sp = speedOf(p), y = yaw != null ? yaw : sp > 1 ? Math.atan2(p.vz, p.vx) : Math.atan2((p.z >= 0 ? 1 : -1) * PW - p.z, 0.0001);
      return { type: 'celeb', kind, t: 0, dur: kind === 1 ? 3.9 : kind === 2 ? 95 / 60 : 1.8, yaw: y, dir: rand() < 0.5 ? -1 : 1 };
    }
    function celebMove(p, dt) {
      const a = p.act, u = a.t, K = HEIGHT / 405 * p.L.size;
      let v = 0, ang = a.yaw;
      if (a.kind === 1) v = u < 0.45 ? 6.5 : 6.5 * Math.max(0, 1 - (u - 0.45) / 1.3);
      else if (a.kind === 2) v = 13.03 * 60 * K;
      else if (a.kind === 3) { v = 2.6; ang = a.yaw + a.dir * Math.PI / 2; }
      p.vx = Math.cos(ang) * v; p.vz = Math.sin(ang) * v; p.yaw = a.yaw;
    }
    function celebRig(p, a, K) {
      const u = a.t, o = { rig: null, y: 0, k: 1, bank: 0, bankY: 0 };
      if (a.kind === 1) {                                 // the knee slide: drop, slide on the knees, arms out, lean back; up again
        if (u < 0.25) return o;
        if (u < 0.45) o.rig = mixRig(POSE2.kneeDrop, POSE2.knee, smooth((u - 0.25) / 0.2));
        else if (u < 3.4) o.rig = POSE2.knee;
        else o.rig = mixRig(POSE2.knee, POSE.cheer, smooth((u - 3.4) / 0.5));
        o.k = smooth(Math.min(1, (u - 0.25) / 0.12));
      } else if (a.kind === 2) {                          // the dive roll (the walker's)
        o.rig = HP.clipPose('diveRoll', Math.min(94.9, u * 60)); o.k = smooth(Math.min(1, u / 0.15));
      } else if (a.kind === 3) {                          // two cartwheels, to the side
        const th = a.dir * Math.min(1, u / 1.8) * 4 * Math.PI;
        o.rig = POSE2.cart; o.bank = -th; o.bankY = POSE2.cart.y; o.y = (cartHip(-a.dir * Math.abs(th)) - POSE2.cart.y) * K;
        o.k = smooth(Math.min(1, u / 0.12));
        if (u > 1.7) o.k = smooth((1.8 - u) / 0.1);
      }
      return o;
    }
    /* the warm-up: 1 arm across, 2 the quad, 3 the triceps, 4 arm circles, 5 high knees, 6 hamstrings, 7 cone dribbling, 8 the keeper */
    function warmRig(a) {
      const t = a.t, k = a.kind;
      if (k >= 1 && k <= 3 || k === 6) {
        const P = [null, POSE2.armX, POSE2.quad, POSE2.tricep, null, null, POSE2.ham][k], c = (t + a.ph) % 4, side = Math.floor((t + a.ph) / 4) % 2;
        const w = smooth(clamp(Math.min(c / 0.7, (4 - c) / 0.7), 0, 1));
        const r = mixRig(POSE.stand, side ? mirror(P) : P, w);
        if (k === 6) r.torso += 6 * Math.sin(t * 5) * w;
        return r;
      }
      if (k === 4) { const f = (t * 400 + a.ph * 90) % 360; return R({ shFlexR: f, shFlexL: (f + 180) % 360, shAbdR: 14, shAbdL: 14, elbowR: 6, elbowL: 6, armRotR: 0, armRotL: 0 }); }
      if (k === 5) {
        const s = Math.sin(t * 10 + a.ph), up = Math.max(0, s), dn = Math.max(0, -s);
        return R({ y: 186 + 8 * Math.abs(s), torso: 6, hipFlexR: 10 + 85 * up, kneeR: 20 + 95 * up, ankleR: 10 + 20 * up, hipFlexL: 10 + 85 * dn, kneeL: 20 + 95 * dn, ankleL: 10 + 20 * dn,
          shFlexR: -35 * s, shFlexL: 35 * s, elbowR: 88, elbowL: 88, shAbdR: 10, shAbdL: 10 });
      }
      if (k === 8) { const r = Object.assign({}, POSE.gkReady); r.y += 6 * Math.abs(Math.sin(t * 4)); return r; }
      return null;
    }
    function menuScene() {                    // behind the menu: the two teams it shows, warming up
      const hn = NAT.byName(($('#sg-home') || {}).value), an = NAT.byName(($('#sg-away') || {}).value);
      const prev = G.teams.length === 2 ? G.teams.map(t => t.nat) : [NAT.byName('Venezuela') || NAT.list[0], NAT.list[1]];
      const home = hn || prev[0]; let away = an || (prev[1] !== home ? prev[1] : NAT.list.find(n => n !== home));
      if (away === home) away = NAT.list.find(n => n !== home);
      let aShirt = away.shirt;
      if (colDist(home.shirt, aShirt) < 140) aShirt = colDist(home.shirt, away.alt) >= 140 ? away.alt : (colDist(home.shirt, '#ffffff') > 140 ? '#ffffff' : '#222222');
      if (warm.on) warm.stop();
      G.teams = [makeTeam(home, 0, false, home.shirt), makeTeam(away, 1, false, aShirt)];
      const gkc = ['#2e7d32', '#ff9800', '#9c27b0', '#00bcd4', '#212121', '#fdd835'].filter(c => colDist(c, home.shirt) > 120 && colDist(c, aShirt) > 120);
      G.teams.forEach((t, k) => { t.gkShirt = gkc[k % gkc.length] || '#9c27b0'; t.gk.L.shirt = lin(t.gkShirt); });
      G.fanCols = [home.shirt, home.shirt, home.shirt, aShirt, aShirt, home.shorts];
      buildFans(G.fanCols, home.tones.concat(home.tones, away.tones));
      ST.restart = null; G.firstKick = 0;
      warm.start();
    }
    const warm = {
      on: false, t: 0, extra: [], cones: null,
      start() {
        const W = this; if (G.teams.length !== 2) return; W.on = true; W.t = 0; ST.restart = null;
        if (!W.cones) { W.cones = new THREE.Group(); const cg = new THREE.ConeGeometry(0.14, 0.32, 10).translate(0, 0.16, 0), cm = new THREE.MeshLambertMaterial({ color: '#ff7a1a' });
          for (let i = 0; i < 20; i++) W.cones.add(new THREE.Mesh(cg, cm)); scene.add(W.cones);
          for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(ballMesh.geometry, ballMesh.material); scene.add(b); W.extra.push(b); } }
        W.cones.visible = true; W.extra.forEach(b => b.visible = true);
        ball.owner = null; ball.x = 0; ball.z = 0; ball.y = BR; ball.vx = ball.vy = ball.vz = 0;
        let ci = 0, bi = 0;
        for (const tm of G.teams) {
          const s = tm.side, out = tm.players.filter(q => q.role !== 'GK');
          out.forEach((p, j) => {
            p.vx = p.vz = 0; p.order = null;
            if (j < 2) {                                   // two of them dribble round a line of cones
              const zc = (j ? 1 : -1) * 16, x0 = -s * 8;
              for (let c = 0; c < 5; c++) { const m = W.cones.children[ci++]; m.position.set(x0 - s * c * 2.5, 0, zc); m.visible = true; }
              p.warm = { kind: 7, x0, zc, s, ball: W.extra[bi++], ph: rand() * 10 };
              p.x = x0; p.z = zc; p.act = null;
            } else {
              const kinds = [1, 2, 3, 4, 5, 6, 5, 1, 2];
              p.x = -s * (10 + ((j - 2) % 3) * 7 + rand() * 2); p.z = (Math.floor((j - 2) / 3) - 1) * 9 + (rand() - 0.5) * 2;
              p.yaw = s > 0 ? 0 : Math.PI; p.yaw += (rand() - 0.5) * 0.6;
              p.warm = null; p.act = { type: 'warm', kind: kinds[(j + tm.idx * 3) % kinds.length], t: 0, dur: 99, ph: rand() * 4 };
            }
          });
          const g = tm.gk; g.x = ownGoalX(tm) + s * 6; g.z = 0; g.yaw = s > 0 ? 0 : Math.PI; g.warm = null; g.act = { type: 'warm', kind: 8, t: 0, dur: 99, ph: 0 };
        }
        while (ci < 20) W.cones.children[ci++].visible = false;
        updateCam(0, true);
      },
      tick(dt) {
        const W = this; W.t += dt;
        for (const tm of G.teams) for (const p of tm.players) {
          const w = p.warm; if (!w) { steer(p, 0, 0, dt, p.yaw); continue; }
          /* the cone dribble: up and back along the line, weaving between them */
          const sp = 2.4, L = 10, q = (W.t * sp + w.ph) % (2 * L), d = q < L ? q : 2 * L - q, dir = q < L ? 1 : -1;
          const nx = w.x0 - w.s * d, nz = w.zc + 0.75 * Math.sin(d * Math.PI / 2.5);
          p.vx = (nx - p.x) / Math.max(dt, 1e-3); p.vz = (nz - p.z) / Math.max(dt, 1e-3);
          if (hyp(p.vx, p.vz) > 9) { p.x = nx; p.z = nz; p.vx = p.vz = 0; }
          const a = Math.atan2(nz - p.z, nx - p.x); if (hyp(nx - p.x, nz - p.z) > 1e-4) p.yaw = turnTo(p.yaw, a, dt * 10);
          w.ball.position.set(p.x + Math.cos(p.yaw) * 0.42, BR, p.z + Math.sin(p.yaw) * 0.42);
        }
      },
      stop() {
        const W = this; if (!W.on) return;
        W.on = false;
        if (W.cones) W.cones.visible = false; W.extra.forEach(b => b.visible = false);
        for (const p of allPlayers()) { if (p.act && p.act.type === 'warm') p.act = null; p.warm = null; }
      }
    };
    /* ═══ the tournament: eight countries, knockout (quarter-finals, semi-finals, final). One match a round is played
       (yours, or the one with the team you follow; once they are out, the first of the round) and the rest are played
       out at once: goals drawn at random, and a draw goes to penalties ═══ */
    const tour = {
      el: null,
      RN: ['Quarter-finals', 'Semi-finals', 'Final'],
      begin(nats, o) {
        const n = nats.slice(); for (let i = n.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [n[i], n[j]] = [n[j], n[i]]; }    // the draw
        const fav = nats[0];
        G.tour = { o, fav, r: 0, rounds: [[0, 2, 4, 6].map(i => ({ a: n[i], b: n[i + 1], s: null, pens: null, w: null }))], champ: null };
        menu.hidden = true; netMenu(); this.show();
      },
      featured() {
        const T = G.tour, R = T.rounds[T.r];
        return R.find(m => !m.w && (m.a === T.fav || m.b === T.fav)) || R.find(m => !m.w);
      },
      poisson(l) { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= rand(); } while (p > L); return k - 1; },
      shootout() {                       // five each, then one each until one misses
        const ka = [], kb = []; let a = 0, b = 0;
        for (let i = 0; i < 5; i++) {
          const x = rand() < 0.76, y = rand() < 0.76; ka.push(x); a += x;
          if (a > b + (5 - i) || b > a + (4 - i)) break;       // (it can no longer be caught)
          kb.push(y); b += y;
          if (a > b + (4 - i) || b > a + (4 - i)) break;
        }
        while (a === b) { const x = rand() < 0.72, y = rand() < 0.72; ka.push(x); kb.push(y); a += x; b += y; }
        return { a, b, ka, kb };
      },
      decide(m) { if (m.s[0] === m.s[1]) { m.pens = this.shootout(); m.w = m.pens.a > m.pens.b ? m.a : m.b; } else m.w = m.s[0] > m.s[1] ? m.a : m.b; },
      play() {
        const T = G.tour, m = this.featured(); if (!m) return;
        const favIn = m.a === T.fav || m.b === T.fav, home = favIn ? T.fav : m.a, away = home === m.a ? m.b : m.a;
        T.cur = m;
        const o = { home, away, half: T.o.half, diff: T.o.diff, auto: T.o.watch || !favIn, friend: false, coach: T.o.coach && favIn && !T.o.watch };
        this.hide();
        start(Object.assign({}, o, { lineup: true })); delete G.opts.lineup;
        lineup.show(o);
      },
      finish() {                         // the played match is over: its result, then the rest of the round
        const T = G.tour, m = T.cur; if (!m) return this.show();
        const [h, w] = G.teams, sh = h.nat === m.a ? [h.score, w.score] : [w.score, h.score];
        m.s = sh; this.decide(m); T.cur = null;
        for (const x of T.rounds[T.r]) if (!x.w) { x.s = [this.poisson(1.3), this.poisson(1.3)]; this.decide(x); }
        T.last = m;
        if (T.r === 2) T.champ = T.rounds[2][0].w;
        else { const R = T.rounds[T.r], N = []; for (let i = 0; i < R.length; i += 2) N.push({ a: R[i].w, b: R[i + 1].w, s: null, pens: null, w: null }); T.rounds.push(N); T.r++; }
        ST.mode = 'menu'; hud.show(false); this.show(); warm.start();
      },
      cell(m, r) {
        const T = G.tour, row = (n, g, p, k) => !n ? '<div class="sg-tc-row tbd">—</div>' :
          `<div class="sg-tc-row${m.w === n ? ' win' : ''}${n === T.fav ? ' fav' : ''}"><span>${n.flag} ${code(n)}</span><b>${g == null ? '' : g}${p != null ? ` <small>(${p})</small>` : ''}</b></div>`;
        const P = m.pens;
        return `<div class="sg-tc${T.cur === m || (!m.w && this.featured() === m && T.r === r) ? ' next' : ''}">${row(m.a, m.s && m.s[0], P && P.a)}${row(m.b, m.s && m.s[1], P && P.b)}${P ? `<div class="sg-tc-pens">${P.ka.map(x => x ? '⚽' : '❌').join('')}<br>${P.kb.map(x => x ? '⚽' : '❌').join('')}</div>` : ''}</div>`;
      },
      show() {
        const T = G.tour, el = this.el = $('.sg-bracket'); if (!T) return;
        const cols = [0, 1, 2].map(r => {
          const R = T.rounds[r] || (r === 1 ? [{}, {}] : [{}]);
          return `<div class="sg-tcol"><h4>${this.RN[r]}</h4><div class="sg-tcol-b">${R.map(m => this.cell(m, r)).join('')}</div></div>`;
        }).join('');
        const champ = T.champ ? `<div class="sg-tcol champ"><h4>Champion</h4><div class="sg-tcol-b"><div class="sg-champ">🏆<br><b>${T.champ.flag} ${T.champ.name}</b></div></div></div>` : '';
        const m = T.champ ? null : this.featured(), favIn = m && (m.a === T.fav || m.b === T.fav);
        const L = T.last;
        let note = `The draw is made. ${T.o.watch ? 'You follow' : 'You play'} ${T.fav.flag} ${T.fav.name}.`;
        if (L) { const wn = L.w, ln = wn === L.a ? L.b : L.a, g = wn === L.a ? L.s : [L.s[1], L.s[0]];
          note = L.pens ? `${wn.flag} ${wn.name} beat ${ln.flag} ${ln.name} ${Math.max(L.pens.a, L.pens.b)}–${Math.min(L.pens.a, L.pens.b)} on penalties, after a ${g[0]}–${g[1]} draw.` : `${wn.flag} ${wn.name} beat ${ln.flag} ${ln.name} ${g[0]}–${g[1]}.`;
          if (!T.champ && ln === T.fav) note += T.o.watch ? ` ${T.fav.name} are out: you watch the rest.` : ` ${T.fav.name} are out: you watch the rest.`; }
        if (T.champ) note = note + ' ' + (T.champ === T.fav ? `${T.fav.flag} ${T.fav.name} are the champions! 🎉` : `${T.champ.flag} ${T.champ.name} win the tournament.`);
        el.querySelector('.sg-tr-note').textContent = note;
        el.querySelector('.sg-tr').innerHTML = cols + champ;
        const go = el.querySelector('[data-a=tour-play]');
        go.hidden = !m;
        if (m) go.textContent = `${favIn && !T.o.watch ? '▶ Play' : '👀 Watch'} the ${T.r === 2 ? 'final' : this.RN[T.r].toLowerCase().replace(/s$/, '')}: ${m.a.flag} ${code(m.a)} v ${code(m.b)} ${m.b.flag}`;
        el.querySelector('[data-a=tour-menu]').textContent = T.champ ? '🏠 Menu' : '🏠 Leave the tournament';
        el.hidden = false; menu.hidden = true;
        try { (m ? go : el.querySelector('[data-a=tour-menu]')).focus(); } catch (e) {}
      },
      hide() { const el = $('.sg-bracket'); if (el) el.hidden = true; },
      shuffleMenu() {                    // the seven others drawn again
        const list = NAT.list, h = NAT.byName($('#sg-home').value), used = new Set([h]);
        menu.querySelectorAll('.sg-tour select').forEach(sel => { let n; do n = list[Math.floor(Math.random() * list.length)]; while (used.has(n)); used.add(n); sel.value = n.name; });
      }
    };
    /* ═══ the line-up: both teams, their places on the pitch, before the kick-off ═══ */
    const lineup = {
      el: null, o: null,
      show(o) {
        this.o = o;
        const el = this.el = $('.sg-lineup'), POS = { GK: 'Goalkeeper', DF: 'Defender', MF: 'Midfielder', FW: 'Forward' };
        const col = t => {
          const p0 = t.players, rows = p0.map(p => `<li><b class="sg-lu-num" style="background:${p.role === 'GK' ? t.gkShirt : t.shirt};color:${ink(p.role === 'GK' ? t.gkShirt : t.shirt)}">${p.num}</b><span class="sg-lu-pos" title="${POS[p.role]}">${p.role}</span><span class="sg-lu-name">${p.name}</span></li>`).join('');
          const who = t.idx === 0 && !o.auto ? (o.coach ? 'You (coach)' : 'You') : (t.idx === 1 && o.friend ? (G.net && G.net.name) || 'Your friend' : 'The computer');
          return `<div class="sg-lu-team"><h3>${t.nat.flag} ${t.nat.name} <span class="sg-lu-who">${who}</span></h3><p class="sg-lu-form">${t.nat.endo && t.nat.endo !== t.nat.name ? `<span class="sg-lu-endo">${t.nat.endo}</span> · ` : ''}4-4-2 · the fans say: “${t.nat.chant || t.nat.name}!”</p><canvas class="sg-lu-pitch" width="300" height="196"></canvas><ol>${rows}</ol></div>`;
        };
        el.querySelector('.sg-lu-teams').innerHTML = col(G.teams[0]) + col(G.teams[1]);
        el.querySelector('.sg-lu-meta').textContent = `${o.half} minutes each half · ${['Easy', 'Normal', 'Hard'][o.diff]}${o.coach ? ' · Coach controls' : ''}`;
        el.querySelectorAll('.sg-lu-pitch').forEach((cv, k) => this.pitch(cv, G.teams[k]));
        el.hidden = false; menu.hidden = true;
        const ok = el.querySelector('[data-a=lu-ok]'); try { ok.focus(); } catch (e) {}
        const st = el.querySelector('.sg-lu-crowd');
        clearInterval(this.tm);
        const upd = () => { const [d, t, q] = sound.bakeStatus; if (!st) return;
          st.textContent = !t ? '' : q ? `🔊 Warming up the crowd… ${Math.min(d, t)} / ${t}` : '🔊 The crowd is ready';
          st.classList.toggle('done', !q); if (!q || el.hidden) clearInterval(this.tm); };
        upd(); this.tm = setInterval(upd, 250);
      },
      pitch(cv, t) {
        const c = cv.getContext('2d'), W = cv.width, H = cv.height;
        c.fillStyle = '#3f8f3a'; c.fillRect(0, 0, W, H);
        for (let i = 0; i < 8; i++) if (i % 2) { c.fillStyle = '#459a40'; c.fillRect(i * W / 8, 0, W / 8, H); }
        c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1.5; c.strokeRect(4, 4, W - 8, H - 8);
        c.beginPath(); c.moveTo(W / 2, 4); c.lineTo(W / 2, H - 4); c.stroke(); c.beginPath(); c.arc(W / 2, H / 2, H * 0.13, 0, 7); c.stroke();
        c.strokeRect(4, H * 0.21, W * 0.16, H * 0.58); c.strokeRect(W - 4 - W * 0.16, H * 0.21, W * 0.16, H * 0.58);
        /* this team attacking to the right, from its own half */
        for (const p of t.players) {
          const x = 4 + (W - 8) * (0.5 + Math.min(p.hx, -0.06) * 0.47), y = 4 + (H - 8) * (0.5 + p.hz * 0.42);
          const sh = p.role === 'GK' ? t.gkShirt : t.shirt;
          c.fillStyle = sh; c.strokeStyle = '#111'; c.lineWidth = 1.5;
          c.beginPath(); c.arc(x, y, 10, 0, 7); c.fill(); c.stroke();
          c.fillStyle = ink(sh); c.font = 'bold 11px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(p.num), x, y + 0.5);
        }
      },
      hide() { if (this.el) this.el.hidden = true; },
      go() {
        this.hide();
        startMatch(this.o, true);
        hud.score(); updateCam(0, true);
        try { stage.focus(); } catch (e) {}
      }
    };
    const ink = hex => { const [r, g, b] = rgb(hex); return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111' : '#fff'; };
    /* the menu's two-player part: who is here, and whether to play them */
    function netMenu() {
      const st = $('.sg-mp-st'), vs = $('.sg-mp-vs'), btn = $('[data-a=mp]');
      if (!st) return;
      const fr = net.peers()[0] || null;
      net.friend = fr;
      if (global.ICwhatUC && fr) {
        st.textContent = G.net && G.net.role === 'guest' && ST.mode === 'menu' ? `Connected with ${fr.name}.` : `Connected with ${fr.name} ✓`;
        vs.hidden = false; $('.sg-mp-name').textContent = fr.name;
        btn.textContent = '🤝 Connection';
      } else {
        st.textContent = global.ICwhatUC && global.ICwhatUC.status && global.ICwhatUC.status() === 'room' ? 'Waiting for your friend to open the link…' : 'Play against a friend on another device: connect, then kick off.';
        vs.hidden = true; btn.textContent = '🤝 Connect with a friend';
      }
      const wait = $('.sg-mp-wait'); if (wait) wait.hidden = !(fr && G.net == null && ST.mode === 'menu');
    }

    /* ═══ full screen: the whole page (or, inside the ICwhatUC session page, the session page around it) ═══ */
    function fsDoc() { try { if (global.top !== global && global.top.document) return global.top.document; } catch (e) { /* another site around us */ } return document; }
    function fsOn() { const d = fsDoc(); return !!(d.fullscreenElement || d.webkitFullscreenElement); }
    function fsCan() { const d = fsDoc(), el = d.documentElement; return !!(el.requestFullscreen || el.webkitRequestFullscreen); }
    function fullscreen() {
      const d = fsDoc(), el = d.documentElement;
      try {
        if (fsOn()) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
        else { const r = (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' }); if (r && r.catch) r.catch(() => hud.flash('Full screen is not allowed here', 2)); }
      } catch (e) { hud.flash('Full screen is not allowed here', 2); }
    }
    function fsButton() {
      const b = $('[data-a=full]'); if (!b) return;
      b.hidden = !fsCan();
      const on = fsOn(); b.textContent = on ? '🗗' : '⛶'; b.title = on ? 'Leave full screen (F)' : 'Full screen (F)'; b.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
    }
    for (const d of new Set([document, fsDoc()])) { d.addEventListener('fullscreenchange', () => { fsButton(); setTimeout(resize, 50); }); d.addEventListener('webkitfullscreenchange', () => { fsButton(); setTimeout(resize, 50); }); }
    setTimeout(fsButton, 0);

    /* ═══ coach mode (like Winning Eleven: Playmaker): no buttons, only the mouse or a finger ═══
       Drag from one of your players to a point: he runs there (with the ball: he dribbles there).
       Drag from the player with the ball to a point: the pass goes there, and the teammate nearest
       it runs to meet it (onto a teammate: to his feet · into the goal: a shot there).
       Drag onto an opponent: go after him. Or tap a player, then tap where.
       Everyone else plays by themselves. */
    const coach = { sel: null, drag: null, lines: [] };
    const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v2 = new THREE.Vector2(), hitV = new THREE.Vector3(), pv = new THREE.Vector3();
    const coachOn = () => !!(G.teams[0] && G.teams[0].coach) && !G.replay && !G.paused && ST.mode === 'play';
    function groundAt(cx, cy) {
      const r = renderer.domElement.getBoundingClientRect();
      v2.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v2, camera);
      return ray.ray.intersectPlane(ground, hitV) ? [hitV.x, hitV.z] : null;
    }
    function screenOf(x, y, z) { const r = renderer.domElement.getBoundingClientRect(); pv.set(x, y, z).project(camera); return [(pv.x + 1) / 2 * r.width + r.left, (1 - pv.y) / 2 * r.height + r.top]; }
    function pickAt(team, cx, cy, px) {
      let best = null, bd = px;
      for (const p of team.players) {
        for (const h of [0.2, 0.9, 1.6]) { const [sx, sy] = screenOf(p.x, h, p.z), d = hyp(sx - cx, sy - cy); if (d < bd) { bd = d; best = p; } }
      }
      return best;
    }
    function coachPass(p, x, z) {
      const t = p.team, gx = goalX(t);
      x = clamp(x, -PL - 1, PL + 1); z = clamp(z, -PW - 1, PW + 1);
      if (ST.restart && ST.restart.type === 'throw') { doThrow(p, [x - p.x, z - p.z]); return 'throw'; }
      /* at the goal: a shot there */
      if ((x - gx) * t.side > -2.2 && Math.abs(z) < GW + 1.5 && p.role !== 'GK') { const pw = clamp(0.5 + hyp(gx - p.x, p.z) * 0.008, 0.5, 0.82); doShoot(p, pw, null, z); return 'shot'; }
      /* who goes for it: the teammate nearest the point */
      let m = null, md = 1e9;
      for (const q of t.players) { if (q === p || q.role === 'GK') continue; const d = hyp(q.x - x, q.z - z); if (d < md) { md = d; m = q; } }
      const d = hyp(x - p.x, z - p.z);
      let block = 0;
      for (const o of opp(t).players) { const u = clamp(((o.x - p.x) * (x - p.x) + (o.z - p.z) * (z - p.z)) / (d * d || 1), 0, 1), cx = p.x + (x - p.x) * u - o.x, cz = p.z + (z - p.z) * u - o.z; if (hyp(cx, cz) < 1.3 && u > 0.08 && u < 0.95) block++; }
      const lob = d > 30 || block > 0 && d > 9 || p.role === 'GK' && ball.held;
      if (m) { m.recv = 3.5; m.order = { type: 'run', x, z, until: ST.t + 5 }; m.runTo = [x, z]; m.runT = 3.5; }
      if (p.role === 'GK' && ball.held && !lob) { doThrowGk(p); return 'throw'; }
      if (lob) doLob(p, clamp(d / 50, 0.3, 0.95), null, { x, z });
      else kickAct(p, 0.3, () => { groundKick(p, x, z, md > 4 ? 0.15 : 0.05, md > 4); }, true);
      return lob ? 'lob' : 'pass';
    }
    function coachOrder(p, x, z, foe) {
      const t = p.team;
      if (ball.owner === p && (!ball.held || p.role === 'GK')) { coachPass(p, x, z); coach.sel = null; return; }
      if (p.role === 'GK') return;
      if (foe) p.order = { type: 'press', q: foe, until: ST.t + 6 };
      else p.order = { type: 'run', x: clamp(x, -PL + 0.5, PL - 0.5), z: clamp(z, -PW + 0.5, PW - 0.5), until: ST.t + 8 };
      coach.sel = null;
    }
    {
      const SLOP = 12;
      const big = e => e.pointerType === 'touch' ? 54 : 34;
      stage.addEventListener('pointerdown', e => {
        if (!coachOn() || e.button > 0) return;
        const t = G.teams[0], p = pickAt(t, e.clientX, e.clientY, big(e));
        coach.drag = { p: p || coach.sel, id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, fresh: !!p, cx: e.clientX, cy: e.clientY };
        if (!coach.drag.p) {                       // a tap on their man with the ball: the nearest of yours goes after him
          const foe = pickAt(opp(t), e.clientX, e.clientY, big(e));
          if (foe && ball.owner === foe) { const n = nearestTo(t, foe.x, foe.z); if (n.p) n.p.order = { type: 'press', q: foe, until: ST.t + 6 }; }
          coach.drag = null; return;
        }
        try { stage.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
        e.preventDefault();
      });
      stage.addEventListener('pointermove', e => {
        const D = coach.drag; if (!D || D.id !== e.pointerId) return;
        D.cx = e.clientX; D.cy = e.clientY;
        if (hyp(e.clientX - D.x0, e.clientY - D.y0) > SLOP) D.moved = true;
      });
      const end = e => {
        const D = coach.drag; if (!D || D.id !== e.pointerId) return;
        coach.drag = null;
        if (!coachOn()) return;
        const t = G.teams[0];
        if (D.fresh && !D.moved) { coach.sel = coach.sel === D.p ? null : D.p; return; }     // a tap on a player: picked (tap again: not)
        const g = groundAt(e.clientX, e.clientY); if (!g) return;
        const foe = ball.owner !== D.p ? pickAt(opp(t), e.clientX, e.clientY, big(e)) : null;
        coachOrder(D.p, g[0], g[1], foe);
      };
      stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', () => { coach.drag = null; });
    }
    /* what the coach sees: a line to where each order goes, and the one being drawn */
    const coachMat = c => new THREE.LineDashedMaterial({ color: c, dashSize: 0.7, gapSize: 0.45, transparent: true, opacity: 0.95, depthTest: false });
    function coachLine(i) {
      if (!coach.lines[i]) {
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        const ln = new THREE.Line(geo, coachMat('#ffffff')); ln.renderOrder = 5; ln.frustumCulled = false;
        const rg = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.65, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthTest: false }));
        rg.renderOrder = 5; scene.add(ln, rg); coach.lines[i] = { ln, rg };
      }
      return coach.lines[i];
    }
    function drawLine(i, x0, z0, x1, z1, col) {
      const L = coachLine(i), a = L.ln.geometry.attributes.position;
      a.setXYZ(0, x0, 0.06, z0); a.setXYZ(1, x1, 0.06, z1); a.needsUpdate = true; L.ln.computeLineDistances();
      L.ln.material.color.set(col); L.rg.material.color.set(col); L.rg.position.set(x1, 0.05, z1);
      L.ln.visible = L.rg.visible = true;
    }
    function coachDraw() {
      let n = 0;
      const t = G.teams[0], on = t && t.coach && ST.mode === 'play' && !G.replay;
      if (on) {
        for (const p of t.players) {
          const o = p.order; if (!o) continue;
          if (o.type === 'run') drawLine(n++, p.x, p.z, o.x, o.z, ball.owner === p ? '#ffeb3b' : '#ffffff');
          else if (o.type === 'press' && o.q) drawLine(n++, p.x, p.z, o.q.x, o.q.z, '#ff9800');
        }
        const D = coach.drag;
        if (D && D.moved && D.p) {
          const g = groundAt(D.cx, D.cy);
          if (g) {
            const foe = ball.owner !== D.p ? pickAt(opp(t), D.cx, D.cy, 40) : null, gx = goalX(t);
            const shot = ball.owner === D.p && (g[0] - gx) * t.side > -2.2 && Math.abs(g[1]) < GW + 1.5;
            drawLine(n++, D.p.x, D.p.z, foe ? foe.x : g[0], foe ? foe.z : g[1], shot ? '#ff3d3d' : foe ? '#ff9800' : ball.owner === D.p ? '#ffeb3b' : '#80deea');
          }
        }
        /* the cursor: on the picked player, or on yours with the ball */
        t.ctrl = coach.sel || (ball.owner && ball.owner.team === t ? ball.owner : (coach.drag && coach.drag.p) || null);
      }
      for (let i = n; i < coach.lines.length; i++) coach.lines[i].ln.visible = coach.lines[i].rg.visible = false;
    }

    function pause(on) { G.paused = on; root.classList.toggle('sg-paused', on); hud.pauseMenu(on); }

    /* ═══ the camera: along the side, as on TV ═══ */
    function updateCam(dt, snap) {
      /* the camera pans across with the ball, all the way to the near touchline (it tilts down and rises a little there, so the
         near stand does not get in the way) */
      const c = G.cam, tx = clamp(ball.x * 0.92, -PL + 14, PL - 14), tz = clamp(ball.z * 0.9, -18, 31);
      const k = snap ? 1 : 1 - Math.exp(-dt * 2.6);
      c.x += (tx - c.x) * k; c.z += (tz - c.z) * k;
      const w = stage.clientWidth || 800, h = stage.clientHeight || 450, asp = w / h;
      const far = asp < 1.2 ? 1.08 : 1;
      camera.fov = asp < 1.2 ? Math.min(72, 2 * Math.atan(Math.tan(15 * RD) * 1.2 / asp) / RD) : 30;      // (a tall screen: a wider lens, so the pitch still fits across)
      camera.aspect = asp; camera.updateProjectionMatrix();
      const f = smooth(c.z / 30);                        // 0: the middle or the far side … 1: down by the near touchline
      camera.position.set(c.x, (19 + 3 * f) * far, (44 + 3 * f) * far + Math.min(0, c.z) * 0.35);
      camera.lookAt(c.x, 0, c.z - 3 + 4 * f);
    }
    function render() {
      const b = ball;
      ballMesh.position.set(b.x, b.y, b.z); ballMesh.quaternion.copy(b.rot);
      ballShadow.position.set(b.x, 0.03, b.z); ballShadow.scale.setScalar(1 + b.y * 0.1); ballShadow.material.opacity = 0.32 / (1 + b.y * 0.4);
      const lt = G.local, cp = lt && !G.opts.auto ? lt.ctrl : null, ot = lt && G.teams[1 - lt.idx], op = ot && ot.human ? ot.ctrl : null;
      const tt = G.net ? G.net.t || ST.t : ST.t, live = (ST.mode === 'play') && !G.replay;
      cursor.visible = ring.visible = !!cp && live;
      if (cp) { cursor.position.set(cp.x, HEIGHT * cp.L.size + 0.55 + Math.sin(tt * 6) * 0.06, cp.z); ring.position.set(cp.x, 0.04, cp.z); cursor.rotation.y = tt * 2; }
      cursor2.visible = ring2.visible = !!op && live;
      if (op) { cursor2.position.set(op.x, HEIGHT * op.L.size + 0.55 + Math.sin(tt * 6 + 1) * 0.06, op.z); ring2.position.set(op.x, 0.04, op.z); cursor2.rotation.y = -tt * 2; }
      coachDraw();
      drawPlayers();
      renderer.render(scene, camera);
    }

    /* ═══ the HUD: score, clock, radar, gauge, name ═══ */
    const hud = (() => {
      const el = { poss: $('.sg-poss'), score: $('.sg-score'), clock: $('.sg-clock'), msg: $('.sg-msg'), name: $('.sg-name'), gauge: $('.sg-gauge i'), gaugeBox: $('.sg-gauge'), radar: $('.sg-radar'), over: $('.sg-over'), hud: $('.sg-hud') };
      const rc = el.radar.getContext('2d');
      let msgT = 0;
      return {
        show(on) { el.hud.hidden = !on; },
        score() {
          const [a, b] = G.teams, rcs = k => '<i class="sg-rc"></i>'.repeat((G.stats.red || [0, 0])[k]);
          el.score.innerHTML = `<span class="sg-team"><b style="background:${a.shirt}"></b>${a.nat.flag} ${code(a.nat)}${rcs(0)}</span><span class="sg-n">${a.score} – ${b.score}</span><span class="sg-team">${rcs(1)}${code(b.nat)} ${b.nat.flag}<b style="background:${b.shirt}"></b></span>`;
          if (el.poss) { el.poss.querySelector('.pa').style.background = a.shirt; el.poss.querySelector('.pb').style.background = b.shirt; }
        },
        flash(text, secs, big) { el.msg.textContent = text; el.msg.className = 'sg-msg on' + (big ? ' big' : '') + (String(text).length > 28 ? ' long' : ''); msgT = secs; },
        frame(dt) {
          if (msgT > 0) { msgT -= dt; if (msgT <= 0) el.msg.className = 'sg-msg'; }
          const halfLen = G.opts.half * 60, m = Math.min(45, Math.floor(ST.clock / halfLen * 45)) + (ST.half === 2 ? 45 : 0), sec = Math.floor((ST.clock / halfLen * 45 * 60) % 60);
          el.clock.textContent = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
          if (el.poss && G.stats && G.stats.poss) {         // the ball possession: each side's share of the time either had the ball
            const [pa0, pb0] = G.stats.poss, tot = pa0 + pb0, pa = tot > 0.5 ? Math.round(pa0 / tot * 100) : 50;
            if (el.poss._pa !== pa) { el.poss._pa = pa; el.poss.querySelector('.pa').style.width = pa + '%'; el.poss.querySelector('.pb').style.width = (100 - pa) + '%';
              el.poss.querySelector('.a').textContent = pa + '%'; el.poss.querySelector('.b').textContent = (100 - pa) + '%'; }
          }
          const ht = G.local, p = ht && !G.opts.auto ? ht.ctrl : null, pad = ht ? ht.pad : { power: 0 };
          el.name.textContent = p ? `${p.num}  ${p.name.toUpperCase()}` : '';
          el.gaugeBox.classList.toggle('on', !!pad.charging);
          el.gauge.style.width = (Math.min(1, pad.power) * 100) + '%';
          el.gauge.classList.toggle('over', pad.power > 0.9);
          /* the radar */
          const W = el.radar.width, H = el.radar.height; rc.clearRect(0, 0, W, H);
          rc.fillStyle = 'rgba(20,60,20,0.55)'; rc.fillRect(0, 0, W, H); rc.strokeStyle = 'rgba(255,255,255,0.6)'; rc.lineWidth = 1;
          rc.strokeRect(2, 2, W - 4, H - 4); rc.beginPath(); rc.moveTo(W / 2, 2); rc.lineTo(W / 2, H - 2); rc.stroke();
          rc.beginPath(); rc.arc(W / 2, H / 2, H * 0.13, 0, 7); rc.stroke();
          const sx = x => 2 + (x + PL) / (2 * PL) * (W - 4), sz = z => 2 + (z + PW) / (2 * PW) * (H - 4);
          for (const s of [-1, 1]) rc.strokeRect(s < 0 ? 2 : sx(PL - 16.5), sz(-20.16), sx(-PL + 16.5) - 2, sz(20.16) - sz(-20.16));
          for (const t of G.teams) for (const q of t.players) {
            rc.fillStyle = t.shirt; rc.strokeStyle = '#000';
            rc.beginPath(); rc.arc(sx(q.x), sz(q.z), q === p ? 4.2 : 3, 0, 7); rc.fill(); rc.stroke();
            if (q === p) { rc.strokeStyle = '#ffeb3b'; rc.lineWidth = 2; rc.beginPath(); rc.arc(sx(q.x), sz(q.z), 6, 0, 7); rc.stroke(); rc.lineWidth = 1; }
          }
          rc.fillStyle = '#fff'; rc.beginPath(); rc.arc(sx(ball.x), sz(ball.z), 2.4, 0, 7); rc.fill();
        },
        overlay(title, show) {
          if (!title) { el.over.hidden = true; return; }
          const [a, b] = G.teams, tot = G.stats.poss[0] + G.stats.poss[1] || 1;
          const pa = Math.round(G.stats.poss[0] / tot * 100);
          el.over.innerHTML = `<div class="sg-card"><h2>${title}</h2>
            <div class="sg-big">${a.nat.flag} ${a.nat.name} <b>${a.score} – ${b.score}</b> ${b.nat.name} ${b.nat.flag}</div>
            <table><tr><td>${G.stats.shots[0]}</td><th>Shots</th><td>${G.stats.shots[1]}</td></tr><tr><td>${pa}%</td><th>Possession</th><td>${100 - pa}%</td></tr>${[['fouls', 'Fouls'], ['offsides', 'Offsides'], ['yellow', '🟨 Yellow cards'], ['red', '🟥 Red cards']].map(([k, l]) => `<tr><td>${(G.stats[k] || [0, 0])[0]}</td><th>${l}</th><td>${(G.stats[k] || [0, 0])[1]}</td></tr>`).join('')}</table>
            ${ST.mode === 'over' ? replayList() + (G.tour ? '<div class="sg-row"><button class="sg-btn" data-a="tour-next">🏆 Continue the tournament</button></div>' : '<div class="sg-row"><button class="sg-btn" data-a="again">🔁 Play again</button><button class="sg-btn ghost" data-a="menu">🏠 Menu</button></div>') : ''}</div>`;
          el.over.hidden = !show;
        },
        pauseMenu(on) {
          $('.sg-pause').hidden = !on;
          if (on) $('.sg-pause .sg-list').innerHTML = replayList();
        },
        offer(on) { $('.sg-offer').hidden = !on; },
        resumeBtn() {
          const b = $('.sg-resume'); if (!b) return;
          const S = G.suspended; b.hidden = !S;
          if (S && G.teams.length) { const [a, c] = G.teams, hl = G.opts.half * 60, m = Math.min(45, Math.floor(ST.clock / hl * 45)) + (ST.half === 2 ? 45 : 0);
            b.querySelector('span').textContent = `${a.nat.flag} ${code(a.nat)} ${a.score}–${c.score} ${code(c.nat)} ${c.nat.flag} · ${m}'`; }
        },
        replayUI(on, label) { $('.sg-replay').hidden = !on; el.hud.classList.toggle('sg-dim', on); if (on) { $('.sg-rp-label').textContent = label; this.replayPlaying(true); this.replayCam('free'); this.replayFollow(true); $('.sg-rp-speed').value = '1'; } },
        replayPlaying(on) { $('[data-r=play]').textContent = on ? '⏸' : '▶'; },
        replayPos(u) { const s = $('.sg-rp-seek'); if (!s.matches(':active')) s.value = Math.round(u * 1000); },
        replayCam(c) { root.querySelectorAll('[data-r^=cam-]').forEach(b => b.classList.toggle('on', b.dataset.r === 'cam-' + c)); },
        replayFollow(on) { const b = $('[data-r=follow]'); b.classList.toggle('on', on); }
      };
    })();
    const code = n => n.code || n.name.slice(0, 3).toUpperCase();
    const replayList = () => G.replays && G.replays.length ? '<div class="sg-list"><b>🎬 Goal replays</b>' + G.replays.map((c, i) => `<button class="sg-chip" data-a="rp" data-i="${i}">${c.label}</button>`).join('') + '</div>' : '';

    /* ═══ sound: a whistle, the kicks, the crowd's roar (all made here, nothing to load) ═══ */
    const sound = (() => {
      let ac = null, noiseBuf = null, crowdG = null, bus = null, on = true;
      const ctx = () => { if (!ac && on) { try { ac = new (global.AudioContext || global.webkitAudioContext)(); } catch (e) { on = false; } } return ac; };
      const now = () => performance.now() / 1000;
      function setup(a, noBed) {                         // the noise, the crowd's bed, and the chants' bus (through a stadium echo)
        const n = a.sampleRate * 3, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        noiseBuf = buf;
        const pb = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), pd = pb.getChannelData(0);
        let last = 0; for (let i = 0; i < pd.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; pd[i] = last * 6; }
        if (!noBed) {
          const bed = a.createBufferSource(); bed.buffer = pb; bed.loop = true;
          const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.5;
          crowdG = a.createGain(); crowdG.gain.value = 0; bed.connect(f).connect(crowdG).connect(a.destination); bed.start();
        }
        const ir = a.createBuffer(2, a.sampleRate * 1.4, a.sampleRate);
        for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / x.length, 4.2) * (i < 600 ? i / 600 : 1); }
        const verb = a.createConvolver(); verb.buffer = ir;
        const comp = a.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 12; comp.knee.value = 6;
        bus = a.createGain(); bus.gain.value = 0.7;
        const dry = a.createGain(), wet = a.createGain(); dry.gain.value = 0.8; wet.gain.value = 0.32;
        bus.connect(dry).connect(comp); bus.connect(verb).connect(wet).connect(comp); comp.connect(a.destination);
      }
      const LEVEL = { chants: 0.32, live: 0.34 };          // (the chants sit under the crowd's roar, not on top of it)
      function startCrowd() { const a = ctx(); if (!a || bus) return; setup(a); bus.gain.value = LEVEL.live; }
      const blip = (freq, dur, type, vol, slide) => { const a = ctx(); if (!a) return; const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.value = freq; if (slide) o.frequency.exponentialRampToValueAtTime(slide, a.currentTime + dur); g.gain.setValueAtTime(vol, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur); };

      /* ── the crowd's voice: thousands of people are noise, shaped. A syllable is noise through the vowel's two formants (and,
            for a sung note, narrow bands on the note and its octave, so the hiss carries the tune); a clap is a short bright
            burst, spread over a few ms (many hands); a drum is a falling low sine ── */
      const VOW = { a: [760, 1250], e: [520, 1850], i: [330, 2250], o: [520, 900], u: [380, 780], h: [600, 1500] };
      const live = () => bus && ac && on && (ac.state !== 'suspended' || ac.offline);
      const T = t => ac.currentTime + Math.max(0, t - now());
      function bp(f, q) { const b = ac.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; return b; }
      function nsrc(t0, dur) { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.start(t0, Math.random() * 2.4, dur + 0.5); return s; }
      function env(g, t0, dur, vol, att, rel) { g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + att); g.gain.setValueAtTime(vol, t0 + Math.max(att, dur - rel)); g.gain.linearRampToValueAtTime(0.0001, t0 + dur + rel); }
      function vox(t, dur, v, f0, vol, f1) {          // a syllable from the crowd: several groups, each a little early or late, rough
        if (!live()) return;
        const F = VOW[v] || VOW.a;
        for (let L = 0; L < 4; L++) {
          const t0 = Math.max(ac.currentTime, T(t) + (Math.random() - 0.35) * 0.09), d = dur * (0.8 + Math.random() * 0.4), s = nsrc(t0, d + 0.1), g = ac.createGain();
          const vl = vol * (0.32 + Math.random() * 0.22);
          env(g, t0, d, vl, Math.min(0.09, d * 0.35) * (0.6 + Math.random()), 0.12 + Math.random() * 0.12);
          const lfo = ac.createOscillator(), lg = ac.createGain();       // the level wavers (people breathing, shouting, trailing off)
          const gw = ac.createGain(); gw.gain.value = 1; lfo.frequency.value = 4 + Math.random() * 9; lg.gain.value = 0.35; lfo.connect(lg).connect(gw.gain); lfo.start(t0); lfo.stop(t0 + d + 0.4);
          const sh = 1 + (Math.random() - 0.5) * 0.12;
          const a1 = bp(F[0] * sh, 1.4 + Math.random()), a2 = bp(F[1] * sh, 2 + Math.random() * 1.5), g2 = ac.createGain(); g2.gain.value = 0.5;
          const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200; const g3 = ac.createGain(); g3.gain.value = 0.16;   // the breath and hiss of shouting
          s.connect(a1).connect(g); s.connect(a2).connect(g2).connect(g); s.connect(hp).connect(g3).connect(g);
          if (f0) {
            const de = Math.pow(2, (Math.random() - 0.5) * 0.09);       // (every group a little off the note)
            for (const [h, q, k] of [[1, 9, 1.7], [2, 11, 1.1], [3, 12, 0.5]]) {
              const b = bp(f0 * h * de, q), gk = ac.createGain(); gk.gain.value = k;
              if (f1) { b.frequency.setValueAtTime(f0 * h * de, t0); b.frequency.linearRampToValueAtTime(f1 * h * de, t0 + d); }
              s.connect(b).connect(gk).connect(g);
            }
            if (L < 2) for (let k = 0; k < 3; k++) {
              const o = ac.createOscillator(), og = ac.createGain(), ff = bp(F[0], 1.2);
              o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * de * Math.pow(2, (Math.random() - 0.5) * 0.08), t0);
              if (f1) o.frequency.linearRampToValueAtTime(f1 * de * Math.pow(2, (Math.random() - 0.5) * 0.08), t0 + d);
              og.gain.value = 0.009; o.connect(ff).connect(og).connect(g); o.start(t0); o.stop(t0 + d + 0.4);
            }
          }
          g.connect(gw).connect(bus);
        }
      }
      function clap(t, vol) {                         // many hands: a smear of bursts round the beat, some early, a few stragglers
        if (!live()) return;
        const base = T(t), n = 11 + Math.floor(Math.random() * 6);
        for (let k = 0; k < n; k++) {
          const late = Math.random() < 0.18, dt0 = late ? 0.07 + Math.random() * 0.17 : (Math.random() + Math.random() - 1) * 0.055;
          const t0 = Math.max(ac.currentTime, base + dt0), s = nsrc(t0, 0.1), g = ac.createGain(), hp = ac.createBiquadFilter();
          hp.type = 'highpass'; hp.frequency.value = 500 + Math.random() * 600;
          const v = vol * (late ? 0.25 : 0.35 + Math.random() * 0.45) * (Math.random() < 0.1 ? 0 : 1);
          g.gain.setValueAtTime(Math.max(0.0001, v), t0); g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.05 + Math.random() * 0.07);
          s.connect(hp).connect(bp(800 + Math.random() * 2400, 0.5 + Math.random() * 0.9)).connect(g).connect(bus);
        }
        const s = nsrc(base, 0.3), g = ac.createGain(), b = bp(1600, 0.4);       // and the room's wash of it
        g.gain.setValueAtTime(0.0001, base); g.gain.linearRampToValueAtTime(vol * 0.18, base + 0.04); g.gain.exponentialRampToValueAtTime(0.0005, base + 0.28);
        s.connect(b).connect(g).connect(bus);
      }
      function drum(t, vol) {                         // a few bass drums in the stands, never quite together: a thud, the skin's slap, a rattle
        if (!live()) return;
        const base = T(t), n = 2 + Math.floor(Math.random() * 3);
        for (let k = 0; k < n; k++) {
          const t0 = Math.max(ac.currentTime, base + (Math.random() - 0.4) * 0.06), v = vol * (0.45 + Math.random() * 0.4) / Math.sqrt(n), f = 80 + Math.random() * 45;
          const o = ac.createOscillator(), g = ac.createGain();
          o.frequency.setValueAtTime(f * 1.25, t0); o.frequency.exponentialRampToValueAtTime(f * 0.48, t0 + 0.16 + Math.random() * 0.1);
          g.gain.setValueAtTime(v * 0.8, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3 + Math.random() * 0.2);
          o.connect(g).connect(bus); o.start(t0); o.stop(t0 + 0.55);
          const s = nsrc(t0, 0.35), lp = bp(180 + Math.random() * 260, 0.9), gn = ac.createGain();          // the boom's noise body
          gn.gain.setValueAtTime(v * 1.1, t0); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18 + Math.random() * 0.15); s.connect(lp).connect(gn).connect(bus);
          const s2 = nsrc(t0, 0.06), hb = bp(900 + Math.random() * 1600, 0.7), gs = ac.createGain();       // the stick on the skin
          gs.gain.setValueAtTime(v * (0.4 + Math.random() * 0.5), t0); gs.gain.exponentialRampToValueAtTime(0.001, t0 + 0.03 + Math.random() * 0.04); s2.connect(hb).connect(gs).connect(bus);
          if (Math.random() < 0.5) {                     // a loose snare or a rattle under it
            const s3 = nsrc(t0, 0.25), hp = ac.createBiquadFilter(), gr = ac.createGain(); hp.type = 'highpass'; hp.frequency.value = 2500 + Math.random() * 2000;
            gr.gain.setValueAtTime(v * 0.25, t0 + 0.005); gr.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12 + Math.random() * 0.12); s3.connect(hp).connect(gr).connect(bus);
          }
        }
      }
      function snare(t, vol) {                        // a snare or a tin: noise, a cracked band, a short ring
        if (!live()) return;
        for (let k = 0; k < 2; k++) {
          const t0 = Math.max(ac.currentTime, T(t) + (Math.random() - 0.5) * 0.05), v = vol * (0.5 + Math.random() * 0.5);
          const s = nsrc(t0, 0.2), b = bp(1800 + Math.random() * 2500, 0.6 + Math.random()), g = ac.createGain();
          g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.07 + Math.random() * 0.1); s.connect(b).connect(g).connect(bus);
          const o = ac.createOscillator(), go = ac.createGain(); o.type = 'triangle'; o.frequency.value = 180 + Math.random() * 90;
          go.gain.setValueAtTime(v * 0.2, t0); go.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06); o.connect(go).connect(bus); o.start(t0); o.stop(t0 + 0.08);
        }
      }
      function shaker(t, dur, vol) {                  // shakers and tambourines: high noise, pulsing unevenly
        if (!live()) return;
        const t0 = T(t), s = nsrc(t0, dur), hp = ac.createBiquadFilter(), g = ac.createGain(); hp.type = 'highpass'; hp.frequency.value = 4500;
        const steps = Math.round(dur / 0.12);
        g.gain.setValueAtTime(0.0001, t0);
        for (let k = 0; k < steps; k++) { const a = t0 + k * 0.12 + (Math.random() - 0.5) * 0.03; g.gain.linearRampToValueAtTime(vol * (0.4 + Math.random() * 0.6) * (k % 2 ? 0.6 : 1), a + 0.015); g.gain.linearRampToValueAtTime(vol * 0.08, a + 0.09); }
        g.gain.linearRampToValueAtTime(0.0001, t0 + dur + 0.05);
        s.connect(hp).connect(g).connect(bus);
      }
      function sweep(t, dur, v, fa, fb, vol, shape) {     // an "oooh", a groan, the roar: the band glides, the level swells
        if (!live()) return;
        const t0 = T(t), F = VOW[v] || VOW.a, s = nsrc(t0, dur), g = ac.createGain(), b1 = bp(fa, 3), b2 = bp(F[1] * fa / F[0], 3);
        b1.frequency.setValueAtTime(fa, t0); b1.frequency.linearRampToValueAtTime(fb, t0 + dur * (shape || 0.6)); b1.frequency.linearRampToValueAtTime(fa * 0.85, t0 + dur);
        b2.frequency.setValueAtTime(F[1] * fa / F[0], t0); b2.frequency.linearRampToValueAtTime(F[1] * fb / F[0], t0 + dur * (shape || 0.6));
        g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + dur * (shape || 0.6) * 0.7); g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
        const g2 = ac.createGain(); g2.gain.value = 0.5;
        s.connect(b1).connect(g); s.connect(b2).connect(g2).connect(g); g.connect(bus);
      }
      function whistles(t, dur, vol) {                    // fans whistling: a high narrow band that warbles
        if (!live()) return;
        for (let k = 0; k < 3; k++) {
          const t0 = T(t) + k * 0.13, s = nsrc(t0, dur), b = bp(2600 + k * 450, 14), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
          lfo.frequency.value = 5 + k * 1.7; lg.gain.value = 220; lfo.connect(lg).connect(b.frequency); lfo.start(t0); lfo.stop(t0 + dur + 0.5);
          env(g, t0, dur, vol * 2.2, 0.15, 0.3); s.connect(b).connect(g).connect(bus);
        }
      }

      /* ── the chants ── each puts its sounds on the clock and keeps the beats (the fans of that side move with them) */
      const CH = { until: 0, next: 6, beats: [], side: 0 };
      const syl = name => {                          // a chant as vowels to sing: "Bra-sil" → a, i ("-" and spaces split the syllables)
        const plain = String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const parts = /[-\s]/.test(plain) ? plain.split(/[-\s]+/).filter(Boolean) : (plain.match(/[^aeiouy]*[aeiouy]+[^aeiouy]*?(?=[^aeiouy]?[aeiouy]|[^aeiouy]*$)/g) || [plain]);
        const out = [];
        for (const part of parts) for (const g of part.length > 0 && /[-\s]/.test(plain) ? [(part.match(/[aeiouy]+/g) || ['e']).pop()] : (part.match(/[aeiouy]+/g) || ['e']))
          out.push({ a: 'a', e: 'e', i: 'i', o: 'o', u: 'u', y: 'i' }[g[g.length - 1]] || 'a');
        return out.length === 1 ? out.concat(out) : out.slice(0, 6);
      };
      const beat = (t, side, k) => CH.beats.push({ t, side, k: k || 1 });
      const ST_ = 1.0;   // (a volume scale)
      const CHANTS = {
        letsgo(t, side, nm, v) {                     // clap _ clap _ clap clap clap _ clap clap clap clap _ "Let's go!"
          const u = 0.24, P = 'c_c_ccc_cccc_LG__';
          for (let r = 0; r < 4; r++) { const b = t + r * P.length * u;
            for (let k = 0; k < P.length; k++) { const at = b + k * u;
              if (P[k] === 'c') { clap(at, 0.55 * v); beat(at, side); }
              else if (P[k] === 'L') { vox(at, 0.18, 'e', 196, 0.32 * v); beat(at, side, 0.7); }
              else if (P[k] === 'G') { vox(at, 0.5, 'o', 233, 0.38 * v, 196); beat(at, side, 1.2); } } }
          return 4 * P.length * u;
        },
        ole(t, side, nm, v, al) {                    // "Olé, olé olé olé" (or "Allez, allez…") and the champions line, twice (for the side in front)
          const N = { G: 196, A: 220, B: 247, D: 294 }, u = 0.28, o = al ? 'a' : 'o';
          /* [vowel, note, beats] · null: a rest */
          const L = [[o, 'B', 2], ['e', 'D', 2], [o, 'B', 1], ['e', 'D', 1], [o, 'B', 1], ['e', 'D', 1], [o, 'B', 1], ['e', 'G', 2], null,
                     ['e', 'B', 1], ['a', 'B', 1], ['e', 'B', 1], ['a', 'A', 3], ['o', 'D', 1],
                     ['e', 'A', 1], ['a', 'A', 1], ['e', 'A', 1], ['a', 'B', 3], ['o', 'G', 2], null];
          let x = t;
          for (let r = 0; r < 2; r++) for (const n of L) {
            if (!n) { x += u; continue; }
            const [vw, nt, d] = n;
            vox(x, d * u * 0.9, vw, N[nt], (d > 1 ? 0.34 : 0.28) * v); beat(x, side, d > 1 ? 1 : 0.6); x += d * u;
          }
          return x - t;
        },
        allez(t, side, nm, v) { return CHANTS.ole(t, side, nm, v, true); },
        chacha(t, side, nm, v) {                     // clap, clap, clap-clap-clap · "Bra-sil!" (the cha-cha-cha)
          const u = 0.21, S = syl(nm);
          for (let r = 0; r < 4; r++) { const b = t + r * 16 * u;
            for (const k of [0, 2, 4, 5, 6]) { clap(b + k * u, 0.55 * v); beat(b + k * u, side); }
            S.forEach((vw, i) => { const last = i === S.length - 1, d = last ? 4 * u : (6 * u) / S.length; const at = b + 8 * u + i * (6 * u) / S.length;
              vox(at, d * 0.9, vw, last ? 220 : 247, 0.34 * v, last ? 196 : null); beat(at, side, 0.8); }); }
          return 4 * 16 * u;
        },
        name(t, side, nm, v) {                       // "Ar-gen-ti-na!" with the drum, then three claps
          const S = syl(nm), u = 0.27;
          for (let r = 0; r < 5; r++) { const b = t + r * 8 * u;
            S.forEach((vw, i) => { const at = b + i * (4 * u) / S.length, last = i === S.length - 1;
              vox(at, last ? 1.2 * u : 0.8 * (4 * u) / S.length, vw, i % 2 ? 196 : 262, 0.34 * v); beat(at, side, 0.8); });
            drum(b, 0.5 * v); drum(b + 2 * u, 0.4 * v);
            for (const k of [5, 6, 7]) { clap(b + k * u, 0.5 * v); beat(b + k * u, side); } }
          return 5 * 8 * u;
        },
        drums(t, side, nm, v) {                      // the drums, a snare, shakers, claps on the off-beat, a shout of "Hey!" every bar
          const u = 0.24;
          shaker(t, 32 * u, 0.12 * v);
          for (let i = 0; i < 32; i++) { const at = t + i * u;
            if (i % 4 === 0 || i % 8 === 3 || i % 8 === 6) drum(at, (i % 4 ? 0.35 : 0.55) * v);
            if (i % 4 === 2 || (i % 8 === 7 && Math.random() < 0.6)) snare(at, 0.28 * v);
            if (i % 2) { clap(at, 0.3 * v); beat(at, side, 0.5); }
            if (i % 8 === 7) { vox(at, 0.18, 'e', 220, 0.38 * v); beat(at, side, 1.2); } }
          return 32 * u;
        },
        viking(t, side, nm, v) {                     // the slow clap, "HUH!", faster and faster, then the cheer
          let x = t, gap = 2.0;
          for (let k = 0; k < 16; k++) { clap(x, 0.75 * v); drum(x, 0.35 * v); vox(x + 0.02, 0.16, 'u', 150, 0.4 * v); beat(x, side, 1.4); x += gap; gap = Math.max(0.24, gap * 0.8); }
          sweep(x, 2.6, 'a', 520, 900, 0.5 * v);
          return x - t + 2.6;
        }
      };
      const react = {
        ooh(t, v) { sweep(t, 1.7, 'o', 380, 620, 0.55 * v, 0.45); },
        groan(t, v) { sweep(t, 1.4, 'a', 700, 420, 0.4 * v, 0.2); },
        clapping(t, v, dur) { const n = Math.round((dur || 2.2) * 26); for (let k = 0; k < n; k++) clap(t + Math.random() * (dur || 2.2) * (1 - k / n * 0.3), 0.3 * v * (1 - k / n * 0.6)); },
        roar(t, v) { sweep(t, 4.5, 'a', 560, 1000, 0.9 * v, 0.3); sweep(t + 0.1, 4, 'o', 420, 700, 0.5 * v, 0.35); react.clapping(t + 1.2, v, 3.5); },
        jeer(t, v) { whistles(t, 1.8, 0.4 * v); sweep(t + 0.2, 1.8, 'u', 260, 200, 0.35 * v, 0.3); },
        hush(t, v) { },
        build(t, v) { }
      };
      /* ── baking: a chant is built once (thousands of little sound nodes) into one recording, off the main sound clock
            (an OfflineAudioContext renders it as fast as it can, in the background); from then on it is one sound
            playing. Two takes of each, a touch faster or slower each time, so it doesn't repeat exactly ── */
      const NAMED = { chacha: 1, name: 1 }, RDUR = { roar: 5, ooh: 2, groan: 1.8, clapping: 2.6, jeer: 2.4 };
      const BK = { cache: {}, queue: [], chains: 0, inflight: 0, sr: 22050, out: null, done: 0, total: 0 };
      const bkey = (kind, nm) => NAMED[kind] ? kind + '|' + nm : kind;
      function bakeLater(kind, nm, takes) {
        const key = bkey(kind, nm), have = (BK.cache[key] || []).length + BK.queue.filter(j => j.key === key).length;
        for (let k = have; k < (takes || 2); k++) { BK.queue.push({ key, kind, nm }); BK.total++; }
        while (BK.chains < 2) { BK.chains++; setTimeout(bakeNext, 300 + BK.chains * 50); }       // (two at a time: most machines have the cores for it)
      }
      /* (only while nothing is being played: the line-up, the menu, half time, a pause; never during play, where the
          rendering could starve the live sound) */
      const quiet = () => ST.mode === 'lineup' || ST.mode === 'menu' || ST.mode === 'half' || ST.mode === 'over' || G.paused;
      function bakeNext() {
        if (!BK.queue.length) { BK.chains--; return; }
        if (!quiet() && BK.inflight > 0) { setTimeout(bakeNext, 500); return; }     // (during play: one at a time, gently)
        const job = BK.queue.shift();
        if (!ac || ac.offline || !global.OfflineAudioContext) { BK.chains--; BK.queue = []; return; }
        const LEN = { letsgo: 18.2, chacha: 15.2, name: 12.6, drums: 9.4, ole: 17.4, allez: 17.4, viking: 17 };      // (how long each runs, and its echo: the render costs by the second)
        let off; try { off = new OfflineAudioContext(1, Math.ceil(BK.sr * (RDUR[job.kind] ? RDUR[job.kind] + 1.6 : LEN[job.kind] || 19)), BK.sr); } catch (e) { BK.chains--; return; }
        off.offline = true;
        const save = { ac, bus, noiseBuf, beats: CH.beats, crowdG };
        ac = off; bus = null; setup(off, true); CH.beats = [];
        const t = now();
        let d = 0;
        try { d = RDUR[job.kind] ? (react[job.kind](t, 1), RDUR[job.kind]) : CHANTS[job.kind](t, 0, job.nm || '', 1); } catch (e) { d = 0; if (global.__soccerTest) console.warn('bake', job.key, e); }
        const beats = CH.beats.map(b => [b.t - t, b.k]);
        ac = save.ac; bus = save.bus; noiseBuf = save.noiseBuf; CH.beats = save.beats; crowdG = save.crowdG;
        if (!d) { setTimeout(bakeNext, 60); return; }
        BK.inflight++;
        off.startRendering().then(buf => {
          BK.inflight--;
          const n = Math.min(buf.length, Math.ceil((d + 1.6) * BK.sr)), cut = ac.createBuffer(1, n, BK.sr);
          cut.copyToChannel(buf.getChannelData(0).subarray(0, n), 0);
          (BK.cache[job.key] = BK.cache[job.key] || []).push({ buf: cut, beats, d }); BK.done++;
          setTimeout(bakeNext, 30);
        }).catch(e => { BK.inflight--; if (global.__soccerTest) console.warn('bake', job.key, e); setTimeout(bakeNext, 120); });
      }
      function playBaked(key, side, v) {
        const L = BK.cache[key]; if (!L || !L.length || !bus || !live() || ac.offline) return 0;
        if (!BK.out) { BK.out = ac.createGain(); BK.out.gain.value = LEVEL.chants; BK.out.connect(ac.destination); }
        const it = L[Math.floor(Math.random() * L.length)], s = ac.createBufferSource(), g = ac.createGain(), r = 0.97 + Math.random() * 0.06;
        s.buffer = it.buf; s.playbackRate.value = r; g.gain.value = v; s.connect(g).connect(BK.out); s.start();
        const t = now(); if (side != null) for (const [dt, k] of it.beats) CH.beats.push({ t: t + dt / r, side, k });
        return it.d / r || 0.01;
      }
      function prepare() {                              // what this match will want: every chant, both teams' names
        if (!ac || ac.offline || !G.teams.length || ST.mode === 'menu') return;
        const want = new Set(G.teams.map(tm => tm.nat.chant || tm.nat.name));
        BK.queue = BK.queue.filter(j => !NAMED[j.kind] || want.has(j.nm));          // (names from a match no longer played: not wanted)
        BK.done = 0; BK.total = BK.queue.length;
        const nms = G.teams.map(tm => tm.nat.chant || tm.nat.name);
        for (const takes of [1, 2]) {                     // the first take of everything first, then the second ones
          bakeLater('roar', null, 1);
          for (const nm of nms) { bakeLater('chacha', nm, takes); bakeLater('name', nm, takes); }
          for (const k of ['letsgo', 'drums', 'ole', 'allez', 'viking']) bakeLater(k, null, takes);
          if (takes === 1) for (const k of ['ooh', 'jeer', 'clapping', 'groan']) bakeLater(k, null, 1);
        }
      }
      function start(kind, side, v) {
        const tm = G.teams[side]; if (!tm) return;
        const nm = tm.nat.chant || tm.nat.name, t = now() + 0.05;
        let d = playBaked(bkey(kind, nm), side, v == null ? 1 : v);
        if (!d) {                                          // not ready yet: the crowd just swells for a while (no building it live: too heavy)
          if (!ac || ac.offline) d = CHANTS[kind](t, side, nm, v == null ? 1 : v);       // (no sound at all: only the beats, for the fans)
          else { d = 4 + Math.random() * 3; CH.swell = { t0: t, d, k: 0.6 + Math.random() * 0.5 }; bakeLater(kind, nm, 2); kind = 'swell'; }
        }
        CH.until = t + d; CH.side = side; CH.kind = kind;
        CH.next = 4 + Math.random() * 9;
      }
      function chants(dt) {
        const t = now();
        CH.beats = CH.beats.filter(b => b.t > t - 0.6);
        if (!/play|goal|half/.test(ST.mode) || !G.teams.length) return;
        if (t < CH.until) return;
        CH.next -= dt; if (CH.next > 0) return;
        const [a, b] = G.teams, lead = a.score - b.score;
        let side = Math.random() < 0.62 ? 0 : 1;         // (most of the stadium is behind the home side)
        const list = ['letsgo', 'chacha', 'chacha', 'name', 'name', 'drums', 'drums'];
        if (lead !== 0 && Math.random() < 0.55) { side = lead > 0 ? 0 : 1; list.push('ole', 'ole', 'allez', 'allez'); }
        if (G.excite > 0.6) list.push('letsgo', 'letsgo');
        let kind = pick(list); if ((kind === 'ole' || kind === 'allez') && (side === 0 ? lead <= 0 : lead >= 0)) kind = 'chacha';
        start(kind, side, 0.75 + G.excite * 0.35);
      }
      /* how much the fans of a side are on the beat now (0 … 1) */
      function beatInfo(side) {                      // seconds since the side's last two beats, and how strong each was
        const t = now(); let a = null, b = null;
        for (const x of CH.beats) if (x.side === side && x.t <= t) { if (!a || x.t > a.t) { b = a; a = x; } else if (!b || x.t > b.t) b = x; }
        return [a ? t - a.t : 9, b ? t - b.t : 9, a ? a.k : 0, b ? b.k : 0];
      }
      function pulse(side) { const t = now(); let m = 0; for (const b of CH.beats) if (b.side === side && b.t <= t) m = Math.max(m, b.k * Math.exp(-(t - b.t) / 0.13)); return Math.min(1, m); }

      return {
        unlock() { const a = ctx(); if (a && a.state === 'suspended') a.resume(); startCrowd(); prepare(); },
        prepare,
        get bakeStatus() { return [BK.done, BK.done + BK.queue.length + BK.inflight, BK.queue.length]; },
        get baked() { const o = {}; for (const k in BK.cache) o[k] = BK.cache[k].length; return o; },
        set on(v) { on = v; if (ac) (v ? ac.resume() : ac.suspend()); }, get on() { return on; },
        whistle(n) { if (!ac) return; for (let i = 0; i < (n === 2 ? 3 : 1); i++) setTimeout(() => { blip(2600, n === 2 ? 0.45 : 0.3 * (n || 1), 'square', 0.05); blip(2750, n === 2 ? 0.45 : 0.3 * (n || 1), 'sine', 0.04); }, i * 520); },
        kick(v) { if (ac) blip(140, 0.09, 'triangle', 0.25 * v, 60); },
        bounce() { if (ac) blip(110, 0.05, 'triangle', 0.08, 70); },
        post() { if (ac) { blip(900, 0.25, 'triangle', 0.15, 600); hud.flash('OFF THE POST!', 1); } sound.react('ooh', 0, 1); },
        catch() { if (ac) blip(200, 0.06, 'square', 0.05, 120); },
        roar() { },
        /* the crowd answers what happens: a goal, a chance, a save, a foul, a penalty */
        react(kind, side, v) {
          v = v == null ? 1 : v; const t = now() + 0.05;
          if (kind === 'goal') { CH.beats = []; if (!playBaked('roar', null, v)) { if (ac && !ac.offline) { sweep(t, 4.5, 'a', 560, 1000, 0.9 * v, 0.3); CH.swell = { t0: t, d: 5.5, k: 1.8 }; } else react.roar(t, v); } CH.until = t + 4.5; CH.next = 0.3; CH.after = side; return; }
          if (kind === 'penalty') { react.jeer(t, 0.6); CH.until = t + 4; CH.next = 9; CH.pen = side; return; }
          if (kind === 'build') { if (Math.random() < 0.55 && now() > CH.until - 1) { start(Math.random() < 0.5 ? 'viking' : 'letsgo', side, 1); } return; }
          if (react[kind] && !playBaked(kind, null, v)) { if (kind === 'clapping' && ac && !ac.offline) CH.swell = { t0: t, d: 2.5, k: 0.7 }; else react[kind](t, v); }
        },
        penaltyDone() { if (CH.pen != null) { CH.pen = null; CH.next = 2 + Math.random() * 4; CH.until = 0; } },
        chants(dt) {
          if (CH.after != null && now() > CH.until) { const s = CH.after; CH.after = null; start(pick(['name', 'chacha', 'drums', 'letsgo']), s, 1.05); }
          chants(dt);
        },
        pulse, beatInfo,
        get chant() { return now() < CH.until ? CH.kind : null; },
        _play(kind, side) { CH.after = null; start(kind, side || 0, 1); return CH.until - now(); },
        _ctx(a) { ac = a; a.offline = true; bus = null; setup(a); },
        crowd(v) {
          if (!crowdG) return;
          let k = 1; const S = CH.swell, t = now();
          if (S) { const u = (t - S.t0) / S.d; if (u >= 1) CH.swell = null; else if (u > 0) k = 1 + S.k * Math.pow(Math.sin(Math.PI * u), 2); }
          crowdG.gain.setTargetAtTime(Math.min(0.5, v) * 0.16 * k, ac.currentTime, 0.3);
        }
      };
    })();

    /* ═══ the menu ═══ */
    const menu = $('.sg-menu');
    function fillMenu() {
      const list = NAT.list, opt = list.map(n => `<option value="${n.name}">${n.flag} ${n.name}</option>`).join('');
      const h = $('#sg-home'), a = $('#sg-away');
      h.innerHTML = a.innerHTML = '<option value="">🎲 Surprise me</option>' + opt;
      let saved = {}; try { saved = JSON.parse(localStorage.getItem('soccer-game') || '{}'); } catch (e) {}
      h.value = saved.home != null ? saved.home : 'Venezuela'; a.value = saved.away || '';
      if (h.selectedIndex < 0) h.value = 'Venezuela';
      const len = $('#sg-len'), lv = $('#sg-len-v'); len.value = saved.half || 10; lv.textContent = len.value;
      len.oninput = () => lv.textContent = len.value;
      if (saved.ctl === 'coach') { const c = menu.querySelector('input[name=sg-ctl][value=coach]'); if (c) c.checked = true; }
      if (saved.diff != null) { const r = menu.querySelector(`input[name=sg-diff][value="${saved.diff}"]`); if (r) r.checked = true; }
      const sw = () => { const n = NAT.byName(h.value), m = NAT.byName(a.value); $('.sg-kit.h').style.cssText = n ? `--a:${n.shirt};--b:${n.shorts}` : '--a:#ccc;--b:#999'; $('.sg-kit.a').style.cssText = m ? `--a:${m.shirt};--b:${m.shorts}` : '--a:#ccc;--b:#999'; };
      h.onchange = a.onchange = () => { sw(); clearTimeout(G.msT); G.msT = setTimeout(() => { if (ST.mode === 'menu' && !G.suspended && !G.tour && !menu.hidden) menuScene(); }, 200); }; sw();
      /* the mode (one match or a tournament of eight) and who plays (you, or the computer against itself) */
      const tsel = menu.querySelectorAll('.sg-tour select');
      tsel.forEach((sel, i) => { sel.innerHTML = '<option value="">🎲 Surprise me</option>' + opt; sel.value = (saved.tour && saved.tour[i + 1]) || ''; });
      if (saved.mode === 'tour') { const r = menu.querySelector('input[name=sg-mode][value=tour]'); if (r) r.checked = true; }
      if (saved.who === 'cpu') { const r = menu.querySelector('input[name=sg-who][value=cpu]'); if (r) r.checked = true; }
      const modeSync = () => {
        const tm = (menu.querySelector('input[name=sg-mode]:checked') || {}).value === 'tour', w = (menu.querySelector('input[name=sg-who]:checked') || {}).value === 'cpu';
        menu.querySelector('.sg-tour').hidden = !tm; menu.querySelector('.sg-field.opp').hidden = tm;
        menu.querySelector('.sg-ctl-row').hidden = w;
        menu.querySelector('label[for=sg-home]').textContent = w ? 'Team to follow' : 'Your team';
        menu.querySelector('.sg-go').textContent = tm ? '🏆 Start the tournament' : w ? '👀 Watch the match' : '▶ Kick off';
        menu.querySelector('.sub').textContent = tm ? (w ? 'Eight countries, knockout: quarter-finals, semi-finals, final. You watch the matches of the team you follow; the others are played out at once.' : 'Eight countries, knockout: quarter-finals, semi-finals, final. You play your team’s matches; the others are played out at once.') : (w ? 'Choose two countries and how long each half lasts, and watch the computer play itself.' : 'Choose your country and the other team, how long each half lasts, and kick off. You play against the computer.');
      };
      menu.querySelectorAll('input[name=sg-mode], input[name=sg-who]').forEach(r => r.onchange = modeSync); modeSync();
      $('.sg-go').onclick = () => {
        sound.unlock();
        const rpick = a => a[Math.floor(Math.random() * a.length)];         // (the menu's draws: not the match's seeded random)
        let home = NAT.byName(h.value), away = NAT.byName(a.value);
        if (!home) { do home = rpick(list); while (home === away); }      // (your team left to chance too)
        if (!away || away === home) { do away = rpick(list); while (away === home); }
        const diff = +(menu.querySelector('input[name=sg-diff]:checked') || { value: 1 }).value;
        const half = clamp(+len.value || 10, 5, 45);
        try { localStorage.setItem('soccer-game', JSON.stringify({ home: h.value, away: a.value, half, diff })); } catch (e) {}
        menu.hidden = true;
        netMenu();
        const vsFriend = net.friend && (menu.querySelector('input[name=sg-vs]:checked') || {}).value === 'friend' && (menu.querySelector('input[name=sg-who]:checked') || {}).value !== 'cpu' && (menu.querySelector('input[name=sg-mode]:checked') || {}).value !== 'tour';
        if (vsFriend) G.net = { role: 'host', peer: net.friend.id, name: net.friend.name };
        else if (G.net) { if (G.net.role === 'host') net.send('soccer-menu', {}); else net.send('soccer-quit', {}); G.net = null; }
        const coachMode = !vsFriend && (menu.querySelector('input[name=sg-ctl]:checked') || {}).value === 'coach';
        try { const sv = JSON.parse(localStorage.getItem('soccer-game') || '{}'); sv.ctl = coachMode ? 'coach' : 'keys'; localStorage.setItem('soccer-game', JSON.stringify(sv)); } catch (e) {}
        const watch = (menu.querySelector('input[name=sg-who]:checked') || {}).value === 'cpu';
        const tourMode = (menu.querySelector('input[name=sg-mode]:checked') || {}).value === 'tour';
        G.tour = null;
        if (tourMode) {                                   // the tournament: the eight chosen (any left blank or twice: drawn at random)
          if (G.net) { if (G.net.role === 'host') net.send('soccer-menu', {}); else net.send('soccer-quit', {}); G.net = null; }
          const picks = [home]; menu.querySelectorAll('.sg-tour select').forEach(sel => { const n = NAT.byName(sel.value); if (n && !picks.includes(n)) picks.push(n); });
          while (picks.length < 8) { const n = rpick(list); if (!picks.includes(n)) picks.push(n); }
          try { const sv = JSON.parse(localStorage.getItem('soccer-game') || '{}'); sv.tour = [h.value].concat([...menu.querySelectorAll('.sg-tour select')].map(x => x.value)); sv.mode = 'tour'; sv.who = watch ? 'cpu' : 'me'; localStorage.setItem('soccer-game', JSON.stringify(sv)); } catch (e) {}
          G.suspended = null; hud.resumeBtn();
          tour.begin(picks, { half, diff, watch, coach: coachMode && !watch });
          return;
        }
        try { const sv = JSON.parse(localStorage.getItem('soccer-game') || '{}'); sv.mode = 'match'; sv.who = watch ? 'cpu' : 'me'; localStorage.setItem('soccer-game', JSON.stringify(sv)); } catch (e) {}
        if (watch && G.net) { if (G.net.role === 'host') net.send('soccer-menu', {}); else net.send('soccer-quit', {}); G.net = null; }
        const o = { home, away, half, diff, auto: watch, friend: !!vsFriend && !watch, coach: coachMode && !watch };
        start(Object.assign({}, o, { lineup: true }));
        delete G.opts.lineup;
        lineup.show(o);
      };
    }
    fillMenu();
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-r]'); if (!b || !G.replay) return;
      const Rp = G.replay, r = b.dataset.r;
      if (r === 'exit') { stopReplay(); if (G.backTo === 'over') { G.backTo = null; hud.overlay('FULL TIME', true); } }
      if (r === 'play') { Rp.playing = !Rp.playing; if (Rp.playing && Rp.t >= Rp.clip.frames.length - 1) Rp.t = 0; hud.replayPlaying(Rp.playing); }
      if (r === 'restart') { Rp.t = 0; Rp.playing = true; hud.replayPlaying(true); }
      if (r === 'goalmoment') { Rp.t = Math.max(0, Rp.clip.at - (Rp.clip.fps || 30) * 1.5); Rp.playing = true; hud.replayPlaying(true); }
      if (r.startsWith('cam-')) { Rp.cam = r.slice(4); if (Rp.cam === 'free') { Rp.cam = 'x'; G._toFree(); } hud.replayCam(Rp.cam); }
      if (r === 'follow') { Rp.follow = !Rp.follow; hud.replayFollow(Rp.follow); if (Rp.follow && Rp.cam !== 'free') { Rp.cam = 'x'; G._toFree(); } }
    });
    $('.sg-rp-speed').onchange = e => { if (G.replay) G.replay.speed = +e.target.value; };
    $('.sg-rp-seek').oninput = e => { if (!G.replay) return; const Rp = G.replay; Rp.t = e.target.value / 1000 * (Rp.clip.frames.length - 1); };
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'again') { if (G.net && G.net.role === 'guest') { net.send('soccer-again', {}); return; } hud.overlay(null); startMatch(Object.assign({}, G.opts)); hud.score(); }
      if (a === 'resume-match') { lineup.hide(); resumeMatch(); return; }
      if (a === 'lu-ok') { lineup.go(); return; }
      if (a === 'lu-back') { lineup.hide(); ST.mode = 'menu'; if (G.tour) { G.tour.cur = null; tour.show(); return; } menu.hidden = false; netMenu(); return; }
      if (a === 'tour-next') { hud.overlay(null); tour.finish(); return; }
      if (a === 'tour-play') { tour.play(); return; }
      if (a === 'tour-menu') { tour.hide(); G.tour = null; G.suspended = null; hud.resumeBtn(); ST.mode = 'menu'; menu.hidden = false; netMenu(); return; }
      if (a === 'tour-shuffle') { tour.shuffleMenu(); return; }
      if (a === 'menu') { if (!G.net && /play|goal|half/.test(ST.mode)) G.suspended = { mode: ST.mode }; if (G.net) { net.send(G.net.role === 'host' ? 'soccer-menu' : 'soccer-quit', {}); if (G.net.role === 'host') { G.teams[1].human = false; G.teams[1].src = null; } G.net = null; } toMenu(); }
      if (a === 'mp') net.load().then(I => { I.toggle(); netMenu(); }, () => hud.flash('The connection tool (icwhatuc.js) is missing next to this page', 3));
      if (a === 'resume' || a === 'pause') { if (G.net && G.net.role === 'guest') net.send('soccer-pause', {}); else pause(a === 'resume' ? false : !G.paused); }
      if (a === 'sound') { sound.on = !sound.on; b.textContent = sound.on ? '🔊' : '🔇'; }
      if (a === 'help') { const h = $('.sg-help'); h.hidden = !h.hidden; }
      if (a === 'full') fullscreen();
      if (a === 'replay') startReplay(G.clip);
      if (a === 'rp') { const c = G.replays[+b.dataset.i]; if (ST.mode === 'over') { hud.overlay(null); G.backTo = 'over'; } startReplay(c); }
    });

    /* ═══ touch: a stick on the left, the buttons on the right ═══ */
    {
      const pad = $('.sg-stick'), knob = pad && pad.querySelector('i');
      if (pad) {
        let id = null, cx = 0, cy = 0;
        const mv = e => { for (const t of e.changedTouches) if (t.identifier === id) { let dx = t.clientX - cx, dy = t.clientY - cy; const d = hyp(dx, dy), m = 44; if (d > m) { dx *= m / d; dy *= m / d; } knob.style.transform = `translate(${dx}px,${dy}px)`; input.touch.x = dx / m; input.touch.y = dy / m; e.preventDefault(); } };
        pad.addEventListener('touchstart', e => { const t = e.changedTouches[0]; id = t.identifier; const r = pad.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; mv(e); e.preventDefault(); }, { passive: false });
        pad.addEventListener('touchmove', mv, { passive: false });
        const end = e => { for (const t of e.changedTouches) if (t.identifier === id) { id = null; input.touch.x = input.touch.y = 0; knob.style.transform = ''; } };
        pad.addEventListener('touchend', end); pad.addEventListener('touchcancel', end);
      }
      root.querySelectorAll('[data-btn]').forEach(b => {
        const k = b.dataset.btn;
        b.addEventListener('touchstart', e => { input.touch.btn[k] = true; b.classList.add('down'); e.preventDefault(); }, { passive: false });
        const up = e => { input.touch.btn[k] = false; b.classList.remove('down'); e.preventDefault(); };
        b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up, { passive: false });
      });
      if (global.matchMedia && global.matchMedia('(pointer: coarse)').matches) root.classList.add('sg-touch');
    }

    /* ═══ the loop ═══ */
    function resize() { const w = stage.clientWidth, h = stage.clientHeight; if (w && h) renderer.setSize(w, h, false); }
    addEventListener('resize', resize); resize();
    let last = performance.now(), acc = 0;
    const STEP = 1 / 60;
    function step(dt) {
      if (warm.on && (ST.mode === 'menu' || ST.mode === 'lineup')) {      // (behind the menu and the line-up: the players warming up)
        ST.t += dt; warm.tick(dt); updateActs(dt); integrate(dt); fans.uni.uT.value = ST.t;
      } else tick(dt);
      updateCam(dt);
    }
    function frame(now) {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (!opts.test) { loop(dt, true); requestAnimationFrame(frame); }
    }
    function loop(dt, draw) {
      if (G.replay) replayFrame(dt);
      else if (G.net && G.net.role === 'guest') netFrame(dt);
      else { acc += dt; let n = 0; while (acc >= STEP && n < 6) { step(STEP); acc -= STEP; n++; } }
      if (G.net) netSend(dt);
      hud.frame(dt);
      if (draw) render();
    }
    if (ST.mode === 'menu') menuScene();
    requestAnimationFrame(frame);
    /* two players: what the host shows and plays, the friend's device shows and plays too */
    {
      const f0 = hud.flash, o0 = hud.overlay;
      hud.flash = (text, secs, big) => { netEv(['f', text, secs, !!big]); f0(text, secs, big); };
      hud.overlay = (title, show) => { netEv(['o', title, !!show]); o0(title, show); };
      for (const k of ['whistle', 'kick', 'bounce', 'catch', 'react']) { const fn = sound[k]; sound[k] = (...v) => { netEv(['s', k, ...v]); fn(...v); }; }
    }
    /* already in a session (the next page of a lesson, or opened from a link): connect at once */
    try { if (/[#&]icw=/.test(location.hash) || sessionStorage.getItem('icwhatuc-session')) net.load().catch(() => {}); } catch (e) { /* no storage */ }
    Object.assign(G, { _warm: warm, _menuScene: menuScene, _celebAct: celebAct, _mosaic: mosaicSeq, _signs: signs, _foul: foul, _touch: touch, _sendOff: sendOff, _booking: booking, _doPass: doPass, _doThrough: doThrough, coachApi: { screenOf, groundAt, coach, coachPass }, loop, netApi: net, startMatch, netFrame, guestState, start, step, render, hud, updateCam, pause, resize, POSE, sound, startReplay, stopReplay, replayFrame, nets });
    return G;
  }

  global.HouseSoccer = { init, get game() { return global.HouseSoccer._g; } };
  const _init = init;
  global.HouseSoccer.init = function (T, o) { const g = _init(T, o); global.HouseSoccer._g = g; return g; };
})(typeof window !== 'undefined' ? window : globalThis);
