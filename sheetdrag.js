// Cerrar las hojas inferiores deslizando hacia abajo, como en iPhone. Equivale a pulsar «Cancelar».
const FAR = 140;            // px: arrastre largo = cerrar
const FLING = 0.5;          // px/ms: gesto rápido = cerrar aunque sea corto
const MIN_FLING = 45;       // px mínimos para contar como gesto rápido
const TOP_ZONE = 72;        // franja superior (asa y título) desde la que siempre se puede arrastrar

/** ¿Se cierra la hoja al soltar? dy = px arrastrados hacia abajo, speed = px/ms del último tramo, height = alto de la hoja. */
export function shouldClose(dy, speed, height) {
  if (dy <= 0) return false;
  return dy >= Math.min(FAR, height * 0.3) || (dy >= MIN_FLING && speed >= FLING);
}

/** El contenido está desplazado: el dedo hacia abajo debe subir la lista, no cerrar la hoja. */
function scrolled(el, sheet) {
  for (; el; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
    if (el === sheet) return false;
  }
  return false;
}

/** Cierra igual que la tecla Esc, para que cada hoja haga su limpieza de siempre. */
function dismiss(sheet) {
  if (sheet.dispatchEvent(new Event('cancel', { cancelable: true })) && sheet.open) sheet.close();
}

export function initSheetDrag(doc = document) {
  let st = null;

  function start(target, x, y, time) {
    const sheet = target.closest?.('dialog.sheet');
    if (!sheet || !sheet.open || target === sheet && y < sheet.getBoundingClientRect().top) return null;
    const top = y - sheet.getBoundingClientRect().top <= TOP_ZONE;
    // La hoja de importar extracto tiene trabajo dentro: solo se cierra arrastrando desde arriba.
    if (!top && (sheet.classList.contains('tall') || scrolled(target, sheet) || target.closest('textarea, input[type=range]'))) return null;
    return { sheet, x, y, dy: 0, lastY: y, lastT: time, speed: 0, on: false };
  }

  function move(x, y, ev) {
    if (!st) return;
    const dx = x - st.x, dy = y - st.y, now = ev.timeStamp;
    if (!st.on) {
      if (dy < 0 || Math.abs(dx) > Math.max(8, dy)) { if (Math.abs(dx) > 8 || dy < -8) st = null; return; }
      if (ev.cancelable) ev.preventDefault();
      if (dy < 8) return;
      st.on = true;
      doc.activeElement?.blur?.();
      st.sheet.style.transition = 'none';
    } else if (ev.cancelable) ev.preventDefault();
    st.speed = (y - st.lastY) / Math.max(1, now - st.lastT);
    st.lastY = y; st.lastT = now;
    st.dy = Math.max(0, dy);
    st.sheet.style.transform = `translateY(${st.dy}px)`;
  }

  function end(cancelled, time) {
    const s = st; st = null;
    if (!s || !s.on) return;
    const { sheet } = s;
    const reset = () => { sheet.style.transition = ''; sheet.style.transform = ''; };
    // Si el dedo se quedó quieto antes de soltar, no es un gesto rápido.
    const speed = time - s.lastT > 100 ? 0 : s.speed;
    sheet.style.transition = 'transform .2s ease-out';
    if (cancelled || !shouldClose(s.dy, speed, sheet.offsetHeight)) {
      sheet.style.transform = 'translateY(0)';
      setTimeout(reset, 220);
      return;
    }
    sheet.style.transform = 'translateY(105%)';
    setTimeout(() => { dismiss(sheet); reset(); }, 200);
  }

  // Dedo
  const onTouchMove = (e) => { if (e.touches.length === 1) move(e.touches[0].clientX, e.touches[0].clientY, e); };
  const onTouchEnd = (e) => {
    e.target.removeEventListener('touchmove', onTouchMove);
    e.target.removeEventListener('touchend', onTouchEnd);
    e.target.removeEventListener('touchcancel', onTouchEnd);
    end(e.type === 'touchcancel', e.timeStamp);
  };
  doc.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    st = start(e.target, e.touches[0].clientX, e.touches[0].clientY, e.timeStamp);
    if (!st) return;
    // Se escucha en el propio elemento para no frenar el desplazamiento del resto de la app.
    e.target.addEventListener('touchmove', onTouchMove, { passive: false });
    e.target.addEventListener('touchend', onTouchEnd);
    e.target.addEventListener('touchcancel', onTouchEnd);
  }, { passive: true });

  // Ratón (PC): arrastrando el asa gris
  doc.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !e.target.classList?.contains('grab')) return;
    st = start(e.target, e.clientX, e.clientY, e.timeStamp);
    if (!st) return;
    const mm = (ev) => move(ev.clientX, ev.clientY, ev);
    const mu = (ev) => { doc.removeEventListener('mousemove', mm); doc.removeEventListener('mouseup', mu); end(false, ev.timeStamp); };
    doc.addEventListener('mousemove', mm);
    doc.addEventListener('mouseup', mu);
  });
}
