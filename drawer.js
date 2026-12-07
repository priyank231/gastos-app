// Menú lateral izquierdo (cajón) y gesto de deslizar entre modos. Sin dependencias.
import { $, esc, avatar } from './ui.js';

/**
 * h: { getState(), setMode(m), goSettings(), upload(), switchAccount(), signOut(), login(), update(), version }
 * getState() -> { name, email, hasAccount, isLocal, mode }
 */
export function initDrawer(h) {
  const dr = $('#drawer'), back = $('#drawerBack');
  const isOpen = () => dr.classList.contains('open');

  function refresh() {
    const s = h.getState();
    $('#drHead').innerHTML = `${avatar(s.name || 'Yo', 52, true)}<div><b>${esc(s.name || 'Yo')}</b><small>${esc(s.email || 'Sin cuenta · solo en este móvil')}</small></div>`;
    dr.querySelectorAll('[data-acct]').forEach((b) => { b.hidden = !s.hasAccount; });
    dr.querySelectorAll('[data-local]').forEach((b) => { b.hidden = !s.isLocal; });
    dr.querySelectorAll('[data-dr=ind],[data-dr=shared]').forEach((b) => {
      b.classList.toggle('on', b.dataset.dr === s.mode);
    });
    $('#drVer').textContent = `Versión ${h.version}`;
  }
  const open = () => {
    refresh();
    back.hidden = false;
    requestAnimationFrame(() => { dr.classList.add('open'); back.classList.add('show'); });
    dr.setAttribute('aria-hidden', 'false');
    document.body.classList.add('drawer-open');
  };
  const close = () => {
    dr.classList.remove('open'); back.classList.remove('show');
    dr.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('drawer-open');
    setTimeout(() => { if (!isOpen()) back.hidden = true; }, 260);
  };

  $('#menuBtn').onclick = open;
  back.onclick = close;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });

  dr.addEventListener('click', (e) => {
    if (e.target.closest('[data-manual],[data-calc],[data-interes]')) { close(); return; }
    const b = e.target.closest('[data-dr]');
    if (!b) return;
    const a = b.dataset.dr;
    close();
    if (a === 'ind' || a === 'shared') h.setMode(a);
    else if (a === 'settings') h.goSettings();
    else if (a === 'upload') h.upload();
    else if (a === 'switch') h.switchAccount();
    else if (a === 'out') h.signOut();
    else if (a === 'login') h.login();
    else if (a === 'update') h.update();
  });

  // Deslizar desde el borde izquierdo abre el menú; deslizar el menú hacia la izquierda lo cierra.
  let g = null;
  document.addEventListener('pointerdown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (!isOpen() && e.clientX <= 22) g = { x: e.clientX, y: e.clientY, kind: 'open' };
    else if (isOpen() && e.target.closest('#drawer')) g = { x: e.clientX, y: e.clientY, kind: 'close' };
  });
  document.addEventListener('pointermove', (e) => {
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    if (Math.abs(dy) > Math.abs(dx)) { g = null; return; }
    if (g.kind === 'open' && dx > 60) { g = null; open(); }
    else if (g.kind === 'close' && dx < -60) { g = null; close(); }
  });
  const stop = () => { g = null; };
  document.addEventListener('pointerup', stop);
  document.addEventListener('pointercancel', stop);
}

/**
 * Cambia entre Individual y Compartido deslizando sobre el contenido (no sobre filas de movimientos,
 * que ya usan el gesto para borrar). h: { current(), setMode(m, dir) }
 */
export function initModeSwipe(el, h) {
  let st = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.clientX <= 24) return;                                   // el borde izquierdo es del menú
    if (e.target.closest('.swipe, input, textarea, select, .seg, dialog')) return;
    st = { x: e.clientX, y: e.clientY, lock: null };
  });
  el.addEventListener('pointermove', (e) => {
    if (!st || st.lock === 'y') return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (st.lock === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      st.lock = Math.abs(dx) > Math.abs(dy) * 1.6 ? 'x' : 'y';
    }
    st.dx = dx;
  });
  const end = () => {
    const s = st; st = null;
    if (!s || s.lock !== 'x' || Math.abs(s.dx || 0) < 70) return;
    const cur = h.current();
    if (s.dx < 0 && cur === 'ind') h.setMode('shared', 'from-right');
    else if (s.dx > 0 && cur === 'shared') h.setMode('ind', 'from-left');
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', () => { st = null; });
}
