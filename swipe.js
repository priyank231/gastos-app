// Deslizar un movimiento a la izquierda, como en iOS:
//  - desliza poco: queda abierto el botón rojo «Borrar» (tócalo para borrar; toca la fila o fuera para cerrar)
//  - desliza mucho (o con un gesto rápido): se borra directamente
// El HTML de cada fila es: <div class="swipe" data-del-...><span class="swipe-bg">Borrar</span><button class="item">…</button></div>
const OPEN_AT = 42;         // a partir de aquí, al soltar, queda abierto
const OPEN_W = 92;          // ancho del botón «Borrar» abierto
const DELETE_AT = 150;      // arrastre largo = borrar sin más
const MAX = 190;
const FLING = 0.7;          // px/ms de velocidad que cuenta como gesto rápido

export function initSwipe(container, onDelete) {
  let st = null;
  let swiped = false;
  let openEl = null;
  const SEL = '.swipe[data-del-sid], .swipe[data-del-type]';

  const setX = (el, x, animate) => { el.classList.toggle('settling', !!animate); el.style.setProperty('--dx', `${x}px`); };
  const close = (el, animate = true) => {
    if (!el) return;
    el.classList.remove('dragging', 'armed', 'open');
    setX(el, 0, animate);
    if (openEl === el) openEl = null;
  };
  const open = (el) => {
    if (openEl && openEl !== el) close(openEl);
    el.classList.remove('armed'); el.classList.add('open', 'dragging');
    setX(el, -OPEN_W, true);
    openEl = el;
  };
  const remove = (el) => { close(el, false); onDelete(el); };

  container.addEventListener('pointerdown', (e) => {
    const el = e.target.closest(SEL);
    if (openEl && el !== openEl && !e.target.closest('.swipe-bg')) close(openEl);       // tocar fuera cierra la fila abierta
    if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.target.closest('.swipe-bg')) return;
    el.classList.remove('settling');
    st = { el, id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), lock: null, base: el.classList.contains('open') ? -OPEN_W : 0, pos: 0, raw: 0 };
  });

  container.addEventListener('pointermove', (e) => {
    if (!st) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (st.lock === null) {
      if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
      st.lock = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      if (st.lock === 'x') { try { st.el.setPointerCapture(st.id); } catch { /* opcional */ } }
    }
    if (st.lock === 'y') { st = null; return; }
    st.raw = dx;
    st.pos = Math.max(-MAX, Math.min(0, st.base + dx));
    st.el.classList.add('dragging');
    st.el.classList.toggle('armed', st.pos <= -DELETE_AT);
    setX(st.el, st.pos, false);
  });

  const end = () => {
    if (!st) return;
    const { el, pos, raw, t, lock } = st;
    st = null;
    if (lock !== 'x') return;
    swiped = true;
    setTimeout(() => { swiped = false; }, 350);               // evita que el «click» posterior abra el formulario
    const v = raw / Math.max(1, Date.now() - t);
    if (pos <= -DELETE_AT || (raw < -50 && v < -FLING)) remove(el);
    else if (pos <= -OPEN_AT) open(el);
    else close(el);
  };
  container.addEventListener('pointerup', end);
  container.addEventListener('pointercancel', end);

  container.addEventListener('click', (e) => {
    const bg = e.target.closest('.swipe-bg');
    if (bg) {                                                  // tocar el botón rojo abierto: borrar
      const row = bg.closest(SEL);
      if (row && row.classList.contains('open')) { e.stopPropagation(); e.preventDefault(); remove(row); }
      return;
    }
    if (swiped) { e.stopPropagation(); e.preventDefault(); return; }
    const row = e.target.closest('.swipe.open');
    if (row) { e.stopPropagation(); e.preventDefault(); close(row); }   // tocar la fila abierta solo la cierra
  }, true);
}
