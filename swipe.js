// Deslizar un movimiento a la izquierda para borrarlo (como en las apps de iOS). Sin dependencias.
// El HTML de cada fila es: <div class="swipe" data-del-...><span class="swipe-bg">Borrar</span><button class="item">…</button></div>
const THRESHOLD = 96;       // píxeles para confirmar el borrado
const MAX = 140;

export function initSwipe(container, onDelete) {
  let st = null;
  let swiped = false;

  const reset = (el, animate = true) => {
    el.classList.toggle('settling', animate);
    el.classList.remove('dragging', 'armed');
    el.style.removeProperty('--dx');
  };

  container.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.swipe[data-del-sid], .swipe[data-del-type]');
    if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
    el.classList.remove('settling');
    st = { el, x: e.clientX, y: e.clientY, lock: null, dx: 0 };
  });

  container.addEventListener('pointermove', (e) => {
    if (!st) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (st.lock === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      st.lock = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'x' : 'y';
    }
    if (st.lock === 'y') { reset(st.el, false); st = null; return; }
    st.dx = Math.max(-MAX, Math.min(0, dx));
    st.el.classList.add('dragging');
    st.el.classList.toggle('armed', st.dx <= -THRESHOLD);
    st.el.style.setProperty('--dx', `${st.dx}px`);
  });

  const end = () => {
    if (!st) return;
    const { el, dx, lock } = st;
    st = null;
    if (lock !== 'x') return;
    swiped = true;
    setTimeout(() => { swiped = false; }, 350);       // evita que el "click" posterior abra el formulario
    if (dx <= -THRESHOLD) { reset(el, false); onDelete(el); } else reset(el);
  };
  container.addEventListener('pointerup', end);
  container.addEventListener('pointercancel', end);
  container.addEventListener('click', (e) => { if (swiped) { e.stopPropagation(); e.preventDefault(); } }, true);
}
