/* ══════════════════════════════════════════════════════════════════════════
   house-vn-fullscreen.js — a ⛶ Full screen button for every visual novel on the page (house-vn.js, and the 3D one,
   house-vn-3d.js), in its button bar. Load it anywhere on the page; it finds the visual novels as they are made.

   Full screen shows the picture as large as the screen allows (16:9, black bars where the screen's shape differs),
   with the text box, the questions and the buttons, all at their full-screen size. F also switches it, and Esc (or
   the button again) leaves it. Where the browser has no full screen for a part of a page (iPhone Safari), the visual
   novel fills the browser window instead.
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const CSS = `
.vn:fullscreen, .vn.vn-fs{ max-width:none !important; width:100vw; height:100vh; margin:0; box-sizing:border-box; padding:8px 8px 6px;
  display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; background:#000; }
.vn.vn-fs{ position:fixed; inset:0; z-index:2147483000; height:100dvh; }
.vn:fullscreen .vn-stage, .vn.vn-fs .vn-stage{ width:min(100%, calc((100vh - 70px) * 16 / 9)); aspect-ratio:16/9; flex:0 0 auto; border-color:#000; }
.vn.vn-fs .vn-stage{ width:min(100%, calc((100dvh - 70px) * 16 / 9)); }
.vn:fullscreen .vn-bar, .vn.vn-fs .vn-bar{ margin-top:0; }
.vn:fullscreen .vn-bar .vn-count, .vn.vn-fs .vn-bar .vn-count{ color:#ccc; }
.vn:fullscreen .vn-text, .vn.vn-fs .vn-text{ font-size:clamp(1rem, 2.1vw, 1.9rem); }
.vn:fullscreen .vn-name, .vn.vn-fs .vn-name{ font-size:clamp(.9rem, 1.7vw, 1.5rem); }
@media (max-aspect-ratio: 4/3){ .vn:fullscreen .vn-stage, .vn.vn-fs .vn-stage{ aspect-ratio:4/3; width:min(100%, calc((100vh - 70px) * 4 / 3)); } }
body.vn-fs-on{ overflow:hidden; }`;
  function injectCSS() { if (document.getElementById('house-vn-fs-styles')) return; const st = document.createElement('style'); st.id = 'house-vn-fs-styles'; st.textContent = CSS; document.head.appendChild(st); }
  const native = el => !!(el.requestFullscreen || el.webkitRequestFullscreen);
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function isFull(root) { return fsEl() === root || root.classList.contains('vn-fs'); }
  function toggle(root) {
    if (isFull(root)) {
      if (fsEl() === root) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      root.classList.remove('vn-fs'); document.body.classList.remove('vn-fs-on');
    } else if (native(root)) {
      const p = (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
      if (p && p.catch) p.catch(() => { root.classList.add('vn-fs'); document.body.classList.add('vn-fs-on'); sync(root); });
    } else { root.classList.add('vn-fs'); document.body.classList.add('vn-fs-on'); }
    sync(root);
    const st = root.querySelector('.vn-stage'); if (st) setTimeout(() => st.focus({ preventScroll: true }), 60);
  }
  function sync(root) {
    const b = root.querySelector('[data-act="fullscreen"]'); if (!b) return;
    const on = isFull(root);
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('.lb').textContent = on ? 'Exit full' : 'Full screen';
    b.title = on ? 'Leave full screen (F or Esc)' : 'Full screen (F)';
  }
  function add(root) {
    if (root.dataset.vnFs) return;
    const bar = root.querySelector('.vn-bar'); if (!bar) return;
    root.dataset.vnFs = '1'; injectCSS();
    const b = document.createElement('button'); b.type = 'button'; b.dataset.act = 'fullscreen'; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<span class="ic" aria-hidden="true">⛶</span><span class="lb">Full screen</span>';
    b.addEventListener('click', e => { e.stopPropagation(); toggle(root); });
    bar.appendChild(b);
    root.addEventListener('keydown', e => {
      if (e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggle(root); }
      else if (e.key === 'Escape' && root.classList.contains('vn-fs')) { e.preventDefault(); toggle(root); }
    });
    sync(root);
  }
  const scan = () => document.querySelectorAll('.vn').forEach(add);
  document.addEventListener('fullscreenchange', () => document.querySelectorAll('.vn[data-vn-fs]').forEach(sync));
  document.addEventListener('webkitfullscreenchange', () => document.querySelectorAll('.vn[data-vn-fs]').forEach(sync));
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  window.HouseVNFullscreen = { add, toggle };
})();
