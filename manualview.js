// El manual se abre DENTRO de la app, con «Volver»: una app instalada en iPhone no tiene botón atrás,
// así que no se navega nunca a un PDF; los PDF se envían o guardan con el menú de compartir.
import { MANUAL, GUIDES } from './manual.js';
import { esc, icon, toast, deliver } from './ui.js';

export function openManual(openId = '') {
  if (document.querySelector('dialog.manual')) return;
  const d = document.createElement('dialog');
  d.className = 'sheet tall manual';
  d.innerHTML = `<div class="manbar"><div class="grab" aria-hidden="true"></div>
      <div class="manhead"><button type="button" class="manback" data-back>${icon('left')}Volver</button><h2>Manual de usuario</h2></div></div>
    <p class="mut small">Toca un apartado para abrirlo.</p>
    ${MANUAL.map((s) => `<details class="card man" id="man-${s.id}"${s.id === openId ? ' open' : ''}><summary><span aria-hidden="true">${s.icon}</span>${esc(s.title)}</summary>${s.html}</details>`).join('')}
    <section class="card man-pdf"><h4>En PDF, para enviar o imprimir</h4>
      ${GUIDES.map(([url, label]) => `<div class="row"><button type="button" class="btn wide" data-pdf="${url}" disabled>${icon('share')}${esc(label)}</button></div>`).join('')}</section>
    <div class="row"><button type="button" class="btn primary wide" data-back>Volver a la app</button></div>`;
  d.addEventListener('close', () => d.remove());
  d.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => d.close(); });
  document.body.append(d);
  d.showModal();
  d.querySelector('[data-back]').focus({ preventScroll: true });
  d.scrollTop = 0;
  // Los PDF se descargan al abrir: así «compartir» responde al toque (iPhone lo exige).
  d.querySelectorAll('[data-pdf]').forEach(async (b) => {
    const url = b.dataset.pdf;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      b.onclick = async () => {
        const r = await deliver(url.split('/').pop(), blob, 'application/pdf');
        if (r === 'downloaded') toast('PDF descargado (busca en Descargas / Archivos)');
      };
      b.disabled = false;
    } catch { b.textContent = 'PDF no disponible sin conexión'; }
  });
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-manual]');
  if (!b) return;
  e.preventDefault();
  b.closest('dialog')?.close();
  openManual(b.dataset.manual);
});
